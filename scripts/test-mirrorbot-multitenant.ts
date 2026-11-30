import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  setAdminStoreOverride,
  setFirebaseAdminUnavailableForTest,
  type AdminStore,
  type AdminTransactionContext,
} from '../api/_lib/firebaseAdmin.js';
import {
  ChannelOwnershipConflictError,
  consumeOAuthState,
  createOAuthState,
  disconnectChannelConnection,
  getDiagnosticEvents,
  getWorkspaceByUid,
  listConnectionsForUid,
  migrateLegacyConnectionsForUid,
  redactSensitiveTokens,
  resetMetaStoreMemoryCaches,
  resolveConnectionByPageId,
  resolveMetaCallbackUrl,
  saveWorkspaceByUid,
  subscribeFacebookPageWebhook,
  toSafeWorkspace,
  upsertChannelConnection,
} from '../api/_lib/metaStore.js';
import { processMetaWebhookPost } from '../api/_handlers/mirrorbot/meta-webhook.js';
import {
  processMirrorBotChat,
  type MirrorBotBusinessContext,
} from '../api/_handlers/mirrorbot/chat.js';
import {
  buildBusinessContextFromTenantWorkspace,
  buildUnifiedMirrorBotSystemPrompt,
} from '../api/_lib/aiPromptBuilder.js';
import {
  buildSmartHumanHandoffMessage,
  detectCustomerLanguage,
  isPureGreetingMessage,
  retrieveRelevantKnowledge,
} from '../api/_lib/knowledgeRetriever.js';

// In-memory mock Firestore AdminStore supporting transactions, queries, merge, delete
function createMockFirestoreStore(): AdminStore & { dump(): Record<string, Record<string, any>> } {
  const db = new Map<string, Map<string, Record<string, any>>>();

  const getCol = (col: string) => {
    let c = db.get(col);
    if (!c) {
      c = new Map();
      db.set(col, c);
    }
    return c;
  };

  const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

  const store: AdminStore & { dump(): Record<string, Record<string, any>> } = {
    async getDoc(col, id) {
      const doc = getCol(col).get(id);
      return doc ? clone(doc) : null;
    },
    async setDoc(col, id, data, options) {
      const c = getCol(col);
      if (options?.merge === false) {
        c.set(id, clone(data));
      } else {
        const prev = c.get(id) || {};
        c.set(id, clone({ ...prev, ...data }));
      }
    },
    async deleteDoc(col, id) {
      getCol(col).delete(id);
    },
    async listDocs(col, limitCount = 500) {
      return Array.from(getCol(col).values())
        .slice(0, limitCount)
        .map((d) => clone(d));
    },
    async queryDocs(col, field, value, limitCount = 500) {
      const out: Record<string, any>[] = [];
      for (const doc of getCol(col).values()) {
        if (doc[field] === value) {
          out.push(clone(doc));
          if (out.length >= limitCount) break;
        }
      }
      return out;
    },
    async runTransaction<T>(fn: (tx: AdminTransactionContext) => Promise<T>): Promise<T> {
      const ops: Array<() => void> = [];
      const tx: AdminTransactionContext = {
        async get(col, id) {
          const doc = getCol(col).get(id);
          return doc ? clone(doc) : null;
        },
        set(col, id, data, options) {
          ops.push(() => {
            const c = getCol(col);
            if (options?.merge === false) {
              c.set(id, clone(data));
            } else {
              const prev = c.get(id) || {};
              c.set(id, clone({ ...prev, ...data }));
            }
          });
        },
        update(col, id, data) {
          ops.push(() => {
            const c = getCol(col);
            const prev = c.get(id) || {};
            c.set(id, clone({ ...prev, ...data }));
          });
        },
        delete(col, id) {
          ops.push(() => {
            getCol(col).delete(id);
          });
        },
      };
      const result = await fn(tx);
      for (const op of ops) op();
      return result;
    },
    dump() {
      const out: Record<string, Record<string, any>> = {};
      for (const [col, map] of db.entries()) {
        out[col] = {};
        for (const [k, v] of map.entries()) out[col][k] = clone(v);
      }
      return out;
    },
  };

  return store;
}

const APP_SECRET = 'test_meta_app_secret_999';
process.env.META_APP_SECRET = APP_SECRET;
process.env.META_TOKEN_ENCRYPTION_KEY = 'test_enc_key_mirrorbot_32bytes_ok';

function signWebhookPayload(rawBody: string): string {
  return 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(rawBody, 'utf8').digest('hex');
}

interface OutboundFetchCall {
  url: string;
  method: string;
  authHeader: string;
  body: any;
}

async function runTests() {
  const mockDb = createMockFirestoreStore();
  setAdminStoreOverride(mockDb);
  setFirebaseAdminUnavailableForTest(false);
  resetMetaStoreMemoryCaches();

  const fetchCalls: OutboundFetchCall[] = [];
  let forceNextGraphFailure: { status: number; body: any } | null = null;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const headers = (init?.headers || {}) as Record<string, string>;
    const authHeader = headers.Authorization || headers.authorization || '';
    const parsedBody =
      typeof init?.body === 'string'
        ? (() => {
            try {
              return JSON.parse(init.body);
            } catch {
              return init.body;
            }
          })()
        : init?.body;

    fetchCalls.push({
      url,
      method: init?.method || 'GET',
      authHeader,
      body: parsedBody,
    });

    if (forceNextGraphFailure) {
      const fail = forceNextGraphFailure;
      forceNextGraphFailure = null;
      return new Response(JSON.stringify(fail.body), {
        status: fail.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({
        message_id: `mid_sent_${fetchCalls.length}`,
        id: `cid_sent_${fetchCalls.length}`,
        messages: [{ id: `wamid_sent_${fetchCalls.length}` }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const aiCalls: Array<{ business: MirrorBotBusinessContext; message: string }> = [];
  const stubRunAiChat: typeof processMirrorBotChat = async (rawBody: any) => {
    aiCalls.push({ business: rawBody.business, message: rawBody.message });
    return {
      status: 200,
      data: {
        success: true,
        replies: [`Reply from ${rawBody.business.businessName} (${rawBody.business.botName})`],
        needsHumanWait: false,
        orderStage: 'browsing',
        modelUsed: 'test-stub',
      },
    };
  };

  let passed = 0;
  const pass = (label: string) => {
    passed += 1;
    console.log(`  ✓ ${label}`);
  };

  try {
    console.log('\n=== PART 1: MULTI-TENANT META SYSTEM TESTS (SCENARIOS A–J) ===');

    // Seed Owner A & Owner B workspaces
    await saveWorkspaceByUid('uid_owner_a', (curr) => ({
      ...curr,
      businessName: 'Alpha Gadgets BD',
      botName: 'Alpha Bot',
      knowledgeText:
        '- iPhone 15 Pro Max (256GB): ৳1,45,000 | In Stock | 1 Year Apple Warranty\n- AirPods Pro 2: ৳26,500 | In Stock',
      businessIdentity: {
        ...curr.businessIdentity,
        businessName: 'Alpha Gadgets BD',
        botName: 'Alpha Bot',
        ownerName: 'Md. Karim Uddin',
        businessPhone: '01711-223344',
        shopAddress: 'Shop 402, Bashundhara City, Dhaka',
        businessEmail: 'sales@alphagadgets.bd',
        openingHours: 'Sat-Thu 10:00 AM - 8:30 PM (Tue Closed)',
      },
    }));

    await saveWorkspaceByUid('uid_owner_b', (curr) => ({
      ...curr,
      businessName: 'Beta Fashion House',
      botName: 'Beta Stylist',
      knowledgeText:
        '- Black Heavyweight Hoodie (Sizes M, L, XL): ৳1,650 | In Stock (XL available)\n- Cotton Panjabi: ৳2,200 | 10% Eid Discount',
      businessIdentity: {
        ...curr.businessIdentity,
        businessName: 'Beta Fashion House',
        botName: 'Beta Stylist',
        ownerName: 'Nusrat Jahan',
        businessPhone: '01899-556677',
        shopAddress: '',
        businessEmail: '',
        openingHours: 'Daily 11:00 AM - 10:00 PM',
      },
    }));

    // Connect Page A1 for Owner A
    await upsertChannelConnection({
      uid: 'uid_owner_a',
      channel: 'facebook_page',
      externalId: 'page_A1',
      displayName: 'Alpha Gadgets Page',
      accessToken: 'EAATOKEN_PAGE_A1_SECRET_111111111111',
      status: 'connected',
      messengerEnabled: true,
      commentsEnabled: true,
      webhookSubscription: {
        subscribed: true,
        fields: ['messages', 'messaging_postbacks', 'feed'],
        messagesSubscribed: true,
        feedSubscribed: true,
        checkedAt: new Date().toISOString(),
      },
    });

    // Scenario A: Owner A Page A1 Messenger DM
    {
      const payload = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            messaging: [
              {
                sender: { id: 'cust_101' },
                recipient: { id: 'page_A1' },
                timestamp: Date.now(),
                message: { mid: 'm_a1_1', text: 'iPhone 15 dam koto?' },
              },
            ],
          },
        ],
      });
      const res = await processMetaWebhookPost(
        { rawBody: payload, signatureHeader: signWebhookPayload(payload), clientIp: '1.1.1.1' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(res.status, 200);
      assert.equal(res.data.handled, 1);
      assert.equal(aiCalls.at(-1)?.business.businessName, 'Alpha Gadgets BD');
      assert.equal(fetchCalls.at(-1)?.authHeader, 'Bearer EAATOKEN_PAGE_A1_SECRET_111111111111');
      pass('Scenario A: Owner A Page A1 Messenger DM routes to Alpha Gadgets BD with Page A1 token');
    }

    // Scenario B: Owner B connects Page B1; cross-tenant hijack of Page A1 rejected; both Pages reply independently
    {
      await assert.rejects(
        () =>
          upsertChannelConnection({
            uid: 'uid_owner_b',
            channel: 'facebook_page',
            externalId: 'page_A1',
            displayName: 'Hijack Attempt',
            accessToken: 'EAATOKEN_HIJACK_22222222222222222',
            status: 'connected',
            webhookSubscription: { subscribed: true, fields: ['messages'], checkedAt: new Date().toISOString() },
          }),
        ChannelOwnershipConflictError
      );

      await upsertChannelConnection({
        uid: 'uid_owner_b',
        channel: 'facebook_page',
        externalId: 'page_B1',
        displayName: 'Beta Fashion Page',
        accessToken: 'EAATOKEN_PAGE_B1_SECRET_222222222222',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });

      const payloadB = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_B1',
            messaging: [
              {
                sender: { id: 'cust_201' },
                recipient: { id: 'page_B1' },
                timestamp: Date.now(),
                message: { mid: 'm_b1_1', text: 'Hoodie XL ache?' },
              },
            ],
          },
        ],
      });
      const resB = await processMetaWebhookPost(
        { rawBody: payloadB, signatureHeader: signWebhookPayload(payloadB), clientIp: '1.1.1.2' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resB.data.handled, 1);
      assert.equal(aiCalls.at(-1)?.business.businessName, 'Beta Fashion House');
      assert.equal(fetchCalls.at(-1)?.authHeader, 'Bearer EAATOKEN_PAGE_B1_SECRET_222222222222');
      pass('Scenario B: Owner B Page B1 isolated & Page A1 hijack blocked with ChannelOwnershipConflictError');
    }

    // Scenario C: Owner A connects Page A2, survives cold start, disconnecting A2 leaves A1 active
    {
      await upsertChannelConnection({
        uid: 'uid_owner_a',
        channel: 'facebook_page',
        externalId: 'page_A2',
        displayName: 'Alpha Accessories Page',
        accessToken: 'EAATOKEN_PAGE_A2_SECRET_333333333333',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });

      // Simulate serverless cold start
      resetMetaStoreMemoryCaches();

      const payloadA2 = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A2',
            messaging: [
              {
                sender: { id: 'cust_102' },
                recipient: { id: 'page_A2' },
                timestamp: Date.now(),
                message: { mid: 'm_a2_1', text: 'AirPods price?' },
              },
            ],
          },
        ],
      });
      const resA2 = await processMetaWebhookPost(
        { rawBody: payloadA2, signatureHeader: signWebhookPayload(payloadA2), clientIp: '1.1.1.3' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resA2.data.handled, 1);
      assert.equal(fetchCalls.at(-1)?.authHeader, 'Bearer EAATOKEN_PAGE_A2_SECRET_333333333333');

      await disconnectChannelConnection({
        uid: 'uid_owner_a',
        channel: 'facebook_page',
        externalId: 'page_A2',
      });

      const payloadA1StillWorks = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            messaging: [
              {
                sender: { id: 'cust_103' },
                recipient: { id: 'page_A1' },
                timestamp: Date.now(),
                message: { mid: 'm_a1_2', text: 'Still active?' },
              },
            ],
          },
        ],
      });
      const resA1 = await processMetaWebhookPost(
        {
          rawBody: payloadA1StillWorks,
          signatureHeader: signWebhookPayload(payloadA1StillWorks),
          clientIp: '1.1.1.4',
        },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resA1.data.handled, 1);
      assert.equal(fetchCalls.at(-1)?.authHeader, 'Bearer EAATOKEN_PAGE_A1_SECRET_111111111111');
      pass('Scenario C: Multi-Page per owner survives cold start; disconnecting Page A2 preserves Page A1');
    }

    // Scenarios D & E: Facebook Page Comments on Page A1 & Page B1 (ignores own comments & likes)
    {
      const commentPayload = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            changes: [
              // Own page comment — MUST be ignored
              {
                field: 'feed',
                value: {
                  item: 'comment',
                  verb: 'add',
                  comment_id: 'cmt_self_1',
                  from: { id: 'page_A1', name: 'Alpha Gadgets Page' },
                  message: 'Self reply',
                },
              },
              // Non-comment reaction — MUST be ignored
              {
                field: 'feed',
                value: { item: 'reaction', verb: 'add', post_id: 'p_1' },
              },
              // Customer comment — MUST reply via /{comment_id}/comments with Page A1 token
              {
                field: 'feed',
                value: {
                  item: 'comment',
                  verb: 'add',
                  comment_id: 'cmt_cust_a1',
                  from: { id: 'user_901', name: 'Rakib' },
                  message: 'Price please?',
                },
              },
            ],
          },
          {
            id: 'page_B1',
            changes: [
              {
                field: 'feed',
                value: {
                  item: 'comment',
                  verb: 'add',
                  comment_id: 'cmt_cust_b1',
                  from: { id: 'user_902', name: 'Tania' },
                  message: 'XL size available?',
                },
              },
            ],
          },
        ],
      });
      const beforeCount = fetchCalls.length;
      const res = await processMetaWebhookPost(
        { rawBody: commentPayload, signatureHeader: signWebhookPayload(commentPayload), clientIp: '1.1.1.5' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(res.data.handled, 2);
      const sentCalls = fetchCalls.slice(beforeCount);
      assert.equal(sentCalls.length, 2);
      assert.ok(sentCalls[0].url.includes('/cmt_cust_a1/comments'));
      assert.equal(sentCalls[0].authHeader, 'Bearer EAATOKEN_PAGE_A1_SECRET_111111111111');
      assert.ok(sentCalls[1].url.includes('/cmt_cust_b1/comments'));
      assert.equal(sentCalls[1].authHeader, 'Bearer EAATOKEN_PAGE_B1_SECRET_222222222222');
      pass('Scenarios D & E: Page comments reply via /{comment_id}/comments per tenant & skip own comments/likes');
    }

    // Scenarios F & G: Independent WhatsApp numbers for Owner A & Owner B
    {
      await upsertChannelConnection({
        uid: 'uid_owner_a',
        channel: 'whatsapp',
        externalId: '1000011111',
        wabaId: 'waba_A',
        displayName: 'Alpha WA',
        displayPhone: '+8801711223344',
        accessToken: 'EAATOKEN_WA_A_SECRET_444444444444',
        status: 'connected',
        webhookSubscription: { subscribed: true, fields: ['messages'], checkedAt: new Date().toISOString() },
      });
      await upsertChannelConnection({
        uid: 'uid_owner_b',
        channel: 'whatsapp',
        externalId: '2000022222',
        wabaId: 'waba_B',
        displayName: 'Beta WA',
        displayPhone: '+8801899556677',
        accessToken: 'EAATOKEN_WA_B_SECRET_555555555555',
        status: 'connected',
        webhookSubscription: { subscribed: true, fields: ['messages'], checkedAt: new Date().toISOString() },
      });

      const waPayload = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba_A',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: '1000011111', display_phone_number: '+8801711223344' },
                  contacts: [{ wa_id: '8801900000001', profile: { name: 'Hasan' } }],
                  messages: [{ id: 'wamid_a_1', from: '8801900000001', type: 'text', text: { body: 'iPhone price?' } }],
                },
              },
            ],
          },
          {
            id: 'waba_B',
            changes: [
              {
                field: 'messages',
                value: {
                  metadata: { phone_number_id: '2000022222', display_phone_number: '+8801899556677' },
                  contacts: [{ wa_id: '8801900000002', profile: { name: 'Mim' } }],
                  messages: [{ id: 'wamid_b_1', from: '8801900000002', type: 'text', text: { body: 'Hoodie price?' } }],
                },
              },
            ],
          },
        ],
      });

      const beforeCount = fetchCalls.length;
      const res = await processMetaWebhookPost(
        { rawBody: waPayload, signatureHeader: signWebhookPayload(waPayload), clientIp: '1.1.1.6' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(res.data.handled, 2);
      const sentCalls = fetchCalls.slice(beforeCount);
      assert.ok(sentCalls[0].url.includes('/1000011111/messages'));
      assert.equal(sentCalls[0].authHeader, 'Bearer EAATOKEN_WA_A_SECRET_444444444444');
      assert.ok(sentCalls[1].url.includes('/2000022222/messages'));
      assert.equal(sentCalls[1].authHeader, 'Bearer EAATOKEN_WA_B_SECRET_555555555555');
      pass('Scenarios F & G: Independent WhatsApp Business numbers route strictly via phone_number_id & own token');
    }

    // Scenario H: Duplicate webhook retries deduplicated BEFORE AI/send
    {
      const dupPayload = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            messaging: [
              {
                sender: { id: 'cust_101' },
                recipient: { id: 'page_A1' },
                timestamp: Date.now(),
                message: { mid: 'm_a1_1', text: 'iPhone 15 dam koto?' },
              },
            ],
          },
        ],
      });
      const beforeAi = aiCalls.length;
      const beforeFetch = fetchCalls.length;
      const resDup = await processMetaWebhookPost(
        { rawBody: dupPayload, signatureHeader: signWebhookPayload(dupPayload), clientIp: '1.1.1.7' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resDup.data.handled, 0);
      assert.equal(aiCalls.length, beforeAi);
      assert.equal(fetchCalls.length, beforeFetch);
      pass('Scenario H: Duplicate webhooks are deduplicated before AI call and Meta Graph send');
    }

    // Scenario I: Expired/invalid token logs REPLY_SEND_FAILED with Meta error details & zero token leakage
    {
      forceNextGraphFailure = {
        status: 401,
        body: {
          error: {
            message: 'Error validating access token: Session has expired (EAATOKEN_PAGE_A1_SECRET_111111111111)',
            code: 190,
            error_subcode: 463,
            fbtrace_id: 'AbCdEf123456',
          },
        },
      };
      const failPayload = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            messaging: [
              {
                sender: { id: 'cust_109' },
                recipient: { id: 'page_A1' },
                timestamp: Date.now(),
                message: { mid: 'm_a1_fail_1', text: 'Test expired token' },
              },
            ],
          },
        ],
      });
      const resFail = await processMetaWebhookPost(
        { rawBody: failPayload, signatureHeader: signWebhookPayload(failPayload), clientIp: '1.1.1.8' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resFail.data.handled, 0);
      assert.equal(resFail.data.deliveryFailed, 1);
      const diagEvents = await getDiagnosticEvents();
      const failedEvent = diagEvents.find((e) => e.stage === 'REPLY_SEND_FAILED');
      assert.ok(failedEvent, 'Expected REPLY_SEND_FAILED diagnostic event');
      assert.equal(failedEvent.httpStatus, 401);
      assert.equal(failedEvent.errorCode, '190');
      assert.equal(failedEvent.errorSubcode, '463');
      assert.equal(failedEvent.fbtraceId, 'AbCdEf123456');
      assert.ok(!failedEvent.detail.includes('EAATOKEN_PAGE_A1_SECRET'), 'Token must be redacted from logs');
      pass('Scenario I: Invalid token failure logged with status/code/subcode/fbtraceId and zero token leakage');
    }

    // Scenario J: Firestore unavailable refuses volatile memory routing
    {
      setFirebaseAdminUnavailableForTest(true);
      const outagePayload = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'page_A1',
            messaging: [
              {
                sender: { id: 'cust_110' },
                recipient: { id: 'page_A1' },
                timestamp: Date.now(),
                message: { mid: 'm_a1_outage_1', text: 'Outage check' },
              },
            ],
          },
        ],
      });
      const beforeFetch = fetchCalls.length;
      const resOutage = await processMetaWebhookPost(
        { rawBody: outagePayload, signatureHeader: signWebhookPayload(outagePayload), clientIp: '1.1.1.9' },
        { runAiChat: stubRunAiChat }
      );
      assert.equal(resOutage.data.handled, 0);
      assert.equal(fetchCalls.length, beforeFetch);
      setFirebaseAdminUnavailableForTest(false);
      pass('Scenario J: Firestore unavailability refuses volatile memory fallback');
    }

    console.log('\n=== PART 2: AI KNOWLEDGE TRAINING, PRODUCT RETRIEVAL & SMART HUMAN HANDOFF (SCENARIOS K–P) ===');

    const shopABiz = buildBusinessContextFromTenantWorkspace(
      {
        businessName: 'Alpha Gadgets BD',
        botName: 'Alpha Assistant',
        workPoints: ['Smartphones & Apple Accessories', 'Nationwide Home Delivery'],
        knowledgeText: [
          'Products:',
          '- iPhone 15 Pro Max (256GB): ৳1,45,000 | In Stock | Natural Titanium | 1 Year Apple Warranty',
          '- AirPods Pro 2nd Gen (USB-C): ৳26,500 | In Stock | ৳1,500 Eid Discount available',
          '- Samsung S24 Ultra (512GB): ৳1,38,000 | Out of Stock (restocking next week)',
        ].join('\n'),
        knowledgeItems: [
          {
            title: 'Delivery Charge Policy',
            category: 'policy',
            content: 'Inside Dhaka ৳80 (24 hours), Outside Dhaka ৳150 (2-3 days). Cash on Delivery available.',
            source: 'manual',
          },
        ],
        autoLearnKnowledge: true,
        websiteUrl: 'https://alphagadgets.bd',
        websiteKnowledgeText: '',
        businessIdentity: {
          businessName: 'Alpha Gadgets BD',
          businessDescription: 'Authorized Apple & flagship smartphone retailer in Dhaka.',
          websiteUrl: 'https://alphagadgets.bd',
          businessCategory: 'Electronics',
          contactInformation: '',
          ownerName: 'Md. Karim Uddin',
          shopAddress: 'Shop 402, Level 4, Bashundhara City, Dhaka',
          businessPhone: '01711-223344',
          businessEmail: 'sales@alphagadgets.bd',
          openingHours: 'Sat–Thu, 10:00 AM – 8:30 PM (Tuesday Closed)',
          botName: 'Alpha Assistant',
          botDescription: 'Helps customers check product prices, specs, and availability.',
        },
        facebookPage: { connected: true, pageName: 'Alpha Gadgets Page', pageCategory: 'Electronics' },
        messenger: { connected: true },
        whatsapp: { connected: true, displayPhone: '+8801711223344', verifiedName: 'Alpha Gadgets BD' },
      },
      'messenger'
    ) as MirrorBotBusinessContext;

    const shopBBiz = buildBusinessContextFromTenantWorkspace(
      {
        businessName: 'Beta Fashion House',
        botName: 'Beta Stylist',
        workPoints: ['Premium Winter Hoodies & Panjabis'],
        knowledgeText:
          '- Black Heavyweight Hoodie (Sizes M, L, XL): ৳1,650 | In Stock | 350 GSM 100% Cotton Fleece',
        knowledgeItems: [],
        autoLearnKnowledge: true,
        websiteUrl: '',
        websiteKnowledgeText: '',
        businessIdentity: {
          businessName: 'Beta Fashion House',
          businessDescription: 'Trendy streetwear and ethnic wear brand.',
          websiteUrl: '',
          businessCategory: 'Fashion',
          contactInformation: '',
          ownerName: 'Nusrat Jahan',
          shopAddress: '', // Intentionally blank
          businessPhone: '01899-556677',
          businessEmail: '', // Intentionally blank
          openingHours: 'Daily 11:00 AM – 10:00 PM',
          botName: 'Beta Stylist',
          botDescription: 'Clothing assistant',
        },
        facebookPage: { connected: true, pageName: 'Beta Fashion Page', pageCategory: 'Fashion' },
        messenger: { connected: true },
        whatsapp: { connected: false, displayPhone: '', verifiedName: '' },
      },
      'messenger'
    ) as MirrorBotBusinessContext;

    // Scenario K: Mixed greeting + product price question ("Hi, iPhone 15 Pro Max er dam koto?")
    {
      const q = 'Hi, iPhone 15 Pro Max er dam koto?';
      assert.equal(isPureGreetingMessage(q), false, 'Greeting + product question must NOT be treated as pure greeting');
      assert.equal(isPureGreetingMessage('Hi'), true, 'Pure "Hi" should be classified as pure greeting');
      assert.equal(isPureGreetingMessage('আসসালামু আলাইকুম'), true, 'Pure Bangla greeting should be classified as pure greeting');

      const retrieval = retrieveRelevantKnowledge(shopABiz, q);
      assert.ok(retrieval.matchedChunks.length > 0, 'Expected product retrieval match');
      assert.ok(
        retrieval.matchedChunks[0].chunk.content.includes('1,45,000'),
        'Top match must contain iPhone 15 Pro Max price ৳1,45,000'
      );

      let capturedPrompt = '';
      const chatRes = await processMirrorBotChat(
        { business: shopABiz, message: q },
        '10.0.0.1',
        {
          generateContent: async (params: any) => {
            capturedPrompt = String(params?.config?.systemInstruction || '');
            return {
              modelUsed: 'gemini-4-hydrogen',
              response: {
                text: JSON.stringify({
                  replies: ['iPhone 15 Pro Max (256GB)-এর দাম ৳১,৪৫,০০০ এবং এটি স্টকে আছে (১ বছরের Apple Warranty সহ)।'],
                  needsHumanWait: false,
                  orderStage: 'interested',
                  imageObserved: '',
                  capturedOrder: { customerName: '', phone: '', address: '', productSummary: '', priceNote: '' },
                  suggestedKnowledge: { shouldSave: false, title: '', category: 'product', content: '' },
                }),
              } as any,
            };
          },
        }
      );
      assert.equal(chatRes.status, 200);
      assert.ok(
        capturedPrompt.includes('RETRIEVED RELEVANT BUSINESS & PRODUCT MATCHES'),
        'System prompt must include retrieved product matches block'
      );
      assert.ok(capturedPrompt.includes('1,45,000'), 'System prompt must inject exact matched price');
      assert.equal(chatRes.data.needsHumanWait, false);
      assert.ok(chatRes.data.replies?.[0].includes('১,৪৫,০০০'));
      pass('Scenario K: Product & price question retrieves exact product line and injects it into AI prompt (not greeting-only)');
    }

    // Scenario L: Product availability & specs question
    {
      const q = 'Black XL hoodie ki stock e ache? Fabric kemon?';
      const retrieval = retrieveRelevantKnowledge(shopBBiz, q);
      assert.ok(retrieval.matchedChunks.length > 0);
      assert.ok(retrieval.matchedChunks[0].chunk.content.includes('350 GSM'));
      assert.ok(retrieval.matchedChunks[0].chunk.content.includes('1,650'));
      pass('Scenario L: Product availability & fabric specs query matches exact hoodie record');
    }

    // Scenario M: Bengali shop address & opening hours question
    {
      const q = 'আপনাদের দোকানের ঠিকানা ও খোলা থাকার সময় কী?';
      assert.equal(detectCustomerLanguage(q), 'bn');
      assert.equal(shopABiz.openingHours, 'Sat–Thu, 10:00 AM – 8:30 PM (Tuesday Closed)');
      const retrieval = retrieveRelevantKnowledge(shopABiz, q);
      assert.ok(
        retrieval.matchedChunks.some((m) => m.chunk.content.includes('Bashundhara City')),
        'Must retrieve saved shopAddress'
      );
      assert.ok(
        retrieval.matchedChunks.some((m) => m.chunk.content.includes('10:00 AM – 8:30 PM')),
        'Must retrieve saved openingHours'
      );
      const prompt = buildUnifiedMirrorBotSystemPrompt(shopABiz, false, retrieval);
      assert.ok(prompt.includes('Shop Owner\'s Name: Md. Karim Uddin'));
      assert.ok(prompt.includes('Shop Address / Location: Shop 402, Level 4, Bashundhara City, Dhaka'));
      assert.ok(prompt.includes('Opening Hours: Sat–Thu, 10:00 AM – 8:30 PM (Tuesday Closed)'));
      pass('Scenario M: Bengali address & opening hours query retrieves saved shopAddress & openingHours');
    }

    // Scenario N: Strict cross-tenant knowledge isolation
    {
      const retrievalB = retrieveRelevantKnowledge(shopBBiz, 'iPhone 15 Pro Max dam koto?');
      const promptB = buildUnifiedMirrorBotSystemPrompt(shopBBiz, false, retrievalB);
      assert.ok(!promptB.includes('iPhone 15 Pro Max'), 'Shop B prompt must NEVER contain Shop A products');
      assert.ok(!promptB.includes('01711-223344'), 'Shop B prompt must NEVER contain Shop A phone');
      assert.ok(!promptB.includes('Bashundhara City'), 'Shop B prompt must NEVER contain Shop A address');
      assert.ok(!promptB.includes('Md. Karim Uddin'), 'Shop B prompt must NEVER contain Shop A owner');
      pass('Scenario N: Strict cross-tenant isolation — zero Shop A products or contacts leak into Shop B');
    }

    // Scenario O: Smart Human Handoff in Bengali — deterministic contact block with ONLY saved fields (no email when empty)
    {
      const shopWithoutEmail: MirrorBotBusinessContext = {
        ...shopABiz,
        businessIdentity: {
          ...shopABiz.businessIdentity,
          businessEmail: '', // Email intentionally not saved
        },
      };
      const chatRes = await processMirrorBotChat(
        { business: shopWithoutEmail, message: 'আপনারা কি হেলিকপ্টার ভাড়া দেন?' },
        '10.0.0.2',
        {
          generateContent: async () => ({
            modelUsed: 'gemini-4-hydrogen',
            response: {
              text: JSON.stringify({
                replies: ['Sorry, please check with our team.'],
                needsHumanWait: true,
                orderStage: 'human_handoff',
                imageObserved: '',
                capturedOrder: { customerName: '', phone: '', address: '', productSummary: '', priceNote: '' },
                suggestedKnowledge: { shouldSave: true, title: 'Helicopter', category: 'faq', content: 'No' },
              }),
            } as any,
          }),
        }
      );

      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.data.needsHumanWait, true);
      assert.equal(chatRes.data.orderStage, 'human_handoff');
      assert.equal(chatRes.data.suggestedKnowledge, null, 'Auto-learn must NOT save knowledge during handoff');
      const reply = chatRes.data.replies?.[0] || '';
      assert.ok(
        reply.includes(
          'দুঃখিত, এই বিষয়টি সম্পর্কে আমি সঠিক তথ্য দিতে পারছি না। বিস্তারিত জানতে সরাসরি আমাদের দোকানে যোগাযোগ করুন।'
        ),
        'Must contain exact polite Bengali handoff message'
      );
      assert.ok(reply.includes('📞 ফোন: 01711-223344'), 'Must include saved phone');
      assert.ok(reply.includes('👤 মালিক: Md. Karim Uddin'), 'Must include saved owner name');
      assert.ok(reply.includes('📍 ঠিকানা: Shop 402, Level 4, Bashundhara City, Dhaka'), 'Must include saved address');
      assert.ok(!reply.includes('📧 ইমেইল'), 'Must OMIT unsaved email field');
      pass('Scenario O: Smart Human Handoff (Bengali) outputs exact apology + saved Phone/Owner/Address and omits blank Email');
    }

    // Scenario P: Smart Human Handoff in English — partial saved profile (Phone & Owner ONLY, zero fabricated Address/Email)
    {
      const chatRes = await processMirrorBotChat(
        { business: shopBBiz, message: 'Do you offer custom industrial embroidery for 5000 uniforms?' },
        '10.0.0.3',
        {
          generateContent: async () => ({
            modelUsed: 'gemini-4-hydrogen',
            response: {
              text: JSON.stringify({
                replies: ['Please contact us.'],
                needsHumanWait: true,
                orderStage: 'human_handoff',
                imageObserved: '',
                capturedOrder: { customerName: '', phone: '', address: '', productSummary: '', priceNote: '' },
                suggestedKnowledge: { shouldSave: false, title: '', category: 'faq', content: '' },
              }),
            } as any,
          }),
        }
      );

      assert.equal(chatRes.status, 200);
      assert.equal(chatRes.data.needsHumanWait, true);
      assert.equal(chatRes.data.orderStage, 'human_handoff');
      const reply = chatRes.data.replies?.[0] || '';
      assert.ok(
        reply.includes(
          "I’m sorry, but I’m unable to provide accurate information about this at the moment. Please contact the shop directly for assistance."
        ),
        'Must contain exact polite English handoff message'
      );
      assert.ok(reply.includes('📞 Phone: 01899-556677'), 'Must include saved phone');
      assert.ok(reply.includes('👤 Owner: Nusrat Jahan'), 'Must include saved owner');
      assert.ok(!reply.includes('📍 Address'), 'Must NOT fabricate unsaved address');
      assert.ok(!reply.includes('📧 Email'), 'Must NOT fabricate unsaved email');

      // Also verify completely empty contact profile outputs ONLY apology without placeholders
      const emptyContactHandoff = buildSmartHumanHandoffMessage(
        { phone: '', ownerName: '', address: '', email: '', openingHours: '', fallbackContact: '' },
        'en'
      );
      assert.equal(
        emptyContactHandoff,
        "I’m sorry, but I’m unable to provide accurate information about this at the moment. Please contact the shop directly for assistance."
      );
      pass('Scenario P: Smart Human Handoff (English) outputs exact apology + ONLY saved Phone/Owner with zero fabrication');
    }

    // Scenario Q: Multi-Page persistence across cold starts + save_profile NEVER disconnects connected Pages
    {
      const uidMulti = 'uid_multi_persist';
      await saveWorkspaceByUid(uidMulti, (c) => ({
        ...c,
        businessName: 'MultiPage Empire',
        botName: 'EmpireBot',
        autoReplyEnabled: true,
      }));
      await upsertChannelConnection({
        uid: uidMulti,
        channel: 'facebook_page',
        externalId: 'PAGE_MULTI_1',
        displayName: 'Empire Dhaka',
        category: 'Shopping',
        accessToken: 'EAATOKEN_MULTI_1',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'messaging_postbacks', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });
      await upsertChannelConnection({
        uid: uidMulti,
        channel: 'facebook_page',
        externalId: 'PAGE_MULTI_2',
        displayName: 'Empire Chattogram',
        category: 'Shopping',
        accessToken: 'EAATOKEN_MULTI_2',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'messaging_postbacks', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });

      // Simulate serverless cold start + subsequent business profile update
      resetMetaStoreMemoryCaches();
      const updatedWs = await saveWorkspaceByUid(uidMulti, (c) => ({
        ...c,
        businessName: 'MultiPage Empire Updated',
        knowledgeText: 'Sneakers: ৳2,990',
      }));
      const safe = toSafeWorkspace(updatedWs);
      assert.equal(safe.facebookPages.length, 2, 'Both connected Pages must survive cold start + profile save');
      assert.ok(safe.facebookPages.every((p) => p.status === 'connected' && Boolean(p.createdAt) && Boolean(p.updatedAt)));
      assert.equal(safe.facebookPage.connected, true);
      pass('Scenario Q: Multi-Page connections persist across cold starts and business profile saves');
    }

    // Scenario R: Independent Messenger vs Feed subscription — Messenger works even when Feed fails
    {
      const prevFetch = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const bodyStr = typeof init?.body === 'string' ? init.body : '';
        if (url.includes('/subscribed_apps')) {
          if (bodyStr.includes('feed')) {
            return new Response(
              JSON.stringify({
                error: { code: 200, message: 'Missing pages_manage_engagement for feed' },
              }),
              { status: 400, headers: { 'Content-Type': 'application/json' } }
            );
          }
          return new Response(JSON.stringify({ success: true }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return prevFetch(input, init);
      }) as typeof fetch;

      try {
        const sub = await subscribeFacebookPageWebhook('PAGE_PARTIAL_1', 'EAATOKEN_PARTIAL_1');
        assert.equal(sub.subscribed, true, 'Messenger subscription should succeed');
        assert.equal(sub.messagesSubscribed, true, 'messagesSubscribed must be true');
        assert.equal(sub.feedSubscribed, false, 'feedSubscribed must accurately be false');
        assert.ok(sub.feedErrorMessage?.includes('pages_manage_engagement'));

        await upsertChannelConnection({
          uid: 'uid_partial',
          channel: 'facebook_page',
          externalId: 'PAGE_PARTIAL_1',
          displayName: 'Partial Sub Shop',
          accessToken: 'EAATOKEN_PARTIAL_1',
          status: 'connected',
          messengerEnabled: true,
          commentsEnabled: true,
          webhookSubscription: {
            subscribed: sub.subscribed,
            fields: sub.fields,
            messagesSubscribed: sub.messagesSubscribed,
            feedSubscribed: sub.feedSubscribed,
            checkedAt: new Date().toISOString(),
            feedErrorMessage: sub.feedErrorMessage,
          },
        });
      } finally {
        globalThis.fetch = prevFetch;
      }

      // Verify Messenger DM triggers reply while Comment webhook is skipped (feedSubscribed=false)
      let aiCalled = 0;
      const commentRaw = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'PAGE_PARTIAL_1',
            changes: [
              {
                field: 'feed',
                value: {
                  item: 'comment',
                  verb: 'add',
                  comment_id: 'CMT_SKIP_1',
                  from: { id: 'USER_99', name: 'Tester' },
                  message: 'Price?',
                },
              },
            ],
          },
        ],
      });
      const commentRes = await processMetaWebhookPost(
        { rawBody: commentRaw, signatureHeader: signWebhookPayload(commentRaw), clientIp: '1.1.1.1' },
        {
          runAiChat: async () => {
            aiCalled += 1;
            return { status: 200, data: { replies: ['Should not send'] } } as any;
          },
        }
      );
      assert.equal(commentRes.data.handled, 0, 'Comment must NOT send when feedSubscribed=false');
      assert.equal(aiCalled, 0, 'AI must not even be called when feedSubscribed=false');
      pass('Scenario R: Separate Messenger vs Feed subscription keeps Messenger active without silently breaking or faking Feed');
    }

    // Scenario S: Meta 401/190 on send marks token_error WITHOUT deleting or disconnecting the Page
    {
      const uidTok = 'uid_token_err';
      await upsertChannelConnection({
        uid: uidTok,
        channel: 'facebook_page',
        externalId: 'PAGE_TOK_ERR',
        displayName: 'Expired Token Shop',
        accessToken: 'EAATOKEN_EXPIRED_190',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'messaging_postbacks', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });

      forceNextGraphFailure = {
        status: 401,
        body: {
          error: {
            code: 190,
            error_subcode: 463,
            message: 'Error validating access token: Session has expired.',
            fbtrace_id: 'TRACE_190_TEST',
          },
        },
      };

      const raw = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'PAGE_TOK_ERR',
            messaging: [
              {
                sender: { id: 'PSID_TOK_1' },
                timestamp: Date.now(),
                message: { mid: 'mid_tok_err_1', text: 'Hello' },
              },
            ],
          },
        ],
      });
      const res = await processMetaWebhookPost(
        { rawBody: raw, signatureHeader: signWebhookPayload(raw), clientIp: '1.1.1.2' },
        {
          runAiChat: async () => ({ status: 200, data: { replies: ['Hello from Expired Shop!'] } }) as any,
        }
      );
      assert.equal(res.data.deliveryFailed, 1);

      resetMetaStoreMemoryCaches();
      const conns = await listConnectionsForUid(uidTok);
      assert.equal(conns.length, 1, 'Connection must NOT be deleted on Meta 401/190 error');
      assert.equal(conns[0].status, 'token_error', 'Connection status must transition to token_error');
      assert.notEqual(conns[0].status, 'disconnected', 'Must NOT auto-disconnect on token error');
      pass('Scenario S: Meta 401/190 error marks connection as token_error without deleting or disconnecting it');
    }

    // Scenario T: Legacy single-Page idempotent migration
    {
      const uidLegacy = 'uid_legacy_shop';
      await mockDb.setDoc('mirrorbot_channel_secrets', uidLegacy, {
        uid: uidLegacy,
        businessName: 'Legacy Corner Shop',
        botName: 'LegacyBot',
        autoReplyEnabled: true,
        facebookPage: {
          connected: true,
          pageId: 'PAGE_LEGACY_777',
          pageName: 'Legacy Corner Page',
          pageCategory: 'Retail',
          connectedAt: '2026-01-10T10:00:00.000Z',
          webhookSubscribed: true,
          pageAccessToken: 'EAATOKEN_LEGACY_777',
        },
        messenger: {
          connected: true,
          pageId: 'PAGE_LEGACY_777',
          pageName: 'Legacy Corner Page',
          connectedAt: '2026-01-10T10:00:00.000Z',
          webhookSubscribed: true,
        },
        updatedAt: new Date().toISOString(),
      });

      resetMetaStoreMemoryCaches();
      const mig1 = await migrateLegacyConnectionsForUid(uidLegacy);
      const mig2 = await migrateLegacyConnectionsForUid(uidLegacy);
      assert.equal(mig1.length, 1, 'First migration should create 1 migrated Page connection');
      assert.equal(mig2.length, 1, 'Second migration must be idempotent (still 1, no duplicates)');
      assert.equal(mig1[0].externalId, 'PAGE_LEGACY_777');
      assert.equal(mig1[0].status, 'connected');

      const resolved = await resolveConnectionByPageId('PAGE_LEGACY_777');
      assert.equal(resolved.ok, true, 'Migrated legacy Page must route via resolveConnectionByPageId');
      assert.equal(resolved.uid, uidLegacy);
      assert.equal(resolved.accessToken, 'EAATOKEN_LEGACY_777');
      const ws = await getWorkspaceByUid(uidLegacy);
      assert.equal(ws.facebookPages.length, 1);
      pass('Scenario T: Legacy single-Page connection migrates idempotently and routes webhooks cleanly');
    }

    // Scenario U: Messenger postback + Facebook Comment deduplication
    {
      const uidPostback = 'uid_postback_dedup';
      await upsertChannelConnection({
        uid: uidPostback,
        channel: 'facebook_page',
        externalId: 'PAGE_PB_1',
        displayName: 'Postback Shop',
        accessToken: 'EAATOKEN_PB_1',
        status: 'connected',
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: true,
          fields: ['messages', 'messaging_postbacks', 'feed'],
          messagesSubscribed: true,
          feedSubscribed: true,
          checkedAt: new Date().toISOString(),
        },
      });

      let pbPromptSeen = '';
      const pbRaw = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'PAGE_PB_1',
            messaging: [
              {
                sender: { id: 'PSID_PB_1' },
                timestamp: 1730000001,
                postback: { mid: 'pb_mid_1', title: 'Check Prices', payload: 'GET_PRICES' },
              },
            ],
          },
        ],
      });
      const pbRes = await processMetaWebhookPost(
        { rawBody: pbRaw, signatureHeader: signWebhookPayload(pbRaw), clientIp: '1.1.1.3' },
        {
          runAiChat: async (p) => {
            pbPromptSeen = p.message;
            return { status: 200, data: { replies: ['Here are our prices!'] } } as any;
          },
        }
      );
      assert.equal(pbRes.data.handled, 1, 'Messenger postback must be handled');
      assert.equal(pbPromptSeen, 'Check Prices');

      // Comment deduplication: send exact same comment_id twice -> AI runs only once!
      let commentAiRuns = 0;
      const cmtRaw = JSON.stringify({
        object: 'page',
        entry: [
          {
            id: 'PAGE_PB_1',
            changes: [
              {
                field: 'feed',
                value: {
                  item: 'comment',
                  verb: 'add',
                  comment_id: 'CMT_DEDUP_555',
                  from: { id: 'USER_DEDUP', name: 'Customer' },
                  message: 'Available?',
                },
              },
            ],
          },
        ],
      });
      const c1 = await processMetaWebhookPost(
        { rawBody: cmtRaw, signatureHeader: signWebhookPayload(cmtRaw), clientIp: '1.1.1.3' },
        {
          runAiChat: async () => {
            commentAiRuns += 1;
            return { status: 200, data: { replies: ['Yes, available!'] } } as any;
          },
        }
      );
      const c2 = await processMetaWebhookPost(
        { rawBody: cmtRaw, signatureHeader: signWebhookPayload(cmtRaw), clientIp: '1.1.1.3' },
        {
          runAiChat: async () => {
            commentAiRuns += 1;
            return { status: 200, data: { replies: ['Duplicate should never send'] } } as any;
          },
        }
      );
      assert.equal(c1.data.handled, 1);
      assert.equal(c2.data.handled, 0, 'Duplicate comment webhook must be blocked');
      assert.equal(commentAiRuns, 1, 'AI must execute exactly once for duplicate comment delivery');
      pass('Scenario U: Messenger postback replies work and duplicate Facebook comment webhooks are blocked');
    }

    // Scenario V: OAuth state round-trip, explicit META_OAUTH_REDIRECT_URI override, and token redaction
    {
      const prevRedirectEnv = process.env.META_OAUTH_REDIRECT_URI;
      try {
        process.env.META_OAUTH_REDIRECT_URI = 'https://mirrorbook.site/api/mirrorbot/meta-callback';
        const cb = resolveMetaCallbackUrl('https://some-preview.vercel.app');
        assert.equal(cb, 'https://mirrorbook.site/api/mirrorbot/meta-callback');

        const state = createOAuthState('uid_oauth_1', 'facebook', cb, '/mirrorbot');
        const consumed = consumeOAuthState(state);
        assert.ok(consumed);
        assert.equal(consumed.uid, 'uid_oauth_1');
        assert.equal(consumed.redirectUri, cb);
        assert.equal(consumed.returnPath, '/mirrorbot');
        // Tampered state must fail verification
        assert.equal(consumeOAuthState(`${state}tampered`), null);

        const redacted = redactSensitiveTokens(
          'Failed with Bearer EAASECRET12345678901234567890 and access_token=MY_SECRET_TOKEN_XYZ'
        );
        assert.ok(!redacted.includes('EAASECRET12345678901234567890'), 'EAA token must be redacted');
        assert.ok(!redacted.includes('MY_SECRET_TOKEN_XYZ'), 'access_token query value must be redacted');
      } finally {
        if (prevRedirectEnv === undefined) delete process.env.META_OAUTH_REDIRECT_URI;
        else process.env.META_OAUTH_REDIRECT_URI = prevRedirectEnv;
      }
      pass('Scenario V: Signed OAuth state round-trip, META_OAUTH_REDIRECT_URI override, and token redaction verified');
    }

    console.log(`\nALL ${passed} SCENARIOS PASSED!\n`);
  } finally {
    globalThis.fetch = originalFetch;
    setAdminStoreOverride(null);
    setFirebaseAdminUnavailableForTest(false);
    resetMetaStoreMemoryCaches();
  }
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});

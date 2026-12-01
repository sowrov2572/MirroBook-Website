import crypto from 'crypto';
import {
  buildBusinessContextFromTenantWorkspace,
  type MirrorBotPromptChannel,
} from '../../_lib/aiPromptBuilder.js';
import { processMirrorBotChat, type MirrorBotBusinessContext } from './chat.js';
import {
  appendTenantConversationHistory,
  claimWebhookEvent,
  getGraphApiVersion,
  getMetaFallbackPageId,
  getMetaVerifyToken,
  getOwnerFallbackWorkspace,
  getTenantConversationHistory,
  recordDiagnosticEvent,
  recordReplyLog,
  redactSensitiveTokens,
  resolveConnectionByPageId,
  resolveConnectionByWhatsAppPhoneId,
  updateChannelConnectionMetadata,
  updateWebhookEventStatus,
  type MirrorBotChannelConnection,
  type MirrorBotWorkspaceRecord,
} from '../../_lib/metaStore.js';

const MAX_WEBHOOK_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export interface WebhookRuntimeDeps {
  runAiChat?: typeof processMirrorBotChat;
}

interface MetaGraphSendResult {
  ok: boolean;
  httpStatus: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  fbtraceId?: string;
}

function safeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyMetaSignature(rawBody: string, signatureHeader?: string): boolean {
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  if (!appSecret) return false;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex');
  return safeEquals(expected, signatureHeader);
}

function isAllowedMetaMediaHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '169.254.169.254' ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
    host.includes(':')
  ) {
    return false;
  }

  return (
    host === 'graph.facebook.com' ||
    host === 'lookaside.fbsbx.com' ||
    host.endsWith('.fbcdn.net') ||
    host.endsWith('.fbsbx.com') ||
    host.endsWith('.facebook.com') ||
    host.endsWith('.whatsapp.net') ||
    host.endsWith('.cdninstagram.com')
  );
}

async function fetchMetaImageAsBase64(
  rawUrl: string,
  bearerToken?: string
): Promise<{ mimeType: string; base64Data: string } | null> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || !isAllowedMetaMediaHost(parsed.hostname)) {
      return null;
    }

    const headers: Record<string, string> = {};
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    const res = await fetch(parsed.toString(), { headers });
    if (!res.ok) return null;

    const rawMime = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const mimeType = ALLOWED_IMAGE_MIMES.has(rawMime) ? rawMime : 'image/jpeg';

    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_WEBHOOK_IMAGE_BYTES) {
      return null;
    }

    return {
      mimeType,
      base64Data: Buffer.from(arrayBuf).toString('base64'),
    };
  } catch {
    return null;
  }
}

async function fetchWhatsAppMediaImage(
  mediaId: string,
  waToken: string
): Promise<{ mimeType: string; base64Data: string } | null> {
  if (!mediaId || !waToken) return null;
  try {
    const version = getGraphApiVersion();
    const metaRes = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(mediaId)}`,
      { headers: { Authorization: `Bearer ${waToken}` } }
    );
    if (!metaRes.ok) return null;
    const metaJson: any = await metaRes.json().catch(() => null);
    const mediaUrl = typeof metaJson?.url === 'string' ? metaJson.url : '';
    if (!mediaUrl) return null;
    return await fetchMetaImageAsBase64(mediaUrl, waToken);
  } catch {
    return null;
  }
}

const MIRRORBOOK_DEFAULT_KNOWLEDGE = `MirrorBook is a creative studio and digital solutions agency. Its slogan is "Reflecting Creativity".
Official website: https://mirrorbook.site
Core services:
1. Graphic Design & Branding: social media posts, promotional creatives, brand identity, typography systems and marketing graphics.
2. Video Editing: commercial video editing, professional color grading, sound design and polished brand videos.
3. Reels & Short-form Video: editing for Facebook, Instagram, TikTok and YouTube Shorts, including hooks, captions and pacing.
4. Web Development: responsive websites, custom web applications and business-focused digital platforms.
5. AI & Software Solutions: custom AI automation workflows, Adobe plugin panels and productivity tools, including MirrorPOS and MirrorBot.
6. Digital Marketing & Advertising: campaign strategy, ad creatives, performance video variations and direct-response scripts.
Monthly service packages shown on the website:
- Monthly Graphic Design starts at ৳25,000/month and describes approximately 4 custom designs per day (about 120 per month).
- Monthly Video Editing & Reels starts at ৳25,000/month and describes approximately 2 edited reels per day (about 60 per month).
- Master Pack combines graphic design and video editing, listed at ৳45,000/month.
Other offerings include creative plugins/software, video-editing courses and tutorials.
For custom projects, exact quotations depend on the scope and requirements. Ask the customer what they need, their preferred platform, quantity, deadline and reference materials, then invite them to submit a project inquiry through https://mirrorbook.site/contact.
Do not invent prices, delivery dates, client names, guarantees, portfolio details, phone numbers or policies that are not explicitly provided. If a detail is unavailable, politely say the team will confirm it.`;

const MIRRORBOOK_DEFAULT_KNOWLEDGE_ITEMS = [
  {
    title: 'About MirrorBook',
    category: 'general',
    content:
      'MirrorBook is a creative studio and digital solutions agency. Slogan: Reflecting Creativity. Website: https://mirrorbook.site.',
  },
  {
    title: 'Graphic Design & Branding',
    category: 'product',
    content:
      'Social media posts, promotional creatives, brand identity, typography systems and marketing graphics.',
  },
  {
    title: 'Video Editing',
    category: 'product',
    content:
      'Commercial video editing, professional color grading, sound design and polished brand videos.',
  },
  {
    title: 'Reels & Short-form Video',
    category: 'product',
    content:
      'Editing for Facebook, Instagram, TikTok and YouTube Shorts, including hooks, captions and pacing.',
  },
  {
    title: 'Web Development',
    category: 'product',
    content: 'Responsive websites, custom web applications and business-focused digital platforms.',
  },
  {
    title: 'AI & Software Solutions',
    category: 'product',
    content:
      'Custom AI automation workflows, Adobe plugin panels and productivity tools, including MirrorPOS and MirrorBot.',
  },
  {
    title: 'Digital Marketing & Advertising',
    category: 'product',
    content:
      'Campaign strategy, ad creatives, performance video variations and direct-response scripts.',
  },
  {
    title: 'Monthly Graphic Design Package',
    category: 'offer',
    content:
      'Starts at ৳25,000/month. Website describes approximately 4 custom designs per day, around 120 per month.',
  },
  {
    title: 'Monthly Video Editing & Reels Package',
    category: 'offer',
    content:
      'Starts at ৳25,000/month. Website describes approximately 2 edited reels per day, around 60 per month.',
  },
  {
    title: 'Master Pack',
    category: 'offer',
    content: 'Graphic Design + Video Editing combined, listed at ৳45,000/month.',
  },
  {
    title: 'Project Inquiry',
    category: 'faq',
    content:
      'For a custom quotation, ask about project scope, platform, quantity, deadline and references. Direct customers to https://mirrorbook.site/contact.',
  },
];

function buildTenantBusinessContext(
  workspace: MirrorBotWorkspaceRecord,
  channel: MirrorBotPromptChannel,
  activeConnection?: MirrorBotChannelConnection
): MirrorBotBusinessContext {
  // Clone workspace with the specific active Page's displayName & category so Multi-Page
  // setups identify the exact Page receiving the message while using the shop's full saved
  // products, prices, owner details, opening hours, FAQs, website knowledge & AI personality.
  const pageScopedWorkspace: MirrorBotWorkspaceRecord =
    activeConnection && activeConnection.channel === 'facebook_page'
      ? {
          ...workspace,
          facebookPage: {
            ...workspace.facebookPage,
            connected: true,
            pageId: activeConnection.externalId,
            pageName: activeConnection.displayName || workspace.facebookPage.pageName,
            pageCategory: activeConnection.category || workspace.facebookPage.pageCategory,
          },
          messenger: {
            ...workspace.messenger,
            connected: activeConnection.messengerEnabled !== false,
            pageId: activeConnection.externalId,
            pageName: activeConnection.displayName || workspace.messenger.pageName,
          },
        }
      : activeConnection && activeConnection.channel === 'whatsapp'
        ? {
            ...workspace,
            whatsapp: {
              ...workspace.whatsapp,
              connected: true,
              phoneNumberId: activeConnection.externalId,
              displayPhone: activeConnection.displayPhone || workspace.whatsapp.displayPhone,
              verifiedName: activeConnection.displayName || workspace.whatsapp.verifiedName,
              wabaId: activeConnection.wabaId || workspace.whatsapp.wabaId,
            },
          }
        : workspace;

  const ctx = buildBusinessContextFromTenantWorkspace(
    pageScopedWorkspace,
    channel
  ) as MirrorBotBusinessContext;

  // MirrorBook seed knowledge is strictly limited to MirrorBook's own explicitly configured fallback Page.
  const configuredMirrorBookPageId = getMetaFallbackPageId();
  const activePageId = activeConnection?.externalId || pageScopedWorkspace.facebookPage.pageId;
  const isConfiguredMirrorBookPage = Boolean(
    configuredMirrorBookPageId && activePageId && activePageId === configuredMirrorBookPageId
  );

  if (isConfiguredMirrorBookPage) {
    const existingItems = Array.isArray(ctx.knowledgeItems) ? ctx.knowledgeItems : [];
    ctx.knowledgeItems = [
      ...existingItems,
      ...MIRRORBOOK_DEFAULT_KNOWLEDGE_ITEMS.filter(
        (seed) => !existingItems.some((item) => item.title.toLowerCase() === seed.title.toLowerCase())
      ),
    ].slice(0, 30);
    if (!ctx.knowledgeText?.includes('MirrorBook is a creative studio')) {
      ctx.knowledgeText = [ctx.knowledgeText, MIRRORBOOK_DEFAULT_KNOWLEDGE].filter(Boolean).join('\n\n');
    }
  }

  return ctx;
}

function buildFallbackMirrorBookContext(channel: MirrorBotPromptChannel): MirrorBotBusinessContext {
  return {
    businessName: 'MirrorBook',
    businessCategory: 'Creative Studio & Digital Solutions',
    whatYouWorkWith:
      'Graphic Design & Branding, Video Editing, Reels & Short-form Video, Web Development, AI & Software Solutions, Digital Marketing & Advertising',
    openingHours: '',
    deliveryInfo: 'Custom project delivery is confirmed according to scope and deadline.',
    codAvailable: false,
    supportPhone: '',
    botName: 'Mirror Bot',
    knowledgeText: MIRRORBOOK_DEFAULT_KNOWLEDGE,
    knowledgeItems: MIRRORBOOK_DEFAULT_KNOWLEDGE_ITEMS,
    autoLearnKnowledge: true,
    channel,
  };
}

function parseMetaGraphError(status: number, body: any, fallback: string): MetaGraphSendResult {
  const errObj = body?.error;
  return {
    ok: false,
    httpStatus: status,
    errorCode: errObj?.code !== undefined ? String(errObj.code) : undefined,
    errorSubcode: errObj?.error_subcode !== undefined ? String(errObj.error_subcode) : undefined,
    errorMessage: redactSensitiveTokens(
      typeof errObj?.message === 'string' && errObj.message.trim()
        ? errObj.message.trim()
        : fallback
    ).slice(0, 260),
    fbtraceId: typeof errObj?.fbtrace_id === 'string' ? errObj.fbtrace_id : undefined,
  };
}

async function handleMetaTokenErrorIfNeeded(params: {
  uid?: string;
  connectionId?: string;
  sendResult: MetaGraphSendResult;
}): Promise<void> {
  if (!params.uid || !params.connectionId) return;
  const nowIso = new Date().toISOString();
  const isTokenError =
    params.sendResult.httpStatus === 401 || params.sendResult.errorCode === '190';
  const safeErr = redactSensitiveTokens(
    params.sendResult.errorMessage || `Meta API error (${params.sendResult.errorCode || params.sendResult.httpStatus})`
  ).slice(0, 240);

  if (isTokenError) {
    // Mark status as token_error WITHOUT deleting or disconnecting the Page/WhatsApp connection!
    await updateChannelConnectionMetadata({
      uid: params.uid,
      connectionId: params.connectionId,
      updates: {
        status: 'token_error',
        tokenValid: false,
        tokenVerifiedAt: nowIso,
        tokenErrorCode: params.sendResult.errorCode || String(params.sendResult.httpStatus),
        tokenErrorSubcode: params.sendResult.errorSubcode || '',
        lastReplyStatus: 'failed',
        lastReplyFailureAt: nowIso,
        lastReplyError: safeErr,
        lastError: `Meta rejected access token (${params.sendResult.errorCode || params.sendResult.httpStatus}): ${safeErr}`,
      },
    }).catch(() => {});
  } else {
    await updateChannelConnectionMetadata({
      uid: params.uid,
      connectionId: params.connectionId,
      updates: {
        lastReplyStatus: 'failed',
        lastReplyFailureAt: nowIso,
        lastReplyError: safeErr,
      },
    }).catch(() => {});
  }
}

async function recordPageReplySuccessMetadata(params: {
  uid?: string;
  connectionId?: string;
}): Promise<void> {
  if (!params.uid || !params.connectionId) return;
  const nowIso = new Date().toISOString();
  await updateChannelConnectionMetadata({
    uid: params.uid,
    connectionId: params.connectionId,
    updates: {
      lastReplyStatus: 'sent',
      lastReplySuccessAt: nowIso,
      lastReplyError: '',
    },
  }).catch(() => {});
}

async function sendMessengerReply(
  recipientId: string,
  text: string,
  pageToken: string
): Promise<MetaGraphSendResult> {
  if (!pageToken || !recipientId || !text) {
    return { ok: false, httpStatus: 0, errorMessage: 'Missing recipientId, text, or pageToken.' };
  }
  try {
    const version = getGraphApiVersion();
    const response = await fetch(`https://graph.facebook.com/${version}/me/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${pageToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_type: 'RESPONSE',
        recipient: { id: recipientId },
        message: { text },
      }),
    });
    const body: any = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = parseMetaGraphError(response.status, body, `Meta Messenger API HTTP ${response.status}`);
      console.error('[mirrorbot-messenger] Meta API rejected reply:', {
        httpStatus: parsed.httpStatus,
        code: parsed.errorCode,
        subcode: parsed.errorSubcode,
        message: parsed.errorMessage,
        fbtraceId: parsed.fbtraceId,
      });
      return parsed;
    }
    return { ok: true, httpStatus: response.status };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      errorMessage: redactSensitiveTokens(String(err?.message || 'Network error')).slice(0, 220),
    };
  }
}

async function sendFacebookCommentReply(
  commentId: string,
  text: string,
  pageToken: string
): Promise<MetaGraphSendResult> {
  if (!pageToken || !commentId || !text) {
    return { ok: false, httpStatus: 0, errorMessage: 'Missing commentId, text, or pageToken.' };
  }
  try {
    const version = getGraphApiVersion();
    const response = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(commentId)}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pageToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: text }),
      }
    );
    const body: any = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = parseMetaGraphError(
        response.status,
        body,
        `Meta Comment Reply API HTTP ${response.status}`
      );
      console.error('[mirrorbot-comment-reply] Meta API rejected reply:', {
        httpStatus: parsed.httpStatus,
        code: parsed.errorCode,
        subcode: parsed.errorSubcode,
        message: parsed.errorMessage,
        fbtraceId: parsed.fbtraceId,
      });
      return parsed;
    }
    return { ok: true, httpStatus: response.status };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      errorMessage: redactSensitiveTokens(String(err?.message || 'Network error')).slice(0, 220),
    };
  }
}

async function sendWhatsAppReply(
  toNumber: string,
  text: string,
  waToken: string,
  phoneNumberId: string
): Promise<MetaGraphSendResult> {
  if (!waToken || !phoneNumberId || !toNumber || !text) {
    return { ok: false, httpStatus: 0, errorMessage: 'Missing WhatsApp send parameters.' };
  }
  try {
    const version = getGraphApiVersion();
    const response = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: toNumber,
          type: 'text',
          text: { body: text },
        }),
      }
    );
    const responseBody: any = await response.json().catch(() => null);
    if (!response.ok) {
      const parsed = parseMetaGraphError(
        response.status,
        responseBody,
        `Meta WhatsApp API HTTP ${response.status}`
      );
      console.error('[mirrorbot-whatsapp] Meta send API rejected reply:', {
        phoneNumberId,
        httpStatus: parsed.httpStatus,
        errorCode: parsed.errorCode,
        errorSubcode: parsed.errorSubcode,
        errorMessage: parsed.errorMessage,
        fbtraceId: parsed.fbtraceId,
      });
      return parsed;
    }
    return { ok: true, httpStatus: response.status };
  } catch (err: any) {
    const msg = redactSensitiveTokens(String(err?.message || 'Unknown network error')).slice(0, 200);
    console.error('[mirrorbot-whatsapp] Network error sending reply:', {
      phoneNumberId,
      message: msg,
    });
    return { ok: false, httpStatus: 0, errorMessage: msg };
  }
}

export async function processMetaWebhookGet(query: URLSearchParams): Promise<{
  status: number;
  body: string;
  contentType: string;
}> {
  const mode = query.get('hub.mode') || '';
  const token = query.get('hub.verify_token') || '';
  const challenge = query.get('hub.challenge') || '';
  const expectedToken = getMetaVerifyToken();
  const appSecretSet = Boolean((process.env.META_APP_SECRET || '').trim());

  // Direct browser health check (no Meta hub.mode handshake query)
  if (!mode) {
    return {
      status: 200,
      body: JSON.stringify({
        success: true,
        endpoint: 'Mirror Bot Meta Webhook',
        status: 'active',
        verifyTokenConfigured: Boolean(expectedToken),
        appSecretConfigured: appSecretSet,
        note: 'Paste this URL into Meta App Dashboard -> Webhooks (Page, Messenger, WhatsApp) and use your META_WEBHOOK_VERIFY_TOKEN.',
      }),
      contentType: 'application/json',
    };
  }

  if (!expectedToken) {
    return {
      status: 503,
      body: JSON.stringify({
        success: false,
        error: 'META_WEBHOOK_VERIFY_TOKEN is not configured on the server.',
      }),
      contentType: 'application/json',
    };
  }

  if (mode === 'subscribe' && token && safeEquals(token, expectedToken)) {
    return {
      status: 200,
      body: challenge,
      contentType: 'text/plain',
    };
  }

  return {
    status: 403,
    body: JSON.stringify({ success: false, error: 'Webhook verification token mismatch.' }),
    contentType: 'application/json',
  };
}

export async function processMetaWebhookPost(
  params: {
    rawBody: string;
    signatureHeader?: string;
    clientIp: string;
  },
  deps?: WebhookRuntimeDeps
): Promise<{ status: number; data: Record<string, any> }> {
  // Stage 1: WEBHOOK_RECEIVED (never logs raw body, tokens, or customer message text)
  let previewObject = 'unknown';
  let previewEntryCount = 0;
  let previewFirstEntryId: string | undefined;
  try {
    const parsedPreview = JSON.parse(params.rawBody || '{}');
    previewObject = String(parsedPreview?.object || 'unknown');
    if (Array.isArray(parsedPreview?.entry)) {
      previewEntryCount = parsedPreview.entry.length;
      const firstId = String(parsedPreview.entry[0]?.id || '').trim();
      if (firstId) previewFirstEntryId = firstId;
    }
  } catch {
    previewObject = 'invalid_json';
  }

  await recordDiagnosticEvent(
    {
      stage: 'WEBHOOK_RECEIVED',
      channel: previewObject === 'whatsapp_business_account' ? 'whatsapp' : 'messenger',
      pageId: previewFirstEntryId,
      externalId: previewFirstEntryId,
      success: true,
      detail: `Webhook POST received (object=${previewObject}, entries=${previewEntryCount})`,
    },
    false
  );

  // Stage 2: WEBHOOK_SIGNATURE_VALIDATED
  const signatureOk = verifyMetaSignature(params.rawBody, params.signatureHeader);
  await recordDiagnosticEvent(
    {
      stage: 'WEBHOOK_SIGNATURE_VALIDATED',
      channel: previewObject === 'whatsapp_business_account' ? 'whatsapp' : 'messenger',
      pageId: previewFirstEntryId,
      externalId: previewFirstEntryId,
      success: signatureOk,
      detail: signatureOk
        ? 'X-Hub-Signature-256 verified'
        : 'X-Hub-Signature-256 missing or invalid',
    },
    !signatureOk
  );

  if (!signatureOk) {
    return { status: 403, data: { success: false, error: 'Invalid webhook signature.' } };
  }

  let payload: any;
  try {
    payload = JSON.parse(params.rawBody || '{}');
  } catch {
    return { status: 400, data: { success: false, error: 'Invalid JSON payload.' } };
  }

  const runAiChat = deps?.runAiChat || processMirrorBotChat;
  let handled = 0;
  let deliveryFailed = 0;

  // 1. Multi-Tenant, Multi-Page Facebook Comments & Messenger DMs (Text + Photos + Postbacks)
  if (payload?.object === 'page' && Array.isArray(payload.entry)) {
    const fallbackPageToken = (process.env.META_PAGE_ACCESS_TOKEN || '').trim();
    const fallbackPageId = getMetaFallbackPageId();

    for (const entry of payload.entry) {
      const pageId = String(entry?.id || '').trim();
      if (!pageId) continue;

      const resolved = await resolveConnectionByPageId(pageId);
      const isConfiguredMirrorBookPage = Boolean(
        fallbackPageId && pageId === fallbackPageId && fallbackPageToken
      );

      if (!resolved.ok && !isConfiguredMirrorBookPage) {
        console.warn('[mirrorbot] Ignoring Page webhook without an active tenant connection:', {
          pageId,
          reason: resolved.reason || 'unknown',
        });
        // Stage 3: TENANT_RESOLVED (failed — persisted immediately so admin can diagnose unrouted customer Pages!)
        await recordDiagnosticEvent(
          {
            stage: 'TENANT_RESOLVED',
            channel: 'messenger',
            tenantUid: resolved.uid,
            connectionId: resolved.connection?.connectionId,
            pageId,
            externalId: pageId,
            success: false,
            errorCode: resolved.reason || 'route_not_found',
            detail: `Unrouted Page webhook (${resolved.reason || 'route_not_found'})`,
          },
          true
        );
        continue;
      }

      const workspace =
        resolved.ok && resolved.workspace
          ? resolved.workspace
          : isConfiguredMirrorBookPage
            ? await getOwnerFallbackWorkspace()
            : null;
      const connection = resolved.ok ? resolved.connection : undefined;
      const tenantUid = resolved.uid || workspace?.uid || 'owner_fallback';
      const connectionId = connection?.connectionId;

      // Stage 3: TENANT_RESOLVED (success)
      await recordDiagnosticEvent(
        {
          stage: 'TENANT_RESOLVED',
          channel: 'messenger',
          tenantUid,
          connectionId,
          pageId,
          externalId: pageId,
          success: true,
          detail: `Tenant resolved for Page ${pageId}`,
        },
        false
      );

      // Stage 4: CONNECTION_VALIDATED
      if (workspace && !workspace.autoReplyEnabled) {
        await recordDiagnosticEvent(
          {
            stage: 'CONNECTION_VALIDATED',
            channel: 'messenger',
            tenantUid,
            connectionId,
            pageId,
            externalId: pageId,
            success: false,
            errorCode: 'AUTO_REPLY_DISABLED',
            detail: `Workspace autoReplyEnabled is false for Page ${pageId}`,
          },
          true
        );
        continue;
      }

      await recordDiagnosticEvent(
        {
          stage: 'CONNECTION_VALIDATED',
          channel: 'messenger',
          tenantUid,
          connectionId,
          pageId,
          externalId: pageId,
          success: true,
          detail: `Connection validated (status=${connection?.status || 'fallback'})`,
        },
        false
      );

      // Stage 5: PAGE_TOKEN_VALIDATED
      // Strict token isolation: use ONLY this Page's own secret token.
      // Never borrow another Page's token or fall back to global env token for customer Pages.
      const pageToken =
        resolved.ok && resolved.accessToken
          ? resolved.accessToken
          : !resolved.ok && isConfiguredMirrorBookPage
            ? fallbackPageToken
            : '';
      if (!pageToken) {
        await recordDiagnosticEvent(
          {
            stage: 'PAGE_TOKEN_VALIDATED',
            channel: 'messenger',
            tenantUid,
            connectionId,
            pageId,
            externalId: pageId,
            success: false,
            errorCode: 'TOKEN_MISSING',
            detail: `Decrypted Page token missing for Page ${pageId}`,
          },
          true
        );
        continue;
      }

      await recordDiagnosticEvent(
        {
          stage: 'PAGE_TOKEN_VALIDATED',
          channel: 'messenger',
          tenantUid,
          connectionId,
          pageId,
          externalId: pageId,
          success: true,
          detail: `Page token loaded for ${connectionId || pageId}`,
        },
        false
      );

      // Respect independent per-Page channel toggles AND actual Meta subscription status
      const messengerToggleOn = connection
        ? connection.messengerEnabled !== false
        : isConfiguredMirrorBookPage;
      const messengerSubActive = connection?.webhookSubscription
        ? connection.webhookSubscription.messagesSubscribed !== false
        : true;
      const messengerEnabled = messengerToggleOn && messengerSubActive;

      const commentsToggleOn = connection
        ? connection.commentsEnabled !== false
        : isConfiguredMirrorBookPage;
      const feedSubActive = connection?.webhookSubscription
        ? connection.webhookSubscription.feedSubscribed !== false
        : true;
      const feedEnabled = commentsToggleOn && feedSubActive;

      const rawMessagingEvents = Array.isArray(entry?.messaging) ? entry.messaging : [];
      if (rawMessagingEvents.length > 0) {
        // Stage 6: MESSENGER_SUBSCRIPTION_VALIDATED
        await recordDiagnosticEvent(
          {
            stage: 'MESSENGER_SUBSCRIPTION_VALIDATED',
            channel: 'messenger',
            tenantUid,
            connectionId,
            pageId,
            externalId: pageId,
            success: messengerEnabled,
            errorCode: messengerEnabled
              ? undefined
              : !messengerToggleOn
                ? 'MESSENGER_TOGGLE_OFF'
                : 'MESSENGER_SUBSCRIPTION_INACTIVE',
            detail: messengerEnabled
              ? `Messenger subscription & toggle active for Page ${pageId}`
              : !messengerToggleOn
                ? `Messenger auto-reply toggle is turned OFF for Page ${pageId}`
                : `Messenger webhook (messages) is not verified subscribed for Page ${pageId}`,
          },
          !messengerEnabled
        );
      }

      // 1a. Messenger direct messages & postbacks (supports text + customer photos + postbacks)
      if (messengerEnabled) {
        const events = rawMessagingEvents;
        if (events.length > 0) {
          const messengerBusiness = workspace
            ? buildTenantBusinessContext(workspace, 'messenger', connection)
            : buildFallbackMirrorBookContext('messenger');

          for (const event of events) {
            const senderId = String(event?.sender?.id || '').trim();
            if (!senderId || event?.message?.is_echo || senderId === pageId) continue;

            const rawMsgText =
              typeof event?.message?.text === 'string' ? event.message.text.trim() : '';
            const postbackTitle =
              typeof event?.postback?.title === 'string' ? event.postback.title.trim() : '';
            const postbackPayload =
              typeof event?.postback?.payload === 'string' ? event.postback.payload.trim() : '';
            const msgText = rawMsgText || postbackTitle || postbackPayload;

            const attachments = Array.isArray(event?.message?.attachments)
              ? event.message.attachments
              : [];
            const imageAttachment = attachments.find(
              (att: any) => att?.type === 'image' && typeof att?.payload?.url === 'string'
            );

            if (!msgText && !imageAttachment) continue;

            // Meta may retry the same webhook delivery. Claim the event key BEFORE
            // generating or sending an AI reply so each message/postback is handled once.
            const messageId = String(event?.message?.mid || '').trim();
            const postbackMid = String(event?.postback?.mid || '').trim();
            const eventKey = messageId
              ? `messenger:${pageId}:${messageId}`
              : postbackMid
                ? `messenger_postback:${pageId}:${postbackMid}`
                : `messenger:${pageId}:${senderId}:${String(event?.timestamp || '')}:${msgText.slice(0, 80)}`;
            const claimed = await claimWebhookEvent(eventKey, {
              channel: 'messenger',
              pageId,
              tenantUid,
            });
            if (!claimed) {
              console.log('[mirrorbot-messenger] Skipping duplicate message event:', {
                pageId,
                hasMessageId: Boolean(messageId || postbackMid),
              });
              continue;
            }

            // Stage 7: MESSAGE_EXTRACTED (metadata only — NEVER customer message text)
            await recordDiagnosticEvent(
              {
                stage: 'MESSAGE_EXTRACTED',
                channel: 'messenger',
                tenantUid,
                connectionId,
                pageId,
                externalId: pageId,
                eventId: eventKey,
                success: true,
                detail: `Extracted Messenger ${postbackTitle || postbackPayload ? 'postback' : imageAttachment ? 'image' : 'text'} event`,
              },
              false
            );

            const image = imageAttachment
              ? await fetchMetaImageAsBase64(imageAttachment.payload.url)
              : null;

            if (!msgText && !image) continue;

            const historyKey = `${tenantUid}:page_${pageId}`;
            const history = getTenantConversationHistory(historyKey, 'messenger', senderId);

            // Stage 8: AI_REQUEST_STARTED
            const aiStartMs = Date.now();
            await recordDiagnosticEvent(
              {
                stage: 'AI_REQUEST_STARTED',
                channel: 'messenger',
                tenantUid,
                connectionId,
                pageId,
                externalId: pageId,
                eventId: eventKey,
                success: true,
                detail: `AI request started for ${messengerBusiness.businessName || 'workspace'}`,
              },
              false
            );

            const aiResult = await runAiChat(
              {
                business: messengerBusiness,
                message: msgText,
                image,
                history,
                fastWebhookMode: true,
              },
              params.clientIp
            );

            const aiDurationMs = Date.now() - aiStartMs;
            const aiOk = aiResult.status === 200 && Array.isArray(aiResult.data.replies);

            // Stage 9: AI_RESPONSE_RECEIVED
            await recordDiagnosticEvent(
              {
                stage: 'AI_RESPONSE_RECEIVED',
                channel: 'messenger',
                tenantUid,
                connectionId,
                pageId,
                externalId: pageId,
                eventId: eventKey,
                httpStatus: aiResult.status,
                durationMs: aiDurationMs,
                success: aiOk,
                detail: aiOk
                  ? `AI response received in ${aiDurationMs}ms`
                  : `AI response error (HTTP ${aiResult.status})`,
              },
              !aiOk
            );

            if (!aiOk) {
              const errMsg = redactSensitiveTokens(
                String(aiResult.data?.error || 'No AI reply returned')
              ).slice(0, 220);
              console.error('[mirrorbot-messenger] AI reply generation failed:', {
                pageId,
                status: aiResult.status,
                error: errMsg,
              });
              await updateWebhookEventStatus(eventKey, 'failed', errMsg);
              if (tenantUid && connectionId) {
                await updateChannelConnectionMetadata({
                  uid: tenantUid,
                  connectionId,
                  updates: {
                    lastReplyStatus: 'failed',
                    lastReplyFailureAt: new Date().toISOString(),
                    lastReplyError: `AI failed: ${errMsg}`,
                  },
                }).catch(() => {});
              }
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_FAILED',
                  channel: 'messenger',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: eventKey,
                  httpStatus: aiResult.status,
                  success: false,
                  errorCode: 'AI_GENERATION_FAILED',
                  detail: `AI generation failed (HTTP ${aiResult.status}): ${errMsg}`,
                },
                true
              );
              continue;
            }

            const combinedReply = aiResult.data.replies
              .map((reply) => String(reply || '').trim())
              .filter(Boolean)
              .join(' ')
              .trim();

            if (!combinedReply) continue;

            // Stage 10: REPLY_SEND_STARTED
            await recordDiagnosticEvent(
              {
                stage: 'REPLY_SEND_STARTED',
                channel: 'messenger',
                tenantUid,
                connectionId,
                externalId: pageId,
                pageId,
                eventId: eventKey,
                success: true,
                detail: `Sending Messenger reply for Page ${pageId}`,
              },
              false
            );

            const sendRes = await sendMessengerReply(senderId, combinedReply, pageToken);
            if (sendRes.ok) {
              handled += 1;
              appendTenantConversationHistory(
                historyKey,
                'messenger',
                senderId,
                msgText,
                [combinedReply],
                Boolean(image)
              );
              await updateWebhookEventStatus(eventKey, 'sent');
              await recordPageReplySuccessMetadata({ uid: tenantUid, connectionId });
              await recordReplyLog({
                tenantUid,
                connectionId,
                externalId: pageId,
                channel: 'messenger',
                senderId,
                senderName: `Messenger User (${senderId.slice(-4)})`,
                customerMessage: msgText || '[Photo]',
                hasImage: Boolean(image),
                botReply: combinedReply,
                status: 'sent',
              });
              // Stage 11: REPLY_SEND_SUCCESS
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_SUCCESS',
                  channel: 'messenger',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: eventKey,
                  httpStatus: sendRes.httpStatus,
                  success: true,
                  detail: `Messenger reply sent for Page ${pageId}`,
                },
                true
              );
            } else {
              deliveryFailed += 1;
              await handleMetaTokenErrorIfNeeded({ uid: tenantUid, connectionId, sendResult: sendRes });
              await updateWebhookEventStatus(eventKey, 'failed', sendRes.errorMessage);
              await recordReplyLog({
                tenantUid,
                connectionId,
                externalId: pageId,
                channel: 'messenger',
                senderId,
                senderName: `Messenger User (${senderId.slice(-4)})`,
                customerMessage: msgText || '[Photo]',
                hasImage: Boolean(image),
                botReply: combinedReply,
                status: 'failed',
                errorNote: sendRes.errorMessage,
              });
              // Stage 12: REPLY_SEND_FAILED
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_FAILED',
                  channel: 'messenger',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: eventKey,
                  httpStatus: sendRes.httpStatus,
                  success: false,
                  detail: `Messenger send failed: ${sendRes.errorMessage || 'unknown'}`,
                  errorCode: sendRes.errorCode,
                  errorSubcode: sendRes.errorSubcode,
                  fbtraceId: sendRes.fbtraceId,
                },
                true
              );
            }
          }
        }
      }

      // 1b. Facebook Page post comments (supports text + photo comments)
      if (feedEnabled) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        const commentChanges = changes.filter(
          (ch: any) =>
            ch?.field === 'feed' && ch?.value?.item === 'comment' && ch?.value?.verb === 'add'
        );

        if (commentChanges.length > 0) {
          const commentBusiness = workspace
            ? buildTenantBusinessContext(workspace, 'facebook_comment', connection)
            : buildFallbackMirrorBookContext('facebook_comment');

          for (const change of commentChanges) {
            const val = change?.value || {};
            const commentId = String(val.comment_id || '').trim();
            const messageText = typeof val.message === 'string' ? val.message.trim() : '';
            const photoUrl = typeof val.photo === 'string' ? val.photo.trim() : '';
            const fromId = String(val.from?.id || '').trim();
            const fromName = String(val.from?.name || 'Facebook User').trim().slice(0, 120);

            // Prevent infinite reply loop when Page itself posts a comment reply
            if (!commentId || (fromId && fromId === pageId)) {
              continue;
            }
            if (!messageText && !photoUrl) continue;

            // Deduplicate Meta comment webhook retries BEFORE AI call or Graph send
            const commentEventKey = `fb_comment:${pageId}:${commentId}`;
            const claimed = await claimWebhookEvent(commentEventKey, {
              channel: 'facebook_comment',
              pageId,
              tenantUid,
            });
            if (!claimed) {
              console.log('[mirrorbot-comment-reply] Skipping duplicate comment event:', {
                pageId,
                commentId,
              });
              continue;
            }

            const image = photoUrl ? await fetchMetaImageAsBase64(photoUrl) : null;
            if (!messageText && !image) continue;

            await recordDiagnosticEvent(
              {
                stage: 'MESSAGE_EXTRACTED',
                channel: 'facebook_comment',
                tenantUid,
                connectionId,
                externalId: pageId,
                pageId,
                eventId: commentEventKey,
                commentId,
                success: true,
                detail: `Extracted Facebook comment event (${image ? 'photo' : 'text'})`,
              },
              false
            );

            const commentAiStart = Date.now();
            await recordDiagnosticEvent(
              {
                stage: 'AI_REQUEST_STARTED',
                channel: 'facebook_comment',
                tenantUid,
                connectionId,
                externalId: pageId,
                pageId,
                eventId: commentEventKey,
                commentId,
                success: true,
                detail: `AI comment request started for ${commentBusiness.businessName || 'workspace'}`,
              },
              false
            );

            const aiResult = await runAiChat(
              {
                business: commentBusiness,
                message: messageText,
                image,
                history: [],
                fastWebhookMode: true,
              },
              params.clientIp
            );

            const commentAiMs = Date.now() - commentAiStart;
            const commentAiOk = aiResult.status === 200 && Array.isArray(aiResult.data.replies);

            await recordDiagnosticEvent(
              {
                stage: 'AI_RESPONSE_RECEIVED',
                channel: 'facebook_comment',
                tenantUid,
                connectionId,
                externalId: pageId,
                pageId,
                eventId: commentEventKey,
                commentId,
                httpStatus: aiResult.status,
                durationMs: commentAiMs,
                success: commentAiOk,
                detail: commentAiOk
                  ? `AI comment response received in ${commentAiMs}ms`
                  : `AI comment response error (HTTP ${aiResult.status})`,
              },
              !commentAiOk
            );

            if (!commentAiOk) {
              const errMsg = redactSensitiveTokens(
                String(aiResult.data?.error || 'No AI comment reply returned')
              ).slice(0, 220);
              await updateWebhookEventStatus(commentEventKey, 'failed', errMsg);
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_FAILED',
                  channel: 'facebook_comment',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: commentEventKey,
                  commentId,
                  success: false,
                  errorCode: 'AI_GENERATION_FAILED',
                  detail: `Comment AI generation failed: ${errMsg}`,
                },
                true
              );
              continue;
            }

            const combined = aiResult.data.replies
              .map((r) => String(r || '').trim())
              .filter(Boolean)
              .join(' ')
              .trim();
            if (!combined) continue;

            await recordDiagnosticEvent(
              {
                stage: 'REPLY_SEND_STARTED',
                channel: 'facebook_comment',
                tenantUid,
                connectionId,
                externalId: pageId,
                pageId,
                eventId: commentEventKey,
                commentId,
                success: true,
                detail: `Sending comment reply on Page ${pageId}`,
              },
              false
            );

            const sendRes = await sendFacebookCommentReply(commentId, combined, pageToken);
            if (sendRes.ok) {
              handled += 1;
              await updateWebhookEventStatus(commentEventKey, 'sent');
              await recordPageReplySuccessMetadata({ uid: tenantUid, connectionId });
              await recordReplyLog({
                tenantUid,
                connectionId,
                externalId: pageId,
                channel: 'facebook_comment',
                senderId: fromId || commentId,
                senderName: fromName,
                customerMessage: messageText || '[Photo Comment]',
                hasImage: Boolean(image),
                botReply: combined,
                status: 'sent',
              });
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_SUCCESS',
                  channel: 'facebook_comment',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: commentEventKey,
                  commentId,
                  httpStatus: sendRes.httpStatus,
                  success: true,
                  detail: `Comment reply posted on Page ${pageId}`,
                },
                true
              );
            } else {
              deliveryFailed += 1;
              await handleMetaTokenErrorIfNeeded({ uid: tenantUid, connectionId, sendResult: sendRes });
              await updateWebhookEventStatus(commentEventKey, 'failed', sendRes.errorMessage);
              await recordReplyLog({
                tenantUid,
                connectionId,
                externalId: pageId,
                channel: 'facebook_comment',
                senderId: fromId || commentId,
                senderName: fromName,
                customerMessage: messageText || '[Photo Comment]',
                hasImage: Boolean(image),
                botReply: combined,
                status: 'failed',
                errorNote: sendRes.errorMessage,
              });
              await recordDiagnosticEvent(
                {
                  stage: 'REPLY_SEND_FAILED',
                  channel: 'facebook_comment',
                  tenantUid,
                  connectionId,
                  externalId: pageId,
                  pageId,
                  eventId: commentEventKey,
                  commentId,
                  httpStatus: sendRes.httpStatus,
                  success: false,
                  detail: `Comment reply send failed: ${sendRes.errorMessage || 'unknown'}`,
                  errorCode: sendRes.errorCode,
                  errorSubcode: sendRes.errorSubcode,
                  fbtraceId: sendRes.fbtraceId,
                },
                true
              );
            }
          }
        }
      }
    }
  }

  // 2. Multi-Tenant WhatsApp Business Cloud API (Text + Customer Photos)
  if (payload?.object === 'whatsapp_business_account' && Array.isArray(payload.entry)) {
    const fallbackWaToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const fallbackWaPhoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();

    for (const entry of payload.entry) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const incomingPhoneId = String(change?.value?.metadata?.phone_number_id || '').trim();
        if (!incomingPhoneId) {
          console.warn('[mirrorbot-whatsapp] Missing metadata.phone_number_id; skipping event.');
          continue;
        }

        const resolved = await resolveConnectionByWhatsAppPhoneId(incomingPhoneId);
        const isConfiguredMirrorBookNumber = Boolean(
          fallbackWaPhoneId && incomingPhoneId === fallbackWaPhoneId && fallbackWaToken
        );

        // Strict tenant isolation: never borrow a global token for an unknown business number.
        if (!resolved.ok && !isConfiguredMirrorBookNumber) {
          console.warn('[mirrorbot-whatsapp] No tenant owns incoming business number; skipping:', {
            phoneNumberId: incomingPhoneId,
            reason: resolved.reason || 'route_not_found',
          });
          continue;
        }

        const workspace =
          resolved.ok && resolved.workspace
            ? resolved.workspace
            : isConfiguredMirrorBookNumber
              ? await getOwnerFallbackWorkspace()
              : null;
        const connection = resolved.ok ? resolved.connection : undefined;

        if (workspace && !workspace.autoReplyEnabled) {
          continue;
        }

        const waToken =
          resolved.ok && resolved.accessToken
            ? resolved.accessToken
            : !resolved.ok && isConfiguredMirrorBookNumber
              ? fallbackWaToken
              : '';
        if (!waToken) {
          console.error('[mirrorbot-whatsapp] Missing access token for receiving business number:', {
            phoneNumberId: incomingPhoneId,
          });
          continue;
        }

        const tenantUid = resolved.uid || workspace?.uid || 'owner_fallback';
        const connectionId = connection?.connectionId;

        const business: MirrorBotBusinessContext = workspace
          ? buildTenantBusinessContext(workspace, 'whatsapp', connection)
          : buildFallbackMirrorBookContext('whatsapp');

        const incoming = Array.isArray(change?.value?.messages) ? change.value.messages : [];
        const contactsMap = new Map<string, string>();
        if (Array.isArray(change?.value?.contacts)) {
          for (const c of change.value.contacts) {
            if (c?.wa_id && c?.profile?.name) {
              contactsMap.set(String(c.wa_id), String(c.profile.name));
            }
          }
        }

        for (const msg of incoming) {
          const from = String(msg?.from || '').trim();
          if (!from) continue;

          let textBody = '';
          let image: { mimeType: string; base64Data: string } | null = null;

          if (msg?.type === 'image' && msg?.image?.id) {
            textBody = typeof msg.image.caption === 'string' ? msg.image.caption.trim() : '';
            image = await fetchWhatsAppMediaImage(String(msg.image.id), waToken);
          } else if (typeof msg?.text?.body === 'string') {
            textBody = msg.text.body.trim();
          }

          if (!textBody && !image) continue;

          const waMessageId = String(msg?.id || '').trim();
          const waEventKey = waMessageId
            ? `whatsapp:${incomingPhoneId}:${waMessageId}`
            : `whatsapp:${incomingPhoneId}:${from}:${String(msg?.timestamp || '')}:${textBody.slice(0, 80)}`;
          const claimed = await claimWebhookEvent(waEventKey, {
            channel: 'whatsapp',
            pageId: incomingPhoneId,
            tenantUid,
          });
          if (!claimed) {
            console.log('[mirrorbot-whatsapp] Skipping duplicate message event:', {
              phoneNumberId: incomingPhoneId,
            });
            continue;
          }

          const historyKey = `${tenantUid}:wa_${incomingPhoneId}`;
          const history = getTenantConversationHistory(historyKey, 'whatsapp', from);

          const aiResult = await runAiChat(
            {
              business,
              message: textBody,
              image,
              history,
              fastWebhookMode: true,
            },
            params.clientIp
          );
          if (aiResult.status !== 200 || !Array.isArray(aiResult.data.replies)) {
            const errMsg = redactSensitiveTokens(
              String(aiResult.data?.error || 'No reply returned')
            ).slice(0, 240);
            console.error('[mirrorbot-whatsapp] AI reply generation failed:', {
              phoneNumberId: incomingPhoneId,
              status: aiResult.status,
              error: errMsg,
            });
            await updateWebhookEventStatus(waEventKey, 'failed', errMsg);
            continue;
          }

          const sentReplies: string[] = [];
          let lastError: MetaGraphSendResult | null = null;
          for (const replyText of aiResult.data.replies) {
            const cleanReply = String(replyText || '').trim();
            if (!cleanReply) continue;
            const sendRes = await sendWhatsAppReply(from, cleanReply, waToken, incomingPhoneId);
            if (sendRes.ok) {
              sentReplies.push(cleanReply);
            } else {
              deliveryFailed += 1;
              lastError = sendRes;
              await handleMetaTokenErrorIfNeeded({ uid: tenantUid, connectionId, sendResult: sendRes });
            }
          }

          const senderName = contactsMap.get(from) || `WhatsApp (${from.slice(-4)})`;
          if (sentReplies.length > 0) {
            handled += 1;
            appendTenantConversationHistory(
              historyKey,
              'whatsapp',
              from,
              textBody,
              sentReplies,
              Boolean(image)
            );
            await updateWebhookEventStatus(waEventKey, 'sent');
            await recordReplyLog({
              tenantUid,
              connectionId,
              externalId: incomingPhoneId,
              channel: 'whatsapp',
              senderId: from,
              senderName,
              customerMessage: textBody || '[Photo]',
              hasImage: Boolean(image),
              botReply: sentReplies.join(' '),
              status: 'sent',
            });
            await recordDiagnosticEvent(
              {
                stage: 'REPLY_SEND_SUCCESS',
                channel: 'whatsapp',
                tenantUid,
                connectionId,
                externalId: incomingPhoneId,
                pageId: incomingPhoneId,
                eventId: waEventKey,
                httpStatus: 200,
                success: true,
                detail: `WhatsApp reply sent for Phone ID ${incomingPhoneId}`,
              },
              false
            );
          } else if (lastError) {
            await updateWebhookEventStatus(waEventKey, 'failed', lastError.errorMessage);
            await recordReplyLog({
              tenantUid,
              connectionId,
              externalId: incomingPhoneId,
              channel: 'whatsapp',
              senderId: from,
              senderName,
              customerMessage: textBody || '[Photo]',
              hasImage: Boolean(image),
              botReply: aiResult.data.replies.join(' '),
              status: 'failed',
              errorNote: lastError.errorMessage,
            });
            await recordDiagnosticEvent(
              {
                stage: 'REPLY_SEND_FAILED',
                channel: 'whatsapp',
                tenantUid,
                connectionId,
                externalId: incomingPhoneId,
                pageId: incomingPhoneId,
                eventId: waEventKey,
                httpStatus: lastError.httpStatus,
                success: false,
                detail: `WhatsApp send failed: ${lastError.errorMessage || 'unknown'}`,
                errorCode: lastError.errorCode,
                errorSubcode: lastError.errorSubcode,
                fbtraceId: lastError.fbtraceId,
              },
              true
            );
          }
        }
      }
    }
  }

  return { status: 200, data: { success: true, handled, deliveryFailed } };
}

function extractQueryParams(req: any): URLSearchParams {
  const urlObj = new URL(req.url || '/', 'https://mirrorbook.site');
  const params = new URLSearchParams(urlObj.searchParams);
  if (req.query && typeof req.query === 'object') {
    for (const [key, value] of Object.entries(req.query)) {
      if (!params.has(key) && value !== undefined && value !== null) {
        params.set(key, Array.isArray(value) ? String(value[0] ?? '') : String(value));
      }
    }
  }
  return params;
}

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const queryParams = extractQueryParams(req);
    const result = await processMetaWebhookGet(queryParams);
    res.status(result.status);
    res.setHeader(
      'Content-Type',
      result.contentType === 'text/plain' ? 'text/plain; charset=utf-8' : result.contentType
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(result.body);
    return;
  }

  if (req.method === 'POST') {
    const rawBody =
      typeof req.rawBody === 'string'
        ? req.rawBody
        : typeof req.body === 'string'
          ? req.body
          : JSON.stringify(req.body || {});
    const signatureHeader =
      typeof req.headers?.['x-hub-signature-256'] === 'string'
        ? req.headers['x-hub-signature-256']
        : undefined;
    const clientIp =
      (req.headers?.['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';

    const result = await processMetaWebhookPost({ rawBody, signatureHeader, clientIp });
    res.status(result.status).json(result.data);
    return;
  }

  res.status(405).json({ success: false, error: 'Method not allowed.' });
}

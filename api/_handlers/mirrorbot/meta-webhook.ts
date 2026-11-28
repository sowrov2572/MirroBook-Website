import crypto from 'crypto';
import { processMirrorBotChat, type MirrorBotBusinessContext } from './chat.js';
import {
  claimWebhookEvent,
  resolveWorkspaceByPageId,
  resolveWorkspaceByWhatsAppPhoneId,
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
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(mediaId)}`,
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
    "title": "About MirrorBook",
    "category": "general",
    "content": "MirrorBook is a creative studio and digital solutions agency. Slogan: Reflecting Creativity. Website: https://mirrorbook.site."
  },
  {
    "title": "Graphic Design & Branding",
    "category": "product",
    "content": "Social media posts, promotional creatives, brand identity, typography systems and marketing graphics."
  },
  {
    "title": "Video Editing",
    "category": "product",
    "content": "Commercial video editing, professional color grading, sound design and polished brand videos."
  },
  {
    "title": "Reels & Short-form Video",
    "category": "product",
    "content": "Editing for Facebook, Instagram, TikTok and YouTube Shorts, including hooks, captions and pacing."
  },
  {
    "title": "Web Development",
    "category": "product",
    "content": "Responsive websites, custom web applications and business-focused digital platforms."
  },
  {
    "title": "AI & Software Solutions",
    "category": "product",
    "content": "Custom AI automation workflows, Adobe plugin panels and productivity tools, including MirrorPOS and MirrorBot."
  },
  {
    "title": "Digital Marketing & Advertising",
    "category": "product",
    "content": "Campaign strategy, ad creatives, performance video variations and direct-response scripts."
  },
  {
    "title": "Monthly Graphic Design Package",
    "category": "offer",
    "content": "Starts at ৳25,000/month. Website describes approximately 4 custom designs per day, around 120 per month."
  },
  {
    "title": "Monthly Video Editing & Reels Package",
    "category": "offer",
    "content": "Starts at ৳25,000/month. Website describes approximately 2 edited reels per day, around 60 per month."
  },
  {
    "title": "Master Pack",
    "category": "offer",
    "content": "Graphic Design + Video Editing combined, listed at ৳45,000/month."
  },
  {
    "title": "Project Inquiry",
    "category": "faq",
    "content": "For a custom quotation, ask about project scope, platform, quantity, deadline and references. Direct customers to https://mirrorbook.site/contact."
  }
];

function buildBusinessContextFromWorkspace(
  workspace: MirrorBotWorkspaceRecord
): MirrorBotBusinessContext {
  // MirrorBook seed knowledge is only for the explicitly configured first-party Page.
  // Other customer workspaces must use only their own saved business profile and knowledge.
  const configuredMirrorBookPageId = (process.env.META_PAGE_ID || '').trim();
  const isMirrorBook = Boolean(
    configuredMirrorBookPageId &&
    workspace.facebookPage.pageId &&
    workspace.facebookPage.pageId === configuredMirrorBookPageId
  );

  const defaultWorkPoints = [
    'Graphic Design & Branding',
    'Video Editing and Reels',
    'Web Development',
    'AI & Software Solutions',
    'Digital Marketing and Advertising',
  ];
  const summary =
    workspace.workPoints.length > 0
      ? workspace.workPoints.map((pt) => `• ${pt}`).join('\n')
      : isMirrorBook
        ? defaultWorkPoints.map((pt) => `• ${pt}`).join('\n')
        : 'Products and services provided by the business.';

  const customKnowledgeItems = Array.isArray(workspace.knowledgeItems) ? workspace.knowledgeItems : [];
  const knowledgeItems = isMirrorBook
    ? [
        ...customKnowledgeItems,
        ...MIRRORBOOK_DEFAULT_KNOWLEDGE_ITEMS.filter(
          (item) => !customKnowledgeItems.some((custom) => custom.title.toLowerCase() === item.title.toLowerCase())
        ),
      ].slice(0, 30)
    : customKnowledgeItems;

  return {
    businessName: workspace.businessName && workspace.businessName !== 'My Business'
      ? workspace.businessName
      : (workspace.facebookPage.pageName || 'Your Business'),
    businessCategory: workspace.facebookPage.pageCategory || (isMirrorBook ? 'Creative Studio & Digital Solutions' : 'Business'),
    whatYouWorkWith: summary,
    openingHours: '',
    deliveryInfo: '',
    codAvailable: false,
    supportPhone: workspace.whatsapp.displayPhone || '',
    botName: workspace.botName || 'Mirror Bot',
    knowledgeText: [workspace.knowledgeText, isMirrorBook ? MIRRORBOOK_DEFAULT_KNOWLEDGE : ''].filter(Boolean).join('\n\n'),
    knowledgeItems,
    autoLearnKnowledge: workspace.autoLearnKnowledge !== false,
    connectedChannels: {
      facebookPage: workspace.facebookPage.connected ? workspace.facebookPage.pageName : undefined,
      messengerConnected: workspace.messenger.connected,
      whatsappConnected: workspace.whatsapp.connected,
      whatsappNumber: workspace.whatsapp.displayPhone || undefined,
    },
  };
}

async function sendMessengerReply(
  recipientId: string,
  text: string,
  pageToken: string
): Promise<boolean> {
  if (!pageToken || !recipientId || !text) return false;
  try {
    const response = await fetch('https://graph.facebook.com/v21.0/me/messages', {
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
    return response.ok;
  } catch {
    return false;
  }
}

async function sendFacebookCommentReply(
  commentId: string,
  text: string,
  pageToken: string
): Promise<boolean> {
  if (!pageToken || !commentId || !text) return false;
  try {
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pageToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: text }),
      }
    );
    if (!response.ok) {
      const errorBody: any = await response.json().catch(() => null);
      console.error('[mirrorbot-comment-reply] Meta API rejected reply:', {
        httpStatus: response.status,
        code: errorBody?.error?.code,
        subcode: errorBody?.error?.error_subcode,
        message: String(errorBody?.error?.message || 'Unknown Meta API error').slice(0, 220),
        fbtraceId: errorBody?.error?.fbtrace_id,
      });
    }
    return response.ok;
  } catch {
    return false;
  }
}

async function sendWhatsAppReply(
  toNumber: string,
  text: string,
  waToken: string,
  phoneNumberId: string
): Promise<boolean> {
  if (!waToken || !phoneNumberId || !toNumber || !text) return false;
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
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
    });
    const responseBody: any = await response.json().catch(() => null);
    if (!response.ok) {
      console.error('[mirrorbot-whatsapp] Meta send API rejected reply:', {
        phoneNumberId,
        httpStatus: response.status,
        errorCode: responseBody?.error?.code,
        errorSubcode: responseBody?.error?.error_subcode,
        errorType: responseBody?.error?.type,
        errorMessage: typeof responseBody?.error?.message === 'string'
          ? responseBody.error.message.slice(0, 240)
          : 'Unknown Graph API error',
        fbtraceId: responseBody?.error?.fbtrace_id,
      });
      return false;
    }
    return true;
  } catch (err: any) {
    console.error('[mirrorbot-whatsapp] Network error sending reply:', {
      phoneNumberId,
      message: String(err?.message || 'Unknown network error').slice(0, 200),
    });
    return false;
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
  const expectedToken = (process.env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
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

export async function processMetaWebhookPost(params: {
  rawBody: string;
  signatureHeader?: string;
  clientIp: string;
}): Promise<{ status: number; data: Record<string, any> }> {
  if (!verifyMetaSignature(params.rawBody, params.signatureHeader)) {
    return { status: 403, data: { success: false, error: 'Invalid webhook signature.' } };
  }

  let payload: any;
  try {
    payload = JSON.parse(params.rawBody || '{}');
  } catch {
    return { status: 400, data: { success: false, error: 'Invalid JSON payload.' } };
  }

  let handled = 0;
  let deliveryFailed = 0;

  // 1. Multi-Tenant Facebook Page Comments & Messenger DMs (Text + Photos)
  if (payload?.object === 'page' && Array.isArray(payload.entry)) {
    const fallbackPageToken = (process.env.META_PAGE_ACCESS_TOKEN || '').trim();
    for (const entry of payload.entry) {
      const pageId = String(entry?.id || '').trim();
      if (!pageId) continue;

      const workspace = await resolveWorkspaceByPageId(pageId);
      if (workspace && !workspace.autoReplyEnabled) continue;

      // The environment fallback token belongs only to MirrorBook's own configured Page.
      // Every other Page must resolve to its own authenticated tenant workspace.
      const isConfiguredMirrorBookPage = Boolean(
        (process.env.META_PAGE_ID || '').trim() &&
        pageId === (process.env.META_PAGE_ID || '').trim()
      );
      if (!workspace && !isConfiguredMirrorBookPage) {
        console.warn('[mirrorbot] Ignoring Page webhook without a tenant workspace:', { pageId });
        continue;
      }

      const pageToken = workspace?.facebookPage.pageAccessToken ||
        (isConfiguredMirrorBookPage ? fallbackPageToken : '');
      if (!pageToken) continue;

      const messengerEnabled = workspace ? workspace.messenger.connected : isConfiguredMirrorBookPage;
      const feedEnabled = workspace ? workspace.facebookPage.connected : isConfiguredMirrorBookPage;
      const business: MirrorBotBusinessContext = workspace
        ? buildBusinessContextFromWorkspace(workspace)
        : {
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
          };

      // 1a. Messenger direct messages (supports text + customer photos)
      if (messengerEnabled) {
        const events = Array.isArray(entry?.messaging) ? entry.messaging : [];
        for (const event of events) {
          const senderId = event?.sender?.id;
          if (!senderId || event?.message?.is_echo || senderId === pageId) continue;

          // Meta may retry the same webhook delivery. Claim the message ID before
          // generating or sending a reply so one incoming DM is handled only once.
          const messageId = String(event?.message?.mid || '').trim();
          const eventKey = messageId
            ? `messenger:${pageId}:${messageId}`
            : `messenger:${pageId}:${senderId}:${String(event?.timestamp || '')}:${String(event?.message?.text || '').trim()}`;
          const claimed = await claimWebhookEvent(eventKey, { channel: 'messenger', pageId });
          if (!claimed) {
            console.log('[mirrorbot-messenger] Skipping duplicate message event:', { pageId, hasMessageId: Boolean(messageId) });
            continue;
          }

          const msgText = typeof event?.message?.text === 'string' ? event.message.text.trim() : '';
          const attachments = Array.isArray(event?.message?.attachments)
            ? event.message.attachments
            : [];
          const imageAttachment = attachments.find(
            (att: any) => att?.type === 'image' && typeof att?.payload?.url === 'string'
          );

          if (!msgText && !imageAttachment) continue;

          const image = imageAttachment
            ? await fetchMetaImageAsBase64(imageAttachment.payload.url)
            : null;

          if (!msgText && !image) continue;

          const aiResult = await processMirrorBotChat(
            {
              business,
              message: msgText,
              image,
              history: [],
            },
            params.clientIp
          );
          if (aiResult.status === 200 && Array.isArray(aiResult.data.replies)) {
            // Keep the AI's one-or-two chat bubbles in a single Messenger message.
            const combinedReply = aiResult.data.replies
              .map((reply) => String(reply || '').trim())
              .filter(Boolean)
              .join(' ')
              .trim();
            if (combinedReply) {
              const sent = await sendMessengerReply(String(senderId), combinedReply, pageToken);
              if (sent) handled += 1;
              else deliveryFailed += 1;
            }
          }
        }
      }

      // 1b. Facebook Page post comments (supports text + photo comments)
      if (feedEnabled) {
        const changes = Array.isArray(entry?.changes) ? entry.changes : [];
        for (const change of changes) {
          if (change?.field !== 'feed') continue;
          const val = change?.value || {};
          console.log('[mirrorbot-feed-event]', JSON.stringify({
            pageId,
            item: val.item || '',
            verb: val.verb || '',
            hasCommentId: Boolean(val.comment_id),
            hasMessage: Boolean(typeof val.message === 'string' && val.message.trim()),
            fromPage: Boolean(val.from?.id && val.from.id === (workspace?.facebookPage.pageId || pageId)),
          }));
          if (val.item !== 'comment' || val.verb !== 'add') continue;

          const commentId = val.comment_id;
          const messageText = typeof val.message === 'string' ? val.message.trim() : '';
          const photoUrl = typeof val.photo === 'string' ? val.photo.trim() : '';
          const fromId = val.from?.id;

          if (!commentId || (fromId && fromId === (workspace?.facebookPage.pageId || pageId))) {
            continue;
          }
          if (!messageText && !photoUrl) continue;

          const image = photoUrl ? await fetchMetaImageAsBase64(photoUrl) : null;
          if (!messageText && !image) continue;

          const aiResult = await processMirrorBotChat(
            {
              business,
              message: messageText,
              image,
              history: [],
            },
            params.clientIp
          );
          if (aiResult.status === 200 && Array.isArray(aiResult.data.replies)) {
            const combined = aiResult.data.replies.join(' ');
            const sent = await sendFacebookCommentReply(String(commentId), combined, pageToken);
            if (sent) handled += 1;
            else deliveryFailed += 1;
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
        // The webhook metadata identifies the BUSINESS number that received this message.
        // Never fall back to a global token for an unknown tenant phone_number_id.
        const incomingPhoneId = String(change?.value?.metadata?.phone_number_id || '').trim();
        if (!incomingPhoneId) {
          console.warn('[mirrorbot-whatsapp] Missing metadata.phone_number_id; skipping event.');
          continue;
        }

        const workspace = await resolveWorkspaceByWhatsAppPhoneId(incomingPhoneId);
        const isConfiguredMirrorBookNumber = Boolean(
          fallbackWaPhoneId && incomingPhoneId === fallbackWaPhoneId && fallbackWaToken
        );

        // A tenant must match the exact receiving phone_number_id. The server fallback
        // is permitted only for MirrorBook's explicitly configured number.
        if (!workspace && !isConfiguredMirrorBookNumber) {
          console.warn('[mirrorbot-whatsapp] No tenant owns incoming business number; skipping:', {
            phoneNumberId: incomingPhoneId,
          });
          continue;
        }
        if (workspace && (!workspace.autoReplyEnabled || !workspace.whatsapp.connected)) {
          console.warn('[mirrorbot-whatsapp] Tenant auto-reply is disabled or WhatsApp is disconnected:', {
            phoneNumberId: incomingPhoneId,
            autoReplyEnabled: workspace.autoReplyEnabled,
            whatsappConnected: workspace.whatsapp.connected,
          });
          continue;
        }

        const waToken = workspace?.whatsapp.accessToken ||
          (isConfiguredMirrorBookNumber ? fallbackWaToken : '');
        if (!waToken) {
          console.error('[mirrorbot-whatsapp] Missing access token for receiving business number:', {
            phoneNumberId: incomingPhoneId,
          });
          continue;
        }

        const business: MirrorBotBusinessContext = workspace
          ? buildBusinessContextFromWorkspace(workspace)
          : {
              businessName: 'MirrorBook',
              businessCategory: 'Business',
              whatYouWorkWith: 'Customer support and inquiries.',
              openingHours: '',
              deliveryInfo: '',
              codAvailable: true,
              supportPhone: '',
              botName: 'Mirror Bot',
            };
        const incoming = Array.isArray(change?.value?.messages) ? change.value.messages : [];

        for (const msg of incoming) {
          const from = msg?.from;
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

          // Deduplicate Meta webhook retries using the incoming WhatsApp message ID.
          // Scope the key by the receiving business number to keep tenants isolated.
          const waMessageId = String(msg?.id || '').trim();
          if (waMessageId) {
            const claimed = await claimWebhookEvent(
              `whatsapp:${incomingPhoneId}:${waMessageId}`,
              { channel: 'whatsapp', pageId: incomingPhoneId }
            );
            if (!claimed) {
              console.log('[mirrorbot-whatsapp] Skipping duplicate message event:', {
                phoneNumberId: incomingPhoneId,
              });
              continue;
            }
          }

          const aiResult = await processMirrorBotChat(
            {
              business,
              message: textBody,
              image,
              history: [],
            },
            params.clientIp
          );
          if (aiResult.status !== 200 || !Array.isArray(aiResult.data.replies)) {
            console.error('[mirrorbot-whatsapp] AI reply generation failed:', {
              phoneNumberId: incomingPhoneId,
              status: aiResult.status,
              error: String(aiResult.data?.error || aiResult.data?.message || 'No reply returned').slice(0, 240),
            });
            continue;
          }
          if (aiResult.status === 200 && Array.isArray(aiResult.data.replies)) {
            let delivered = false;
            for (const replyText of aiResult.data.replies) {
              const cleanReply = String(replyText || '').trim();
              if (!cleanReply) continue;
              const sent = await sendWhatsAppReply(String(from), cleanReply, waToken, incomingPhoneId);
              delivered = delivered || sent;
              if (!sent) {
                deliveryFailed += 1;
                console.error('[mirrorbot-whatsapp] Failed to send reply:', {
                  phoneNumberId: incomingPhoneId,
                  customer: String(from).slice(0, 24),
                });
              }
            }
            if (delivered) handled += 1;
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

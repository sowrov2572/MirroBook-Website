import {
  sanitizeAiPersonality,
  sanitizeBusinessIdentity,
} from '../../_lib/aiPromptBuilder.js';
import {
  getChannelRouteOwner,
  getGraphApiVersion,
  getOAuthSession,
  getWhatsAppEnvConfig,
  getWorkspaceByUid,
  isGmailCaller,
  recordDiagnosticEvent,
  sanitizeKnowledgeItems,
  saveWorkspaceByUid,
  subscribeFacebookPageWebhook,
  syncOwnerFallbackWorkspace,
  toSafeWorkspace,
  unregisterChannelRoute,
  verifyCallerAuth,
} from '../../_lib/metaStore.js';

const OWNER_ADMIN_EMAIL = 'khansaheb2572@gmail.com';

async function subscribeWabaWebhook(wabaId: string, accessToken: string): Promise<boolean> {
  const version = getGraphApiVersion();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(wabaId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function verifyWhatsAppCredentials(
  phoneNumberId: string,
  accessToken: string
): Promise<{
  ok: boolean;
  displayPhone?: string;
  verifiedName?: string;
  errorMessage?: string;
}> {
  const version = getGraphApiVersion();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: controller.signal,
      }
    );
    const json: any = await res.json().catch(() => null);
    if (!res.ok || !json?.id) {
      return {
        ok: false,
        errorMessage:
          json?.error?.message ||
          `Meta Graph API rejected this Phone Number ID or Access Token (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      displayPhone: String(json.display_phone_number || phoneNumberId),
      verifiedName: String(json.verified_name || 'WhatsApp Business'),
    };
  } catch (err: any) {
    return {
      ok: false,
      errorMessage:
        err?.name === 'AbortError'
          ? 'Timed out while verifying WhatsApp credentials with Meta.'
          : err?.message || 'Could not reach Meta Graph API to verify WhatsApp credentials.',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function discoverWabaIdFromToken(accessToken: string): Promise<string> {
  const appId = (process.env.META_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  if (!appId || !appSecret || !accessToken) return '';
  try {
    const version = getGraphApiVersion();
    const url = new URL(`https://graph.facebook.com/${version}/debug_token`);
    url.searchParams.set('input_token', accessToken);
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${appId}|${appSecret}` },
    });
    const json: any = await res.json().catch(() => null);
    const scopes = Array.isArray(json?.data?.granular_scopes) ? json.data.granular_scopes : [];
    for (const gs of scopes) {
      const name = String(gs?.scope || '');
      if (name === 'whatsapp_business_management' || name === 'whatsapp_business_messaging') {
        const ids = Array.isArray(gs?.target_ids) ? gs.target_ids : [];
        for (const id of ids) {
          const clean = String(id || '').trim();
          if (/^\d{5,32}$/.test(clean)) return clean;
        }
      }
    }
  } catch {
    // Best-effort WABA discovery
  }
  return '';
}

export async function processMetaConnect(
  body: Record<string, any>,
  authorizationHeader?: string
): Promise<{
  status: number;
  data: Record<string, any>;
}> {
  const caller = await verifyCallerAuth(authorizationHeader);
  if (!caller) {
    return {
      status: 401,
      data: { success: false, error: 'Please sign in to manage your Mirror Bot settings.' },
    };
  }
  if (!isGmailCaller(caller)) {
    return {
      status: 403,
      data: {
        success: false,
        error:
          'মিরর বট ব্যবহার করতে Gmail অ্যাকাউন্ট দিয়ে সাইন ইন করুন। (A Gmail account is required to use Mirror Bot.)',
      },
    };
  }

  const uid = caller.uid;
  const action = String(body?.action || '').trim();

  if (action === 'save_profile') {
    const incomingIdentity =
      body.businessIdentity && typeof body.businessIdentity === 'object'
        ? body.businessIdentity
        : {};
    const businessName = String(
      incomingIdentity.businessName || body.businessName || ''
    )
      .trim()
      .slice(0, 100);
    const rawBotName = String(
      incomingIdentity.botName !== undefined ? incomingIdentity.botName : body.botName ?? ''
    )
      .trim()
      .slice(0, 50);
    const botName = rawBotName || 'AI Assistant';
    const rawPoints = Array.isArray(body.workPoints) ? body.workPoints : null;
    const workPoints = rawPoints
      ? rawPoints
          .map((item: unknown) => String(item || '').trim().slice(0, 140))
          .filter(Boolean)
          .slice(0, 15)
      : null;
    const hasKnowledgeText = typeof body.knowledgeText === 'string';
    const hasKnowledgeItems = Array.isArray(body.knowledgeItems);
    const hasAutoLearn = typeof body.autoLearnKnowledge === 'boolean';
    const hasWebsiteUrl =
      typeof incomingIdentity.websiteUrl === 'string' || typeof body.websiteUrl === 'string';
    const rawWebsiteUrl = String(
      incomingIdentity.websiteUrl !== undefined
        ? incomingIdentity.websiteUrl
        : body.websiteUrl ?? ''
    )
      .trim()
      .slice(0, 300);
    const hasWebsiteKnowledge =
      typeof body.websiteKnowledgeText === 'string' && body.websiteKnowledgeText.trim().length > 0;
    const hasWebsiteImportedAt =
      typeof body.websiteImportedAt === 'string' && body.websiteImportedAt.trim().length > 0;
    const hasWebsitePages =
      typeof body.websitePagesCrawled === 'number' &&
      Number.isFinite(body.websitePagesCrawled) &&
      body.websitePagesCrawled > 0;
    const hasAiPersonality = Boolean(body.aiPersonality && typeof body.aiPersonality === 'object');

    if (!businessName) {
      return { status: 400, data: { success: false, error: 'Please enter your business name.' } };
    }

    const updated = await saveWorkspaceByUid(uid, (curr) => {
      const nextWebsiteUrl = hasWebsiteUrl ? rawWebsiteUrl : curr.websiteUrl;
      const resolvedBotName = rawBotName || curr.businessIdentity?.botName || curr.botName || botName;
      const nextIdentity = sanitizeBusinessIdentity(
        {
          ...curr.businessIdentity,
          ...incomingIdentity,
          businessName,
          botName: resolvedBotName,
          websiteUrl: nextWebsiteUrl,
        },
        curr.businessIdentity
      );
      const nextPersonality = hasAiPersonality
        ? sanitizeAiPersonality(body.aiPersonality, curr.aiPersonality)
        : curr.aiPersonality;

      return {
        ...curr,
        activatedInVault: true,
        businessName: nextIdentity.businessName || businessName,
        botName: nextIdentity.botName || resolvedBotName,
        workPoints: workPoints !== null ? workPoints : curr.workPoints,
        knowledgeText: hasKnowledgeText ? body.knowledgeText.slice(0, 8000) : curr.knowledgeText,
        knowledgeItems: hasKnowledgeItems
          ? sanitizeKnowledgeItems(body.knowledgeItems)
          : curr.knowledgeItems,
        autoLearnKnowledge: hasAutoLearn ? Boolean(body.autoLearnKnowledge) : curr.autoLearnKnowledge,
        websiteUrl: nextWebsiteUrl,
        websiteKnowledgeText: hasWebsiteKnowledge
          ? body.websiteKnowledgeText.slice(0, 10000)
          : curr.websiteKnowledgeText,
        websiteImportedAt: hasWebsiteImportedAt
          ? body.websiteImportedAt.slice(0, 64)
          : curr.websiteImportedAt,
        websitePagesCrawled: hasWebsitePages
          ? Math.max(0, Math.min(20, Math.round(body.websitePagesCrawled)))
          : curr.websitePagesCrawled,
        businessIdentity: nextIdentity,
        aiPersonality: nextPersonality,
        autoReplyEnabled:
          typeof body.autoReplyEnabled === 'boolean' ? body.autoReplyEnabled : curr.autoReplyEnabled,
      };
    });

    const isOwner =
      Boolean(caller.emailVerified) &&
      String(caller.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
    if (isOwner) {
      await syncOwnerFallbackWorkspace({
        businessName: updated.businessName,
        botName: updated.botName,
        workPoints: updated.workPoints,
        knowledgeText: updated.knowledgeText,
        knowledgeItems: updated.knowledgeItems,
        autoLearnKnowledge: updated.autoLearnKnowledge,
        websiteUrl: updated.websiteUrl,
        websiteKnowledgeText: updated.websiteKnowledgeText,
        websiteImportedAt: updated.websiteImportedAt,
        websitePagesCrawled: updated.websitePagesCrawled,
        businessIdentity: updated.businessIdentity,
        aiPersonality: updated.aiPersonality,
      });
    }

    return {
      status: 200,
      data: { success: true, workspace: toSafeWorkspace(updated) },
    };
  }

  if (action === 'save_personality') {
    if (!body.aiPersonality || typeof body.aiPersonality !== 'object') {
      return {
        status: 400,
        data: { success: false, error: 'Missing AI personality configuration payload.' },
      };
    }

    const updated = await saveWorkspaceByUid(uid, (curr) => ({
      ...curr,
      aiPersonality: sanitizeAiPersonality(body.aiPersonality, curr.aiPersonality),
    }));

    const isOwner =
      Boolean(caller.emailVerified) &&
      String(caller.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
    if (isOwner) {
      await syncOwnerFallbackWorkspace({
        aiPersonality: updated.aiPersonality,
      });
    }

    return {
      status: 200,
      data: { success: true, workspace: toSafeWorkspace(updated) },
    };
  }

  if (action === 'toggle_autoreply') {
    const enabled = Boolean(body.enabled);
    const updated = await saveWorkspaceByUid(uid, (curr) => ({
      ...curr,
      autoReplyEnabled: enabled,
    }));
    return {
      status: 200,
      data: { success: true, workspace: toSafeWorkspace(updated) },
    };
  }

  if (action === 'connect_page') {
    const sessionId = String(body.sessionId || '').trim();
    const pageId = String(body.pageId || '').trim();
    const session = await getOAuthSession(sessionId);
    if (!session || session.uid !== uid) {
      return {
        status: 401,
        data: { success: false, error: 'Facebook login session expired. Please login again.' },
      };
    }

    const page = session.pages.find((p) => p.id === pageId);
    if (!page) {
      return { status: 404, data: { success: false, error: 'Selected Facebook Page not found.' } };
    }

    // Strict uniqueness check: block if this page is already connected to another Mirror Bot account
    const existingOwner = await getChannelRouteOwner('page', page.id);
    if (existingOwner && existingOwner !== uid) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'PAGE_ALREADY_CONNECTED',
          error:
            'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। এটি দিয়ে সম্ভব নয় — অনুগ্রহ করে অন্য একটি পেজ চেষ্টা করুন। (This Facebook Page is already connected to another Mirror Bot account. Please try another page.)',
        },
      };
    }

    // Strict 1-Page-per-account enforcement
    const currentWs = await getWorkspaceByUid(uid);
    if (
      currentWs.facebookPage.connected &&
      currentWs.facebookPage.pageId &&
      currentWs.facebookPage.pageId !== page.id
    ) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'ONE_PAGE_LIMIT',
          error:
            'একটি অ্যাকাউন্ট থেকে শুধুমাত্র ১টি ফেসবুক পেজ কানেক্ট করে চালানো যাবে। নতুন পেজ কানেক্ট করতে আগে বর্তমান পেজটি ডিসকানেক্ট করুন। (Only 1 Facebook Page can be connected per account. Disconnect your current page first.)',
        },
      };
    }

    const subResult = await subscribeFacebookPageWebhook(page.id, page.accessToken);
    const subscribed = subResult.subscribed;
    await recordDiagnosticEvent(
      {
        stage: subscribed ? 'WEBHOOK_VALIDATED' : 'MESSAGE_PROCESSING_FAILED',
        channel: 'system',
        pageId: page.id,
        success: subscribed,
        detail: subscribed
          ? `Page subscribed via connect_page (${subResult.fields.join(', ')})`
          : `connect_page subscribe failed: ${subResult.errorMessage || 'unknown'}`,
        errorCode: subResult.errorCode,
        errorSubcode: subResult.errorSubcode,
        fbtraceId: subResult.fbtraceId,
      },
      true
    );
    const nowIso = new Date().toISOString();

    const updated = await saveWorkspaceByUid(uid, (curr) => ({
      ...curr,
      facebookPage: {
        connected: true,
        pageId: page.id,
        pageName: page.name,
        pageCategory: page.category,
        connectedAt: nowIso,
        webhookSubscribed: subscribed,
        pageAccessToken: page.accessToken,
      },
      messenger: {
        connected: true,
        pageId: page.id,
        pageName: page.name,
        connectedAt: nowIso,
        webhookSubscribed: subscribed,
      },
    }));

    return {
      status: 200,
      data: {
        success: true,
        webhookSubscribed: subscribed,
        subscribedFields: subResult.fields,
        subscriptionError: subscribed ? undefined : subResult.errorMessage,
        workspace: toSafeWorkspace(updated),
      },
    };
  }

  if (action === 'connect_whatsapp') {
    const sessionId = String(body.sessionId || '').trim();
    const phoneNumberId = String(body.phoneNumberId || '').trim();
    const session = await getOAuthSession(sessionId);
    if (!session || session.uid !== uid) {
      return {
        status: 401,
        data: { success: false, error: 'WhatsApp login session expired. Please login again.' },
      };
    }

    const wa = session.whatsappNumbers.find((w) => w.phoneNumberId === phoneNumberId);
    if (!wa) {
      return {
        status: 404,
        data: { success: false, error: 'Selected WhatsApp Business number not found.' },
      };
    }

    // Strict uniqueness check: block if this WhatsApp number is already connected to another Mirror Bot account
    const existingWaOwner = await getChannelRouteOwner('wa', wa.phoneNumberId);
    if (existingWaOwner && existingWaOwner !== uid) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'WA_ALREADY_CONNECTED',
          error:
            'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। এটি দিয়ে সম্ভব নয় — অন্য একটি নম্বর চেষ্টা করুন। (This WhatsApp number is already connected to another Mirror Bot account. Please try another number.)',
        },
      };
    }

    // Strict 1-WhatsApp-number-per-account enforcement
    const currentWs = await getWorkspaceByUid(uid);
    if (
      currentWs.whatsapp.connected &&
      currentWs.whatsapp.phoneNumberId &&
      currentWs.whatsapp.phoneNumberId !== wa.phoneNumberId
    ) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'ONE_WA_LIMIT',
          error:
            'একটি অ্যাকাউন্ট থেকে শুধুমাত্র ১টি হোয়াটসঅ্যাপ নম্বর কানেক্ট করা যাবে। নতুন নম্বর যোগ করতে আগে বর্তমান নম্বরটি ডিসকানেক্ট করুন। (Only 1 WhatsApp number can be connected per account. Disconnect your current number first.)',
        },
      };
    }

    const subscribed = wa.wabaId ? await subscribeWabaWebhook(wa.wabaId, wa.accessToken) : false;
    const nowIso = new Date().toISOString();

    const updated = await saveWorkspaceByUid(uid, (curr) => ({
      ...curr,
      whatsapp: {
        connected: true,
        wabaId: wa.wabaId,
        phoneNumberId: wa.phoneNumberId,
        displayPhone: wa.displayPhone,
        verifiedName: wa.verifiedName,
        connectedAt: nowIso,
        accessToken: wa.accessToken,
      },
    }));

    await recordDiagnosticEvent(
      {
        stage: 'WEBHOOK_VALIDATED',
        channel: 'whatsapp',
        pageId: wa.phoneNumberId,
        success: true,
        detail: `WhatsApp connected via selection (${wa.displayPhone || wa.phoneNumberId})`,
      },
      true
    );

    return {
      status: 200,
      data: { success: true, webhookSubscribed: subscribed, workspace: toSafeWorkspace(updated) },
    };
  }

  if (action === 'get_session') {
    const sessionId = String(body.sessionId || '').trim();
    const session = await getOAuthSession(sessionId);
    if (!session || session.uid !== uid) {
      return {
        status: 404,
        data: {
          success: false,
          error: 'OAuth session expired or not found. Please click Connect again.',
        },
      };
    }

    const pages = await Promise.all(
      session.pages.map(async (p) => {
        const ownerUid = await getChannelRouteOwner('page', p.id);
        return {
          id: p.id,
          name: p.name,
          category: p.category,
          alreadyConnectedToOther: Boolean(ownerUid && ownerUid !== uid),
          alreadyConnectedToSelf: Boolean(ownerUid && ownerUid === uid),
        };
      })
    );

    const whatsappNumbers = await Promise.all(
      session.whatsappNumbers.map(async (w) => {
        const ownerUid = await getChannelRouteOwner('wa', w.phoneNumberId);
        return {
          wabaId: w.wabaId,
          wabaName: w.wabaName,
          phoneNumberId: w.phoneNumberId,
          displayPhone: w.displayPhone,
          verifiedName: w.verifiedName,
          alreadyConnectedToOther: Boolean(ownerUid && ownerUid !== uid),
          alreadyConnectedToSelf: Boolean(ownerUid && ownerUid === uid),
        };
      })
    );

    return {
      status: 200,
      data: {
        success: true,
        sessionId: session.id,
        channel: session.channel,
        pages,
        whatsappNumbers,
      },
    };
  }

  if (action === 'connect_whatsapp_manual' || action === 'connect_whatsapp_env') {
    let phoneNumberId = '';
    let accessToken = '';
    let wabaId = '';

    if (action === 'connect_whatsapp_env') {
      const isOwner =
        Boolean(caller.emailVerified) &&
        String(caller.email || '').trim().toLowerCase() === OWNER_ADMIN_EMAIL;
      if (!isOwner) {
        return {
          status: 403,
          data: {
            success: false,
            error: 'Only the workspace owner admin can sync server environment WhatsApp credentials.',
          },
        };
      }
      const envWa = getWhatsAppEnvConfig();
      if (!envWa.configured) {
        return {
          status: 400,
          data: {
            success: false,
            error:
              'WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN are not configured on the server yet.',
          },
        };
      }
      phoneNumberId = envWa.phoneNumberId;
      accessToken = envWa.accessToken;
      wabaId = envWa.wabaId;
    } else {
      phoneNumberId = String(body.phoneNumberId || '').trim();
      accessToken = String(body.accessToken || '').trim();
      wabaId = String(body.wabaId || '').trim();
    }

    if (!/^\d{5,32}$/.test(phoneNumberId)) {
      return {
        status: 400,
        data: {
          success: false,
          error:
            'সঠিক WhatsApp Phone Number ID দিন (শুধু সংখ্যা)। (Please enter a valid numeric WhatsApp Phone Number ID.)',
        },
      };
    }

    if (wabaId && !/^\d{5,32}$/.test(wabaId)) {
      return {
        status: 400,
        data: {
          success: false,
          error:
            'WABA ID দিলে সেটি শুধু সংখ্যা হতে হবে। (If provided, WABA ID must be numeric.)',
        },
      };
    }

    if (accessToken.length < 20 || accessToken.length > 2048) {
      return {
        status: 400,
        data: {
          success: false,
          error:
            'সঠিক WhatsApp Cloud API Access Token দিন। (Please enter a valid WhatsApp Cloud API Access Token.)',
        },
      };
    }

    const existingWaOwner = await getChannelRouteOwner('wa', phoneNumberId);
    if (existingWaOwner && existingWaOwner !== uid) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'WA_ALREADY_CONNECTED',
          error:
            'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। (This WhatsApp number is already connected to another Mirror Bot account.)',
        },
      };
    }

    const currentWs = await getWorkspaceByUid(uid);
    if (
      currentWs.whatsapp.connected &&
      currentWs.whatsapp.phoneNumberId &&
      currentWs.whatsapp.phoneNumberId !== phoneNumberId
    ) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'ONE_WA_LIMIT',
          error:
            'একটি অ্যাকাউন্ট থেকে শুধুমাত্র ১টি হোয়াটসঅ্যাপ নম্বর কানেক্ট করা যাবে। নতুন নম্বর যোগ করতে আগে বর্তমান নম্বরটি ডিসকানেক্ট করুন। (Only 1 WhatsApp number can be connected per account. Disconnect your current number first.)',
        },
      };
    }

    const verification = await verifyWhatsAppCredentials(phoneNumberId, accessToken);
    if (!verification.ok) {
      return {
        status: 400,
        data: {
          success: false,
          error:
            verification.errorMessage ||
            'WhatsApp Phone Number ID বা Access Token ভেরিফাই করা যায়নি। (Could not verify WhatsApp credentials with Meta.)',
        },
      };
    }

    if (!wabaId) {
      wabaId = await discoverWabaIdFromToken(accessToken);
    }
    const subscribed = wabaId ? await subscribeWabaWebhook(wabaId, accessToken) : false;
    const nowIso = new Date().toISOString();

    const updated = await saveWorkspaceByUid(uid, (curr) => ({
      ...curr,
      whatsapp: {
        connected: true,
        wabaId,
        phoneNumberId,
        displayPhone: verification.displayPhone || phoneNumberId,
        verifiedName: verification.verifiedName || 'WhatsApp Business',
        connectedAt: nowIso,
        accessToken,
      },
    }));

    await recordDiagnosticEvent(
      {
        stage: 'WEBHOOK_VALIDATED',
        channel: 'whatsapp',
        pageId: phoneNumberId,
        success: true,
        detail: `WhatsApp connected via ${action === 'connect_whatsapp_env' ? 'server env' : 'direct Cloud API'} (${verification.displayPhone || phoneNumberId})`,
      },
      true
    );

    return {
      status: 200,
      data: {
        success: true,
        webhookSubscribed: subscribed,
        workspace: toSafeWorkspace(updated),
      },
    };
  }

  if (action === 'disconnect') {
    const channel = String(body.channel || '').trim().toLowerCase();
    const existing = await getWorkspaceByUid(uid);

    if (channel === 'whatsapp' && existing.whatsapp.phoneNumberId) {
      await unregisterChannelRoute('wa', existing.whatsapp.phoneNumberId);
    } else if (channel === 'facebook' && existing.facebookPage.pageId) {
      await unregisterChannelRoute('page', existing.facebookPage.pageId);
    }

    const updated = await saveWorkspaceByUid(uid, (curr) => {
      if (channel === 'whatsapp') {
        return {
          ...curr,
          whatsapp: {
            connected: false,
            wabaId: '',
            phoneNumberId: '',
            displayPhone: '',
            verifiedName: '',
            connectedAt: '',
          },
        };
      }
      if (channel === 'messenger') {
        return {
          ...curr,
          messenger: {
            connected: false,
            pageId: '',
            pageName: '',
            connectedAt: '',
            webhookSubscribed: false,
          },
        };
      }
      return {
        ...curr,
        facebookPage: {
          connected: false,
          pageId: '',
          pageName: '',
          pageCategory: '',
          connectedAt: '',
          webhookSubscribed: false,
        },
        messenger: {
          connected: false,
          pageId: '',
          pageName: '',
          connectedAt: '',
          webhookSubscribed: false,
        },
      };
    });

    return {
      status: 200,
      data: { success: true, workspace: toSafeWorkspace(updated) },
    };
  }

  return { status: 400, data: { success: false, error: 'Unsupported action.' } };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ success: false, error: 'Invalid JSON request body.' });
      return;
    }
  }

  const authHeader =
    typeof req.headers?.authorization === 'string' ? req.headers.authorization : undefined;

  const result = await processMetaConnect(body || {}, authHeader);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.data);
}

import { getGeminiApiKey, MIRRORBOT_GEMINI_MODEL } from '../../_lib/gemini.js';
import { isFirebaseAdminConfigured } from '../../_lib/firebaseAdmin.js';
import { buildBusinessContextFromTenantWorkspace } from '../../_lib/aiPromptBuilder.js';
import {
  getConnectionSecretToken,
  getDiagnosticEvents,
  getGraphApiVersion,
  getMetaFallbackPageId,
  getMetaVerifyToken,
  getOwnerFallbackWorkspace,
  getReplyLogsForTenant,
  getWorkspaceByUid,
  listAllActiveConnections,
  listConnectionsForUid,
  makeConnectionId,
  recordDiagnosticEvent,
  resolveConnectionByPageId,
  subscribeFacebookPageWebhook,
  subscribeWhatsAppWabaWebhook,
  updateChannelConnectionMetadata,
  verifyCallerAuth,
} from '../../_lib/metaStore.js';
import { processMirrorBotChat, type MirrorBotBusinessContext } from './chat.js';

const OWNER_ADMIN_EMAIL = 'khansaheb2572@gmail.com';

async function verifyOwnerAdmin(authorizationHeader?: string) {
  const caller = await verifyCallerAuth(authorizationHeader);
  if (!caller) {
    return {
      ok: false as const,
      status: 401,
      error: 'Authentication required.',
    };
  }
  const email = String(caller.email || '').trim().toLowerCase();
  if (!caller.emailVerified || email !== OWNER_ADMIN_EMAIL) {
    return {
      ok: false as const,
      status: 403,
      error: 'Admin diagnostics access is restricted to verified MirrorBook studio administrators.',
    };
  }
  return { ok: true as const, caller };
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const json: any = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      json: {
        error: {
          message:
            err?.name === 'AbortError' ? 'Request timed out' : err?.message || 'Network error',
        },
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

async function inspectSingleFacebookPage(params: {
  connectionId: string;
  tenantUid: string;
  businessName?: string;
  autoReplyEnabled?: boolean;
  messengerEnabled?: boolean;
  commentsEnabled?: boolean;
  lastReplyStatus?: 'sent' | 'failed' | 'none';
  lastReplySuccessAt?: string;
  lastReplyFailureAt?: string;
  lastReplyError?: string;
  pageId: string;
  pageName: string;
  pageAccessToken: string;
  source: 'firestore_connection' | 'workspace_oauth' | 'none';
  version: string;
  appId: string;
  appSecret: string;
}) {
  const result: Record<string, any> = {
    connectionId: params.connectionId,
    tenantUid: params.tenantUid,
    businessName: params.businessName || null,
    autoReplyEnabled: params.autoReplyEnabled !== false,
    messengerEnabled: params.messengerEnabled !== false,
    commentsEnabled: params.commentsEnabled !== false,
    lastReplyStatus: params.lastReplyStatus || 'none',
    lastReplySuccessAt: params.lastReplySuccessAt || null,
    lastReplyFailureAt: params.lastReplyFailureAt || null,
    lastReplyError: params.lastReplyError || null,
    source: params.source,
    pageId: params.pageId || null,
    pageName: params.pageName || null,
    status: 'SKIPPED',
    routeValid: false,
    routeReason: null,
    tokenValid: false,
    pageIdMatches: false,
    tokenType: null,
    expiresAt: null,
    scopes: [],
    hasPagesShowList: false,
    hasPagesMessaging: false,
    hasPagesManageMetadata: false,
    hasPagesReadEngagement: false,
    hasPagesManageEngagement: false,
    appSubscribed: false,
    messagesSubscribed: false,
    postbacksSubscribed: false,
    feedSubscribed: false,
    subscribedApps: [],
    error: null,
    subscriptionError: null,
  };

  if (params.pageId) {
    const routeCheck = await resolveConnectionByPageId(params.pageId);
    result.routeValid = Boolean(routeCheck.ok && routeCheck.uid === params.tenantUid);
    result.routeReason = routeCheck.ok
      ? routeCheck.uid === params.tenantUid
        ? 'ok'
        : 'ownership_mismatch'
      : routeCheck.reason || 'route_not_found';
  }

  if (!params.pageAccessToken) {
    result.status = 'FAIL';
    result.error = { message: 'Missing Page Access Token in mirrorbot_channel_secrets.' };
    return result;
  }

  const expectedPageId = String(params.pageId || '').trim();
  let resolvedPageId = expectedPageId;

  const meRes = await fetchJsonWithTimeout(
    `https://graph.facebook.com/${params.version}/me?fields=id,name,category`,
    { headers: { Authorization: `Bearer ${params.pageAccessToken}` } }
  );
  if (meRes.ok && meRes.json?.id) {
    const returnedId = String(meRes.json.id).trim();
    result.returnedPageId = returnedId;
    result.pageIdMatches = !expectedPageId || returnedId === expectedPageId;
    resolvedPageId = returnedId;
    result.pageId = expectedPageId || returnedId;
    result.pageName = String(meRes.json.name || params.pageName || '');
    result.pageCategory = String(meRes.json.category || '');
    if (result.pageIdMatches) {
      result.tokenValid = true;
      result.status = 'PASS';
    } else {
      result.tokenValid = false;
      result.status = 'FAIL';
      result.error = {
        code: 'PAGE_ID_MISMATCH',
        message: `Page token returned Page ID ${returnedId}, which does not match stored Page ID ${expectedPageId}.`,
      };
      return result;
    }
  } else {
    result.status = 'FAIL';
    result.error = {
      httpStatus: meRes.status,
      code: meRes.json?.error?.code,
      subcode: meRes.json?.error?.error_subcode,
      message: meRes.json?.error?.message || 'Page Access Token validation failed.',
      fbtraceId: meRes.json?.error?.fbtrace_id,
    };
  }

  if (params.appId && params.appSecret) {
    const appToken = `${params.appId}|${params.appSecret}`;
    const debugUrl = new URL(`https://graph.facebook.com/${params.version}/debug_token`);
    debugUrl.searchParams.set('input_token', params.pageAccessToken);
    const dbgRes = await fetchJsonWithTimeout(debugUrl.toString(), {
      headers: { Authorization: `Bearer ${appToken}` },
    });
    const dbgData = dbgRes.json?.data;
    if (dbgRes.ok && dbgData) {
      const scopes: string[] = Array.isArray(dbgData.scopes) ? dbgData.scopes : [];
      result.tokenValid = Boolean(dbgData.is_valid) && result.pageIdMatches;
      result.tokenType = dbgData.type || null;
      result.expiresAt =
        typeof dbgData.expires_at === 'number'
          ? dbgData.expires_at === 0
            ? 'never'
            : new Date(dbgData.expires_at * 1000).toISOString()
          : null;
      result.scopes = scopes;
      result.hasPagesShowList = scopes.includes('pages_show_list');
      result.hasPagesMessaging = scopes.includes('pages_messaging');
      result.hasPagesManageMetadata = scopes.includes('pages_manage_metadata');
      result.hasPagesReadEngagement = scopes.includes('pages_read_engagement');
      result.hasPagesManageEngagement = scopes.includes('pages_manage_engagement');
      result.profileIdMatchesPage =
        !resolvedPageId || !dbgData.profile_id || String(dbgData.profile_id) === resolvedPageId;
      if (!dbgData.is_valid || dbgData.type !== 'PAGE' || !scopes.includes('pages_messaging')) {
        result.status = 'FAIL';
      }
    }
  }

  if (resolvedPageId) {
    const subRes = await fetchJsonWithTimeout(
      `https://graph.facebook.com/${params.version}/${encodeURIComponent(resolvedPageId)}/subscribed_apps`,
      { headers: { Authorization: `Bearer ${params.pageAccessToken}` } }
    );
    if (subRes.ok && Array.isArray(subRes.json?.data)) {
      const apps = subRes.json.data.map((app: any) => ({
        id: String(app?.id || ''),
        name: String(app?.name || ''),
        subscribedFields: Array.isArray(app?.subscribed_fields) ? app.subscribed_fields : [],
      }));
      result.subscribedApps = apps;
      const matchedApp = params.appId
        ? apps.find((a: any) => a.id === params.appId)
        : apps[0];
      if (matchedApp) {
        result.appSubscribed = true;
        result.messagesSubscribed = matchedApp.subscribedFields.includes('messages');
        result.postbacksSubscribed = matchedApp.subscribedFields.includes('messaging_postbacks');
        result.feedSubscribed = matchedApp.subscribedFields.includes('feed');
        if (!result.messagesSubscribed) {
          result.status = 'FAIL';
        }
      } else {
        result.status = 'FAIL';
        result.subscriptionError = {
          message: params.appId
            ? `Meta App ${params.appId} is not subscribed to Facebook Page ${resolvedPageId}.`
            : 'No app is currently subscribed to this Facebook Page.',
        };
      }
    } else {
      result.status = 'FAIL';
      result.subscriptionError = {
        httpStatus: subRes.status,
        code: subRes.json?.error?.code,
        subcode: subRes.json?.error?.error_subcode,
        message: subRes.json?.error?.message || 'Could not inspect Page subscribed_apps.',
        fbtraceId: subRes.json?.error?.fbtrace_id,
      };
    }
  }

  if (!result.routeValid) {
    result.status = 'FAIL';
  }

  return result;
}

async function inspectSingleWhatsApp(params: {
  connectionId: string;
  phoneNumberId: string;
  wabaId: string;
  displayPhone: string;
  verifiedName: string;
  accessToken: string;
  version: string;
  appId: string;
}) {
  const result: Record<string, any> = {
    connectionId: params.connectionId,
    phoneNumberId: params.phoneNumberId,
    wabaId: params.wabaId || null,
    displayPhone: params.displayPhone || null,
    verifiedName: params.verifiedName || null,
    status: 'SKIPPED',
    tokenValid: false,
    wabaSubscribed: false,
    subscribedApps: [],
    error: null,
  };

  if (!params.accessToken) {
    result.status = 'FAIL';
    result.error = { message: 'Missing WhatsApp access token in mirrorbot_channel_secrets.' };
    return result;
  }

  const phoneRes = await fetchJsonWithTimeout(
    `https://graph.facebook.com/${params.version}/${encodeURIComponent(params.phoneNumberId)}?fields=id,display_phone_number,verified_name`,
    { headers: { Authorization: `Bearer ${params.accessToken}` } }
  );
  if (phoneRes.ok && phoneRes.json?.id) {
    result.tokenValid = true;
    result.displayPhone = String(phoneRes.json.display_phone_number || params.displayPhone || '');
    result.verifiedName = String(phoneRes.json.verified_name || params.verifiedName || '');
    result.status = 'PASS';
  } else {
    result.status = 'FAIL';
    result.error = {
      httpStatus: phoneRes.status,
      code: phoneRes.json?.error?.code,
      subcode: phoneRes.json?.error?.error_subcode,
      message: phoneRes.json?.error?.message || 'WhatsApp token verification failed.',
      fbtraceId: phoneRes.json?.error?.fbtrace_id,
    };
  }

  if (params.wabaId) {
    const subRes = await fetchJsonWithTimeout(
      `https://graph.facebook.com/${params.version}/${encodeURIComponent(params.wabaId)}/subscribed_apps`,
      { headers: { Authorization: `Bearer ${params.accessToken}` } }
    );
    if (subRes.ok && Array.isArray(subRes.json?.data)) {
      const apps = subRes.json.data.map((item: any) => {
        const appData = item?.whatsapp_business_api_data || item;
        return {
          id: String(appData?.id || ''),
          name: String(appData?.name || ''),
        };
      });
      result.subscribedApps = apps;
      const matched = params.appId ? apps.some((a: any) => a.id === params.appId) : apps.length > 0;
      result.wabaSubscribed = matched;
      if (!matched) {
        result.status = 'FAIL';
        result.error = {
          message: `Meta App is not subscribed to WABA ${params.wabaId}. Click Re-Subscribe WABA.`,
        };
      }
    } else {
      result.status = 'FAIL';
      result.error = {
        httpStatus: subRes.status,
        code: subRes.json?.error?.code,
        message: subRes.json?.error?.message || 'Could not inspect WABA subscribed_apps.',
      };
    }
  }

  return result;
}

export async function processMetaDiagnosticsGet(
  authorizationHeader?: string,
  options?: { checkGemini?: boolean }
): Promise<{ status: number; data: Record<string, any> }> {
  const auth = await verifyOwnerAdmin(authorizationHeader);
  if (!auth.ok) {
    return { status: auth.status, data: { success: false, error: auth.error } };
  }

  const version = getGraphApiVersion();
  const appId = (process.env.META_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  const verifyToken = getMetaVerifyToken();
  const geminiKey = getGeminiApiKey();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const fallbackPageTokenSet = Boolean((process.env.META_PAGE_ACCESS_TOKEN || '').trim());
  const fallbackPageId = getMetaFallbackPageId();

  const envStatus = {
    GEMINI_API_KEY: geminiConfigured,
    META_APP_ID: Boolean(appId),
    META_APP_SECRET: Boolean(appSecret),
    META_WEBHOOK_VERIFY_TOKEN: Boolean(verifyToken),
    META_PAGE_ACCESS_TOKEN: fallbackPageTokenSet,
    META_PAGE_ID_OR_FALLBACK: Boolean(fallbackPageId),
    GRAPH_API_VERSION: version,
    FIREBASE_SERVICE_ACCOUNT_KEY: isFirebaseAdminConfigured(),
  };

  // Admin multi-tenant inspection: inspect ALL active customer Facebook Pages and WhatsApp numbers across every workspace!
  const [allActiveConns, adminConns, ws] = await Promise.all([
    listAllActiveConnections(),
    listConnectionsForUid(auth.caller.uid),
    getWorkspaceByUid(auth.caller.uid),
  ]);

  const combinedConns = allActiveConns.length > 0 ? allActiveConns : adminConns;
  const fbConnections = combinedConns.filter(
    (c) => c.channel === 'facebook_page' && c.status !== 'disconnected'
  );
  const waConnections = combinedConns.filter(
    (c) => c.channel === 'whatsapp' && c.status !== 'disconnected'
  );

  // Cache tenant workspace summaries per UID during this diagnostics request
  const tenantWorkspaceCache = new Map<string, Awaited<ReturnType<typeof getWorkspaceByUid>>>();
  tenantWorkspaceCache.set(auth.caller.uid, ws);

  const loadTenantWorkspace = async (tenantUid: string) => {
    const cached = tenantWorkspaceCache.get(tenantUid);
    if (cached) return cached;
    const loaded = await getWorkspaceByUid(tenantUid, { bypassCache: true });
    tenantWorkspaceCache.set(tenantUid, loaded);
    return loaded;
  };

  // Inspect EVERY connected Facebook Page independently with ONLY its own decrypted Page token
  const connectedPages: Record<string, any>[] = [];
  for (const conn of fbConnections) {
    const [token, tenantWs] = await Promise.all([
      getConnectionSecretToken(conn.secretRef || conn.connectionId),
      loadTenantWorkspace(conn.uid),
    ]);
    const inspection = await inspectSingleFacebookPage({
      connectionId: conn.connectionId,
      tenantUid: conn.uid,
      businessName: tenantWs.businessName,
      autoReplyEnabled: tenantWs.autoReplyEnabled,
      messengerEnabled: conn.messengerEnabled !== false,
      commentsEnabled: conn.commentsEnabled !== false,
      lastReplyStatus: conn.lastReplyStatus || 'none',
      lastReplySuccessAt: conn.lastReplySuccessAt,
      lastReplyFailureAt: conn.lastReplyFailureAt,
      lastReplyError: conn.lastReplyError,
      pageId: conn.externalId,
      pageName: conn.displayName || 'Facebook Page',
      pageAccessToken: token || '',
      source: 'firestore_connection',
      version,
      appId,
      appSecret,
    });
    connectedPages.push(inspection);
  }

  // Fallback check ONLY if zero multi-connection docs exist and admin's legacy workspace has a connected page
  if (connectedPages.length === 0 && ws.facebookPage.connected && ws.facebookPage.pageId) {
    const inspection = await inspectSingleFacebookPage({
      connectionId: makeConnectionId('facebook_page', ws.facebookPage.pageId),
      tenantUid: auth.caller.uid,
      businessName: ws.businessName,
      autoReplyEnabled: ws.autoReplyEnabled,
      messengerEnabled: ws.messenger.connected !== false,
      commentsEnabled: true,
      pageId: ws.facebookPage.pageId,
      pageName: ws.facebookPage.pageName || 'Connected Page',
      pageAccessToken: ws.facebookPage.pageAccessToken || '',
      source: 'workspace_oauth',
      version,
      appId,
      appSecret,
    });
    connectedPages.push(inspection);
  }

  // Inspect EVERY connected WhatsApp number independently with ONLY its own decrypted token
  const connectedWhatsApp: Record<string, any>[] = [];
  for (const conn of waConnections) {
    const token = (await getConnectionSecretToken(conn.secretRef || conn.connectionId)) || '';
    const inspection = await inspectSingleWhatsApp({
      connectionId: conn.connectionId,
      phoneNumberId: conn.externalId,
      wabaId: conn.wabaId || '',
      displayPhone: conn.displayPhone || '',
      verifiedName: conn.displayName || '',
      accessToken: token,
      version,
      appId,
    });
    connectedWhatsApp.push({ ...inspection, tenantUid: conn.uid });
  }

  // Build backwards-compatible primary summary cards from the first connected Page
  const primaryPage = connectedPages[0] || null;
  const pageTokenCheck: Record<string, any> = primaryPage
    ? {
        status: primaryPage.status,
        source: primaryPage.source,
        pageId: primaryPage.pageId,
        pageName: primaryPage.pageName,
        tokenValid: primaryPage.tokenValid,
        tokenType: primaryPage.tokenType,
        expiresAt: primaryPage.expiresAt,
        scopes: primaryPage.scopes,
        hasPagesMessaging: primaryPage.hasPagesMessaging,
        hasPagesManageMetadata: primaryPage.hasPagesManageMetadata,
        hasPagesReadEngagement: primaryPage.hasPagesReadEngagement,
        hasPagesManageEngagement: primaryPage.hasPagesManageEngagement,
        error: primaryPage.error,
      }
    : {
        status: 'FAIL',
        source: 'none',
        pageId: null,
        pageName: null,
        tokenValid: false,
        tokenType: null,
        expiresAt: null,
        scopes: [],
        hasPagesMessaging: false,
        hasPagesManageMetadata: false,
        hasPagesReadEngagement: false,
        hasPagesManageEngagement: false,
        error: {
          message:
            'No Facebook Page connected for this tenant. Connect a Facebook Page in the Channels tab.',
        },
      };

  const subscriptionCheck: Record<string, any> = primaryPage
    ? {
        status: primaryPage.messagesSubscribed ? 'PASS' : 'FAIL',
        pageId: primaryPage.pageId,
        appSubscribed: primaryPage.appSubscribed,
        messagesSubscribed: primaryPage.messagesSubscribed,
        postbacksSubscribed: primaryPage.postbacksSubscribed,
        feedSubscribed: primaryPage.feedSubscribed,
        subscribedApps: primaryPage.subscribedApps,
        error: primaryPage.subscriptionError,
      }
    : {
        status: 'SKIPPED',
        pageId: null,
        appSubscribed: false,
        messagesSubscribed: false,
        postbacksSubscribed: false,
        feedSubscribed: false,
        subscribedApps: [],
        error: null,
      };

  // Inspect App-level Webhook subscriptions (both "page" and "whatsapp_business_account")
  const appWebhookCheck: Record<string, any> = {
    status: 'SKIPPED',
    callbackUrl: null,
    active: false,
    fields: [],
    hasMessagesField: false,
    hasFeedField: false,
    whatsappCallbackUrl: null,
    whatsappActive: false,
    whatsappFields: [],
    hasWhatsAppMessagesField: false,
    error: null,
  };

  if (appId && appSecret) {
    const appToken = `${appId}|${appSecret}`;
    const appSubRes = await fetchJsonWithTimeout(
      `https://graph.facebook.com/${version}/${encodeURIComponent(appId)}/subscriptions`,
      { headers: { Authorization: `Bearer ${appToken}` } }
    );
    if (appSubRes.ok && Array.isArray(appSubRes.json?.data)) {
      const pageSub = appSubRes.json.data.find(
        (s: any) => String(s?.object || '').toLowerCase() === 'page'
      );
      const waSub = appSubRes.json.data.find(
        (s: any) => String(s?.object || '').toLowerCase() === 'whatsapp_business_account'
      );

      if (waSub) {
        const waFields = Array.isArray(waSub.fields)
          ? waSub.fields
              .map((f: any) => (typeof f === 'string' ? f : String(f?.name || '')))
              .filter(Boolean)
          : [];
        appWebhookCheck.whatsappCallbackUrl =
          typeof waSub.callback_url === 'string' ? waSub.callback_url : null;
        appWebhookCheck.whatsappActive = Boolean(waSub.active);
        appWebhookCheck.whatsappFields = waFields;
        appWebhookCheck.hasWhatsAppMessagesField = waFields.includes('messages');
      }

      if (pageSub) {
        const fields = Array.isArray(pageSub.fields)
          ? pageSub.fields
              .map((f: any) => (typeof f === 'string' ? f : String(f?.name || '')))
              .filter(Boolean)
          : [];
        appWebhookCheck.callbackUrl =
          typeof pageSub.callback_url === 'string' ? pageSub.callback_url : null;
        appWebhookCheck.active = Boolean(pageSub.active);
        appWebhookCheck.fields = fields;
        appWebhookCheck.hasMessagesField = fields.includes('messages');
        appWebhookCheck.hasFeedField = fields.includes('feed');
        const urlOk = Boolean(
          appWebhookCheck.callbackUrl &&
            appWebhookCheck.callbackUrl.includes('/api/mirrorbot/meta-webhook')
        );
        appWebhookCheck.status =
          appWebhookCheck.active && appWebhookCheck.hasMessagesField && urlOk ? 'PASS' : 'FAIL';
        if (!urlOk) {
          appWebhookCheck.error = {
            message: `Callback URL does not point to /api/mirrorbot/meta-webhook (currently: ${appWebhookCheck.callbackUrl || 'empty'}).`,
          };
        } else if (!appWebhookCheck.hasMessagesField) {
          appWebhookCheck.error = {
            message: 'App-level Page webhook is missing the "messages" field subscription.',
          };
        }
      } else {
        appWebhookCheck.status = 'FAIL';
        appWebhookCheck.error = {
          message: 'No "page" webhook subscription found in Meta App Dashboard.',
        };
      }
    } else {
      appWebhookCheck.status = 'FAIL';
      appWebhookCheck.error = {
        httpStatus: appSubRes.status,
        code: appSubRes.json?.error?.code,
        message: appSubRes.json?.error?.message || 'Could not inspect App webhook subscriptions.',
      };
    }
  }

  let geminiCheck: Record<string, any> = {
    status: geminiConfigured ? 'CONFIGURED' : 'FAIL',
    model: MIRRORBOT_GEMINI_MODEL,
    liveChecked: false,
    latencyMs: null,
    error: geminiConfigured ? null : 'GEMINI_API_KEY is not configured.',
  };

  if (options?.checkGemini && geminiConfigured) {
    const start = Date.now();
    const ownerWs = ws || (await getOwnerFallbackWorkspace());
    const diagBusiness: MirrorBotBusinessContext = ownerWs
      ? (buildBusinessContextFromTenantWorkspace(ownerWs, 'messenger') as MirrorBotBusinessContext)
      : {
          businessName: 'MirrorBook',
          businessCategory: 'Creative Studio',
          whatYouWorkWith: 'Graphic design, video editing, web development, MirrorPOS, Mirror Bot',
          openingHours: '10:00 AM - 10:00 PM',
          deliveryInfo: 'Online delivery',
          codAvailable: false,
          botName: 'AI Assistant',
          channel: 'messenger',
        };
    const testRes = await processMirrorBotChat(
      {
        business: diagBusiness,
        message: 'Hello, what services do you offer?',
        fastWebhookMode: true,
      },
      'admin-diag-ping'
    );
    geminiCheck = {
      status: testRes.status === 200 ? 'PASS' : 'FAIL',
      model: testRes.data.modelUsed || MIRRORBOT_GEMINI_MODEL,
      liveChecked: true,
      latencyMs: Date.now() - start,
      sampleReplyPreview: testRes.data.replies?.[0]?.slice(0, 140) || null,
      error: testRes.status === 200 ? null : testRes.data.error || 'Gemini ping failed',
    };
  }

  const [diagnosticEvents, replyStats] = await Promise.all([
    getDiagnosticEvents(60),
    getReplyLogsForTenant(auth.caller.uid, true),
  ]);

  return {
    status: 200,
    data: {
      success: true,
      checkedAt: new Date().toISOString(),
      envStatus,
      pageTokenCheck,
      subscriptionCheck,
      appWebhookCheck,
      connectedPages,
      connectedWhatsApp,
      geminiCheck,
      externalUserRequirementNote:
        'For external Facebook/WhatsApp business owners (non-Admin/Developer/Tester) to connect and receive live Messenger, Comment, and WhatsApp auto-replies, the Meta App must be in Live Mode with approved Advanced Access permissions.',
      replySummary: replyStats.summary,
      diagnosticEvents,
    },
  };
}

export async function processMetaDiagnosticsPost(
  body: Record<string, any>,
  authorizationHeader?: string
): Promise<{ status: number; data: Record<string, any> }> {
  const auth = await verifyOwnerAdmin(authorizationHeader);
  if (!auth.ok) {
    return { status: auth.status, data: { success: false, error: auth.error } };
  }

  const action = String(body?.action || '').trim();

  if (action === 'resubscribe_page') {
    const requestedPageId = String(body?.pageId || '').trim();
    const requestedConnId = String(body?.connectionId || '').trim();

    if (!requestedConnId && !requestedPageId) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Missing connectionId or pageId. Specify the exact Facebook Page connection to re-subscribe.',
        },
      };
    }

    // Strictly scoped to the authenticated workspace and exact requested Page connection.
    // NEVER fall back to the first connected Page or legacy single-Page token!
    const connections = await listConnectionsForUid(auth.caller.uid);
    const matches = connections.filter((c) => {
      if (c.channel !== 'facebook_page' || c.status === 'disconnected') return false;
      if (requestedConnId && requestedPageId) {
        return c.connectionId === requestedConnId && c.externalId === requestedPageId;
      }
      if (requestedConnId) return c.connectionId === requestedConnId;
      return c.externalId === requestedPageId;
    });

    if (matches.length !== 1) {
      return {
        status: 404,
        data: {
          success: false,
          error:
            'Requested Facebook Page connection was not found in your workspace. No other Page was modified.',
        },
      };
    }

    const targetConn = matches[0];
    const targetPageId = targetConn.externalId;
    const targetConnectionId = targetConn.connectionId;
    const pageToken = await getConnectionSecretToken(targetConn.secretRef || targetConnectionId);

    if (!pageToken) {
      return {
        status: 400,
        data: {
          success: false,
          error: `Stored Page access token is missing for Page ${targetPageId}. Please reconnect this Page.`,
        },
      };
    }

    const result = await subscribeFacebookPageWebhook(targetPageId, pageToken);
    const isTokenErr = result.httpStatus === 401 || result.errorCode === '190';
    await updateChannelConnectionMetadata({
      connectionId: targetConnectionId,
      uid: auth.caller.uid,
      updates: {
        status: isTokenErr
          ? 'token_error'
          : result.subscribed && result.messagesSubscribed
            ? 'connected'
            : 'webhook_error',
        ...(isTokenErr
          ? {
              tokenValid: false,
              tokenVerifiedAt: new Date().toISOString(),
              tokenErrorCode: result.errorCode || String(result.httpStatus),
              tokenErrorSubcode: result.errorSubcode || '',
            }
          : {}),
        lastError: result.subscribed
          ? result.messagesSubscribed
            ? result.feedErrorMessage || ''
            : result.errorMessage || 'Messenger webhook (messages) not subscribed'
          : result.errorMessage || 'Page webhook subscription failed',
        webhookSubscription: {
          subscribed: result.subscribed,
          fields: result.fields,
          messagesSubscribed: result.messagesSubscribed,
          feedSubscribed: result.feedSubscribed,
          checkedAt: new Date().toISOString(),
          httpStatus: result.httpStatus,
          errorCode: result.errorCode,
          errorSubcode: result.errorSubcode,
          errorMessage: result.errorMessage,
          feedErrorMessage: result.feedErrorMessage,
          fbtraceId: result.fbtraceId,
        },
      },
    }).catch(() => {});

    await recordDiagnosticEvent(
      {
        stage: result.subscribed ? 'MESSENGER_SUBSCRIPTION_VALIDATED' : 'REPLY_SEND_FAILED',
        channel: 'system',
        tenantUid: auth.caller.uid,
        connectionId: targetConnectionId,
        externalId: targetPageId,
        pageId: targetPageId,
        httpStatus: result.httpStatus,
        success: result.subscribed && result.messagesSubscribed,
        detail: result.subscribed
          ? `Admin re-subscribed Page ${targetPageId} fields: ${result.fields.join(', ')}${result.feedErrorMessage ? ` (feed note: ${result.feedErrorMessage})` : ''}`
          : `Admin Page re-subscribe failed: ${result.errorMessage || 'unknown'}`,
        errorCode: result.errorCode,
        errorSubcode: result.errorSubcode,
        fbtraceId: result.fbtraceId,
      },
      true
    );

    return {
      status: result.subscribed && result.messagesSubscribed ? 200 : 502,
      data: {
        success: result.subscribed && result.messagesSubscribed,
        connectionId: targetConnectionId,
        pageId: targetPageId,
        ...result,
      },
    };
  }

  if (action === 'resubscribe_waba') {
    const requestedWabaId = String(body?.wabaId || '').trim();
    const requestedConnId = String(body?.connectionId || '').trim();

    if (!requestedConnId && !requestedWabaId) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Missing connectionId or wabaId. Specify the exact WhatsApp connection to re-subscribe.',
        },
      };
    }

    // Strictly scoped to the authenticated workspace and exact requested WhatsApp connection.
    const connections = await listConnectionsForUid(auth.caller.uid);
    const matches = connections.filter((c) => {
      if (c.channel !== 'whatsapp' || c.status === 'disconnected') return false;
      if (requestedConnId && requestedWabaId) {
        return c.connectionId === requestedConnId && c.wabaId === requestedWabaId;
      }
      if (requestedConnId) return c.connectionId === requestedConnId;
      return c.wabaId === requestedWabaId;
    });

    if (matches.length !== 1) {
      return {
        status: 404,
        data: {
          success: false,
          error:
            'Requested WhatsApp Business connection was not found in your workspace. No other connection was modified.',
        },
      };
    }

    const targetConn = matches[0];
    const wabaId = targetConn.wabaId || '';
    const token = await getConnectionSecretToken(targetConn.secretRef || targetConn.connectionId);

    if (!wabaId || !token) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Stored WABA ID or WhatsApp access token is missing for this connection.',
        },
      };
    }

    const result = await subscribeWhatsAppWabaWebhook(wabaId, token);
    await updateChannelConnectionMetadata({
      connectionId: targetConn.connectionId,
      uid: auth.caller.uid,
      updates: {
        status:
          result.httpStatus === 401 || result.errorCode === '190'
            ? 'token_error'
            : result.subscribed
              ? 'connected'
              : 'webhook_error',
        lastError: result.subscribed
          ? ''
          : result.errorMessage || 'WhatsApp WABA webhook subscription failed',
        webhookSubscription: {
          subscribed: result.subscribed,
          fields: result.subscribed ? ['messages'] : [],
          messagesSubscribed: result.subscribed,
          checkedAt: new Date().toISOString(),
          httpStatus: result.httpStatus,
          errorCode: result.errorCode,
          errorSubcode: result.errorSubcode,
          errorMessage: result.errorMessage,
          fbtraceId: result.fbtraceId,
        },
      },
    }).catch(() => {});

    await recordDiagnosticEvent(
      {
        stage: result.subscribed ? 'WEBHOOK_VALIDATED' : 'REPLY_SEND_FAILED',
        channel: 'whatsapp',
        tenantUid: auth.caller.uid,
        connectionId: targetConn.connectionId,
        externalId: targetConn.externalId,
        pageId: targetConn.externalId,
        httpStatus: result.httpStatus,
        success: result.subscribed,
        detail: result.subscribed
          ? `Admin re-subscribed WABA ${wabaId} webhook.`
          : `Admin WABA re-subscribe failed: ${result.errorMessage || 'unknown'}`,
        errorCode: result.errorCode,
        errorSubcode: result.errorSubcode,
        fbtraceId: result.fbtraceId,
      },
      true
    );

    return {
      status: result.subscribed ? 200 : 502,
      data: {
        success: result.subscribed,
        connectionId: targetConn.connectionId,
        wabaId,
        ...result,
      },
    };
  }

  if (action === 'test_pipeline') {
    const message =
      String(body?.message || '').trim().slice(0, 500) ||
      'হ্যালো, আপনাদের সার্ভিস ও প্রাইসিং সম্পর্কে জানতে চাই।';
    const start = Date.now();
    const ws = (await getWorkspaceByUid(auth.caller.uid)) || (await getOwnerFallbackWorkspace());
    const pipelineBusiness: MirrorBotBusinessContext = ws
      ? (buildBusinessContextFromTenantWorkspace(ws, 'messenger') as MirrorBotBusinessContext)
      : {
          businessName: 'MirrorBook',
          businessCategory: 'Creative Studio & Digital Solutions',
          whatYouWorkWith: 'Graphic design, video editing, web development, MirrorPOS, Mirror Bot',
          openingHours: '10:00 AM – 10:00 PM',
          deliveryInfo: 'Online delivery',
          codAvailable: false,
          botName: 'AI Assistant',
          channel: 'messenger',
        };

    const result = await processMirrorBotChat(
      {
        business: pipelineBusiness,
        message,
        fastWebhookMode: true,
      },
      'admin-pipeline-test'
    );

    await recordDiagnosticEvent(
      {
        stage: result.status === 200 ? 'AI_RESPONSE_RECEIVED' : 'REPLY_SEND_FAILED',
        channel: 'system',
        tenantUid: auth.caller.uid,
        success: result.status === 200,
        durationMs: Date.now() - start,
        detail:
          result.status === 200
            ? `Admin pipeline test passed via ${result.data.modelUsed || MIRRORBOT_GEMINI_MODEL}`
            : `Admin pipeline test failed: ${result.data.error || 'unknown'}`,
      },
      true
    );

    return {
      status: result.status,
      data: {
        success: result.status === 200,
        latencyMs: Date.now() - start,
        ...result.data,
      },
    };
  }

  return { status: 400, data: { success: false, error: 'Unsupported diagnostic action.' } };
}

export default async function handler(req: any, res: any) {
  const authHeader =
    typeof req.headers?.authorization === 'string' ? req.headers.authorization : undefined;

  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    const urlObj = new URL(req.url || '/', 'https://mirrorbook.site');
    const checkGemini =
      urlObj.searchParams.get('checkGemini') === '1' || req.query?.checkGemini === '1';
    const result = await processMetaDiagnosticsGet(authHeader, { checkGemini });
    res.status(result.status).json(result.data);
    return;
  }

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        res.status(400).json({ success: false, error: 'Invalid JSON request body.' });
        return;
      }
    }
    const result = await processMetaDiagnosticsPost(body || {}, authHeader);
    res.status(result.status).json(result.data);
    return;
  }

  res.status(405).json({ success: false, error: 'Method not allowed.' });
}

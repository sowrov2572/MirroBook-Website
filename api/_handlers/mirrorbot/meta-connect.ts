import {
  sanitizeAiPersonality,
  sanitizeBusinessIdentity,
} from '../../_lib/aiPromptBuilder.js';
import { getGeminiApiKey } from '../../_lib/gemini.js';
import {
  ChannelOwnershipConflictError,
  PersistenceUnavailableError,
  disconnectChannelConnection,
  getChannelRouteOwner,
  getConnectionSecretToken,
  getGraphApiVersion,
  getOAuthSession,
  getWhatsAppEnvConfig,
  getWorkspaceByUid,
  isGmailCaller,
  listConnectionsForUid,
  recordDiagnosticEvent,
  resolveConnectionByPageId,
  sanitizeKnowledgeItems,
  saveWorkspaceByUid,
  subscribeFacebookPageWebhook,
  subscribeWhatsAppWabaWebhook,
  syncOwnerFallbackWorkspace,
  toSafeWorkspace,
  updateChannelConnectionMetadata,
  upsertChannelConnection,
  verifyCallerAuth,
  verifyFacebookPageConnectionLive,
  type ConnectionStatus,
  type PageSubscriptionResult,
  type WabaSubscriptionResult,
} from '../../_lib/metaStore.js';

const OWNER_ADMIN_EMAIL = 'khansaheb2572@gmail.com';

function resolvePageConnectionStatus(subResult: PageSubscriptionResult): ConnectionStatus {
  if (subResult.httpStatus === 401 || subResult.errorCode === '190') {
    return 'token_error';
  }
  if (subResult.subscribed && subResult.messagesSubscribed) {
    return 'connected';
  }
  return 'webhook_error';
}

function buildPageSubscriptionWarning(subResult: PageSubscriptionResult, pageName?: string): string | undefined {
  const prefix = pageName ? `${pageName}: ` : '';
  if (subResult.httpStatus === 401 || subResult.errorCode === '190') {
    return `${prefix}Meta rejected the Page access token (${subResult.errorCode || subResult.httpStatus}). Please reconnect this Facebook Page.`;
  }
  if (!subResult.subscribed) {
    return `${prefix}Page saved, but webhook subscription failed: ${subResult.errorMessage || 'Check Meta permissions and click Retry Webhook.'}`;
  }
  if (!subResult.messagesSubscribed) {
    return `${prefix}Page saved, but Messenger webhook (messages) could not subscribe: ${subResult.errorMessage || 'Check pages_messaging permission.'}`;
  }
  if (!subResult.feedSubscribed) {
    return `${prefix}Messenger is active, but Page comment webhook (feed) could not subscribe: ${subResult.feedErrorMessage || 'Check feed permission in Meta App.'}`;
  }
  return undefined;
}

function resolveWaConnectionStatus(subResult: WabaSubscriptionResult): ConnectionStatus {
  if (subResult.httpStatus === 401 || subResult.errorCode === '190') {
    return 'token_error';
  }
  return subResult.subscribed ? 'connected' : 'webhook_error';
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

async function inspectTokenMetadata(
  inputToken: string
): Promise<{ isValid?: boolean; expiresAt?: string; grantedScopes?: string[] }> {
  const appId = (process.env.META_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  if (!inputToken || !appId || !appSecret) return {};
  try {
    const url = new URL(`https://graph.facebook.com/${getGraphApiVersion()}/debug_token`);
    url.searchParams.set('input_token', inputToken);
    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${appId}|${appSecret}` },
    });
    const json: any = await res.json().catch(() => null);
    const data = json?.data;
    if (!res.ok || !data) return {};
    const isValid = typeof data.is_valid === 'boolean' ? data.is_valid : undefined;
    const expiresAt =
      typeof data.expires_at === 'number'
        ? data.expires_at === 0
          ? 'never'
          : new Date(data.expires_at * 1000).toISOString()
        : undefined;
    const grantedScopes = Array.isArray(data.scopes)
      ? data.scopes.map((s: unknown) => String(s)).filter(Boolean)
      : undefined;
    return { isValid, expiresAt, grantedScopes };
  } catch {
    return {};
  }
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
    const businessName = String(incomingIdentity.businessName || body.businessName || '')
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

  if (action === 'connect_pages') {
    const sessionId = String(body.sessionId || '').trim();
    const rawPageIds = Array.isArray(body.pageIds) ? body.pageIds : [];
    const pageIds: string[] = Array.from(
      new Set(
        rawPageIds
          .map((id: unknown) => String(id || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 25);

    if (pageIds.length === 0) {
      return {
        status: 400,
        data: { success: false, error: 'Please select at least one Facebook Page to connect.' },
      };
    }

    const session = await getOAuthSession(sessionId);
    if (!session || session.uid !== uid) {
      return {
        status: 401,
        data: { success: false, error: 'Facebook login session expired. Please login again.' },
      };
    }

    const connectedPages: Array<{
      connectionId: string;
      pageId: string;
      pageName: string;
      status: ConnectionStatus;
      webhookSubscribed: boolean;
      messagesSubscribed: boolean;
      feedSubscribed: boolean;
      subscribedFields: string[];
      warning?: string;
    }> = [];
    const conflicts: Array<{ pageId: string; pageName: string; error: string }> = [];
    const warnings: string[] = [];
    let latestWorkspace = null;

    for (const targetPageId of pageIds) {
      const page = session.pages.find((p) => p.id === targetPageId);
      if (!page) continue;

      const existingOwner = await getChannelRouteOwner('page', page.id);
      if (existingOwner && existingOwner !== uid) {
        conflicts.push({
          pageId: page.id,
          pageName: page.name,
          error:
            'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। (Already connected to another Mirror Bot account.)',
        });
        continue;
      }

      try {
        const [subResult, tokenMeta] = await Promise.all([
          subscribeFacebookPageWebhook(page.id, page.accessToken),
          inspectTokenMetadata(page.accessToken),
        ]);
        const nowIso = new Date().toISOString();
        const status = resolvePageConnectionStatus(subResult);
        const warning = buildPageSubscriptionWarning(subResult, page.name);
        if (warning) warnings.push(warning);

        const isTokenErr =
          subResult.httpStatus === 401 ||
          subResult.errorCode === '190' ||
          tokenMeta.isValid === false;
        const { connection, workspace } = await upsertChannelConnection({
          uid,
          channel: 'facebook_page',
          externalId: page.id,
          displayName: page.name,
          category: page.category,
          accessToken: page.accessToken,
          status: isTokenErr ? 'token_error' : status,
          tokenExpiresAt: tokenMeta.expiresAt,
          tokenValid: isTokenErr ? false : tokenMeta.isValid ?? subResult.subscribed,
          tokenVerifiedAt: nowIso,
          tokenErrorCode: isTokenErr ? subResult.errorCode || 'TOKEN_INVALID' : '',
          tokenErrorSubcode: isTokenErr ? subResult.errorSubcode || '' : '',
          grantedScopes: tokenMeta.grantedScopes,
          messengerEnabled: true,
          commentsEnabled: true,
          webhookSubscription: {
            subscribed: subResult.subscribed,
            fields: subResult.fields,
            messagesSubscribed: subResult.messagesSubscribed,
            feedSubscribed: subResult.feedSubscribed,
            checkedAt: nowIso,
            httpStatus: subResult.httpStatus,
            errorCode: subResult.errorCode,
            errorSubcode: subResult.errorSubcode,
            errorMessage: subResult.errorMessage,
            feedErrorMessage: subResult.feedErrorMessage,
            fbtraceId: subResult.fbtraceId,
          },
          lastError:
            status === 'connected'
              ? subResult.feedSubscribed
                ? ''
                : `Page comment webhook (feed) not subscribed: ${subResult.feedErrorMessage || 'missing permission'}`
              : subResult.errorMessage || 'Page webhook subscription failed.',
        });

        latestWorkspace = workspace;

        await recordDiagnosticEvent(
          {
            stage: status === 'connected' ? 'WEBHOOK_VALIDATED' : 'CONNECTION_VALIDATED',
            channel: 'system',
            tenantUid: uid,
            connectionId: connection.connectionId,
            externalId: page.id,
            pageId: page.id,
            httpStatus: subResult.httpStatus,
            success: status === 'connected',
            detail:
              status === 'connected'
                ? `Page connected via connect_pages (${subResult.fields.join(', ')})`
                : `connect_pages status=${status}: ${subResult.errorMessage || 'unknown'}`,
            errorCode: subResult.errorCode,
            errorSubcode: subResult.errorSubcode,
            fbtraceId: subResult.fbtraceId,
          },
          true
        );

        connectedPages.push({
          connectionId: connection.connectionId,
          pageId: page.id,
          pageName: page.name,
          status,
          webhookSubscribed: subResult.subscribed,
          messagesSubscribed: subResult.messagesSubscribed,
          feedSubscribed: subResult.feedSubscribed,
          subscribedFields: subResult.fields,
          warning,
        });
      } catch (err: any) {
        if (err instanceof ChannelOwnershipConflictError) {
          conflicts.push({
            pageId: page.id,
            pageName: page.name,
            error: err.message,
          });
          continue;
        }
        if (err instanceof PersistenceUnavailableError) {
          return {
            status: 503,
            data: { success: false, code: 'PERSISTENCE_UNAVAILABLE', error: err.message },
          };
        }
        warnings.push(`${page.name}: ${err?.message || 'Failed to save Facebook Page connection.'}`);
      }
    }

    if (connectedPages.length === 0) {
      if (conflicts.length > 0) {
        return {
          status: 409,
          data: {
            success: false,
            code: 'PAGE_ALREADY_CONNECTED',
            error: conflicts[0].error,
            conflicts,
          },
        };
      }
      return {
        status: 404,
        data: {
          success: false,
          error: warnings[0] || 'None of the selected Facebook Pages could be connected.',
          warnings,
        },
      };
    }

    return {
      status: 200,
      data: {
        success: true,
        connectedCount: connectedPages.length,
        connectedPages,
        conflicts,
        warnings,
        subscriptionWarning: warnings.length > 0 ? warnings.join(' | ') : undefined,
        workspace: latestWorkspace ? toSafeWorkspace(latestWorkspace) : undefined,
      },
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

    const existingOwner = await getChannelRouteOwner('page', page.id);
    if (existingOwner && existingOwner !== uid) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'PAGE_ALREADY_CONNECTED',
          error:
            'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি পেজ চেষ্টা করুন। (This Facebook Page is already connected to another Mirror Bot account.)',
        },
      };
    }

    try {
      const [subResult, tokenMeta] = await Promise.all([
        subscribeFacebookPageWebhook(page.id, page.accessToken),
        inspectTokenMetadata(page.accessToken),
      ]);
      const nowIso = new Date().toISOString();
      const status = resolvePageConnectionStatus(subResult);
      const subscriptionWarning = buildPageSubscriptionWarning(subResult);

      const isTokenErr =
        subResult.httpStatus === 401 ||
        subResult.errorCode === '190' ||
        tokenMeta.isValid === false;
      const { connection, workspace } = await upsertChannelConnection({
        uid,
        channel: 'facebook_page',
        externalId: page.id,
        displayName: page.name,
        category: page.category,
        accessToken: page.accessToken,
        status: isTokenErr ? 'token_error' : status,
        tokenExpiresAt: tokenMeta.expiresAt,
        tokenValid: isTokenErr ? false : tokenMeta.isValid ?? subResult.subscribed,
        tokenVerifiedAt: nowIso,
        tokenErrorCode: isTokenErr ? subResult.errorCode || 'TOKEN_INVALID' : '',
        tokenErrorSubcode: isTokenErr ? subResult.errorSubcode || '' : '',
        grantedScopes: tokenMeta.grantedScopes,
        messengerEnabled: true,
        commentsEnabled: true,
        webhookSubscription: {
          subscribed: subResult.subscribed,
          fields: subResult.fields,
          messagesSubscribed: subResult.messagesSubscribed,
          feedSubscribed: subResult.feedSubscribed,
          checkedAt: nowIso,
          httpStatus: subResult.httpStatus,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          errorMessage: subResult.errorMessage,
          feedErrorMessage: subResult.feedErrorMessage,
          fbtraceId: subResult.fbtraceId,
        },
        lastError:
          status === 'connected'
            ? subResult.feedSubscribed
              ? ''
              : `Page comment webhook (feed) not subscribed: ${subResult.feedErrorMessage || 'missing permission'}`
            : subResult.errorMessage || 'Page webhook subscription failed.',
      });

      await recordDiagnosticEvent(
        {
          stage: status === 'connected' ? 'WEBHOOK_VALIDATED' : 'CONNECTION_VALIDATED',
          channel: 'system',
          tenantUid: uid,
          connectionId: connection.connectionId,
          externalId: page.id,
          pageId: page.id,
          httpStatus: subResult.httpStatus,
          success: status === 'connected',
          detail:
            status === 'connected'
              ? `Page connected via connect_page (${subResult.fields.join(', ')})`
              : `connect_page status=${status}: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );

      return {
        status: 200,
        data: {
          success: true,
          connectionStatus: status,
          webhookSubscribed: subResult.subscribed,
          messagesSubscribed: subResult.messagesSubscribed,
          feedSubscribed: subResult.feedSubscribed,
          subscribedFields: subResult.fields,
          subscriptionWarning,
          subscriptionError: status === 'connected' ? undefined : subResult.errorMessage,
          feedError: subResult.feedSubscribed ? undefined : subResult.feedErrorMessage,
          workspace: toSafeWorkspace(workspace),
        },
      };
    } catch (err: any) {
      if (err instanceof ChannelOwnershipConflictError) {
        return {
          status: 409,
          data: { success: false, code: 'PAGE_ALREADY_CONNECTED', error: err.message },
        };
      }
      if (err instanceof PersistenceUnavailableError) {
        return {
          status: 503,
          data: { success: false, code: 'PERSISTENCE_UNAVAILABLE', error: err.message },
        };
      }
      return {
        status: 500,
        data: { success: false, error: err?.message || 'Failed to save Facebook Page connection.' },
      };
    }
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

    const existingWaOwner = await getChannelRouteOwner('wa', wa.phoneNumberId);
    if (existingWaOwner && existingWaOwner !== uid) {
      return {
        status: 409,
        data: {
          success: false,
          code: 'WA_ALREADY_CONNECTED',
          error:
            'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি নম্বর চেষ্টা করুন। (This WhatsApp number is already connected to another Mirror Bot account.)',
        },
      };
    }

    try {
      const [subResult, tokenMeta] = await Promise.all([
        subscribeWhatsAppWabaWebhook(wa.wabaId, wa.accessToken),
        inspectTokenMetadata(wa.accessToken),
      ]);
      const nowIso = new Date().toISOString();
      const status = resolveWaConnectionStatus(subResult);

      const { connection, workspace } = await upsertChannelConnection({
        uid,
        channel: 'whatsapp',
        externalId: wa.phoneNumberId,
        wabaId: wa.wabaId,
        displayName: wa.verifiedName,
        displayPhone: wa.displayPhone,
        accessToken: wa.accessToken,
        status,
        tokenExpiresAt: tokenMeta.expiresAt,
        grantedScopes: tokenMeta.grantedScopes,
        webhookSubscription: {
          subscribed: subResult.subscribed,
          fields: subResult.subscribed ? ['messages'] : [],
          checkedAt: nowIso,
          httpStatus: subResult.httpStatus,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          errorMessage: subResult.errorMessage,
          fbtraceId: subResult.fbtraceId,
        },
        lastError: subResult.subscribed
          ? ''
          : subResult.errorMessage || 'WABA webhook subscription failed.',
      });

      await recordDiagnosticEvent(
        {
          stage: subResult.subscribed ? 'WEBHOOK_VALIDATED' : 'CONNECTION_VALIDATED',
          channel: 'whatsapp',
          tenantUid: uid,
          connectionId: connection.connectionId,
          externalId: wa.phoneNumberId,
          pageId: wa.phoneNumberId,
          httpStatus: subResult.httpStatus,
          success: subResult.subscribed,
          detail: subResult.subscribed
            ? `WhatsApp connected & WABA subscribed (${wa.displayPhone || wa.phoneNumberId})`
            : `WhatsApp saved, but WABA subscription failed: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );

      return {
        status: 200,
        data: {
          success: true,
          connectionStatus: status,
          webhookSubscribed: subResult.subscribed,
          subscriptionWarning: subResult.subscribed
            ? undefined
            : `WhatsApp saved, but WABA webhook subscription failed: ${subResult.errorMessage || 'Please retry webhook subscription.'}`,
          subscriptionError: subResult.subscribed ? undefined : subResult.errorMessage,
          workspace: toSafeWorkspace(workspace),
        },
      };
    } catch (err: any) {
      if (err instanceof ChannelOwnershipConflictError) {
        return {
          status: 409,
          data: { success: false, code: 'WA_ALREADY_CONNECTED', error: err.message },
        };
      }
      if (err instanceof PersistenceUnavailableError) {
        return {
          status: 503,
          data: { success: false, code: 'PERSISTENCE_UNAVAILABLE', error: err.message },
        };
      }
      return {
        status: 500,
        data: { success: false, error: err?.message || 'Failed to save WhatsApp connection.' },
      };
    }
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
          error: 'WABA ID দিলে সেটি শুধু সংখ্যা হতে হবে। (If provided, WABA ID must be numeric.)',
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

    try {
      const [subResult, tokenMeta] = await Promise.all([
        subscribeWhatsAppWabaWebhook(wabaId, accessToken),
        inspectTokenMetadata(accessToken),
      ]);
      const nowIso = new Date().toISOString();
      const status = resolveWaConnectionStatus(subResult);

      const { connection, workspace } = await upsertChannelConnection({
        uid,
        channel: 'whatsapp',
        externalId: phoneNumberId,
        wabaId,
        displayName: verification.verifiedName || 'WhatsApp Business',
        displayPhone: verification.displayPhone || phoneNumberId,
        accessToken,
        status,
        tokenExpiresAt: tokenMeta.expiresAt,
        grantedScopes: tokenMeta.grantedScopes,
        webhookSubscription: {
          subscribed: subResult.subscribed,
          fields: subResult.subscribed ? ['messages'] : [],
          checkedAt: nowIso,
          httpStatus: subResult.httpStatus,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          errorMessage: subResult.errorMessage,
          fbtraceId: subResult.fbtraceId,
        },
        lastError: subResult.subscribed
          ? ''
          : subResult.errorMessage || 'WABA webhook subscription failed.',
      });

      await recordDiagnosticEvent(
        {
          stage: subResult.subscribed ? 'WEBHOOK_VALIDATED' : 'CONNECTION_VALIDATED',
          channel: 'whatsapp',
          tenantUid: uid,
          connectionId: connection.connectionId,
          externalId: phoneNumberId,
          pageId: phoneNumberId,
          httpStatus: subResult.httpStatus,
          success: subResult.subscribed,
          detail: subResult.subscribed
            ? `WhatsApp connected via ${action === 'connect_whatsapp_env' ? 'server env' : 'direct Cloud API'} (${verification.displayPhone || phoneNumberId})`
            : `WhatsApp credentials verified, but WABA subscription failed: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );

      return {
        status: 200,
        data: {
          success: true,
          connectionStatus: status,
          webhookSubscribed: subResult.subscribed,
          subscriptionWarning: subResult.subscribed
            ? undefined
            : `WhatsApp saved, but WABA webhook subscription failed: ${subResult.errorMessage || 'Please retry webhook subscription.'}`,
          subscriptionError: subResult.subscribed ? undefined : subResult.errorMessage,
          workspace: toSafeWorkspace(workspace),
        },
      };
    } catch (err: any) {
      if (err instanceof ChannelOwnershipConflictError) {
        return {
          status: 409,
          data: { success: false, code: 'WA_ALREADY_CONNECTED', error: err.message },
        };
      }
      if (err instanceof PersistenceUnavailableError) {
        return {
          status: 503,
          data: { success: false, code: 'PERSISTENCE_UNAVAILABLE', error: err.message },
        };
      }
      return {
        status: 500,
        data: { success: false, error: err?.message || 'Failed to save WhatsApp connection.' },
      };
    }
  }

  if (action === 'resubscribe_connection') {
    const connectionId = String(body.connectionId || '').trim();
    if (!connectionId) {
      return { status: 400, data: { success: false, error: 'Missing connectionId.' } };
    }

    const userConns = await listConnectionsForUid(uid);
    const target = userConns.find((c) => c.connectionId === connectionId);
    if (!target) {
      return {
        status: 404,
        data: { success: false, error: 'Connection not found for your account.' },
      };
    }

    const token = await getConnectionSecretToken(target.secretRef || target.connectionId);
    if (!token) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Stored access token is missing or unreadable. Please reconnect this account.',
        },
      };
    }

    const nowIso = new Date().toISOString();
    if (target.channel === 'facebook_page') {
      const subResult = await subscribeFacebookPageWebhook(target.externalId, token);
      const status = resolvePageConnectionStatus(subResult);
      const subscriptionWarning = buildPageSubscriptionWarning(subResult);
      const updated = await updateChannelConnectionMetadata({
        uid,
        connectionId: target.connectionId,
        updates: {
          status,
          webhookSubscription: {
            subscribed: subResult.subscribed,
            fields: subResult.fields,
            messagesSubscribed: subResult.messagesSubscribed,
            feedSubscribed: subResult.feedSubscribed,
            checkedAt: nowIso,
            httpStatus: subResult.httpStatus,
            errorCode: subResult.errorCode,
            errorSubcode: subResult.errorSubcode,
            errorMessage: subResult.errorMessage,
            feedErrorMessage: subResult.feedErrorMessage,
            fbtraceId: subResult.fbtraceId,
          },
          lastError:
            status === 'connected'
              ? subResult.feedSubscribed
                ? ''
                : `Comments webhook (feed) not subscribed: ${subResult.feedErrorMessage || 'missing permission'}`
              : subResult.errorMessage || 'Page webhook subscription failed.',
        },
      });
      return {
        status: status === 'connected' ? 200 : 502,
        data: {
          success: status === 'connected',
          connectionStatus: status,
          webhookSubscribed: subResult.subscribed,
          messagesSubscribed: subResult.messagesSubscribed,
          feedSubscribed: subResult.feedSubscribed,
          fields: subResult.fields,
          subscriptionWarning,
          subscriptionError: status === 'connected' ? undefined : subResult.errorMessage,
          feedError: subResult.feedSubscribed ? undefined : subResult.feedErrorMessage,
          workspace: updated ? toSafeWorkspace(updated.workspace) : undefined,
        },
      };
    } else {
      const subResult = await subscribeWhatsAppWabaWebhook(target.wabaId || '', token);
      const status = resolveWaConnectionStatus(subResult);
      const updated = await updateChannelConnectionMetadata({
        uid,
        connectionId: target.connectionId,
        updates: {
          status,
          webhookSubscription: {
            subscribed: subResult.subscribed,
            fields: subResult.subscribed ? ['messages'] : [],
            checkedAt: nowIso,
            httpStatus: subResult.httpStatus,
            errorCode: subResult.errorCode,
            errorSubcode: subResult.errorSubcode,
            errorMessage: subResult.errorMessage,
            fbtraceId: subResult.fbtraceId,
          },
          lastError: subResult.subscribed
            ? ''
            : subResult.errorMessage || 'WABA webhook subscription failed.',
        },
      });
      return {
        status: status === 'connected' ? 200 : 502,
        data: {
          success: status === 'connected',
          connectionStatus: status,
          webhookSubscribed: subResult.subscribed,
          subscriptionWarning: subResult.subscribed
            ? undefined
            : subResult.errorMessage || 'WABA webhook subscription failed.',
          subscriptionError: subResult.subscribed ? undefined : subResult.errorMessage,
          workspace: updated ? toSafeWorkspace(updated.workspace) : undefined,
        },
      };
    }
  }

  if (action === 'test_page_connection') {
    const requestedConnId = String(body.connectionId || '').trim();
    const requestedPageId = String(body.pageId || '').trim();
    if (!requestedConnId && !requestedPageId) {
      return {
        status: 400,
        data: { success: false, error: 'Missing connectionId or pageId to test.' },
      };
    }

    const userConns = await listConnectionsForUid(uid);
    const matches = userConns.filter((c) => {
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
          error: 'Requested Facebook Page connection was not found in your workspace.',
        },
      };
    }

    const target = matches[0];
    const [token, routeCheck, ws] = await Promise.all([
      getConnectionSecretToken(target.secretRef || target.connectionId),
      resolveConnectionByPageId(target.externalId),
      getWorkspaceByUid(uid, { bypassCache: true }),
    ]);

    const geminiKey = getGeminiApiKey();
    const geminiReady = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
    const routeValid = Boolean(routeCheck.ok && routeCheck.uid === uid);
    const routeReason = routeCheck.ok
      ? routeCheck.uid === uid
        ? 'ok'
        : 'ownership_mismatch'
      : routeCheck.reason || 'route_not_found';

    const liveCheck = await verifyFacebookPageConnectionLive({
      pageId: target.externalId,
      accessToken: token || '',
    });

    const nextStatus: ConnectionStatus = !liveCheck.tokenValid
      ? 'token_error'
      : liveCheck.messagesSubscribed
        ? 'connected'
        : 'webhook_error';

    const messengerToggleOn = target.messengerEnabled !== false;
    const commentsToggleOn = target.commentsEnabled !== false;
    const aiAutoReplyEnabled = ws.autoReplyEnabled !== false;
    const missingMessagingScope =
      liveCheck.debugTokenChecked && !liveCheck.hasPagesMessaging;

    const canReceiveAndReply = Boolean(
      routeValid &&
        liveCheck.tokenValid &&
        liveCheck.pageIdMatches &&
        !missingMessagingScope &&
        liveCheck.messagesSubscribed &&
        messengerToggleOn &&
        aiAutoReplyEnabled &&
        geminiReady
    );

    const safeError = !liveCheck.tokenValid
      ? liveCheck.errorMessage || 'Page access token is invalid or does not match this Page.'
      : missingMessagingScope
        ? 'Page token is missing the pages_messaging permission.'
        : !liveCheck.messagesSubscribed
          ? liveCheck.errorMessage ||
            'Messenger webhook (messages) is not subscribed on this Facebook Page.'
          : !routeValid
            ? `Firestore webhook routing check failed (${routeReason}).`
            : '';

    const updated = await updateChannelConnectionMetadata({
      uid,
      connectionId: target.connectionId,
      updates: {
        status: nextStatus,
        tokenValid: liveCheck.tokenValid,
        tokenVerifiedAt: liveCheck.checkedAt,
        tokenErrorCode: liveCheck.tokenValid ? '' : liveCheck.errorCode || '',
        tokenErrorSubcode: liveCheck.tokenValid ? '' : liveCheck.errorSubcode || '',
        ...(liveCheck.tokenExpiresAt ? { tokenExpiresAt: liveCheck.tokenExpiresAt } : {}),
        ...(liveCheck.grantedScopes.length > 0 ? { grantedScopes: liveCheck.grantedScopes } : {}),
        webhookSubscription: {
          subscribed: liveCheck.appSubscribedToPage && liveCheck.subscribedFields.length > 0,
          fields: liveCheck.subscribedFields,
          messagesSubscribed: liveCheck.messagesSubscribed,
          feedSubscribed: liveCheck.feedSubscribed,
          checkedAt: liveCheck.checkedAt,
          httpStatus: liveCheck.httpStatus,
          errorCode: liveCheck.errorCode,
          errorSubcode: liveCheck.errorSubcode,
          errorMessage: liveCheck.messagesSubscribed ? undefined : liveCheck.errorMessage,
          fbtraceId: liveCheck.fbtraceId,
        },
        lastError: safeError,
      },
    });

    await recordDiagnosticEvent(
      {
        stage: 'PAGE_TOKEN_VALIDATED',
        channel: 'messenger',
        tenantUid: uid,
        connectionId: target.connectionId,
        externalId: target.externalId,
        pageId: target.externalId,
        httpStatus: liveCheck.httpStatus,
        success: liveCheck.tokenValid && liveCheck.pageIdMatches,
        detail: liveCheck.tokenValid
          ? `Per-Page test token valid for ${target.externalId} (scopes=${liveCheck.grantedScopes.length})`
          : `Per-Page test token failed: ${liveCheck.errorMessage || 'invalid'}`,
        errorCode: liveCheck.errorCode,
        errorSubcode: liveCheck.errorSubcode,
        fbtraceId: liveCheck.fbtraceId,
      },
      true
    );

    await recordDiagnosticEvent(
      {
        stage: 'MESSENGER_SUBSCRIPTION_VALIDATED',
        channel: 'messenger',
        tenantUid: uid,
        connectionId: target.connectionId,
        externalId: target.externalId,
        pageId: target.externalId,
        httpStatus: liveCheck.httpStatus,
        success: liveCheck.messagesSubscribed,
        detail: liveCheck.messagesSubscribed
          ? `Page-level subscribed_apps active: ${liveCheck.subscribedFields.join(', ')}`
          : `Page-level messages subscription missing (${liveCheck.errorMessage || 'not subscribed'})`,
        errorCode: liveCheck.errorCode,
        errorSubcode: liveCheck.errorSubcode,
        fbtraceId: liveCheck.fbtraceId,
      },
      true
    );

    return {
      status: 200,
      data: {
        success: canReceiveAndReply,
        connectionId: target.connectionId,
        pageId: target.externalId,
        pageName: liveCheck.returnedPageName || target.displayName,
        checkedAt: liveCheck.checkedAt,
        checks: {
          oauthConnected: true,
          routeValid,
          routeReason,
          tokenValid: liveCheck.tokenValid,
          pageIdMatches: liveCheck.pageIdMatches,
          debugTokenChecked: liveCheck.debugTokenChecked,
          grantedScopes: liveCheck.grantedScopes,
          missingRequiredScopes: liveCheck.missingRequiredScopes,
          hasPagesShowList: liveCheck.hasPagesShowList,
          hasPagesManageMetadata: liveCheck.hasPagesManageMetadata,
          hasPagesMessaging: liveCheck.hasPagesMessaging,
          hasPagesReadEngagement: liveCheck.hasPagesReadEngagement,
          hasPagesManageEngagement: liveCheck.hasPagesManageEngagement,
          appSubscribedToPage: liveCheck.appSubscribedToPage,
          messengerWebhookActive: liveCheck.messagesSubscribed,
          postbacksWebhookActive: liveCheck.postbacksSubscribed,
          feedWebhookActive: liveCheck.feedSubscribed,
          subscribedFields: liveCheck.subscribedFields,
          messengerToggleOn,
          commentsToggleOn,
          aiAutoReplyEnabled,
          geminiReady,
          canReceiveAndReply,
        },
        error: safeError || undefined,
        errorCode: liveCheck.errorCode,
        errorSubcode: liveCheck.errorSubcode,
        fbtraceId: liveCheck.fbtraceId,
        workspace: updated ? toSafeWorkspace(updated.workspace) : toSafeWorkspace(ws),
      },
    };
  }

  if (action === 'toggle_connection_channels') {
    const connectionId = String(body.connectionId || '').trim();
    if (!connectionId) {
      return { status: 400, data: { success: false, error: 'Missing connectionId.' } };
    }
    const updates: { messengerEnabled?: boolean; commentsEnabled?: boolean } = {};
    if (typeof body.messengerEnabled === 'boolean') updates.messengerEnabled = body.messengerEnabled;
    if (typeof body.commentsEnabled === 'boolean') updates.commentsEnabled = body.commentsEnabled;
    const updated = await updateChannelConnectionMetadata({ uid, connectionId, updates });
    if (!updated) {
      return { status: 404, data: { success: false, error: 'Connection not found.' } };
    }
    return {
      status: 200,
      data: { success: true, workspace: toSafeWorkspace(updated.workspace) },
    };
  }

  if (action === 'disconnect') {
    const channel = String(body.channel || '').trim().toLowerCase();
    const connectionId = String(body.connectionId || '').trim();
    const externalId = String(body.externalId || body.pageId || body.phoneNumberId || '').trim();

    if (channel === 'messenger' && connectionId) {
      const updated = await updateChannelConnectionMetadata({
        uid,
        connectionId,
        updates: { messengerEnabled: false },
      });
      if (!updated) {
        return { status: 404, data: { success: false, error: 'Page connection not found.' } };
      }
      return {
        status: 200,
        data: { success: true, workspace: toSafeWorkspace(updated.workspace) },
      };
    }

    try {
      const targetKind = channel === 'whatsapp' ? 'whatsapp' : 'facebook_page';
      const result = await disconnectChannelConnection({
        uid,
        channel: targetKind,
        externalId: externalId || undefined,
        connectionId: connectionId || undefined,
      });
      return {
        status: 200,
        data: {
          success: true,
          disconnected: result.disconnected,
          workspace: toSafeWorkspace(result.workspace),
        },
      };
    } catch (err: any) {
      return {
        status: err instanceof PersistenceUnavailableError ? 503 : 500,
        data: { success: false, error: err?.message || 'Could not disconnect channel.' },
      };
    }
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

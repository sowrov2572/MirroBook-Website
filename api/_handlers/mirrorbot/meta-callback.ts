import {
  ChannelOwnershipConflictError,
  PersistenceUnavailableError,
  consumeOAuthState,
  createOAuthSession,
  getChannelRouteOwner,
  getGraphApiVersion,
  recordDiagnosticEvent,
  redactSensitiveTokens,
  sanitizeOAuthReturnPath,
  subscribeFacebookPageWebhook,
  subscribeWhatsAppWabaWebhook,
  toSafeWorkspace,
  upsertChannelConnection,
  type ConnectionStatus,
  type DiscoveredFacebookPage,
  type DiscoveredWhatsAppNumber,
} from '../../_lib/metaStore.js';

function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildSafeReturnUrl(
  returnPath: string,
  payload: Record<string, any>
): string {
  const base = sanitizeOAuthReturnPath(returnPath);
  const qs = new URLSearchParams();
  const channel = typeof payload.channel === 'string' ? payload.channel : '';
  if (channel) qs.set('meta_oauth_channel', channel);

  if (payload.type === 'MIRRORBOT_META_OAUTH_ERROR') {
    qs.set('meta_oauth_status', 'error');
    if (typeof payload.code === 'string' && payload.code.trim()) {
      qs.set('meta_oauth_code', payload.code.trim().slice(0, 64));
    }
    if (typeof payload.error === 'string' && payload.error.trim()) {
      qs.set('meta_oauth_error', payload.error.trim().slice(0, 280));
    }
  } else if (payload.type === 'MIRRORBOT_META_OAUTH_SUCCESS') {
    if (payload.autoConnected) {
      qs.set('meta_oauth_status', payload.subscriptionWarning ? 'connected_warning' : 'connected');
      if (typeof payload.subscriptionWarning === 'string' && payload.subscriptionWarning.trim()) {
        qs.set('meta_oauth_warning', payload.subscriptionWarning.trim().slice(0, 240));
      }
    } else if (typeof payload.sessionId === 'string' && payload.sessionId) {
      qs.set('meta_oauth_status', 'select');
      qs.set('meta_oauth_session', payload.sessionId);
    } else {
      qs.set('meta_oauth_status', 'done');
    }
  }

  const queryStr = qs.toString();
  return queryStr ? `${base}?${queryStr}` : base;
}

function buildPopupHtml(
  payload: Record<string, any>,
  messageText: string,
  targetOrigin = '*',
  returnPath = '/mirrorbot'
): string {
  const safeJson = JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const safeOrigin = JSON.stringify(targetOrigin || '*').replace(/</g, '\\u003c');
  const fallbackUrl = buildSafeReturnUrl(returnPath, payload);
  const safeFallbackUrlJson = JSON.stringify(fallbackUrl).replace(/</g, '\\u003c');
  const safeFallbackUrlAttr = escapeHtml(fallbackUrl);
  const safeText = escapeHtml(messageText);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mirror Bot · Account Connection</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0B0D0C; color: #F5F7F2; font-family: system-ui, -apple-system, sans-serif; padding: 24px; text-align: center; }
    .card { max-width: 440px; background: #121614; border: 1px solid rgba(183,243,74,0.25); border-radius: 16px; padding: 24px; }
    h1 { font-size: 18px; margin: 0 0 8px; color: #B7F34A; }
    p { font-size: 13px; color: #C5CEC6; margin: 0 0 16px; line-height: 1.55; }
    .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .btn { display: inline-block; background: #B7F34A; color: #0B0D0C; font-weight: 700; font-size: 12px; padding: 10px 16px; border-radius: 10px; text-decoration: none; border: none; cursor: pointer; }
    .btn-ghost { background: transparent; color: #D4DBD5; border: 1px solid rgba(255,255,255,0.16); }
  </style>
</head>
<body>
  <div class="card">
    <h1>Mirror Bot</h1>
    <p id="status-msg">${safeText}</p>
    <div class="actions">
      <button type="button" id="close-btn" class="btn" onclick="window.close();">Return to Dashboard</button>
      <a href="${safeFallbackUrlAttr}" class="btn btn-ghost">Open Mirror Bot</a>
    </div>
  </div>
  <script>
    (function () {
      var data = ${safeJson};
      var origin = ${safeOrigin};
      var fallbackUrl = ${safeFallbackUrlJson};
      var deliveredToParent = false;

      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(data, origin);
          deliveredToParent = true;
        }
      } catch (e) {}

      try {
        window.localStorage.setItem(
          'mirrorbot_meta_oauth_result',
          JSON.stringify({ ts: Date.now(), data: data })
        );
      } catch (e) {}

      var bc = null;
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          bc = new BroadcastChannel('mirrorbot_meta_oauth');
          bc.onmessage = function (ev) {
            if (ev && ev.data && ev.data.type === 'MIRRORBOT_META_OAUTH_PONG') {
              deliveredToParent = true;
              try { bc.postMessage(data); } catch (e) {}
              setTimeout(function () { try { window.close(); } catch (e) {} }, 250);
            }
          };
          bc.postMessage(data);
          bc.postMessage({ type: 'MIRRORBOT_META_OAUTH_PING' });
        }
      } catch (e) {}

      if (deliveredToParent) {
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, 350);
        return;
      }

      setTimeout(function () {
        if (bc) {
          try { bc.close(); } catch (e) {}
        }
        if (deliveredToParent) {
          try { window.close(); } catch (e) {}
          var msgEl = document.getElementById('status-msg');
          if (msgEl) {
            msgEl.textContent = 'Synced with your Mirror Bot dashboard! You can close this window.';
          }
          return;
        }
        window.location.replace(fallbackUrl);
      }, 650);
    })();
  </script>
</body>
</html>`;
}

async function inspectTokenMetadata(
  inputToken: string,
  appId: string,
  appSecret: string,
  graphVersion: string
): Promise<{ isValid?: boolean; expiresAt?: string; grantedScopes?: string[] }> {
  if (!inputToken || !appId || !appSecret) return {};
  try {
    const url = new URL(`https://graph.facebook.com/${graphVersion}/debug_token`);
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

export async function processMetaCallback(query: URLSearchParams): Promise<{
  status: number;
  html: string;
}> {
  const oauthError = query.get('error_description') || query.get('error');
  if (oauthError) {
    return {
      status: 200,
      html: buildPopupHtml(
        { type: 'MIRRORBOT_META_OAUTH_ERROR', error: oauthError },
        `Login was cancelled or denied: ${oauthError}`
      ),
    };
  }

  const code = (query.get('code') || '').trim();
  const state = (query.get('state') || '').trim();

  if (!code || !state) {
    const appIdSet = Boolean((process.env.META_APP_ID || '').trim());
    const appSecretSet = Boolean((process.env.META_APP_SECRET || '').trim());
    const statusMsg =
      appIdSet && appSecretSet
        ? 'Mirror Bot Meta OAuth Callback endpoint is live and ready. Paste this URL into Meta App Dashboard → Facebook Login for Business → Valid OAuth Redirect URIs.'
        : 'Mirror Bot Meta OAuth Callback endpoint is live. Next step: add META_APP_ID and META_APP_SECRET in your server Environment Variables / Secrets, and paste this URL into Meta App Dashboard → Valid OAuth Redirect URIs.';
    return {
      status: 200,
      html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mirror Bot · OAuth Callback Active</title>
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0B0D0C; color: #F5F7F2; font-family: system-ui, -apple-system, sans-serif; padding: 24px; text-align: center; }
    .card { max-width: 480px; background: #121614; border: 1px solid rgba(183,243,74,0.28); border-radius: 18px; padding: 28px; }
    img { width: 52px; height: 52px; border-radius: 14px; margin-bottom: 12px; }
    h1 { font-size: 18px; margin: 0 0 10px; color: #B7F34A; }
    p { font-size: 13px; color: #C5CEC6; margin: 0 0 18px; line-height: 1.6; }
    a { display: inline-block; background: #B7F34A; color: #0B0D0C; font-weight: 700; font-size: 12px; padding: 10px 18px; border-radius: 10px; text-decoration: none; }
  </style>
</head>
<body>
  <div class="card">
    <img src="/mirrorbot-icon.png" alt="Mirror Bot" />
    <h1>OAuth Callback Endpoint Active</h1>
    <p>${escapeHtml(statusMsg)}</p>
    <a href="/mirrorbot">Open Mirror Bot</a>
  </div>
</body>
</html>`,
    };
  }

  const stateEntry = consumeOAuthState(state);
  if (!stateEntry || !stateEntry.uid) {
    return {
      status: 400,
      html: buildPopupHtml(
        { type: 'MIRRORBOT_META_OAUTH_ERROR', error: 'Login session expired. Please try again.' },
        'Your login session expired. Please click Connect again.'
      ),
    };
  }

  const appId = (process.env.META_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();
  if (!appId || !appSecret) {
    return {
      status: 503,
      html: buildPopupHtml(
        { type: 'MIRRORBOT_META_OAUTH_ERROR', error: 'Meta App credentials are not configured.' },
        'Meta connection is not configured on the server yet.'
      ),
    };
  }

  let callbackOrigin = '*';
  try {
    callbackOrigin = new URL(stateEntry.redirectUri).origin;
  } catch {
    callbackOrigin = '*';
  }
  const returnPath = sanitizeOAuthReturnPath(stateEntry.returnPath);

  try {
    const graphVersion = getGraphApiVersion();
    // 1. Exchange authorization code via POST body (client_secret never in URL)
    const tokenParams = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: stateEntry.redirectUri,
      code,
    });
    const tokenRes = await fetch(`https://graph.facebook.com/${graphVersion}/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });
    const tokenData: any = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok || !tokenData?.access_token) {
      const msg = tokenData?.error?.message || 'Could not exchange Facebook login code.';
      return {
        status: 200,
        html: buildPopupHtml(
          { type: 'MIRRORBOT_META_OAUTH_ERROR', channel: stateEntry.channel, error: msg },
          msg,
          callbackOrigin,
          returnPath
        ),
      };
    }

    let userAccessToken: string = String(tokenData.access_token);

    // 2. Upgrade to long-lived user token (best effort; Page tokens minted from long-lived user tokens never expire)
    try {
      const longParams = new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: userAccessToken,
      });
      const longRes = await fetch(`https://graph.facebook.com/${graphVersion}/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: longParams.toString(),
      });
      const longData: any = await longRes.json().catch(() => null);
      if (longRes.ok && longData?.access_token) {
        userAccessToken = String(longData.access_token);
      }
    } catch {
      // Keep short-lived token if upgrade fails
    }

    const pages: DiscoveredFacebookPage[] = [];
    const seenPageIds = new Set<string>();
    const whatsappNumbers: DiscoveredWhatsAppNumber[] = [];

    // 3. Fetch ALL managed Facebook Pages (paginated up to 10 batches / 1,000 Pages)
    let fbGraphError = '';
    try {
      let nextUrl: string | null =
        `https://graph.facebook.com/${graphVersion}/me/accounts?fields=id,name,category,access_token&limit=100`;
      let pageBatches = 0;
      while (nextUrl && pageBatches < 10) {
        pageBatches += 1;
        const pagesRes = await fetch(nextUrl, {
          headers: { Authorization: `Bearer ${userAccessToken}` },
        });
        const pagesJson: any = await pagesRes.json().catch(() => null);
        if (!pagesRes.ok || !Array.isArray(pagesJson?.data)) {
          if (!pagesRes.ok && !fbGraphError && pagesJson?.error?.message) {
            fbGraphError = redactSensitiveTokens(String(pagesJson.error.message)).slice(0, 220);
          }
          break;
        }
        for (const p of pagesJson.data) {
          const pid = String(p?.id || '').trim();
          if (pid && p?.access_token && !seenPageIds.has(pid)) {
            seenPageIds.add(pid);
            pages.push({
              id: pid,
              name: String(p.name || 'Facebook Page'),
              category: String(p.category || ''),
              accessToken: String(p.access_token),
            });
          }
        }
        nextUrl =
          typeof pagesJson?.paging?.next === 'string' &&
          pagesJson.paging.next.startsWith('https://graph.facebook.com/')
            ? pagesJson.paging.next
            : null;
      }
    } catch (err: any) {
      if (!fbGraphError && err?.message) {
        fbGraphError = redactSensitiveTokens(String(err.message)).slice(0, 220);
      }
    }

    // 4. Fetch WhatsApp Business Accounts & phone numbers
    const seenWaPhoneIds = new Set<string>();
    const addDiscoveredWa = (entry: DiscoveredWhatsAppNumber) => {
      if (!entry.phoneNumberId || seenWaPhoneIds.has(entry.phoneNumberId)) return;
      seenWaPhoneIds.add(entry.phoneNumberId);
      whatsappNumbers.push(entry);
    };

    const discoveredWabaMap = new Map<string, string>();
    const discoveredBizMap = new Map<string, string>();
    let waGraphError = '';

    // 4a. Discover WABA IDs and Business IDs via debug_token granular_scopes
    try {
      const appToken = `${appId}|${appSecret}`;
      const dbgUrl = new URL(`https://graph.facebook.com/${graphVersion}/debug_token`);
      dbgUrl.searchParams.set('input_token', userAccessToken);
      const dbgRes = await fetch(dbgUrl.toString(), {
        headers: { Authorization: `Bearer ${appToken}` },
      });
      const dbgJson: any = await dbgRes.json().catch(() => null);
      const granularScopes = Array.isArray(dbgJson?.data?.granular_scopes)
        ? dbgJson.data.granular_scopes
        : [];
      for (const gs of granularScopes) {
        const scopeName = String(gs?.scope || '');
        const targetIds = Array.isArray(gs?.target_ids) ? gs.target_ids : [];
        if (
          scopeName === 'whatsapp_business_management' ||
          scopeName === 'whatsapp_business_messaging'
        ) {
          for (const tid of targetIds) {
            const cleanTid = String(tid || '').trim();
            if (/^\d{5,32}$/.test(cleanTid) && !discoveredWabaMap.has(cleanTid)) {
              discoveredWabaMap.set(cleanTid, 'WhatsApp Business');
            }
          }
        } else if (scopeName === 'business_management') {
          for (const tid of targetIds) {
            const cleanTid = String(tid || '').trim();
            if (/^\d{5,32}$/.test(cleanTid) && !discoveredBizMap.has(cleanTid)) {
              discoveredBizMap.set(cleanTid, 'Meta Business');
            }
          }
        }
      }
    } catch {
      // Best-effort granular scope lookup
    }

    // 4b. Fetch /me/businesses
    try {
      const bizRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/me/businesses?fields=id,name&limit=25`,
        { headers: { Authorization: `Bearer ${userAccessToken}` } }
      );
      const bizJson: any = await bizRes.json().catch(() => null);
      if (!bizRes.ok && bizJson?.error?.message) {
        waGraphError = String(bizJson.error.message).slice(0, 200);
      }
      if (bizRes.ok && Array.isArray(bizJson?.data)) {
        for (const biz of bizJson.data) {
          const bid = String(biz?.id || '').trim();
          if (bid) {
            discoveredBizMap.set(bid, String(biz?.name || 'Meta Business'));
          }
        }
      }
    } catch {
      // Continue
    }

    // 4c. Query owned and client WABAs for each Business
    for (const [bizId, bizName] of discoveredBizMap.entries()) {
      for (const edge of ['owned_whatsapp_business_accounts', 'client_whatsapp_business_accounts']) {
        try {
          const wabaListRes = await fetch(
            `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(bizId)}/${edge}?fields=id,name&limit=25`,
            { headers: { Authorization: `Bearer ${userAccessToken}` } }
          );
          const wabaListJson: any = await wabaListRes.json().catch(() => null);
          if (wabaListRes.ok && Array.isArray(wabaListJson?.data)) {
            for (const waba of wabaListJson.data) {
              const wid = String(waba?.id || '').trim();
              if (wid) {
                discoveredWabaMap.set(wid, String(waba?.name || bizName || 'WhatsApp Business'));
              }
            }
          } else if (!wabaListRes.ok && !waGraphError && wabaListJson?.error?.message) {
            waGraphError = String(wabaListJson.error.message).slice(0, 200);
          }
        } catch {
          // Continue
        }
      }
    }

    // 4d. Query phone numbers for every discovered WABA ID
    for (const [wabaId, wabaLabel] of discoveredWabaMap.entries()) {
      try {
        const phonesRes = await fetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}/phone_numbers?fields=id,display_phone_number,verified_name&limit=25`,
          { headers: { Authorization: `Bearer ${userAccessToken}` } }
        );
        const phonesJson: any = await phonesRes.json().catch(() => null);
        if (phonesRes.ok && Array.isArray(phonesJson?.data)) {
          for (const phone of phonesJson.data) {
            if (phone?.id) {
              addDiscoveredWa({
                wabaId,
                wabaName: wabaLabel,
                phoneNumberId: String(phone.id),
                displayPhone: String(phone.display_phone_number || phone.id),
                verifiedName: String(phone.verified_name || wabaLabel || 'WhatsApp Business'),
                accessToken: userAccessToken,
              });
            }
          }
          continue;
        }

        const directRes = await fetch(
          `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(wabaId)}?fields=id,display_phone_number,verified_name`,
          { headers: { Authorization: `Bearer ${userAccessToken}` } }
        );
        const directJson: any = await directRes.json().catch(() => null);
        if (directRes.ok && directJson?.id && directJson?.display_phone_number) {
          addDiscoveredWa({
            wabaId: '',
            wabaName: String(directJson.verified_name || wabaLabel || 'WhatsApp Business'),
            phoneNumberId: String(directJson.id),
            displayPhone: String(directJson.display_phone_number),
            verifiedName: String(directJson.verified_name || wabaLabel || 'WhatsApp Business'),
            accessToken: userAccessToken,
          });
        } else if (!phonesRes.ok && !waGraphError && phonesJson?.error?.message) {
          waGraphError = String(phonesJson.error.message).slice(0, 200);
        }
      } catch {
        // Continue
      }
    }

    // Store discovered tokens strictly server-side bound to this customer UID
    const session = await createOAuthSession({
      uid: stateEntry.uid,
      channel: stateEntry.channel,
      pages,
      whatsappNumbers,
    });

    let autoConnected = false;
    let safeWorkspace = null;
    let subscriptionWarning: string | undefined;

    const pagesWithStatus = await Promise.all(
      pages.map(async (p) => {
        const ownerUid = await getChannelRouteOwner('page', p.id);
        return {
          id: p.id,
          name: p.name,
          category: p.category,
          alreadyConnectedToOther: Boolean(ownerUid && ownerUid !== stateEntry.uid),
          alreadyConnectedToSelf: Boolean(ownerUid && ownerUid === stateEntry.uid),
        };
      })
    );

    const whatsappWithStatus = await Promise.all(
      whatsappNumbers.map(async (w) => {
        const ownerUid = await getChannelRouteOwner('wa', w.phoneNumberId);
        return {
          wabaId: w.wabaId,
          wabaName: w.wabaName,
          phoneNumberId: w.phoneNumberId,
          displayPhone: w.displayPhone,
          verifiedName: w.verifiedName,
          alreadyConnectedToOther: Boolean(ownerUid && ownerUid !== stateEntry.uid),
          alreadyConnectedToSelf: Boolean(ownerUid && ownerUid === stateEntry.uid),
        };
      })
    );

    // No discovered Facebook Pages -> return clear error instead of silent empty picker
    if (
      (stateEntry.channel === 'facebook' || stateEntry.channel === 'messenger') &&
      pages.length === 0
    ) {
      await recordDiagnosticEvent(
        {
          stage: 'CONNECTION_VALIDATED',
          channel: 'system',
          tenantUid: stateEntry.uid,
          success: false,
          detail: fbGraphError
            ? `Facebook OAuth /me/accounts failed: ${fbGraphError}`
            : 'Facebook OAuth returned 0 Pages (user did not grant access to any managed Facebook Page).',
        },
        true
      );
      const msg = fbGraphError
        ? `Facebook Page লোড করা যায়নি: ${fbGraphError}`
        : 'এই ফেসবুক অ্যাকাউন্ট থেকে কোনো Facebook Page পাওয়া যায়নি। লগইনের সময় আপনার যে পেজগুলো কানেক্ট করতে চান সেগুলো টিক দিয়ে সিলেক্ট করুন। (No Facebook Pages were returned. During Facebook Login, select the Pages you manage and grant permission.)';
      return {
        status: 200,
        html: buildPopupHtml(
          {
            type: 'MIRRORBOT_META_OAUTH_ERROR',
            channel: stateEntry.channel,
            code: 'NO_FB_PAGES',
            error: msg,
          },
          msg,
          callbackOrigin,
          returnPath
        ),
      };
    }

    // Single discovered Facebook Page -> atomically connect (preserving any other Pages this user already connected!)
    if (
      (stateEntry.channel === 'facebook' || stateEntry.channel === 'messenger') &&
      pages.length === 1
    ) {
      const page = pages[0];
      const existingOwner = await getChannelRouteOwner('page', page.id);
      if (existingOwner && existingOwner !== stateEntry.uid) {
        const msg =
          'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি পেজ চেষ্টা করুন। (This Facebook Page is already connected to another Mirror Bot account.)';
        return {
          status: 200,
          html: buildPopupHtml(
            {
              type: 'MIRRORBOT_META_OAUTH_ERROR',
              channel: stateEntry.channel,
              code: 'PAGE_ALREADY_CONNECTED',
              error: msg,
            },
            msg,
            callbackOrigin,
            returnPath
          ),
        };
      }

      const [subResult, tokenMeta] = await Promise.all([
        subscribeFacebookPageWebhook(page.id, page.accessToken),
        inspectTokenMetadata(page.accessToken, appId, appSecret, graphVersion),
      ]);

      const nowIso = new Date().toISOString();
      const isTokenErr =
        subResult.httpStatus === 401 ||
        subResult.errorCode === '190' ||
        tokenMeta.isValid === false;
      const status: ConnectionStatus = isTokenErr
        ? 'token_error'
        : subResult.subscribed && subResult.messagesSubscribed
          ? 'connected'
          : 'webhook_error';

      const { connection, workspace } = await upsertChannelConnection({
        uid: stateEntry.uid,
        channel: 'facebook_page',
        externalId: page.id,
        displayName: page.name,
        category: page.category,
        accessToken: page.accessToken,
        status,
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
        lastError: isTokenErr
          ? subResult.errorMessage || 'Page access token was rejected by Meta (401/190). Please reconnect.'
          : !subResult.subscribed
            ? subResult.errorMessage || 'Page webhook subscription failed.'
            : !subResult.messagesSubscribed
              ? `Messenger webhook (messages) not subscribed: ${subResult.errorMessage || 'check pages_messaging permission'}`
              : subResult.feedSubscribed
                ? ''
                : `Comments webhook (feed) not subscribed: ${subResult.feedErrorMessage || 'missing permission'}`,
      });

      await recordDiagnosticEvent(
        {
          stage: status === 'connected' ? 'WEBHOOK_VALIDATED' : 'REPLY_SEND_FAILED',
          channel: 'system',
          tenantUid: stateEntry.uid,
          connectionId: connection.connectionId,
          externalId: page.id,
          pageId: page.id,
          httpStatus: subResult.httpStatus,
          success: status === 'connected',
          detail:
            status === 'connected'
              ? `Page subscribed via OAuth (${subResult.fields.join(', ')}${subResult.feedSubscribed ? '' : '; feed NOT subscribed'})`
              : `OAuth Page webhook status=${status}: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );

      if (isTokenErr) {
        subscriptionWarning = `Page saved, but Meta rejected the Page token (${subResult.errorCode || subResult.httpStatus}). Please reconnect this Page.`;
      } else if (!subResult.subscribed) {
        subscriptionWarning = `Page saved, but webhook subscription failed: ${subResult.errorMessage || 'Check Meta permissions and click Retry Webhook.'}`;
      } else if (!subResult.messagesSubscribed) {
        subscriptionWarning = `Page saved, but Messenger webhook (messages) could not subscribe: ${subResult.errorMessage || 'Check pages_messaging permission and click Retry Webhook.'}`;
      } else if (!subResult.feedSubscribed) {
        subscriptionWarning = `Messenger is active, but Page comment webhook (feed) could not subscribe: ${subResult.feedErrorMessage || 'Check feed permission in Meta App.'}`;
      }

      safeWorkspace = toSafeWorkspace(workspace);
      autoConnected = true;
    } else if (stateEntry.channel === 'whatsapp' && whatsappNumbers.length === 0) {
      await recordDiagnosticEvent(
        {
          stage: 'CONNECTION_VALIDATED',
          channel: 'whatsapp',
          tenantUid: stateEntry.uid,
          success: false,
          detail: waGraphError
            ? `WhatsApp OAuth returned 0 numbers: ${waGraphError}`
            : 'WhatsApp OAuth returned 0 phone numbers (no WABA granted or linked to Meta Business account).',
        },
        true
      );
      const msg =
        'এই মেটা অ্যাকাউন্ট থেকে কোনো WhatsApp Business Phone Number পাওয়া যায়নি। ড্যাশবোর্ডে "Phone ID ও Token দিয়ে সরাসরি কানেক্ট" ব্যবহার করে আপনার WhatsApp Phone Number ID ও Access Token যুক্ত করুন। (No WhatsApp Business phone number was returned by Meta OAuth. You can connect directly using Phone Number ID & Access Token in Mirror Bot.)';
      return {
        status: 200,
        html: buildPopupHtml(
          {
            type: 'MIRRORBOT_META_OAUTH_ERROR',
            channel: 'whatsapp',
            code: 'NO_WA_NUMBERS',
            error: msg,
          },
          msg,
          callbackOrigin,
          returnPath
        ),
      };
    } else if (stateEntry.channel === 'whatsapp' && whatsappNumbers.length === 1) {
      const wa = whatsappNumbers[0];
      const existingOwner = await getChannelRouteOwner('wa', wa.phoneNumberId);
      if (existingOwner && existingOwner !== stateEntry.uid) {
        const msg =
          'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি নম্বর চেষ্টা করুন। (This WhatsApp number is already connected to another Mirror Bot account.)';
        return {
          status: 200,
          html: buildPopupHtml(
            {
              type: 'MIRRORBOT_META_OAUTH_ERROR',
              channel: 'whatsapp',
              code: 'WA_ALREADY_CONNECTED',
              error: msg,
            },
            msg,
            callbackOrigin,
            returnPath
          ),
        };
      }

      const [subResult, tokenMeta] = await Promise.all([
        subscribeWhatsAppWabaWebhook(wa.wabaId, wa.accessToken),
        inspectTokenMetadata(wa.accessToken, appId, appSecret, graphVersion),
      ]);
      const nowIso = new Date().toISOString();
      const isWaTokenErr = subResult.httpStatus === 401 || subResult.errorCode === '190';
      const status: ConnectionStatus = isWaTokenErr
        ? 'token_error'
        : subResult.subscribed
          ? 'connected'
          : 'webhook_error';

      const { connection, workspace } = await upsertChannelConnection({
        uid: stateEntry.uid,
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
          tenantUid: stateEntry.uid,
          connectionId: connection.connectionId,
          externalId: wa.phoneNumberId,
          pageId: wa.phoneNumberId,
          httpStatus: subResult.httpStatus,
          success: subResult.subscribed,
          detail: subResult.subscribed
            ? `WhatsApp connected & WABA subscribed (${wa.displayPhone || wa.phoneNumberId})`
            : `WhatsApp saved, but WABA webhook subscription failed: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );

      if (!subResult.subscribed) {
        subscriptionWarning = `WhatsApp number saved, but WABA webhook subscription failed: ${subResult.errorMessage || 'Please retry webhook subscription from Channels.'}`;
      }

      safeWorkspace = toSafeWorkspace(workspace);
      autoConnected = true;
    }

    const popupMsg = autoConnected
      ? subscriptionWarning
        ? `Account linked with warning: ${subscriptionWarning}`
        : 'Connected! Live AI auto-reply is now active. Closing window...'
      : 'Login successful! Choose your account in Mirror Bot. Closing window...';

    return {
      status: 200,
      html: buildPopupHtml(
        {
          type: 'MIRRORBOT_META_OAUTH_SUCCESS',
          channel: stateEntry.channel,
          sessionId: session.id,
          autoConnected,
          subscriptionWarning,
          workspace: safeWorkspace,
          pages: pagesWithStatus,
          whatsappNumbers: whatsappWithStatus,
        },
        popupMsg,
        callbackOrigin,
        returnPath
      ),
    };
  } catch (err: any) {
    const code =
      err instanceof ChannelOwnershipConflictError
        ? stateEntry.channel === 'whatsapp'
          ? 'WA_ALREADY_CONNECTED'
          : 'PAGE_ALREADY_CONNECTED'
        : err instanceof PersistenceUnavailableError
          ? 'PERSISTENCE_UNAVAILABLE'
          : undefined;
    const msg = err?.message || 'Unexpected error during Meta OAuth callback.';
    return {
      status: 200,
      html: buildPopupHtml(
        {
          type: 'MIRRORBOT_META_OAUTH_ERROR',
          channel: stateEntry.channel,
          code,
          error: msg,
        },
        msg,
        callbackOrigin,
        returnPath
      ),
    };
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).send('Method not allowed');
    return;
  }

  const urlObj = new URL(req.url || '/', 'https://mirrorbook.site');
  const params = new URLSearchParams(urlObj.searchParams);
  if (req.query && typeof req.query === 'object') {
    for (const [key, value] of Object.entries(req.query)) {
      if (!params.has(key) && value !== undefined && value !== null) {
        params.set(key, Array.isArray(value) ? String(value[0] ?? '') : String(value));
      }
    }
  }

  const result = await processMetaCallback(params);
  res.status(result.status);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(result.html);
}

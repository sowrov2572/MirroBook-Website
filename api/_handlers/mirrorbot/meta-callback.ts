import {
  consumeOAuthState,
  createOAuthSession,
  getChannelRouteOwner,
  getGraphApiVersion,
  getWorkspaceByUid,
  recordDiagnosticEvent,
  sanitizeOAuthReturnPath,
  saveWorkspaceByUid,
  subscribeFacebookPageWebhook,
  toSafeWorkspace,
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
      qs.set('meta_oauth_status', 'connected');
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

      // 1. Direct opener postMessage (works when browser preserves window.opener)
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(data, origin);
          deliveredToParent = true;
        }
      } catch (e) {}

      // 2. Same-origin localStorage handoff (works even when Meta COOP severs window.opener)
      try {
        window.localStorage.setItem(
          'mirrorbot_meta_oauth_result',
          JSON.stringify({ ts: Date.now(), data: data })
        );
      } catch (e) {}

      // 3. BroadcastChannel handoff + parent-alive check (prevents redirecting popup into a duplicate page!)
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

      // Wait briefly for parent dashboard tab to reply via BroadcastChannel before deciding whether to close or redirect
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
        // Only redirect when no parent Mirror Bot tab responded (e.g. same-tab navigation)
        window.location.replace(fallbackUrl);
      }, 650);
    })();
  </script>
</body>
</html>`;
}

async function subscribeWabaWebhook(wabaId: string, accessToken: string): Promise<boolean> {
  const version = getGraphApiVersion();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(wabaId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    return res.ok;
  } catch {
    return false;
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
        html: buildPopupHtml({ type: 'MIRRORBOT_META_OAUTH_ERROR', error: msg }, msg),
      };
    }

    let userAccessToken: string = String(tokenData.access_token);

    // 2. Upgrade to long-lived user token (best effort)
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
    const whatsappNumbers: DiscoveredWhatsAppNumber[] = [];

    // 3. Fetch managed Facebook Pages
    try {
      const pagesRes = await fetch(
        `https://graph.facebook.com/${graphVersion}/me/accounts?fields=id,name,category,access_token&limit=25`,
        { headers: { Authorization: `Bearer ${userAccessToken}` } }
      );
      const pagesJson: any = await pagesRes.json().catch(() => null);
      if (pagesRes.ok && Array.isArray(pagesJson?.data)) {
        for (const p of pagesJson.data) {
          if (p?.id && p?.access_token) {
            pages.push({
              id: String(p.id),
              name: String(p.name || 'Facebook Page'),
              category: String(p.category || ''),
              accessToken: String(p.access_token),
            });
          }
        }
      }
    } catch {
      // Ignore if WhatsApp-only scopes were granted
    }

    // 4. Fetch WhatsApp Business Accounts & phone numbers (resilient isolated queries so a single restricted edge never wipes discovery)
    const seenWaPhoneIds = new Set<string>();
    const addDiscoveredWa = (entry: DiscoveredWhatsAppNumber) => {
      if (!entry.phoneNumberId || seenWaPhoneIds.has(entry.phoneNumberId)) return;
      seenWaPhoneIds.add(entry.phoneNumberId);
      whatsappNumbers.push(entry);
    };

    const discoveredWabaMap = new Map<string, string>(); // wabaId -> label
    const discoveredBizMap = new Map<string, string>(); // businessId -> name
    let waGraphError = '';

    // 4a. Discover WABA IDs and Business IDs explicitly granted via debug_token granular_scopes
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

    // 4b. Fetch /me/businesses with flat fields first (never fails because of nested edge permissions)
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
      // Continue with any granular business / WABA IDs
    }

    // 4c. For each Business ID, independently query owned and client WABAs in separate try/catch calls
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
          // Continue checking next edge/business
        }
      }
    }

    // 4d. Query phone numbers for every discovered WABA ID (with direct Phone Number ID fallback)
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

        // Fallback: if the granular target ID was a direct Phone Number ID instead of a WABA ID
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
        // Continue to next WABA
      }
    }

    // Store tokens strictly server-side bound to this customer UID
    const session = await createOAuthSession({
      uid: stateEntry.uid,
      channel: stateEntry.channel,
      pages,
      whatsappNumbers,
    });
    let callbackOrigin = '*';
    try {
      callbackOrigin = new URL(stateEntry.redirectUri).origin;
    } catch {
      callbackOrigin = '*';
    }

    let autoConnected = false;
    let safeWorkspace = null;
    const currentWorkspace = await getWorkspaceByUid(stateEntry.uid);

    // Check which discovered pages / WhatsApp numbers are already claimed by another Mirror Bot account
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

    const returnPath = sanitizeOAuthReturnPath(stateEntry.returnPath);

    if (
      (stateEntry.channel === 'facebook' || stateEntry.channel === 'messenger') &&
      pages.length === 1
    ) {
      const page = pages[0];
      const existingOwner = await getChannelRouteOwner('page', page.id);
      if (existingOwner && existingOwner !== stateEntry.uid) {
        const msg =
          'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। এটি দিয়ে পুনরায় কানেক্ট করা সম্ভব নয় — অনুগ্রহ করে অন্য একটি পেজ চেষ্টা করুন। (This Facebook Page is already connected to another Mirror Bot account. Please try a different page.)';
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
      if (
        currentWorkspace.facebookPage.connected &&
        currentWorkspace.facebookPage.pageId &&
        currentWorkspace.facebookPage.pageId !== page.id
      ) {
        const msg =
          'একটি গুগল/মিরর বুক অ্যাকাউন্ট থেকে শুধুমাত্র ১টি ফেসবুক পেজ কানেক্ট করা যাবে। নতুন পেজ যোগ করতে আগে বর্তমান পেজটি ডিসকানেক্ট করুন। (Only 1 Facebook Page can be connected per account. Disconnect your current page first.)';
        return {
          status: 200,
          html: buildPopupHtml(
            {
              type: 'MIRRORBOT_META_OAUTH_ERROR',
              channel: stateEntry.channel,
              code: 'ONE_PAGE_LIMIT',
              error: msg,
            },
            msg,
            callbackOrigin,
            returnPath
          ),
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
            ? `Page subscribed via OAuth callback (${subResult.fields.join(', ')})`
            : `OAuth Page subscribe failed: ${subResult.errorMessage || 'unknown'}`,
          errorCode: subResult.errorCode,
          errorSubcode: subResult.errorSubcode,
          fbtraceId: subResult.fbtraceId,
        },
        true
      );
      const nowIso = new Date().toISOString();
      const updated = await saveWorkspaceByUid(stateEntry.uid, (curr) => ({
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
      safeWorkspace = toSafeWorkspace(updated);
      autoConnected = true;
    } else if (stateEntry.channel === 'whatsapp' && whatsappNumbers.length === 0) {
      await recordDiagnosticEvent(
        {
          stage: 'MESSAGE_PROCESSING_FAILED',
          channel: 'whatsapp',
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
          'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। এটি দিয়ে পুনরায় কানেক্ট করা সম্ভব নয় — অন্য একটি নম্বর চেষ্টা করুন। (This WhatsApp number is already connected to another Mirror Bot account. Please try another number.)';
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
      if (
        currentWorkspace.whatsapp.connected &&
        currentWorkspace.whatsapp.phoneNumberId &&
        currentWorkspace.whatsapp.phoneNumberId !== wa.phoneNumberId
      ) {
        const msg =
          'একটি অ্যাকাউন্ট থেকে শুধুমাত্র ১টি হোয়াটসঅ্যাপ নম্বর কানেক্ট করা যাবে। নতুন নম্বর যোগ করতে আগে বর্তমান নম্বরটি ডিসকানেক্ট করুন। (Only 1 WhatsApp number can be connected per account.)';
        return {
          status: 200,
          html: buildPopupHtml(
            {
              type: 'MIRRORBOT_META_OAUTH_ERROR',
              channel: 'whatsapp',
              code: 'ONE_WA_LIMIT',
              error: msg,
            },
            msg,
            callbackOrigin,
            returnPath
          ),
        };
      }

      const wabaSubscribed = wa.wabaId
        ? await subscribeWabaWebhook(wa.wabaId, wa.accessToken)
        : false;
      const nowIso = new Date().toISOString();
      const updated = await saveWorkspaceByUid(stateEntry.uid, (curr) => ({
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
          detail: `WhatsApp connected via OAuth (${wa.displayPhone || wa.phoneNumberId}; WABA webhook: ${wabaSubscribed ? 'subscribed' : 'skipped'})`,
        },
        true
      );
      safeWorkspace = toSafeWorkspace(updated);
      autoConnected = true;
    }

    // Send ONLY safe public metadata (zero access tokens!) to opener / dashboard
    return {
      status: 200,
      html: buildPopupHtml(
        {
          type: 'MIRRORBOT_META_OAUTH_SUCCESS',
          channel: stateEntry.channel,
          sessionId: session.id,
          autoConnected,
          workspace: safeWorkspace,
          pages: pagesWithStatus,
          whatsappNumbers: whatsappWithStatus,
        },
        autoConnected
          ? 'Connected! Live AI auto-reply is now active. Closing window...'
          : 'Login successful! Choose your account in Mirror Bot. Closing window...',
        callbackOrigin,
        returnPath
      ),
    };
  } catch (err: any) {
    const msg = err?.message || 'Unexpected error during Meta OAuth callback.';
    return {
      status: 200,
      html: buildPopupHtml(
        { type: 'MIRRORBOT_META_OAUTH_ERROR', channel: stateEntry.channel, error: msg },
        msg,
        '*',
        sanitizeOAuthReturnPath(stateEntry.returnPath)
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

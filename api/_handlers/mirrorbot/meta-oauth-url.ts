import {
  createOAuthState,
  getGraphApiVersion,
  isGmailCaller,
  resolveMetaCallbackUrl,
  sanitizeOAuthReturnPath,
  verifyCallerAuth,
  type MetaChannelType,
} from '../../_lib/metaStore.js';

function resolveChannelScopes(channel: MetaChannelType): string {
  if (channel === 'whatsapp') {
    const customWa = (process.env.META_WHATSAPP_SCOPES || '').trim();
    if (customWa) return customWa;
    return [
      'whatsapp_business_management',
      'whatsapp_business_messaging',
      'business_management',
    ].join(',');
  }

  const customFb = (process.env.META_FACEBOOK_SCOPES || '').trim();
  if (customFb) return customFb;

  const scopes = [
    'pages_show_list',
    'pages_messaging',
    'pages_manage_metadata',
    'pages_read_engagement',
    'business_management',
  ];
  if ((process.env.META_ENABLE_COMMENT_SCOPES || '').trim().toLowerCase() === 'true') {
    scopes.push('pages_manage_engagement');
  }
  return scopes.join(',');
}

export interface MetaOAuthUrlResult {
  status: number;
  data: {
    success: boolean;
    configured: boolean;
    channel: MetaChannelType;
    url?: string;
    redirectUri?: string;
    error?: string;
  };
}

function normalizeChannel(raw?: string | null): MetaChannelType {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'messenger') return 'messenger';
  if (val === 'whatsapp') return 'whatsapp';
  return 'facebook';
}

export async function processMetaOAuthUrl(params: {
  channel?: string | null;
  returnPath?: string | null;
  requestOrigin?: string;
  authorizationHeader?: string;
}): Promise<MetaOAuthUrlResult> {
  const channel = normalizeChannel(params.channel);

  const caller = await verifyCallerAuth(params.authorizationHeader);
  if (!caller) {
    return {
      status: 401,
      data: {
        success: false,
        configured: false,
        channel,
        error: 'Please sign in to your MirrorBook account first to connect this channel.',
      },
    };
  }
  if (!isGmailCaller(caller)) {
    return {
      status: 403,
      data: {
        success: false,
        configured: false,
        channel,
        error:
          'মিরর বট ব্যবহার করতে Gmail অ্যাকাউন্ট দিয়ে লগইন করুন। (A Gmail account is required to connect channels in Mirror Bot.)',
      },
    };
  }

  const callbackUrl = resolveMetaCallbackUrl(params.requestOrigin);
  const returnPath = sanitizeOAuthReturnPath(params.returnPath);
  const appId = (process.env.META_APP_ID || '').trim();
  const appSecret = (process.env.META_APP_SECRET || '').trim();

  if (!appId || !appSecret) {
    return {
      status: 200,
      data: {
        success: false,
        configured: false,
        channel,
        error:
          'Facebook & WhatsApp login is currently being finalized by MirrorBook. Please try again shortly or contact support.',
      },
    };
  }

  const state = createOAuthState(caller.uid, channel, callbackUrl, returnPath);
  const oauthParams = new URLSearchParams({
    client_id: appId,
    redirect_uri: callbackUrl,
    state,
    response_type: 'code',
    auth_type: 'rerequest',
  });

  const waConfigId = (process.env.META_WHATSAPP_CONFIG_ID || '').trim();
  if (channel === 'whatsapp' && waConfigId) {
    oauthParams.set('config_id', waConfigId);
    oauthParams.set('override_default_response_type', 'true');
  } else {
    oauthParams.set('scope', resolveChannelScopes(channel));
  }

  const graphVersion = getGraphApiVersion();
  const url = `https://www.facebook.com/${graphVersion}/dialog/oauth?${oauthParams.toString()}`;

  return {
    status: 200,
    data: {
      success: true,
      configured: true,
      channel,
      url,
      redirectUri: callbackUrl,
    },
  };
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ success: false, error: 'Method not allowed. Use GET.' });
    return;
  }

  const rawProto = String(req.headers?.['x-forwarded-proto'] || 'https');
  const proto = rawProto.split(',')[0]?.trim().toLowerCase() === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '');
  const host = rawHost.split(',')[0]?.trim() || '';
  const origin = host ? `${proto}://${host}` : 'https://mirrorbook.site';

  const urlObj = new URL(req.url || '/', origin);
  const channel = urlObj.searchParams.get('channel');
  const returnPath = urlObj.searchParams.get('returnPath');
  const authHeader =
    typeof req.headers?.authorization === 'string' ? req.headers.authorization : undefined;

  const result = await processMetaOAuthUrl({
    channel,
    returnPath,
    requestOrigin: origin,
    authorizationHeader: authHeader,
  });

  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.data);
}

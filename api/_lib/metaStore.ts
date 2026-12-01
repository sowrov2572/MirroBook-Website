import crypto from 'crypto';
import { createFirebaseAdminStore, isFirebaseAdminConfigured } from './firebaseAdmin.js';
import { verifyFirebaseIdToken, type VerifiedFirebaseToken } from '../_handlers/auth/session.js';
import {
  DEFAULT_AI_PERSONALITY,
  DEFAULT_BUSINESS_IDENTITY,
  sanitizeAiPersonality,
  sanitizeBusinessIdentity,
  type MirrorBotAiPersonality,
  type MirrorBotBusinessIdentity,
} from './aiPromptBuilder.js';

export type { MirrorBotAiPersonality, MirrorBotBusinessIdentity };

export type MetaChannelType = 'facebook' | 'messenger' | 'whatsapp';
export type PersistedChannelKind = 'facebook_page' | 'whatsapp';
export type ConnectionStatus =
  | 'connected'
  | 'pending'
  | 'webhook_error'
  | 'token_error'
  | 'subscription_failed'
  | 'error'
  | 'disconnected';

export class ChannelOwnershipConflictError extends Error {
  readonly code: 'PAGE_ALREADY_CONNECTED' | 'WA_ALREADY_CONNECTED';
  readonly ownerUid: string;

  constructor(channel: PersistedChannelKind, ownerUid: string, message?: string) {
    const defaultMsg =
      channel === 'whatsapp'
        ? 'এই হোয়াটসঅ্যাপ নম্বরটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি নম্বর চেষ্টা করুন। (This WhatsApp number is already connected to another Mirror Bot account.)'
        : 'এই ফেসবুক পেজটি ইতিমধ্যেই অন্য একটি Mirror Bot অ্যাকাউন্টে কানেক্ট করা আছে। অনুগ্রহ করে অন্য একটি পেজ চেষ্টা করুন। (This Facebook Page is already connected to another Mirror Bot account.)';
    super(message || defaultMsg);
    this.name = 'ChannelOwnershipConflictError';
    this.code = channel === 'whatsapp' ? 'WA_ALREADY_CONNECTED' : 'PAGE_ALREADY_CONNECTED';
    this.ownerUid = ownerUid;
  }
}

export class PersistenceUnavailableError extends Error {
  readonly code = 'PERSISTENCE_UNAVAILABLE';

  constructor(
    message = 'Persistent Firestore storage is currently unavailable. Please configure FIREBASE_SERVICE_ACCOUNT_KEY (or Firebase Admin credentials) and try again.'
  ) {
    super(message);
    this.name = 'PersistenceUnavailableError';
  }
}

export interface DiscoveredFacebookPage {
  id: string;
  name: string;
  category: string;
  accessToken: string;
}

export interface DiscoveredWhatsAppNumber {
  wabaId: string;
  wabaName: string;
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string;
  accessToken: string;
}

export interface MetaOAuthStateEntry {
  uid: string;
  channel: MetaChannelType;
  redirectUri: string;
  returnPath?: string;
  createdAt: number;
}

export interface MetaOAuthSession {
  id: string;
  uid: string;
  channel: MetaChannelType;
  createdAt: number;
  pages: DiscoveredFacebookPage[];
  whatsappNumbers: DiscoveredWhatsAppNumber[];
}

export type MirrorBotKnowledgeCategory = 'product' | 'faq' | 'policy' | 'offer' | 'general';
export type MirrorBotKnowledgeSource =
  | 'manual'
  | 'ai_structured'
  | 'ai_generated'
  | 'auto_learned'
  | 'website_import';

export interface MirrorBotKnowledgeItem {
  id: string;
  title: string;
  category: MirrorBotKnowledgeCategory;
  content: string;
  source: MirrorBotKnowledgeSource;
  createdAt: string;
}

export interface ChannelWebhookSubscriptionInfo {
  subscribed: boolean;
  fields: string[];
  messagesSubscribed?: boolean;
  feedSubscribed?: boolean;
  checkedAt: string;
  httpStatus?: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  feedErrorMessage?: string;
  fbtraceId?: string;
}

export interface MirrorBotChannelConnection {
  connectionId: string;
  uid: string;
  channel: PersistedChannelKind;
  externalId: string;
  displayName: string;
  category?: string;
  wabaId?: string;
  displayPhone?: string;
  secretRef: string;
  status: ConnectionStatus;
  messengerEnabled?: boolean;
  commentsEnabled?: boolean;
  webhookSubscription?: ChannelWebhookSubscriptionInfo;
  tokenExpiresAt?: string;
  tokenValid?: boolean;
  tokenVerifiedAt?: string;
  tokenErrorCode?: string;
  tokenErrorSubcode?: string;
  grantedScopes?: string[];
  lastReplyStatus?: 'sent' | 'failed' | 'none';
  lastReplySuccessAt?: string;
  lastReplyFailureAt?: string;
  lastReplyError?: string;
  lastError?: string;
  createdAt: string;
  connectedAt: string;
  updatedAt: string;
  disconnectedAt?: string;
}

export interface SafeFacebookPageConnection {
  connectionId: string;
  pageId: string;
  pageName: string;
  pageCategory: string;
  status: ConnectionStatus;
  connected: boolean;
  messengerEnabled: boolean;
  commentsEnabled: boolean;
  webhookSubscribed: boolean;
  messagesSubscribed: boolean;
  feedSubscribed: boolean;
  subscribedFields: string[];
  createdAt: string;
  connectedAt: string;
  updatedAt: string;
  tokenExpiresAt?: string;
  tokenValid?: boolean;
  tokenVerifiedAt?: string;
  tokenErrorCode?: string;
  tokenErrorSubcode?: string;
  grantedScopes?: string[];
  lastReplyStatus: 'sent' | 'failed' | 'none';
  lastReplySuccessAt?: string;
  lastReplyFailureAt?: string;
  lastReplyError?: string;
  lastError?: string;
  feedErrorMessage?: string;
}

export interface SafeWhatsAppConnection {
  connectionId: string;
  wabaId: string;
  wabaName: string;
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string;
  status: ConnectionStatus;
  connected: boolean;
  webhookSubscribed: boolean;
  createdAt: string;
  connectedAt: string;
  updatedAt: string;
  tokenExpiresAt?: string;
  lastError?: string;
}

export interface MirrorBotWorkspaceRecord {
  uid: string;
  activatedInVault: boolean;
  businessName: string;
  workPoints: string[];
  botName: string;
  autoReplyEnabled: boolean;
  knowledgeText: string;
  knowledgeItems: MirrorBotKnowledgeItem[];
  autoLearnKnowledge: boolean;
  websiteUrl: string;
  websiteKnowledgeText: string;
  websiteImportedAt: string;
  websitePagesCrawled: number;
  businessIdentity: MirrorBotBusinessIdentity;
  aiPersonality: MirrorBotAiPersonality;
  updatedAt: string;
  facebookPages: MirrorBotChannelConnection[];
  whatsappAccounts: MirrorBotChannelConnection[];
  facebookPage: {
    connected: boolean;
    pageId: string;
    pageName: string;
    pageCategory: string;
    connectedAt: string;
    webhookSubscribed: boolean;
    pageAccessToken?: string;
  };
  messenger: {
    connected: boolean;
    pageId: string;
    pageName: string;
    connectedAt: string;
    webhookSubscribed: boolean;
  };
  whatsapp: {
    connected: boolean;
    wabaId: string;
    phoneNumberId: string;
    displayPhone: string;
    verifiedName: string;
    connectedAt: string;
    accessToken?: string;
  };
}

export interface SafeMirrorBotWorkspace {
  uid: string;
  activatedInVault: boolean;
  businessName: string;
  workPoints: string[];
  botName: string;
  autoReplyEnabled: boolean;
  knowledgeText: string;
  knowledgeItems: MirrorBotKnowledgeItem[];
  autoLearnKnowledge: boolean;
  websiteUrl: string;
  websiteKnowledgeText: string;
  websiteImportedAt: string;
  websitePagesCrawled: number;
  businessIdentity: MirrorBotBusinessIdentity;
  aiPersonality: MirrorBotAiPersonality;
  updatedAt: string;
  facebookPages: SafeFacebookPageConnection[];
  whatsappAccounts: SafeWhatsAppConnection[];
  facebookPage: {
    connected: boolean;
    pageId: string;
    pageName: string;
    pageCategory: string;
    connectedAt: string;
    webhookSubscribed: boolean;
  };
  messenger: {
    connected: boolean;
    pageId: string;
    pageName: string;
    connectedAt: string;
    webhookSubscribed: boolean;
  };
  whatsapp: {
    connected: boolean;
    wabaId: string;
    phoneNumberId: string;
    displayPhone: string;
    verifiedName: string;
    connectedAt: string;
  };
}

export interface ResolvedChannelRouteResult {
  ok: boolean;
  reason?:
    | 'firestore_unavailable'
    | 'route_not_found'
    | 'route_conflict'
    | 'connection_not_found'
    | 'connection_disconnected'
    | 'token_error'
    | 'ownership_mismatch'
    | 'token_missing';
  uid?: string;
  connection?: MirrorBotChannelConnection;
  workspace?: MirrorBotWorkspaceRecord;
  accessToken?: string;
}

const CONNECTIONS_COLLECTION = 'mirrorbot_channel_connections';
const SECRETS_COLLECTION = 'mirrorbot_channel_secrets';
const ROUTES_COLLECTION = 'mirrorbot_channel_routes';
const WORKSPACES_COLLECTION = 'mirrorbot_workspaces';
const REPLY_LOGS_COLLECTION = 'mirrorbot_reply_logs';
const DIAGNOSTICS_COLLECTION = 'mirrorbot_diagnostics';
const WEBHOOK_DEDUP_COLLECTION = 'mirrorbot_webhook_dedup';
const OAUTH_SESSIONS_COLLECTION = 'mirrorbot_oauth_sessions';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const WORKSPACE_CACHE_TTL_MS = 30 * 1000; // 30 seconds
const DEDUP_TTL_MS = 30 * 60 * 1000; // 30 minutes
const HISTORY_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_HISTORY_TURNS = 8;
const MAX_REPLY_LOGS_PER_TENANT = 50;
const MAX_DIAGNOSTIC_EVENTS = 100;

export function makeConnectionId(channel: PersistedChannelKind, externalId: string): string {
  const cleanId = String(externalId || '').trim();
  const prefix = channel === 'whatsapp' ? 'wa' : 'fb';
  return `${prefix}_${cleanId}`;
}

export function makeCanonicalRouteKey(channel: PersistedChannelKind, externalId: string): string {
  const cleanId = String(externalId || '').trim();
  return `${channel}:${cleanId}`;
}

function makeLegacyRouteKey(channel: PersistedChannelKind, externalId: string): string {
  const cleanId = String(externalId || '').trim();
  return channel === 'whatsapp' ? `wa_${cleanId}` : `page_${cleanId}`;
}

export function redactSensitiveTokens(input?: string): string {
  const str = String(input || '');
  if (!str) return '';
  return str
    .replace(/EAA[A-Za-z0-9_-]{12,}/g, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/access_token=[^&\s"']+/gi, 'access_token=[REDACTED_TOKEN]');
}

export function getGraphApiVersion(): string {
  const raw = (process.env.GRAPH_API_VERSION || 'v21.0').trim().replace(/^\/+|\/+$/g, '');
  return /^v\d+\.\d+$/.test(raw) ? raw : 'v21.0';
}

export function getMetaVerifyToken(): string {
  return (process.env.META_WEBHOOK_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN || '').trim();
}

export function getMetaFallbackPageId(): string {
  return (process.env.META_FALLBACK_PAGE_ID || process.env.META_PAGE_ID || '').trim();
}

export function getWhatsAppEnvConfig(): {
  configured: boolean;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
} {
  const phoneNumberId = (
    process.env.WHATSAPP_PHONE_NUMBER_ID ||
    process.env.META_WHATSAPP_PHONE_NUMBER_ID ||
    ''
  ).trim();
  const accessToken = (
    process.env.WHATSAPP_ACCESS_TOKEN ||
    process.env.META_WHATSAPP_ACCESS_TOKEN ||
    ''
  ).trim();
  const wabaId = (
    process.env.WHATSAPP_BUSINESS_ACCOUNT_ID ||
    process.env.META_WABA_ID ||
    ''
  ).trim();
  return {
    configured: Boolean(phoneNumberId && accessToken),
    phoneNumberId,
    wabaId,
    accessToken,
  };
}

export function sanitizeOAuthReturnPath(raw?: string | null): '/mirrorbot' | '/account' {
  const clean = String(raw || '').trim();
  if (clean === '/account' || clean.startsWith('/account/')) return '/account';
  return '/mirrorbot';
}

function stripUndefinedDeep<T>(value: T): T {
  if (value instanceof Date) {
    return value;
  }
  if (value && typeof value === 'object' && typeof (value as any).toDate === 'function') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export type DiagnosticStage =
  | 'WEBHOOK_RECEIVED'
  | 'WEBHOOK_SIGNATURE_VALIDATED'
  | 'WEBHOOK_VALIDATED'
  | 'TENANT_RESOLVED'
  | 'CONNECTION_VALIDATED'
  | 'PAGE_TOKEN_VALIDATED'
  | 'MESSENGER_SUBSCRIPTION_VALIDATED'
  | 'MESSAGE_EXTRACTED'
  | 'CUSTOMER_IDENTIFIED'
  | 'KNOWLEDGE_BASE_LOADED'
  | 'AI_REQUEST_STARTED'
  | 'AI_RESPONSE_RECEIVED'
  | 'GEMINI_REQUEST_STARTED'
  | 'GEMINI_RESPONSE_RECEIVED'
  | 'REPLY_SEND_STARTED'
  | 'REPLY_SEND_SUCCESS'
  | 'REPLY_SEND_FAILED'
  | 'MESSENGER_SEND_STARTED'
  | 'MESSENGER_SEND_SUCCESS'
  | 'MESSAGE_PROCESSING_FAILED';

export interface MirrorBotDiagnosticEvent {
  id: string;
  timestamp: string;
  stage: DiagnosticStage;
  channel: 'messenger' | 'facebook_comment' | 'whatsapp' | 'system';
  tenantUid?: string;
  connectionId?: string;
  externalId?: string;
  eventId?: string;
  commentId?: string;
  pageId?: string;
  httpStatus?: number;
  success: boolean;
  durationMs?: number;
  detail?: string;
  errorCode?: string;
  errorSubcode?: string;
  fbtraceId?: string;
}

export interface PageSubscriptionResult {
  subscribed: boolean;
  messagesSubscribed: boolean;
  feedSubscribed: boolean;
  fields: string[];
  httpStatus?: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  feedErrorMessage?: string;
  fbtraceId?: string;
}

export interface WabaSubscriptionResult {
  subscribed: boolean;
  wabaId: string;
  httpStatus?: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  fbtraceId?: string;
}

async function postPageSubscribedApps(
  version: string,
  pageId: string,
  token: string,
  fields: string[]
): Promise<{
  ok: boolean;
  httpStatus?: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  fbtraceId?: string;
}> {
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(pageId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ subscribed_fields: fields }),
      }
    );
    const json: any = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      return { ok: true, httpStatus: res.status };
    }
    return {
      ok: false,
      httpStatus: res.status,
      errorCode: json?.error?.code !== undefined ? String(json.error.code) : undefined,
      errorSubcode:
        json?.error?.error_subcode !== undefined ? String(json.error.error_subcode) : undefined,
      errorMessage: redactSensitiveTokens(
        typeof json?.error?.message === 'string'
          ? json.error.message.slice(0, 240)
          : `HTTP ${res.status}`
      ),
      fbtraceId: typeof json?.error?.fbtrace_id === 'string' ? json.error.fbtrace_id : undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      errorMessage: redactSensitiveTokens(
        err?.message || 'Network error calling Meta subscribed_apps.'
      ).slice(0, 240),
    };
  }
}

/**
 * Subscribes Messenger events (`messages`, `messaging_postbacks`) and Page Feed/Comment events (`feed`)
 * cleanly and tracks their status independently.
 *
 * Because Meta Graph API's POST /{page-id}/subscribed_apps replaces the entire subscribed_fields list:
 * 1. First subscribes Messenger (`messages`, `messaging_postbacks`) to establish true Messenger status.
 * 2. If Messenger succeeded, subscribes combined (`messages`, `messaging_postbacks`, `feed`).
 *    - If combined succeeds -> BOTH messagesSubscribed & feedSubscribed are true.
 *    - If combined fails -> Messenger remains active on Meta (`messagesSubscribed: true`, `feedSubscribed: false`)
 *      and `feedErrorMessage` captures the exact Meta error without clobbering Messenger.
 * 3. If Messenger failed, attempts `['feed']` alone so Comments can still activate independently
 *    (`messagesSubscribed: false`, `feedSubscribed: true`) without falsely marking Messenger active.
 */
export async function subscribeFacebookPageWebhook(
  pageId: string,
  pageAccessToken: string
): Promise<PageSubscriptionResult> {
  const version = getGraphApiVersion();
  const cleanPageId = String(pageId || '').trim();
  const cleanToken = String(pageAccessToken || '').trim();
  if (!cleanPageId || !cleanToken) {
    return {
      subscribed: false,
      messagesSubscribed: false,
      feedSubscribed: false,
      fields: [],
      errorMessage: 'Missing pageId or Page Access Token.',
    };
  }

  const messengerFields = ['messages', 'messaging_postbacks'];
  const allFields = ['messages', 'messaging_postbacks', 'feed'];

  const msgRes = await postPageSubscribedApps(version, cleanPageId, cleanToken, messengerFields);

  if (msgRes.ok) {
    const combinedRes = await postPageSubscribedApps(version, cleanPageId, cleanToken, allFields);
    if (combinedRes.ok) {
      return {
        subscribed: true,
        messagesSubscribed: true,
        feedSubscribed: true,
        fields: allFields,
        httpStatus: combinedRes.httpStatus,
      };
    }

    // Messenger subscription succeeded, but adding `feed` failed.
    // Re-confirm Messenger fields remain active without reporting feed as active.
    console.warn('[metaStore] Page feed webhook subscription failed while Messenger succeeded:', {
      pageId: cleanPageId,
      httpStatus: combinedRes.httpStatus,
      errorCode: combinedRes.errorCode,
      errorMessage: combinedRes.errorMessage,
    });
    return {
      subscribed: true,
      messagesSubscribed: true,
      feedSubscribed: false,
      fields: messengerFields,
      httpStatus: msgRes.httpStatus,
      errorCode: combinedRes.errorCode,
      errorSubcode: combinedRes.errorSubcode,
      feedErrorMessage: combinedRes.errorMessage || 'Feed/comment subscription failed.',
      fbtraceId: combinedRes.fbtraceId,
    };
  }

  // Messenger failed — independently test `feed` subscription so Comments aren't blocked if Messenger failed.
  const feedOnlyRes = await postPageSubscribedApps(version, cleanPageId, cleanToken, ['feed']);
  if (feedOnlyRes.ok) {
    return {
      subscribed: true,
      messagesSubscribed: false,
      feedSubscribed: true,
      fields: ['feed'],
      httpStatus: feedOnlyRes.httpStatus,
      errorCode: msgRes.errorCode,
      errorSubcode: msgRes.errorSubcode,
      errorMessage: msgRes.errorMessage || 'Messenger webhook subscription failed.',
      fbtraceId: msgRes.fbtraceId,
    };
  }

  return {
    subscribed: false,
    messagesSubscribed: false,
    feedSubscribed: false,
    fields: [],
    httpStatus: msgRes.httpStatus || feedOnlyRes.httpStatus,
    errorCode: msgRes.errorCode || feedOnlyRes.errorCode,
    errorSubcode: msgRes.errorSubcode || feedOnlyRes.errorSubcode,
    errorMessage: msgRes.errorMessage || 'Page webhook subscription failed.',
    feedErrorMessage: feedOnlyRes.errorMessage || 'Page feed webhook subscription failed.',
    fbtraceId: msgRes.fbtraceId || feedOnlyRes.fbtraceId,
  };
}

export async function subscribeWhatsAppWabaWebhook(
  wabaId: string,
  accessToken: string
): Promise<WabaSubscriptionResult> {
  const cleanWabaId = String(wabaId || '').trim();
  const cleanToken = String(accessToken || '').trim();
  if (!cleanWabaId) {
    return {
      subscribed: false,
      wabaId: '',
      errorMessage:
        'WABA ID was not provided; provide your WhatsApp Business Account (WABA) ID to auto-subscribe webhooks.',
    };
  }
  if (!cleanToken) {
    return {
      subscribed: false,
      wabaId: cleanWabaId,
      errorMessage: 'Missing WhatsApp access token.',
    };
  }

  const version = getGraphApiVersion();
  try {
    const res = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(cleanWabaId)}/subscribed_apps`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          'Content-Type': 'application/json',
        },
      }
    );
    const json: any = await res.json().catch(() => null);
    if (res.ok && json?.success !== false) {
      return {
        subscribed: true,
        wabaId: cleanWabaId,
        httpStatus: res.status,
      };
    }
    return {
      subscribed: false,
      wabaId: cleanWabaId,
      httpStatus: res.status,
      errorCode: json?.error?.code !== undefined ? String(json.error.code) : undefined,
      errorSubcode:
        json?.error?.error_subcode !== undefined ? String(json.error.error_subcode) : undefined,
      errorMessage: redactSensitiveTokens(
        typeof json?.error?.message === 'string'
          ? json.error.message.slice(0, 240)
          : `HTTP ${res.status}`
      ),
      fbtraceId: typeof json?.error?.fbtrace_id === 'string' ? json.error.fbtrace_id : undefined,
    };
  } catch (err: any) {
    return {
      subscribed: false,
      wabaId: cleanWabaId,
      errorMessage: redactSensitiveTokens(
        err?.message || 'Network error subscribing WABA webhook.'
      ).slice(0, 240),
    };
  }
}

export type ReplyLogChannel = 'messenger' | 'facebook_comment' | 'whatsapp' | 'web_test';

export interface MirrorBotReplyLogEntry {
  id: string;
  tenantUid: string;
  connectionId?: string;
  externalId?: string;
  channel: ReplyLogChannel;
  senderId: string;
  senderName: string;
  customerMessage: string;
  hasImage: boolean;
  botReply: string;
  status: 'sent' | 'failed';
  errorNote?: string;
  createdAt: string;
}

export interface MirrorBotRecipientSummary {
  senderId: string;
  senderName: string;
  channel: ReplyLogChannel;
  replyCount: number;
  lastRepliedAt: string;
  lastCustomerMessage: string;
  lastBotReply: string;
  lastStatus: 'sent' | 'failed';
}

const oauthStates = new Map<string, MetaOAuthStateEntry>();
const oauthSessions = new Map<string, MetaOAuthSession>();
const workspacesByUid = new Map<string, { record: MirrorBotWorkspaceRecord; cachedAt: number }>();
const pageRouteToUid = new Map<string, string>();
const whatsappRouteToUid = new Map<string, string>();
const seenWebhookEvents = new Map<string, number>();
const tenantConversations = new Map<
  string,
  { updatedAt: number; entries: Array<{ sender: 'customer' | 'bot'; text: string; hasImage?: boolean }> }
>();
const replyLogsByTenant = new Map<string, MirrorBotReplyLogEntry[]>();
let diagnosticEventsBuffer: MirrorBotDiagnosticEvent[] = [];
const consumedStateNonces = new Map<string, number>();
const migratedLegacyUids = new Set<string>();

/**
 * Resets all in-memory caches (for deterministic cold-start simulation in tests).
 */
export function resetMetaStoreMemoryCaches(): void {
  oauthStates.clear();
  oauthSessions.clear();
  workspacesByUid.clear();
  pageRouteToUid.clear();
  whatsappRouteToUid.clear();
  seenWebhookEvents.clear();
  tenantConversations.clear();
  replyLogsByTenant.clear();
  diagnosticEventsBuffer = [];
  consumedStateNonces.clear();
  migratedLegacyUids.clear();
}

function mergeDiagnosticEvents(lists: MirrorBotDiagnosticEvent[][]): MirrorBotDiagnosticEvent[] {
  const byId = new Map<string, MirrorBotDiagnosticEvent>();
  for (const list of lists) {
    for (const item of list) {
      if (item && typeof item.id === 'string' && item.id) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
    .slice(0, MAX_DIAGNOSTIC_EVENTS);
}

export async function recordDiagnosticEvent(
  event: Omit<MirrorBotDiagnosticEvent, 'id' | 'timestamp'> & { id?: string; timestamp?: string },
  persistImmediately = false
): Promise<MirrorBotDiagnosticEvent> {
  const normalized: MirrorBotDiagnosticEvent = {
    id: event.id || `diag_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: event.timestamp || new Date().toISOString(),
    stage: event.stage,
    channel: event.channel,
    tenantUid: event.tenantUid ? String(event.tenantUid).slice(0, 128) : undefined,
    connectionId: event.connectionId ? String(event.connectionId).slice(0, 128) : undefined,
    externalId: event.externalId ? String(event.externalId).slice(0, 80) : undefined,
    eventId: event.eventId ? String(event.eventId).slice(0, 120) : undefined,
    commentId: event.commentId ? String(event.commentId).slice(0, 120) : undefined,
    pageId: event.pageId ? String(event.pageId).slice(0, 64) : undefined,
    httpStatus: typeof event.httpStatus === 'number' ? event.httpStatus : undefined,
    success: Boolean(event.success),
    durationMs:
      typeof event.durationMs === 'number' ? Math.max(0, Math.round(event.durationMs)) : undefined,
    detail: event.detail ? redactSensitiveTokens(event.detail).slice(0, 260) : undefined,
    errorCode: event.errorCode ? String(event.errorCode).slice(0, 40) : undefined,
    errorSubcode: event.errorSubcode ? String(event.errorSubcode).slice(0, 40) : undefined,
    fbtraceId: event.fbtraceId ? String(event.fbtraceId).slice(0, 80) : undefined,
  };

  diagnosticEventsBuffer = mergeDiagnosticEvents([[normalized], diagnosticEventsBuffer]);

  console.log(
    '[mirrorbot-diag]',
    JSON.stringify({
      stage: normalized.stage,
      channel: normalized.channel,
      tenantUid: normalized.tenantUid,
      connectionId: normalized.connectionId,
      pageId: normalized.pageId,
      eventId: normalized.eventId,
      httpStatus: normalized.httpStatus,
      success: normalized.success,
      durationMs: normalized.durationMs,
      detail: normalized.detail,
      errorCode: normalized.errorCode,
      errorSubcode: normalized.errorSubcode,
      fbtraceId: normalized.fbtraceId,
    })
  );

  const shouldPersist =
    persistImmediately ||
    normalized.stage === 'WEBHOOK_RECEIVED' ||
    normalized.stage === 'MESSENGER_SEND_SUCCESS' ||
    normalized.stage === 'REPLY_SEND_SUCCESS' ||
    normalized.stage === 'REPLY_SEND_FAILED' ||
    normalized.stage === 'MESSAGE_PROCESSING_FAILED';

  if (shouldPersist && isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const doc = await store.getDoc(DIAGNOSTICS_COLLECTION, 'global');
      const remoteItems = Array.isArray(doc?.events)
        ? (doc.events as MirrorBotDiagnosticEvent[])
        : [];
      const merged = mergeDiagnosticEvents([diagnosticEventsBuffer, remoteItems]);
      diagnosticEventsBuffer = merged;
      await store.setDoc(
        DIAGNOSTICS_COLLECTION,
        'global',
        stripUndefinedDeep({
          updatedAt: new Date().toISOString(),
          events: merged,
        })
      );
    } catch (err: any) {
      console.error('[metaStore] Failed to persist diagnostic event:', err?.message || err);
    }
  }

  return normalized;
}

export async function getDiagnosticEvents(limit = 60): Promise<MirrorBotDiagnosticEvent[]> {
  let combined = [...diagnosticEventsBuffer];
  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const doc = await store.getDoc(DIAGNOSTICS_COLLECTION, 'global');
      if (doc && Array.isArray(doc.events)) {
        combined = mergeDiagnosticEvents([combined, doc.events as MirrorBotDiagnosticEvent[]]);
        diagnosticEventsBuffer = combined;
      }
    } catch {
      // Fallback to in-memory buffer
    }
  }
  return combined.slice(0, Math.max(1, Math.min(MAX_DIAGNOSTIC_EVENTS, limit)));
}

function mergeAndSortReplyLogs(lists: MirrorBotReplyLogEntry[][]): MirrorBotReplyLogEntry[] {
  const byId = new Map<string, MirrorBotReplyLogEntry>();
  for (const list of lists) {
    for (const item of list) {
      if (item && typeof item.id === 'string' && item.id) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, MAX_REPLY_LOGS_PER_TENANT);
}

export async function recordReplyLog(
  entry: Omit<MirrorBotReplyLogEntry, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): Promise<MirrorBotReplyLogEntry> {
  const tenantUid = String(entry.tenantUid || '').trim() || 'owner_fallback';
  const normalized: MirrorBotReplyLogEntry = {
    id: entry.id || `rep_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    tenantUid,
    connectionId: entry.connectionId ? String(entry.connectionId).trim().slice(0, 128) : undefined,
    externalId: entry.externalId ? String(entry.externalId).trim().slice(0, 80) : undefined,
    channel: entry.channel,
    senderId: String(entry.senderId || '').trim().slice(0, 120),
    senderName: String(entry.senderName || 'Customer').trim().slice(0, 120),
    customerMessage: String(entry.customerMessage || '').trim().slice(0, 400),
    hasImage: Boolean(entry.hasImage),
    botReply: String(entry.botReply || '').trim().slice(0, 800),
    status: entry.status === 'failed' ? 'failed' : 'sent',
    errorNote: entry.errorNote
      ? redactSensitiveTokens(String(entry.errorNote).trim()).slice(0, 200)
      : undefined,
    createdAt: entry.createdAt || new Date().toISOString(),
  };

  const existingMem = replyLogsByTenant.get(tenantUid) || [];
  let merged = mergeAndSortReplyLogs([[normalized], existingMem]);
  replyLogsByTenant.set(tenantUid, merged);

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const doc = await store.getDoc(REPLY_LOGS_COLLECTION, tenantUid);
      const remoteItems = Array.isArray(doc?.items) ? (doc.items as MirrorBotReplyLogEntry[]) : [];
      merged = mergeAndSortReplyLogs([[normalized], existingMem, remoteItems]);
      replyLogsByTenant.set(tenantUid, merged);
      await store.setDoc(
        REPLY_LOGS_COLLECTION,
        tenantUid,
        stripUndefinedDeep({
          uid: tenantUid,
          updatedAt: new Date().toISOString(),
          items: merged,
        })
      );
    } catch (err: any) {
      console.error('[metaStore] Failed to persist reply log:', err?.message || err);
    }
  }

  return normalized;
}

export async function getReplyLogsForTenant(
  uid: string,
  includeOwnerFallback = false
): Promise<{
  logs: MirrorBotReplyLogEntry[];
  recipients: MirrorBotRecipientSummary[];
  summary: {
    totalReplies: number;
    sentCount: number;
    failedCount: number;
    uniqueRecipients: number;
    byChannel: {
      messenger: number;
      facebook_comment: number;
      whatsapp: number;
      web_test: number;
    };
  };
}> {
  const keys = includeOwnerFallback ? [uid, 'owner_fallback'] : [uid];
  const collected: MirrorBotReplyLogEntry[][] = [];

  for (const key of keys) {
    const mem = replyLogsByTenant.get(key) || [];
    if (mem.length > 0) collected.push(mem);

    if (isFirebaseAdminConfigured()) {
      try {
        const store = createFirebaseAdminStore();
        const doc = await store.getDoc(REPLY_LOGS_COLLECTION, key);
        if (doc && Array.isArray(doc.items)) {
          const items = doc.items as MirrorBotReplyLogEntry[];
          collected.push(items);
          replyLogsByTenant.set(key, mergeAndSortReplyLogs([mem, items]));
        }
      } catch {
        // Fallback to in-memory buffer
      }
    }
  }

  const logs = mergeAndSortReplyLogs(collected);

  const byChannel = {
    messenger: 0,
    facebook_comment: 0,
    whatsapp: 0,
    web_test: 0,
  };
  let sentCount = 0;
  let failedCount = 0;

  const recipientMap = new Map<string, MirrorBotRecipientSummary>();
  for (const log of logs) {
    if (log.status === 'sent') sentCount += 1;
    else failedCount += 1;
    if (log.channel in byChannel) {
      byChannel[log.channel] += 1;
    }

    const rKey = `${log.channel}:${log.senderId || log.senderName}`;
    const existing = recipientMap.get(rKey);
    if (!existing) {
      recipientMap.set(rKey, {
        senderId: log.senderId,
        senderName: log.senderName,
        channel: log.channel,
        replyCount: 1,
        lastRepliedAt: log.createdAt,
        lastCustomerMessage: log.customerMessage,
        lastBotReply: log.botReply,
        lastStatus: log.status,
      });
    } else {
      existing.replyCount += 1;
    }
  }

  const recipients = Array.from(recipientMap.values()).sort((a, b) =>
    (b.lastRepliedAt || '').localeCompare(a.lastRepliedAt || '')
  );

  return {
    logs,
    recipients,
    summary: {
      totalReplies: logs.length,
      sentCount,
      failedCount,
      uniqueRecipients: recipients.length,
      byChannel,
    },
  };
}

export async function clearReplyLogsForTenant(
  uid: string,
  includeOwnerFallback = false
): Promise<void> {
  const keys = includeOwnerFallback ? [uid, 'owner_fallback'] : [uid];
  for (const key of keys) {
    replyLogsByTenant.set(key, []);
    if (isFirebaseAdminConfigured()) {
      try {
        const store = createFirebaseAdminStore();
        await store.setDoc(REPLY_LOGS_COLLECTION, key, {
          uid: key,
          updatedAt: new Date().toISOString(),
          items: [],
        });
      } catch {
        // Non-fatal
      }
    }
  }
}

const ENC_PREFIX = 'enc:v1:';

function getTokenEncryptionKey(): Buffer | null {
  const raw =
    (process.env.META_TOKEN_ENCRYPTION_KEY || '').trim() ||
    (process.env.META_APP_SECRET || '').trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(`mirrorbot-token-enc-v1:${raw}`, 'utf8').digest();
}

function encryptSecretToken(plain?: string): string | undefined {
  const val = typeof plain === 'string' ? plain.trim() : '';
  if (!val) return undefined;
  if (val.startsWith(ENC_PREFIX)) return val;
  const key = getTokenEncryptionKey();
  if (!key) return val;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

function decryptSecretToken(stored?: string): string | undefined {
  const val = typeof stored === 'string' ? stored.trim() : '';
  if (!val) return undefined;
  if (!val.startsWith(ENC_PREFIX)) return val;
  const key = getTokenEncryptionKey();
  if (!key) return undefined;
  try {
    const rest = val.slice(ENC_PREFIX.length);
    const [ivB64, tagB64, ctB64] = rest.split(':');
    if (!ivB64 || !tagB64 || !ctB64) return undefined;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(ctB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}

export function markWebhookEventProcessed(eventKey: string): boolean {
  const key = String(eventKey || '').trim();
  if (!key) return true;
  const now = Date.now();
  if (seenWebhookEvents.size > 1500) {
    for (const [k, ts] of seenWebhookEvents.entries()) {
      if (now - ts > DEDUP_TTL_MS) seenWebhookEvents.delete(k);
    }
  }
  const prev = seenWebhookEvents.get(key);
  if (prev && now - prev < DEDUP_TTL_MS) {
    return false;
  }
  seenWebhookEvents.set(key, now);
  return true;
}

function hashDedupKey(eventKey: string): string {
  return crypto.createHash('sha256').update(eventKey, 'utf8').digest('hex').slice(0, 40);
}

export async function claimWebhookEvent(
  eventKey: string,
  meta?: { channel?: string; pageId?: string; tenantUid?: string }
): Promise<boolean> {
  const key = String(eventKey || '').trim();
  if (!key) return true;
  if (!markWebhookEventProcessed(key)) {
    return false;
  }

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const docId = `dedup_${hashDedupKey(key)}`;
      const now = Date.now();
      const claimed = await store.runTransaction(async (tx) => {
        const existing = await tx.get(WEBHOOK_DEDUP_COLLECTION, docId);
        if (existing && typeof existing.claimedAtMs === 'number') {
          const ageMs = now - existing.claimedAtMs;
          if (ageMs < DEDUP_TTL_MS) {
            return false;
          }
        }
        tx.set(WEBHOOK_DEDUP_COLLECTION, docId, {
          docId,
          channel: meta?.channel || 'messenger',
          pageId: meta?.pageId || '',
          tenantUid: meta?.tenantUid || '',
          status: 'processing',
          claimedAtMs: now,
          updatedAt: new Date(now).toISOString(),
        });
        return true;
      });
      return claimed;
    } catch {
      return true;
    }
  }

  return true;
}

export async function updateWebhookEventStatus(
  eventKey: string,
  status: 'sent' | 'failed',
  note?: string
): Promise<void> {
  const key = String(eventKey || '').trim();
  if (!key || !isFirebaseAdminConfigured()) return;
  try {
    const store = createFirebaseAdminStore();
    const docId = `dedup_${hashDedupKey(key)}`;
    await store.setDoc(WEBHOOK_DEDUP_COLLECTION, docId, {
      status,
      note: note ? redactSensitiveTokens(note).slice(0, 200) : '',
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
}

export function getTenantConversationHistory(
  tenantKey: string,
  channel: string,
  senderId: string
): Array<{ sender: 'customer' | 'bot'; text: string; hasImage?: boolean }> {
  const key = `${tenantKey}:${channel}:${senderId}`;
  const item = tenantConversations.get(key);
  if (!item) return [];
  if (Date.now() - item.updatedAt > HISTORY_TTL_MS) {
    tenantConversations.delete(key);
    return [];
  }
  return item.entries.slice(-MAX_HISTORY_TURNS);
}

export function appendTenantConversationHistory(
  tenantKey: string,
  channel: string,
  senderId: string,
  customerText: string,
  botReplies: string[],
  hasImage = false
): void {
  const now = Date.now();
  if (tenantConversations.size > 500) {
    for (const [k, v] of tenantConversations.entries()) {
      if (now - v.updatedAt > HISTORY_TTL_MS) tenantConversations.delete(k);
    }
  }
  const key = `${tenantKey}:${channel}:${senderId}`;
  const current = tenantConversations.get(key)?.entries || [];
  const next = [...current];
  if (customerText || hasImage) {
    next.push({
      sender: 'customer',
      text: (customerText || '[Photo]').slice(0, 800),
      hasImage,
    });
  }
  for (const reply of botReplies) {
    if (reply) {
      next.push({ sender: 'bot', text: reply.slice(0, 800) });
    }
  }
  tenantConversations.set(key, {
    updatedAt: now,
    entries: next.slice(-MAX_HISTORY_TURNS),
  });
}

const VALID_KNOWLEDGE_CATEGORIES = new Set<MirrorBotKnowledgeCategory>([
  'product',
  'faq',
  'policy',
  'offer',
  'general',
]);
const VALID_KNOWLEDGE_SOURCES = new Set<MirrorBotKnowledgeSource>([
  'manual',
  'ai_structured',
  'ai_generated',
  'auto_learned',
  'website_import',
]);
export const MAX_KNOWLEDGE_ITEMS = 30;

export function sanitizeKnowledgeItems(raw: unknown): MirrorBotKnowledgeItem[] {
  if (!Array.isArray(raw)) return [];
  const seenTitles = new Set<string>();
  const cleaned: MirrorBotKnowledgeItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title || '').trim().slice(0, 120);
    const content = String(obj.content || '').trim().slice(0, 500);
    if (!title || !content) continue;
    const normKey = title.toLowerCase().replace(/\s+/g, ' ');
    if (seenTitles.has(normKey)) continue;
    seenTitles.add(normKey);
    const rawCat = String(obj.category || 'general')
      .trim()
      .toLowerCase() as MirrorBotKnowledgeCategory;
    const rawSrc = String(obj.source || 'manual')
      .trim()
      .toLowerCase() as MirrorBotKnowledgeSource;
    cleaned.push({
      id:
        String(obj.id || '').trim().slice(0, 64) ||
        `kb_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      category: VALID_KNOWLEDGE_CATEGORIES.has(rawCat) ? rawCat : 'general',
      content,
      source: VALID_KNOWLEDGE_SOURCES.has(rawSrc) ? rawSrc : 'manual',
      createdAt: String(obj.createdAt || new Date().toISOString()).slice(0, 64),
    });
    if (cleaned.length >= MAX_KNOWLEDGE_ITEMS) break;
  }
  return cleaned;
}

export function mergeKnowledgeItems(
  existing: MirrorBotKnowledgeItem[],
  incoming: MirrorBotKnowledgeItem[]
): { merged: MirrorBotKnowledgeItem[]; added: MirrorBotKnowledgeItem[] } {
  const base = sanitizeKnowledgeItems(existing);
  const existingKeys = new Set(base.map((i) => i.title.toLowerCase().replace(/\s+/g, ' ')));
  const added: MirrorBotKnowledgeItem[] = [];
  for (const item of sanitizeKnowledgeItems(incoming)) {
    const key = item.title.toLowerCase().replace(/\s+/g, ' ');
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      added.push(item);
    }
  }
  const merged = [...added, ...base].slice(0, MAX_KNOWLEDGE_ITEMS);
  return { merged, added };
}

export function createEmptyWorkspace(uid: string): MirrorBotWorkspaceRecord {
  return {
    uid,
    activatedInVault: true,
    businessName: 'My Business',
    workPoints: [],
    botName: 'AI Assistant',
    autoReplyEnabled: true,
    knowledgeText: '',
    knowledgeItems: [],
    autoLearnKnowledge: true,
    websiteUrl: '',
    websiteKnowledgeText: '',
    websiteImportedAt: '',
    websitePagesCrawled: 0,
    businessIdentity: {
      ...DEFAULT_BUSINESS_IDENTITY,
      businessName: 'My Business',
      botName: 'AI Assistant',
    },
    aiPersonality: { ...DEFAULT_AI_PERSONALITY },
    updatedAt: new Date().toISOString(),
    facebookPages: [],
    whatsappAccounts: [],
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

export async function verifyCallerAuth(
  authorizationHeader?: string
): Promise<VerifiedFirebaseToken | null> {
  if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authorizationHeader.slice('Bearer '.length).trim();
  if (!token) return null;
  try {
    return await verifyFirebaseIdToken(token);
  } catch {
    return null;
  }
}

export function isGmailCaller(caller: VerifiedFirebaseToken | null): boolean {
  if (!caller) return false;
  if (caller.provider === 'google.com') return true;
  const email = String(caller.email || '').trim().toLowerCase();
  return email.endsWith('@gmail.com') || email.endsWith('@googlemail.com');
}

const ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');

function getStateSigningSecret(): string {
  const secret = (process.env.META_APP_SECRET || '').trim();
  return secret || ephemeralFallbackSecret;
}

function safeEqualsString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function resolveAppBaseUrl(requestOrigin?: string): string {
  const cleanOrigin = (requestOrigin || '').trim().replace(/\/+$/, '');
  if (
    cleanOrigin &&
    /^https:\/\//i.test(cleanOrigin) &&
    !/^https:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(cleanOrigin)
  ) {
    try {
      const parsed = new URL(cleanOrigin);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // ignore invalid header origin
    }
  }
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  if (cleanOrigin && /^https?:\/\//i.test(cleanOrigin)) {
    try {
      const parsed = new URL(cleanOrigin);
      return `${parsed.protocol}//${parsed.host}`;
    } catch {
      // ignore invalid origin
    }
  }
  return 'https://mirrorbook.site';
}

export function resolveMetaCallbackUrl(requestOrigin?: string): string {
  const explicitRedirect = (
    process.env.META_OAUTH_REDIRECT_URI ||
    process.env.META_REDIRECT_URI ||
    ''
  ).trim();
  if (explicitRedirect && /^https?:\/\/.+/i.test(explicitRedirect)) {
    try {
      const parsed = new URL(explicitRedirect);
      return parsed.toString().replace(/\/+$/, '');
    } catch {
      // fall through to computed origin
    }
  }
  return `${resolveAppBaseUrl(requestOrigin)}/api/mirrorbot/meta-callback`;
}

export function createOAuthState(
  uid: string,
  channel: MetaChannelType,
  redirectUri: string,
  returnPath?: string
): string {
  const now = Date.now();
  for (const [key, entry] of oauthStates.entries()) {
    if (now - entry.createdAt > STATE_TTL_MS) {
      oauthStates.delete(key);
    }
  }
  const safeReturnPath = sanitizeOAuthReturnPath(returnPath);
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = {
    n: nonce,
    u: uid,
    c: channel,
    r: redirectUri,
    p: safeReturnPath,
    t: now,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(encodedPayload, 'utf8')
    .digest('base64url');
  const state = `${encodedPayload}.${sig}`;
  oauthStates.set(state, {
    uid,
    channel,
    redirectUri,
    returnPath: safeReturnPath,
    createdAt: now,
  });
  return state;
}

export function consumeOAuthState(state: string): MetaOAuthStateEntry | null {
  if (!state) return null;
  const now = Date.now();

  for (const [nonce, ts] of consumedStateNonces.entries()) {
    if (now - ts > STATE_TTL_MS) {
      consumedStateNonces.delete(nonce);
    }
  }

  const memEntry = oauthStates.get(state) || null;
  if (memEntry) {
    oauthStates.delete(state);
    if (now - memEntry.createdAt > STATE_TTL_MS) return null;
    return memEntry;
  }

  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getStateSigningSecret())
    .update(encodedPayload, 'utf8')
    .digest('base64url');
  if (!safeEqualsString(expectedSig, providedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    const nonce = typeof parsed?.n === 'string' ? parsed.n : '';
    const uid = typeof parsed?.u === 'string' ? parsed.u : '';
    const channel = parsed?.c as MetaChannelType;
    const redirectUri = typeof parsed?.r === 'string' ? parsed.r : '';
    const returnPath = sanitizeOAuthReturnPath(parsed?.p);
    const createdAt = typeof parsed?.t === 'number' ? parsed.t : 0;

    if (!nonce || !uid || !redirectUri || !createdAt) return null;
    if (channel !== 'facebook' && channel !== 'messenger' && channel !== 'whatsapp') return null;
    if (now - createdAt > STATE_TTL_MS) return null;
    if (consumedStateNonces.has(nonce)) return null;

    consumedStateNonces.set(nonce, now);
    return { uid, channel, redirectUri, returnPath, createdAt };
  } catch {
    return null;
  }
}

export async function createOAuthSession(params: {
  uid: string;
  channel: MetaChannelType;
  pages: DiscoveredFacebookPage[];
  whatsappNumbers: DiscoveredWhatsAppNumber[];
}): Promise<MetaOAuthSession> {
  const now = Date.now();
  for (const [key, sess] of oauthSessions.entries()) {
    if (now - sess.createdAt > SESSION_TTL_MS) {
      oauthSessions.delete(key);
    }
  }
  const session: MetaOAuthSession = {
    id: crypto.randomBytes(24).toString('hex'),
    uid: params.uid,
    channel: params.channel,
    createdAt: now,
    pages: params.pages,
    whatsappNumbers: params.whatsappNumbers,
  };
  oauthSessions.set(session.id, session);

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      await store.setDoc(
        OAUTH_SESSIONS_COLLECTION,
        session.id,
        stripUndefinedDeep({
          ...session,
          pages: session.pages.map((p) => ({
            ...p,
            accessToken: encryptSecretToken(p.accessToken) || '',
          })),
          whatsappNumbers: session.whatsappNumbers.map((w) => ({
            ...w,
            accessToken: encryptSecretToken(w.accessToken) || '',
          })),
        })
      );
    } catch (err: any) {
      console.error('[metaStore] Failed to persist OAuth session:', err?.message || err);
    }
  }

  return session;
}

export async function getOAuthSession(sessionId: string): Promise<MetaOAuthSession | null> {
  if (!sessionId) return null;
  const now = Date.now();
  const memSess = oauthSessions.get(sessionId) || null;
  if (memSess) {
    if (now - memSess.createdAt > SESSION_TTL_MS) {
      oauthSessions.delete(sessionId);
      return null;
    }
    return memSess;
  }

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const doc = await store.getDoc(OAUTH_SESSIONS_COLLECTION, sessionId);
      if (doc && typeof doc.uid === 'string' && typeof doc.createdAt === 'number') {
        if (now - doc.createdAt > SESSION_TTL_MS) {
          return null;
        }
        const restored: MetaOAuthSession = {
          id: sessionId,
          uid: doc.uid,
          channel: (doc.channel as MetaChannelType) || 'facebook',
          createdAt: doc.createdAt,
          pages: Array.isArray(doc.pages)
            ? doc.pages.map((p: any) => ({
                ...p,
                accessToken: decryptSecretToken(p?.accessToken) || '',
              }))
            : [],
          whatsappNumbers: Array.isArray(doc.whatsappNumbers)
            ? doc.whatsappNumbers.map((w: any) => ({
                ...w,
                accessToken: decryptSecretToken(w?.accessToken) || '',
              }))
            : [],
        };
        oauthSessions.set(sessionId, restored);
        return restored;
      }
    } catch {
      // Fallback to null
    }
  }

  return null;
}

function normalizeConnectionStatus(raw: unknown): ConnectionStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'connected' ||
    val === 'pending' ||
    val === 'webhook_error' ||
    val === 'token_error' ||
    val === 'subscription_failed' ||
    val === 'error' ||
    val === 'disconnected'
  ) {
    return val;
  }
  return 'connected';
}

function normalizeConnectionDoc(raw: Record<string, any>): MirrorBotChannelConnection | null {
  const uid = String(raw?.uid || '').trim();
  const externalId = String(raw?.externalId || raw?.pageId || raw?.phoneNumberId || '').trim();
  const rawChannel = String(raw?.channel || '').trim();
  const channel: PersistedChannelKind =
    rawChannel === 'whatsapp' ? 'whatsapp' : 'facebook_page';
  if (!uid || !externalId) return null;

  const connectionId = String(raw?.connectionId || makeConnectionId(channel, externalId)).trim();
  const nowIso = new Date().toISOString();
  const createdAt = String(raw?.createdAt || raw?.connectedAt || raw?.updatedAt || nowIso);
  const connectedAt = String(raw?.connectedAt || createdAt);
  const updatedAt = String(raw?.updatedAt || connectedAt);
  const sub = raw?.webhookSubscription && typeof raw.webhookSubscription === 'object'
    ? {
        subscribed: Boolean(raw.webhookSubscription.subscribed),
        fields: Array.isArray(raw.webhookSubscription.fields)
          ? raw.webhookSubscription.fields.map((f: unknown) => String(f)).filter(Boolean)
          : [],
        messagesSubscribed:
          typeof raw.webhookSubscription.messagesSubscribed === 'boolean'
            ? raw.webhookSubscription.messagesSubscribed
            : Array.isArray(raw.webhookSubscription.fields)
              ? raw.webhookSubscription.fields.includes('messages')
              : Boolean(raw.webhookSubscription.subscribed),
        feedSubscribed:
          typeof raw.webhookSubscription.feedSubscribed === 'boolean'
            ? raw.webhookSubscription.feedSubscribed
            : Array.isArray(raw.webhookSubscription.fields)
              ? raw.webhookSubscription.fields.includes('feed')
              : false,
        checkedAt: String(raw.webhookSubscription.checkedAt || updatedAt),
        httpStatus:
          typeof raw.webhookSubscription.httpStatus === 'number'
            ? raw.webhookSubscription.httpStatus
            : undefined,
        errorCode:
          raw.webhookSubscription.errorCode !== undefined
            ? String(raw.webhookSubscription.errorCode)
            : undefined,
        errorSubcode:
          raw.webhookSubscription.errorSubcode !== undefined
            ? String(raw.webhookSubscription.errorSubcode)
            : undefined,
        errorMessage:
          typeof raw.webhookSubscription.errorMessage === 'string'
            ? redactSensitiveTokens(raw.webhookSubscription.errorMessage)
            : undefined,
        feedErrorMessage:
          typeof raw.webhookSubscription.feedErrorMessage === 'string'
            ? redactSensitiveTokens(raw.webhookSubscription.feedErrorMessage)
            : undefined,
        fbtraceId:
          typeof raw.webhookSubscription.fbtraceId === 'string'
            ? raw.webhookSubscription.fbtraceId
            : undefined,
      }
    : undefined;

  return {
    connectionId,
    uid,
    channel,
    externalId,
    displayName: String(
      raw?.displayName || raw?.pageName || raw?.verifiedName || raw?.displayPhone || externalId
    ).trim(),
    category: typeof raw?.category === 'string' ? raw.category : typeof raw?.pageCategory === 'string' ? raw.pageCategory : '',
    wabaId: typeof raw?.wabaId === 'string' ? raw.wabaId.trim() : '',
    displayPhone: typeof raw?.displayPhone === 'string' ? raw.displayPhone.trim() : '',
    secretRef: String(raw?.secretRef || connectionId).trim(),
    status: normalizeConnectionStatus(raw?.status),
    messengerEnabled:
      channel === 'facebook_page' ? raw?.messengerEnabled !== false : undefined,
    commentsEnabled:
      channel === 'facebook_page' ? raw?.commentsEnabled !== false : undefined,
    webhookSubscription: sub,
    tokenExpiresAt: typeof raw?.tokenExpiresAt === 'string' ? raw.tokenExpiresAt : undefined,
    tokenValid: typeof raw?.tokenValid === 'boolean' ? raw.tokenValid : undefined,
    tokenVerifiedAt: typeof raw?.tokenVerifiedAt === 'string' ? raw.tokenVerifiedAt : undefined,
    tokenErrorCode: typeof raw?.tokenErrorCode === 'string' ? raw.tokenErrorCode : undefined,
    tokenErrorSubcode:
      typeof raw?.tokenErrorSubcode === 'string' ? raw.tokenErrorSubcode : undefined,
    grantedScopes: Array.isArray(raw?.grantedScopes)
      ? raw.grantedScopes.map((s: unknown) => String(s)).filter(Boolean)
      : undefined,
    lastReplyStatus:
      raw?.lastReplyStatus === 'sent' || raw?.lastReplyStatus === 'failed'
        ? raw.lastReplyStatus
        : 'none',
    lastReplySuccessAt:
      typeof raw?.lastReplySuccessAt === 'string' ? raw.lastReplySuccessAt : undefined,
    lastReplyFailureAt:
      typeof raw?.lastReplyFailureAt === 'string' ? raw.lastReplyFailureAt : undefined,
    lastReplyError:
      typeof raw?.lastReplyError === 'string' ? redactSensitiveTokens(raw.lastReplyError) : '',
    lastError:
      typeof raw?.lastError === 'string' ? redactSensitiveTokens(raw.lastError) : '',
    createdAt,
    connectedAt,
    updatedAt,
    disconnectedAt: typeof raw?.disconnectedAt === 'string' ? raw.disconnectedAt : undefined,
  };
}

export async function listConnectionsForUid(uid: string): Promise<MirrorBotChannelConnection[]> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || !isFirebaseAdminConfigured()) return [];

  try {
    const store = createFirebaseAdminStore();
    const docs = await store.queryDocs(CONNECTIONS_COLLECTION, 'uid', cleanUid, 200);
    const out: MirrorBotChannelConnection[] = [];
    for (const d of docs) {
      const normalized = normalizeConnectionDoc(d);
      if (normalized) out.push(normalized);
    }
    return out.sort((a, b) => (b.connectedAt || '').localeCompare(a.connectedAt || ''));
  } catch (err: any) {
    console.error('[metaStore] Failed to list connections for uid:', err?.message || err);
    return [];
  }
}

/**
 * Admin-only helper: retrieves all non-disconnected channel connections across ALL tenants
 * from Firestore so multi-customer diagnostics can inspect every customer's Page independently.
 */
export async function listAllActiveConnections(
  channel?: PersistedChannelKind,
  limit = 500
): Promise<MirrorBotChannelConnection[]> {
  if (!isFirebaseAdminConfigured()) return [];
  try {
    const store = createFirebaseAdminStore();
    const docs = await store.listDocs(CONNECTIONS_COLLECTION, limit);
    const out: MirrorBotChannelConnection[] = [];
    for (const d of docs) {
      const normalized = normalizeConnectionDoc(d);
      if (!normalized || normalized.status === 'disconnected') continue;
      if (channel && normalized.channel !== channel) continue;
      out.push(normalized);
    }
    return out.sort((a, b) => (b.connectedAt || '').localeCompare(a.connectedAt || ''));
  } catch (err: any) {
    console.error('[metaStore] Failed to list all active connections:', err?.message || err);
    return [];
  }
}

export interface FacebookPageLiveVerificationResult {
  checkedAt: string;
  pageId: string;
  tokenValid: boolean;
  pageIdMatches: boolean;
  returnedPageId?: string;
  returnedPageName?: string;
  tokenType?: string;
  tokenExpiresAt?: string;
  debugTokenChecked: boolean;
  grantedScopes: string[];
  missingRequiredScopes: string[];
  hasPagesShowList: boolean;
  hasPagesManageMetadata: boolean;
  hasPagesMessaging: boolean;
  hasPagesReadEngagement: boolean;
  hasPagesManageEngagement: boolean;
  subscribedAppsChecked: boolean;
  appSubscribedToPage: boolean;
  subscribedFields: string[];
  messagesSubscribed: boolean;
  postbacksSubscribed: boolean;
  feedSubscribed: boolean;
  httpStatus?: number;
  errorCode?: string;
  errorSubcode?: string;
  errorMessage?: string;
  fbtraceId?: string;
}

const REQUIRED_FACEBOOK_PAGE_SCOPES = [
  'pages_show_list',
  'pages_manage_metadata',
  'pages_messaging',
  'pages_read_engagement',
  'pages_manage_engagement',
] as const;

/**
 * Independently verifies a single Facebook Page's live Meta token and Page-level webhook
 * subscriptions using ONLY that Page's own decrypted Page Access Token.
 * Never touches or falls back to any other Page's token. Never returns or logs raw tokens.
 */
export async function verifyFacebookPageConnectionLive(params: {
  pageId: string;
  accessToken: string;
  appId?: string;
  appSecret?: string;
  graphVersion?: string;
}): Promise<FacebookPageLiveVerificationResult> {
  const checkedAt = new Date().toISOString();
  const expectedPageId = String(params.pageId || '').trim();
  const token = String(params.accessToken || '').trim();
  const graphVersion = params.graphVersion || getGraphApiVersion();
  const appId = String(params.appId || process.env.META_APP_ID || '').trim();
  const appSecret = String(params.appSecret || process.env.META_APP_SECRET || '').trim();

  const baseResult: FacebookPageLiveVerificationResult = {
    checkedAt,
    pageId: expectedPageId,
    tokenValid: false,
    pageIdMatches: false,
    debugTokenChecked: false,
    grantedScopes: [],
    missingRequiredScopes: [...REQUIRED_FACEBOOK_PAGE_SCOPES],
    hasPagesShowList: false,
    hasPagesManageMetadata: false,
    hasPagesMessaging: false,
    hasPagesReadEngagement: false,
    hasPagesManageEngagement: false,
    subscribedAppsChecked: false,
    appSubscribedToPage: false,
    subscribedFields: [],
    messagesSubscribed: false,
    postbacksSubscribed: false,
    feedSubscribed: false,
  };

  if (!expectedPageId || !token) {
    return {
      ...baseResult,
      errorCode: 'TOKEN_MISSING',
      errorMessage: 'Decrypted Page access token is missing for this Page.',
    };
  }

  // 1. Validate token ownership via GET /me?fields=id,name,category (Authorization header)
  try {
    const meResp = await fetch(
      `https://graph.facebook.com/${graphVersion}/me?fields=id,name,category`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const meJson = (await meResp.json().catch(() => ({}))) as any;
    baseResult.httpStatus = meResp.status;

    if (!meResp.ok || meJson?.error) {
      baseResult.errorCode = meJson?.error?.code !== undefined ? String(meJson.error.code) : `HTTP_${meResp.status}`;
      baseResult.errorSubcode =
        meJson?.error?.error_subcode !== undefined ? String(meJson.error.error_subcode) : undefined;
      baseResult.fbtraceId = meJson?.error?.fbtrace_id ? String(meJson.error.fbtrace_id) : undefined;
      baseResult.errorMessage = redactSensitiveTokens(
        meJson?.error?.message || `Meta /me verification failed (HTTP ${meResp.status}).`
      );
      return baseResult;
    }

    const returnedId = String(meJson?.id || '').trim();
    const returnedName = String(meJson?.name || '').trim();
    baseResult.returnedPageId = returnedId || undefined;
    baseResult.returnedPageName = returnedName || undefined;
    baseResult.pageIdMatches = Boolean(returnedId && returnedId === expectedPageId);
    baseResult.tokenValid = baseResult.pageIdMatches;

    if (!baseResult.pageIdMatches) {
      baseResult.errorCode = 'PAGE_ID_MISMATCH';
      baseResult.errorMessage = `Token belongs to Page ID ${returnedId || 'unknown'}, not expected Page ID ${expectedPageId}.`;
      return baseResult;
    }
  } catch (err: any) {
    baseResult.errorCode = 'NETWORK_ERROR';
    baseResult.errorMessage = redactSensitiveTokens(
      err?.message || 'Network failure during Meta /me token check.'
    );
    return baseResult;
  }

  // 2. Inspect exact token scopes & validity via GET /debug_token (using appId|appSecret)
  if (appId && appSecret) {
    try {
      const debugUrl = new URL(`https://graph.facebook.com/${graphVersion}/debug_token`);
      debugUrl.searchParams.set('input_token', token);
      debugUrl.searchParams.set('access_token', `${appId}|${appSecret}`);
      const debugResp = await fetch(debugUrl.toString());
      const debugJson = (await debugResp.json().catch(() => ({}))) as any;

      if (debugResp.ok && debugJson?.data && !debugJson?.error) {
        baseResult.debugTokenChecked = true;
        const d = debugJson.data;
        const isValid = Boolean(d.is_valid);
        baseResult.tokenValid = baseResult.pageIdMatches && isValid;
        baseResult.tokenType = typeof d.type === 'string' ? d.type : undefined;
        if (typeof d.expires_at === 'number' && d.expires_at > 0) {
          baseResult.tokenExpiresAt = new Date(d.expires_at * 1000).toISOString();
        }
        const scopes = Array.isArray(d.scopes)
          ? d.scopes.map((s: unknown) => String(s).trim()).filter(Boolean)
          : [];
        baseResult.grantedScopes = scopes;
        const scopeSet = new Set(scopes);
        baseResult.hasPagesShowList = scopeSet.has('pages_show_list');
        baseResult.hasPagesManageMetadata = scopeSet.has('pages_manage_metadata');
        baseResult.hasPagesMessaging = scopeSet.has('pages_messaging');
        baseResult.hasPagesReadEngagement = scopeSet.has('pages_read_engagement');
        baseResult.hasPagesManageEngagement = scopeSet.has('pages_manage_engagement');
        baseResult.missingRequiredScopes = REQUIRED_FACEBOOK_PAGE_SCOPES.filter(
          (reqScope) => !scopeSet.has(reqScope)
        );
        if (!isValid) {
          baseResult.errorCode = d.error?.code ? String(d.error.code) : 'TOKEN_INVALID';
          baseResult.errorSubcode = d.error?.subcode ? String(d.error.subcode) : undefined;
          baseResult.errorMessage = redactSensitiveTokens(
            d.error?.message || 'Meta debug_token reported this Page token is invalid or expired.'
          );
        }
      } else if (debugJson?.error) {
        baseResult.debugTokenChecked = true;
        baseResult.errorCode = baseResult.errorCode || String(debugJson.error.code || 'DEBUG_TOKEN_ERROR');
        baseResult.fbtraceId = baseResult.fbtraceId || debugJson.error.fbtrace_id;
        baseResult.errorMessage =
          baseResult.errorMessage ||
          redactSensitiveTokens(debugJson.error.message || 'Meta debug_token inspection failed.');
      }
    } catch (err: any) {
      baseResult.errorMessage =
        baseResult.errorMessage ||
        redactSensitiveTokens(err?.message || 'Network error during debug_token check.');
    }
  }

  // 3. Inspect actual Page-level webhook subscriptions via GET /{pageId}/subscribed_apps
  try {
    const subResp = await fetch(
      `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(expectedPageId)}/subscribed_apps`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const subJson = (await subResp.json().catch(() => ({}))) as any;
    baseResult.subscribedAppsChecked = true;

    if (!subResp.ok || subJson?.error) {
      baseResult.httpStatus = subResp.status;
      baseResult.errorCode =
        baseResult.errorCode ||
        (subJson?.error?.code !== undefined ? String(subJson.error.code) : `HTTP_${subResp.status}`);
      baseResult.errorSubcode =
        baseResult.errorSubcode ||
        (subJson?.error?.error_subcode !== undefined
          ? String(subJson.error.error_subcode)
          : undefined);
      baseResult.fbtraceId =
        baseResult.fbtraceId ||
        (subJson?.error?.fbtrace_id ? String(subJson.error.fbtrace_id) : undefined);
      baseResult.errorMessage =
        baseResult.errorMessage ||
        redactSensitiveTokens(
          subJson?.error?.message ||
            `Failed to read /${expectedPageId}/subscribed_apps (HTTP ${subResp.status}).`
        );
    } else {
      const apps = Array.isArray(subJson?.data) ? subJson.data : [];
      const matchedApp = appId
        ? apps.find((entry: any) => String(entry?.id || '').trim() === appId) || apps[0]
        : apps[0];
      if (matchedApp) {
        baseResult.appSubscribedToPage = appId
          ? String(matchedApp?.id || '').trim() === appId
          : true;
        const fields = Array.isArray(matchedApp.subscribed_fields)
          ? matchedApp.subscribed_fields.map((f: unknown) => String(f).trim()).filter(Boolean)
          : [];
        baseResult.subscribedFields = fields;
        baseResult.messagesSubscribed =
          baseResult.appSubscribedToPage && fields.includes('messages');
        baseResult.postbacksSubscribed =
          baseResult.appSubscribedToPage && fields.includes('messaging_postbacks');
        baseResult.feedSubscribed = baseResult.appSubscribedToPage && fields.includes('feed');
      } else {
        baseResult.appSubscribedToPage = false;
        baseResult.subscribedFields = [];
        baseResult.messagesSubscribed = false;
        baseResult.postbacksSubscribed = false;
        baseResult.feedSubscribed = false;
      }
    }
  } catch (err: any) {
    baseResult.subscribedAppsChecked = true;
    baseResult.errorMessage =
      baseResult.errorMessage ||
      redactSensitiveTokens(err?.message || 'Network error reading Page subscribed_apps.');
  }

  return baseResult;
}

export async function getConnectionSecretToken(secretRefOrConnId: string): Promise<string | null> {
  const cleanRef = String(secretRefOrConnId || '').trim();
  if (!cleanRef || !isFirebaseAdminConfigured()) return null;

  try {
    const store = createFirebaseAdminStore();
    const doc = await store.getDoc(SECRETS_COLLECTION, cleanRef);
    if (!doc) return null;
    const rawToken =
      typeof doc.accessTokenEnc === 'string'
        ? doc.accessTokenEnc
        : typeof doc.accessToken === 'string'
          ? doc.accessToken
          : '';
    const decrypted = decryptSecretToken(rawToken);
    return decrypted || null;
  } catch {
    return null;
  }
}

function applyConnectionsToWorkspaceSummary(
  baseRecord: MirrorBotWorkspaceRecord,
  connections: MirrorBotChannelConnection[]
): MirrorBotWorkspaceRecord {
  const fbConns = connections.filter((c) => c.channel === 'facebook_page');
  const waConns = connections.filter((c) => c.channel === 'whatsapp');

  const activeFb = fbConns.filter((c) => c.status !== 'disconnected');
  const activeWa = waConns.filter((c) => c.status !== 'disconnected');

  const primaryFb = activeFb[0];
  const primaryWa = activeWa[0];

  const hasAnyActiveFb = activeFb.length > 0;
  const hasAnyActiveMessenger = activeFb.some(
    (c) =>
      c.messengerEnabled !== false &&
      c.status !== 'token_error' &&
      (c.webhookSubscription?.messagesSubscribed ?? c.webhookSubscription?.subscribed ?? true)
  );
  const hasAnyActiveWa = activeWa.length > 0;

  return {
    ...baseRecord,
    facebookPages: fbConns,
    whatsappAccounts: waConns,
    facebookPage: hasAnyActiveFb
      ? {
          connected: true,
          pageId: primaryFb.externalId,
          pageName: primaryFb.displayName,
          pageCategory: primaryFb.category || '',
          connectedAt: primaryFb.connectedAt,
          webhookSubscribed: Boolean(primaryFb.webhookSubscription?.subscribed),
          pageAccessToken: baseRecord.facebookPage.pageAccessToken,
        }
      : fbConns.length > 0
        ? {
            connected: false,
            pageId: '',
            pageName: '',
            pageCategory: '',
            connectedAt: '',
            webhookSubscribed: false,
          }
        : baseRecord.facebookPage,
    messenger: hasAnyActiveFb
      ? {
          connected: hasAnyActiveMessenger,
          pageId: primaryFb.externalId,
          pageName: primaryFb.displayName,
          connectedAt: primaryFb.connectedAt,
          webhookSubscribed: Boolean(
            primaryFb.webhookSubscription?.messagesSubscribed ??
              primaryFb.webhookSubscription?.subscribed
          ),
        }
      : fbConns.length > 0
        ? {
            connected: false,
            pageId: '',
            pageName: '',
            connectedAt: '',
            webhookSubscribed: false,
          }
        : baseRecord.messenger,
    whatsapp: hasAnyActiveWa
      ? {
          connected: true,
          wabaId: primaryWa.wabaId || '',
          phoneNumberId: primaryWa.externalId,
          displayPhone: primaryWa.displayPhone || primaryWa.externalId,
          verifiedName: primaryWa.displayName || primaryWa.displayPhone || 'WhatsApp Business',
          connectedAt: primaryWa.connectedAt,
          accessToken: baseRecord.whatsapp.accessToken,
        }
      : waConns.length > 0
        ? {
            connected: false,
            wabaId: '',
            phoneNumberId: '',
            displayPhone: '',
            verifiedName: '',
            connectedAt: '',
          }
        : baseRecord.whatsapp,
  };
}

/**
 * Safe, idempotent migration helper: promotes any legacy single-Page or legacy WhatsApp record
 * from `mirrorbot_channel_secrets/{uid}` into the multi-connection collections
 * (`mirrorbot_channel_connections`, `mirrorbot_channel_secrets/{connId}`, `mirrorbot_channel_routes`)
 * WITHOUT deleting legacy fields or overwriting existing multi-Page connections.
 */
export async function migrateLegacyConnectionsForUid(
  uid: string,
  legacyDoc?: MirrorBotWorkspaceRecord
): Promise<MirrorBotChannelConnection[]> {
  const cleanUid = String(uid || '').trim();
  if (!cleanUid || cleanUid === 'owner_fallback' || !isFirebaseAdminConfigured()) {
    return [];
  }

  const store = createFirebaseAdminStore();
  let existingConns = await listConnectionsForUid(cleanUid);
  const existingIds = new Set(existingConns.map((c) => c.connectionId));

  let record = legacyDoc;
  if (!record) {
    const rawDoc = await store.getDoc(SECRETS_COLLECTION, cleanUid);
    if (!rawDoc) return existingConns;
    record = hydrateRecord(cleanUid, rawDoc);
  }

  const nowIso = new Date().toISOString();

  // 1. Migrate legacy single Facebook Page if connected & not yet represented in mirrorbot_channel_connections
  if (
    record.facebookPage.connected &&
    record.facebookPage.pageId &&
    record.facebookPage.pageAccessToken
  ) {
    const connId = makeConnectionId('facebook_page', record.facebookPage.pageId);
    if (!existingIds.has(connId)) {
      try {
        const canonicalKey = makeCanonicalRouteKey('facebook_page', record.facebookPage.pageId);
        const legacyKey = makeLegacyRouteKey('facebook_page', record.facebookPage.pageId);
        const encryptedToken = encryptSecretToken(record.facebookPage.pageAccessToken) || '';
        const migratedConn: MirrorBotChannelConnection = {
          connectionId: connId,
          uid: cleanUid,
          channel: 'facebook_page',
          externalId: record.facebookPage.pageId,
          displayName: record.facebookPage.pageName || record.facebookPage.pageId,
          category: record.facebookPage.pageCategory || '',
          secretRef: connId,
          status: record.facebookPage.webhookSubscribed ? 'connected' : 'webhook_error',
          messengerEnabled: record.messenger.connected !== false,
          commentsEnabled: true,
          webhookSubscription: {
            subscribed: Boolean(record.facebookPage.webhookSubscribed),
            fields: record.facebookPage.webhookSubscribed
              ? ['messages', 'messaging_postbacks', 'feed']
              : [],
            messagesSubscribed: Boolean(
              record.messenger.webhookSubscribed ?? record.facebookPage.webhookSubscribed
            ),
            feedSubscribed: Boolean(record.facebookPage.webhookSubscribed),
            checkedAt: record.facebookPage.connectedAt || nowIso,
          },
          lastError: '',
          createdAt: record.facebookPage.connectedAt || nowIso,
          connectedAt: record.facebookPage.connectedAt || nowIso,
          updatedAt: nowIso,
        };

        await store.runTransaction(async (tx) => {
          const existingConnDoc = await tx.get(CONNECTIONS_COLLECTION, connId);
          if (existingConnDoc) return; // Already migrated concurrently — idempotent
          const existingRoute = await tx.get(ROUTES_COLLECTION, canonicalKey);
          if (existingRoute && existingRoute.uid && existingRoute.uid !== cleanUid) {
            return; // Owned by another tenant — never hijack
          }
          tx.set(CONNECTIONS_COLLECTION, connId, stripUndefinedDeep(migratedConn));
          tx.set(SECRETS_COLLECTION, connId, {
            connectionId: connId,
            uid: cleanUid,
            channel: 'facebook_page',
            externalId: record.facebookPage.pageId,
            accessTokenEnc: encryptedToken,
            updatedAt: nowIso,
          });
          tx.set(ROUTES_COLLECTION, canonicalKey, {
            routeKey: canonicalKey,
            uid: cleanUid,
            connectionId: connId,
            channel: 'facebook_page',
            externalId: record.facebookPage.pageId,
            updatedAt: nowIso,
          });
          tx.set(ROUTES_COLLECTION, legacyKey, {
            routeKey: legacyKey,
            uid: cleanUid,
            connectionId: connId,
            channel: 'facebook_page',
            externalId: record.facebookPage.pageId,
            updatedAt: nowIso,
          });
        });
        existingIds.add(connId);
        existingConns = [migratedConn, ...existingConns];
      } catch (err: any) {
        console.warn('[metaStore] Legacy Facebook Page migration skipped:', err?.message || err);
      }
    }
  }

  // 2. Migrate legacy WhatsApp connection if connected & not yet represented
  if (
    record.whatsapp.connected &&
    record.whatsapp.phoneNumberId &&
    record.whatsapp.accessToken
  ) {
    const connId = makeConnectionId('whatsapp', record.whatsapp.phoneNumberId);
    if (!existingIds.has(connId)) {
      try {
        const canonicalKey = makeCanonicalRouteKey('whatsapp', record.whatsapp.phoneNumberId);
        const legacyKey = makeLegacyRouteKey('whatsapp', record.whatsapp.phoneNumberId);
        const encryptedToken = encryptSecretToken(record.whatsapp.accessToken) || '';
        const migratedWa: MirrorBotChannelConnection = {
          connectionId: connId,
          uid: cleanUid,
          channel: 'whatsapp',
          externalId: record.whatsapp.phoneNumberId,
          wabaId: record.whatsapp.wabaId || '',
          displayName:
            record.whatsapp.verifiedName ||
            record.whatsapp.displayPhone ||
            record.whatsapp.phoneNumberId,
          displayPhone: record.whatsapp.displayPhone || record.whatsapp.phoneNumberId,
          secretRef: connId,
          status: 'connected',
          webhookSubscription: {
            subscribed: true,
            fields: ['messages'],
            messagesSubscribed: true,
            checkedAt: record.whatsapp.connectedAt || nowIso,
          },
          lastError: '',
          createdAt: record.whatsapp.connectedAt || nowIso,
          connectedAt: record.whatsapp.connectedAt || nowIso,
          updatedAt: nowIso,
        };

        await store.runTransaction(async (tx) => {
          const existingConnDoc = await tx.get(CONNECTIONS_COLLECTION, connId);
          if (existingConnDoc) return;
          const existingRoute = await tx.get(ROUTES_COLLECTION, canonicalKey);
          if (existingRoute && existingRoute.uid && existingRoute.uid !== cleanUid) {
            return;
          }
          tx.set(CONNECTIONS_COLLECTION, connId, stripUndefinedDeep(migratedWa));
          tx.set(SECRETS_COLLECTION, connId, {
            connectionId: connId,
            uid: cleanUid,
            channel: 'whatsapp',
            externalId: record.whatsapp.phoneNumberId,
            accessTokenEnc: encryptedToken,
            updatedAt: nowIso,
          });
          tx.set(ROUTES_COLLECTION, canonicalKey, {
            routeKey: canonicalKey,
            uid: cleanUid,
            connectionId: connId,
            channel: 'whatsapp',
            externalId: record.whatsapp.phoneNumberId,
            updatedAt: nowIso,
          });
          tx.set(ROUTES_COLLECTION, legacyKey, {
            routeKey: legacyKey,
            uid: cleanUid,
            connectionId: connId,
            channel: 'whatsapp',
            externalId: record.whatsapp.phoneNumberId,
            updatedAt: nowIso,
          });
        });
        existingIds.add(connId);
        existingConns = [migratedWa, ...existingConns];
      } catch (err: any) {
        console.warn('[metaStore] Legacy WhatsApp migration skipped:', err?.message || err);
      }
    }
  }

  migratedLegacyUids.add(cleanUid);
  return existingConns;
}

function hydrateRecord(uid: string, doc: Record<string, any>): MirrorBotWorkspaceRecord {
  const base = createEmptyWorkspace(uid);
  const rawFb = doc.facebookPage || {};
  const rawWa = doc.whatsapp || {};
  const topWebsiteUrl =
    typeof doc.websiteUrl === 'string' ? doc.websiteUrl.trim().slice(0, 300) : '';
  const topBusinessName =
    typeof doc.businessName === 'string' && doc.businessName.trim()
      ? doc.businessName.trim().slice(0, 100)
      : base.businessName;
  const topBotName =
    typeof doc.botName === 'string' && doc.botName.trim()
      ? doc.botName.trim().slice(0, 50)
      : base.botName;

  const businessIdentity = sanitizeBusinessIdentity(doc.businessIdentity, {
    businessName: topBusinessName,
    websiteUrl: topWebsiteUrl,
    businessCategory: typeof rawFb.pageCategory === 'string' ? rawFb.pageCategory : '',
    contactInformation: typeof rawWa.displayPhone === 'string' ? rawWa.displayPhone : '',
    botName: topBotName,
  });
  const aiPersonality = sanitizeAiPersonality(doc.aiPersonality);

  return {
    ...base,
    ...doc,
    uid,
    businessName: businessIdentity.businessName || topBusinessName,
    botName: businessIdentity.botName || topBotName,
    activatedInVault: doc.activatedInVault !== false,
    workPoints: Array.isArray(doc.workPoints)
      ? doc.workPoints.map((p: unknown) => String(p).trim()).filter(Boolean).slice(0, 15)
      : base.workPoints,
    knowledgeText: typeof doc.knowledgeText === 'string' ? doc.knowledgeText.slice(0, 8000) : '',
    knowledgeItems: sanitizeKnowledgeItems(doc.knowledgeItems),
    autoLearnKnowledge: doc.autoLearnKnowledge !== false,
    websiteUrl: topWebsiteUrl || businessIdentity.websiteUrl,
    websiteKnowledgeText:
      typeof doc.websiteKnowledgeText === 'string' ? doc.websiteKnowledgeText.slice(0, 10000) : '',
    websiteImportedAt:
      typeof doc.websiteImportedAt === 'string' ? doc.websiteImportedAt.slice(0, 64) : '',
    websitePagesCrawled:
      typeof doc.websitePagesCrawled === 'number' && Number.isFinite(doc.websitePagesCrawled)
        ? Math.max(0, Math.min(20, Math.round(doc.websitePagesCrawled)))
        : 0,
    businessIdentity,
    aiPersonality,
    facebookPages: Array.isArray(doc.facebookPages) ? doc.facebookPages : [],
    whatsappAccounts: Array.isArray(doc.whatsappAccounts) ? doc.whatsappAccounts : [],
    facebookPage: {
      ...base.facebookPage,
      ...rawFb,
      pageAccessToken: decryptSecretToken(rawFb.pageAccessToken),
    },
    messenger: {
      ...base.messenger,
      ...(doc.messenger || {}),
    },
    whatsapp: {
      ...base.whatsapp,
      ...rawWa,
      accessToken: decryptSecretToken(rawWa.accessToken),
    },
  };
}

export async function getWorkspaceByUid(
  uid: string,
  options: { bypassCache?: boolean } = {}
): Promise<MirrorBotWorkspaceRecord> {
  const now = Date.now();
  const cached = workspacesByUid.get(uid);
  const adminReady = isFirebaseAdminConfigured();
  if (
    !options.bypassCache &&
    cached &&
    (!adminReady || now - cached.cachedAt < WORKSPACE_CACHE_TTL_MS)
  ) {
    return cached.record;
  }

  if (adminReady) {
    try {
      const store = createFirebaseAdminStore();
      const [secretDoc, vaultDoc] = await Promise.all([
        store.getDoc(SECRETS_COLLECTION, uid),
        uid !== 'owner_fallback' ? store.getDoc(WORKSPACES_COLLECTION, uid) : Promise.resolve(null),
      ]);

      const toEpochMs = (val: any): number => {
        if (!val) return 0;
        if (val instanceof Date) return val.getTime();
        if (typeof val === 'object' && typeof val.toDate === 'function') {
          try {
            return val.toDate().getTime();
          } catch {
            return 0;
          }
        }
        if (typeof val === 'string') {
          const parsed = Date.parse(val);
          return Number.isFinite(parsed) ? parsed : 0;
        }
        return 0;
      };

      // Merge safe business profile / knowledge from mirrorbot_workspaces if secrets doc is missing or older
      const mergedDoc: Record<string, any> = {
        ...(vaultDoc || {}),
        ...(secretDoc || {}),
      };
      if (vaultDoc && secretDoc) {
        const vaultUpdatedMs = toEpochMs(vaultDoc.updatedAt);
        const secretUpdatedMs = toEpochMs(secretDoc.updatedAt);
        const vaultIsNewer = vaultUpdatedMs > 0 && vaultUpdatedMs > secretUpdatedMs;

        if (vaultIsNewer) {
          if (typeof vaultDoc.knowledgeText === 'string') {
            mergedDoc.knowledgeText = vaultDoc.knowledgeText;
          }
          if (Array.isArray(vaultDoc.knowledgeItems)) {
            mergedDoc.knowledgeItems = vaultDoc.knowledgeItems;
          }
          if (typeof vaultDoc.autoLearnKnowledge === 'boolean') {
            mergedDoc.autoLearnKnowledge = vaultDoc.autoLearnKnowledge;
          }
          if (typeof vaultDoc.websiteUrl === 'string') {
            mergedDoc.websiteUrl = vaultDoc.websiteUrl;
          }
          if (typeof vaultDoc.websiteKnowledgeText === 'string') {
            mergedDoc.websiteKnowledgeText = vaultDoc.websiteKnowledgeText;
          }
          if (typeof vaultDoc.businessName === 'string' && vaultDoc.businessName.trim()) {
            mergedDoc.businessName = vaultDoc.businessName;
          }
          if (typeof vaultDoc.botName === 'string' && vaultDoc.botName.trim()) {
            mergedDoc.botName = vaultDoc.botName;
          }
          if (Array.isArray(vaultDoc.workPoints)) {
            mergedDoc.workPoints = vaultDoc.workPoints;
          }
          if (vaultDoc.businessIdentity && typeof vaultDoc.businessIdentity === 'object') {
            mergedDoc.businessIdentity = vaultDoc.businessIdentity;
          }
          if (vaultDoc.aiPersonality && typeof vaultDoc.aiPersonality === 'object') {
            mergedDoc.aiPersonality = vaultDoc.aiPersonality;
          }
        } else {
          if (!secretDoc.knowledgeText && vaultDoc.knowledgeText) {
            mergedDoc.knowledgeText = vaultDoc.knowledgeText;
          }
          if (
            (!Array.isArray(secretDoc.knowledgeItems) || secretDoc.knowledgeItems.length === 0) &&
            Array.isArray(vaultDoc.knowledgeItems) &&
            vaultDoc.knowledgeItems.length > 0
          ) {
            mergedDoc.knowledgeItems = vaultDoc.knowledgeItems;
          }
        }
      }

      let hydrated =
        secretDoc || vaultDoc ? hydrateRecord(uid, mergedDoc) : createEmptyWorkspace(uid);

      // Lazily & idempotently migrate legacy single-Page / WhatsApp records into multi-connection store
      let connections: MirrorBotChannelConnection[];
      if (uid !== 'owner_fallback' && !migratedLegacyUids.has(uid)) {
        connections = await migrateLegacyConnectionsForUid(uid, hydrated);
      } else {
        connections = await listConnectionsForUid(uid);
      }

      hydrated = applyConnectionsToWorkspaceSummary(hydrated, connections);

      workspacesByUid.set(uid, { record: hydrated, cachedAt: now });
      for (const c of connections) {
        if (c.status !== 'disconnected') {
          if (c.channel === 'facebook_page') pageRouteToUid.set(c.externalId, uid);
          if (c.channel === 'whatsapp') whatsappRouteToUid.set(c.externalId, uid);
        }
      }
      return hydrated;
    } catch (err: any) {
      console.error('[metaStore] Failed to load workspace from Firestore:', err?.message || err);
    }
  }

  if (cached) return cached.record;
  const fresh = createEmptyWorkspace(uid);
  workspacesByUid.set(uid, { record: fresh, cachedAt: now });
  return fresh;
}

async function syncWorkspaceSummaryToVaultDoc(
  uid: string,
  record: MirrorBotWorkspaceRecord
): Promise<void> {
  if (!uid || uid === 'owner_fallback' || !isFirebaseAdminConfigured()) return;
  const store = createFirebaseAdminStore();
  const existingVault = await store.getDoc(WORKSPACES_COLLECTION, uid).catch(() => null);
  const syncedIdentity = sanitizeBusinessIdentity(record.businessIdentity, {
    businessName: record.businessName,
    websiteUrl: record.websiteUrl,
    botName: record.botName,
  });
  const activePages = (record.facebookPages || []).filter((c) => c.status !== 'disconnected');
  const activeWa = (record.whatsappAccounts || []).filter((c) => c.status !== 'disconnected');
  const primaryFb = activePages[0];
  const primaryWa = activeWa[0];

  const safeBusinessName =
    String(syncedIdentity.businessName || record.businessName || '').trim().slice(0, 100) ||
    'My Business';
  const safeBotName =
    String(syncedIdentity.botName || record.botName || '').trim().slice(0, 50) || 'AI Assistant';
  const safeWorkPoints = Array.isArray(record.workPoints)
    ? record.workPoints
        .map((p) => String(p || '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 15)
    : [];
  const hasTimestampCreatedAt = Boolean(
    existingVault?.createdAt &&
      (existingVault.createdAt instanceof Date ||
        typeof (existingVault.createdAt as any)?.toDate === 'function')
  );
  const nowDate = new Date();

  await store.setDoc(
    WORKSPACES_COLLECTION,
    uid,
    stripUndefinedDeep({
      uid,
      activatedInVault: true,
      businessName: safeBusinessName,
      botName: safeBotName,
      workPoints: safeWorkPoints,
      autoReplyEnabled: record.autoReplyEnabled !== false,
      facebookPageConnected: Boolean(activePages.length > 0 || record.facebookPage.connected),
      facebookPageId: String(primaryFb?.externalId || record.facebookPage.pageId || '').slice(0, 64),
      facebookPageName: String(primaryFb?.displayName || record.facebookPage.pageName || '').slice(
        0,
        120
      ),
      connectedFacebookPageCount: Math.max(0, Math.min(500, activePages.length)),
      messengerConnected: Boolean(
        activePages.some((c) => c.messengerEnabled !== false && c.status !== 'token_error') ||
          record.messenger.connected
      ),
      whatsappConnected: Boolean(activeWa.length > 0 || record.whatsapp.connected),
      whatsappPhoneId: String(primaryWa?.externalId || record.whatsapp.phoneNumberId || '').slice(
        0,
        64
      ),
      whatsappDisplayPhone: String(
        primaryWa?.displayPhone ||
          primaryWa?.displayName ||
          record.whatsapp.displayPhone ||
          record.whatsapp.verifiedName ||
          ''
      ).slice(0, 60),
      connectedWhatsAppCount: Math.max(0, Math.min(500, activeWa.length)),
      knowledgeText: String(record.knowledgeText || '').slice(0, 8000),
      knowledgeItems: sanitizeKnowledgeItems(record.knowledgeItems),
      autoLearnKnowledge: record.autoLearnKnowledge !== false,
      websiteUrl: String(record.websiteUrl || '').slice(0, 300),
      websiteKnowledgeText: String(record.websiteKnowledgeText || '').slice(0, 10000),
      websiteImportedAt: String(record.websiteImportedAt || '').slice(0, 64),
      websitePagesCrawled: Math.max(0, Math.min(20, Math.round(record.websitePagesCrawled || 0))),
      businessIdentity: {
        ...syncedIdentity,
        businessName: safeBusinessName,
        botName: safeBotName,
      },
      aiPersonality: sanitizeAiPersonality(record.aiPersonality),
      ...(hasTimestampCreatedAt ? {} : { createdAt: nowDate }),
      updatedAt: nowDate,
    })
  );
}

export async function getChannelRouteOwner(
  type: 'page' | 'wa',
  channelId: string
): Promise<string | null> {
  const cleanId = String(channelId || '').trim();
  if (!cleanId) return null;

  const channelKind: PersistedChannelKind = type === 'wa' ? 'whatsapp' : 'facebook_page';
  const canonicalKey = makeCanonicalRouteKey(channelKind, cleanId);
  const legacyKey = makeLegacyRouteKey(channelKind, cleanId);
  const connId = makeConnectionId(channelKind, cleanId);

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const [canonicalRoute, legacyRoute, connDoc] = await Promise.all([
        store.getDoc(ROUTES_COLLECTION, canonicalKey),
        store.getDoc(ROUTES_COLLECTION, legacyKey),
        store.getDoc(CONNECTIONS_COLLECTION, connId),
      ]);

      const conn = connDoc ? normalizeConnectionDoc(connDoc) : null;
      if (conn && conn.status !== 'disconnected') {
        return conn.uid;
      }

      const routeUid = String(canonicalRoute?.uid || legacyRoute?.uid || '').trim();
      if (routeUid) {
        if (conn && conn.status === 'disconnected') {
          return null;
        }
        const ws = await getWorkspaceByUid(routeUid, { bypassCache: true });
        const hasConn =
          channelKind === 'facebook_page'
            ? ws.facebookPages.some((c) => c.externalId === cleanId && c.status !== 'disconnected') ||
              (ws.facebookPage.connected && ws.facebookPage.pageId === cleanId)
            : ws.whatsappAccounts.some((c) => c.externalId === cleanId && c.status !== 'disconnected') ||
              (ws.whatsapp.connected && ws.whatsapp.phoneNumberId === cleanId);
        if (hasConn) return routeUid;
      }
      return null;
    } catch {
      // Fallback below
    }
  }

  const memMap = type === 'page' ? pageRouteToUid : whatsappRouteToUid;
  return memMap.get(cleanId) || null;
}

export async function upsertChannelConnection(params: {
  uid: string;
  channel: PersistedChannelKind;
  externalId: string;
  displayName: string;
  category?: string;
  wabaId?: string;
  displayPhone?: string;
  accessToken: string;
  status: ConnectionStatus;
  tokenExpiresAt?: string;
  tokenValid?: boolean;
  tokenVerifiedAt?: string;
  tokenErrorCode?: string;
  tokenErrorSubcode?: string;
  grantedScopes?: string[];
  messengerEnabled?: boolean;
  commentsEnabled?: boolean;
  webhookSubscription?: ChannelWebhookSubscriptionInfo;
  lastError?: string;
}): Promise<{ connection: MirrorBotChannelConnection; workspace: MirrorBotWorkspaceRecord }> {
  const uid = String(params.uid || '').trim();
  const externalId = String(params.externalId || '').trim();
  const accessToken = String(params.accessToken || '').trim();
  if (!uid || !externalId || !accessToken) {
    throw new Error('Missing uid, externalId, or accessToken for channel connection.');
  }
  if (!isFirebaseAdminConfigured()) {
    throw new PersistenceUnavailableError();
  }

  const store = createFirebaseAdminStore();
  const connectionId = makeConnectionId(params.channel, externalId);
  const canonicalKey = makeCanonicalRouteKey(params.channel, externalId);
  const legacyKey = makeLegacyRouteKey(params.channel, externalId);
  const nowIso = new Date().toISOString();
  const encryptedToken = encryptSecretToken(accessToken) || '';

  let savedConnection!: MirrorBotChannelConnection;

  try {
    await store.runTransaction(async (tx) => {
      const [existingCanonical, existingLegacy, existingConnRaw] = await Promise.all([
        tx.get(ROUTES_COLLECTION, canonicalKey),
        tx.get(ROUTES_COLLECTION, legacyKey),
        tx.get(CONNECTIONS_COLLECTION, connectionId),
      ]);

      const existingConn = existingConnRaw ? normalizeConnectionDoc(existingConnRaw) : null;

      // Strict atomic ownership lock: never let another user hijack an active Page or WhatsApp number
      const activeOwnerFromConn =
        existingConn && existingConn.status !== 'disconnected' ? existingConn.uid : '';
      const activeOwnerFromRoute = String(
        existingCanonical?.uid || existingLegacy?.uid || ''
      ).trim();

      if (activeOwnerFromConn && activeOwnerFromConn !== uid) {
        throw new ChannelOwnershipConflictError(params.channel, activeOwnerFromConn);
      }
      if (
        activeOwnerFromRoute &&
        activeOwnerFromRoute !== uid &&
        (!existingConn || existingConn.status !== 'disconnected')
      ) {
        throw new ChannelOwnershipConflictError(params.channel, activeOwnerFromRoute);
      }

      const prevCreatedAt =
        existingConn && existingConn.uid === uid && existingConn.createdAt
          ? existingConn.createdAt
          : nowIso;

      const conn: MirrorBotChannelConnection = {
        connectionId,
        uid,
        channel: params.channel,
        externalId,
        displayName: String(params.displayName || externalId).trim().slice(0, 140),
        category: typeof params.category === 'string' ? params.category.trim().slice(0, 100) : '',
        wabaId: typeof params.wabaId === 'string' ? params.wabaId.trim().slice(0, 64) : '',
        displayPhone:
          typeof params.displayPhone === 'string' ? params.displayPhone.trim().slice(0, 60) : '',
        secretRef: connectionId,
        status: params.status,
        messengerEnabled:
          params.channel === 'facebook_page'
            ? params.messengerEnabled !== undefined
              ? params.messengerEnabled
              : existingConn?.messengerEnabled !== false
            : undefined,
        commentsEnabled:
          params.channel === 'facebook_page'
            ? params.commentsEnabled !== undefined
              ? params.commentsEnabled
              : existingConn?.commentsEnabled !== false
            : undefined,
        webhookSubscription: params.webhookSubscription,
        tokenExpiresAt: params.tokenExpiresAt,
        tokenValid:
          params.tokenValid !== undefined
            ? params.tokenValid
            : params.status === 'token_error'
              ? false
              : existingConn?.tokenValid,
        tokenVerifiedAt: params.tokenVerifiedAt || existingConn?.tokenVerifiedAt,
        tokenErrorCode:
          params.tokenErrorCode !== undefined ? params.tokenErrorCode : existingConn?.tokenErrorCode,
        tokenErrorSubcode:
          params.tokenErrorSubcode !== undefined
            ? params.tokenErrorSubcode
            : existingConn?.tokenErrorSubcode,
        grantedScopes: params.grantedScopes || existingConn?.grantedScopes,
        lastReplyStatus: existingConn?.lastReplyStatus || 'none',
        lastReplySuccessAt: existingConn?.lastReplySuccessAt,
        lastReplyFailureAt: existingConn?.lastReplyFailureAt,
        lastReplyError: existingConn?.lastReplyError || '',
        lastError: params.lastError ? redactSensitiveTokens(params.lastError).slice(0, 260) : '',
        createdAt: prevCreatedAt,
        connectedAt:
          existingConn && existingConn.uid === uid && existingConn.status !== 'disconnected'
            ? existingConn.connectedAt
            : nowIso,
        updatedAt: nowIso,
        disconnectedAt: '',
      };

      tx.set(CONNECTIONS_COLLECTION, connectionId, stripUndefinedDeep(conn));
      tx.set(SECRETS_COLLECTION, connectionId, {
        connectionId,
        uid,
        channel: params.channel,
        externalId,
        accessTokenEnc: encryptedToken,
        updatedAt: nowIso,
      });
      tx.set(ROUTES_COLLECTION, canonicalKey, {
        routeKey: canonicalKey,
        uid,
        connectionId,
        channel: params.channel,
        externalId,
        updatedAt: nowIso,
      });
      tx.set(ROUTES_COLLECTION, legacyKey, {
        routeKey: legacyKey,
        uid,
        connectionId,
        channel: params.channel,
        externalId,
        updatedAt: nowIso,
      });

      savedConnection = conn;
    });
  } catch (err: any) {
    if (err instanceof ChannelOwnershipConflictError) {
      throw err;
    }
    throw new PersistenceUnavailableError(
      `Could not save channel connection to Firestore: ${err?.message || 'database write failed'}`
    );
  }

  if (params.channel === 'facebook_page') {
    pageRouteToUid.set(externalId, uid);
  } else {
    whatsappRouteToUid.set(externalId, uid);
  }

  // Refresh authoritative workspace from Firestore & sync summary to both collections
  workspacesByUid.delete(uid);
  const workspace = await getWorkspaceByUid(uid, { bypassCache: true });

  try {
    // Also persist legacy summary on mirrorbot_channel_secrets/{uid} and mirrorbot_workspaces/{uid}
    // without overwriting any other pages or business knowledge!
    await store.setDoc(
      SECRETS_COLLECTION,
      uid,
      stripUndefinedDeep({
        uid,
        activatedInVault: true,
        businessName: workspace.businessName,
        botName: workspace.botName,
        autoReplyEnabled: workspace.autoReplyEnabled,
        facebookPage: {
          connected: workspace.facebookPage.connected,
          pageId: workspace.facebookPage.pageId,
          pageName: workspace.facebookPage.pageName,
          pageCategory: workspace.facebookPage.pageCategory,
          connectedAt: workspace.facebookPage.connectedAt,
          webhookSubscribed: workspace.facebookPage.webhookSubscribed,
          ...(params.channel === 'facebook_page' && workspace.facebookPage.pageId === externalId
            ? { pageAccessToken: encryptedToken }
            : {}),
        },
        messenger: workspace.messenger,
        whatsapp: {
          connected: workspace.whatsapp.connected,
          wabaId: workspace.whatsapp.wabaId,
          phoneNumberId: workspace.whatsapp.phoneNumberId,
          displayPhone: workspace.whatsapp.displayPhone,
          verifiedName: workspace.whatsapp.verifiedName,
          connectedAt: workspace.whatsapp.connectedAt,
          ...(params.channel === 'whatsapp' && workspace.whatsapp.phoneNumberId === externalId
            ? { accessToken: encryptedToken }
            : {}),
        },
        updatedAt: nowIso,
      })
    );
    await syncWorkspaceSummaryToVaultDoc(uid, workspace);
  } catch (err: any) {
    console.warn('[metaStore] Non-fatal workspace summary sync warning:', err?.message || err);
  }

  return { connection: savedConnection, workspace };
}

export async function updateChannelConnectionMetadata(params: {
  uid: string;
  connectionId: string;
  updates: Partial<{
    status: ConnectionStatus;
    displayName: string;
    messengerEnabled: boolean;
    commentsEnabled: boolean;
    webhookSubscription: ChannelWebhookSubscriptionInfo;
    lastError: string;
    tokenExpiresAt: string;
    tokenValid: boolean;
    tokenVerifiedAt: string;
    tokenErrorCode: string;
    tokenErrorSubcode: string;
    grantedScopes: string[];
    lastReplyStatus: 'sent' | 'failed' | 'none';
    lastReplySuccessAt: string;
    lastReplyFailureAt: string;
    lastReplyError: string;
  }>;
}): Promise<{ connection: MirrorBotChannelConnection; workspace: MirrorBotWorkspaceRecord } | null> {
  const uid = String(params.uid || '').trim();
  const connectionId = String(params.connectionId || '').trim();
  if (!uid || !connectionId || !isFirebaseAdminConfigured()) return null;

  const store = createFirebaseAdminStore();
  const nowIso = new Date().toISOString();
  let updatedConn: MirrorBotChannelConnection | null = null;

  await store.runTransaction(async (tx) => {
    const raw = await tx.get(CONNECTIONS_COLLECTION, connectionId);
    const existing = raw ? normalizeConnectionDoc(raw) : null;
    if (!existing || existing.uid !== uid) return;

    const merged: MirrorBotChannelConnection = {
      ...existing,
      ...(params.updates.status !== undefined ? { status: params.updates.status } : {}),
      ...(params.updates.displayName !== undefined
        ? { displayName: String(params.updates.displayName).trim().slice(0, 140) }
        : {}),
      ...(params.updates.messengerEnabled !== undefined
        ? { messengerEnabled: params.updates.messengerEnabled }
        : {}),
      ...(params.updates.commentsEnabled !== undefined
        ? { commentsEnabled: params.updates.commentsEnabled }
        : {}),
      ...(params.updates.webhookSubscription !== undefined
        ? { webhookSubscription: params.updates.webhookSubscription }
        : {}),
      ...(params.updates.lastError !== undefined
        ? { lastError: redactSensitiveTokens(params.updates.lastError).slice(0, 260) }
        : {}),
      ...(params.updates.tokenExpiresAt !== undefined
        ? { tokenExpiresAt: params.updates.tokenExpiresAt }
        : {}),
      ...(params.updates.tokenValid !== undefined ? { tokenValid: params.updates.tokenValid } : {}),
      ...(params.updates.tokenVerifiedAt !== undefined
        ? { tokenVerifiedAt: params.updates.tokenVerifiedAt }
        : {}),
      ...(params.updates.tokenErrorCode !== undefined
        ? { tokenErrorCode: params.updates.tokenErrorCode }
        : {}),
      ...(params.updates.tokenErrorSubcode !== undefined
        ? { tokenErrorSubcode: params.updates.tokenErrorSubcode }
        : {}),
      ...(params.updates.grantedScopes !== undefined
        ? { grantedScopes: params.updates.grantedScopes }
        : {}),
      ...(params.updates.lastReplyStatus !== undefined
        ? { lastReplyStatus: params.updates.lastReplyStatus }
        : {}),
      ...(params.updates.lastReplySuccessAt !== undefined
        ? { lastReplySuccessAt: params.updates.lastReplySuccessAt }
        : {}),
      ...(params.updates.lastReplyFailureAt !== undefined
        ? { lastReplyFailureAt: params.updates.lastReplyFailureAt }
        : {}),
      ...(params.updates.lastReplyError !== undefined
        ? { lastReplyError: redactSensitiveTokens(params.updates.lastReplyError).slice(0, 260) }
        : {}),
      updatedAt: nowIso,
    };

    tx.set(CONNECTIONS_COLLECTION, connectionId, stripUndefinedDeep(merged));
    updatedConn = merged;
  });

  if (!updatedConn) return null;

  workspacesByUid.delete(uid);
  const workspace = await getWorkspaceByUid(uid, { bypassCache: true });
  await syncWorkspaceSummaryToVaultDoc(uid, workspace).catch(() => {});
  return { connection: updatedConn, workspace };
}

export async function disconnectChannelConnection(params: {
  uid: string;
  channel: PersistedChannelKind;
  connectionId?: string;
  externalId?: string;
}): Promise<{ disconnected: boolean; workspace: MirrorBotWorkspaceRecord }> {
  const uid = String(params.uid || '').trim();
  if (!uid) throw new Error('Missing uid.');
  if (!isFirebaseAdminConfigured()) {
    throw new PersistenceUnavailableError();
  }

  const store = createFirebaseAdminStore();
  const userConns = await listConnectionsForUid(uid);

  // Determine exact target connection(s) to disconnect:
  // If connectionId or externalId is provided -> disconnect ONLY that single connection!
  // Never affect any other connected Page or WhatsApp number.
  const targetConnId = String(params.connectionId || '').trim();
  const targetExternalId = String(params.externalId || '').trim();

  let targets = userConns.filter((c) => c.channel === params.channel && c.status !== 'disconnected');
  if (targetConnId) {
    targets = targets.filter((c) => c.connectionId === targetConnId);
  } else if (targetExternalId) {
    targets = targets.filter((c) => c.externalId === targetExternalId);
  } else {
    // Legacy disconnect without explicit ID: disconnect only first active if any (or legacy fields)
    targets = targets.slice(0, 1);
  }

  const nowIso = new Date().toISOString();
  let disconnectedCount = 0;

  for (const target of targets) {
    const canonicalKey = makeCanonicalRouteKey(target.channel, target.externalId);
    const legacyKey = makeLegacyRouteKey(target.channel, target.externalId);

    await store.runTransaction(async (tx) => {
      const raw = await tx.get(CONNECTIONS_COLLECTION, target.connectionId);
      const existing = raw ? normalizeConnectionDoc(raw) : null;
      if (!existing || existing.uid !== uid) return;

      tx.set(
        CONNECTIONS_COLLECTION,
        target.connectionId,
        stripUndefinedDeep({
          ...existing,
          status: 'disconnected' as ConnectionStatus,
          disconnectedAt: nowIso,
          updatedAt: nowIso,
        })
      );
      tx.delete(SECRETS_COLLECTION, target.connectionId);
      tx.delete(ROUTES_COLLECTION, canonicalKey);
      tx.delete(ROUTES_COLLECTION, legacyKey);
      disconnectedCount += 1;
    });

    if (target.channel === 'facebook_page') {
      pageRouteToUid.delete(target.externalId);
    } else {
      whatsappRouteToUid.delete(target.externalId);
    }
  }

  workspacesByUid.delete(uid);
  const workspace = await getWorkspaceByUid(uid, { bypassCache: true });

  // Also clear legacy fields on mirrorbot_channel_secrets/{uid} if no remaining connections of that channel
  const remainingOfKind =
    params.channel === 'facebook_page'
      ? workspace.facebookPages.filter((c) => c.status !== 'disconnected')
      : workspace.whatsappAccounts.filter((c) => c.status !== 'disconnected');

  if (remainingOfKind.length === 0) {
    if (params.channel === 'facebook_page') {
      await store.setDoc(SECRETS_COLLECTION, uid, {
        facebookPage: {
          connected: false,
          pageId: '',
          pageName: '',
          pageCategory: '',
          connectedAt: '',
          webhookSubscribed: false,
          pageAccessToken: '',
        },
        messenger: {
          connected: false,
          pageId: '',
          pageName: '',
          connectedAt: '',
          webhookSubscribed: false,
        },
        updatedAt: nowIso,
      });
    } else {
      await store.setDoc(SECRETS_COLLECTION, uid, {
        whatsapp: {
          connected: false,
          wabaId: '',
          phoneNumberId: '',
          displayPhone: '',
          verifiedName: '',
          connectedAt: '',
          accessToken: '',
        },
        updatedAt: nowIso,
      });
    }
    workspacesByUid.delete(uid);
  }

  const finalWorkspace = await getWorkspaceByUid(uid, { bypassCache: true });
  await syncWorkspaceSummaryToVaultDoc(uid, finalWorkspace).catch(() => {});
  return { disconnected: disconnectedCount > 0, workspace: finalWorkspace };
}

/**
 * Resolves the exact tenant workspace, connection record, and decrypted Page Access Token
 * for an incoming Facebook Page webhook (`entry.id`).
 *
 * Strictly refuses volatile in-memory routing when Firestore Admin is unavailable,
 * strictly validates tenant ownership, and NEVER falls back to another Page's token.
 */
export async function resolveConnectionByPageId(
  pageId: string
): Promise<ResolvedChannelRouteResult> {
  const cleanId = String(pageId || '').trim();
  if (!cleanId) return { ok: false, reason: 'route_not_found' };
  if (!isFirebaseAdminConfigured()) {
    return { ok: false, reason: 'firestore_unavailable' };
  }

  try {
    const store = createFirebaseAdminStore();
    const canonicalKey = makeCanonicalRouteKey('facebook_page', cleanId);
    const legacyKey = makeLegacyRouteKey('facebook_page', cleanId);
    const connId = makeConnectionId('facebook_page', cleanId);

    const [canonicalRoute, legacyRoute, directConnDoc] = await Promise.all([
      store.getDoc(ROUTES_COLLECTION, canonicalKey),
      store.getDoc(ROUTES_COLLECTION, legacyKey),
      store.getDoc(CONNECTIONS_COLLECTION, connId),
    ]);

    let conn = directConnDoc ? normalizeConnectionDoc(directConnDoc) : null;
    const canonicalUid = String(canonicalRoute?.uid || '').trim();
    const legacyUid = String(legacyRoute?.uid || '').trim();

    // Detect legacy vs canonical route conflict (cross-tenant corruption guard)
    if (canonicalUid && legacyUid && canonicalUid !== legacyUid) {
      return {
        ok: false,
        reason: 'route_conflict',
        uid: canonicalUid,
        connection: conn || undefined,
      };
    }

    const routeUid = String(canonicalUid || legacyUid || conn?.uid || '').trim();

    if (!routeUid) {
      return { ok: false, reason: 'route_not_found' };
    }

    // If only legacy route existed (pre-migration customer), trigger idempotent migration for that owner
    if (!conn && routeUid) {
      const migrated = await migrateLegacyConnectionsForUid(routeUid);
      conn =
        migrated.find((c) => c.channel === 'facebook_page' && c.externalId === cleanId) || null;
      if (!conn) {
        const refreshed = await store.getDoc(CONNECTIONS_COLLECTION, connId);
        conn = refreshed ? normalizeConnectionDoc(refreshed) : null;
      }
    }

    if (!conn) {
      return { ok: false, reason: 'connection_not_found', uid: routeUid };
    }

    // Strict ownership cross-checks between canonical route, legacy route, connection record, and secretRef
    if (canonicalUid && canonicalUid !== conn.uid) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (legacyUid && legacyUid !== conn.uid) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (conn.externalId !== cleanId) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (conn.secretRef && conn.secretRef !== conn.connectionId) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (conn.status === 'disconnected') {
      return { ok: false, reason: 'connection_disconnected', uid: conn.uid, connection: conn };
    }
    if (conn.status === 'token_error') {
      return { ok: false, reason: 'token_error', uid: conn.uid, connection: conn };
    }

    const [workspace, tokenFromSecret] = await Promise.all([
      getWorkspaceByUid(conn.uid, { bypassCache: true }),
      getConnectionSecretToken(conn.secretRef || conn.connectionId),
    ]);

    if (!workspace || workspace.uid !== conn.uid) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }

    // Legacy fallback ONLY if the workspace's own legacy facebookPage matches this exact pageId
    const accessToken =
      tokenFromSecret ||
      (workspace.facebookPage.pageId === cleanId ? workspace.facebookPage.pageAccessToken || '' : '');

    if (!accessToken) {
      return {
        ok: false,
        reason: 'token_missing',
        uid: conn.uid,
        connection: conn,
        workspace,
      };
    }

    pageRouteToUid.set(cleanId, conn.uid);
    return {
      ok: true,
      uid: conn.uid,
      connection: conn,
      workspace,
      accessToken,
    };
  } catch (err: any) {
    console.error('[metaStore] resolveConnectionByPageId failed:', err?.message || err);
    return { ok: false, reason: 'firestore_unavailable' };
  }
}

/**
 * Resolves the exact tenant workspace, connection record, and decrypted WhatsApp token
 * for an incoming WhatsApp webhook (`metadata.phone_number_id`).
 */
export async function resolveConnectionByWhatsAppPhoneId(
  phoneNumberId: string
): Promise<ResolvedChannelRouteResult> {
  const cleanId = String(phoneNumberId || '').trim();
  if (!cleanId) return { ok: false, reason: 'route_not_found' };
  if (!isFirebaseAdminConfigured()) {
    return { ok: false, reason: 'firestore_unavailable' };
  }

  try {
    const store = createFirebaseAdminStore();
    const canonicalKey = makeCanonicalRouteKey('whatsapp', cleanId);
    const legacyKey = makeLegacyRouteKey('whatsapp', cleanId);
    const connId = makeConnectionId('whatsapp', cleanId);

    const [canonicalRoute, legacyRoute, directConnDoc] = await Promise.all([
      store.getDoc(ROUTES_COLLECTION, canonicalKey),
      store.getDoc(ROUTES_COLLECTION, legacyKey),
      store.getDoc(CONNECTIONS_COLLECTION, connId),
    ]);

    let conn = directConnDoc ? normalizeConnectionDoc(directConnDoc) : null;
    let routeUid = String(canonicalRoute?.uid || legacyRoute?.uid || conn?.uid || '').trim();

    // Safe recovery from canonical workspace index if legacy route was missing
    if (!routeUid) {
      const indexedWorkspaces = await store.listDocs(WORKSPACES_COLLECTION, 500);
      const match = indexedWorkspaces.find(
        (doc) =>
          String(doc.whatsappPhoneId || '').trim() === cleanId &&
          typeof doc.uid === 'string' &&
          doc.uid.trim()
      );
      if (match?.uid) {
        routeUid = String(match.uid).trim();
      }
    }

    if (!routeUid) {
      return { ok: false, reason: 'route_not_found' };
    }

    if (!conn && routeUid) {
      const migrated = await migrateLegacyConnectionsForUid(routeUid);
      conn = migrated.find((c) => c.channel === 'whatsapp' && c.externalId === cleanId) || null;
      if (!conn) {
        const refreshed = await store.getDoc(CONNECTIONS_COLLECTION, connId);
        conn = refreshed ? normalizeConnectionDoc(refreshed) : null;
      }
    }

    if (!conn) {
      return { ok: false, reason: 'connection_not_found', uid: routeUid };
    }

    if (canonicalRoute?.uid && canonicalRoute.uid !== conn.uid) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (conn.externalId !== cleanId) {
      return { ok: false, reason: 'ownership_mismatch', uid: conn.uid, connection: conn };
    }
    if (conn.status === 'disconnected') {
      return { ok: false, reason: 'connection_disconnected', uid: conn.uid, connection: conn };
    }
    if (conn.status === 'token_error') {
      return { ok: false, reason: 'token_error', uid: conn.uid, connection: conn };
    }

    const [workspace, tokenFromSecret] = await Promise.all([
      getWorkspaceByUid(conn.uid, { bypassCache: true }),
      getConnectionSecretToken(conn.secretRef || conn.connectionId),
    ]);

    const accessToken =
      tokenFromSecret ||
      (workspace.whatsapp.phoneNumberId === cleanId ? workspace.whatsapp.accessToken || '' : '');

    if (!accessToken) {
      return {
        ok: false,
        reason: 'token_missing',
        uid: conn.uid,
        connection: conn,
        workspace,
      };
    }

    whatsappRouteToUid.set(cleanId, conn.uid);
    return {
      ok: true,
      uid: conn.uid,
      connection: conn,
      workspace,
      accessToken,
    };
  } catch (err: any) {
    console.error('[metaStore] resolveConnectionByWhatsAppPhoneId failed:', err?.message || err);
    return { ok: false, reason: 'firestore_unavailable' };
  }
}

/**
 * Multi-Page aware backward-compatible wrapper for resolving workspace by any connected Page ID.
 * Returns the resolved workspace with `facebookPage` populated for THAT exact matched Page.
 */
export async function resolveWorkspaceByPageId(
  pageId: string
): Promise<MirrorBotWorkspaceRecord | null> {
  const resolved = await resolveConnectionByPageId(pageId);
  if (!resolved.ok || !resolved.workspace || !resolved.connection) return null;
  return {
    ...resolved.workspace,
    facebookPage: {
      connected: resolved.connection.status !== 'disconnected',
      pageId: resolved.connection.externalId,
      pageName: resolved.connection.displayName,
      pageCategory: resolved.connection.category || '',
      connectedAt: resolved.connection.connectedAt,
      webhookSubscribed: Boolean(resolved.connection.webhookSubscription?.subscribed),
      pageAccessToken: resolved.accessToken,
    },
    messenger: {
      connected: resolved.connection.messengerEnabled !== false,
      pageId: resolved.connection.externalId,
      pageName: resolved.connection.displayName,
      connectedAt: resolved.connection.connectedAt,
      webhookSubscribed: Boolean(
        resolved.connection.webhookSubscription?.messagesSubscribed ??
          resolved.connection.webhookSubscription?.subscribed
      ),
    },
  };
}

/**
 * Multi-number aware backward-compatible wrapper for resolving workspace by WhatsApp Phone Number ID.
 */
export async function resolveWorkspaceByWhatsAppPhoneId(
  phoneNumberId: string
): Promise<MirrorBotWorkspaceRecord | null> {
  const resolved = await resolveConnectionByWhatsAppPhoneId(phoneNumberId);
  if (!resolved.ok || !resolved.workspace || !resolved.connection) return null;
  return {
    ...resolved.workspace,
    whatsapp: {
      connected: resolved.connection.status !== 'disconnected',
      wabaId: resolved.connection.wabaId || '',
      phoneNumberId: resolved.connection.externalId,
      displayPhone: resolved.connection.displayPhone || resolved.connection.externalId,
      verifiedName: resolved.connection.displayName || 'WhatsApp Business',
      connectedAt: resolved.connection.connectedAt,
      accessToken: resolved.accessToken,
    },
  };
}

export async function saveWorkspaceByUid(
  uid: string,
  updater: (curr: MirrorBotWorkspaceRecord) => MirrorBotWorkspaceRecord
): Promise<MirrorBotWorkspaceRecord> {
  const current = await getWorkspaceByUid(uid, { bypassCache: true });
  const rawNext: MirrorBotWorkspaceRecord = {
    ...updater(current),
    uid,
    updatedAt: new Date().toISOString(),
  };

  // CRITICAL: Never let a profile/knowledge save wipe out multi-connection arrays!
  const authoritativeConnections =
    uid !== 'owner_fallback' && isFirebaseAdminConfigured()
      ? await listConnectionsForUid(uid)
      : [...(current.facebookPages || []), ...(current.whatsappAccounts || [])];

  const next =
    authoritativeConnections.length > 0
      ? applyConnectionsToWorkspaceSummary(rawNext, authoritativeConnections)
      : rawNext;

  workspacesByUid.set(uid, { record: next, cachedAt: Date.now() });

  if (isFirebaseAdminConfigured()) {
    try {
      const store = createFirebaseAdminStore();
      const persisted = stripUndefinedDeep({
        ...next,
        // Channel connections are persisted in mirrorbot_channel_connections; keep workspace doc lean
        facebookPages: undefined,
        whatsappAccounts: undefined,
        facebookPage: {
          ...next.facebookPage,
          pageAccessToken: encryptSecretToken(next.facebookPage.pageAccessToken) || '',
        },
        whatsapp: {
          ...next.whatsapp,
          accessToken: encryptSecretToken(next.whatsapp.accessToken) || '',
        },
      });
      await store.setDoc(SECRETS_COLLECTION, uid, persisted);
      await syncWorkspaceSummaryToVaultDoc(uid, next);
    } catch (err: any) {
      console.error('[metaStore] Failed to persist workspace to Firestore:', err?.message || err);
    }
  }

  return next;
}

export async function appendAutoLearnedKnowledge(
  uid: string,
  candidate: {
    title: string;
    category?: string;
    content: string;
  }
): Promise<{ saved: MirrorBotKnowledgeItem | null; items: MirrorBotKnowledgeItem[] }> {
  const cleanTitle = String(candidate.title || '').trim().slice(0, 120);
  const cleanContent = String(candidate.content || '').trim().slice(0, 500);
  if (!cleanTitle || !cleanContent) {
    const curr = await getWorkspaceByUid(uid);
    return { saved: null, items: curr.knowledgeItems };
  }

  const rawCat = String(candidate.category || 'faq')
    .trim()
    .toLowerCase() as MirrorBotKnowledgeCategory;
  const newItem: MirrorBotKnowledgeItem = {
    id: `kb_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    title: cleanTitle,
    category: VALID_KNOWLEDGE_CATEGORIES.has(rawCat) ? rawCat : 'faq',
    content: cleanContent,
    source: 'auto_learned',
    createdAt: new Date().toISOString(),
  };

  let savedItem: MirrorBotKnowledgeItem | null = null;
  const updated = await saveWorkspaceByUid(uid, (curr) => {
    const { merged, added } = mergeKnowledgeItems(curr.knowledgeItems, [newItem]);
    savedItem = added[0] || null;
    return {
      ...curr,
      knowledgeItems: merged,
    };
  });

  return { saved: savedItem, items: updated.knowledgeItems };
}

export async function syncOwnerFallbackWorkspace(data: {
  businessName?: string;
  botName?: string;
  workPoints?: string[];
  knowledgeText?: string;
  knowledgeItems?: MirrorBotKnowledgeItem[];
  autoLearnKnowledge?: boolean;
  websiteUrl?: string;
  websiteKnowledgeText?: string;
  websiteImportedAt?: string;
  websitePagesCrawled?: number;
  businessIdentity?: Partial<MirrorBotBusinessIdentity>;
  aiPersonality?: Partial<MirrorBotAiPersonality>;
}): Promise<void> {
  await saveWorkspaceByUid('owner_fallback', (curr) => ({
    ...curr,
    businessName: data.businessName ? data.businessName.slice(0, 100) : curr.businessName,
    botName: data.botName ? data.botName.slice(0, 50) : curr.botName,
    workPoints: Array.isArray(data.workPoints) ? data.workPoints.slice(0, 15) : curr.workPoints,
    knowledgeText:
      typeof data.knowledgeText === 'string'
        ? data.knowledgeText.slice(0, 8000)
        : curr.knowledgeText,
    knowledgeItems: Array.isArray(data.knowledgeItems)
      ? sanitizeKnowledgeItems(data.knowledgeItems)
      : curr.knowledgeItems,
    autoLearnKnowledge:
      typeof data.autoLearnKnowledge === 'boolean'
        ? data.autoLearnKnowledge
        : curr.autoLearnKnowledge,
    websiteUrl:
      typeof data.websiteUrl === 'string' ? data.websiteUrl.trim().slice(0, 300) : curr.websiteUrl,
    websiteKnowledgeText:
      typeof data.websiteKnowledgeText === 'string'
        ? data.websiteKnowledgeText.slice(0, 10000)
        : curr.websiteKnowledgeText,
    websiteImportedAt:
      typeof data.websiteImportedAt === 'string'
        ? data.websiteImportedAt.slice(0, 64)
        : curr.websiteImportedAt,
    websitePagesCrawled:
      typeof data.websitePagesCrawled === 'number' && Number.isFinite(data.websitePagesCrawled)
        ? Math.max(0, Math.min(20, Math.round(data.websitePagesCrawled)))
        : curr.websitePagesCrawled,
    businessIdentity: data.businessIdentity
      ? sanitizeBusinessIdentity(data.businessIdentity, curr.businessIdentity)
      : curr.businessIdentity,
    aiPersonality: data.aiPersonality
      ? sanitizeAiPersonality(data.aiPersonality, curr.aiPersonality)
      : curr.aiPersonality,
  }));
}

export async function getOwnerFallbackWorkspace(): Promise<MirrorBotWorkspaceRecord | null> {
  const rec = await getWorkspaceByUid('owner_fallback');
  const hasCustomBotName = Boolean(
    (rec.businessIdentity?.botName &&
      rec.businessIdentity.botName.trim() !== '' &&
      rec.businessIdentity.botName.trim() !== 'AI Assistant') ||
      (rec.botName && rec.botName.trim() !== '' && rec.botName.trim() !== 'AI Assistant')
  );
  const hasCustomData =
    hasCustomBotName ||
    Boolean(rec.knowledgeText.trim()) ||
    Boolean(rec.websiteKnowledgeText.trim()) ||
    rec.knowledgeItems.length > 0 ||
    rec.workPoints.length > 0 ||
    (rec.businessName && rec.businessName !== 'My Business');
  return hasCustomData ? rec : null;
}

function toSafeFacebookPageConnection(conn: MirrorBotChannelConnection): SafeFacebookPageConnection {
  const sub = conn.webhookSubscription;
  const fields = Array.isArray(sub?.fields) ? sub.fields : [];
  const webhookSubscribed = Boolean(sub?.subscribed);
  const messagesSubscribed =
    typeof sub?.messagesSubscribed === 'boolean'
      ? sub.messagesSubscribed
      : fields.includes('messages') || webhookSubscribed;
  const feedSubscribed =
    typeof sub?.feedSubscribed === 'boolean' ? sub.feedSubscribed : fields.includes('feed');

  return {
    connectionId: conn.connectionId,
    pageId: conn.externalId,
    pageName: conn.displayName,
    pageCategory: conn.category || '',
    status: conn.status,
    connected: conn.status !== 'disconnected',
    messengerEnabled: conn.messengerEnabled !== false,
    commentsEnabled: conn.commentsEnabled !== false,
    webhookSubscribed,
    messagesSubscribed,
    feedSubscribed,
    subscribedFields: fields,
    createdAt: conn.createdAt || conn.connectedAt,
    connectedAt: conn.connectedAt,
    updatedAt: conn.updatedAt || conn.connectedAt,
    tokenExpiresAt: conn.tokenExpiresAt,
    tokenValid: conn.tokenValid,
    tokenVerifiedAt: conn.tokenVerifiedAt,
    tokenErrorCode: conn.tokenErrorCode,
    tokenErrorSubcode: conn.tokenErrorSubcode,
    grantedScopes: conn.grantedScopes,
    lastReplyStatus: conn.lastReplyStatus || 'none',
    lastReplySuccessAt: conn.lastReplySuccessAt,
    lastReplyFailureAt: conn.lastReplyFailureAt,
    lastReplyError: conn.lastReplyError || undefined,
    lastError: conn.lastError || sub?.errorMessage || undefined,
    feedErrorMessage: sub?.feedErrorMessage || undefined,
  };
}

function toSafeWhatsAppConnection(conn: MirrorBotChannelConnection): SafeWhatsAppConnection {
  const sub = conn.webhookSubscription;
  return {
    connectionId: conn.connectionId,
    wabaId: conn.wabaId || '',
    wabaName: conn.displayName,
    phoneNumberId: conn.externalId,
    displayPhone: conn.displayPhone || conn.externalId,
    verifiedName: conn.displayName || conn.displayPhone || 'WhatsApp Business',
    status: conn.status,
    connected: conn.status !== 'disconnected',
    webhookSubscribed: Boolean(sub?.subscribed),
    createdAt: conn.createdAt || conn.connectedAt,
    connectedAt: conn.connectedAt,
    updatedAt: conn.updatedAt || conn.connectedAt,
    tokenExpiresAt: conn.tokenExpiresAt,
    lastError: conn.lastError || sub?.errorMessage || undefined,
  };
}

export function toSafeWorkspace(record: MirrorBotWorkspaceRecord): SafeMirrorBotWorkspace {
  const safeFacebookPages = (record.facebookPages || [])
    .filter((c) => c.status !== 'disconnected')
    .map(toSafeFacebookPageConnection);
  const safeWhatsAppAccounts = (record.whatsappAccounts || [])
    .filter((c) => c.status !== 'disconnected')
    .map(toSafeWhatsAppConnection);

  return {
    uid: record.uid,
    activatedInVault: record.activatedInVault,
    businessName: record.businessName,
    workPoints: record.workPoints,
    botName: record.botName,
    autoReplyEnabled: record.autoReplyEnabled,
    knowledgeText: record.knowledgeText || '',
    knowledgeItems: sanitizeKnowledgeItems(record.knowledgeItems),
    autoLearnKnowledge: record.autoLearnKnowledge !== false,
    websiteUrl: record.websiteUrl || '',
    websiteKnowledgeText: record.websiteKnowledgeText || '',
    websiteImportedAt: record.websiteImportedAt || '',
    websitePagesCrawled: record.websitePagesCrawled || 0,
    businessIdentity: sanitizeBusinessIdentity(record.businessIdentity, {
      businessName: record.businessName,
      websiteUrl: record.websiteUrl,
      businessCategory: record.facebookPage.pageCategory,
      contactInformation: record.whatsapp.displayPhone,
      botName: record.botName,
    }),
    aiPersonality: sanitizeAiPersonality(record.aiPersonality),
    updatedAt: record.updatedAt,
    facebookPages: safeFacebookPages,
    whatsappAccounts: safeWhatsAppAccounts,
    facebookPage: {
      connected: safeFacebookPages.length > 0 || record.facebookPage.connected,
      pageId: safeFacebookPages[0]?.pageId || record.facebookPage.pageId,
      pageName: safeFacebookPages[0]?.pageName || record.facebookPage.pageName,
      pageCategory: safeFacebookPages[0]?.pageCategory || record.facebookPage.pageCategory,
      connectedAt: safeFacebookPages[0]?.connectedAt || record.facebookPage.connectedAt,
      webhookSubscribed:
        safeFacebookPages[0]?.webhookSubscribed ?? record.facebookPage.webhookSubscribed,
    },
    messenger: {
      connected:
        safeFacebookPages.some(
          (p) => p.messengerEnabled && p.status !== 'token_error' && p.messagesSubscribed
        ) || record.messenger.connected,
      pageId: safeFacebookPages[0]?.pageId || record.messenger.pageId,
      pageName: safeFacebookPages[0]?.pageName || record.messenger.pageName,
      connectedAt: safeFacebookPages[0]?.connectedAt || record.messenger.connectedAt,
      webhookSubscribed:
        safeFacebookPages[0]?.messagesSubscribed ?? record.messenger.webhookSubscribed,
    },
    whatsapp: {
      connected: safeWhatsAppAccounts.length > 0 || record.whatsapp.connected,
      wabaId: safeWhatsAppAccounts[0]?.wabaId || record.whatsapp.wabaId,
      phoneNumberId: safeWhatsAppAccounts[0]?.phoneNumberId || record.whatsapp.phoneNumberId,
      displayPhone: safeWhatsAppAccounts[0]?.displayPhone || record.whatsapp.displayPhone,
      verifiedName: safeWhatsAppAccounts[0]?.verifiedName || record.whatsapp.verifiedName,
      connectedAt: safeWhatsAppAccounts[0]?.connectedAt || record.whatsapp.connectedAt,
    },
  };
}

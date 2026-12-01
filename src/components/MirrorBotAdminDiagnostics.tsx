import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { auth } from '../utils/firebase';
import { useLanguage } from '../utils/i18n';

interface DiagnosticEvent {
  id: string;
  timestamp: string;
  stage: string;
  channel: string;
  tenantUid?: string;
  connectionId?: string;
  externalId?: string;
  eventId?: string;
  pageId?: string;
  commentId?: string;
  httpStatus?: number;
  success: boolean;
  durationMs?: number;
  detail?: string;
  errorCode?: string;
  errorSubcode?: string;
  fbtraceId?: string;
}

interface PageInspectionItem {
  connectionId: string;
  tenantUid?: string;
  businessName?: string | null;
  autoReplyEnabled?: boolean;
  messengerEnabled?: boolean;
  commentsEnabled?: boolean;
  routeValid?: boolean;
  routeReason?: string | null;
  lastReplyStatus?: 'sent' | 'failed' | 'none';
  lastReplySuccessAt?: string | null;
  lastReplyFailureAt?: string | null;
  lastReplyError?: string | null;
  pageId: string | null;
  pageName: string | null;
  status: string;
  tokenValid: boolean;
  pageIdMatches?: boolean;
  tokenType: string | null;
  expiresAt: string | null;
  scopes: string[];
  hasPagesMessaging: boolean;
  hasPagesManageMetadata: boolean;
  hasPagesReadEngagement?: boolean;
  hasPagesManageEngagement?: boolean;
  appSubscribed: boolean;
  messagesSubscribed: boolean;
  postbacksSubscribed: boolean;
  feedSubscribed: boolean;
  error: { code?: number | string; subcode?: number | string; message?: string; fbtraceId?: string } | null;
  subscriptionError?: { code?: number | string; subcode?: number | string; message?: string; fbtraceId?: string } | null;
}

interface WhatsAppInspectionItem {
  connectionId: string;
  phoneNumberId: string;
  wabaId: string | null;
  displayPhone: string | null;
  verifiedName: string | null;
  status: string;
  tokenValid: boolean;
  wabaSubscribed: boolean;
  error: { code?: number; subcode?: number; message?: string; fbtraceId?: string } | null;
}

interface DiagnosticsPayload {
  checkedAt: string;
  envStatus: Record<string, boolean | string>;
  pageTokenCheck: {
    status: string;
    source: string;
    pageId: string | null;
    pageName: string | null;
    tokenValid: boolean;
    tokenType: string | null;
    expiresAt: string | null;
    scopes: string[];
    hasPagesMessaging: boolean;
    hasPagesManageMetadata: boolean;
    hasPagesReadEngagement?: boolean;
    hasPagesManageEngagement?: boolean;
    error: { code?: number; subcode?: number; message?: string; fbtraceId?: string } | null;
  };
  subscriptionCheck: {
    status: string;
    pageId: string | null;
    appSubscribed: boolean;
    messagesSubscribed: boolean;
    postbacksSubscribed: boolean;
    feedSubscribed: boolean;
    subscribedApps: Array<{ id: string; name: string; subscribedFields: string[] }>;
    error: { code?: number; subcode?: number; message?: string; fbtraceId?: string } | null;
  };
  appWebhookCheck?: {
    status: string;
    callbackUrl: string | null;
    active: boolean;
    fields: string[];
    hasMessagesField: boolean;
    hasFeedField?: boolean;
    whatsappCallbackUrl?: string | null;
    whatsappActive?: boolean;
    whatsappFields?: string[];
    hasWhatsAppMessagesField?: boolean;
    error: { code?: number; message?: string } | null;
  };
  connectedPages?: PageInspectionItem[];
  connectedWhatsApp?: WhatsAppInspectionItem[];
  geminiCheck: {
    status: string;
    model: string;
    liveChecked: boolean;
    latencyMs: number | null;
    sampleReplyPreview?: string | null;
    error: string | null;
  };
  externalUserRequirementNote: string;
  diagnosticEvents: DiagnosticEvent[];
}

interface MirrorBotAdminDiagnosticsProps {
  defaultExpanded?: boolean;
  callbackUrl?: string;
  webhookUrl?: string;
  metaOAuthConfigured?: boolean | null;
}

export const MirrorBotAdminDiagnostics: React.FC<MirrorBotAdminDiagnosticsProps> = ({
  defaultExpanded = false,
  callbackUrl,
  webhookUrl,
  metaOAuthConfigured,
}) => {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [loading, setLoading] = useState(false);
  const [resubscribingId, setResubscribingId] = useState<string | null>(null);
  const [testingPipeline, setTestingPipeline] = useState(false);
  const [data, setData] = useState<DiagnosticsPayload | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (val: string, key: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const runDiagnostics = useCallback(async (checkGemini = true) => {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/mirrorbot/meta-diagnostics${checkGemini ? '?checkGemini=1' : ''}`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
        }
      );
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setData(json as DiagnosticsPayload);
      } else {
        setNotice({ type: 'err', text: json?.error || 'Could not load diagnostics.' });
      }
    } catch {
      setNotice({ type: 'err', text: 'Network error while fetching diagnostics.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (defaultExpanded && !data && !loading) {
      void runDiagnostics(false);
    }
  }, [defaultExpanded, data, loading, runDiagnostics]);

  const handleToggleOpen = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !data && !loading) {
      void runDiagnostics(false);
    }
  };

  const handleResubscribePage = async (connectionId: string, pageId: string | null) => {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken || !connectionId) return;
    setResubscribingId(connectionId);
    setNotice(null);
    try {
      const res = await fetch('/api/mirrorbot/meta-diagnostics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'resubscribe_page',
          connectionId,
          ...(pageId ? { pageId } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        const fieldsText = Array.isArray(json.fields) ? json.fields.join(', ') : 'messages';
        setNotice({
          type: json.feedErrorMessage ? 'err' : 'ok',
          text: json.feedErrorMessage
            ? `Page subscribed (${fieldsText}), but feed/comments failed: ${json.feedErrorMessage}`
            : `Page webhook re-subscribed (${fieldsText}).`,
        });
        await runDiagnostics(false);
      } else {
        setNotice({
          type: 'err',
          text: json?.errorMessage || json?.error || 'Page re-subscribe failed.',
        });
      }
    } catch {
      setNotice({ type: 'err', text: 'Network error during Page webhook re-subscription.' });
    } finally {
      setResubscribingId(null);
    }
  };

  const handleResubscribeWaba = async (connectionId: string, wabaId?: string | null) => {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken) return;
    setResubscribingId(connectionId);
    setNotice(null);
    try {
      const res = await fetch('/api/mirrorbot/meta-diagnostics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'resubscribe_waba',
          connectionId,
          ...(wabaId ? { wabaId } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setNotice({
          type: 'ok',
          text: `WhatsApp WABA ${json.wabaId || ''} webhook re-subscribed.`,
        });
        await runDiagnostics(false);
      } else {
        setNotice({
          type: 'err',
          text: json?.errorMessage || json?.error || 'WABA re-subscribe failed.',
        });
      }
    } catch {
      setNotice({ type: 'err', text: 'Network error during WABA webhook re-subscription.' });
    } finally {
      setResubscribingId(null);
    }
  };

  const handlePipelineTest = async () => {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    if (!idToken) return;
    setTestingPipeline(true);
    setNotice(null);
    try {
      const res = await fetch('/api/mirrorbot/meta-diagnostics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'test_pipeline',
          message: 'হ্যালো, MirrorBook-এর সার্ভিস সম্পর্কে জানতে চাই।',
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setNotice({
          type: 'ok',
          text: `AI pipeline passed in ${json.latencyMs || 0}ms (${json.modelUsed || 'Gemini'}): "${String(json.replies?.[0] || '').slice(0, 120)}"`,
        });
        await runDiagnostics(false);
      } else {
        setNotice({ type: 'err', text: json?.error || 'AI pipeline test failed.' });
      }
    } catch {
      setNotice({ type: 'err', text: 'Network error running AI pipeline test.' });
    } finally {
      setTestingPipeline(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'PASS') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-2 py-0.5 text-[11px] font-bold text-[#4ADE80]">
          <CheckCircle2 size={12} />
          PASS
        </span>
      );
    }
    if (status === 'CONFIGURED' || status === 'SKIPPED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[11px] font-bold text-amber-300">
          <AlertTriangle size={12} />
          {status}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[11px] font-bold text-red-400">
        <XCircle size={12} />
        FAIL
      </span>
    );
  };

  return (
    <section className="rounded-2xl border border-[#B7F34A]/20 bg-[#121614] overflow-hidden">
      <button
        type="button"
        onClick={handleToggleOpen}
        className="w-full flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#B7F34A]/30 bg-[#B7F34A]/10 text-[#B7F34A]">
            <Activity size={16} />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#F5F7F2]">
                {t('Admin Multi-Tenant Meta Diagnostics', 'অ্যাডমিন মাল্টি-টেন্যান্ট Meta ডায়াগনস্টিকস')}
              </h3>
              <span className="inline-flex items-center gap-1 rounded border border-[#B7F34A]/30 bg-[#B7F34A]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#B7F34A]">
                <ShieldCheck size={10} />
                Admin Only
              </span>
            </div>
            <p className="text-xs text-[#A1AAA2]">
              {t(
                'Inspect live Meta Page & WhatsApp tokens, feed/Messenger/WABA subscriptions, Gemini AI, and 11-stage trace logs.',
                'লাইভ Meta পেজ ও হোয়াটসঅ্যাপ টোকেন, feed/Messenger/WABA সাবস্ক্রিপশন এবং ১১-ধাপের ট্রেস লগ দেখুন।'
              )}
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-[#B7F34A]">
          {expanded ? t('Hide', 'লুকান') : t('Open Diagnostics', 'ডায়াগনস্টিকস খুলুন')}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-white/[0.08] px-5 py-5 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => runDiagnostics(true)}
              disabled={loading}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#B7F34A] px-3.5 py-2 text-xs font-bold text-[#0B0D0C] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              <span>{t('Run Full Live Check', 'ফুল লাইভ চেক চালান')}</span>
            </button>

            <button
              type="button"
              onClick={handlePipelineTest}
              disabled={testingPipeline}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-white/[0.14] bg-[#0B0D0C] px-3.5 py-2 text-xs font-semibold text-[#F5F7F2] hover:border-[#B7F34A]/50 disabled:opacity-50 cursor-pointer"
            >
              {testingPipeline ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              <span>{t('Test Bangla AI Pipeline', 'বাংলা AI পাইপলাইন টেস্ট')}</span>
            </button>
          </div>

          {(callbackUrl || webhookUrl) && (
            <div className="rounded-lg border border-white/[0.08] bg-[#0B0D0C] divide-y divide-white/[0.06] text-xs">
              {typeof metaOAuthConfigured === 'boolean' && (
                <div className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] text-[#9AA49C]">
                  <span>Meta OAuth App Config</span>
                  <span className={metaOAuthConfigured ? 'text-[#4ADE80] font-semibold' : 'text-amber-300 font-semibold'}>
                    {metaOAuthConfigured ? 'Configured' : 'Missing Env Vars'}
                  </span>
                </div>
              )}
              {callbackUrl && (
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] text-[#7E8880]">Valid OAuth Redirect URI</span>
                    <span className="font-mono text-[11px] text-[#E4EAE5] break-all">{callbackUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(callbackUrl, 'callback')}
                    className="inline-flex items-center gap-1 text-[11px] text-[#B7F34A] hover:underline shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'callback' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'callback' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
              {webhookUrl && (
                <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block text-[10px] text-[#7E8880]">Webhook Callback URL (Page + WhatsApp)</span>
                    <span className="font-mono text-[11px] text-[#E4EAE5] break-all">{webhookUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(webhookUrl, 'webhook')}
                    className="inline-flex items-center gap-1 text-[11px] text-[#B7F34A] hover:underline shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'webhook' ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedKey === 'webhook' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {notice && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                notice.type === 'ok'
                  ? 'border-[#4ADE80]/30 bg-[#4ADE80]/10 text-[#C6F6D5]'
                  : 'border-red-500/35 bg-red-500/10 text-red-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F5F7F2]">Primary Page Token</span>
                    {renderStatusBadge(data.pageTokenCheck.status)}
                  </div>
                  <div className="text-[11px] text-[#A1AAA2] space-y-1">
                    <p>Source: {data.pageTokenCheck.source}</p>
                    <p>Page ID: {data.pageTokenCheck.pageId || 'Not set'}</p>
                    {data.pageTokenCheck.pageName && <p>Page: {data.pageTokenCheck.pageName}</p>}
                    <p>pages_messaging: {data.pageTokenCheck.hasPagesMessaging ? 'Granted' : 'Missing'}</p>
                    <p>
                      pages_manage_engagement:{' '}
                      {data.pageTokenCheck.hasPagesManageEngagement ? 'Granted' : 'Optional/Off'}
                    </p>
                    {data.pageTokenCheck.error?.message && (
                      <p className="text-red-300 break-words">
                        Error {data.pageTokenCheck.error.code ? `#${data.pageTokenCheck.error.code}` : ''}:{' '}
                        {data.pageTokenCheck.error.message}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F5F7F2]">Page Webhook</span>
                    {renderStatusBadge(data.subscriptionCheck.status)}
                  </div>
                  <div className="text-[11px] text-[#A1AAA2] space-y-1">
                    <p>App Subscribed: {data.subscriptionCheck.appSubscribed ? 'Yes' : 'No'}</p>
                    <p>messages: {data.subscriptionCheck.messagesSubscribed ? 'Active' : 'Missing'}</p>
                    <p>postbacks: {data.subscriptionCheck.postbacksSubscribed ? 'Active' : 'Missing'}</p>
                    <p>feed (comments): {data.subscriptionCheck.feedSubscribed ? 'Active' : 'Missing'}</p>
                    {data.subscriptionCheck.error?.message && (
                      <p className="text-red-300 break-words">{data.subscriptionCheck.error.message}</p>
                    )}
                  </div>
                </div>

                {data.appWebhookCheck && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#F5F7F2]">App Webhooks</span>
                      {renderStatusBadge(data.appWebhookCheck.status)}
                    </div>
                    <div className="text-[11px] text-[#A1AAA2] space-y-1">
                      <p>
                        Page: {data.appWebhookCheck.active ? 'Active' : 'Off'} (
                        {data.appWebhookCheck.fields.length > 0
                          ? data.appWebhookCheck.fields.join(', ')
                          : 'none'}
                        )
                      </p>
                      <p>
                        WhatsApp: {data.appWebhookCheck.whatsappActive ? 'Active' : 'Off'} (
                        {data.appWebhookCheck.whatsappFields &&
                        data.appWebhookCheck.whatsappFields.length > 0
                          ? data.appWebhookCheck.whatsappFields.join(', ')
                          : 'none'}
                        )
                      </p>
                      <p className="break-all">URL: {data.appWebhookCheck.callbackUrl || 'Not set'}</p>
                      {data.appWebhookCheck.error?.message && (
                        <p className="text-red-300 break-words">{data.appWebhookCheck.error.message}</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F5F7F2]">Gemini AI & Firestore</span>
                    {renderStatusBadge(data.geminiCheck.status)}
                  </div>
                  <div className="text-[11px] text-[#A1AAA2] space-y-1">
                    <p>Model: {data.geminiCheck.model}</p>
                    <p>Graph API: {String(data.envStatus.GRAPH_API_VERSION || 'v21.0')}</p>
                    <p>
                      Firebase Admin: {data.envStatus.FIREBASE_SERVICE_ACCOUNT_KEY ? 'Configured' : 'Missing'}
                    </p>
                    {data.geminiCheck.latencyMs !== null && (
                      <p>Latency: {data.geminiCheck.latencyMs}ms</p>
                    )}
                    {data.geminiCheck.error && (
                      <p className="text-red-300 break-words">{data.geminiCheck.error}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Per-Connection Inspections (Multi-Page + Multi-WhatsApp) */}
              {((data.connectedPages && data.connectedPages.length > 0) ||
                (data.connectedWhatsApp && data.connectedWhatsApp.length > 0)) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {data.connectedPages && data.connectedPages.length > 0 && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2.5">
                      <h4 className="text-xs font-bold text-[#F5F7F2]">
                        Connected Facebook Pages ({data.connectedPages.length})
                      </h4>
                      <div className="divide-y divide-white/[0.06]">
                        {data.connectedPages.map((p) => {
                          const isOwnPage =
                            !p.tenantUid || p.tenantUid === auth.currentUser?.uid;
                          return (
                            <div
                              key={p.connectionId}
                              className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2 text-[11px]"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-semibold text-[#F5F7F2] truncate">
                                    {p.pageName || p.pageId}
                                  </p>
                                  {renderStatusBadge(p.status)}
                                  {p.businessName && (
                                    <span className="text-[10px] text-[#9AA49C]">
                                      ({p.businessName})
                                    </span>
                                  )}
                                </div>
                                <p className="text-[#9AA49C] font-mono">
                                  ID:{p.pageId} · route:{p.routeValid ? 'OK' : p.routeReason || 'ERR'} · token:{p.tokenValid ? 'OK' : 'ERR'} · msg:{p.messagesSubscribed ? 'OK' : 'NO'} · feed:{p.feedSubscribed ? 'OK' : 'NO'}
                                </p>
                                <p className="text-[#7E8880] font-mono text-[10px]">
                                  {p.tenantUid ? `uid:${p.tenantUid.slice(0, 12)} · ` : ''}
                                  autoReply:{p.autoReplyEnabled === false ? 'OFF' : 'ON'} · lastReply:
                                  {p.lastReplyStatus || 'none'}
                                  {p.lastReplySuccessAt
                                    ? ` (${new Date(p.lastReplySuccessAt).toLocaleTimeString()})`
                                    : p.lastReplyFailureAt
                                      ? ` (fail ${new Date(p.lastReplyFailureAt).toLocaleTimeString()})`
                                      : ''}
                                </p>
                                {(p.error?.message || p.subscriptionError?.message || p.lastReplyError) && (
                                  <p className="text-red-300 break-words">
                                    {p.error?.message || p.subscriptionError?.message || p.lastReplyError}
                                  </p>
                                )}
                              </div>
                              {isOwnPage && (
                                <button
                                  type="button"
                                  onClick={() => void handleResubscribePage(p.connectionId, p.pageId)}
                                  disabled={resubscribingId !== null}
                                  className="shrink-0 rounded border border-white/[0.12] px-2 py-1 text-[10px] font-semibold text-[#B7F34A] hover:border-[#B7F34A]/50 cursor-pointer disabled:opacity-50"
                                >
                                  {resubscribingId === p.connectionId ? '...' : 'Re-sub'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {data.connectedWhatsApp && data.connectedWhatsApp.length > 0 && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-2.5">
                      <h4 className="text-xs font-bold text-[#F5F7F2]">
                        Connected WhatsApp Numbers ({data.connectedWhatsApp.length})
                      </h4>
                      <div className="divide-y divide-white/[0.06]">
                        {data.connectedWhatsApp.map((w) => (
                          <div key={w.connectionId} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-2 text-[11px]">
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-semibold text-[#F5F7F2] truncate">
                                {w.verifiedName || w.displayPhone || w.phoneNumberId}
                              </p>
                              <p className="text-[#9AA49C] font-mono">
                                ID: {w.phoneNumberId} · token:{w.tokenValid ? 'OK' : 'ERR'} · waba:{w.wabaSubscribed ? 'OK' : 'NO'}
                              </p>
                              {w.error?.message && (
                                <p className="text-red-300 break-words">{w.error.message}</p>
                              )}
                            </div>
                            {w.wabaId && (
                              <button
                                type="button"
                                onClick={() => void handleResubscribeWaba(w.connectionId, w.wabaId)}
                                disabled={resubscribingId !== null}
                                className="shrink-0 rounded border border-white/[0.12] px-2 py-1 text-[10px] font-semibold text-[#4ADE80] hover:border-[#4ADE80]/50 cursor-pointer disabled:opacity-50"
                              >
                                {resubscribingId === w.connectionId ? '...' : 'Re-sub WABA'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.06] px-3.5 py-2.5 text-[11px] text-amber-200 leading-relaxed">
                <strong>Multi-Tenant Production Requirement:</strong> {data.externalUserRequirementNote}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#F5F7F2]">
                  Recent 12-Stage Multi-Tenant Trace Logs ({data.diagnosticEvents.length})
                </h4>
                {data.diagnosticEvents.length === 0 ? (
                  <p className="text-xs text-[#707A72]">
                    No webhook trace events recorded yet.
                  </p>
                ) : (
                  <div className="max-h-80 overflow-y-auto space-y-1.5 pr-1">
                    {data.diagnosticEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-lg border border-white/[0.07] bg-[#0B0D0C] px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono font-bold ${
                                ev.success ? 'text-[#B7F34A]' : 'text-red-400'
                              }`}
                            >
                              {ev.stage}
                            </span>
                            <span className="text-[#9AA49C] font-mono">{ev.channel}</span>
                            {ev.tenantUid && (
                              <span className="text-[#707A72] font-mono">
                                uid:{ev.tenantUid.slice(0, 10)}
                              </span>
                            )}
                            {(ev.pageId || ev.externalId) && (
                              <span className="text-[#707A72] font-mono">
                                id:{ev.pageId || ev.externalId}
                              </span>
                            )}
                            {ev.commentId && (
                              <span className="text-[#707A72] font-mono">
                                comment:{ev.commentId.slice(0, 14)}
                              </span>
                            )}
                            {typeof ev.httpStatus === 'number' && ev.httpStatus > 0 && (
                              <span className="text-[#707A72] font-mono">HTTP {ev.httpStatus}</span>
                            )}
                            {typeof ev.durationMs === 'number' && (
                              <span className="text-[#707A72]">{ev.durationMs}ms</span>
                            )}
                            {ev.errorCode && (
                              <span className="text-red-300 font-mono">
                                code:{ev.errorCode}
                                {ev.errorSubcode ? `/${ev.errorSubcode}` : ''}
                              </span>
                            )}
                            {ev.fbtraceId && (
                              <span className="text-[#707A72] font-mono">
                                trace:{ev.fbtraceId.slice(0, 12)}
                              </span>
                            )}
                          </div>
                          {ev.detail && <p className="text-[#A1AAA2] break-words">{ev.detail}</p>}
                        </div>
                        <span className="text-[10px] text-[#707A72] shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
};

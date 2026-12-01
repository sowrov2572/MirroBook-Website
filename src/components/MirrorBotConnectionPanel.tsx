import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Facebook,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';

export type MetaChannel = 'facebook' | 'messenger' | 'whatsapp';

export type ConnectionStatusType =
  | 'connected'
  | 'pending'
  | 'webhook_error'
  | 'token_error'
  | 'subscription_failed'
  | 'error'
  | 'disconnected';

export interface PageConnectionTestResult {
  success: boolean;
  connectionId: string;
  pageId: string;
  pageName: string;
  checkedAt: string;
  checks: {
    oauthConnected: boolean;
    routeValid: boolean;
    routeReason: string;
    tokenValid: boolean;
    pageIdMatches: boolean;
    debugTokenChecked: boolean;
    grantedScopes: string[];
    missingRequiredScopes: string[];
    hasPagesShowList: boolean;
    hasPagesManageMetadata: boolean;
    hasPagesMessaging: boolean;
    hasPagesReadEngagement: boolean;
    hasPagesManageEngagement: boolean;
    appSubscribedToPage: boolean;
    messengerWebhookActive: boolean;
    postbacksWebhookActive: boolean;
    feedWebhookActive: boolean;
    subscribedFields: string[];
    messengerToggleOn: boolean;
    commentsToggleOn: boolean;
    aiAutoReplyEnabled: boolean;
    geminiReady: boolean;
    canReceiveAndReply: boolean;
  };
  error?: string;
  errorCode?: string;
  errorSubcode?: string;
  fbtraceId?: string;
}

export interface SafeFacebookPageConnection {
  connectionId: string;
  pageId: string;
  pageName: string;
  pageCategory: string;
  status: ConnectionStatusType;
  connected: boolean;
  messengerEnabled: boolean;
  commentsEnabled: boolean;
  webhookSubscribed: boolean;
  messagesSubscribed: boolean;
  feedSubscribed: boolean;
  subscribedFields: string[];
  createdAt?: string;
  connectedAt: string;
  updatedAt?: string;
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
  feedErrorMessage?: string;
}

export interface SafeWhatsAppConnection {
  connectionId: string;
  wabaId: string;
  wabaName: string;
  phoneNumberId: string;
  displayPhone: string;
  verifiedName: string;
  status: ConnectionStatusType;
  connected: boolean;
  webhookSubscribed: boolean;
  createdAt?: string;
  connectedAt: string;
  updatedAt?: string;
  tokenExpiresAt?: string;
  lastError?: string;
}

export interface PendingSelection {
  sessionId: string;
  channel: MetaChannel;
  pages: Array<{
    id: string;
    name: string;
    category: string;
    alreadyConnectedToOther?: boolean;
    alreadyConnectedToSelf?: boolean;
  }>;
  whatsappNumbers: Array<{
    wabaId: string;
    wabaName: string;
    phoneNumberId: string;
    displayPhone: string;
    verifiedName: string;
    alreadyConnectedToOther?: boolean;
    alreadyConnectedToSelf?: boolean;
  }>;
}

interface MirrorBotConnectionPanelProps {
  fbConnected: boolean;
  fbLabel: string;
  msgConnected: boolean;
  waConnected: boolean;
  waLabel: string;
  facebookPages: SafeFacebookPageConnection[];
  whatsappAccounts: SafeWhatsAppConnection[];
  autoReplyEnabled?: boolean;
  geminiReady?: boolean | null;
  loadingStatus: boolean;
  connectingChannel: MetaChannel | null;
  resubscribingConnectionId: string | null;
  disconnectingConnectionId: string | null;
  testingConnectionId?: string | null;
  pageTestResults?: Record<string, PageConnectionTestResult>;
  togglingChannelKey?: string | null;
  pendingSelection: PendingSelection | null;
  onCancelSelection: () => void;
  onConnectChannel: (channel: MetaChannel) => void;
  onDisconnect: (channel: MetaChannel, connectionId?: string, externalId?: string) => void;
  onResubscribeConnection: (connectionId: string) => void;
  onTestPageConnection?: (connectionId: string) => void;
  onTogglePageChannel?: (
    connectionId: string,
    field: 'messengerEnabled' | 'commentsEnabled',
    enabled: boolean
  ) => void;
  onSelectPage: (pageId: string) => void;
  onSelectPages?: (pageIds: string[]) => void;
  onSelectWhatsApp: (phoneNumberId: string) => void;
  // Optional advanced manual WhatsApp connection (collapsed by default)
  showDirectWaForm: boolean;
  onToggleDirectWaForm: () => void;
  directWaPhoneId: string;
  onChangeDirectWaPhoneId: (val: string) => void;
  directWaToken: string;
  onChangeDirectWaToken: (val: string) => void;
  directWaWabaId: string;
  onChangeDirectWaWabaId: (val: string) => void;
  savingDirectWa: boolean;
  onSubmitDirectWa: (e: React.FormEvent) => void;
  // Owner-admin env sync (only visible to verified admin)
  isOwnerAdmin: boolean;
  envWhatsAppConfigured: boolean;
  envWhatsAppPhoneId: string;
  syncingEnvWa: boolean;
  onConnectWhatsAppEnv: () => void;
}

export const MirrorBotConnectionPanel: React.FC<MirrorBotConnectionPanelProps> = ({
  fbConnected,
  fbLabel,
  msgConnected,
  waConnected,
  waLabel,
  facebookPages,
  whatsappAccounts,
  autoReplyEnabled = true,
  geminiReady = null,
  loadingStatus,
  connectingChannel,
  resubscribingConnectionId,
  disconnectingConnectionId,
  testingConnectionId = null,
  pageTestResults = {},
  togglingChannelKey = null,
  pendingSelection,
  onCancelSelection,
  onConnectChannel,
  onDisconnect,
  onResubscribeConnection,
  onTestPageConnection,
  onTogglePageChannel,
  onSelectPage,
  onSelectPages,
  onSelectWhatsApp,
  showDirectWaForm,
  onToggleDirectWaForm,
  directWaPhoneId,
  onChangeDirectWaPhoneId,
  directWaToken,
  onChangeDirectWaToken,
  directWaWabaId,
  onChangeDirectWaWabaId,
  savingDirectWa,
  onSubmitDirectWa,
  isOwnerAdmin,
  envWhatsAppConfigured,
  envWhatsAppPhoneId,
  syncingEnvWa,
  onConnectWhatsAppEnv,
}) => {
  const { isBn, t } = useLanguage();
  const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);

  const formatShortTime = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(isBn ? 'bn-BD' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  useEffect(() => {
    if (!pendingSelection || pendingSelection.channel === 'whatsapp') {
      setSelectedPageIds([]);
      return;
    }
    const preselected = pendingSelection.pages
      .filter((p) => !p.alreadyConnectedToOther && !p.alreadyConnectedToSelf)
      .map((p) => p.id);
    if (preselected.length > 0) {
      setSelectedPageIds(preselected);
    } else {
      const reconnectable = pendingSelection.pages
        .filter((p) => !p.alreadyConnectedToOther)
        .map((p) => p.id);
      setSelectedPageIds(reconnectable);
    }
  }, [pendingSelection]);

  const fbBusy = connectingChannel === 'facebook' || connectingChannel === 'messenger';
  const waBusy = connectingChannel === 'whatsapp';

  const activePages = facebookPages.filter((p) => p.status !== 'disconnected');
  const activeWhatsApp = whatsappAccounts.filter((w) => w.status !== 'disconnected');
  const hasAnyPage = activePages.length > 0 || fbConnected;
  const hasAnyWhatsApp = activeWhatsApp.length > 0 || waConnected;

  const selectablePages =
    pendingSelection && pendingSelection.channel !== 'whatsapp'
      ? pendingSelection.pages.filter((p) => !p.alreadyConnectedToOther)
      : [];
  const allSelectableSelected =
    selectablePages.length > 0 && selectablePages.every((p) => selectedPageIds.includes(p.id));

  const togglePageSelection = (pageId: string) => {
    setSelectedPageIds((prev) =>
      prev.includes(pageId) ? prev.filter((id) => id !== pageId) : [...prev, pageId]
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelectableSelected) {
      setSelectedPageIds([]);
    } else {
      setSelectedPageIds(selectablePages.map((p) => p.id));
    }
  };

  const handleConfirmSelectedPages = () => {
    if (selectedPageIds.length === 0 || fbBusy) return;
    if (onSelectPages) {
      onSelectPages(selectedPageIds);
    } else if (selectedPageIds.length === 1) {
      onSelectPage(selectedPageIds[0]);
    } else {
      onSelectPage(selectedPageIds[0]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Multi-Account Picker (shown when OAuth returns multiple pages/numbers) */}
      {pendingSelection && (
        <section className="rounded-xl border border-[#B7F34A]/40 bg-[#121614] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-bold text-[#F5F7F2]">
                {pendingSelection.channel === 'whatsapp'
                  ? t('Choose your WhatsApp number', 'আপনার হোয়াটসঅ্যাপ নম্বর নির্বাচন করুন')
                  : t('Select Facebook Pages to Connect', 'কানেক্ট করার জন্য ফেসবুক পেজ নির্বাচন করুন')}
              </h2>
              <p className="text-xs text-[#9AA49C]">
                {pendingSelection.channel === 'whatsapp'
                  ? t(
                      'Select a WhatsApp number to connect with Mirror Bot. You can add more numbers anytime.',
                      'মিরর বটের সাথে যুক্ত করার জন্য হোয়াটসঅ্যাপ নম্বর নির্বাচন করুন। পরে আরও নম্বর যোগ করতে পারবেন।'
                    )
                  : t(
                      'Select one or multiple Facebook Pages. Connecting new Pages keeps all previously connected Pages active.',
                      'এক বা একাধিক ফেসবুক পেজ সিলেক্ট করুন। নতুন পেজ যোগ করলে আগের কানেক্ট করা পেজগুলো সক্রিয় থাকবে।'
                    )}
              </p>
            </div>
            <button
              type="button"
              onClick={onCancelSelection}
              className="text-xs text-[#9AA49C] hover:text-[#F5F7F2] whitespace-nowrap cursor-pointer"
            >
              {t('Cancel', 'বাতিল')}
            </button>
          </div>

          {pendingSelection.channel === 'whatsapp' ? (
            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] overflow-hidden">
              {pendingSelection.whatsappNumbers.map((wa) => {
                const locked = Boolean(wa.alreadyConnectedToOther);
                return (
                  <button
                    key={wa.phoneNumberId}
                    type="button"
                    disabled={locked || waBusy}
                    onClick={() => !locked && onSelectWhatsApp(wa.phoneNumberId)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      locked
                        ? 'opacity-65 cursor-not-allowed'
                        : 'hover:bg-white/[0.03] cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F5F7F2] truncate">
                        {wa.verifiedName}
                      </p>
                      <p className="text-xs text-[#9AA49C] font-mono tabular-nums">
                        {wa.displayPhone}
                      </p>
                      {locked && (
                        <p className="text-[11px] text-red-300 mt-0.5">
                          {t(
                            'Already connected to another account.',
                            'এই নম্বরটি ইতিমধ্যে অন্য অ্যাকাউন্টে কানেক্ট আছে।'
                          )}
                        </p>
                      )}
                    </div>
                    {locked ? (
                      <span className="inline-flex items-center gap-1 text-xs text-red-300 shrink-0">
                        <Lock size={12} />
                        <span>{t('In use', 'ব্যবহৃত')}</span>
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-[#B7F34A] shrink-0">
                        {wa.alreadyConnectedToSelf
                          ? t('Reconnect', 'রিকানেক্ট')
                          : t('Connect', 'কানেক্ট')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              {selectablePages.length > 1 && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#9AA49C]">
                    {t(
                      `${selectedPageIds.length} of ${selectablePages.length} Pages selected`,
                      `${selectablePages.length}টির মধ্যে ${selectedPageIds.length}টি পেজ নির্বাচিত`
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    disabled={fbBusy}
                    className="text-xs font-medium text-[#B7F34A] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {allSelectableSelected
                      ? t('Clear Selection', 'সব বাতিল করুন')
                      : t('Select All Pages', 'সব পেজ সিলেক্ট করুন')}
                  </button>
                </div>
              )}

              <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] overflow-hidden max-h-[340px] overflow-y-auto">
                {pendingSelection.pages.map((page) => {
                  const locked = Boolean(page.alreadyConnectedToOther);
                  const checked = selectedPageIds.includes(page.id);
                  return (
                    <button
                      key={page.id}
                      type="button"
                      disabled={locked || fbBusy}
                      onClick={() => !locked && togglePageSelection(page.id)}
                      className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                        locked
                          ? 'opacity-65 cursor-not-allowed'
                          : checked
                            ? 'bg-[#B7F34A]/[0.06] hover:bg-[#B7F34A]/[0.09] cursor-pointer'
                            : 'hover:bg-white/[0.03] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            locked
                              ? 'border-white/15 bg-white/[0.03]'
                              : checked
                                ? 'border-[#B7F34A] bg-[#B7F34A] text-[#0B0D0C]'
                                : 'border-white/25 bg-[#121614]'
                          }`}
                          aria-hidden="true"
                        >
                          {checked && !locked && <Check size={11} strokeWidth={3} />}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <p className="text-sm font-medium text-[#F5F7F2] truncate">{page.name}</p>
                            <span className="text-[11px] font-mono text-[#7E8880]">ID: {page.id}</span>
                          </div>
                          {page.category && (
                            <p className="text-xs text-[#9AA49C] truncate">{page.category}</p>
                          )}
                          {locked && (
                            <p className="text-[11px] text-red-300 mt-0.5">
                              {t(
                                'Already connected to another Mirror Bot account.',
                                'এই পেজটি ইতিমধ্যে অন্য মিরর বট অ্যাকাউন্টে কানেক্ট আছে।'
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                      {locked ? (
                        <span className="inline-flex items-center gap-1 text-xs text-red-300 shrink-0">
                          <Lock size={12} />
                          <span>{t('In use', 'ব্যবহৃত')}</span>
                        </span>
                      ) : page.alreadyConnectedToSelf ? (
                        <span className="text-[11px] font-medium text-[#B7F34A] shrink-0">
                          {t('Connected (Refresh)', 'কানেক্টেড (রিফ্রেশ)')}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onCancelSelection}
                  disabled={fbBusy}
                  className="min-h-[38px] rounded-lg border border-white/[0.12] px-4 py-2 text-xs font-medium text-[#A1AAA2] hover:text-[#F5F7F2] cursor-pointer disabled:opacity-50"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSelectedPages}
                  disabled={fbBusy || selectedPageIds.length === 0}
                  className="min-h-[38px] inline-flex items-center justify-center gap-2 rounded-lg glossy-btn px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {fbBusy && <Loader2 size={13} className="animate-spin text-black" />}
                  <span>
                    {fbBusy
                      ? t('Connecting Pages...', 'পেজ কানেক্ট হচ্ছে...')
                      : selectedPageIds.length === 1
                        ? t('Connect Selected Page (1)', 'নির্বাচিত পেজ কানেক্ট করুন (১)')
                        : t(
                            `Connect Selected Pages (${selectedPageIds.length})`,
                            `নির্বাচিত পেজ কানেক্ট করুন (${selectedPageIds.length})`
                          )}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Main Clean Channels Container (hairline dividers, multi-Page + multi-WhatsApp ready) */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121614] overflow-hidden">
        <div className="px-4 py-4 sm:px-6 border-b border-white/[0.07]">
          <h2 className="font-display text-base font-bold text-[#F5F7F2]">
            {t('Connected Channels', 'কানেক্টেড চ্যানেল')}
          </h2>
          <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
            {t(
              'Connect one or more Facebook Pages and WhatsApp Business numbers. Each connection stays isolated to your workspace.',
              'এক বা একাধিক ফেসবুক পেজ ও হোয়াটসঅ্যাপ বিজনেস নম্বর কানেক্ট করুন। প্রতিটি কানেকশন আপনার অ্যাকাউন্টে সম্পূর্ণ আলাদা থাকে।'
            )}
          </p>
        </div>

        <div className="divide-y divide-white/[0.07]">
          {/* Section 1: Facebook Pages (Messenger + Comments) */}
          <div className="px-4 py-4 sm:px-6 sm:py-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0D0C] text-[#60A5FA]">
                  <Facebook size={18} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F5F7F2]">
                    {t('Facebook Pages & Messenger', 'ফেসবুক পেজ ও মেসেঞ্জার')}
                  </h3>
                  <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
                    {hasAnyPage
                      ? activePages.length > 0
                        ? t(
                            `${activePages.length} ${activePages.length === 1 ? 'Page' : 'Pages'} connected`,
                            `${activePages.length}টি পেজ কানেক্টেড`
                          )
                        : fbLabel
                      : t(
                          'Auto-replies to Messenger inbox messages and Facebook Page comments.',
                          'মেসেঞ্জার ইনবক্স ও ফেসবুক পেজ কমেন্টে অটোমেটিক রিপ্লাই দেবে।'
                        )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onConnectChannel('facebook')}
                disabled={fbBusy || loadingStatus}
                className={`w-full sm:w-auto inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0 ${
                  hasAnyPage
                    ? 'border border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#B7F34A] hover:bg-[#B7F34A]/15'
                    : 'glossy-btn'
                }`}
              >
                {fbBusy ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>{t('Connecting...', 'কানেক্ট হচ্ছে...')}</span>
                  </>
                ) : hasAnyPage ? (
                  <>
                    <Plus size={13} />
                    <span>{t('Add Facebook Page', 'আরেকটি পেজ যোগ করুন')}</span>
                  </>
                ) : (
                  <>
                    <ExternalLink size={13} />
                    <span>{t('Connect Facebook', 'ফেসবুক কানেক্ট করুন')}</span>
                  </>
                )}
              </button>
            </div>

            {/* Connected Facebook Pages List */}
            {activePages.length > 0 ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0D0C]">
                {activePages.map((page) => {
                  const testResult = pageTestResults[page.connectionId];
                  const isTokenError =
                    page.status === 'token_error' ||
                    page.status === 'error' ||
                    page.tokenValid === false ||
                    (testResult ? !testResult.checks.tokenValid : false);
                  const isWebhookError =
                    page.status === 'webhook_error' ||
                    page.status === 'subscription_failed' ||
                    !page.webhookSubscribed ||
                    !page.messagesSubscribed;
                  const isPending = page.status === 'pending';
                  const aiReady = autoReplyEnabled && geminiReady !== false;
                  const messengerReady =
                    !isTokenError &&
                    !isWebhookError &&
                    page.status === 'connected' &&
                    page.messengerEnabled &&
                    aiReady &&
                    (testResult ? testResult.checks.canReceiveAndReply : true);

                  const needsWebhookRetry =
                    !isTokenError &&
                    (!page.webhookSubscribed || !page.messagesSubscribed || !page.feedSubscribed);
                  const isResub = resubscribingConnectionId === page.connectionId;
                  const isTesting = testingConnectionId === page.connectionId;
                  const isDisconnecting = disconnectingConnectionId === page.connectionId;
                  const togglingMsg = togglingChannelKey === `${page.connectionId}:messengerEnabled`;
                  const togglingComments = togglingChannelKey === `${page.connectionId}:commentsEnabled`;

                  // NEVER show a green "Connected" badge unless OAuth, token, Messenger webhook,
                  // Messenger toggle, and AI processing are all genuinely active!
                  const statusLabel = messengerReady
                    ? t('Ready for Replies', 'রিপ্লাই চালু')
                    : isTokenError
                      ? t('Token Error', 'টোকেন ত্রুটি')
                      : isWebhookError
                        ? t('Webhook Error', 'ওয়েবহুক ত্রুটি')
                        : !page.messengerEnabled || !autoReplyEnabled
                          ? t('Auto-Reply Paused', 'অটো-রিপ্লাই বন্ধ')
                          : geminiReady === false
                            ? t('AI Key Missing', 'AI কী নেই')
                            : isPending
                              ? t('Pending', 'অপেক্ষমান')
                              : t('Action Required', 'চেক করুন');

                  const statusColorClass = messengerReady
                    ? 'text-[#B7F34A]'
                    : isTokenError || geminiReady === false
                      ? 'text-red-400'
                      : 'text-amber-300';

                  const tokenStateText = isTokenError
                    ? t('Invalid / Expired', 'টোকেন ত্রুটি')
                    : page.tokenValid === true
                      ? t('Verified', 'ভেরিফাইড')
                      : t('Unverified (Run Test)', 'আনভেরিফাইড');
                  const tokenStateClass = isTokenError
                    ? 'text-red-400'
                    : page.tokenValid === true
                      ? 'text-[#B7F34A]'
                      : 'text-amber-300';

                  const lastReplyText =
                    page.lastReplyStatus === 'sent' && page.lastReplySuccessAt
                      ? `${t('Sent', 'সফল')} · ${formatShortTime(page.lastReplySuccessAt)}`
                      : page.lastReplyStatus === 'failed' && page.lastReplyFailureAt
                        ? `${t('Failed', 'ব্যর্থ')} · ${formatShortTime(page.lastReplyFailureAt)}`
                        : t('No replies yet', 'এখনো রিপ্লাই হয়নি');
                  const lastReplyClass =
                    page.lastReplyStatus === 'sent'
                      ? 'text-[#B7F34A]'
                      : page.lastReplyStatus === 'failed'
                        ? 'text-red-400'
                        : 'text-[#8F9991]';

                  return (
                    <div
                      key={page.connectionId}
                      className="px-3.5 py-3.5 flex flex-col gap-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="text-sm font-medium text-[#F5F7F2] truncate max-w-[260px]">
                              {page.pageName || page.pageId}
                            </span>
                            <span className="text-[11px] font-mono text-[#7E8880]">
                              ID: {page.pageId}
                            </span>
                            <span className={`text-xs font-semibold ${statusColorClass}`}>
                              · {statusLabel}
                            </span>
                          </div>

                          {(page.lastError || page.feedErrorMessage || page.lastReplyError) && (
                            <p className="text-[11px] text-amber-300/95 flex items-start gap-1.5 leading-relaxed">
                              <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                              <span>
                                {page.lastError || page.lastReplyError || page.feedErrorMessage}
                              </span>
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {onTestPageConnection && (
                            <button
                              type="button"
                              onClick={() => onTestPageConnection(page.connectionId)}
                              disabled={isTesting || isDisconnecting || isResub}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#121614] px-3 py-1.5 text-xs font-medium text-[#E4EAE5] hover:border-[#B7F34A]/50 hover:text-[#B7F34A] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              {isTesting ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <Activity size={12} />
                              )}
                              <span>
                                {isTesting
                                  ? t('Testing...', 'টেস্ট হচ্ছে...')
                                  : t('Test Connection', 'টেস্ট কানেকশন')}
                              </span>
                            </button>
                          )}

                          {isTokenError && (
                            <button
                              type="button"
                              onClick={() => onConnectChannel('facebook')}
                              disabled={fbBusy || isDisconnecting}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/15 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw size={12} />
                              <span>{t('Reconnect', 'রিকানেক্ট')}</span>
                            </button>
                          )}

                          {needsWebhookRetry && (
                            <button
                              type="button"
                              onClick={() => onResubscribeConnection(page.connectionId)}
                              disabled={isResub || isDisconnecting}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/15 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              {isResub ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                <RefreshCw size={12} />
                              )}
                              <span>{t('Retry Webhook', 'ওয়েবহুক রিট্রাই')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onDisconnect('facebook', page.connectionId, page.pageId)
                            }
                            disabled={isDisconnecting || isResub || isTesting}
                            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#121614] px-3 py-1.5 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            {isDisconnecting ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Unlink size={12} />
                            )}
                            <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                          </button>
                        </div>
                      </div>

                      {/* Honest 7-point per-Page status breakdown */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-1.5 rounded-lg border border-white/[0.06] bg-[#121614]/70 px-3 py-2.5 text-[11px]">
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('OAuth Connection', 'OAuth কানেকশন')}</span>
                          <span className="text-[#B7F34A] font-medium">
                            {t('Linked', 'যুক্ত আছে')}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('Token Validation', 'টোকেন ভেরিফিকেশন')}</span>
                          <span className={`${tokenStateClass} font-medium`}>{tokenStateText}</span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('Messenger Webhook', 'মেসেঞ্জার ওয়েবহুক')}</span>
                          <span
                            className={
                              page.messagesSubscribed
                                ? 'text-[#B7F34A] font-medium'
                                : 'text-red-400 font-medium'
                            }
                          >
                            {page.messagesSubscribed
                              ? t('Subscribed', 'সাবস্ক্রাইবড')
                              : t('Not Subscribed', 'সাবস্ক্রাইব নেই')}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('Messenger Toggle', 'মেসেঞ্জার টগল')}</span>
                          <span
                            className={
                              page.messengerEnabled
                                ? 'text-[#B7F34A] font-medium'
                                : 'text-amber-300 font-medium'
                            }
                          >
                            {page.messengerEnabled ? t('Active', 'চালু') : t('Paused', 'বন্ধ')}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('Comment Webhook', 'কমেন্ট ওয়েবহুক')}</span>
                          <span
                            className={
                              page.feedSubscribed
                                ? 'text-[#93C5FD] font-medium'
                                : 'text-amber-300 font-medium'
                            }
                          >
                            {page.feedSubscribed
                              ? t('Subscribed', 'সাবস্ক্রাইবড')
                              : t('Not Subscribed', 'সাবস্ক্রাইব নেই')}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[#7E8880] block">{t('AI Processing', 'AI প্রসেসিং')}</span>
                          <span
                            className={
                              !autoReplyEnabled
                                ? 'text-amber-300 font-medium'
                                : geminiReady === false
                                  ? 'text-red-400 font-medium'
                                  : 'text-[#B7F34A] font-medium'
                            }
                          >
                            {!autoReplyEnabled
                              ? t('Paused', 'বন্ধ')
                              : geminiReady === false
                                ? t('Key Missing', 'কী নেই')
                                : t('Ready', 'প্রস্তুত')}
                          </span>
                        </div>
                        <div className="min-w-0 col-span-2">
                          <span className="text-[#7E8880] block">{t('Last Reply Result', 'সর্বশেষ রিপ্লাই')}</span>
                          <span className={`${lastReplyClass} font-medium truncate block`}>
                            {lastReplyText}
                          </span>
                        </div>
                      </div>

                      {/* Live Per-Page Test Connection Results (when user clicks Test Connection) */}
                      {testResult && (
                        <div
                          className={`rounded-lg border px-3 py-2.5 text-[11px] space-y-1.5 ${
                            testResult.checks.canReceiveAndReply
                              ? 'border-[#B7F34A]/30 bg-[#B7F34A]/[0.06] text-[#D9F99D]'
                              : 'border-amber-400/30 bg-amber-400/[0.06] text-amber-100'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">
                              {testResult.checks.canReceiveAndReply
                                ? t(
                                    'Live check passed: Page token, routing & Messenger webhook verified.',
                                    'লাইভ টেস্ট সফল: পেজ টোকেন, রাউটিং ও মেসেঞ্জার ওয়েবহুক ভেরিফাইড।'
                                  )
                                : t(
                                    'Live check detected an issue preventing replies on this Page:',
                                    'লাইভ টেস্টে এই পেজে রিপ্লাই বন্ধ থাকার সমস্যা পাওয়া গেছে:'
                                  )}
                            </span>
                            <span className="text-[10px] opacity-75 font-mono">
                              {formatShortTime(testResult.checkedAt)}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] opacity-90">
                            <span>route:{testResult.checks.routeValid ? 'OK' : testResult.checks.routeReason}</span>
                            <span>token:{testResult.checks.tokenValid ? 'OK' : 'FAIL'}</span>
                            <span>pageIdMatch:{testResult.checks.pageIdMatches ? 'OK' : 'MISMATCH'}</span>
                            <span>
                              pages_messaging:
                              {testResult.checks.debugTokenChecked
                                ? testResult.checks.hasPagesMessaging
                                  ? 'OK'
                                  : 'MISSING'
                                : 'N/A'}
                            </span>
                            <span>
                              subscribed_apps:
                              {testResult.checks.subscribedFields.length > 0
                                ? testResult.checks.subscribedFields.join(',')
                                : 'NONE'}
                            </span>
                          </div>
                          {testResult.checks.missingRequiredScopes.length > 0 &&
                            testResult.checks.debugTokenChecked && (
                              <p className="text-[11px] text-amber-200">
                                Missing scopes: {testResult.checks.missingRequiredScopes.join(', ')}
                              </p>
                            )}
                          {testResult.error && (
                            <p className="text-[11px] text-red-300 break-words">
                              {testResult.error}
                              {testResult.errorCode ? ` (code: ${testResult.errorCode})` : ''}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Independent per-Page Messenger & Comment auto-reply controls */}
                      {onTogglePageChannel && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-white/[0.05]">
                          <button
                            type="button"
                            disabled={togglingMsg || isDisconnecting}
                            onClick={() =>
                              onTogglePageChannel(
                                page.connectionId,
                                'messengerEnabled',
                                !page.messengerEnabled
                              )
                            }
                            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              page.messengerEnabled
                                ? 'border-[#B7F34A]/30 bg-[#B7F34A]/10 text-[#B7F34A]'
                                : 'border-white/[0.1] bg-[#121614] text-[#8F9991]'
                            }`}
                          >
                            {togglingMsg && <Loader2 size={10} className="animate-spin" />}
                            <span>
                              {t('Messenger', 'মেসেঞ্জার')}:{' '}
                              {page.messengerEnabled
                                ? page.messagesSubscribed
                                  ? t('Active', 'চালু')
                                  : t('On (Webhook Pending)', 'চালু (ওয়েবহুক বাকি)')
                                : t('Paused', 'বন্ধ')}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={togglingComments || isDisconnecting}
                            onClick={() =>
                              onTogglePageChannel(
                                page.connectionId,
                                'commentsEnabled',
                                !page.commentsEnabled
                              )
                            }
                            className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              page.commentsEnabled
                                ? 'border-[#60A5FA]/35 bg-[#60A5FA]/10 text-[#93C5FD]'
                                : 'border-white/[0.1] bg-[#121614] text-[#8F9991]'
                            }`}
                          >
                            {togglingComments && <Loader2 size={10} className="animate-spin" />}
                            <span>
                              {t('Comments', 'কমেন্ট')}:{' '}
                              {page.commentsEnabled
                                ? page.feedSubscribed
                                  ? t('Active', 'চালু')
                                  : t('On (Feed Pending)', 'চালু (ফিড বাকি)')
                                : t('Paused', 'বন্ধ')}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : fbConnected ? (
              <div className="rounded-lg border border-white/[0.08] bg-[#0B0D0C] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F5F7F2] truncate">{fbLabel}</p>
                  <p className="text-xs text-[#9AA49C]">
                    {msgConnected
                      ? t('Messenger active', 'মেসেঞ্জার চালু')
                      : t('Messenger paused', 'মেসেঞ্জার বন্ধ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDisconnect('facebook')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#121614] px-3 py-1.5 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors cursor-pointer"
                >
                  <Unlink size={12} />
                  <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                </button>
              </div>
            ) : null}
          </div>

          {/* Section 2: WhatsApp Business Numbers */}
          <div className="px-4 py-4 sm:px-6 sm:py-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0D0C] text-[#4ADE80]">
                  <MessageCircle size={18} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#F5F7F2]">
                    {t('WhatsApp Business', 'হোয়াটসঅ্যাপ বিজনেস')}
                  </h3>
                  <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
                    {hasAnyWhatsApp
                      ? activeWhatsApp.length > 0
                        ? t(
                            `${activeWhatsApp.length} ${activeWhatsApp.length === 1 ? 'number' : 'numbers'} connected`,
                            `${activeWhatsApp.length}টি নম্বর কানেক্টেড`
                          )
                        : waLabel
                      : t(
                          'Auto-replies to WhatsApp customer messages 24/7.',
                          'হোয়াটসঅ্যাপ কাস্টমার মেসেজে ২৪/৭ অটোমেটিক রিপ্লাই দেবে।'
                        )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onConnectChannel('whatsapp')}
                disabled={waBusy || loadingStatus}
                className={`w-full sm:w-auto inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60 shrink-0 ${
                  hasAnyWhatsApp
                    ? 'border border-[#4ADE80]/35 bg-[#4ADE80]/10 text-[#4ADE80] hover:bg-[#4ADE80]/15'
                    : 'glossy-btn'
                }`}
              >
                {waBusy ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>{t('Connecting...', 'কানেক্ট হচ্ছে...')}</span>
                  </>
                ) : hasAnyWhatsApp ? (
                  <>
                    <Plus size={13} />
                    <span>{t('Add WhatsApp Number', 'আরেকটি নম্বর যোগ করুন')}</span>
                  </>
                ) : (
                  <>
                    <ExternalLink size={13} />
                    <span>{t('Connect WhatsApp', 'হোয়াটসঅ্যাপ কানেক্ট করুন')}</span>
                  </>
                )}
              </button>
            </div>

            {/* Connected WhatsApp Numbers List */}
            {activeWhatsApp.length > 0 ? (
              <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#0B0D0C]">
                {activeWhatsApp.map((wa) => {
                  const isTokenError = wa.status === 'token_error' || wa.status === 'error';
                  const isWebhookError =
                    wa.status === 'webhook_error' || wa.status === 'subscription_failed';
                  const isHealthy = wa.status === 'connected' && (wa.webhookSubscribed || !wa.wabaId);
                  const needsWebhookRetry = !isTokenError && Boolean(wa.wabaId) && !wa.webhookSubscribed;
                  const isResub = resubscribingConnectionId === wa.connectionId;
                  const isDisconnecting = disconnectingConnectionId === wa.connectionId;

                  const waStatusLabel = isHealthy
                    ? t('Connected', 'কানেক্টেড')
                    : isTokenError
                      ? t('Token Error', 'টোকেন ত্রুটি')
                      : isWebhookError
                        ? t('Webhook Error', 'ওয়েবহুক ত্রুটি')
                        : t('Pending', 'অপেক্ষমান');

                  return (
                    <div
                      key={wa.connectionId}
                      className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-medium text-[#F5F7F2] truncate max-w-[220px]">
                            {wa.verifiedName || wa.displayPhone || wa.phoneNumberId}
                          </span>
                          {wa.displayPhone && (
                            <span className="text-xs font-mono text-[#4ADE80] tabular-nums">
                              {wa.displayPhone}
                            </span>
                          )}
                        </div>

                        <p className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#9AA49C]">
                          <span
                            className={
                              isHealthy
                                ? 'text-[#4ADE80] font-medium'
                                : isTokenError
                                  ? 'text-red-400 font-medium'
                                  : 'text-amber-300 font-medium'
                            }
                          >
                            {waStatusLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">ID: {wa.phoneNumberId}</span>
                          {wa.wabaId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px]">WABA: {wa.wabaId}</span>
                            </>
                          )}
                        </p>

                        {wa.lastError && (
                          <p className="text-[11px] text-amber-300/95 flex items-start gap-1.5 leading-relaxed">
                            <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                            <span>{wa.lastError}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isTokenError && (
                          <button
                            type="button"
                            onClick={() => onConnectChannel('whatsapp')}
                            disabled={waBusy || isDisconnecting}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-red-400/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-500/15 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw size={12} />
                            <span>{t('Reconnect', 'রিকানেক্ট')}</span>
                          </button>
                        )}

                        {needsWebhookRetry && (
                          <button
                            type="button"
                            onClick={() => onResubscribeConnection(wa.connectionId)}
                            disabled={isResub || isDisconnecting}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/15 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                          >
                            {isResub ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <RefreshCw size={12} />
                            )}
                            <span>{t('Retry Webhook', 'ওয়েবহুক রিট্রাই')}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onDisconnect('whatsapp', wa.connectionId, wa.phoneNumberId)
                          }
                          disabled={isDisconnecting || isResub}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#121614] px-3 py-1.5 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          {isDisconnecting ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Unlink size={12} />
                          )}
                          <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : waConnected ? (
              <div className="rounded-lg border border-white/[0.08] bg-[#0B0D0C] px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#4ADE80] font-medium truncate">
                  {t('Connected', 'কানেক্টেড')} · {waLabel}
                </p>
                <button
                  type="button"
                  onClick={() => onDisconnect('whatsapp')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#121614] px-3 py-1.5 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors cursor-pointer"
                >
                  <Unlink size={12} />
                  <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                </button>
              </div>
            ) : null}

            {/* Collapsible Advanced WhatsApp Connection (always available for adding via Phone ID & Token) */}
            <div>
              <button
                type="button"
                onClick={onToggleDirectWaForm}
                className="inline-flex items-center gap-1.5 text-xs text-[#7E8880] hover:text-[#D4DBD5] transition-colors cursor-pointer"
              >
                {showDirectWaForm ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                <span>
                  {t(
                    'Advanced WhatsApp connection (Phone Number ID & Token)',
                    'অ্যাডভান্সড হোয়াটসঅ্যাপ কানেকশন (Phone Number ID ও Token)'
                  )}
                </span>
              </button>

              {showDirectWaForm && (
                <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-3">
                  {isOwnerAdmin && envWhatsAppConfigured && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
                      <span className="text-xs text-[#9AA49C]">
                        {t('Server WhatsApp config ready', 'সার্ভার হোয়াটসঅ্যাপ কনফিগ প্রস্তুত')}
                        {envWhatsAppPhoneId ? ` (${envWhatsAppPhoneId})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={onConnectWhatsAppEnv}
                        disabled={syncingEnvWa}
                        className="min-h-[38px] sm:min-h-[34px] rounded-lg border border-[#4ADE80]/35 bg-[#4ADE80]/10 px-3 py-1.5 text-xs font-semibold text-[#4ADE80] hover:bg-[#4ADE80]/15 cursor-pointer disabled:opacity-60"
                      >
                        {syncingEnvWa
                          ? t('Syncing...', 'সিঙ্ক হচ্ছে...')
                          : t('Use Server Config', 'সার্ভার কনফিগ ব্যবহার করুন')}
                      </button>
                    </div>
                  )}

                  <form onSubmit={onSubmitDirectWa} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-[#9AA49C] mb-1">
                          {t('Phone Number ID', 'Phone Number ID')}
                        </label>
                        <input
                          type="text"
                          required
                          value={directWaPhoneId}
                          onChange={(e) => onChangeDirectWaPhoneId(e.target.value)}
                          placeholder="e.g. 109876543210987"
                          className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] font-mono placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#9AA49C] mb-1">
                          {t('WABA ID (Recommended)', 'WABA ID (প্রয়োজনীয়)')}
                        </label>
                        <input
                          type="text"
                          value={directWaWabaId}
                          onChange={(e) => onChangeDirectWaWabaId(e.target.value)}
                          placeholder="e.g. 101234567890123"
                          className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] font-mono placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-[#9AA49C] mb-1">
                        {t('WhatsApp Access Token', 'WhatsApp Access Token')}
                      </label>
                      <input
                        type="password"
                        required
                        autoComplete="off"
                        value={directWaToken}
                        onChange={(e) => onChangeDirectWaToken(e.target.value)}
                        placeholder="EAA..."
                        className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] font-mono placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingDirectWa}
                        className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {savingDirectWa && <Loader2 size={12} className="animate-spin text-black" />}
                        <span>
                          {savingDirectWa
                            ? t('Verifying...', 'ভেরিফাই হচ্ছে...')
                            : t('Verify & Connect', 'ভেরিফাই ও কানেক্ট করুন')}
                        </span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

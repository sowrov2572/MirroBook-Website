import React from 'react';
import {
  AlertTriangle,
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

export interface SafeFacebookPageConnection {
  connectionId: string;
  pageId: string;
  pageName: string;
  pageCategory: string;
  status: 'connected' | 'subscription_failed' | 'error' | 'disconnected';
  connected: boolean;
  messengerEnabled: boolean;
  commentsEnabled: boolean;
  webhookSubscribed: boolean;
  messagesSubscribed: boolean;
  feedSubscribed: boolean;
  subscribedFields: string[];
  connectedAt: string;
  tokenExpiresAt?: string;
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
  status: 'connected' | 'subscription_failed' | 'error' | 'disconnected';
  connected: boolean;
  webhookSubscribed: boolean;
  connectedAt: string;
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
  loadingStatus: boolean;
  connectingChannel: MetaChannel | null;
  resubscribingConnectionId: string | null;
  disconnectingConnectionId: string | null;
  pendingSelection: PendingSelection | null;
  onCancelSelection: () => void;
  onConnectChannel: (channel: MetaChannel) => void;
  onDisconnect: (channel: MetaChannel, connectionId?: string, externalId?: string) => void;
  onResubscribeConnection: (connectionId: string) => void;
  onSelectPage: (pageId: string) => void;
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
  loadingStatus,
  connectingChannel,
  resubscribingConnectionId,
  disconnectingConnectionId,
  pendingSelection,
  onCancelSelection,
  onConnectChannel,
  onDisconnect,
  onResubscribeConnection,
  onSelectPage,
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
  const { t } = useLanguage();
  const fbBusy = connectingChannel === 'facebook' || connectingChannel === 'messenger';
  const waBusy = connectingChannel === 'whatsapp';

  const activePages = facebookPages.filter((p) => p.status !== 'disconnected');
  const activeWhatsApp = whatsappAccounts.filter((w) => w.status !== 'disconnected');
  const hasAnyPage = activePages.length > 0 || fbConnected;
  const hasAnyWhatsApp = activeWhatsApp.length > 0 || waConnected;

  return (
    <div className="space-y-4">
      {/* Multi-Account Picker (shown only when OAuth returns multiple pages/numbers) */}
      {pendingSelection && (
        <section className="rounded-xl border border-[#B7F34A]/40 bg-[#121614] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-bold text-[#F5F7F2]">
                {pendingSelection.channel === 'whatsapp'
                  ? t('Choose your WhatsApp number', 'আপনার হোয়াটসঅ্যাপ নম্বর নির্বাচন করুন')
                  : t('Choose your Facebook Page', 'আপনার ফেসবুক পেজ নির্বাচন করুন')}
              </h2>
              <p className="text-xs text-[#9AA49C]">
                {t(
                  'Select an account to connect with Mirror Bot. You can add more Pages or numbers anytime.',
                  'মিরর বটের সাথে যুক্ত করার জন্য অ্যাকাউন্ট নির্বাচন করুন। পরে আরও পেজ বা নম্বর যোগ করতে পারবেন।'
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
            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] overflow-hidden">
              {pendingSelection.pages.map((page) => {
                const locked = Boolean(page.alreadyConnectedToOther);
                return (
                  <button
                    key={page.id}
                    type="button"
                    disabled={locked || fbBusy}
                    onClick={() => !locked && onSelectPage(page.id)}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                      locked
                        ? 'opacity-65 cursor-not-allowed'
                        : 'hover:bg-white/[0.03] cursor-pointer'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F5F7F2] truncate">{page.name}</p>
                      {page.category && (
                        <p className="text-xs text-[#9AA49C] truncate">{page.category}</p>
                      )}
                      {locked && (
                        <p className="text-[11px] text-red-300 mt-0.5">
                          {t(
                            'Already connected to another account.',
                            'এই পেজটি ইতিমধ্যে অন্য অ্যাকাউন্টে কানেক্ট আছে।'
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
                        {page.alreadyConnectedToSelf
                          ? t('Reconnect', 'রিকানেক্ট')
                          : t('Connect', 'কানেক্ট')}
                      </span>
                    )}
                  </button>
                );
              })}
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
                  const isHealthy = page.status === 'connected' && page.webhookSubscribed;
                  const needsWebhookRetry = !page.webhookSubscribed || !page.feedSubscribed;
                  const isResub = resubscribingConnectionId === page.connectionId;
                  const isDisconnecting = disconnectingConnectionId === page.connectionId;

                  return (
                    <div
                      key={page.connectionId}
                      className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="text-sm font-medium text-[#F5F7F2] truncate max-w-[240px]">
                            {page.pageName || page.pageId}
                          </span>
                          <span className="text-[11px] font-mono text-[#7E8880]">
                            ID: {page.pageId}
                          </span>
                        </div>

                        <p className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#9AA49C]">
                          <span className={isHealthy ? 'text-[#B7F34A] font-medium' : 'text-amber-300 font-medium'}>
                            {isHealthy
                              ? t('Connected', 'কানেক্টেড')
                              : page.status === 'subscription_failed'
                                ? t('Webhook Failed', 'ওয়েবহুক ব্যর্থ')
                                : t('Needs Reconnect', 'রিকানেক্ট প্রয়োজন')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t('Messenger', 'মেসেঞ্জার')}:{' '}
                            {page.messagesSubscribed
                              ? t('Active', 'চালু')
                              : t('Off', 'বন্ধ')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {t('Comments', 'কমেন্ট')}:{' '}
                            {page.feedSubscribed
                              ? t('Active', 'চালু')
                              : t('Feed Pending', 'ফিড বাকি')}
                          </span>
                        </p>

                        {(page.lastError || page.feedErrorMessage) && (
                          <p className="text-[11px] text-amber-300/95 flex items-start gap-1.5 leading-relaxed">
                            <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                            <span>{page.lastError || page.feedErrorMessage}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {needsWebhookRetry && (
                          <button
                            type="button"
                            onClick={() => onResubscribeConnection(page.connectionId)}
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
                            onDisconnect('facebook', page.connectionId, page.pageId)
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
                  const isHealthy = wa.status === 'connected' && (wa.webhookSubscribed || !wa.wabaId);
                  const needsWebhookRetry = Boolean(wa.wabaId) && !wa.webhookSubscribed;
                  const isResub = resubscribingConnectionId === wa.connectionId;
                  const isDisconnecting = disconnectingConnectionId === wa.connectionId;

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
                          <span className={isHealthy ? 'text-[#4ADE80] font-medium' : 'text-amber-300 font-medium'}>
                            {isHealthy
                              ? t('Connected', 'কানেক্টেড')
                              : wa.status === 'subscription_failed'
                                ? t('Webhook Failed', 'ওয়েবহুক ব্যর্থ')
                                : t('Needs Reconnect', 'রিকানেক্ট প্রয়োজন')}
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

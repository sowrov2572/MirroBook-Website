import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Facebook,
  Loader2,
  Lock,
  MessageCircle,
  Unlink,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';

export type MetaChannel = 'facebook' | 'messenger' | 'whatsapp';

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
  loadingStatus: boolean;
  connectingChannel: MetaChannel | null;
  pendingSelection: PendingSelection | null;
  onCancelSelection: () => void;
  onConnectChannel: (channel: MetaChannel) => void;
  onDisconnect: (channel: MetaChannel) => void;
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
  loadingStatus,
  connectingChannel,
  pendingSelection,
  onCancelSelection,
  onConnectChannel,
  onDisconnect,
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
                  'Select one account to connect with Mirror Bot.',
                  'মিরর বটের সাথে যুক্ত করার জন্য ১টি অ্যাকাউন্ট নির্বাচন করুন।'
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

      {/* Main Clean Channels Container (2 rows, hairline divider, zero nested cards) */}
      <section className="rounded-xl border border-white/[0.08] bg-[#121614] overflow-hidden">
        <div className="px-4 py-4 sm:px-6 border-b border-white/[0.07]">
          <h2 className="font-display text-base font-bold text-[#F5F7F2]">
            {t('Connected Channels', 'কানেক্টেড চ্যানেল')}
          </h2>
          <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
            {t(
              'Connect your Facebook Page & WhatsApp so Mirror Bot can reply to customers automatically.',
              'আপনার ফেসবুক পেজ ও হোয়াটসঅ্যাপ কানেক্ট করুন যাতে মিরর বট কাস্টমারদের অটোমেটিক রিপ্লাই দিতে পারে।'
            )}
          </p>
        </div>

        <div className="divide-y divide-white/[0.07]">
          {/* Row 1: Facebook Page & Messenger */}
          <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0B0D0C] text-[#60A5FA]">
                <Facebook size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[#F5F7F2]">
                  {t('Facebook Page & Messenger', 'ফেসবুক পেজ ও মেসেঞ্জার')}
                </h3>
                {fbConnected ? (
                  <p className="text-xs text-[#9AA49C] mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span className="text-[#B7F34A] font-medium truncate max-w-[200px]">{fbLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {msgConnected
                        ? t('Messenger active', 'মেসেঞ্জার চালু')
                        : t('Messenger paused', 'মেসেঞ্জার বন্ধ')}
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
                    {t(
                      'Auto-replies to Messenger inbox messages and Page comments.',
                      'মেসেঞ্জার ইনবক্স ও পেজ কমেন্টে অটোমেটিক রিপ্লাই দেবে।'
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
              {fbConnected ? (
                <>
                  {!msgConnected && (
                    <button
                      type="button"
                      onClick={() => onConnectChannel('messenger')}
                      disabled={fbBusy || loadingStatus}
                      className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[38px] rounded-lg glossy-btn px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                    >
                      {t('Enable Messenger', 'মেসেঞ্জার চালু করুন')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDisconnect('facebook')}
                    className="flex-1 sm:flex-none inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0D0C] px-3.5 py-2 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Unlink size={13} />
                    <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onConnectChannel('facebook')}
                  disabled={fbBusy || loadingStatus}
                  className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-lg glossy-btn px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {fbBusy ? (
                    <>
                      <Loader2 size={13} className="animate-spin text-black" />
                      <span>{t('Connecting...', 'কানেক্ট হচ্ছে...')}</span>
                    </>
                  ) : (
                    <>
                      <ExternalLink size={13} />
                      <span>{t('Connect Facebook', 'ফেসবুক কানেক্ট করুন')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Row 2: WhatsApp Business */}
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
                  {waConnected ? (
                    <p className="text-xs text-[#4ADE80] font-medium mt-0.5 truncate">
                      {t('Connected', 'কানেক্টেড')} · {waLabel}
                    </p>
                  ) : (
                    <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
                      {t(
                        'Auto-replies to WhatsApp customer messages 24/7.',
                        'হোয়াটসঅ্যাপ কাস্টমার মেসেজে ২৪/৭ অটোমেটিক রিপ্লাই দেবে।'
                      )}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                {waConnected ? (
                  <button
                    type="button"
                    onClick={() => onDisconnect('whatsapp')}
                    className="w-full sm:w-auto inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B0D0C] px-3.5 py-2 text-xs font-medium text-[#A1AAA2] hover:border-red-500/40 hover:text-red-300 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Unlink size={13} />
                    <span>{t('Disconnect', 'ডিসকানেক্ট')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onConnectChannel('whatsapp')}
                    disabled={waBusy || loadingStatus}
                    className="w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-lg glossy-btn px-4 py-2 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {waBusy ? (
                      <>
                        <Loader2 size={13} className="animate-spin text-black" />
                        <span>{t('Connecting...', 'কানেক্ট হচ্ছে...')}</span>
                      </>
                    ) : (
                      <>
                        <ExternalLink size={13} />
                        <span>{t('Connect WhatsApp', 'হোয়াটসঅ্যাপ কানেক্ট করুন')}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Advanced WhatsApp Connection (hidden by default for simplicity) */}
            {!waConnected && (
              <div>
                <button
                  type="button"
                  onClick={onToggleDirectWaForm}
                  className="inline-flex items-center gap-1.5 text-xs text-[#7E8880] hover:text-[#D4DBD5] transition-colors cursor-pointer"
                >
                  {showDirectWaForm ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  <span>
                    {t(
                      'Advanced connection (Phone Number ID & Token)',
                      'অ্যাডভান্সড কানেকশন (Phone Number ID ও Token)'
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
                            {t('WABA ID (Optional)', 'WABA ID (ঐচ্ছিক)')}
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
            )}
          </div>
        </div>
      </section>
    </div>
  );
};

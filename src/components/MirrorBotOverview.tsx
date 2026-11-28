import React from 'react';
import { ArrowLeft, Power } from 'lucide-react';
import { useLanguage } from '../utils/i18n';

export type MirrorBotSectionTab =
  | 'channels'
  | 'business'
  | 'style'
  | 'activity'
  | 'admin';

interface MirrorBotOverviewProps {
  embeddedInVault: boolean;
  onNavigateHome: () => void;
  businessName: string;
  botName: string;
  autoReplyEnabled: boolean;
  togglingAutoReply: boolean;
  onToggleAutoReply: () => void;
  fbConnected: boolean;
  fbLabel: string;
  msgConnected: boolean;
  waConnected: boolean;
  waLabel: string;
  activeTab: MirrorBotSectionTab;
  onSelectTab: (tab: MirrorBotSectionTab) => void;
  repliesCount: number;
  isOwnerAdmin: boolean;
}

export const MirrorBotOverview: React.FC<MirrorBotOverviewProps> = ({
  embeddedInVault,
  onNavigateHome,
  businessName,
  botName,
  autoReplyEnabled,
  togglingAutoReply,
  onToggleAutoReply,
  fbConnected,
  fbLabel,
  msgConnected,
  waConnected,
  waLabel,
  activeTab,
  onSelectTab,
  repliesCount,
  isOwnerAdmin,
}) => {
  const { t } = useLanguage();

  const tabs: Array<{ id: MirrorBotSectionTab; label: string }> = [
    { id: 'channels', label: t('Channels', 'চ্যানেল') },
    { id: 'business', label: t('Business Setup', 'ব্যবসা ও তথ্য') },
    { id: 'style', label: t('AI Style', 'এআই স্টাইল') },
    {
      id: 'activity',
      label:
        repliesCount > 0
          ? `${t('Replies & Test', 'রিপ্লাই ও টেস্ট')} (${repliesCount})`
          : t('Replies & Test', 'রিপ্লাই ও টেস্ট'),
    },
  ];

  if (isOwnerAdmin) {
    tabs.push({ id: 'admin', label: t('Admin', 'অ্যাডমিন') });
  }

  return (
    <header className="rounded-xl border border-white/[0.08] bg-[#121614] overflow-hidden">
      {/* Top summary row */}
      <div className="px-4 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0 space-y-1.5">
          {!embeddedInVault && (
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex items-center gap-1.5 text-xs text-[#9AA49C] hover:text-[#B7F34A] transition-colors cursor-pointer"
            >
              <ArrowLeft size={13} />
              <span>{t('Back to MirrorBook', 'মিরর বুকে ফিরে যান')}</span>
            </button>
          )}

          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/mirrorbot-icon.png"
              alt="Mirror Bot"
              width={36}
              height={36}
              loading="eager"
              decoding="async"
              className="h-9 w-9 rounded-lg border border-white/[0.09] bg-[#0B0D0C] p-1 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-xl font-bold tracking-tight text-[#F5F7F2] truncate">
                {businessName || t('My Business', 'আমার ব্যবসা')}
              </h1>
              <p className="text-xs text-[#9AA49C] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  {t('Bot', 'বট')}:{' '}
                  <strong className="font-medium text-[#E4EAE5]">{botName}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className={autoReplyEnabled ? 'text-[#B7F34A]' : 'text-[#9AA49C]'}>
                  {autoReplyEnabled
                    ? t('Auto-Reply Active', 'অটো-রিপ্লাই চালু')
                    : t('Auto-Reply Paused', 'অটো-রিপ্লাই বন্ধ')}
                </span>
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleAutoReply}
          disabled={togglingAutoReply}
          className={`w-full sm:w-auto inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
            autoReplyEnabled
              ? 'border-[#B7F34A]/45 bg-[#B7F34A]/12 text-[#B7F34A] hover:bg-[#B7F34A]/18'
              : 'border-white/[0.12] bg-[#0B0D0C] text-[#A1AAA2] hover:border-white/[0.24] hover:text-[#F5F7F2]'
          }`}
        >
          <Power size={14} />
          <span>
            {autoReplyEnabled
              ? t('Auto-Reply: ON', 'অটো-রিপ্লাই: চালু')
              : t('Auto-Reply: OFF', 'অটো-রিপ্লাই: বন্ধ')}
          </span>
        </button>
      </div>

      {/* Compact inline channel status strip (plain text, zero pill clutter) */}
      <div className="border-t border-white/[0.06] bg-[#0E1210] px-4 py-2.5 sm:px-6 flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1.5 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#7E8880]">{t('Facebook:', 'ফেসবুক:')}</span>
          <span
            className={`truncate max-w-[160px] sm:max-w-[200px] font-medium ${
              fbConnected ? 'text-[#E4EAE5]' : 'text-[#7E8880]'
            }`}
          >
            {fbConnected ? fbLabel : t('Not connected', 'কানেক্ট নেই')}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[#7E8880]">{t('Messenger:', 'মেসেঞ্জার:')}</span>
          <span className={`font-medium ${msgConnected ? 'text-[#B7F34A]' : 'text-[#7E8880]'}`}>
            {msgConnected ? t('Active', 'চালু') : t('Off', 'বন্ধ')}
          </span>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#7E8880]">{t('WhatsApp:', 'হোয়াটসঅ্যাপ:')}</span>
          <span
            className={`truncate max-w-[150px] sm:max-w-[180px] font-medium ${
              waConnected ? 'text-[#4ADE80]' : 'text-[#7E8880]'
            }`}
          >
            {waConnected ? waLabel : t('Not connected', 'কানেক্ট নেই')}
          </span>
        </div>
      </div>

      {/* Single-line Workspace Navigation */}
      <nav
        aria-label="Mirror Bot sections"
        className="border-t border-white/[0.08] px-2 sm:px-5 flex items-center gap-1 overflow-x-auto no-scrollbar"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative min-h-[44px] px-3 sm:px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'text-[#B7F34A]'
                  : 'text-[#9AA49C] hover:text-[#F5F7F2]'
              }`}
            >
              <span>{tab.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#B7F34A]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};

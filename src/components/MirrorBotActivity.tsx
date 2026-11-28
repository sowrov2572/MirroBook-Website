import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import {
  MirrorBotAiPersonality,
  MirrorBotBusinessIdentity,
  MirrorBotKnowledgeItem,
} from '../types';
import { useLanguage } from '../utils/i18n';
import { MirrorBotAiPreview } from './MirrorBotAiPreview';

export type ReplyLogChannel = 'messenger' | 'facebook_comment' | 'whatsapp' | 'web_test';

export interface ReplyLogEntry {
  id: string;
  tenantUid: string;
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

export interface RecipientSummary {
  senderId: string;
  senderName: string;
  channel: ReplyLogChannel;
  replyCount: number;
  lastRepliedAt: string;
  lastCustomerMessage: string;
  lastBotReply: string;
  lastStatus: 'sent' | 'failed';
}

export type ActivitySubTab = 'test' | 'recent' | 'customers';

interface MirrorBotActivityProps {
  activeSubTab: ActivitySubTab;
  onChangeSubTab: (tab: ActivitySubTab) => void;
  // Live AI Preview props
  businessIdentity: MirrorBotBusinessIdentity;
  aiPersonality: MirrorBotAiPersonality;
  workPoints: string[];
  knowledgeText: string;
  knowledgeItems: MirrorBotKnowledgeItem[];
  websiteUrl: string;
  websiteKnowledgeText: string;
  // Optional logged test reply runner
  testSenderName: string;
  onChangeTestSenderName: (v: string) => void;
  testMessage: string;
  onChangeTestMessage: (v: string) => void;
  testingReply: boolean;
  onSendTestAutoReply: (e: React.FormEvent) => void;
  // Reply history & customers
  replyLogs: ReplyLogEntry[];
  recipients: RecipientSummary[];
  loadingReplies: boolean;
  refreshingReplies: boolean;
  onRefreshReplies: () => void;
  channelFilter: 'all' | ReplyLogChannel;
  onChangeChannelFilter: (filter: 'all' | ReplyLogChannel) => void;
  confirmingClear: boolean;
  onSetConfirmingClear: (val: boolean) => void;
  clearingLogs: boolean;
  onClearReplyLogs: () => void;
}

function formatReplyTimestamp(iso: string, isBangla: boolean): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 45) return isBangla ? 'এইমাত্র' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isBangla ? `${diffMin} মি. আগে` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isBangla ? `${diffHr} ঘণ্টা আগে` : `${diffHr}h ago`;
  return date.toLocaleString(isBangla ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const MirrorBotActivity: React.FC<MirrorBotActivityProps> = ({
  activeSubTab,
  onChangeSubTab,
  businessIdentity,
  aiPersonality,
  workPoints,
  knowledgeText,
  knowledgeItems,
  websiteUrl,
  websiteKnowledgeText,
  testSenderName,
  onChangeTestSenderName,
  testMessage,
  onChangeTestMessage,
  testingReply,
  onSendTestAutoReply,
  replyLogs,
  recipients,
  loadingReplies,
  refreshingReplies,
  onRefreshReplies,
  channelFilter,
  onChangeChannelFilter,
  confirmingClear,
  onSetConfirmingClear,
  clearingLogs,
  onClearReplyLogs,
}) => {
  const { isBn, t } = useLanguage();
  const [showLogTestForm, setShowLogTestForm] = useState(false);

  const getChannelLabel = (channel: ReplyLogChannel) => {
    switch (channel) {
      case 'messenger':
        return t('Messenger', 'মেসেঞ্জার');
      case 'facebook_comment':
        return t('Comment', 'কমেন্ট');
      case 'whatsapp':
        return t('WhatsApp', 'হোয়াটসঅ্যাপ');
      default:
        return t('Test', 'টেস্ট');
    }
  };

  const filteredLogs =
    channelFilter === 'all'
      ? replyLogs
      : replyLogs.filter((entry) => entry.channel === channelFilter);

  const subTabs: Array<{ id: ActivitySubTab; label: string }> = [
    { id: 'test', label: t('Test Bot', 'বট টেস্ট করুন') },
    {
      id: 'recent',
      label:
        replyLogs.length > 0
          ? `${t('Recent Replies', 'সাম্প্রতিক রিপ্লাই')} (${replyLogs.length})`
          : t('Recent Replies', 'সাম্প্রতিক রিপ্লাই'),
    },
    {
      id: 'customers',
      label:
        recipients.length > 0
          ? `${t('Customers', 'কাস্টমার')} (${recipients.length})`
          : t('Customers', 'কাস্টমার'),
    },
  ];

  const filterOptions: Array<{ id: 'all' | ReplyLogChannel; label: string }> = [
    { id: 'all', label: t('All', 'সব') },
    { id: 'messenger', label: t('Messenger', 'মেসেঞ্জার') },
    { id: 'facebook_comment', label: t('Comments', 'কমেন্ট') },
    { id: 'whatsapp', label: t('WhatsApp', 'হোয়াটসঅ্যাপ') },
    { id: 'web_test', label: t('Test', 'টেস্ট') },
  ];

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121614] overflow-hidden">
      {/* Header + Segmented View Switcher */}
      <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full sm:w-auto items-center gap-1 overflow-x-auto no-scrollbar flex-nowrap rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-1">
          {subTabs.map((tab) => {
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeSubTab(tab.id)}
                className={`min-h-[36px] sm:min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#B7F34A] text-[#0B0D0C] font-semibold'
                    : 'text-[#9AA49C] hover:text-[#F5F7F2]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeSubTab !== 'test' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshReplies}
              disabled={refreshingReplies}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-1.5 text-xs text-[#D4DBD5] hover:border-white/[0.22] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={12} className={refreshingReplies ? 'animate-spin' : ''} />
              <span>{t('Refresh', 'রিফ্রেশ')}</span>
            </button>

            {replyLogs.length > 0 &&
              (confirmingClear ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onClearReplyLogs}
                    disabled={clearingLogs}
                    className="min-h-[34px] rounded-lg bg-red-500/20 border border-red-500/40 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-500/30 cursor-pointer disabled:opacity-60"
                  >
                    {clearingLogs ? t('Clearing...', 'মুছছে...') : t('Confirm', 'নিশ্চিত করুন')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetConfirmingClear(false)}
                    className="min-h-[34px] px-2 text-xs text-[#9AA49C] hover:text-[#F5F7F2] cursor-pointer"
                  >
                    {t('Cancel', 'বাতিল')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSetConfirmingClear(true)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-1.5 text-xs text-[#9AA49C] hover:text-red-300 hover:border-red-500/35 cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>{t('Clear', 'মুছুন')}</span>
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Tab 1: Test Bot */}
      {activeSubTab === 'test' && (
        <div className="p-4 sm:p-6 space-y-4">
          <MirrorBotAiPreview
            embedded
            businessIdentity={businessIdentity}
            aiPersonality={aiPersonality}
            workPoints={workPoints}
            knowledgeText={knowledgeText}
            knowledgeItems={knowledgeItems}
            websiteUrl={websiteUrl}
            websiteKnowledgeText={websiteKnowledgeText}
          />

          {/* Quiet collapsed disclosure for logged test_reply (keeps UI single-purpose) */}
          <div className="pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => setShowLogTestForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs text-[#7E8880] hover:text-[#D4DBD5] transition-colors cursor-pointer"
            >
              {showLogTestForm ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              <span>
                {t(
                  'Record a test reply to history (also runs Auto-Learn)',
                  'হিস্ট্রিতে সেভ করে টেস্ট রিপ্লাই চালান (অটো-লার্ন সহ)'
                )}
              </span>
            </button>

            {showLogTestForm && (
              <form
                onSubmit={onSendTestAutoReply}
                className="mt-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5"
              >
                <input
                  type="text"
                  maxLength={60}
                  value={testSenderName}
                  onChange={(e) => onChangeTestSenderName(e.target.value)}
                  placeholder={t('Customer name (optional)', 'কাস্টমারের নাম (ঐচ্ছিক)')}
                  className="sm:col-span-3 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  maxLength={500}
                  value={testMessage}
                  onChange={(e) => onChangeTestMessage(e.target.value)}
                  placeholder={t('Message to log in history...', 'হিস্ট্রিতে রেকর্ড করার মেসেজ...')}
                  className="sm:col-span-6 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={testingReply || !testMessage.trim()}
                  className="sm:col-span-3 min-h-[42px] sm:min-h-[36px] rounded-lg border border-[#B7F34A]/40 bg-[#B7F34A]/10 hover:bg-[#B7F34A]/15 px-3 py-2 text-xs font-semibold text-[#B7F34A] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {testingReply ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Send size={12} />
                  )}
                  <span>{t('Run & Log', 'টেস্ট ও রেকর্ড')}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Recent Replies */}
      {activeSubTab === 'recent' && (
        <div className="p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap">
            {filterOptions.map((opt) => {
              const active = channelFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeChannelFilter(opt.id)}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.12] text-[#F5F7F2] font-semibold'
                      : 'text-[#7E8880] hover:text-[#D4DBD5]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {loadingReplies ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#9AA49C]">
              <Loader2 size={14} className="animate-spin text-[#B7F34A]" />
              <span>{t('Loading replies...', 'রিপ্লাই লোড হচ্ছে...')}</span>
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#0B0D0C] px-4 py-10 text-center space-y-1">
              <p className="text-xs font-medium text-[#E4EAE5]">
                {t('No replies yet', 'এখনো কোনো রিপ্লাই রেকর্ড নেই')}
              </p>
              <p className="text-xs text-[#7E8880]">
                {t(
                  'When Mirror Bot replies on Messenger, Facebook, or WhatsApp, it will appear here.',
                  'মিরর বট মেসেঞ্জার, ফেসবুক বা হোয়াটসঅ্যাপে রিপ্লাই দিলে তা এখানে দেখা যাবে।'
                )}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] max-h-[460px] overflow-y-auto">
              {filteredLogs.map((entry) => (
                <div key={entry.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                      <span className="font-semibold text-[#F5F7F2] truncate max-w-[180px]">
                        {entry.senderName || t('Customer', 'কাস্টমার')}
                      </span>
                      <span className="text-[#7E8880]">· {getChannelLabel(entry.channel)}</span>
                      <span
                        className={
                          entry.status === 'sent' ? 'text-[#B7F34A]' : 'text-red-400'
                        }
                      >
                        · {entry.status === 'sent' ? t('Sent', 'পাঠানো হয়েছে') : t('Failed', 'ব্যর্থ')}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#7E8880] tabular-nums shrink-0">
                      {formatReplyTimestamp(entry.createdAt, isBn)}
                    </span>
                  </div>

                  <p className="text-xs text-[#9AA49C] leading-relaxed break-words">
                    <span className="text-[#7E8880]">{t('Customer:', 'কাস্টমার:')} </span>
                    {entry.hasImage && (
                      <ImageIcon size={11} className="inline mr-1 text-[#B7F34A]" />
                    )}
                    {entry.customerMessage}
                  </p>

                  <p className="text-xs text-[#E4EAE5] leading-relaxed whitespace-pre-wrap break-words">
                    <span className="text-[#B7F34A] font-medium">{t('Bot:', 'বট:')} </span>
                    {entry.botReply}
                  </p>

                  {entry.errorNote && (
                    <p className="text-[11px] text-red-300 break-words">{entry.errorNote}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Customers */}
      {activeSubTab === 'customers' && (
        <div className="p-4 sm:p-6">
          {loadingReplies ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#9AA49C]">
              <Loader2 size={14} className="animate-spin text-[#B7F34A]" />
              <span>{t('Loading customers...', 'কাস্টমার তালিকা লোড হচ্ছে...')}</span>
            </div>
          ) : recipients.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#0B0D0C] px-4 py-10 text-center space-y-1">
              <p className="text-xs font-medium text-[#E4EAE5]">
                {t('No customers yet', 'এখনো কোনো কাস্টমার নেই')}
              </p>
              <p className="text-xs text-[#7E8880]">
                {t(
                  'Customers who message your connected channels will be listed here.',
                  'আপনার কানেক্টেড চ্যানেলে মেসেজ করা কাস্টমারদের তালিকা এখানে দেখা যাবে।'
                )}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] max-h-[460px] overflow-y-auto">
              {recipients.map((rec) => (
                <div
                  key={`${rec.channel}:${rec.senderId}`}
                  className="p-4 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-semibold text-[#F5F7F2] truncate">
                        {rec.senderName || t('Customer', 'কাস্টমার')}
                      </span>
                      <span className="text-[#7E8880]">· {getChannelLabel(rec.channel)}</span>
                      <span className="text-[#9AA49C] tabular-nums">
                        · {rec.replyCount} {t('replies', 'রিপ্লাই')}
                      </span>
                    </div>
                    <p className="text-xs text-[#9AA49C] truncate">{rec.lastCustomerMessage}</p>
                    <p className="text-xs text-[#D4DBD5] line-clamp-2">{rec.lastBotReply}</p>
                  </div>
                  <span className="text-[11px] text-[#7E8880] tabular-nums shrink-0">
                    {formatReplyTimestamp(rec.lastRepliedAt, isBn)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

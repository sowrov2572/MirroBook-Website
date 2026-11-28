import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Loader2,
  RotateCcw,
  Send,
  User,
} from 'lucide-react';
import {
  MirrorBotAiPersonality,
  MirrorBotBusinessIdentity,
  MirrorBotKnowledgeItem,
} from '../types';
import { auth } from '../utils/firebase';
import { useLanguage } from '../utils/i18n';

interface PreviewTurn {
  id: string;
  sender: 'customer' | 'bot';
  text: string;
  orderStage?: string;
}

interface MirrorBotAiPreviewProps {
  businessIdentity: MirrorBotBusinessIdentity;
  aiPersonality: MirrorBotAiPersonality;
  workPoints: string[];
  knowledgeText: string;
  knowledgeItems: MirrorBotKnowledgeItem[];
  websiteUrl: string;
  websiteKnowledgeText: string;
  embedded?: boolean;
}

export const MirrorBotAiPreview: React.FC<MirrorBotAiPreviewProps> = ({
  businessIdentity,
  aiPersonality,
  workPoints,
  knowledgeText,
  knowledgeItems,
  websiteUrl,
  websiteKnowledgeText,
  embedded = false,
}) => {
  const { isBn, t } = useLanguage();
  const [turns, setTurns] = useState<PreviewTurn[]>([]);
  const [draftInput, setDraftInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const displayBotName = businessIdentity.botName.trim() || 'AI Assistant';
  const displayBusinessName =
    businessIdentity.businessName.trim() || t('Your Business', 'আপনার ব্যবসা');

  const personalityLabelMap: Record<MirrorBotAiPersonality['personality'], string> = {
    friendly_helpful: t('Friendly', 'বন্ধুত্বপূর্ণ'),
    professional: t('Professional', 'পেশাদার'),
    sales_expert: t('Sales Expert', 'সেলস এক্সপার্ট'),
    casual_conversational: t('Casual', 'সহজ কথোপকথন'),
    customer_support: t('Support', 'সাপোর্ট'),
    custom: t('Custom', 'কাস্টম'),
  };

  const quickPrompts = isBn
    ? [
        'হ্যালো! আপনাদের সার্ভিস কী কী?',
        'দাম ও ডেলিভারি চার্জ কত?',
        'কিভাবে অর্ডার করবো?',
      ]
    : [
        'Hi! What products or services do you offer?',
        'What are your prices and delivery charges?',
        'How can I place an order?',
      ];

  const sendPreviewMessage = async (rawText: string) => {
    const cleanText = rawText.trim();
    if (!cleanText || sending) return;

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorText(t('Please sign in to test your bot.', 'বট টেস্ট করতে সাইন ইন করুন।'));
      return;
    }

    const customerTurn: PreviewTurn = {
      id: `u_${Date.now()}`,
      sender: 'customer',
      text: cleanText,
    };

    const historyPayload = turns.slice(-14).map((turn) => ({
      sender: turn.sender,
      text: turn.text,
    }));

    setTurns((prev) => [...prev, customerTurn]);
    setDraftInput('');
    setErrorText(null);
    setSending(true);

    window.setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 30);

    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/mirrorbot/meta-replies', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          action: 'ai_preview',
          message: cleanText,
          history: historyPayload,
          businessName: displayBusinessName,
          botName: displayBotName,
          businessIdentity,
          aiPersonality,
          workPoints,
          knowledgeText,
          knowledgeItems,
          websiteUrl,
          websiteKnowledgeText,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !Array.isArray(data?.replies)) {
        throw new Error(
          data?.error ||
            t(
              'Could not generate a preview reply right now. Please try again.',
              'এই মুহূর্তে টেস্ট রিপ্লাই তৈরি করা যায়নি। আবার চেষ্টা করুন।'
            )
        );
      }

      const botTurns: PreviewTurn[] = data.replies.map((replyText: string, idx: number) => ({
        id: `b_${Date.now()}_${idx}`,
        sender: 'bot',
        text: replyText,
        orderStage: data.orderStage,
      }));

      setTurns((prev) => [...prev, ...botTurns]);
    } catch (err: any) {
      setErrorText(
        err?.message ||
          t('Network error while generating reply.', 'টেস্ট চলাকালীন নেটওয়ার্ক সমস্যা হয়েছে।')
      );
    } finally {
      setSending(false);
      window.setTimeout(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }, 40);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPreviewMessage(draftInput);
  };

  const content = (
    <div className="space-y-3.5">
      {/* Quiet 1-line meta + Reset button */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-[#9AA49C]">
          {t('Test chat only · Never sent to customers', 'শুধু টেস্ট চ্যাট · কাস্টমারের কাছে যায় না')}
          <span className="text-[#657068]"> · </span>
          <span className="text-[#D4DBD5]">
            {displayBotName} ({personalityLabelMap[aiPersonality.personality]})
          </span>
        </p>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setErrorText(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-[#9AA49C] hover:text-[#F5F7F2] cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>{t('Reset', 'রিসেট')}</span>
          </button>
        )}
      </div>

      {/* Chat Viewport */}
      <div
        ref={scrollRef}
        className="rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-3 sm:p-4 min-h-[220px] max-h-[360px] overflow-y-auto space-y-3"
      >
        {turns.length === 0 ? (
          <div className="py-6 text-center space-y-3">
            <p className="text-xs text-[#9AA49C]">
              {t(
                `Try asking ${displayBotName} a sample customer question`,
                `${displayBotName}-কে কাস্টমারের মতো একটি প্রশ্ন করে দেখুন`
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendPreviewMessage(prompt)}
                  className="rounded-lg border border-white/[0.1] bg-[#121614] hover:border-[#B7F34A]/50 px-3 py-1.5 text-xs text-[#D4DBD5] hover:text-[#F5F7F2] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn) => {
            const isBot = turn.sender === 'bot';
            return (
              <div
                key={turn.id}
                className={`flex items-start gap-2.5 ${isBot ? 'justify-start' : 'justify-end'}`}
              >
                {isBot && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#B7F34A]/30 bg-[#B7F34A]/10 text-[#B7F34A] mt-0.5">
                    <Bot size={13} />
                  </span>
                )}
                <div
                  className={`max-w-[88%] sm:max-w-[82%] rounded-lg border px-3 sm:px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                    isBot
                      ? 'border-[#B7F34A]/25 bg-[#121614] text-[#F5F7F2]'
                      : 'border-white/[0.12] bg-white/[0.05] text-[#F5F7F2]'
                  }`}
                >
                  <span
                    className={`block text-[10px] font-medium mb-0.5 ${
                      isBot ? 'text-[#B7F34A]' : 'text-[#9AA49C]'
                    }`}
                  >
                    {isBot ? displayBotName : t('Customer', 'কাস্টমার')}
                  </span>
                  {turn.text}
                </div>
                {!isBot && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#121614] text-[#9AA49C] mt-0.5">
                    <User size={13} />
                  </span>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-[#9AA49C] pl-1">
            <Loader2 size={13} className="animate-spin text-[#B7F34A]" />
            <span>
              {t(`${displayBotName} is replying...`, `${displayBotName} উত্তর লিখছে...`)}
            </span>
          </div>
        )}
      </div>

      {errorText && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          <AlertCircle size={13} className="text-red-400 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          maxLength={1000}
          value={draftInput}
          onChange={(e) => setDraftInput(e.target.value)}
          disabled={sending}
          placeholder={t(
            'Type a customer message...',
            'কাস্টমারের একটি প্রশ্ন লিখুন...'
          )}
          className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !draftInput.trim()}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {sending ? <Loader2 size={13} className="animate-spin text-black" /> : <Send size={13} />}
          <span>{t('Send', 'পাঠান')}</span>
        </button>
      </form>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121614] p-4 sm:p-6">
      {content}
    </section>
  );
};

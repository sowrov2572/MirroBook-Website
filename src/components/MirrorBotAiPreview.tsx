import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  FlaskConical,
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
}

export const MirrorBotAiPreview: React.FC<MirrorBotAiPreviewProps> = ({
  businessIdentity,
  aiPersonality,
  workPoints,
  knowledgeText,
  knowledgeItems,
  websiteUrl,
  websiteKnowledgeText,
}) => {
  const { isBn, t } = useLanguage();
  const [turns, setTurns] = useState<PreviewTurn[]>([]);
  const [draftInput, setDraftInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const displayBotName = businessIdentity.botName.trim() || 'AI Assistant';
  const displayBusinessName = businessIdentity.businessName.trim() || t('Your Business', 'আপনার ব্যবসা');

  const personalityLabelMap: Record<MirrorBotAiPersonality['personality'], string> = {
    friendly_helpful: t('Friendly & Helpful', 'বন্ধুত্বপূর্ণ'),
    professional: t('Professional', 'পেশাদার'),
    sales_expert: t('Sales Expert', 'সেলস এক্সপার্ট'),
    casual_conversational: t('Casual', 'সহজ কথোপকথন'),
    customer_support: t('Customer Support', 'কাস্টমার সাপোর্ট'),
    custom: t('Custom', 'কাস্টম'),
  };

  const quickPrompts = isBn
    ? [
        'হ্যালো! আপনি কে এবং আপনার ব্যবসা কী নিয়ে কাজ করে?',
        'আপনাদের সার্ভিস বা প্রোডাক্টের দাম কত?',
        'কিভাবে অর্ডার বা যোগাযোগ করবো?',
      ]
    : [
        'Hi! Who are you and what does your business offer?',
        'What are your prices and delivery details?',
        'How can I place an order or contact your team?',
      ];

  const sendPreviewMessage = async (rawText: string) => {
    const cleanText = rawText.trim();
    if (!cleanText || sending) return;

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorText(t('Please sign in to run live AI preview.', 'লাইভ এআই প্রিভিউ চালাতে সাইন ইন করুন।'));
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
              'এই মুহূর্তে প্রিভিউ রিপ্লাই তৈরি করা যায়নি। আবার চেষ্টা করুন।'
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
          t('Network error while generating AI preview.', 'প্রিভিউ চলাকালীন নেটওয়ার্ক সমস্যা হয়েছে।')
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

  return (
    <section className="rounded-2xl border border-white/[0.09] bg-[#121614] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#B7F34A]">
              <FlaskConical size={16} />
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F7F2]">
              {t('Live AI Preview & Testing', 'লাইভ এআই প্রিভিউ ও টেস্টিং')}
            </h2>
          </div>
          <p className="text-xs text-[#A1AAA2] leading-relaxed">
            {t(
              'Test how your assistant responds with your current Business Identity, AI Personality, Communication Style, and Knowledge Base before going live.',
              'লাইভ হওয়ার আগেই আপনার বর্তমান বিজনেস আইডেন্টিটি, এআই পার্সোনালিটি, কমিউনিকেশন স্টাইল ও নলেজ দিয়ে অ্যাসিস্ট্যান্ট কীভাবে উত্তর দেয় তা এখানে সরাসরি টেস্ট করুন।'
            )}
          </p>
        </div>

        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setErrorText(null);
            }}
            className="min-h-[38px] rounded-xl border border-white/[0.12] bg-[#0B0D0C] px-3 py-1.5 text-xs font-semibold text-[#A1AAA2] hover:text-[#F5F7F2] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>{t('Reset Chat', 'চ্যাট রিসেট')}</span>
          </button>
        )}
      </div>

      {/* Explicit Test-Only Banner + Unboxed Active Config Line */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.05] px-3.5 py-2.5 text-[11px]">
        <span className="font-semibold text-amber-200">
          {t(
            'Test Conversation Only — Messages here are never sent to real Messenger, Facebook, or WhatsApp customers.',
            'শুধুমাত্র টেস্ট চ্যাট — এখানকার কোনো মেসেজ বাস্তব মেসেঞ্জার, ফেসবুক বা হোয়াটসঅ্যাপ কাস্টমারের কাছে পাঠানো হয় না।'
          )}
        </span>
        <span className="text-[#A1AAA2] font-mono">
          {displayBotName} · {displayBusinessName} · {personalityLabelMap[aiPersonality.personality]} · {aiPersonality.replyLength} · {aiPersonality.languagePreference.replace('_', ' ')}
        </span>
      </div>

      {/* Conversation Area */}
      <div
        ref={scrollRef}
        className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-4 min-h-[220px] max-h-[380px] overflow-y-auto space-y-3"
      >
        {turns.length === 0 ? (
          <div className="py-6 text-center space-y-3">
            <p className="text-xs font-semibold text-[#D4DBD5]">
              {t(
                `Start a sample conversation with ${displayBotName}`,
                `${displayBotName}-এর সাথে একটি নমুনা চ্যাট শুরু করুন`
              )}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendPreviewMessage(prompt)}
                  className="rounded-lg border border-white/[0.1] bg-[#121614] hover:border-[#B7F34A]/50 px-3 py-1.5 text-[11px] text-[#D4DBD5] hover:text-[#F5F7F2] transition-colors cursor-pointer disabled:opacity-50"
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
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#B7F34A] mt-0.5">
                    <Bot size={14} />
                  </span>
                )}
                <div
                  className={`max-w-[82%] rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                    isBot
                      ? 'border-[#B7F34A]/25 bg-[#121614] text-[#F5F7F2]'
                      : 'border-white/[0.12] bg-white/[0.06] text-[#F5F7F2]'
                  }`}
                >
                  <span
                    className={`block text-[10px] font-semibold mb-1 ${
                      isBot ? 'text-[#B7F34A]' : 'text-[#A1AAA2]'
                    }`}
                  >
                    {isBot ? displayBotName : t('Sample Customer', 'নমুনা কাস্টমার')}
                  </span>
                  {turn.text}
                </div>
                {!isBot && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.12] bg-[#121614] text-[#A1AAA2] mt-0.5">
                    <User size={14} />
                  </span>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-[#A1AAA2] pl-1">
            <Loader2 size={13} className="animate-spin text-[#B7F34A]" />
            <span>
              {t(`${displayBotName} is replying...`, `${displayBotName} উত্তর লিখছে...`)}
            </span>
          </div>
        )}
      </div>

      {errorText && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          <AlertCircle size={14} className="text-red-400 shrink-0" />
          <span>{errorText}</span>
        </div>
      )}

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          maxLength={1000}
          value={draftInput}
          onChange={(e) => setDraftInput(e.target.value)}
          disabled={sending}
          placeholder={t(
            'Type a sample customer question (Bangla, Banglish, or English)...',
            'একটি নমুনা কাস্টমারের প্রশ্ন লিখুন (বাংলা, বাংলিশ বা ইংরেজি)...'
          )}
          className="flex-1 rounded-xl border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-xs text-[#F5F7F2] placeholder:text-[#707A72] focus:border-[#B7F34A] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={sending || !draftInput.trim()}
          className="min-h-[42px] rounded-xl glossy-btn px-5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
        >
          {sending ? <Loader2 size={13} className="animate-spin text-black" /> : <Send size={13} />}
          <span>{t('Send Test Message', 'টেস্ট মেসেজ পাঠান')}</span>
        </button>
      </form>
    </section>
  );
};

import React from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageSquareHeart,
  Save,
  Sliders,
  Sparkles,
} from 'lucide-react';
import {
  MirrorBotAddressingStyle,
  MirrorBotAiPersonality,
  MirrorBotEmojiStyle,
  MirrorBotLanguagePreference,
  MirrorBotPersonalityPreset,
  MirrorBotReplyLength,
} from '../types';
import { useLanguage } from '../utils/i18n';

interface MirrorBotPersonalityPanelProps {
  value: MirrorBotAiPersonality;
  onChange: (next: MirrorBotAiPersonality) => void;
  onSave: () => Promise<void>;
  saving: boolean;
  dirty: boolean;
  savedNotice: { type: 'success' | 'error'; text: string } | null;
}

export const MirrorBotPersonalityPanel: React.FC<MirrorBotPersonalityPanelProps> = ({
  value,
  onChange,
  onSave,
  saving,
  dirty,
  savedNotice,
}) => {
  const { t } = useLanguage();

  const update = (patch: Partial<MirrorBotAiPersonality>) => {
    onChange({ ...value, ...patch });
  };

  const personalityOptions: Array<{
    id: MirrorBotPersonalityPreset;
    title: string;
    desc: string;
  }> = [
    {
      id: 'friendly_helpful',
      title: t('Friendly & Helpful', 'বন্ধুত্বপূর্ণ ও সহায়ক'),
      desc: t(
        'Warm, welcoming, and approachable customer care.',
        'আন্তরিক, সহজবোধ্য এবং সহায়ক কাস্টমার সাপোর্ট।'
      ),
    },
    {
      id: 'professional',
      title: t('Professional', 'পেশাদার'),
      desc: t(
        'Polite, clear, well-structured business tone.',
        'মার্জিত, স্পষ্ট এবং ব্যবসায়িক মানসম্মত টোন।'
      ),
    },
    {
      id: 'sales_expert',
      title: t('Sales Expert', 'সেলস এক্সপার্ট'),
      desc: t(
        'Recommends relevant offers and guides orders politely.',
        'প্রয়োজন বুঝে সঠিক পণ্য/সার্ভিস সাজেস্ট ও অর্ডারে সহায়তা।'
      ),
    },
    {
      id: 'casual_conversational',
      title: t('Casual & Conversational', 'সহজ ও কথোপকথনমূলক'),
      desc: t(
        'Natural everyday human chat without robotic phrasing.',
        'রোবোটিক ভাব ছাড়া সাধারণ মানুষের মতো সাবলীল চ্যাট।'
      ),
    },
    {
      id: 'customer_support',
      title: t('Customer Support', 'কাস্টমার সাপোর্ট'),
      desc: t(
        'Patient, calm, and empathetic problem solving.',
        'ধৈর্যশীল, শান্ত ও সহানুভূতিশীল সমস্যা সমাধান।'
      ),
    },
    {
      id: 'custom',
      title: t('Custom Personality', 'কাস্টম পার্সোনালিটি'),
      desc: t(
        'Describe your own brand voice and style below.',
        'নিজেই আপনার ব্র্যান্ডের কথা বলার ধরন লিখে দিন।'
      ),
    },
  ];

  const lengthOptions: Array<{ id: MirrorBotReplyLength; label: string; hint: string }> = [
    {
      id: 'short',
      label: t('Short', 'সংক্ষিপ্ত'),
      hint: t('1–2 quick sentences', '১–২ ছোট বাক্যে'),
    },
    {
      id: 'balanced',
      label: t('Balanced', 'ব্যালেন্সড'),
      hint: t('Natural 2–4 sentences', 'স্বাভাবিক ২–৪ বাক্য'),
    },
    {
      id: 'detailed',
      label: t('Detailed', 'বিস্তারিত'),
      hint: t('Thorough explanations', 'বিস্তারিত ব্যাখ্যা সহ'),
    },
  ];

  const languageOptions: Array<{ id: MirrorBotLanguagePreference; label: string }> = [
    { id: 'auto_detect', label: t('Auto Detect', 'অটো ডিটেক্ট') },
    { id: 'bangla', label: t('Bangla', 'বাংলা') },
    { id: 'english', label: t('English', 'ইংরেজি') },
    { id: 'banglish', label: t('Banglish', 'বাংলিশ') },
    { id: 'custom', label: t('Custom', 'কাস্টম') },
  ];

  const emojiOptions: Array<{ id: MirrorBotEmojiStyle; label: string }> = [
    { id: 'none', label: t('No Emojis', 'ইমোজি ছাড়া') },
    { id: 'minimal', label: t('Minimal Emojis', 'সীমিত ইমোজি') },
    { id: 'natural', label: t('Natural Emojis', 'স্বাভাবিক ইমোজি') },
  ];

  const addressingOptions: Array<{ id: MirrorBotAddressingStyle; label: string; hint: string }> = [
    { id: 'formal', label: t('Formal', 'ফরমাল'), hint: t('Sir / Ma’am / আপনি', 'স্যার / ম্যাম / আপনি') },
    { id: 'friendly', label: t('Friendly', 'বন্ধুত্বপূর্ণ'), hint: t('Warm & respectful', 'আন্তরিক ও সম্মানজনক') },
    { id: 'casual', label: t('Casual', 'ক্যাজুয়াল'), hint: t('Relaxed everyday chat', 'সহজ সাধারণ টোন') },
    { id: 'custom', label: t('Custom', 'কাস্টম'), hint: t('Your own style', 'নিজস্ব স্টাইল') },
  ];

  return (
    <section className="rounded-2xl border border-white/[0.09] bg-[#121614] p-5 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#B7F34A]">
              <Sliders size={16} />
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#F5F7F2]">
              {t('AI Personality & Communication Style', 'এআই পার্সোনালিটি ও কমিউনিকেশন স্টাইল')}
            </h2>
          </div>
          <p className="text-xs text-[#A1AAA2] max-w-2xl leading-relaxed">
            {t(
              'Customize how your AI assistant speaks across Facebook Messenger, Facebook comments, WhatsApp, and Live Preview. All channels follow these exact rules.',
              'আপনার এআই অ্যাসিস্ট্যান্ট ফেসবুক মেসেঞ্জার, কমেন্ট, হোয়াটসঅ্যাপ ও প্রিভিউ চ্যাটে কীভাবে কথা বলবে তা এখান থেকে ঠিক করুন।'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="min-h-[40px] rounded-xl glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
        >
          {saving ? (
            <Loader2 size={13} className="animate-spin text-black" />
          ) : (
            <Save size={13} />
          )}
          <span>
            {saving
              ? t('Saving Style...', 'সেভ হচ্ছে...')
              : dirty
                ? t('Save Personality & Style', 'পার্সোনালিটি ও স্টাইল সেভ করুন')
                : t('Save Changes', 'পরিবর্তন সেভ করুন')}
          </span>
        </button>
      </div>

      {savedNotice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
            savedNotice.type === 'success'
              ? 'border-[#B7F34A]/35 bg-[#B7F34A]/10 text-[#D9F99D]'
              : 'border-red-500/35 bg-red-500/10 text-red-200'
          }`}
        >
          <CheckCircle2
            size={14}
            className={savedNotice.type === 'success' ? 'text-[#B7F34A] shrink-0' : 'text-red-400 shrink-0'}
          />
          <span>{savedNotice.text}</span>
        </div>
      )}

      {/* 1. Reply Personality */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-bold text-[#F5F7F2]">
            {t('1. Reply Personality', '১. রিপ্লাই পার্সোনালিটি')}
          </label>
          <span className="text-[11px] text-[#707A72]">
            {t('Choose tone & behavior', 'টোন ও আচরণ বেছে নিন')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {personalityOptions.map((opt) => {
            const selected = value.personality === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({ personality: opt.id })}
                className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-[#B7F34A] bg-[#B7F34A]/[0.09]'
                    : 'border-white/[0.09] bg-[#0B0D0C] hover:border-white/[0.22]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-bold ${
                      selected ? 'text-[#B7F34A]' : 'text-[#F5F7F2]'
                    }`}
                  >
                    {opt.title}
                  </span>
                  {selected && <CheckCircle2 size={14} className="text-[#B7F34A] shrink-0" />}
                </div>
                <p className="text-[11px] text-[#A1AAA2] mt-1 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {value.personality === 'custom' && (
          <div className="rounded-xl border border-[#B7F34A]/25 bg-[#0B0D0C] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="mb-custom-personality"
                className="text-[11px] font-semibold text-[#D4DBD5]"
              >
                {t('Custom Personality Description', 'কাস্টম পার্সোনালিটি বিবরণ')}
              </label>
              <span className="text-[10px] font-mono text-[#707A72]">
                {value.customPersonality.length}/600
              </span>
            </div>
            <textarea
              id="mb-custom-personality"
              rows={3}
              maxLength={600}
              value={value.customPersonality}
              onChange={(e) => update({ customPersonality: e.target.value })}
              placeholder={t(
                'Example: Speak like a boutique fashion stylist—warm, tasteful, knowledgeable about fabric care, and always polite.',
                'উদাহরণ: একজন বুটিক ফ্যাশন এক্সপার্টের মতো আন্তরিক, মার্জিত ও রুচিশীল ভাষায় কথা বলো।'
              )}
              className="w-full rounded-xl border border-white/[0.1] bg-[#121614] px-3 py-2.5 text-xs text-[#F5F7F2] placeholder:text-[#707A72] focus:border-[#B7F34A] focus:outline-none resize-y"
            />
          </div>
        )}
      </div>

      {/* 2. Reply Length + Language + Emoji Style */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Reply Length */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-4 space-y-3">
          <label className="block text-xs font-bold text-[#F5F7F2]">
            {t('2. Reply Length', '২. রিপ্লাইয়ের দৈর্ঘ্য')}
          </label>
          <div className="space-y-2">
            {lengthOptions.map((opt) => {
              const selected = value.replyLength === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ replyLength: opt.id })}
                  className={`w-full min-h-[40px] flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#B7F34A] bg-[#B7F34A]/10 text-[#F5F7F2]'
                      : 'border-white/[0.08] bg-[#121614] text-[#D4DBD5] hover:border-white/[0.2]'
                  }`}
                >
                  <span className={`text-xs font-semibold ${selected ? 'text-[#B7F34A]' : ''}`}>
                    {opt.label}
                  </span>
                  <span className="text-[11px] text-[#707A72]">{opt.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Language Preference */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-4 space-y-3">
          <label className="block text-xs font-bold text-[#F5F7F2]">
            {t('3. Language Preference', '৩. ভাষার পছন্দ')}
          </label>
          <div className="flex flex-wrap gap-2">
            {languageOptions.map((opt) => {
              const selected = value.languagePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ languagePreference: opt.id })}
                  className={`min-h-[38px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#B7F34A] bg-[#B7F34A]/15 text-[#B7F34A]'
                      : 'border-white/[0.09] bg-[#121614] text-[#D4DBD5] hover:border-white/[0.2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          {value.languagePreference === 'custom' && (
            <input
              type="text"
              maxLength={100}
              value={value.customLanguage}
              onChange={(e) => update({ customLanguage: e.target.value })}
              placeholder={t(
                'e.g. Arabic & English, Hindi, French...',
                'যেমন: আরবি ও ইংরেজি, হিন্দি...'
              )}
              className="w-full rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2 text-xs text-[#F5F7F2] placeholder:text-[#707A72] focus:border-[#B7F34A] focus:outline-none"
            />
          )}
          <p className="text-[11px] text-[#707A72] leading-relaxed">
            {t(
              'Auto Detect matches the customer’s language automatically (Bangla, Banglish, or English).',
              'অটো ডিটেক্ট কাস্টমারের ভাষা অনুযায়ী (বাংলা, বাংলিশ বা ইংরেজি) নিজে থেকেই রিপ্লাই দেয়।'
            )}
          </p>
        </div>

        {/* Emoji Usage */}
        <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-4 space-y-3">
          <label className="block text-xs font-bold text-[#F5F7F2]">
            {t('4. Emoji Usage', '৪. ইমোজি ব্যবহার')}
          </label>
          <div className="space-y-2">
            {emojiOptions.map((opt) => {
              const selected = value.emojiStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ emojiStyle: opt.id })}
                  className={`w-full min-h-[40px] flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#B7F34A] bg-[#B7F34A]/10 text-[#B7F34A]'
                      : 'border-white/[0.08] bg-[#121614] text-[#D4DBD5] hover:border-white/[0.2]'
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.label}</span>
                  {selected && <CheckCircle2 size={13} className="text-[#B7F34A]" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. Communication Style Subsection */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0B0D0C] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
          <MessageSquareHeart size={15} className="text-[#B7F34A]" />
          <h3 className="text-sm font-bold text-[#F5F7F2]">
            {t('Communication Style & Custom Instructions', 'কমিউনিকেশন স্টাইল ও বিশেষ নির্দেশনা')}
          </h3>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Greeting Style */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="mb-greeting-style" className="text-xs font-semibold text-[#D4DBD5]">
                {t('Greeting Style (Optional)', 'শুভেচ্ছা বার্তা / গ্রিটিং স্টাইল (ঐচ্ছিক)')}
              </label>
              <span className="text-[10px] font-mono text-[#707A72]">
                {value.greetingStyle.length}/300
              </span>
            </div>
            <input
              id="mb-greeting-style"
              type="text"
              maxLength={300}
              value={value.greetingStyle}
              onChange={(e) => update({ greetingStyle: e.target.value })}
              placeholder={t(
                'e.g. Hello! Welcome to ABC Fashion. How can I help you today?',
                'যেমন: আসসালামু আলাইকুম! ABC Fashion-এ স্বাগতম। আজ কীভাবে সাহায্য করতে পারি?'
              )}
              className="w-full rounded-xl border border-white/[0.1] bg-[#121614] px-3.5 py-2.5 text-xs text-[#F5F7F2] placeholder:text-[#707A72] focus:border-[#B7F34A] focus:outline-none"
            />
            <p className="text-[11px] text-[#707A72]">
              {t(
                'Used naturally on initial greetings—never repeated unnecessarily in ongoing chats.',
                'শুধু কথোপকথনের শুরুতে স্বাভাবিকভাবে ব্যবহার হবে—প্রতি মেসেজে পুনরাবৃত্তি হবে না।'
              )}
            </p>
          </div>

          {/* Customer Addressing Style */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#D4DBD5]">
              {t('Customer Addressing Style', 'কাস্টমারকে সম্বোধনের ধরন')}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {addressingOptions.map((opt) => {
                const selected = value.customerAddressingStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ customerAddressingStyle: opt.id })}
                    className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#B7F34A] bg-[#B7F34A]/10'
                        : 'border-white/[0.08] bg-[#121614] hover:border-white/[0.2]'
                    }`}
                  >
                    <span
                      className={`block text-xs font-semibold ${
                        selected ? 'text-[#B7F34A]' : 'text-[#F5F7F2]'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="block text-[10px] text-[#707A72] truncate">{opt.hint}</span>
                  </button>
                );
              })}
            </div>
            {value.customerAddressingStyle === 'custom' && (
              <input
                type="text"
                maxLength={150}
                value={value.customAddressingStyle}
                onChange={(e) => update({ customAddressingStyle: e.target.value })}
                placeholder={t(
                  'e.g. Call customers "Brother/Sister" or "Bhaiya/Apu"',
                  'যেমন: কাস্টমারকে "ভাইয়া/আপু" বলে সম্বোধন করো'
                )}
                className="w-full mt-2 rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2 text-xs text-[#F5F7F2] placeholder:text-[#707A72] focus:border-[#B7F34A] focus:outline-none"
              />
            )}
          </div>
        </div>

        {/* Special Instructions */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <label
              htmlFor="mb-special-instructions"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4DBD5]"
            >
              <Sparkles size={12} className="text-[#B7F34A]" />
              <span>{t('Special Instructions (Optional)', 'বিশেষ নির্দেশনা (ঐচ্ছিক)')}</span>
            </label>
            <span className="text-[10px] font-mono text-[#707A72]">
              {value.specialInstructions.length}/1200
            </span>
          </div>
          <textarea
            id="mb-special-instructions"
            rows={4}
            maxLength={1200}
            value={value.specialInstructions}
            onChange={(e) => update({ specialInstructions: e.target.value })}
            placeholder={t(
              'Example:\n- Always be polite and concise.\n- Ask for preferred size/color before confirming an order.\n- Never guess prices—if a product price is not listed, politely inform the customer that our team will confirm shortly.',
              'উদাহরণ:\n- সবসময় মার্জিত ও সংক্ষিপ্ত উত্তর দাও।\n- অর্ডার নেওয়ার আগে পছন্দের সাইজ ও কালার জিজ্ঞাসা করো।\n- কোনো প্রোডাক্টের দাম লিস্টে না থাকলে অনুমান করে দাম বলবে না।'
            )}
            className="w-full rounded-xl border border-white/[0.1] bg-[#121614] px-3.5 py-3 text-xs text-[#F5F7F2] placeholder:text-[#707A72] leading-relaxed focus:border-[#B7F34A] focus:outline-none resize-y"
          />
          <p className="text-[11px] text-[#707A72]">
            {t(
              'Your assistant follows these instructions while strictly preserving factual accuracy, tenant isolation, and safety boundaries.',
              'আপনার অ্যাসিস্ট্যান্ট এই নির্দেশনাগুলো অনুসরণ করবে এবং কখনোই ভুল তথ্য বা অন্য ব্যবসার তথ্য দেবে না।'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
          <span className="text-[11px] text-[#A1AAA2]">
            {dirty
              ? t(
                  'Unsaved changes · Test live in AI Preview below or save to apply to Messenger, Comments & WhatsApp.',
                  'অসংরক্ষিত পরিবর্তন রয়েছে · নিচে লাইভ প্রিভিউতে টেস্ট করুন অথবা সেভ করে সব চ্যানেলে চালু করুন।'
                )
              : t(
                  'Synced with Firestore Vault & live channels.',
                  'ভল্ট এবং সব লাইভ চ্যানেলের সাথে সিঙ্ক করা আছে।'
                )}
          </span>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="min-h-[40px] rounded-xl glossy-btn px-5 py-2 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={13} className="animate-spin text-black" />
            ) : (
              <Save size={13} />
            )}
            <span>
              {saving
                ? t('Saving...', 'সেভ হচ্ছে...')
                : t('Save Personality & Style', 'পার্সোনালিটি ও স্টাইল সেভ করুন')}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};

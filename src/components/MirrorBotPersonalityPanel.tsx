import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Save,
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
  const [showAdvanced, setShowAdvanced] = useState(false);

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

  const selectedPersonality =
    personalityOptions.find((opt) => opt.id === value.personality) || personalityOptions[0];

  const lengthOptions: Array<{ id: MirrorBotReplyLength; label: string }> = [
    { id: 'short', label: t('Short', 'সংক্ষিপ্ত') },
    { id: 'balanced', label: t('Balanced', 'ব্যালেন্সড') },
    { id: 'detailed', label: t('Detailed', 'বিস্তারিত') },
  ];

  const languageOptions: Array<{ id: MirrorBotLanguagePreference; label: string }> = [
    { id: 'auto_detect', label: t('Auto', 'অটো') },
    { id: 'bangla', label: t('Bangla', 'বাংলা') },
    { id: 'english', label: t('English', 'ইংরেজি') },
    { id: 'banglish', label: t('Banglish', 'বাংলিশ') },
    { id: 'custom', label: t('Custom', 'কাস্টম') },
  ];

  const emojiOptions: Array<{ id: MirrorBotEmojiStyle; label: string }> = [
    { id: 'none', label: t('None', 'ছাড়া') },
    { id: 'minimal', label: t('Minimal', 'সীমিত') },
    { id: 'natural', label: t('Natural', 'স্বাভাবিক') },
  ];

  const addressingOptions: Array<{ id: MirrorBotAddressingStyle; label: string }> = [
    { id: 'formal', label: t('Formal', 'ফরমাল') },
    { id: 'friendly', label: t('Friendly', 'বন্ধুত্বপূর্ণ') },
    { id: 'casual', label: t('Casual', 'ক্যাজুয়াল') },
    { id: 'custom', label: t('Custom', 'কাস্টম') },
  ];

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#121614] p-4 sm:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-white/[0.07]">
        <div>
          <h2 className="font-display text-base font-bold text-[#F5F7F2]">
            {t('AI Style & Tone', 'এআই স্টাইল ও টোন')}
          </h2>
          <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
            {t(
              'Choose how your assistant speaks across Messenger, Facebook comments, and WhatsApp.',
              'মেসেঞ্জার, ফেসবুক কমেন্ট ও হোয়াটসঅ্যাপে আপনার বট কীভাবে কথা বলবে তা ঠিক করুন।'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {saving ? <Loader2 size={13} className="animate-spin text-black" /> : <Save size={13} />}
          <span>
            {saving
              ? t('Saving...', 'সেভ হচ্ছে...')
              : dirty
                ? t('Save Changes', 'পরিবর্তন সেভ করুন')
                : t('Save Style', 'স্টাইল সেভ করুন')}
          </span>
        </button>
      </div>

      {savedNotice && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
            savedNotice.type === 'success'
              ? 'border-[#B7F34A]/30 bg-[#B7F34A]/[0.06] text-[#D9F99D]'
              : 'border-red-500/35 bg-red-500/[0.08] text-red-200'
          }`}
        >
          <CheckCircle2
            size={14}
            className={
              savedNotice.type === 'success' ? 'text-[#B7F34A] shrink-0' : 'text-red-400 shrink-0'
            }
          />
          <span>{savedNotice.text}</span>
        </div>
      )}

      {/* 4 Essential Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {/* 1. Personality */}
        <div className="space-y-1.5">
          <label htmlFor="mb-personality-select" className="block text-xs font-medium text-[#D4DBD5]">
            {t('Personality', 'পার্সোনালিটি')}
          </label>
          <select
            id="mb-personality-select"
            value={value.personality}
            onChange={(e) =>
              update({ personality: e.target.value as MirrorBotPersonalityPreset })
            }
            className="w-full min-h-[44px] sm:min-h-[40px] rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2 text-base sm:text-sm text-[#F5F7F2] focus:border-[#B7F34A] focus:outline-none"
          >
            {personalityOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.title}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-[#7E8880]">{selectedPersonality.desc}</p>
        </div>

        {/* 2. Reply Language */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#D4DBD5]">
            {t('Reply Language', 'রিপ্লাইয়ের ভাষা')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {languageOptions.map((opt) => {
              const active = value.languagePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ languagePreference: opt.id })}
                  className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'border-[#B7F34A] bg-[#B7F34A]/15 text-[#B7F34A] font-semibold'
                      : 'border-white/[0.09] bg-[#0B0D0C] text-[#9AA49C] hover:text-[#F5F7F2]'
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
              placeholder={t('e.g. Arabic & English, Hindi...', 'যেমন: আরবি ও ইংরেজি...')}
              className="w-full mt-2 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
          )}
        </div>

        {/* 3. Reply Length */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#D4DBD5]">
            {t('Reply Length', 'রিপ্লাইয়ের দৈর্ঘ্য')}
          </span>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-1">
            {lengthOptions.map((opt) => {
              const active = value.replyLength === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ replyLength: opt.id })}
                  className={`min-h-[34px] rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#B7F34A] text-[#0B0D0C] font-semibold'
                      : 'text-[#9AA49C] hover:text-[#F5F7F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Emoji Style */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[#D4DBD5]">
            {t('Emoji Style', 'ইমোজি ব্যবহার')}
          </span>
          <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-1">
            {emojiOptions.map((opt) => {
              const active = value.emojiStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ emojiStyle: opt.id })}
                  className={`min-h-[34px] rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#B7F34A] text-[#0B0D0C] font-semibold'
                      : 'text-[#9AA49C] hover:text-[#F5F7F2]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Conditional Custom Personality Textarea */}
      {value.personality === 'custom' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="mb-custom-personality" className="font-medium text-[#D4DBD5]">
              {t('Custom Personality Description', 'কাস্টম পার্সোনালিটি বিবরণ')}
            </label>
            <span className="font-mono text-[11px] text-[#7E8880] tabular-nums">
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
              'Describe how your assistant should sound...',
              'আপনার বট কীভাবে কথা বলবে তা সংক্ষেপে লিখুন...'
            )}
            className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none resize-y"
          />
        </div>
      )}

      {/* Collapsible Advanced Settings */}
      <div className="pt-2 border-t border-white/[0.06]">
        <button
          type="button"
          onClick={() => setShowAdvanced((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs text-[#9AA49C] hover:text-[#F5F7F2] transition-colors cursor-pointer"
        >
          {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          <span>
            {t(
              'Advanced settings (Greeting, Addressing, Special Rules)',
              'অ্যাডভান্সড সেটিংস (শুভেচ্ছা, সম্বোধন ও বিশেষ নির্দেশনা)'
            )}
          </span>
        </button>

        {showAdvanced && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Greeting Style */}
              <div className="space-y-1.5">
                <label htmlFor="mb-greeting-style" className="block text-xs font-medium text-[#D4DBD5]">
                  {t('Greeting Message (Optional)', 'শুভেচ্ছা বার্তা (ঐচ্ছিক)')}
                </label>
                <input
                  id="mb-greeting-style"
                  type="text"
                  maxLength={300}
                  value={value.greetingStyle}
                  onChange={(e) => update({ greetingStyle: e.target.value })}
                  placeholder={t(
                    'e.g. Assalamu Alaikum! Welcome to our shop.',
                    'যেমন: আসসালামু আলাইকুম! আমাদের শপে স্বাগতম।'
                  )}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                />
              </div>

              {/* Addressing Style */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#D4DBD5]">
                  {t('Customer Addressing', 'কাস্টমারকে সম্বোধন')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {addressingOptions.map((opt) => {
                    const active = value.customerAddressingStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update({ customerAddressingStyle: opt.id })}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#B7F34A] bg-[#B7F34A]/15 text-[#B7F34A] font-semibold'
                            : 'border-white/[0.09] bg-[#0B0D0C] text-[#9AA49C] hover:text-[#F5F7F2]'
                        }`}
                      >
                        {opt.label}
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
                    placeholder={t('e.g. Call customers Bhaiya/Apu', 'যেমন: ভাইয়া বা আপু বলে সম্বোধন')}
                    className="w-full mt-2 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                  />
                )}
              </div>
            </div>

            {/* Special Instructions */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="mb-special-instructions" className="font-medium text-[#D4DBD5]">
                  {t('Special Instructions (Optional)', 'বিশেষ নির্দেশনা (ঐচ্ছিক)')}
                </label>
                <span className="font-mono text-[11px] text-[#7E8880] tabular-nums">
                  {value.specialInstructions.length}/1200
                </span>
              </div>
              <textarea
                id="mb-special-instructions"
                rows={3}
                maxLength={1200}
                value={value.specialInstructions}
                onChange={(e) => update({ specialInstructions: e.target.value })}
                placeholder={t(
                  'e.g. Always ask for size and delivery address before confirming an order.',
                  'যেমন: অর্ডার কনফার্ম করার আগে সাইজ ও ডেলিভারি ঠিকানা জেনে নেবে।'
                )}
                className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] leading-relaxed focus:border-[#B7F34A] focus:outline-none resize-y"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

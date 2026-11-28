import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Plus,
  Save,
  Trash2,
  Wand2,
} from 'lucide-react';
import { useLanguage } from '../utils/i18n';

interface MirrorBotBusinessSetupProps {
  businessName: string;
  onChangeBusinessName: (v: string) => void;
  botName: string;
  onChangeBotName: (v: string) => void;
  websiteUrl: string;
  onChangeWebsiteUrl: (v: string) => void;
  businessDescription: string;
  onChangeBusinessDescription: (v: string) => void;
  businessCategory: string;
  onChangeBusinessCategory: (v: string) => void;
  contactInformation: string;
  onChangeContactInformation: (v: string) => void;
  botDescription: string;
  onChangeBotDescription: (v: string) => void;
  workPoints: string[];
  onChangeWorkPoints: (next: string[]) => void;
  suggestingNames: boolean;
  suggestedNames: string[];
  onSuggestBotNames: () => void;
  savingBusiness: boolean;
  businessDirty: boolean;
  botNameSyncState?: 'idle' | 'syncing' | 'synced';
  onSaveBusiness: (e: React.FormEvent) => void;
  knowledgeSlot: React.ReactNode;
}

export const MirrorBotBusinessSetup: React.FC<MirrorBotBusinessSetupProps> = ({
  businessName,
  onChangeBusinessName,
  botName,
  onChangeBotName,
  websiteUrl,
  onChangeWebsiteUrl,
  businessDescription,
  onChangeBusinessDescription,
  businessCategory,
  onChangeBusinessCategory,
  contactInformation,
  onChangeContactInformation,
  botDescription,
  onChangeBotDescription,
  workPoints,
  onChangeWorkPoints,
  suggestingNames,
  suggestedNames,
  onSuggestBotNames,
  savingBusiness,
  businessDirty,
  botNameSyncState = 'idle',
  onSaveBusiness,
  knowledgeSlot,
}) => {
  const { t } = useLanguage();
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#121614] divide-y divide-white/[0.08]">
      {/* Part 1: Business Identity */}
      <form onSubmit={onSaveBusiness} className="p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#F5F7F2]">
              {t('Business Identity', 'ব্যবসার পরিচয়')}
            </h2>
            <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
              {t(
                'Tell Mirror Bot who you are so replies sound like your own business.',
                'আপনার ব্যবসা ও বটের মূল তথ্য দিন যাতে প্রতিটি রিপ্লাই আপনার ব্র্যান্ডের মতো শোনায়।'
              )}
            </p>
          </div>

          <button
            type="submit"
            disabled={savingBusiness}
            className="w-full sm:w-auto min-h-[44px] sm:min-h-[38px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {savingBusiness ? (
              <Loader2 size={13} className="animate-spin text-black" />
            ) : (
              <Save size={13} />
            )}
            <span>
              {savingBusiness
                ? t('Saving...', 'সেভ হচ্ছে...')
                : businessDirty
                  ? t('Save Changes', 'পরিবর্তন সেভ করুন')
                  : t('Save Info', 'তথ্য সেভ করুন')}
            </span>
          </button>
        </div>

        {/* Essential 4 Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="mb-biz-name"
              className="block text-xs font-medium text-[#D4DBD5] mb-1.5"
            >
              {t('Business Name', 'ব্যবসার নাম')}
            </label>
            <input
              id="mb-biz-name"
              type="text"
              required
              maxLength={100}
              value={businessName}
              onChange={(e) => onChangeBusinessName(e.target.value)}
              placeholder={t('e.g. Dhaka Craft House', 'যেমন: ঢাকা ক্রাফট হাউস')}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="mb-bot-name"
                className="text-xs font-medium text-[#D4DBD5]"
              >
                {t('AI Assistant Name', 'বটের নাম')}
              </label>
              <button
                type="button"
                onClick={onSuggestBotNames}
                disabled={suggestingNames}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B7F34A] hover:underline cursor-pointer disabled:opacity-60"
              >
                {suggestingNames ? (
                  <Loader2 size={11} className="animate-spin" />
                ) : (
                  <Wand2 size={11} />
                )}
                <span>{t('Suggest', 'সাজেশন')}</span>
              </button>
            </div>
            <input
              id="mb-bot-name"
              type="text"
              maxLength={50}
              value={botName}
              onChange={(e) => onChangeBotName(e.target.value)}
              placeholder={t('e.g. Mira, Support Assistant', 'যেমন: মীরা, সাপোর্ট অ্যাসিস্ট্যান্ট')}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
            <p className="mt-1.5 text-[11px] text-[#7E8880]">
              {botNameSyncState === 'syncing' ? (
                <span className="text-[#B7F34A]">
                  {t('Syncing new bot name to AI...', 'নতুন বটের নাম এআই-তে সেট হচ্ছে...')}
                </span>
              ) : botNameSyncState === 'synced' ? (
                <span className="text-[#B7F34A]">
                  {t(
                    'Updated! AI now uses this name automatically.',
                    'সেট হয়ে গেছে! এআই এখন অটোমেটিক এই নামেই রিপ্লাই দেবে।'
                  )}
                </span>
              ) : (
                t(
                  'Changing this name automatically updates your live AI assistant.',
                  'নাম পরিবর্তন করলেই অটোমেটিক আপনার এআই এই নামে সেট হয়ে যাবে।'
                )
              )}
            </p>
            {suggestedNames.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {suggestedNames.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => onChangeBotName(name)}
                    className="rounded-md border border-white/[0.1] bg-[#0B0D0C] hover:border-[#B7F34A]/60 px-2.5 py-1 text-[11px] text-[#D4DBD5] cursor-pointer"
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="mb-biz-website"
              className="block text-xs font-medium text-[#D4DBD5] mb-1.5"
            >
              {t('Business Website (Optional)', 'ওয়েবসাইট (ঐচ্ছিক)')}
            </label>
            <input
              id="mb-biz-website"
              type="text"
              inputMode="url"
              maxLength={300}
              value={websiteUrl}
              onChange={(e) => onChangeWebsiteUrl(e.target.value)}
              placeholder="https://yourbusiness.com"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="mb-biz-contact-quick"
              className="block text-xs font-medium text-[#D4DBD5] mb-1.5"
            >
              {t('Phone / Contact Info (Optional)', 'ফোন বা যোগাযোগ (ঐচ্ছিক)')}
            </label>
            <input
              id="mb-biz-contact-quick"
              type="text"
              maxLength={300}
              value={contactInformation}
              onChange={(e) => onChangeContactInformation(e.target.value)}
              placeholder={t('e.g. 017XXXXXXXX, Dhaka', 'যেমন: ০১৭XXXXXXXX, ঢাকা')}
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="mb-biz-desc"
            className="block text-xs font-medium text-[#D4DBD5] mb-1.5"
          >
            {t('Short Business Description', 'ব্যবসার সংক্ষিপ্ত বিবরণ')}
          </label>
          <textarea
            id="mb-biz-desc"
            rows={2}
            maxLength={1000}
            value={businessDescription}
            onChange={(e) => onChangeBusinessDescription(e.target.value)}
            placeholder={t(
              'What products or services do you sell?',
              'আপনি কী পণ্য বা সার্ভিস বিক্রি করেন তা ১–২ লাইনে লিখুন।'
            )}
            className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none resize-y"
          />
        </div>

        {/* Collapsible More Details */}
        <div>
          <button
            type="button"
            onClick={() => setShowMoreDetails((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs text-[#9AA49C] hover:text-[#F5F7F2] transition-colors cursor-pointer"
          >
            {showMoreDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            <span>
              {t('More details (Category, Bot role, Key highlights)', 'আরও তথ্য (ক্যাটাগরি, বটের ভূমিকা, মূল পয়েন্ট)')}
            </span>
          </button>

          {showMoreDetails && (
            <div className="mt-4 pt-4 border-t border-white/[0.06] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D4DBD5] mb-1.5">
                    {t('Business Category', 'ব্যবসার ক্যাটাগরি')}
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={businessCategory}
                    onChange={(e) => onChangeBusinessCategory(e.target.value)}
                    placeholder={t('e.g. Fashion, Electronics, Clinic', 'যেমন: ফ্যাশন, ইলেকট্রনিক্স, সার্ভিস')}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D4DBD5] mb-1.5">
                    {t('Assistant Role Description', 'অ্যাসিস্ট্যান্টের ভূমিকা')}
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={botDescription}
                    onChange={(e) => onChangeBotDescription(e.target.value)}
                    placeholder={t(
                      'e.g. Helps customers check prices and place orders',
                      'যেমন: কাস্টমারদের দাম জানাতে ও অর্ডার নিতে সাহায্য করে'
                    )}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#D4DBD5]">
                    {t('Key Products & Services', 'প্রধান পণ্য ও সার্ভিস')}
                  </label>
                  {workPoints.length < 8 && (
                    <button
                      type="button"
                      onClick={() => onChangeWorkPoints([...workPoints, ''])}
                      className="inline-flex items-center gap-1 text-xs text-[#B7F34A] hover:underline cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>{t('Add line', 'লাইন যোগ করুন')}</span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {workPoints.map((pt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={140}
                        value={pt}
                        onChange={(e) => {
                          const next = [...workPoints];
                          next[idx] = e.target.value;
                          onChangeWorkPoints(next);
                        }}
                        placeholder={
                          idx === 0
                            ? t('e.g. Premium sneakers (৳1,500–৳4,500)', 'যেমন: প্রিমিয়াম স্নিকার্স (৳১,৫০০–৳৪,৫০০)')
                            : t('e.g. Nationwide home delivery', 'যেমন: সারাদেশে হোম ডেলিভারি')
                        }
                        className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                      />
                      {workPoints.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onChangeWorkPoints(workPoints.filter((_, i) => i !== idx))}
                          className="p-2 text-[#7E8880] hover:text-red-400 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </form>

      {/* Part 2: Business Knowledge (cleanly integrated below via hairline divider) */}
      <div className="p-4 sm:p-6">{knowledgeSlot}</div>
    </div>
  );
};

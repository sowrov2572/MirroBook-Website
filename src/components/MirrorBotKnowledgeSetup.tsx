import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  MirrorBotKnowledgeCategory,
  MirrorBotKnowledgeItem,
  MirrorBotKnowledgeSource,
} from '../types';
import { useLanguage } from '../utils/i18n';

type KnowledgeSubTab = 'manual' | 'website' | 'ai' | 'items';

interface ExtractedWebsiteIdentity {
  businessName: string;
  businessDescription: string;
  businessCategory: string;
  contactInformation: string;
  websiteUrl: string;
}

interface MirrorBotKnowledgeSetupProps {
  knowledgeText: string;
  onChangeKnowledgeText: (val: string) => void;
  knowledgeDirty: boolean;
  savingKnowledge: boolean;
  onSaveIntegratedData: () => void;
  structuringKnowledge: boolean;
  onStructureFromData: () => void;
  // Website Import
  websiteUrlInput: string;
  onChangeWebsiteUrlInput: (val: string) => void;
  importedWebsiteUrl: string;
  websiteKnowledgeText: string;
  onChangeWebsiteKnowledgeText: (val: string) => void;
  websiteKnowledgeDirty: boolean;
  savingWebsiteKnowledge: boolean;
  onSaveEditedWebsiteKnowledge: () => void;
  websiteImportedAtLabel: string;
  websitePagesCrawled: number;
  importingWebsite: boolean;
  clearingWebsite: boolean;
  websiteImportStatus: { type: 'success' | 'error'; text: string } | null;
  onImportWebsite: (e?: React.FormEvent) => void;
  onClearWebsiteKnowledge: () => void;
  extractedWebsiteIdentity: ExtractedWebsiteIdentity | null;
  applyingWebsiteIdentity: boolean;
  onApplyExtractedWebsiteIdentity: () => void;
  onDismissExtractedWebsiteIdentity: () => void;
  // AI Generate & Auto-Learn
  autoLearnKnowledge: boolean;
  onToggleAutoLearn: () => void;
  aiTopicFocus: string;
  onChangeAiTopicFocus: (val: string) => void;
  generatingKnowledge: boolean;
  onAiGenerateNewData: () => void;
  // Structured Items
  knowledgeItems: MirrorBotKnowledgeItem[];
  deletingCardId: string | null;
  onUpdateKnowledgeItem?: (
    id: string,
    updates: { title: string; category: MirrorBotKnowledgeCategory; content: string }
  ) => Promise<void> | void;
  onDeleteKnowledgeItem: (id: string) => void;
  showAddCardForm: boolean;
  onToggleAddCardForm: () => void;
  newCardTitle: string;
  onChangeNewCardTitle: (val: string) => void;
  newCardCategory: MirrorBotKnowledgeCategory;
  onChangeNewCardCategory: (val: MirrorBotKnowledgeCategory) => void;
  newCardContent: string;
  onChangeNewCardContent: (val: string) => void;
  onAddManualCard: (e: React.FormEvent) => void;
}

export const MirrorBotKnowledgeSetup: React.FC<MirrorBotKnowledgeSetupProps> = ({
  knowledgeText,
  onChangeKnowledgeText,
  knowledgeDirty,
  savingKnowledge,
  onSaveIntegratedData,
  structuringKnowledge,
  onStructureFromData,
  websiteUrlInput,
  onChangeWebsiteUrlInput,
  importedWebsiteUrl,
  websiteKnowledgeText,
  onChangeWebsiteKnowledgeText,
  websiteKnowledgeDirty,
  savingWebsiteKnowledge,
  onSaveEditedWebsiteKnowledge,
  websiteImportedAtLabel,
  websitePagesCrawled,
  importingWebsite,
  clearingWebsite,
  websiteImportStatus,
  onImportWebsite,
  onClearWebsiteKnowledge,
  extractedWebsiteIdentity,
  applyingWebsiteIdentity,
  onApplyExtractedWebsiteIdentity,
  onDismissExtractedWebsiteIdentity,
  autoLearnKnowledge,
  onToggleAutoLearn,
  aiTopicFocus,
  onChangeAiTopicFocus,
  generatingKnowledge,
  onAiGenerateNewData,
  knowledgeItems,
  deletingCardId,
  onUpdateKnowledgeItem,
  onDeleteKnowledgeItem,
  showAddCardForm,
  onToggleAddCardForm,
  newCardTitle,
  onChangeNewCardTitle,
  newCardCategory,
  onChangeNewCardCategory,
  newCardContent,
  onChangeNewCardContent,
  onAddManualCard,
}) => {
  const { isBn, t } = useLanguage();
  const [activeMode, setActiveMode] = useState<KnowledgeSubTab>('manual');
  const [showWebsiteText, setShowWebsiteText] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<MirrorBotKnowledgeCategory>('general');
  const [editContent, setEditContent] = useState('');
  const [savingEditId, setSavingEditId] = useState<string | null>(null);

  const startEditingItem = (item: MirrorBotKnowledgeItem) => {
    setEditingItemId(item.id);
    setEditTitle(item.title);
    setEditCategory(item.category);
    setEditContent(item.content);
  };

  const cancelEditingItem = () => {
    setEditingItemId(null);
    setEditTitle('');
    setEditContent('');
  };

  const handleSaveItemEdit = async (e: React.FormEvent, itemId: string) => {
    e.preventDefault();
    if (!onUpdateKnowledgeItem || !editTitle.trim() || !editContent.trim()) return;
    setSavingEditId(itemId);
    try {
      await onUpdateKnowledgeItem(itemId, {
        title: editTitle.trim().slice(0, 100),
        category: editCategory,
        content: editContent.trim().slice(0, 500),
      });
      setEditingItemId(null);
    } finally {
      setSavingEditId(null);
    }
  };

  const getCategoryLabel = (cat: MirrorBotKnowledgeCategory) => {
    switch (cat) {
      case 'product':
        return t('Product / Price', 'পণ্য / দাম');
      case 'faq':
        return t('FAQ', 'সাধারণ প্রশ্ন');
      case 'policy':
        return t('Policy', 'পলিসি');
      case 'offer':
        return t('Offer', 'অফার');
      default:
        return t('General', 'সাধারণ');
    }
  };

  const getSourceLabel = (src: MirrorBotKnowledgeSource) => {
    switch (src) {
      case 'website_import':
        return t('Website', 'ওয়েবসাইট');
      case 'ai_generated':
        return t('AI Generated', 'এআই তৈরি');
      case 'ai_structured':
        return t('Structured', 'সাজানো');
      case 'auto_learned':
        return t('Auto-Learned', 'অটো-লার্নড');
      default:
        return t('Manual', 'ম্যানুয়াল');
    }
  };

  const modeTabs: Array<{ id: KnowledgeSubTab; label: string }> = [
    { id: 'manual', label: t('Manual Info', 'ব্যবসার তথ্য লিখুন') },
    { id: 'website', label: t('Import Website', 'ওয়েবসাইট ইমপোর্ট') },
    { id: 'ai', label: t('AI Helper', 'এআই সহায়তা') },
    {
      id: 'items',
      label: `${t('Saved Items', 'সেভ করা তথ্য')} (${knowledgeItems.length})`,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-[#F5F7F2]">
            {t('Business Knowledge', 'ব্যবসার তথ্যভাণ্ডার')}
          </h3>
          <p className="text-xs text-[#9AA49C] mt-0.5 leading-relaxed">
            {t(
              'Add your products, prices, delivery rules, or website—Mirror Bot replies directly from this data.',
              'আপনার পণ্য, দাম, ডেলিভারি নিয়ম বা ওয়েবসাইট যোগ করুন—মিরর বট সরাসরি এখান থেকেই উত্তর দেবে।'
            )}
          </p>
        </div>

        {/* Clean segmented mode selector (horizontally scrollable on narrow phones) */}
        <div className="flex w-full sm:w-auto items-center gap-1 overflow-x-auto no-scrollbar flex-nowrap rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-1">
          {modeTabs.map((tab) => {
            const active = activeMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveMode(tab.id)}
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
      </div>

      {/* Mode 1: Manual Info */}
      {activeMode === 'manual' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="mb-knowledge-textarea" className="text-[#D4DBD5] font-medium">
              {t('Products, prices, delivery & FAQs', 'পণ্য, দাম, ডেলিভারি ও সাধারণ প্রশ্নোত্তর')}
            </label>
            <span className="font-mono text-[11px] text-[#7E8880] tabular-nums">
              {knowledgeText.length}/8000
            </span>
          </div>

          <textarea
            id="mb-knowledge-textarea"
            rows={6}
            maxLength={8000}
            value={knowledgeText}
            onChange={(e) => onChangeKnowledgeText(e.target.value)}
            placeholder={t(
              'Example:\n- Running Sneakers: ৳2,450 (Sizes 40–44)\n- Inside Dhaka delivery: ৳70 (24h), Outside Dhaka: ৳130\n- Cash on delivery available. Exchange within 3 days.',
              'উদাহরণ:\n- প্রিমিয়াম স্নিকার্স: ৳২,৪৫০ (সাইজ ৪০–৪৪)\n- ঢাকার ভিতরে ডেলিভারি: ৳৭০, ঢাকার বাইরে: ৳১৩০\n- ক্যাশ অন ডেলিভারি আছে। ৩ দিনের মধ্যে এক্সচেঞ্জ করা যাবে।'
            )}
            className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-3 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] leading-relaxed focus:border-[#B7F34A] focus:outline-none resize-y"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onSaveIntegratedData}
                disabled={savingKnowledge}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {savingKnowledge ? (
                  <Loader2 size={13} className="animate-spin text-black" />
                ) : (
                  <Save size={13} />
                )}
                <span>
                  {savingKnowledge
                    ? t('Saving...', 'সেভ হচ্ছে...')
                    : t('Save Knowledge', 'তথ্য সেভ করুন')}
                </span>
              </button>

              <button
                type="button"
                onClick={onStructureFromData}
                disabled={structuringKnowledge || !knowledgeText.trim()}
                className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] rounded-lg border border-white/[0.12] bg-[#0B0D0C] hover:border-[#B7F34A]/50 px-3.5 py-2 text-xs font-medium text-[#D4DBD5] hover:text-[#F5F7F2] inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {structuringKnowledge ? (
                  <Loader2 size={13} className="animate-spin text-[#B7F34A]" />
                ) : (
                  <Wand2 size={13} className="text-[#B7F34A]" />
                )}
                <span>
                  {structuringKnowledge
                    ? t('Organizing...', 'সাজানো হচ্ছে...')
                    : t('Organize into Items', 'আইটেমে সাজান')}
                </span>
              </button>
            </div>

            {knowledgeDirty && (
              <span className="text-xs text-amber-300">
                {t('Unsaved changes', 'অসংরক্ষিত পরিবর্তন')}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Mode 2: Import Website */}
      {activeMode === 'website' && (
        <div className="space-y-3.5">
          <form onSubmit={onImportWebsite} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              inputMode="url"
              maxLength={300}
              value={websiteUrlInput}
              onChange={(e) => onChangeWebsiteUrlInput(e.target.value)}
              disabled={importingWebsite}
              placeholder="https://yourbusiness.com"
              className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={importingWebsite || !websiteUrlInput.trim()}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {importingWebsite ? (
                <>
                  <Loader2 size={13} className="animate-spin text-black" />
                  <span>{t('Importing...', 'ইমপোর্ট হচ্ছে...')}</span>
                </>
              ) : (
                <>
                  <Globe size={13} />
                  <span>
                    {importedWebsiteUrl
                      ? t('Re-import Website', 'আবার ইমপোর্ট করুন')
                      : t('Import Website', 'ওয়েবসাইট ইমপোর্ট করুন')}
                  </span>
                </>
              )}
            </button>
          </form>

          {websiteImportStatus && (
            <div
              className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                websiteImportStatus.type === 'success'
                  ? 'border-[#B7F34A]/30 bg-[#B7F34A]/[0.06] text-[#D9F99D]'
                  : 'border-red-500/35 bg-red-500/[0.08] text-red-200'
              }`}
            >
              {websiteImportStatus.type === 'success' ? (
                <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-[#B7F34A]" />
              ) : (
                <AlertCircle size={14} className="shrink-0 mt-0.5 text-red-400" />
              )}
              <span className="leading-relaxed">{websiteImportStatus.text}</span>
            </div>
          )}

          {importedWebsiteUrl && (
            <div className="rounded-lg border border-white/[0.08] bg-[#0B0D0C] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-mono text-[#E4EAE5] break-all sm:truncate sm:max-w-[260px]">
                    {importedWebsiteUrl}
                  </span>
                  {websitePagesCrawled > 0 && (
                    <span className="text-[#9AA49C]">
                      · {isBn ? `${websitePagesCrawled}টি পেজ` : `${websitePagesCrawled} pages`}
                    </span>
                  )}
                  {websiteImportedAtLabel && (
                    <span className="text-[#7E8880]">· {websiteImportedAtLabel}</span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {websiteKnowledgeText && (
                    <button
                      type="button"
                      onClick={() => setShowWebsiteText((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs text-[#B7F34A] hover:underline cursor-pointer"
                    >
                      {showWebsiteText ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      <span>
                        {showWebsiteText
                          ? t('Hide text', 'লুকান')
                          : t('Review & edit', 'রিভিউ ও এডিট')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClearWebsiteKnowledge}
                    disabled={clearingWebsite}
                    className="inline-flex items-center gap-1 text-xs text-[#9AA49C] hover:text-red-300 cursor-pointer disabled:opacity-60"
                  >
                    {clearingWebsite ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Trash2 size={12} />
                    )}
                    <span>{t('Remove', 'মুছুন')}</span>
                  </button>
                </div>
              </div>

              {extractedWebsiteIdentity && (
                <div className="pt-3 border-t border-white/[0.07] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#B7F34A]">
                      {t(
                        'Found business details on website',
                        'ওয়েবসাইটে ব্যবসার পরিচয় পাওয়া গেছে'
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onApplyExtractedWebsiteIdentity}
                        disabled={applyingWebsiteIdentity}
                        className="rounded-md bg-[#B7F34A] px-2.5 py-1 text-[11px] font-bold text-[#0B0D0C] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {applyingWebsiteIdentity ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Check size={11} />
                        )}
                        <span>{t('Apply to Identity', 'আইডেন্টিটিতে যোগ করুন')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDismissExtractedWebsiteIdentity}
                        className="text-[11px] text-[#9AA49C] hover:text-[#F5F7F2] cursor-pointer"
                      >
                        {t('Dismiss', 'বাদ দিন')}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#A1AAA2] leading-relaxed">
                    {[
                      extractedWebsiteIdentity.businessName,
                      extractedWebsiteIdentity.businessCategory,
                      extractedWebsiteIdentity.contactInformation,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              )}

              {showWebsiteText && (
                <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
                  <textarea
                    rows={6}
                    maxLength={10000}
                    value={websiteKnowledgeText}
                    onChange={(e) => onChangeWebsiteKnowledgeText(e.target.value)}
                    className="w-full rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2.5 text-base sm:text-xs text-[#D4DBD5] leading-relaxed focus:border-[#B7F34A] focus:outline-none resize-y"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono text-[#7E8880] tabular-nums">
                      {websiteKnowledgeText.length}/10000
                    </span>
                    <button
                      type="button"
                      onClick={onSaveEditedWebsiteKnowledge}
                      disabled={savingWebsiteKnowledge || !websiteKnowledgeDirty}
                      className="min-h-[34px] rounded-lg glossy-btn px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {savingWebsiteKnowledge ? (
                        <Loader2 size={12} className="animate-spin text-black" />
                      ) : (
                        <Save size={12} />
                      )}
                      <span>{t('Save Website Text', 'সেভ করুন')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mode 3: AI Helper */}
      {activeMode === 'ai' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={aiTopicFocus}
              onChange={(e) => onChangeAiTopicFocus(e.target.value)}
              maxLength={140}
              placeholder={t(
                'Optional topic (e.g. delivery policy, return rules, bulk discounts)',
                'ঐচ্ছিক টপিক (যেমন: ডেলিভারি চার্জ, রিটার্ন পলিসি, ডিসকাউন্ট)'
              )}
              className="flex-1 rounded-lg border border-white/[0.1] bg-[#0B0D0C] px-3.5 py-2.5 text-base sm:text-sm text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
            />
            <button
              type="button"
              onClick={onAiGenerateNewData}
              disabled={generatingKnowledge}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-[40px] rounded-lg glossy-btn px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {generatingKnowledge ? (
                <>
                  <Loader2 size={13} className="animate-spin text-black" />
                  <span>{t('Generating...', 'তৈরি হচ্ছে...')}</span>
                </>
              ) : (
                <>
                  <Sparkles size={13} />
                  <span>{t('Generate FAQs', 'প্রশ্নোত্তর তৈরি করুন')}</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#0B0D0C] px-4 py-3">
            <div>
              <p className="text-xs font-medium text-[#F5F7F2]">
                {t('Auto-Learn from Conversations', 'কথোপকথন থেকে অটো-লার্ন')}
              </p>
              <p className="text-[11px] text-[#9AA49C] mt-0.5">
                {t(
                  'Automatically save helpful new Q&A items from live tests.',
                  'লাইভ টেস্ট থেকে নতুন দরকারি প্রশ্নোত্তর নিজে থেকেই সেভ করবে।'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleAutoLearn}
              className={`min-h-[34px] rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                autoLearnKnowledge
                  ? 'border-[#B7F34A]/45 bg-[#B7F34A]/12 text-[#B7F34A]'
                  : 'border-white/[0.12] bg-[#121614] text-[#9AA49C]'
              }`}
            >
              {autoLearnKnowledge ? t('ON', 'চালু') : t('OFF', 'বন্ধ')}
            </button>
          </div>
        </div>
      )}

      {/* Mode 4: Saved Items */}
      {activeMode === 'items' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#9AA49C]">
              {isBn
                ? `মোট ${knowledgeItems.length}টি সেভ করা তথ্য`
                : `${knowledgeItems.length} saved knowledge ${knowledgeItems.length === 1 ? 'item' : 'items'}`}
            </span>
            <button
              type="button"
              onClick={onToggleAddCardForm}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B7F34A] hover:underline cursor-pointer"
            >
              <Plus size={13} />
              <span>{t('Add item', 'নতুন যোগ করুন')}</span>
            </button>
          </div>

          {showAddCardForm && (
            <form
              onSubmit={onAddManualCard}
              className="rounded-lg border border-white/[0.1] bg-[#0B0D0C] p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={newCardTitle}
                  onChange={(e) => onChangeNewCardTitle(e.target.value)}
                  placeholder={t('Title (e.g. Dhaka Delivery Charge)', 'শিরোনাম (যেমন: ঢাকা ডেলিভারি চার্জ)')}
                  className="sm:col-span-8 rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
                />
                <select
                  value={newCardCategory}
                  onChange={(e) =>
                    onChangeNewCardCategory(e.target.value as MirrorBotKnowledgeCategory)
                  }
                  className="sm:col-span-4 rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] focus:border-[#B7F34A] focus:outline-none"
                >
                  <option value="product">{t('Product / Price', 'পণ্য / দাম')}</option>
                  <option value="faq">{t('FAQ', 'সাধারণ প্রশ্ন')}</option>
                  <option value="policy">{t('Policy', 'পলিসি')}</option>
                  <option value="offer">{t('Offer', 'অফার')}</option>
                  <option value="general">{t('General', 'সাধারণ')}</option>
                </select>
              </div>
              <textarea
                required
                rows={2}
                maxLength={500}
                value={newCardContent}
                onChange={(e) => onChangeNewCardContent(e.target.value)}
                placeholder={t('Exact answer Mirror Bot should give...', 'মিরর বট যে সঠিক তথ্য দেবে তা লিখুন...')}
                className="w-full rounded-lg border border-white/[0.1] bg-[#121614] px-3 py-2.5 sm:py-2 text-base sm:text-xs text-[#F5F7F2] placeholder:text-[#657068] focus:border-[#B7F34A] focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[34px] rounded-lg glossy-btn px-3.5 py-1.5 text-xs font-bold cursor-pointer"
                >
                  {t('Save Item', 'সেভ করুন')}
                </button>
                <button
                  type="button"
                  onClick={onToggleAddCardForm}
                  className="min-h-[34px] rounded-lg px-3 py-1.5 text-xs text-[#9AA49C] hover:text-[#F5F7F2] cursor-pointer"
                >
                  {t('Cancel', 'বাতিল')}
                </button>
              </div>
            </form>
          )}

          {knowledgeItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/[0.1] bg-[#0B0D0C] px-4 py-8 text-center space-y-1">
              <p className="text-xs font-medium text-[#E4EAE5]">
                {t('No saved items yet', 'এখনো কোনো আইটেম সেভ করা হয়নি')}
              </p>
              <p className="text-xs text-[#7E8880]">
                {t(
                  'Add items manually, import from your website, or use AI Helper.',
                  'ম্যানুয়ালি যোগ করুন, ওয়েবসাইট থেকে ইমপোর্ট করুন বা এআই সহায়তা ব্যবহার করুন।'
                )}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07] rounded-lg border border-white/[0.08] bg-[#0B0D0C] max-h-[380px] overflow-y-auto">
              {knowledgeItems.map((item) => {
                const isEditing = editingItemId === item.id;
                if (isEditing) {
                  return (
                    <form
                      key={item.id}
                      onSubmit={(e) => void handleSaveItemEdit(e, item.id)}
                      className="px-4 py-3 space-y-2.5 bg-[#121614]"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          type="text"
                          required
                          maxLength={100}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="sm:col-span-8 rounded-lg border border-white/[0.12] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F5F7F2] focus:border-[#B7F34A] focus:outline-none"
                        />
                        <select
                          value={editCategory}
                          onChange={(e) =>
                            setEditCategory(e.target.value as MirrorBotKnowledgeCategory)
                          }
                          className="sm:col-span-4 rounded-lg border border-white/[0.12] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F5F7F2] focus:border-[#B7F34A] focus:outline-none"
                        >
                          <option value="product">{t('Product / Price', 'পণ্য / দাম')}</option>
                          <option value="faq">{t('FAQ', 'সাধারণ প্রশ্ন')}</option>
                          <option value="policy">{t('Policy', 'পলিসি')}</option>
                          <option value="offer">{t('Offer', 'অফার')}</option>
                          <option value="general">{t('General', 'সাধারণ')}</option>
                        </select>
                      </div>
                      <textarea
                        required
                        rows={2}
                        maxLength={500}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full rounded-lg border border-white/[0.12] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F5F7F2] focus:border-[#B7F34A] focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={savingEditId === item.id}
                          className="min-h-[32px] rounded-lg glossy-btn px-3 py-1 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                        >
                          {savingEditId === item.id ? (
                            <Loader2 size={12} className="animate-spin text-black" />
                          ) : (
                            <Save size={12} />
                          )}
                          <span>{t('Update', 'আপডেট করুন')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditingItem}
                          className="min-h-[32px] rounded-lg px-2.5 py-1 text-xs text-[#9AA49C] hover:text-[#F5F7F2] cursor-pointer"
                        >
                          {t('Cancel', 'বাতিল')}
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={item.id}
                    className="px-4 py-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="text-xs font-semibold text-[#F5F7F2]">{item.title}</p>
                        <span className="text-[11px] text-[#7E8880]">
                          {getCategoryLabel(item.category)} · {getSourceLabel(item.source)}
                        </span>
                      </div>
                      <p className="text-xs text-[#B8C2BA] leading-relaxed whitespace-pre-wrap break-words">
                        {item.content}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onUpdateKnowledgeItem && (
                        <button
                          type="button"
                          onClick={() => startEditingItem(item)}
                          className="p-1.5 text-[#7E8880] hover:text-[#B7F34A] cursor-pointer"
                          aria-label="Edit item"
                        >
                          <Pencil size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteKnowledgeItem(item.id)}
                        disabled={deletingCardId === item.id}
                        className="p-1.5 text-[#7E8880] hover:text-red-400 cursor-pointer"
                        aria-label="Delete item"
                      >
                        {deletingCardId === item.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

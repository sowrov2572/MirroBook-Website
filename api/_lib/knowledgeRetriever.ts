import type {
  MirrorBotLanguagePreference,
  UnifiedPromptBusinessInput,
} from './aiPromptBuilder.js';

export type DetectedCustomerLanguage = 'bn' | 'banglish' | 'en';

export type KnowledgeChunkType =
  | 'product'
  | 'knowledge_card'
  | 'knowledge_note'
  | 'highlight'
  | 'business_profile'
  | 'website_section';

export interface IndexedKnowledgeChunk {
  id: string;
  type: KnowledgeChunkType;
  category: string;
  title: string;
  content: string;
  priority: 1 | 2; // 1 = Owner manual/profile data, 2 = Website imported reference
  normalizedText: string;
  tokens: Set<string>;
}

export interface RetrievedKnowledgeMatch {
  chunk: IndexedKnowledgeChunk;
  score: number;
  matchedTerms: string[];
}

export interface ShopContactDetails {
  phone: string;
  ownerName: string;
  address: string;
  email: string;
  openingHours: string;
  fallbackContact: string;
}

export interface KnowledgeRetrievalResult {
  isPureGreeting: boolean;
  detectedLanguage: DetectedCustomerLanguage;
  queryIntents: string[];
  matchedChunks: RetrievedKnowledgeMatch[];
  allChunksCount: number;
  hasSubstantialKnowledge: boolean;
  hasStrongMatch: boolean;
  formattedMatchesBlock: string;
  shopContactDetails: ShopContactDetails;
}

const STOP_WORDS = new Set([
  // English stop words
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'she', 'it', 'they', 'them',
  'this', 'that', 'these', 'those', 'do', 'does', 'did', 'can', 'could', 'would', 'should',
  'will', 'shall', 'have', 'has', 'had', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'into', 'about', 'and', 'or', 'but', 'if', 'not', 'no', 'yes',
  'please', 'plz', 'pls', 'thanks', 'thank', 'tell', 'know', 'want', 'need', 'get',
  'hi', 'hello', 'hey', 'dear', 'sir', 'madam', 'bro', 'bhai', 'vai', 'apu',
  // Banglish filler words
  'er', 'ta', 'ti', 'te', 'ke', 'ki', 'kono', 'ekta', 'akta', 'amar', 'amader',
  'apnar', 'apnader', 'tumi', 'tomar', 'tomader', 'ami', 'amra', 'hobe', 'hoy',
  'kore', 'korbo', 'koren', 'den', 'din', 'bolen', 'bolun', 'janan', 'jante', 'chai',
  // Bangla filler words
  'কি', 'কী', 'এর', 'টা', 'টি', 'তে', 'কে', 'কোনো', 'একটা', 'একটি',
  'আমার', 'আমাদের', 'আপনার', 'আপনাদের', 'আমি', 'আমরা', 'হবে', 'হয়', 'হয়',
  'করে', 'করবো', 'করব', 'করেন', 'দেন', 'দিন', 'বলেন', 'বলুন', 'জানান', 'জানতে', 'চাই',
  'আছে', 'নাকি', 'নিয়ে', 'নিয়ে', 'জন্য', 'এবং', 'আর', 'বা', 'থেকে', 'মধ্যে',
]);

const BANGLISH_MARKERS = new Set([
  'koto', 'dam', 'daam', 'ache', 'ase', 'nai', 'thikana', 'kothay', 'kothai',
  'dokan', 'dokane', 'vai', 'bhai', 'vaia', 'bhaia', 'apu', 'apni', 'apnar', 'apnader',
  'kibhabe', 'kivabe', 'lagbe', 'nibo', 'taka', 'tk', 'kemon', 'somoy', 'shomoy',
  'khola', 'bondho', 'chhar', 'char', 'nam', 'naam', 'kinte', 'chai', 'bolen',
  'bolun', 'janan', 'jante', 'pawa', 'jabe', 'hobe', 'korbo', 'assalamu', 'alaikum',
  'salam', 'dhonnobad', 'shukriya', 'deliver', 'charge', 'dhaka', 'bairer',
]);

const GREETING_ONLY_TOKENS = new Set([
  'hi', 'hii', 'hiii', 'hello', 'helo', 'hey', 'heyy', 'yo', 'greetings',
  'good', 'morning', 'afternoon', 'evening', 'night', 'there',
  'assalamu', 'assalam', 'as', 'salam', 'salamu', 'alaikum', 'walaikum', 'aoa', 'slm',
  'bhai', 'vai', 'bro', 'sir', 'madam', 'maam', 'apu', 'dear', 'admin', 'team',
  'হাই', 'হ্যালো', 'হেলো', 'সালাম', 'আসসালামু', 'আলাইকুম', 'শুভ', 'সকাল', 'দুপুর', 'সন্ধ্যা', 'রাত',
  'ভাই', 'ভাইয়া', 'ভাইয়া', 'আপু', 'স্যার', 'কেমন', 'আছেন', 'how', 'are', 'you',
]);

const INTENT_KEYWORDS: Record<string, string[]> = {
  price: [
    'price', 'prices', 'pricing', 'cost', 'rate', 'rates', 'much', 'discount', 'discounts',
    'offer', 'offers', 'sale', 'promo', 'bdt', 'tk', 'taka', 'usd', 'dollar', '৳', '$',
    'dam', 'daam', 'koto', 'chhar', 'char', 'দাম', 'কত', 'টাকা', 'মূল্য', 'ছাড়', 'ছাড়', 'ডিসকাউন্ট', 'অফার',
  ],
  availability: [
    'stock', 'instock', 'available', 'availability', 'size', 'sizes', 'color', 'colour',
    'variant', 'variants', 'ready', 'left', 'ache', 'ase', 'nai', 'pawa', 'স্টক', 'আছে',
    'পাওয়া', 'পাওয়া', 'সাইজ', 'কালার', 'রং', 'এভেইলেবল', 'অ্যাভেইলেবল',
  ],
  product_spec: [
    'spec', 'specs', 'specification', 'specifications', 'detail', 'details', 'feature',
    'features', 'warranty', 'guarantee', 'ram', 'rom', 'storage', 'battery', 'camera',
    'material', 'fabric', 'quality', 'model', 'brand', 'weight', 'dimension', 'original',
    'বিস্তারিত', 'ফিচার', 'স্পেসিফিকেশন', 'ওয়ারেন্টি', 'ওয়ারেন্টি', 'গ্যারান্টি', 'কোয়ালিটি', 'কোয়ালিটি', 'মডেল',
  ],
  location: [
    'address', 'location', 'locations', 'where', 'map', 'shop', 'store', 'branch',
    'showroom', 'office', 'outlet', 'visit', 'thikana', 'kothay', 'kothai', 'dokan',
    'ঠিকানা', 'কোথায়', 'কোথায়', 'লোকেশন', 'দোকান', 'শোরুম', 'অফিস', 'আউটলেট', 'ম্যাপ',
  ],
  contact: [
    'phone', 'mobile', 'call', 'number', 'hotline', 'helpline', 'whatsapp', 'contact',
    'email', 'mail', 'owner', 'proprietor', 'founder', 'manager', 'malik', 'nam',
    'ফোন', 'মোবাইল', 'নাম্বার', 'নম্বর', 'কল', 'যোগাযোগ', 'ইমেইল', 'মেইল', 'মালিক', 'হোয়াটসঅ্যাপ',
  ],
  hours: [
    'open', 'opening', 'close', 'closing', 'closed', 'hours', 'hour', 'time', 'timing',
    'timings', 'schedule', 'friday', 'saturday', 'sunday', 'weekday', 'weekend',
    'khola', 'bondho', 'somoy', 'shomoy', 'খোলা', 'বন্ধ', 'সময়', 'সময়', 'কখন', 'কয়টা', 'কয়টা',
  ],
  delivery: [
    'delivery', 'deliver', 'shipping', 'ship', 'courier', 'cod', 'cash', 'charge',
    'charges', 'inside', 'outside', 'dhaka', 'home', 'days', 'ডেলিভারি', 'কুরিয়ার', 'কুরিয়ার', 'চার্জ', 'ক্যাশ',
  ],
  catalog_browse: [
    'product', 'products', 'item', 'items', 'catalog', 'catalogue', 'menu', 'list',
    'service', 'services', 'sell', 'selling', 'collection', 'collections', 'package',
    'packages', 'প্রোডাক্ট', 'পণ্য', 'সার্ভিস', 'সেবা', 'লিস্ট', 'তালিকা', 'ক্যাটালগ', 'কালেকশন', 'প্যাকেজ',
  ],
  policy: [
    'return', 'returns', 'refund', 'refunds', 'exchange', 'policy', 'policies', 'cancel',
    'cancellation', 'warranty', 'guarantee', 'terms', 'condition', 'conditions', 'replacement',
    'রিটার্ন', 'রিফান্ড', 'পলিসি', 'বাতিল', 'এক্সচেঞ্জ', 'ফেরত', 'বদল', 'শর্ত',
  ],
};

function clean(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[৳$€£]/g, ' price_currency ')
    .replace(/[^\p{L}\p{M}\p{N}\s._+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeText(text: string, keepStopWords = false): string[] {
  const norm = normalizeSearchText(text);
  if (!norm) return [];
  const rawTokens = norm.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const tok of rawTokens) {
    if (tok.length < 2 && !/^\d+$/.test(tok)) continue;
    if (!keepStopWords && STOP_WORDS.has(tok)) continue;
    out.push(tok);
    // Basic Bangla case-suffix stripping (এর, র, ের, টা, টি, গুলো, তে) for better recall
    if (/[\u0980-\u09FF]/.test(tok) && tok.length >= 4) {
      const stripped = tok.replace(/(গুলোর|গুলো|দের|ের|টা|টি|তে|কে|র)$/u, '');
      if (stripped.length >= 2 && stripped !== tok && !STOP_WORDS.has(stripped)) {
        out.push(stripped);
      }
    }
  }
  return out;
}

export function detectCustomerLanguage(
  message: string,
  languagePreference?: MirrorBotLanguagePreference
): DetectedCustomerLanguage {
  if (languagePreference === 'bangla') return 'bn';
  if (languagePreference === 'english') return 'en';
  if (languagePreference === 'banglish') return 'banglish';

  const trimmed = clean(message, 2000);
  if (!trimmed) return 'en';

  // Bengali Unicode range U+0980–U+09FF
  if (/[\u0980-\u09FF]/.test(trimmed)) {
    return 'bn';
  }

  const lowerTokens = normalizeSearchText(trimmed).split(/\s+/).filter(Boolean);
  let banglishHits = 0;
  for (const tok of lowerTokens) {
    if (BANGLISH_MARKERS.has(tok)) {
      banglishHits += 1;
    }
  }
  if (banglishHits >= 1 && (banglishHits >= 2 || lowerTokens.length <= 6)) {
    return 'banglish';
  }

  return 'en';
}

export function isPureGreetingMessage(message: string): boolean {
  const trimmed = clean(message, 400);
  if (!trimmed) return false;
  // Question mark with substantive text is rarely a pure greeting (except "how are you?" / "কেমন আছেন?")
  const rawTokens = normalizeSearchText(trimmed).split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0 || rawTokens.length > 6) return false;

  // If any intent keyword is present, it is NOT a pure greeting
  const intents = detectQueryIntents(trimmed);
  if (intents.length > 0) return false;

  return rawTokens.every((tok) => GREETING_ONLY_TOKENS.has(tok));
}

export function detectQueryIntents(query: string): string[] {
  const lower = query.toLowerCase();
  const tokens = new Set(tokenizeText(query, true));
  const intents: string[] = [];

  for (const [intent, keywords] of Object.entries(INTENT_KEYWORDS)) {
    for (const kw of keywords) {
      if (kw.includes(' ')) {
        if (lower.includes(kw)) {
          intents.push(intent);
          break;
        }
      } else if (tokens.has(kw) || (kw.length >= 3 && lower.includes(kw))) {
        intents.push(intent);
        break;
      }
    }
  }
  return intents;
}

export function extractShopContactDetails(biz: UnifiedPromptBusinessInput): ShopContactDetails {
  const idn = biz.businessIdentity || {};
  const explicitPhone = clean(idn.businessPhone, 60);
  const explicitOwner = clean(idn.ownerName, 100);
  const explicitAddress = clean(idn.shopAddress, 300);
  const explicitEmail = clean(idn.businessEmail, 160);
  const openingHours = clean(idn.openingHours || biz.openingHours, 200);
  const rawContact = clean(idn.contactInformation || biz.contactInformation, 300);
  const supportPhone = clean(biz.supportPhone, 60);

  let phone = explicitPhone;
  let email = explicitEmail;
  let address = explicitAddress;

  // Gently extract real saved phone/email from contactInformation or supportPhone ONLY if actually present
  if (!phone && supportPhone && /[+\d০-৯]{6,}/.test(supportPhone)) {
    phone = supportPhone;
  }
  if (!phone && rawContact) {
    const phoneMatch = rawContact.match(/(?:\+?88)?01[3-9]\d{8}|\+?\d[\d\s\-()]{7,18}\d|[০-৯]{10,14}/);
    if (phoneMatch) {
      phone = phoneMatch[0].trim();
    }
  }
  if (!email && rawContact) {
    const emailMatch = rawContact.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (emailMatch) {
      email = emailMatch[0].trim();
    }
  }

  // Only keep fallbackContact if it carries extra info not already shown in phone/email/address
  let fallbackContact = '';
  if (rawContact) {
    const normalizedRaw = rawContact.toLowerCase();
    const alreadyCovered =
      (phone && normalizedRaw === phone.toLowerCase()) ||
      (email && normalizedRaw === email.toLowerCase()) ||
      (address && normalizedRaw === address.toLowerCase());
    if (!alreadyCovered && !phone && !address && !email) {
      fallbackContact = rawContact;
    }
  }

  return {
    phone,
    ownerName: explicitOwner,
    address,
    email,
    openingHours,
    fallbackContact,
  };
}

function makeChunk(
  id: string,
  type: KnowledgeChunkType,
  category: string,
  title: string,
  content: string,
  priority: 1 | 2
): IndexedKnowledgeChunk | null {
  const cleanTitle = clean(title, 160);
  const cleanContent = clean(content, 900);
  if (!cleanTitle && !cleanContent) return null;
  const combined = `${cleanTitle} ${cleanContent}`.trim();
  return {
    id,
    type,
    category: clean(category, 32).toLowerCase() || 'general',
    title: cleanTitle || 'Business Info',
    content: cleanContent,
    priority,
    normalizedText: normalizeSearchText(combined),
    tokens: new Set(tokenizeText(combined)),
  };
}

/**
 * Splits unstructured business notes (`knowledgeText`) into fine-grained searchable blocks
 * so individual products, prices, FAQs, and policies can be matched accurately.
 */
function splitKnowledgeTextIntoChunks(rawText: string, prefix: string, priority: 1 | 2): IndexedKnowledgeChunk[] {
  const text = clean(rawText, 10000);
  if (!text) return [];

  const chunks: IndexedKnowledgeChunk[] = [];
  const rawParagraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  let idx = 0;
  for (const para of rawParagraphs) {
    const lines = para.split(/\n/).map((l) => l.trim()).filter(Boolean);
    // If paragraph is a list of product/price lines, index each line individually!
    const looksLikeItemList =
      lines.length > 1 &&
      lines.some((l) => /^([-•*▪]|\d+[.)])\s+/.test(l) || /[:—–-]\s*(?:৳|tk|bdt|\$|usd|\d)/i.test(l));

    if (looksLikeItemList) {
      let currentHeader = '';
      for (const line of lines) {
        const cleanLine = line.replace(/^([-•*▪]|\d+[.)])\s+/, '').trim();
        if (!cleanLine) continue;
        // Short header line ending with ':' (e.g. "Products:") applies context to following items
        if (cleanLine.endsWith(':') && cleanLine.length <= 50 && !/\d/.test(cleanLine)) {
          currentHeader = cleanLine.slice(0, -1).trim();
          continue;
        }
        const hasPriceOrStock = /(?:৳|tk|taka|bdt|\$|price|dam|দাম|টাকা|stock|স্টক|size|সাইজ|discount|ছাড়|ছাড়)/i.test(cleanLine);
        const category = hasPriceOrStock ? 'product' : 'general';
        const titlePart = cleanLine.split(/[:—–|]/)[0]?.trim().slice(0, 80) || currentHeader || 'Saved Item';
        const body = currentHeader ? `${currentHeader} — ${cleanLine}` : cleanLine;
        const ch = makeChunk(`${prefix}_${idx++}`, priority === 1 ? 'knowledge_note' : 'website_section', category, titlePart, body, priority);
        if (ch) chunks.push(ch);
      }
    } else {
      // Single coherent paragraph (e.g. FAQ, policy, or multi-line product block)
      if (para.length <= 550) {
        const firstLine = lines[0]?.slice(0, 90) || 'Saved Note';
        const hasPriceOrStock = /(?:৳|tk|taka|bdt|\$|price|dam|দাম|টাকা|stock|স্টক|product|পণ্য)/i.test(para);
        const ch = makeChunk(
          `${prefix}_${idx++}`,
          priority === 1 ? 'knowledge_note' : 'website_section',
          hasPriceOrStock ? 'product' : 'general',
          firstLine,
          para,
          priority
        );
        if (ch) chunks.push(ch);
      } else {
        // Chunk long paragraphs into ~420-char overlapping segments
        for (let offset = 0; offset < para.length; offset += 360) {
          const slice = para.slice(offset, offset + 450).trim();
          if (!slice) continue;
          const ch = makeChunk(
            `${prefix}_${idx++}`,
            priority === 1 ? 'knowledge_note' : 'website_section',
            'general',
            slice.slice(0, 70),
            slice,
            priority
          );
          if (ch) chunks.push(ch);
        }
      }
    }
  }

  return chunks;
}

export function indexBusinessKnowledge(biz: UnifiedPromptBusinessInput): IndexedKnowledgeChunk[] {
  const chunks: IndexedKnowledgeChunk[] = [];
  const contacts = extractShopContactDetails(biz);
  const idn = biz.businessIdentity || {};

  // 1. Structured Product Catalog (Highest priority)
  if (Array.isArray(biz.catalog)) {
    biz.catalog.slice(0, 80).forEach((item, i) => {
      if (!item || !clean(item.name, 120)) return;
      const parts = [
        `Product: ${clean(item.name, 120)}`,
        clean(item.price, 60) ? `Price: ${clean(item.price, 60)}` : '',
        clean(item.category, 60) ? `Category: ${clean(item.category, 60)}` : '',
        clean(item.details, 350) ? `Details: ${clean(item.details, 350)}` : '',
      ].filter(Boolean);
      const ch = makeChunk(`cat_${i}`, 'product', 'product', clean(item.name, 120), parts.join(' | '), 1);
      if (ch) chunks.push(ch);
    });
  }

  // 2. Owner Knowledge Cards & Website Imported Cards
  if (Array.isArray(biz.knowledgeItems)) {
    biz.knowledgeItems.slice(0, 50).forEach((item, i) => {
      if (!item) return;
      const priority: 1 | 2 = item.source === 'website_import' ? 2 : 1;
      const ch = makeChunk(
        `card_${i}`,
        'knowledge_card',
        item.category || 'general',
        item.title,
        item.content,
        priority
      );
      if (ch) chunks.push(ch);
    });
  }

  // 3. Owner Knowledge Notes (granularity-parsed per product/FAQ line)
  if (biz.knowledgeText) {
    chunks.push(...splitKnowledgeTextIntoChunks(biz.knowledgeText, 'note', 1));
  }

  // 4. Work Points / Key Products & Services Highlights
  if (biz.whatYouWorkWith) {
    const lines = biz.whatYouWorkWith
      .split(/\n/)
      .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
      .filter(Boolean);
    lines.forEach((line, i) => {
      const ch = makeChunk(`wp_${i}`, 'highlight', 'product', line.slice(0, 80), line, 1);
      if (ch) chunks.push(ch);
    });
  }

  // 5. Structured Business Profile Facts (Shop Owner, Address, Phone, Email, Hours, Description)
  if (contacts.address) {
    const ch = makeChunk(
      'prof_address',
      'business_profile',
      'location',
      'Shop Address / Location',
      `Shop Address / Location (ঠিকানা): ${contacts.address}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (contacts.phone) {
    const ch = makeChunk(
      'prof_phone',
      'business_profile',
      'contact',
      'Business Phone Number',
      `Business Phone Number (ফোন নাম্বার): ${contacts.phone}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (contacts.ownerName) {
    const ch = makeChunk(
      'prof_owner',
      'business_profile',
      'contact',
      'Shop Owner Name',
      `Shop Owner (দোকানের মালিক): ${contacts.ownerName}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (contacts.email) {
    const ch = makeChunk(
      'prof_email',
      'business_profile',
      'contact',
      'Business Email',
      `Business Email (ইমেইল): ${contacts.email}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (contacts.openingHours) {
    const ch = makeChunk(
      'prof_hours',
      'business_profile',
      'hours',
      'Opening Hours',
      `Opening Hours (খোলা থাকার সময়): ${contacts.openingHours}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (contacts.fallbackContact) {
    const ch = makeChunk(
      'prof_contact',
      'business_profile',
      'contact',
      'Contact Information',
      `Contact Information (যোগাযোগ): ${contacts.fallbackContact}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (clean(biz.deliveryInfo, 300)) {
    const ch = makeChunk(
      'prof_delivery',
      'business_profile',
      'delivery',
      'Delivery & Shipping Info',
      `Delivery Information (ডেলিভারি): ${clean(biz.deliveryInfo, 300)}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  const bizDesc = clean(idn.businessDescription || biz.businessDescription, 1000);
  if (bizDesc) {
    const ch = makeChunk(
      'prof_desc',
      'business_profile',
      'general',
      'Business Overview',
      `${clean(idn.businessName || biz.businessName, 100)} — ${bizDesc}`,
      1
    );
    if (ch) chunks.push(ch);
  }
  if (clean(biz.extraNotes, 500)) {
    const ch = makeChunk('prof_extra', 'business_profile', 'general', 'Owner Notes', clean(biz.extraNotes, 500), 1);
    if (ch) chunks.push(ch);
  }

  // 6. Website Imported Reference Data (Priority 2)
  if (biz.websiteKnowledgeText) {
    chunks.push(...splitKnowledgeTextIntoChunks(biz.websiteKnowledgeText, 'web', 2));
  }

  return chunks;
}

export function retrieveRelevantKnowledge(
  biz: UnifiedPromptBusinessInput,
  query: string,
  options: { maxMatches?: number } = {}
): KnowledgeRetrievalResult {
  const maxMatches = options.maxMatches ?? 8;
  const shopContactDetails = extractShopContactDetails(biz);
  const detectedLanguage = detectCustomerLanguage(query, biz.aiPersonality?.languagePreference);
  const queryIntents = detectQueryIntents(query);
  const isPureGreeting = isPureGreetingMessage(query);

  const chunks = indexBusinessKnowledge(biz);
  const hasSubstantialKnowledge = chunks.length > 0;

  if (!query.trim() || chunks.length === 0) {
    return {
      isPureGreeting,
      detectedLanguage,
      queryIntents,
      matchedChunks: [],
      allChunksCount: chunks.length,
      hasSubstantialKnowledge,
      hasStrongMatch: false,
      formattedMatchesBlock: '',
      shopContactDetails,
    };
  }

  const queryTokens = Array.from(new Set(tokenizeText(query)));
  const normQuery = normalizeSearchText(query);

  // Build intent-aligned synonyms so e.g. Bangla "ঠিকানা" boosts location chunks & "দাম" boosts product/price chunks
  const scored: RetrievedKnowledgeMatch[] = [];

  for (const chunk of chunks) {
    let score = 0;
    const matchedTerms: string[] = [];

    // 1. Direct token & substring overlap
    for (const qTok of queryTokens) {
      if (chunk.tokens.has(qTok)) {
        // Longer / numeric model tokens (e.g. "iphone", "15", "sneakers", "hoodie") carry higher weight
        const weight = /\d/.test(qTok) ? 4.5 : qTok.length >= 5 ? 3.5 : 2.5;
        score += weight;
        matchedTerms.push(qTok);
      } else if (qTok.length >= 3 && chunk.normalizedText.includes(qTok)) {
        score += 1.8;
        matchedTerms.push(qTok);
      } else if (qTok.length >= 4) {
        // Reverse prefix match for inflected words
        for (const cTok of chunk.tokens) {
          if (cTok.length >= 4 && (qTok.startsWith(cTok) || cTok.startsWith(qTok))) {
            score += 1.4;
            matchedTerms.push(qTok);
            break;
          }
        }
      }
    }

    // 2. Title phrase boost (product name explicitly mentioned in customer question!)
    const normTitle = normalizeSearchText(chunk.title);
    if (normTitle.length >= 3 && normQuery.includes(normTitle)) {
      score += 6.0;
    }

    // 3. Intent-to-category boosts
    if (queryIntents.includes('location') && chunk.category === 'location') {
      score += 7.0;
      matchedTerms.push('[intent:location]');
    }
    if (queryIntents.includes('hours') && chunk.category === 'hours') {
      score += 7.0;
      matchedTerms.push('[intent:hours]');
    }
    if (queryIntents.includes('contact') && chunk.category === 'contact') {
      score += 6.5;
      matchedTerms.push('[intent:contact]');
    }
    if (queryIntents.includes('delivery') && (chunk.category === 'delivery' || chunk.category === 'policy')) {
      score += 4.5;
      matchedTerms.push('[intent:delivery]');
    }
    if (queryIntents.includes('policy') && chunk.category === 'policy') {
      score += 6.0;
      matchedTerms.push('[intent:policy]');
    }
    if (
      (queryIntents.includes('price') ||
        queryIntents.includes('availability') ||
        queryIntents.includes('product_spec') ||
        queryIntents.includes('catalog_browse')) &&
      (chunk.type === 'product' || chunk.category === 'product' || chunk.category === 'offer')
    ) {
      // Boost product chunks when customer asks product/price/stock/catalog questions
      score += matchedTerms.length > 0 ? 3.0 : queryIntents.includes('catalog_browse') ? 3.5 : 0.8;
    }

    // 4. Priority 1 (owner-saved) preference over Priority 2 (website import)
    if (score > 0) {
      score += chunk.priority === 1 ? 0.6 : 0;
      scored.push({
        chunk,
        score,
        matchedTerms: Array.from(new Set(matchedTerms)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topMatches = scored.filter((m) => m.score >= 1.4).slice(0, maxMatches);
  const hasStrongMatch = topMatches.some((m) => m.score >= 2.5);

  const formattedMatchesBlock =
    topMatches.length > 0
      ? topMatches
          .map(
            (m, i) =>
              `${i + 1}. [${m.chunk.category.toUpperCase()} · ${m.chunk.priority === 1 ? 'OWNER SAVED' : 'WEBSITE REF'}] ${m.chunk.title}: ${m.chunk.content}`
          )
          .join('\n')
      : '';

  return {
    isPureGreeting,
    detectedLanguage,
    queryIntents,
    matchedChunks: topMatches,
    allChunksCount: chunks.length,
    hasSubstantialKnowledge,
    hasStrongMatch,
    formattedMatchesBlock,
    shopContactDetails,
  };
}

/**
 * Deterministically builds the Smart Human Handoff reply in the customer's language,
 * appending ONLY actually saved shop contact details (never inventing or fabricating fields).
 */
export function buildSmartHumanHandoffMessage(
  contacts: ShopContactDetails,
  language: DetectedCustomerLanguage
): string {
  const isBanglaOrBanglish = language === 'bn' || language === 'banglish';

  const header = isBanglaOrBanglish
    ? 'দুঃখিত, এই বিষয়টি সম্পর্কে আমি সঠিক তথ্য দিতে পারছি না। বিস্তারিত জানতে সরাসরি আমাদের দোকানে যোগাযোগ করুন।'
    : "I’m sorry, but I’m unable to provide accurate information about this at the moment. Please contact the shop directly for assistance.";

  const lines: string[] = [];

  if (contacts.phone) {
    lines.push(isBanglaOrBanglish ? `📞 ফোন: ${contacts.phone}` : `📞 Phone: ${contacts.phone}`);
  }
  if (contacts.ownerName) {
    lines.push(
      isBanglaOrBanglish ? `👤 মালিক: ${contacts.ownerName}` : `👤 Owner: ${contacts.ownerName}`
    );
  }
  if (contacts.address) {
    lines.push(
      isBanglaOrBanglish ? `📍 ঠিকানা: ${contacts.address}` : `📍 Address: ${contacts.address}`
    );
  }
  if (contacts.email) {
    lines.push(
      isBanglaOrBanglish ? `📧 ইমেইল: ${contacts.email}` : `📧 Email: ${contacts.email}`
    );
  }
  if (lines.length === 0 && contacts.fallbackContact) {
    lines.push(
      isBanglaOrBanglish
        ? `📞 যোগাযোগ: ${contacts.fallbackContact}`
        : `📞 Contact: ${contacts.fallbackContact}`
    );
  }

  if (lines.length === 0) {
    return header;
  }

  return `${header}\n\n${lines.join('\n')}`;
}

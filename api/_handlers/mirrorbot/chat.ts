import { ThinkingLevel, Type } from '@google/genai';
import {
  MIRRORBOT_GEMINI_MODEL,
  checkMirrorBotRateLimit,
  extractFriendlyGeminiError,
  generateMirrorBotContent,
} from '../../_lib/gemini.js';
import {
  buildUnifiedMirrorBotSystemPrompt,
  type MirrorBotAiPersonality,
  type MirrorBotBusinessIdentity,
  type MirrorBotPromptChannel,
} from '../../_lib/aiPromptBuilder.js';
import {
  buildSmartHumanHandoffMessage,
  retrieveRelevantKnowledge,
} from '../../_lib/knowledgeRetriever.js';

export interface MirrorBotCatalogItem {
  id?: string;
  name: string;
  price: string;
  category?: string;
  details?: string;
}

export interface MirrorBotBusinessContext {
  businessName: string;
  businessDescription?: string;
  businessCategory: string;
  whatYouWorkWith: string;
  openingHours: string;
  deliveryInfo: string;
  codAvailable: boolean;
  supportPhone?: string;
  contactInformation?: string;
  extraNotes?: string;
  botName: string;
  botDescription?: string;
  knowledgeText?: string;
  knowledgeItems?: Array<{
    title: string;
    category?: string;
    content: string;
    source?: string;
  }>;
  websiteUrl?: string;
  websiteKnowledgeText?: string;
  autoLearnKnowledge?: boolean;
  businessIdentity?: Partial<MirrorBotBusinessIdentity>;
  aiPersonality?: Partial<MirrorBotAiPersonality>;
  channel?: MirrorBotPromptChannel;
  connectedChannels?: {
    facebookPage?: string;
    messengerConnected?: boolean;
    whatsappConnected?: boolean;
    whatsappNumber?: string;
  };
  catalog?: MirrorBotCatalogItem[];
}

export interface MirrorBotHistoryEntry {
  sender: 'customer' | 'bot';
  text: string;
  hasImage?: boolean;
}

export interface MirrorBotChatRequest {
  business: MirrorBotBusinessContext;
  history?: MirrorBotHistoryEntry[];
  message?: string;
  fastWebhookMode?: boolean;
  image?: {
    mimeType: string;
    base64Data: string;
  } | null;
}

export interface CapturedOrderData {
  customerName: string;
  phone: string;
  address: string;
  productSummary: string;
  priceNote: string;
}

export interface SuggestedKnowledgeOutput {
  title: string;
  category: 'product' | 'faq' | 'policy' | 'offer' | 'general';
  content: string;
}

export interface MirrorBotChatResult {
  status: number;
  data: {
    success: boolean;
    replies?: string[];
    needsHumanWait?: boolean;
    orderStage?: 'browsing' | 'interested' | 'collecting_details' | 'order_confirmed' | 'human_handoff';
    imageObserved?: string;
    capturedOrder?: CapturedOrderData | null;
    suggestedKnowledge?: SuggestedKnowledgeOutput | null;
    modelUsed?: string;
    error?: string;
  };
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

export interface MirrorBotChatDeps {
  generateContent?: typeof generateMirrorBotContent;
}

export async function processMirrorBotChat(
  rawBody: unknown,
  clientIp: string,
  deps?: MirrorBotChatDeps
): Promise<MirrorBotChatResult> {
  if (!checkMirrorBotRateLimit(`chat:${clientIp}`, 35)) {
    return {
      status: 429,
      data: {
        success: false,
        error: 'Too many chat requests. Please wait a few seconds and try again.',
      },
    };
  }

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as MirrorBotChatRequest;
  const biz = body.business;
  const resolvedBizName = cleanStr(biz?.businessIdentity?.businessName || biz?.businessName, 120);

  if (!biz || !resolvedBizName) {
    return {
      status: 400,
      data: {
        success: false,
        error: 'Please complete your business profile first before chatting with the assistant.',
      },
    };
  }

  const userMessage = cleanStr(body.message, 2000);
  const image = body.image;

  if (!userMessage && !image) {
    return {
      status: 400,
      data: {
        success: false,
        error: 'Please send a message or attach a product photo.',
      },
    };
  }

  let validatedImage: { mimeType: string; data: string } | null = null;
  if (image) {
    const mimeType = cleanStr(image.mimeType, 50).toLowerCase();
    const base64Data = typeof image.base64Data === 'string' ? image.base64Data.trim() : '';

    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Unsupported image format. Please upload JPG, PNG, WebP, or GIF.',
        },
      };
    }

    const estimatedBytes = Math.ceil((base64Data.length * 3) / 4);
    if (!base64Data || estimatedBytes > MAX_IMAGE_BYTES) {
      return {
        status: 400,
        data: {
          success: false,
          error: 'Image is too large. Please upload a photo under 4 MB.',
        },
      };
    }

    validatedImage = { mimeType, data: base64Data };
  }

  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, any>> }> = [];

  if (Array.isArray(body.history)) {
    const recent = body.history.slice(-20);
    for (const entry of recent) {
      if (!entry || typeof entry.text !== 'string') continue;
      const text = cleanStr(entry.text, 2000);
      if (!text) continue;
      contents.push({
        role: entry.sender === 'bot' ? 'model' : 'user',
        parts: [
          {
            text: entry.hasImage ? `[Customer attached a product photo] ${text}` : text,
          },
        ],
      });
    }
  }

  const currentParts: Array<Record<string, any>> = [];
  if (validatedImage) {
    currentParts.push({
      inlineData: {
        mimeType: validatedImage.mimeType,
        data: validatedImage.data,
      },
    });
  }
  currentParts.push({
    text:
      userMessage ||
      'কাস্টমার একটি প্রোডাক্টের ছবি পাঠিয়েছেন এবং দাম ও বিস্তারিত জানতে চাচ্ছেন। ছবিটি দেখে বিজনেসের ক্যাটালগ অনুযায়ী ন্যাচারাল মানুষের মতো রিপ্লাই দিন।',
  });

  contents.push({
    role: 'user',
    parts: currentParts,
  });

  try {
    const isFastWebhook = Boolean(body.fastWebhookMode);
    const hasPriorTurns = contents.length > 1;
    const retrieval = retrieveRelevantKnowledge(biz, userMessage);
    const systemInstruction = buildUnifiedMirrorBotSystemPrompt(biz, hasPriorTurns, retrieval);
    const callGenerateContent = deps?.generateContent || generateMirrorBotContent;

    const { response, modelUsed } = await callGenerateContent({
      model: MIRRORBOT_GEMINI_MODEL,
      timeoutMs: isFastWebhook ? 11000 : 20000,
      maxAttemptsPerModel: isFastWebhook ? 1 : 2,
      contents,
      config: {
        systemInstruction,
        ...(isFastWebhook ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            replies: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'One or two natural, concise customer-ready chat bubbles directly answering the customer using saved business/product data (or Smart Human Handoff if info is unavailable).',
            },
            needsHumanWait: {
              type: Type.BOOLEAN,
              description:
                'True ONLY when the requested product/price/shop answer is NOT found in the saved business knowledge or needs human confirmation.',
            },
            orderStage: {
              type: Type.STRING,
              description:
                'One of: browsing, interested, collecting_details, order_confirmed, human_handoff',
            },
            imageObserved: {
              type: Type.STRING,
              description:
                'Brief 1-line note of what was seen in the attached photo, or empty string if no photo was sent.',
            },
            capturedOrder: {
              type: Type.OBJECT,
              description:
                'Populated when the customer provides delivery phone/address details; otherwise empty strings.',
              properties: {
                customerName: { type: Type.STRING },
                phone: { type: Type.STRING },
                address: { type: Type.STRING },
                productSummary: { type: Type.STRING },
                priceNote: { type: Type.STRING },
              },
              required: ['customerName', 'phone', 'address', 'productSummary', 'priceNote'],
            },
            suggestedKnowledge: {
              type: Type.OBJECT,
              description:
                'Optional auto-generated knowledge card when a customer asks a valuable new recurring question not yet in STRUCTURED KNOWLEDGE BASE.',
              properties: {
                shouldSave: { type: Type.BOOLEAN },
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                content: { type: Type.STRING },
              },
              required: ['shouldSave', 'title', 'category', 'content'],
            },
          },
          required: [
            'replies',
            'needsHumanWait',
            'orderStage',
            'imageObserved',
            'capturedOrder',
            'suggestedKnowledge',
          ],
        },
      },
    });

    const rawText = (response.text || '').trim();
    const cleanedJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson || '{}');

    let replies: string[] = Array.isArray(parsed?.replies)
      ? parsed.replies
          .filter((r: unknown) => typeof r === 'string' && r.trim().length > 0)
          .slice(0, 3)
          .map((r: string) => r.trim())
      : [];

    const validStages = new Set([
      'browsing',
      'interested',
      'collecting_details',
      'order_confirmed',
      'human_handoff',
    ]);
    let orderStage = validStages.has(parsed.orderStage) ? parsed.orderStage : 'browsing';
    const needsHumanWait = Boolean(parsed.needsHumanWait) || orderStage === 'human_handoff';

    // Deterministic Smart Human Handoff guard:
    // Guarantees polite language-matched apology + ONLY actually saved shop contact details (zero hallucination).
    if (needsHumanWait) {
      orderStage = 'human_handoff';
      const handoffMessage = buildSmartHumanHandoffMessage(
        retrieval.shopContactDetails,
        retrieval.detectedLanguage
      );
      replies = [handoffMessage];
    }

    if (replies.length === 0) {
      return {
        status: 502,
        data: {
          success: false,
          error: 'Gemini returned an empty response. Please try sending your message again.',
        },
      };
    }

    const co = parsed.capturedOrder;
    const hasCapturedOrder =
      co &&
      typeof co === 'object' &&
      (cleanStr(co.phone, 40).length >= 6 || cleanStr(co.address, 200).length >= 4);

    const sk = parsed.suggestedKnowledge;
    const validCategories = new Set(['product', 'faq', 'policy', 'offer', 'general']);
    const skCat = cleanStr(sk?.category, 20).toLowerCase();
    const suggestedKnowledge: SuggestedKnowledgeOutput | null =
      !needsHumanWait &&
      biz.autoLearnKnowledge !== false &&
      sk &&
      typeof sk === 'object' &&
      sk.shouldSave === true &&
      cleanStr(sk.title, 120).length >= 3 &&
      cleanStr(sk.content, 500).length >= 8
        ? {
            title: cleanStr(sk.title, 120),
            category: (validCategories.has(skCat) ? skCat : 'faq') as SuggestedKnowledgeOutput['category'],
            content: cleanStr(sk.content, 500),
          }
        : null;

    return {
      status: 200,
      data: {
        success: true,
        replies,
        needsHumanWait,
        orderStage,
        imageObserved: cleanStr(parsed.imageObserved, 240),
        modelUsed,
        suggestedKnowledge,
        capturedOrder: hasCapturedOrder
          ? {
              customerName: cleanStr(co.customerName, 100),
              phone: cleanStr(co.phone, 40),
              address: cleanStr(co.address, 240),
              productSummary: cleanStr(co.productSummary, 160),
              priceNote: cleanStr(co.priceNote, 80),
            }
          : null,
      },
    };
  } catch (err) {
    const friendly = extractFriendlyGeminiError(err);
    return {
      status: friendly.status,
      data: {
        success: false,
        error: friendly.message,
      },
    };
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  const clientIp =
    (req.headers?.['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  const result = await processMirrorBotChat(req.body, clientIp);
  res.status(result.status).json(result.data);
}

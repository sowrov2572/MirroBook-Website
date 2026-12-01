import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AppUser,
  MirrorBotAiPersonality,
  MirrorBotBusinessIdentity,
  MirrorBotKnowledgeCategory,
  MirrorBotKnowledgeItem,
  MirrorBotVaultWorkspace,
  isGmailAccountUser,
  isVerifiedAdminUser,
} from '../types';
import {
  DEFAULT_VAULT_AI_PERSONALITY,
  auth,
  activateMirrorBotInVault,
  formatFirestoreUserError,
  sanitizeVaultAiPersonality,
  sanitizeVaultBusinessIdentity,
  saveMirrorBotAiPersonalityToVault,
  saveMirrorBotKnowledgeToVault,
  saveMirrorBotWorkspaceToVault,
  syncMirrorBotChannelStatusToVault,
} from '../utils/firebase';
import { useLanguage } from '../utils/i18n';
import { MirrorBotOverview, MirrorBotSectionTab } from './MirrorBotOverview';
import {
  MetaChannel,
  MirrorBotConnectionPanel,
  PageConnectionTestResult,
  PendingSelection,
  SafeFacebookPageConnection,
  SafeWhatsAppConnection,
} from './MirrorBotConnectionPanel';
import { MirrorBotBusinessSetup } from './MirrorBotBusinessSetup';
import { MirrorBotKnowledgeSetup } from './MirrorBotKnowledgeSetup';
import { MirrorBotPersonalityPanel } from './MirrorBotPersonalityPanel';
import {
  ActivitySubTab,
  MirrorBotActivity,
  RecipientSummary,
  ReplyLogChannel,
  ReplyLogEntry,
} from './MirrorBotActivity';
import { MirrorBotAdminDiagnostics } from './MirrorBotAdminDiagnostics';

export interface MirrorBotPageProps {
  user: AppUser | null;
  vaultWorkspace: MirrorBotVaultWorkspace | null;
  onNavigateHome: () => void;
  onStartProject?: () => void;
  onGoogleSignIn?: () => Promise<void>;
  onRequireSignUp: () => void;
  onRequireSignIn: () => void;
  onOpenVaultMirrorBot: () => void;
  embeddedInVault?: boolean;
  onSaveBusinessInfo?: (updates: {
    businessName: string;
    botName: string;
    workPoints: string[];
    autoReplyEnabled: boolean;
    businessIdentity?: MirrorBotBusinessIdentity;
    aiPersonality?: MirrorBotAiPersonality;
  }) => Promise<void>;
}

type ChannelSyncScope = MetaChannel | 'all';

interface SafeBackendWorkspace {
  uid: string;
  activatedInVault: boolean;
  businessName: string;
  workPoints: string[];
  botName: string;
  autoReplyEnabled: boolean;
  knowledgeText?: string;
  knowledgeItems?: MirrorBotKnowledgeItem[];
  autoLearnKnowledge?: boolean;
  websiteUrl?: string;
  websiteKnowledgeText?: string;
  websiteImportedAt?: string;
  websitePagesCrawled?: number;
  businessIdentity?: MirrorBotBusinessIdentity;
  aiPersonality?: MirrorBotAiPersonality;
  updatedAt: string;
  facebookPages?: SafeFacebookPageConnection[];
  whatsappAccounts?: SafeWhatsAppConnection[];
  facebookPage: {
    connected: boolean;
    pageId: string;
    pageName: string;
    pageCategory: string;
    connectedAt: string;
    webhookSubscribed: boolean;
  };
  messenger: {
    connected: boolean;
    pageId: string;
    pageName: string;
    connectedAt: string;
    webhookSubscribed: boolean;
  };
  whatsapp: {
    connected: boolean;
    wabaId: string;
    phoneNumberId: string;
    displayPhone: string;
    verifiedName: string;
    connectedAt: string;
  };
}

function formatShortTimestamp(iso: string, isBangla: boolean): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(isBangla ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) return {};
  const idToken = await currentUser.getIdToken();
  return { Authorization: `Bearer ${idToken}` };
}

export const MirrorBotPage: React.FC<MirrorBotPageProps> = ({
  user,
  vaultWorkspace,
  onNavigateHome,
  onGoogleSignIn,
  onRequireSignUp,
  onRequireSignIn,
  embeddedInVault = false,
  onSaveBusinessInfo,
}) => {
  const { isBn: isBangla, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<MirrorBotSectionTab>('channels');
  const [backendWorkspace, setBackendWorkspace] = useState<SafeBackendWorkspace | null>(null);
  const [metaOAuthConfigured, setMetaOAuthConfigured] = useState<boolean | null>(null);
  const [envWhatsAppConfigured, setEnvWhatsAppConfigured] = useState(false);
  const [envWhatsAppPhoneId, setEnvWhatsAppPhoneId] = useState('');
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connectingChannel, setConnectingChannel] = useState<MetaChannel | null>(null);
  const [togglingAutoReply, setTogglingAutoReply] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [googleSigningIn, setGoogleSigningIn] = useState(false);
  const [gateAuthError, setGateAuthError] = useState<string | null>(null);

  // Advanced manual WhatsApp connect state (collapsed by default)
  const [showDirectWaForm, setShowDirectWaForm] = useState(false);
  const [directWaPhoneId, setDirectWaPhoneId] = useState('');
  const [directWaToken, setDirectWaToken] = useState('');
  const [directWaWabaId, setDirectWaWabaId] = useState('');
  const [savingDirectWa, setSavingDirectWa] = useState(false);
  const [syncingEnvWa, setSyncingEnvWa] = useState(false);
  const [resubscribingConnectionId, setResubscribingConnectionId] = useState<string | null>(null);
  const [disconnectingConnectionId, setDisconnectingConnectionId] = useState<string | null>(null);
  const [testingConnectionId, setTestingConnectionId] = useState<string | null>(null);
  const [pageTestResults, setPageTestResults] = useState<Record<string, PageConnectionTestResult>>(
    {}
  );
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const [togglingChannelKey, setTogglingChannelKey] = useState<string | null>(null);

  const lastHandledOAuthSigRef = useRef<string>('');
  const lastSyncedProfileSigRef = useRef<string>('');

  // Business Identity form state (directly editable, clean dirty tracking)
  const [editBusinessName, setEditBusinessName] = useState('');
  const [editBusinessDescription, setEditBusinessDescription] = useState('');
  const [editWebsiteUrl, setEditWebsiteUrl] = useState('');
  const [editBusinessCategory, setEditBusinessCategory] = useState('');
  const [editContactInformation, setEditContactInformation] = useState('');
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editShopAddress, setEditShopAddress] = useState('');
  const [editBusinessPhone, setEditBusinessPhone] = useState('');
  const [editBusinessEmail, setEditBusinessEmail] = useState('');
  const [editOpeningHours, setEditOpeningHours] = useState('');
  const [editBotName, setEditBotName] = useState('AI Assistant');
  const [editBotDescription, setEditBotDescription] = useState('');
  const [editWorkPoints, setEditWorkPoints] = useState<string[]>(['']);
  const [businessDirty, setBusinessDirty] = useState(false);
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [botNameSyncState, setBotNameSyncState] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [suggestingNames, setSuggestingNames] = useState(false);
  const [suggestedNames, setSuggestedNames] = useState<string[]>([]);

  // AI Style & Personality state
  const [aiPersonality, setAiPersonality] = useState<MirrorBotAiPersonality>({
    ...DEFAULT_VAULT_AI_PERSONALITY,
  });
  const [personalityDirty, setPersonalityDirty] = useState(false);
  const [savingPersonality, setSavingPersonality] = useState(false);
  const [personalityNotice, setPersonalityNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Business Knowledge state
  const [knowledgeText, setKnowledgeText] = useState('');
  const [knowledgeItems, setKnowledgeItems] = useState<MirrorBotKnowledgeItem[]>([]);
  const [autoLearnKnowledge, setAutoLearnKnowledge] = useState(true);
  const [knowledgeDirty, setKnowledgeDirty] = useState(false);
  const [savingKnowledge, setSavingKnowledge] = useState(false);
  const [structuringKnowledge, setStructuringKnowledge] = useState(false);
  const [generatingKnowledge, setGeneratingKnowledge] = useState(false);
  const [aiTopicFocus, setAiTopicFocus] = useState('');
  const [showAddCardForm, setShowAddCardForm] = useState(false);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [newCardCategory, setNewCardCategory] = useState<MirrorBotKnowledgeCategory>('product');
  const [newCardContent, setNewCardContent] = useState('');
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);

  // Website Import state (isolated per workspace)
  const [websiteUrlInput, setWebsiteUrlInput] = useState('');
  const [importedWebsiteUrl, setImportedWebsiteUrl] = useState('');
  const [websiteKnowledgeText, setWebsiteKnowledgeText] = useState('');
  const [websiteKnowledgeDirty, setWebsiteKnowledgeDirty] = useState(false);
  const [savingWebsiteKnowledge, setSavingWebsiteKnowledge] = useState(false);
  const [websiteImportedAt, setWebsiteImportedAt] = useState('');
  const [websitePagesCrawled, setWebsitePagesCrawled] = useState(0);
  const [importingWebsite, setImportingWebsite] = useState(false);
  const [clearingWebsite, setClearingWebsite] = useState(false);
  const [websiteImportStatus, setWebsiteImportStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [extractedWebsiteIdentity, setExtractedWebsiteIdentity] = useState<{
    businessName: string;
    businessDescription: string;
    businessCategory: string;
    contactInformation: string;
    websiteUrl: string;
  } | null>(null);
  const [applyingWebsiteIdentity, setApplyingWebsiteIdentity] = useState(false);

  // Activity, Testing & History state
  const [activeActivitySubTab, setActiveActivitySubTab] = useState<ActivitySubTab>('test');
  const [replyLogs, setReplyLogs] = useState<ReplyLogEntry[]>([]);
  const [recipients, setRecipients] = useState<RecipientSummary[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(true);
  const [refreshingReplies, setRefreshingReplies] = useState(false);
  const [channelFilter, setChannelFilter] = useState<'all' | ReplyLogChannel>('all');
  const [testSenderName, setTestSenderName] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [testingReply, setTestingReply] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);

  const isOwnerAdmin = isVerifiedAdminUser(user);
  const hasGmailAccess = isGmailAccountUser(user);
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://mirrorbook.site';
  const callbackUrl = `${currentOrigin}/api/mirrorbot/meta-callback`;
  const webhookUrl = `${currentOrigin}/api/mirrorbot/meta-webhook`;

  // Authoritative multi-connection merge: backend Firestore connections arrays always take precedence
  const mergeBackendWorkspace = (
    incoming: SafeBackendWorkspace,
    scope: ChannelSyncScope | 'status'
  ) => {
    setBackendWorkspace((prev) => {
      if (!prev) return incoming;
      const incomingPages = Array.isArray(incoming.facebookPages)
        ? incoming.facebookPages
        : prev.facebookPages || [];
      const incomingWa = Array.isArray(incoming.whatsappAccounts)
        ? incoming.whatsappAccounts
        : prev.whatsappAccounts || [];

      if (scope === 'facebook' || scope === 'messenger') {
        return {
          ...incoming,
          facebookPages: incomingPages,
          whatsappAccounts:
            Array.isArray(incoming.whatsappAccounts) && incoming.whatsappAccounts.length > 0
              ? incoming.whatsappAccounts
              : prev.whatsappAccounts || [],
          whatsapp:
            prev.whatsapp.connected && !incoming.whatsapp.connected
              ? prev.whatsapp
              : incoming.whatsapp,
        };
      }
      if (scope === 'whatsapp') {
        return {
          ...incoming,
          whatsappAccounts: incomingWa,
          facebookPages:
            Array.isArray(incoming.facebookPages) && incoming.facebookPages.length > 0
              ? incoming.facebookPages
              : prev.facebookPages || [],
          facebookPage:
            prev.facebookPage.connected && !incoming.facebookPage.connected
              ? prev.facebookPage
              : incoming.facebookPage,
          messenger:
            prev.messenger.connected && !incoming.messenger.connected
              ? prev.messenger
              : incoming.messenger,
        };
      }
      return {
        ...incoming,
        facebookPages: incomingPages,
        whatsappAccounts: incomingWa,
      };
    });
  };

  // Channel-scoped Firestore Vault sync: never overwrites untouched channels
  const persistSafeChannelMeta = async (ws: SafeBackendWorkspace, scope: ChannelSyncScope) => {
    if (!user?.uid) return;
    if (scope === 'facebook' || scope === 'messenger') {
      await syncMirrorBotChannelStatusToVault(user.uid, {
        autoReplyEnabled: ws.autoReplyEnabled,
        facebookPageConnected: ws.facebookPage.connected,
        facebookPageId: ws.facebookPage.pageId,
        facebookPageName: ws.facebookPage.pageName,
        messengerConnected: ws.messenger.connected,
      });
      return;
    }
    if (scope === 'whatsapp') {
      await syncMirrorBotChannelStatusToVault(user.uid, {
        autoReplyEnabled: ws.autoReplyEnabled,
        whatsappConnected: ws.whatsapp.connected,
        whatsappPhoneId: ws.whatsapp.phoneNumberId,
        whatsappDisplayPhone: ws.whatsapp.displayPhone,
      });
      return;
    }
    await syncMirrorBotChannelStatusToVault(user.uid, {
      autoReplyEnabled: ws.autoReplyEnabled,
      facebookPageConnected: ws.facebookPage.connected,
      facebookPageId: ws.facebookPage.pageId,
      facebookPageName: ws.facebookPage.pageName,
      messengerConnected: ws.messenger.connected,
      whatsappConnected: ws.whatsapp.connected,
      whatsappPhoneId: ws.whatsapp.phoneNumberId,
      whatsappDisplayPhone: ws.whatsapp.displayPhone,
    });
  };

  const fetchBackendStatus = async () => {
    if (!user || !auth.currentUser) {
      setLoadingStatus(false);
      return;
    }
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-status', {
        headers,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (typeof data.metaOAuthConfigured === 'boolean') {
          setMetaOAuthConfigured(data.metaOAuthConfigured);
        }
        if (typeof data.geminiReady === 'boolean') {
          setGeminiReady(data.geminiReady);
        }
        setEnvWhatsAppConfigured(Boolean(data.envWhatsAppConfigured));
        setEnvWhatsAppPhoneId(
          typeof data.envWhatsAppPhoneId === 'string' ? data.envWhatsAppPhoneId : ''
        );
        if (data.workspace) {
          const ws = data.workspace as SafeBackendWorkspace;
          mergeBackendWorkspace(ws, 'status');
          if (ws.aiPersonality && !personalityDirty && !vaultWorkspace?.aiPersonality) {
            setAiPersonality(sanitizeVaultAiPersonality(ws.aiPersonality));
          }
          if (ws.whatsapp.connected && !vaultWorkspace?.whatsappConnected) {
            persistSafeChannelMeta(ws, 'whatsapp').catch(() => {});
          }
          if (ws.facebookPage.connected && !vaultWorkspace?.facebookPageConnected) {
            persistSafeChannelMeta(ws, 'facebook').catch(() => {});
          }
        }
      }
    } catch {
      // Keep Vault state visible
    } finally {
      setLoadingStatus(false);
    }
  };

  const fetchBackendKnowledge = async () => {
    if (!user || !auth.currentUser) return;
    try {
      const headers = await getBearerHeaders();
      if (!headers.Authorization) return;
      const res = await fetch('/api/mirrorbot/knowledge', {
        headers,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (typeof data.knowledgeText === 'string' && !knowledgeDirty) {
          setKnowledgeText((prev) => (prev ? prev : data.knowledgeText));
        }
        if (Array.isArray(data.knowledgeItems) && data.knowledgeItems.length > 0) {
          setKnowledgeItems((prev) =>
            prev.length >= data.knowledgeItems.length ? prev : data.knowledgeItems
          );
        }
        if (typeof data.autoLearnKnowledge === 'boolean') {
          setAutoLearnKnowledge(data.autoLearnKnowledge);
        }
        if (typeof data.websiteUrl === 'string' && data.websiteUrl) {
          setImportedWebsiteUrl(data.websiteUrl);
          setWebsiteUrlInput((prev) => (prev ? prev : data.websiteUrl));
        }
        if (typeof data.websiteKnowledgeText === 'string' && data.websiteKnowledgeText) {
          setWebsiteKnowledgeText((prev) => (prev ? prev : data.websiteKnowledgeText));
        }
        if (typeof data.websiteImportedAt === 'string' && data.websiteImportedAt) {
          setWebsiteImportedAt((prev) => (prev ? prev : data.websiteImportedAt));
        }
        if (typeof data.websitePagesCrawled === 'number' && data.websitePagesCrawled > 0) {
          setWebsitePagesCrawled((prev) => (prev > 0 ? prev : data.websitePagesCrawled));
        }
      }
    } catch {
      // Vault Firestore remains primary source
    }
  };

  const fetchReplyActivity = async (silent = false) => {
    if (!user || !auth.currentUser) {
      setLoadingReplies(false);
      return;
    }
    if (!silent) setRefreshingReplies(true);
    try {
      const headers = await getBearerHeaders();
      if (!headers.Authorization) return;
      const res = await fetch('/api/mirrorbot/meta-replies', {
        headers,
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setReplyLogs(Array.isArray(data.logs) ? data.logs : []);
        setRecipients(Array.isArray(data.recipients) ? data.recipients : []);
      }
    } catch {
      // Keep last known activity visible
    } finally {
      setLoadingReplies(false);
      setRefreshingReplies(false);
    }
  };

  // Hydrate Identity, Personality & Knowledge from Firestore Vault
  useEffect(() => {
    if (!vaultWorkspace) return;
    if (!businessDirty) {
      const idn = sanitizeVaultBusinessIdentity(vaultWorkspace.businessIdentity, {
        businessName: vaultWorkspace.businessName,
        botName: vaultWorkspace.botName,
        websiteUrl: vaultWorkspace.websiteUrl,
      });
      setEditBusinessName(idn.businessName || vaultWorkspace.businessName || '');
      setEditBusinessDescription(idn.businessDescription || '');
      setEditWebsiteUrl(idn.websiteUrl || vaultWorkspace.websiteUrl || '');
      setEditBusinessCategory(idn.businessCategory || '');
      setEditContactInformation(idn.contactInformation || '');
      setEditOwnerName(idn.ownerName || '');
      setEditShopAddress(idn.shopAddress || '');
      setEditBusinessPhone(idn.businessPhone || '');
      setEditBusinessEmail(idn.businessEmail || '');
      setEditOpeningHours(idn.openingHours || '');
      setEditBotName(idn.botName || vaultWorkspace.botName || 'AI Assistant');
      setEditBotDescription(idn.botDescription || '');
      setEditWorkPoints(
        vaultWorkspace.workPoints && vaultWorkspace.workPoints.length > 0
          ? vaultWorkspace.workPoints
          : ['']
      );
    }
    if (!personalityDirty && vaultWorkspace.aiPersonality) {
      setAiPersonality(sanitizeVaultAiPersonality(vaultWorkspace.aiPersonality));
    }
    if (!knowledgeDirty) {
      setKnowledgeText(vaultWorkspace.knowledgeText || '');
    }
    if (Array.isArray(vaultWorkspace.knowledgeItems)) {
      setKnowledgeItems(vaultWorkspace.knowledgeItems);
    }
    if (typeof vaultWorkspace.autoLearnKnowledge === 'boolean') {
      setAutoLearnKnowledge(vaultWorkspace.autoLearnKnowledge);
    }
    if (typeof vaultWorkspace.websiteUrl === 'string') {
      setImportedWebsiteUrl(vaultWorkspace.websiteUrl);
      if (vaultWorkspace.websiteUrl) {
        setWebsiteUrlInput((prev) => (prev ? prev : vaultWorkspace.websiteUrl || ''));
      }
    }
    if (typeof vaultWorkspace.websiteKnowledgeText === 'string' && !websiteKnowledgeDirty) {
      setWebsiteKnowledgeText(vaultWorkspace.websiteKnowledgeText);
    }
    if (typeof vaultWorkspace.websiteImportedAt === 'string') {
      setWebsiteImportedAt(vaultWorkspace.websiteImportedAt);
    }
    if (typeof vaultWorkspace.websitePagesCrawled === 'number') {
      setWebsitePagesCrawled(vaultWorkspace.websitePagesCrawled);
    }
  }, [
    vaultWorkspace?.businessName,
    vaultWorkspace?.botName,
    vaultWorkspace?.knowledgeText,
    vaultWorkspace?.autoLearnKnowledge,
    vaultWorkspace?.websiteUrl,
    vaultWorkspace?.websiteKnowledgeText,
    vaultWorkspace?.websiteImportedAt,
    vaultWorkspace?.websitePagesCrawled,
    JSON.stringify(vaultWorkspace?.workPoints || []),
    JSON.stringify(vaultWorkspace?.knowledgeItems || []),
    JSON.stringify(vaultWorkspace?.businessIdentity || {}),
    JSON.stringify(vaultWorkspace?.aiPersonality || {}),
  ]);

  // Activate Vault workspace & fetch status/knowledge/replies on Gmail sign-in
  useEffect(() => {
    if (!embeddedInVault) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (!user || !hasGmailAccess) {
      setLoadingStatus(false);
      setLoadingReplies(false);
      return;
    }
    activateMirrorBotInVault(user.uid, user.company || user.displayName).catch(() => {});
    fetchBackendStatus();
    fetchBackendKnowledge();
    fetchReplyActivity(true);

    const pollId = window.setInterval(() => {
      fetchReplyActivity(true);
    }, 20000);

    return () => window.clearInterval(pollId);
  }, [user?.uid, hasGmailAccess]);

  // Auto-sync Bot Name to live AI whenever user changes it (so AI adopts the new name automatically)
  useEffect(() => {
    if (!user || !hasGmailAccess || !auth.currentUser || !businessDirty) return;
    const trimmedBot = editBotName.trim();
    const savedBot = (
      vaultWorkspace?.businessIdentity?.botName ||
      vaultWorkspace?.botName ||
      backendWorkspace?.businessIdentity?.botName ||
      backendWorkspace?.botName ||
      ''
    ).trim();
    if (!trimmedBot || trimmedBot === savedBot) return;

    const resolvedBizName = (
      editBusinessName.trim() ||
      vaultWorkspace?.businessIdentity?.businessName ||
      vaultWorkspace?.businessName ||
      backendWorkspace?.businessName ||
      backendWorkspace?.facebookPage?.pageName ||
      'My Business'
    ).trim();

    setBotNameSyncState('syncing');
    const timer = window.setTimeout(async () => {
      try {
        const nextIdentity = sanitizeVaultBusinessIdentity({
          businessName: resolvedBizName,
          businessDescription: editBusinessDescription,
          websiteUrl: editWebsiteUrl,
          businessCategory: editBusinessCategory,
          contactInformation: editContactInformation,
          ownerName: editOwnerName,
          shopAddress: editShopAddress,
          businessPhone: editBusinessPhone,
          businessEmail: editBusinessEmail,
          openingHours: editOpeningHours,
          botName: trimmedBot,
          botDescription: editBotDescription,
        });
        const cleanedPoints = editWorkPoints.map((p) => p.trim()).filter(Boolean).slice(0, 8);
        const currentAutoReply =
          vaultWorkspace?.autoReplyEnabled ?? backendWorkspace?.autoReplyEnabled ?? true;

        await saveMirrorBotWorkspaceToVault(user.uid, {
          businessName: nextIdentity.businessName,
          botName: nextIdentity.botName,
          workPoints: cleanedPoints,
          autoReplyEnabled: currentAutoReply,
          businessIdentity: nextIdentity,
          aiPersonality,
        });

        const headers = await getBearerHeaders();
        if (headers.Authorization) {
          const res = await fetch('/api/mirrorbot/meta-connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              action: 'save_profile',
              businessName: nextIdentity.businessName,
              botName: nextIdentity.botName,
              websiteUrl: nextIdentity.websiteUrl,
              workPoints: cleanedPoints,
              autoReplyEnabled: currentAutoReply,
              businessIdentity: nextIdentity,
              aiPersonality,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.workspace) {
            mergeBackendWorkspace(data.workspace, 'status');
          }
        }
        setBotNameSyncState('synced');
      } catch {
        setBotNameSyncState('idle');
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [editBotName, businessDirty, user?.uid, hasGmailAccess]);

  // Deduplicated background sync of Vault workspace to backend live webhook store
  useEffect(() => {
    if (!user || !hasGmailAccess || !auth.currentUser || !vaultWorkspace) return;
    const payload = {
      action: 'save_profile',
      businessName: vaultWorkspace.businessName,
      botName: vaultWorkspace.botName,
      workPoints: vaultWorkspace.workPoints,
      autoReplyEnabled: vaultWorkspace.autoReplyEnabled,
      knowledgeText: vaultWorkspace.knowledgeText || '',
      knowledgeItems: vaultWorkspace.knowledgeItems || [],
      autoLearnKnowledge: vaultWorkspace.autoLearnKnowledge !== false,
      websiteUrl: vaultWorkspace.websiteUrl || '',
      websiteKnowledgeText: vaultWorkspace.websiteKnowledgeText || '',
      websiteImportedAt: vaultWorkspace.websiteImportedAt || '',
      websitePagesCrawled: vaultWorkspace.websitePagesCrawled || 0,
      ...(vaultWorkspace.businessIdentity
        ? { businessIdentity: vaultWorkspace.businessIdentity }
        : {}),
      ...(vaultWorkspace.aiPersonality ? { aiPersonality: vaultWorkspace.aiPersonality } : {}),
    };
    const sig = `${user.uid}:${JSON.stringify(payload)}`;
    if (lastSyncedProfileSigRef.current === sig) return;
    lastSyncedProfileSigRef.current = sig;

    let cancelled = false;
    (async () => {
      try {
        const headers = await getBearerHeaders();
        if (cancelled || !headers.Authorization) return;
        await fetch('/api/mirrorbot/meta-connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(payload),
        });
      } catch {
        // Silent background sync
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    user?.uid,
    vaultWorkspace?.businessName,
    vaultWorkspace?.botName,
    vaultWorkspace?.autoReplyEnabled,
    vaultWorkspace?.knowledgeText,
    vaultWorkspace?.autoLearnKnowledge,
    vaultWorkspace?.websiteUrl,
    vaultWorkspace?.websiteKnowledgeText,
    vaultWorkspace?.websiteImportedAt,
    vaultWorkspace?.websitePagesCrawled,
    JSON.stringify(vaultWorkspace?.workPoints || []),
    JSON.stringify(vaultWorkspace?.knowledgeItems || []),
    JSON.stringify(vaultWorkspace?.businessIdentity || {}),
    JSON.stringify(vaultWorkspace?.aiPersonality || {}),
  ]);

  // Unified Meta OAuth callback payload handler
  const processOAuthPayload = async (payload: any) => {
    if (!payload || typeof payload !== 'object') return;
    if (
      payload.type !== 'MIRRORBOT_META_OAUTH_ERROR' &&
      payload.type !== 'MIRRORBOT_META_OAUTH_SUCCESS'
    ) {
      return;
    }

    const dedupSig = `${payload.type}:${payload.channel || ''}:${payload.sessionId || ''}:${payload.autoConnected ? '1' : '0'}:${payload.error || ''}`;
    if (lastHandledOAuthSigRef.current === dedupSig) return;
    lastHandledOAuthSigRef.current = dedupSig;
    window.setTimeout(() => {
      if (lastHandledOAuthSigRef.current === dedupSig) {
        lastHandledOAuthSigRef.current = '';
      }
    }, 8000);

    if (payload.type === 'MIRRORBOT_META_OAUTH_ERROR') {
      setConnectingChannel(null);
      if (payload.channel === 'whatsapp' && payload.code === 'NO_WA_NUMBERS') {
        setShowDirectWaForm(true);
      }
      setNotice({
        type: 'error',
        text: String(
          payload.error ||
            t(
              'Could not complete login. Please try again.',
              'লগইন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
            )
        ),
      });
      return;
    }

    if (payload.type === 'MIRRORBOT_META_OAUTH_SUCCESS') {
      setConnectingChannel(null);
      const channel = (payload.channel as MetaChannel) || 'facebook';
      const pages = Array.isArray(payload.pages) ? payload.pages : [];
      const whatsappNumbers = Array.isArray(payload.whatsappNumbers)
        ? payload.whatsappNumbers
        : [];

      if (payload.autoConnected) {
        setPendingSelection(null);
        if (channel === 'whatsapp') setShowDirectWaForm(false);
        if (payload.workspace) {
          mergeBackendWorkspace(payload.workspace, channel);
          await persistSafeChannelMeta(payload.workspace, channel);
        } else {
          await fetchBackendStatus();
        }
        const warning =
          typeof payload.subscriptionWarning === 'string' && payload.subscriptionWarning.trim()
            ? payload.subscriptionWarning.trim()
            : '';
        setNotice({
          type: warning ? 'error' : 'success',
          text: warning
            ? warning
            : channel === 'whatsapp'
              ? t('WhatsApp Business connected!', 'হোয়াটসঅ্যাপ বিজনেস কানেক্ট হয়েছে!')
              : t(
                  'Facebook Page & Messenger connected!',
                  'ফেসবুক পেজ ও মেসেঞ্জার কানেক্ট হয়েছে!'
                ),
        });
        return;
      }

      if ((channel === 'facebook' || channel === 'messenger') && pages.length === 0) {
        setNotice({
          type: 'error',
          text: t(
            'No managed Facebook Pages were found on this account.',
            'এই ফেসবুক অ্যাকাউন্টে কোনো ম্যানেজড পেজ পাওয়া যায়নি।'
          ),
        });
        return;
      }

      if (channel === 'whatsapp' && whatsappNumbers.length === 0) {
        setShowDirectWaForm(true);
        setNotice({
          type: 'error',
          text: t(
            'No WhatsApp Business numbers were found. You can connect using Phone Number ID & Token below.',
            'কোনো হোয়াটসঅ্যাপ বিজনেস নম্বর পাওয়া যায়নি। নিচে অ্যাডভান্সড কানেকশন ব্যবহার করতে পারেন।'
          ),
        });
        return;
      }

      setActiveTab('channels');
      setPendingSelection({
        sessionId: String(payload.sessionId || ''),
        channel,
        pages,
        whatsappNumbers,
      });
    }
  };

  // Listen for Meta OAuth callback across postMessage, BroadcastChannel, localStorage, and URL query fallback
  useEffect(() => {
    const consumeStoredOAuthResult = () => {
      try {
        const raw = window.localStorage.getItem('mirrorbot_meta_oauth_result');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        window.localStorage.removeItem('mirrorbot_meta_oauth_result');
        if (
          parsed &&
          typeof parsed.ts === 'number' &&
          Date.now() - parsed.ts < 60_000 &&
          parsed.data
        ) {
          void processOAuthPayload(parsed.data);
        }
      } catch {
        // Ignore storage errors
      }
    };

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin || '';
      const isTrusted =
        origin === window.location.origin ||
        origin.endsWith('.run.app') ||
        origin.includes('localhost') ||
        origin.includes('mirrorbook.site');
      if (!isTrusted) return;
      void processOAuthPayload(event.data);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'mirrorbot_meta_oauth_result' && event.newValue) {
        consumeStoredOAuthResult();
      }
    };

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('mirrorbot_meta_oauth');
        bc.onmessage = (event) => {
          const data = event.data;
          if (!data || typeof data !== 'object') return;
          if (data.type === 'MIRRORBOT_META_OAUTH_PING') {
            try {
              bc?.postMessage({ type: 'MIRRORBOT_META_OAUTH_PONG' });
            } catch {
              // Ignore
            }
            return;
          }
          void processOAuthPayload(data);
        };
      }
    } catch {
      bc = null;
    }

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    consumeStoredOAuthResult();

    if (user && hasGmailAccess && auth.currentUser && typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const oauthStatus = urlParams.get('meta_oauth_status');
      const oauthChannel = (urlParams.get('meta_oauth_channel') as MetaChannel) || 'facebook';
      const oauthSession = (urlParams.get('meta_oauth_session') || '').trim();
      const oauthCode = (urlParams.get('meta_oauth_code') || '').trim();
      const oauthError = (urlParams.get('meta_oauth_error') || '').trim();
      const oauthWarning = (urlParams.get('meta_oauth_warning') || '').trim();

      if (oauthStatus) {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);

        if (oauthStatus === 'error') {
          void processOAuthPayload({
            type: 'MIRRORBOT_META_OAUTH_ERROR',
            channel: oauthChannel,
            code: oauthCode || undefined,
            error: oauthError,
          });
        } else if (oauthStatus === 'connected' || oauthStatus === 'connected_warning') {
          void (async () => {
            await fetchBackendStatus();
            await processOAuthPayload({
              type: 'MIRRORBOT_META_OAUTH_SUCCESS',
              channel: oauthChannel,
              autoConnected: true,
              subscriptionWarning: oauthWarning || undefined,
            });
          })();
        } else if (oauthStatus === 'select' && oauthSession) {
          void (async () => {
            try {
              const headers = await getBearerHeaders();
              const res = await fetch('/api/mirrorbot/meta-connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...headers },
                body: JSON.stringify({ action: 'get_session', sessionId: oauthSession }),
              });
              const data = await res.json().catch(() => null);
              if (res.ok && data?.success) {
                await processOAuthPayload({
                  type: 'MIRRORBOT_META_OAUTH_SUCCESS',
                  channel: data.channel || oauthChannel,
                  sessionId: data.sessionId,
                  autoConnected: false,
                  pages: data.pages || [],
                  whatsappNumbers: data.whatsappNumbers || [],
                });
              } else {
                await fetchBackendStatus();
              }
            } catch {
              await fetchBackendStatus();
            }
          })();
        }
      }
    }

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
      if (bc) {
        try {
          bc.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [user?.uid]);

  const handleConnectChannel = async (channel: MetaChannel) => {
    if (!user || !auth.currentUser || !hasGmailAccess) {
      onRequireSignUp();
      return;
    }

    setConnectingChannel(channel);
    setNotice(null);

    // On mobile browsers popups are frequently blocked or lose opener state; use direct same-tab redirect.
    const isMobileBrowser =
      typeof window !== 'undefined' &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') || window.innerWidth < 768);

    // On desktop, open the popup SYNCHRONOUSLY before any await so the browser never blocks it.
    let popup: Window | null = null;
    if (!isMobileBrowser && typeof window !== 'undefined') {
      popup = window.open(
        'about:blank',
        `mirrorbot_meta_${channel}`,
        'width=620,height=720,scrollbars=yes'
      );
      if (popup) {
        try {
          popup.document.title = 'Mirror Bot · Connecting...';
          popup.document.body.style.cssText =
            'margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0D0C;color:#F5F7F2;font-family:system-ui,sans-serif;font-size:14px;';
          popup.document.body.textContent =
            channel === 'whatsapp'
              ? 'Opening WhatsApp Business login...'
              : 'Opening Facebook login...';
        } catch {
          // Cross-origin or restricted blank document
        }
      }
    }

    try {
      const headers = await getBearerHeaders();
      const returnPath =
        typeof window !== 'undefined' && window.location.pathname.startsWith('/account')
          ? '/account'
          : '/mirrorbot';
      const res = await fetch(
        `/api/mirrorbot/meta-oauth-url?channel=${encodeURIComponent(channel)}&returnPath=${encodeURIComponent(returnPath)}`,
        { headers, cache: 'no-store' }
      );
      const data = await res.json().catch(() => null);

      if (!data?.configured || !data?.url) {
        if (popup && !popup.closed) {
          try {
            popup.close();
          } catch {
            // Ignore
          }
        }
        setConnectingChannel(null);
        setNotice({
          type: 'error',
          text:
            data?.error ||
            t(
              'Direct login is not active yet. Please contact MirrorBook support.',
              'ডিরেক্ট লগইন এখনো অ্যাক্টিভ হয়নি। মিরর বুক সাপোর্টে যোগাযোগ করুন।'
            ),
        });
        return;
      }

      if (popup && !popup.closed) {
        popup.location.href = data.url;
      } else {
        // Mobile or popup-blocked browser: cleanly navigate in the same tab (callback returns automatically)
        window.location.assign(data.url);
        return;
      }

      const pollTimer = window.setInterval(() => {
        if (!popup || popup.closed) {
          window.clearInterval(pollTimer);
          setConnectingChannel((curr) => (curr === channel ? null : curr));
          window.setTimeout(() => {
            try {
              const raw = window.localStorage.getItem('mirrorbot_meta_oauth_result');
              if (raw) {
                const parsed = JSON.parse(raw);
                window.localStorage.removeItem('mirrorbot_meta_oauth_result');
                if (parsed?.data) {
                  void processOAuthPayload(parsed.data);
                }
              }
            } catch {
              // Ignore
            }
            void fetchBackendStatus();
          }, 300);
        }
      }, 600);
    } catch (err: any) {
      if (popup && !popup.closed) {
        try {
          popup.close();
        } catch {
          // Ignore
        }
      }
      setConnectingChannel(null);
      setNotice({
        type: 'error',
        text: err?.message || t('Unable to start login right now.', 'এই মুহূর্তে লগইন শুরু করা যায়নি।'),
      });
    }
  };

  const handleConnectWhatsAppDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !auth.currentUser || savingDirectWa) return;

    const cleanPhoneId = directWaPhoneId.trim();
    const cleanToken = directWaToken.trim();
    const cleanWabaId = directWaWabaId.trim();

    if (!/^\d{5,32}$/.test(cleanPhoneId)) {
      setNotice({
        type: 'error',
        text: t(
          'Please enter a valid numeric WhatsApp Phone Number ID.',
          'অনুগ্রহ করে সঠিক সংখ্যার WhatsApp Phone Number ID দিন।'
        ),
      });
      return;
    }

    if (cleanToken.length < 20) {
      setNotice({
        type: 'error',
        text: t(
          'Please paste a valid WhatsApp Access Token.',
          'অনুগ্রহ করে সঠিক WhatsApp Access Token পেস্ট করুন।'
        ),
      });
      return;
    }

    setSavingDirectWa(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'connect_whatsapp_manual',
          phoneNumberId: cleanPhoneId,
          accessToken: cleanToken,
          wabaId: cleanWabaId || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            t(
              'Could not verify WhatsApp credentials.',
              'হোয়াটসঅ্যাপ Phone Number ID ও Token ভেরিফাই করা যায়নি।'
            )
        );
      }

      if (data.workspace) {
        mergeBackendWorkspace(data.workspace, 'whatsapp');
        await persistSafeChannelMeta(data.workspace, 'whatsapp');
      }
      setDirectWaToken('');
      setDirectWaPhoneId('');
      setDirectWaWabaId('');
      setShowDirectWaForm(false);
      const waWarn =
        typeof data.subscriptionWarning === 'string' && data.subscriptionWarning.trim()
          ? data.subscriptionWarning.trim()
          : '';
      setNotice({
        type: waWarn ? 'error' : 'success',
        text: waWarn || t('WhatsApp Business connected!', 'হোয়াটসঅ্যাপ বিজনেস কানেক্ট হয়েছে!'),
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || t('Failed to connect WhatsApp.', 'হোয়াটসঅ্যাপ কানেক্ট ব্যর্থ হয়েছে।'),
      });
    } finally {
      setSavingDirectWa(false);
    }
  };

  const handleConnectWhatsAppEnv = async () => {
    if (!user || !auth.currentUser || syncingEnvWa) return;
    setSyncingEnvWa(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'connect_whatsapp_env' }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not connect WhatsApp from server config.');
      }
      if (data.workspace) {
        mergeBackendWorkspace(data.workspace, 'whatsapp');
        await persistSafeChannelMeta(data.workspace, 'whatsapp');
      }
      setShowDirectWaForm(false);
      const envWarn =
        typeof data.subscriptionWarning === 'string' && data.subscriptionWarning.trim()
          ? data.subscriptionWarning.trim()
          : '';
      setNotice({
        type: envWarn ? 'error' : 'success',
        text:
          envWarn ||
          t('WhatsApp connected from server config!', 'সার্ভার কনফিগ থেকে হোয়াটসঅ্যাপ কানেক্ট হয়েছে!'),
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || 'Failed to sync WhatsApp from env.',
      });
    } finally {
      setSyncingEnvWa(false);
    }
  };

  const handleSelectPages = async (pageIds: string[]) => {
    if (!pendingSelection || !auth.currentUser || pageIds.length === 0) return;
    setConnectingChannel(pendingSelection.channel);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'connect_pages',
          sessionId: pendingSelection.sessionId,
          pageIds,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error || t('Could not connect selected Facebook Pages.', 'নির্বাচিত ফেসবুক পেজ কানেক্ট করা যায়নি।')
        );
      }
      if (data.workspace) {
        mergeBackendWorkspace(data.workspace, 'facebook');
        await persistSafeChannelMeta(data.workspace, 'facebook');
      }
      setPendingSelection(null);
      const count = typeof data.connectedCount === 'number' ? data.connectedCount : pageIds.length;
      const pageWarn =
        typeof data.subscriptionWarning === 'string' && data.subscriptionWarning.trim()
          ? data.subscriptionWarning.trim()
          : '';
      const conflictNote =
        Array.isArray(data.conflicts) && data.conflicts.length > 0
          ? ` (${data.conflicts.length} skipped: already linked to another account)`
          : '';
      setNotice({
        type: pageWarn ? 'error' : 'success',
        text:
          pageWarn ||
          (count === 1
            ? t(
                `Facebook Page & Messenger connected!${conflictNote}`,
                `ফেসবুক পেজ ও মেসেঞ্জার কানেক্ট হয়েছে!${conflictNote}`
              )
            : t(
                `${count} Facebook Pages connected!${conflictNote}`,
                `${count}টি ফেসবুক পেজ কানেক্ট হয়েছে!${conflictNote}`
              )),
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || t('Failed to connect selected Pages.', 'নির্বাচিত পেজ কানেক্ট ব্যর্থ হয়েছে।'),
      });
    } finally {
      setConnectingChannel(null);
    }
  };

  const handleTogglePageChannel = async (
    connectionId: string,
    field: 'messengerEnabled' | 'commentsEnabled',
    enabled: boolean
  ) => {
    if (!auth.currentUser || !user?.uid || togglingChannelKey) return;
    const key = `${connectionId}:${field}`;
    setTogglingChannelKey(key);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'toggle_connection_channels',
          connectionId,
          [field]: enabled,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.workspace) {
        mergeBackendWorkspace(data.workspace, 'status');
      } else {
        setNotice({
          type: 'error',
          text: data?.error || t('Could not update Page setting.', 'পেজ সেটিং আপডেট করা যায়নি।'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Network error while updating Page setting.', 'পেজ সেটিং আপডেট করার সময় নেটওয়ার্ক সমস্যা হয়েছে।'),
      });
    } finally {
      setTogglingChannelKey(null);
    }
  };

  const handleSelectPage = async (pageId: string) => {
    await handleSelectPages([pageId]);
  };

  const handleSelectWhatsApp = async (phoneNumberId: string) => {
    if (!pendingSelection || !auth.currentUser) return;
    setConnectingChannel('whatsapp');
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'connect_whatsapp',
          sessionId: pendingSelection.sessionId,
          phoneNumberId,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            t('Could not connect WhatsApp number.', 'হোয়াটসঅ্যাপ নম্বর কানেক্ট করা যায়নি।')
        );
      }
      if (data.workspace) {
        mergeBackendWorkspace(data.workspace, 'whatsapp');
        await persistSafeChannelMeta(data.workspace, 'whatsapp');
      }
      setPendingSelection(null);
      const waWarn =
        typeof data.subscriptionWarning === 'string' && data.subscriptionWarning.trim()
          ? data.subscriptionWarning.trim()
          : '';
      setNotice({
        type: waWarn ? 'error' : 'success',
        text: waWarn || t('WhatsApp Business connected!', 'হোয়াটসঅ্যাপ বিজনেস কানেক্ট হয়েছে!'),
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || t('Failed to connect WhatsApp.', 'হোয়াটসঅ্যাপ কানেক্ট ব্যর্থ হয়েছে।'),
      });
    } finally {
      setConnectingChannel(null);
    }
  };

  const handleResubscribeConnection = async (connectionId: string) => {
    if (!auth.currentUser || !user?.uid || resubscribingConnectionId) return;
    setResubscribingConnectionId(connectionId);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'resubscribe_connection', connectionId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.workspace) {
        mergeBackendWorkspace(data.workspace, 'status');
      }
      if (!res.ok || !data?.success) {
        setNotice({
          type: 'error',
          text:
            data?.error ||
            data?.subscriptionWarning ||
            t('Webhook subscription retry failed.', 'ওয়েবহুক সাবস্ক্রিপশন রিট্রাই ব্যর্থ হয়েছে।'),
        });
      } else {
        setNotice({
          type: data?.subscriptionWarning ? 'error' : 'success',
          text:
            data?.subscriptionWarning ||
            t('Webhook subscribed successfully!', 'ওয়েবহুক সফলভাবে সাবস্ক্রাইব হয়েছে!'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Network error while retrying webhook.', 'ওয়েবহুক রিট্রাই করার সময় নেটওয়ার্ক সমস্যা হয়েছে।'),
      });
    } finally {
      setResubscribingConnectionId(null);
    }
  };

  const handleTestPageConnection = async (connectionId: string) => {
    if (!auth.currentUser || !user?.uid || testingConnectionId) return;
    setTestingConnectionId(connectionId);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'test_page_connection', connectionId }),
      });
      const data = await res.json().catch(() => null);
      if (data?.workspace) {
        mergeBackendWorkspace(data.workspace, 'status');
      }
      if (res.ok && data?.checks) {
        const result: PageConnectionTestResult = {
          success: Boolean(data.success),
          connectionId: String(data.connectionId || connectionId),
          pageId: String(data.pageId || ''),
          pageName: String(data.pageName || ''),
          checkedAt: String(data.checkedAt || new Date().toISOString()),
          checks: data.checks,
          error: data.error,
          errorCode: data.errorCode,
          errorSubcode: data.errorSubcode,
          fbtraceId: data.fbtraceId,
        };
        setPageTestResults((prev) => ({ ...prev, [connectionId]: result }));
        setNotice({
          type: result.checks.canReceiveAndReply ? 'success' : 'error',
          text: result.checks.canReceiveAndReply
            ? t(
                `${result.pageName || result.pageId} passed live token, routing & Messenger webhook verification!`,
                `${result.pageName || result.pageId} লাইভ টোকেন, রাউটিং ও মেসেঞ্জার ওয়েবহুক টেস্টে সফল!`
              )
            : result.error ||
              t(
                'Live test found a configuration issue on this Page. Review the details below.',
                'লাইভ টেস্টে এই পেজে একটি সমস্যা পাওয়া গেছে। নিচে বিস্তারিত দেখুন।'
              ),
        });
      } else {
        setNotice({
          type: 'error',
          text:
            data?.error ||
            t('Could not test this Facebook Page connection.', 'এই ফেসবুক পেজ টেস্ট করা যায়নি।'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Network error while testing Page connection.', 'পেজ কানেকশন টেস্ট করার সময় নেটওয়ার্ক সমস্যা হয়েছে।'),
      });
    } finally {
      setTestingConnectionId(null);
    }
  };

  const handleDisconnect = async (
    channel: MetaChannel,
    connectionId?: string,
    externalId?: string
  ) => {
    if (!auth.currentUser || !user?.uid) return;
    setDisconnectingConnectionId(connectionId || channel);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'disconnect',
          channel,
          ...(connectionId ? { connectionId } : {}),
          ...(externalId ? { externalId } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.workspace) {
        const ws = data.workspace as SafeBackendWorkspace;
        mergeBackendWorkspace(ws, 'status');
        if (channel === 'whatsapp') {
          await syncMirrorBotChannelStatusToVault(user.uid, {
            whatsappConnected: ws.whatsapp.connected,
            whatsappPhoneId: ws.whatsapp.phoneNumberId || '',
            whatsappDisplayPhone: ws.whatsapp.displayPhone || '',
          });
        } else if (channel === 'messenger') {
          await syncMirrorBotChannelStatusToVault(user.uid, {
            messengerConnected: ws.messenger.connected,
          });
        } else {
          await syncMirrorBotChannelStatusToVault(user.uid, {
            facebookPageConnected: ws.facebookPage.connected,
            facebookPageId: ws.facebookPage.pageId || '',
            facebookPageName: ws.facebookPage.pageName || '',
            messengerConnected: ws.messenger.connected,
          });
        }
        setNotice({
          type: 'success',
          text: t('Channel disconnected.', 'চ্যানেল ডিসকানেক্ট করা হয়েছে।'),
        });
      } else {
        setNotice({
          type: 'error',
          text: data?.error || t('Could not disconnect channel.', 'চ্যানেল ডিসকানেক্ট করা যায়নি।'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Could not disconnect channel.', 'চ্যানেল ডিসকানেক্ট করা যায়নি।'),
      });
    } finally {
      setDisconnectingConnectionId(null);
    }
  };

  const handleToggleAutoReply = async () => {
    if (!user || !auth.currentUser || togglingAutoReply) return;
    setTogglingAutoReply(true);
    try {
      const currentVal =
        vaultWorkspace?.autoReplyEnabled ?? backendWorkspace?.autoReplyEnabled ?? true;
      const nextVal = !currentVal;
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'toggle_autoreply', enabled: nextVal }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.workspace) {
        mergeBackendWorkspace(data.workspace, 'status');
      }
      await syncMirrorBotChannelStatusToVault(user.uid, { autoReplyEnabled: nextVal });
    } finally {
      setTogglingAutoReply(false);
    }
  };

  const handleSuggestBotNames = async () => {
    setSuggestingNames(true);
    try {
      const cleanedPoints = editWorkPoints.map((p) => p.trim()).filter(Boolean);
      const res = await fetch('/api/mirrorbot/suggest-names', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: editBusinessName.trim() || 'My Business',
          whatYouSell: cleanedPoints.join(', '),
          language: isBangla ? 'bn' : 'en',
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data?.suggestions) && data.suggestions.length > 0) {
        const names = data.suggestions
          .map((item: unknown) =>
            typeof item === 'string'
              ? item.trim()
              : item && typeof item === 'object' && 'name' in item
                ? String((item as { name?: unknown }).name || '').trim()
                : ''
          )
          .filter(Boolean)
          .slice(0, 4);
        setSuggestedNames(
          names.length > 0 ? names : ['Mira', 'Alex', 'Smart Desk', 'Support Assistant']
        );
      } else {
        setSuggestedNames(['Mira', 'Alex', 'Smart Desk', 'Support Assistant']);
      }
    } catch {
      setSuggestedNames(['Mira', 'Alex', 'Smart Desk', 'Support Assistant']);
    } finally {
      setSuggestingNames(false);
    }
  };

  const handleSaveBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || savingBusiness) return;
    const cleanedBusiness = editBusinessName.trim();
    if (!cleanedBusiness) {
      setNotice({
        type: 'error',
        text: t('Please enter your business name.', 'অনুগ্রহ করে আপনার ব্যবসার নাম লিখুন।'),
      });
      return;
    }
    const cleanedBot = editBotName.trim() || 'AI Assistant';
    const cleanedPoints = editWorkPoints.map((p) => p.trim()).filter(Boolean).slice(0, 8);
    const currentAutoReply =
      vaultWorkspace?.autoReplyEnabled ?? backendWorkspace?.autoReplyEnabled ?? true;

    const nextIdentity = sanitizeVaultBusinessIdentity({
      businessName: cleanedBusiness,
      businessDescription: editBusinessDescription,
      websiteUrl: editWebsiteUrl,
      businessCategory: editBusinessCategory,
      contactInformation: editContactInformation,
      ownerName: editOwnerName,
      shopAddress: editShopAddress,
      businessPhone: editBusinessPhone,
      businessEmail: editBusinessEmail,
      openingHours: editOpeningHours,
      botName: cleanedBot,
      botDescription: editBotDescription,
    });

    setSavingBusiness(true);
    setNotice(null);
    try {
      if (onSaveBusinessInfo) {
        await onSaveBusinessInfo({
          businessName: nextIdentity.businessName,
          botName: nextIdentity.botName,
          workPoints: cleanedPoints,
          autoReplyEnabled: currentAutoReply,
          businessIdentity: nextIdentity,
          aiPersonality,
        });
        setBackendWorkspace((prev) =>
          prev
            ? {
                ...prev,
                businessName: nextIdentity.businessName,
                botName: nextIdentity.botName,
                workPoints: cleanedPoints,
                businessIdentity: nextIdentity,
                aiPersonality,
              }
            : prev
        );
      } else {
        await saveMirrorBotWorkspaceToVault(user.uid, {
          businessName: nextIdentity.businessName,
          botName: nextIdentity.botName,
          workPoints: cleanedPoints,
          autoReplyEnabled: currentAutoReply,
          businessIdentity: nextIdentity,
          aiPersonality,
        });
        const headers = await getBearerHeaders();
        if (headers.Authorization) {
          const res = await fetch('/api/mirrorbot/meta-connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              action: 'save_profile',
              businessName: nextIdentity.businessName,
              botName: nextIdentity.botName,
              websiteUrl: nextIdentity.websiteUrl,
              workPoints: cleanedPoints,
              autoReplyEnabled: currentAutoReply,
              knowledgeText,
              knowledgeItems,
              autoLearnKnowledge,
              businessIdentity: nextIdentity,
              aiPersonality,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.workspace) {
            mergeBackendWorkspace(data.workspace, 'status');
          }
        }
      }
      if (nextIdentity.websiteUrl && !websiteUrlInput) {
        setWebsiteUrlInput(nextIdentity.websiteUrl);
      }
      setBusinessDirty(false);
      setBotNameSyncState('synced');
      setNotice({
        type: 'success',
        text: t(
          `Saved! Your AI assistant is now live as "${nextIdentity.botName}".`,
          `সেভ হয়েছে! আপনার এআই এখন "${nextIdentity.botName}" নামে লাইভ কাজ করবে।`
        ),
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Unable to save business info right now.', 'ব্যবসার তথ্য সেভ করা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setSavingBusiness(false);
    }
  };

  const handleSaveAiPersonality = async () => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid || savingPersonality) return;
    const sanitized = sanitizeVaultAiPersonality(aiPersonality);
    setSavingPersonality(true);
    setPersonalityNotice(null);
    try {
      await saveMirrorBotAiPersonalityToVault(user.uid, sanitized);
      const headers = await getBearerHeaders();
      if (headers.Authorization) {
        const res = await fetch('/api/mirrorbot/meta-connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            action: 'save_personality',
            aiPersonality: sanitized,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.workspace) {
          mergeBackendWorkspace(data.workspace, 'status');
        }
      }
      setAiPersonality(sanitized);
      setPersonalityDirty(false);
      setPersonalityNotice({
        type: 'success',
        text: t('AI style saved and applied live!', 'এআই স্টাইল সেভ ও লাইভ চালু হয়েছে!'),
      });
    } catch (err: any) {
      setPersonalityNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not save AI style.', 'এআই স্টাইল সেভ করা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setSavingPersonality(false);
    }
  };

  const handleSaveIntegratedData = async (
    nextText = knowledgeText,
    nextItems = knowledgeItems,
    nextAutoLearn = autoLearnKnowledge,
    successMsg?: string
  ): Promise<boolean> => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid) {
      setNotice({
        type: 'error',
        text: t(
          'Your login session is not ready. Please refresh or sign in again with your Gmail account.',
          'আপনার লগইন সেশন প্রস্তুত নয়। অনুগ্রহ করে পেজটি রিলোড করুন অথবা Gmail দিয়ে আবার সাইন ইন করুন।'
        ),
      });
      return false;
    }
    setSavingKnowledge(true);
    setNotice(null);
    try {
      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText: nextText,
        knowledgeItems: nextItems,
        autoLearnKnowledge: nextAutoLearn,
      });

      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'save',
          knowledgeText: nextText,
          knowledgeItems: nextItems,
          autoLearnKnowledge: nextAutoLearn,
          businessName:
            editBusinessName.trim() ||
            vaultWorkspace?.businessName ||
            backendWorkspace?.businessName ||
            'My Business',
          botName:
            editBotName.trim() ||
            vaultWorkspace?.businessIdentity?.botName ||
            vaultWorkspace?.botName ||
            backendWorkspace?.businessIdentity?.botName ||
            backendWorkspace?.botName ||
            'AI Assistant',
          workPoints:
            vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
              ? vaultWorkspace.workPoints
              : backendWorkspace?.workPoints || [],
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.knowledgeItems)) {
        setKnowledgeItems(data.knowledgeItems);
      }
      setKnowledgeDirty(false);
      setNotice({
        type: 'success',
        text:
          successMsg || t('Business knowledge saved!', 'ব্যবসার তথ্যভাণ্ডার সেভ হয়েছে!'),
      });
      return true;
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not save business knowledge.', 'ব্যবসার তথ্য সংরক্ষণ করা যায়নি।'),
          isBangla
        ),
      });
      return false;
    } finally {
      setSavingKnowledge(false);
    }
  };

  const handleToggleAutoLearn = async () => {
    const nextVal = !autoLearnKnowledge;
    setAutoLearnKnowledge(nextVal);
    await handleSaveIntegratedData(
      knowledgeText,
      knowledgeItems,
      nextVal,
      nextVal
        ? t('Auto-Learn turned ON.', 'অটো-লার্ন চালু করা হয়েছে।')
        : t('Auto-Learn turned OFF.', 'অটো-লার্ন বন্ধ করা হয়েছে।')
    );
  };

  const handleStructureFromData = async () => {
    if (!user || !auth.currentUser || structuringKnowledge) return;
    if (!knowledgeText.trim()) return;

    setStructuringKnowledge(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'structure_from_data',
          knowledgeText,
          knowledgeItems,
          autoLearnKnowledge,
          businessName:
            editBusinessName.trim() ||
            vaultWorkspace?.businessName ||
            backendWorkspace?.businessName ||
            'My Business',
          botName:
            editBotName.trim() ||
            vaultWorkspace?.businessIdentity?.botName ||
            vaultWorkspace?.botName ||
            backendWorkspace?.businessIdentity?.botName ||
            backendWorkspace?.botName ||
            'AI Assistant',
          workPoints:
            vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
              ? vaultWorkspace.workPoints
              : backendWorkspace?.workPoints || [],
          language: isBangla ? 'bn' : 'en',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error || t('Could not organize data right now.', 'এই মুহূর্তে ডাটা সাজানো যায়নি।')
        );
      }

      const nextItems: MirrorBotKnowledgeItem[] = Array.isArray(data.knowledgeItems)
        ? data.knowledgeItems
        : knowledgeItems;
      setKnowledgeItems(nextItems);
      setKnowledgeDirty(false);
      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems: nextItems,
        autoLearnKnowledge,
      });

      const addedCount = Array.isArray(data.generatedItems) ? data.generatedItems.length : 0;
      setNotice({
        type: 'success',
        text: isBangla
          ? `আপনার তথ্য থেকে ${addedCount}টি আইটেম সাজিয়ে সেভ করা হয়েছে!`
          : `Organized and saved ${addedCount} items from your business info!`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not organize items.', 'আইটেম তৈরি করা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setStructuringKnowledge(false);
    }
  };

  const handleAiGenerateNewData = async () => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid || generatingKnowledge) return;
    setGeneratingKnowledge(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'ai_generate_new',
          topic: aiTopicFocus.trim(),
          knowledgeText,
          knowledgeItems,
          autoLearnKnowledge,
          businessName:
            editBusinessName.trim() ||
            vaultWorkspace?.businessName ||
            backendWorkspace?.businessName ||
            'My Business',
          botName:
            editBotName.trim() ||
            vaultWorkspace?.businessIdentity?.botName ||
            vaultWorkspace?.botName ||
            backendWorkspace?.businessIdentity?.botName ||
            backendWorkspace?.botName ||
            'AI Assistant',
          workPoints:
            vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
              ? vaultWorkspace.workPoints
              : backendWorkspace?.workPoints || [],
          language: isBangla ? 'bn' : 'en',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error || t('Could not generate FAQs right now.', 'প্রশ্নোত্তর তৈরি করা যায়নি।')
        );
      }

      const nextItems: MirrorBotKnowledgeItem[] = Array.isArray(data.knowledgeItems)
        ? data.knowledgeItems
        : knowledgeItems;
      setKnowledgeItems(nextItems);
      setAiTopicFocus('');
      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems: nextItems,
        autoLearnKnowledge,
      });

      const addedCount =
        typeof data.addedCount === 'number'
          ? data.addedCount
          : Array.isArray(data.newItems)
            ? data.newItems.length
            : Array.isArray(data.generatedItems)
              ? data.generatedItems.length
              : 0;
      setNotice({
        type: 'success',
        text: isBangla
          ? `${addedCount}টি নতুন প্রশ্নোত্তর তৈরি ও সেভ করা হয়েছে!`
          : `Generated and saved ${addedCount} new FAQ items!`,
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not generate FAQs.', 'নতুন প্রশ্নোত্তর তৈরি করা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setGeneratingKnowledge(false);
    }
  };

  const handleImportWebsite = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !auth.currentUser || importingWebsite) return;

    const trimmedUrl = websiteUrlInput.trim();
    if (!trimmedUrl) {
      setWebsiteImportStatus({
        type: 'error',
        text: t('Please enter a website URL.', 'অনুগ্রহ করে ওয়েবসাইট লিংক দিন।'),
      });
      return;
    }

    setImportingWebsite(true);
    setWebsiteImportStatus(null);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'import_website',
          websiteUrl: trimmedUrl,
          language: isBangla ? 'bn' : 'en',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            t(
              'Could not import website content. Please verify the URL.',
              'ওয়েবসাইটের তথ্য ইমপোর্ট করা যায়নি। লিংকটি সঠিক আছে কি না দেখুন।'
            )
        );
      }

      const nextWebsiteUrl = String(data.websiteUrl || trimmedUrl);
      const nextWebsiteText = String(data.websiteKnowledgeText || '');
      const nextImportedAt = String(data.websiteImportedAt || new Date().toISOString());
      const nextPages =
        typeof data.websitePagesCrawled === 'number' ? data.websitePagesCrawled : 1;
      const nextItems: MirrorBotKnowledgeItem[] = Array.isArray(data.knowledgeItems)
        ? data.knowledgeItems
        : knowledgeItems;
      const importedCardsCount =
        typeof data.importedCardsCount === 'number' ? data.importedCardsCount : 0;

      setImportedWebsiteUrl(nextWebsiteUrl);
      setWebsiteUrlInput(nextWebsiteUrl);
      setWebsiteKnowledgeText(nextWebsiteText);
      setWebsiteKnowledgeDirty(false);
      setWebsiteImportedAt(nextImportedAt);
      setWebsitePagesCrawled(nextPages);
      setKnowledgeItems(nextItems);

      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems: nextItems,
        autoLearnKnowledge,
        websiteUrl: nextWebsiteUrl,
        websiteKnowledgeText: nextWebsiteText,
        websiteImportedAt: nextImportedAt,
        websitePagesCrawled: nextPages,
      });

      const ext = data.extractedIdentity;
      if (
        ext &&
        typeof ext === 'object' &&
        (ext.businessName ||
          ext.businessDescription ||
          ext.businessCategory ||
          ext.contactInformation)
      ) {
        setExtractedWebsiteIdentity({
          businessName: String(ext.businessName || '').trim(),
          businessDescription: String(ext.businessDescription || '').trim(),
          businessCategory: String(ext.businessCategory || '').trim(),
          contactInformation: String(ext.contactInformation || '').trim(),
          websiteUrl: String(ext.websiteUrl || nextWebsiteUrl).trim(),
        });
      } else {
        setExtractedWebsiteIdentity(null);
      }

      const msg = isBangla
        ? `${nextPages}টি পেজ থেকে ${importedCardsCount}টি তথ্য ইমপোর্ট হয়েছে!`
        : `Imported ${importedCardsCount} items from ${nextPages} page${nextPages === 1 ? '' : 's'}!`;

      setWebsiteImportStatus({ type: 'success', text: msg });
    } catch (err: any) {
      const errMsg = formatFirestoreUserError(
        err,
        t('Unable to import website right now.', 'ওয়েবসাইট ইমপোর্ট করা যায়নি।'),
        isBangla
      );
      setWebsiteImportStatus({ type: 'error', text: errMsg });
    } finally {
      setImportingWebsite(false);
    }
  };

  const handleSaveEditedWebsiteKnowledge = async () => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid || savingWebsiteKnowledge) return;
    setSavingWebsiteKnowledge(true);
    setWebsiteImportStatus(null);
    try {
      const cleanedText = websiteKnowledgeText.trim().slice(0, 10000);
      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems,
        autoLearnKnowledge,
        websiteUrl: importedWebsiteUrl || websiteUrlInput.trim(),
        websiteKnowledgeText: cleanedText,
        websiteImportedAt: websiteImportedAt || new Date().toISOString(),
        websitePagesCrawled,
      });

      const headers = await getBearerHeaders();
      if (headers.Authorization) {
        await fetch('/api/mirrorbot/knowledge', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            action: 'save_website_knowledge',
            websiteUrl: importedWebsiteUrl || websiteUrlInput.trim(),
            websiteKnowledgeText: cleanedText,
          }),
        });
      }

      setWebsiteKnowledgeText(cleanedText);
      setWebsiteKnowledgeDirty(false);
      setWebsiteImportStatus({
        type: 'success',
        text: t('Website text saved!', 'ওয়েবসাইটের তথ্য সেভ হয়েছে!'),
      });
    } catch (err: any) {
      setWebsiteImportStatus({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not save website text.', 'ওয়েবসাইটের তথ্য সেভ করা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setSavingWebsiteKnowledge(false);
    }
  };

  const handleApplyExtractedWebsiteIdentity = async () => {
    if (!user || !extractedWebsiteIdentity || applyingWebsiteIdentity) return;
    setApplyingWebsiteIdentity(true);
    setWebsiteImportStatus(null);
    try {
      const currentIdentity = sanitizeVaultBusinessIdentity(
        vaultWorkspace?.businessIdentity || backendWorkspace?.businessIdentity,
        {
          businessName: vaultWorkspace?.businessName || backendWorkspace?.businessName || '',
          botName: vaultWorkspace?.botName || backendWorkspace?.botName || 'AI Assistant',
          websiteUrl: vaultWorkspace?.websiteUrl || backendWorkspace?.websiteUrl || '',
        }
      );

      const mergedIdentity = sanitizeVaultBusinessIdentity({
        businessName: extractedWebsiteIdentity.businessName || currentIdentity.businessName,
        businessDescription:
          extractedWebsiteIdentity.businessDescription || currentIdentity.businessDescription,
        websiteUrl: extractedWebsiteIdentity.websiteUrl || currentIdentity.websiteUrl,
        businessCategory:
          extractedWebsiteIdentity.businessCategory || currentIdentity.businessCategory,
        contactInformation:
          extractedWebsiteIdentity.contactInformation || currentIdentity.contactInformation,
        ownerName: currentIdentity.ownerName,
        shopAddress: currentIdentity.shopAddress,
        businessPhone: currentIdentity.businessPhone,
        businessEmail: currentIdentity.businessEmail,
        openingHours: currentIdentity.openingHours,
        botName: currentIdentity.botName || 'AI Assistant',
        botDescription: currentIdentity.botDescription,
      });

      const currentPoints =
        vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
          ? vaultWorkspace.workPoints
          : backendWorkspace?.workPoints || [];
      const currentAutoReply =
        vaultWorkspace?.autoReplyEnabled ?? backendWorkspace?.autoReplyEnabled ?? true;

      if (onSaveBusinessInfo) {
        await onSaveBusinessInfo({
          businessName: mergedIdentity.businessName || 'My Business',
          botName: mergedIdentity.botName || 'AI Assistant',
          workPoints: currentPoints,
          autoReplyEnabled: currentAutoReply,
          businessIdentity: mergedIdentity,
          aiPersonality,
        });
      } else {
        await saveMirrorBotWorkspaceToVault(user.uid, {
          businessName: mergedIdentity.businessName || 'My Business',
          botName: mergedIdentity.botName || 'AI Assistant',
          workPoints: currentPoints,
          autoReplyEnabled: currentAutoReply,
          businessIdentity: mergedIdentity,
          aiPersonality,
        });
        const headers = await getBearerHeaders();
        if (headers.Authorization) {
          const res = await fetch('/api/mirrorbot/meta-connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({
              action: 'save_profile',
              businessName: mergedIdentity.businessName || 'My Business',
              botName: mergedIdentity.botName || 'AI Assistant',
              websiteUrl: mergedIdentity.websiteUrl,
              workPoints: currentPoints,
              autoReplyEnabled: currentAutoReply,
              businessIdentity: mergedIdentity,
              aiPersonality,
            }),
          });
          const data = await res.json().catch(() => null);
          if (res.ok && data?.workspace) {
            mergeBackendWorkspace(data.workspace, 'status');
          }
        }
      }

      setBusinessDirty(false);
      setExtractedWebsiteIdentity(null);
      setWebsiteImportStatus({
        type: 'success',
        text: t('Applied to your Business Identity!', 'ব্যবসার পরিচয়ে যুক্ত হয়েছে!'),
      });
    } catch {
      setWebsiteImportStatus({
        type: 'error',
        text: t('Could not apply extracted identity.', 'তথ্যগুলো যুক্ত করা যায়নি।'),
      });
    } finally {
      setApplyingWebsiteIdentity(false);
    }
  };

  const handleClearWebsiteKnowledge = async () => {
    if (!user || !auth.currentUser || clearingWebsite) return;
    setClearingWebsite(true);
    setWebsiteImportStatus(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'clear_website' }),
      });
      const data = await res.json().catch(() => null);
      const nextItems: MirrorBotKnowledgeItem[] = Array.isArray(data?.knowledgeItems)
        ? data.knowledgeItems
        : knowledgeItems.filter((item) => item.source !== 'website_import');

      setImportedWebsiteUrl('');
      setWebsiteUrlInput('');
      setWebsiteKnowledgeText('');
      setWebsiteKnowledgeDirty(false);
      setWebsiteImportedAt('');
      setWebsitePagesCrawled(0);
      setExtractedWebsiteIdentity(null);
      setKnowledgeItems(nextItems);

      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems: nextItems,
        autoLearnKnowledge,
        websiteUrl: '',
        websiteKnowledgeText: '',
        websiteImportedAt: '',
        websitePagesCrawled: 0,
      });

      setWebsiteImportStatus({
        type: 'success',
        text: t('Imported website removed.', 'ইমপোর্ট করা ওয়েবসাইট মুছে ফেলা হয়েছে।'),
      });
    } catch (err: any) {
      setWebsiteImportStatus({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not remove website data.', 'ওয়েবসাইটের তথ্য মুছে ফেলা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setClearingWebsite(false);
    }
  };

  const handleAddManualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid) {
      setNotice({
        type: 'error',
        text: t(
          'Your login session is not ready. Please refresh or sign in again with your Gmail account.',
          'আপনার লগইন সেশন প্রস্তুত নয়। অনুগ্রহ করে পেজটি রিলোড করুন অথবা Gmail দিয়ে আবার সাইন ইন করুন।'
        ),
      });
      return;
    }
    const title = newCardTitle.trim();
    const content = newCardContent.trim();
    if (!title || !content) return;

    const prevItems = knowledgeItems;
    const newItem: MirrorBotKnowledgeItem = {
      id: `kb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: title.slice(0, 100),
      category: newCardCategory,
      content: content.slice(0, 500),
      source: 'manual',
      createdAt: new Date().toISOString(),
    };

    const nextItems = [newItem, ...knowledgeItems].slice(0, 30);
    setKnowledgeItems(nextItems);

    const saved = await handleSaveIntegratedData(
      knowledgeText,
      nextItems,
      autoLearnKnowledge,
      t('Item added!', 'নতুন আইটেম যোগ করা হয়েছে!')
    );
    if (saved) {
      setNewCardTitle('');
      setNewCardContent('');
      setShowAddCardForm(false);
    } else {
      setKnowledgeItems(prevItems);
    }
  };

  const handleUpdateKnowledgeItem = async (
    itemId: string,
    updates: { title: string; category: MirrorBotKnowledgeCategory; content: string }
  ) => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid) return;
    const prevItems = knowledgeItems;
    const nextItems = knowledgeItems.map((item) =>
      item.id === itemId
        ? {
            ...item,
            title: updates.title.trim().slice(0, 100),
            category: updates.category,
            content: updates.content.trim().slice(0, 500),
          }
        : item
    );
    setKnowledgeItems(nextItems);
    const saved = await handleSaveIntegratedData(
      knowledgeText,
      nextItems,
      autoLearnKnowledge,
      t('Item updated!', 'আইটেম আপডেট করা হয়েছে!')
    );
    if (!saved) {
      setKnowledgeItems(prevItems);
    }
  };

  const handleDeleteKnowledgeItem = async (itemId: string) => {
    if (!user || !auth.currentUser || auth.currentUser.uid !== user.uid || deletingCardId) return;
    const prevItems = knowledgeItems;
    setDeletingCardId(itemId);
    setNotice(null);
    try {
      const nextItems = knowledgeItems.filter((item) => item.id !== itemId);
      setKnowledgeItems(nextItems);
      await saveMirrorBotKnowledgeToVault(user.uid, {
        knowledgeText,
        knowledgeItems: nextItems,
        autoLearnKnowledge,
      });
      const headers = await getBearerHeaders();
      await fetch('/api/mirrorbot/knowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'delete_item', itemId }),
      });
      setNotice({
        type: 'success',
        text: t('Knowledge item deleted.', 'তথ্য আইটেমটি মুছে ফেলা হয়েছে।'),
      });
    } catch (err: any) {
      setKnowledgeItems(prevItems);
      setNotice({
        type: 'error',
        text: formatFirestoreUserError(
          err,
          t('Could not delete knowledge item.', 'তথ্য আইটেমটি মুছে ফেলা যায়নি।'),
          isBangla
        ),
      });
    } finally {
      setDeletingCardId(null);
    }
  };

  const handleSendTestAutoReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !auth.currentUser || testingReply) return;
    const trimmedMessage = testMessage.trim();
    if (!trimmedMessage) return;

    setTestingReply(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          action: 'test_reply',
          senderName: testSenderName.trim() || (isBangla ? 'টেস্ট কাস্টমার' : 'Test Customer'),
          message: trimmedMessage,
          businessName: vaultWorkspace?.businessName || backendWorkspace?.businessName || 'My Business',
          botName: vaultWorkspace?.botName || backendWorkspace?.botName || 'AI Assistant',
          businessIdentity: sanitizeVaultBusinessIdentity(
            vaultWorkspace?.businessIdentity || backendWorkspace?.businessIdentity,
            {
              businessName: vaultWorkspace?.businessName || backendWorkspace?.businessName || '',
              botName: vaultWorkspace?.botName || backendWorkspace?.botName || 'AI Assistant',
              websiteUrl: importedWebsiteUrl,
            }
          ),
          aiPersonality,
          workPoints:
            vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
              ? vaultWorkspace.workPoints
              : backendWorkspace?.workPoints || [],
          knowledgeText,
          knowledgeItems,
          websiteUrl: importedWebsiteUrl,
          websiteKnowledgeText,
          autoLearnKnowledge,
        }),
      });
      const data = await res.json().catch(() => null);
      if (Array.isArray(data?.logs)) setReplyLogs(data.logs);
      if (Array.isArray(data?.recipients)) setRecipients(data.recipients);

      if (data?.newlyLearnedItem && Array.isArray(data?.knowledgeItems)) {
        setKnowledgeItems(data.knowledgeItems);
        saveMirrorBotKnowledgeToVault(user.uid, {
          knowledgeText,
          knowledgeItems: data.knowledgeItems,
          autoLearnKnowledge,
        }).catch(() => {});
      }

      if (!res.ok || !data?.success) {
        setNotice({
          type: 'error',
          text:
            data?.error ||
            t('Could not run test reply right now.', 'এই মুহূর্তে টেস্ট রিপ্লাই তৈরি করা যায়নি।'),
        });
      } else {
        setTestMessage('');
        setActiveActivitySubTab('recent');
        setChannelFilter('all');
        setNotice({
          type: 'success',
          text: t('Test reply recorded in history!', 'টেস্ট রিপ্লাই হিস্ট্রিতে রেকর্ড করা হয়েছে!'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Network error while testing reply.', 'টেস্ট করার সময় নেটওয়ার্ক সমস্যা হয়েছে।'),
      });
    } finally {
      setTestingReply(false);
    }
  };

  const handleClearReplyLogs = async () => {
    if (!user || !auth.currentUser || clearingLogs) return;
    setClearingLogs(true);
    setNotice(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/mirrorbot/meta-replies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ action: 'clear_logs' }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setReplyLogs(Array.isArray(data.logs) ? data.logs : []);
        setRecipients(Array.isArray(data.recipients) ? data.recipients : []);
        setConfirmingClear(false);
        setNotice({
          type: 'success',
          text: t('Reply history cleared.', 'রিপ্লাই হিস্ট্রি মুছে ফেলা হয়েছে।'),
        });
      }
    } catch {
      setNotice({
        type: 'error',
        text: t('Could not clear reply history.', 'রিপ্লাই হিস্ট্রি মুছে ফেলা যায়নি।'),
      });
    } finally {
      setClearingLogs(false);
    }
  };

  // Step 1 Gate: Require MirrorBook account created/signed-in with Gmail
  if (!user || !hasGmailAccess) {
    const handleGateGoogleClick = async () => {
      if (!onGoogleSignIn) {
        onRequireSignUp();
        return;
      }
      setGateAuthError(null);
      setGoogleSigningIn(true);
      try {
        await onGoogleSignIn();
      } catch (err: any) {
        setGateAuthError(
          err?.message ||
            t('Google sign-in failed. Please try again.', 'গুগল সাইন ইন ব্যর্থ হয়েছে। আবার চেষ্টা করুন।')
        );
      } finally {
        setGoogleSigningIn(false);
      }
    };

    return (
      <div className="min-h-[75vh] bg-[#0B0D0C] text-[#F5F7F2] px-4 py-10 sm:px-6 lg:px-8 flex items-center justify-center">
        <div className="w-full max-w-md rounded-xl border border-white/[0.09] bg-[#121614] p-5 sm:p-7 space-y-5">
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

          <div className="flex items-center gap-3">
            <img
              src="/mirrorbot-icon.png"
              alt="Mirror Bot"
              width={40}
              height={40}
              loading="eager"
              decoding="async"
              className="h-10 w-10 rounded-lg border border-white/[0.1] bg-[#0B0D0C] p-1 object-contain shrink-0"
            />
            <div>
              <h1 className="font-display text-xl font-bold text-[#F5F7F2]">
                {t('Mirror Bot', 'মিরর বট')}
              </h1>
              <p className="text-xs text-[#9AA49C]">
                {t('Gmail Account Required', 'জিমেইল অ্যাকাউন্ট প্রয়োজন')}
              </p>
            </div>
          </div>

          {user && !hasGmailAccess ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200 leading-relaxed">
              {t(
                `You are currently signed in with ${user.email || 'a non-Gmail account'}. Please sign in with a Gmail account to access Mirror Bot.`,
                `আপনি বর্তমানে ${user.email || 'অন্য ইমেইল'} দিয়ে লগইন আছেন। মিরর বট ব্যবহার করতে অনুগ্রহ করে আপনার Gmail অ্যাকাউন্ট দিয়ে সাইন ইন করুন।`
              )}
            </div>
          ) : (
            <p className="text-sm text-[#D4DBD5] leading-relaxed">
              {t(
                'Create or sign in to your MirrorBook account using Gmail first. After signing in, connect your Facebook Page or WhatsApp Business to start using Mirror Bot.',
                'মিরর বট ব্যবহার করতে প্রথমে আপনার Gmail দিয়ে মিরর বুকে অ্যাকাউন্ট তৈরি বা সাইন ইন করুন। এরপর ফেসবুক পেজ বা হোয়াটসঅ্যাপ বিজনেস কানেক্ট করে অটো-রিপ্লাই চালু করুন।'
              )}
            </p>
          )}

          {/* Clean 3-Step Journey */}
          <ol className="space-y-2.5 text-xs text-[#C6CEC8] border-y border-white/[0.07] py-4">
            <li className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#B7F34A] text-[11px] font-bold text-[#0B0D0C]">
                1
              </span>
              <span className="font-medium text-[#F5F7F2]">
                {t('Create / Sign in with Gmail on MirrorBook', 'জিমেইল দিয়ে মিরর বুকে অ্যাকাউন্ট করুন')}
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/[0.16] text-[11px] font-semibold text-[#9AA49C]">
                2
              </span>
              <span>
                {t('Connect Facebook Page or WhatsApp Business', 'ফেসবুক পেজ বা হোয়াটসঅ্যাপ বিজনেস কানেক্ট করুন')}
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/[0.16] text-[11px] font-semibold text-[#9AA49C]">
                3
              </span>
              <span>
                {t('Customize bot name & activate 24/7 AI replies', 'বটের নাম ও তথ্য সেট করে ২৪/৭ অটো-রিপ্লাই চালান')}
              </span>
            </li>
          </ol>

          {gateAuthError && (
            <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2">
              <AlertCircle size={14} className="shrink-0 text-red-400 mt-0.5" />
              <span>{gateAuthError}</span>
            </div>
          )}

          <div className="space-y-2.5">
            {onGoogleSignIn && (
              <button
                type="button"
                onClick={() => void handleGateGoogleClick()}
                disabled={googleSigningIn}
                className="w-full min-h-[44px] py-2.5 px-4 bg-[#F5F7F2] hover:bg-white text-[#0B0D0C] font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
              >
                {googleSigningIn ? (
                  <>
                    <Loader2 size={15} className="animate-spin text-[#0B0D0C]" />
                    <span>{t('Connecting Gmail...', 'জিমেইলে কানেক্ট হচ্ছে...')}</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                    <span>{t('Continue with Google (Gmail)', 'জিমেইল (Google) দিয়ে শুরু করুন')}</span>
                  </>
                )}
              </button>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRequireSignUp}
                className="min-h-[42px] rounded-lg glossy-btn py-2 px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <UserPlus size={13} />
                <span>{t('Sign Up with Gmail', 'জিমেইল সাইন আপ')}</span>
              </button>
              <button
                type="button"
                onClick={onRequireSignIn}
                className="min-h-[42px] rounded-lg border border-white/[0.12] bg-[#0B0D0C] py-2 px-3 text-xs font-medium text-[#D4DBD5] hover:border-white/[0.25] hover:text-[#F5F7F2] transition-colors cursor-pointer"
              >
                {t('Sign In', 'সাইন ইন')}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Derived live identity & channel status
  const savedBusinessIdentity = sanitizeVaultBusinessIdentity(
    vaultWorkspace?.businessIdentity || backendWorkspace?.businessIdentity,
    {
      businessName: vaultWorkspace?.businessName || backendWorkspace?.businessName || 'My Business',
      botName: vaultWorkspace?.botName || backendWorkspace?.botName || 'AI Assistant',
      websiteUrl:
        importedWebsiteUrl || vaultWorkspace?.websiteUrl || backendWorkspace?.websiteUrl || '',
    }
  );

  const liveBusinessIdentity: MirrorBotBusinessIdentity = businessDirty
    ? sanitizeVaultBusinessIdentity({
        businessName: editBusinessName || savedBusinessIdentity.businessName,
        businessDescription: editBusinessDescription,
        websiteUrl: editWebsiteUrl,
        businessCategory: editBusinessCategory,
        contactInformation: editContactInformation,
        ownerName: editOwnerName,
        shopAddress: editShopAddress,
        businessPhone: editBusinessPhone,
        businessEmail: editBusinessEmail,
        openingHours: editOpeningHours,
        botName: editBotName || 'AI Assistant',
        botDescription: editBotDescription,
      })
    : savedBusinessIdentity;

  const activeBusinessName = liveBusinessIdentity.businessName || 'My Business';
  const activeBotName = liveBusinessIdentity.botName || 'AI Assistant';
  const activeWorkPoints = businessDirty
    ? editWorkPoints.map((p) => p.trim()).filter(Boolean)
    : vaultWorkspace?.workPoints && vaultWorkspace.workPoints.length > 0
      ? vaultWorkspace.workPoints
      : backendWorkspace?.workPoints || [];
  const autoReplyEnabled =
    vaultWorkspace?.autoReplyEnabled ?? backendWorkspace?.autoReplyEnabled ?? true;

  const connectedFacebookPages = (backendWorkspace?.facebookPages || []).filter(
    (p) => p.status !== 'disconnected'
  );
  const connectedWhatsAppAccounts = (backendWorkspace?.whatsappAccounts || []).filter(
    (w) => w.status !== 'disconnected'
  );

  const fbConnected = Boolean(
    connectedFacebookPages.length > 0 ||
      backendWorkspace?.facebookPage.connected ||
      vaultWorkspace?.facebookPageConnected
  );
  const baseFbLabel =
    connectedFacebookPages[0]?.pageName ||
    backendWorkspace?.facebookPage.pageName ||
    vaultWorkspace?.facebookPageName ||
    t('Facebook Page', 'ফেসবুক পেজ');
  const fbLabel =
    connectedFacebookPages.length > 1
      ? `${baseFbLabel} (+${connectedFacebookPages.length - 1})`
      : baseFbLabel;

  const msgConnected = Boolean(
    connectedFacebookPages.some((p) => p.messengerEnabled && p.webhookSubscribed) ||
      backendWorkspace?.messenger.connected ||
      vaultWorkspace?.messengerConnected
  );

  const waConnected = Boolean(
    connectedWhatsAppAccounts.length > 0 ||
      backendWorkspace?.whatsapp.connected ||
      vaultWorkspace?.whatsappConnected
  );
  const baseWaLabel =
    connectedWhatsAppAccounts[0]?.displayPhone ||
    connectedWhatsAppAccounts[0]?.verifiedName ||
    backendWorkspace?.whatsapp.displayPhone ||
    backendWorkspace?.whatsapp.verifiedName ||
    vaultWorkspace?.whatsappDisplayPhone ||
    t('WhatsApp', 'হোয়াটসঅ্যাপ');
  const waLabel =
    connectedWhatsAppAccounts.length > 1
      ? `${baseWaLabel} (+${connectedWhatsAppAccounts.length - 1})`
      : baseWaLabel;

  const hasConnectedChannel = fbConnected || msgConnected || waConnected;

  const renderConnectRequiredGate = () => (
    <section className="rounded-xl border border-white/[0.08] bg-[#121614] p-6 sm:p-8 text-center space-y-4">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#B7F34A]/30 bg-[#B7F34A]/10 text-[#B7F34A]">
        <Lock size={18} />
      </div>
      <div className="space-y-1.5 max-w-md mx-auto">
        <h2 className="font-display text-base font-bold text-[#F5F7F2]">
          {t('Connect a Channel First', 'আগে একটি চ্যানেল কানেক্ট করুন')}
        </h2>
        <p className="text-xs text-[#9AA49C] leading-relaxed">
          {t(
            'Connect your Facebook Page or WhatsApp Business first to unlock Business Setup, AI Style, and live auto-replies.',
            'মিরর বটের নাম, ব্যবসার তথ্য, এআই স্টাইল এবং অটো-রিপ্লাই ব্যবহার করতে প্রথমে আপনার ফেসবুক পেজ অথবা হোয়াটসঅ্যাপ বিজনেস কানেক্ট করুন।'
          )}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setActiveTab('channels')}
        className="inline-flex min-h-[42px] items-center justify-center rounded-lg glossy-btn px-5 py-2 text-xs font-bold cursor-pointer"
      >
        {t('Go to Channels', 'চ্যানেল কানেক্টে যান')}
      </button>
    </section>
  );

  const innerContent = (
    <div className="space-y-4">
      {/* 1. Compact Header + Inline Channel Status + Single-Line Tabs */}
      <MirrorBotOverview
        embeddedInVault={embeddedInVault}
        onNavigateHome={onNavigateHome}
        businessName={activeBusinessName}
        botName={activeBotName}
        autoReplyEnabled={autoReplyEnabled}
        togglingAutoReply={togglingAutoReply}
        onToggleAutoReply={handleToggleAutoReply}
        fbConnected={fbConnected}
        fbLabel={fbLabel}
        msgConnected={msgConnected}
        waConnected={waConnected}
        waLabel={waLabel}
        hasConnectedChannel={hasConnectedChannel}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        repliesCount={replyLogs.length}
        isOwnerAdmin={isOwnerAdmin}
      />

      {/* Step 2 Onboarding Banner (shown cleanly until at least 1 channel is connected) */}
      {!hasConnectedChannel && !loadingStatus && (
        <div className="rounded-xl border border-[#B7F34A]/30 bg-[#B7F34A]/[0.06] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-[#E5F9C2]">
              {t(
                'Step 2 of 3 · Connect Facebook Page or WhatsApp Business',
                'ধাপ ২ / ৩ · ফেসবুক পেজ অথবা হোয়াটসঅ্যাপ বিজনেস কানেক্ট করুন'
              )}
            </p>
            <p className="text-[11px] text-[#B7C3B9] leading-relaxed">
              {t(
                'Your Gmail account is verified. Connect at least one channel below to unlock full Mirror Bot controls.',
                'আপনার জিমেইল অ্যাকাউন্ট তৈরি হয়েছে। নিচে যেকোনো একটি চ্যানেল কানেক্ট করলেই মিরর বটের সব ফিচার আনলক হয়ে যাবে।'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#9AA49C] shrink-0">
            <span className="text-[#B7F34A] font-medium">1. {t('Gmail', 'জিমেইল')} ✓</span>
            <span aria-hidden="true">→</span>
            <span className="text-[#F5F7F2] font-semibold">2. {t('Connect', 'কানেক্ট')}</span>
            <span aria-hidden="true">→</span>
            <span>3. {t('Use Bot', 'বট ব্যবহার')}</span>
          </div>
        </div>
      )}

      {/* Dismissible Status Notice */}
      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${
            notice.type === 'success'
              ? 'border-[#B7F34A]/30 bg-[#B7F34A]/[0.07] text-[#D9F99D]'
              : 'border-red-500/35 bg-red-500/[0.08] text-red-200'
          }`}
        >
          <div className="flex items-start gap-2 min-w-0">
            {notice.type === 'success' ? (
              <CheckCircle2 size={14} className="text-[#B7F34A] shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={14} className="text-red-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 2. Single Focused Active View */}
      {activeTab === 'channels' && (
        <MirrorBotConnectionPanel
          fbConnected={fbConnected}
          fbLabel={fbLabel}
          msgConnected={msgConnected}
          waConnected={waConnected}
          waLabel={waLabel}
          facebookPages={connectedFacebookPages}
          whatsappAccounts={connectedWhatsAppAccounts}
          autoReplyEnabled={autoReplyEnabled}
          geminiReady={geminiReady}
          loadingStatus={loadingStatus}
          connectingChannel={connectingChannel}
          resubscribingConnectionId={resubscribingConnectionId}
          disconnectingConnectionId={disconnectingConnectionId}
          testingConnectionId={testingConnectionId}
          pageTestResults={pageTestResults}
          togglingChannelKey={togglingChannelKey}
          pendingSelection={pendingSelection}
          onCancelSelection={() => setPendingSelection(null)}
          onConnectChannel={handleConnectChannel}
          onDisconnect={handleDisconnect}
          onResubscribeConnection={handleResubscribeConnection}
          onTestPageConnection={handleTestPageConnection}
          onTogglePageChannel={handleTogglePageChannel}
          onSelectPage={handleSelectPage}
          onSelectPages={handleSelectPages}
          onSelectWhatsApp={handleSelectWhatsApp}
          showDirectWaForm={showDirectWaForm}
          onToggleDirectWaForm={() => setShowDirectWaForm((prev) => !prev)}
          directWaPhoneId={directWaPhoneId}
          onChangeDirectWaPhoneId={setDirectWaPhoneId}
          directWaToken={directWaToken}
          onChangeDirectWaToken={setDirectWaToken}
          directWaWabaId={directWaWabaId}
          onChangeDirectWaWabaId={setDirectWaWabaId}
          savingDirectWa={savingDirectWa}
          onSubmitDirectWa={handleConnectWhatsAppDirect}
          isOwnerAdmin={isOwnerAdmin}
          envWhatsAppConfigured={envWhatsAppConfigured}
          envWhatsAppPhoneId={envWhatsAppPhoneId}
          syncingEnvWa={syncingEnvWa}
          onConnectWhatsAppEnv={handleConnectWhatsAppEnv}
        />
      )}

      {activeTab === 'business' &&
        (!hasConnectedChannel ? (
          renderConnectRequiredGate()
        ) : (
          <MirrorBotBusinessSetup
            businessName={editBusinessName}
            onChangeBusinessName={(v) => {
              setEditBusinessName(v);
              setBusinessDirty(true);
            }}
            botName={editBotName}
            onChangeBotName={(v) => {
              setEditBotName(v);
              setBusinessDirty(true);
              setBotNameSyncState('idle');
            }}
            ownerName={editOwnerName}
            onChangeOwnerName={(v) => {
              setEditOwnerName(v);
              setBusinessDirty(true);
            }}
            businessPhone={editBusinessPhone}
            onChangeBusinessPhone={(v) => {
              setEditBusinessPhone(v);
              setBusinessDirty(true);
            }}
            shopAddress={editShopAddress}
            onChangeShopAddress={(v) => {
              setEditShopAddress(v);
              setBusinessDirty(true);
            }}
            businessEmail={editBusinessEmail}
            onChangeBusinessEmail={(v) => {
              setEditBusinessEmail(v);
              setBusinessDirty(true);
            }}
            openingHours={editOpeningHours}
            onChangeOpeningHours={(v) => {
              setEditOpeningHours(v);
              setBusinessDirty(true);
            }}
            websiteUrl={editWebsiteUrl}
            onChangeWebsiteUrl={(v) => {
              setEditWebsiteUrl(v);
              setBusinessDirty(true);
            }}
            businessDescription={editBusinessDescription}
            onChangeBusinessDescription={(v) => {
              setEditBusinessDescription(v);
              setBusinessDirty(true);
            }}
            businessCategory={editBusinessCategory}
            onChangeBusinessCategory={(v) => {
              setEditBusinessCategory(v);
              setBusinessDirty(true);
            }}
            contactInformation={editContactInformation}
            onChangeContactInformation={(v) => {
              setEditContactInformation(v);
              setBusinessDirty(true);
            }}
            botDescription={editBotDescription}
            onChangeBotDescription={(v) => {
              setEditBotDescription(v);
              setBusinessDirty(true);
            }}
            workPoints={editWorkPoints}
            onChangeWorkPoints={(next) => {
              setEditWorkPoints(next);
              setBusinessDirty(true);
            }}
            suggestingNames={suggestingNames}
            suggestedNames={suggestedNames}
            onSuggestBotNames={handleSuggestBotNames}
            savingBusiness={savingBusiness}
            businessDirty={businessDirty}
            botNameSyncState={botNameSyncState}
            onSaveBusiness={handleSaveBusiness}
            knowledgeSlot={
              <MirrorBotKnowledgeSetup
                knowledgeText={knowledgeText}
                onChangeKnowledgeText={(v) => {
                  setKnowledgeText(v);
                  setKnowledgeDirty(true);
                }}
                knowledgeDirty={knowledgeDirty}
                savingKnowledge={savingKnowledge}
                onSaveIntegratedData={() => void handleSaveIntegratedData()}
                structuringKnowledge={structuringKnowledge}
                onStructureFromData={() => void handleStructureFromData()}
                websiteUrlInput={websiteUrlInput}
                onChangeWebsiteUrlInput={setWebsiteUrlInput}
                importedWebsiteUrl={importedWebsiteUrl}
                websiteKnowledgeText={websiteKnowledgeText}
                onChangeWebsiteKnowledgeText={(v) => {
                  setWebsiteKnowledgeText(v);
                  setWebsiteKnowledgeDirty(true);
                }}
                websiteKnowledgeDirty={websiteKnowledgeDirty}
                savingWebsiteKnowledge={savingWebsiteKnowledge}
                onSaveEditedWebsiteKnowledge={() => void handleSaveEditedWebsiteKnowledge()}
                websiteImportedAtLabel={formatShortTimestamp(websiteImportedAt, isBangla)}
                websitePagesCrawled={websitePagesCrawled}
                importingWebsite={importingWebsite}
                clearingWebsite={clearingWebsite}
                websiteImportStatus={websiteImportStatus}
                onImportWebsite={handleImportWebsite}
                onClearWebsiteKnowledge={() => void handleClearWebsiteKnowledge()}
                extractedWebsiteIdentity={extractedWebsiteIdentity}
                applyingWebsiteIdentity={applyingWebsiteIdentity}
                onApplyExtractedWebsiteIdentity={() => void handleApplyExtractedWebsiteIdentity()}
                onDismissExtractedWebsiteIdentity={() => setExtractedWebsiteIdentity(null)}
                autoLearnKnowledge={autoLearnKnowledge}
                onToggleAutoLearn={() => void handleToggleAutoLearn()}
                aiTopicFocus={aiTopicFocus}
                onChangeAiTopicFocus={setAiTopicFocus}
                generatingKnowledge={generatingKnowledge}
                onAiGenerateNewData={() => void handleAiGenerateNewData()}
                knowledgeItems={knowledgeItems}
                deletingCardId={deletingCardId}
                onUpdateKnowledgeItem={handleUpdateKnowledgeItem}
                onDeleteKnowledgeItem={(id) => void handleDeleteKnowledgeItem(id)}
                showAddCardForm={showAddCardForm}
                onToggleAddCardForm={() => setShowAddCardForm((prev) => !prev)}
                newCardTitle={newCardTitle}
                onChangeNewCardTitle={setNewCardTitle}
                newCardCategory={newCardCategory}
                onChangeNewCardCategory={setNewCardCategory}
                newCardContent={newCardContent}
                onChangeNewCardContent={setNewCardContent}
                onAddManualCard={handleAddManualCard}
              />
            }
          />
        ))}

      {activeTab === 'style' &&
        (!hasConnectedChannel ? (
          renderConnectRequiredGate()
        ) : (
          <MirrorBotPersonalityPanel
            value={aiPersonality}
            onChange={(next) => {
              setAiPersonality(next);
              setPersonalityDirty(true);
              setPersonalityNotice(null);
            }}
            onSave={handleSaveAiPersonality}
            saving={savingPersonality}
            dirty={personalityDirty}
            savedNotice={personalityNotice}
          />
        ))}

      {activeTab === 'activity' &&
        (!hasConnectedChannel ? (
          renderConnectRequiredGate()
        ) : (
          <MirrorBotActivity
            activeSubTab={activeActivitySubTab}
            onChangeSubTab={setActiveActivitySubTab}
            businessIdentity={liveBusinessIdentity}
            aiPersonality={aiPersonality}
            workPoints={activeWorkPoints}
            knowledgeText={knowledgeText}
            knowledgeItems={knowledgeItems}
            websiteUrl={importedWebsiteUrl || liveBusinessIdentity.websiteUrl}
            websiteKnowledgeText={websiteKnowledgeText}
            testSenderName={testSenderName}
            onChangeTestSenderName={setTestSenderName}
            testMessage={testMessage}
            onChangeTestMessage={setTestMessage}
            testingReply={testingReply}
            onSendTestAutoReply={handleSendTestAutoReply}
            replyLogs={replyLogs}
            recipients={recipients}
            loadingReplies={loadingReplies}
            refreshingReplies={refreshingReplies}
            onRefreshReplies={() => void fetchReplyActivity(false)}
            channelFilter={channelFilter}
            onChangeChannelFilter={setChannelFilter}
            confirmingClear={confirmingClear}
            onSetConfirmingClear={setConfirmingClear}
            clearingLogs={clearingLogs}
            onClearReplyLogs={() => void handleClearReplyLogs()}
          />
        ))}

      {activeTab === 'admin' && isOwnerAdmin && (
        <MirrorBotAdminDiagnostics
          defaultExpanded
          callbackUrl={callbackUrl}
          webhookUrl={webhookUrl}
          metaOAuthConfigured={metaOAuthConfigured}
        />
      )}
    </div>
  );

  if (embeddedInVault) {
    return <div className="text-[#F5F7F2] overflow-x-clip">{innerContent}</div>;
  }

  return (
    <div className="min-h-screen bg-[#0B0D0C] text-[#F5F7F2] px-3.5 py-5 sm:px-6 sm:py-8 lg:px-8 overflow-x-clip">
      <div className="mx-auto max-w-4xl">{innerContent}</div>
    </div>
  );
};

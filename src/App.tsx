import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { Services } from './components/Services';
import { ShowcasesVault } from './components/ShowcasesVault';
import { Packages } from './components/Packages';
import { PluginsAndSoftware } from './components/PluginsAndSoftware';
import { CoursesAndTutorials } from './components/CoursesAndTutorials';
import { CourseDetailsModal } from './components/CourseDetailsModal';
import { CheckoutModal } from './components/CheckoutModal';
import { VideoPlayerModal, PlayableVideo } from './components/VideoPlayerModal';
import { StartProjectModal } from './components/StartProjectModal';
import { UserVaultModal } from './components/UserVaultModal';
import { AuthModal } from './components/AuthModal';
import { SecureDownloadModal, SecureDownloadTarget } from './components/SecureDownloadModal';
import { Footer } from './components/Footer';
import { SowrovHosenProfile } from './components/SowrovHosenProfile';
import { ContactPage } from './components/ContactPage';
import { MirrorPOSPage } from './components/MirrorPOSPage';
import { MirrorBotPage } from './components/MirrorBotPage';
import { PrivacyPolicyPage, DataDeletionPage } from './components/LegalPages';
import { PackageCustomizerModal, PackageInquiryData } from './components/PackageCustomizerModal';
import { EmailComposeModal } from './components/EmailComposeModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { CustomerAuthPage } from './components/CustomerAuthPage';
import { CustomerDashboard, DashboardTab } from './components/CustomerDashboard';
import { AdminAuthPortal } from './components/AdminAuthPortal';
import { CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import { applyRouteSeoMetadata } from './utils/seo';
import { useLanguage } from './utils/i18n';
import {
  CANONICAL_FEATURED_PRODUCTS,
  COURSE_VIDEO_EDITING_FUNDAMENTALS_ID,
  SOFTWARE_MIRRORPOS_PREMIUM_ID,
} from './data/content';
import {
  CheckoutItem,
  TutorialItem,
  Order,
  ProductItem,
  PaymentConfig,
  UserPurchase,
  AppUser,
  CustomerProfile,
  DownloadHistoryItem,
  MirrorPOSUserLicense,
  MirrorPOSLicenseRequest,
  MirrorBotVaultWorkspace,
  AdminActivityLog,
  isVerifiedAdminUser,
  generateDeterministicLicenseKey,
} from './types';
import {
  loadPaymentConfig,
  savePaymentConfig,
  logUserLoginToGoogleSheet,
  adminApproveOrderApi,
} from './utils/paymentService';
import {
  sanitizeProductsForPublic,
  syncProductsToSheet,
  fetchProductsFromSheet,
  SHEETS_URL_KEY,
  PRODUCTS_STORAGE_KEY,
} from './utils/syncService';
import {
  auth,
  subscribeToProducts,
  subscribeToProductSecrets,
  saveProductToFirestore,
  deleteProductFromFirestore,
  ensureMirrorPOSProductInFirestore,
  subscribeToPaymentConfig,
  subscribeToAdminConfig,
  savePaymentConfigToFirestore,
  subscribeToOrders,
  subscribeToUserOrders,
  deleteOrderFromFirestore,
  signInWithGoogle,
  signInWithEmail,
  registerWithEmail,
  sendResetPassword,
  resendVerificationEmail,
  signOutUser,
  onAuthChange,
  verifySessionWithBackend,
  syncUserProfileToFirestore,
  updateCustomerProfile,
  subscribeToAllUsers,
  subscribeToUserPurchases,
  recordDownloadHistory,
  subscribeToDownloadHistory,
  subscribeToUserMirrorPOSLicense,
  subscribeToUserMirrorPOSRequests,
  subscribeToAllMirrorPOSRequests,
  subscribeToAdminActivityLogs,
  updateMirrorPOSLicenseRequestStatus,
  subscribeToUserMirrorBotWorkspace,
  activateMirrorBotInVault,
  saveMirrorBotWorkspaceToVault,
  formatFirebaseAuthError,
} from './utils/firebase';

const KNOWN_ROUTES = new Set([
  '/',
  '/sowrov-hosen',
  '/contact',
  '/mirrorpos',
  '/mirrorbot',
  '/privacy-policy',
  '/data-deletion',
  '/login',
  '/signup',
  '/account',
  '/admin/login',
  '/admin',
]);

function resolveRouteFromLocation(): string {
  if (typeof window === 'undefined') return '/';
  const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (KNOWN_ROUTES.has(pathname)) {
    return pathname;
  }
  const hash = window.location.hash.toLowerCase();
  if (hash === '#/sowrov-hosen') return '/sowrov-hosen';
  if (hash === '#/contact') return '/contact';
  if (hash === '#/mirrorpos') return '/mirrorpos';
  if (hash === '#/mirrorbot') return '/mirrorbot';
  if (hash === '#/privacy-policy') return '/privacy-policy';
  if (hash === '#/data-deletion') return '/data-deletion';
  if (hash === '#/login') return '/login';
  if (hash === '#/signup') return '/signup';
  if (hash === '#/account') return '/account';
  if (hash === '#/admin/login') return '/admin/login';
  if (hash === '#admin' || hash === '#admin-studio' || hash === '#/admin') return '/admin';
  return '/';
}

export default function App() {
  const { lang } = useLanguage();
  const [checkoutItem, setCheckoutItem] = useState<CheckoutItem | null>(null);
  const [activeVideo, setActiveVideo] = useState<PlayableVideo | null>(null);
  const [isStartProjectOpen, setIsStartProjectOpen] = useState(false);
  const [isEmailSheetOpen, setIsEmailSheetOpen] = useState(false);
  const [emailSheetSubject, setEmailSheetSubject] = useState('Project Enquiry');
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isPackageInquiryOpen, setIsPackageInquiryOpen] = useState(false);
  const [packageInquiryData, setPackageInquiryData] = useState<PackageInquiryData | null>(null);
  const [secureDownloadTarget, setSecureDownloadTarget] = useState<SecureDownloadTarget | null>(null);
  const [activeCourseModal, setActiveCourseModal] = useState<ProductItem | null>(null);

  // Scoped Orders, Secrets & Customers state (strictly populated for verified owner)
  const [adminOrders, setAdminOrders] = useState<Order[]>([]);
  const [allCustomers, setAllCustomers] = useState<CustomerProfile[]>([]);
  const [productSecrets, setProductSecrets] = useState<Record<string, string>>({});
  const [adminMirrorPOSRequests, setAdminMirrorPOSRequests] = useState<MirrorPOSLicenseRequest[]>([]);
  const [adminActivityLogs, setAdminActivityLogs] = useState<AdminActivityLog[]>([]);

  // Verified User Auth & Customer Profile state
  const [user, setUser] = useState<AppUser | null>(null);
  const [userProfile, setUserProfile] = useState<CustomerProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);

  const [userOrders, setUserOrders] = useState<Order[]>([]);
  const [firestorePurchases, setFirestorePurchases] = useState<UserPurchase[]>([]);
  const [downloadHistory, setDownloadHistory] = useState<DownloadHistoryItem[]>([]);
  const [mirrorPOSLicense, setMirrorPOSLicense] = useState<MirrorPOSUserLicense | null>(null);
  const [userMirrorPOSRequests, setUserMirrorPOSRequests] = useState<MirrorPOSLicenseRequest[]>([]);
  const [mirrorBotWorkspace, setMirrorBotWorkspace] = useState<MirrorBotVaultWorkspace | null>(null);
  const [pendingMirrorBotAccess, setPendingMirrorBotAccess] = useState<boolean>(false);
  const [accountInitialTab, setAccountInitialTab] = useState<DashboardTab>('overview');

  // Payment configuration for bKash, Nagad, Bank, Google Sheets, Telegram
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>(loadPaymentConfig);

  // Dynamic Products (strictly synced with Firestore /products single source of truth)
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [productsLoading, setProductsLoading] = useState<boolean>(true);
  const [sheetsUrl, setSheetsUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(SHEETS_URL_KEY) || '';
    } catch {
      return '';
    }
  });

  const [currentPath, setCurrentPath] = useState<string>(resolveRouteFromLocation);

  // Floating Toast Notification
  const [toastNotification, setToastNotification] = useState<{
    message: string;
    type: 'success' | 'info' | 'error';
  } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToastNotification({ message, type });
    setTimeout(() => {
      setToastNotification((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  const navigateTo = useCallback(
    (path: string) => {
      const normalized = path.toLowerCase().replace(/\/+$/, '') || '/';
      if (typeof window !== 'undefined' && window.location.pathname !== normalized) {
        window.history.pushState({}, '', normalized);
      }
      setCurrentPath(normalized);
      applyRouteSeoMetadata(normalized, lang);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [lang]
  );

  useEffect(() => {
    applyRouteSeoMetadata(currentPath, lang);
  }, [currentPath, lang]);

  // 1. Firebase Auth state listener with Backend Session Verification & Role Resolution
  useEffect(() => {
    // Clean up legacy insecure auth & stale product cache keys from earlier versions
    try {
      localStorage.removeItem('mirrorbook_active_user');
      localStorage.removeItem('mirrorbook_admin_passkey');
      localStorage.removeItem(PRODUCTS_STORAGE_KEY);
    } catch {}

    let isMounted = true;
    const unsubscribeAuth = onAuthChange(async (firebaseUser) => {
      if (!firebaseUser) {
        if (!isMounted) return;
        setUser(null);
        setUserProfile(null);
        setUserOrders([]);
        setFirestorePurchases([]);
        setDownloadHistory([]);
        setMirrorPOSLicense(null);
        setUserMirrorPOSRequests([]);
        setMirrorBotWorkspace(null);
        setAdminOrders([]);
        setAllCustomers([]);
        setProductSecrets({});
        setAdminMirrorPOSRequests([]);
        setAdminActivityLogs([]);
        setAuthReady(true);
        return;
      }

      const session = await verifySessionWithBackend(firebaseUser, 'customer');
      const resolvedRole = session.isAdmin ? 'admin' : 'customer';
      const providerId = firebaseUser.providerData?.[0]?.providerId || 'password';

      const appUser: AppUser = {
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        displayName: firebaseUser.displayName,
        photoURL: firebaseUser.photoURL,
        isGoogle: providerId === 'google.com',
        role: resolvedRole,
        authProvider: providerId,
        emailVerified: Boolean(firebaseUser.emailVerified || session.emailVerified),
        backendVerified: Boolean(session.authenticated && session.isAdmin === (resolvedRole === 'admin')),
      };

      if (!isMounted) return;
      setUser(appUser);

      const syncedProfile = await syncUserProfileToFirestore(firebaseUser, resolvedRole);
      if (isMounted && syncedProfile) {
        setUserProfile(syncedProfile);
        setUser((prev) =>
          prev && prev.uid === firebaseUser.uid
            ? {
                ...prev,
                displayName: syncedProfile.displayName || prev.displayName,
                phone: syncedProfile.phone,
                company: syncedProfile.company,
              }
            : prev
        );
      }

      if (isMounted) {
        setAuthReady(true);
      }
    });

    return () => {
      isMounted = false;
      unsubscribeAuth();
    };
  }, []);

  // Redirect authenticated customers away from /login & /signup to /account
  useEffect(() => {
    if (authReady && user && (currentPath === '/login' || currentPath === '/signup')) {
      if (pendingMirrorBotAccess) {
        setPendingMirrorBotAccess(false);
        setAccountInitialTab('mirrorbot');
        activateMirrorBotInVault(user.uid, userProfile?.company || user.displayName || '').catch(
          () => {}
        );
        navigateTo('/account');
      } else {
        navigateTo('/account');
      }
    }
  }, [authReady, user, currentPath, pendingMirrorBotAccess, userProfile?.company, navigateTo]);

  // 2. Customer-scoped Firestore Subscriptions (Purchases, Orders, Downloads, MirrorPOS License, Mirror Bot Vault)
  useEffect(() => {
    if (!authReady || !user || !auth.currentUser || auth.currentUser.uid !== user.uid) {
      setUserOrders([]);
      setFirestorePurchases([]);
      setDownloadHistory([]);
      setMirrorPOSLicense(null);
      setUserMirrorPOSRequests([]);
      setMirrorBotWorkspace(null);
      return;
    }

    const unsubPurchases = subscribeToUserPurchases(user.uid, (list) => {
      setFirestorePurchases(list);
    });
    const unsubUserOrders = subscribeToUserOrders(
      user.uid,
      user.email,
      Boolean(user.emailVerified),
      (list) => {
        setUserOrders(list);
      }
    );
    const unsubDownloads = subscribeToDownloadHistory(user.uid, (logs) => {
      setDownloadHistory(logs);
    });
    const unsubMirrorPOSLicense = subscribeToUserMirrorPOSLicense(user.uid, (lic) => {
      setMirrorPOSLicense(lic);
    });
    const unsubMirrorPOSRequests = subscribeToUserMirrorPOSRequests(user.uid, (reqs) => {
      setUserMirrorPOSRequests(reqs);
    });
    const unsubMirrorBotWorkspace = subscribeToUserMirrorBotWorkspace(user.uid, (ws) => {
      setMirrorBotWorkspace(ws);
    });

    return () => {
      unsubPurchases();
      unsubUserOrders();
      unsubDownloads();
      unsubMirrorPOSLicense();
      unsubMirrorPOSRequests();
      unsubMirrorBotWorkspace();
    };
  }, [authReady, user?.uid, user?.email, user?.emailVerified]);

  // Compute merged customer purchases strictly from authenticated Firestore purchases & verified orders
  const userPurchases = useMemo(() => {
    if (!user) return [];
    const map = new Map<string, UserPurchase>();

    userOrders.forEach((o) => {
      if (o.downloadUrl && (o.status === 'Verified' || o.status === 'Completed' || o.status === 'Paid')) {
        map.set(o.id, {
          id: o.id,
          productId: o.productId || o.id,
          title: o.itemName,
          category: 'Plugin',
          downloadUrl: o.downloadUrl,
          purchasedAt: o.createdAt,
          trxId: o.trxId,
          licenseKey:
            o.licenseKey ||
            generateDeterministicLicenseKey(o.itemName, user.email, o.trxId || o.id),
        });
      }
    });

    firestorePurchases.forEach((p) => {
      map.set(p.id, {
        ...p,
        licenseKey:
          p.licenseKey ||
          generateDeterministicLicenseKey(p.title, user.email, p.trxId || p.id),
      });
    });

    return Array.from(map.values());
  }, [user, firestorePurchases, userOrders]);

  const isAdminVerified = isVerifiedAdminUser(user);

  // 3. Public Firestore Catalog & Public Payment Config Listeners
  useEffect(() => {
    setProductsLoading(true);
    const unsubscribeProducts = subscribeToProducts(
      (cloudProducts) => {
        const finalProducts = sanitizeProductsForPublic(cloudProducts);
        setProducts(finalProducts);
        setProductsLoading(false);
      },
      () => {
        setProductsLoading(false);
      },
      isAdminVerified
    );

    const unsubscribeConfig = subscribeToPaymentConfig((cloudConfig) => {
      setPaymentConfig((prev) => ({
        ...cloudConfig,
        telegramBotToken: isAdminVerified ? prev.telegramBotToken : '',
        telegramChatId: isAdminVerified ? prev.telegramChatId : '',
      }));
      savePaymentConfig(cloudConfig);
    }, isAdminVerified);

    return () => {
      unsubscribeProducts();
      unsubscribeConfig();
    };
  }, [isAdminVerified]);

  // 4. Admin-Only Firestore Listeners (STRICTLY gated by verified Studio Owner session)
  useEffect(() => {
    if (!isAdminVerified) {
      setAdminOrders([]);
      setAllCustomers([]);
      setProductSecrets({});
      setAdminMirrorPOSRequests([]);
      setAdminActivityLogs([]);
      return;
    }

    const unsubOrders = subscribeToOrders((cloudOrders) => {
      setAdminOrders(cloudOrders);
    });
    const unsubUsers = subscribeToAllUsers((usersList) => {
      setAllCustomers(usersList);
    });
    const unsubSecrets = subscribeToProductSecrets((secretsMap) => {
      setProductSecrets(secretsMap);
    });
    const unsubMirrorPOSReqs = subscribeToAllMirrorPOSRequests((reqs) => {
      setAdminMirrorPOSRequests(reqs);
    });
    const unsubAdminAuditLogs = subscribeToAdminActivityLogs((logs) => {
      setAdminActivityLogs(logs);
    });
    const unsubAdminCfg = subscribeToAdminConfig((adminPart) => {
      setPaymentConfig((prev) => {
        const merged: PaymentConfig = {
          ...prev,
          telegramBotToken: adminPart.telegramBotToken ?? prev.telegramBotToken,
          telegramChatId: adminPart.telegramChatId ?? prev.telegramChatId,
          spreadsheetUrl: adminPart.spreadsheetUrl ?? prev.spreadsheetUrl,
          webAppUrl: adminPart.webAppUrl || prev.webAppUrl,
        };
        savePaymentConfig(merged);
        return merged;
      });
    });

    return () => {
      unsubOrders();
      unsubUsers();
      unsubSecrets();
      unsubMirrorPOSReqs();
      unsubAdminAuditLogs();
      unsubAdminCfg();
    };
  }, [isAdminVerified]);

  // Redirect anyone who is NOT the verified admin Gmail away from /admin and /admin/login
  useEffect(() => {
    if (authReady && !isAdminVerified && (currentPath === '/admin' || currentPath === '/admin/login')) {
      navigateTo('/');
    }
  }, [authReady, isAdminVerified, currentPath, navigateTo]);

  // 5. History Popstate, Hash & Admin Keyboard Shortcut (Strictly gated to verified Admin Gmail)
  useEffect(() => {
    const handlePopState = () => {
      const next = resolveRouteFromLocation();
      setCurrentPath(next);
      applyRouteSeoMetadata(next, lang);
    };

    const handleHash = () => {
      if (isAdminVerified && (window.location.hash === '#admin-studio' || window.location.hash === '#admin')) {
        navigateTo('/admin');
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        isAdminVerified &&
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        (e.key === 'A' || e.key === 'a')
      ) {
        e.preventDefault();
        navigateTo('/admin');
      }
    };

    handleHash();
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handleHash);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navigateTo, isAdminVerified, lang]);

  // Ensure canonical featured products (MirrorPOS, Video Editing Fundamentals) are always available
  // if not yet seeded in Firestore, while preserving any Firestore edits or status changes
  const catalogWithFeatured = useMemo(() => {
    const existingIds = new Set(products.map((p) => p.id));
    const missingCanonical = CANONICAL_FEATURED_PRODUCTS.filter((p) => !existingIds.has(p.id));
    return [...products, ...missingCanonical];
  }, [products]);

  // Public Catalog Security Sanitization:
  // Paid items NEVER have their protectedUrl exposed in public React tree; draft/archived items never show publicly
  const publicProducts = useMemo(() => {
    return sanitizeProductsForPublic(
      catalogWithFeatured.filter((p) => p.status !== 'draft' && p.status !== 'archived')
    );
  }, [catalogWithFeatured]);

  // Admin-only catalog view includes all statuses & merges protectedUrl from /productSecrets
  const adminProducts = useMemo(() => {
    if (!isAdminVerified) return publicProducts;
    return catalogWithFeatured.map((p) => {
      const secretUrl = productSecrets[p.id];
      return secretUrl ? { ...p, protectedUrl: secretUrl } : p;
    });
  }, [catalogWithFeatured, productSecrets, isAdminVerified, publicProducts]);

  const publicPlugins = useMemo(
    () => publicProducts.filter((p) => p.type === 'Plugin'),
    [publicProducts]
  );
  const publicSoftware = useMemo(
    () => publicProducts.filter((p) => p.type === 'Software'),
    [publicProducts]
  );
  const publicCourses = useMemo(
    () => publicProducts.filter((p) => p.type === 'Course'),
    [publicProducts]
  );
  const publicTutorials = useMemo(
    () => publicProducts.filter((p) => p.type === 'Free Tutorial'),
    [publicProducts]
  );

  const isMirrorPOSPurchased = useMemo(() => {
    if (isAdminVerified) return true;
    if (mirrorPOSLicense?.licenseStatus === 'ACTIVE' && mirrorPOSLicense?.accessType === 'DESKTOP_LICENSE') {
      return true;
    }
    return userPurchases.some(
      (p) =>
        p.productId === SOFTWARE_MIRRORPOS_PREMIUM_ID ||
        p.title?.toLowerCase().includes('mirrorpos desktop')
    );
  }, [userPurchases, isAdminVerified, mirrorPOSLicense]);

  const enrolledCourseIds = useMemo(() => {
    const ids = new Set<string>();
    userPurchases.forEach((p) => {
      if (p.productId) ids.add(p.productId);
      if (p.title?.toLowerCase().includes('video editing fundamental')) {
        ids.add(COURSE_VIDEO_EDITING_FUNDAMENTALS_ID);
      }
    });
    if (isAdminVerified) {
      ids.add(COURSE_VIDEO_EDITING_FUNDAMENTALS_ID);
    }
    return Array.from(ids);
  }, [userPurchases, isAdminVerified]);

  // Auth Handlers (Real Firebase Auth + Backend Session Verification)
  const syncAfterCustomerAuth = async (
    firebaseUser: import('firebase/auth').User,
    providerLabel: string,
    redirectToAccount = true
  ) => {
    const session = await verifySessionWithBackend(firebaseUser, 'customer');
    const resolvedRole = session.isAdmin ? 'admin' : 'customer';
    const syncedProfile = await syncUserProfileToFirestore(firebaseUser, resolvedRole);

    const appUser: AppUser = {
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: syncedProfile?.displayName || firebaseUser.displayName,
      photoURL: firebaseUser.photoURL,
      isGoogle: providerLabel === 'Google Auth',
      role: resolvedRole,
      authProvider: firebaseUser.providerData?.[0]?.providerId || providerLabel,
      emailVerified: Boolean(firebaseUser.emailVerified || session.emailVerified),
      backendVerified: Boolean(session.authenticated),
      phone: syncedProfile?.phone,
      company: syncedProfile?.company,
    };

    setUser(appUser);
    if (syncedProfile) setUserProfile(syncedProfile);

    const targetUrl = paymentConfig.webAppUrl || sheetsUrl;
    if (firebaseUser.email && targetUrl) {
      logUserLoginToGoogleSheet(targetUrl, {
        email: firebaseUser.email,
        name: appUser.displayName || firebaseUser.email.split('@')[0],
        authProvider: providerLabel,
        uid: firebaseUser.uid,
      }).catch(() => {});
    }

    if (redirectToAccount && pendingMirrorBotAccess) {
      await activateMirrorBotInVault(
        firebaseUser.uid,
        syncedProfile?.company || firebaseUser.displayName || ''
      ).catch(() => {});
      setPendingMirrorBotAccess(false);
      showToast('✓ Account ready! Connect Facebook or WhatsApp to start using Mirror Bot.');
      navigateTo('/mirrorbot');
      return;
    }

    showToast(`✓ Welcome, ${appUser.displayName || firebaseUser.email}!`);

    if (redirectToAccount) {
      setAccountInitialTab('overview');
      navigateTo('/account');
    }
  };

  // Mirror Bot Vault handlers (strictly scoped to Mirror Bot)
  const handleOpenMirrorBotFromStore = () => {
    if (!user) {
      setPendingMirrorBotAccess(true);
      navigateTo('/signup');
      return;
    }
    if (!mirrorBotWorkspace?.activatedInVault) {
      activateMirrorBotInVault(user.uid, userProfile?.company || user.displayName || '')
        .then(() => {
          showToast('✓ Mirror Bot added to your Vault! You can edit business info anytime from your Vault.');
        })
        .catch(() => {});
    }
    navigateTo('/mirrorbot');
  };

  const handleActivateMirrorBotInVault = async () => {
    if (!user) return;
    await activateMirrorBotInVault(user.uid, userProfile?.company || user.displayName || '');
    showToast('✓ Mirror Bot added to your Vault!');
  };

  const handleSaveMirrorBotVaultInfo = async (updates: {
    businessName: string;
    botName: string;
    workPoints: string[];
    autoReplyEnabled: boolean;
    businessIdentity?: import('./types').MirrorBotBusinessIdentity;
    aiPersonality?: import('./types').MirrorBotAiPersonality;
  }) => {
    if (!user) throw new Error('Please sign in first.');
    await saveMirrorBotWorkspaceToVault(user.uid, updates);

    // Sync business identity & personality directly to the backend live-webhook workspace for this UID
    try {
      const currentUser = auth.currentUser;
      if (currentUser) {
        const idToken = await currentUser.getIdToken();
        await fetch('/api/mirrorbot/meta-connect', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            action: 'save_profile',
            businessName: updates.businessName,
            botName: updates.botName,
            workPoints: updates.workPoints,
            autoReplyEnabled: updates.autoReplyEnabled,
            ...(updates.businessIdentity ? { businessIdentity: updates.businessIdentity } : {}),
            ...(updates.aiPersonality ? { aiPersonality: updates.aiPersonality } : {}),
          }),
        });
      }
    } catch {
      // Firestore Vault write succeeded; backend will re-sync on /mirrorbot load if offline
    }

    showToast('✓ Mirror Bot business identity updated in Vault.');
  };

  const handleCustomerGoogleSignIn = async () => {
    try {
      const firebaseUser = await signInWithGoogle();
      await syncAfterCustomerAuth(firebaseUser, 'Google Auth');
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleMirrorPOSGoogleSignIn = async () => {
    try {
      const firebaseUser = await signInWithGoogle();
      await syncAfterCustomerAuth(firebaseUser, 'Google Auth', false);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleMirrorBotGoogleSignIn = async () => {
    try {
      const firebaseUser = await signInWithGoogle();
      await syncAfterCustomerAuth(firebaseUser, 'Google Auth', false);
      await activateMirrorBotInVault(firebaseUser.uid, firebaseUser.displayName || '').catch(
        () => {}
      );
      setPendingMirrorBotAccess(false);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleEmailSignIn = async (email: string, password: string) => {
    try {
      const firebaseUser = await signInWithEmail(email, password);
      await syncAfterCustomerAuth(firebaseUser, 'Email & Password');
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleEmailSignUp = async (email: string, password: string, fullName: string) => {
    try {
      const firebaseUser = await registerWithEmail(email, password, fullName);
      await syncAfterCustomerAuth(firebaseUser, 'Email & Password');
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleSendResetPassword = async (email: string) => {
    try {
      await sendResetPassword(email);
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }
  };

  const handleResendVerification = async () => {
    try {
      await resendVerificationEmail();
      showToast('Verification email sent! Please check your inbox.', 'info');
    } catch (err) {
      showToast(formatFirebaseAuthError(err), 'error');
    }
  };

  const handleUpdateCustomerProfile = async (updates: {
    displayName: string;
    phone?: string;
    company?: string;
  }) => {
    if (!user) throw new Error('Not authenticated.');
    await updateCustomerProfile(user.uid, updates);
    setUser((prev) =>
      prev
        ? {
            ...prev,
            displayName: updates.displayName,
            phone: updates.phone,
            company: updates.company,
          }
        : prev
    );
    setUserProfile((prev) =>
      prev
        ? {
            ...prev,
            displayName: updates.displayName,
            phone: updates.phone,
            company: updates.company,
          }
        : prev
    );
    showToast('✓ Customer profile updated.');
  };

  const handleAdminGoogleSignIn = async () => {
    let firebaseUser: import('firebase/auth').User;
    try {
      firebaseUser = await signInWithGoogle();
    } catch (err) {
      throw new Error(formatFirebaseAuthError(err));
    }

    const session = await verifySessionWithBackend(firebaseUser, 'admin');
    if (!session.authenticated || !session.isAdmin) {
      await signOutUser().catch(() => {});
      setUser(null);
      setUserProfile(null);
      throw new Error(
        session.error ||
          'Access Denied: This Google account is not authorized as a MirrorBook Studio Administrator.'
      );
    }

    const syncedProfile = await syncUserProfileToFirestore(firebaseUser, 'admin');
    const adminUser: AppUser = {
      uid: firebaseUser.uid,
      email: firebaseUser.email,
      displayName: syncedProfile?.displayName || firebaseUser.displayName,
      photoURL: firebaseUser.photoURL,
      isGoogle: true,
      role: 'admin',
      authProvider: 'google.com',
      emailVerified: Boolean(firebaseUser.emailVerified || session.emailVerified),
      backendVerified: true,
      phone: syncedProfile?.phone,
      company: syncedProfile?.company,
    };

    setUser(adminUser);
    if (syncedProfile) setUserProfile(syncedProfile);
    showToast(`✓ Studio Owner verified (${firebaseUser.email}). Admin Console unlocked.`);
    navigateTo('/admin');
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
    } catch {
      // ignore
    }
    setUser(null);
    setUserProfile(null);
    setUserOrders([]);
    setFirestorePurchases([]);
    setDownloadHistory([]);
    setMirrorPOSLicense(null);
    setUserMirrorPOSRequests([]);
    setMirrorBotWorkspace(null);
    setPendingMirrorBotAccess(false);
    setAccountInitialTab('overview');
    setAdminOrders([]);
    setAllCustomers([]);
    setProductSecrets({});
    setAdminMirrorPOSRequests([]);
    setAdminActivityLogs([]);
    showToast('Signed out of account.', 'info');
  };

  // Product mutations strictly persisted to Firestore single source of truth & verified before toast
  const handleAddProduct = async (
    newProduct: ProductItem
  ): Promise<{ success: boolean; error?: string }> => {
    const itemWithTime: ProductItem = {
      ...newProduct,
      updatedAt: new Date().toISOString(),
    };
    try {
      const saved = await saveProductToFirestore(itemWithTime);
      const nextSanitized = sanitizeProductsForPublic([
        saved,
        ...products.filter((p) => p.id !== saved.id),
      ]);
      setProducts(nextSanitized);
      if (isAdminVerified && itemWithTime.price > 0 && itemWithTime.protectedUrl) {
        setProductSecrets((prev) => ({
          ...prev,
          [saved.id]: itemWithTime.protectedUrl!,
        }));
      }
      const targetUrl = sheetsUrl || paymentConfig.webAppUrl || '';
      if (targetUrl) {
        syncProductsToSheet(targetUrl, nextSanitized).catch(() => {});
      }
      showToast(`✓ "${saved.title}" added to catalog.`);
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to save product to Firestore.';
      showToast(msg, 'error');
      return { success: false, error: msg };
    }
  };

  const handleUpdateProduct = async (
    updatedProduct: ProductItem
  ): Promise<{ success: boolean; error?: string }> => {
    const itemWithTime: ProductItem = {
      ...updatedProduct,
      updatedAt: new Date().toISOString(),
    };
    try {
      const saved = await saveProductToFirestore(itemWithTime);
      const exists = products.some((p) => p.id === saved.id);
      const nextList = exists
        ? products.map((p) => (p.id === saved.id ? saved : p))
        : [saved, ...products];
      const finalProducts = sanitizeProductsForPublic(nextList);
      setProducts(finalProducts);

      if (isAdminVerified && itemWithTime.price > 0) {
        setProductSecrets((prev) => {
          const next = { ...prev };
          if (itemWithTime.protectedUrl) {
            next[saved.id] = itemWithTime.protectedUrl;
          } else {
            delete next[saved.id];
          }
          return next;
        });
      }

      const targetUrl = sheetsUrl || paymentConfig.webAppUrl || '';
      if (targetUrl) {
        syncProductsToSheet(targetUrl, finalProducts).catch(() => {});
      }
      showToast(`✓ "${saved.title}" saved to Firestore (${saved.priceDisplay}).`);
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update product in Firestore.';
      showToast(msg, 'error');
      return { success: false, error: msg };
    }
  };

  const handleDeleteProduct = async (
    id: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await deleteProductFromFirestore(id);
      const updated = sanitizeProductsForPublic(products.filter((p) => p.id !== id));
      setProducts(updated);
      setProductSecrets((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      const targetUrl = sheetsUrl || paymentConfig.webAppUrl || '';
      if (targetUrl) {
        syncProductsToSheet(targetUrl, updated).catch(() => {});
      }
      showToast('✓ Item permanently removed from catalog.', 'info');
      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete product from Firestore.';
      showToast(msg, 'error');
      return { success: false, error: msg };
    }
  };

  const handleEnsureMirrorPOSCatalog = async (): Promise<void> => {
    try {
      const saved = await ensureMirrorPOSProductInFirestore();
      setProducts((prev) =>
        sanitizeProductsForPublic([saved, ...prev.filter((p) => p.id !== saved.id)])
      );
      showToast('✓ MirrorPOS added/refreshed in Firestore catalog.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to verify MirrorPOS in catalog.';
      showToast(msg, 'error');
    }
  };

  const handleSyncProducts = async (urlOverride?: string) => {
    const targetUrl = urlOverride !== undefined ? urlOverride : sheetsUrl;
    if (targetUrl) {
      const fetchRes = await fetchProductsFromSheet(targetUrl);
      if (fetchRes.items && fetchRes.items.length > 0) {
        setProducts(fetchRes.items);
        for (const item of fetchRes.items) {
          saveProductToFirestore(item).catch(() => {});
        }
        return { success: true, message: `Synced ${fetchRes.items.length} items from Google Sheet.` };
      }
    }
    const pushRes = await syncProductsToSheet(targetUrl, products);
    return { success: pushRes.success, message: pushRes.message };
  };

  const handleSaveSheetsUrl = (url: string) => {
    const cleanUrl = url.trim();
    setSheetsUrl(cleanUrl);
    localStorage.setItem(SHEETS_URL_KEY, cleanUrl);
  };

  const handleOrderSuccess = (newOrder: Order) => {
    if (user) {
      setUserOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
    }
    if (isAdminVerified) {
      setAdminOrders((prev) => [newOrder, ...prev.filter((o) => o.id !== newOrder.id)]);
    }
  };

  const handleApproveOrder = async (
    orderId: string
  ): Promise<{ success: boolean; message: string }> => {
    if (!auth.currentUser || !isAdminVerified) {
      return { success: false, message: 'Admin authentication required to approve orders.' };
    }
    try {
      const idToken = await auth.currentUser.getIdToken();
      const res = await adminApproveOrderApi(orderId, idToken);
      if (!res.success || !res.order) {
        const msg = res.error || res.message || 'Failed to approve order.';
        showToast(msg, 'error');
        return { success: false, message: msg };
      }

      setAdminOrders((prev) =>
        prev.map((o) => (o.id === res.order!.id ? res.order! : o))
      );
      if (res.emailWarning) {
        showToast(
          `✓ Order ${res.order.id} approved, but email delivery failed (can retry safely).`,
          'info'
        );
      } else {
        showToast(`✓ Order ${res.order.id} approved & customer access email sent.`);
      }
      return {
        success: true,
        message: res.emailWarning
          ? `${res.message} (${res.emailWarning})`
          : res.message || `Order ${res.order.id} approved and unlocked.`,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Admin approval failed.';
      showToast(msg, 'error');
      return { success: false, message: msg };
    }
  };

  const handleUpdateMirrorPOSStatus = async (
    requestId: string,
    action: 'APPROVE' | 'REJECT' | 'PENDING',
    adminNote?: string
  ) => {
    if (!auth.currentUser || !isAdminVerified) {
      throw new Error('Verified Admin authentication required.');
    }
    const res = await updateMirrorPOSLicenseRequestStatus({
      requestId,
      action,
      adminNote,
    });

    if (action === 'APPROVE') {
      let emailSent = false;
      try {
        const idToken = await auth.currentUser.getIdToken();
        const mailRes = await fetch('/api/orders/admin-approve', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            targetType: 'mirrorpos_license',
            requestId,
          }),
        });
        const mailData = await mailRes.json().catch(() => null);
        emailSent = Boolean(mailRes.ok && mailData?.emailSent === true);
      } catch {
        emailSent = false;
      }

      showToast(
        emailSent
          ? `✓ MirrorPOS Desktop License activated (${requestId}) & customer email sent.`
          : `✓ MirrorPOS Desktop License activated (${requestId}), but confirmation email failed to send.`,
        emailSent ? 'success' : 'info'
      );
      return;
    }

    showToast(
      action === 'REJECT'
        ? `MirrorPOS request ${requestId} rejected.`
        : `MirrorPOS request ${requestId} reset to ${res.paymentStatus}.`,
      action === 'REJECT' ? 'info' : 'success'
    );
  };

  const handleDeleteOrder = (id: string) => {
    setAdminOrders((prev) => prev.filter((o) => o.id !== id));
    deleteOrderFromFirestore(id).catch(() => {});
  };

  const handleClearOrders = () => {
    setAdminOrders([]);
    try {
      localStorage.removeItem('mirrorbook_orders');
    } catch {
      // ignore
    }
  };

  const scrollToSection = (id: string) => {
    if (currentPath !== '/') {
      navigateTo('/');
      setTimeout(() => {
        const element = document.getElementById(id);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth' });
        }
      }, 120);
      return;
    }
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D0C] text-[#F5F7F2] flex flex-col selection:bg-[#B7F34A] selection:text-[#0B0D0C]">
      {/* 1. Header with Customer Account & Verified Admin Access */}
      <Header
        onStartProject={() => setIsStartProjectOpen(true)}
        user={user}
        onOpenVault={() => {
          setAccountInitialTab('overview');
          navigateTo('/account');
        }}
        onSignIn={() => navigateTo('/login')}
        purchaseCount={userPurchases.length}
        onOpenAdmin={() => navigateTo('/admin')}
        onNavigate={navigateTo}
        currentPath={currentPath}
      />

      {/* Main Content Area: switches cleanly across Storefront, Customer Auth, Dashboard, Admin Portal, MirrorPOS, and Founder Profile */}
      <main className="flex-grow pb-[calc(env(safe-area-inset-bottom,0px)+5.5rem)] md:pb-0">
        {currentPath === '/login' || currentPath === '/signup' ? (
          <CustomerAuthPage
            mode={currentPath === '/signup' ? 'signup' : 'login'}
            mirrorBotIntent={pendingMirrorBotAccess}
            onNavigate={navigateTo}
            onGoogleSignIn={handleCustomerGoogleSignIn}
            onEmailSignIn={handleEmailSignIn}
            onEmailSignUp={handleEmailSignUp}
            onSendResetPassword={handleSendResetPassword}
          />
        ) : currentPath === '/account' ? (
          <CustomerDashboard
            user={user}
            profile={userProfile}
            purchases={userPurchases}
            orders={userOrders}
            downloadHistory={downloadHistory}
            initialTab={accountInitialTab}
            mirrorBotWorkspace={mirrorBotWorkspace}
            onActivateMirrorBot={handleActivateMirrorBotInVault}
            onSaveMirrorBotInfo={handleSaveMirrorBotVaultInfo}
            onOpenMirrorBotChannels={() => navigateTo('/mirrorbot')}
            onNavigate={navigateTo}
            onSignOut={handleSignOut}
            onSelectDownload={(target) => setSecureDownloadTarget(target)}
            onUpdateProfile={handleUpdateCustomerProfile}
            onSendResetPassword={handleSendResetPassword}
            onResendVerification={handleResendVerification}
            onBrowseStore={() => scrollToSection('plugins-software')}
            onOpenCourse={(courseId) => {
              const found =
                publicCourses.find((c) => c.id === courseId) ||
                CANONICAL_FEATURED_PRODUCTS.find((c) => c.id === courseId);
              if (found) {
                setActiveCourseModal(found);
              }
            }}
          />
        ) : (currentPath === '/admin/login' || currentPath === '/admin') && !authReady ? (
          <div className="min-h-[60vh] bg-[#0B0D0C]" />
        ) : (currentPath === '/admin/login' || currentPath === '/admin') && isAdminVerified ? (
          <AdminAuthPortal
            mode="dashboard"
            user={user}
            authReady={authReady}
            onNavigate={navigateTo}
            onAdminGoogleSignIn={handleAdminGoogleSignIn}
            onSignOut={handleSignOut}
            orders={adminOrders}
            customers={allCustomers}
            onDeleteOrder={handleDeleteOrder}
            onApproveOrder={handleApproveOrder}
            onClearOrders={handleClearOrders}
            products={adminProducts}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onEnsureMirrorPOS={handleEnsureMirrorPOSCatalog}
            onSyncProducts={handleSyncProducts}
            sheetsUrl={sheetsUrl}
            onSaveSheetsUrl={handleSaveSheetsUrl}
            paymentConfig={paymentConfig}
            onSavePaymentConfig={(newCfg) => {
              savePaymentConfig(newCfg);
              setPaymentConfig(newCfg);
              savePaymentConfigToFirestore(newCfg).catch((err) =>
                console.warn('Firestore payment save error', err)
              );
            }}
            onRefreshOrdersFromSheet={(newOrders) => {
              if (!isAdminVerified) return;
              setAdminOrders((prev) => {
                const map = new Map<string, Order>();
                prev.forEach((o) => map.set(o.id, o));
                newOrders.forEach((o) => map.set(o.id, o));
                return Array.from(map.values());
              });
            }}
            mirrorPOSRequests={adminMirrorPOSRequests}
            adminActivityLogs={adminActivityLogs}
            onUpdateMirrorPOSStatus={handleUpdateMirrorPOSStatus}
          />
        ) : currentPath === '/sowrov-hosen' ? (
          <SowrovHosenProfile
            onNavigateHome={() => navigateTo('/')}
            onStartProject={() => setIsStartProjectOpen(true)}
            onNavigate={navigateTo}
            onOpenEmailSheet={(subject) => {
              setEmailSheetSubject(subject || 'Project Enquiry');
              setIsEmailSheetOpen(true);
            }}
          />
        ) : currentPath === '/contact' ? (
          <ContactPage
            onNavigateHome={() => navigateTo('/')}
            onOpenEmailSheet={(subject) => {
              setEmailSheetSubject(subject || 'Project Enquiry');
              setIsEmailSheetOpen(true);
            }}
          />
        ) : currentPath === '/mirrorpos' ? (
          <MirrorPOSPage
            onNavigateHome={() => navigateTo('/')}
            onStartProject={() => setIsStartProjectOpen(true)}
            isPremiumPurchased={isMirrorPOSPurchased}
            onBuyPremium={() =>
              setCheckoutItem({
                id: SOFTWARE_MIRRORPOS_PREMIUM_ID,
                name: 'MirrorPOS Desktop (Lifetime License)',
                price: '৳9,999',
                category: 'Software License',
              })
            }
            user={user}
            paymentConfig={paymentConfig}
            userLicense={mirrorPOSLicense}
            userRequests={userMirrorPOSRequests}
            isAdminVerified={isAdminVerified}
            onGoogleSignIn={handleMirrorPOSGoogleSignIn}
          />
        ) : currentPath === '/mirrorbot' ? (
          <MirrorBotPage
            user={user}
            vaultWorkspace={mirrorBotWorkspace}
            onNavigateHome={() => navigateTo('/')}
            onStartProject={() => setIsStartProjectOpen(true)}
            onGoogleSignIn={handleMirrorBotGoogleSignIn}
            onRequireSignUp={() => {
              setPendingMirrorBotAccess(true);
              navigateTo('/signup');
            }}
            onRequireSignIn={() => {
              setPendingMirrorBotAccess(true);
              navigateTo('/login');
            }}
            onOpenVaultMirrorBot={() => {
              setAccountInitialTab('mirrorbot');
              navigateTo('/account');
            }}
            onSaveBusinessInfo={handleSaveMirrorBotVaultInfo}
          />
        ) : currentPath === '/privacy-policy' ? (
          <PrivacyPolicyPage
            onNavigateHome={() => navigateTo('/')}
            onNavigate={navigateTo}
            onOpenEmailSheet={(subject) => {
              setEmailSheetSubject(subject || 'Privacy Policy Inquiry');
              setIsEmailSheetOpen(true);
            }}
          />
        ) : currentPath === '/data-deletion' ? (
          <DataDeletionPage
            onNavigateHome={() => navigateTo('/')}
            onNavigate={navigateTo}
            onOpenEmailSheet={(subject) => {
              setEmailSheetSubject(subject || 'Data Deletion Request');
              setIsEmailSheetOpen(true);
            }}
          />
        ) : (
          <>
            {/* 2. Hero with Interactive Agency Showreel Video Player */}
            <Hero
              onViewPackages={() => scrollToSection('packages')}
              onBrowseStore={() => scrollToSection('plugins-software')}
              onPlayShowreel={() =>
                setActiveVideo({
                  title: 'MirrorBook Agency Showreel // 2026 Edition',
                  software: 'Agency 4K Master',
                  duration: '03:20',
                  description:
                    'Commercial video reel featuring our flagship client edits, DaVinci color grading, viral reels pacing, and proprietary AI workflows.',
                  instructor: 'MirrorBook Creative Director',
                })
              }
            />

            {/* 3. Services: Text-Only Minimal Capabilities */}
            <Services />

            {/* 4. Portfolio Showcase Button to external studio link */}
            <ShowcasesVault onNavigate={navigateTo} />

            {/* 5. Monthly Service Packages (Two separate packages starting ৳25,000/mo) */}
            <Packages
              onSelectPackage={(item) => setCheckoutItem(item)}
              onOpenCustomizer={(serviceName) => {
                setPackageInquiryData({ initialService: serviceName });
                setIsPackageInquiryOpen(true);
              }}
            />

            {/* 6. Unified Plugins & Software Hub (Separated Plugin Library & Software Library) */}
            <PluginsAndSoftware
              plugins={publicPlugins}
              softwareList={publicSoftware}
              loading={productsLoading}
              onBuyItem={(item) => setCheckoutItem(item)}
              onOpenMirrorPOS={() => navigateTo('/mirrorpos')}
              onOpenMirrorBot={handleOpenMirrorBotFromStore}
              user={user}
              onOpenSignIn={() => setIsAuthModalOpen(true)}
              onNotify={showToast}
            />

            {/* 7. Courses & Video Masterclasses */}
            <CoursesAndTutorials
              courses={publicCourses}
              tutorials={publicTutorials}
              enrolledCourseIds={enrolledCourseIds}
              loading={productsLoading}
              onEnrollCourse={(item) => setCheckoutItem(item)}
              onOpenCourseDetails={(course) => setActiveCourseModal(course)}
              onSelectTutorial={(tut: TutorialItem) =>
                setActiveVideo({
                  title: tut.title,
                  software: tut.software,
                  duration: tut.duration,
                  description: tut.description,
                  instructor: tut.instructor,
                  videoUrl: tut.videoUrl,
                })
              }
            />
          </>
        )}
      </main>

      {/* 8. Footer with Founder Profile and Index links */}
      <Footer
        onNavigate={navigateTo}
        onOpenEmailSheet={(subject) => {
          setEmailSheetSubject(subject || 'Project Enquiry');
          setIsEmailSheetOpen(true);
        }}
      />

      {/* Customer Authentication Quick Modal (used during checkout or download unlock) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onGoogleSignIn={handleCustomerGoogleSignIn}
        onEmailSignIn={handleEmailSignIn}
        onEmailSignUp={handleEmailSignUp}
        onSendResetPassword={handleSendResetPassword}
        onNavigate={navigateTo}
      />

      {/* Multi-Method Payment Checkout Modal with Customer Account binding & DRM Protection */}
      <CheckoutModal
        item={checkoutItem}
        onClose={() => setCheckoutItem(null)}
        onOrderSuccess={handleOrderSuccess}
        paymentConfig={paymentConfig}
        allProducts={publicProducts}
        user={user}
        onSignIn={() => setIsAuthModalOpen(true)}
        onOpenVault={() => navigateTo('/account')}
        onSelectDownload={(target) => setSecureDownloadTarget(target)}
      />

      {/* User Digital Vault & Downloads Modal */}
      <UserVaultModal
        isOpen={isVaultOpen}
        onClose={() => setIsVaultOpen(false)}
        user={user}
        purchases={userPurchases}
        onSignOut={handleSignOut}
        onBrowseStore={() => scrollToSection('plugins-software')}
        onOpenAdmin={() => navigateTo('/admin')}
        onOpenDashboard={() => navigateTo('/account')}
        onSelectDownload={(purchase) =>
          setSecureDownloadTarget({
            id: purchase.id,
            title: purchase.title,
            category: purchase.category,
            downloadUrl: purchase.downloadUrl,
            orderId: purchase.id,
            purchasedAt: purchase.purchasedAt,
            trxId: purchase.trxId,
          })
        }
      />

      {/* Cryptographically Protected Single-Session Download & DRM Gateway */}
      <SecureDownloadModal
        isOpen={Boolean(secureDownloadTarget)}
        onClose={() => setSecureDownloadTarget(null)}
        target={secureDownloadTarget}
        user={user}
        onSignIn={() => {
          setSecureDownloadTarget(null);
          navigateTo('/login');
        }}
        onDownloadLogged={(entry) => {
          if (user?.uid) {
            recordDownloadHistory(user.uid, entry).catch(() => {});
          }
        }}
      />

      {/* Video Player Modal for Showreels, Showcases, Services, and Tutorials */}
      <VideoPlayerModal video={activeVideo} onClose={() => setActiveVideo(null)} />

      {/* Start Project Direct Inquiry Modal */}
      <StartProjectModal
        isOpen={isStartProjectOpen}
        onClose={() => setIsStartProjectOpen(false)}
        onSelectCheckout={(item) => setCheckoutItem(item)}
      />

      {/* Direct Email Compose Sheet Modal */}
      <EmailComposeModal
        isOpen={isEmailSheetOpen}
        onClose={() => setIsEmailSheetOpen(false)}
        defaultSubject={emailSheetSubject}
        defaultName={user?.displayName || ''}
        defaultEmail={user?.email || ''}
        onSuccessToast={(msg) => showToast(msg, 'success')}
      />

      {/* Monthly Package Inquiry & Customizer Modal */}
      <PackageCustomizerModal
        isOpen={isPackageInquiryOpen}
        onClose={() => setIsPackageInquiryOpen(false)}
        initialData={packageInquiryData}
        onSuccessToast={(msg) => showToast(msg, 'success')}
      />

      {/* Course Details & Protected Video Lessons Modal */}
      <CourseDetailsModal
        course={activeCourseModal}
        isOpen={Boolean(activeCourseModal)}
        onClose={() => setActiveCourseModal(null)}
        user={user}
        isEnrolled={Boolean(activeCourseModal && enrolledCourseIds.includes(activeCourseModal.id))}
        onEnrollCourse={(item) => setCheckoutItem(item)}
        onSignIn={() => setIsAuthModalOpen(true)}
      />

      {/* Modern Web App Mobile Floating Dock Navigation with Cart */}
      <MobileBottomNav
        activeTab={currentPath === '/account' || isVaultOpen ? 'vault' : 'home'}
        onNavigate={(sectionId) => scrollToSection(sectionId)}
        onNavigateHome={() => navigateTo('/')}
        cartCount={checkoutItem ? 1 : 0}
        user={user}
        onOpenVault={() => {
          setAccountInitialTab('overview');
          navigateTo('/account');
        }}
        onSignIn={() => navigateTo('/login')}
        onOpenCartOrStore={() => {
          if (!checkoutItem) {
            scrollToSection('plugins-software');
          }
        }}
      />

      {/* Floating Global Toast Notification */}
      {toastNotification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[100] max-w-md w-[92%] pointer-events-none animate-in fade-in slide-in-from-top-4 duration-200">
          <div
            className={`px-4 py-3 rounded-2xl shadow-2xl border text-xs font-semibold flex items-center justify-between gap-3 pointer-events-auto backdrop-blur-xl ${
              toastNotification.type === 'error'
                ? 'bg-red-950/90 border-red-500/40 text-red-200'
                : toastNotification.type === 'info'
                ? 'bg-[#171C19]/95 border-white/15 text-[#F5F7F2]'
                : 'bg-[#121614]/95 border-[#B7F34A]/40 text-[#F5F7F2] shadow-[0_14px_34px_rgba(0,0,0,0.65)]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toastNotification.type === 'error' ? (
                <AlertCircle size={16} className="text-red-400 shrink-0" />
              ) : toastNotification.type === 'info' ? (
                <Sparkles size={16} className="text-yellow-400 shrink-0" />
              ) : (
                <CheckCircle2 size={16} className="text-[#B7F34A] shrink-0" />
              )}
              <span>{toastNotification.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToastNotification(null)}
              className="text-[#A1AAA2] hover:text-[#F5F7F2] cursor-pointer px-1 text-sm font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

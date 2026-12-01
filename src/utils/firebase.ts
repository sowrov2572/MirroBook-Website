import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  getDocFromServer,
  serverTimestamp,
  deleteField,
  runTransaction,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  ProductItem,
  PaymentConfig,
  Order,
  UserPurchase,
  UserRole,
  CustomerProfile,
  DownloadHistoryItem,
  MirrorPOSLicenseRequest,
  MirrorPOSUserLicense,
  MirrorPOSPaymentStatus,
  MirrorPOSLicenseStatus,
  AdminActivityLog,
  MirrorBotAddressingStyle,
  MirrorBotAiPersonality,
  MirrorBotBusinessIdentity,
  MirrorBotEmojiStyle,
  MirrorBotKnowledgeCategory,
  MirrorBotKnowledgeItem,
  MirrorBotKnowledgeSource,
  MirrorBotLanguagePreference,
  MirrorBotPersonalityPreset,
  MirrorBotReplyLength,
  MirrorBotVaultWorkspace,
  generateDeterministicLicenseKey,
} from '../types';
import { DEFAULT_PAYMENT_CONFIG } from './paymentService';
import { INITIAL_PRODUCTS } from '../data/content';

// Initialize Firebase App
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firebase Auth
export const auth = getAuth(app);

// Initialize Firestore targeting the provisioned custom database ID with resilient long polling fallback
function createFirestore() {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      dbId
    );
  } catch {
    return getFirestore(app, dbId);
  }
}

export const db = createFirestore();

// Operation types for standard error handling
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  errorCode: string;
  operationType: OperationType;
  path: string | null;
  workspaceUid?: string | null;
  ownershipValid?: boolean;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerIds?: string[];
  };
}

function extractFirestoreErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as any).code === 'string') {
    return (error as any).code;
  }
  const msg = error instanceof Error ? error.message : String(error || '');
  if (/missing or insufficient permissions|permission-denied/i.test(msg)) {
    return 'permission-denied';
  }
  if (/unauthenticated|sign in/i.test(msg)) {
    return 'unauthenticated';
  }
  if (/offline|unavailable|network/i.test(msg)) {
    return 'unavailable';
  }
  return 'unknown';
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  workspaceUid?: string | null
): FirestoreErrorInfo {
  const authenticatedUid = auth.currentUser?.uid || null;
  const targetWorkspaceUid = workspaceUid ?? null;
  const ownershipValid = targetWorkspaceUid
    ? Boolean(authenticatedUid && authenticatedUid === targetWorkspaceUid)
    : undefined;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    errorCode: extractFirestoreErrorCode(error),
    operationType,
    path,
    workspaceUid: targetWorkspaceUid,
    ownershipValid,
    authInfo: {
      userId: authenticatedUid,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerIds:
        auth.currentUser?.providerData?.map((provider) => provider.providerId).filter(Boolean) || [],
    },
  };
  console.error('[MirrorBot Firestore Diagnostic]', JSON.stringify(errInfo));
  return errInfo;
}

export function formatFirestoreUserError(
  error: unknown,
  fallbackMessage: string,
  isBn = false
): string {
  const code = extractFirestoreErrorCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error || '');

  if (code === 'unauthenticated' || /must be signed in|session expired/i.test(rawMessage)) {
    return isBn
      ? 'আপনার সেশনটি সক্রিয় নয়। অনুগ্রহ করে আপনার Gmail অ্যাকাউন্ট দিয়ে আবার সাইন ইন করে চেষ্টা করুন।'
      : 'Your session is not active. Please sign in again with your Gmail account and retry.';
  }

  if (code === 'permission-denied' || /missing or insufficient permissions/i.test(rawMessage)) {
    if (!auth.currentUser) {
      return isBn
        ? 'আপনার লগইন সেশন পাওয়া যায়নি। পেজটি রিলোড করে Gmail দিয়ে সাইন ইন করুন।'
        : 'Your Firebase login session could not be verified. Please refresh and sign in again with your Gmail account.';
    }
    return isBn
      ? 'আপনার ওয়ার্কস্পেস অনুমতি যাচাই করতে সমস্যা হয়েছে (permission-denied)। অনুগ্রহ করে পেজটি রিলোড করুন অথবা আবার সাইন ইন করে সেভ করুন।'
      : 'Could not verify workspace write permission (permission-denied). Please refresh the page or sign in again with the Gmail account that owns this workspace.';
  }

  if (code === 'unavailable') {
    return isBn
      ? 'ডাটাবেস সার্ভারের সাথে সংযোগ পাওয়া যাচ্ছে না। ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।'
      : 'Could not reach the database right now. Please check your internet connection and try again.';
  }

  // Never expose raw JSON diagnostic blobs or bare "Missing or insufficient permissions."
  if (
    rawMessage &&
    !rawMessage.startsWith('{') &&
    !/missing or insufficient permissions/i.test(rawMessage) &&
    rawMessage.length <= 220
  ) {
    return rawMessage;
  }

  return fallbackMessage;
}

// Collections
const PRODUCTS_COLLECTION = 'products';
const PRODUCT_SECRETS_COLLECTION = 'productSecrets';
const SETTINGS_COLLECTION = 'settings';
const ORDERS_COLLECTION = 'orders';
const USERS_COLLECTION = 'users';
const PAYMENT_CONFIG_DOC = 'paymentConfig';
const ADMIN_CONFIG_DOC = 'adminConfig';
const MIRRORPOS_LICENSE_REQUESTS_COLLECTION = 'mirrorpos_license_requests';
const MIRRORPOS_TRX_LOCKS_COLLECTION = 'mirrorpos_trx_locks';
const MIRRORPOS_USER_LICENSES_COLLECTION = 'mirrorpos_user_licenses';
const MIRRORPOS_FREE_ACCESS_COLLECTION = 'mirrorpos_free_access';
const ADMIN_ACTIVITY_LOGS_COLLECTION = 'admin_activity_logs';
const MIRRORBOT_WORKSPACES_COLLECTION = 'mirrorbot_workspaces';

function stripPublicSecretUrl(product: ProductItem): ProductItem {
  if ((Number(product.price) > 0 || product.type !== 'Free Tutorial') && 'protectedUrl' in product) {
    const { protectedUrl: _omit, ...rest } = product;
    return rest as ProductItem;
  }
  return product;
}

function formatTimestampField(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return '';
    }
  }
  return String(value);
}

/**
 * Validate Connection to Firestore (Skill Requirement)
 */
export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firebase Firestore client is operating in offline mode.');
    }
  }
}

// Run non-blocking connection check on startup
testConnection().catch(() => {});

/**
 * Backend cryptographic verification of Firebase ID Token & Role Resolution
 */
export interface BackendSessionResult {
  authenticated: boolean;
  uid?: string;
  email?: string | null;
  emailVerified?: boolean;
  role: UserRole;
  isAdmin: boolean;
  provider?: string;
  error?: string;
}

export async function verifySessionWithBackend(
  user: User,
  intent: 'customer' | 'admin' = 'customer'
): Promise<BackendSessionResult> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/auth/session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ intent }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        authenticated: Boolean(data?.authenticated),
        uid: data?.uid || user.uid,
        email: data?.email || user.email,
        emailVerified: Boolean(data?.emailVerified),
        role: 'customer',
        isAdmin: false,
        provider: data?.provider,
        error: data?.error || 'Authorization verification failed.',
      };
    }

    return {
      authenticated: Boolean(data.authenticated),
      uid: data.uid || user.uid,
      email: data.email || user.email,
      emailVerified: Boolean(data.emailVerified),
      role: data.isAdmin === true ? 'admin' : 'customer',
      isAdmin: data.isAdmin === true,
      provider: data.provider,
    };
  } catch (err) {
    return {
      authenticated: true,
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      role: 'customer',
      isAdmin: false,
      error: err instanceof Error ? err.message : 'Unable to reach session verification service.',
    };
  }
}

/**
 * Formats Firebase Auth error codes into clear user-facing messages.
 */
export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code)
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact MirrorBook support.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password. Please verify your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site or sign in with Email & Password below.';
    case 'auth/operation-not-allowed':
    case 'auth/admin-restricted-operation':
      return 'Email/Password sign-in needs to be enabled in Firebase Console (Authentication → Sign-in method → Email/Password), or you can use Continue with Google.';
    default:
      return msg || 'Authentication failed. Please try again.';
  }
}

/**
 * Real-time listener for products.
 * Firestore /products is the strict single source of truth — never auto-seeds, never resurrects deleted items from localStorage.
 */
export function subscribeToProducts(
  onUpdate: (products: ProductItem[]) => void,
  onError?: (errInfo: FirestoreErrorInfo) => void,
  isAdminVerified = false
): () => void {
  const colRef = collection(db, PRODUCTS_COLLECTION);
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const cloudList: ProductItem[] = [];
      snapshot.forEach((docSnap) => {
        if (OBSOLETE_PRODUCT_IDS.has(docSnap.id)) {
          return;
        }
        const rawData = docSnap.data() as Record<string, any>;
        const priceNum = Number(rawData.price) || 0;
        const rawTypeStr = String(rawData.type || '').trim().toLowerCase();
        const rawCatStr = String(rawData.category || '').trim().toLowerCase();
        let resolvedType: ProductItem['type'] = 'Plugin';
        if (rawTypeStr === 'software' || (!rawTypeStr && rawCatStr.includes('software'))) {
          resolvedType = 'Software';
        } else if (rawTypeStr === 'course' || (!rawTypeStr && rawCatStr.includes('course'))) {
          resolvedType = 'Course';
        } else if (
          rawTypeStr === 'free tutorial' ||
          rawTypeStr === 'tutorial' ||
          (!rawTypeStr && rawCatStr.includes('tutorial'))
        ) {
          resolvedType = 'Free Tutorial';
        } else if (rawTypeStr === 'agency package' || rawTypeStr === 'package') {
          resolvedType = 'Agency Package';
        } else if (rawTypeStr === 'plugin') {
          resolvedType = 'Plugin';
        }
        const normalized: ProductItem = {
          id: docSnap.id,
          type: resolvedType,
          category: String(rawData.category || 'General'),
          title: String(rawData.title || ''),
          description: String(rawData.description || ''),
          price: priceNum,
          isFree: typeof rawData.isFree === 'boolean' ? rawData.isFree : priceNum === 0,
          priceDisplay:
            typeof rawData.priceDisplay === 'string' && rawData.priceDisplay
              ? rawData.priceDisplay
              : priceNum === 0
              ? 'Free'
              : `৳${priceNum.toLocaleString()}`,
          period: rawData.period ? String(rawData.period) : undefined,
          thumbnailUrl: rawData.thumbnailUrl ? String(rawData.thumbnailUrl) : undefined,
          iconUrl: rawData.iconUrl ? String(rawData.iconUrl) : undefined,
          launchUrl: rawData.launchUrl ? String(rawData.launchUrl) : undefined,
          protectedUrl:
            rawData.type === 'Free Tutorial' && priceNum === 0 && rawData.protectedUrl
              ? String(rawData.protectedUrl)
              : undefined,
          features: Array.isArray(rawData.features)
            ? rawData.features.filter((f): f is string => typeof f === 'string').slice(0, 15)
            : undefined,
          status:
            rawData.status === 'draft' || rawData.status === 'archived'
              ? rawData.status
              : 'active',
          duration: rawData.duration ? String(rawData.duration) : undefined,
          instructor: rawData.instructor ? String(rawData.instructor) : undefined,
          featured: typeof rawData.featured === 'boolean' ? rawData.featured : undefined,
          createdAt: rawData.createdAt ? String(rawData.createdAt) : undefined,
          updatedAt: rawData.updatedAt ? String(rawData.updatedAt) : undefined,
        };

        // Migrate any legacy protectedUrl on non-tutorial items into /productSecrets when verified Admin is viewing
        if (
          isAdminVerified &&
          normalized.type !== 'Free Tutorial' &&
          typeof rawData.protectedUrl === 'string' &&
          rawData.protectedUrl.trim().length > 0
        ) {
          setDoc(
            doc(db, PRODUCT_SECRETS_COLLECTION, docSnap.id),
            {
              id: docSnap.id,
              protectedUrl: rawData.protectedUrl.trim(),
              updatedAt: new Date().toISOString(),
            },
            { merge: false }
          )
            .then(() =>
              updateDoc(docSnap.ref, {
                protectedUrl: deleteField(),
              }).catch(() => {})
            )
            .catch(() => {});
        }

        cloudList.push(stripPublicSecretUrl(normalized));
      });

      cloudList.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
      onUpdate(cloudList);
    },
    (err) => {
      const info = handleFirestoreError(err, OperationType.LIST, PRODUCTS_COLLECTION);
      if (onError) onError(info);
    }
  );
}

/**
 * Admin-only real-time listener for protected product download URLs in /productSecrets.
 * Never subscribe for unauthenticated or non-admin users.
 */
export function subscribeToProductSecrets(
  onUpdate: (secretsMap: Record<string, string>) => void
): () => void {
  const colRef = collection(db, PRODUCT_SECRETS_COLLECTION);
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const secretsMap: Record<string, string> = {};
      snapshot.forEach((snap) => {
        const data = snap.data();
        const id = String(data.id || snap.id);
        const url = typeof data.protectedUrl === 'string' ? data.protectedUrl.trim() : '';
        if (id && url) {
          secretsMap[id] = url;
        }
      });
      onUpdate(secretsMap);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, PRODUCT_SECRETS_COLLECTION);
    }
  );
}

export const OBSOLETE_PRODUCT_IDS = new Set([
  'tut-ae-kinetic',
  'tut-ai-automation',
  'tut-premiere-cuts',
  'tut-ps-colorgrade',
  'plugin-easy-flow',
  'plugin-autocut',
  'plugin-motionfx',
  'plugin-neuralretouch',
  'plugin-presetbundle',
]);

/**
 * Saves or updates a single product in Firestore (Admin only) with full server-write verification.
 * All non-tutorial protectedUrl values are written exclusively to /productSecrets/{id} and excluded from /products/{id}.
 */
export async function saveProductToFirestore(product: ProductItem): Promise<ProductItem> {
  if (!product.id || !/^[a-zA-Z0-9_-]+$/.test(product.id)) {
    throw new Error('Invalid product ID format (alphanumeric, hyphens, and underscores only).');
  }

  const docPath = `${PRODUCTS_COLLECTION}/${product.id}`;
  const priceNum = Number(product.price) || 0;
  const isFree = typeof product.isFree === 'boolean' ? product.isFree : priceNum === 0;
  const effectivePrice = isFree ? 0 : priceNum;
  const nowIso = new Date().toISOString();

  try {
    const docRef = doc(db, PRODUCTS_COLLECTION, product.id);
    const cleaned: Record<string, any> = {
      id: product.id,
      type: product.type || 'Plugin',
      category: (product.category || 'General').trim().slice(0, 80),
      title: (product.title || '').trim().slice(0, 200),
      description: (product.description || '').trim().slice(0, 3000),
      price: effectivePrice,
      isFree,
      priceDisplay:
        product.priceDisplay ||
        (effectivePrice === 0 ? 'Free' : `৳${effectivePrice.toLocaleString()}`),
      status: product.status || 'active',
      createdAt: (product.createdAt || nowIso.split('T')[0]).slice(0, 64),
      updatedAt: nowIso,
    };

    if (product.thumbnailUrl && product.thumbnailUrl.trim()) {
      cleaned.thumbnailUrl = product.thumbnailUrl.trim().slice(0, 1000);
    }
    if (product.iconUrl && product.iconUrl.trim()) {
      cleaned.iconUrl = product.iconUrl.trim().slice(0, 1000);
    }
    if (product.launchUrl && product.launchUrl.trim()) {
      cleaned.launchUrl = product.launchUrl.trim().slice(0, 1000);
    }
    if (product.period && product.period.trim()) {
      cleaned.period = product.period.trim().slice(0, 40);
    }
    if (product.duration && product.duration.trim()) {
      cleaned.duration = product.duration.trim().slice(0, 60);
    }
    if (product.instructor && product.instructor.trim()) {
      cleaned.instructor = product.instructor.trim().slice(0, 120);
    }
    if (typeof product.featured === 'boolean') {
      cleaned.featured = product.featured;
    }
    if (Array.isArray(product.features) && product.features.length > 0) {
      cleaned.features = product.features
        .map((f) => f.trim().slice(0, 200))
        .filter(Boolean)
        .slice(0, 15);
    }

    // Only Free Tutorials store public YouTube playback links inside /products/{id}
    if (cleaned.type === 'Free Tutorial' && effectivePrice === 0 && product.protectedUrl) {
      cleaned.protectedUrl = product.protectedUrl.trim().slice(0, 1000);
    }

    // Use canonical overwrite ({ merge: false }) so stale shadow fields can never violate security rules
    await setDoc(docRef, cleaned, { merge: false });

    // Manage /productSecrets/{id} for Software, Plugins, Courses, Agency Packages
    if (cleaned.type !== 'Free Tutorial') {
      if (typeof product.protectedUrl === 'string' && product.protectedUrl.trim()) {
        await setDoc(
          doc(db, PRODUCT_SECRETS_COLLECTION, product.id),
          {
            id: product.id,
            protectedUrl: product.protectedUrl.trim().slice(0, 1000),
            updatedAt: nowIso,
          },
          { merge: false }
        );
      } else if (product.protectedUrl === '') {
        await deleteDoc(doc(db, PRODUCT_SECRETS_COLLECTION, product.id)).catch(() => {});
      }
    }

    // Verify persistence directly on Firestore server
    const verifiedSnap = await getDocFromServer(docRef);
    if (!verifiedSnap.exists()) {
      throw new Error('Product write could not be verified on the Firestore server.');
    }

    const saved = verifiedSnap.data() as ProductItem;
    return stripPublicSecretUrl({ ...saved, id: verifiedSnap.id });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
    throw err;
  }
}

/**
 * Deletes a product (and any associated secret URL) from Firestore (Admin only) and verifies deletion.
 */
export async function deleteProductFromFirestore(id: string): Promise<void> {
  const docPath = `${PRODUCTS_COLLECTION}/${id}`;
  try {
    const docRef = doc(db, PRODUCTS_COLLECTION, id);
    await deleteDoc(docRef);
    await deleteDoc(doc(db, PRODUCT_SECRETS_COLLECTION, id)).catch(() => {});

    const verifySnap = await getDocFromServer(docRef);
    if (verifySnap.exists()) {
      throw new Error('Product still exists on Firestore server after delete request.');
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
    throw err;
  }
}

/**
 * Explicit manual Admin utility: seeds missing default MirrorPOS or default catalog items ONLY when invoked by Admin.
 */
export async function ensureMirrorPOSProductInFirestore(): Promise<ProductItem> {
  const mirrorPosSeed = INITIAL_PRODUCTS.find((p) => p.id === 'software-mirrorpos');
  if (!mirrorPosSeed) {
    throw new Error('MirrorPOS template record not found.');
  }
  return saveProductToFirestore(mirrorPosSeed);
}

/**
 * Explicit manual Admin utility: deletes legacy obsolete demo IDs if present in Firestore.
 */
export async function cleanupObsoleteProductsFromFirestore(): Promise<number> {
  let removed = 0;
  for (const oldId of OBSOLETE_PRODUCT_IDS) {
    try {
      const ref = doc(db, PRODUCTS_COLLECTION, oldId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await deleteDoc(ref);
        await deleteDoc(doc(db, PRODUCT_SECRETS_COLLECTION, oldId)).catch(() => {});
        removed++;
      }
    } catch {
      // ignore non-existent or permission issues per doc
    }
  }
  return removed;
}

/**
 * Explicit manual Admin utility to seed initial products if desired. Never runs automatically.
 */
export async function seedProductsIfEmpty(): Promise<number> {
  let count = 0;
  for (const item of INITIAL_PRODUCTS) {
    if (OBSOLETE_PRODUCT_IDS.has(item.id)) continue;
    await saveProductToFirestore(item);
    count++;
  }
  return count;
}

/**
 * Real-time listener for PUBLIC Payment Configuration (never exposes Telegram tokens).
 */
export function subscribeToPaymentConfig(
  onUpdate: (config: PaymentConfig) => void,
  isAdminVerified = false
): () => void {
  const docRef = doc(db, SETTINGS_COLLECTION, PAYMENT_CONFIG_DOC);

  return onSnapshot(
    docRef,
    (docSnap) => {
      const snapExists = docSnap.exists();
      const fromCache = docSnap.metadata.fromCache;
      if (snapExists) {
        const data = docSnap.data() as Partial<PaymentConfig>;
        onUpdate({
          ...DEFAULT_PAYMENT_CONFIG,
          ...data,
          // Ensure tokens are never read from public config
          telegramBotToken: '',
          telegramChatId: '',
        });
      } else if (!fromCache) {
        if (isAdminVerified) {
          savePaymentConfigToFirestore(DEFAULT_PAYMENT_CONFIG).catch(() => {});
        }
        onUpdate(DEFAULT_PAYMENT_CONFIG);
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${PAYMENT_CONFIG_DOC}`);
    }
  );
}

/**
 * Real-time listener for ADMIN-ONLY Private Config (Telegram tokens, Spreadsheet URL).
 */
export function subscribeToAdminConfig(
  onUpdate: (partial: Partial<PaymentConfig>) => void
): () => void {
  const docRef = doc(db, SETTINGS_COLLECTION, ADMIN_CONFIG_DOC);

  return onSnapshot(
    docRef,
    (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        onUpdate({
          telegramBotToken: String(data.telegramBotToken || ''),
          telegramChatId: String(data.telegramChatId || ''),
          spreadsheetUrl: String(data.spreadsheetUrl || ''),
          webAppUrl: data.webAppUrl ? String(data.webAppUrl) : undefined,
        });
      }
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `${SETTINGS_COLLECTION}/${ADMIN_CONFIG_DOC}`);
    }
  );
}

/**
 * Saves payment config into split public (paymentConfig) and admin-only (adminConfig) Firestore docs.
 */
export async function savePaymentConfigToFirestore(config: PaymentConfig): Promise<void> {
  const publicDocPath = `${SETTINGS_COLLECTION}/${PAYMENT_CONFIG_DOC}`;
  const adminDocPath = `${SETTINGS_COLLECTION}/${ADMIN_CONFIG_DOC}`;
  try {
    const publicPayload = {
      bKashNumber: config.bKashNumber || '',
      nagadNumber: config.nagadNumber || '',
      rocketNumber: config.rocketNumber || '',
      upayNumber: config.upayNumber || '',
      bankDetails: config.bankDetails,
      secondaryBankDetails: config.secondaryBankDetails || DEFAULT_PAYMENT_CONFIG.secondaryBankDetails,
      webAppUrl: config.webAppUrl || '',
      whatsAppNumber: config.whatsAppNumber || '',
    };

    const adminPayload = {
      telegramBotToken: config.telegramBotToken || '',
      telegramChatId: config.telegramChatId || '',
      spreadsheetUrl: config.spreadsheetUrl || '',
      webAppUrl: config.webAppUrl || '',
      updatedAt: new Date().toISOString(),
    };

    await setDoc(doc(db, SETTINGS_COLLECTION, PAYMENT_CONFIG_DOC), publicPayload, { merge: true });
    await setDoc(doc(db, SETTINGS_COLLECTION, ADMIN_CONFIG_DOC), adminPayload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${publicDocPath} | ${adminDocPath}`);
    throw err;
  }
}

/**
 * Saves a strictly Pending customer order in Firestore (Verified/Completed states can only be written by backend Admin SDK or verified Admin).
 */
export async function saveOrderToFirestore(order: Order): Promise<void> {
  const docPath = `${ORDERS_COLLECTION}/${order.id}`;
  try {
    const docRef = doc(db, ORDERS_COLLECTION, order.id);
    const payload: Record<string, any> = {
      id: order.id,
      customerName: order.customerName || 'Customer',
      customerEmail: (order.customerEmail || '').toLowerCase().trim(),
      customerPhone: order.customerPhone || '',
      itemName: order.itemName,
      itemPrice: order.itemPrice,
      paymentMethod: order.paymentMethod,
      senderAccount: order.senderAccount || '',
      trxId: order.trxId,
      createdAt: order.createdAt || new Date().toISOString(),
      status: 'Pending',
      downloadUrl: '',
    };
    if (auth.currentUser?.uid) payload.userId = auth.currentUser.uid;
    if (order.productId) payload.productId = order.productId;

    await setDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
    throw err;
  }
}

/**
 * Updates an order in Firestore (Admin only: approve status, assign downloadUrl/licenseKey).
 */
export async function updateOrderInFirestore(order: Order): Promise<void> {
  const docPath = `${ORDERS_COLLECTION}/${order.id}`;
  try {
    const docRef = doc(db, ORDERS_COLLECTION, order.id);
    const payload: Record<string, any> = {
      id: order.id,
      customerName: order.customerName || 'Customer',
      customerEmail: (order.customerEmail || '').toLowerCase().trim(),
      customerPhone: order.customerPhone || '',
      itemName: order.itemName,
      itemPrice: order.itemPrice,
      paymentMethod: order.paymentMethod,
      senderAccount: order.senderAccount || '',
      trxId: order.trxId,
      createdAt: order.createdAt,
      status: order.status || 'Verified',
      downloadUrl: order.downloadUrl || '',
    };
    if (order.userId) payload.userId = order.userId;
    if (order.productId) payload.productId = order.productId;
    if (order.licenseKey) payload.licenseKey = order.licenseKey;

    await setDoc(docRef, payload, { merge: false });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
    throw err;
  }
}

/**
 * Real-time listener for ALL orders (Admin-only).
 */
export function subscribeToOrders(onUpdate: (orders: Order[]) => void): () => void {
  const colRef = collection(db, ORDERS_COLLECTION);
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const list: Order[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as Order);
      });
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, ORDERS_COLLECTION);
    }
  );
}

/**
 * Real-time listener for a Customer's OWN orders strictly scoped by userId & verified email.
 */
export function subscribeToUserOrders(
  userId: string,
  userEmail: string | null,
  emailVerified: boolean,
  onUpdate: (orders: Order[]) => void
): () => void {
  const orderMap = new Map<string, Order>();

  const emitMerged = () => {
    const list = Array.from(orderMap.values());
    list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    onUpdate(list);
  };

  const uidQuery = query(collection(db, ORDERS_COLLECTION), where('userId', '==', userId));
  const unsubUid = onSnapshot(
    uidQuery,
    (snapshot) => {
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as Order;
        orderMap.set(data.id || docSnap.id, data);
      });
      emitMerged();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `${ORDERS_COLLECTION} (userId=${userId})`);
    }
  );

  let unsubEmail: (() => void) | null = null;
  if (userEmail && emailVerified) {
    const emailQuery = query(
      collection(db, ORDERS_COLLECTION),
      where('customerEmail', '==', userEmail.toLowerCase().trim())
    );
    unsubEmail = onSnapshot(
      emailQuery,
      (snapshot) => {
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as Order;
          orderMap.set(data.id || docSnap.id, data);
        });
        emitMerged();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `${ORDERS_COLLECTION} (customerEmail)`);
      }
    );
  }

  return () => {
    unsubUid();
    if (unsubEmail) unsubEmail();
  };
}

/**
 * Deletes an order from Firestore (Admin only).
 */
export async function deleteOrderFromFirestore(orderId: string): Promise<void> {
  const docPath = `${ORDERS_COLLECTION}/${orderId}`;
  try {
    const docRef = doc(db, ORDERS_COLLECTION, orderId);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
    throw err;
  }
}

/**
 * Signs in user with Google OAuth Popup.
 */
export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

/**
 * Signs in user with Email & Password via Firebase Auth.
 */
export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

/**
 * Registers a new Customer account with Email & Password via Firebase Auth.
 */
export async function registerWithEmail(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(result.user, { displayName: displayName.trim() }).catch(() => {});
  }
  await sendEmailVerification(result.user).catch(() => {});
  return result.user;
}

/**
 * Sends a Firebase password reset email.
 */
export async function sendResetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

/**
 * Resends verification email for the currently signed-in user.
 */
export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No active signed-in account.');
  }
  await sendEmailVerification(auth.currentUser);
}

/**
 * Signs out current user.
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Listens for auth state changes (login, logout).
 */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

/**
 * Syncs authenticated user's profile to Firestore /users/{uid} securely.
 */
export async function syncUserProfileToFirestore(
  user: User,
  role: UserRole = 'customer',
  extra?: { displayName?: string; phone?: string; company?: string }
): Promise<CustomerProfile | null> {
  const docPath = `${USERS_COLLECTION}/${user.uid}`;
  try {
    const docRef = doc(db, USERS_COLLECTION, user.uid);
    const existingSnap = await getDoc(docRef);
    const providerId = user.providerData?.[0]?.providerId || 'password';
    const resolvedName =
      extra?.displayName?.trim() ||
      user.displayName?.trim() ||
      (user.email ? user.email.split('@')[0] : 'MirrorBook Member');

    if (!existingSnap.exists()) {
      const newProfile: Record<string, any> = {
        uid: user.uid,
        email: (user.email || '').toLowerCase().trim(),
        displayName: resolvedName.slice(0, 120),
        photoURL: user.photoURL || null,
        phone: (extra?.phone || '').slice(0, 40),
        company: (extra?.company || '').slice(0, 120),
        role: role === 'admin' ? 'admin' : 'customer',
        authProvider: providerId,
        emailVerified: Boolean(user.emailVerified),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
      };
      await setDoc(docRef, newProfile);
      return {
        uid: user.uid,
        email: newProfile.email,
        displayName: newProfile.displayName,
        photoURL: newProfile.photoURL,
        phone: newProfile.phone,
        company: newProfile.company,
        role: newProfile.role,
        authProvider: providerId,
        emailVerified: newProfile.emailVerified,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };
    }

    const existingData = existingSnap.data();
    await updateDoc(docRef, {
      displayName: (existingData.displayName || resolvedName).slice(0, 120),
      photoURL: user.photoURL || existingData.photoURL || null,
      emailVerified: Boolean(user.emailVerified),
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: user.uid,
      email: String(existingData.email || user.email || ''),
      displayName: String(existingData.displayName || resolvedName),
      photoURL: existingData.photoURL || user.photoURL || null,
      phone: String(existingData.phone || ''),
      company: String(existingData.company || ''),
      role: (existingData.role as UserRole) || 'customer',
      authProvider: String(existingData.authProvider || providerId),
      emailVerified: Boolean(user.emailVerified),
      createdAt: formatTimestampField(existingData.createdAt),
      updatedAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
    return null;
  }
}

/**
 * Fetches single user profile from Firestore.
 */
export async function getUserProfileFromFirestore(uid: string): Promise<CustomerProfile | null> {
  const docPath = `${USERS_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      email: String(data.email || ''),
      displayName: String(data.displayName || ''),
      photoURL: data.photoURL || null,
      phone: String(data.phone || ''),
      company: String(data.company || ''),
      role: (data.role as UserRole) || 'customer',
      authProvider: String(data.authProvider || 'password'),
      emailVerified: Boolean(data.emailVerified),
      createdAt: formatTimestampField(data.createdAt),
      updatedAt: formatTimestampField(data.updatedAt),
      lastLoginAt: formatTimestampField(data.lastLoginAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
    return null;
  }
}

/**
 * Updates allowed profile fields for the authenticated customer.
 */
export async function updateCustomerProfile(
  uid: string,
  updates: { displayName: string; phone?: string; company?: string }
): Promise<void> {
  const docPath = `${USERS_COLLECTION}/${uid}`;
  try {
    const cleanName = updates.displayName.trim().slice(0, 120);
    if (!cleanName) {
      throw new Error('Display name cannot be empty.');
    }

    if (auth.currentUser && auth.currentUser.uid === uid) {
      await updateProfile(auth.currentUser, { displayName: cleanName }).catch(() => {});
    }

    await updateDoc(doc(db, USERS_COLLECTION, uid), {
      displayName: cleanName,
      phone: (updates.phone || '').trim().slice(0, 40),
      company: (updates.company || '').trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath);
    throw err;
  }
}

/**
 * Real-time listener for all registered users (Admin-only).
 */
export function subscribeToAllUsers(
  onUpdate: (users: CustomerProfile[]) => void
): () => void {
  const colRef = collection(db, USERS_COLLECTION);
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const list: CustomerProfile[] = [];
      snapshot.forEach((snap) => {
        const data = snap.data();
        list.push({
          uid: String(data.uid || snap.id),
          email: String(data.email || ''),
          displayName: String(data.displayName || ''),
          photoURL: data.photoURL || null,
          phone: String(data.phone || ''),
          company: String(data.company || ''),
          role: (data.role as UserRole) || 'customer',
          authProvider: String(data.authProvider || 'password'),
          emailVerified: Boolean(data.emailVerified),
          createdAt: formatTimestampField(data.createdAt),
          updatedAt: formatTimestampField(data.updatedAt),
          lastLoginAt: formatTimestampField(data.lastLoginAt),
        });
      });
      list.sort((a, b) => (b.lastLoginAt || '').localeCompare(a.lastLoginAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, USERS_COLLECTION);
    }
  );
}

/**
 * Real-time listener for user's personal secured purchases & library.
 */
export function subscribeToUserPurchases(
  userId: string,
  onUpdate: (purchases: UserPurchase[]) => void
): () => void {
  const colRef = collection(db, USERS_COLLECTION, userId, 'purchases');
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const list: UserPurchase[] = [];
      snapshot.forEach((snap) => {
        list.push(snap.data() as UserPurchase);
      });
      list.sort((a, b) => (b.purchasedAt || '').localeCompare(a.purchasedAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `${USERS_COLLECTION}/${userId}/purchases`);
    }
  );
}

/**
 * Purchase records under users/{uid}/purchases are strictly written server-side by the Firebase Admin SDK
 * inside /api/orders/submit-and-verify or /api/orders/admin-approve. Client writes are blocked by firestore.rules.
 */
export async function recordUserPurchase(_userId: string, _purchase: UserPurchase): Promise<void> {
  throw new Error('Client-side purchase writes are disabled for security. Verified purchases are provisioned by the backend.');
}

/**
 * Logs a customer download event to Firestore /users/{uid}/downloads/{downloadId}.
 */
export async function recordDownloadHistory(
  userId: string,
  entry: {
    purchaseId?: string;
    title: string;
    category?: string;
    licenseKey?: string;
    sessionToken?: string;
  }
): Promise<void> {
  const downloadId = `DL-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const docPath = `${USERS_COLLECTION}/${userId}/downloads/${downloadId}`;
  try {
    if (auth.currentUser && auth.currentUser.uid === userId) {
      await syncUserProfileToFirestore(auth.currentUser);
    }
    await setDoc(doc(db, USERS_COLLECTION, userId, 'downloads', downloadId), {
      id: downloadId,
      userId,
      purchaseId: entry.purchaseId || '',
      title: entry.title.slice(0, 200),
      category: (entry.category || 'Digital Asset').slice(0, 80),
      licenseKey: (entry.licenseKey || '').slice(0, 120),
      sessionToken: (entry.sessionToken || '').slice(0, 120),
      downloadedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

/**
 * Real-time listener for user's download history.
 */
export function subscribeToDownloadHistory(
  userId: string,
  onUpdate: (logs: DownloadHistoryItem[]) => void
): () => void {
  const colRef = collection(db, USERS_COLLECTION, userId, 'downloads');
  const q = query(colRef);

  return onSnapshot(
    q,
    (snapshot) => {
      const list: DownloadHistoryItem[] = [];
      snapshot.forEach((snap) => {
        const data = snap.data();
        list.push({
          id: String(data.id || snap.id),
          userId: String(data.userId || userId),
          purchaseId: data.purchaseId ? String(data.purchaseId) : undefined,
          title: String(data.title || 'Digital Asset'),
          category: data.category ? String(data.category) : undefined,
          licenseKey: data.licenseKey ? String(data.licenseKey) : undefined,
          sessionToken: data.sessionToken ? String(data.sessionToken) : undefined,
          downloadedAt: formatTimestampField(data.downloadedAt),
        });
      });
      list.sort((a, b) => (b.downloadedAt || '').localeCompare(a.downloadedAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `${USERS_COLLECTION}/${userId}/downloads`);
    }
  );
}

// ==================== MIRRORPOS MANUAL BKASH LICENSING SYSTEM ====================

export function normalizeMirrorPOSTransactionId(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Atomically locks Transaction ID and creates a strictly PENDING MirrorPOS Desktop License request.
 * Never activates a license automatically; requires explicit Admin verification.
 */
export async function submitMirrorPOSLicenseRequest(params: {
  customerName: string;
  gmail: string;
  senderNumber: string;
  transactionId: string;
  amount: number;
}): Promise<MirrorPOSLicenseRequest> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with Google or a verified email account before submitting payment details.');
  }
  if (!currentUser.emailVerified) {
    throw new Error('Please verify your email address (or sign in with Google) before submitting your bKash transaction.');
  }

  const customerName = params.customerName.trim().slice(0, 120);
  const gmail = params.gmail.trim().toLowerCase().slice(0, 254);
  const senderNumber = params.senderNumber.trim().replace(/\s+/g, '').slice(0, 30);
  const normalizedTrxId = normalizeMirrorPOSTransactionId(params.transactionId);
  const amount = Number(params.amount);

  if (customerName.length < 2) {
    throw new Error('Customer Name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(gmail)) {
    throw new Error('Please enter a valid Gmail address.');
  }
  if (senderNumber.length < 6 || senderNumber.length > 30) {
    throw new Error('Please enter a valid bKash sender phone number.');
  }
  if (!/^[A-Z0-9_-]{4,40}$/.test(normalizedTrxId)) {
    throw new Error('Transaction ID must be 4–40 alphanumeric characters (letters, numbers, hyphens, underscores).');
  }
  if (amount !== 9999) {
    throw new Error('MirrorPOS Desktop Lifetime License amount must be exactly ৳9,999.');
  }

  const requestId = `MPOS-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
  const reqRef = doc(db, MIRRORPOS_LICENSE_REQUESTS_COLLECTION, requestId);
  const lockRef = doc(db, MIRRORPOS_TRX_LOCKS_COLLECTION, normalizedTrxId);

  try {
    await runTransaction(db, async (tx) => {
      const lockSnap = await tx.get(lockRef);
      if (lockSnap.exists()) {
        throw new Error(
          `Transaction ID "${normalizedTrxId}" has already been submitted. Duplicate Transaction IDs cannot be reused.`
        );
      }

      tx.set(lockRef, {
        trxId: normalizedTrxId,
        requestId,
        userId: currentUser.uid,
        createdAt: serverTimestamp(),
      });

      tx.set(reqRef, {
        id: requestId,
        userId: currentUser.uid,
        customerName,
        gmail,
        senderNumber,
        transactionId: normalizedTrxId,
        amount: 9999,
        accessType: 'DESKTOP_LICENSE',
        licenseType: 'LIFETIME',
        paymentStatus: 'PENDING',
        licenseStatus: 'PENDING',
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const nowIso = new Date().toISOString();
    return {
      id: requestId,
      userId: currentUser.uid,
      customerName,
      gmail,
      senderNumber,
      transactionId: normalizedTrxId,
      amount: 9999,
      accessType: 'DESKTOP_LICENSE',
      licenseType: 'LIFETIME',
      paymentStatus: 'PENDING',
      licenseStatus: 'PENDING',
      submittedAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${MIRRORPOS_LICENSE_REQUESTS_COLLECTION}/${requestId}`);
    throw err;
  }
}

/**
 * Real-time listener for authenticated customer's activated MirrorPOS user license.
 */
export function subscribeToUserMirrorPOSLicense(
  uid: string,
  onUpdate: (license: MirrorPOSUserLicense | null) => void
): () => void {
  const docRef = doc(db, MIRRORPOS_USER_LICENSES_COLLECTION, uid);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      onUpdate({
        uid: String(data.uid || uid),
        email: String(data.email || ''),
        customerName: data.customerName ? String(data.customerName) : undefined,
        productId: 'software-mirrorpos',
        accessType: 'DESKTOP_LICENSE',
        licenseType: 'LIFETIME',
        licenseStatus: (data.licenseStatus as MirrorPOSLicenseStatus) || 'INACTIVE',
        requestId: data.requestId ? String(data.requestId) : undefined,
        transactionId: data.transactionId ? String(data.transactionId) : undefined,
        amount: typeof data.amount === 'number' ? data.amount : 9999,
        approvedBy: data.approvedBy ? String(data.approvedBy) : null,
        approvedAt: formatTimestampField(data.approvedAt) || null,
        updatedAt: formatTimestampField(data.updatedAt),
      });
    },
    (err) => {
      handleFirestoreError(err, OperationType.GET, `${MIRRORPOS_USER_LICENSES_COLLECTION}/${uid}`);
    }
  );
}

/**
 * Real-time listener for authenticated customer's MirrorPOS manual bKash license requests.
 */
export function subscribeToUserMirrorPOSRequests(
  uid: string,
  onUpdate: (requests: MirrorPOSLicenseRequest[]) => void
): () => void {
  const q = query(collection(db, MIRRORPOS_LICENSE_REQUESTS_COLLECTION), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: MirrorPOSLicenseRequest[] = [];
      snapshot.forEach((snap) => {
        const data = snap.data();
        list.push({
          id: String(data.id || snap.id),
          userId: String(data.userId || uid),
          customerName: String(data.customerName || ''),
          gmail: String(data.gmail || ''),
          senderNumber: String(data.senderNumber || ''),
          transactionId: String(data.transactionId || ''),
          amount: Number(data.amount) || 9999,
          accessType: 'DESKTOP_LICENSE',
          licenseType: 'LIFETIME',
          paymentStatus: (data.paymentStatus as MirrorPOSPaymentStatus) || 'PENDING',
          licenseStatus: (data.licenseStatus as MirrorPOSLicenseStatus) || 'PENDING',
          submittedAt: formatTimestampField(data.submittedAt),
          updatedAt: formatTimestampField(data.updatedAt),
          approvedAt: data.approvedAt ? formatTimestampField(data.approvedAt) : null,
          approvedBy: data.approvedBy ? String(data.approvedBy) : null,
          adminNote: data.adminNote ? String(data.adminNote) : null,
        });
      });
      list.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `${MIRRORPOS_LICENSE_REQUESTS_COLLECTION} (userId=${uid})`);
    }
  );
}

/**
 * Admin-only real-time listener for ALL MirrorPOS license requests.
 */
export function subscribeToAllMirrorPOSRequests(
  onUpdate: (requests: MirrorPOSLicenseRequest[]) => void
): () => void {
  const q = query(collection(db, MIRRORPOS_LICENSE_REQUESTS_COLLECTION));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: MirrorPOSLicenseRequest[] = [];
      snapshot.forEach((snap) => {
        const data = snap.data();
        list.push({
          id: String(data.id || snap.id),
          userId: String(data.userId || ''),
          customerName: String(data.customerName || ''),
          gmail: String(data.gmail || ''),
          senderNumber: String(data.senderNumber || ''),
          transactionId: String(data.transactionId || ''),
          amount: Number(data.amount) || 9999,
          accessType: 'DESKTOP_LICENSE',
          licenseType: 'LIFETIME',
          paymentStatus: (data.paymentStatus as MirrorPOSPaymentStatus) || 'PENDING',
          licenseStatus: (data.licenseStatus as MirrorPOSLicenseStatus) || 'PENDING',
          submittedAt: formatTimestampField(data.submittedAt),
          updatedAt: formatTimestampField(data.updatedAt),
          approvedAt: data.approvedAt ? formatTimestampField(data.approvedAt) : null,
          approvedBy: data.approvedBy ? String(data.approvedBy) : null,
          adminNote: data.adminNote ? String(data.adminNote) : null,
        });
      });
      list.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, MIRRORPOS_LICENSE_REQUESTS_COLLECTION);
    }
  );
}

/**
 * Admin-only real-time listener for Admin Activity Audit Logs.
 */
export function subscribeToAdminActivityLogs(
  onUpdate: (logs: AdminActivityLog[]) => void
): () => void {
  const q = query(collection(db, ADMIN_ACTIVITY_LOGS_COLLECTION));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AdminActivityLog[] = [];
      snapshot.forEach((snap) => {
        const data = snap.data();
        list.push({
          id: String(data.id || snap.id),
          action: String(data.action || ''),
          adminUid: String(data.adminUid || ''),
          adminEmail: String(data.adminEmail || ''),
          targetRequestId: String(data.targetRequestId || ''),
          targetUserId: data.targetUserId ? String(data.targetUserId) : undefined,
          targetEmail: data.targetEmail ? String(data.targetEmail) : undefined,
          transactionId: data.transactionId ? String(data.transactionId) : undefined,
          previousStatus: data.previousStatus ? String(data.previousStatus) : undefined,
          newStatus: String(data.newStatus || ''),
          details: data.details ? String(data.details) : undefined,
          timestamp: formatTimestampField(data.timestamp),
        });
      });
      list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      onUpdate(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, ADMIN_ACTIVITY_LOGS_COLLECTION);
    }
  );
}

/**
 * Admin-only atomic transaction to APPROVE, REJECT, or reset a MirrorPOS manual bKash request to PENDING,
 * synchronize /mirrorpos_user_licenses/{userId}, and write an immutable /admin_activity_logs entry.
 */
export async function updateMirrorPOSLicenseRequestStatus(params: {
  requestId: string;
  action: 'APPROVE' | 'REJECT' | 'PENDING';
  adminNote?: string;
}): Promise<{ paymentStatus: MirrorPOSPaymentStatus; licenseStatus: MirrorPOSLicenseStatus }> {
  const adminUser = auth.currentUser;
  if (!adminUser || !adminUser.email) {
    throw new Error('Verified Admin authentication is required.');
  }

  const requestId = params.requestId.trim();
  const reqRef = doc(db, MIRRORPOS_LICENSE_REQUESTS_COLLECTION, requestId);
  const logId = `LOG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const logRef = doc(db, ADMIN_ACTIVITY_LOGS_COLLECTION, logId);
  const cleanNote = (params.adminNote || '').trim().slice(0, 500) || null;

  const newPaymentStatus: MirrorPOSPaymentStatus =
    params.action === 'APPROVE'
      ? 'APPROVED'
      : params.action === 'REJECT'
      ? 'REJECTED'
      : 'PENDING';
  const newLicenseStatus: MirrorPOSLicenseStatus =
    params.action === 'APPROVE'
      ? 'ACTIVE'
      : params.action === 'REJECT'
      ? 'INACTIVE'
      : 'PENDING';

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) {
        throw new Error('MirrorPOS license request record not found.');
      }
      const reqData = reqSnap.data();
      const targetUserId = String(reqData.userId || '');
      if (!targetUserId) {
        throw new Error('License request is missing target customer userId.');
      }

      const licRef = doc(db, MIRRORPOS_USER_LICENSES_COLLECTION, targetUserId);
      const licSnap = await tx.get(licRef);
      const prevStatus = String(reqData.paymentStatus || 'PENDING');

      tx.update(reqRef, {
        paymentStatus: newPaymentStatus,
        licenseStatus: newLicenseStatus,
        approvedAt: params.action === 'APPROVE' ? serverTimestamp() : null,
        approvedBy: params.action === 'APPROVE' ? adminUser.email : null,
        adminNote: cleanNote,
        updatedAt: serverTimestamp(),
      });

      const hasOtherActiveLicense =
        licSnap.exists() &&
        licSnap.data()?.licenseStatus === 'ACTIVE' &&
        licSnap.data()?.requestId &&
        licSnap.data()?.requestId !== requestId;

      if (params.action === 'APPROVE' || !hasOtherActiveLicense) {
        tx.set(
          licRef,
          {
            uid: targetUserId,
            email: String(reqData.gmail || ''),
            customerName: String(reqData.customerName || 'Customer').slice(0, 120),
            productId: 'software-mirrorpos',
            accessType: 'DESKTOP_LICENSE',
            licenseType: 'LIFETIME',
            licenseStatus: newLicenseStatus,
            requestId,
            transactionId: String(reqData.transactionId || ''),
            amount: Number(reqData.amount) || 9999,
            approvedBy: params.action === 'APPROVE' ? adminUser.email : null,
            approvedAt: params.action === 'APPROVE' ? serverTimestamp() : null,
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
      }

      tx.set(logRef, {
        id: logId,
        action: `MIRRORPOS_LICENSE_${params.action}`,
        adminUid: adminUser.uid,
        adminEmail: adminUser.email,
        targetRequestId: requestId,
        targetUserId,
        targetEmail: String(reqData.gmail || ''),
        transactionId: String(reqData.transactionId || ''),
        previousStatus: prevStatus,
        newStatus: newPaymentStatus,
        details: cleanNote || `Changed MirrorPOS request status from ${prevStatus} to ${newPaymentStatus}`,
        timestamp: serverTimestamp(),
      });
    });

    return {
      paymentStatus: newPaymentStatus,
      licenseStatus: newLicenseStatus,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${MIRRORPOS_LICENSE_REQUESTS_COLLECTION}/${requestId}`);
    throw err;
  }
}

/**
 * Best-effort client tracking for authenticated MirrorPOS Free Email requests.
 */
export async function recordMirrorPOSFreeAccessInFirestore(entry: {
  tokenId: string;
  customerName: string;
  gmail: string;
  tokenExpiresAt: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;
  const docPath = `${MIRRORPOS_FREE_ACCESS_COLLECTION}/${entry.tokenId}`;
  try {
    await setDoc(doc(db, MIRRORPOS_FREE_ACCESS_COLLECTION, entry.tokenId), {
      id: entry.tokenId,
      userId: currentUser.uid,
      customerName: entry.customerName.trim().slice(0, 120) || 'Creator',
      gmail: entry.gmail.trim().toLowerCase().slice(0, 254),
      accessType: 'FREE_EMAIL',
      tokenId: entry.tokenId,
      tokenExpiresAt: entry.tokenExpiresAt.slice(0, 64),
      used: false,
      requestedAt: serverTimestamp(),
      usedAt: null,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

// ==================== MIRROR BOT VAULT WORKSPACE HELPERS ====================

const VALID_KB_CATEGORIES = new Set<MirrorBotKnowledgeCategory>([
  'product',
  'faq',
  'policy',
  'offer',
  'general',
]);
const VALID_KB_SOURCES = new Set<MirrorBotKnowledgeSource>([
  'manual',
  'ai_structured',
  'ai_generated',
  'auto_learned',
  'website_import',
]);

function sanitizeVaultKnowledgeItems(raw: unknown): MirrorBotKnowledgeItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: MirrorBotKnowledgeItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title || '').trim().slice(0, 120);
    const content = String(obj.content || '').trim().slice(0, 500);
    if (!title || !content) continue;
    const rawCat = String(obj.category || 'general').trim().toLowerCase() as MirrorBotKnowledgeCategory;
    const rawSrc = String(obj.source || 'manual').trim().toLowerCase() as MirrorBotKnowledgeSource;
    cleaned.push({
      id:
        String(obj.id || '').trim().slice(0, 64) ||
        `kb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      category: VALID_KB_CATEGORIES.has(rawCat) ? rawCat : 'general',
      content,
      source: VALID_KB_SOURCES.has(rawSrc) ? rawSrc : 'manual',
      createdAt: String(obj.createdAt || new Date().toISOString()).slice(0, 64),
    });
    if (cleaned.length >= 30) break;
  }
  return cleaned;
}

const VALID_VAULT_PERSONALITIES = new Set<MirrorBotPersonalityPreset>([
  'friendly_helpful',
  'professional',
  'sales_expert',
  'casual_conversational',
  'customer_support',
  'custom',
]);
const VALID_VAULT_REPLY_LENGTHS = new Set<MirrorBotReplyLength>(['short', 'balanced', 'detailed']);
const VALID_VAULT_LANGUAGES = new Set<MirrorBotLanguagePreference>([
  'auto_detect',
  'bangla',
  'english',
  'banglish',
  'custom',
]);
const VALID_VAULT_EMOJIS = new Set<MirrorBotEmojiStyle>(['none', 'minimal', 'natural']);
const VALID_VAULT_ADDRESSING = new Set<MirrorBotAddressingStyle>([
  'formal',
  'friendly',
  'casual',
  'custom',
]);

export const DEFAULT_VAULT_AI_PERSONALITY: MirrorBotAiPersonality = {
  personality: 'friendly_helpful',
  customPersonality: '',
  replyLength: 'balanced',
  languagePreference: 'auto_detect',
  customLanguage: '',
  emojiStyle: 'minimal',
  greetingStyle: '',
  customerAddressingStyle: 'friendly',
  customAddressingStyle: '',
  specialInstructions: '',
};

export function sanitizeVaultBusinessIdentity(
  raw: unknown,
  fallback?: Partial<MirrorBotBusinessIdentity>
): MirrorBotBusinessIdentity {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const fb = fallback || {};
  const s = (v: unknown, max: number) =>
    typeof v === 'string' ? v.trim().slice(0, max) : '';
  return {
    businessName: s(obj.businessName ?? fb.businessName, 100),
    businessDescription: s(obj.businessDescription ?? fb.businessDescription, 1000),
    websiteUrl: s(obj.websiteUrl ?? fb.websiteUrl, 300),
    businessCategory: s(obj.businessCategory ?? fb.businessCategory, 100),
    contactInformation: s(obj.contactInformation ?? fb.contactInformation, 300),
    ownerName: s(obj.ownerName ?? fb.ownerName, 100),
    shopAddress: s(obj.shopAddress ?? fb.shopAddress, 300),
    businessPhone: s(obj.businessPhone ?? fb.businessPhone, 60),
    businessEmail: s(obj.businessEmail ?? fb.businessEmail, 160),
    openingHours: s(obj.openingHours ?? fb.openingHours, 200),
    botName: s(obj.botName ?? fb.botName, 50),
    botDescription: s(obj.botDescription ?? fb.botDescription, 400),
  };
}

export function sanitizeVaultAiPersonality(
  raw: unknown,
  fallback?: Partial<MirrorBotAiPersonality>
): MirrorBotAiPersonality {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const fb = fallback || {};
  const s = (v: unknown, max: number) =>
    typeof v === 'string' ? v.trim().slice(0, max) : '';
  const p = s(obj.personality ?? fb.personality ?? 'friendly_helpful', 40).toLowerCase() as MirrorBotPersonalityPreset;
  const len = s(obj.replyLength ?? fb.replyLength ?? 'balanced', 20).toLowerCase() as MirrorBotReplyLength;
  const lang = s(obj.languagePreference ?? fb.languagePreference ?? 'auto_detect', 30).toLowerCase() as MirrorBotLanguagePreference;
  const emoji = s(obj.emojiStyle ?? fb.emojiStyle ?? 'minimal', 20).toLowerCase() as MirrorBotEmojiStyle;
  const addr = s(obj.customerAddressingStyle ?? fb.customerAddressingStyle ?? 'friendly', 20).toLowerCase() as MirrorBotAddressingStyle;

  return {
    personality: VALID_VAULT_PERSONALITIES.has(p) ? p : 'friendly_helpful',
    customPersonality: s(obj.customPersonality ?? fb.customPersonality, 600),
    replyLength: VALID_VAULT_REPLY_LENGTHS.has(len) ? len : 'balanced',
    languagePreference: VALID_VAULT_LANGUAGES.has(lang) ? lang : 'auto_detect',
    customLanguage: s(obj.customLanguage ?? fb.customLanguage, 100),
    emojiStyle: VALID_VAULT_EMOJIS.has(emoji) ? emoji : 'minimal',
    greetingStyle: s(obj.greetingStyle ?? fb.greetingStyle, 300),
    customerAddressingStyle: VALID_VAULT_ADDRESSING.has(addr) ? addr : 'friendly',
    customAddressingStyle: s(obj.customAddressingStyle ?? fb.customAddressingStyle, 150),
    specialInstructions: s(obj.specialInstructions ?? fb.specialInstructions, 1200),
  };
}

function mapMirrorBotWorkspaceDoc(uid: string, raw: Record<string, any>): MirrorBotVaultWorkspace {
  const topBusinessName = String(raw.businessName || 'My Business').slice(0, 100);
  const topBotName = String(raw.botName || 'AI Assistant').slice(0, 50);
  const topWebsiteUrl = typeof raw.websiteUrl === 'string' ? raw.websiteUrl.slice(0, 300) : '';
  const businessIdentity = sanitizeVaultBusinessIdentity(raw.businessIdentity, {
    businessName: topBusinessName,
    websiteUrl: topWebsiteUrl,
    contactInformation: String(raw.whatsappDisplayPhone || '').slice(0, 60),
    botName: topBotName,
  });
  const aiPersonality = sanitizeVaultAiPersonality(raw.aiPersonality);

  return {
    uid: String(raw.uid || uid),
    activatedInVault: Boolean(raw.activatedInVault),
    businessName: businessIdentity.businessName || topBusinessName,
    botName: businessIdentity.botName || topBotName,
    workPoints: Array.isArray(raw.workPoints)
      ? raw.workPoints.map((p: unknown) => String(p || '').trim()).filter(Boolean).slice(0, 15)
      : [],
    autoReplyEnabled: raw.autoReplyEnabled !== false,
    facebookPageConnected: Boolean(raw.facebookPageConnected),
    facebookPageId: String(raw.facebookPageId || '').slice(0, 64),
    facebookPageName: String(raw.facebookPageName || '').slice(0, 120),
    messengerConnected: Boolean(raw.messengerConnected),
    whatsappConnected: Boolean(raw.whatsappConnected),
    whatsappPhoneId: String(raw.whatsappPhoneId || '').slice(0, 64),
    whatsappDisplayPhone: String(raw.whatsappDisplayPhone || '').slice(0, 60),
    knowledgeText: typeof raw.knowledgeText === 'string' ? raw.knowledgeText.slice(0, 8000) : '',
    knowledgeItems: sanitizeVaultKnowledgeItems(raw.knowledgeItems),
    autoLearnKnowledge: raw.autoLearnKnowledge !== false,
    websiteUrl: topWebsiteUrl || businessIdentity.websiteUrl,
    websiteKnowledgeText:
      typeof raw.websiteKnowledgeText === 'string' ? raw.websiteKnowledgeText.slice(0, 10000) : '',
    websiteImportedAt:
      typeof raw.websiteImportedAt === 'string' ? raw.websiteImportedAt.slice(0, 64) : '',
    websitePagesCrawled:
      typeof raw.websitePagesCrawled === 'number' && Number.isFinite(raw.websitePagesCrawled)
        ? Math.max(0, Math.min(20, Math.round(raw.websitePagesCrawled)))
        : 0,
    businessIdentity,
    aiPersonality,
    createdAt: formatTimestampField(raw.createdAt),
    updatedAt: formatTimestampField(raw.updatedAt),
  };
}

function assertAuthenticatedWorkspaceOwner(uid: string, actionLabel: string): string {
  const targetUid = String(uid || '').trim();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error(`Please sign in with your Gmail account before trying to ${actionLabel}.`);
  }
  if (!targetUid || currentUser.uid !== targetUid) {
    throw new Error(
      `Workspace ownership mismatch while attempting to ${actionLabel}. Please reload and sign in with the owning account.`
    );
  }
  return currentUser.uid;
}

function buildMirrorBotWorkspaceSelfHealPatch(
  existingData: Record<string, any> | undefined,
  fallback?: { businessName?: string; botName?: string }
): Record<string, any> {
  const data = existingData || {};
  const heal: Record<string, any> = {};

  if (typeof data.activatedInVault !== 'boolean') {
    heal.activatedInVault = true;
  }
  if (typeof data.autoReplyEnabled !== 'boolean') {
    heal.autoReplyEnabled = true;
  }
  if (typeof data.businessName !== 'string' || !data.businessName.trim()) {
    heal.businessName =
      String(fallback?.businessName || data.businessIdentity?.businessName || 'My Business')
        .trim()
        .slice(0, 100) || 'My Business';
  }
  if (typeof data.botName !== 'string' || !data.botName.trim()) {
    heal.botName =
      String(fallback?.botName || data.businessIdentity?.botName || 'AI Assistant')
        .trim()
        .slice(0, 50) || 'AI Assistant';
  }
  if (!Array.isArray(data.workPoints)) {
    heal.workPoints = [];
  }
  const hasTimestampCreatedAt =
    data.createdAt instanceof Timestamp ||
    (data.createdAt &&
      typeof data.createdAt === 'object' &&
      typeof (data.createdAt as any).toDate === 'function');
  if (!hasTimestampCreatedAt) {
    heal.createdAt = serverTimestamp();
  }
  if (data.businessIdentity && typeof data.businessIdentity === 'object') {
    heal.businessIdentity = sanitizeVaultBusinessIdentity(data.businessIdentity, {
      businessName: heal.businessName || data.businessName || 'My Business',
      botName: heal.botName || data.botName || 'AI Assistant',
    });
  }
  if (data.aiPersonality && typeof data.aiPersonality === 'object') {
    heal.aiPersonality = sanitizeVaultAiPersonality(data.aiPersonality);
  }
  return heal;
}

export function subscribeToUserMirrorBotWorkspace(
  uid: string,
  onUpdate: (workspace: MirrorBotVaultWorkspace | null) => void,
  onError?: (info: FirestoreErrorInfo) => void
): () => void {
  const currentUid = auth.currentUser?.uid;
  if (!uid || !currentUid || currentUid !== uid) {
    onUpdate(null);
    return () => {};
  }
  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${uid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapMirrorBotWorkspaceDoc(uid, snap.data() as Record<string, any>));
    },
    (err) => {
      const info = handleFirestoreError(err, OperationType.GET, docPath, uid);
      if (onError) onError(info);
      onUpdate(null);
    }
  );
}

/**
 * Adds Mirror Bot to the authenticated customer's personal Vault if not already added.
 */
export async function activateMirrorBotInVault(
  uid: string,
  defaultBusinessName?: string | null
): Promise<MirrorBotVaultWorkspace | null> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return null;
  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${uid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, any>;
      const healPatch = buildMirrorBotWorkspaceSelfHealPatch(data, {
        businessName: defaultBusinessName || undefined,
      });
      if (!data.activatedInVault || Object.keys(healPatch).length > 0) {
        await updateDoc(ref, {
          ...healPatch,
          activatedInVault: true,
          updatedAt: serverTimestamp(),
        });
      }
      return mapMirrorBotWorkspaceDoc(uid, { ...data, ...healPatch, activatedInVault: true });
    }

    const cleanBiz =
      (defaultBusinessName || '').trim().slice(0, 100) || 'My Business';

    await setDoc(ref, {
      uid,
      activatedInVault: true,
      businessName: cleanBiz,
      botName: 'Mirror Bot',
      workPoints: [],
      autoReplyEnabled: true,
      facebookPageConnected: false,
      facebookPageId: '',
      facebookPageName: '',
      messengerConnected: false,
      whatsappConnected: false,
      whatsappPhoneId: '',
      whatsappDisplayPhone: '',
      knowledgeText: '',
      knowledgeItems: [],
      autoLearnKnowledge: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const createdSnap = await getDoc(ref);
    if (createdSnap.exists()) {
      return mapMirrorBotWorkspaceDoc(uid, createdSnap.data() as Record<string, any>);
    }
    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath, uid);
    return null;
  }
}

/**
 * Updates the customer's Mirror Bot business info from inside the Customer Vault.
 */
export async function saveMirrorBotWorkspaceToVault(
  uid: string,
  updates: {
    businessName: string;
    botName: string;
    workPoints: string[];
    autoReplyEnabled?: boolean;
    businessIdentity?: Partial<MirrorBotBusinessIdentity>;
    aiPersonality?: Partial<MirrorBotAiPersonality>;
  }
): Promise<void> {
  const verifiedUid = assertAuthenticatedWorkspaceOwner(uid, 'update your Mirror Bot settings');
  const cleanBusinessName = updates.businessName.trim().slice(0, 100);
  if (!cleanBusinessName) {
    throw new Error('Please enter your business name.');
  }
  const cleanBotName = updates.botName.trim().slice(0, 50) || 'AI Assistant';
  const cleanPoints = updates.workPoints
    .map((pt) => String(pt || '').trim().slice(0, 140))
    .filter(Boolean)
    .slice(0, 15);

  const sanitizedIdentity = updates.businessIdentity
    ? sanitizeVaultBusinessIdentity({
        ...updates.businessIdentity,
        businessName: cleanBusinessName,
        botName: cleanBotName,
      })
    : undefined;
  const sanitizedPersonality = updates.aiPersonality
    ? sanitizeVaultAiPersonality(updates.aiPersonality)
    : undefined;

  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${verifiedUid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, verifiedUid);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: verifiedUid,
        activatedInVault: true,
        businessName: cleanBusinessName,
        botName: cleanBotName,
        workPoints: cleanPoints,
        autoReplyEnabled: updates.autoReplyEnabled !== false,
        facebookPageConnected: false,
        facebookPageId: '',
        facebookPageName: '',
        messengerConnected: false,
        whatsappConnected: false,
        whatsappPhoneId: '',
        whatsappDisplayPhone: '',
        knowledgeText: '',
        knowledgeItems: [],
        autoLearnKnowledge: true,
        businessIdentity:
          sanitizedIdentity ||
          sanitizeVaultBusinessIdentity({
            businessName: cleanBusinessName,
            botName: cleanBotName,
          }),
        aiPersonality: sanitizedPersonality || { ...DEFAULT_VAULT_AI_PERSONALITY },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existingData = snap.data() as Record<string, any>;
    const healPatch = buildMirrorBotWorkspaceSelfHealPatch(existingData, {
      businessName: cleanBusinessName,
      botName: cleanBotName,
    });
    const patch: Record<string, any> = {
      ...healPatch,
      activatedInVault: true,
      businessName: cleanBusinessName,
      botName: cleanBotName,
      workPoints: cleanPoints,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.autoReplyEnabled === 'boolean') {
      patch.autoReplyEnabled = updates.autoReplyEnabled;
    }
    if (sanitizedIdentity) {
      patch.businessIdentity = sanitizedIdentity;
      if (sanitizedIdentity.websiteUrl) {
        patch.websiteUrl = sanitizedIdentity.websiteUrl;
      }
    }
    if (sanitizedPersonality) {
      patch.aiPersonality = sanitizedPersonality;
    }
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath, verifiedUid);
    throw err;
  }
}

export async function saveMirrorBotAiPersonalityToVault(
  uid: string,
  aiPersonality: MirrorBotAiPersonality
): Promise<void> {
  const verifiedUid = assertAuthenticatedWorkspaceOwner(uid, 'update AI personality settings');
  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${verifiedUid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, verifiedUid);
  try {
    let snap = await getDoc(ref);
    if (!snap.exists()) {
      await activateMirrorBotInVault(verifiedUid);
      snap = await getDoc(ref);
    }
    const healPatch = buildMirrorBotWorkspaceSelfHealPatch(
      snap.exists() ? (snap.data() as Record<string, any>) : undefined
    );
    await updateDoc(ref, {
      ...healPatch,
      aiPersonality: sanitizeVaultAiPersonality(aiPersonality),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath, verifiedUid);
    throw err;
  }
}

/**
 * Syncs non-secret channel connection status (Page name/ID, WhatsApp phone/ID, Auto-Reply toggle)
 * into the customer's Firestore Vault workspace. Never writes OAuth tokens to Firestore.
 */
export async function syncMirrorBotChannelStatusToVault(
  uid: string,
  status: {
    autoReplyEnabled?: boolean;
    facebookPageConnected?: boolean;
    facebookPageId?: string;
    facebookPageName?: string;
    messengerConnected?: boolean;
    whatsappConnected?: boolean;
    whatsappPhoneId?: string;
    whatsappDisplayPhone?: string;
  }
): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${uid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, uid);
  try {
    let snap = await getDoc(ref);
    if (!snap.exists()) {
      await activateMirrorBotInVault(uid);
      snap = await getDoc(ref);
    }
    const healPatch = buildMirrorBotWorkspaceSelfHealPatch(
      snap.exists() ? (snap.data() as Record<string, any>) : undefined
    );
    const patch: Record<string, any> = {
      ...healPatch,
      updatedAt: serverTimestamp(),
    };
    if (typeof status.autoReplyEnabled === 'boolean') {
      patch.autoReplyEnabled = status.autoReplyEnabled;
    }
    if (typeof status.facebookPageConnected === 'boolean') {
      patch.facebookPageConnected = status.facebookPageConnected;
    }
    if (typeof status.facebookPageId === 'string') {
      patch.facebookPageId = status.facebookPageId.slice(0, 64);
    }
    if (typeof status.facebookPageName === 'string') {
      patch.facebookPageName = status.facebookPageName.slice(0, 120);
    }
    if (typeof status.messengerConnected === 'boolean') {
      patch.messengerConnected = status.messengerConnected;
    }
    if (typeof status.whatsappConnected === 'boolean') {
      patch.whatsappConnected = status.whatsappConnected;
    }
    if (typeof status.whatsappPhoneId === 'string') {
      patch.whatsappPhoneId = status.whatsappPhoneId.slice(0, 64);
    }
    if (typeof status.whatsappDisplayPhone === 'string') {
      patch.whatsappDisplayPhone = status.whatsappDisplayPhone.slice(0, 60);
    }
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, docPath, uid);
  }
}

/**
 * Persists the customer's integrated Mirror Bot business data & structured knowledge cards
 * into their isolated Firestore Vault workspace so it survives reloads and syncs live.
 */
export async function saveMirrorBotKnowledgeToVault(
  uid: string,
  updates: {
    knowledgeText?: string;
    knowledgeItems?: MirrorBotKnowledgeItem[];
    autoLearnKnowledge?: boolean;
    websiteUrl?: string;
    websiteKnowledgeText?: string;
    websiteImportedAt?: string;
    websitePagesCrawled?: number;
  }
): Promise<void> {
  const verifiedUid = assertAuthenticatedWorkspaceOwner(uid, 'save Mirror Bot Business Knowledge');
  const docPath = `${MIRRORBOT_WORKSPACES_COLLECTION}/${verifiedUid}`;
  const ref = doc(db, MIRRORBOT_WORKSPACES_COLLECTION, verifiedUid);
  let opType: OperationType = OperationType.UPDATE;
  try {
    const snap = await getDoc(ref);
    const sanitizedItems = Array.isArray(updates.knowledgeItems)
      ? sanitizeVaultKnowledgeItems(updates.knowledgeItems)
      : undefined;

    if (!snap.exists()) {
      opType = OperationType.CREATE;
      await setDoc(ref, {
        uid: verifiedUid,
        activatedInVault: true,
        businessName: 'My Business',
        botName: 'Mirror Bot',
        workPoints: [],
        autoReplyEnabled: true,
        facebookPageConnected: false,
        facebookPageId: '',
        facebookPageName: '',
        messengerConnected: false,
        whatsappConnected: false,
        whatsappPhoneId: '',
        whatsappDisplayPhone: '',
        knowledgeText:
          typeof updates.knowledgeText === 'string' ? updates.knowledgeText.slice(0, 8000) : '',
        knowledgeItems: sanitizedItems || [],
        autoLearnKnowledge:
          typeof updates.autoLearnKnowledge === 'boolean' ? updates.autoLearnKnowledge : true,
        ...(typeof updates.websiteUrl === 'string'
          ? { websiteUrl: updates.websiteUrl.trim().slice(0, 300) }
          : {}),
        ...(typeof updates.websiteKnowledgeText === 'string'
          ? { websiteKnowledgeText: updates.websiteKnowledgeText.slice(0, 10000) }
          : {}),
        ...(typeof updates.websiteImportedAt === 'string'
          ? { websiteImportedAt: updates.websiteImportedAt.slice(0, 64) }
          : {}),
        ...(typeof updates.websitePagesCrawled === 'number' &&
        Number.isFinite(updates.websitePagesCrawled)
          ? { websitePagesCrawled: Math.max(0, Math.min(20, Math.round(updates.websitePagesCrawled))) }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const existingData = snap.data() as Record<string, any>;
    const healPatch = buildMirrorBotWorkspaceSelfHealPatch(existingData);
    const patch: Record<string, any> = {
      ...healPatch,
      updatedAt: serverTimestamp(),
    };
    if (typeof updates.knowledgeText === 'string') {
      patch.knowledgeText = updates.knowledgeText.slice(0, 8000);
    }
    if (sanitizedItems !== undefined) {
      patch.knowledgeItems = sanitizedItems;
    }
    if (typeof updates.autoLearnKnowledge === 'boolean') {
      patch.autoLearnKnowledge = updates.autoLearnKnowledge;
    }
    if (typeof updates.websiteUrl === 'string') {
      patch.websiteUrl = updates.websiteUrl.trim().slice(0, 300);
    }
    if (typeof updates.websiteKnowledgeText === 'string') {
      patch.websiteKnowledgeText = updates.websiteKnowledgeText.slice(0, 10000);
    }
    if (typeof updates.websiteImportedAt === 'string') {
      patch.websiteImportedAt = updates.websiteImportedAt.slice(0, 64);
    }
    if (
      typeof updates.websitePagesCrawled === 'number' &&
      Number.isFinite(updates.websitePagesCrawled)
    ) {
      patch.websitePagesCrawled = Math.max(0, Math.min(20, Math.round(updates.websitePagesCrawled)));
    }
    await updateDoc(ref, patch);
  } catch (err) {
    handleFirestoreError(err, opType, docPath, verifiedUid);
    throw err;
  }
}



import fs from 'node:fs';
import path from 'node:path';
import { initializeApp, cert, getApps, getApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

function loadClientConfigFallback(): { projectId: string; firestoreDatabaseId: string } {
  const defaults = {
    projectId: 'gen-lang-client-0913481345',
    firestoreDatabaseId: 'ai-studio-mirrorbookreflec-fe0670c8-e16c-43f8-9a82-2943f7012d01',
  };
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      return {
        projectId: parsed.projectId || defaults.projectId,
        firestoreDatabaseId: parsed.firestoreDatabaseId || defaults.firestoreDatabaseId,
      };
    }
  } catch {
    // ignore file read fallback errors in restricted serverless bundles
  }
  return defaults;
}

const firebaseClientConfig = loadClientConfigFallback();

export interface AdminTransactionContext {
  get(collectionPath: string, docId: string): Promise<Record<string, any> | null>;
  set(collectionPath: string, docId: string, data: Record<string, any>, options?: { merge?: boolean }): void;
  update(collectionPath: string, docId: string, data: Record<string, any>): void;
  delete(collectionPath: string, docId: string): void;
}

export interface AdminStore {
  getDoc(collectionPath: string, docId: string): Promise<Record<string, any> | null>;
  setDoc(
    collectionPath: string,
    docId: string,
    data: Record<string, any>,
    options?: { merge?: boolean }
  ): Promise<void>;
  deleteDoc(collectionPath: string, docId: string): Promise<void>;
  listDocs(collectionPath: string, limitCount?: number): Promise<Record<string, any>[]>;
  queryDocs(
    collectionPath: string,
    field: string,
    value: any,
    limitCount?: number
  ): Promise<Record<string, any>[]>;
  runTransaction<T>(fn: (tx: AdminTransactionContext) => Promise<T>): Promise<T>;
}

let cachedAdminApp: App | null = null;
let cachedAdminDb: Firestore | null = null;
let testAdminStoreOverride: AdminStore | null = null;
let testFirebaseUnavailable = false;

export function setAdminStoreOverride(store: AdminStore | null): void {
  testAdminStoreOverride = store;
}

export function setFirebaseAdminUnavailableForTest(unavailable: boolean): void {
  testFirebaseUnavailable = unavailable;
}

function parseServiceAccountCandidate(candidate: string): Record<string, any> | null {
  const normalized = candidate.replace(/^\uFEFF/, '').trim();
  if (!normalized) return null;
  try {
    const parsed = JSON.parse(normalized);
    if (parsed && typeof parsed === 'object' && parsed.private_key && parsed.client_email) {
      if (typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed;
    }
  } catch {
    // Try another supported representation below.
  }
  return null;
}

function resolveServiceAccount(): Record<string, any> | null {
  const rawKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (rawKey) {
    const candidates: string[] = [rawKey];
    let current = rawKey.replace(/^["']|["']$/g, '').replace(/\s+/g, '');
    // Support JSON pasted directly, Base64 JSON, and Base64 values that were
    // accidentally encoded more than once by an environment-variable workflow.
    for (let depth = 0; depth < 3; depth += 1) {
      if (!/^[A-Za-z0-9+/_=-]+$/.test(current) || current.length < 32) break;
      try {
        const decoded = Buffer.from(current.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        if (!decoded || decoded === current) break;
        candidates.push(decoded);
        const parsed = parseServiceAccountCandidate(decoded);
        if (parsed) return parsed;
        current = decoded.trim().replace(/^["']|["']$/g, '').replace(/\s+/g, '');
      } catch {
        break;
      }
    }
    for (const candidate of candidates) {
      const parsed = parseServiceAccountCandidate(candidate);
      if (parsed) return parsed;
    }
    console.error('[firebaseAdmin] FIREBASE_SERVICE_ACCOUNT_KEY is set but is not valid service-account JSON (raw or Base64).');
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || firebaseClientConfig.projectId;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey,
    };
  }

  return null;
}
export function isFirebaseAdminConfigured(): boolean {
  if (testFirebaseUnavailable) return false;
  if (testAdminStoreOverride) return true;
  return resolveServiceAccount() !== null;
}

export function getAdminFirestore(): Firestore {
  if (testFirebaseUnavailable) {
    throw new Error('Firebase Firestore persistence is temporarily unavailable.');
  }
  if (cachedAdminDb) return cachedAdminDb;

  const serviceAccount = resolveServiceAccount();
  if (!serviceAccount) {
    throw new Error(
      'Firebase Admin SDK credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.'
    );
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    serviceAccount.project_id ||
    firebaseClientConfig.projectId;
  const databaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    firebaseClientConfig.firestoreDatabaseId ||
    '(default)';

  if (!cachedAdminApp) {
    if (getApps().length > 0) {
      cachedAdminApp = getApp();
    } else {
      cachedAdminApp = initializeApp({
        credential: cert(serviceAccount as any),
        projectId,
      });
    }
  }

  cachedAdminDb =
    databaseId === '(default)'
      ? getFirestore(cachedAdminApp)
      : getFirestore(cachedAdminApp, databaseId);
  return cachedAdminDb;
}

export function createFirebaseAdminStore(dbInstance?: Firestore): AdminStore {
  if (testFirebaseUnavailable) {
    throw new Error('Firebase Firestore persistence is temporarily unavailable.');
  }
  if (!dbInstance && testAdminStoreOverride) {
    return testAdminStoreOverride;
  }

  const db = dbInstance || getAdminFirestore();

  return {
    async getDoc(collectionPath: string, docId: string) {
      const snap = await db.collection(collectionPath).doc(docId).get();
      return snap.exists ? (snap.data() as Record<string, any>) : null;
    },
    async setDoc(
      collectionPath: string,
      docId: string,
      data: Record<string, any>,
      options: { merge?: boolean } = { merge: true }
    ) {
      await db.collection(collectionPath).doc(docId).set(data, { merge: options.merge !== false });
    },
    async deleteDoc(collectionPath: string, docId: string) {
      await db.collection(collectionPath).doc(docId).delete();
    },
    async listDocs(collectionPath: string, limitCount = 100) {
      const snap = await db.collection(collectionPath).limit(limitCount).get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }));
    },
    async queryDocs(collectionPath: string, field: string, value: any, limitCount = 100) {
      const snap = await db
        .collection(collectionPath)
        .where(field, '==', value)
        .limit(limitCount)
        .get();
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, any>) }));
    },
    async runTransaction<T>(fn: (tx: AdminTransactionContext) => Promise<T>): Promise<T> {
      return db.runTransaction(async (firestoreTx) => {
        const txCtx: AdminTransactionContext = {
          async get(collectionPath: string, docId: string) {
            const ref = db.collection(collectionPath).doc(docId);
            const snap = await firestoreTx.get(ref);
            return snap.exists ? (snap.data() as Record<string, any>) : null;
          },
          set(
            collectionPath: string,
            docId: string,
            data: Record<string, any>,
            options: { merge?: boolean } = { merge: true }
          ) {
            const ref = db.collection(collectionPath).doc(docId);
            firestoreTx.set(ref, data, { merge: options.merge !== false });
          },
          update(collectionPath: string, docId: string, data: Record<string, any>) {
            const ref = db.collection(collectionPath).doc(docId);
            firestoreTx.set(ref, data, { merge: true });
          },
          delete(collectionPath: string, docId: string) {
            const ref = db.collection(collectionPath).doc(docId);
            firestoreTx.delete(ref);
          },
        };
        return fn(txCtx);
      });
    },
  };
}

/**
 * Transactional in-memory AdminStore for deterministic automated testing
 * (mirrors Firestore snapshot isolation + atomic commit/rollback semantics).
 */
export function createInMemoryAdminStore(
  initialData: Record<string, Record<string, Record<string, any>>> = {}
): AdminStore & { dump: () => Record<string, Record<string, Record<string, any>>> } {
  const store = new Map<string, Record<string, any>>();

  for (const [colPath, docs] of Object.entries(initialData)) {
    for (const [docId, docData] of Object.entries(docs)) {
      store.set(`${colPath}/${docId}`, structuredClone(docData));
    }
  }

  let txMutex: Promise<void> = Promise.resolve();

  return {
    async getDoc(collectionPath: string, docId: string) {
      const val = store.get(`${collectionPath}/${docId}`);
      return val ? structuredClone(val) : null;
    },
    async setDoc(
      collectionPath: string,
      docId: string,
      data: Record<string, any>,
      options: { merge?: boolean } = { merge: true }
    ) {
      const key = `${collectionPath}/${docId}`;
      const existing = options.merge === false ? {} : store.get(key) || {};
      store.set(key, structuredClone({ ...existing, ...data }));
    },
    async deleteDoc(collectionPath: string, docId: string) {
      store.delete(`${collectionPath}/${docId}`);
    },
    async listDocs(collectionPath: string, limitCount = 100) {
      const prefix = `${collectionPath}/`;
      const results: Record<string, any>[] = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          results.push({ id: k.slice(prefix.length), ...structuredClone(v) });
          if (results.length >= limitCount) break;
        }
      }
      return results;
    },
    async queryDocs(collectionPath: string, field: string, value: any, limitCount = 100) {
      const prefix = `${collectionPath}/`;
      const results: Record<string, any>[] = [];
      for (const [k, v] of store.entries()) {
        if (k.startsWith(prefix) && !k.slice(prefix.length).includes('/')) {
          if (v && v[field] === value) {
            results.push({ id: k.slice(prefix.length), ...structuredClone(v) });
            if (results.length >= limitCount) break;
          }
        }
      }
      return results;
    },
    async runTransaction<T>(fn: (tx: AdminTransactionContext) => Promise<T>): Promise<T> {
      let release!: () => void;
      const prev = txMutex;
      txMutex = new Promise<void>((resolve) => {
        release = resolve;
      });
      await prev;

      try {
        const pendingOps: Array<
          | { op: 'set'; key: string; data: Record<string, any> }
          | { op: 'delete'; key: string }
        > = [];
        const txCtx: AdminTransactionContext = {
          async get(collectionPath: string, docId: string) {
            const key = `${collectionPath}/${docId}`;
            const val = store.get(key);
            return val ? structuredClone(val) : null;
          },
          set(
            collectionPath: string,
            docId: string,
            data: Record<string, any>,
            options: { merge?: boolean } = { merge: true }
          ) {
            const key = `${collectionPath}/${docId}`;
            const existing = options.merge === false ? {} : store.get(key) || {};
            pendingOps.push({ op: 'set', key, data: structuredClone({ ...existing, ...data }) });
          },
          update(collectionPath: string, docId: string, data: Record<string, any>) {
            const key = `${collectionPath}/${docId}`;
            const existing = store.get(key) || {};
            pendingOps.push({ op: 'set', key, data: structuredClone({ ...existing, ...data }) });
          },
          delete(collectionPath: string, docId: string) {
            const key = `${collectionPath}/${docId}`;
            pendingOps.push({ op: 'delete', key });
          },
        };

        const result = await fn(txCtx);
        for (const item of pendingOps) {
          if (item.op === 'delete') {
            store.delete(item.key);
          } else {
            store.set(item.key, item.data);
          }
        }
        return result;
      } finally {
        release();
      }
    },
    dump() {
      const out: Record<string, Record<string, Record<string, any>>> = {};
      for (const [key, val] of store.entries()) {
        const lastSlash = key.lastIndexOf('/');
        const col = key.slice(0, lastSlash);
        const id = key.slice(lastSlash + 1);
        if (!out[col]) out[col] = {};
        out[col][id] = structuredClone(val);
      }
      return out;
    },
  };
}

export function generateServerLicenseKey(title: string, email?: string | null, seed?: string): string {
  const cleanProd = (title || 'ASSET').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'ASSET';
  const emailPrefix =
    ((email || 'USER').split('@')[0] || 'USER').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase() || 'USER';
  const suffix = (seed || '0000').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'ACTIVE';
  return `MB-${cleanProd}-${emailPrefix}-${suffix}`;
}

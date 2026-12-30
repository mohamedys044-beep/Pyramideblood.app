import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, FacebookAuthProvider, OAuthProvider, type Auth } from 'firebase/auth';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  Timestamp,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export type DeviceAccountSlot = 1 | 2;

const slot1App = initializeApp(firebaseConfig);
const slot2App = initializeApp(firebaseConfig, 'pyramide-slot-2');

function initPersistentDb(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          localCache: memoryLocalCache(),
        },
        firebaseConfig.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
}

function initSecondaryDb(app: FirebaseApp): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const slot1Db: Firestore = initPersistentDb(slot1App);
export const slot2Db: Firestore = initSecondaryDb(slot2App);

export const slot1Auth: Auth = getAuth(slot1App);
export const slot2Auth: Auth = getAuth(slot2App);

export const storage: FirebaseStorage = getStorage(slot1App);
export const slot2Storage: FirebaseStorage = getStorage(slot2App);

export let activeDeviceSlot: DeviceAccountSlot = 1;
export let db: Firestore = slot1Db;
export let auth: Auth = slot1Auth;

export function getSlotAuth(slot: DeviceAccountSlot): Auth {
  return slot === 2 ? slot2Auth : slot1Auth;
}

export function getSlotDb(slot: DeviceAccountSlot): Firestore {
  return slot === 2 ? slot2Db : slot1Db;
}

export function getSlotStorage(slot: DeviceAccountSlot): FirebaseStorage {
  return slot === 2 ? slot2Storage : storage;
}

export function setActiveDeviceSlot(slot: DeviceAccountSlot): void {
  const safeSlot: DeviceAccountSlot = slot === 2 ? 2 : 1;
  activeDeviceSlot = safeSlot;
  db = safeSlot === 2 ? slot2Db : slot1Db;
  auth = safeSlot === 2 ? slot2Auth : slot1Auth;
  try {
    localStorage.setItem('pyramide_active_slot', String(safeSlot));
  } catch {
    // ignore storage errors
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const facebookProvider = new FacebookAuthProvider();
facebookProvider.addScope('email');
facebookProvider.addScope('public_profile');

export const appleProvider = new OAuthProvider('apple.com');
appleProvider.addScope('email');
appleProvider.addScope('name');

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
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('the client is offline') ||
        error.message.includes('Could not reach') ||
        error.message.includes('unavailable'))
    ) {
      console.warn('Firebase client is currently offline or retrying connection.');
      return false;
    }
    return true;
  }
}

export function toDateMs(value: unknown): number {
  if (!value) return 0;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    return Number((value as { seconds: number }).seconds) * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

export function formatShortDate(value: unknown): string {
  const ms = toDateMs(value);
  if (!ms) return '—';
  return new Date(ms).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

if (typeof window !== 'undefined' && navigator.onLine) {
  window.setTimeout(() => {
    void testConnection();
  }, 500);
}

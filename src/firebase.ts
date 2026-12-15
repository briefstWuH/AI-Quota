import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, signInWithPopup, signOut } from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { debugLog } from './utils/debugLog';

debugLog.installRuntimeHooks();

export type FirestoreConnectionStatus = 'checking' | 'connected' | 'offline';

export const firebaseRuntimeConfig = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  transport: 'experimentalForceLongPolling (memoryLocalCache)',
} as const;

const app = initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    const instance = initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId,
    );
    debugLog.log('info', 'firestore', 'Firestore initialisiert (Long-Polling aktiv)', {
      projectId: firebaseConfig.projectId,
      firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      transport: 'experimentalForceLongPolling',
      cache: 'memoryLocalCache',
    });
    return instance;
  } catch (err) {
    debugLog.log('warn', 'firestore', 'Fallback auf bestehende Firestore-Instanz', {
      reason: err instanceof Error ? err.message : String(err),
    });
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let currentConnectionStatus: FirestoreConnectionStatus = 'checking';
const connectionListeners = new Set<(status: FirestoreConnectionStatus) => void>();

function setConnectionStatus(status: FirestoreConnectionStatus) {
  currentConnectionStatus = status;
  for (const listener of connectionListeners) {
    listener(status);
  }
}

export function getConnectionStatus(): FirestoreConnectionStatus {
  return currentConnectionStatus;
}

export function subscribeConnectionStatus(
  listener: (status: FirestoreConnectionStatus) => void,
): () => void {
  connectionListeners.add(listener);
  listener(currentConnectionStatus);
  return () => {
    connectionListeners.delete(listener);
  };
}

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
  path: string | null,
): never {
  const errCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : undefined;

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

  if (
    errInfo.error.includes('offline') ||
    errInfo.error.includes('unavailable') ||
    errCode === 'unavailable'
  ) {
    setConnectionStatus('offline');
  }

  debugLog.log(
    'error',
    'firestore',
    `Firestore ${operationType.toUpperCase()} fehlgeschlagen (${path ?? 'unbekannt'})`,
    {
      code: errCode ?? 'unknown',
      ...errInfo,
    },
  );
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  debugLog.log('info', 'auth', 'Google-Anmeldung gestartet (signInWithPopup)', {
    authDomain: firebaseConfig.authDomain,
  });
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    debugLog.log('info', 'auth', 'Google-Anmeldung erfolgreich', {
      uid: cred.user.uid,
      emailVerified: cred.user.emailVerified,
      providerId: cred.providerId,
    });
    return cred;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : 'unknown';
    debugLog.log('error', 'auth', `Google-Anmeldung fehlgeschlagen (${code})`, {
      code,
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

export async function signOutUser() {
  debugLog.log('info', 'auth', 'Abmeldung gestartet', {
    uid: auth.currentUser?.uid ?? null,
  });
  await signOut(auth);
  debugLog.log('info', 'auth', 'Benutzer erfolgreich abgemeldet');
}

export async function testConnection(source: 'startup' | 'manual' = 'startup'): Promise<FirestoreConnectionStatus> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setConnectionStatus('offline');
    debugLog.log('warn', 'network', 'Verbindungstest übersprungen: Browser ist offline', {
      source,
      onLine: false,
    });
    return 'offline';
  }

  setConnectionStatus('checking');
  const maxAttempts = source === 'startup' ? 2 : 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const startedAt = performance.now();
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      const latencyMs = Math.round(performance.now() - startedAt);
      setConnectionStatus('connected');
      debugLog.log('info', 'firestore', 'Firestore-Server erreichbar', {
        source,
        attempt: attempt + 1,
        latencyMs,
        path: 'test/connection',
      });
      return 'connected';
    } catch (error) {
      const latencyMs = Math.round(performance.now() - startedAt);
      const msg = error instanceof Error ? error.message : String(error);
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code)
          : 'unknown';
      const isOfflineError =
        msg.includes('the client is offline') ||
        msg.includes('unavailable') ||
        code === 'unavailable';

      if (!isOfflineError) {
        // Receiving permission-denied from Firestore proves live server reachability.
        setConnectionStatus('connected');
        debugLog.log('info', 'firestore', 'Firestore-Server erreichbar (Regel-Antwort erhalten)', {
          source,
          attempt: attempt + 1,
          latencyMs,
          serverResponseCode: code,
          path: 'test/connection',
        });
        return 'connected';
      }

      if (attempt < maxAttempts - 1) {
        debugLog.log('warn', 'firestore', 'Erster Verbindungsversuch fehlgeschlagen, wiederhole in 2s', {
          source,
          attempt: attempt + 1,
          latencyMs,
          code,
          message: msg,
        });
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
        continue;
      }

      setConnectionStatus('offline');
      debugLog.log('error', 'firestore', 'Cloud Firestore nicht erreichbar (Offline-Modus)', {
        source,
        attempt: attempt + 1,
        latencyMs,
        code,
        message: msg,
        firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
      });
      return 'offline';
    }
  }

  return currentConnectionStatus;
}

void testConnection('startup');

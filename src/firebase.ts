import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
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
import {
  AuthEnvironmentInfo,
  collectAuthEnvironment,
  extractAuthErrorCode,
  resolveAuthorizedAppUrl,
} from './utils/authDiagnostics';

debugLog.installRuntimeHooks();

export type FirestoreConnectionStatus = 'checking' | 'connected' | 'offline';

export interface AuthErrorSummary {
  code: string;
  message: string;
}

export interface HandoffAuthResult {
  idToken: string | null;
  accessToken: string | null;
  email: string | null;
}

export const firebaseRuntimeConfig = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  transport: 'experimentalForceLongPolling (memoryLocalCache)',
} as const;

export const authorizedAppUrl: string = resolveAuthorizedAppUrl(
  typeof import.meta !== 'undefined' ? import.meta.env?.VITE_APP_URL : undefined,
);

export const authEnvironment: AuthEnvironmentInfo = collectAuthEnvironment();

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

debugLog.log('info', 'auth', 'Auth-Umgebung geprüft', {
  authDomain: firebaseConfig.authDomain,
  authorizedAppUrl,
  origin: authEnvironment.origin,
  hostname: authEnvironment.hostname,
  isInIframe: authEnvironment.isInIframe,
  isAndroidWebView: authEnvironment.isAndroidWebView,
  cookiesEnabled: authEnvironment.cookiesEnabled,
  localStorageAvailable: authEnvironment.localStorageAvailable,
  sessionStorageAvailable: authEnvironment.sessionStorageAvailable,
  indexedDbAvailable: authEnvironment.indexedDbAvailable,
});

const LAST_AUTH_ERROR_KEY = 'kontingent_monitor_last_auth_error_v1';

function loadPersistedAuthError(): AuthErrorSummary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(LAST_AUTH_ERROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthErrorSummary>;
    if (typeof parsed.code === 'string' && typeof parsed.message === 'string') {
      return { code: parsed.code, message: parsed.message };
    }
    return null;
  } catch {
    return null;
  }
}

let currentConnectionStatus: FirestoreConnectionStatus = 'checking';
const connectionListeners = new Set<(status: FirestoreConnectionStatus) => void>();

let lastAuthError: AuthErrorSummary | null = loadPersistedAuthError();
const authErrorListeners = new Set<(err: AuthErrorSummary | null) => void>();

let pendingHandoffAuth: HandoffAuthResult | null = null;
const pendingHandoffListeners = new Set<(res: HandoffAuthResult | null) => void>();

function setPendingHandoffAuth(res: HandoffAuthResult | null) {
  pendingHandoffAuth = res;
  for (const listener of pendingHandoffListeners) {
    listener(res);
  }
}

export function getPendingHandoffAuth(): HandoffAuthResult | null {
  return pendingHandoffAuth;
}

export function subscribePendingHandoffAuth(
  listener: (res: HandoffAuthResult | null) => void,
): () => void {
  pendingHandoffListeners.add(listener);
  listener(pendingHandoffAuth);
  return () => {
    pendingHandoffListeners.delete(listener);
  };
}

function setLastAuthError(err: AuthErrorSummary | null) {
  lastAuthError = err;
  if (typeof window !== 'undefined') {
    try {
      if (err) {
        window.sessionStorage.setItem(LAST_AUTH_ERROR_KEY, JSON.stringify(err));
      } else {
        window.sessionStorage.removeItem(LAST_AUTH_ERROR_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }
  for (const listener of authErrorListeners) {
    listener(err);
  }
}

export function getLastAuthError(): AuthErrorSummary | null {
  return lastAuthError;
}

export function subscribeLastAuthError(
  listener: (err: AuthErrorSummary | null) => void,
): () => void {
  authErrorListeners.add(listener);
  listener(lastAuthError);
  return () => {
    authErrorListeners.delete(listener);
  };
}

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

export async function checkPendingRedirectSignIn(): Promise<void> {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      setLastAuthError(null);
      const oauthCred = GoogleAuthProvider.credentialFromResult(result);
      if (oauthCred && (oauthCred.idToken || oauthCred.accessToken)) {
        setPendingHandoffAuth({
          idToken: oauthCred.idToken ?? null,
          accessToken: oauthCred.accessToken ?? null,
          email: result.user.email ?? null,
        });
      }
      debugLog.log('info', 'auth', 'Google-Weiterleitungsanmeldung abgeschlossen', {
        uid: result.user.uid,
        emailVerified: result.user.emailVerified,
        providerId: result.providerId,
        hasHandoffTokens: Boolean(oauthCred?.idToken || oauthCred?.accessToken),
      });
    }
  } catch (error) {
    const code = extractAuthErrorCode(error);
    const message = error instanceof Error ? error.message : String(error);
    setLastAuthError({ code, message });
    debugLog.log('error', 'auth', `Weiterleitungsanmeldung fehlgeschlagen (${code})`, {
      code,
      message,
      origin: authEnvironment.origin,
      isInIframe: authEnvironment.isInIframe,
    });
  }
}

export async function signInWithGoogleForHandoff(): Promise<HandoffAuthResult> {
  const cred = await signInWithGoogle();
  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (!oauthCred || (!oauthCred.idToken && !oauthCred.accessToken)) {
    throw new Error('Google hat kein übertragbares Anmelde-Token zurückgegeben.');
  }
  const result: HandoffAuthResult = {
    idToken: oauthCred.idToken ?? null,
    accessToken: oauthCred.accessToken ?? null,
    email: cred.user.email ?? null,
  };
  setPendingHandoffAuth(result);
  return result;
}

export async function signInWithHandoffCredential(payload: {
  idToken: string | null;
  accessToken: string | null;
}) {
  setLastAuthError(null);
  debugLog.log('info', 'auth', 'App-Anmeldung per Browser-Login-Code gestartet (signInWithCredential)', {
    origin: authEnvironment.origin,
    hostname: authEnvironment.hostname,
    hasIdToken: Boolean(payload.idToken),
    hasAccessToken: Boolean(payload.accessToken),
  });
  try {
    const credential = GoogleAuthProvider.credential(
      payload.idToken ?? null,
      payload.accessToken ?? null,
    );
    const userCred = await signInWithCredential(auth, credential);
    setLastAuthError(null);
    debugLog.log('info', 'auth', 'App-Anmeldung per Browser-Login-Code erfolgreich', {
      uid: userCred.user.uid,
      emailVerified: userCred.user.emailVerified,
      providerId: userCred.providerId,
    });
    return userCred;
  } catch (error) {
    const code = extractAuthErrorCode(error);
    const message = error instanceof Error ? error.message : String(error);
    setLastAuthError({ code, message });
    debugLog.log('error', 'auth', `App-Anmeldung per Login-Code fehlgeschlagen (${code})`, {
      code,
      message,
      origin: authEnvironment.origin,
      hostname: authEnvironment.hostname,
    });
    throw error;
  }
}

export async function signInWithGoogle() {
  const env = collectAuthEnvironment();
  setLastAuthError(null);
  debugLog.log('info', 'auth', 'Google-Anmeldung gestartet (signInWithPopup)', {
    authDomain: firebaseConfig.authDomain,
    origin: env.origin,
    hostname: env.hostname,
    isInIframe: env.isInIframe,
    cookiesEnabled: env.cookiesEnabled,
    localStorageAvailable: env.localStorageAvailable,
  });

  // Warn if popup stays pending without resolving (common when cross-origin iframe loses opener channel)
  let stallTimer: number | null = null;
  if (typeof window !== 'undefined') {
    stallTimer = window.setTimeout(() => {
      debugLog.log(
        'warn',
        'auth',
        'Google-Anmeldung wartet noch auf Rückmeldung vom Pop-up (>15s)',
        {
          origin: env.origin,
          isInIframe: env.isInIframe,
          hint: 'Falls das Pop-up bereits geschlossen oder blockiert wurde, öffne die App in einem neuen Tab.',
        },
      );
    }, 15000);
  }

  try {
    const cred = await signInWithPopup(auth, googleProvider);
    setLastAuthError(null);
    debugLog.log('info', 'auth', 'Google-Anmeldung erfolgreich', {
      uid: cred.user.uid,
      emailVerified: cred.user.emailVerified,
      providerId: cred.providerId,
    });
    return cred;
  } catch (error) {
    const code = extractAuthErrorCode(error);
    const message = error instanceof Error ? error.message : String(error);
    setLastAuthError({ code, message });
    debugLog.log('error', 'auth', `Google-Anmeldung fehlgeschlagen (${code})`, {
      code,
      message,
      authDomain: firebaseConfig.authDomain,
      origin: env.origin,
      hostname: env.hostname,
      isInIframe: env.isInIframe,
      cookiesEnabled: env.cookiesEnabled,
      localStorageAvailable: env.localStorageAvailable,
      sessionStorageAvailable: env.sessionStorageAvailable,
    });
    throw error;
  } finally {
    if (stallTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(stallTimer);
    }
  }
}

export async function signInWithGoogleRedirect() {
  const env = collectAuthEnvironment();
  setLastAuthError(null);
  debugLog.log('info', 'auth', 'Google-Weiterleitungsanmeldung gestartet (signInWithRedirect)', {
    authDomain: firebaseConfig.authDomain,
    origin: env.origin,
    isInIframe: env.isInIframe,
  });
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (error) {
    const code = extractAuthErrorCode(error);
    const message = error instanceof Error ? error.message : String(error);
    setLastAuthError({ code, message });
    debugLog.log('error', 'auth', `Weiterleitungsanmeldung fehlgeschlagen (${code})`, {
      code,
      message,
      origin: env.origin,
      isInIframe: env.isInIframe,
    });
    throw error;
  }
}

export async function signOutUser() {
  debugLog.log('info', 'auth', 'Abmeldung gestartet', {
    uid: auth.currentUser?.uid ?? null,
  });
  await signOut(auth);
  setLastAuthError(null);
  debugLog.log('info', 'auth', 'Benutzer erfolgreich abgemeldet');
}

export async function testConnection(
  source: 'startup' | 'manual' = 'startup',
): Promise<FirestoreConnectionStatus> {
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

void checkPendingRedirectSignIn();
void testConnection('startup');

export interface AuthEnvironmentInfo {
  origin: string;
  hostname: string;
  isInIframe: boolean;
  cookiesEnabled: boolean;
  localStorageAvailable: boolean;
  sessionStorageAvailable: boolean;
  indexedDbAvailable: boolean;
}

export interface FormattedAuthError {
  code: string;
  rawMessage: string;
  userMessage: string;
  hint: string;
  suggestNewTab: boolean;
  suggestRedirectFallback: boolean;
}

export function extractAuthErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.trim().length > 0) {
      return code.trim();
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  const match = message.match(/\bauth\/[a-z0-9-]+\b/i);
  return match ? match[0].toLowerCase() : 'auth/unknown';
}

export function collectAuthEnvironment(): AuthEnvironmentInfo {
  if (typeof window === 'undefined') {
    return {
      origin: 'server',
      hostname: 'server',
      isInIframe: false,
      cookiesEnabled: false,
      localStorageAvailable: false,
      sessionStorageAvailable: false,
      indexedDbAvailable: false,
    };
  }

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    // Cross-origin frame access throws SecurityError -> definitely in an iframe
    isInIframe = true;
  }

  const probeStorage = (storage: Storage | undefined): boolean => {
    if (!storage) return false;
    try {
      const probeKey = '__km_storage_probe__';
      storage.setItem(probeKey, '1');
      storage.removeItem(probeKey);
      return true;
    } catch {
      return false;
    }
  };

  let localStorageAvailable = false;
  let sessionStorageAvailable = false;
  try {
    localStorageAvailable = probeStorage(window.localStorage);
  } catch {
    localStorageAvailable = false;
  }
  try {
    sessionStorageAvailable = probeStorage(window.sessionStorage);
  } catch {
    sessionStorageAvailable = false;
  }

  return {
    origin: window.location.origin,
    hostname: window.location.hostname,
    isInIframe,
    cookiesEnabled: typeof navigator !== 'undefined' ? Boolean(navigator.cookieEnabled) : false,
    localStorageAvailable,
    sessionStorageAvailable,
    indexedDbAvailable: typeof indexedDB !== 'undefined',
  };
}

export function formatAuthErrorDe(
  error: unknown,
  env: Pick<AuthEnvironmentInfo, 'hostname' | 'isInIframe'>,
): FormattedAuthError {
  const code = extractAuthErrorCode(error);
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');

  switch (code) {
    case 'auth/popup-blocked':
      return {
        code,
        rawMessage,
        userMessage: `Das Google-Anmeldefenster wurde vom Browser blockiert (${code}).`,
        hint: env.isInIframe
          ? 'Erlaube Pop-ups für diese Vorschau oder öffne die App in einem neuen Browser-Tab.'
          : 'Erlaube Pop-ups für diese Seite oder nutze die Weiterleitungs-Anmeldung.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: !env.isInIframe,
      };

    case 'auth/popup-closed-by-user':
      return {
        code,
        rawMessage,
        userMessage: `Das Google-Anmeldefenster wurde vor Abschluss geschlossen (${code}).`,
        hint: env.isInIframe
          ? 'Falls du das Fenster nicht selbst geschlossen hast, blockiert dein Browser ggf. Pop-ups oder Drittanbieter-Cookies im Vorschau-Iframe — öffne die App am besten in einem neuen Tab.'
          : 'Bitte schließe das Google-Fenster erst, nachdem die Anmeldung bestätigt wurde.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: !env.isInIframe,
      };

    case 'auth/cancelled-popup-request':
      return {
        code,
        rawMessage,
        userMessage: `Vorheriger Anmeldeversuch wurde durch ein neues Pop-up abgebrochen (${code}).`,
        hint: 'Bitte warte kurz und klicke dann einmalig auf „Mit Google anmelden“.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: false,
      };

    case 'auth/unauthorized-domain':
      return {
        code,
        rawMessage,
        userMessage: `Die aktuelle Domain „${env.hostname}“ ist in Firebase Auth nicht für Google-Login freigegeben (${code}).`,
        hint: 'Öffne die App über die freigegebene AI-Studio-URL oder ergänze die Domain in der Firebase Console unter Authentication → Settings → Authorized domains.',
        suggestNewTab: false,
        suggestRedirectFallback: false,
      };

    case 'auth/operation-not-allowed':
      return {
        code,
        rawMessage,
        userMessage: `Google-Anmeldung ist im Firebase-Projekt aktuell nicht aktiviert (${code}).`,
        hint: 'Aktiviere den Anbieter „Google“ in der Firebase Console unter Authentication → Sign-in method.',
        suggestNewTab: false,
        suggestRedirectFallback: false,
      };

    case 'auth/web-storage-unsupported':
    case 'auth/missing-initial-state':
      return {
        code,
        rawMessage,
        userMessage: `Browser-Speicher oder Drittanbieter-Cookies sind für die Anmeldung blockiert (${code}).`,
        hint: env.isInIframe
          ? 'Öffne die App direkt in einem neuen Browser-Tab, damit Browser-Datenschutzfilter die Google-Anmeldung im Iframe nicht blockieren.'
          : 'Aktiviere Cookies und Web-Speicher für diese Seite und versuche es erneut.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: false,
      };

    case 'auth/network-request-failed':
      return {
        code,
        rawMessage,
        userMessage: `Netzwerkfehler bei der Verbindung zu Google/Firebase Auth (${code}).`,
        hint: 'Prüfe Internetverbindung, Adblocker oder Firewall-Regeln für googleapis.com und firebaseapp.com.',
        suggestNewTab: false,
        suggestRedirectFallback: false,
      };

    case 'auth/operation-not-supported-in-this-environment':
      return {
        code,
        rawMessage,
        userMessage: `Pop-up-Anmeldung wird in dieser Browser-Umgebung nicht unterstützt (${code}).`,
        hint: env.isInIframe
          ? 'Öffne die App in einem eigenen Browser-Tab und melde dich dort mit Google an.'
          : 'Nutze stattdessen die Weiterleitungs-Anmeldung.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: !env.isInIframe,
      };

    default:
      return {
        code,
        rawMessage,
        userMessage: `Google-Anmeldung fehlgeschlagen (${code}).`,
        hint: env.isInIframe
          ? 'Öffne die App in einem neuen Tab oder prüfe die genauen Details im Debugging-Tab.'
          : 'Prüfe die genauen Fehlerdetails im Debugging-Tab und versuche es erneut.',
        suggestNewTab: env.isInIframe,
        suggestRedirectFallback: !env.isInIframe,
      };
  }
}

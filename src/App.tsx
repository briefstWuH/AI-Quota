import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { Check, ClipboardPaste, Cloud, CloudOff, Copy, ExternalLink, KeyRound, RotateCcw, WifiOff, X } from 'lucide-react';
import {
  AuthErrorSummary,
  FirestoreConnectionStatus,
  auth,
  authEnvironment,
  authorizedAppUrl,
  getConnectionStatus,
  getLastAuthError,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signInWithHandoffCredential,
  signOutUser,
  subscribeConnectionStatus,
  subscribeLastAuthError,
  testConnection,
} from './firebase';
import {
  ensureUserWorkspace,
  saveBrowserAlertPreference,
  saveQuotaTrack,
  subscribeUserQuotas,
} from './services/quotaRepository';
import { QuotaTrack, ScheduleFilter, TRACK_ORDER, TrackId, WindowKey } from './types/quota';
import {
  collectAllWindowSnapshots,
  computeDashboardSummary,
  computeNextResetAt,
  createDefaultTracks,
  getActiveWarnings,
  getWindowShortLabelDe,
  sanitizeQuotaTrack,
  updateTrackField,
} from './utils/quotaLogic';
import { FormattedAuthError, formatAuthErrorDe } from './utils/authDiagnostics';
import {
  buildAppLoginHandoffUrl,
  decodeHandoffCode,
  isAuthHandoffMode,
} from './utils/authHandoff';
import { DebugEntry, debugLog } from './utils/debugLog';
import { TopBar } from './components/TopBar';
import { WarningBanner } from './components/WarningBanner';
import { SummaryStrip } from './components/SummaryStrip';
import { QuotaTrackCard } from './components/QuotaTrackCard';
import { ResetScheduleTable } from './components/ResetScheduleTable';
import { DebugTab } from './components/DebugTab';
import { PWAInstallButton } from './components/PWAInstallButton';
import { MobileBottomNav, MobileNavSection } from './components/MobileBottomNav';
import { BrowserLoginHandoffView } from './components/BrowserLoginHandoffView';

type WorkspaceTab = 'quotas' | 'debug';

const LOCAL_STORAGE_KEY = 'kontingent_monitor_local_v1';

async function showQuotaNotification(title: string, body: string) {
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        });
        return;
      }
    }
    new Notification(title, { body });
  } catch {
    // Ignore unsupported Notification constructor environments (e.g. Android WebView)
  }
}

function loadLocalTracks(): Record<TrackId, QuotaTrack> {
  const now = Date.now();
  const fallback = createDefaultTracks(now);
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Record<TrackId, QuotaTrack>>;
    const result = { ...fallback };
    for (const id of TRACK_ORDER) {
      if (parsed[id]) {
        result[id] = sanitizeQuotaTrack({ ...fallback[id], ...parsed[id], trackId: id }, now);
      }
    }
    return result;
  } catch {
    return fallback;
  }
}

export default function App() {
  const handoffMode =
    typeof window !== 'undefined' && isAuthHandoffMode(window.location.search);
  if (handoffMode) {
    return <BrowserLoginHandoffView />;
  }
  return <QuotaDashboardApp />;
}

function QuotaDashboardApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<FormattedAuthError | null>(null);
  const [lastAuthError, setLastAuthError] = useState<AuthErrorSummary | null>(() =>
    getLastAuthError(),
  );
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryCount, setSyncRetryCount] = useState(0);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('quotas');
  const [mobileSection, setMobileSection] = useState<MobileNavSection>('quotas');
  const [debugEntries, setDebugEntries] = useState<DebugEntry[]>(() =>
    debugLog.getEntries(),
  );
  const [connectionStatus, setConnectionStatus] =
    useState<FirestoreConnectionStatus>(() => getConnectionStatus());
  const [testingConnection, setTestingConnection] = useState(false);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [showWebViewAuthModal, setShowWebViewAuthModal] = useState(false);
  const [handoffCodeInput, setHandoffCodeInput] = useState('');
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  const [tracks, setTracks] = useState<Record<TrackId, QuotaTrack>>(() => loadLocalTracks());
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(false);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;

  const saveTimersRef = useRef<Partial<Record<TrackId, number>>>({});
  const lastNotifiedWarningsRef = useRef<Set<string>>(new Set());

  const notificationsSupported =
    typeof window !== 'undefined' && 'Notification' in window;

  // Live 1-second clock tick for exact countdowns (never writes to Firestore)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Subscribe to debug log, connection status, last auth error, and browser online/offline state
  useEffect(() => {
    const unsubLogs = debugLog.subscribe(setDebugEntries);
    const unsubConn = subscribeConnectionStatus(setConnectionStatus);
    const unsubAuthErr = subscribeLastAuthError(setLastAuthError);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      unsubLogs();
      unsubConn();
      unsubAuthErr();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      debugLog.log(
        'info',
        'auth',
        firebaseUser
          ? 'Auth-Status: Google-Konto aktiv'
          : 'Auth-Status: Nicht angemeldet (lokale Vorschau)',
        firebaseUser
          ? {
              uid: firebaseUser.uid,
              emailVerified: firebaseUser.emailVerified,
              providers: firebaseUser.providerData.map((p) => p.providerId),
            }
          : undefined,
      );
      if (!firebaseUser) {
        setSyncLoading(false);
        setSyncError(null);
      }
    });
    return unsubscribe;
  }, []);

  // Firestore workspace bootstrap & live subscription when signed in
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    let cancelled = false;
    let unsubscribeSnapshot: (() => void) | null = null;

    const connect = async () => {
      setSyncLoading(true);
      setSyncError(null);
      try {
        const { browserAlertsEnabled: savedPref } = await ensureUserWorkspace(
          user,
          tracksRef.current,
        );
        if (cancelled) return;
        setBrowserAlertsEnabled(savedPref);
        unsubscribeSnapshot = subscribeUserQuotas(
          uid,
          (remoteTracks) => {
            if (!cancelled) {
              setTracks(remoteTracks);
              setSyncLoading(false);
            }
          },
          (err) => {
            if (!cancelled) {
              setSyncError(err.message);
              setSyncLoading(false);
            }
          },
        );
      } catch (err) {
        if (!cancelled) {
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Kontingente konnten nicht geladen werden.',
          );
          setSyncLoading(false);
        }
      }
    };

    void connect();

    return () => {
      cancelled = true;
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, [authReady, uid, user, syncRetryCount]);

  // Always mirror tracks to localStorage so transient disconnects never drop edits
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(tracks));
    } catch {
      // Ignore storage quota errors in private browsing
    }
  }, [tracks]);

  // Clean up debounce timers on unmount
  useEffect(() => {
    return () => {
      Object.values(saveTimersRef.current).forEach((id) => {
        if (typeof id === 'number') window.clearTimeout(id);
      });
    };
  }, []);

  const persistTrack = useCallback(
    (track: QuotaTrack, immediate: boolean) => {
      if (!uid) return;
      const existingTimer = saveTimersRef.current[track.trackId];
      if (typeof existingTimer === 'number') {
        window.clearTimeout(existingTimer);
      }

      const executeWrite = async () => {
        try {
          setSyncError(null);
          await saveQuotaTrack(uid, track);
        } catch (err) {
          setSyncError(
            err instanceof Error
              ? err.message
              : 'Änderung konnte nicht gespeichert werden.',
          );
        }
      };

      if (immediate) {
        void executeWrite();
      } else {
        saveTimersRef.current[track.trackId] = window.setTimeout(() => {
          void executeWrite();
        }, 1000);
      }
    },
    [uid],
  );

  const handleUpdateTrack = useCallback(
    (
      trackId: TrackId,
      patch: Partial<Omit<QuotaTrack, 'trackId'>>,
      immediate = false,
    ) => {
      const nextMap = updateTrackField(tracksRef.current, trackId, patch, Date.now());
      setTracks(nextMap);
      debugLog.log('debug', 'quota', `Kontingent aktualisiert (${trackId})`, {
        trackId,
        changedFields: Object.keys(patch),
        patch,
        syncMode: uid ? (immediate ? 'firestore-immediate' : 'firestore-debounced') : 'localStorage',
      });
      persistTrack(nextMap[trackId], immediate);
    },
    [persistTrack, uid],
  );

  const handleManualConnectionTest = async () => {
    setTestingConnection(true);
    try {
      await testConnection('manual');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleClearDebugLogs = () => {
    debugLog.clear();
  };

  const handleQuickReset = useCallback(
    (trackId: TrackId, windowKey: WindowKey) => {
      const nextResetAt = computeNextResetAt(windowKey, Date.now());
      handleUpdateTrack(
        trackId,
        windowKey === '5h'
          ? { remaining5h: 100, resetAt5h: nextResetAt }
          : { remaining7d: 100, resetAt7d: nextResetAt },
        true,
      );
    },
    [handleUpdateTrack],
  );

  const handleResetDemoDefaults = () => {
    const fresh = createDefaultTracks(Date.now());
    setTracks(fresh);
    if (uid) {
      TRACK_ORDER.forEach((id) => persistTrack(fresh[id], true));
    }
  };

  const executeDirectGoogleSignIn = async () => {
    setShowWebViewAuthModal(false);
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatAuthErrorDe(err, authEnvironment));
    } finally {
      setAuthBusy(false);
    }
  };

  const appLoginBrowserUrl = useMemo(
    () => buildAppLoginHandoffUrl(authorizedAppUrl),
    [],
  );

  const handleSignIn = async () => {
    if (authEnvironment.isAndroidWebView) {
      debugLog.log(
        'info',
        'auth',
        'Browser-Absprung-Login für Smartphone-App geöffnet',
        {
          hostname: authEnvironment.hostname,
          appLoginBrowserUrl,
        },
      );
      setHandoffError(null);
      setShowWebViewAuthModal(true);
      return;
    }
    await executeDirectGoogleSignIn();
  };

  const handleSubmitHandoffCode = async (codeOverride?: string) => {
    const rawCode = typeof codeOverride === 'string' ? codeOverride : handoffCodeInput;
    const decoded = decodeHandoffCode(rawCode);
    if (!decoded.ok) {
      setHandoffError(decoded.errorMessage);
      return;
    }

    setHandoffBusy(true);
    setHandoffError(null);
    setAuthError(null);
    try {
      await signInWithHandoffCredential({
        idToken: decoded.payload.idToken,
        accessToken: decoded.payload.accessToken,
      });
      setHandoffCodeInput('');
      setShowWebViewAuthModal(false);
    } catch (err) {
      const formatted = formatAuthErrorDe(err, authEnvironment);
      setHandoffError(`${formatted.userMessage} ${formatted.hint}`);
    } finally {
      setHandoffBusy(false);
    }
  };

  const handlePasteAndSignIn = async () => {
    if (handoffCodeInput.trim().length > 0) {
      await handleSubmitHandoffCode(handoffCodeInput);
      return;
    }
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText && clipText.trim().length > 0) {
        setHandoffCodeInput(clipText.trim());
        await handleSubmitHandoffCode(clipText);
        return;
      }
      setHandoffError(
        'Die Zwischenablage ist leer. Tippe zuerst auf Schritt 1, melde dich im Browser an und kopiere den Login-Code.',
      );
    } catch {
      setHandoffError(
        'Automatisches Einfügen blockiert — tippe lang in das Textfeld unten, wähle „Einfügen“ und tippe erneut auf Anmelden.',
      );
    }
  };

  const handleCopyAppUrl = async (targetUrl: string = appLoginBrowserUrl) => {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedAppUrl(true);
      window.setTimeout(() => setCopiedAppUrl(false), 2500);
      return;
    } catch {
      // Fallback for restricted WebViews
    }
    try {
      const input = document.createElement('textarea');
      input.value = targetUrl;
      input.setAttribute('readonly', '');
      input.style.position = 'fixed';
      input.style.opacity = '0';
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedAppUrl(true);
      window.setTimeout(() => setCopiedAppUrl(false), 2500);
    } catch {
      // Ignore if clipboard is completely blocked
    }
  };

  const handleSignInRedirect = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(formatAuthErrorDe(err, authEnvironment));
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
    } catch (err) {
      setAuthError(formatAuthErrorDe(err, authEnvironment));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    if (!notificationsSupported) return;
    if (!browserAlertsEnabled) {
      let permission = Notification.permission;
      if (permission === 'default') {
        permission = await Notification.requestPermission();
      }
      if (permission !== 'granted') {
        setSyncError(
          'Browser-Benachrichtigungen wurden nicht erlaubt. Du kannst sie in den Browser-Einstellungen freigeben.',
        );
        return;
      }
      setBrowserAlertsEnabled(true);
      if (uid) {
        try {
          await saveBrowserAlertPreference(uid, true);
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : String(err));
        }
      }
    } else {
      setBrowserAlertsEnabled(false);
      if (uid) {
        try {
          await saveBrowserAlertPreference(uid, false);
        } catch (err) {
          setSyncError(err instanceof Error ? err.message : String(err));
        }
      }
    }
  };

  const snapshots = useMemo(
    () => collectAllWindowSnapshots(tracks, nowMs),
    [tracks, nowMs],
  );
  const activeWarnings = useMemo(
    () => getActiveWarnings(tracks, nowMs),
    [tracks, nowMs],
  );
  const summary = useMemo(
    () => computeDashboardSummary(tracks, nowMs),
    [tracks, nowMs],
  );

  // Fire browser/PWA notification once whenever a new warning threshold breach appears
  useEffect(() => {
    if (!browserAlertsEnabled || !notificationsSupported) return;
    if (Notification.permission !== 'granted') return;

    const currentIds = new Set(activeWarnings.map((w) => w.id));
    for (const warning of activeWarnings) {
      if (!lastNotifiedWarningsRef.current.has(warning.id)) {
        void showQuotaNotification(
          `Kontingent-Warnung: ${warning.trackTitle}`,
          `${getWindowShortLabelDe(warning.windowKey)}: nur noch ${warning.remainingPct} % frei (Schwelle ${warning.warnThresholdPct} %).`,
        );
      }
    }
    lastNotifiedWarningsRef.current = currentIds;
  }, [activeWarnings, browserAlertsEnabled, notificationsSupported]);

  const debugErrorCount = useMemo(
    () => debugEntries.filter((e) => e.level === 'error').length,
    [debugEntries],
  );

  const handleSelectTab = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileSection(tab === 'debug' ? 'debug' : 'quotas');
  }, []);

  const handleMobileNavSelect = useCallback(
    (section: MobileNavSection) => {
      setMobileSection(section);
      if (section === 'debug') {
        setActiveTab('debug');
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }

      const switchingFromDebug = activeTab !== 'quotas';
      setActiveTab('quotas');

      if (section === 'quotas') {
        window.scrollTo({ top: 0, behavior: switchingFromDebug ? 'instant' : 'smooth' });
        return;
      }

      const scrollToSchedule = () => {
        const el = document.getElementById('reset-plan');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };

      if (switchingFromDebug) {
        window.setTimeout(scrollToSchedule, 50);
      } else {
        scrollToSchedule();
      }
    },
    [activeTab],
  );

  return (
    <div id="top" className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <TopBar
        user={user}
        authReady={authReady}
        authBusy={authBusy}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onNavigateQuotas={() => handleSelectTab('quotas')}
      />

      <main className="flex-1 max-w-[1360px] w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 pb-24 md:py-8 space-y-5 sm:space-y-8">
        {/* Page Heading + Workspace Tabs + Account Sync Context */}
        <section className="space-y-4 sm:space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 sm:gap-4">
            <div className="max-w-2xl">
              <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                KI-Kontingente auf einen Blick
              </h1>
              <p className="mt-1 sm:mt-1.5 text-xs sm:text-base text-slate-600">
                Claude, Codex sowie Antigravity getrennt nach Gemini und Claude — mit
                individuellen 5-Stunden- und 7-Tage-Warnschwellen und exakten Reset-Countdowns.
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
              {user ? (
                <div className="flex items-center gap-2 min-w-0">
                  <Cloud className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {syncLoading
                      ? 'Synchronisiere mit Google-Konto…'
                      : `Synchronisiert über ${user.email}`}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <CloudOff className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>
                    Lokale Vorschau —{' '}
                    <button
                      type="button"
                      onClick={handleSignIn}
                      disabled={authBusy}
                      className="font-semibold text-slate-900 underline underline-offset-2 hover:text-blue-700 cursor-pointer disabled:opacity-50"
                    >
                      mit Google anmelden
                    </button>{' '}
                    für Cloud-Sync
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Primary Workspace Tab Bar (Desktop / Tablet; Mobile uses fixed BottomNav) */}
          <div className="hidden md:flex border-b border-slate-200 items-center justify-between gap-4">
            <div role="tablist" aria-label="Ansichten" className="flex items-center gap-6">
              <button
                type="button"
                role="tab"
                id="tab-quotas"
                aria-selected={activeTab === 'quotas'}
                aria-controls="panel-quotas"
                onClick={() => handleSelectTab('quotas')}
                className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  activeTab === 'quotas'
                    ? 'border-slate-950 text-slate-950'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Kontingente
              </button>

              <button
                type="button"
                role="tab"
                id="tab-debug"
                aria-selected={activeTab === 'debug'}
                aria-controls="panel-debug"
                onClick={() => handleSelectTab('debug')}
                className={`pb-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  activeTab === 'debug'
                    ? 'border-slate-950 text-slate-950'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>Debugging</span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  ({debugEntries.length})
                </span>
                {debugErrorCount > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-red-700">
                    · {debugErrorCount} Fehler
                  </span>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* PWA Install / Browser-Absprung Login Banner */}
        <PWAInstallButton
          userSignedIn={Boolean(user)}
          onOpenBrowserLogin={() => {
            setHandoffError(null);
            setShowWebViewAuthModal(true);
          }}
        />

        {/* Auth or Sync Error Notice */}
        {(authError || syncError) && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-2xl sm:rounded-xl p-4 sm:px-5 sm:py-3.5 text-sm text-red-900 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="font-medium">
                {authError
                  ? authError.userMessage
                  : syncError &&
                      (syncError.includes('offline') || syncError.includes('unavailable'))
                    ? 'Cloud Firestore ist aktuell nicht erreichbar. Deine Werte bleiben lokal erhalten — bitte Internetverbindung oder Proxy prüfen.'
                    : syncError || 'Synchronisierungsfehler mit dem Google-Konto aufgetreten.'}
              </p>
              {authError?.hint && (
                <p className="text-xs text-red-800">{authError.hint}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {authError?.suggestExternalBrowser && authorizedAppUrl && (
                <>
                  <a
                    href={authorizedAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-800 hover:bg-red-900 rounded-md transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Im Browser öffnen</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyAppUrl(appLoginBrowserUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-900 bg-white border border-red-300 hover:bg-red-100/60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedAppUrl ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedAppUrl ? 'Web-URL kopiert' : 'Web-URL kopieren'}</span>
                  </button>
                </>
              )}
              {authError?.suggestNewTab && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-red-800 hover:bg-red-900 rounded-md transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>In neuem Tab öffnen</span>
                </a>
              )}
              {authError?.suggestRedirectFallback && (
                <button
                  type="button"
                  onClick={handleSignInRedirect}
                  disabled={authBusy}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-800 hover:bg-red-900 rounded-md transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  Per Weiterleitung anmelden
                </button>
              )}
              {syncError && uid && (
                <button
                  type="button"
                  onClick={() => {
                    setSyncError(null);
                    setSyncRetryCount((c) => c + 1);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-800 hover:bg-red-900 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  Erneut verbinden
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectTab('debug')}
                className="text-xs font-semibold text-red-900 underline cursor-pointer whitespace-nowrap"
              >
                Debugging öffnen
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setSyncError(null);
                }}
                className="text-xs font-semibold text-red-900 underline cursor-pointer whitespace-nowrap"
              >
                Schließen
              </button>
            </div>
          </div>
        )}

        {activeTab === 'quotas' ? (
          <div
            id="panel-quotas"
            role="tabpanel"
            aria-labelledby="tab-quotas"
            className="space-y-6 sm:space-y-8"
          >
            {/* Active Warning Strip */}
            <WarningBanner
              warnings={activeWarnings}
              nowMs={nowMs}
              browserAlertsEnabled={browserAlertsEnabled}
              notificationsSupported={notificationsSupported}
              onToggleBrowserAlerts={handleToggleBrowserAlerts}
            />

            {/* Summary KPI Strip */}
            <SummaryStrip summary={summary} nowMs={nowMs} />

            {/* Section 1: Claude & Codex */}
            <section id="kontingente" aria-labelledby="direct-providers-heading" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <h2
                  id="direct-providers-heading"
                  className="text-lg font-bold text-slate-950 tracking-tight"
                >
                  Claude &amp; Codex
                </h2>
                <p className="text-xs text-slate-500">
                  Warnschwellen sind direkt pro 5-Stunden- und 7-Tage-Fenster einstellbar
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                <QuotaTrackCard
                  track={tracks.claude}
                  nowMs={nowMs}
                  onUpdateTrack={(patch, immediate) =>
                    handleUpdateTrack('claude', patch, immediate)
                  }
                />
                <QuotaTrackCard
                  track={tracks.codex}
                  nowMs={nowMs}
                  onUpdateTrack={(patch, immediate) =>
                    handleUpdateTrack('codex', patch, immediate)
                  }
                />
              </div>
            </section>

            {/* Section 2: Antigravity split into Gemini & Claude */}
            <section id="antigravity" aria-labelledby="antigravity-heading" className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                <div>
                  <h2
                    id="antigravity-heading"
                    className="text-lg font-bold text-slate-950 tracking-tight"
                  >
                    Antigravity Kontingent
                  </h2>
                </div>
                <p className="text-xs text-slate-500">
                  Getrennte Überwachung für Antigravity Gemini und Antigravity Claude
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
                <QuotaTrackCard
                  track={tracks.antigravity_gemini}
                  nowMs={nowMs}
                  onUpdateTrack={(patch, immediate) =>
                    handleUpdateTrack('antigravity_gemini', patch, immediate)
                  }
                />
                <QuotaTrackCard
                  track={tracks.antigravity_claude}
                  nowMs={nowMs}
                  onUpdateTrack={(patch, immediate) =>
                    handleUpdateTrack('antigravity_claude', patch, immediate)
                  }
                />
              </div>
            </section>

            {/* Section 3: Chronological Reset Schedule */}
            <ResetScheduleTable
              snapshots={snapshots}
              filter={scheduleFilter}
              nowMs={nowMs}
              onChangeFilter={setScheduleFilter}
              onQuickReset={handleQuickReset}
            />
          </div>
        ) : (
          <div id="panel-debug" role="tabpanel" aria-labelledby="tab-debug">
            <DebugTab
              entries={debugEntries}
              user={user}
              authBusy={authBusy}
              lastAuthError={lastAuthError}
              online={isOnline}
              connectionStatus={connectionStatus}
              testingConnection={testingConnection}
              onTestConnection={handleManualConnectionTest}
              onTestGoogleSignIn={handleSignIn}
              onClearLogs={handleClearDebugLogs}
            />
          </div>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white mt-8 sm:mt-12 pb-20 md:pb-0">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500">
          <p>
            Kontingent-Monitor · Individuelle 5h- und 7-Tage-Warnschwellen werden über dein
            Google-Konto gespeichert.
          </p>
          <button
            type="button"
            onClick={handleResetDemoDefaults}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-slate-600 hover:text-slate-950 font-medium transition-colors self-start sm:self-auto cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Beispielwerte zurücksetzen</span>
          </button>
        </div>
      </footer>

      {/* Offline Status Banner */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-16 md:bottom-4 left-3.5 right-3.5 md:left-auto md:right-4 z-40 bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2.5 text-xs font-medium"
        >
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>Offline-Modus — Änderungen werden lokal zwischengespeichert.</span>
        </div>
      )}

      {/* Mobile Thumb-Zone Bottom Navigation */}
      <MobileBottomNav
        activeSection={mobileSection}
        warningCount={activeWarnings.length}
        debugErrorCount={debugErrorCount}
        onSelect={handleMobileNavSelect}
      />

      {/* Android WebView 2-Step Browser-Absprung Login Sheet */}
      {showWebViewAuthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="webview-auth-heading"
          data-testid="webview-auth-sheet"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 pb-8 sm:pb-6 shadow-xl border border-slate-200 space-y-4">
            <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
                <h3 id="webview-auth-heading" className="text-base font-bold text-slate-950">
                  Google-Login per Browser-Absprung
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowWebViewAuthModal(false)}
                aria-label="Anmelde-Dialog schließen"
                className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Deine App bleibt komplett hier auf dem Smartphone — nur die einmalige
              Google-Anmeldung springt kurz in den Browser und gibt dir einen Login-Code zurück.
              Danach bleibst du hier dauerhaft angemeldet.
            </p>

            {/* Step 1: Jump out to browser for Google Auth */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-slate-900">
                Schritt 1 · Kurz im Browser anmelden
              </p>
              <div className="flex items-center gap-2">
                <a
                  href={appLoginBrowserUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>1. Login im Browser öffnen</span>
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyAppUrl(appLoginBrowserUrl)}
                  aria-label="Login-Link kopieren"
                  title="Login-Link kopieren"
                  className="min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  {copiedAppUrl ? (
                    <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {copiedAppUrl && (
                <p className="text-[11px] text-emerald-700 font-medium">
                  Login-Link kopiert — einfach in Chrome einfügen, falls sich der Browser nicht direkt öffnet.
                </p>
              )}
            </div>

            {/* Step 2: Paste login code back into the app */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <label
                htmlFor="app-handoff-code-input"
                className="block text-xs font-bold text-slate-900"
              >
                Schritt 2 · Login-Code aus dem Browser einfügen
              </label>
              <textarea
                id="app-handoff-code-input"
                rows={2}
                placeholder="KM1.… hier einfügen"
                value={handoffCodeInput}
                onChange={(e) => {
                  setHandoffCodeInput(e.target.value);
                  if (handoffError) setHandoffError(null);
                }}
                className="w-full p-2.5 text-base sm:text-xs font-mono text-slate-900 bg-slate-50 border border-slate-300 rounded-xl resize-none focus:outline-none focus:border-blue-700 focus:bg-white"
              />

              {handoffError && (
                <p role="alert" className="text-xs text-red-700 font-medium leading-snug">
                  {handoffError}
                </p>
              )}

              <button
                type="button"
                onClick={() => void handlePasteAndSignIn()}
                disabled={handoffBusy}
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                <ClipboardPaste className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {handoffBusy
                    ? 'Melde in der App an…'
                    : handoffCodeInput.trim().length > 0
                      ? '2. Mit Login-Code anmelden'
                      : '2. Code einfügen & anmelden'}
                </span>
              </button>
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => void executeDirectGoogleSignIn()}
                className="text-slate-500 hover:text-slate-900 underline cursor-pointer py-1"
              >
                Direktes Pop-up testen
              </button>
              <button
                type="button"
                onClick={() => setShowWebViewAuthModal(false)}
                className="font-medium text-slate-700 hover:text-slate-950 cursor-pointer py-1"
              >
                Schließen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  LogIn,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  AuthErrorSummary,
  FirestoreConnectionStatus,
  authEnvironment,
  authorizedAppUrl,
  firebaseRuntimeConfig,
} from '../firebase';
import {
  DebugCategory,
  DebugEntry,
  DebugFilterState,
  DebugLevel,
  DiagnosticsSnapshot,
  buildDebugExportJson,
  filterDebugEntries,
  formatDebugTimestampDe,
  getCategoryLabelDe,
  getLevelLabelDe,
  safeStringify,
} from '../utils/debugLog';

interface DebugTabProps {
  entries: DebugEntry[];
  user: User | null;
  authBusy: boolean;
  lastAuthError: AuthErrorSummary | null;
  online: boolean;
  connectionStatus: FirestoreConnectionStatus;
  testingConnection: boolean;
  onTestConnection: () => void;
  onTestGoogleSignIn: () => void;
  onClearLogs: () => void;
}

export function DebugTab({
  entries,
  user,
  authBusy,
  lastAuthError,
  online,
  connectionStatus,
  testingConnection,
  onTestConnection,
  onTestGoogleSignIn,
  onClearLogs,
}: DebugTabProps) {
  const [filter, setFilter] = useState<DebugFilterState>({
    level: 'all',
    category: 'all',
    search: '',
  });
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const filteredEntries = useMemo(
    () => filterDebugEntries(entries, filter),
    [entries, filter],
  );

  const errorCount = useMemo(
    () => entries.filter((e) => e.level === 'error').length,
    [entries],
  );
  const warnCount = useMemo(
    () => entries.filter((e) => e.level === 'warn').length,
    [entries],
  );

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyReport = async () => {
    const snapshot: DiagnosticsSnapshot = {
      capturedAt: new Date().toISOString(),
      online,
      firestoreStatus: connectionStatus,
      firestoreTransport: firebaseRuntimeConfig.transport,
      projectId: firebaseRuntimeConfig.projectId,
      firestoreDatabaseId: firebaseRuntimeConfig.firestoreDatabaseId,
      authDomain: firebaseRuntimeConfig.authDomain,
      origin: authEnvironment.origin,
      hostname: authEnvironment.hostname,
      isInIframe: authEnvironment.isInIframe,
      cookiesEnabled: authEnvironment.cookiesEnabled,
      localStorageAvailable: authEnvironment.localStorageAvailable,
      sessionStorageAvailable: authEnvironment.sessionStorageAvailable,
      indexedDbAvailable: authEnvironment.indexedDbAvailable,
      userSignedIn: Boolean(user),
      userId: user?.uid ?? null,
      emailVerified: user?.emailVerified ?? null,
      lastAuthError,
    };
    const json = buildDebugExportJson(filteredEntries, snapshot);
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored when clipboard permission unavailable
    }
  };

  const connectionLabel =
    connectionStatus === 'connected'
      ? 'Erreichbar'
      : connectionStatus === 'checking'
        ? 'Prüfung läuft…'
        : 'Offline / Nicht erreichbar';

  const connectionColor =
    connectionStatus === 'connected'
      ? 'text-emerald-700'
      : connectionStatus === 'checking'
        ? 'text-amber-700'
        : 'text-red-700';

  const levelTabs: { key: 'all' | DebugLevel; label: string }[] = [
    { key: 'all', label: `Alle (${entries.length})` },
    { key: 'error', label: `Fehler (${errorCount})` },
    { key: 'warn', label: `Warnungen (${warnCount})` },
    { key: 'info', label: 'Info' },
    { key: 'debug', label: 'Debug' },
  ];

  const categories: { key: 'all' | DebugCategory; label: string }[] = [
    { key: 'all', label: 'Alle Bereiche' },
    { key: 'firestore', label: 'Firestore' },
    { key: 'auth', label: 'Auth' },
    { key: 'quota', label: 'Kontingente' },
    { key: 'network', label: 'Netzwerk' },
    { key: 'runtime', label: 'Runtime' },
  ];

  return (
    <div data-testid="debug-tab-panel" className="space-y-6">
      {/* System & Connection Diagnostics Strip */}
      <section
        aria-label="System- und Verbindungsdiagnose"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
      >
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Cloud Firestore</p>
          <p
            data-testid="debug-firestore-status"
            className={`mt-1.5 text-lg font-bold ${connectionColor}`}
          >
            {connectionLabel}
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono truncate">
            Browser: {online ? 'Online' : 'Offline'} · Long-Polling
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Firebase-Konfiguration</p>
          <p
            className="mt-1.5 text-sm font-bold font-mono text-slate-950 truncate"
            title={firebaseRuntimeConfig.projectId}
          >
            {firebaseRuntimeConfig.projectId}
          </p>
          <p
            className="mt-1 text-xs text-slate-600 font-mono truncate"
            title={`${authEnvironment.hostname} · ${firebaseRuntimeConfig.firestoreDatabaseId}`}
          >
            Host: {authEnvironment.hostname} ·{' '}
            {authEnvironment.isAndroidWebView
              ? 'Android-WebView'
              : authEnvironment.isInIframe
                ? 'Iframe'
                : 'Top-Tab'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Google-Authentifizierung</p>
          <p className="mt-1.5 text-sm font-bold text-slate-950">
            {user ? 'Angemeldet' : lastAuthError ? 'Anmeldung fehlgeschlagen' : 'Nicht angemeldet'}
          </p>
          <p
            className={`mt-1 text-xs font-mono truncate ${
              lastAuthError && !user ? 'text-red-700 font-semibold' : 'text-slate-600'
            }`}
            title={lastAuthError?.message ?? undefined}
          >
            {user
              ? `UID: ${user.uid.slice(0, 14)}… · Verifiziert: ${user.emailVerified ? 'Ja' : 'Nein'}`
              : lastAuthError
                ? lastAuthError.code
                : `Cookies: ${authEnvironment.cookiesEnabled ? 'An' : 'Aus'} · Storage: ${authEnvironment.localStorageAvailable ? 'OK' : 'Blockiert'}`}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500">Protokoll-Übersicht</p>
          <p className="mt-1.5 text-lg font-bold font-mono tabular-nums text-slate-950">
            {entries.length}{' '}
            <span className="text-xs font-normal text-slate-500">Einträge</span>
          </p>
          <p className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
            <span className={errorCount > 0 ? 'text-red-700 font-semibold' : ''}>
              {errorCount} Fehler
            </span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className={warnCount > 0 ? 'text-amber-700 font-semibold' : ''}>
              {warnCount} Warnungen
            </span>
          </p>
        </div>
      </section>

      {/* Live Debug Log Container */}
      <section
        aria-labelledby="debug-log-heading"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        {/* Header & Actions */}
        <div className="px-6 py-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2
              id="debug-log-heading"
              className="text-lg font-bold text-slate-950 tracking-tight"
            >
              Detaillierte Debugging-Meldungen
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Echtzeit-Protokoll für Firestore-Verbindung, Google-Anmeldung, Synchronisierung und Laufzeitfehler.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={onTestGoogleSignIn}
                disabled={authBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{authBusy ? 'Anmeldung läuft…' : 'Google-Login testen'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onTestConnection}
              disabled={testingConnection}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${testingConnection ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{testingConnection ? 'Teste…' : 'Verbindung testen'}</span>
            </button>

            {(authEnvironment.isAndroidWebView && authorizedAppUrl) ? (
              <a
                href={authorizedAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Im Browser öffnen</span>
              </a>
            ) : (
              authEnvironment.isInIframe &&
              typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>In neuem Tab öffnen</span>
                </a>
              )
            )}

            <button
              type="button"
              onClick={handleCopyReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? 'JSON kopiert' : 'Diagnose kopieren'}</span>
            </button>

            <button
              type="button"
              onClick={onClearLogs}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Protokoll leeren</span>
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="px-6 py-3.5 bg-slate-50/70 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Level filter segmented control */}
            <div
              role="group"
              aria-label="Nach Schweregrad filtern"
              className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full"
            >
              {levelTabs.map((tab) => {
                const active = filter.level === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter((prev) => ({ ...prev, level: tab.key }))}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-950 shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Category selector */}
            <label className="sr-only" htmlFor="debug-category-filter">
              Bereich filtern
            </label>
            <select
              id="debug-category-filter"
              value={filter.category}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  category: e.target.value as 'all' | DebugCategory,
                }))
              }
              className="h-8 px-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg focus:border-blue-700 focus:outline-none"
            >
              {categories.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* Search box */}
          <div className="relative w-full lg:w-72">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="debug-search-input" className="sr-only">
              Debugging-Meldungen durchsuchen
            </label>
            <input
              id="debug-search-input"
              type="search"
              placeholder="Meldungen, Codes oder Pfade suchen…"
              value={filter.search}
              onChange={(e) =>
                setFilter((prev) => ({ ...prev, search: e.target.value }))
              }
              className="w-full h-8 pl-8 pr-3 text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        {/* Entries List */}
        {filteredEntries.length === 0 ? (
          <div data-testid="debug-empty-state" className="px-6 py-12 text-center">
            <Activity className="w-5 h-5 text-slate-400 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-900">
              Keine Debugging-Meldungen für diesen Filter
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Klicke auf „Verbindung testen“ oder passe Filter und Suchbegriff an.
            </p>
          </div>
        ) : (
          <ul
            data-testid="debug-log-list"
            className="divide-y divide-slate-100"
          >
            {filteredEntries.map((entry) => {
              const isExpanded = Boolean(expandedIds[entry.id]);
              const hasDetails = Boolean(
                entry.details && Object.keys(entry.details).length > 0,
              );
              const levelStyle =
                entry.level === 'error'
                  ? 'text-red-700'
                  : entry.level === 'warn'
                    ? 'text-amber-700'
                    : entry.level === 'info'
                      ? 'text-blue-700'
                      : 'text-slate-500';

              return (
                <li
                  key={entry.id}
                  data-level={entry.level}
                  className="px-6 py-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 min-w-0">
                      <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDebugTimestampDe(entry.timestamp)}
                      </span>
                      <span
                        className={`text-xs font-semibold font-mono whitespace-nowrap ${levelStyle}`}
                      >
                        {getLevelLabelDe(entry.level)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                        {getCategoryLabelDe(entry.category)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-sm text-slate-900 break-words">
                        {entry.title}
                      </span>
                    </div>

                    {hasDetails && (
                      <button
                        type="button"
                        onClick={() => toggleExpand(entry.id)}
                        aria-expanded={isExpanded}
                        aria-label={`Details für Meldung „${entry.title}“ ${
                          isExpanded ? 'ausblenden' : 'anzeigen'
                        }`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 whitespace-nowrap shrink-0 cursor-pointer self-start"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{isExpanded ? 'Details ausblenden' : 'Details'}</span>
                      </button>
                    )}
                  </div>

                  {hasDetails && isExpanded && (
                    <pre className="mt-2.5 p-3.5 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg overflow-x-auto leading-relaxed">
                      {safeStringify(entry.details)}
                    </pre>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

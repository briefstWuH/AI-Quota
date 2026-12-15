export type DebugLevel = 'debug' | 'info' | 'warn' | 'error';

export type DebugCategory = 'auth' | 'firestore' | 'quota' | 'network' | 'runtime';

export interface DebugEntry {
  id: string;
  timestamp: number;
  level: DebugLevel;
  category: DebugCategory;
  title: string;
  details?: Record<string, unknown>;
}

export interface DebugFilterState {
  level: 'all' | DebugLevel;
  category: 'all' | DebugCategory;
  search: string;
}

export interface DiagnosticsSnapshot {
  capturedAt: string;
  online: boolean;
  firestoreStatus: 'checking' | 'connected' | 'offline';
  firestoreTransport: string;
  projectId: string;
  firestoreDatabaseId: string;
  authDomain: string;
  origin?: string;
  hostname?: string;
  isInIframe?: boolean;
  cookiesEnabled?: boolean;
  localStorageAvailable?: boolean;
  sessionStorageAvailable?: boolean;
  indexedDbAvailable?: boolean;
  userSignedIn: boolean;
  userId: string | null;
  emailVerified: boolean | null;
  lastAuthError?: { code: string; message: string } | null;
}

export const MAX_DEBUG_ENTRIES = 300;
const DEBUG_SESSION_STORAGE_KEY = 'kontingent_monitor_debug_log_v1';
const MAX_PERSISTED_ENTRIES = 100;

let entryCounter = 0;

export function createDebugEntry(
  level: DebugLevel,
  category: DebugCategory,
  title: string,
  details?: Record<string, unknown>,
  timestamp: number = Date.now(),
): DebugEntry {
  entryCounter += 1;
  return {
    id: `dbg_${timestamp}_${entryCounter}`,
    timestamp,
    level,
    category,
    title,
    ...(details ? { details } : {}),
  };
}

export function appendDebugEntry(
  entries: readonly DebugEntry[],
  entry: DebugEntry,
  maxEntries: number = MAX_DEBUG_ENTRIES,
): DebugEntry[] {
  const next = [entry, ...entries];
  if (next.length > maxEntries) {
    return next.slice(0, maxEntries);
  }
  return next;
}

export function filterDebugEntries(
  entries: readonly DebugEntry[],
  filter: DebugFilterState,
): DebugEntry[] {
  const query = filter.search.trim().toLowerCase();
  return entries.filter((entry) => {
    if (filter.level !== 'all' && entry.level !== filter.level) {
      return false;
    }
    if (filter.category !== 'all' && entry.category !== filter.category) {
      return false;
    }
    if (query.length > 0) {
      const inTitle = entry.title.toLowerCase().includes(query);
      const inCategory = entry.category.toLowerCase().includes(query);
      const inDetails = entry.details
        ? safeStringify(entry.details).toLowerCase().includes(query)
        : false;
      return inTitle || inCategory || inDetails;
    }
    return true;
  });
}

export function formatDebugTimestampDe(epochMs: number): string {
  const d = new Date(epochMs);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}.${pad3(d.getMilliseconds())}`;
}

export function getLevelLabelDe(level: DebugLevel): string {
  switch (level) {
    case 'error':
      return 'Fehler';
    case 'warn':
      return 'Warnung';
    case 'info':
      return 'Info';
    default:
      return 'Debug';
  }
}

export function getCategoryLabelDe(category: DebugCategory): string {
  switch (category) {
    case 'auth':
      return 'Auth';
    case 'firestore':
      return 'Firestore';
    case 'quota':
      return 'Kontingente';
    case 'network':
      return 'Netzwerk';
    default:
      return 'Runtime';
  }
}

export function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(
      value,
      (_key, val) => {
        if (val instanceof Error) {
          return { name: val.name, message: val.message, stack: val.stack };
        }
        return val;
      },
      2,
    );
  } catch {
    return String(value);
  }
}

export function buildDebugExportJson(
  entries: readonly DebugEntry[],
  diagnostics: DiagnosticsSnapshot,
): string {
  return safeStringify({
    diagnostics,
    entryCount: entries.length,
    entries,
  });
}

// Singleton in-memory debug bus for live UI subscription
type Listener = (entries: DebugEntry[]) => void;

class DebugLogStore {
  private entries: DebugEntry[] = [];
  private listeners = new Set<Listener>();
  private runtimeHooksInstalled = false;

  constructor() {
    this.hydrateFromSession();
  }

  private hydrateFromSession(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage.getItem(DEBUG_SESSION_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const valid = parsed.filter(
          (item): item is DebugEntry =>
            typeof item === 'object' &&
            item !== null &&
            typeof item.id === 'string' &&
            typeof item.timestamp === 'number' &&
            typeof item.level === 'string' &&
            typeof item.category === 'string' &&
            typeof item.title === 'string',
        );
        this.entries = valid.slice(0, MAX_PERSISTED_ENTRIES);
      }
    } catch {
      // Ignore storage access errors in restricted iframe environments
    }
  }

  private persistToSession(): void {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(
        DEBUG_SESSION_STORAGE_KEY,
        JSON.stringify(this.entries.slice(0, MAX_PERSISTED_ENTRIES)),
      );
    } catch {
      // Ignore storage quota or access errors
    }
  }

  log(
    level: DebugLevel,
    category: DebugCategory,
    title: string,
    details?: Record<string, unknown>,
  ): DebugEntry {
    const entry = createDebugEntry(level, category, title, details);
    this.entries = appendDebugEntry(this.entries, entry, MAX_DEBUG_ENTRIES);
    this.persistToSession();
    this.emit();
    return entry;
  }

  getEntries(): DebugEntry[] {
    return this.entries;
  }

  clear(): void {
    this.entries = [];
    this.persistToSession();
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.entries);
    return () => {
      this.listeners.delete(listener);
    };
  }

  installRuntimeHooks(): void {
    if (this.runtimeHooksInstalled || typeof window === 'undefined') return;
    this.runtimeHooksInstalled = true;

    window.addEventListener('online', () => {
      this.log('info', 'network', 'Browser ist wieder online', {
        onLine: true,
      });
    });

    window.addEventListener('offline', () => {
      this.log('warn', 'network', 'Browser meldet Offline-Status', {
        onLine: false,
      });
    });

    window.addEventListener('error', (event) => {
      this.log('error', 'runtime', event.message || 'Unbehandelter Laufzeitfehler', {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
      });
    });

    window.addEventListener('unhandledrejection', (event) => {
      const reason = event.reason;
      this.log('error', 'runtime', 'Unbehandelte Promise-Ablehnung', {
        reason: reason instanceof Error ? reason.message : String(reason),
      });
    });

    // Mirror console.warn / console.error so Firebase SDK diagnostics appear in the Debugging tab
    const origWarn = console.warn.bind(console);
    const origError = console.error.bind(console);
    let insideHook = false;

    console.warn = (...args: unknown[]) => {
      origWarn(...args);
      if (insideHook) return;
      insideHook = true;
      try {
        const text = args.map((a) => (typeof a === 'string' ? a : safeStringify(a))).join(' ');
        const cat: DebugCategory = text.toLowerCase().includes('firestore')
          ? 'firestore'
          : text.toLowerCase().includes('auth')
            ? 'auth'
            : 'runtime';
        this.log('warn', cat, text.slice(0, 180), {
          rawMessage: text,
        });
      } finally {
        insideHook = false;
      }
    };

    console.error = (...args: unknown[]) => {
      origError(...args);
      if (insideHook) return;
      insideHook = true;
      try {
        const text = args.map((a) => (typeof a === 'string' ? a : safeStringify(a))).join(' ');
        // Avoid duplicating structured logs already emitted explicitly by handleFirestoreError
        if (!text.startsWith('Firestore Error:')) {
          const cat: DebugCategory = text.toLowerCase().includes('firestore')
            ? 'firestore'
            : text.toLowerCase().includes('auth')
              ? 'auth'
              : 'runtime';
          this.log('error', cat, text.slice(0, 180), {
            rawMessage: text,
          });
        }
      } finally {
        insideHook = false;
      }
    };
  }

  private emit(): void {
    const snapshot = this.entries;
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

export const debugLog = new DebugLogStore();

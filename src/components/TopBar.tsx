import { LogOut } from 'lucide-react';
import { User } from 'firebase/auth';

interface TopBarProps {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onNavigateQuotas?: () => void;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.88-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28V6.63H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l4-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.63l4 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
      />
    </svg>
  );
}

export function TopBar({
  user,
  authReady,
  authBusy,
  onSignIn,
  onSignOut,
  onNavigateQuotas,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 pt-safe">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-3 md:gap-8">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={onNavigateQuotas}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 rounded"
        >
          Kontingent-Monitor
        </a>

        {/* Zone 2: Clean single-line anchor links */}
        <nav
          aria-label="Seitenbereiche"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
        >
          <a
            href="#uebersicht"
            onClick={onNavigateQuotas}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Übersicht
          </a>
          <a
            href="#kontingente"
            onClick={onNavigateQuotas}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Claude &amp; Codex
          </a>
          <a
            href="#antigravity"
            onClick={onNavigateQuotas}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Antigravity
          </a>
          <a
            href="#reset-plan"
            onClick={onNavigateQuotas}
            className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Reset-Zeitplan
          </a>
        </nav>

        {/* Zone 3: Single Google Account primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <div
              className="h-9 w-32 sm:w-40 rounded-lg bg-slate-100 animate-pulse"
              aria-hidden="true"
            />
          ) : user ? (
            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Google Profilbild'}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full border border-slate-200 object-cover shrink-0"
                  />
                ) : (
                  <span
                    className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    {(user.displayName || user.email || 'G')[0].toUpperCase()}
                  </span>
                )}
                <span className="text-sm font-medium text-slate-700 truncate max-w-[180px]">
                  {user.email || user.displayName}
                </span>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Abmelden</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authBusy}
              aria-label="Mit Google anmelden"
              className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <GoogleMark />
              {authBusy ? (
                <span>Anmeldung…</span>
              ) : (
                <>
                  <span className="sm:hidden">Google-Login</span>
                  <span className="hidden sm:inline">Mit Google anmelden</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

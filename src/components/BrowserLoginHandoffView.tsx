import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, LogIn, ShieldCheck } from 'lucide-react';
import {
  HandoffAuthResult,
  authEnvironment,
  getPendingHandoffAuth,
  signInWithGoogleForHandoff,
  signInWithGoogleRedirect,
  subscribePendingHandoffAuth,
} from '../firebase';
import { encodeHandoffCode } from '../utils/authHandoff';
import { FormattedAuthError, formatAuthErrorDe } from '../utils/authDiagnostics';

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback below
  }
  try {
    const input = document.createElement('textarea');
    input.value = text;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(input);
    return ok;
  } catch {
    return false;
  }
}

export function BrowserLoginHandoffView() {
  const [busy, setBusy] = useState(false);
  const [handoffResult, setHandoffResult] = useState<HandoffAuthResult | null>(() =>
    getPendingHandoffAuth(),
  );
  const [handoffCode, setHandoffCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<FormattedAuthError | null>(null);

  useEffect(() => {
    const unsub = subscribePendingHandoffAuth((pending) => {
      if (pending) {
        setHandoffResult(pending);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!handoffResult) return;
    try {
      const code = encodeHandoffCode({
        idToken: handoffResult.idToken,
        accessToken: handoffResult.accessToken,
        email: handoffResult.email,
      });
      setHandoffCode(code);
      setError(null);
      void copyTextWithFallback(code).then((ok) => {
        if (ok) setCopied(true);
      });
    } catch (err) {
      setError(formatAuthErrorDe(err, authEnvironment));
    }
  }, [handoffResult]);

  const handleBrowserGoogleLogin = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await signInWithGoogleForHandoff();
      setHandoffResult(result);
    } catch (err) {
      const formatted = formatAuthErrorDe(err, authEnvironment);
      setError(formatted);
    } finally {
      setBusy(false);
    }
  };

  const handleRedirectFallback = async () => {
    setBusy(true);
    setError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setError(formatAuthErrorDe(err, authEnvironment));
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!handoffCode) return;
    const ok = await copyTextWithFallback(handoffCode);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    }
  };

  const handleOpenWebApp = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('app_login');
    window.location.replace(url.toString());
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-4">
      <main
        data-testid="browser-handoff-view"
        className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-5"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-blue-700">
            <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-wide">
              Kontingent-Monitor · App-Login
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-slate-950">
            Google-Anmeldung für deine Smartphone-App
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Melde dich hier kurz mit deinem Google-Konto an. Danach bekommst du einen
            Einmal-Login-Code, den du zurück in deiner Smartphone-App einfügst.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-xs text-red-900 space-y-2"
          >
            <p className="font-semibold">{error.userMessage}</p>
            <p className="text-red-800">{error.hint}</p>
            {error.suggestRedirectFallback && (
              <button
                type="button"
                onClick={() => void handleRedirectFallback()}
                disabled={busy}
                className="inline-flex items-center justify-center min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-red-800 hover:bg-red-900 rounded-lg cursor-pointer"
              >
                Per Weiterleitung mit Google anmelden
              </button>
            )}
          </div>
        )}

        {!handoffCode ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void handleBrowserGoogleLogin()}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2.5 min-h-[48px] px-4 py-3 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" aria-hidden="true" />
              <span>{busy ? 'Anmeldung läuft…' : 'Mit Google anmelden'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRedirectFallback()}
              disabled={busy}
              className="w-full min-h-[44px] px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Falls Pop-up blockiert: Per Weiterleitung anmelden
            </button>
          </div>
        ) : (
          <div data-testid="handoff-code-ready" className="space-y-4">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-sm text-emerald-950">
              <p className="font-semibold">
                Angemeldet{handoffResult?.email ? ` als ${handoffResult.email}` : ''}!
              </p>
              <p className="mt-1 text-xs text-emerald-900">
                Kopiere den Login-Code, wechsle zurück in deine Smartphone-App und tippe dort auf{' '}
                <strong>„Code einfügen &amp; anmelden“</strong>. Danach bleibst du in der App
                dauerhaft angemeldet.
              </p>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="handoff-code-output"
                className="block text-xs font-semibold text-slate-700"
              >
                Dein Einmal-Login-Code
              </label>
              <textarea
                id="handoff-code-output"
                readOnly
                rows={3}
                value={handoffCode}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full p-3 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-300 rounded-xl resize-none select-all focus:outline-none focus:border-blue-700"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors cursor-pointer"
            >
              {copied ? (
                <Check className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{copied ? 'Login-Code kopiert — jetzt zurück zur App' : 'Login-Code kopieren'}</span>
            </button>

            <p className="text-[11px] text-slate-500 text-center">
              Der Code verlässt dein Gerät nicht und ist nur kurz gültig. Diesen Browser-Tab kannst
              du nach dem Einfügen schließen.
            </p>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            onClick={handleOpenWebApp}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-950 cursor-pointer py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Stattdessen Web-Ansicht öffnen</span>
          </button>
        </div>
      </main>
    </div>
  );
}

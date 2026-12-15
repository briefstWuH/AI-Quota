import { useState } from 'react';
import { Download, LogIn, Share, Smartphone, X } from 'lucide-react';
import { authEnvironment } from '../firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  userSignedIn?: boolean;
  onOpenBrowserLogin?: () => void;
}

export function PWAInstallButton({
  userSignedIn = false,
  onOpenBrowserLogin,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Inside Android WebView app: keep the app itself here; only jump to browser for Google Login
  if (authEnvironment.isAndroidWebView) {
    if (userSignedIn) {
      return null;
    }

    return (
      <section
        aria-label="Google-Anmeldung per Browser-Absprung"
        data-testid="webview-chrome-handoff"
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-start gap-3 min-w-0">
          <Smartphone className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-950">
              Google-Konto per Browser-Absprung verbinden
            </p>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              Die App bleibt auf deinem Smartphone — nur der einmalige Google-Login läuft kurz über
              den Browser.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenBrowserLogin}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Anmeldung starten</span>
        </button>
      </section>
    );
  }

  // Chromium / Android Chrome / Desktop install prompt
  if (isInstallable) {
    return (
      <section
        aria-label="App installieren"
        className="bg-white border border-slate-200 rounded-2xl p-4 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Smartphone className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
          <div className="text-sm text-slate-700 min-w-0">
            <span className="font-semibold text-slate-950">Auf dem Smartphone installieren</span>
            <span className="hidden sm:inline mx-2 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="block sm:inline text-xs sm:text-sm text-slate-600">
              Direkt vom Startbildschirm im Vollbild öffnen und offline nutzen.
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void install()}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>App installieren</span>
        </button>
      </section>
    );
  }

  // iOS Safari install guide
  if (isIOS) {
    return (
      <>
        <section
          aria-label="Auf iPhone oder iPad installieren"
          className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Smartphone className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-medium text-slate-800">
              Als App zum Home-Bildschirm hinzufügen
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Share className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Anleitung</span>
          </button>
        </section>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-heading"
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          >
            <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white p-6 pb-8 sm:pb-6 shadow-xl border border-slate-200">
              <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-4 sm:hidden" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3">
                <h3 id="ios-install-heading" className="text-base font-bold text-slate-950">
                  Auf iPhone / iPad installieren
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Anleitung schließen"
                  className="min-w-[44px] min-h-[44px] -mr-2 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2.5 text-sm text-slate-700 list-decimal list-inside">
                <li>
                  Tippe unten in Safari auf das <strong>Teilen</strong>-Symbol.
                </li>
                <li>
                  Wähle <strong>Zum Home-Bildschirm</strong> aus.
                </li>
                <li>
                  Tippe oben rechts auf <strong>Hinzufügen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Verstanden
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

import { AlertTriangle, Bell, BellOff, CheckCircle2 } from 'lucide-react';
import { ActiveWarning } from '../types/quota';
import {
  formatCountdownDe,
  formatResetTimeDe,
  getWindowShortLabelDe,
} from '../utils/quotaLogic';

interface WarningBannerProps {
  warnings: ActiveWarning[];
  nowMs: number;
  browserAlertsEnabled: boolean;
  notificationsSupported: boolean;
  onToggleBrowserAlerts: () => void;
}

export function WarningBanner({
  warnings,
  nowMs,
  browserAlertsEnabled,
  notificationsSupported,
  onToggleBrowserAlerts,
}: WarningBannerProps) {
  const hasCritical = warnings.some((w) => w.severity === 'critical');

  if (warnings.length === 0) {
    return (
      <section
        aria-label="Warnstatus"
        data-testid="warning-banner"
        className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4"
      >
        <div className="flex items-start sm:items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <div className="text-sm text-slate-700">
            <span className="font-semibold text-slate-900">Alle Kontingente im Normalbereich</span>
            <span className="hidden sm:inline mx-2 text-slate-300" aria-hidden="true">
              ·
            </span>
            <span className="block sm:inline text-xs sm:text-sm text-slate-600 sm:text-slate-700 mt-0.5 sm:mt-0">
              Kein 5-Stunden- oder 7-Tage-Kontingent liegt unter deiner Warnschwelle.
            </span>
          </div>
        </div>
        {notificationsSupported && (
          <button
            type="button"
            onClick={onToggleBrowserAlerts}
            aria-pressed={browserAlertsEnabled}
            className={`self-start sm:self-auto inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 text-xs font-medium rounded-xl sm:rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              browserAlertsEnabled
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {browserAlertsEnabled ? (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {browserAlertsEnabled
                ? 'Browser-Warnung aktiv'
                : 'Browser-Warnung aktivieren'}
            </span>
          </button>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Aktive Kontingent-Warnungen"
      role="region"
      aria-live="polite"
      data-testid="warning-banner"
      className={`rounded-2xl sm:rounded-xl border p-4 sm:px-5 sm:py-4 ${
        hasCritical
          ? 'bg-red-50/75 border-red-200'
          : 'bg-amber-50/80 border-amber-200'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-900/10">
        <div className="flex items-center gap-2.5">
          <AlertTriangle
            className={`w-5 h-5 shrink-0 ${
              hasCritical ? 'text-red-700' : 'text-amber-700'
            }`}
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold text-slate-950">
            {warnings.length === 1
              ? '1 Kontingent unter Warnschwelle'
              : `${warnings.length} Kontingente unter Warnschwelle`}
          </h2>
        </div>

        {notificationsSupported && (
          <button
            type="button"
            onClick={onToggleBrowserAlerts}
            aria-pressed={browserAlertsEnabled}
            className={`self-start sm:self-auto inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-xl sm:rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              browserAlertsEnabled
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            {browserAlertsEnabled ? (
              <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {browserAlertsEnabled
                ? 'Browser-Warnung aktiv'
                : 'Browser-Warnung aktivieren'}
            </span>
          </button>
        )}
      </div>

      <ul className="divide-y divide-slate-900/10 mt-1">
        {warnings.map((warning) => (
          <li
            key={warning.id}
            data-testid={`warning-item-${warning.id}`}
            className="py-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 text-sm"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span
                className={`font-semibold ${
                  warning.severity === 'critical' ? 'text-red-700' : 'text-amber-800'
                }`}
              >
                {warning.severity === 'critical' ? 'Kritisch' : 'Warnung'}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-950">{warning.trackTitle}</span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-700">{getWindowShortLabelDe(warning.windowKey)}</span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                {warning.remainingPct} % verbleibend
              </span>
              <span className="text-xs font-mono tabular-nums text-slate-600 whitespace-nowrap">
                (Schwelle: &lt; {warning.warnThresholdPct} %)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-700 font-mono tabular-nums shrink-0">
              <span className="whitespace-nowrap">
                Reset {formatResetTimeDe(warning.resetAt, nowMs)}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-slate-950 whitespace-nowrap">
                noch {formatCountdownDe(warning.msUntilReset)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

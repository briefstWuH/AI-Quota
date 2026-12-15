import { DashboardSummary, TRACK_METADATA } from '../types/quota';
import {
  formatCountdownDe,
  formatResetTimeDe,
  getWindowShortLabelDe,
} from '../utils/quotaLogic';

interface SummaryStripProps {
  summary: DashboardSummary;
  nowMs: number;
}

export function SummaryStrip({ summary, nowMs }: SummaryStripProps) {
  return (
    <section
      id="uebersicht"
      aria-label="Kennzahlen im Überblick"
      className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
    >
      {/* KPI 1: Active Warnings */}
      <div className="p-5">
        <p className="text-xs font-medium text-slate-500">Aktive Warnungen</p>
        <p
          data-testid="summary-warning-count"
          className={`mt-1.5 text-xl xl:text-2xl font-bold font-mono tabular-nums whitespace-nowrap ${
            summary.criticalCount > 0
              ? 'text-red-700'
              : summary.activeWarningCount > 0
                ? 'text-amber-700'
                : 'text-emerald-700'
          }`}
        >
          {summary.activeWarningCount}{' '}
          <span className="text-sm font-normal text-slate-500">
            / {summary.totalWindows} Fenster
          </span>
        </p>
        <p className="mt-1.5 text-xs text-slate-600">
          {summary.activeWarningCount === 0
            ? 'Alle Schwellenwerte eingehalten'
            : summary.criticalCount > 0
              ? `Davon ${summary.criticalCount} kritisch niedrig`
              : 'Unter eingestellter Warnschwelle'}
        </p>
      </div>

      {/* KPI 2: Next 5h Reset */}
      <div className="p-5">
        <p className="text-xs font-medium text-slate-500">Nächster 5-Stunden-Reset</p>
        {summary.next5hReset ? (
          <>
            <p className="mt-1.5 text-lg xl:text-xl font-bold font-mono tabular-nums text-slate-950 whitespace-nowrap leading-8">
              {formatCountdownDe(summary.next5hReset.msUntilReset)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.next5hReset.trackId].title}
              </span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {formatResetTimeDe(summary.next5hReset.resetAt, nowMs)}
              </span>
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-sm text-slate-500">Keine Daten</p>
        )}
      </div>

      {/* KPI 3: Next 7d Reset */}
      <div className="p-5">
        <p className="text-xs font-medium text-slate-500">Nächster 7-Tage-Reset</p>
        {summary.next7dReset ? (
          <>
            <p className="mt-1.5 text-lg xl:text-xl font-bold font-mono tabular-nums text-slate-950 whitespace-nowrap leading-8">
              {formatCountdownDe(summary.next7dReset.msUntilReset)}
            </p>
            <p className="mt-1.5 text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.next7dReset.trackId].title}
              </span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums">
                {formatResetTimeDe(summary.next7dReset.resetAt, nowMs)}
              </span>
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-sm text-slate-500">Keine Daten</p>
        )}
      </div>

      {/* KPI 4: Lowest Remaining Quota */}
      <div className="p-5">
        <p className="text-xs font-medium text-slate-500">Niedrigstes Kontingent</p>
        {summary.lowestWindow ? (
          <>
            <p
              className={`mt-1.5 text-xl xl:text-2xl font-bold font-mono tabular-nums whitespace-nowrap ${
                summary.lowestWindow.severity === 'critical'
                  ? 'text-red-700'
                  : summary.lowestWindow.severity === 'warning'
                    ? 'text-amber-700'
                    : 'text-slate-950'
              }`}
            >
              {summary.lowestWindow.remainingPct} %
            </p>
            <p className="mt-1.5 text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.lowestWindow.trackId].title}
              </span>
              <span className="mx-1.5 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>{getWindowShortLabelDe(summary.lowestWindow.windowKey)}</span>
            </p>
          </>
        ) : (
          <p className="mt-1.5 text-sm text-slate-500">Keine Daten</p>
        )}
      </div>
    </section>
  );
}

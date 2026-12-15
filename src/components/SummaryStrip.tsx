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
      className="bg-slate-200 border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden grid grid-cols-2 lg:grid-cols-4 gap-px"
    >
      {/* KPI 1: Active Warnings */}
      <div className="bg-white p-3 sm:p-5 min-w-0">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
          Aktive Warnungen
        </p>
        <p
          data-testid="summary-warning-count"
          className={`mt-1 sm:mt-1.5 text-lg sm:text-xl xl:text-2xl font-bold font-mono tabular-nums whitespace-nowrap ${
            summary.criticalCount > 0
              ? 'text-red-700'
              : summary.activeWarningCount > 0
                ? 'text-amber-700'
                : 'text-emerald-700'
          }`}
        >
          {summary.activeWarningCount}{' '}
          <span className="text-xs sm:text-sm font-normal text-slate-500">
            / {summary.totalWindows}
          </span>
        </p>
        <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-600 truncate">
          {summary.activeWarningCount === 0
            ? 'Alle Schwellenwerte ok'
            : summary.criticalCount > 0
              ? `Davon ${summary.criticalCount} kritisch`
              : 'Unter Warnschwelle'}
        </p>
      </div>

      {/* KPI 2: Next 5h Reset */}
      <div className="bg-white p-3 sm:p-5 min-w-0">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
          Nächster 5h-Reset
        </p>
        {summary.next5hReset ? (
          <>
            <p className="mt-1 sm:mt-1.5 text-[12px] sm:text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight sm:tracking-normal text-slate-950 sm:whitespace-nowrap leading-snug sm:leading-8">
              {formatCountdownDe(summary.next5hReset.msUntilReset)}
            </p>
            <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.next5hReset.trackId].title}
              </span>
              <span className="mx-1 text-slate-300" aria-hidden="true">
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
      <div className="bg-white p-3 sm:p-5 min-w-0">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
          Nächster 7-Tage-Reset
        </p>
        {summary.next7dReset ? (
          <>
            <p className="mt-1 sm:mt-1.5 text-[12px] sm:text-lg xl:text-xl font-bold font-mono tabular-nums tracking-tight sm:tracking-normal text-slate-950 sm:whitespace-nowrap leading-snug sm:leading-8">
              {formatCountdownDe(summary.next7dReset.msUntilReset)}
            </p>
            <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.next7dReset.trackId].title}
              </span>
              <span className="mx-1 text-slate-300" aria-hidden="true">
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
      <div className="bg-white p-3 sm:p-5 min-w-0">
        <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
          Niedrigstes Kontingent
        </p>
        {summary.lowestWindow ? (
          <>
            <p
              className={`mt-1 sm:mt-1.5 text-lg sm:text-xl xl:text-2xl font-bold font-mono tabular-nums whitespace-nowrap ${
                summary.lowestWindow.severity === 'critical'
                  ? 'text-red-700'
                  : summary.lowestWindow.severity === 'warning'
                    ? 'text-amber-700'
                    : 'text-slate-950'
              }`}
            >
              {summary.lowestWindow.remainingPct} %
            </p>
            <p className="mt-1 sm:mt-1.5 text-[11px] sm:text-xs text-slate-600 truncate">
              <span className="font-medium text-slate-800">
                {TRACK_METADATA[summary.lowestWindow.trackId].title}
              </span>
              <span className="mx-1 text-slate-300" aria-hidden="true">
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

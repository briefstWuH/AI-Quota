import { RotateCcw } from 'lucide-react';
import {
  QuotaWindowSnapshot,
  ScheduleFilter,
  TRACK_METADATA,
  TrackId,
  WindowKey,
} from '../types/quota';
import {
  formatCountdownDe,
  formatResetTimeDe,
  getSeverityLabelDe,
  getWindowShortLabelDe,
  sortAndFilterSchedule,
} from '../utils/quotaLogic';

interface ResetScheduleTableProps {
  snapshots: QuotaWindowSnapshot[];
  filter: ScheduleFilter;
  nowMs: number;
  onChangeFilter: (filter: ScheduleFilter) => void;
  onQuickReset: (trackId: TrackId, windowKey: WindowKey) => void;
}

export function ResetScheduleTable({
  snapshots,
  filter,
  nowMs,
  onChangeFilter,
  onQuickReset,
}: ResetScheduleTableProps) {
  const rows = sortAndFilterSchedule(snapshots, filter);
  const warningCount = snapshots.filter((s) => s.isWarningActive).length;

  const tabs: { key: ScheduleFilter; label: string }[] = [
    { key: 'all', label: `Alle (${snapshots.length})` },
    { key: '5h', label: 'Nur 5 Std. (4)' },
    { key: '7d', label: 'Nur 7 Tage (4)' },
    { key: 'warnings', label: `Nur Warnungen (${warningCount})` },
  ];

  return (
    <section
      id="reset-plan"
      aria-labelledby="reset-plan-heading"
      className="bg-white border border-slate-200 rounded-2xl sm:rounded-xl overflow-hidden scroll-mt-20"
    >
      <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 sm:gap-4">
        <div>
          <h2
            id="reset-plan-heading"
            className="text-lg font-bold text-slate-950 tracking-tight"
          >
            Reset-Zeitplan
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Alle 5-Stunden- und 7-Tage-Resets chronologisch nach dem nächsten Zeitpunkt sortiert.
          </p>
        </div>

        <div
          role="group"
          aria-label="Reset-Zeitplan filtern"
          className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl sm:rounded-lg w-full sm:w-auto sm:self-start md:self-auto"
        >
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onChangeFilter(tab.key)}
                aria-pressed={active}
                className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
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
      </div>

      {rows.length === 0 ? (
        <div
          data-testid="schedule-empty-state"
          className="px-6 py-12 text-center"
        >
          <p className="text-sm font-medium text-slate-900">
            Keine Einträge für diesen Filter
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Alle Kontingente liegen aktuell über ihren individuell eingestellten Warnschwellen.
          </p>
          <button
            type="button"
            onClick={() => onChangeFilter('all')}
            className="mt-4 min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl sm:rounded-lg transition-colors cursor-pointer"
          >
            Alle 8 Zeitfenster anzeigen
          </button>
        </div>
      ) : (
        <>
          {/* Smartphone-native stacked card list (< md) — zero horizontal scroll */}
          <ul
            data-testid="schedule-mobile-list"
            className="md:hidden divide-y divide-slate-100"
          >
            {rows.map((row) => {
              const meta = TRACK_METADATA[row.trackId];
              const severityColor =
                row.severity === 'critical'
                  ? 'text-red-700'
                  : row.severity === 'warning'
                    ? 'text-amber-700'
                    : row.severity === 'reset_due'
                      ? 'text-blue-700'
                      : 'text-emerald-700';

              return (
                <li
                  key={`mobile-${row.trackId}-${row.windowKey}`}
                  className="px-4 py-3.5 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-950 truncate">
                        {meta.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-1.5">
                        <span>{getWindowShortLabelDe(row.windowKey)}</span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className={`font-semibold ${severityColor}`}>
                          {getSeverityLabelDe(row.severity)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          Schwelle {row.alertEnabled ? `< ${row.warnThresholdPct} %` : 'Aus'}
                        </span>
                      </p>
                    </div>
                    <span
                      className={`text-base font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        row.severity === 'critical'
                          ? 'text-red-700'
                          : row.severity === 'warning'
                            ? 'text-amber-700'
                            : 'text-slate-950'
                      }`}
                    >
                      {row.remainingPct} %
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-xs font-mono tabular-nums min-w-0">
                      <p className="text-slate-600 truncate">
                        Reset: {formatResetTimeDe(row.resetAt, nowMs)}
                      </p>
                      <p className="font-semibold text-slate-950 mt-0.5">
                        noch {formatCountdownDe(row.msUntilReset)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onQuickReset(row.trackId, row.windowKey)}
                      aria-label={`${meta.title} ${getWindowShortLabelDe(row.windowKey)} auf 100 Prozent zurücksetzen`}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-950 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop 8-column tabular schedule (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th scope="col" className="py-3 pl-6 pr-4 whitespace-nowrap">
                    Kontingent
                  </th>
                  <th scope="col" className="py-3 px-4 whitespace-nowrap">
                    Fenster
                  </th>
                  <th scope="col" className="py-3 px-4 text-right whitespace-nowrap">
                    Verbleibend
                  </th>
                  <th scope="col" className="py-3 px-4 text-right whitespace-nowrap">
                    Warnschwelle
                  </th>
                  <th scope="col" className="py-3 px-4 whitespace-nowrap">
                    Status
                  </th>
                  <th scope="col" className="py-3 px-4 whitespace-nowrap">
                    Genauer Reset-Zeitpunkt
                  </th>
                  <th scope="col" className="py-3 px-4 text-right whitespace-nowrap">
                    Noch bis Reset
                  </th>
                  <th scope="col" className="py-3 pl-4 pr-6 text-right whitespace-nowrap">
                    Aktion
                  </th>
                </tr>
              </thead>
              <tbody
                data-testid="schedule-rows"
                className="divide-y divide-slate-100 text-sm"
              >
                {rows.map((row) => {
                  const meta = TRACK_METADATA[row.trackId];
                  const severityColor =
                    row.severity === 'critical'
                      ? 'text-red-700'
                      : row.severity === 'warning'
                        ? 'text-amber-700'
                        : row.severity === 'reset_due'
                          ? 'text-blue-700'
                          : 'text-emerald-700';

                  return (
                    <tr
                      key={`${row.trackId}-${row.windowKey}`}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 pl-6 pr-4 font-semibold text-slate-950 whitespace-nowrap">
                        {meta.title}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {getWindowShortLabelDe(row.windowKey)}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          row.severity === 'critical'
                            ? 'text-red-700'
                            : row.severity === 'warning'
                              ? 'text-amber-700'
                              : 'text-slate-950'
                        }`}
                      >
                        {row.remainingPct} %
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {row.alertEnabled ? `< ${row.warnThresholdPct} %` : 'Aus'}
                      </td>
                      <td className={`py-3.5 px-4 font-medium whitespace-nowrap ${severityColor}`}>
                        {getSeverityLabelDe(row.severity)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatResetTimeDe(row.resetAt, nowMs)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 whitespace-nowrap">
                        {formatCountdownDe(row.msUntilReset)}
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onQuickReset(row.trackId, row.windowKey)}
                          aria-label={`${meta.title} ${getWindowShortLabelDe(row.windowKey)} auf 100 Prozent zurücksetzen`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-950 rounded-md transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

import { useState, useEffect } from 'react';
import { Bell, BellOff, Clock, Minus, Plus, RotateCcw } from 'lucide-react';
import { QuotaTrack, TRACK_METADATA, WindowKey } from '../types/quota';
import {
  computeNextResetAt,
  evaluateWindowSnapshot,
  formatCountdownDe,
  formatResetTimeDe,
  getSeverityLabelDe,
  getWindowLabelDe,
  getWindowShortLabelDe,
  parseDateTimeLocalValue,
  sanitizePercentage,
  sanitizeThreshold,
  toDateTimeLocalValue,
} from '../utils/quotaLogic';

interface QuotaWindowRowProps {
  track: QuotaTrack;
  windowKey: WindowKey;
  nowMs: number;
  editing: boolean;
  onUpdateTrack: (patch: Partial<Omit<QuotaTrack, 'trackId'>>, immediate?: boolean) => void;
}

export function QuotaWindowRow({
  track,
  windowKey,
  nowMs,
  editing,
  onUpdateTrack,
}: QuotaWindowRowProps) {
  const is5h = windowKey === '5h';
  const meta = TRACK_METADATA[track.trackId];
  const snapshot = evaluateWindowSnapshot(track, windowKey, nowMs);

  const [dateInput, setDateInput] = useState(() => toDateTimeLocalValue(snapshot.resetAt));
  const [dateError, setDateError] = useState<string | null>(null);

  useEffect(() => {
    setDateInput(toDateTimeLocalValue(snapshot.resetAt));
    setDateError(null);
  }, [snapshot.resetAt]);

  const setRemaining = (value: number, immediate = false) => {
    const clean = sanitizePercentage(value);
    onUpdateTrack(is5h ? { remaining5h: clean } : { remaining7d: clean }, immediate);
  };

  const setThreshold = (value: number, immediate = false) => {
    const clean = sanitizeThreshold(value);
    onUpdateTrack(is5h ? { warnThreshold5h: clean } : { warnThreshold7d: clean }, immediate);
  };

  const toggleAlert = () => {
    const next = !snapshot.alertEnabled;
    onUpdateTrack(is5h ? { alertEnabled5h: next } : { alertEnabled7d: next }, true);
  };

  const handleResetWindowNow = () => {
    const nextResetAt = computeNextResetAt(windowKey, Date.now());
    onUpdateTrack(
      is5h
        ? { remaining5h: 100, resetAt5h: nextResetAt }
        : { remaining7d: 100, resetAt7d: nextResetAt },
      true,
    );
  };

  const handleDateChange = (raw: string) => {
    setDateInput(raw);
    const parsed = parseDateTimeLocalValue(raw);
    if (parsed === null) {
      setDateError('Bitte gültiges Datum und Uhrzeit eingeben.');
      return;
    }
    setDateError(null);
    onUpdateTrack(is5h ? { resetAt5h: parsed } : { resetAt7d: parsed }, true);
  };

  const barColorClass =
    snapshot.severity === 'critical'
      ? 'bg-red-600'
      : snapshot.severity === 'warning'
        ? 'bg-amber-500'
        : snapshot.severity === 'reset_due'
          ? 'bg-blue-600'
          : 'bg-emerald-600';

  const statusTextClass =
    snapshot.severity === 'critical'
      ? 'text-red-700'
      : snapshot.severity === 'warning'
        ? 'text-amber-700'
        : snapshot.severity === 'reset_due'
          ? 'text-blue-700'
          : 'text-emerald-700';

  const windowShort = getWindowShortLabelDe(windowKey);
  const thresholdInputId = `threshold-${track.trackId}-${windowKey}`;
  const remainingInputId = `remaining-${track.trackId}-${windowKey}`;
  const resetInputId = `reset-${track.trackId}-${windowKey}`;

  return (
    <div
      data-testid={`window-${track.trackId}-${windowKey}`}
      data-severity={snapshot.severity}
      className="py-5 first:pt-4 last:pb-0"
    >
      {/* Top row: Window title + status label + remaining % */}
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex items-center gap-2 min-w-0">
          <h4 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            {getWindowLabelDe(windowKey)}
          </h4>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span
            data-testid={`status-${track.trackId}-${windowKey}`}
            className={`text-xs font-semibold whitespace-nowrap ${statusTextClass}`}
          >
            {getSeverityLabelDe(snapshot.severity)}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5 shrink-0">
          <span
            data-testid={`remaining-${track.trackId}-${windowKey}`}
            className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
              snapshot.severity === 'critical'
                ? 'text-red-700'
                : snapshot.severity === 'warning'
                  ? 'text-amber-700'
                  : 'text-slate-950'
            }`}
          >
            {snapshot.remainingPct} %
          </span>
          <span className="text-xs text-slate-500">frei</span>
        </div>
      </div>

      {/* Quota progress bar with threshold marker tick */}
      <div className="mt-3 relative">
        <div
          className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden"
          role="progressbar"
          aria-label={`${meta.title} ${windowShort} verbleibendes Kontingent`}
          aria-valuenow={snapshot.remainingPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full rounded-full transition-transform duration-200 origin-left ${barColorClass}`}
            style={{ transform: `scaleX(${snapshot.remainingPct / 100})` }}
          />
        </div>

        {/* Threshold marker tick */}
        {snapshot.alertEnabled && (
          <div
            aria-hidden="true"
            title={`Warnschwelle: ${snapshot.warnThresholdPct} %`}
            className="absolute -top-1 h-4.5 w-0.5 bg-slate-900 pointer-events-none"
            style={{ left: `${snapshot.warnThresholdPct}%` }}
          />
        )}
      </div>

      {/* Reset exact date/time + live countdown */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs">
        <div className="flex items-center gap-1.5 text-slate-600">
          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span>Reset:</span>
          <span
            data-testid={`reset-exact-${track.trackId}-${windowKey}`}
            className="font-mono tabular-nums font-medium text-slate-800"
          >
            {formatResetTimeDe(snapshot.resetAt, nowMs)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid={`countdown-${track.trackId}-${windowKey}`}
            className="font-mono tabular-nums font-semibold text-slate-900"
          >
            {snapshot.isResetDue
              ? 'Reset fällig'
              : `noch ${formatCountdownDe(snapshot.msUntilReset)}`}
          </span>
          {snapshot.isResetDue && (
            <button
              type="button"
              onClick={handleResetWindowNow}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Auf 100 %
            </button>
          )}
        </div>
      </div>

      {/* Always-accessible inline individual warning threshold control */}
      <div className="mt-3.5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleAlert}
            aria-pressed={snapshot.alertEnabled}
            aria-label={`Warnung für ${meta.title} ${windowShort} ${
              snapshot.alertEnabled ? 'deaktivieren' : 'aktivieren'
            }`}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium rounded-lg sm:rounded-md border transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
              snapshot.alertEnabled
                ? 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600'
            }`}
          >
            {snapshot.alertEnabled ? (
              <Bell className="w-3.5 h-3.5 text-slate-700" aria-hidden="true" />
            ) : (
              <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{snapshot.alertEnabled ? 'Warnung aktiv' : 'Warnung aus'}</span>
          </button>

          <label htmlFor={thresholdInputId} className="text-xs text-slate-500 whitespace-nowrap">
            Warnen unter
          </label>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-1">
          <button
            type="button"
            onClick={() => setThreshold(snapshot.warnThresholdPct - 5, true)}
            disabled={!snapshot.alertEnabled || snapshot.warnThresholdPct <= 1}
            aria-label={`Warnschwelle ${windowShort} für ${meta.title} um 5 Prozent senken`}
            className="w-11 h-11 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg sm:rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Minus className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>

          <div className="relative flex items-center">
            <input
              id={thresholdInputId}
              type="number"
              inputMode="numeric"
              min={1}
              max={95}
              step={1}
              disabled={!snapshot.alertEnabled}
              value={snapshot.warnThresholdPct}
              aria-label={`Warnschwelle ${windowShort} für ${meta.title} in Prozent`}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) {
                  setThreshold(parsed, false);
                }
              }}
              onBlur={() => setThreshold(snapshot.warnThresholdPct, true)}
              className="w-18 sm:w-16 h-11 sm:h-8 pl-2 pr-6 text-right text-base sm:text-xs font-mono tabular-nums font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg sm:rounded-md focus:border-blue-700 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
            />
            <span
              className="absolute right-2 text-xs font-mono text-slate-400 pointer-events-none"
              aria-hidden="true"
            >
              %
            </span>
          </div>

          <button
            type="button"
            onClick={() => setThreshold(snapshot.warnThresholdPct + 5, true)}
            disabled={!snapshot.alertEnabled || snapshot.warnThresholdPct >= 95}
            aria-label={`Warnschwelle ${windowShort} für ${meta.title} um 5 Prozent erhöhen`}
            className="w-11 h-11 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg sm:rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Expandable inline editor for remaining % and exact reset timestamp */}
      {editing && (
        <div className="mt-4 pt-4 border-t border-dashed border-slate-200 space-y-4 sm:space-y-3.5">
          {/* Remaining quota slider + quick steppers */}
          <div className="space-y-2.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={remainingInputId} className="text-xs font-medium text-slate-700">
                Aktueller Stand ({windowShort})
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRemaining(snapshot.remainingPct - 10, true)}
                  aria-label={`Stand ${windowShort} für ${meta.title} um 10 Prozent verringern`}
                  className="min-h-[40px] sm:min-h-0 px-3 sm:px-2 py-1.5 sm:py-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg sm:rounded cursor-pointer transition-colors"
                >
                  −10 %
                </button>
                <button
                  type="button"
                  onClick={() => setRemaining(snapshot.remainingPct + 10, true)}
                  aria-label={`Stand ${windowShort} für ${meta.title} um 10 Prozent erhöhen`}
                  className="min-h-[40px] sm:min-h-0 px-3 sm:px-2 py-1.5 sm:py-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg sm:rounded cursor-pointer transition-colors"
                >
                  +10 %
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={snapshot.remainingPct}
                aria-label={`Regler für verbleibendes ${windowShort}-Kontingent bei ${meta.title}`}
                onChange={(e) => setRemaining(Number(e.target.value), false)}
                onMouseUp={() => setRemaining(snapshot.remainingPct, true)}
                onTouchEnd={() => setRemaining(snapshot.remainingPct, true)}
                className="quota-slider flex-1"
              />
              <div className="relative flex items-center shrink-0">
                <input
                  id={remainingInputId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  value={snapshot.remainingPct}
                  aria-label={`Verbleibendes ${windowShort}-Kontingent für ${meta.title} in Prozent`}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed)) {
                      setRemaining(parsed, false);
                    }
                  }}
                  onBlur={() => setRemaining(snapshot.remainingPct, true)}
                  className="w-18 sm:w-16 h-11 sm:h-8 pl-2 pr-6 text-right text-base sm:text-xs font-mono tabular-nums font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg sm:rounded-md focus:border-blue-700 focus:outline-none"
                />
                <span
                  className="absolute right-2 text-xs font-mono text-slate-400 pointer-events-none"
                  aria-hidden="true"
                >
                  %
                </span>
              </div>
            </div>
          </div>

          {/* Exact reset datetime picker + one-click reset */}
          <div className="space-y-1.5">
            <label htmlFor={resetInputId} className="block text-xs font-medium text-slate-700">
              Genauer Reset-Zeitpunkt ({windowShort})
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                id={resetInputId}
                type="datetime-local"
                value={dateInput}
                onChange={(e) => handleDateChange(e.target.value)}
                className="flex-1 h-11 sm:h-9 px-3 sm:px-2.5 text-sm sm:text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-lg sm:rounded-md focus:border-blue-700 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleResetWindowNow}
                aria-label={`${meta.title} ${windowShort} jetzt auf 100 Prozent zurücksetzen`}
                className="inline-flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3.5 sm:px-3 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg sm:rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>100 % · +{windowShort}</span>
              </button>
            </div>
            {dateError && (
              <p role="alert" className="text-xs text-red-700">
                {dateError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

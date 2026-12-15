import { useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import { QuotaTrack, TRACK_METADATA } from '../types/quota';
import { evaluateWindowSnapshot } from '../utils/quotaLogic';
import { QuotaWindowRow } from './QuotaWindowRow';

interface QuotaTrackCardProps {
  track: QuotaTrack;
  nowMs: number;
  onUpdateTrack: (patch: Partial<Omit<QuotaTrack, 'trackId'>>, immediate?: boolean) => void;
}

export function QuotaTrackCard({
  track,
  nowMs,
  onUpdateTrack,
}: QuotaTrackCardProps) {
  const [editing, setEditing] = useState(false);
  const meta = TRACK_METADATA[track.trackId];

  const snap5h = evaluateWindowSnapshot(track, '5h', nowMs);
  const snap7d = evaluateWindowSnapshot(track, '7d', nowMs);
  const hasCritical = snap5h.severity === 'critical' || snap7d.severity === 'critical';
  const hasWarning = snap5h.isWarningActive || snap7d.isWarningActive;

  const borderClass = hasCritical
    ? 'border-red-300'
    : hasWarning
      ? 'border-amber-300'
      : 'border-slate-200';

  return (
    <article
      data-testid={`track-card-${track.trackId}`}
      className={`bg-white border ${borderClass} rounded-2xl sm:rounded-xl p-4 sm:p-6 flex flex-col justify-between transition-colors`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-3 sm:gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <h3 className="text-base sm:text-lg font-bold text-slate-950 tracking-tight truncate">
            {meta.title}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>{meta.providerName}</span>
            <span aria-hidden="true">·</span>
            <span>{meta.modelBadge}</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-700 font-medium">{track.planLabel}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setEditing((prev) => !prev)}
          aria-expanded={editing}
          aria-label={
            editing
              ? `Bearbeitung für ${meta.title} abschließen`
              : `Stand und Reset-Zeiten für ${meta.title} bearbeiten`
          }
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-medium rounded-xl sm:rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
            editing
              ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50 hover:text-slate-950'
          }`}
        >
          {editing ? (
            <>
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fertig</span>
            </>
          ) : (
            <>
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Stand anpassen</span>
            </>
          )}
        </button>
      </div>

      {/* Optional plan label input when in edit mode */}
      {editing && (
        <div className="pt-4 pb-3 border-b border-slate-100">
          <label
            htmlFor={`plan-${track.trackId}`}
            className="block text-xs font-medium text-slate-600 mb-1.5"
          >
            Tarif / Bezeichnung
          </label>
          <input
            id={`plan-${track.trackId}`}
            type="text"
            maxLength={64}
            value={track.planLabel}
            onChange={(e) => onUpdateTrack({ planLabel: e.target.value }, false)}
            onBlur={() => onUpdateTrack({ planLabel: track.planLabel }, true)}
            className="w-full h-11 sm:h-9 px-3 text-base sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-lg sm:rounded-md focus:border-blue-700 focus:outline-none"
          />
        </div>
      )}

      {/* 5h and 7d Quota Windows separated by hairline divider */}
      <div className="divide-y divide-slate-200">
        <QuotaWindowRow
          track={track}
          windowKey="5h"
          nowMs={nowMs}
          editing={editing}
          onUpdateTrack={onUpdateTrack}
        />
        <QuotaWindowRow
          track={track}
          windowKey="7d"
          nowMs={nowMs}
          editing={editing}
          onUpdateTrack={onUpdateTrack}
        />
      </div>
    </article>
  );
}

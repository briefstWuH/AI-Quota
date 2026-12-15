import {
  ActiveWarning,
  BLUEPRINT_LIMITS,
  DashboardSummary,
  QuotaSeverity,
  QuotaTrack,
  QuotaWindowSnapshot,
  ScheduleFilter,
  TRACK_METADATA,
  TRACK_ORDER,
  TrackId,
  WindowKey,
} from '../types/quota';

export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sanitizePercentage(value: number): number {
  return Math.round(clampNumber(value, BLUEPRINT_LIMITS.REMAINING_MIN, BLUEPRINT_LIMITS.REMAINING_MAX));
}

export function sanitizeThreshold(value: number): number {
  return Math.round(clampNumber(value, BLUEPRINT_LIMITS.THRESHOLD_MIN, BLUEPRINT_LIMITS.THRESHOLD_MAX));
}

export function sanitizeEpochMs(value: number, fallbackMs: number): number {
  if (!Number.isFinite(value)) {
    return clampNumber(Math.round(fallbackMs), BLUEPRINT_LIMITS.EPOCH_MS_MIN, BLUEPRINT_LIMITS.EPOCH_MS_MAX);
  }
  return Math.round(clampNumber(value, BLUEPRINT_LIMITS.EPOCH_MS_MIN, BLUEPRINT_LIMITS.EPOCH_MS_MAX));
}

export function sanitizePlanLabel(label: string, trackId: TrackId): string {
  const trimmed = label.trim().slice(0, BLUEPRINT_LIMITS.PLAN_LABEL_MAX);
  return trimmed.length > 0 ? trimmed : TRACK_METADATA[trackId].defaultPlanLabel;
}

export function sanitizeQuotaTrack(track: QuotaTrack, nowMs: number = Date.now()): QuotaTrack {
  return {
    trackId: track.trackId,
    planLabel: sanitizePlanLabel(track.planLabel, track.trackId),
    remaining5h: sanitizePercentage(track.remaining5h),
    warnThreshold5h: sanitizeThreshold(track.warnThreshold5h),
    alertEnabled5h: Boolean(track.alertEnabled5h),
    resetAt5h: sanitizeEpochMs(track.resetAt5h, nowMs + FIVE_HOURS_MS),
    remaining7d: sanitizePercentage(track.remaining7d),
    warnThreshold7d: sanitizeThreshold(track.warnThreshold7d),
    alertEnabled7d: Boolean(track.alertEnabled7d),
    resetAt7d: sanitizeEpochMs(track.resetAt7d, nowMs + SEVEN_DAYS_MS),
  };
}

/**
 * Deterministic seed quotas grounded around a reference timestamp (`nowMs`).
 * Includes realistic levels and two active warnings so threshold alerts & countdowns
 * are immediately understandable on first load.
 */
export function createDefaultTracks(nowMs: number = Date.now()): Record<TrackId, QuotaTrack> {
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  return {
    claude: {
      trackId: 'claude',
      planLabel: 'Claude Max',
      remaining5h: 38,
      warnThreshold5h: 25,
      alertEnabled5h: true,
      resetAt5h: nowMs + 2 * hour + 18 * minute,
      remaining7d: 64,
      warnThreshold7d: 20,
      alertEnabled7d: true,
      resetAt7d: nowMs + 3 * day + 9 * hour + 15 * minute,
    },
    codex: {
      trackId: 'codex',
      planLabel: 'Codex Pro',
      remaining5h: 72,
      warnThreshold5h: 30,
      alertEnabled5h: true,
      resetAt5h: nowMs + 3 * hour + 42 * minute,
      remaining7d: 18,
      warnThreshold7d: 25,
      alertEnabled7d: true,
      resetAt7d: nowMs + 1 * day + 14 * hour + 30 * minute,
    },
    antigravity_gemini: {
      trackId: 'antigravity_gemini',
      planLabel: 'Gemini Pro / Flash',
      remaining5h: 84,
      warnThreshold5h: 20,
      alertEnabled5h: true,
      resetAt5h: nowMs + 4 * hour + 11 * minute,
      remaining7d: 57,
      warnThreshold7d: 20,
      alertEnabled7d: true,
      resetAt7d: nowMs + 5 * day + 6 * hour + 45 * minute,
    },
    antigravity_claude: {
      trackId: 'antigravity_claude',
      planLabel: 'Claude Sonnet / Opus',
      remaining5h: 14,
      warnThreshold5h: 25,
      alertEnabled5h: true,
      resetAt5h: nowMs + 1 * hour + 6 * minute,
      remaining7d: 41,
      warnThreshold7d: 20,
      alertEnabled7d: true,
      resetAt7d: nowMs + 2 * day + 19 * hour + 5 * minute,
    },
  };
}

export function evaluateWindowSnapshot(
  track: QuotaTrack,
  windowKey: WindowKey,
  nowMs: number,
): QuotaWindowSnapshot {
  const is5h = windowKey === '5h';
  const remainingPct = sanitizePercentage(is5h ? track.remaining5h : track.remaining7d);
  const warnThresholdPct = sanitizeThreshold(is5h ? track.warnThreshold5h : track.warnThreshold7d);
  const alertEnabled = is5h ? track.alertEnabled5h : track.alertEnabled7d;
  const resetAt = is5h ? track.resetAt5h : track.resetAt7d;
  const msUntilReset = Math.max(0, resetAt - nowMs);
  const isResetDue = resetAt <= nowMs;

  let severity: QuotaSeverity = 'normal';
  let isWarningActive = false;

  if (isResetDue) {
    severity = 'reset_due';
  } else if (alertEnabled && remainingPct < warnThresholdPct) {
    isWarningActive = true;
    const criticalCutoff = Math.max(5, Math.floor(warnThresholdPct / 2));
    severity = remainingPct <= criticalCutoff ? 'critical' : 'warning';
  }

  return {
    trackId: track.trackId,
    windowKey,
    remainingPct,
    warnThresholdPct,
    alertEnabled,
    resetAt,
    msUntilReset,
    severity,
    isWarningActive,
    isResetDue,
  };
}

export function collectAllWindowSnapshots(
  tracks: Record<TrackId, QuotaTrack>,
  nowMs: number,
): QuotaWindowSnapshot[] {
  const list: QuotaWindowSnapshot[] = [];
  for (const trackId of TRACK_ORDER) {
    const track = tracks[trackId];
    if (!track) continue;
    list.push(evaluateWindowSnapshot(track, '5h', nowMs));
    list.push(evaluateWindowSnapshot(track, '7d', nowMs));
  }
  return list;
}

export function getActiveWarnings(
  tracks: Record<TrackId, QuotaTrack>,
  nowMs: number,
): ActiveWarning[] {
  const snapshots = collectAllWindowSnapshots(tracks, nowMs);
  const warnings: ActiveWarning[] = [];

  for (const snap of snapshots) {
    if (!snap.isWarningActive) continue;
    warnings.push({
      id: `${snap.trackId}_${snap.windowKey}`,
      trackId: snap.trackId,
      trackTitle: TRACK_METADATA[snap.trackId].title,
      windowKey: snap.windowKey,
      remainingPct: snap.remainingPct,
      warnThresholdPct: snap.warnThresholdPct,
      severity: snap.severity === 'critical' ? 'critical' : 'warning',
      resetAt: snap.resetAt,
      msUntilReset: snap.msUntilReset,
    });
  }

  return warnings.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'critical' ? -1 : 1;
    }
    if (a.remainingPct !== b.remainingPct) {
      return a.remainingPct - b.remainingPct;
    }
    return a.msUntilReset - b.msUntilReset;
  });
}

export function computeDashboardSummary(
  tracks: Record<TrackId, QuotaTrack>,
  nowMs: number,
): DashboardSummary {
  const snapshots = collectAllWindowSnapshots(tracks, nowMs);
  const activeWarnings = snapshots.filter((s) => s.isWarningActive);
  const criticalCount = activeWarnings.filter((s) => s.severity === 'critical').length;

  const upcoming5h = snapshots
    .filter((s) => s.windowKey === '5h')
    .sort((a, b) => a.resetAt - b.resetAt)[0] ?? null;

  const upcoming7d = snapshots
    .filter((s) => s.windowKey === '7d')
    .sort((a, b) => a.resetAt - b.resetAt)[0] ?? null;

  const lowestWindow = [...snapshots].sort((a, b) => {
    if (a.remainingPct !== b.remainingPct) return a.remainingPct - b.remainingPct;
    return a.msUntilReset - b.msUntilReset;
  })[0] ?? null;

  return {
    activeWarningCount: activeWarnings.length,
    criticalCount,
    totalWindows: snapshots.length,
    next5hReset: upcoming5h,
    next7dReset: upcoming7d,
    lowestWindow,
  };
}

export function sortAndFilterSchedule(
  snapshots: QuotaWindowSnapshot[],
  filter: ScheduleFilter,
): QuotaWindowSnapshot[] {
  const filtered = snapshots.filter((snap) => {
    if (filter === '5h') return snap.windowKey === '5h';
    if (filter === '7d') return snap.windowKey === '7d';
    if (filter === 'warnings') return snap.isWarningActive;
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (a.resetAt !== b.resetAt) return a.resetAt - b.resetAt;
    return a.remainingPct - b.remainingPct;
  });
}

export function computeNextResetAt(windowKey: WindowKey, fromMs: number = Date.now()): number {
  const delta = windowKey === '5h' ? FIVE_HOURS_MS : SEVEN_DAYS_MS;
  return sanitizeEpochMs(fromMs + delta, fromMs + delta);
}

/**
 * Formats remaining duration in crisp German notation.
 * Examples:
 * - >= 1 day: "2 Tg. 14 Std. 05 Min."
 * - >= 1 hour: "2 Std. 18 Min. 09 Sek."
 * - < 1 hour: "42 Min. 15 Sek."
 * - <= 0: "Reset fällig"
 */
export function formatCountdownDe(msUntilReset: number): string {
  if (!Number.isFinite(msUntilReset) || msUntilReset <= 0) {
    return 'Reset fällig';
  }

  const totalSeconds = Math.floor(msUntilReset / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');

  if (days > 0) {
    return `${days} Tg. ${pad(hours)} Std. ${pad(minutes)} Min.`;
  }
  if (hours > 0) {
    return `${hours} Std. ${pad(minutes)} Min. ${pad(seconds)} Sek.`;
  }
  if (minutes > 0) {
    return `${minutes} Min. ${pad(seconds)} Sek.`;
  }
  return `${seconds} Sek.`;
}

/**
 * Formats an exact reset timestamp in German 24-hour style:
 * - Same local day: "Heute, 16:45 Uhr"
 * - Next local day: "Morgen, 08:30 Uhr"
 * - Further out: "Fr., 18.12., 19:00 Uhr"
 */
export function formatResetTimeDe(resetAtMs: number, nowMs: number = Date.now()): string {
  const target = new Date(resetAtMs);
  const now = new Date(nowMs);

  const timeStr = target.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const dayDiff = Math.round((startOfTarget - startOfToday) / (24 * 60 * 60 * 1000));

  if (dayDiff === 0) {
    return `Heute, ${timeStr} Uhr`;
  }
  if (dayDiff === 1) {
    return `Morgen, ${timeStr} Uhr`;
  }
  if (dayDiff === -1) {
    return `Gestern, ${timeStr} Uhr`;
  }

  const weekday = target.toLocaleDateString('de-DE', { weekday: 'short' });
  const day = String(target.getDate()).padStart(2, '0');
  const month = String(target.getMonth() + 1).padStart(2, '0');
  return `${weekday}, ${day}.${month}., ${timeStr} Uhr`;
}

/**
 * Converts epoch ms into local `YYYY-MM-DDTHH:mm` string for `<input type="datetime-local">`.
 */
export function toDateTimeLocalValue(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Parses a `datetime-local` string back to sanitized epoch ms, returning null if invalid.
 */
export function parseDateTimeLocalValue(value: string): number | null {
  if (!value || value.trim().length === 0) return null;
  const parsed = new Date(value).getTime();
  if (!Number.isFinite(parsed)) return null;
  if (parsed < BLUEPRINT_LIMITS.EPOCH_MS_MIN || parsed > BLUEPRINT_LIMITS.EPOCH_MS_MAX) {
    return null;
  }
  return parsed;
}

export function getWindowLabelDe(windowKey: WindowKey): string {
  return windowKey === '5h' ? '5-Stunden-Fenster' : '7-Tage-Fenster';
}

export function getWindowShortLabelDe(windowKey: WindowKey): string {
  return windowKey === '5h' ? '5 Std.' : '7 Tage';
}

export function getSeverityLabelDe(severity: QuotaSeverity): string {
  switch (severity) {
    case 'critical':
      return 'Kritisch';
    case 'warning':
      return 'Warnung';
    case 'reset_due':
      return 'Reset fällig';
    default:
      return 'Normal';
  }
}

export function updateTrackField(
  tracks: Record<TrackId, QuotaTrack>,
  trackId: TrackId,
  patch: Partial<Omit<QuotaTrack, 'trackId'>>,
  nowMs: number = Date.now(),
): Record<TrackId, QuotaTrack> {
  const existing = tracks[trackId];
  if (!existing) return tracks;
  const merged = sanitizeQuotaTrack(
    {
      ...existing,
      ...patch,
      trackId,
    },
    nowMs,
  );
  return {
    ...tracks,
    [trackId]: merged,
  };
}

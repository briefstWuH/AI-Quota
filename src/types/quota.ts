export type TrackId = 'claude' | 'codex' | 'antigravity_gemini' | 'antigravity_claude';

export type ProviderGroup = 'claude' | 'codex' | 'antigravity';

export type WindowKey = '5h' | '7d';

export type QuotaSeverity = 'normal' | 'warning' | 'critical' | 'reset_due';

export type ScheduleFilter = 'all' | '5h' | '7d' | 'warnings';

export interface QuotaTrackMeta {
  id: TrackId;
  providerGroup: ProviderGroup;
  title: string;
  subtitle: string;
  providerName: string;
  modelBadge: string;
  defaultPlanLabel: string;
}

export interface QuotaTrack {
  trackId: TrackId;
  planLabel: string;
  remaining5h: number;
  warnThreshold5h: number;
  alertEnabled5h: boolean;
  resetAt5h: number;
  remaining7d: number;
  warnThreshold7d: number;
  alertEnabled7d: boolean;
  resetAt7d: number;
}

export interface QuotaWindowSnapshot {
  trackId: TrackId;
  windowKey: WindowKey;
  remainingPct: number;
  warnThresholdPct: number;
  alertEnabled: boolean;
  resetAt: number;
  msUntilReset: number;
  severity: QuotaSeverity;
  isWarningActive: boolean;
  isResetDue: boolean;
}

export interface ActiveWarning {
  id: string;
  trackId: TrackId;
  trackTitle: string;
  windowKey: WindowKey;
  remainingPct: number;
  warnThresholdPct: number;
  severity: 'warning' | 'critical';
  resetAt: number;
  msUntilReset: number;
}

export interface DashboardSummary {
  activeWarningCount: number;
  criticalCount: number;
  totalWindows: number;
  next5hReset: QuotaWindowSnapshot | null;
  next7dReset: QuotaWindowSnapshot | null;
  lowestWindow: QuotaWindowSnapshot | null;
}

/**
 * Verbatim validation constants synchronized with firebase-blueprint.json
 */
export const BLUEPRINT_LIMITS = {
  OWNER_ID_MAX: 128,
  OWNER_ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  TRACK_ID_PATTERN: /^[a-z_]+$/,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 254,
  PLAN_LABEL_MAX: 64,
  REMAINING_MIN: 0,
  REMAINING_MAX: 100,
  THRESHOLD_MIN: 1,
  THRESHOLD_MAX: 95,
  EPOCH_MS_MIN: 1700000000000,
  EPOCH_MS_MAX: 4102444800000,
} as const;

export const TRACK_ORDER: readonly TrackId[] = [
  'claude',
  'codex',
  'antigravity_gemini',
  'antigravity_claude',
] as const;

export const TRACK_METADATA: Record<TrackId, QuotaTrackMeta> = {
  claude: {
    id: 'claude',
    providerGroup: 'claude',
    title: 'Claude',
    subtitle: 'Anthropic Direkt-Kontingent',
    providerName: 'Anthropic',
    modelBadge: 'Sonnet / Opus',
    defaultPlanLabel: 'Claude Max',
  },
  codex: {
    id: 'codex',
    providerGroup: 'codex',
    title: 'Codex',
    subtitle: 'OpenAI Coding-Kontingent',
    providerName: 'OpenAI',
    modelBadge: 'Codex / GPT-5',
    defaultPlanLabel: 'ChatGPT Plus / Pro',
  },
  antigravity_gemini: {
    id: 'antigravity_gemini',
    providerGroup: 'antigravity',
    title: 'Antigravity · Gemini',
    subtitle: 'Gemini-Modelle in Antigravity',
    providerName: 'Antigravity',
    modelBadge: 'Gemini-Kontingent',
    defaultPlanLabel: 'Gemini Pro / Flash',
  },
  antigravity_claude: {
    id: 'antigravity_claude',
    providerGroup: 'antigravity',
    title: 'Antigravity · Claude',
    subtitle: 'Claude-Modelle in Antigravity',
    providerName: 'Antigravity',
    modelBadge: 'Claude-Kontingent',
    defaultPlanLabel: 'Claude Sonnet / Opus',
  },
};

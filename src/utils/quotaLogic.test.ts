import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIVE_HOURS_MS,
  SEVEN_DAYS_MS,
  collectAllWindowSnapshots,
  computeDashboardSummary,
  computeNextResetAt,
  createDefaultTracks,
  evaluateWindowSnapshot,
  formatCountdownDe,
  formatResetTimeDe,
  getActiveWarnings,
  parseDateTimeLocalValue,
  sanitizeQuotaTrack,
  sortAndFilterSchedule,
  toDateTimeLocalValue,
  updateTrackField,
} from './quotaLogic';

const BASE_TIME = new Date(2026, 11, 14, 14, 0, 0, 0).getTime();

test('default tracks include Claude, Codex, and split Antigravity Gemini & Claude', () => {
  const tracks = createDefaultTracks(BASE_TIME);
  assert.deepEqual(Object.keys(tracks), [
    'claude',
    'codex',
    'antigravity_gemini',
    'antigravity_claude',
  ]);
  assert.equal(tracks.antigravity_gemini.trackId, 'antigravity_gemini');
  assert.equal(tracks.antigravity_claude.trackId, 'antigravity_claude');
});

test('window evaluation distinguishes normal, warning, critical, and muted alerts', () => {
  const tracks = createDefaultTracks(BASE_TIME);
  const sample = {
    ...tracks.claude,
    remaining5h: 25,
    warnThreshold5h: 25,
    alertEnabled5h: true,
    resetAt5h: BASE_TIME + FIVE_HOURS_MS,
  };

  assert.equal(evaluateWindowSnapshot(sample, '5h', BASE_TIME).severity, 'normal');
  assert.equal(
    evaluateWindowSnapshot({ ...sample, remaining5h: 24 }, '5h', BASE_TIME).severity,
    'warning',
  );
  assert.equal(
    evaluateWindowSnapshot({ ...sample, remaining5h: 10 }, '5h', BASE_TIME).severity,
    'critical',
  );
  assert.equal(
    evaluateWindowSnapshot({ ...sample, remaining5h: 5, alertEnabled5h: false }, '5h', BASE_TIME)
      .isWarningActive,
    false,
  );
});

test('window evaluation flags reset_due when resetAt has elapsed', () => {
  const tracks = createDefaultTracks(BASE_TIME);
  const due = evaluateWindowSnapshot(
    { ...tracks.codex, resetAt5h: BASE_TIME - 1000, remaining5h: 5 },
    '5h',
    BASE_TIME,
  );
  assert.equal(due.isResetDue, true);
  assert.equal(due.severity, 'reset_due');
  assert.equal(due.msUntilReset, 0);
});

test('5h and 7d threshold updates remain isolated across tracks and windows', () => {
  const initial = createDefaultTracks(BASE_TIME);
  const step1 = updateTrackField(initial, 'claude', { warnThreshold5h: 45 }, BASE_TIME);
  assert.equal(step1.claude.warnThreshold5h, 45);
  assert.equal(step1.claude.warnThreshold7d, initial.claude.warnThreshold7d);
  assert.equal(step1.codex.warnThreshold5h, initial.codex.warnThreshold5h);

  const step2 = updateTrackField(step1, 'codex', { warnThreshold7d: 40 }, BASE_TIME);
  assert.equal(step2.codex.warnThreshold7d, 40);
  assert.equal(step2.codex.warnThreshold5h, initial.codex.warnThreshold5h);
});

test('countdown formatting handles days, hours, minutes, seconds, and due states', () => {
  assert.equal(formatCountdownDe(0), 'Reset fällig');
  assert.equal(formatCountdownDe(45_000), '45 Sek.');
  assert.equal(formatCountdownDe((12 * 60 + 5) * 1000), '12 Min. 05 Sek.');
  assert.equal(formatCountdownDe((2 * 3600 + 8 * 60 + 9) * 1000), '2 Std. 08 Min. 09 Sek.');
  assert.equal(formatCountdownDe((3 * 86400 + 4 * 3600 + 7 * 60) * 1000), '3 Tg. 04 Std. 07 Min.');
});

test('reset timestamp formatting uses German 24h style', () => {
  const todayTarget = new Date(2026, 11, 14, 16, 45, 0, 0).getTime();
  assert.equal(formatResetTimeDe(todayTarget, BASE_TIME), 'Heute, 16:45 Uhr');

  const tomorrowTarget = new Date(2026, 11, 15, 8, 5, 0, 0).getTime();
  assert.equal(formatResetTimeDe(tomorrowTarget, BASE_TIME), 'Morgen, 08:05 Uhr');

  const futureTarget = new Date(2026, 11, 18, 19, 30, 0, 0).getTime();
  const formatted = formatResetTimeDe(futureTarget, BASE_TIME);
  assert.ok(formatted.includes('18.12.'));
  assert.ok(formatted.includes('19:30 Uhr'));
});

test('schedule sorting and filtering work across all 8 windows', () => {
  const tracks = createDefaultTracks(BASE_TIME);
  const snaps = collectAllWindowSnapshots(tracks, BASE_TIME);

  const allSorted = sortAndFilterSchedule(snaps, 'all');
  assert.equal(allSorted.length, 8);
  for (let i = 1; i < allSorted.length; i++) {
    assert.ok(allSorted[i].resetAt >= allSorted[i - 1].resetAt);
  }

  assert.equal(sortAndFilterSchedule(snaps, '5h').length, 4);
  assert.equal(sortAndFilterSchedule(snaps, '7d').length, 4);
  assert.equal(sortAndFilterSchedule(snaps, 'warnings').length, getActiveWarnings(tracks, BASE_TIME).length);
});

test('dashboard summary identifies next resets, warnings, and lowest quota', () => {
  const tracks = createDefaultTracks(BASE_TIME);
  const summary = computeDashboardSummary(tracks, BASE_TIME);
  assert.equal(summary.totalWindows, 8);
  assert.equal(summary.activeWarningCount, 2);
  assert.equal(summary.next5hReset?.trackId, 'antigravity_claude');
  assert.equal(summary.next7dReset?.trackId, 'codex');
  assert.equal(summary.lowestWindow?.trackId, 'antigravity_claude');
});

test('next reset computation and blueprint sanitization enforce bounds', () => {
  assert.equal(computeNextResetAt('5h', BASE_TIME), BASE_TIME + FIVE_HOURS_MS);
  assert.equal(computeNextResetAt('7d', BASE_TIME), BASE_TIME + SEVEN_DAYS_MS);

  const cleaned = sanitizeQuotaTrack(
    {
      trackId: 'claude',
      planLabel: 'X'.repeat(80),
      remaining5h: 140,
      warnThreshold5h: 0,
      alertEnabled5h: true,
      resetAt5h: 1234,
      remaining7d: -10,
      warnThreshold7d: 99,
      alertEnabled7d: false,
      resetAt7d: BASE_TIME + SEVEN_DAYS_MS,
    },
    BASE_TIME,
  );
  assert.equal(cleaned.planLabel.length, 64);
  assert.equal(cleaned.remaining5h, 100);
  assert.equal(cleaned.warnThreshold5h, 1);
  assert.equal(cleaned.remaining7d, 0);
  assert.equal(cleaned.warnThreshold7d, 95);

  const localValue = toDateTimeLocalValue(BASE_TIME);
  assert.equal(parseDateTimeLocalValue(localValue), BASE_TIME);
  assert.equal(parseDateTimeLocalValue('invalid'), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendDebugEntry,
  buildDebugExportJson,
  createDebugEntry,
  filterDebugEntries,
  formatDebugTimestampDe,
} from './debugLog';

const T0 = new Date(2026, 11, 15, 9, 4, 5, 42).getTime();

test('appendDebugEntry prepends newest entries and enforces max ring-buffer size', () => {
  let list = appendDebugEntry([], createDebugEntry('info', 'firestore', 'First', undefined, T0), 2);
  list = appendDebugEntry(list, createDebugEntry('warn', 'network', 'Second', undefined, T0 + 100), 2);
  list = appendDebugEntry(list, createDebugEntry('error', 'auth', 'Third', undefined, T0 + 200), 2);

  assert.equal(list.length, 2);
  assert.equal(list[0].title, 'Third');
  assert.equal(list[1].title, 'Second');
});

test('filterDebugEntries filters accurately by level, category, and nested detail search', () => {
  const entries = [
    createDebugEntry('error', 'firestore', 'Verbindung fehlgeschlagen', { code: 'unavailable' }, T0),
    createDebugEntry('info', 'auth', 'Google-Login erfolgreich', { provider: 'google.com' }, T0 + 10),
    createDebugEntry('debug', 'quota', 'Schwelle geändert', { trackId: 'claude', warnThreshold5h: 35 }, T0 + 20),
  ];

  assert.equal(
    filterDebugEntries(entries, { level: 'error', category: 'all', search: '' }).length,
    1,
  );
  assert.equal(
    filterDebugEntries(entries, { level: 'all', category: 'auth', search: '' }).length,
    1,
  );
  const byPayload = filterDebugEntries(entries, {
    level: 'all',
    category: 'all',
    search: 'unavailable',
  });
  assert.equal(byPayload.length, 1);
  assert.equal(byPayload[0].category, 'firestore');

  const byTrack = filterDebugEntries(entries, {
    level: 'all',
    category: 'quota',
    search: 'claude',
  });
  assert.equal(byTrack.length, 1);
});

test('formatDebugTimestampDe outputs padded HH:mm:ss.SSS', () => {
  assert.equal(formatDebugTimestampDe(T0), '09:04:05.042');
});

test('buildDebugExportJson serializes diagnostics snapshot and entries cleanly', () => {
  const entries = [createDebugEntry('info', 'firestore', 'Ping ok', { latencyMs: 88 }, T0)];
  const raw = buildDebugExportJson(entries, {
    capturedAt: '2026-12-15T09:04:05.042Z',
    online: true,
    firestoreStatus: 'connected',
    firestoreTransport: 'experimentalForceLongPolling',
    projectId: 'proj-1',
    firestoreDatabaseId: 'db-1',
    authDomain: 'proj-1.firebaseapp.com',
    userSignedIn: false,
    userId: null,
    emailVerified: null,
  });
  const parsed = JSON.parse(raw);
  assert.equal(parsed.entryCount, 1);
  assert.equal(parsed.diagnostics.firestoreStatus, 'connected');
  assert.equal(parsed.entries[0].details.latencyMs, 88);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDOFF_MAX_AGE_MS,
  buildAppLoginHandoffUrl,
  decodeHandoffCode,
  encodeHandoffCode,
  isAuthHandoffMode,
} from './authHandoff';

test('isAuthHandoffMode detects app_login=1 query parameter cleanly', () => {
  assert.equal(isAuthHandoffMode('?app_login=1'), true);
  assert.equal(isAuthHandoffMode('?foo=bar&app_login=1'), true);
  assert.equal(isAuthHandoffMode('?app_login=0'), false);
  assert.equal(isAuthHandoffMode(''), false);
});

test('buildAppLoginHandoffUrl appends app_login=1 cleanly', () => {
  assert.equal(
    buildAppLoginHandoffUrl('https://ais-pre-example.run.app'),
    'https://ais-pre-example.run.app/?app_login=1',
  );
  assert.equal(
    buildAppLoginHandoffUrl('https://ais-pre-example.run.app/?tab=debug'),
    'https://ais-pre-example.run.app/?tab=debug&app_login=1',
  );
});

test('encodeHandoffCode and decodeHandoffCode round-trip tokens and strip whitespace', () => {
  const now = 1_797_356_000_000;
  const code = encodeHandoffCode({
    idToken: 'fake-id-token.abc.123',
    accessToken: 'ya29.fake-access-token',
    email: 'nutzer@example.com',
    createdAt: now,
  });

  assert.equal(code.startsWith('KM1.'), true);

  const decoded = decodeHandoffCode(`  ${code.slice(0, 12)}\n${code.slice(12)}  `, now + 5000);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.equal(decoded.payload.idToken, 'fake-id-token.abc.123');
    assert.equal(decoded.payload.accessToken, 'ya29.fake-access-token');
    assert.equal(decoded.payload.email, 'nutzer@example.com');
    assert.equal(decoded.payload.createdAt, now);
  }
});

test('decodeHandoffCode rejects missing, malformed, and expired codes with clear German errors', () => {
  const now = 1_797_356_000_000;

  const empty = decodeHandoffCode('   ', now);
  assert.equal(empty.ok, false);

  const wrongPrefix = decodeHandoffCode('BAD.abc123', now);
  assert.equal(wrongPrefix.ok, false);
  if (!wrongPrefix.ok) {
    assert.match(wrongPrefix.errorMessage, /KM1\./);
  }

  const corrupted = decodeHandoffCode('KM1.!!!not-valid-base64!!!', now);
  assert.equal(corrupted.ok, false);

  const expiredCode = encodeHandoffCode({
    accessToken: 'ya29.old-token',
    createdAt: now - HANDOFF_MAX_AGE_MS - 10_000,
  });
  const expired = decodeHandoffCode(expiredCode, now);
  assert.equal(expired.ok, false);
  if (!expired.ok) {
    assert.match(expired.errorMessage, /abgelaufen/);
  }
});

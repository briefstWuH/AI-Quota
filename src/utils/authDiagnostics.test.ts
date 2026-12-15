import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHARED_APP_URL,
  extractAuthErrorCode,
  formatAuthErrorDe,
  isAndroidWebViewHost,
  resolveAuthorizedAppUrl,
  shouldRegisterServiceWorker,
} from './authDiagnostics';

test('extractAuthErrorCode reads Firebase error code property or message fallback', () => {
  assert.equal(extractAuthErrorCode({ code: 'auth/popup-blocked' }), 'auth/popup-blocked');
  assert.equal(
    extractAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain',
  );
  assert.equal(extractAuthErrorCode(new Error('Something else')), 'auth/unknown');
});

test('formatAuthErrorDe returns exact domain error for auth/unauthorized-domain', () => {
  const formatted = formatAuthErrorDe(
    { code: 'auth/unauthorized-domain', message: 'Domain not authorized' },
    { hostname: 'localhost', isInIframe: false },
  );
  assert.equal(formatted.code, 'auth/unauthorized-domain');
  assert.match(formatted.userMessage, /localhost/);
  assert.match(formatted.userMessage, /auth\/unauthorized-domain/);
  assert.equal(formatted.suggestNewTab, false);
  assert.equal(formatted.suggestExternalBrowser, true);
});

test('isAndroidWebViewHost and formatAuthErrorDe detect Android WebView asset origin', () => {
  assert.equal(isAndroidWebViewHost('appassets.androidplatform.net'), true);
  assert.equal(isAndroidWebViewHost('ais-dev-example.run.app'), false);
  assert.equal(shouldRegisterServiceWorker('appassets.androidplatform.net'), false);
  assert.equal(shouldRegisterServiceWorker('ais-pre-example.run.app'), true);

  const formattedUnauthorized = formatAuthErrorDe(
    { code: 'auth/unauthorized-domain', message: 'Domain not authorized' },
    { hostname: 'appassets.androidplatform.net', isInIframe: false },
  );
  assert.equal(formattedUnauthorized.suggestExternalBrowser, true);
  assert.match(formattedUnauthorized.userMessage, /Android-App-WebView/);
  assert.match(formattedUnauthorized.hint, /Chrome/);

  const formattedNetwork = formatAuthErrorDe(
    { code: 'auth/network-request-failed', message: 'Network failed' },
    { hostname: 'appassets.androidplatform.net', isInIframe: false },
  );
  assert.equal(formattedNetwork.suggestExternalBrowser, true);
  assert.match(formattedNetwork.userMessage, /auth\/network-request-failed/);
});

test('resolveAuthorizedAppUrl converts dev URL to shared pre URL and provides fallback', () => {
  assert.equal(resolveAuthorizedAppUrl(''), DEFAULT_SHARED_APP_URL);
  assert.equal(resolveAuthorizedAppUrl(undefined), DEFAULT_SHARED_APP_URL);
  assert.equal(
    resolveAuthorizedAppUrl('https://ais-dev-abc123.europe-west2.run.app'),
    'https://ais-pre-abc123.europe-west2.run.app',
  );
  assert.equal(
    resolveAuthorizedAppUrl('https://ais-pre-abc123.europe-west2.run.app'),
    'https://ais-pre-abc123.europe-west2.run.app',
  );
});

test('formatAuthErrorDe suggests opening a new tab when popup fails inside an iframe', () => {
  const blocked = formatAuthErrorDe(
    { code: 'auth/popup-blocked', message: 'Popup blocked' },
    { hostname: 'ais-dev.run.app', isInIframe: true },
  );
  assert.equal(blocked.suggestNewTab, true);
  assert.equal(blocked.suggestRedirectFallback, false);
  assert.match(blocked.hint, /neuen Browser-Tab/);

  const closed = formatAuthErrorDe(
    { code: 'auth/popup-closed-by-user', message: 'Popup closed' },
    { hostname: 'ais-dev.run.app', isInIframe: true },
  );
  assert.equal(closed.suggestNewTab, true);
  assert.match(closed.userMessage, /auth\/popup-closed-by-user/);
});

test('formatAuthErrorDe suggests redirect fallback when popup is blocked in top-level tab', () => {
  const blocked = formatAuthErrorDe(
    { code: 'auth/popup-blocked', message: 'Popup blocked' },
    { hostname: 'ais-dev.run.app', isInIframe: false },
  );
  assert.equal(blocked.suggestNewTab, false);
  assert.equal(blocked.suggestRedirectFallback, true);
});

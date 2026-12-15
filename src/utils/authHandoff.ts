export interface HandoffCredentialPayload {
  idToken: string | null;
  accessToken: string | null;
  email: string | null;
  createdAt: number;
}

export type DecodeHandoffResult =
  | { ok: true; payload: HandoffCredentialPayload }
  | { ok: false; errorMessage: string };

export const HANDOFF_CODE_PREFIX = 'KM1.';
export const HANDOFF_MAX_AGE_MS = 55 * 60 * 1000;

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function isAuthHandoffMode(search: string): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search);
    return params.get('app_login') === '1';
  } catch {
    return false;
  }
}

export function buildAppLoginHandoffUrl(baseAppUrl: string): string {
  const trimmed = baseAppUrl.trim();
  if (!trimmed) return '?app_login=1';
  try {
    const url = new URL(trimmed);
    url.searchParams.set('app_login', '1');
    return url.toString();
  } catch {
    const sep = trimmed.includes('?') ? '&' : '?';
    return `${trimmed}${sep}app_login=1`;
  }
}

export function encodeHandoffCode(payload: {
  idToken?: string | null;
  accessToken?: string | null;
  email?: string | null;
  createdAt?: number;
}): string {
  const idToken =
    typeof payload.idToken === 'string' && payload.idToken.trim().length > 0
      ? payload.idToken.trim()
      : null;
  const accessToken =
    typeof payload.accessToken === 'string' && payload.accessToken.trim().length > 0
      ? payload.accessToken.trim()
      : null;

  if (!idToken && !accessToken) {
    throw new Error('Kein Google-Token für den Login-Code vorhanden.');
  }

  const compact: Record<string, unknown> = {
    v: 1,
    t: typeof payload.createdAt === 'number' ? payload.createdAt : Date.now(),
  };
  if (idToken) compact.i = idToken;
  if (accessToken) compact.a = accessToken;
  if (typeof payload.email === 'string' && payload.email.trim().length > 0) {
    compact.e = payload.email.trim();
  }

  return `${HANDOFF_CODE_PREFIX}${toBase64Url(JSON.stringify(compact))}`;
}

export function decodeHandoffCode(
  rawInput: string,
  nowMs: number = Date.now(),
): DecodeHandoffResult {
  const cleaned = rawInput.replace(/\s+/g, '').trim();
  if (!cleaned) {
    return {
      ok: false,
      errorMessage: 'Bitte füge zuerst den kopierten Login-Code aus dem Browser ein.',
    };
  }

  if (!cleaned.startsWith(HANDOFF_CODE_PREFIX)) {
    return {
      ok: false,
      errorMessage:
        'Ungültiges Format: Der Login-Code muss mit „KM1.“ beginnen. Kopiere ihn bitte erneut aus dem Browser.',
    };
  }

  const encodedPart = cleaned.slice(HANDOFF_CODE_PREFIX.length);
  if (!encodedPart) {
    return {
      ok: false,
      errorMessage: 'Der Login-Code ist unvollständig. Bitte kopiere ihn erneut aus dem Browser.',
    };
  }

  try {
    const decodedJson = fromBase64Url(encodedPart);
    const parsed = JSON.parse(decodedJson) as {
      v?: unknown;
      t?: unknown;
      i?: unknown;
      a?: unknown;
      e?: unknown;
    };

    const idToken =
      typeof parsed.i === 'string' && parsed.i.trim().length > 0 ? parsed.i.trim() : null;
    const accessToken =
      typeof parsed.a === 'string' && parsed.a.trim().length > 0 ? parsed.a.trim() : null;
    const email =
      typeof parsed.e === 'string' && parsed.e.trim().length > 0 ? parsed.e.trim() : null;
    const createdAt = typeof parsed.t === 'number' && Number.isFinite(parsed.t) ? parsed.t : 0;

    if (parsed.v !== 1 || (!idToken && !accessToken)) {
      return {
        ok: false,
        errorMessage:
          'Der Login-Code enthält keine gültigen Google-Anmeldedaten. Bitte starte Schritt 1 erneut.',
      };
    }

    if (createdAt > 0 && nowMs - createdAt > HANDOFF_MAX_AGE_MS) {
      return {
        ok: false,
        errorMessage:
          'Dieser Login-Code ist abgelaufen (älter als 55 Minuten). Bitte melde dich kurz neu im Browser an.',
      };
    }

    return {
      ok: true,
      payload: {
        idToken,
        accessToken,
        email,
        createdAt,
      },
    };
  } catch {
    return {
      ok: false,
      errorMessage:
        'Der Login-Code konnte nicht gelesen werden (evtl. abgeschnitten). Bitte kopiere ihn komplett neu.',
    };
  }
}

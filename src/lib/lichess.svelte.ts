// Anmeldung bei Lichess per OAuth mit PKCE: ganz ohne eigenen Server.
// Lichess braucht keine vorher registrierte App; client_id ist frei wählbar.
import { t } from './i18n.svelte';
import { get, set, del } from './db';
import { fehlerText, holen } from './netz';
import { restMerken, type EinstiegRest } from './einstiegRest';

const LICHESS = 'https://lichess.org';
const CLIENT_ID = 'horsey-analytics';
// Studien lesen/schreiben braucht der Export in Etappe 7; der Explorer nur die Anmeldung.
const SCOPES = ['study:read', 'study:write'];

export const lichess = $state({ token: '' as string, username: '' as string, error: '' as string });

function redirectUri(): string {
  return location.origin + location.pathname;
}

function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomString(len = 64): string {
  return b64url(crypto.getRandomValues(new Uint8Array(len))).slice(0, len);
}

async function challenge(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(hash));
}

/** Anmeldung aus dem Einstieg heraus: nach der Rückkehr geht es dort weiter (Leon 22.12.) */
export function loginAusEinstieg(rest: EinstiegRest) {
  restMerken(rest);
  return login();
}

export async function login() {
  const verifier = randomString();
  const state = randomString(24);
  sessionStorage.setItem('lichess-oauth', JSON.stringify({ verifier, state }));
  const url = new URL(`${LICHESS}/oauth`);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challenge(verifier),
    scope: SCOPES.join(' '),
    state,
  }).toString();
  location.href = url.toString();
}

/** Beim Start: gespeichertes Token laden oder die Rückkehr von Lichess abschließen. */
let bereitLoesen: () => void = () => {};
/** erfüllt, sobald die gespeicherte Anmeldung gelesen ist (Abfragen beim Start warten darauf) */
export const lichessBereit = new Promise<void>((r) => (bereitLoesen = r));
export async function initLichess() {
  try {
    await initLichessInnen();
  } finally {
    bereitLoesen();
  }
}
async function initLichessInnen() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const saved = sessionStorage.getItem('lichess-oauth');
  if ((code || params.get('error')) && saved) {
    sessionStorage.removeItem('lichess-oauth');
    history.replaceState({ hv: 0 }, '', redirectUri() + location.hash);
    const { verifier, state } = JSON.parse(saved);
    if (code && params.get('state') === state) {
      try {
        const res = await holen(`${LICHESS}/api/token`, {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri(),
            client_id: CLIENT_ID,
          }),
        }, 'Lichess');
        if (!res.ok) throw new Error(t('gm.antwortFehler', { p: 'Lichess', n: res.status }));
        const data = await res.json();
        await set('lichess-token', data.access_token as string);
      } catch (e) {
        lichess.error = fehlerText(e, 'Lichess');
      }
    } else {
      lichess.error = params.get('error_description') ?? params.get('error') ?? 'Anmeldung abgebrochen';
    }
  }
  lichess.token = (await get<string>('lichess-token')) ?? '';
  bereitLoesen();
  if (lichess.token) await loadAccount();
}

async function loadAccount() {
  try {
    const res = await api('/api/account');
    if (res.status === 401) {
      await forget();
      return;
    }
    // Störung oder zu viele Anfragen: Auch dann kommt JSON, aber ohne Namen
    const acc = res.ok ? await res.json() : null;
    if (!acc?.username) throw new Error(`Lichess: ${res.status}`);
    lichess.username = acc.username;
    await set('lichess-username', lichess.username);
  } catch {
    // nicht erreichbar: den zuletzt bekannten Namen zeigen
    lichess.username = (await get<string>('lichess-username')) ?? '';
  }
}

export function api(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (lichess.token) headers.set('Authorization', `Bearer ${lichess.token}`);
  return holen(`${LICHESS}${path}`, { ...init, headers }, 'Lichess');
}

export async function logout() {
  if (lichess.token) {
    try {
      await api('/api/token', { method: 'DELETE' });
    } catch {
      /* offline – Token lokal trotzdem vergessen */
    }
  }
  await forget();
}

async function forget() {
  await del('lichess-token');
  await del('lichess-username');
  lichess.token = '';
  lichess.username = '';
}

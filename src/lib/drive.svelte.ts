// Abgleich PC ↔ Handy über Google Drive (Leon 15.12., Etappe 2): ein Paket (lib/abgleich.ts) im versteckten
// App-Ordner des Nutzers (Berechtigung drive.appdata – die App sieht nur ihre eigene Datei, nichts sonst im Drive).
// Ohne eigenen Server: Google-Anmeldung per Weiterleitung (OAuth „token“-Ablauf für Browser-Apps), das Zugangs-
// Token gilt 1 Stunde. Beim Start meldet die App sich still neu an (prompt=none), solange man bei Google angemeldet ist.
// Ist bei Cloudflare das Client-Secret hinterlegt, holt die App einmal einen Refresh-Token und erneuert das Token
// danach selbst (dauerhaft angemeldet, Leon 21.12.).
//
// Ablauf eines Abgleichs: Paket aus Drive holen → hier zusammenführen → neues Paket bauen → hochladen.
import { istBeispiel } from './beispiel';
import { GOOGLE_CLIENT_ID } from './googleConfig';
import { paketBauen, paketAlsDatei, paketLesen, paketAnwenden, type Bericht } from './abgleich';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DATEI = 'horsey-analytics-abgleich.json.gz';
const LS = 'drive-abgleich'; // { an, auto, email?, zuletzt? }
const LS_TOKEN = 'drive-token'; // { token, ablauf }
const SS = 'drive-oauth'; // { state, hash, still, code? }
// Leon 21.12.: dauerhafte Anmeldung über die Cloudflare-Funktion /api/google-token (functions/api/google-token.ts)
const LS_REFRESH = 'drive-refresh';
const TAUSCH = '/api/google-token';

/** im Beispiel aus: die erfundenen Partien dürfen nicht in den Abgleich geraten */
export const driveMoeglich = !!GOOGLE_CLIENT_ID && !istBeispiel;

interface Einst {
  an: boolean;
  auto: boolean;
  zuletzt?: number;
  stillFehler?: boolean;
}
const lesenLS = <T,>(k: string, std: T): T => {
  try {
    return { ...std, ...JSON.parse(localStorage.getItem(k) ?? 'null') };
  } catch {
    return std;
  }
};

export const drive = $state({
  ...lesenLS<Einst>(LS, { an: false, auto: true }),
  laeuft: false,
  fehler: '',
  /** Daten vom anderen Gerät übernommen: Ansichten zeigen noch den alten Stand */
  neuLaden: false,
  letzterBericht: null as Bericht | null,
  /** Leon 21.12.: Anmeldung (1 Stunde) abgelaufen, während die App offen ist – automatischer Abgleich pausiert */
  abgelaufen: false,
});
/** einmal je Minute: abgelaufene Anmeldung bei eingeschaltetem Auto-Abgleich melden (Banner mit „Neu anmelden“) */
let ablaufWeg = false;
export function ablaufPruefen() {
  const ab = driveMoeglich && drive.an && drive.auto && !!drive.zuletzt && !zugang();
  if (!ab) ablaufWeg = false;
  drive.abgelaufen = ab && !ablaufWeg;
}
export function ablaufAusblenden() {
  ablaufWeg = true;
  drive.abgelaufen = false;
}

function merken() {
  localStorage.setItem(LS, JSON.stringify({ an: drive.an, auto: drive.auto, zuletzt: drive.zuletzt, stillFehler: drive.stillFehler }));
}

function token(): string {
  const t = lesenLS<{ token: string; ablauf: number }>(LS_TOKEN, { token: '', ablauf: 0 });
  return t.token && t.ablauf > Date.now() + 60_000 ? t.token : '';
}
const refreshToken = () => localStorage.getItem(LS_REFRESH) ?? '';
/** gültiges Token oder dauerhafte Anmeldung (Refresh-Token) */
const zugang = () => !!token() || !!refreshToken();
export const angemeldet = zugang;

function tokenMerken(t: string, sek: unknown) {
  localStorage.setItem(LS_TOKEN, JSON.stringify({ token: t, ablauf: Date.now() + (Number(sek) || 3600) * 1000 }));
}

/** Ist die dauerhafte Anmeldung bei Cloudflare eingerichtet (Client-Secret hinterlegt)? */
let dauerhaftP: Promise<boolean> | null = null;
function dauerhaftMoeglich(): Promise<boolean> {
  dauerhaftP ??= fetch(TAUSCH, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { dauerhaft: false }))
    .then((j: { dauerhaft?: boolean }) => !!j.dauerhaft)
    .catch(() => false);
  return dauerhaftP;
}

async function tauschen(body: Record<string, string>): Promise<{ access_token?: string; expires_in?: number; refresh_token?: string; error?: string }> {
  const r = await fetch(TAUSCH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ error: String(r.status) }));
}

/** gültiges Zugangs-Token; ist es abgelaufen, still über den Refresh-Token erneuern */
let erneuern: Promise<string> | null = null;
async function frischesToken(): Promise<string> {
  await codeTausch;
  const t = token();
  if (t || !refreshToken()) return t;
  erneuern ??= (async () => {
    try {
      const j = await tauschen({ refresh_token: refreshToken() });
      if (j.access_token) {
        tokenMerken(j.access_token, j.expires_in);
        drive.abgelaufen = false;
        return j.access_token;
      }
      // Zugriff widerrufen oder Token abgelaufen: dann wieder normal anmelden
      if (j.error === 'invalid_grant') localStorage.removeItem(LS_REFRESH);
      return '';
    } catch {
      return '';
    } finally {
      erneuern = null;
    }
  })();
  return erneuern;
}

/** Code von Google gegen Tokens tauschen (nach der Rückkehr von der Anmeldung) */
let codeTausch: Promise<void> = Promise.resolve();
async function codeEinloesen(code: string, still: boolean) {
  try {
    const j = await tauschen({ code, redirect_uri: ruecksprung() });
    if (j.access_token) {
      tokenMerken(j.access_token, j.expires_in);
      if (j.refresh_token) localStorage.setItem(LS_REFRESH, j.refresh_token);
      drive.an = true;
      drive.stillFehler = false;
      drive.fehler = '';
    } else if (still) drive.stillFehler = true;
    else drive.fehler = j.error ?? 'fehler';
  } catch (e) {
    drive.fehler = String((e as Error).message ?? e);
  }
  merken();
}

const ruecksprung = () => location.origin + location.pathname;

/** Zur Google-Anmeldung weiterleiten; still = ohne Rückfrage, falls man bei Google schon angemeldet ist */
export function anmelden(still = false) {
  if (!driveMoeglich) return;
  void (async () => {
    // mit eingerichteter Cloudflare-Funktion: Code-Ablauf mit Refresh-Token (bleibt dauerhaft angemeldet)
    const code = await dauerhaftMoeglich();
    const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
    sessionStorage.setItem(SS, JSON.stringify({ state, hash: location.hash, still, code }));
    const u = new URL(AUTH);
    u.search = new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      redirect_uri: ruecksprung(),
      response_type: code ? 'code' : 'token',
      scope: SCOPE,
      include_granted_scopes: 'true',
      state,
      // Google gibt den Refresh-Token nur bei ausdrücklicher Zustimmung heraus
      ...(still ? { prompt: 'none' } : code ? { prompt: 'consent', access_type: 'offline' } : {}),
    }).toString();
    location.href = u.toString();
  })();
}

/**
 * Ganz am Anfang (vor dem Einhängen der App, die die Adresse als Reiter liest): Rückkehr von Google auswerten.
 * Google hängt das Token an die Adresse (#access_token=…); danach stellt die App die vorige Adresse wieder her.
 */
export function rueckkehrAuswerten() {
  const gespeichert = sessionStorage.getItem(SS);
  if (!gespeichert) return;
  const { state, hash, still, code } = JSON.parse(gespeichert) as { state: string; hash: string; still: boolean; code?: boolean };
  // Code-Ablauf: Google hängt ?code=… an die Adresse (Suche statt Anker)
  if (code && /[?&](code|error)=/.test(location.search)) {
    sessionStorage.removeItem(SS);
    const q = new URLSearchParams(location.search);
    history.replaceState({ hv: 0 }, '', ruecksprung() + (hash || ''));
    if (q.get('state') !== state) return;
    const c = q.get('code');
    if (c) codeTausch = codeEinloesen(c, still);
    else {
      if (still) drive.stillFehler = true;
      else drive.fehler = q.get('error') === 'access_denied' ? 'abgelehnt' : (q.get('error') ?? 'fehler');
      merken();
    }
    return;
  }
  if (!/[#&](access_token|error)=/.test(location.hash)) return;
  sessionStorage.removeItem(SS);
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState({ hv: 0 }, '', ruecksprung() + (hash || ''));
  if (p.get('state') !== state) return;
  const t = p.get('access_token');
  if (t) {
    tokenMerken(t, p.get('expires_in'));
    drive.an = true;
    drive.stillFehler = false;
    drive.fehler = '';
  } else {
    // still nicht möglich (bei Google abgemeldet, Zustimmung fehlt): dann nur auf Knopfdruck
    if (still) drive.stillFehler = true;
    else drive.fehler = p.get('error') === 'access_denied' ? 'abgelehnt' : (p.get('error') ?? 'fehler');
  }
  merken();
}

async function api(url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await frischesToken()}` } });
  if (r.status === 401) {
    localStorage.removeItem(LS_TOKEN);
    throw new Error('anmelden');
  }
  if (!r.ok) throw new Error(`Google Drive: ${r.status}`);
  return r;
}

async function dateiId(): Promise<string | null> {
  const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${DATEI}' and trashed=false`, fields: 'files(id,modifiedTime)', orderBy: 'modifiedTime desc' });
  const j = (await (await api(`${API}?${q}`)).json()) as { files?: { id: string }[] };
  return j.files?.[0]?.id ?? null;
}

let laufend: Promise<Bericht | null> | null = null;
/**
 * Ein Abgleich. Gibt null zurück, wenn keine gültige Anmeldung da ist (dann `anmelden()`).
 */
export function abgleichen(): Promise<Bericht | null> {
  laufend ??= abgleichenInnen().finally(() => (laufend = null));
  return laufend;
}
async function abgleichenInnen(): Promise<Bericht | null> {
  if (!driveMoeglich || !drive.an || !(await frischesToken())) return null;
  drive.laeuft = true;
  drive.fehler = '';
  try {
    let id = await dateiId();
    let bericht: Bericht | null = null;
    if (id) {
      const blob = await (await api(`${API}/${id}?alt=media`)).blob();
      bericht = await paketAnwenden(await paketLesen(new File([blob], DATEI)));
      const geaendert = bericht.karten + bericht.eintraege + bericht.dateienNeu + bericht.dateienAktualisiert + bericht.dateienGeloescht + bericht.konflikte.length;
      if (geaendert) {
        drive.neuLaden = true;
        drive.letzterBericht = bericht;
      }
    }
    const f = await paketAlsDatei(await paketBauen());
    if (!id) {
      const meta = await api(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: DATEI, parents: ['appDataFolder'] }),
      });
      id = ((await meta.json()) as { id: string }).id;
    }
    await api(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/gzip' }, body: f });
    drive.zuletzt = Date.now();
    drive.abgelaufen = false;
    merken();
    return bericht ?? { karten: 0, eintraege: 0, dateienNeu: 0, dateienAktualisiert: 0, dateienGeloescht: 0, konflikte: [] };
  } catch (e) {
    const m = (e as Error).message;
    drive.fehler = m === 'anmelden' ? '' : m;
    return null;
  } finally {
    drive.laeuft = false;
  }
}

/** Knopf „jetzt abgleichen“ (Startseite, Optionen): ohne gültiges Token erst neu bei Google anmelden – Leon 21.12.:
 *  das Token gilt nur 1 Stunde, danach tat der Knopf auf der Startseite einfach nichts. Nach der Rückkehr von Google
 *  gleicht beimStart() ab. */
export async function jetztAbgleichen(): Promise<Bericht | null> {
  if (!driveMoeglich) return null;
  if (!(await frischesToken())) {
    drive.an = true;
    merken();
    sessionStorage.setItem('drive-jetzt', '1');
    anmelden();
    return null;
  }
  const b = await abgleichen();
  if (b === null && !zugang()) anmelden();
  if (b === null && drive.fehler) throw new Error(drive.fehler);
  return b;
}

/** Beim Start: abgleichen, oder still neu anmelden (einmal je Sitzung), wenn das Token abgelaufen ist */
export async function beimStart() {
  const jetzt = !!sessionStorage.getItem('drive-jetzt');
  sessionStorage.removeItem('drive-jetzt');
  if (!driveMoeglich || !drive.an || (!drive.auto && !jetzt)) return;
  if (await frischesToken()) {
    await abgleichen();
    return;
  }
  if (!drive.stillFehler && !sessionStorage.getItem('drive-still-versucht') && navigator.onLine) {
    sessionStorage.setItem('drive-still-versucht', '1');
    anmelden(true);
  }
}

/** Beim Wechsel in den Hintergrund (Handy weggelegt, anderes Fenster): eigenen Stand hochladen */
export function imHintergrund() {
  ablaufPruefen();
  if (driveMoeglich && drive.an && drive.auto && zugang() && !drive.laeuft) abgleichen();
}

/** Zurück im Vordergrund (Handy wieder aufgenommen): Stand des anderen Geräts holen, höchstens einmal pro Minute */
export function imVordergrund() {
  ablaufPruefen();
  if (driveMoeglich && drive.an && drive.auto && zugang() && !drive.laeuft && Date.now() - (drive.zuletzt || 0) > 60_000) abgleichen();
}

export function setAuto(an: boolean) {
  drive.auto = an;
  merken();
}

/** Verbindung trennen; auf Wunsch die Datei in Drive löschen */
export async function trennen(dateiLoeschen: boolean) {
  try {
    if (dateiLoeschen && (await frischesToken())) {
      const id = await dateiId();
      if (id) await api(`${API}/${id}`, { method: 'DELETE' });
    }
    // Refresh-Token widerrufen beendet auch alle Zugangs-Tokens
    const t = refreshToken() || token();
    if (t) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: 'POST' }).catch(() => {});
  } finally {
    localStorage.removeItem(LS_TOKEN);
    localStorage.removeItem(LS_REFRESH);
    drive.an = false;
    drive.zuletzt = undefined;
    drive.stillFehler = false;
    merken();
  }
}

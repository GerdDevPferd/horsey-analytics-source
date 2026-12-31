// Abgleich PC ↔ Handy über Google Drive (Leon 15.12., Etappe 2): ein Paket (lib/abgleich.ts) im versteckten
// App-Ordner des Nutzers (Berechtigung drive.appdata – die App sieht nur ihre eigene Datei, nichts sonst im Drive).
// Ohne eigenen Server: Google-Anmeldung per Weiterleitung (OAuth „token“-Ablauf für Browser-Apps), das Zugangs-
// Token gilt 1 Stunde. Beim Start meldet die App sich still neu an (prompt=none), solange man bei Google angemeldet ist.
// Ist bei Cloudflare das Client-Secret hinterlegt, holt die App einmal einen Refresh-Token und erneuert das Token
// danach selbst (dauerhaft angemeldet, Leon 21.12.).
//
// Jedes Profil hat seine eigene Datei (lib/driveProfile.ts), Anmeldung und „automatisch“ gelten für alle zusammen.
//
// Ablauf eines Abgleichs: Paket aus Drive holen → hier zusammenführen → neues Paket bauen → hochladen.
import { istBeispiel, BEISPIEL_ID } from './beispiel';
import { GOOGLE_CLIENT_ID } from './googleConfig';
import { istEigenesPaket, eigenesPaketMerken, paketAngekommen, berichteZusammen, paketBauen, berichtLeer, paketAlsDatei, paketLesen, paketAnwenden, nurPlan, berichtText, abgleichVergessen, warAbgeglichen, type Bericht, type Paket } from './abgleich';
import { planAuffrischen } from './plan.svelte';
import { bewertungenAuffrischen } from './gamesRun.svelte';
import { aktivesProfil, profile, STANDARD_ID } from './profile';
import { ordnerFuellen, pgnKennung, type Kopie } from './driveOrdner';
import { alleDateien, folder } from './files.svelte';
import { alsGesichertMerken, bauen } from './komplettSicherung';
import { geraetName } from './weitergeben';
import { t as txt } from './i18n.svelte';
import { fehlerText, holen, istNetzFehler, NetzFehler, WARTEN_MS } from './netz';
import {
  freieStaende, HAUPT, istStand, neuerName, uebernehmen, zielDatei, zuordnungAendern, zuordnungLoeschen, zuordnungen, zuordnungenSetzen, type Stand,
} from './driveProfile';

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
/** sichtbarer Ordner (lib/driveOrdner.ts): nur Dateien, die die App selbst anlegt */
const SCOPE_ORDNER = 'https://www.googleapis.com/auth/drive.file';
const LS_ORDNER = 'drive-ordner'; // { an, link?, sicherung?: { Profil: Zeit } }
const LS = 'drive-abgleich'; // { an, auto, stillFehler?, zuletzt? (bis 22.12., seitdem je Profil) }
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

const PROFIL = aktivesProfil().id;
const hier = () => zuordnungen()?.[PROFIL];

interface Ordner {
  an: boolean;
  link?: string;
  sicherung?: Record<string, number>;
}
const ordnerLesen = () => lesenLS<Ordner>(LS_ORDNER, { an: false });
function ordnerMerken(neu: Partial<Ordner>) {
  const o = { ...ordnerLesen(), ...neu };
  localStorage.setItem(LS_ORDNER, JSON.stringify(o));
  drive.ordner = o.an;
  drive.ordnerLink = o.link ?? '';
}

export const drive = $state({
  /** sichtbarer Ordner mit PGNs und Komplett-Sicherung */
  ordner: ordnerLesen().an,
  ordnerLink: ordnerLesen().link ?? '',
  ordnerFehler: '',
  ...lesenLS<Einst>(LS, { an: false, auto: true }),
  ...(zuordnungen() ? { zuletzt: hier()?.zuletzt } : {}),
  /** dieses Profil gleicht nicht ab */
  aus: !!hier()?.aus,
  /** dieses Profil teilte sich früher die Datei mit anderen Profilen */
  gemischt: !!hier()?.gemischt,
  /** in Drive liegen Stände weiterer Profile, die es auf diesem Gerät nicht gibt: ihre Namen */
  weitere: hier()?.weitere ?? [],
  /** in Drive liegen Stände, die hier keinem Profil gehören: Nutzer muss wählen */
  wahl: null as Stand[] | null,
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
  const ab = driveMoeglich && drive.an && !drive.aus && drive.auto && !!drive.zuletzt && !zugang();
  if (!ab) ablaufWeg = false;
  drive.abgelaufen = ab && !ablaufWeg;
}
export function ablaufAusblenden() {
  ablaufWeg = true;
  drive.abgelaufen = false;
}

function merken() {
  localStorage.setItem(LS, JSON.stringify({ an: drive.an, auto: drive.auto, stillFehler: drive.stillFehler }));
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
  dauerhaftP ??= holen(TAUSCH, { cache: 'no-store' }, '', 8000)
    .then((r) => (r.ok ? r.json() : { dauerhaft: false }))
    .then((j: { dauerhaft?: boolean }) => !!j.dauerhaft)
    .catch(() => {
      dauerhaftP = null; // nicht erreichbar heißt nicht „nicht eingerichtet“
      return false;
    });
  return dauerhaftP;
}

async function tauschen(body: Record<string, string>): Promise<{ access_token?: string; expires_in?: number; refresh_token?: string; error?: string }> {
  const r = await holen(TAUSCH, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 'Google');
  // Störung bei Google oder Cloudflare (501 = kein Client-Secret): Die Anmeldung selbst gilt noch
  if (r.status === 429 || (r.status >= 500 && r.status !== 501)) throw new NetzFehler('Google');
  return r.json().catch(() => ({ error: String(r.status) }));
}

/** gültiges Zugangs-Token; ist es abgelaufen, still über den Refresh-Token erneuern. '' = neu anmelden nötig;
 *  wirft einen NetzFehler, wenn Google nur nicht erreichbar ist */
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
    } finally {
      erneuern = null;
    }
  })();
  return erneuern;
}

/** Code von Google gegen Tokens tauschen (nach der Rückkehr von der Anmeldung) */
let codeTausch: Promise<void> = Promise.resolve();
async function codeEinloesen(code: string, still: boolean, mitOrdner = false) {
  try {
    const j = await tauschen({ code, redirect_uri: ruecksprung() });
    if (j.access_token) {
      tokenMerken(j.access_token, j.expires_in);
      if (j.refresh_token) localStorage.setItem(LS_REFRESH, j.refresh_token);
      drive.an = true;
      drive.stillFehler = false;
      drive.fehler = '';
      if (mitOrdner) ordnerMerken({ an: true });
    } else if (still) drive.stillFehler = true;
    else drive.fehler = j.error ?? 'fehler';
  } catch (e) {
    drive.fehler = fehlerText(e, 'Google');
  }
  merken();
}

const ruecksprung = () => location.origin + location.pathname;

/** Antwortet Google? navigator.onLine reicht nicht: Im WLAN ohne Internet ist es true, und die Weiterleitung endete auf
 *  einer Fehlerseite des Browsers statt in der App. */
const googleDa = (ms: number) => holen('https://www.googleapis.com/discovery/v1/apis?name=drive&fields=kind', { cache: 'no-store' }, 'Google', ms).then(() => true, () => false);

/** Zur Google-Anmeldung weiterleiten; still = ohne Rückfrage, falls man bei Google schon angemeldet ist.
 *  false = Google ist nicht erreichbar, die App bleibt offen (Grund in drive.fehler, außer bei still) */
export async function anmelden(still = false, mitOrdner = false): Promise<boolean> {
  if (!driveMoeglich) return false;
  if (!still) drive.fehler = '';
  // mit eingerichteter Cloudflare-Funktion: Code-Ablauf mit Refresh-Token (bleibt dauerhaft angemeldet)
  const [da, code] = await Promise.all([googleDa(still ? 4000 : 8000), dauerhaftMoeglich()]);
  if (!da) {
    sessionStorage.removeItem('drive-jetzt');
    if (!still) drive.fehler = new NetzFehler('Google').message;
    return false;
  }
  if (still) sessionStorage.setItem('drive-still-versucht', '1');
  const state = crypto.getRandomValues(new Uint32Array(4)).join('-');
  sessionStorage.setItem(SS, JSON.stringify({ state, hash: location.hash, still, code, mitOrdner }));
  const u = new URL(AUTH);
  u.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: ruecksprung(),
    response_type: code ? 'code' : 'token',
    scope: mitOrdner || drive.ordner ? `${SCOPE} ${SCOPE_ORDNER}` : SCOPE,
    include_granted_scopes: 'true',
    state,
    // Google gibt den Refresh-Token nur bei ausdrücklicher Zustimmung heraus
    ...(still ? { prompt: 'none' } : code ? { prompt: 'consent', access_type: 'offline' } : mitOrdner ? { prompt: 'consent' } : {}),
  }).toString();
  location.href = u.toString();
  return true;
}

/**
 * Ganz am Anfang (vor dem Einhängen der App, die die Adresse als Reiter liest): Rückkehr von Google auswerten.
 * Google hängt das Token an die Adresse (#access_token=…); danach stellt die App die vorige Adresse wieder her.
 */
export function rueckkehrAuswerten() {
  const gespeichert = sessionStorage.getItem(SS);
  if (!gespeichert) return;
  const { state, hash, still, code, mitOrdner } = JSON.parse(gespeichert) as { state: string; hash: string; still: boolean; code?: boolean; mitOrdner?: boolean };
  // Code-Ablauf: Google hängt ?code=… an die Adresse (Suche statt Anker)
  if (code && /[?&](code|error)=/.test(location.search)) {
    sessionStorage.removeItem(SS);
    const q = new URLSearchParams(location.search);
    history.replaceState({ hv: 0 }, '', ruecksprung() + (hash || ''));
    if (q.get('state') !== state) return;
    const c = q.get('code');
    if (c) codeTausch = codeEinloesen(c, still, mitOrdner);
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
    if (mitOrdner) ordnerMerken({ an: true });
  } else {
    // still nicht möglich (bei Google abgemeldet, Zustimmung fehlt): dann nur auf Knopfdruck
    if (still) drive.stillFehler = true;
    else drive.fehler = p.get('error') === 'access_denied' ? 'abgelehnt' : (p.get('error') ?? 'fehler');
  }
  merken();
}

async function api(url: string, init: RequestInit = {}): Promise<Response> {
  // Hochladen meldet keinen Fortschritt: je nach Größe länger warten (50 kB/s)
  const ms = WARTEN_MS + (init.body instanceof Blob ? init.body.size / 50 : 0);
  const r = await holen(url, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await frischesToken()}` } }, 'Google Drive', ms);
  if (r.status === 401) {
    localStorage.removeItem(LS_TOKEN);
    throw new Error('anmelden');
  }
  if (!r.ok) {
    if (r.status >= 500) throw new Error(txt('gm.antwortFehler', { p: 'Google Drive', n: r.status }));
    const j = (await r.json().catch(() => null)) as { error?: { errors?: { reason?: string }[] } } | null;
    throw new Error(`Google Drive: ${r.status} ${j?.error?.errors?.[0]?.reason ?? ''}`.trim());
  }
  return r;
}

/** alle Stände in Drive, neueste zuerst */
async function staendeHolen(): Promise<Stand[]> {
  const q = new URLSearchParams({
    spaces: 'appDataFolder', q: 'trashed=false', fields: 'files(id,name,description,modifiedTime,size)', orderBy: 'modifiedTime desc', pageSize: '1000',
  });
  const j = (await (await api(`${API}?${q}`)).json()) as { files?: Stand[] };
  return (j.files ?? []).filter((s) => istStand(s.name));
}

/** Einmal je Gerät: Bis zum 22.12. nutzten alle Profile dieselbe Datei. Das Standardprofil behält sie; hat es nie
 *  abgeglichen, das offene, sonst ein anderes. */
async function vonFrueher() {
  if (zuordnungen()) return;
  const alt = lesenLS<Einst>(LS, { an: false, auto: true }).zuletzt;
  const abgeglichen: string[] = [];
  if (alt)
    for (const id of new Set([STANDARD_ID, PROFIL, ...profile().map((p) => p.id)])) if (id !== BEISPIEL_ID && (await warAbgeglichen(id))) abgeglichen.push(id);
  zuordnungenSetzen(uebernehmen(abgeglichen, alt));
  drive.zuletzt = hier()?.zuletzt;
  drive.gemischt = !!hier()?.gemischt;
}

/** Hinweis „Profile waren vermischt“ gelesen */
export function gemischtGelesen() {
  drive.gemischt = false;
  zuordnungAendern(PROFIL, { gemischt: undefined });
}

export function weitereGelesen() {
  drive.weitere = [];
  zuordnungAendern(PROFIL, { weitere: undefined });
}

/** Stände zur Auswahl für dieses Profil (Optionen › Abgleich); null = nicht angemeldet */
export async function auswahl(): Promise<Stand[] | null> {
  if (!(await frischesToken())) return null;
  await vonFrueher();
  const eigener = hier()?.aus ? undefined : hier()?.datei; // ausgeschaltet: den alten wieder anbieten
  return freieStaende(zuordnungen()!, await staendeHolen(), PROFIL).filter((s) => s.name !== eigener);
}

/** Dieses Profil mit einem bestimmten Stand abgleichen, mit einem neuen eigenen oder gar nicht */
export async function standWaehlen(ziel: string | 'neu' | 'aus') {
  await laufend;
  drive.wahl = null;
  drive.fehler = '';
  if (ziel === 'aus') {
    drive.aus = true;
    drive.abgelaufen = false;
    return zuordnungAendern(PROFIL, { aus: true });
  }
  try {
    const datei = ziel === 'neu' ? neuerName(zuordnungen() ?? {}, await staendeHolen(), PROFIL) : ziel;
    await abgleichVergessen();
    zuordnungAendern(PROFIL, { datei, aus: undefined, zuletzt: undefined });
    drive.aus = false;
    drive.zuletzt = undefined;
  } catch (e) {
    const m = fehlerText(e, 'Google Drive');
    if (m !== 'anmelden') drive.fehler = m;
    return;
  }
  await jetztAbgleichen().catch(() => {}); // der Fehler steht in drive.fehler
}

/** Gibt es zu diesem Profil einen Stand in Drive, den man mit dem Profil löschen kann? */
export const hatStand = (profil: string) => driveMoeglich && drive.an && !!zuordnungen()?.[profil]?.datei;
/** Profil gelöscht: Zuordnung vergessen, auf Wunsch vorher seinen Stand in Drive löschen */
export async function profilVergessen(profil: string, standLoeschen: boolean) {
  const datei = zuordnungen()?.[profil]?.datei;
  if (standLoeschen && datei) {
    await laufend;
    if (!(await frischesToken())) throw new Error('anmelden');
    for (const s of await staendeHolen()) if (s.name === datei) await api(`${API}/${s.id}`, { method: 'DELETE' });
  }
  zuordnungLoeschen(profil);
}

let laufend: Promise<Bericht | null> | null = null;
/**
 * Ein Abgleich. Gibt null zurück, wenn keine gültige Anmeldung da ist (dann `anmelden()`).
 */
export function abgleichen(): Promise<Bericht | null> {
  laufend ??= abgleichenInnen().finally(() => (laufend = null));
  return laufend;
}
/** Der Stand in Drive lässt sich nicht lesen: mit dem dieses Geräts überschreiben (nur auf Knopfdruck) */
export async function neuHochladen(): Promise<void> {
  await laufend;
  laufend = abgleichenInnen(0, true).finally(() => (laufend = null));
  await laufend;
}
async function standLesen(b: Blob, datei: string): Promise<Paket> {
  try {
    return await paketLesen(new File([b], datei));
  } catch (e) {
    console.warn('Drive-Abgleich: Stand nicht lesbar:', e);
    throw new Error('beschaedigt');
  }
}
async function abgleichenInnen(versuch = 0, ueberschreiben = false): Promise<Bericht | null> {
  if (!driveMoeglich || !drive.an || drive.aus || !zugang()) return null;
  drive.laeuft = true;
  drive.fehler = '';
  try {
    if (!(await frischesToken())) return null;
    await vonFrueher();
    const staende = await staendeHolen();
    const z = zuordnungen()!;
    const datei = zielDatei(z, staende, PROFIL);
    if (!datei) {
      drive.wahl = freieStaende(z, staende, PROFIL);
      return null;
    }
    drive.wahl = null;
    if (!z[PROFIL]?.datei) {
      if (z[PROFIL]?.gemischt) await abgleichVergessen(); // bisher galt der Stand der gemeinsamen Datei
      const weitere = freieStaende(zuordnungen()!, staende, PROFIL).filter((s) => s.name !== datei).map((s) => s.description || txt(s.name === HAUPT ? 'pf.standard' : 'gd.ohneName'));
      zuordnungAendern(PROFIL, { datei, ...(weitere.length ? { weitere } : {}) });
      drive.weitere = weitere;
    }
    const stand = staende.find((s) => s.name === datei);
    let id = stand?.id;
    let bericht: Bericht | null = null;
    let paket: Paket | null = null;
    if (id && !ueberschreiben) {
      // leer = das allererste Hochladen wurde unterbrochen; dann gibt es noch nichts zu übernehmen
      const blob = stand?.size === '0' ? null : await (await api(`${API}/${id}?alt=media`)).blob();
      paket = blob?.size ? await standLesen(blob, datei) : null;
      // seit dem letzten Hochladen war kein anderes Gerät dran: nichts zu übernehmen
      const eigenes = !!paket && (await istEigenesPaket(paket));
      // … außer die Repertoires, wenn der Ordner beim Hochladen nicht erreichbar war und jetzt offen ist
      if (paket && (!eigenes || (paket.durchgereicht && folder.status === 'ready'))) {
        bericht = await paketAnwenden(paket, eigenes);
        const was = berichtText(bericht);
        if (was) console.info(`Drive-Abgleich: vom Gerät „${paket.geraet}“, Stand ${new Date(paket.zeit).toLocaleString()}: ${was}`);
        await planAuffrischen();
        await bewertungenAuffrischen();
      }
    }
    if (bericht) {
      const geaendert = bericht.karten + bericht.eintraege + bericht.dateienNeu + bericht.dateienAktualisiert + bericht.dateienGeloescht + bericht.konflikte.length;
      if (geaendert && !nurPlan(bericht)) {
        drive.neuLaden = true;
        drive.letzterBericht = bericht;
      }
    }
    const neu = await paketBauen(paket);
    const f = await paketAlsDatei(neu);
    await eigenesPaketMerken(neu);
    // der Profilname steht dabei, damit man den Stand auf einem anderen Gerät wiedererkennt
    const description = aktivesProfil().name;
    // Hat ein anderes Gerät inzwischen hochgeladen, dessen Stand erst holen statt ihn zu überschreiben
    const inzwischen = (await staendeHolen()).find((s) => s.name === datei);
    if (versuch < 3 && (inzwischen?.id !== stand?.id || inzwischen?.modifiedTime !== stand?.modifiedTime)) {
      const danach = await abgleichenInnen(versuch + 1, ueberschreiben);
      return danach && bericht ? berichteZusammen(bericht, danach) : danach;
    }
    const json = { 'Content-Type': 'application/json' };
    if (!id) {
      const meta = await api(API, { method: 'POST', headers: json, body: JSON.stringify({ name: datei, description, parents: ['appDataFolder'] }) });
      id = ((await meta.json()) as { id: string }).id;
    } else if (description && !stand?.description) await api(`${API}/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ description }) });
    await api(`${UPLOAD}/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/gzip' }, body: f });
    await paketAngekommen(neu);
    drive.zuletzt = Date.now();
    drive.abgelaufen = false;
    zuordnungAendern(PROFIL, { zuletzt: drive.zuletzt });
    if (drive.ordner) await ordnerAuffrischen(datei);
    return bericht ?? berichtLeer();
  } catch (e) {
    const m = fehlerText(e, 'Google Drive');
    drive.fehler = m === 'anmelden' ? '' : m;
    return null;
  } finally {
    drive.laeuft = false;
  }
}

/** Sichtbarer Ordner: Erlaubnis bei Google holen; angelegt wird er beim Abgleich nach der Rückkehr */
export function ordnerEinschalten() {
  sessionStorage.setItem('drive-jetzt', '1');
  void anmelden(false, true);
}
/** nicht mehr auffrischen; der Ordner in Drive bleibt, wie er ist */
export function ordnerAusschalten() {
  drive.ordnerFehler = '';
  ordnerMerken({ an: false });
}

/** Repertoires bei jedem Abgleich, die Komplett-Sicherung (viel größer) höchstens einmal am Tag.
 *  Ein Fehler hier darf den Abgleich nicht stören. */
async function ordnerAuffrischen(stand: string) {
  drive.ordnerFehler = '';
  try {
    const kopien: Kopie[] = [];
    if (folder.status === 'ready')
      for (const f of await alleDateien())
        if (/\.pgn$/i.test(f.pfad))
          kopien.push({ kennung: await pgnKennung(f.pfad), name: f.pfad.replaceAll('/', ' – '), typ: 'application/x-chess-pgn', inhalt: new Blob([f.daten as Uint8Array<ArrayBuffer>]) });
    const zeiten = ordnerLesen().sicherung ?? {};
    const faellig = Date.now() - (zeiten[PROFIL] ?? 0) > 86_400_000;
    const g = geraetName();
    // ohne die Repertoires des gesperrten Ordners bliebe die bisherige, vollständige Kopie nicht erhalten
    const neu = faellig ? await bauen(false) : null;
    if (neu && !neu.ohne.includes(PROFIL)) kopien.push({ kennung: 'sicherung-' + g.toLowerCase(), name: `${txt('gd.sicherungName', { g })}.json.gz`, typ: 'application/gzip', inhalt: neu.datei });
    const link = await ordnerFuellen(api, stand, aktivesProfil().name || txt('gd.ordnerRep'), kopien);
    ordnerMerken({ link, ...(neu && !neu.ohne.includes(PROFIL) ? { sicherung: { ...zeiten, [PROFIL]: Date.now() } } : {}) });
    if (neu && !neu.ohne.includes(PROFIL)) alsGesichertMerken();
  } catch (e) {
    const m = fehlerText(e, 'Google Drive');
    // Häkchen bei Google nicht gesetzt: ausschalten, damit nicht jeder Abgleich daran scheitert
    const erlaubnis = m.includes('insufficientPermissions');
    if (erlaubnis) ordnerMerken({ an: false });
    drive.ordnerFehler = erlaubnis ? 'erlaubnis' : m === 'anmelden' ? '' : m;
  }
}

/** gültiges Token? false mit drive.fehler = Google nicht erreichbar, false ohne = neu anmelden */
async function tokenOderFehler(): Promise<boolean> {
  drive.fehler = '';
  try {
    return !!(await frischesToken());
  } catch (e) {
    drive.fehler = fehlerText(e, 'Google');
    return false;
  }
}

/** Knopf „jetzt abgleichen“ (Startseite, Optionen): ohne gültiges Token erst neu bei Google anmelden – Leon 21.12.:
 *  das Token gilt nur 1 Stunde, danach tat der Knopf auf der Startseite einfach nichts. Nach der Rückkehr von Google
 *  gleicht beimStart() ab. */
export async function jetztAbgleichen(): Promise<Bericht | null> {
  if (!driveMoeglich || drive.aus) return null;
  if (!(await tokenOderFehler())) {
    if (drive.fehler) throw new Error(drive.fehler);
    drive.an = true;
    merken();
    sessionStorage.setItem('drive-jetzt', '1');
    if (!(await anmelden())) throw new Error(drive.fehler);
    return null;
  }
  const b = await abgleichen();
  if (b === null && !zugang() && !(await anmelden())) throw new Error(drive.fehler);
  if (b === null && drive.fehler) throw new Error(drive.fehler);
  return b;
}

/** Beim Start: abgleichen, oder still neu anmelden (einmal je Sitzung), wenn das Token abgelaufen ist */
export async function beimStart() {
  const jetzt = !!sessionStorage.getItem('drive-jetzt');
  sessionStorage.removeItem('drive-jetzt');
  if (!driveMoeglich || !drive.an || drive.aus || (!drive.auto && !jetzt)) return;
  await codeTausch;
  const schonFehler = drive.fehler; // von der Rückkehr aus der Anmeldung
  if (await tokenOderFehler()) {
    await abgleichen();
    return;
  }
  if (drive.fehler) return;
  drive.fehler = schonFehler;
  if (!drive.stillFehler && !sessionStorage.getItem('drive-still-versucht') && navigator.onLine) await anmelden(true);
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

/** Verbindung trennen (für alle Profile); auf Wunsch alle Stände in Drive löschen */
export async function trennen(dateiLoeschen: boolean) {
  try {
    if (dateiLoeschen && (await frischesToken())) {
      for (const s of await staendeHolen()) await api(`${API}/${s.id}`, { method: 'DELETE' });
    }
  } catch (e) {
    // sonst blieben die Stände in Drive liegen, obwohl sie gelöscht werden sollten
    if (!istNetzFehler(e)) throw e;
    drive.fehler = fehlerText(e, 'Google Drive');
    return;
  }
  try {
    // Refresh-Token widerrufen beendet auch alle Zugangs-Tokens
    const t = refreshToken() || token();
    if (t) await holen(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, { method: 'POST' }, 'Google', 8000).catch(() => {});
  } finally {
    localStorage.removeItem(LS_TOKEN);
    localStorage.removeItem(LS_REFRESH);
    drive.an = false;
    drive.wahl = null;
    drive.abgelaufen = false;
    drive.stillFehler = false;
    ordnerAusschalten();
    merken();
  }
}

/** drive.fehler als Satz (einige Gründe sind nur Kürzel) */
export const driveFehlerText = (e: unknown = new Error(drive.fehler)) => {
  const m = fehlerText(e, 'Google Drive');
  return m === 'abgelehnt' ? txt('gd.abgelehnt') : m === 'beschaedigt' ? txt('gd.beschaedigt') : m;
};

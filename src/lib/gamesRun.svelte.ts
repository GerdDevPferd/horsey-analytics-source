// Gemeinsamer Zustand des Partien-Checks (Reiter Partien, Startseite).
// „Prüfen“ läuft wie im alten Programm: neue Partien laden (Lichess, Chess.com, ggf. ältere für den Zeitraum),
// mit dem Repertoire abgleichen, Lichess-Analysen nachholen, dann Stockfish für Partien ohne Lichess-Analyse.
import { einreihen } from './prozesse.svelte';
import { fehlerText, holen } from './netz';
import { eroeffnungenErgaenzen } from './eroeffnungsTabelle';
import { get, set } from './db';
import { atmen } from './atmen';
import { istBeispiel } from './beispiel';
import { lichess } from './lichess.svelte';
import { folder } from './files.svelte';
import { loadAll, type LoadedRep } from './repertoires';
import * as G from './games';
import * as LC from './lc';
import * as LS from './ladestand';
import { istGeloescht } from './partieGeloescht';
import * as TR from './trainer';
import { trSettings } from './trainerSettings.svelte';
import { t } from './i18n.svelte';
import { opt as optionen } from './options.svelte';

// Klasse statt $state-Objekt: die Partien bleiben „roh“ (kein Proxy), damit sie
// in IndexedDB gespeichert werden können und Tausende Partien schnell bleiben.
// Geänderte Partien werden über version gemeldet.
class Run {
  data = $state.raw<G.GamesData | null>(null);
  version = $state(0);
  /** Ist die Auswertung gerade zu sehen? Setzt Games.svelte, solange es sie gibt. */
  sichtbar = $state.raw<(() => boolean) | null>(null);
  #zuletzt = 0;
  /** wie version, steht aber still, solange die Auswertung verdeckt ist: Sonst rechnete sie bei jeder neuen Bewertung aus
   *  dem Hintergrund alles neu, während du woanders bist. Alles in der Auswertung hängt an diesem Zähler. */
  bericht = $derived.by(() => (!this.sichtbar || this.sichtbar() ? (this.#zuletzt = this.version) : this.#zuletzt));
  busy = $state(false);
  progress = $state('');
  error = $state('');
  index = $state.raw<G.RepIndex | null>(null);
  /** alle Repertoire-Dateien (für „Repertoires ▾“) */
  reps = $state.raw<LoadedRep[]>([]);
  lc = $state<LC.LcSettings>(LC.lcDefaults());
  /** Zugfolge aus der Filterleiste; gilt bis zum Schließen und wird nicht gespeichert */
  zf = $state('');
  zfZuege = $derived(LC.zfNorm(this.zf));
  checkedFor: string | null = null;
  abort: AbortController | null = null;
}
export const run = new Run();

let lcLoaded = false;
async function ensureLc() {
  if (lcLoaded) return;
  run.lc = await LC.loadLc();
  lcLoaded = true; // erst jetzt: Nach einem Lesefehler gälten sonst Standardwerte und würden gespeichert
  await kontoNamen();
  kontoFilterSetzen();
}

/** Zählt die Partie mit den Filtern der Auswertung (Zeitraum, Konten, Gegner-Rating, Zugfolge)? Jeder Reiter mit
 *  Filterleiste nimmt genau diese Partien (Leon 30.12.: Zahlen wichen ab, weil die Partienliste Konten und Zeitraum ausließ). */
export const imBericht = (g: G.GameEntry) => LC.imZeitraum(g, run.lc.von, run.lc.bis) && (!run.zfZuege.length || LC.zfMatch(LC.zugKette(g), run.zfZuege));
/** die Partien der Auswertung nach den Filtern; meldet sich bei neuen Partien und geänderten Filtern */
export function berichtPartien(): G.GameEntry[] {
  void run.bericht;
  return Object.values(run.data?.partien ?? {}).filter(imBericht);
}

export function saveLc() {
  // Optionen ▾ gelten nur für den nächsten Lauf (wie im alten Programm) und werden nicht gespeichert
  return LC.saveLc({ ...($state.snapshot(run.lc) as LC.LcSettings), ohneStockfish: false, bewertungenNeu: false, offline: false });
}

export async function ensureLoaded() {
  await ensureLc();
  if (!run.data) {
    run.data = await G.loadGames();
    // ältere Chess.com-Partien hatten den Namen aus der Chess.com-Adresse (mit Zügen): einmal aus der Lichess-Liste neu
    if (await eroeffnungenErgaenzen(Object.values(run.data.partien))) await G.saveGames(run.data).catch(() => {}); // die Meldung zeigt db.ts
  }
  if (folder.status === 'ready' && run.checkedFor !== folder.name + ':' + folder.files.length) {
    run.checkedFor = folder.name + ':' + folder.files.length;
    await recheck();
  }
  return run.data;
}

/** nach dem Drive-Abgleich: Stockfish-Werte vom anderen Gerät übernehmen, ohne neu zu laden */
export async function bewertungenAuffrischen() {
  const d = run.data;
  if (!d) return;
  const neu: Record<string, Record<number, number>> = {};
  for (const [id, g] of Object.entries((await G.loadGames()).partien)) {
    const hier = d.partien[id];
    if (hier && g.evals_lokal && Object.keys(g.evals_lokal).some((ply) => hier.evals_lokal?.[+ply] === undefined)) neu[id] = g.evals_lokal;
  }
  if (!Object.keys(neu).length) return;
  G.bewertungenEintragen(d, neu);
  run.version++;
}

/** gewählte Repertoire-Dateien (leer = alle) */
export function selectedReps(reps = run.reps): LoadedRep[] {
  const sel = run.lc.repertoires;
  const s = reps.filter((r) => !sel.length || sel.includes(r.file.path));
  return s.length ? s : reps;
}

const gleicheListe = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** die Repertoires, aus denen run.index gebaut ist (loadAll liefert für unveränderte Dateien dieselben Objekte) */
let indexAus: LoadedRep[] = [];
/** Partien, deren Ergebnis zu run.index gehört */
let geprueft = new WeakSet<G.GameEntry>();
let pruefung: Promise<unknown> = Promise.resolve();

/** Alle Partien gegen das Repertoire prüfen, soweit sie nicht schon gegen genau dieses geprüft sind. Ändert sich ein
 *  Ergebnis, steht bei der Partie „geändert“. */
export function recheck(): Promise<number> {
  const p = pruefung.then(alleGegenRepertoire);
  pruefung = p.catch(() => {});
  return p;
}
async function alleGegenRepertoire(): Promise<number> {
  if (!run.data) return 0;
  await ensureLc();
  const reps = await loadAll();
  if (!gleicheListe(reps, run.reps)) run.reps = reps;
  const gewaehlt = selectedReps();
  let index = run.index;
  if (!index || !gleicheListe(gewaehlt, indexAus)) {
    index = G.buildIndex(gewaehlt);
    indexAus = [...gewaehlt];
    geprueft = new WeakSet();
  }
  const offen = Object.values(run.data.partien).filter((g) => !g.check || !geprueft.has(g));
  if (index === run.index && !offen.length) return 0;
  let changed = 0;
  const atme = atmen();
  for (const g of offen) {
    const p = atme();
    if (p) await p;
    const before = g.check?.status;
    g.check = G.checkGame(g, index);
    geprueft.add(g);
    if (before && before !== g.check.status) {
      g.vorher = before;
      changed++;
    }
  }
  run.index = index;
  run.version++;
  return changed;
}

/** Partien, die an run vorbei gespeichert wurden (Übernahme aus dem alten Programm), auch hier führen */
export function partienNachtragen(d: G.GamesData) {
  if (!run.data) return;
  for (const [id, g] of Object.entries(d.partien)) run.data.partien[id] ??= g;
  run.version++;
}

const teilen = (s: string) => s.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
/** Alle Konten (Optionen: mehrere Namen durch Komma getrennt, Leons Liste 26) */
export async function kontoNamen() {
  const li = teilen((await get<string>('lichess-name')) || lichess.username || '');
  const cc = teilen((await get<string>('chesscom-name')) ?? '');
  LC.kontoFilter.erste = { lichess: 'li:' + (li[0] ?? '').toLowerCase(), chesscom: 'cc:' + (cc[0] ?? '').toLowerCase() };
  return { lichess: li, chesscom: cc };
}
/** Erstes Konto je Plattform (eigener Name in Berichten) */
export async function names() {
  const k = await kontoNamen();
  return { lichess: k.lichess[0] ?? '', chesscom: k.chesscom[0] ?? '' };
}
/** Konten-Filter aus den Einstellungen übernehmen */
export function kontoFilterSetzen() {
  LC.kontoFilter.an = new Set(run.lc.konten ?? []);
  LC.kontoFilter.ratingVon = run.lc.ratingVon ?? 0;
  LC.kontoFilter.ratingBis = run.lc.ratingBis ?? 0;
  run.version++;
}

async function countInTrainer() {
  if (!run.data || !trSettings.fromGames) return 0;
  const reps = await loadAll();
  const sel = reps.filter((r) => !trSettings.files.length || trSettings.files.includes(r.file.path));
  const cards = TR.buildCards(sel.map((r) => ({ name: r.name, color: r.color, games: r.games })));
  const d = await TR.loadData();
  TR.zuegeErgaenzen(d, cards);
  const n = TR.applyGames(d, cards, Object.values(run.data.partien));
  await TR.saveData(d);
  return n;
}

function monthStart(m: string): number {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).getTime();
}

/** Filter, mit denen geladen wird (Optionen › Partien-Check) */
const ladeArt = () => `${optionen.lc_tempo || G.TEMPO}|${optionen.lc_nur_gewertet ? 1 : 0}`;

/** Beginnt der gewählte Zeitraum vor dem, was für ein Konto geladen ist? */
export async function aeltereFehlen(): Promise<boolean> {
  if (!run.lc.von || !run.data || istBeispiel) return false;
  const k = await kontoNamen();
  const keys = [...k.lichess.map((n) => 'li:' + n.toLowerCase()), ...k.chesscom.map((n) => 'cc:' + n.toLowerCase())];
  return keys.some((key) => LS.reichtNicht(run.data!.staende?.[key], monthStart(run.lc.von), ladeArt()));
}

export function cancel() {
  run.abort?.abort();
}

/** „Prüfen“: voller Lauf. mode „repertoires“ prüft nur die gespeicherten Partien neu (Repertoires ▾ › Übernehmen). */
export async function pruefen(mode: 'voll' | 'repertoires' = 'voll', afterwards?: (neu: number) => Promise<unknown>) {
  // Leon 20.12.: in die Warteschlange; der Nachlauf (Stockfish, Taktik) reiht sich danach selbst ein
  const nach = await einreihen(t('pr.partien'), () => pruefenInnen(mode), { key: 'partien', args: [mode] });
  if (nach?.weiter && afterwards) await afterwards(nach.neu);
}

/** weiter: der Nachlauf darf rechnen; neu: Zahl der neu geladenen Partien */
async function pruefenInnen(mode: 'voll' | 'repertoires'): Promise<{ weiter: boolean; neu: number }> {
  const data = await ensureLoaded();
  if (run.busy) return { weiter: false, neu: 0 };
  run.busy = true;
  run.error = '';
  run.abort = new AbortController();
  const signal = run.abort.signal;
  const opt = run.lc;
  let n = 0;
  let ccFehler = '';
  let liFehler = '';
  /** Konten, von denen gar nichts kam */
  let ausgefallen = 0;
  let gescheitert = false;
  const add = (g: G.GameEntry) => {
    if (data.partien[g.id] || istGeloescht(data, g.id)) return;
    if (run.index) g.check = G.checkGame(g, run.index);
    data.partien[g.id] = g;
    n++;
    run.progress = t('gm.loaded', { n });
  };
  /** Neues und, wenn der Zeitraum früher beginnt, Älteres. Gemerkt wird der Stand erst, wenn ein Abschnitt ganz da ist. */
  const nachladen = async (key: string, erstes: boolean, holen: (a: LS.Abschnitt, auf: (g: G.GameEntry) => void) => Promise<unknown>) => {
    const feld = key.startsWith('cc:') ? 'letzte_cc_ms' : 'letzte_partie_ms';
    const je = (data.letzte_je ??= {});
    const staende = (data.staende ??= {});
    const alt = (erstes ? data[feld] : je[key]) || 0;
    const bisher = staende[key]?.bis ?? alt;
    for (const a of LS.fehlend(staende[key], opt.von ? monthStart(opt.von) : 0, alt, ladeArt())) {
      if (a.vor !== undefined) run.progress = t('gm.loadingOlder');
      const zeiten: number[] = [];
      await holen(a, (g) => {
        zeiten.push(g.zeit_ms);
        g.konto = key;
        g.neu = bisher ? g.zeit_ms > bisher : erstes;
        add(g);
      });
      const stand = LS.geladen(staende[key], a, alt, ladeArt(), zeiten);
      if (stand) staende[key] = stand;
      const neueste = zeiten.reduce((x, z) => Math.max(x, z), alt);
      if (erstes) data[feld] = Math.max(data[feld], neueste);
      else je[key] = Math.max(je[key] ?? 0, neueste);
    }
  };
  try {
    for (const g of Object.values(data.partien)) g.vorher = undefined;
    const changed = folder.status === 'ready' ? await recheck() : 0;
    if (mode === 'voll' && !opt.offline && !istBeispiel) {
      for (const g of Object.values(data.partien)) g.neu = false;
      const konten = await kontoNamen();
      const ln = konten.lichess[0] ?? '';
      if (!konten.lichess.length && !konten.chesscom.length) throw new Error(t('gm.noName'));
      console.info(`Partien laden: Lichess ${konten.lichess.join(', ') || '–'}, Chess.com ${konten.chesscom.join(', ') || '– (kein Name in den Optionen)'}`);
      for (const [i, name] of konten.lichess.entries()) {
        const key = 'li:' + name.toLowerCase();
        run.progress = t('gm.loadingLichess') + (konten.lichess.length > 1 ? ` (${name})` : '');
        try {
          await nachladen(key, i === 0, (a, auf) => G.fetchLichess(name, a.nach && a.nach + 1, lichess.token, auf, signal, a.vor));
        } catch (e) {
          // ein Lichess-Fehler soll Chess.com nicht verhindern (und umgekehrt); Meldung am Ende
          if ((e as Error).name === 'AbortError') throw e;
          liFehler = fehlerText(e, 'Lichess');
          ausgefallen++;
          console.error(liFehler);
        }
      }
      for (const [i, name] of konten.chesscom.entries()) {
        const key = 'cc:' + name.toLowerCase();
        run.progress = t('gm.loadingChesscom') + (konten.chesscom.length > 1 ? ` (${name})` : '');
        try {
          await nachladen(key, i === 0, (a, auf) => G.fetchChesscom(name, a.nach, auf, signal, a.vor));
        } catch (e) {
          // Chess.com-Fehler sollen den Lichess-Teil nicht verhindern; Meldung am Ende
          if ((e as Error).name === 'AbortError') throw e;
          ccFehler = e instanceof G.ChesscomLuecke ? t('gm.ccFehlt', { m: e.monate.join(', ') }) : fehlerText(e, 'Chess.com');
          if (!(e instanceof G.ChesscomLuecke)) ausgefallen++;
          console.error(ccFehler);
        }
      }
      if (ausgefallen && ausgefallen === konten.lichess.length + konten.chesscom.length) throw new Error([liFehler, ccFehler].filter(Boolean).join(' '));
      data.zuletzt_geladen = Date.now();
      await eroeffnungenErgaenzen(Object.values(data.partien));
      console.info(`Partien: ${n} neue Partien`);
      // Lichess-Analysen nachholen (Partien, bei denen noch nicht gefragt wurde; mit Option auch die ohne Analyse)
      const open = Object.values(data.partien).filter(
        (g) => g.plattform === 'lichess' && (g.evals === undefined || (opt.bewertungenNeu && g.evals === null)),
      );
      // Bedenkzeit, Spieldauer (Spielvolumen) und Uhrzeiten (Zeit) für Partien, die das noch nicht haben
      const ohne = Object.values(data.partien).filter((g) => g.plattform === 'lichess' && (g.tc === undefined || g.uhr === undefined));
      if (!liFehler)
        try {
          if (open.length) {
            run.progress = t('gm.loadingEvals', { n: open.length });
            await G.fetchEvals(open, lichess.token, (i, k) => (run.progress = t('gm.loadingEvalsN', { i, n: k })), signal);
          }
          if (ohne.length) await G.fetchExtras(ohne, lichess.token, (i, k) => (run.progress = t('gm.loadingExtras', { i, n: k })), signal);
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
          liFehler = fehlerText(e, 'Lichess'); // die Partien sind da, der Rest kommt beim nächsten Lauf
          console.error(liFehler);
        }
      for (const [i, name] of konten.chesscom.entries()) {
        const key = 'cc:' + name.toLowerCase();
        const offen = Object.values(data.partien).filter((g) => g.plattform === 'chesscom' && g.uhr === undefined && (g.konto ? g.konto === key : i === 0));
        if (!offen.length) continue;
        try {
          await G.fetchChesscomUhren(name, offen, (j, k) => (run.progress = t('gm.loadingUhren', { i: j, n: k })), signal);
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
          console.warn('Uhrzeiten von Chess.com:', e); // Rest beim nächsten Lauf
        }
      }
      // Rating-Verlauf je Tempo (Startseite „Rating je Tempo“), wie zusatzdaten_nachladen im alten Programm
      if (ln && !liFehler) {
        try {
          const r = await holen(`https://lichess.org/api/user/${encodeURIComponent(ln)}/rating-history`, {
            headers: lichess.token ? { Authorization: `Bearer ${lichess.token}` } : {},
            signal,
          }, 'Lichess');
          const verlauf = r.ok ? await r.json() : null;
          if (Array.isArray(verlauf) && verlauf.length) await set('rating-history', { stand: Date.now(), verlauf });
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e;
        }
      }
    }
    data.lauf = { zeit: Date.now(), neu: n, geaendert: changed };
    await G.saveGames(data);
    const counted = mode === 'voll' ? await countInTrainer() : 0;
    run.progress = (mode === 'voll' ? t('gm.done', { n }) : t('gm.rechecked', { n: changed })) + (counted ? ' ' + t('gm.counted', { n: counted }) : '');
    if (liFehler || ccFehler) run.error = [liFehler, ccFehler].filter(Boolean).join(' ');
  } catch (e) {
    if ((e as Error).name !== 'AbortError') {
      run.error = fehlerText(e);
      gescheitert = true;
    }
    else run.progress = t('gm.aborted');
    // Speicher voll: hier nicht noch einmal werfen, sonst bricht die Ansicht ab, die den Lauf angestoßen hat
    await G.saveGames(data).catch((x) => (run.error ||= fehlerText(x)));
  } finally {
    run.busy = false;
    run.abort = null;
    run.version++;
  }
  // danach Stockfish für Partien ohne Lichess-Analyse (der Bericht ist schon fertig, Abbrechen schadet nicht)
  return { weiter: mode === 'voll' && !opt.ohneStockfish && optionen.lc_lokale_analyse && (!run.error || !gescheitert), neu: n };
}

/** Für die Startseite (Autostart): wie „Prüfen“. */
export const fetchNew = () => pruefen('voll');

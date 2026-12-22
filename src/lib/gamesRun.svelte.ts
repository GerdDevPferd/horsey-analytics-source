// Gemeinsamer Zustand des Partien-Checks (Reiter Partien, Startseite).
// „Prüfen“ läuft wie im alten Programm: neue Partien laden (Lichess, Chess.com, ggf. ältere für den Zeitraum),
// mit dem Repertoire abgleichen, Lichess-Analysen nachholen, dann Stockfish für Partien ohne Lichess-Analyse.
import { einreihen } from './prozesse.svelte';
import { eroeffnungenErgaenzen } from './eroeffnungsTabelle';
import { get, set } from './db';
import { istBeispiel } from './beispiel';
import { lichess } from './lichess.svelte';
import { folder } from './files.svelte';
import { loadAll, type LoadedRep } from './repertoires';
import * as G from './games';
import * as LC from './lc';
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
  busy = $state(false);
  progress = $state('');
  error = $state('');
  index = $state.raw<G.RepIndex | null>(null);
  /** alle Repertoire-Dateien (für „Repertoires ▾“) */
  reps = $state.raw<LoadedRep[]>([]);
  lc = $state<LC.LcSettings>(LC.lcDefaults());
  checkedFor: string | null = null;
  abort: AbortController | null = null;
}
export const run = new Run();

let lcLoaded = false;
async function ensureLc() {
  if (lcLoaded) return;
  lcLoaded = true;
  run.lc = await LC.loadLc();
  await kontoNamen();
  kontoFilterSetzen();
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
    if (await eroeffnungenErgaenzen(Object.values(run.data.partien))) await G.saveGames(run.data);
  }
  if (folder.status === 'ready' && run.checkedFor !== folder.name + ':' + folder.files.length) {
    run.checkedFor = folder.name + ':' + folder.files.length;
    await recheck();
  }
  return run.data;
}

/** gewählte Repertoire-Dateien (leer = alle) */
export function selectedReps(reps = run.reps): LoadedRep[] {
  const sel = run.lc.repertoires;
  const s = reps.filter((r) => !sel.length || sel.includes(r.file.path));
  return s.length ? s : reps;
}

/** Alle Partien neu gegen das Repertoire prüfen. Ändert sich ein Ergebnis, steht bei der Partie „geändert“. */
export async function recheck() {
  if (!run.data) return 0;
  await ensureLc();
  run.reps = await loadAll();
  run.index = G.buildIndex(selectedReps());
  let changed = 0;
  for (const g of Object.values(run.data.partien)) {
    const before = g.check?.status;
    g.check = G.checkGame(g, run.index);
    if (before && before !== g.check.status) {
      g.vorher = before;
      changed++;
    }
  }
  run.version++;
  return changed;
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
  const n = TR.applyGames(d, cards, Object.values(run.data.partien));
  await TR.saveData(d);
  return n;
}

function monthStart(m: string): number {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).getTime();
}

export function cancel() {
  run.abort?.abort();
}

/** „Prüfen“: voller Lauf. mode „repertoires“ prüft nur die gespeicherten Partien neu (Repertoires ▾ › Übernehmen). */
export async function pruefen(mode: 'voll' | 'repertoires' = 'voll', afterwards?: () => Promise<unknown>) {
  // Leon 20.12.: in die Warteschlange; der Nachlauf (Stockfish, Taktik) reiht sich danach selbst ein
  const nach = await einreihen(t('pr.partien'), () => pruefenInnen(mode), { key: 'partien', args: [mode] });
  if (nach && afterwards) await afterwards();
}

async function pruefenInnen(mode: 'voll' | 'repertoires'): Promise<boolean> {
  const data = await ensureLoaded();
  if (run.busy) return false;
  run.busy = true;
  run.error = '';
  run.abort = new AbortController();
  const signal = run.abort.signal;
  const opt = run.lc;
  let n = 0;
  let ccFehler = '';
  const add = (neu: boolean) => (g: G.GameEntry) => {
    if (g.plattform === 'lichess') {
      if (neu) data.letzte_partie_ms = Math.max(data.letzte_partie_ms, g.zeit_ms);
    } else data.letzte_cc_ms = Math.max(data.letzte_cc_ms, g.zeit_ms);
    if (data.partien[g.id]) return;
    g.neu = neu;
    if (run.index) g.check = G.checkGame(g, run.index);
    data.partien[g.id] = g;
    n++;
    run.progress = t('gm.loaded', { n });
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
      data.letzte_je ??= {};
      const je = data.letzte_je;
      for (const [i, name] of konten.lichess.entries()) {
        const key = 'li:' + name.toLowerCase();
        run.progress = t('gm.loadingLichess') + (konten.lichess.length > 1 ? ` (${name})` : '');
        const seit = i === 0 ? data.letzte_partie_ms : (je[key] ?? 0);
        await G.fetchLichess(name, seit ? seit + 1000 : 0, lichess.token, (g) => {
          g.konto = key;
          if (i > 0) je[key] = Math.max(je[key] ?? 0, g.zeit_ms);
          add(i === 0)(g);
          if (i > 0) g.neu = !!seit;
        }, signal);
        // Zeitraum ▾ „von“ vor der ältesten Partie: ältere Partien nachladen (gelten nicht als neu; nur erstes Konto)
        if (i > 0) continue;
        const oldest = data.aeltestes_ms || Math.min(...Object.values(data.partien).filter((g) => g.plattform === 'lichess' && g.zeit_ms).map((g) => g.zeit_ms));
        if (run.lc.von && Number.isFinite(oldest) && monthStart(run.lc.von) < oldest - 1000) {
          run.progress = t('gm.loadingOlder');
          await G.fetchLichess(name, monthStart(run.lc.von), lichess.token, (g) => {
            g.konto = key;
            add(false)(g);
          }, signal, oldest - 1);
          data.aeltestes_ms = monthStart(run.lc.von);
        }
      }
      for (const [i, name] of konten.chesscom.entries()) {
        const key = 'cc:' + name.toLowerCase();
        run.progress = t('gm.loadingChesscom') + (konten.chesscom.length > 1 ? ` (${name})` : '');
        try {
          const seit = i === 0 ? data.letzte_cc_ms : (je[key] ?? 0);
          await G.fetchChesscom(name, seit, (g) => {
            g.konto = key;
            if (i > 0) {
              je[key] = Math.max(je[key] ?? 0, g.zeit_ms);
              const vorher = data.letzte_cc_ms;
              add(true)(g);
              data.letzte_cc_ms = vorher;
            } else add(true)(g);
          }, signal);
        } catch (e) {
          // Chess.com-Fehler sollen den Lichess-Teil nicht verhindern; Meldung am Ende
          if ((e as Error).name === 'AbortError') throw e;
          ccFehler = String((e as Error).message ?? e);
          console.error(ccFehler);
        }
      }
      data.zuletzt_geladen = Date.now();
      await eroeffnungenErgaenzen(Object.values(data.partien));
      console.info(`Partien: ${n} neue Partien`);
      // Lichess-Analysen nachholen (Partien, bei denen noch nicht gefragt wurde; mit Option auch die ohne Analyse)
      const open = Object.values(data.partien).filter(
        (g) => g.plattform === 'lichess' && (g.evals === undefined || (opt.bewertungenNeu && g.evals === null)),
      );
      if (open.length) {
        run.progress = t('gm.loadingEvals', { n: open.length });
        await G.fetchEvals(open, lichess.token, (i, k) => (run.progress = t('gm.loadingEvalsN', { i, n: k })));
      }
      // Bedenkzeit und echte Spieldauer (Reiter Spielvolumen) für Partien, die das noch nicht haben
      const ohne = Object.values(data.partien).filter((g) => g.plattform === 'lichess' && g.tc === undefined);
      if (ohne.length) await G.fetchExtras(ohne, lichess.token, (i, k) => (run.progress = t('gm.loadingExtras', { i, n: k })), signal);
      // Rating-Verlauf je Tempo (Startseite „Rating je Tempo“), wie zusatzdaten_nachladen im alten Programm
      if (ln) {
        try {
          const r = await fetch(`https://lichess.org/api/user/${encodeURIComponent(ln)}/rating-history`, {
            headers: lichess.token ? { Authorization: `Bearer ${lichess.token}` } : {},
            signal,
          });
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
    if (ccFehler) run.error = ccFehler;
  } catch (e) {
    if ((e as Error).name !== 'AbortError') run.error = String((e as Error).message ?? e);
    else run.progress = t('gm.aborted');
    await G.saveGames(data);
  } finally {
    run.busy = false;
    run.abort = null;
    run.version++;
  }
  // danach Stockfish für Partien ohne Lichess-Analyse (der Bericht ist schon fertig, Abbrechen schadet nicht)
  return mode === 'voll' && !opt.ohneStockfish && optionen.lc_lokale_analyse && (!run.error || run.error === ccFehler);
}

/** Für die Startseite (Autostart): wie „Prüfen“. */
export const fetchNew = () => pruefen('voll');

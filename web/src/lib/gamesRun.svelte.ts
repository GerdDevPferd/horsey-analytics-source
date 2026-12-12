// Gemeinsamer Zustand des Partien-Checks (Reiter Partien, Startseite).
// „Prüfen“ läuft wie im alten Programm: neue Partien laden (Lichess, Chess.com, ggf. ältere für den Zeitraum),
// mit dem Repertoire abgleichen, Lichess-Analysen nachholen, dann Stockfish für Partien ohne Lichess-Analyse.
import { eroeffnungenErgaenzen } from './eroeffnungsTabelle';
import { get, set } from './db';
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

export async function names() {
  return {
    lichess: (await get<string>('lichess-name')) || lichess.username || '',
    chesscom: (await get<string>('chesscom-name')) ?? '',
  };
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
  const data = await ensureLoaded();
  if (run.busy) return;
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
    if (mode === 'voll' && !opt.offline) {
      for (const g of Object.values(data.partien)) g.neu = false;
      const { lichess: ln, chesscom: cn } = await names();
      if (!ln && !cn) throw new Error(t('gm.noName'));
      console.info(`Partien laden: Lichess ${ln || '–'}, Chess.com ${cn || '– (kein Name in den Optionen)'}`);
      if (ln) {
        run.progress = t('gm.loadingLichess');
        await G.fetchLichess(ln, data.letzte_partie_ms ? data.letzte_partie_ms + 1000 : 0, lichess.token, add(true), signal);
        // Zeitraum ▾ „von“ vor der ältesten Partie: ältere Partien nachladen (gelten nicht als neu)
        const oldest = data.aeltestes_ms || Math.min(...Object.values(data.partien).filter((g) => g.plattform === 'lichess' && g.zeit_ms).map((g) => g.zeit_ms));
        if (opt.von && Number.isFinite(oldest) && monthStart(opt.von) < oldest - 1000) {
          run.progress = t('gm.loadingOlder');
          await G.fetchLichess(ln, monthStart(opt.von), lichess.token, add(false), signal, oldest - 1);
          data.aeltestes_ms = monthStart(opt.von);
        }
      }
      if (cn) {
        run.progress = t('gm.loadingChesscom');
        try {
          await G.fetchChesscom(cn, data.letzte_cc_ms, add(true), signal);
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
          if (r.ok) await set('rating-history', { stand: Date.now(), verlauf: await r.json() });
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
  if (mode === 'voll' && !opt.ohneStockfish && optionen.lc_lokale_analyse && (!run.error || run.error === ccFehler) && afterwards) await afterwards();
}

/** Für die Startseite (Autostart): wie „Prüfen“. */
export const fetchNew = () => pruefen('voll');

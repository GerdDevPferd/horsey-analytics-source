// Gemeinsamer Zustand des Partien-Checks (Reiter Partien, Startseite).
import { get } from './db';
import { lichess } from './lichess.svelte';
import { folder } from './files.svelte';
import { loadAll } from './repertoires';
import * as G from './games';
import * as TR from './trainer';
import { trSettings } from './trainerSettings.svelte';
import { t } from './i18n.svelte';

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
  checkedFor: string | null = null;
}
export const run = new Run();

export async function ensureLoaded() {
  run.data ??= await G.loadGames();
  if (folder.status === 'ready' && run.checkedFor !== folder.name + ':' + folder.files.length) {
    run.checkedFor = folder.name + ':' + folder.files.length;
    await recheck();
  }
  return run.data;
}

export async function recheck() {
  if (!run.data) return;
  run.index = G.buildIndex(await loadAll());
  for (const g of Object.values(run.data.partien)) g.check = G.checkGame(g, run.index);
  run.version++;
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

export async function fetchNew() {
  const data = await ensureLoaded();
  if (run.busy) return;
  const { lichess: ln, chesscom: cn } = await names();
  if (!ln && !cn) return;
  run.busy = true;
  run.error = '';
  let n = 0;
  const add = (g: G.GameEntry) => {
    if (data.partien[g.id]) return;
    g.neu = true;
    if (run.index) g.check = G.checkGame(g, run.index);
    data.partien[g.id] = g;
    n++;
    run.progress = t('gm.loaded', { n });
    if (g.plattform === 'lichess') data.letzte_partie_ms = Math.max(data.letzte_partie_ms, g.zeit_ms);
    else data.letzte_cc_ms = Math.max(data.letzte_cc_ms, g.zeit_ms);
  };
  try {
    if (!run.index && folder.status === 'ready') await recheck();
    for (const g of Object.values(data.partien)) g.neu = false;
    if (ln) {
      run.progress = t('gm.loadingLichess');
      await G.fetchLichess(ln, data.letzte_partie_ms ? data.letzte_partie_ms + 1000 : 0, lichess.token, add);
    }
    if (cn) {
      run.progress = t('gm.loadingChesscom');
      await G.fetchChesscom(cn, data.letzte_cc_ms, add);
    }
    data.zuletzt_geladen = Date.now();
    await G.saveGames(data);
    const counted = await countInTrainer();
    run.progress = t('gm.done', { n }) + (counted ? ' ' + t('gm.counted', { n: counted }) : '');
  } catch (e) {
    run.error = String((e as Error).message ?? e);
    await G.saveGames(data);
  } finally {
    run.busy = false;
    run.version++;
  }
}

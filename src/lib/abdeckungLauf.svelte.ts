// Abdeckung und Repertoire-Check ohne offene Seite (Startseite › Daten und Sicherungen, Leon 20.12.)
// und das Holen fehlender Datenbank-Zahlen, das beim Tabwechsel weiterläuft.
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { get, set } from './db';
import { t } from './i18n.svelte';
import { starte, einreihen } from './prozesse.svelte';
import { explore, peek, NeedsLogin, RateLimited, type ExplorerResult } from './explorer.svelte';
import { rbEinst, rbFarbe, loadBuilder, type RbFilter } from './builder.svelte';
import { loadAll } from './repertoires';
import { eigeneZuege } from './eigene';
import { ensureLoaded } from './gamesRun.svelte';
import * as S from './stats';
import * as C from './check';
import type { Color } from './games';

/** Läuft gerade ein Holen? (Abdeckung-Seite und Startseite zeigen denselben Stand) */
export const holen = $state({ laeuft: false, text: '', gen: 0, fehler: '' });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Holt die Zahlen der Stellungen nacheinander; jede liegt sofort im Zwischenspeicher, Abbrechen verliert nichts. */
export function zahlenHolen(todo: string[], f: RbFilter, zwischendurch?: () => void): Promise<void> {
  // Leon 20.12.: in die Warteschlange statt gar nicht zu starten, wenn schon etwas läuft
  return einreihen(t('pr.zahlen'), () => zahlenHolenInnen(todo, f, zwischendurch), { key: 'zahlen', args: [todo, f] }).then(() => undefined);
}
async function zahlenHolenInnen(todo: string[], f: RbFilter, zwischendurch?: () => void): Promise<void> {
  if (holen.laeuft) return;
  const my = ++holen.gen;
  holen.laeuft = true;
  holen.fehler = '';
  const pr = starte(t('pr.zahlen'), zahlenAbbrechen);
  try {
    for (let i = 0; i < todo.length && my === holen.gen; i++) {
      holen.text = t('rs.fetching', { i: i + 1, n: todo.length });
      pr.status(holen.text);
      for (;;) {
        try {
          await explore(todo[i], f);
          break;
        } catch (e) {
          if (!(e instanceof RateLimited)) throw e;
          holen.text = t('pg.wait');
          for (let k = 0; k < 60 && my === holen.gen; k++) await sleep(1000);
          if (my !== holen.gen) break;
        }
      }
      if (i % 25 === 24) zwischendurch?.();
    }
    pr.fertig(my === holen.gen ? t('rs.fetching', { i: todo.length, n: todo.length }) : t('pr.abgebrochen'));
  } catch (e) {
    holen.fehler = e instanceof NeedsLogin ? t('rs.needLogin') : String((e as Error).message ?? e);
    pr.fehler(holen.fehler);
    throw e;
  } finally {
    if (my === holen.gen) {
      holen.laeuft = false;
      holen.text = '';
    }
    zwischendurch?.();
  }
}

export function zahlenAbbrechen() {
  holen.gen++;
  holen.laeuft = false;
  holen.text = '';
}

interface StatsEinst {
  nZug: number;
  ziel: number;
  zielZug: number;
  covQuelle?: 'db' | 'eigene';
}

/** Abdeckung wie unter Auswertung › Abdeckung rechnen (fehlende Zahlen vorher holen) und für die Startseite merken. */
export async function abdeckungLaufen(): Promise<void> {
  await loadBuilder();
  const st: StatsEinst = { nZug: 8, ziel: 50, zielZug: 4, covQuelle: 'db', ...((await get<Partial<StatsEinst>>('stats-settings')) ?? {}) };
  const f = ((await get<RbFilter>('rs-filter')) ?? $state.snapshot(rbEinst.filter)) as RbFilter;
  const reps = (await loadAll()).map((r) => (rbFarbe(r) === r.color ? r : { ...r, color: rbFarbe(r) }));
  const bs = S.basis([...reps.filter((r) => r.color === 'white'), ...reps.filter((r) => r.color === 'black')]);
  if (!bs.length) return;
  const need = S.needed(bs, st.nZug, st.zielZug);
  const fehlt: string[] = [];
  for (const fen of need) if (!(await peek(fen, f))) fehlt.push(fen);
  if (fehlt.length) await zahlenHolen(fehlt, f);
  const stats = new Map<string, ExplorerResult>();
  for (const fen of need) {
    const r = await peek(fen, f);
    if (r) stats.set(fen, r);
  }
  let covQ: S.CovQuelle | null = null;
  if (st.covQuelle === 'eigene') {
    const m = new Map<string, ExplorerResult | null>();
    for (const fen of need) {
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      for (const c of ['white', 'black'] as Color[]) m.set(c + '|' + fen, await eigeneZuege(pos, c));
    }
    covQ = { of: (fen, c) => m.get(c + '|' + fen) ?? null, min: S.MIN_EIGENE };
  }
  const res = S.evaluate(bs, (fen) => stats.get(fen) ?? null, st.nZug, st.zielZug, covQ);
  // je Farbe: Summe über die Dateien, bei nur einer Datei deren Wert
  const wert = (c: Color) => res.colorCov.find((x) => x.color === c)?.cov.value ?? res.files.find((x) => x.b.color === c)?.cov.value ?? null;
  await set('start-abdeckung', { zeit: Date.now(), w: wert('white'), b: wert('black'), ziel: st.ziel, zug: st.zielZug });
}

/** Repertoire-Check wie unter Auswertung › Repertoire-Check (gleiche Auswahl), nur Zeit und Verlauf merken. */
export function repCheckLaufen(): Promise<void> {
  return einreihen(t('pr.pruefen'), repCheckInnen, { key: 'rc' }).then(() => undefined);
}
async function repCheckInnen(): Promise<void> {
  const pr = starte(t('pr.pruefen'));
  try {
    const auswahl = (await get<string[]>('rc-repertoires')) ?? [];
    const alle = (await get<boolean>('rc-alle')) ?? false;
    const reps = (await loadAll()).filter((r) => !auswahl.length || auswahl.includes(r.file.path));
    const zahlen: Record<Color, { n: number; an: C.Analysis } | null> = { white: null, black: null };
    for (const farbe of ['white', 'black'] as Color[]) {
      const eigene = reps.filter((r) => r.color === farbe);
      if (!eigene.length) continue;
      const st = C.collect(eigene);
      zahlen[farbe] = { n: st.size, an: C.analyse(st, farbe, alle) };
    }
    await ensureLoaded();
    const zeit = Date.now();
    await set('rc-zeit', zeit);
    const sum = (f: (a: C.Analysis) => number) => (['white', 'black'] as Color[]).reduce((x, c) => x + (zahlen[c] ? f(zahlen[c]!.an) : 0), 0);
    const verlauf = (await get<{ zeit: number; w: number; s: number; k: number; l: number; v: number }[]>('rc-verlauf')) ?? [];
    verlauf.push({ zeit, w: zahlen.white?.n ?? 0, s: zahlen.black?.n ?? 0, k: sum((a) => a.conflicts.length), l: sum((a) => a.gaps.length), v: sum((a) => a.sides.length) });
    await set('rc-verlauf', verlauf.slice(-60));
    pr.fertig(t('st.rcFertig', { k: sum((a) => a.conflicts.length), l: sum((a) => a.gaps.length) }));
  } catch (e) {
    pr.fehler(e);
    throw e;
  }
}

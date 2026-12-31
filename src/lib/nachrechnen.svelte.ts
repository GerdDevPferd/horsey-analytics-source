// Partien ohne Computeranalyse still im Hintergrund ganz durchrechnen (Leon 28.12.), damit Fehler, Phasen und Überblick
// nicht nur auf den Partien stehen, die jemand auf Lichess analysieren ließ.
// Kein Prozess im Sinn von prozesse.svelte.ts: keine Meldung, keine Warteschlange, keine Bildschirmsperre (Leon 25.12.:
// unnötige Prozesse stören). Im Prozess-Fenster steht eine ruhige Zeile, die nichts aufklappt (Leon 28.12.), den Stand
// zeigt außerdem NachrechnenStand.svelte in den Ansichten, die davon leben.
// Gerechnet wird mit einem Kern und nur, solange sonst nichts rechnet; bei Akkubetrieb gar nicht.
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { istBeispiel } from './beispiel';
import { Engine, engineBeschaeftigt } from './engine';
import { cpNach } from './fehlerKarte';
import * as G from './games';
import { run } from './gamesRun.svelte';
import * as LC from './lc';
import { opt } from './options.svelte';
import { ganzBewertet } from './phasen';
import { aktivesProfil } from './profile';
import { prozesse } from './prozesse.svelte';
import { schlaf } from './takt.svelte';
import { t } from './i18n.svelte';

/** Knoten je Stellung, etwa 0,1 s. Probe an 40 Partien mit Lichess-Analyse (3.087 Züge): 0,15 ± 0,5 Fehler je Partie mehr
 *  als bei Lichess, je Phase höchstens 1,1 je 100 Züge Unterschied. Halb so viele Knoten: 0,33 ± 0,5. */
export const KNOTEN = 50_000;
const START_MS = 15_000;
/** so lange muss alles andere ruhen, bevor es weitergeht */
const RUHE_MS = 3_000;
/** so oft wird gespeichert und die Auswertung aufgefrischt; beides kostet bei Tausenden Partien spürbar Zeit */
const SICHERN_MS = 180_000;

const LS = 'nachrechnen';
/** Am Handy und Tablet von selbst aus: Dort kostet es Akku, und die Werte kommen über Drive vom PC */
function lesen(): boolean {
  try {
    const v = localStorage.getItem(LS);
    return v === null ? !matchMedia('(pointer: coarse)').matches : v === '1';
  } catch {
    return false;
  }
}
export const nach = $state({
  /** gilt je Gerät */
  an: lesen(),
  akku: false,
  /** gerechnete Partien, die noch nicht in der Auswertung stehen */
  fertig: 0,
  /** Stand für das Prozess-Fenster: offene Partien, alle Partien im Zeitraum, Halbzüge der offenen; 0 = nichts zu tun */
  rest: 0,
  gesamt: 0,
  zuege: 0,
  /** wartet, weil etwas anderes rechnet */
  wartet: false,
  /** ms je Stellung, gemessen */
  tempo: 100,
});
export function nachrechnenSetzen(an: boolean) {
  nach.an = an;
  try {
    localStorage.setItem(LS, an ? '1' : '0');
  } catch {
    /* gilt dann nur bis zum Schließen */
  }
}

/** geschätzte Restzeit in Worten */
export function dauerText(halbzuege: number): string {
  const min = (halbzuege * nach.tempo) / 60000;
  return min < 60 ? t('nr.min', { n: Math.max(1, Math.round(min)) }) : t('nr.std', { n: Math.round(min / 60) });
}

/** Partien im gewählten Zeitraum, denen noch Bewertungen fehlen, die neuesten zuerst.
 *  Bei Lichess-Partien, für die noch nicht nach einer Analyse gefragt wurde, wartet Stockfish die Antwort ab. */
export function offenePartien(partien: G.GameEntry[], von = '', bis = ''): G.GameEntry[] {
  return partien
    .filter((g) => G.ownResult(g) && !(g.plattform === 'lichess' && g.evals === undefined) && LC.plyCount(g) >= 2 && LC.imZeitraum(g, von, bis) && !ganzBewertet(g))
    .sort((a, b) => b.zeit_ms - a.zeit_ms);
}

/** Bewertet jede Stellung der Partie, die noch keinen Wert hat. null = Züge nicht lesbar oder abgebrochen */
export async function durchrechnen(g: G.GameEntry, werten: (fen: string) => Promise<number | null>): Promise<Record<number, number> | null> {
  const pos = Chess.default();
  const out: Record<number, number> = {};
  const sans = g.moves.split(' ').filter(Boolean);
  for (let ply = 1; ply <= sans.length; ply++) {
    const m = parseSan(pos, sans[ply - 1]);
    if (!m) return null;
    pos.play(m);
    if (cpNach(g, ply) !== null) continue;
    if (pos.isCheckmate()) out[ply] = pos.turn === 'white' ? -G.KAPPE : G.KAPPE;
    else if (pos.isEnd()) out[ply] = 0;
    else {
      const cp = await werten(makeFen(pos.toSetup()));
      if (cp === null) return null;
      out[ply] = G.clampCp(cp);
    }
  }
  return out;
}

/** Rechnet der Hintergrund gerade alle Partien durch? Dann muss das kein Prozess tun. */
export const nachrechnenAktiv = () => laeuft && erlaubt();
const erlaubt = () => nach.an && opt.lc_lokale_analyse && !nach.akku;
const beschaeftigt = () => run.busy || engineBeschaeftigt() || prozesse.wartend.length > 0 || prozesse.liste.some((p) => p.laeuft);
/** wartet, bis gerechnet werden darf und eine Weile nichts anderes gerechnet hat */
async function warten() {
  if (erlaubt() && !beschaeftigt()) return;
  nach.wartet = true;
  for (let ruhig = 0; ruhig < RUHE_MS; ) {
    await schlaf(500);
    ruhig = erlaubt() && !beschaeftigt() ? ruhig + 500 : 0;
  }
  nach.wartet = false;
}

/** fertig gerechnet, aber noch nicht gespeichert */
let neu: Record<string, Record<number, number>> = {};
let zuletzt = 0;
export async function sichern() {
  const w = neu;
  if (!Object.keys(w).length) return;
  neu = {};
  zuletzt = Date.now();
  if (run.data) G.bewertungenEintragen(run.data, w);
  nach.fertig = 0;
  run.version++;
  await G.bewertungenSpeichern(w);
}

async function schleife() {
  await schlaf(START_MS);
  let engine: Engine | null = null;
  const unlesbar = new Set<string>();
  /** Bei diesem Stand war nichts offen */
  let erledigt = '';
  for (;;) {
    await warten();
    const stand = `${run.version}|${run.lc.von}|${run.lc.bis}`;
    const alle = Object.values(run.data?.partien ?? {});
    const offen = stand === erledigt ? [] : offenePartien(alle, run.lc.von, run.lc.bis).filter((x) => !(x.id in neu) && !unlesbar.has(x.id));
    const g = offen[0];
    nach.rest = offen.length;
    nach.zuege = offen.reduce((a, x) => a + LC.plyCount(x), 0);
    if (g) nach.gesamt = alle.filter((x) => G.ownResult(x) && LC.imZeitraum(x, run.lc.von, run.lc.bis)).length;
    if (!g) {
      if (Object.keys(neu).length) await sichern();
      else if (run.data) erledigt = stand;
      engine?.destroy();
      engine = null;
      await schlaf(RUHE_MS);
      continue;
    }
    engine ??= new Engine(true);
    const e = engine;
    let w: Awaited<ReturnType<typeof durchrechnen>>;
    try {
      await e.whenReady();
      w = await durchrechnen(g, async (fen) => {
        await warten();
        const t0 = performance.now();
        const { cp } = await e.evalKnoten(fen, KNOTEN);
        nach.tempo += (performance.now() - t0 - nach.tempo) / 50;
        return cp;
      });
    } catch (x) {
      // Stockfish nicht zu laden (offline) oder abgestürzt: später weiter, nicht für immer aufhören
      console.warn('Nachrechnen:', x);
      e.destroy();
      engine = null;
      await schlaf(60_000);
      continue;
    }
    if (w) {
      neu[g.id] = w;
      nach.fertig = Object.keys(neu).length;
    } else unlesbar.add(g.id);
    if (Date.now() - zuletzt > SICHERN_MS) await sichern();
  }
}

interface Akku extends EventTarget {
  charging: boolean;
}
let laeuft = false;
/** einmal beim Start der App */
export function nachrechnenStarten() {
  if (laeuft || istBeispiel) return;
  laeuft = true;
  zuletzt = Date.now();
  void (navigator as Navigator & { getBattery?: () => Promise<Akku> }).getBattery?.().then((b) => {
    const setzen = () => (nach.akku = !b.charging);
    setzen();
    b.addEventListener('chargingchange', setzen);
  }, () => {});
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void sichern());
  const los = () => schleife().catch((e) => console.error('Nachrechnen:', e));
  // ist die App zweimal offen, rechnet nur ein Fenster
  if (navigator.locks) void navigator.locks.request(`nachrechnen-${aktivesProfil().id}`, los);
  else void los();
}

// Einstieg in 30 Sekunden (Leon 13.12.): Namen eingeben → eigene Partien laden → Start-Repertoire aus den
// eigenen Zügen bauen (im Browser-Speicher, ohne Ordner) → erstes Ergebnis zeigen; der Partien-Check läuft dahinter weiter.
import { get, set } from './db';
import { lichess } from './lichess.svelte';
import * as D from './derive';
import { folder, browserSpeicher, dateienSchreiben } from './files.svelte';
import { pruefen, run } from './gamesRun.svelte';
import { staerkeAusPartien } from './staerke';
import { loadAll } from './repertoires';
import * as PF from './profile';
import { fehlerText, istNetzFehler } from './netz';

export type Plattform = 'lichess' | 'chesscom';
export interface EinstiegStand {
  schritt: 'laden' | 'bauen';
  partien: number;
  /** die ersten geladenen Partien, sobald es VORAB sind: daraus gibt es schon vor dem Ende etwas zu sehen (Leon 30.12.) */
  vorab?: D.DGame[];
}
export interface EinstiegErgebnis {
  partien: number;
  weiss: number; // Züge im Repertoire (Stellungen, in denen du am Zug bist)
  schwarz: number;
  /** dasselbe, bevor teure Züge ersetzt wurden (ErstesErgebnis) */
  angelegtZahl: { weiss: number; schwarz: number };
  /** die geladenen Partien, neueste zuerst */
  spiele: D.DGame[];
  /** Pfade der hier angelegten Repertoires (alle anderen sind eigene) */
  angelegt: string[];
  /** was von welcher Plattform kam */
  quellen: Quelle[];
  /** Plattformen, von denen nichts kam, mit dem Grund */
  ausgefallen: { plattform: Plattform; grund: string }[];
}
export interface Quelle {
  plattform: Plattform;
  n: number;
  /** nur die neuesten; false = alle aus dem Zeitraum */
  begrenzt: boolean;
  /** älteste Partie (Sekunden) */
  seit: number | null;
  /** Monate, die nicht zu laden waren */
  fehlend: string[];
}

/** Start-Repertoire: Züge, die du in mindestens 3 Partien und 25 % der Fälle gespielt hast, bis 12 Züge tief */
const START_EINST: D.DSettings = { ...D.DEFAULTS, tiefe: 12 };

/** Höchstens so viele Partien je Plattform. Chess.com schickt ganze Monate auf einmal, Lichess nur 25 bis 60 Partien
 *  je Sekunde: Dort ist nach LICHESS_MS Schluss, sobald LICHESS_MIN da sind (Leon 25.12.: 300 waren zu wenig). */
const MAX = 1000;
const LICHESS_MIN = 300;
const LICHESS_MS = 20_000;
const VORAB = 100;

const monat = (vor: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - vor);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** gibt es auf dieser Plattform nicht */
export class NichtGefunden extends Error {
  constructor(public plattform: Plattform, public konto: string) {
    super('notfound');
  }
}
/** Name merken, ohne weitere dort eingetragene Konten („name1, name2“) zu verlieren */
async function merken(key: string, name: string) {
  const da = ((await get<string>(key)) ?? '').split(',').map((x) => x.trim().toLowerCase());
  if (!da.includes(name.toLowerCase())) await set(key, name);
}

/** Beide Plattformen auf einmal (Leon 22.12.): Das Start-Repertoire entsteht aus den Partien aller angegebenen Konten. */
export async function schnellstart(konten: Partial<Record<Plattform, string>>, en: boolean, stand: (s: EinstiegStand) => void, signal: AbortSignal): Promise<EinstiegErgebnis> {
  const liste = (['lichess', 'chesscom'] as const).map((p) => [p, konten[p]?.trim() ?? ''] as const).filter(([, n]) => n);
  if (!liste.length) throw new Error('name');
  // die letzten 12 Monate, ohne Bullet
  const q: D.Account['quelle'] = { anzahl: MAX, tempi: ['blitz', 'rapid', 'classical'], von: monat(11), bis: '' };
  stand({ schritt: 'laden', partien: 0 });
  const zahlen: Partial<Record<Plattform, number>> = {};
  const nix = async () => {};
  let vorab: D.DGame[] | undefined;
  // Fällt eine Plattform aus, geht es mit den Partien der anderen weiter
  const antworten = await Promise.all(
    liste.map(async ([p, n]): Promise<{ acc: D.Account } | { fehler: unknown }> => {
      const beginn = Date.now();
      let bisher: D.DGame[] = [];
      const genug = new AbortController();
      signal.addEventListener('abort', () => genug.abort());
      const fort = (z: number, spiele: D.DGame[]) => {
        if (p === 'lichess' && z >= LICHESS_MIN && Date.now() - beginn > LICHESS_MS) genug.abort(); // behält das Geladene
        zahlen[p] = z;
        bisher = spiele;
        if (!vorab && spiele.length >= VORAB) vorab = spiele.slice(0, VORAB);
        stand({ schritt: 'laden', partien: (zahlen.lichess ?? 0) + (zahlen.chesscom ?? 0), vorab });
      };
      try {
        return { acc: await (p === 'chesscom' ? D.fetchAccountChesscom(n, q, signal, fort, nix) : D.fetchAccount(n, q, lichess.token, genug.signal, fort, nix)) };
      } catch (e) {
        // verschrieben oder abgebrochen: das soll der Nutzer entscheiden
        if ((e as Error).message === 'notfound') throw new NichtGefunden(p, n);
        if ((e as Error).name === 'AbortError' || signal.aborted) throw e;
        console.warn(`Einstieg, ${p}:`, e);
        // mitten im Laden abgerissen: mit dem, was da ist, lässt sich schon arbeiten
        if (istNetzFehler(e) && bisher.length >= VORAB) return { acc: { name: n, zeit: Date.now(), spiele: [...bisher], quelle: q, fertig: false, begrenzt: true, ...(p === 'chesscom' ? { plattform: p } : {}) } };
        zahlen[p] = 0;
        return { fehler: e };
      }
    }),
  );
  const da = antworten.flatMap((a, i) => ('acc' in a ? [{ plattform: liste[i][0], acc: a.acc }] : []));
  const ausgefallen = antworten.flatMap((a, i) => ('fehler' in a ? [{ plattform: liste[i][0], grund: fehlerText(a.fehler, liste[i][0] === 'chesscom' ? 'Chess.com' : 'Lichess') }] : []));
  if (!da.length) throw new Error(ausgefallen.map((a) => a.grund).join(' '));
  const accs = da.map((x) => x.acc);
  // erst merken, wenn es die Konten gibt
  for (const [p, n] of liste) await merken(p === 'chesscom' ? 'chesscom-name' : 'lichess-name', n);
  // Begrüßung mit Namen statt „Standard“ (Profilname noch leer)
  const pf = PF.aktivesProfil();
  if (!pf.name) {
    PF.profilUmbenennen(pf.id, liste[0][1]);
    localStorage.setItem('profil-name-gefragt', '1');
  }
  const acc: D.Account = { ...accs[0], spiele: accs.flatMap((a) => a.spiele).sort((a, b) => (b.t ?? 0) - (a.t ?? 0)) };
  const quellen = accs.map((a, i) => ({
    plattform: da[i].plattform,
    n: a.spiele.length,
    begrenzt: !!a.begrenzt,
    seit: a.spiele.reduce<number | null>((x, g) => (g.t && (x === null || g.t < x) ? g.t : x), null),
    fehlend: a.fehlend ?? [],
  }));
  stand({ schritt: 'bauen', partien: acc.spiele.length, vorab: vorab ?? acc.spiele });
  if (folder.status !== 'ready') await browserSpeicher();
  // Leon 24.12.: Wer für eine Farbe schon ein Repertoire hat, bekommt dafür kein zweites
  const farben = new Set((await loadAll()).map((r) => r.color));
  const vorhanden = new Set(folder.files.map((f) => f.path.toLowerCase()));
  const dateien: { pfad: string; text: string }[] = [];
  const zahl = { weiss: 0, schwarz: 0 };
  for (const white of [true, false]) {
    if (farben.has(white ? 'white' : 'black')) continue;
    const baum = D.tree(acc.spiele, white, START_EINST);
    if (!baum.kinder.length) continue;
    zahl[white ? 'weiss' : 'schwarz'] = D.stellungenAmZug(baum);
    const titel = en ? `My repertoire ${white ? 'White' : 'Black'}` : `Mein Repertoire ${white ? 'Weiß' : 'Schwarz'}`;
    const text = D.pgn(acc, white, START_EINST, en, false).replace(/^\[Event "[^"]*"\]/, `[Event "${titel}"]`);
    let pfad = `${titel}.pgn`;
    for (let i = 2; vorhanden.has(pfad.toLowerCase()); i++) pfad = `${titel} ${i}.pgn`; // nichts überschreiben
    dateien.push({ pfad, text });
  }
  if (dateien.length) await dateienSchreiben(dateien, true);
  // Leon 24.12.: auf das Ergebnis nicht warten lassen, der Partien-Check läuft als Prozess weiter
  void pruefen('voll')
    .then(() => staerkeAusPartien(Object.values(run.data?.partien ?? {})))
    .catch((e) => console.error(e));
  return { partien: acc.spiele.length, ...zahl, angelegtZahl: zahl, spiele: acc.spiele, angelegt: dateien.map((d) => d.pfad), quellen, ausgefallen };
}

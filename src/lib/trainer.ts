// Trainer „Eröffnungen“: Spaced Repetition über alle Stellungen deines Repertoires, in denen du am Zug bist.
// Format und Rechnung wie im alten Programm (repertoire_trainer.json), damit Lernstände 1:1 übernommen werden können:
// Schlüssel "white|<EPD>", Karte {intervall (Tage), ease, richtig, falsch, faellig (Unix-Sekunden), zuletzt}.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { epd } from './stellung';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci, parseUci } from 'chessops/util';
import type { ChildNode, Node, PgnNodeData } from 'chessops/pgn';
import { aendern, get, set } from './db';
import { trainerZusammen } from './zusammen';
import { ausSchnell } from './varianten.svelte';
import { type PgnGame, startPos, visibleComment } from './pgntree';

/**
 * Einstellungen der Wiederholung (Optionen › Trainer, Leon 19.12.); trainerSettings setzt sie nach dem Laden.
 * fehlerSek: falsch gespielte Stellung kommt nach so vielen Sekunden wieder; faktor: Abstände × faktor
 * (0,7 = öfter, 1,4 = seltener). Der Faktor gilt immer für den normalen Abstand (CardState.basis), nicht für den schon
 * verkürzten: Sonst blieben kurze Abstände bei 2 Tagen stehen.
 */
export const trEinst = { fehlerSek: 60, faktor: 1 };
/** Neue Stellungen pro Tag; negativ = ohne Begrenzung */
const neuRest = (d: TrainerData, newPerDay: number) => (newPerDay < 0 ? Infinity : Math.max(0, newPerDay - d.tag.neu));

export interface CardState {
  intervall?: number;
  /** normaler Abstand ohne Faktor; fehlt, wenn er dem intervall entspricht */
  basis?: number;
  ease?: number;
  richtig?: number;
  falsch?: number;
  faellig?: number;
  zuletzt?: number;
  kasten?: number;
  partie?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface TrainerData {
  karten: Record<string, CardState>;
  tag: { datum: string; neu: number; richtig: number; falsch: number };
  verlauf?: Record<string, Record<string, number>>;
  stand_tage?: Record<string, Record<string, number>>;
  verlauf_seit?: string;
  [k: string]: unknown;
}

export interface Card {
  key: string;
  farbe: 'white' | 'black';
  start: string;
  /** Züge vom Start bis zur Stellung (UCI wie chessops) */
  weg: string[];
  loesung: string[];
  kom: string;
  ordnung: number;
  /** Rang nach Häufigkeit in deinen Partien (0 = häufigste), falls gewählt: lib/haeufigkeit.ts */
  rang?: number;
  datei: string;
  /** Erklärung (Trainer › Fallen) */
  text?: string;
}

const TR_TAGE = [0, 1, 3, 7, 14, 30, 60, 120];
const now = () => Date.now() / 1000;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export { epd };

export async function loadData(): Promise<TrainerData> {
  const d = (await get<TrainerData>('trainer')) ?? ({ karten: {} } as TrainerData);
  d.karten ??= {};
  if (d.tag?.datum !== today()) d.tag = { datum: today(), neu: 0, richtig: 0, falsch: 0 };
  return d;
}

/** Speichert und nimmt dabei auf, was ein anderes Fenster, ein anderer Reiter oder der Abgleich inzwischen eingetragen hat
 *  (je Karte gilt die zuletzt geübte). d enthält danach beides; gibt die Zahl der so übernommenen Karten zurück. */
export async function saveData(d: TrainerData): Promise<number> {
  let n = 0;
  await aendern<TrainerData>('trainer', (alt) => {
    n = alt ? trainerZusammen(d, alt) : 0;
    return d;
  });
  return n;
}

/**
 * Lernstand der Eröffnungen zurücksetzen (Leon 19.12.). Taktik-Karten bleiben. Der alte Stand wird unter
 * „zurückgesetzt|trainer|<Zeit>“ beiseitegelegt; `zurueckgesetzt` sorgt dafür, dass der Abgleich mit dem
 * anderen Gerät die alten Karten nicht zurückholt.
 */
export async function lernstandZuruecksetzen(): Promise<number> {
  const d = await loadData();
  await set(`zurückgesetzt|trainer|${Date.now()}`, structuredClone(d));
  let n = 0;
  for (const k of Object.keys(d.karten)) {
    if (k.startsWith('taktik|')) continue;
    delete d.karten[k];
    n++;
  }
  d.zurueckgesetzt = now();
  d.tag = { datum: today(), neu: 0, richtig: 0, falsch: 0 };
  await set('trainer', d); // ersetzen, nicht zusammenführen: Der alte Tageszähler soll weg
  return n;
}

/** Karten aus allen Dateien. Reihenfolge wie im alten Programm: Hauptlinie bis zum Ende,
 *  dann die Abzweigungen – so bauen die Stellungen aufeinander auf. */
export function buildCards(
  files: { name: string; color: 'white' | 'black'; games: PgnGame[] }[],
  schnitte?: Record<'white' | 'black', Set<string>> | null,
): Map<string, Card> {
  const cards = new Map<string, Card>();
  let ordnung = 0;
  const aus = ausSchnell();
  for (const f of files) {
    for (const g of f.games) {
      let start: Position;
      try {
        start = startPos(g);
      } catch {
        continue;
      }
      const startFen = makeFen(start.toSetup());
      const stack: [Node<PgnNodeData>, Position, string[]][] = [[g.moves, start, []]];
      while (stack.length) {
        const [n, pos, weg] = stack.pop()!;
        if (!n.children.length) continue;
        const kids: [ChildNode<PgnNodeData>, string, Position][] = [];
        for (const c of n.children) {
          const m = parseSan(pos, c.data.san);
          if (!m) continue;
          const np = pos.clone();
          np.play(m);
          kids.push([c, makeUci(normalizeMove(pos, m)), np]);
        }
        // abgewählte Seitenvarianten (eigene Züge) weglassen, samt allem dahinter
        if (pos.turn === f.color && kids.length > 1) {
          const e = epd(pos);
          const an = kids.filter(([, u]) => !aus(e, u));
          if (an.length < kids.length) kids.splice(0, kids.length, ...an);
        }
        if (pos.turn === f.color && kids.length) {
          const key = `${f.color}|${epd(pos)}`;
          const loes = kids.map(([, u]) => u);
          const kom = kids.map(([c]) => visibleComment((c.data.comments ?? []).join(' '))).filter(Boolean).join(' ');
          const have = cards.get(key);
          if (have) {
            for (const u of loes) if (!have.loesung.includes(u)) have.loesung.push(u);
            if (kom && !have.kom.includes(kom)) have.kom = `${have.kom} ${kom}`.trim();
          } else {
            cards.set(key, { key, farbe: f.color, start: startFen, weg, loesung: loes, kom, ordnung: ordnung++, datei: f.name });
          }
        }
        for (let i = kids.length - 1; i >= 0; i--) {
          // „Ohne seltene Stellungen“: Gegnerzüge in seltene Stellungen beim Training weglassen
          if (schnitte && pos.turn !== f.color && schnitte[f.color]?.has(epd(kids[i][2]))) continue;
          stack.push([kids[i][0], kids[i][2], [...weg, kids[i][1]]]);
        }
      }
    }
  }
  return cards;
}

export function interval(x: CardState | undefined): number {
  if (!x) return 0;
  if (x.intervall !== undefined) return x.intervall;
  return x.kasten ? TR_TAGE[Math.min(x.kasten, TR_TAGE.length - 1)] : 0;
}

type Note = 1 | 2 | 3 | 4;
/** Nächster normaler Abstand in Tagen je Bewertung, ohne den eingestellten Faktor */
function normal(x: CardState | undefined): Record<Note, number> {
  // nach einem Fehler ist intervall 0, dann zählt auch die Basis nicht mehr
  const iv = interval(x) && (x?.basis ?? interval(x));
  const ease = x?.ease ?? 2.5;
  const gut = iv === 0 ? 1 : iv < 3 ? 3 : Math.round(iv * ease);
  const schwer = iv === 0 ? 1 : gut > 1 ? Math.max(1, Math.min(gut - 1, Math.round(iv * 1.2))) : 1;
  const leicht = iv === 0 ? 3 : Math.max(gut + 1, Math.round(iv * ease * 1.3));
  return { 1: 0, 2: schwer, 3: gut, 4: leicht };
}
const mitFaktor = (n: number) => (n ? Math.max(1, Math.round(n * (trEinst.faktor || 1))) : 0);
/** Nächster Abstand in Tagen je Bewertung 1 (nochmal) … 4 (leicht). */
export function preview(x: CardState | undefined): Record<Note, number> {
  const n = normal(x);
  return { 1: 0, 2: mitFaktor(n[2]), 3: mitFaktor(n[3]), 4: mitFaktor(n[4]) };
}
/** Abstand nach einer Bewertung in die Karte eintragen; gibt die Tage zurück */
function weiter(x: CardState, note: Note): number {
  const n = normal(x)[note];
  x.intervall = mitFaktor(n);
  if (x.intervall === n) delete x.basis;
  else x.basis = n;
  return x.intervall;
}

/** Reihenfolge neuer Stellungen: häufigste zuerst (rang), sonst wie im Repertoire */
const neuZuerst = (a: Card, b: Card) => (a.rang ?? a.ordnung) - (b.rang ?? b.ordnung);

export function queue(d: TrainerData, cards: Map<string, Card>, newPerDay: number): string[] {
  const t = now();
  const due = [...cards.keys()].filter((k) => d.karten[k] && (d.karten[k].faellig ?? 0) <= t);
  const restNew = neuRest(d, newPerDay);
  const fresh = [...cards.values()].filter((c) => !d.karten[c.key]).sort(neuZuerst).slice(0, restNew === Infinity ? undefined : restNew).map((c) => c.key);
  // häufigste zuerst (Leon 22.12.): erst alles Fällige, dann die neuen nach Rang
  if (fresh.length && cards.get(fresh[0])!.rang !== undefined) return [...due.sort((a, b) => cards.get(a)!.ordnung - cards.get(b)!.ordnung), ...fresh];
  return [...due, ...fresh].sort((a, b) => cards.get(a)!.ordnung - cards.get(b)!.ordnung);
}

/** tr_modus_liste für Kritisch/Fallen: neue und fällige Stellungen, neue zuerst, sonst in Repertoire-Reihenfolge. */
export function queueAll(d: TrainerData, cards: Map<string, Card>): string[] {
  const t = now();
  return [...cards.values()]
    .filter((c) => (d.karten[c.key]?.faellig ?? 0) <= t)
    .sort((a, b) => Number(a.key in d.karten) - Number(b.key in d.karten) || (a.key in d.karten ? a.ordnung - b.ordnung : neuZuerst(a, b)))
    .map((c) => c.key);
}

/** Die letzte Antwort kam aus einer eigenen Partie (applyGames) und war richtig, nicht aus dem Trainer */
export const ausPartie = (x: CardState | undefined): boolean => !!x?.partie?.ok && x.zuletzt === x.partie.t;

/** gelernt: zuletzt richtig (Leon 30.12.: falsch Beantwortetes zählt nicht mehr); ausPartien: davon aus eigenen Partien bekannt */
export function counts(d: TrainerData, cards: Map<string, Card>, newPerDay: number) {
  const t = now();
  let due = 0;
  let learned = 0;
  let ausPartien = 0;
  let fresh = 0;
  for (const k of cards.keys()) {
    const x = d.karten[k];
    if (!x) fresh++;
    else {
      if (interval(x) > 0) learned++;
      if (ausPartie(x)) ausPartien++;
      if ((x.faellig ?? 0) <= t) due++;
    }
  }
  return { total: cards.size, due, learned, ausPartien, newToday: Math.min(fresh, neuRest(d, newPerDay)) };
}

/** tr_log: eine Wiederholung im Verlauf zählen (Tag der Wiederholung), dazu Stand von heute. */
function log(d: TrainerData, art: string, ok: boolean, t?: number) {
  const dt = t ? new Date(t * 1000) : new Date();
  const day = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const v = ((d.verlauf ??= {})[day] ??= {});
  v[art] = (v[art] ?? 0) + 1;
  if (!ok) v[`${art}_f`] = (v[`${art}_f`] ?? 0) + 1;
  d.verlauf_seit ??= today();
  const z = { e: 0, es: 0, t: 0, ts: 0 };
  for (const [k, x] of Object.entries(d.karten)) {
    const tk = k.startsWith('taktik|');
    z[tk ? 't' : 'e']++;
    if (interval(x) >= 21) z[tk ? 'ts' : 'es']++;
  }
  (d.stand_tage ??= {})[today()] = z;
}

/** Antwort prüfen. Falsch: Karte zurück auf Anfang, kommt nach der eingestellten Zeit wieder. */
export function answer(d: TrainerData, card: Card, uci: string): boolean {
  const ok = card.loesung.includes(uci);
  let x = d.karten[card.key];
  if (!x) {
    x = d.karten[card.key] = { intervall: 0, ease: 2.5, richtig: 0, falsch: 0 };
    d.tag.neu++;
  }
  if (ok) {
    x.richtig = (x.richtig ?? 0) + 1;
    d.tag.richtig++;
  } else {
    x.intervall = 0;
    x.ease = Math.max(1.3, (x.ease ?? 2.5) - 0.2);
    x.faellig = now() + trEinst.fehlerSek;
    x.falsch = (x.falsch ?? 0) + 1;
    d.tag.falsch++;
  }
  x.zuletzt = now();
  log(d, 'rep', ok);
  return ok;
}

/** _tk_falsch: Taktik-Aufgabe falsch – zurück auf Anfang, kommt nach der eingestellten Zeit wieder. */
export function tkFalsch(d: TrainerData, key: string) {
  const x = (d.karten[key] ??= { intervall: 0, ease: 2.5, richtig: 0, falsch: 0 });
  x.intervall = 0;
  x.ease = Math.max(1.3, (x.ease ?? 2.5) - 0.2);
  x.faellig = now() + trEinst.fehlerSek;
  x.falsch = (x.falsch ?? 0) + 1;
  x.zuletzt = now();
  d.tag.falsch++;
  log(d, 'tk', false);
}
/** tk_zug am Ende ohne Fehler: richtig zählen (Bewertung folgt mit rateKey). */
export function tkRichtig(d: TrainerData, key: string): CardState {
  const x = (d.karten[key] ??= { intervall: 0, ease: 2.5, richtig: 0, falsch: 0 });
  x.richtig = (x.richtig ?? 0) + 1;
  x.zuletzt = now();
  d.tag.richtig++;
  log(d, 'tk', true);
  return x;
}
/** tr_bewerten für einen Schlüssel (Taktik). */
export function rateKey(d: TrainerData, key: string, note: 1 | 2 | 3 | 4): number {
  return rate(d, { key } as Card, note);
}

/** Bewertung nach richtiger Antwort: 1 nochmal, 2 schwer, 3 gut, 4 leicht. */
export function rate(d: TrainerData, card: Card, note: 1 | 2 | 3 | 4): number {
  const x = d.karten[card.key];
  const days = weiter(x, note);
  x.ease = Math.min(3, Math.max(1.3, (x.ease ?? 2.5) + { 1: -0.2, 2: -0.15, 3: 0, 4: 0.15 }[note]));
  delete x.kasten;
  x.zuletzt = now(); // sonst gälte die Fassung ohne Bewertung beim Zusammenführen als gleich alt
  x.faellig = now() + (note === 1 ? trEinst.fehlerSek : days * 86400);
  return days;
}

export type Stage = 'neu' | 'lern' | 'kurz' | 'mittel' | 'sicher';
export function stage(x: CardState | undefined): Stage {
  if (!x) return 'neu';
  const iv = interval(x);
  return iv < 1 ? 'lern' : iv < 7 ? 'kurz' : iv < 21 ? 'mittel' : 'sicher';
}

export function positionOf(card: Card): Position {
  const p = Chess.fromSetup(parseFen(card.start).unwrap()).unwrap();
  for (const u of card.weg) p.play(parseUci(u)!);
  return p;
}

/** Lernstände aus dem alten Programm übernehmen. Je Karte gewinnt die zuletzt geübte. */
export function mergeImport(d: TrainerData, old: TrainerData): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  for (const [k, x] of Object.entries(old.karten ?? {})) {
    const mine = d.karten[k];
    if (!mine) {
      d.karten[k] = x;
      added++;
    } else if ((x.zuletzt ?? 0) > (mine.zuletzt ?? 0)) {
      d.karten[k] = x;
      updated++;
    }
  }
  for (const field of ['verlauf', 'stand_tage'] as const) {
    const src = old[field];
    if (!src) continue;
    const dst = (d[field] ??= {});
    for (const [day, v] of Object.entries(src)) if (!dst[day]) dst[day] = v;
  }
  if (old.verlauf_seit && (!d.verlauf_seit || old.verlauf_seit < d.verlauf_seit)) d.verlauf_seit = old.verlauf_seit;
  // übrige Felder (z. B. für Kritisch/Taktik in späteren Etappen) unverändert mitnehmen
  for (const [k, v] of Object.entries(old)) if (!(k in d)) d[k] = v;
  return { added, updated };
}

/**
 * Echte Partien als Wiederholung (wie im alten Programm): Repertoire-Zug gespielt = „Gut“, wenn die Karte neu oder
 * fällig war; abgewichen = zurückgesetzt und sofort fällig. Jede Partie einmal, in zeitlicher Reihenfolge, und nur,
 * wenn sie neuer ist als die letzte Wiederholung der Karte. Erledigte Partien stehen in d.partien_sr.
 */
export function applyGames(
  d: TrainerData,
  cards: Map<string, Card>,
  games: { id: string; zeit_ms: number; farbe: 'white' | 'black'; moves: string; link: string; check?: { status: string; halbzuege: number } }[],
): number {
  const done = (d.partien_sr ??= {}) as Record<string, number>;
  const todo = games
    .filter((g) => g.id && !done[g.id] && g.check && ['abweichung', 'neuerung', 'ende'].includes(g.check.status))
    .sort((a, b) => a.zeit_ms - b.zeit_ms);
  let n = 0;
  for (const g of todo) {
    done[g.id] = 1;
    const t = g.zeit_ms / 1000 || now();
    const sans = g.moves.split(' ').filter(Boolean);
    const r = Math.min(g.check!.halbzuege, sans.length);
    const pos = Chess.default();
    for (let i = 0; i < Math.min(r + 1, sans.length); i++) {
      const m = parseSan(pos, sans[i]);
      if (!m) break;
      if (pos.turn === g.farbe) {
        const key = `${g.farbe}|${epd(pos)}`;
        const card = cards.get(key);
        if (card) {
          let x = d.karten[key];
          const u = makeUci(normalizeMove(pos, m));
          if (x && (x.zuletzt ?? 0) > t) {
            // im Trainer schon später geübt
          } else if (i < r && card.loesung.includes(u)) {
            x ??= d.karten[key] = { intervall: 0, ease: 2.5, richtig: 0, falsch: 0 };
            if ((x.faellig ?? 0) <= t) {
              const days = weiter(x, 3);
              x.faellig = t + days * 86400;
              x.richtig = (x.richtig ?? 0) + 1;
              x.zuletzt = t;
              x.partie = { t, link: g.link, ok: true, halbzug: i };
              log(d, 'partie', true, t);
              n++;
            }
          } else if (i === r && g.check!.status === 'abweichung' && !card.loesung.includes(u)) {
            x ??= d.karten[key] = { intervall: 0, ease: 2.5, richtig: 0, falsch: 0 };
            x.intervall = 0;
            x.ease = Math.max(1.3, (x.ease ?? 2.5) - 0.2);
            x.faellig = t;
            x.falsch = (x.falsch ?? 0) + 1;
            x.zuletzt = t;
            x.partie = { t, link: g.link, ok: false, halbzug: i, zug: sans[i] };
            log(d, 'partie', false, t);
            n++;
          }
        }
      }
      pos.play(m);
    }
  }
  return n;
}

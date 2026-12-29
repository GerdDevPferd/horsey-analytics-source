// Buchleser: alles, was länger rechnet (Bretter suchen, Diagramme lesen, Züge deuten); läuft im Worker (buchArbeit.ts).
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import * as D from './diagramm';
import { bretterFinden, grau, type Brett } from './brettSuche';
import { amZugFinden, untenFinden, volleFen, zeichenFinden, zifferSicht, type Seite, type Textstueck } from './amZug';
import { ENG, UM, type BrettBilder } from './buchSeite';
import { fluss, type Fluss, type Stueck } from './buchText';
import { lesen, type BuchDiagramm, type Gelesen, type Zeichen } from './buchZuege';

export interface Lesung {
  felder: D.Felder;
  erg: D.Ergebnis;
  dreh: boolean;
  zug: Seite | null;
  zugSicher: boolean;
  fen: string;
  /** Figuren, Seite am Zug und Regeln ohne Zweifel */
  sicher: boolean;
}

export const AUFTRAEGE = {
  /** Alle Diagramme der Seite, in Punkten */
  bretter({ img, s }: { img: ImageData; s: number }): Brett[] {
    return bretterFinden(grau(img)).map((b) => ({ x: b.x / s, y: b.y / s, w: b.w / s, h: b.h / s, schiefX: b.schiefX / s, schiefY: b.schiefY / s, wert: b.wert }));
  },
  /** Stellung eines Diagramms; unten/zug = Vorgabe des Nutzers, leer = selbst finden */
  diagramm({ bilder, b, text, gelernt, unten = '', zug = '' }: { bilder: BrettBilder; b: Brett; text: Stueck[]; gelernt: D.Vorlagen; unten?: Seite | ''; zug?: Seite | '' }): Lesung {
    const kante = Math.min(b.w, b.h);
    const lage = (px: number, rand: number): Brett => {
      const s = px / kante;
      const m = kante * rand * s;
      return { x: m, y: m, w: b.w * s, h: b.h * s, schiefX: b.schiefX * s, schiefY: b.schiefY * s, wert: b.wert };
    };
    const felder = D.felder(bilder.nah, lage(360, ENG));
    const um: Textstueck[] = text.map((t) => ({ str: t.s, x: (t.x - b.x) / b.w, y: (t.y - b.y) / b.w, w: t.w / b.w, h: t.h / b.w }));
    const g = grau(bilder.um);
    const l = lage(420, UM);
    const zeichen = zeichenFinden(g, l, um);
    const ziffern = zifferSicht(g, l);
    let erg = D.erkennen(felder, gelernt);
    const hoehe = b.h / b.w;
    const dreh = (unten || untenFinden(erg.boardFen, um, hoehe, ziffern)) === 'b';
    if (dreh) erg = D.erkennen(felder, gelernt, true);
    const z = zug ? { zug, sicher: true } : amZugFinden(erg.boardFen, um, hoehe, zeichen);
    const fen = volleFen(erg.boardFen, z.zug ?? 'w');
    const s = parseFen(fen);
    // Leon 28.12.: Nur bei Zweifeln nachfragen
    return { felder, erg, dreh, zug: z.zug, zugSicher: z.sicher, fen, sicher: z.sicher && !erg.unsicher.length && s.isOk && Chess.fromSetup(s.value).isOk };
  },
  /** Züge der Seiten; fluss = Lesefolge der Seite „mit“ (für die Lage der Züge) */
  zuege({ seiten, zeichen, mit }: { seiten: { nr: number; stuecke: Stueck[]; diagramme: BuchDiagramm[] }[]; zeichen: Zeichen; mit?: number }): { g: Gelesen; fluss?: Fluss } {
    const alle = seiten.map((s) => ({ ...s, fluss: fluss(s.stuecke, s.diagramme) }));
    return { g: lesen(alle, zeichen), fluss: alle.find((s) => s.nr === mit)?.fluss };
  },
};
export type Auftraege = typeof AUFTRAEGE;

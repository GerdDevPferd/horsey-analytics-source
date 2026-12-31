// Zwei Stände desselben Eintrags zusammenführen: beim Abgleich zweier Geräte (abgleich.ts) und bei jedem Speichern, denn
// ein zweites Fenster oder der Abgleich kann inzwischen etwas eingetragen haben (Prüfung vom 30.12., Fund 12).
import { ersetzer } from './komplettFormat';
import { staendeZusammen, type Ladestand } from './ladestand';
import { geloeschtZusammen } from './partieGeloescht';
import type { Grab as PartieGrab } from './games';
import type { TrainerData, CardState } from './trainer';

export function trainerZusammen(d: TrainerData, x: TrainerData): number {
  let n = 0;
  d.karten ??= {};
  // Lernstand zurückgesetzt (Optionen › Trainer): ältere Eröffnungs-Karten gelten nicht mehr – auf keiner Seite
  const reset = Math.max(+(d.zurueckgesetzt as number) || 0, +(x.zurueckgesetzt as number) || 0);
  if (reset) {
    d.zurueckgesetzt = reset;
    for (const [k, c] of Object.entries(d.karten)) {
      if (!k.startsWith('taktik|') && (c.zuletzt ?? 0) < reset) {
        delete d.karten[k];
        n++;
      }
    }
  }
  for (const [k, c] of Object.entries(x.karten ?? {})) {
    if (reset && !k.startsWith('taktik|') && (c.zuletzt ?? 0) < reset) continue;
    const m = d.karten[k];
    if (!m || (c.zuletzt ?? 0) > (m.zuletzt ?? 0)) {
      d.karten[k] = c as CardState;
      n++;
    } else if (!m.zuege && c.zuege && c.zuletzt === m.zuletzt) m.zuege = c.zuege; // nachgetragen (trainer.zuegeErgaenzen)
  }
  if (x.tag && d.tag?.datum === x.tag.datum) {
    for (const f of ['neu', 'richtig', 'falsch'] as const) d.tag[f] = Math.max(d.tag[f] ?? 0, x.tag[f] ?? 0);
  } else if (x.tag && (!d.tag || x.tag.datum > d.tag.datum)) d.tag = x.tag;
  for (const feld of ['verlauf', 'stand_tage'] as const) {
    const src = x[feld];
    if (!src) continue;
    const dst = (d[feld] ??= {});
    for (const [tag, werte] of Object.entries(src)) {
      const ziel = (dst[tag] ??= {});
      for (const [k, v] of Object.entries(werte)) ziel[k] = Math.max(ziel[k] ?? 0, v);
    }
  }
  if (x.verlauf_seit && (!d.verlauf_seit || x.verlauf_seit < d.verlauf_seit)) d.verlauf_seit = x.verlauf_seit;
  const sr = x.partien_sr as Record<string, number> | undefined;
  if (sr) {
    const ziel = (d.partien_sr ??= {}) as Record<string, number>;
    for (const [k, v] of Object.entries(sr)) ziel[k] = Math.max(ziel[k] ?? 0, v);
  }
  for (const [k, v] of Object.entries(x)) if (!(k in d)) d[k] = v;
  return n;
}

export type Obj = Record<string, unknown>;
export const istObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Map) && !(v instanceof Set);
export const zeitVon = (v: unknown) => (istObj(v) ? +(v.zeit as number) || +(v.zuletzt as number) || 0 : 0);

/** Vereinigung je Schlüssel; bei beiden vorhanden gewinnt der neuere (zeit/zuletzt), sonst der eigene */
export function mapZusammen(a: Obj | undefined, b: Obj | undefined, zeit: (v: unknown) => number = zeitVon): [Obj, number] {
  const out: Obj = { ...(a ?? {}) };
  let n = 0;
  for (const [k, v] of Object.entries(b ?? {})) {
    if (!(k in out) || zeit(v) > zeit(out[k])) {
      if (JSON.stringify(out[k], ersetzer) !== JSON.stringify(v, ersetzer)) n++;
      out[k] = v;
    }
  }
  return [out, n];
}

/**
 * Partien: dieselbe Partie haben oft beide Geräte (jedes lädt sie selbst von Lichess). Dann zählt nicht „wer neuer ist“,
 * sondern was schon berechnet ist: fehlende Lichess-Bewertungen, Mittelspiel-Grenze und eigene Stockfish-Werte werden
 * ergänzt (Leon 19.12.: das Handy rechnete nach dem Abgleich alles nach, was der PC schon bewertet hatte).
 */
export function partienZusammen(a: Obj | undefined, b: Obj | undefined): [Obj, number, number] {
  const out: Obj = { ...(a ?? {}) };
  let n = 0;
  let nurBew = 0;
  for (const [id, v] of Object.entries(b ?? {})) {
    const hier = out[id] as Obj | undefined;
    if (!hier) {
      out[id] = v;
      n++;
      continue;
    }
    const fremd = v as Obj;
    const neu: Obj = { ...hier };
    let anders = false;
    // selbst hinzugefügte Partie: Die zuletzt geänderten Partiedaten gelten
    if ((+(fremd.geaendert as number) || 0) > (+(hier.geaendert as number) || 0)) {
      for (const f of ['meta', 'geaendert', 'farbe', 'zeit_ms', 'gegner', 'gegnerElo', 'eigeneElo', 'ergebnis', 'tempo', 'tc']) neu[f] = fremd[f];
      anders = true;
    }
    let bew = false;
    for (const f of ['evals', 'mittel', 'tc', 'dauer', 'uhr', 'aufZeit', 'opening']) {
      if (neu[f] == null && fremd[f] != null) {
        neu[f] = fremd[f];
        anders = true;
      }
    }
    const fl = fremd.evals_lokal as Record<string, number> | undefined;
    if (fl && Object.keys(fl).length) {
      const hl = { ...((neu.evals_lokal as Record<string, number>) ?? {}) };
      for (const [ply, cp] of Object.entries(fl)) {
        if (!(ply in hl)) {
          hl[ply] = cp;
          bew = true;
        }
      }
      neu.evals_lokal = hl;
    }
    if (anders || bew) out[id] = neu;
    if (anders) n++;
    else if (bew) nurBew++;
  }
  return [out, n, nurBew];
}

/** Bestand der Partien: eigener Stand mit einem anderen (anderes Gerät oder anderes Fenster) */
export function bestandZusammen(lokal: Obj, fremd: Obj): [Obj, number, number] {
  const [partien, n, nurBew] = partienZusammen(lokal.partien as Obj, fremd.partien as Obj);
  const out: Obj = { ...fremd, ...lokal, partien };
  for (const f of ['letzte_partie_ms', 'letzte_cc_ms', 'zuletzt_geladen']) out[f] = Math.max(+(lokal[f] as number) || 0, +(fremd[f] as number) || 0);
  if (lokal.staende || fremd.staende) out.staende = staendeZusammen(lokal.staende as Record<string, Ladestand>, fremd.staende as Record<string, Ladestand>);
  const g = geloeschtZusammen(partien, lokal.geloescht as Record<string, PartieGrab>, fremd.geloescht as Record<string, PartieGrab>);
  if (Object.keys(g.geloescht).length) out.geloescht = g.geloescht;
  // Was hier schon gelöscht war, kam gerade nur aus dem Paket und zählt nicht als neu
  const nurDrueben = Object.keys(g.geloescht).filter((id) => g.geloescht[id].weg && !(lokal.partien as Obj)?.[id] && (fremd.partien as Obj)?.[id]).length;
  return [out, n + g.weg - 2 * nurDrueben, nurBew + (g.anders ? 1 : 0)];
}

/** gelöschte Analysen: { [id]: Zeit in Sekunden wie Saved.zeit }; wer danach noch geändert wurde, bleibt */
export const AN_WEG = 'analysen-geloescht';
export type AnWeg = Record<string, number>;
export type Analyse = { id: string; zeit?: number };
export const ohneGeloeschte = <T extends Analyse>(l: T[], weg: AnWeg = {}): T[] => l.filter((a) => !(weg[a.id] >= (a.zeit ?? 0)));
export function analysenZusammen<T extends Analyse>(lokal: T[], fremd: T[]): [T[], number] {
  const m = new Map(lokal.map((x) => [x.id, x]));
  let n = 0;
  for (const x of fremd) {
    const y = m.get(x.id);
    if (!y || (x.zeit ?? 0) > (y.zeit ?? 0)) {
      m.set(x.id, x);
      n++;
    }
  }
  return [[...m.values()], n];
}

/** Eintrag aus einem Paket oder einer Sicherung: Unbrauchbares aussortieren, sonst scheitert die Ansicht bei jedem Öffnen.
 *  undefined = gar nicht übernehmen */
export function brauchbar(k: string, v: unknown): unknown {
  if (k === 'analyses') return Array.isArray(v) ? v.filter((a) => istObj(a) && typeof a.id === 'string' && Array.isArray(a.knoten) && istObj(a.knoten[0]) && typeof a.knoten[0].f === 'string' && a.knoten.every((n) => !n || Array.isArray((n as Obj).k))) : undefined;
  const feld = { trainer: 'karten', games: 'partien', tactics: 'aufgaben', endgames: 'aufgaben', vorteil: 'aufgaben' }[k];
  return feld && !(istObj(v) && (v[feld] === undefined ? k !== 'trainer' : istObj(v[feld]))) ? undefined : v;
}

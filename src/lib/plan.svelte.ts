// Trainingsplan (Leon 19.12.): tägliches oder wöchentliches Übungsvolumen, gemessen in Zeit (oder Partien).
// Die App misst selbst, wie lange du im Trainer, bei Taktik, Endspielen, im Spielen-Reiter und bei der Analyse warst;
// Freiaufgaben (Theorie lesen, Buch …) hakst du ab oder trägst Minuten ein. Nicht geschaffte Zeit kann auf den
// nächsten Tag übertragen werden. Die Startseite zeigt die Aufgaben des Tages.
import { adresse } from './adressen';
import { get, set } from './db';

export type Art = 'eroeffnungen' | 'taktik' | 'endspiele' | 'spielen' | 'analyse' | 'buecher' | 'partien' | 'frei';
export const ARTEN: Art[] = ['eroeffnungen', 'taktik', 'endspiele', 'spielen', 'analyse', 'buecher', 'partien', 'frei'];
/** Arten, deren Zeit die App selbst misst (Leon 21.12.: Bücher = Zeit im Buchleser) */
export const GEMESSEN: Art[] = ['eroeffnungen', 'taktik', 'endspiele', 'spielen', 'analyse', 'buecher'];
/** Tempo für Aufgaben der Art „partien“ (eigene Partien auf Lichess/Chess.com, gezählt aus der Auswertung) */
export const TEMPI = ['alle', 'Bullet', 'Blitz', 'Rapid', 'Classical'] as const;

export interface Aufgabe {
  id: string;
  art: Art;
  /** eigener Name (Freiaufgaben; sonst optional) */
  titel?: string;
  /** Ziel in Minuten (bei „partien“: Anzahl Partien) */
  ziel: number;
  /** je Tag oder je Woche */
  zeitraum: 'tag' | 'woche';
  /** nur an diesen Wochentagen (0 = Sonntag … 6 = Samstag); leer = jeden Tag. Nur für zeitraum 'tag'. */
  tage: number[];
  /** Art „partien“: Tempo */
  tempo?: (typeof TEMPI)[number];
  /** Freiaufgabe: nur abhaken (true) oder Minuten eintragen (false) */
  haken?: boolean;
  /** Freiaufgabe zu einem Buch aus der Bücherliste */
  buch?: string;
  /** Art „analyse“: gezählt in eigenen Partien (Standard, Leon 20.12.) oder in Minuten */
  einheit?: 'partien' | 'min';
}

export interface Buch {
  id: string;
  titel: string;
  autor?: string;
  seiten?: number;
  /** bis zu dieser Seite gelesen */
  seite?: number;
  fertig?: boolean;
}

export interface Plan {
  an: boolean;
  aufgaben: Aufgabe[];
  /** nicht geschaffte Zeit auf die nächsten Tage übertragen */
  uebertragen: boolean;
  buecher: Buch[];
  /** erster Tag des Plans (für die Übertragung) */
  seit: string;
  zeit: number;
}

/** je Tag (JJJJ-MM-TT) und Aufgabe bzw. gemessener Art: Sekunden, abgehakt.
 *  z: wann von Hand geändert (abgehakt, Häkchen entfernt, Minuten eingetragen); beim Zusammenführen gilt dann das Neuere */
export type Log = Record<string, Record<string, { sek?: number; fertig?: boolean; z?: number }>>;

const KEY = 'trainingsplan';
const LOG = 'plan-log';

export const tagVon = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const heute = () => tagVon(new Date());
const neueId = () => Math.random().toString(36).slice(2, 10);

export const plan = $state<{ p: Plan; log: Log; geladen: boolean }>({
  p: { an: false, aufgaben: [], uebertragen: false, buecher: [], seit: heute(), zeit: 0 },
  log: {},
  geladen: false,
});

let laden: Promise<void> | null = null;
export function planLaden(): Promise<void> {
  laden ??= (async () => {
    const [p, l] = await Promise.all([get<Plan>(KEY), get<Log>(LOG)]);
    if (p) plan.p = { ...plan.p, ...p };
    // Leon 20.12.: „Partien analysieren“ zählt Partien statt Minuten – alte Aufgaben einmal umstellen
    for (const a of plan.p.aufgaben)
      if (a.art === 'analyse' && !a.einheit) {
        a.einheit = 'partien';
        a.ziel = Math.max(1, Math.round(a.ziel / 20));
      }
    if (l) plan.log = l;
    plan.geladen = true;
  })();
  return laden;
}

/** nach dem Drive-Abgleich: Plan und Zeiten vom anderen Gerät übernehmen, ohne neu zu laden */
export async function planAuffrischen() {
  if (!laden) return;
  await laden;
  const [p, l] = await Promise.all([get<Plan>(KEY), get<Log>(LOG)]);
  if (p && (p.zeit ?? 0) > plan.p.zeit) plan.p = { ...plan.p, ...p };
  if (l) plan.log = logZusammen(l, $state.snapshot(plan.log) as Log)[0];
}

export async function planSpeichern() {
  plan.p.zeit = Date.now();
  await set(KEY, $state.snapshot(plan.p));
}

let logTimer: ReturnType<typeof setTimeout> | null = null;
function logSpeichern(sofort = false) {
  if (logTimer) clearTimeout(logTimer);
  // mit dem Gespeicherten zusammenführen: ein Drive-Abgleich kann inzwischen Zeiten vom anderen Gerät eingetragen haben
  const los = async () => {
    try {
      const [m] = logZusammen((await get<Log>(LOG)) ?? {}, $state.snapshot(plan.log) as Log);
      plan.log = m;
      await set(LOG, m);
    } catch {
      /* egal */
    }
  };
  if (sofort) los();
  else logTimer = setTimeout(los, 3000);
}

export function neueAufgabe(art: Art): Aufgabe {
  return {
    id: neueId(),
    art,
    ziel: art === 'partien' ? 2 : art === 'analyse' ? 1 : 15,
    zeitraum: 'tag',
    tage: [],
    tempo: art === 'partien' ? 'alle' : undefined,
    haken: art === 'frei' ? true : undefined,
    einheit: art === 'analyse' ? 'partien' : undefined,
  };
}
/** wird in Partien gezählt (eigene Partien gespielt bzw. analysiert) */
export const zaehltPartien = (a: Aufgabe) => a.art === 'partien' || (a.art === 'analyse' && a.einheit !== 'min');

/** Welche eigene Partie gerade im Analysebrett offen ist (setzt Analysis.svelte) */
export const analyseJetzt = { partie: '' };
/** so lange muss eine eigene Partie analysiert werden, damit sie zählt */
export const ANALYSE_MIN_SEK = 180;
export function neuesBuch(titel: string): Buch {
  return { id: neueId(), titel };
}

// ---------- Zeit messen ----------

/** Welche gemessene Art gehört zur aktuellen Ansicht? */
export function artDerAnsicht(hash: string): Art | null {
  const [v, unter] = adresse(hash).slice(1).split('/');
  if (v === 'trainer') {
    if (unter === 'taktik' || unter === 'woodpecker' || unter === 'blunder') return 'taktik';
    if (unter === 'endspiele') return 'endspiele';
    if (unter === 'spielen' || unter === 'verwerten') return 'spielen';
    if (unter === 'plan' || unter === 'fortschritt') return null;
    if (unter === 'buch') return 'buecher';
    return 'eroeffnungen';
  }
  if (v === 'analysis') return 'analyse';
  return null;
}

const TAKT = 5; // Sekunden
const RUHE = 120; // ohne Eingabe länger als das: keine Übungszeit
const RUHE_BUCH = 600;
/** Leon 25.12.: kurz in einen Reiter schauen ist keine Übungszeit. Erst ab so vielen Sekunden zählt ein Bereich, dann von Anfang an */
export const MINDEST_SEK = 60;
/** so lange darf man dazwischen weg sein, ohne dass die Mindestzeit neu beginnt */
const PAUSE = 120;

/** Hält die Zeit eines Besuchs zurück, bis er als Übung gilt: Mindestzeit erreicht und im Bereich etwas getan (nicht nur geöffnet) */
export class Besuche {
  private offen = new Map<Art, { seit: number; zuletzt: number; sek: number; partien: Record<string, number>; zaehlt: boolean }>();
  /** ein Takt im Bereich; gibt zurück, was jetzt gutzuschreiben ist */
  takt(art: Art, partie: string, jetzt: number, eingabe: number, sek = TAKT): { sek: number; partien: Record<string, number> } | null {
    let b = this.offen.get(art);
    if (!b || jetzt - b.zuletzt > PAUSE * 1000) this.offen.set(art, (b = { seit: jetzt, zuletzt: jetzt, sek: 0, partien: {}, zaehlt: false }));
    b.zuletzt = jetzt;
    b.sek += sek;
    if (partie) b.partien[partie] = (b.partien[partie] ?? 0) + sek;
    b.zaehlt ||= b.sek >= MINDEST_SEK && eingabe > b.seit;
    if (!b.zaehlt) return null;
    const gut = { sek: b.sek, partien: b.partien };
    b.sek = 0;
    b.partien = {};
    return gut;
  }
}
const besuche = new Besuche();
/** erste Übung, auch ohne Trainingsplan (zeitMessen meldet sie einmal) */
const ersteUebung = new Besuche();
/** Leon 29.12.: Zeit läuft nur, solange die App das aktive Fenster ist; ein anderes Fenster davor hält sie an, auch wenn man die App noch sieht.
 *  Auf Touch-Geräten zählt nur die Sichtbarkeit: dort meldet hasFocus nicht verlässlich, und Fenster nebeneinander sind die Ausnahme */
export function appAktiv(d: Pick<Document, 'visibilityState' | 'hasFocus'> = document, maus = matchMedia('(hover: hover) and (pointer: fine)').matches): boolean {
  return d.visibilityState === 'visible' && (!maus || d.hasFocus());
}
let letzteEingabe = Date.now();
let gestartet = false;
/** Messung starten (einmal, aus main.ts) */
export function zeitMessen(beiErsterUebung?: () => void) {
  if (gestartet) return;
  gestartet = true;
  const merk = () => (letzteEingabe = Date.now());
  for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, merk, { passive: true, capture: true });
  planLaden();
  setInterval(() => {
    if (!appAktiv()) return;
    const art = artDerAnsicht(location.hash);
    if (!art) return;
    if (beiErsterUebung && art !== 'analyse' && ersteUebung.takt(art, '', Date.now(), letzteEingabe)) {
      beiErsterUebung();
      beiErsterUebung = undefined;
    }
    if (!plan.geladen || !plan.p.an) return;
    // beim Lesen bleibt man oft länger ohne Eingabe auf einer Seite
    if (Date.now() - letzteEingabe > (art === 'buecher' ? RUHE_BUCH : RUHE) * 1000) return;
    // Leon 21.12.: Partieanalyse zählt nur, wenn eine eigene Partie im Analysebrett offen ist
    if (art === 'analyse' && !analyseJetzt.partie) return;
    const gut = besuche.takt(art, art === 'analyse' ? analyseJetzt.partie : '', Date.now(), letzteEingabe);
    if (!gut) return;
    schonFertigMerken();
    const t = heute();
    const tag = (plan.log[t] ??= {});
    const e = (tag['@' + art] ??= {});
    e.sek = (e.sek ?? 0) + gut.sek;
    // eigene Partie im Analysebrett: Zeit je Partie; ab ANALYSE_MIN_SEK (über alle Tage) gilt sie als analysiert –
    // an dem Tag, an dem die Grenze erreicht wird, und nur einmal
    for (const [id, sek] of Object.entries(gut.partien)) {
      const p = (tag['@an|' + id] ??= {});
      p.sek = (p.sek ?? 0) + sek;
      if (!analysiertAm(id)) {
        let gesamt = 0;
        for (const l of Object.values(plan.log)) gesamt += l['@an|' + id]?.sek ?? 0;
        if (gesamt >= ANALYSE_MIN_SEK) tag['@anFertig|' + id] = { fertig: true };
      }
    }
    logSpeichern();
    fertigPruefen();
  }, TAKT * 1000);
  addEventListener('pagehide', () => logSpeichern(true));
}

// ---------- Meldung „Aufgabe geschafft“ (Leon 21.12.: auffällig, über dem Prozess-Fenster)
/** wohin der Knopf einer Aufgabe führt */
export const ZIEL_HASH: Partial<Record<Art, string>> = {
  eroeffnungen: '#trainer/openings',
  taktik: '#trainer/tactics',
  endspiele: '#trainer/endgames',
  spielen: '#trainer/play',
  analyse: '#analysis',
  buecher: '#trainer/books',
  partien: '#games',
};
type Naechste = { art: Art; titel?: string; hash: string };
export const planMeldung = $state({ liste: [] as { id: string; art: Art; titel?: string; ziel: number; minuten: boolean; naechste?: Naechste; alle: boolean }[] });
let gemeldet: { tag: string; ids: string[] } | null = null;
/** Beim ersten Mal des Tages (App frisch gestartet) merken, was schon vorher geschafft war: das wird nicht gemeldet.
 *  Muss vor der Gutschrift laufen, sonst bleibt ein Ziel stumm, das genau mit ihr erreicht wird (Leon 30.12.) */
function schonFertigMerken() {
  const t = heute();
  if (gemeldet?.tag !== t) gemeldet = { tag: t, ids: heuteAufgaben().filter((s) => s.fertig).map((s) => s.a.id) };
}
function fertigPruefen() {
  const alle = heuteAufgaben();
  // Leon 21.12.: in der Meldung zur nächsten offenen Aufgabe verlinken statt zum Plan
  const naechsteVon = (id: string): Naechste | undefined => {
    const n = alle.find((x) => !x.fertig && x.a.id !== id && ZIEL_HASH[x.a.art]);
    return n ? { art: n.a.art, titel: n.a.titel, hash: ZIEL_HASH[n.a.art]! } : undefined;
  };
  for (const s of alle) {
    // nur, was die App selbst misst (Partien zählt sie beim Laden der Auswertung)
    if (!s.fertig || gemeldet!.ids.includes(s.a.id) || !(GEMESSEN.includes(s.a.art) || (s.a.art === 'frei' && !s.a.haken))) continue;
    gemeldet!.ids.push(s.a.id);
    planMeldung.liste = [...planMeldung.liste, { id: s.a.id, art: s.a.art, titel: s.a.titel, ziel: s.ziel, minuten: !zaehltPartien(s.a), naechste: naechsteVon(s.a.id), alle: alle.every((x) => x.fertig) }];
  }
}

/** Leon 25.12.: Ist alles für heute geschafft, springt das Pferd einmal am Tag. true: jetzt */
export function tagesSprung(): boolean {
  if (localStorage.getItem('pferd-sprung') === heute()) return false;
  localStorage.setItem('pferd-sprung', heute());
  return true;
}

/** Aufgabe von Hand als erledigt markieren (oder wieder öffnen) */
export function abhaken(a: Aufgabe, tag: string, fertig: boolean) {
  const t = (plan.log[tag] ??= {});
  const e = (t[a.id] ??= {});
  e.fertig = fertig || undefined;
  e.z = Date.now();
  logSpeichern(true);
}

/** Freiaufgabe abhaken / Minuten eintragen */
export function freiSetzen(a: Aufgabe, tag: string, wert: { fertig?: boolean; minuten?: number }) {
  const t = (plan.log[tag] ??= {});
  const e = (t[a.id] ??= {});
  if (wert.fertig !== undefined) e.fertig = wert.fertig;
  if (wert.minuten !== undefined) e.sek = Math.max(0, Math.round(wert.minuten * 60));
  e.z = Date.now();
  logSpeichern(true);
}

// ---------- Auswertung ----------

/** Partien je Tag und Tempo (aus der Auswertung), von außen gesetzt, damit dieses Modul die Partien nicht laden muss */
export type PartienZaehler = (tag: string, tempo: string) => { n: number; sek: number };

export function partienZaehler(ps: { zeit_ms: number; tempo: string; dauer?: number }[]): PartienZaehler {
  return (tag, tempo) => {
    let n = 0;
    let sek = 0;
    for (const g of ps) {
      if (tagVon(new Date(g.zeit_ms)) !== tag || (tempo !== 'alle' && g.tempo !== tempo)) continue;
      n++;
      sek += g.dauer ?? 0;
    }
    return { n, sek };
  };
}

export function giltAm(a: Aufgabe, d: Date): boolean {
  return a.zeitraum === 'woche' || !a.tage.length || a.tage.includes(d.getDay());
}

/** Tag, an dem die neue Zählung „jede Partie einmal“ begann */
const ANALYSE_NEU_AB = '2026-12-22';
/** wurde diese Partie schon (an irgendeinem Tag) als analysiert gezählt? */
function analysiertAm(id: string): string | null {
  for (const [tag, l] of Object.entries(plan.log)) if (l['@anFertig|' + id]?.fertig) return tag;
  return null;
}

/** erledigt an einem Tag: Minuten (bzw. Partien) */
export function erledigtAm(a: Aufgabe, tag: string, partien?: PartienZaehler): number {
  const l = plan.log[tag] ?? {};
  // Leon 20.12.: jede Aufgabe lässt sich abhaken (z. B. außerhalb der App erledigt)
  if (a.art !== 'frei' && l[a.id]?.fertig) return a.ziel;
  if (a.art === 'analyse' && a.einheit !== 'min') {
    // Leon 21.12.: jede Partie zählt nur einmal, am Tag, an dem sie die Mindestzeit erreicht hat
    const neu = Object.keys(l).filter((k) => k.startsWith('@anFertig|')).length;
    if (neu || tag >= ANALYSE_NEU_AB) return neu;
    // ältere Tage (vor dieser Regel): wie bisher je Tag
    return Object.entries(l).filter(([k, v]) => k.startsWith('@an|') && (v.sek ?? 0) >= ANALYSE_MIN_SEK).length;
  }
  if (a.art === 'partien') return partien ? partien(tag, a.tempo ?? 'alle').n : 0;
  if (a.art === 'frei') {
    const e = l[a.id];
    if (a.haken) return e?.fertig ? a.ziel : 0;
    return (e?.sek ?? 0) / 60;
  }
  return (l['@' + a.art]?.sek ?? 0) / 60;
}

const tagPlus = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
/** Montag der Woche */
export function wochenStart(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return tagPlus(x, -((x.getDay() + 6) % 7));
}

export interface Stand {
  a: Aufgabe;
  ziel: number;
  /** davon aus Vortagen übertragen */
  uebertrag: number;
  erledigt: number;
  fertig: boolean;
}

/**
 * Stand einer Aufgabe an einem Tag. Gemessene Zeit derselben Art wird auf alle Aufgaben dieser Art verteilt –
 * in der Praxis hat man je Art eine Aufgabe. Woche: Ziel und erledigt für die ganze Woche bis zu diesem Tag.
 */
export function standAm(a: Aufgabe, d: Date, partien?: PartienZaehler): Stand {
  if (a.zeitraum === 'woche') {
    let erledigt = 0;
    for (let x = wochenStart(d); x <= d; x = tagPlus(x, 1)) erledigt += erledigtAm(a, tagVon(x), partien);
    return { a, ziel: a.ziel, uebertrag: 0, erledigt, fertig: erledigt >= a.ziel };
  }
  let uebertrag = 0;
  if (plan.p.uebertragen && a.art !== 'frei') {
    // nicht Geschafftes läuft weiter, höchstens 14 Tage zurück und nicht vor Planbeginn
    const seit = new Date(plan.p.seit + 'T00:00');
    let start = tagPlus(d, -14);
    if (seit > start) start = seit;
    for (let x = new Date(start.getFullYear(), start.getMonth(), start.getDate()); tagVon(x) < tagVon(d); x = tagPlus(x, 1)) {
      const z = (giltAm(a, x) ? a.ziel : 0) + uebertrag;
      uebertrag = Math.max(0, z - erledigtAm(a, tagVon(x), partien));
    }
  }
  const ziel = (giltAm(a, d) ? a.ziel : 0) + uebertrag;
  const erledigt = erledigtAm(a, tagVon(d), partien);
  return { a, ziel, uebertrag, erledigt, fertig: ziel > 0 && erledigt >= ziel - 0.01 };
}

/** Aufgaben, die heute anstehen (mit Ziel > 0) */
export function heuteAufgaben(partien?: PartienZaehler): Stand[] {
  const d = new Date();
  return plan.p.aufgaben.map((a) => standAm(a, d, partien)).filter((s) => s.ziel > 0);
}

/** Zusammenführen für den Drive-Abgleich: je Tag und Eintrag das Größere; von Hand Geändertes: das Neuere,
 *  sonst ließe sich ein Häkchen nicht mehr entfernen (Leon 25.12.) */
export function logZusammen(a: Log, b: Log): [Log, number] {
  const out: Log = { ...a };
  let n = 0;
  for (const [tag, eintraege] of Object.entries(b)) {
    if (typeof eintraege !== 'object' || !eintraege) continue;
    const ziel = { ...(out[tag] ?? {}) };
    for (const [k, v] of Object.entries(eintraege)) {
      const h = ziel[k] ?? {};
      if ((h.z ?? 0) !== (v.z ?? 0)) {
        if ((v.z ?? 0) > (h.z ?? 0)) {
          ziel[k] = v;
          n++;
        }
        continue;
      }
      const neu = { sek: Math.max(h.sek ?? 0, v.sek ?? 0) || undefined, fertig: h.fertig || v.fertig || undefined };
      if (neu.sek !== h.sek || neu.fertig !== h.fertig) {
        ziel[k] = neu;
        n++;
      }
    }
    out[tag] = ziel;
  }
  return [out, n];
}

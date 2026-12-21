// Einmal-Werkzeug (Leon 20./21.12.): Eröffnungsnamen am Anfang von Kommentaren erkennen und entfernen.
// Leons Kommentare tragen deutsche Namen in mehreren Formen, z. B.
//   „-Schottisch: Schmidt- Der Springer …“, „- Sizilianisch - …“, „Schottisch: Schmidt. Druck …“,
//   „Petrov-Verteidigung. Die e-Linie …“, „Stonewall-Angriff Sf6 kann …“, „Evans-Gambit“ (ganzer Kommentar).
// Nur für views/EinmaligKommentare.svelte (eigener Code-Teil, nicht im App-Speicher).

/** eindeutige Namensteile (Kleinschreibung, Teilwort genügt) */
const NAMEN = [
  'sizilian', 'schott', 'skandinav', 'italien', 'englisch', 'französ', 'slawisch', 'spanisch', 'holländ', 'russisch', 'petrov',
  'philidor', 'pirc', 'ponziani', 'giuco', 'pianissimo', 'ruy lopez', 'berliner', 'nimzo', 'aljechin', 'caro-kann', 'grünfeld',
  'indisch', 'stonewall', 'london', 'colle', 'torre-', 'leonardi', 'macleod', 'kga', 'kgd', 'qpg', 'kpg', 'wiener', 'evans',
  'mittelgambit', 'dänisch', 'blackmar', 'diemer', 'lolli', 'schmidt', 'mieses', 'valenci', 'ilundain', 'gipslis', 'gunsberg',
  'vierspringer', 'vier-springer', 'königsspringerspiel', 'greco', 'alapin', 'dragon', 'elefanten', 'basman', 'busch-gass',
  'levitsky', 'birderöffnung', 'bird-eröffnung', 'polnisch', 'grob-', 'rubinstein', 'hauptvariante', 'rosentreter', 'läufer-eröffnung',
  'läufergambit', 'schallop', 'mokele', 'williams', 'klosterbo', 'fritz-', 'damenbauernspiel', 'königsbauernspiel', 'valenz', 'zukertort', 'tennison', 'owen', 'caro', 'marshall', 'steinitz', 'benoni',
  'hyperaccelerated', 'mortimer', 'anglo-',
];
const GATTUNG = '(?:gambit|doppelgambit|gegengambit|angriff|verteidigung|variation|variante|spiel|system|eröffnung)';
/** Name als zusammengesetztes Wort („Ross-Gambit“) oder mit Eigenschaftswort/Eigenname davor („Dänisches Gambit“) */
const GATTUNG_GROSS = '(?:Gambit|Doppelgambit|Gegengambit|Angriff|Verteidigung|Variation|Variante|Spiel|System|Eröffnung)';
const ZUSAMMEN = new RegExp(`\\p{L}+-(?:\\p{L}+-)*${GATTUNG_GROSS}(?!\\p{L})|(?<!\\p{L})\\p{Lu}\\p{L}+\\s${GATTUNG_GROSS}(?!\\p{L})`, 'u');
// Satzanfänge und Verben, an denen man einen Satz statt eines Namens erkennt
// (Wortgrenzen mit \p{L}, weil \b bei ß/ä/ö/ü nicht greift)
const SATZANFANG = /^(der|die|das|den|dem|des|ein|eine|einen|auf|gegen|nach|im|in|kein|keine|transponier\p{L}*|transposition|weiß|schwarz|es|jetzt|wir|wenn|weil|da|hier|zuerst|nun|neu|ähnlich|wie|aus|wechsel\p{L}*)(?!\p{L})/iu;
const VERB =
  /(?<!\p{L})(ist|sind|lässt|folgt|folgen|wird|werden|kann|können|muss|soll|hat|haben|gibt|spielen|verteidigen|droht|bleibt|transponiert|nimmt|führt|steht|geht|bekommt|verliert|gewinnt|entfällt|macht|braucht|verhindert|erlaubt|wirkt|deckt|schützt|zwingen|drückt|darf|wechselt|freihalten|decken|verhindern)(?!\p{L})/u;

const hatName = (s: string) => {
  const k = s.toLowerCase();
  return NAMEN.some((n) => k.includes(n)) || ZUSAMMEN.test(s);
};
const istName = (s: string) => {
  const t = s.trim();
  if (!t || !hatName(t) || SATZANFANG.test(t) || VERB.test(t)) return false;
  // endet mit einer Anweisung im Infinitiv („… provozieren“, „… freihalten“)
  if (/\s\p{Ll}+en$/u.test(t)) return false;
  // ganz kurze Anfänge wie „Angriff auf dem Königsflügel“ sind keine Namen
  if (/^(angriff|verteidigung|gambit|variante|variation|eröffnung|system|spiel)\b/i.test(t)) return false;
  return t.split(/\s+/).length <= 9;
};

export interface Bereinigt {
  neu: string; // '' = Kommentar fällt ganz weg
  /** sicher erkannt (vorab angehakt) oder nur Vorschlag */
  sicher: boolean;
}

/** Kommentar ohne Eröffnungsnamen am Anfang; null = nichts gefunden. Bewertungen wie [%eval …] bleiben unberührt.
 *  Mehrere Namen hintereinander („Zukertort-Eröffnung: Tennison-Gambit …“) werden nacheinander entfernt. */
export function namenEntfernen(text: string, englisch: string[] = []): Bereinigt | null {
  // Befehle wie [%eval +0.3] vorn bleiben stehen, geprüft wird der Text danach
  const befehle = /^(\s*\[%[^\]]*\])*/.exec(text)![0];
  const r = namenEntfernenText(text.slice(befehle.length), englisch);
  if (!r) return null;
  const b = befehle.trim();
  return { neu: b && r.neu ? `${b} ${r.neu}` : b || r.neu, sicher: r.sicher };
}

function namenEntfernenText(text: string, englisch: string[]): Bereinigt | null {
  let erg = null as Bereinigt | null;
  let t = text.trim();
  for (let i = 0; i < 3; i++) {
    const r = schritt(t, englisch);
    if (!r) break;
    erg = { neu: r.neu, sicher: (erg?.sicher ?? true) && r.sicher };
    t = r.neu;
    if (!t) break;
  }
  return erg;
}

const VORN = new RegExp(`^((?:[\\p{L}]+-)+${GATTUNG})(?!\\p{L})(?:\\s*\\([^)]{1,12}\\))?[\\s,.:;]*`, 'iu');

function schritt(t: string, englisch: string[]): Bereinigt | null {
  if (!t || t.startsWith('[%')) return null;
  // zusammengesetzter Name vorn, danach direkt Inhalt („Leonardi-Variation f6 freihalten …“) – nicht bei „… ohne f4“
  const v0 = VORN.exec(t);
  if (v0 && hatName(v0[1]) && !/[.:]$/.test(v0[0].trim()) && !/^(mit|ohne|zu|im|in|aus|statt|und)(?!\p{L})/iu.test(t.slice(v0[0].length)) && t.length > v0[0].length)
    return { neu: t.slice(v0[0].length).trim(), sicher: true };
  // 1) Kopf in Strichen: „-Name-“ / „- Name -“ (Name darf Bindestriche enthalten)
  const kopf = /^-\s?(.+?)\s?-(?=\s|$)/.exec(t) ?? /^-([^-]{3,80}?)-(?=\p{Lu})/u.exec(t);
  if (kopf) {
    const rest = t.slice(kopf[0].length).trim();
    return { neu: rest, sicher: hatName(kopf[1]) };
  }
  // 3) „Name: Rest“, wenn nach dem Doppelpunkt ein Satz folgt
  const dp = /^([^.:]{3,50}):\s+/.exec(t);
  if (dp && istName(dp[1])) return { neu: t.slice(dp[0].length).trim(), sicher: true };
  // 2) erster Satzteil bis „. “ bzw. bis zum Ende
  const punkt = t.search(/\.(\s|$)/);
  const satz = punkt >= 0 ? t.slice(0, punkt) : t;
  const rest = punkt >= 0 ? t.slice(punkt + 1).trim() : '';
  if (istName(satz)) return { neu: rest, sicher: true };
  // 4) zusammengesetzter Name vorn ohne Satzzeichen: „Stonewall-Angriff Sf6 kann …“, „Greco-Verteidigung, Lc5 …“
  const vorn = VORN.exec(t);
  if (vorn && hatName(vorn[1])) return { neu: t.slice(vorn[0].length).trim(), sicher: true };
  // 5) englische Lichess-Namen (Liste von außen)
  const klein = t.toLowerCase();
  const en = englisch.find((n) => klein.startsWith(n) && !/[\p{L}\p{N}]/u.test(t[n.length] ?? ''));
  if (en) return { neu: t.slice(en.length).replace(/^[\s.,;:!\-–—]*/, ''), sicher: true };
  return null;
}

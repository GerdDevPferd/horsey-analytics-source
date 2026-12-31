// Wann eine Karte wieder dran ist (Prüfung vom 31.12.): Ab einem Tag Abstand zählt der Kalendertag, nicht die Uhrzeit.
// Wer heute um 20:30 und morgen um 20 Uhr übt, bekommt morgen auch die Karten von heute. Der Tag wechselt um 4 Uhr
// früh, damit Üben nach Mitternacht noch zum Abend davor gehört.
export const TAGESWECHSEL = 4;

/** Zeitpunkt (ms), ab dem etwas fällig ist, das bei `t` geübt wurde und nach so vielen Tagen wiederkommt */
export function inTagen(t: number, tage: number): number {
  const d = new Date(t);
  d.setHours(d.getHours() - TAGESWECHSEL);
  // über das Datum rechnen, dann stimmt es auch bei der Zeitumstellung
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + tage, TAGESWECHSEL).getTime();
}
/** nach so vielen Sekunden; ab einem ganzen Tag („morgen“) zählt wieder der Kalendertag */
export const inSekunden = (t: number, sek: number) => (sek >= 86400 ? inTagen(t, Math.round(sek / 86400)) : t + sek * 1000);
/** Kalendertage zwischen zwei Zeitpunkten (0 = noch derselbe Tag) */
export const tageBis = (t: number, ziel: number) => Math.max(0, Math.round((inTagen(ziel, 0) - inTagen(t, 0)) / 86400e3));
/** Länger als ein Jahr ruht nichts: Aus 313 Tagen wurden sonst 783, die Stellung käme praktisch nicht wieder */
export const MAX_TAGE = 365;

// Kleine Helfer gegen eingeschleusten Code aus importierten Daten (PGN, Rätsel-CSV, Sicherungen).
/** für Text und Attributwerte in selbst gebautem HTML */
export const escHtml = (x: unknown) =>
  String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/** nur http(s)-Adressen als Link zulassen (kein javascript: o. Ä.) */
export const sichereUrl = (u: string | undefined | null) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : '');

// Welches Profil gleicht mit welcher Datei in Google Drive ab (Leon 22.12.: vorher nutzten alle Profile dieselbe Datei
// und vermischten sich). Profil-Kennungen sind auf jedem Gerät andere; deshalb merkt sich jedes Gerät hier je Profil den
// Dateinamen. HAUPT ist die Datei von früher: Sie bleibt beim Standardprofil, damit bestehende Abgleiche weiterlaufen.
import { STANDARD_ID } from './profile';

export const HAUPT = 'horsey-analytics-abgleich.json.gz';
export const istStand = (name: string) => /^horsey-analytics-abgleich(-[a-z0-9]+)?\.json\.gz$/.test(name);
const LS = 'drive-profile';

export interface Zuordnung {
  /** Dateiname in Drive; fehlt = noch nicht entschieden */
  datei?: string;
  /** dieses Profil nicht abgleichen */
  aus?: boolean;
  zuletzt?: number;
  /** hat früher dieselbe Datei wie andere Profile benutzt: Hinweis zeigen */
  gemischt?: boolean;
  /** Namen weiterer Stände in Drive beim ersten Abgleich: Hinweis zeigen */
  weitere?: string[];
}
export type Zuordnungen = Record<string, Zuordnung>;

/** eine Datei im App-Ordner von Drive */
export interface Stand {
  id: string;
  name: string;
  /** Name des Profils, das ihn angelegt hat */
  description?: string;
  modifiedTime: string;
  size?: string;
}

/** null = dieses Gerät kennt die Zuordnung noch nicht (Fassung vor dem 22.12.) */
export function zuordnungen(): Zuordnungen | null {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? 'null') as Zuordnungen | null;
  } catch {
    return null;
  }
}
export const zuordnungenSetzen = (z: Zuordnungen) => localStorage.setItem(LS, JSON.stringify(z));
export function zuordnungAendern(profil: string, neu: Partial<Zuordnung>) {
  const z = zuordnungen() ?? {};
  z[profil] = { ...z[profil], ...neu };
  zuordnungenSetzen(z);
}
export function zuordnungLoeschen(profil: string) {
  const z = zuordnungen();
  if (!z) return;
  delete z[profil];
  zuordnungenSetzen(z);
}

/** Übernahme von früher: `abgeglichen` = Profile, die schon über die gemeinsame Datei liefen, wichtigstes zuerst.
 *  Das erste behält sie, die übrigen bekommen beim nächsten Abgleich eine eigene. */
export function uebernehmen(abgeglichen: string[], zuletzt?: number): Zuordnungen {
  const z: Zuordnungen = {};
  abgeglichen.forEach((id, i) => {
    z[id] = { ...(i ? {} : { datei: HAUPT, zuletzt }), ...(abgeglichen.length > 1 ? { gemischt: true } : {}) };
  });
  return z;
}

/** Stände in Drive, die auf diesem Gerät noch zu keinem Profil gehören (je Name der neueste) */
export function freieStaende(z: Zuordnungen, staende: Stand[], profil: string): Stand[] {
  const belegt = new Set(Object.entries(z).filter(([id]) => id !== profil).map(([, x]) => x.datei));
  const namen = new Set<string>();
  return staende.filter((s) => istStand(s.name) && !belegt.has(s.name) && !namen.has(s.name) && !!namen.add(s.name));
}

/** Dateiname für einen neuen, eigenen Stand */
export function neuerName(z: Zuordnungen, staende: Stand[], profil: string): string {
  const frei = !staende.some((s) => s.name === HAUPT) && !Object.values(z).some((x) => x.datei === HAUPT);
  if (profil === STANDARD_ID && frei) return HAUPT;
  return `horsey-analytics-abgleich-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.json.gz`;
}

/** Mit welcher Datei gleicht das Profil ab? null = der Nutzer muss wählen, weil in Drive unbekannte Stände liegen */
export function zielDatei(z: Zuordnungen, staende: Stand[], profil: string): string | null {
  const fest = z[profil]?.datei;
  if (fest) return fest;
  const frei = freieStaende(z, staende, profil);
  if (profil === STANDARD_ID && frei.some((s) => s.name === HAUPT)) return HAUPT;
  return frei.length ? null : neuerName(z, staende, profil);
}

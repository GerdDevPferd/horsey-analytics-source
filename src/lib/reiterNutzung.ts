// Leon 22.12.: Reiter, die man lange nicht benutzt, wandern von selbst ins Menü ⚙︎ der Reiterleiste. Dort bleiben sie
// mit einem Klick erreichbar und stehen danach wieder in der Leiste. Gemerkt wird nur auf diesem Gerät.
export const FRIST_TAGE = 14;
const TAG = 86400000;
const LS = 'reiter-nutzung';
const LS_AUTO = 'reiter-auto';

interface Nutzung {
  /** seit wann gezählt wird: vorher gilt nichts als unbenutzt */
  seit: number;
  z: Record<string, number>;
}
function lesen(jetzt: number): Nutzung {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? 'null') as Nutzung | null;
    if (v && typeof v.seit === 'number' && v.z) return v;
    const neu: Nutzung = { seit: jetzt, z: {} };
    localStorage.setItem(LS, JSON.stringify(neu));
    return neu;
  } catch {
    return { seit: jetzt, z: {} };
  }
}
export function benutzt(reiter: string, jetzt = Date.now()) {
  const n = lesen(jetzt);
  n.z[reiter] = jetzt;
  try {
    localStorage.setItem(LS, JSON.stringify(n));
  } catch { /* egal */ }
}
export function unbenutzt(reiter: string, jetzt = Date.now()): boolean {
  const n = lesen(jetzt);
  return jetzt - Math.max(n.seit, n.z[reiter] ?? 0) > FRIST_TAGE * TAG;
}
export function autoAn(): boolean {
  try {
    return localStorage.getItem(LS_AUTO) !== '0';
  } catch {
    return true;
  }
}
export function autoSetzen(an: boolean) {
  try {
    localStorage.setItem(LS_AUTO, an ? '1' : '0');
  } catch { /* egal */ }
}

/** Welche Reiter stehen direkt in der Leiste? fest: Häkchen (true) oder abgewählt (false); der erste bleibt immer. */
export function direkteReiter(alle: string[], fest: Record<string, boolean>, auto: boolean, alt: (k: string) => boolean): string[] {
  const l = alle.filter((k, i) => fest[k] ?? (i === 0 || !auto || !alt(k)));
  return l.length ? l : alle.slice(0, 1);
}

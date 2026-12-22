// Einstieg in 30 Sekunden (Leon 13.12.): Namen eingeben → eigene Partien laden → Start-Repertoire aus den
// eigenen Zügen bauen (im Browser-Speicher, ohne Ordner) → Partien-Check → Ergebnis auf der Startseite.
import { set } from './db';
import { lichess } from './lichess.svelte';
import * as D from './derive';
import { folder, browserSpeicher, dateienSchreiben } from './files.svelte';
import { pruefen, run } from './gamesRun.svelte';
import { staerkeAusPartien } from './staerke';
import * as PF from './profile';

export type Plattform = 'lichess' | 'chesscom';
export interface EinstiegStand {
  schritt: 'laden' | 'bauen' | 'pruefen' | 'fertig';
  partien: number;
}
export interface EinstiegErgebnis {
  partien: number;
  weiss: number; // Züge im Repertoire (Stellungen, in denen du am Zug bist)
  schwarz: number;
}

/** Start-Repertoire: Züge, die du in mindestens 3 Partien und 25 % der Fälle gespielt hast, bis 12 Züge tief */
const START_EINST: D.DSettings = { ...D.DEFAULTS, tiefe: 12 };

const monat = (vor: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - vor);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export async function schnellstart(name: string, plattform: Plattform, en: boolean, stand: (s: EinstiegStand) => void, signal: AbortSignal): Promise<EinstiegErgebnis> {
  name = name.trim();
  await set(plattform === 'chesscom' ? 'chesscom-name' : 'lichess-name', name);
  // Begrüßung mit Namen statt „Standard“ (Profilname noch leer)
  const pf = PF.aktivesProfil();
  if (!pf.name) {
    PF.profilUmbenennen(pf.id, name);
    localStorage.setItem('profil-name-gefragt', '1');
  }
  // die letzten 12 Monate, höchstens 300 Partien (Lichess liefert ~20 je Sekunde), ohne Bullet
  const q: D.Account['quelle'] = { anzahl: 300, tempi: ['blitz', 'rapid', 'classical'], von: monat(11), bis: '' };
  stand({ schritt: 'laden', partien: 0 });
  const fort = (n: number) => stand({ schritt: 'laden', partien: n });
  const nix = async () => {};
  const acc = plattform === 'chesscom' ? await D.fetchAccountChesscom(name, q, signal, fort, nix) : await D.fetchAccount(name, q, lichess.token, signal, fort, nix);
  stand({ schritt: 'bauen', partien: acc.spiele.length });
  if (folder.status !== 'ready') await browserSpeicher();
  const vorhanden = new Set(folder.files.map((f) => f.path.toLowerCase()));
  const dateien: { pfad: string; text: string }[] = [];
  const zahl = { weiss: 0, schwarz: 0 };
  for (const white of [true, false]) {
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
  stand({ schritt: 'pruefen', partien: acc.spiele.length });
  await pruefen('voll');
  staerkeAusPartien(Object.values(run.data?.partien ?? {}));
  stand({ schritt: 'fertig', partien: acc.spiele.length });
  return { partien: acc.spiele.length, ...zahl };
}

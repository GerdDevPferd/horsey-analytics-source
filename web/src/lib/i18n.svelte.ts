// Deutsch/Englisch. Die Texte aus der alten Fassung (i18n/en.json) kommen in späteren Etappen dazu.
import { get, set } from './db';

export type Lang = 'de' | 'en';

const de = {
  'nav.start': 'Start',
  'nav.analysis': 'Analyse',
  'nav.settings': 'Einstellungen',
  'start.title': 'Willkommen bei Horsey Analytics',
  'start.lead': 'Die Web-Fassung ist im Aufbau. Diese erste Etappe enthält Brett, Stockfish, Speicher und Lichess-Anmeldung.',
  'start.install': 'Als App installieren',
  'start.installed': 'Läuft als installierte App.',
  'start.installHint': 'In Edge oder Chrome: Menü › Apps › „Horsey Analytics installieren“.',
  'start.next': 'Als Nächstes kommen Repertoire-Editor und Trainer.',
  'an.engine': 'Stockfish',
  'an.on': 'an',
  'an.off': 'aus',
  'an.depth': 'Tiefe',
  'an.flip': 'Brett drehen',
  'an.reset': 'Neue Stellung',
  'an.lichess': 'In Lichess öffnen',
  'an.fen': 'FEN laden',
  'an.fenBad': 'Ungültige FEN',
  'an.keys': 'Tasten: ←/→ Züge, Pos1/Ende, F dreht das Brett, Leertaste Stockfish an/aus.',
  'an.loading': 'Stockfish wird geladen …',
  'ex.title': 'Lichess-Datenbank',
  'ex.filter': 'Filter',
  'ex.masters': 'Meister',
  'ex.bullet': 'Bullet',
  'ex.blitz': 'Blitz',
  'ex.rapid': 'Schnell',
  'ex.classical': 'Klassisch',
  'ex.correspondence': 'Fern',
  'ex.login': 'Die Lichess-Datenbank braucht seit 2025 eine Anmeldung bei Lichess.',
  'ex.none': 'Keine Partien in dieser Stellung.',
  'nav.editor': 'Editor',
  'ed.folder': 'Repertoire-Ordner',
  'ed.choose': 'Ordner wählen',
  'ed.change': 'Anderen Ordner wählen',
  'ed.regrant': 'Zugriff auf „{name}“ erlauben',
  'ed.noSupport': 'Der direkte Ordnerzugriff geht nur in Edge oder Chrome.',
  'ed.intro': 'Wähle den Ordner mit deinen Repertoire-PGNs. Die Dateien bleiben dort; die App liest und schreibt sie direkt. Vor der ersten Änderung je Sitzung legt sie eine Sicherung im Unterordner „Web-Backups“ an.',
  'ed.noFiles': 'Keine Repertoire-Dateien in diesem Ordner.',
  'ed.white': 'Weiß',
  'ed.black': 'Schwarz',
  'ed.chapter': 'Kapitel',
  'ed.comment': 'Kommentar',
  'ed.mainline': 'Zur Hauptlinie',
  'ed.promote': 'Hochstufen',
  'ed.delete': 'Löschen',
  'ed.deleteAsk': 'Diesen Zug und alle Fortsetzungen löschen?',
  'ed.showEval': 'Bewertung',
  'ed.showComments': 'Kommentare',
  'ed.saved': 'Gespeichert',
  'ed.saving': 'Speichert …',
  'ed.changedOutside': '„{file}“ wurde außerhalb geändert (z. B. im alten Programm). Nichts überschrieben – die Datei wurde neu geladen.',
  'ed.parseError': 'Zug „{san}“ ist in dieser Stellung nicht möglich.',
  'ed.keys': 'Tasten: ←/→, ↑/↓ Nachbarvariante, Pos1/Ende, F dreht das Brett, Leertaste Stockfish, Entf löscht.',
  'ed.also': 'Steht auch in:',
  'ed.start': 'Anfang',
  'set.lichess': 'Lichess',
  'set.login': 'Mit Lichess anmelden',
  'set.logout': 'Abmelden',
  'set.loggedIn': 'Angemeldet als',
  'set.loginWhy': 'Nötig für die Lichess-Datenbank und Studien. Das Passwort gibst du nur bei Lichess ein.',
  'set.chesscom': 'Chess.com-Name',
  'set.design': 'Design',
  'set.system': 'System',
  'set.light': 'Hell',
  'set.dark': 'Dunkel',
  'set.lang': 'Sprache / Language',
  'set.engine': 'Stockfish',
  'set.engineMulti': 'Stockfish 19 (lite) mit {n} Threads',
  'set.engineSingle': 'Stockfish 19 (lite), ein Thread – die Seite ist nicht „cross-origin isolated“',
  'set.storage': 'Speicher',
  'set.persisted': 'Dauerhaft: der Browser löscht die Daten nicht von selbst.',
  'set.notPersisted': 'Nicht dauerhaft: der Browser darf die Daten bei Platzmangel löschen.',
  'set.usage': '{used} von {quota} belegt',
  'set.save': 'Speichern',
  'set.persist': 'Dauerhaft speichern',
  'set.saved': 'Gespeichert',
} as const;

type Key = keyof typeof de;

const en: Record<Key, string> = {
  'nav.start': 'Home',
  'nav.analysis': 'Analysis',
  'nav.settings': 'Settings',
  'start.title': 'Welcome to Horsey Analytics',
  'start.lead': 'The web version is under construction. This first stage contains the board, Stockfish, storage and Lichess login.',
  'start.install': 'Install as app',
  'start.installed': 'Running as an installed app.',
  'start.installHint': 'In Edge or Chrome: menu › Apps › “Install Horsey Analytics”.',
  'start.next': 'Next up: repertoire editor and trainer.',
  'an.engine': 'Stockfish',
  'an.on': 'on',
  'an.off': 'off',
  'an.depth': 'Depth',
  'an.flip': 'Flip board',
  'an.reset': 'New position',
  'an.lichess': 'Open in Lichess',
  'an.fen': 'Load FEN',
  'an.fenBad': 'Invalid FEN',
  'an.keys': 'Keys: ←/→ moves, Home/End, F flips the board, Space toggles Stockfish.',
  'an.loading': 'Loading Stockfish …',
  'ex.title': 'Lichess database',
  'ex.filter': 'Filter',
  'ex.masters': 'Masters',
  'ex.bullet': 'Bullet',
  'ex.blitz': 'Blitz',
  'ex.rapid': 'Rapid',
  'ex.classical': 'Classical',
  'ex.correspondence': 'Correspondence',
  'ex.login': 'Since 2025 the Lichess database needs a Lichess login.',
  'ex.none': 'No games in this position.',
  'nav.editor': 'Editor',
  'ed.folder': 'Repertoire folder',
  'ed.choose': 'Choose folder',
  'ed.change': 'Choose another folder',
  'ed.regrant': 'Allow access to “{name}”',
  'ed.noSupport': 'Direct folder access only works in Edge or Chrome.',
  'ed.intro': 'Choose the folder with your repertoire PGNs. The files stay there; the app reads and writes them directly. Before the first change in a session it saves a backup in the subfolder “Web-Backups”.',
  'ed.noFiles': 'No repertoire files in this folder.',
  'ed.white': 'White',
  'ed.black': 'Black',
  'ed.chapter': 'Chapter',
  'ed.comment': 'Comment',
  'ed.mainline': 'Make main line',
  'ed.promote': 'Promote',
  'ed.delete': 'Delete',
  'ed.deleteAsk': 'Delete this move and all continuations?',
  'ed.showEval': 'Evaluation',
  'ed.showComments': 'Comments',
  'ed.saved': 'Saved',
  'ed.saving': 'Saving …',
  'ed.changedOutside': '“{file}” was changed elsewhere (e.g. in the old program). Nothing was overwritten – the file was reloaded.',
  'ed.parseError': 'Move “{san}” is not possible in this position.',
  'ed.keys': 'Keys: ←/→, ↑/↓ neighbouring variation, Home/End, F flips the board, Space Stockfish, Del deletes.',
  'ed.also': 'Also in:',
  'ed.start': 'Start',
  'set.lichess': 'Lichess',
  'set.login': 'Log in with Lichess',
  'set.logout': 'Log out',
  'set.loggedIn': 'Logged in as',
  'set.loginWhy': 'Needed for the Lichess database and studies. You only enter your password on Lichess.',
  'set.chesscom': 'Chess.com name',
  'set.design': 'Theme',
  'set.system': 'System',
  'set.light': 'Light',
  'set.dark': 'Dark',
  'set.lang': 'Sprache / Language',
  'set.engine': 'Stockfish',
  'set.engineMulti': 'Stockfish 19 (lite) with {n} threads',
  'set.engineSingle': 'Stockfish 19 (lite), single thread – the page is not cross-origin isolated',
  'set.storage': 'Storage',
  'set.persisted': 'Persistent: the browser will not delete the data on its own.',
  'set.notPersisted': 'Not persistent: the browser may delete the data when space runs low.',
  'set.usage': '{used} of {quota} used',
  'set.save': 'Save',
  'set.persist': 'Keep data permanently',
  'set.saved': 'Saved',
};

const dicts: Record<Lang, Record<Key, string>> = { de, en };

function detect(): Lang {
  return navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';
}

export const i18n = $state({ lang: detect() as Lang, auto: true });

export async function loadLang() {
  const saved = await get<Lang | 'auto'>('lang');
  if (saved && saved !== 'auto') {
    i18n.lang = saved;
    i18n.auto = false;
  }
  document.documentElement.lang = i18n.lang;
}

export async function setLang(v: Lang | 'auto') {
  i18n.auto = v === 'auto';
  i18n.lang = v === 'auto' ? detect() : v;
  document.documentElement.lang = i18n.lang;
  await set('lang', v);
}

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  let s = dicts[i18n.lang][key] ?? de[key];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

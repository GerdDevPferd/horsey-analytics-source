// Was die Suche (Strg+K) außer der offenen Ansicht kennt: alle Reiter, Optionen und Hilfethemen.
// Neuer Reiter oder neue Option: hier eintragen (tests/suche.test.ts prüft, dass nichts fehlt).
import type { Profil } from './modus.svelte';

export interface Ziel {
  /** Name (Schlüssel in i18n) */
  k: string;
  /** Bereich, steht grau daneben */
  in?: string;
  icon: string;
  hash: string;
  /** gehört zu diesem Profil: wird beim Öffnen dazugeschaltet, falls es fehlt */
  profil?: Profil[];
  /** andere Wörter, unter denen man es suchen würde (deutsch und englisch) */
  auch?: string;
}

export const REITER: Ziel[] = [
  { k: 'nav.start', icon: 'home', hash: '#start', auch: 'home rating' },
  { k: 'tr.openings', in: 'nav.trainer', icon: 'target', hash: '#trainer/openings', auch: 'üben lernen wiederholen repertoire practise' },
  { k: 'tr.critical', in: 'nav.trainer', icon: 'target', hash: '#trainer/critical', profil: ['eroeffnungen', 'vorbereiten'] },
  { k: 'tr.traps', in: 'nav.trainer', icon: 'target', hash: '#trainer/traps', profil: ['eroeffnungen'] },
  { k: 'tr.tactics', in: 'nav.trainer', icon: 'target', hash: '#trainer/tactics', profil: ['lernen', 'vorbereiten'], auch: 'aufgaben puzzles' },
  { k: 'bl.finden', in: 'nav.trainer', icon: 'target', hash: '#trainer/blunders', profil: ['lernen', 'vorbereiten'], auch: 'patzer' },
  { k: 'bl.besserTab', in: 'nav.trainer', icon: 'target', hash: '#trainer/better-move', profil: ['lernen', 'vorbereiten'] },
  { k: 'tr.woodpecker', in: 'nav.trainer', icon: 'target', hash: '#trainer/woodpecker', profil: ['lernen'], auch: 'specht' },
  { k: 'tr.buch', in: 'nav.trainer', icon: 'target', hash: '#trainer/books', profil: ['lernen'], auch: 'pdf lesen buch' },
  { k: 'tr.endgames', in: 'nav.trainer', icon: 'target', hash: '#trainer/endgames', profil: ['lernen', 'vorbereiten'], auch: 'lektionen lessons' },
  { k: 'eq.titel', in: 'nav.trainer', icon: 'target', hash: '#trainer/endgames/quiz', profil: ['lernen', 'vorbereiten'], auch: 'endspiel blitzfrage tablebase endgame quiz' },
  { k: 'epx.titel', in: 'tr.endgames', icon: 'target', hash: '#trainer/endgames/practical', profil: ['lernen', 'vorbereiten'], auch: 'endspiel praktische endspiele turmendspiel mehrbauer maia practical endgame rook ending' },
  { k: 'tr.verwerten', in: 'nav.trainer', icon: 'target', hash: '#trainer/conversion', profil: ['lernen', 'vorbereiten'], auch: 'gewonnene stellung gewinnen technik mittelspiel winning positions convert maia' },
  { k: 'tr.play', in: 'nav.trainer', icon: 'target', hash: '#trainer/play', auch: 'bot gegner computer partie blind' },
  { k: 'tr.plan', in: 'nav.trainer', icon: 'target', hash: '#trainer/plan', profil: ['lernen'], auch: 'trainingsplan training plan' },
  { k: 'rep.editor', in: 'nav.editor', icon: 'baum', hash: '#editor', auch: 'pgn bearbeiten edit' },
  { k: 'mn.neue', in: 'nav.editor', icon: 'baum', hash: '#positions/new', profil: ['eroeffnungen'], auch: 'lücken gaps' },
  { k: 'mn.seltene', in: 'nav.editor', icon: 'baum', hash: '#positions/rare', profil: ['eroeffnungen'] },
  { k: 'mn.schwache', in: 'nav.editor', icon: 'baum', hash: '#positions/weak', profil: ['eroeffnungen'], auch: 'schlechte bad' },
  { k: 'mn.fallen', in: 'nav.editor', icon: 'baum', hash: '#positions/traps', profil: ['eroeffnungen'] },
  { k: 'rep.generator', in: 'nav.editor', icon: 'baum', hash: '#generator', profil: ['eroeffnungen'], auch: 'repertoire erzeugen create build' },
  { k: 'rep.suche', in: 'nav.editor', icon: 'baum', hash: '#search', profil: ['eroeffnungen'], auch: 'bauernstruktur figuren pawn structure' },
  { k: 'rep.merger', in: 'nav.editor', icon: 'baum', hash: '#merger', profil: ['eroeffnungen'], auch: 'zusammenführen vergleichen merge' },
  { k: 'rep.derive', in: 'nav.editor', icon: 'baum', hash: '#derive', profil: ['eroeffnungen'], auch: 'aus partien from games' },
  { k: 'rep.opponent', in: 'nav.editor', icon: 'baum', hash: '#opponent', profil: ['eroeffnungen', 'vorbereiten'], auch: 'spielerseite spieler vorbereitung player page prepare' },
  { k: 'vb.titel', in: 'rep.opponent', icon: 'baum', hash: '#opponent/preparation', profil: ['eroeffnungen', 'vorbereiten'], auch: 'vorbereiten üben turnier wettkampf prepare practise match' },
  { k: 'sp.eroeffnungen', in: 'rep.opponent', icon: 'baum', hash: '#opponent/openings', profil: ['eroeffnungen', 'vorbereiten'], auch: 'spieler player' },
  { k: 'sp.partien', in: 'rep.opponent', icon: 'baum', hash: '#opponent/games', profil: ['eroeffnungen', 'vorbereiten'], auch: 'spieler player' },
  { k: 'sp.explorer', in: 'rep.opponent', icon: 'baum', hash: '#opponent/explorer', profil: ['eroeffnungen', 'vorbereiten'], auch: 'zugbaum openingtree lücken gaps' },
  { k: 'gm.tabList', in: 'nav.games', icon: 'games', hash: '#games/tab-list', auch: 'abweichungen deviations' },
  { k: 'gm.tabUeberT', in: 'nav.games', icon: 'games', hash: '#games/tab-overview', profil: ['eroeffnungen', 'lernen', 'vorbereiten'], auch: 'überblick zusammenfassung fortschritt trend stärken schwächen overview summary progress strengths weaknesses' },
  { k: 'gm.tabFehler', in: 'nav.games', icon: 'games', hash: '#games/tab-mistakes', profil: ['eroeffnungen', 'lernen', 'vorbereiten'], auch: 'fehlerkarte heatmap' },
  { k: 'gm.tabPhasenT', in: 'nav.games', icon: 'games', hash: '#games/tab-phases', profil: ['eroeffnungen', 'lernen', 'vorbereiten'], auch: 'eröffnung mittelspiel endspiel gewinnchance kurve opening middlegame endgame winning chance' },
  { k: 'gm.tabZeitT', in: 'nav.games', icon: 'games', hash: '#games/tab-time', profil: ['eroeffnungen', 'lernen', 'vorbereiten'], auch: 'uhr bedenkzeit zeitnot clock wochentag tageszeit weekday serie siegesserie streak' },
  { k: 'gm.tabFazitT', in: 'nav.games', icon: 'games', hash: '#games/tab-takeaways', profil: ['eroeffnungen', 'lernen', 'vorbereiten'] },
  { k: 'gm.tabNovT', in: 'nav.games', icon: 'games', hash: '#games/tab-novelties', profil: ['eroeffnungen'] },
  { k: 'gm.tabStellErT', in: 'nav.games', icon: 'games', hash: '#games/tab-positions', profil: ['eroeffnungen', 'vorbereiten'] },
  { k: 'gm.tabAbdeckung', in: 'nav.games', icon: 'games', hash: '#games/tab-coverage', profil: ['eroeffnungen'], auch: 'statistik lücken' },
  { k: 'gm.tabCheckT', in: 'nav.games', icon: 'games', hash: '#games/tab-repertoire-check', profil: ['eroeffnungen'], auch: 'konflikte prüfen conflicts' },
  { k: 'gm.tabBew', in: 'nav.games', icon: 'games', hash: '#games/tab-evaluation', profil: ['eroeffnungen'] },
  { k: 'gm.tabVerlaufT', in: 'nav.games', icon: 'games', hash: '#games/tab-course', profil: ['eroeffnungen'], auch: 'graph kurve chart' },
  { k: 'gm.tabVolFortT', in: 'nav.games', icon: 'games', hash: '#games/tab-volume', profil: ['eroeffnungen'], auch: 'stunden hours lernstand' },
  { k: 'gm.tabProg', in: 'nav.games', icon: 'games', hash: '#games/tab-forecast', profil: ['eroeffnungen'], auch: 'elo' },
  { k: 'nav.analysis', icon: 'brett', hash: '#analysis', auch: 'analysebrett brett board stockfish' },
  { k: 'ao.eigene', in: 'nav.analysis', icon: 'brett', hash: '#analysis/games', auch: 'datenbank alle partien spiele database my games hinzufügen löschen add delete otb turnier pgn' },
  { k: 'ao.weitere', in: 'nav.analysis', icon: 'brett', hash: '#analysis/databases', auch: 'datenbank eigene db pgn sammlung database own collection' },
  { k: 'nav.export', icon: 'export', hash: '#export', profil: ['eroeffnungen'], auch: 'pdf pgn lichess-studie study' },
  { k: 'nav.settings', icon: 'settings', hash: '#settings', auch: 'einstellungen options' },
  { k: 'nav.log', icon: 'log', hash: '#log' },
  { k: 'fb.titel', icon: 'message', hash: '#feedback', auch: 'fehler melden idee bug' },
  { k: 'nav.help', icon: 'help', hash: '#help', auch: 'anleitung manual' },
];

/** Optionen je Gruppe (Settings.svelte, `op-gruppe`): [Name, andere Wörter] */
export const OPTIONEN: Record<string, [string, string?][]> = {
  allg: [['pf.titel', 'profil profile funktionen'], ['op.lichessName', 'benutzername username'], ['op.ccName', 'benutzername username'], ['op.token', 'anmelden login'], ['op.haupt'], ['op.repOrdner', 'pgn'], ['op.daten']],
  tr: [['op.staerke', 'elo rating'], ['op.neuProTag', 'limit'], ['op.fehlerWieder'], ['op.trTempo', 'intervalle spaced repetition'], ['op.vorspielen'], ['op.trReset', 'löschen reset']],
  rb: [['op.rbTempo', 'blitz rapid']],
  lc: [['op.lcTempo', 'blitz rapid'], ['op.gewertet', 'rated'], ['op.autostart'], ['op.wochenStart', 'montag sonntag monday'], ['op.startWochen'], ['op.lokal'], ['op.nach', 'stockfish computer analysis phasen fehler']],
  sf: [['op.sf', 'engine'], ['op.threads', 'kerne cores'], ['op.cloud', 'cloud fertig eval'], ['op.modus'], ['op.sek'], ['op.tief', 'depth'], ['op.pfeile', 'arrows'], ['op.lcZeit']],
  dar: [['op.sprache', 'deutsch englisch english german'], ['op.notation', 'springer knight'], ['op.design', 'dunkel hell dark light theme'], ['op.schema', 'farbe fuchs koppel colour color'], ['op.bereich', 'farben trainer repertoire auswertung colours areas'], ['op.start', 'spalten ausblenden columns home hide'], ['op.pferd', 'animation bewegung horse motion'], ['op.toene', 'ton sound lautlos'], ['op.brett', 'farbe holz colour'], ['op.figuren', 'pieces figurensatz'], ['op.balken', 'evaluation'], ['op.hinweise', 'punkte dots'], ['op.ziehen', 'klick click drag'], ['op.unsicher']],
  tasten: [['op.g.tasten', 'tastatur shortcuts kürzel']],
  sich: [['op.sichOrdner', 'backup'], ['op.sichAktiv', 'backup']],
  web: [['hp.titel', 'sync abgleich phone'], ['gd.titel', 'sync abgleich drive'], ['gd.ordnerAn', 'drive sicherung backup pgn folder'], ['ks.titel', 'backup'], ['dl.titel', 'delete'], ['set.import'], ['set.importTk'], ['set.importEs'], ['set.importGames'], ['start.install', 'pwa app']],
};

const glatt = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').trim();

/** Wie gut passt der Eintrag zur Eingabe? 0 = gar nicht; jedes Wort der Eingabe muss vorkommen. */
export function passt(eingabe: string, name: string, neben = ''): number {
  const q = glatt(eingabe);
  if (!q) return 1;
  const n = glatt(name);
  const rest = glatt(neben);
  const anfang = (s: string, w: string) => (' ' + s.replace(/[^\p{L}\p{N}]+/gu, ' ')).includes(' ' + w);
  let punkte = n === q ? 60 : n.startsWith(q) ? 30 : 0;
  for (const w of q.split(/\s+/)) {
    if (anfang(n, w)) punkte += 10;
    else if (n.includes(w)) punkte += 5;
    else if (anfang(rest, w)) punkte += 3;
    else return 0;
  }
  return punkte;
}

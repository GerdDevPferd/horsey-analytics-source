// Adressen (#…) sind englisch (Leon 24.12.), z. B. #trainer/play. Im Programm heißen die Reiter weiter wie bisher
// ('spielen'), weil diese Namen auch in gespeicherten Einstellungen stehen. Übersetzt wird nur hier:
// url() macht aus einer Adresse die englische, adresse() liefert die mit den internen Namen.
// Beide nehmen alte deutsche wie neue englische Adressen an; so führen alte Links weiter ans Ziel.
// Neuer Reiter: hier den englischen Namen eintragen, wenn der interne deutsch ist. Ein englischer Name darf im selben
// Bereich nicht zugleich interner Name eines anderen Reiters sein (tests/adressen.test.ts).

/** erster Teil: intern → englisch */
export const KOPF: Record<string, string> = { hilfe: 'help', suche: 'search' };

/** zweiter Teil je Bereich (interner Kopf): intern → englisch */
export const TEILE: Record<string, Record<string, string>> = {
  trainer: {
    wiederholen: 'openings', taktik: 'tactics', kritisch: 'critical', fallen: 'traps', blunder: 'blunders', besser: 'better-move',
    buch: 'books', endspiele: 'endgames', verwerten: 'conversion', spielen: 'play', fortschritt: 'progress',
  },
  positions: { neu: 'new', selten: 'rare', schwach: 'weak', fallen: 'traps' },
  opponent: { ueberblick: 'overview', eroeffnungen: 'openings', partien: 'games', explorer: 'explorer', vorbereitung: 'preparation' },
  log: { daten: 'data' },
  analysis: { partien: 'games', datenbanken: 'databases' },
  games: {
    'tab-ueber': 'tab-overview', 'tab-partien': 'tab-list', 'tab-fehler': 'tab-mistakes', 'tab-fazit': 'tab-takeaways', 'tab-phasen': 'tab-phases', 'tab-zeit': 'tab-time', 'tab-neu': 'tab-novelties', 'tab-stell': 'tab-positions',
    'tab-stats': 'tab-coverage', 'tab-check': 'tab-repertoire-check', 'tab-bew': 'tab-evaluation', 'tab-verlauf': 'tab-course', 'tab-vol': 'tab-volume', 'tab-prog': 'tab-forecast',
  },
  hilfe: {
    ueberblick: 'overview', ablauf: 'workflow', startseite: 'home', taktik: 'tactics', blunder: 'blunders', buch: 'books', endspiele: 'endgames', verwerten: 'conversion',
    spielen: 'play', stellungen: 'positions', bauer: 'new-positions', selten: 'rare-positions', suche: 'search', ableiten: 'derive', gegner: 'opponent',
    lc: 'game-check', kernpunkte: 'key-points', fehlerkarte: 'mistakes', phasen: 'phases', zeit: 'time', fortschritt: 'progress', auswertung: 'coverage', rc: 'repertoire-check', analyse: 'analysis',
    edb: 'databases', darstellung: 'display', prozesse: 'processes', sicherung: 'backups', tasten: 'shortcuts', dateien: 'files',
    probleme: 'troubleshooting', ueber: 'about',
  },
};

const umkehren = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([a, b]) => [b, a]));
const KOPF_INTERN = umkehren(KOPF);
const TEILE_INTERN = Object.fromEntries(Object.entries(TEILE).map(([k, m]) => [k, umkehren(m)]));
const eigen = (m: Record<string, string> | undefined, k: string) => (m && Object.hasOwn(m, k) ? m[k] : k);

function wandle(hash: string, englisch: boolean): string {
  if (!hash.startsWith('#')) return hash;
  const [k, teil, ...rest] = hash.slice(1).split('/');
  const kopf = eigen(KOPF_INTERN, k);
  const out = [englisch ? eigen(KOPF, kopf) : kopf];
  if (teil !== undefined) {
    // #games/game-<id>, #analysis/game-<id>: die Kennung der Partie bleibt, wie sie ist
    const partie = kopf === 'games' || kopf === 'analysis' ? /^(?:partie|game)-(.*)$/.exec(teil) : null;
    if (partie) out.push((englisch ? 'game-' : 'partie-') + partie[1]);
    else out.push(eigen((englisch ? TEILE : TEILE_INTERN)[kopf], teil));
  }
  return '#' + [...out, ...rest].join('/');
}

/** englische Adresse für die Adresszeile und Links */
export const url = (hash: string): string => wandle(hash, true);
/** Adresse mit den internen Namen der Reiter; ohne Angabe die aktuelle */
export const adresse = (hash: string = location.hash): string => wandle(hash, false);

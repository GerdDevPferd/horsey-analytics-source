// Endspielschule: Kapitel, Lektionen und Übungsstellungen. Texte eigene Formulierungen (Leon 13.12.: nichts vom Vorbild
// übernehmen). Jede Stellung ist mit Syzygy-Tablebases geprüft (bis 5 Steine) bzw. mit Stockfish (darüber), siehe
// scripts/pruefe_endspiele.py. Am Zug ist immer die Seite, die du spielst.

export type T = { de: string; en: string };

export interface Bild {
  fen: string;
  /** Pfeile als Zugpaare, z. B. 'f4d5' (grün) */
  pfeile?: string[];
  /** hervorgehobene Felder (grüne Kreise) */
  felder?: string[];
  /** rote Felder: dort darf der König nicht hin / Felder, die verloren gehen */
  rot?: string[];
}

export interface Uebung {
  fen: string;
  ziel: 'gewinn' | 'remis';
  /** kurzer Auftrag über dem Brett */
  auftrag?: T;
}

export interface Lektion {
  id: string;
  titel: T;
  /** Prinzip in einfachem HTML (<p>, <b>, <ul>) */
  prinzip: T;
  bild?: Bild;
  /** wann ein Gewinn als geschafft gilt: Matt setzen oder (Bauernendspiele) sicher umwandeln */
  bis: 'matt' | 'umwandlung';
  uebungen: Uebung[];
}

export interface Kapitel {
  id: string;
  titel: T;
  einleitung: T;
  /** passender Abschnitt bei Lichess Practice (nur Link, Inhalte dort gehören Lichess) */
  lichess?: string;
  lektionen: Lektion[];
}

export const KAPITEL: Kapitel[] = [
  {
    id: 'matt',
    titel: { de: 'Grundmatts', en: 'Basic checkmates' },
    einleitung: {
      de: 'Gegen den nackten König musst du sicher mattsetzen können – sonst wird ein klarer Vorteil am Ende doch remis. Alle vier Matts folgen derselben Idee: den König Schritt für Schritt an den Rand drängen, mit dem eigenen König helfen und das Patt vermeiden.',
      en: 'You need to be able to mate a bare king reliably – otherwise a clear advantage still ends in a draw. All four mates follow the same idea: push the king to the edge step by step, bring your own king to help and avoid stalemate.',
    },
    lichess: 'https://lichess.org/practice',
    lektionen: [
      {
        id: 'matt-dame',
        titel: { de: 'Dame und König', en: 'Queen and king' },
        bis: 'matt',
        prinzip: {
          de: '<p>Die Dame allein sperrt den König in ein Rechteck ein. Stell sie einen <b>Springerzug</b> vom gegnerischen König entfernt auf – dann bleibt ihm nur ein kleiner Kasten, und mit jedem Zug, den er macht, folgt die Dame und macht den Kasten kleiner.</p><p>Steht der König am Rand, hört die Dame auf zu drängen: Jetzt kommt <b>dein König</b> dazu, bis er dem gegnerischen König gegenübersteht oder ihn schützt. Dann setzt die Dame matt.</p><p><b>Vorsicht Patt:</b> Wenn der König nur noch zwei Felder hat, schau vor jedem Damenzug nach, ob er danach überhaupt noch ziehen kann.</p>',
          en: '<p>The queen alone locks the king into a rectangle. Place her a <b>knight’s move</b> away from the enemy king – then he only has a small box left, and every time he moves, the queen follows and makes the box smaller.</p><p>Once the king is on the edge, the queen stops pushing: now <b>your king</b> walks over until it faces the enemy king or protects the queen. Then the queen mates.</p><p><b>Beware of stalemate:</b> when the king only has two squares left, check before every queen move that he still has a legal move afterwards.</p>',
        },
        bild: { fen: '8/8/4k3/8/5Q2/8/8/4K3 b - - 0 1', felder: ['a5', 'e5', 'a8', 'e8'] },
        uebungen: [
          { fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/3k4/8/8/8/8/Q6K w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/8/5k2/8/1Q6/1K6 w - - 0 1', ziel: 'gewinn' },
        ],
      },
      {
        id: 'matt-turm',
        titel: { de: 'Turm und König', en: 'Rook and king' },
        bis: 'matt',
        prinzip: {
          de: '<p>Der Turm <b>schneidet</b> den König entlang einer Reihe oder Linie ab. Allein kann er ihn aber nicht zurückdrängen – das schafft nur die Zusammenarbeit mit dem eigenen König.</p><p>Bring deinen König heran, sodass die Könige sich mit einem Feld Abstand <b>gegenüberstehen</b> (Opposition). Ein Schach mit dem Turm treibt den König dann eine Reihe zurück. Steht er nicht gegenüber, schiebst du mit dem Turm einen Kasten kleiner oder machst einen <b>Wartezug</b> mit dem Turm, bis der gegnerische König sich selbst in die Opposition stellt.</p><p>Halte den Turm weit weg vom gegnerischen König, damit er ihn nicht angreifen kann.</p>',
          en: '<p>The rook <b>cuts off</b> the king along a rank or file. On its own it cannot push him back, though – that takes teamwork with your own king.</p><p>Bring your king closer until the kings <b>face each other</b> with one square between them (opposition). A check with the rook then drives the king back one rank. If they are not facing each other, make the box smaller with the rook or play a <b>waiting move</b> with the rook until the enemy king steps into the opposition himself.</p><p>Keep the rook far away from the enemy king so he cannot attack it.</p>',
        },
        bild: { fen: '8/8/8/3k4/8/3K4/8/7R w - - 0 1', pfeile: ['h1h5'], felder: ['d5', 'd3'] },
        uebungen: [
          { fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/8/3k4/8/8/6RK w - - 0 1', ziel: 'gewinn' },
          { fen: '8/1k6/8/8/8/8/8/5RK1 w - - 0 1', ziel: 'gewinn' },
        ],
      },
      {
        id: 'matt-laeufer',
        titel: { de: 'Zwei Läufer', en: 'Two bishops' },
        bis: 'matt',
        prinzip: {
          de: '<p>Zwei Läufer <b>nebeneinander</b> bilden eine diagonale Wand, über die der König nicht kommt. Schieb diese Wand Feld für Feld in Richtung einer Ecke – welche Ecke, ist egal.</p><p>Dein König geht dabei mit und deckt die Felder, die die Läufer gerade nicht erreichen. In der Ecke geben die Läufer abwechselnd Schach, bis kein Feld mehr bleibt.</p><p>Achte darauf, dass kein Läufer ungedeckt neben dem gegnerischen König steht, und auf Patt, wenn der König in der Ecke sitzt.</p>',
          en: '<p>Two bishops <b>side by side</b> form a diagonal wall the king cannot cross. Push this wall square by square towards a corner – any corner will do.</p><p>Your king comes along and covers the squares the bishops cannot reach at the moment. In the corner the bishops give check in turn until no square is left.</p><p>Make sure no bishop stands unprotected next to the enemy king, and watch out for stalemate once the king sits in the corner.</p>',
        },
        bild: { fen: '8/8/2k5/8/3BB3/8/3K4/8 w - - 0 1', pfeile: ['d4a7', 'e4b7'] },
        uebungen: [
          { fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/3k4/8/8/8/2BB4/6K1 w - - 0 1', ziel: 'gewinn' },
        ],
      },
      {
        id: 'matt-ls',
        titel: { de: 'Läufer und Springer', en: 'Bishop and knight' },
        bis: 'matt',
        prinzip: {
          de: '<p>Das schwerste Grundmatt: Es geht nur in einer Ecke, die <b>dieselbe Farbe wie dein Läufer</b> hat. Läuft der König in die falsche Ecke, treibst du ihn am Rand entlang in die richtige.</p><p>Dabei hilft das <b>W-Manöver</b> des Springers: Er springt im Zickzack (zum Beispiel f7–e5–d7–c5) und versperrt dem König die Felder, die der Läufer nicht erreicht. König, Läufer und Springer stehen dabei eng beisammen.</p><p>Du hast 50 Züge – das reicht gut, wenn du nicht planlos Schach gibst. Fang mit einer Stellung an, in der der König schon in der richtigen Ecke steht.</p>',
          en: '<p>The hardest basic mate: it only works in a corner of <b>the same colour as your bishop</b>. If the king runs into the wrong corner, you drive him along the edge into the right one.</p><p>The knight’s <b>W manoeuvre</b> helps with this: it jumps in a zigzag (for example f7–e5–d7–c5) and takes away the squares the bishop cannot reach. King, bishop and knight stay close together.</p><p>You have 50 moves – that is plenty as long as you do not give aimless checks. Start with a position where the king already sits in the right corner.</p>',
        },
        bild: { fen: '7k/8/5K2/5N2/8/8/8/2B5 w - - 0 1', felder: ['h8', 'a1'], rot: ['a8', 'h1'] },
        uebungen: [
          { fen: '7k/8/5K2/5N2/8/8/8/2B5 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Der König steht schon in der richtigen Ecke.', en: 'The king is already in the right corner.' } },
          { fen: 'k7/8/2K5/8/8/8/8/2B1N3 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Falsche Ecke: treib ihn hinüber.', en: 'Wrong corner: drive him across.' } },
          { fen: '8/8/3k4/8/8/8/8/2B1KN2 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Aus der Mitte – die Meisterprüfung.', en: 'From the centre – the final exam.' } },
        ],
      },
    ],
  },
  {
    id: 'bauern',
    titel: { de: 'Bauernendspiele', en: 'Pawn endgames' },
    einleitung: {
      de: 'In Bauernendspielen entscheidet oft ein einziges Tempo. Wer die paar Regeln kennt, kann viele Stellungen ohne langes Rechnen richtig beurteilen – und weiß, wann sich ein Abtausch in ein Bauernendspiel lohnt.',
      en: 'In pawn endgames a single tempo often decides. If you know the handful of rules, you can judge many positions correctly without long calculation – and you know when trading into a pawn endgame pays off.',
    },
    lichess: 'https://lichess.org/practice',
    lektionen: [
      {
        id: 'bauer-quadrat',
        titel: { de: 'Die Quadratregel', en: 'The rule of the square' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Holt der König einen freien Bauern noch ein? Zieh in Gedanken ein <b>Quadrat</b> vom Bauern bis zu seinem Umwandlungsfeld. Steht der König darin – oder kann er mit seinem Zug hineinziehen –, holt er den Bauern ein. Sonst läuft der Bauer durch.</p><p>Steht der Bauer noch auf der Grundreihe, zählt er wie einen Schritt weiter, weil er beim ersten Zug zwei Felder gehen darf.</p><p>Der König kann übrigens <b>schräg genauso schnell</b> laufen wie gerade. Damit kann er manchmal zwei Ziele auf einmal verfolgen.</p>',
          en: '<p>Can the king still catch a passed pawn? Imagine a <b>square</b> from the pawn to its promotion square. If the king stands inside it – or can step into it with his move – he catches the pawn. Otherwise the pawn runs through.</p><p>A pawn still on its starting square counts as one step further, because it may move two squares at once.</p><p>Also remember: the king walks <b>diagonally just as fast</b> as straight. That sometimes lets him chase two goals at once.</p>',
        },
        bild: { fen: '7k/8/8/p7/8/8/8/5K2 w - - 0 1', felder: ['a5', 'b5', 'c5', 'd5', 'e5', 'e4', 'e3', 'e2', 'e1', 'a4', 'a3', 'a2', 'a1', 'b1', 'c1', 'd1'], pfeile: ['f1e2'] },
        uebungen: [
          { fen: '7k/8/8/p7/8/8/8/5K2 w - - 0 1', ziel: 'remis', auftrag: { de: 'Hol den Bauern ein.', en: 'Catch the pawn.' } },
          { fen: '8/8/3k4/7P/8/8/8/K7 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Kommt der König noch heran?', en: 'Can the king still catch up?' } },
          { fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', ziel: 'remis', auftrag: { de: 'Scheinbar hoffnungslos – zwei Ziele auf einmal!', en: 'Looks hopeless – two goals at once!' } },
        ],
      },
      {
        id: 'bauer-schluessel',
        titel: { de: 'Schlüsselfelder', en: 'Key squares' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Bei König und Bauer gegen König gibt es <b>Schlüsselfelder</b>: Erreicht dein König eines davon, gewinnst du – egal, wer am Zug ist.</p><ul><li>Steht der Bauer auf der 2. bis 4. Reihe, sind es die drei Felder <b>zwei Reihen vor dem Bauern</b> (Bauer e3: d5, e5, f5).</li><li>Ab der 5. Reihe kommen die drei Felder <b>direkt vor dem Bauern</b> dazu (Bauer e5: d6, e6, f6 und d7, e7, f7).</li></ul><p>Also: erst den König vor den Bauern bringen, dann den Bauern ziehen. Ein zu früh gezogener Bauer verschenkt oft den Sieg. Beim Randbauern gilt die Regel nicht (eigene Lektion).</p>',
          en: '<p>In king and pawn against king there are <b>key squares</b>: if your king reaches one of them, you win – no matter who is to move.</p><ul><li>With the pawn on the 2nd to 4th rank these are the three squares <b>two ranks in front of the pawn</b> (pawn e3: d5, e5, f5).</li><li>From the 5th rank on, the three squares <b>directly in front of the pawn</b> count as well (pawn e5: d6, e6, f6 and d7, e7, f7).</li></ul><p>So: first bring the king in front of the pawn, then push the pawn. Pushing it too early often throws away the win. The rule does not apply to a rook pawn (own lesson).</p>',
        },
        bild: { fen: '8/8/8/3k4/8/4P3/4K3/8 w - - 0 1', felder: ['d5', 'e5', 'f5'] },
        uebungen: [
          { fen: '8/8/8/3k4/5K2/4P3/8/8 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Ein Schlüsselfeld ist direkt erreichbar.', en: 'A key square is within reach.' } },
          { fen: '8/8/5k2/8/3K4/4P3/8/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/3k4/8/8/2K1P3/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Der König muss zuerst nach vorn.', en: 'The king has to go first.' } },
        ],
      },
      {
        id: 'bauer-opposition',
        titel: { de: 'Opposition', en: 'Opposition' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Stehen sich die Könige mit <b>einem Feld Abstand</b> gegenüber, darf keiner auf das Feld dazwischen. Wer dann <b>nicht</b> am Zug ist, „hat die Opposition“: Der andere muss zur Seite ausweichen und lässt den Gegner vorbei.</p><p>Als <b>Angreifer</b> nimmst du die Opposition, um mit dem König an einem Schlüsselfeld vorbeizukommen. Als <b>Verteidiger</b> nimmst du sie, um den König aufzuhalten – und gehst bei einem Bauernzug direkt vor den Bauern zurück.</p><p>Ein Merksatz für den Verteidiger: Zieht der Gegner seinen König vor, stellst du dich ihm gegenüber. Zieht er den Bauern, gehst du direkt vor den Bauern.</p>',
          en: '<p>When the kings face each other with <b>one square between them</b>, neither may step onto that square. Whoever is <b>not</b> to move then “has the opposition”: the other king has to step aside and lets the opponent through.</p><p>As the <b>attacker</b> you take the opposition to get your king past onto a key square. As the <b>defender</b> you take it to stop the king – and after a pawn move you step back directly in front of the pawn.</p><p>A rule of thumb for the defender: if the opponent advances his king, face it. If he pushes the pawn, step directly in front of the pawn.</p>',
        },
        bild: { fen: '8/8/4k3/8/4K3/4P3/8/8 b - - 0 1', felder: ['e6', 'e4'], pfeile: ['e6d6'], rot: ['e5'] },
        uebungen: [
          { fen: '8/8/4k3/8/8/3KP3/8/8 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Nimm die Opposition.', en: 'Take the opposition.' } },
          { fen: '8/8/4k3/8/3K4/4P3/8/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/3k4/8/4PK2/8/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Verteidige als Schwarz.', en: 'Defend as Black.' } },
          { fen: '8/4k3/8/3K4/4P3/8/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Verteidige als Schwarz.', en: 'Defend as Black.' } },
        ],
      },
      {
        id: 'bauer-rand',
        titel: { de: 'Der Randbauer', en: 'The rook pawn' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Mit einem a- oder h-Bauern ist alles anders: Erreicht der verteidigende König die <b>Ecke vor dem Bauern</b>, ist es remis – der Angreifer kann ihn dort nicht vertreiben, und am Ende droht nur Patt.</p><p>Als Verteidiger läufst du deshalb auf dem kürzesten Weg in die Ecke. Als Angreifer musst du den König <b>abschneiden</b>, bevor er sie erreicht – oder der Bauer läuft einfach durch, wenn der König außerhalb seines Quadrats steht.</p>',
          en: '<p>With an a- or h-pawn everything is different: if the defending king reaches <b>the corner in front of the pawn</b>, it is a draw – the attacker cannot drive him out, and in the end only stalemate remains.</p><p>As the defender you therefore run to the corner by the shortest route. As the attacker you must <b>cut the king off</b> before he gets there – or the pawn simply runs if the king is outside its square.</p>',
        },
        bild: { fen: '7k/8/6K1/7P/8/8/8/8 b - - 0 1', felder: ['h8', 'g8'] },
        uebungen: [
          { fen: '8/8/8/8/2k4P/5K2/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Ab in die Ecke – auf dem richtigen Weg.', en: 'Head for the corner – by the right route.' } },
          { fen: '8/8/8/2k5/5K1P/8/8/8 b - - 0 1', ziel: 'remis' },
          { fen: '5k2/8/6KP/8/8/8/8/8 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Er darf nicht nach g8 kommen.', en: 'He must not reach g8.' } },
        ],
      },
      {
        id: 'bauer-durchbruch',
        titel: { de: 'Der Durchbruch', en: 'The breakthrough' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Stehen sich Bauern blockiert gegenüber und sind die Könige weit weg, kann ein <b>Bauernopfer</b> einen eigenen Bauern freimachen. Das klassische Muster mit drei gegen drei: Der <b>mittlere</b> Bauer stößt vor, nach dem Schlagen folgt der nächste, und einer kommt durch.</p><p>Rechne vorher, ob der gegnerische König rechtzeitig kommt (Quadratregel) – und achte darauf, dass du den Durchbruch selbst nicht zulässt.</p>',
          en: '<p>When pawns are blocked against each other and the kings are far away, a <b>pawn sacrifice</b> can free one of your pawns. The classic pattern with three against three: the <b>middle</b> pawn advances, after the capture the next one follows, and one gets through.</p><p>Check first whether the enemy king arrives in time (rule of the square) – and make sure you do not allow the breakthrough yourself.</p>',
        },
        bild: { fen: '6k1/ppp5/8/PPP5/8/8/8/6K1 w - - 0 1', pfeile: ['b5b6'] },
        uebungen: [
          { fen: '8/ppp3k1/8/PPP5/8/8/8/6K1 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/5ppp/8/5PPP/8/8/8/K1k5 w - - 0 1', ziel: 'gewinn' },
          { fen: '6k1/5p2/8/5PP1/8/8/8/6K1 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Zwei gegen einen.', en: 'Two against one.' } },
        ],
      },
      {
        id: 'bauer-entfernt',
        titel: { de: 'Der entfernte Freibauer', en: 'The outside passed pawn' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Ein Freibauer <b>weit weg</b> von den übrigen Bauern ist ein Köder: Der gegnerische König muss hinlaufen, um ihn aufzuhalten. Währenddessen marschiert dein König zur anderen Seite und schlägt dort die Bauern.</p><p>Darum gilt: Im Bauernendspiel ist ein entfernter Freibauer oft so viel wert wie eine Figur. Schiebe ihn so weit vor, dass der König weit weggelockt wird – aber nicht so weit, dass er ihn kampflos schlägt.</p>',
          en: '<p>A passed pawn <b>far away</b> from the other pawns is a decoy: the enemy king has to go over to stop it. Meanwhile your king marches to the other side and wins the pawns there.</p><p>That is why an outside passed pawn in a pawn endgame is often worth as much as a piece. Push it far enough to lure the king away – but not so far that he takes it for free.</p>',
        },
        bild: { fen: '8/8/4k3/6p1/P3K1P1/8/8/8 w - - 0 1', pfeile: ['a4a5', 'e4f5'] },
        uebungen: [
          { fen: '8/8/4k3/6p1/P3K1P1/8/8/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/2k3p1/P5P1/4K3/8/8 w - - 0 1', ziel: 'gewinn' },
        ],
      },
    ],
  },
];

export function alleLektionen(): { k: Kapitel; l: Lektion }[] {
  return KAPITEL.flatMap((k) => k.lektionen.map((l) => ({ k, l })));
}

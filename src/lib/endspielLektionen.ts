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
        bild: { fen: '2k5/8/8/8/3BB3/8/3K4/8 w - - 0 1', pfeile: ['d4a7', 'e4b7'] },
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
        id: 'bauer-fernopposition',
        titel: { de: 'Fernopposition', en: 'Distant opposition' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Die Opposition wirkt auch über größere Entfernung: Stehen die Könige auf derselben Linie oder Reihe mit einer <b>ungeraden Zahl von Feldern</b> dazwischen (3 oder 5), hat der die Opposition, der <b>nicht</b> am Zug ist.</p><p>Kommen die Könige einander näher, wird daraus die normale Opposition – und wer sie hat, kommt durch. Darum zählst du schon von weitem die Felder und ziehst deinen König so, dass die Zahl dazwischen ungerade bleibt. Oft ist das ein Zug, der auf den ersten Blick in die falsche Richtung geht.</p>',
          en: '<p>The opposition also works at a distance: if the kings stand on the same file or rank with an <b>odd number of squares</b> between them (3 or 5), the side that is <b>not</b> to move has the opposition.</p><p>As the kings come closer, this turns into the normal opposition – and whoever has it gets through. So count the squares from far away and move your king so that the number between them stays odd. Often that is a move which at first sight goes in the wrong direction.</p>',
        },
        bild: { fen: '8/8/8/1p6/1P6/8/1K5k/8 b - - 0 1', felder: ['b2', 'h2'], pfeile: ['a1b2'] },
        uebungen: [
          { fen: '8/8/8/1p6/1P6/8/7k/K7 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Wer holt sich den Bauern b5?', en: 'Who gets the b5 pawn?' } },
          { fen: '8/8/8/6p1/6P1/8/k7/7K w - - 0 1', ziel: 'gewinn' },
          { fen: '1k6/8/8/8/8/8/4P3/K7 w - - 0 1', ziel: 'gewinn' },
          { fen: 'k7/8/8/8/8/1K2P3/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Verteidige als Schwarz – schon von weitem.', en: 'Defend as Black – from far away.' } },
        ],
      },
      {
        id: 'bauer-dreieck',
        titel: { de: 'Das Dreiecksmanöver', en: 'Triangulation' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Manchmal wärst du gewonnen, wenn nur der Gegner am Zug wäre. Bauernzüge gibt es keine mehr – also musst du <b>ein Tempo verlieren</b>. Das geht mit dem König: Er läuft in <b>drei Zügen ein Dreieck</b> und steht danach wieder auf demselben Feld.</p><p>Der gegnerische König kann das nicht nachmachen, weil ihm in seiner engen Stellung die Felder fehlen. Nach dem Dreieck ist dieselbe Stellung entstanden – aber jetzt ist er am Zug und muss nachgeben.</p>',
          en: '<p>Sometimes you would be winning if only the opponent were to move. There are no pawn moves left – so you have to <b>lose a tempo</b>. The king can do that: it walks a <b>triangle in three moves</b> and ends up on the same square again.</p><p>The enemy king cannot copy this, because his cramped position lacks the squares. After the triangle the same position has arisen – but now it is his move and he has to give way.</p>',
        },
        bild: { fen: '8/8/2p5/2Pk4/3P4/3K4/8/8 w - - 0 1', pfeile: ['d3e3'], felder: ['d5'] },
        uebungen: [
          { fen: '8/8/2p5/2Pk4/3P4/3K4/8/8 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Mit Schwarz am Zug wäre es einfach.', en: 'With Black to move it would be easy.' } },
          { fen: '8/8/3p4/2kP4/4P3/2K5/8/8 w - - 0 1', ziel: 'gewinn' },
        ],
      },
      {
        id: 'bauer-zugzwang',
        titel: { de: 'Gegenseitiger Zugzwang', en: 'Mutual zugzwang' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Zwei Bauern blockieren sich, und beide Könige greifen den gegnerischen Bauern an. Decken sie zugleich den eigenen, verliert, wer <b>am Zug ist</b>: Er muss seinen Bauern aufgeben.</p><p>Darum zählt nicht, wer zuerst da ist, sondern wer <b>als Zweiter</b> an seinen Bauern herantritt. Such das Feld, von dem aus du den gegnerischen Bauern angreifst und den eigenen deckst, und betritt es erst, wenn der andere König danach ausweichen muss. Bis dahin bleibst du ein Feld weiter weg.</p>',
          en: '<p>Two pawns block each other and both kings attack the enemy pawn. If they also protect their own, whoever is <b>to move</b> loses: he has to give up his pawn.</p><p>So it does not matter who gets there first, but who steps up to his pawn <b>second</b>. Find the square from which you attack the enemy pawn and protect your own, and step onto it only when the other king then has to give way. Until then, stay one square further back.</p>',
        },
        bild: { fen: '8/8/8/3Kp3/4Pk2/8/8/8 w - - 0 1', felder: ['d5', 'f4'], rot: ['e4', 'e5'] },
        uebungen: [
          { fen: '8/8/8/5p2/5P2/4K3/8/6k1 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/6k1/3p4/1K1P4/8/8/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/8/2K1p3/4P2k/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Verteidige als Schwarz. Nur ein Zug hält.', en: 'Defend as Black. Only one move holds.' } },
          { fen: '8/6k1/5p2/5P2/3K4/8/8/8 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'bauer-abdraengen',
        titel: { de: 'Den König abdrängen', en: 'Shouldering the king away' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Zwei Könige laufen zum selben Bauern. Oft gibt es mehrere gleich kurze Wege, und nur einer gewinnt: der, auf dem dein König dem anderen <b>im Weg steht</b>.</p><p>Könige dürfen nicht nebeneinander stehen. Läufst du so, dass zwischen euch nur ein Feld bleibt, nimmst du dem anderen bis zu drei Felder weg, und er muss einen Umweg machen. Vergleiche deshalb vor dem Loslaufen alle gleich langen Wege.</p>',
          en: '<p>Two kings are running to the same pawn. Often there are several routes of equal length, and only one of them wins: the one on which your king <b>stands in the way</b> of the other.</p><p>Kings may not stand next to each other. If you walk so that only one square remains between you, you take up to three squares away from the other king and he has to make a detour. So compare all routes of equal length before you set off.</p>',
        },
        bild: { fen: '8/8/8/3p4/3P4/8/7k/4K3 w - - 0 1', pfeile: ['e1f2'], rot: ['g3', 'g2', 'g1'] },
        uebungen: [
          { fen: '8/8/8/3p4/3P4/8/7k/4K3 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Zwei Wege sind gleich lang, einer gewinnt.', en: 'Two routes are equally long, one of them wins.' } },
          { fen: '6k1/8/2p3K1/2P5/8/8/8/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '8/8/8/7p/3K3P/8/8/4k3 w - - 0 1', ziel: 'gewinn' },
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

  {
    id: 'turm',
    titel: { de: 'Turmendspiele', en: 'Rook endgames' },
    einleitung: {
      de: 'Turmendspiele sind die häufigsten Endspiele überhaupt. Zwei Stellungen muss jeder kennen: Philidor (so hält man remis) und Lucena (so gewinnt man). Dazu ein paar Regeln, die fast immer gelten: Der Turm gehört hinter den Freibauer, und ein aktiver Turm ist mehr wert als ein Bauer.',
      en: 'Rook endgames are the most common endgames of all. Two positions everyone needs to know: Philidor (how to draw) and Lucena (how to win). Plus a few rules that almost always apply: the rook belongs behind the passed pawn, and an active rook is worth more than a pawn.',
    },
    lichess: 'https://lichess.org/practice',
    lektionen: [
      {
        id: 'turm-philidor',
        titel: { de: 'Philidor: Remis mit der dritten Reihe', en: 'Philidor: the third-rank defence' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Turm und Bauer gegen Turm, dein König steht vor dem Bauern: Stell deinen Turm auf die <b>dritte Reihe von dir aus</b> (als Schwarz die 6. Reihe). Dort hält er den gegnerischen König davon ab, vor den Bauern zu kommen.</p><p>Erst wenn der Bauer auf diese Reihe zieht, hat der gegnerische König keinen Schutz mehr vor Schachs von hinten: Dann gehst du mit dem Turm <b>ganz nach hinten</b> (1. Reihe) und gibst Schach, Schach, Schach. Der König kann sich nirgends verstecken, weil sein eigener Bauer ihm die Deckung nimmt.</p><p>Dein König bleibt dabei vor dem Bauern auf der Grundreihe.</p>',
          en: '<p>Rook and pawn against rook, your king in front of the pawn: put your rook on <b>your third rank</b> (the 6th rank as Black). From there it stops the enemy king from getting in front of the pawn.</p><p>Only when the pawn steps onto that rank does the enemy king lose his shelter from checks from behind: then move your rook <b>all the way back</b> (1st rank) and give check after check. The king has nowhere to hide, because his own pawn takes away his cover.</p><p>Your king stays on the back rank in front of the pawn.</p>',
        },
        bild: { fen: '4k3/R7/1r6/4PK2/8/8/8/8 b - - 0 1', felder: ['b6', 'c6', 'd6', 'e6', 'f6', 'g6', 'h6'], pfeile: ['b6b1'] },
        uebungen: [
          { fen: '4k3/R7/1r6/4PK2/8/8/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Der Turm steht schon richtig – halte die Stellung.', en: 'The rook is already in place – hold the position.' } },
          { fen: '4k3/R7/8/4PK2/8/8/8/1r6 b - - 0 1', ziel: 'remis', auftrag: { de: 'Erst den Turm auf die richtige Reihe.', en: 'First put the rook on the right rank.' } },
          { fen: '4k3/7R/8/4P3/3K4/8/8/r7 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'turm-kurze-seite',
        titel: { de: 'Verteidigung auf der kurzen Seite', en: 'Defending from the short side' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Kommst du nicht mehr in die Philidor-Stellung, weil dein König vom Umwandlungsfeld verdrängt wird, hilft diese Regel: Der Bauer teilt das Brett in eine <b>kurze</b> und eine <b>lange Seite</b>. Dein <b>König geht auf die kurze</b>, dein <b>Turm auf die lange</b>.</p><p>So hat der Turm genug Abstand für <b>Schachs von der Seite</b>. Mindestens drei Linien sollten zwischen Turm und Bauer liegen, sonst läuft der gegnerische König auf den Turm zu und die Schachs sind zu Ende. Stünde dein König auf der langen Seite, wäre er dem eigenen Turm im Weg.</p>',
          en: '<p>If you no longer reach the Philidor position because your king is driven from the promotion square, this rule helps: the pawn divides the board into a <b>short</b> and a <b>long side</b>. Your <b>king goes to the short side</b>, your <b>rook to the long side</b>.</p><p>That gives the rook enough distance for <b>checks from the side</b>. There should be at least three files between rook and pawn, otherwise the enemy king walks up to the rook and the checks are over. On the long side your king would stand in the way of your own rook.</p>',
        },
        bild: { fen: '8/4K1k1/4P3/8/8/8/r7/3R4 b - - 0 1', felder: ['g7'], pfeile: ['a2a7'] },
        uebungen: [
          { fen: '8/4K1k1/4P3/8/8/8/r7/3R4 b - - 0 1', ziel: 'remis', auftrag: { de: 'Nur ein Zug hält das Remis.', en: 'Only one move holds the draw.' } },
          { fen: '7k/8/8/3KP3/8/1r6/8/R7 b - - 0 1', ziel: 'remis' },
          { fen: '6k1/3r4/2K5/4P3/8/5R2/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Der Turm braucht Abstand.', en: 'The rook needs distance.' } },
          { fen: '7k/4K3/5P2/1r6/8/8/8/R7 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'turm-grundreihe',
        titel: { de: 'Passiver Turm auf der Grundreihe', en: 'The passive rook on the back rank' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Manchmal bleibt nur, den Turm auf die <b>Grundreihe</b> zu stellen und zu warten. Das hält gegen einen <b>Rand- oder Springerbauern</b>: Neben dem Bauern ist auf der einen Seite kein Platz, der gegnerische Turm kommt nicht herum.</p><p>Bei einem <b>Läufer- oder Mittelbauern</b> verliert dieselbe Aufstellung meistens, sobald König und Bauer auf der 6. Reihe stehen, weil der Turm von der anderen Seite eindringt. Dort brauchst du Philidor oder die kurze Seite.</p><p>Mit dem Turm ziehst du auf der Grundreihe hin und her, dein König bleibt vor dem Bauern.</p>',
          en: '<p>Sometimes all you can do is put the rook on the <b>back rank</b> and wait. That holds against a <b>rook or knight pawn</b>: there is no room on one side of the pawn, so the enemy rook cannot swing round.</p><p>Against a <b>bishop or central pawn</b> the same set-up usually loses once king and pawn are on the 6th rank, because the rook breaks in from the other side. There you need Philidor or the short side.</p><p>Shuffle the rook along the back rank and keep your king in front of the pawn.</p>',
        },
        bild: { fen: 'r5k1/8/6PK/1R6/8/8/8/8 b - - 0 1', felder: ['b8', 'c8', 'd8', 'e8', 'f8'] },
        uebungen: [
          { fen: 'r5k1/8/6PK/1R6/8/8/8/8 b - - 0 1', ziel: 'remis' },
          { fen: '2kr4/4R3/1PK5/8/8/8/8/8 b - - 0 1', ziel: 'remis' },
          { fen: '1rk5/8/KP6/8/8/1R6/8/8 b - - 0 1', ziel: 'remis', auftrag: { de: 'Nur ein Zug hält.', en: 'Only one move holds.' } },
        ],
      },
      {
        id: 'turm-lucena',
        titel: { de: 'Lucena: eine Brücke bauen', en: 'Lucena: building a bridge' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Dein Bauer steht auf der 7. Reihe, dein König davor auf dem Umwandlungsfeld, der gegnerische König ist <b>seitlich abgeschnitten</b>. Das Problem: Sobald dein König herauskommt, gibt der Gegner von hinten Schach.</p><p>Die Lösung ist die <b>Brücke</b>: Treib zuerst den gegnerischen König mit einem Turmschach noch eine Linie weiter weg. Dann stellst du deinen Turm auf die <b>4. Reihe</b>. Jetzt kommt dein König heraus und läuft auf den Turm zu. Kommen die Schachs, stellt sich der Turm dazwischen – die Brücke ist fertig, und der Bauer wird Dame.</p>',
          en: '<p>Your pawn is on the 7th rank, your king in front of it on the promotion square, and the enemy king is <b>cut off to the side</b>. The problem: as soon as your king steps out, the opponent checks from behind.</p><p>The solution is the <b>bridge</b>: first drive the enemy king one more file away with a rook check. Then put your rook on the <b>4th rank</b>. Now your king walks out towards the rook. When the checks come, the rook steps in between – the bridge is built and the pawn queens.</p>',
        },
        bild: { fen: '1K6/1P2k3/8/8/3R4/8/r7/8 w - - 0 1', felder: ['d4'], pfeile: ['b8c7', 'c7b6', 'd4b4'] },
        uebungen: [
          { fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', ziel: 'gewinn' },
          { fen: '3K4/3P1k2/8/8/8/8/2r5/4R3 w - - 0 1', ziel: 'gewinn' },
          { fen: '1K6/1P6/2k5/8/8/8/r7/5R2 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Hier steht der König noch nicht abgeschnitten.', en: 'Here the king is not cut off yet.' } },
        ],
      },
      {
        id: 'turm-abschneiden',
        titel: { de: 'Den König abschneiden', en: 'Cutting off the king' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Steht der gegnerische König nicht vor deinem Bauern, halte ihn draußen: Dein Turm stellt sich auf die <b>Linie zwischen König und Bauer</b>. Je mehr Linien dazwischen liegen, desto besser.</p><p>Der Verteidiger stellt seinen Turm meistens <b>vor den Bauern</b> und gibt von dort Schach. Dann geht dein König mit dem Bauern vor, bis er ihm nahe genug ist. Eine Faustregel dafür: Reihe des Bauern plus Zahl der abgeschnittenen Linien. Mehr als 5 reicht meistens zum Gewinn.</p><p>Am Ende entsteht oft die Lucena-Stellung.</p>',
          en: '<p>If the enemy king is not in front of your pawn, keep him out: put your rook on the <b>file between king and pawn</b>. The more files in between, the better.</p><p>The defender usually puts his rook <b>in front of the pawn</b> and checks from there. Then your king advances together with the pawn until it is close enough to that rook. A rule of thumb: the rank of the pawn plus the number of files cut off. More than 5 is usually enough to win.</p><p>In the end you often reach the Lucena position.</p>',
        },
        bild: { fen: '3r4/8/8/8/1K1P2k1/8/4R3/8 w - - 0 1', felder: ['e2'], rot: ['e3', 'e4', 'e5', 'e6', 'e7'] },
        uebungen: [
          { fen: '3r4/8/8/8/1K1P2k1/8/4R3/8 w - - 0 1', ziel: 'gewinn' },
          { fen: '3r1k2/8/8/3P4/2K5/8/8/4R3 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Nur ein Zug gewinnt.', en: 'Only one move wins.' } },
          { fen: '3r4/8/8/6k1/3P4/8/4KR2/8 w - - 0 1', ziel: 'gewinn' },
        ],
      },
      {
        id: 'turm-siebte',
        titel: { de: 'Randbauer auf der 7. Reihe', en: 'Rook pawn on the 7th rank' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Dein Bauer steht auf a7, dein Turm <b>davor</b> auf a8, der gegnerische Turm dahinter. Dein Turm kann nur mit Tempo weg: mit einem <b>Schach</b> oder mit dem <b>Spieß</b>. Steht der König zum Beispiel auf f7, spielst du Th8. Schlägt der Turm auf a7, kommt Th7+ und du gewinnst ihn.</p><p>Als <b>Verteidiger</b> hast du deshalb nur zwei sichere Orte: weit weg auf <b>g7 oder h7</b>, wo weder Schach noch Spieß droht, oder direkt beim Bauern. Der Turm bleibt hinter dem Bauern und gibt Schach, wenn der gegnerische König herankommt.</p>',
          en: '<p>Your pawn is on a7, your rook <b>in front of it</b> on a8, the enemy rook behind it. Your rook can only leave with tempo: with a <b>check</b> or with the <b>skewer</b>. If the king stands on f7, for example, you play Rh8. If the rook takes on a7, Rh7+ follows and you win it.</p><p>As the <b>defender</b> you therefore have only two safe places: far away on <b>g7 or h7</b>, where neither check nor skewer threatens, or right next to the pawn. The rook stays behind the pawn and checks when the enemy king approaches.</p>',
        },
        bild: { fen: 'R7/P4k2/8/8/8/r7/3K4/8 w - - 0 1', pfeile: ['a8h8'], felder: ['g7', 'h7'], rot: ['f7'] },
        uebungen: [
          { fen: 'R7/P4k2/8/8/8/r7/3K4/8 w - - 0 1', ziel: 'gewinn' },
          { fen: 'R7/P7/3k4/8/8/r7/5K2/8 w - - 0 1', ziel: 'gewinn' },
          { fen: 'R7/P7/5k2/8/8/2K5/8/r7 b - - 0 1', ziel: 'remis', auftrag: { de: 'Wo ist dein König sicher?', en: 'Where is your king safe?' } },
          { fen: 'R7/P7/7k/8/r7/7K/8/8 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'turm-vancura',
        titel: { de: 'Turm von der Seite: Vančura', en: 'The rook from the side: Vančura' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Der gegnerische Turm steht <b>vor</b> seinem Randbauern (a-Bauer auf der 6. Reihe, Turm auf a8). Dann ist dein König bei g7 sicher, und dein Turm greift den Bauern <b>von der Seite</b> an, auf derselben Reihe (zum Beispiel f6).</p><p>So muss der gegnerische Turm den Bauern decken und bleibt gefangen. Kommt der gegnerische König zum Bauern, gibst du von der Seite Schach, bis er wieder weggeht. Zieht der Bauer weiter, gehst du mit dem Turm hinter ihn.</p>',
          en: '<p>The enemy rook stands <b>in front of</b> its rook pawn (a-pawn on the 6th rank, rook on a8). Then your king is safe on g7, and your rook attacks the pawn <b>from the side</b>, on the same rank (for example f6).</p><p>That keeps the enemy rook tied to defending the pawn. If the enemy king comes to the pawn, check him from the side until he walks away again. If the pawn advances, put your rook behind it.</p>',
        },
        bild: { fen: 'R7/6k1/P4r2/8/8/8/8/6K1 w - - 0 1', felder: ['f6', 'g7'], pfeile: ['f6a6'] },
        uebungen: [
          { fen: 'R7/6k1/P7/8/8/5r2/8/6K1 b - - 0 1', ziel: 'remis' },
          { fen: 'R7/6k1/P7/8/8/8/5r2/6K1 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'turm-bauer',
        titel: { de: 'Turm gegen Bauer', en: 'Rook against pawn' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Ein Turm gewinnt gegen einen Bauern, wenn dein König rechtzeitig kommt. Steht der gegnerische König beim Bauern, <b>schneide ihn ab</b>: Ein Turmschach oder ein Turmzug auf die Linie neben dem Bauern hält den König fern, bis dein König den Bauern erreicht.</p><p>Schlägst du den Bauern, ist es ein einfaches Turmmatt – das Programm wertet das schon als Gewinn.</p>',
          en: '<p>A rook beats a pawn if your king arrives in time. If the enemy king stands next to the pawn, <b>cut him off</b>: a rook check or a rook move to the file beside the pawn keeps the king away until your king reaches the pawn.</p><p>Once you take the pawn, it is a simple rook mate – the program already counts that as a win.</p>',
        },
        uebungen: [
          { fen: '8/8/8/8/8/2kp4/8/K5R1 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Nur zwei Züge gewinnen.', en: 'Only two moves win.' } },
          { fen: '8/8/8/8/1k6/1p6/8/K5R1 w - - 0 1', ziel: 'gewinn' },
        ],
      },
    ],
  },
  {
    id: 'dame',
    titel: { de: 'Damenendspiele', en: 'Queen endgames' },
    einleitung: {
      de: 'Die Dame ist so stark, dass es fast immer um einen Trick geht: Wie fängt sie einen weit vorgerückten Bauern, und wann rettet das Patt den Verteidiger?',
      en: 'The queen is so strong that it is almost always about a trick: how does she stop a far-advanced pawn, and when does stalemate save the defender?',
    },
    lichess: 'https://lichess.org/practice',
    lektionen: [
      {
        id: 'dame-bauer',
        titel: { de: 'Dame gegen Bauer auf der 7. Reihe', en: 'Queen against a pawn on the 7th' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Steht ein Bauer kurz vor der Umwandlung, gewinnt die Dame Zeit mit <b>Schachs und Angriffen</b>, bis der gegnerische König <b>vor</b> seinen Bauern muss. In diesem Moment kann der Bauer nicht ziehen, und dein König kommt einen Schritt näher. Das wiederholst du, bis dein König den Bauern schlagen hilft.</p><p><b>Ausnahme Läufer- und Randbauer:</b> Hier kann der Verteidiger in die Ecke gehen und den Bauern hängen lassen – schlägt die Dame, ist es <b>Patt</b>. Steht der angreifende König zu weit weg, ist es remis. Übe das auch als Verteidiger.</p>',
          en: '<p>When a pawn is about to promote, the queen gains time with <b>checks and attacks</b> until the enemy king has to step <b>in front of</b> his pawn. At that moment the pawn cannot move, and your king comes one step closer. Repeat until your king helps take the pawn.</p><p><b>Exception, bishop and rook pawns:</b> here the defender can go into the corner and leave the pawn hanging – if the queen takes, it is <b>stalemate</b>. If the attacking king is too far away, it is a draw. Practise this as the defender too.</p>',
        },
        bild: { fen: '8/8/8/8/4K3/1Q6/2p5/k7 w - - 0 1', felder: ['a1'], rot: ['c2'] },
        uebungen: [
          { fen: 'K7/8/8/8/8/8/3pk3/7Q w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Zentrumsbauer: zwing den König vor den Bauern.', en: 'Centre pawn: force the king in front of the pawn.' } },
          { fen: '8/8/8/8/4K3/1Q6/2p5/1k6 b - - 0 1', ziel: 'remis', auftrag: { de: 'Läuferbauer: rette dich als Schwarz.', en: 'Bishop pawn: save yourself as Black.' } },
          { fen: '8/8/8/5K2/8/3Q4/2p5/3k4 b - - 0 1', ziel: 'remis' },
          { fen: '8/8/8/8/5K2/1Q6/p7/1k6 b - - 0 1', ziel: 'remis', auftrag: { de: 'Randbauer: wohin mit dem König?', en: 'Rook pawn: where does the king go?' } },
        ],
      },
      {
        id: 'dame-turm',
        titel: { de: 'Dame gegen Turm', en: 'Queen against rook' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Dame gegen Turm ist gewonnen, aber zäh. Drängt den König wie beim Damenmatt an den Rand, mit dem eigenen König dicht dabei. Der Verteidiger hält Turm und König eng zusammen und sucht <b>Patt-Tricks</b> und Turmschachs.</p><p>Das Ziel ist eine Stellung, in der der Turm zwischen den Königen nicht mehr ziehen kann, ohne verloren zu gehen. Achte auf <b>Gabeln</b> und <b>Spieße</b> der Dame: Ein Schach, das König und Turm zugleich trifft, gewinnt den Turm sofort.</p><p>Sobald der Turm fällt, zählt die Übung als gewonnen.</p>',
          en: '<p>Queen against rook is a win, but a tough one. Push the king to the edge as in the queen mate, with your own king close by. The defender keeps rook and king tightly together and looks for <b>stalemate tricks</b> and rook checks.</p><p>The goal is a position where the rook between the kings cannot move without being lost. Look out for queen <b>forks</b> and <b>skewers</b>: a check that hits king and rook at once wins the rook immediately.</p><p>As soon as the rook falls, the exercise counts as won.</p>',
        },
        uebungen: [
          { fen: '8/Q7/2k5/3r4/8/8/8/5K2 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Ein Schach gewinnt den Turm.', en: 'One check wins the rook.' } },
          { fen: '2Q5/8/3r4/4k3/8/8/8/4K3 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Wieder gibt es einen schnellen Weg.', en: 'Again there is a quick way.' } },
          { fen: '3k4/3r4/8/3K4/8/8/8/7Q w - - 0 1', ziel: 'gewinn' },
        ],
      },
    ],
  },
  {
    id: 'figuren',
    titel: { de: 'Leichtfiguren', en: 'Minor pieces' },
    einleitung: {
      de: 'Mit Läufern und Springern ist oft weniger zu gewinnen, als das Material verspricht. Wer die typischen Remisfestungen kennt, rettet viele Stellungen – und vermeidet als Angreifer den Abtausch in ein totes Remis.',
      en: 'With bishops and knights there is often less to win than the material suggests. If you know the typical drawing fortresses, you save many positions – and as the attacker you avoid trading into a dead draw.',
    },
    lichess: 'https://lichess.org/practice',
    lektionen: [
      {
        id: 'figur-falscher-laeufer',
        titel: { de: 'Der falsche Läufer', en: 'The wrong bishop' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Läufer und Randbauer gewinnen nur, wenn der Läufer das <b>Umwandlungsfeld</b> beherrscht. Hat das Feld die andere Farbe, ist es ein „falscher Läufer“: Erreicht der verteidigende König die Ecke, ist es remis – der Läufer kann ihn nie vertreiben.</p><p>Als Verteidiger läufst du also in die Ecke vor dem Bauern oder schlägst den Bauern, wenn er ungedeckt ist.</p>',
          en: '<p>Bishop and rook pawn only win if the bishop controls the <b>promotion square</b>. If that square is of the other colour, it is a “wrong bishop”: once the defending king reaches the corner, it is a draw – the bishop can never drive him out.</p><p>So as the defender you run to the corner in front of the pawn, or take the pawn if it is unprotected.</p>',
        },
        bild: { fen: '7k/8/8/7P/8/8/3K4/2B5 w - - 0 1', felder: ['h8'], rot: ['c1'] },
        uebungen: [
          { fen: '8/8/8/5k2/7P/8/3K4/2B5 b - - 0 1', ziel: 'remis' },
          { fen: '8/8/5k2/7P/8/8/3K4/2B5 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'figur-ungleich',
        titel: { de: 'Ungleichfarbige Läufer', en: 'Opposite-coloured bishops' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Haben die Läufer verschiedene Farben, ist ein Mehrbauer oft nichts wert. Der Verteidiger <b>blockiert</b> den Bauern auf einem Feld seiner Läuferfarbe – dort kann der gegnerische Läufer ihn nie vertreiben.</p><p>Kannst du nicht blockieren, opfere den Läufer für den Bauern: König gegen König und Läufer ist remis.</p>',
          en: '<p>When the bishops are on different colours, an extra pawn is often worth nothing. The defender <b>blockades</b> the pawn on a square of his own bishop’s colour – the enemy bishop can never drive him away from there.</p><p>If you cannot blockade, give up the bishop for the pawn: king against king and bishop is a draw.</p>',
        },
        uebungen: [{ fen: '8/8/4k3/8/3P4/2K5/4b3/5B2 b - - 0 1', ziel: 'remis' }],
      },
      {
        id: 'figur-gleich',
        titel: { de: 'Gleichfarbige Läufer', en: 'Same-coloured bishops' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Läufer und Bauer gegen Läufer derselben Farbe: Steht der verteidigende König <b>vor dem Bauern</b> auf einem Feld, das der Läufer nicht erreicht, ist es remis. Niemand kann ihn vertreiben.</p><p>Steht er nicht davor, muss der verteidigende <b>Läufer</b> den Bauern auf einer Diagonale aufhalten. Der Angreifer versucht, ihm diese Diagonale mit dem eigenen Läufer zu <b>versperren</b> oder ihn zum Tausch zu zwingen. Je kürzer die Diagonale, desto leichter gelingt das. Als Verteidiger wählst du also die lange.</p>',
          en: '<p>Bishop and pawn against a bishop of the same colour: if the defending king stands <b>in front of the pawn</b> on a square the bishop cannot reach, it is a draw. Nobody can drive him away.</p><p>If he is not in front, the defending <b>bishop</b> has to stop the pawn along a diagonal. The attacker tries to <b>block</b> that diagonal with his own bishop or to force a trade. The shorter the diagonal, the easier that is. So as the defender choose the long one.</p>',
        },
        bild: { fen: '3k4/8/2KP4/8/8/7b/4B3/8 b - - 0 1', felder: ['d8'] },
        uebungen: [
          { fen: 'K7/8/P7/8/k1B5/7b/8/8 w - - 0 1', ziel: 'gewinn', auftrag: { de: 'Versperre die Diagonale.', en: 'Block the diagonal.' } },
          { fen: '3k4/B7/P1K5/8/8/8/8/4b3 b - - 0 1', ziel: 'remis' },
          { fen: '8/8/8/5PB1/6K1/6b1/6k1/8 b - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'figur-springer-bauer',
        titel: { de: 'Springer gegen Bauer', en: 'Knight against pawn' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Ein Springer hält einen Bauern auf, wenn er rechtzeitig <b>vor</b> den Bauern kommt oder das Umwandlungsfeld deckt. Ein Schach mit Gabel oder ein Zug, der das Umwandlungsfeld kontrolliert, gewinnt dabei oft das entscheidende Tempo.</p><p>Am schwersten hat es der Springer gegen einen <b>Randbauern</b>, weil er am Rand nur wenige Felder hat.</p>',
          en: '<p>A knight stops a pawn if it gets <b>in front of</b> the pawn in time or covers the promotion square. A forking check or a move that controls the promotion square often gains the decisive tempo.</p><p>The knight has the hardest time against a <b>rook pawn</b>, because it has so few squares on the edge.</p>',
        },
        uebungen: [
          { fen: '8/8/8/8/8/1p6/8/K1k1N3 w - - 0 1', ziel: 'remis', auftrag: { de: 'Nur ein Zug rettet.', en: 'Only one move saves you.' } },
          { fen: '8/8/8/8/1p6/8/2k5/K5N1 w - - 0 1', ziel: 'remis' },
        ],
      },
      {
        id: 'figur-turm',
        titel: { de: 'Turm gegen Leichtfigur', en: 'Rook against a minor piece' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>Turm gegen Läufer oder Springer ist meistens remis. Mit dem <b>Läufer</b> gehört dein König in die Ecke, deren Farbe der Läufer <b>nicht</b> hat – dort droht kein Matt, nur Patt. Mit dem <b>Springer</b> bleiben König und Springer eng zusammen und weg vom Rand, damit der Springer nicht abgeschnitten oder gefesselt wird.</p>',
          en: '<p>Rook against bishop or knight is usually a draw. With the <b>bishop</b>, your king belongs in the corner that is <b>not</b> the bishop’s colour – there no mate threatens, only stalemate. With the <b>knight</b>, keep king and knight close together and away from the edge, so the knight cannot be cut off or pinned.</p>',
        },
        uebungen: [
          { fen: 'k7/2b5/2K5/8/8/8/8/7R b - - 0 1', ziel: 'remis', auftrag: { de: 'Turm gegen Läufer – du sitzt in der richtigen Ecke.', en: 'Rook against bishop – you are in the right corner.' } },
          { fen: '8/8/8/8/3k4/8/3n4/4K2R b - - 0 1', ziel: 'remis', auftrag: { de: 'Turm gegen Springer.', en: 'Rook against knight.' } },
        ],
      },
      {
        id: 'figur-turm-laeufer',
        titel: { de: 'Turm und Läufer gegen Turm', en: 'Rook and bishop against rook' },
        bis: 'umwandlung',
        prinzip: {
          de: '<p>In der Theorie ist es remis, in der Praxis geht es oft verloren. Gefährlich ist der <b>Rand</b>: Stehen sich die Könige dort direkt gegenüber und der Läufer dazwischen, droht Matt.</p><p>Zwei Methoden halten:</p><ul><li><b>Fesselung:</b> Dein Turm fesselt den Läufer von hinten an seinen König, dein König steht auf der anderen Seite. Der Angreifer kommt so nicht voran.</li><li><b>Zweite Reihe:</b> König und Turm stehen auf der vorletzten Reihe, mit etwas Abstand zueinander.</li></ul><p>Bleib mit dem König möglichst in der Mitte und gib Schach, sobald Matt droht.</p>',
          en: '<p>In theory it is a draw, in practice it is often lost. The <b>edge</b> is dangerous: if the kings face each other there with the bishop in between, mate threatens.</p><p>Two methods hold:</p><ul><li><b>The pin:</b> your rook pins the bishop to its king from behind, your king stands on the other side. The attacker makes no progress that way.</li><li><b>Second rank:</b> king and rook stand on the second-last rank, with some distance between them.</li></ul><p>Keep your king in the centre if you can and give check as soon as mate threatens.</p>',
        },
        bild: { fen: '8/4k3/8/4K3/4B3/8/R7/4r3 b - - 0 1', pfeile: ['e1e4'], felder: ['e7'] },
        uebungen: [
          { fen: '8/4k3/8/4K3/4B3/8/R7/4r3 b - - 0 1', ziel: 'remis', auftrag: { de: 'Der Läufer ist gefesselt. Lass es dabei.', en: 'The bishop is pinned. Keep it that way.' } },
          { fen: '8/2K5/k7/3B4/8/4r3/8/6R1 b - - 0 1', ziel: 'remis' },
          { fen: '1k6/8/1K6/8/1B6/8/2R5/7r b - - 0 1', ziel: 'remis', auftrag: { de: 'Matt droht. Nur ein Zug hält.', en: 'Mate threatens. Only one move holds.' } },
        ],
      },
    ],
  },
];

export function alleLektionen(): { k: Kapitel; l: Lektion }[] {
  return KAPITEL.flatMap((k) => k.lektionen.map((l) => ({ k, l })));
}

// Kapitel 4: Damenendspiele. Jede Stellung und Zugfolge ist geprüft, siehe scripts/pruefe_endspiele.py.
import { t, type Kapitel } from './typen';

const JA = t('Ja', 'Yes');
const NEIN = t('Nein', 'No');

export const DAME: Kapitel = {
  id: 'dame',
  titel: t('Damenendspiele', 'Queen endgames'),
  einleitung: t(
    'Die Dame ist so stark, dass es fast immer um einen Trick geht: Wie fängt sie einen weit vorgerückten Bauern, und wann rettet das Patt den Verteidiger?',
    'The queen is so strong that it is almost always about a trick: how does she stop a far-advanced pawn, and when does stalemate save the defender?',
  ),
  lichess: 'https://lichess.org/practice',
  lektionen: [
    {
      id: 'dame-bauer',
      titel: t('Dame gegen Bauer auf der 7. Reihe', 'Queen against a pawn on the 7th'),
      bis: 'umwandlung',
      prinzip: t(
        '<p>Die Dame nähert sich mit <b>Schachs und Angriffen</b>, bis der König <b>vor seinen Bauern</b> muss. Jetzt kann der Bauer nicht ziehen, und dein König kommt einen Schritt näher. Das wiederholst du, bis er mithilft.</p><p><b>Ausnahme Läufer- und Randbauer:</b> Hier geht der Verteidiger in die Ecke und rettet sich ins <b>Patt</b>. Dann gewinnt die Dame nur, wenn ihr König schon nah ist.</p>',
        '<p>The queen approaches with <b>checks and attacks</b> until the king has to step <b>in front of his pawn</b>. Now the pawn cannot move, and your king comes one step closer. Repeat until he can help.</p><p><b>Exception, bishop and rook pawns:</b> here the defender goes into the corner and is saved by <b>stalemate</b>. The queen then only wins if her king is already close.</p>',
      ),
      bild: { fen: '8/8/8/8/4K3/1Q6/2p5/k7 w - - 0 1', felder: ['a1'], rot: ['c2'] },
      uebungen: [
        {
          id: 'treppe',
          art: 'folge',
          stufe: 1,
          fen: '7K/8/8/8/8/8/3pk3/1Q6 w - - 0 1',
          ziel: 'gewinn',
          text: t('<p>Dein König steht so weit weg wie möglich. Die Dame holt ihm die Zeit.</p>', '<p>Your king is as far away as possible. The queen gains the time for him.</p>'),
          folge: [
            { t: t('Komm mit Schach näher.', 'Come closer with check.'), z: 'Qe4+', a: 'Kf2' },
            { t: t('Greif den Bauern an und bleib nah dran.', 'Attack the pawn and stay close.'), z: 'Qd3', a: 'Ke1' },
            { t: t('Dieses Schach zwingt den König vor den Bauern.', 'This check forces the king in front of the pawn.'), z: 'Qe3+', a: 'Kd1' },
            { t: t('Der Bauer steht fest. Das ist die Zeit für deinen König.', 'The pawn is stuck. Now there is time for your king.'), z: 'Kg7', a: 'Kc2' },
            { t: t('Von vorn: Fessle den Bauern.', 'Start again: pin the pawn.'), z: 'Qe2', a: 'Kc1' },
            { z: 'Qc4+', a: 'Kb2' },
            { t: t('Greif wieder den Bauern an.', 'Attack the pawn again.'), z: 'Qd3', a: 'Kc1' },
            { t: t('Und wieder muss er vor den Bauern.', 'And again he has to step in front of the pawn.'), z: 'Qc3+', a: 'Kd1' },
            { t: t('Nächster Schritt.', 'Next step.'), z: 'Kf6' },
          ],
          schluss: t('So kommt der König Schritt für Schritt heran, egal wie weit er weg war.', 'This way the king arrives step by step, no matter how far away he was.'),
        },
        { id: 'nah', stufe: 1, fen: '8/8/8/8/4K3/8/3pk3/7Q w - - 0 1', ziel: 'gewinn', auftrag: t('Dein König ist schon nah. Bring es zu Ende.', 'Your king is already close. Finish the job.') },
        {
          id: 'patt',
          art: 'wahl',
          stufe: 1,
          fen: '8/8/8/8/4K3/1Q6/2p5/k7 w - - 0 1',
          ziel: 'remis',
          auftrag: t('Läuferbauer, der König steht in der Ecke. Gewinnst du, wenn du den Bauern schlägst?', 'Bishop pawn, and the king is in the corner. Do you win by taking the pawn?'),
          antworten: [JA, NEIN],
          loesung: 1,
          schluss: t('Nach Dxc2 ist es patt. Und wenn du ihn nicht schlägst, droht die Umwandlung.', 'After Qxc2 it is stalemate. And if you do not take it, the pawn threatens to promote.'),
        },
        { id: '0', stufe: 2, fen: 'K7/8/8/8/8/8/3pk3/7Q w - - 0 1', ziel: 'gewinn', auftrag: t('Der ganze Weg mit dem Mittelbauern.', 'The whole way with a central pawn.') },
        { id: '3', stufe: 2, fen: '8/8/8/8/5K2/1Q6/p7/1k6 b - - 0 1', ziel: 'remis', auftrag: t('Jetzt verteidigst du. Randbauer: Wohin mit dem König?', 'Now you defend. Rook pawn: where does the king go?') },
        { id: '2', stufe: 2, fen: '8/8/8/5K2/8/3Q4/2p5/3k4 b - - 0 1', ziel: 'remis', auftrag: t('Läuferbauer: Halte dich in der Nähe der Ecke.', 'Bishop pawn: stay near the corner.') },
        { id: 'ecknah', stufe: 3, fen: '8/8/8/8/2K5/8/p2Q4/1k6 w - - 0 1', ziel: 'gewinn', auftrag: t('Randbauer, aber dein König ist nah. Du darfst den Bauern sogar einziehen lassen, wenn du danach mattsetzt.', 'Rook pawn, but your king is close. You may even let the pawn promote if you mate right after.') },
        { id: '1', stufe: 3, fen: '8/8/8/8/4K3/1Q6/2p5/1k6 b - - 0 1', ziel: 'remis', auftrag: t('Rette dich als Schwarz, obwohl der weiße König nah ist.', 'Save yourself as Black although the white king is close.') },
      ],
    },
    {
      id: 'dame-turm',
      titel: t('Dame gegen Turm', 'Queen against rook'),
      bis: 'umwandlung',
      prinzip: t(
        '<p>Das ist gewonnen, aber zäh. Es geht in drei Schritten:</p><ul><li><b>Drängen:</b> König und Dame treiben den König an den Rand, der Turm klebt an ihm.</li><li><b>Tempo verlieren:</b> In der Schlüsselstellung (Bild) will Schwarz nicht ziehen. Mit drei Damenzügen gibst du ihm den Zug zurück.</li><li><b>Gabel:</b> Der Turm muss weg vom König, und ein Schach trifft beide.</li></ul><p>Sobald der Turm fällt, ist die Übung gewonnen.</p>',
        '<p>This is a win, but a tough one. It takes three steps:</p><ul><li><b>Push:</b> king and queen drive the king to the edge while the rook clings to him.</li><li><b>Lose a tempo:</b> in the key position (picture) Black does not want to move. With three queen moves you hand him the move.</li><li><b>Fork:</b> the rook has to leave its king, and one check hits both.</li></ul><p>As soon as the rook falls, the exercise is won.</p>',
      ),
      bild: { fen: '1k6/1r6/2K5/Q7/8/8/8/8 b - - 0 1', felder: ['a5', 'c6'] },
      uebungen: [
        { id: '0', stufe: 1, fen: '8/Q7/2k5/3r4/8/8/8/5K2 w - - 0 1', ziel: 'gewinn', auftrag: t('Zuerst die Gabel: Ein Schach gewinnt den Turm.', 'First the fork: one check wins the rook.') },
        { id: '1', stufe: 1, fen: '2Q5/8/3r4/4k3/8/8/8/4K3 w - - 0 1', ziel: 'gewinn', auftrag: t('Wieder gibt es einen schnellen Weg.', 'Again there is a quick way.') },
        {
          id: 'dreieck',
          art: 'folge',
          stufe: 1,
          fen: '1k6/1r6/2K5/Q7/8/8/8/8 w - - 0 1',
          ziel: 'gewinn',
          text: t('<p>Wäre Schwarz am Zug, müsste der Turm weg vom König. Du bist aber selbst dran. Bring dieselbe Stellung mit Schwarz am Zug aufs Brett.</p>', '<p>If it were Black’s move, the rook would have to leave its king. But it is your move. Reach the same position with Black to move.</p>'),
          folge: [
            { t: t('Erste Ecke des Dreiecks.', 'First corner of the triangle.'), z: 'Qe5+', a: 'Ka7' },
            { t: t('Zweite Ecke, wieder mit Schach.', 'Second corner, again with check.'), z: 'Qa1+', a: 'Kb8' },
            { t: t('Zurück zum Ausgangsfeld.', 'Back to where you started.'), z: 'Qa5', a: 'Rb3' },
            { t: t('Schwarz musste den Turm wegziehen. Jetzt nähert sich die Dame mit Schachs.', 'Black had to move the rook away. Now the queen closes in with checks.'), z: 'Qd8+', a: 'Ka7' },
            { z: 'Qd4+', a: 'Kb8' },
            { t: t('Noch ein Schach auf der Diagonale.', 'One more check on the diagonal.'), z: 'Qf4+', a: 'Ka7' },
            { t: t('Jetzt die Gabel.', 'Now the fork.'), z: 'Qa4+', a: 'Kb8' },
            { z: 'Qxb3+' },
          ],
        },
        { id: 'gabel', stufe: 2, fen: '1k6/8/2K5/Q7/8/1r6/8/8 w - - 0 1', ziel: 'gewinn', auftrag: t('Der Turm steht allein. Finde die Schachs bis zur Gabel.', 'The rook is on its own. Find the checks leading to the fork.') },
        { id: 'schluessel', stufe: 2, fen: '1k6/1r6/2K5/Q7/8/8/8/8 w - - 0 1', ziel: 'gewinn', auftrag: t('Die Schlüsselstellung ganz allein.', 'The key position all on your own.') },
        { id: '2', stufe: 3, fen: '3k4/3r4/8/3K4/8/8/8/7Q w - - 0 1', ziel: 'gewinn', auftrag: t('Der König steht schon am Rand. Bring deinen näher und such die Gabel.', 'The king is already on the edge. Bring yours closer and look for the fork.') },
      ],
    },
  ],
};

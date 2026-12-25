// Eintrag einer gewerteten Partie in ergebnisse.json

export interface Ergebnis {
  zeit: string;
  konto: string;
  gegner: string;
  bot: boolean;
  /** blitz, rapid oder classical: Lichess führt dafür getrennte Ratings */
  tempo: string;
  stufe: number;
  gegnerRating: number | null;
  /** 1 gewonnen, 0,5 remis, 0 verloren */
  punkte: number;
}

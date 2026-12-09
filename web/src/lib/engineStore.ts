// Eine Stockfish-Instanz für die ganze App (Wechsel zwischen Ansichten lädt nicht neu).
import { Engine } from './engine';

let engine: Engine | null = null;

export function getEngine(): Engine {
  engine ??= new Engine();
  return engine;
}

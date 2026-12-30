// Lese- und Schreibfehler der Browser-Datenbank für die Anzeige (DatenMeldungen.svelte).
import { beiDbFehler, type DbFehler } from './db';

export const speicher = $state({ fehler: null as DbFehler | null });
beiDbFehler((f) => (speicher.fehler = f));

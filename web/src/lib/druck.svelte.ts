// Druckansicht des Reports (Export › Repertoire Report): zugeklappte Abschnitte offen zeigen.
export const druck = $state({ an: typeof location !== 'undefined' && location.hash.startsWith('#report') });

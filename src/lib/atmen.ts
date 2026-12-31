// Lange Rechnungen in Stücke teilen, damit die Seite dazwischen auf Eingaben reagiert.
const STUECK_MS = 25;

/** Ein MessageChannel statt setTimeout: In einem verdeckten Fenster dürfte ein Timer nur einmal je Sekunde laufen. */
const luft = () =>
  new Promise<void>((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      ok();
    };
    c.port2.postMessage(0);
  });

/** Für Schleifen: const atme = atmen(); … `const p = atme(); if (p) await p;` wartet nur, wenn ein Stück voll ist */
export function atmen(): () => Promise<void> | undefined {
  let ab = performance.now();
  return () => {
    if (performance.now() - ab < STUECK_MS) return;
    return luft().then(() => void (ab = performance.now()));
  };
}

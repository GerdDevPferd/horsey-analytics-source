// Pfeilspitzen eindeutig je Brett (Leon 20.12.: Stockfish-Pfeile teils ohne Kopf).
// Chessground legt die Spitzen als <marker id="arrowhead-<pinsel>"> an und verweist mit url(#…) darauf.
// Bleiben mehrere Bretter offen (versteckte Reiter), gilt die erste ID im Dokument – liegt die in einem
// unsichtbaren Brett, malt der Browser keine Spitze. Darum hängen wir jeder ID ein Kürzel des Bretts an.
let naechste = 0;

export function markerEindeutig(wurzel: HTMLElement): () => void {
  const kuerzel = '-b' + ++naechste;
  const fix = (el: Element) => {
    if (el.tagName === 'marker') {
      const id = el.getAttribute('id');
      if (id && !id.endsWith(kuerzel)) el.setAttribute('id', id + kuerzel);
    }
    const m = el.getAttribute('marker-end');
    if (m && m.startsWith('url(#') && !m.endsWith(kuerzel + ')')) el.setAttribute('marker-end', m.slice(0, -1) + kuerzel + ')');
  };
  const alle = (el: Element) => {
    fix(el);
    el.querySelectorAll('marker, [marker-end]').forEach(fix);
  };
  alle(wurzel);
  const mo = new MutationObserver((liste) => {
    for (const r of liste) for (const n of r.addedNodes) if (n instanceof Element) alle(n);
  });
  mo.observe(wurzel, { childList: true, subtree: true });
  return () => mo.disconnect();
}

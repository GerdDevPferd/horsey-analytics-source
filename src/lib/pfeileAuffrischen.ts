// Pfeile und Kreise neu zeichnen, wenn das Brett seine Größe ändert (Leon 28.12.: ein Dreieck mitten auf dem Brett).
// Kommt eine Zeichnung an, während die Ansicht versteckt ist, rechnet Chessground mit einem 0 × 0 großen Brett und
// schreibt NaN als Koordinaten: Die Linie fehlt, alle Pfeilspitzen liegen in der Brettmitte. Beim Zeigen setzt
// Chessground nur die Figuren neu, nicht die Pfeile; das holen wir hier nach, noch vor dem nächsten Bild.
import type { Api } from '@lichess-org/chessground/api';

export function pfeileAuffrischen(el: HTMLElement, cg: Api): () => void {
  const ro = new ResizeObserver(() => {
    if (!el.clientWidth) return;
    cg.state.dom.bounds.clear();
    cg.state.dom.redrawNow();
  });
  ro.observe(el);
  return () => ro.disconnect();
}

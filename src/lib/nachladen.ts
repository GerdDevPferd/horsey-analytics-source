/** Für den Fuß einer langen Liste: ruft auf, sobald er fast zu sehen ist, und wieder, solange er es danach noch ist */
export function beimErreichen(node: HTMLElement, mehr: () => void) {
  const io = new IntersectionObserver(
    (es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      mehr();
      // steht der Fuß auch nach dem Nachladen noch im Bild, meldet sich der Beobachter von selbst nicht wieder
      io.unobserve(node);
      requestAnimationFrame(() => io.observe(node));
    },
    { rootMargin: '800px 0px' },
  );
  io.observe(node);
  return { destroy: () => io.disconnect() };
}

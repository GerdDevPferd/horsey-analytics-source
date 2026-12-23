/** Bewertung aus Sicht einer Seite als Text („+1.3“, „−#“); cp aus Sicht von Weiß */
export function bewText(cpWeiss: number, farbe: 'white' | 'black'): string {
  const c = farbe === 'black' ? -cpWeiss : cpWeiss;
  if (Math.abs(c) >= 9000) return c > 0 ? '#' : '−#';
  return (c > 0 ? '+' : c < 0 ? '−' : '') + (Math.abs(c) / 100).toFixed(1);
}

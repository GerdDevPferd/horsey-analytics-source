// Protokoll (wie seite_protokoll_log im alten Programm): alle Ausgaben seit dem Start der App –
// eigene Meldungen per log() und alles, was in der Konsole landet (auch Fehler).
export const protokoll = $state({ text: '' });
const MAX = 400_000; // Zeichen

const zeit = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const str = (x: unknown) => {
  if (typeof x === 'string') return x;
  if (x instanceof Error) return x.stack || x.message;
  try {
    return JSON.stringify(x);
  } catch {
    return String(x);
  }
};

export function log(...teile: unknown[]) {
  let t = protokoll.text + `[${zeit()}] ` + teile.map(str).join(' ') + '\n';
  if (t.length > MAX) t = t.slice(t.length - MAX);
  protokoll.text = t;
}

let an = false;
export function initLog() {
  if (an) return;
  an = true;
  for (const art of ['log', 'info', 'warn', 'error'] as const) {
    const orig = console[art].bind(console);
    console[art] = (...a: unknown[]) => {
      orig(...a);
      log(...(art === 'log' || art === 'info' ? a : [art === 'warn' ? 'Warnung:' : 'Fehler:', ...a]));
    };
  }
  addEventListener('error', (e) => {
    // harmloser Browser-Hinweis (Layout wurde im selben Bild noch einmal angepasst), kein Fehler der App
    if (/ResizeObserver loop/.test(e.message ?? '')) return;
    log('Fehler:', e.error instanceof Error ? str(e.error) : e.message, e.filename ? `(${e.filename}:${e.lineno})` : '');
  });
  addEventListener('unhandledrejection', (e) => log('Fehler:', (e as PromiseRejectionEvent).reason));
  log(`Horsey Analytics gestartet · ${navigator.userAgent}`);
}

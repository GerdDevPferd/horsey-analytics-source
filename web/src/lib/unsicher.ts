// Unsichere Werte grau (UNSICHER_SKRIPT im alten Programm): in jeder Tabelle mit einer Spalte „Partien“ werden Zeilen
// mit weniger als UNSICHER_MIN Partien blass – nicht in Monats-/Wochentabellen und nicht die Zeilen „Alle“/„Gesamt“.
export const UNSICHER_MIN = 10;

function mark(root: HTMLElement) {
  const en = document.documentElement.lang === 'en';
  root.querySelectorAll('table').forEach((t) => {
    const kopf = t.querySelector('tr');
    if (!kopf) return;
    const th = [...kopf.children];
    const i = th.findIndex((c) => /^(Partien|Games)\b/.test((c.textContent ?? '').trim()));
    if (i < 0 || /^(Monat|Month|Woche|Week)/.test((th[0].textContent ?? '').trim())) return;
    [...t.querySelectorAll('tr')].slice(1).forEach((r) => {
      const c = r.children[i];
      if (!c || c.tagName !== 'TD') return;
      const n = parseInt((c.textContent ?? '').replace(/[^0-9]/g, ''), 10);
      const erst = (r.children[0].textContent ?? '').trim();
      const uns = !isNaN(n) && !/^(Alle|All|Gesamt|Total)$/.test(erst) && n < UNSICHER_MIN;
      const el = r as HTMLElement;
      if (uns && !el.classList.contains('unsicher')) {
        el.classList.add('unsicher');
        el.title = (en ? `uncertain: only ${n} games` : `unsicher: nur ${n} Partien`) + (el.title ? ' · ' + el.title : '');
      } else if (!uns && el.classList.contains('unsicher')) {
        el.classList.remove('unsicher');
        el.title = el.title.replace(/^(uncertain|unsicher)[^·]*(· )?/, '');
      }
    });
  });
}

export function unsicher(node: HTMLElement) {
  let raf = 0;
  const run = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => mark(node));
  };
  run();
  const ob = new MutationObserver(run);
  ob.observe(node, { childList: true, subtree: true, characterData: true });
  return { destroy: () => (ob.disconnect(), cancelAnimationFrame(raf)) };
}

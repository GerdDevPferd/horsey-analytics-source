import { i18n } from './i18n.svelte';
// Tabellen im Bericht sortierbar wie im alten Programm (TABELLEN_SORT_SKRIPT): Klick auf eine Spaltenüberschrift
// sortiert ab, zweiter Klick auf, dritter Klick stellt die ursprüngliche Reihenfolge wieder her. Zeilen „Alle“/„Gesamt“
// bleiben oben bzw. unten. Die Tabelle muss bei geänderten Daten neu entstehen ({#key}), weil Zeilen verschoben werden.
export function sortable(tab: HTMLTableElement, tip = i18n.lang === 'en' ? 'Click to sort, third click: original order' : 'Klicken zum Sortieren, dritter Klick: ursprüngliche Reihenfolge') {
  const wert = (td?: HTMLTableCellElement): number | string | null => {
    if (!td) return null;
    const t = (td.getAttribute('data-s') || td.innerText || td.textContent || '').trim();
    if (!t || /^[–—-]$/.test(t)) return null;
    if (/^[+−-]?\s*\d/.test(t) && !/^\d{4}-\d\d/.test(t)) {
      const m = t.replace('−', '-').match(/[+-]?\s*\d+(?:[.,]\d+)?/);
      if (m) return parseFloat(m[0].replace(/\s/g, '').replace(',', '.'));
    }
    return t.replace(/^[♔♚]\s*/, '');
  };
  const fest = (tr: HTMLTableRowElement) => {
    const t = tr.cells[0]?.textContent?.trim() ?? '';
    return ['Alle', 'Gesamt', 'All', 'Total'].includes(t);
  };
  const kopf = tab.rows[0];
  if (!kopf || kopf.querySelector('td')) return;
  const ths = [...kopf.cells];
  [...tab.rows].slice(1).forEach((r, j) => (r.dataset.o = String(j)));
  const pfeile = (th: HTMLElement | null, txt: string) => {
    ths.forEach((x) => {
      const q = x.querySelector('.pfeil');
      if (q) q.textContent = '';
    });
    const q = th?.querySelector('.pfeil');
    if (q) q.textContent = txt;
  };
  ths.forEach((th, i) => {
    if (!th.textContent?.trim()) return;
    th.classList.add('sortierbar');
    th.title = (th.title ? th.title + '\n\n' : '') + tip;
    const p = document.createElement('span');
    p.className = 'pfeil';
    th.appendChild(p);
    if (th.dataset.sortiert) {
      th.dataset.richtung = th.dataset.sortiert;
      th.dataset.stufe = '1';
      th.dataset.ursprung = '1';
      p.textContent = th.dataset.sortiert === 'ab' ? '▼' : '▲';
    }
    th.addEventListener('click', () => {
      const rows = [...tab.rows].slice(1);
      if (!rows.length) return;
      const korpus = rows[0].parentNode!;
      const stufe = +(th.dataset.stufe || 0);
      ths.forEach((x) => {
        if (x !== th) {
          delete x.dataset.stufe;
          delete x.dataset.richtung;
        }
      });
      if (stufe >= 2 || (stufe === 1 && th.dataset.ursprung && th.dataset.richtung !== th.dataset.sortiert)) {
        rows.sort((a, b) => +a.dataset.o! - +b.dataset.o!).forEach((r) => korpus.appendChild(r));
        delete th.dataset.stufe;
        delete th.dataset.richtung;
        const u = ths.find((x) => x.dataset.ursprung);
        if (u) {
          u.dataset.stufe = '1';
          u.dataset.richtung = u.dataset.sortiert;
          pfeile(u, u.dataset.sortiert === 'ab' ? '▼' : '▲');
        } else pfeile(null, '');
        return;
      }
      const oben: HTMLTableRowElement[] = [];
      const unten: HTMLTableRowElement[] = [];
      const mitte: HTMLTableRowElement[] = [];
      rows.forEach((r) => (fest(r) ? (mitte.length ? unten : oben).push(r) : mitte.push(r)));
      const zahl = mitte.some((r) => typeof wert(r.cells[i]) === 'number');
      const ab = th.dataset.richtung ? th.dataset.richtung !== 'ab' : zahl;
      th.dataset.stufe = String(stufe + 1);
      th.dataset.richtung = ab ? 'ab' : 'auf';
      pfeile(th, ab ? '▼' : '▲');
      mitte.sort((a, b) => {
        // Zeilen mit wenigen Partien (class „unsicher“, unter 10) bleiben bei jeder Sortierung unten (Leon 13.12.)
        const ua = a.classList.contains('unsicher');
        if (ua !== b.classList.contains('unsicher')) return ua ? 1 : -1;
        const x = wert(a.cells[i]);
        const y = wert(b.cells[i]);
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de', { numeric: true });
        return ab ? -c : c;
      });
      [...oben, ...mitte, ...unten].forEach((r) => korpus.appendChild(r));
    });
  });
}

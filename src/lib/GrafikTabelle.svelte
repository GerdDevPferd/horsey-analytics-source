<script lang="ts">
  // Grafik ⇄ Tabelle (Leon 15.12.): Statistiken der Auswertung zeigen standardmäßig eine Grafik, per Symbolknopf
  // die Tabelle. Ohne eigene Grafik zeichnet die Komponente aus der Tabelle selbst waagerechte Balken
  // (Spalte „spalte“, sonst die letzte Zahlenspalte); der Tooltip nennt alle Werte der Zeile.
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { t } from './i18n.svelte';

  interface Props {
    /** Schlüssel, unter dem die Wahl gemerkt wird */
    id: string;
    kopf?: Snippet;
    grafik?: Snippet;
    tabelle: Snippet;
    /** Spalte (ab 0) für die automatischen Balken */
    spalte?: number;
    /** Balken in Prozent (0–100) statt relativ zum größten Wert */
    prozent?: boolean;
  }
  let { id, kopf, grafik, tabelle, spalte, prozent = false }: Props = $props();

  const LS = 'gt-' + id;
  let art = $state<'grafik' | 'tabelle'>((() => {
    try {
      return localStorage.getItem(LS) === 'tabelle' ? 'tabelle' : 'grafik';
    } catch {
      return 'grafik';
    }
  })());
  function setzen(a: 'grafik' | 'tabelle') {
    art = a;
    try {
      localStorage.setItem(LS, a);
    } catch { /* egal */ }
  }

  // ---- automatische Balken aus der Tabelle
  let tabEl = $state<HTMLDivElement>();
  interface Zeile {
    name: string;
    wert: number;
    text: string;
    tip: string;
  }
  let zeilen = $state<Zeile[]>([]);
  const zahl = (s: string) => {
    const m = /[-+−]?\d[\d.,\s]*/.exec(s.replace(/ /g, ''));
    if (!m) return NaN;
    let x = m[0].replace(/\s/g, '').replace('−', '-');
    // 1.234,5 bzw. 1,234.5 → Punkt als Dezimaltrenner
    if (/,\d{1,2}$/.test(x)) x = x.replace(/\./g, '').replace(',', '.');
    else x = x.replace(/,/g, '');
    return parseFloat(x);
  };
  function lesen() {
    const tab = tabEl?.querySelector('table');
    if (!tab) return (zeilen = []);
    const kopfz = [...tab.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '');
    const rows = [...tab.querySelectorAll('tbody tr')].filter((r) => !r.classList.contains('unsicher'));
    const zellen = rows.map((r) => [...r.querySelectorAll('td')].map((td) => (td.querySelector(':scope > b')?.textContent ?? td.textContent ?? '').trim()));
    if (!zellen.length) return (zeilen = []);
    const n = Math.max(...zellen.map((z) => z.length));
    let sp = spalte;
    if (sp === undefined) for (let i = n - 1; i > 0; i--) if (zellen.every((z) => z[i] === undefined || z[i] === '–' || !isNaN(zahl(z[i])))) { sp = i; break; }
    if (sp === undefined) return (zeilen = []);
    zeilen = zellen.map((z) => ({
      name: z[0] || '–',
      wert: zahl(z[sp!] ?? ''),
      text: z[sp!] ?? '',
      tip: z.map((v, i) => (kopfz[i] ? `${kopfz[i]}: ${v}` : v)).join('\n'),
    }));
  }
  $effect(() => {
    if (grafik || !tabEl) return;
    void art;
    void spalte;
    tick().then(lesen);
    const mo = new MutationObserver(() => lesen());
    mo.observe(tabEl, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  });
  const max = $derived(prozent ? 100 : Math.max(1e-9, ...zeilen.map((z) => (isNaN(z.wert) ? 0 : Math.abs(z.wert)))));
  const negativ = $derived(zeilen.some((z) => z.wert < 0));
</script>

<div class="gt">
  <div class="gt-kopf">
    {#if kopf}<h3>{@render kopf()}</h3>{/if}
    <span class="seg-ik" role="group" aria-label={t('gt.ansicht')}>
      <button class:an={art === 'grafik'} title={t('gt.grafik')} aria-label={t('gt.grafik')} aria-pressed={art === 'grafik'} onclick={() => setzen('grafik')}><Icon name="chart" size={15} /></button>
      <button class:an={art === 'tabelle'} title={t('gt.tabelle')} aria-label={t('gt.tabelle')} aria-pressed={art === 'tabelle'} onclick={() => setzen('tabelle')}><Icon name="table" size={15} /></button>
    </span>
  </div>
  {#if art === 'grafik' && grafik}
    {@render grafik()}
  {:else if art === 'grafik'}
    <div class="auto" class:negativ>
      {#each zeilen as z, i (i)}
        <div class="zeile" title={z.tip}>
          <span class="name">{z.name}</span>
          <span class="spur">
            {#if !isNaN(z.wert)}
              <span class="balken" class:minus={z.wert < 0} style:width="{(Math.abs(z.wert) / max) * (negativ ? 50 : 100)}%" style:left={negativ ? (z.wert < 0 ? `${50 - (Math.abs(z.wert) / max) * 50}%` : '50%') : '0'}></span>
            {/if}
          </span>
          <span class="wert">{z.text}</span>
        </div>
      {/each}
    </div>
  {/if}
  <!-- Tabelle bleibt im DOM (versteckt), damit die automatische Grafik sie lesen kann -->
  <div bind:this={tabEl} hidden={art !== 'tabelle'}>{@render tabelle()}</div>
</div>

<style>
  .gt {
    margin: 0 0 16px;
  }
  .gt-kopf {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 16px 0 8px;
  }
  .gt-kopf h3 {
    margin: 0 !important;
  }
  .gt-kopf .seg-ik {
    margin-left: auto;
    flex: none;
  }
  .auto {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 760px;
    font-size: 0.85rem;
  }
  .zeile {
    display: grid;
    grid-template-columns: minmax(90px, 220px) 1fr 80px;
    gap: 8px;
    align-items: center;
    cursor: default;
  }
  .zeile:hover {
    background: var(--accent-soft);
  }
  .name {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .spur {
    position: relative;
    height: 14px;
  }
  .negativ .spur::before {
    content: '';
    position: absolute;
    left: 50%;
    top: -2px;
    bottom: -2px;
    border-left: 1px solid var(--line);
  }
  .balken {
    position: absolute;
    top: 0;
    bottom: 0;
    background: #607d8b;
    border-radius: 2px;
  }
  .balken.minus {
    background: #e65100;
  }
  .wert {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
</style>

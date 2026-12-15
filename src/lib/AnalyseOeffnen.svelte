<script lang="ts">
  // Analyse › Öffnen (Leon 14.12.): gespeicherte Analysen in einem Fenster statt in einer Kachel,
  // nach jeder Spalte sortierbar und durchsuchbar; Stift = Ändern (Name und Partiedaten), Papierkorb = Löschen.
  import type { Saved } from './analysis';
  import { tagListe } from './analysis';
  import { t } from './i18n.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    saved: Saved[];
    aktiv: string;
    onoeffne: (a: Saved) => void;
    onaendern: (a: Saved) => void;
    onloeschen: (a: Saved) => void;
    onzu: () => void;
    /** Turnierheft aus den angehakten Analysen (in der Reihenfolge der Tabelle) */
    onheft?: (liste: Saved[]) => void;
  }
  let { saved, aktiv, onoeffne, onaendern, onloeschen, onzu, onheft }: Props = $props();
  let gewaehlt = $state<Set<string>>(new Set());
  const umschalten = (id: string) => {
    const n = new Set(gewaehlt);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    gewaehlt = n;
  };

  type Spalte = 'name' | 'event' | 'white' | 'black' | 'result' | 'opening' | 'farbe' | 'date' | 'zeit';
  let sortNach = $state<Spalte>((localStorage.getItem('an-oeffnen-sort') as Spalte) || 'zeit');
  let ab = $state(localStorage.getItem('an-oeffnen-ab') !== '0');
  let suche = $state('');
  let sucheEl = $state<HTMLInputElement>();
  $effect(() => {
    setTimeout(() => sucheEl?.focus(), 60);
  });

  const wert = (a: Saved, s: Spalte): string | number => {
    const m = a.meta ?? {};
    if (s === 'name') return a.name.toLowerCase();
    if (s === 'zeit') return a.zeit;
    if (s === 'date') return m.date ?? '';
    if (s === 'white') return (m.white ?? '').toLowerCase() + (m.whiteElo ? ' ' + m.whiteElo : '');
    if (s === 'black') return (m.black ?? '').toLowerCase();
    if (s === 'result') return m.result ?? '';
    if (s === 'opening') return (m.eco ?? '') + ' ' + (m.opening ?? '').toLowerCase();
    if (s === 'farbe') return m.farbe ?? '';
    return ((m.event ?? '') + ' ' + (m.round ?? '').padStart(3, '0')).toLowerCase();
  };
  const liste = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    const l = saved.filter((a) => {
      if (!q) return true;
      const m = a.meta ?? {};
      return [a.name, m.event, m.white, m.black, m.site, m.date, m.round, m.notiz, m.eco, m.opening, m.tags].some((x) => x?.toLowerCase().includes(q));
    });
    return l.sort((a, b) => {
      const x = wert(a, sortNach);
      const y = wert(b, sortNach);
      // Leeres immer unten
      if (x === '' && y !== '') return 1;
      if (y === '' && x !== '') return -1;
      const r = x < y ? -1 : x > y ? 1 : 0;
      return ab ? -r : r;
    });
  });
  function sortiere(s: Spalte) {
    if (sortNach === s) ab = !ab;
    else {
      sortNach = s;
      ab = s === 'zeit' || s === 'date';
    }
    localStorage.setItem('an-oeffnen-sort', sortNach);
    localStorage.setItem('an-oeffnen-ab', ab ? '1' : '0');
  }
  const SPALTEN: [Spalte, () => string][] = [
    ['name', () => t('ao.name')],
    ['event', () => t('ao.event')],
    ['white', () => t('am.white')],
    ['black', () => t('am.black')],
    ['result', () => t('am.result')],
    ['opening', () => t('ao.opening')],
    ['farbe', () => t('ao.farbe')],
    ['date', () => t('am.date')],
    ['zeit', () => t('ao.gespeichert')],
  ];
  const datum = (z: number) => new Date(z * 1000).toLocaleDateString(navigator.language.startsWith('en') ? 'en-GB' : 'de-DE');
  const spielDatum = (d?: string) => (d ? new Date(d + 'T12:00').toLocaleDateString(navigator.language.startsWith('en') ? 'en-GB' : 'de-DE') : '');
  const erg = (r?: string) => (r === '1/2-1/2' ? '½-½' : r === '*' ? '' : r ?? '');
  function taste(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Escape') onzu();
    else if (e.key === 'Enter' && liste.length === 1) onoeffne(liste[0]);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="bg" onmousedown={(e) => { if (e.target === e.currentTarget) onzu(); }} onkeydown={taste}>
  <div class="dlg panel" role="dialog" aria-label={t('ao.titel')}>
    <div class="kopf">
      <h3>{t('ao.titel')}</h3>
      <input bind:this={sucheEl} class="suche" type="search" bind:value={suche} placeholder={t('ao.suche')} />
      <span class="muted small">{liste.length} / {saved.length}</span>
      {#if onheft}
        <button disabled={!gewaehlt.size} title={t('ao.heftT')} onclick={() => onheft(liste.filter((a) => gewaehlt.has(a.id)))}><Icon name="printer" size={14} /> {t('ao.heft')}{gewaehlt.size ? ` (${gewaehlt.size})` : ''}</button>
      {/if}
      <button class="x" onclick={onzu} aria-label={t('dlg.cancel')}>×</button>
    </div>
    {#if !saved.length}
      <p class="muted">{t('an.noSaved')}</p>
    {:else}
      <div class="tab-wrap">
        <table>
          <thead>
            <tr>
              {#if onheft}<th class="wahl" title={t('ao.heftT')}><input type="checkbox" checked={liste.length > 0 && liste.every((a) => gewaehlt.has(a.id))} onchange={(e) => (gewaehlt = e.currentTarget.checked ? new Set(liste.map((a) => a.id)) : new Set())} /></th>{/if}
              {#each SPALTEN as [s, n] (s)}
                <th class:akt={sortNach === s} onclick={() => sortiere(s)}>{n()}{#if sortNach === s}<span class="pfeil">{ab ? '▾' : '▴'}</span>{/if}</th>
              {/each}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {#each liste as a (a.id)}
              {@const m = a.meta ?? {}}
              <tr class:akt={a.id === aktiv} onclick={() => onoeffne(a)} title={m.notiz ?? ''}>
                {#if onheft}<td class="wahl"><input type="checkbox" checked={gewaehlt.has(a.id)} onclick={(e) => e.stopPropagation()} onchange={() => umschalten(a.id)} /></td>{/if}
                <td class="nm">{a.name}{#each tagListe(m) as tg (tg)}<button class="tag" title={t('ao.suche')} onclick={(e) => { e.stopPropagation(); suche = tg; }}>{tg}</button>{/each}</td>
                <td>{m.event ?? ''}{m.round ? ' · ' + m.round : ''}</td>
                <td>{m.white ?? ''}{#if m.whiteElo}<span class="elo">{m.whiteElo}</span>{/if}</td>
                <td>{m.black ?? ''}{#if m.blackElo}<span class="elo">{m.blackElo}</span>{/if}</td>
                <td class="erg">{erg(m.result)}</td>
                <td title={m.opening ?? ''}>{#if m.eco}<span class="eco">{m.eco}</span>{/if}{m.opening ?? ''}</td>
                <td>{#if m.farbe}<span class="farbe {m.farbe}" title={m.farbe === 'white' ? t('am.weiss') : t('am.schwarz')}></span>{/if}</td>
                <td class="d">{spielDatum(m.date)}</td>
                <td class="d muted">{datum(a.zeit)}</td>
                <td class="akt-k">
                  <button class="ik" title={t('an.rename')} aria-label={t('an.rename')} onclick={(e) => { e.stopPropagation(); onaendern(a); }}><Icon name="edit" size={14} /></button>
                  <button class="ik" title={t('an.del')} aria-label={t('an.del')} onclick={(e) => { e.stopPropagation(); onloeschen(a); }}><Icon name="del" size={14} /></button>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</div>

<style>
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.38);
    z-index: 900;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    width: min(1000px, 96vw);
    max-height: 86vh;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .kopf {
    display: flex;
    gap: 10px;
    align-items: center;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .suche {
    flex: 1;
    max-width: 320px;
  }
  .x {
    margin-left: auto;
    border: none;
    background: none;
    font-size: 20px;
    color: var(--muted);
  }
  .tab-wrap {
    overflow: auto;
    min-height: 0;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th {
    text-align: left;
    font-weight: 600;
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
    cursor: pointer;
    white-space: nowrap;
    position: sticky;
    top: 0;
    background: var(--panel);
    user-select: none;
  }
  th.akt {
    color: var(--accent);
  }
  .pfeil {
    margin-left: 3px;
    font-size: 11px;
  }
  td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 220px;
  }
  td.nm {
    font-weight: 500;
    max-width: 280px;
  }
  tr {
    cursor: pointer;
  }
  tbody tr:hover {
    background: var(--accent-soft);
  }
  tr.akt {
    background: var(--accent-soft);
  }
  .elo {
    margin-left: 5px;
    color: var(--muted);
    font-size: 12px;
  }
  .erg {
    font-variant-numeric: tabular-nums;
  }
  .d {
    font-variant-numeric: tabular-nums;
  }
  .wahl {
    width: 24px;
    padding-right: 0;
    cursor: default;
  }
  .tag {
    margin-left: 5px;
    padding: 0 6px;
    border-radius: 9px;
    font-size: 11px;
    line-height: 16px;
    background: var(--accent-soft);
    border: 1px solid var(--line);
    color: var(--text);
    cursor: pointer;
  }
  .eco {
    margin-right: 5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .farbe {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1px solid var(--muted);
    vertical-align: middle;
  }
  .farbe.white {
    background: #fff;
  }
  .farbe.black {
    background: #222;
  }
  .akt-k {
    text-align: right;
  }
  .ik {
    padding: 2px 5px;
    line-height: 0;
  }
  .small {
    font-size: 12px;
  }
</style>

<script lang="ts">
  // Spielerseite › Eröffnungen: womit der Spieler wie gut fährt, je Farbe. Klick öffnet die Zugfolge im Explorer.
  import { t, zeigeZuege as zz } from '../lib/i18n.svelte';
  import type { Account } from '../lib/derive';
  import { replay } from '../lib/opponent';
  import { moveText } from '../lib/check';
  import * as S from '../lib/spieler';
  import ErgebnisBalken from '../lib/ErgebnisBalken.svelte';

  let { acc, tab, farbe = $bindable(), oeffne }: { acc: Account; tab: Record<string, string> | null; farbe: 'white' | 'black'; oeffne: (farbe: 'white' | 'black', weg: string[]) => void } = $props();
  const KURZ = 15;
  let alle = $state(false);
  const zeilen = $derived(tab ? S.eroeffnungen(acc.spiele, farbe === 'white', tab) : []);
  const summe = $derived(zeilen.reduce((a, x) => a + x.partien, 0));
</script>

<div class="kopfz">
  <button class:primary={farbe === 'white'} onclick={() => (farbe = 'white')}>{t('gg.withWhite', { name: acc.name })}</button>
  <button class:primary={farbe === 'black'} onclick={() => (farbe = 'black')}>{t('gg.withBlack', { name: acc.name })}</button>
</div>
{#if !tab}
  <p class="muted">{t('tr.loading')}</p>
{:else if !zeilen.length}
  <p class="muted">{t('sp.keinePartien')}</p>
{:else}
  <table>
    <thead><tr><th>{t('sp.eroeffnung')}</th><th class="z">{t('sp.partien')}</th><th class="z anteil">{t('gg.share')}</th><th>{t('sp.ergebnis')}</th></tr></thead>
    <tbody>
      {#each alle ? zeilen : zeilen.slice(0, KURZ) as x (x.name)}
        <tr onclick={() => oeffne(farbe, x.weg)}>
          <td><button type="button" class="link" title={t('sp.imExplorer')} onclick={(e) => { e.stopPropagation(); oeffne(farbe, x.weg); }}>{x.name}</button><div class="zuege">{zz(moveText(replay(x.weg).sans))}</div></td>
          <td class="z">{x.partien}</td>
          <td class="z anteil">{Math.round((100 * x.partien) / summe)} %</td>
          <td class="bk"><ErgebnisBalken b={x} /></td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if !alle && zeilen.length > KURZ}<button class="mehr" onclick={() => (alle = true)}>{t('sp.alleZeigen', { n: zeilen.length })}</button>{/if}
{/if}

<style>
  .kopfz { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
  table { width: 100%; max-width: 900px; border-collapse: collapse; font-size: 13.5px; }
  th { text-align: left; font-size: 12px; color: var(--muted); padding: 3px 6px; }
  td { padding: 6px; border-top: 1px solid var(--line); vertical-align: middle; }
  tbody tr { cursor: pointer; }
  tbody tr:hover td { background: var(--accent-soft); }
  .z { text-align: right; font-variant-numeric: tabular-nums; }
  .link { border: none; background: none; padding: 0; font: inherit; font-weight: 600; text-align: left; color: var(--text); }
  .zuege { font-size: 12.5px; color: var(--muted); }
  .bk { width: 34%; }
  .mehr { margin-top: 8px; }
  @media (max-width: 700px) { .anteil { display: none; } }
</style>

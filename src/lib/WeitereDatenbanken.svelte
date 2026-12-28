<script lang="ts">
  // Datenbank › Weitere Datenbanken: PGN-Sammlungen verwalten und ihre Partien durchsehen
  import EdbVerwaltung from './EdbVerwaltung.svelte';
  import * as E from './eigeneDbs.svelte';
  import { t } from './i18n.svelte';

  let { onoeffne }: { onoeffne: (g: E.Partie) => void } = $props();
  let aktiv = $state('');
  let partien = $state.raw<E.Partie[]>([]);
  let suche = $state('');
  let zeige = $state(100);
  const ERG = ['', '1-0', '½-½', '0-1'];
  async function ansehen(id: string) {
    if (aktiv === id) return void ((aktiv = ''), (partien = []));
    aktiv = id;
    suche = '';
    zeige = 100;
    const l = await E.partienVon(id);
    if (aktiv === id) partien = l;
  }
  const liste = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    return q ? partien.filter((g) => [g[0], g[1], g[5], g[6]].some((x) => x.toLowerCase().includes(q))) : partien;
  });
</script>

<div class="wd">
  <EdbVerwaltung {aktiv} onansehen={ansehen} onneu={ansehen} onweg={(id) => { if (id === aktiv) { aktiv = ''; partien = []; } }} />
  {#if aktiv}
    <div class="kopf">
      <input type="search" bind:value={suche} placeholder={t('edb.suche')} oninput={() => (zeige = 100)} />
      <span class="muted">{liste.length} / {partien.length}</span>
    </div>
    <table>
      <tbody>
        {#each liste.slice(0, zeige) as g, i (i)}
          <tr onclick={() => onoeffne(g)}>
            <td class="d">{g[5].replace(/\.\?\?/g, '').replace(/^\?+$/, '')}</td>
            <td><button class="name">{g[0]} – {g[1]}</button></td>
            <td>{ERG[g[4]]}</td>
            <td class="breit">{g[6] === '?' ? '' : g[6]}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if liste.length > zeige}<button onclick={() => (zeige += 200)}>{t('edb.mehr')}</button>{/if}
  {/if}
</div>

<style>
  .wd {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow: auto;
    min-height: 0;
  }
  .kopf {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 320px;
  }
  tr {
    cursor: pointer;
  }
  tr:hover {
    background: var(--accent-soft);
  }
  .d {
    font-variant-numeric: tabular-nums;
  }
  .name {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: inherit;
  }
  @media (max-width: 700px) {
    .breit {
      display: none;
    }
    td {
      padding: 8px 4px;
      max-width: 60vw;
    }
  }
</style>

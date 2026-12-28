<script lang="ts">
  // Weitere Datenbanken (PGN-Sammlungen, Leon 19.12., Punkt 19) einlesen, benennen, ausführen und löschen.
  // Steht im Fenster „Datenbank“ der Analyse und unter der Zugquelle „Eigene DB“.
  import { weitergeben } from './weitergeben';
  import { t } from './i18n.svelte';
  import { ask, message } from './dialog.svelte';
  import * as E from './eigeneDbs.svelte';

  let { onneu, onweg, onansehen, aktiv = '' }: { onneu?: (id: string) => void; onweg?: (id: string) => void; onansehen?: (id: string) => void; aktiv?: string } = $props();
  void E.laden();
  const fmt = (n: number) => n.toLocaleString(navigator.language);

  let neuName = $state('');
  let ziel = $state('neu');
  let einlesen = $state('');
  let dateiFeld = $state<HTMLInputElement>();
  async function importieren() {
    const files = [...(dateiFeld?.files ?? [])];
    if (!files.length) return;
    einlesen = t('edb.liest', { n: 0 });
    try {
      const ps = await E.pgnEinlesen(files, (n) => (einlesen = t('edb.liest', { n: fmt(n) })));
      if (!ps.length) {
        message(t('edb.leer'));
        return;
      }
      if (ziel === 'neu') {
        const m = await E.anlegen(neuName.trim() || files[0].name.replace(/\.pgn$/i, ''), ps);
        onneu?.(m.id);
      } else await E.hinzufuegen(ziel, ps);
      neuName = '';
      if (dateiFeld) dateiFeld.value = '';
      message(t('edb.fertig', { n: fmt(ps.length) }) + (ps.length >= E.MAX_PARTIEN ? ' ' + t('edb.max', { n: fmt(E.MAX_PARTIEN) }) : ''));
    } finally {
      einlesen = '';
    }
  }
  async function loeschen(d: E.DbMeta) {
    if (!(await ask(t('edb.loeschenF', { name: d.name }), t('edb.loeschen'), undefined, undefined, true))) return;
    await E.loeschen(d.id);
    onweg?.(d.id);
  }
  async function exportieren(d: E.DbMeta) {
    await weitergeben(new File([await E.alsPgn(d.id)], `${d.name}.pgn`, { type: 'application/x-chess-pgn' }));
  }
  const labelsText = (d: E.DbMeta) => d.labels.join(', ');
  const labelsAus = (s: string) => [...new Set(s.split(',').map((x) => x.trim()).filter(Boolean))];
</script>

<div class="verw">
  {#if !E.edb.liste.length}<p class="muted">{t('edb.keine')}</p>{/if}
  {#each E.edb.liste as d (d.id)}
    <div class="db-zeile" class:akt={d.id === aktiv}>
      <input class="name" value={d.name} title={t('edb.nameT')} onchange={(e) => E.aendern(d.id, { name: e.currentTarget.value.trim() || d.name })} />
      <input class="lb" value={labelsText(d)} placeholder={t('edb.labelsPh')} title={t('edb.labelsT')} onchange={(e) => E.aendern(d.id, { labels: labelsAus(e.currentTarget.value) })} />
      <span class="muted n">{fmt(d.n)}</span>
      {#if onansehen}<button class="small" aria-pressed={d.id === aktiv} onclick={() => onansehen(d.id)}>{t('edb.ansehen')}</button>{/if}
      <button class="small" title={t('edb.exportT')} onclick={() => exportieren(d)}>PGN</button>
      <button class="small" title={t('edb.loeschen')} aria-label={t('edb.loeschen')} onclick={() => loeschen(d)}>✕</button>
    </div>
  {/each}
  <div class="import">
    <input type="file" accept=".pgn,application/x-chess-pgn,text/plain" multiple bind:this={dateiFeld} />
    <select bind:value={ziel}>
      <option value="neu">{t('edb.neu')}</option>
      {#each E.edb.liste as d (d.id)}<option value={d.id}>{t('edb.dazu', { name: d.name })}</option>{/each}
    </select>
    {#if ziel === 'neu'}<input class="name" bind:value={neuName} placeholder={t('edb.namePh')} />{/if}
    <button class="primary small" disabled={!!einlesen} onclick={importieren}>{t('edb.import')}</button>
    {#if einlesen}<span class="muted">{einlesen}</span>{/if}
  </div>
  <p class="muted klein">{t('edb.hinweis', { n: E.MAX_PLY / 2 })}</p>
</div>

<style>
  .verw {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
  }
  .db-zeile,
  .import {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .db-zeile .name {
    flex: 1 1 120px;
    min-width: 0;
  }
  .db-zeile .lb {
    flex: 1 1 120px;
    min-width: 0;
  }
  .import input[type='file'] {
    max-width: 220px;
  }
  .n {
    min-width: 48px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .klein {
    font-size: 12px;
    margin: 0;
  }
  .small {
    padding: 1px 8px;
    font-size: 12px;
  }
  .akt .n,
  [aria-pressed='true'] {
    color: var(--accent);
    border-color: var(--accent);
  }
</style>

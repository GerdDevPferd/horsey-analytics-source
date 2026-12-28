<script lang="ts">
  // Datenbank › Eigene Partien › Hinzufügen (Leon 28.12.): PGN hochladen oder einfügen, sagen, wer man ist, übernehmen
  import { untrack } from 'svelte';
  import type { Tab } from './analysis';
  import { t } from './i18n.svelte';
  import * as P from './partieAufnahme';
  import { hinzufuegen, meineNamen, namenMerken, pgnLesen } from './partienAendern';

  let { dateien, onzu, onfertig }: { dateien?: File[]; onzu: () => void; onfertig: (meldung: string) => void } = $props();

  let text = $state('');
  let status = $state('');
  let tabs = $state.raw<Tab[]>([]);
  let ich = $state<Set<string>>(new Set());
  const namen = $derived(P.namenZaehlen(tabs.map((x) => x.meta)));
  const zeilen = $derived(tabs.flatMap((tab) => {
    const farbe = P.farbeVon(tab.meta, ich);
    return farbe ? [{ tab, farbe }] : [];
  }));
  const ohneDatum = $derived(zeilen.filter((x) => !x.tab.meta?.date).length);

  async function lesen(pgn: string) {
    status = t('ep.liest', { n: 0 });
    try {
      const l = await pgnLesen(pgn, (n) => (status = t('ep.liest', { n })));
      const m = await meineNamen();
      tabs = l;
      const da = P.namenZaehlen(l.map((x) => x.meta));
      const bekannt = da.filter((x) => m.keys.has(x.key)).map((x) => x.key);
      // Wer in (fast) jeder Partie mitspielt, bist du
      ich = new Set(bekannt.length ? bekannt : da[0] && l.length > 1 && da[0].n >= l.length * 0.9 ? [da[0].key] : []);
      status = l.length ? '' : t('ep.keinePgn');
    } catch (e) {
      status = String((e as Error).message ?? e);
    }
  }
  async function ausDateien(l: FileList | File[] | null) {
    if (l?.length) await lesen((await Promise.all([...l].map(async (f) => P.pgnText(await f.arrayBuffer())))).join('\n\n'));
  }
  untrack(() => void ausDateien(dateien ?? null));
  function waehlen(key: string, an: boolean) {
    const n = new Set(ich);
    if (an) n.add(key);
    else n.delete(key);
    ich = n;
  }
  let arbeitet = $state(false);
  async function uebernehmen() {
    arbeitet = true;
    try {
      const r = await hinzufuegen(zeilen);
      await namenMerken(namen.filter((x) => ich.has(x.key)).map((x) => x.name));
      onfertig([t(r.neu.length === 1 ? 'ep.dazu1' : 'ep.dazu', { n: r.neu.length }), r.doppelt ? t('ep.doppelt', { n: r.doppelt }) : '', r.ungueltig ? t('ep.ungueltig', { n: r.ungueltig }) : ''].filter(Boolean).join(' '));
    } catch (e) {
      status = String((e as Error).message ?? e);
    } finally {
      arbeitet = false;
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="hinzu" ondragover={(e) => e.preventDefault()} ondrop={(e) => { e.preventDefault(); e.stopPropagation(); void ausDateien(e.dataTransfer?.files ?? null); }}>
  {#if !tabs.length}
    <p class="muted">{t('ep.hinzuT')}</p>
    <textarea bind:value={text} rows="6" placeholder={t('ep.pgnPh')} aria-label="PGN"></textarea>
    <div class="z">
      <button class="primary" disabled={!text.trim()} onclick={() => lesen(text)}>{t('ep.weiter')}</button>
      <label class="datei">{t('an.pgnDatei')}<input type="file" accept=".pgn,.txt,application/x-chess-pgn,text/plain" multiple onchange={(e) => ausDateien(e.currentTarget.files)} /></label>
      <button onclick={onzu}>{t('dlg.cancel')}</button>
    </div>
  {:else}
    <b>{t(tabs.length === 1 ? 'ep.gefunden1' : 'ep.gefunden', { n: tabs.length })}</b>
    {#if namen.length}
      <div class="namen">
        {#each namen.slice(0, 12) as x (x.key)}
          <label><input type="checkbox" checked={ich.has(x.key)} onchange={(e) => waehlen(x.key, e.currentTarget.checked)} /> {x.name} <span class="muted">({x.n})</span></label>
        {/each}
      </div>
    {/if}
    {#if !namen.length}<p class="muted">{t('ep.ohneNamen')}</p>
    {:else if ich.size && zeilen.length < tabs.length}<p class="muted">{t('ep.ohneDich', { n: tabs.length - zeilen.length })}</p>{/if}
    {#if ohneDatum}<p class="muted">{t('ep.ohneDatum', { n: ohneDatum })}</p>{/if}
    <div class="z">
      <button class="primary" disabled={!zeilen.length || arbeitet} onclick={uebernehmen}>{t(zeilen.length === 1 ? 'ep.aufnehmen1' : 'ep.aufnehmen', { n: zeilen.length })}</button>
      <button disabled={arbeitet} onclick={() => { tabs = []; status = ''; }}>{t('ep.zurueck')}</button>
      <button disabled={arbeitet} onclick={onzu}>{t('dlg.cancel')}</button>
    </div>
  {/if}
  {#if status}<p class="muted" role="status">{status}</p>{/if}
</div>

<style>
  .hinzu {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow: auto;
  }
  p {
    margin: 0;
  }
  textarea {
    width: 100%;
    font-family: ui-monospace, monospace;
    font-size: 13px;
  }
  .z,
  .namen {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .namen {
    gap: 4px 16px;
  }
  .datei {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
</style>

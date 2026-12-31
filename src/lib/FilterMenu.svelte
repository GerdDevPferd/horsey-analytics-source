<script lang="ts">
  // Datenbank-Filter ▾ wie ed_filter_menue im alten Programm (Datenbank, Tempo, Elo, Zeitraum, Übernehmen,
  // „Wie unter „Neue Stellungen““). Gilt z. B. für die Auswertung (EINST rs_db_filter).
  import Menu from './Menu.svelte';
  import { t, i18n } from './i18n.svelte';
  import { TEMPI, ELOS, filterText, type RbFilter } from './builder.svelte';

  type Gegner = { quelle: 'db' | 'maia'; elo: number };
  // gegner (nur Generator, Leon 21.12.): Gegnerzüge nach Datenbank oder Maia mit Stärke
  let { filter, onapply, onstd, gegner, ongegner }: { filter: RbFilter; onapply: (f: RbFilter) => void; onstd: () => void; gegner?: Gegner; ongegner?: (g: Gegner) => void } = $props();
  let g = $state<Gegner>({ quelle: 'db', elo: 1600 });
  const MAIA_ELOS = Array.from({ length: 19 }, (_, i) => 800 + i * 100);
  let offen = $state(false);
  let f = $state<RbFilter>({ db: 'lichess', speeds: [], ratings: [], von: '', bis: '' });
  $effect(() => {
    if (offen) {
      f = { ...JSON.parse(JSON.stringify(filter)), von: filter.von ?? '', bis: filter.bis ?? '' };
      if (gegner) g = { ...gegner };
    }
  });
  const um = <T,>(l: T[], x: T) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]);
  function senden(e: SubmitEvent) {
    e.preventDefault();
    offen = false;
    onapply($state.snapshot(f) as RbFilter);
    if (gegner) ongegner?.({ ...g });
  }
</script>

<Menu label={t('fm.filter')} title={filterText(filter, i18n.lang === 'en')} bind:open={offen}>
  <form class="fm" onsubmit={senden}>
    <div><b>{t('st.datenbank')}</b> <label><input type="radio" bind:group={f.db} value="lichess" /> {t('st.lichessPartien')}</label> <label><input type="radio" bind:group={f.db} value="masters" /> {t('st.meisterPartien')}</label></div>
    <div><b>{t('st.tempo')}</b>
      {#each TEMPI as x}<label><input type="checkbox" checked={f.speeds.includes(x)} onchange={() => (f.speeds = um(f.speeds, x))} /> {t(`st.tempo.${x}` as never)}</label> {/each}</div>
    <div><b>Elo</b>
      {#each ELOS as x}<label><input type="checkbox" checked={f.ratings.includes(x)} onchange={() => (f.ratings = um(f.ratings, x))} /> {x === 0 ? '<1000' : x}</label> {/each}</div>
    <div><b>{t('st.zeitraum')}</b> {t('st.von')} <input type="month" aria-label={t('st.von')} bind:value={f.von} /> {t('st.bis')} <input type="month" aria-label={t('st.bis')} bind:value={f.bis} /></div>
    {#if gegner}
      <div title={t('fm.gegnerT')}><b>{t('fm.gegner')}</b> <label><input type="radio" bind:group={g.quelle} value="db" /> {t('fm.gegnerDb')}</label> <label><input type="radio" bind:group={g.quelle} value="maia" /> Maia</label>
        <select bind:value={g.elo} disabled={g.quelle !== 'maia'} aria-label={t('mx.elo')}>{#each MAIA_ELOS as x (x)}<option value={x}>{x}</option>{/each}</select></div>
    {/if}
    <div class="zeile"><button class="primary">{t('gm.apply')}</button><button type="button" onclick={() => { offen = false; onstd(); }}>{t('fm.std')}</button></div>
  </form>
</Menu>

<style>
  .fm { display: flex; flex-direction: column; gap: 8px; width: 520px; max-width: calc(100vw - 40px); font-size: 13px; }
  .fm label { white-space: nowrap; margin-right: 8px; }
  .zeile { display: flex; gap: 8px; }
</style>

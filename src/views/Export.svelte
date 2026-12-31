<script lang="ts">
  import LichessLogo from '../lib/LichessLogo.svelte';
  import { fehlerText } from '../lib/netz';
  import { starte } from '../lib/prozesse.svelte';
  // Reiter Export wie seite_export im alten Programm: Repertoire Report (PDF), Berichte, Taktiken (PGN),
  // Lichess-Studie je Repertoire-Datei bzw. alle Repertoires; Ausgabe der Studien-Übertragung darunter.
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import { folder, exportSchreiben } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { loadGames } from '../lib/games';
  import { get } from '../lib/db';
  import { names } from '../lib/gamesRun.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import { ask } from '../lib/dialog.svelte';
  import { log } from '../lib/log.svelte';
  import * as TK from '../lib/tactics';
  import * as ST from '../lib/studies';

  const en = $derived(i18n.lang === 'en');
  let reps = $state.raw<LoadedRep[]>([]);
  let studien = $state<Record<string, ST.StudienEintrag>>({});
  let links = $state<Record<string, string>>({});
  let lcZeit = $state(0);
  let rcZeit = $state(0);
  let tkStand = $state('');
  let laeuft = $state(false);
  let ausgabe = $state('');

  const zeitText = (z: number) => (z ? TK.zeitText(z, en) : '');

  async function laden() {
    const g = await loadGames();
    lcZeit = g.lauf?.zeit ?? 0;
    rcZeit = (await get<number>('rc-zeit')) ?? 0;
    studien = await ST.loadStudien();
    if (folder.status === 'ready') reps = await loadAll();
    const l: Record<string, string> = {};
    for (const k of [...reps.map((r) => r.file.path), ST.STUDIE_ALLE]) l[k] = studien[k]?.id ? 'https://lichess.org/study/' + studien[k].id : '';
    links = l;
  }
  $effect(() => {
    void folder.status;
    void folder.files;
    laden();
  });
  const sortiert = $derived([...reps].sort((a, b) => Number(a.color !== 'white') - Number(b.color !== 'white') || a.name.localeCompare(b.name, 'de')));

  function reportPdf() {
    window.open(location.pathname + '#report', '_blank');
  }

  async function tkExport(alle: boolean) {
    tkStand = '…';
    const d = await TK.loadTactics();
    const s = await TK.loadTkSettings();
    const ich = (await names()).lichess;
    const spiele = TK.pgnExport(d, s, !alle, ich, en, (m) => t(('tk.m.' + m) as never));
    if (!spiele.length) {
      tkStand = t('ex.tkKeine');
      return;
    }
    const p = (n: number) => String(n).padStart(2, '0');
    const dt = new Date();
    const datei = `Repertoire Tactics ${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}.pgn`;
    const wo = await exportSchreiben('Tactics', datei, spiele.join('\n\n') + '\n');
    log(`Taktiken exportiert: ${spiele.length} → ${wo}`);
    tkStand = `${spiele.length} ✓ ${wo}`;
  }

  async function studie(pfad: string, neu: boolean) {
    if (laeuft) return;
    const name = pfad === ST.STUDIE_ALLE ? null : (reps.find((r) => r.file.path === pfad)?.name ?? '');
    const frage = neu
      ? name === null ? t('ex.stNeuAlle') : t('ex.stNeuFrage', { n: name })
      : name === null ? t('ex.stAktAlle') : t('ex.stAktFrage', { n: name });
    if ((await ask(frage)) !== true) return;
    if (!lichess.token) {
      ausgabe = t('ex.stLogin') + '\n';
      return;
    }
    laeuft = true;
    ausgabe = '';
    const pr = starte(t('pr.studie', { n: name ?? t('pr.alle') }));
    const schreib = (z: string) => {
      ausgabe += z + '\n';
      pr.zeile(z);
    };
    try {
      await ST.exportieren(reps, pfad, neu, links[pfad] ?? '', schreib);
      pr.fertig();
    } catch (ex) {
      ausgabe += 'Fehler: ' + (ex instanceof Error ? ex.message : fehlerText(ex)) + '\n';
      pr.fehler(ex);
    }
    laeuft = false;
    await laden();
  }
</script>

<div class="ex">
  <h1>Export</h1>

  <section class="kasten">
    <h3>Repertoire Report (PDF)</h3>
    <p class="klein">{t('ex.pdfT')}</p>
    <div class="zeile">
      <button class="primary" onclick={reportPdf}>{t('ex.pdf')}</button>
      <span class="klein">{t('ex.pdfWie')}</span>
    </div>
  </section>

  <section class="kasten">
    <h3>{t('ex.berichte')}</h3>
    <div class="ex-z">
      <b>{t('ex.lcName')}</b>
      <span class="klein">{t('ex.lcT')} {lcZeit ? t('ex.stand', { d: zeitText(lcZeit) }) : t('ex.keinBericht')}</span>
      {#if lcZeit}<a href="#games">{t('ex.zeigen')}</a>{/if}
    </div>
    <div class="ex-z">
      <b>{t('ex.rcName')}</b>
      <span class="klein">{t('ex.rcT')} {rcZeit ? t('ex.stand', { d: zeitText(rcZeit) }) : t('ex.keinBericht')}</span>
      {#if rcZeit}<a href="#check">{t('ex.zeigen')}</a>{/if}
    </div>
  </section>

  <section class="kasten">
    <h3>{t('ex.tk')}</h3>
    <p class="klein">{t('ex.tkT')} <Help text={t('ex.tkHilfe')} /></p>
    <div class="zeile">
      <button class="primary" onclick={() => tkExport(false)}>{t('ex.tkWie')}</button>
      <button title={t('ex.tkAlleT')} onclick={() => tkExport(true)}>{t('ex.tkAlle')}</button>
      <span class="klein">{tkStand}</span>
    </div>
  </section>

  <section class="kasten">
    <h3>{t('ex.studie')}</h3>
    {#if folder.status !== 'ready'}
      <span class="klein">{t('ex.keineDateien')}</span>
    {:else if !sortiert.length}
      <span class="klein">{t('ex.keineDateien')}</span>
    {:else}
      {#each [...sortiert.map((r) => ({ pfad: r.file.path, name: r.name, farbe: r.color as string })), { pfad: ST.STUDIE_ALLE, name: t('ex.alleReps'), farbe: '' }] as z (z.pfad)}
        <div class="st-z" class:alle={z.pfad === ST.STUDIE_ALLE}>
          <b title={z.pfad === ST.STUDIE_ALLE ? t('ex.alleRepsT') : z.name}>{#if z.farbe}<span class="punkt" class:schwarz={z.farbe === 'black'}></span>{/if}{z.name}</b>
          <span>
            {#if studien[z.pfad]?.id}<a href={'https://lichess.org/study/' + studien[z.pfad].id} target="_blank" rel="noopener"><LichessLogo size={13} /> {t('ex.studieL')}</a> <span class="klein">({studien[z.pfad].stand})</span>{:else}<span class="klein">{t('ex.nochKeine')}</span>{/if}
          </span>
          <button disabled={laeuft} title={z.pfad === ST.STUDIE_ALLE ? t('ex.neuAlleT') : t('ex.neuT')} onclick={() => studie(z.pfad, true)}>{t('ex.neu')}</button>
          <input type="text" placeholder={t('ex.link')} bind:value={links[z.pfad]} />
          <button disabled={laeuft} title={t('ex.aktT')} onclick={() => studie(z.pfad, false)}>{t('ex.akt')}</button>
        </div>
      {/each}
    {/if}
  </section>

  {#if ausgabe}<pre class="log">{ausgabe}</pre>{/if}
</div>

<style>
  .ex { max-width: 900px; display: flex; flex-direction: column; gap: 16px; }
  h1 { font-size: 18px; margin: 0; }
  .kasten { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 16px; }
  .kasten h3 { margin: 2px 0 8px; font-size: 15px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .zeile { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .ex-z { display: flex; gap: 16px; align-items: baseline; flex-wrap: wrap; padding: 4px 0; }
  .ex-z b { min-width: 140px; }
  .ex-z .klein { flex: 1; min-width: 240px; }
  .st-z { display: grid; grid-template-columns: 170px 150px auto 250px auto; gap: 8px; align-items: center; margin-bottom: 4px; }
  .st-z b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @media (max-width: 700px) {
    .st-z { grid-template-columns: minmax(0, 1fr) auto; padding: 8px 0; }
    .st-z > span { justify-self: end; }
    .st-z > button:first-of-type { grid-column: 1 / -1; justify-self: start; }
    .st-z input { min-width: 0; }
  }
  .st-z.alle { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line); }
  .punkt { display: inline-block; width: 9px; height: 9px; border-radius: 50%; border: 1px solid #888; background: #fff; margin-right: 8px; }
  .punkt.schwarz { background: #222; }
  .log { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px; font-size: 12.5px; white-space: pre-wrap; max-height: 300px; overflow: auto; }
</style>

<script lang="ts">
  // Auswertung › Fazit (Leon 23.12.): die Sätze aus „Das nehme ich mit“ labeln, die Labels vergleichen, alles als Tabelle
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import Icon from '../lib/Icon.svelte';
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  import FazitLabels from '../lib/FazitLabels.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import { beiWechsel } from '../lib/ansicht.svelte';
  import * as FZ from '../lib/fazit.svelte';
  import { fazitNachholen } from '../lib/fazitNachholen';
  import * as FS from '../lib/fazitStat';
  import * as LC from '../lib/lc';
  import { ownResult } from '../lib/games';
  import { nachspielen } from '../lib/durcharbeiten';
  import { loadSaved, openSaved, openInAnalysis, START } from '../lib/analysis';
  import { ask, message, promptText } from '../lib/dialog.svelte';

  ensureLoaded().catch(() => {});
  const laden = async () => {
    await fazitNachholen().catch((e) => console.log('Fazitsätze nachholen:', e));
    await FZ.fazitLaden();
  };
  void laden();
  beiWechsel(() => void laden());

  let farbe = $state<'' | 'white' | 'black'>('');
  let tempo = $state('');
  let suche = $state('');
  /** gewähltes Label; 'ohne' = Sätze ohne Label */
  let label = $state('');
  const NACH = ['ergebnis', 'farbe', 'tempo'] as const;
  const gemerkt = localStorage.getItem('fz-nach') as FS.Nach;
  let nach = $state<FS.Nach>(NACH.includes(gemerkt) ? gemerkt : 'ergebnis');
  $effect(() => localStorage.setItem('fz-nach', nach));

  const alle = $derived.by(() => {
    void run.version;
    // Filter aus dem Zahnrad gelten auch hier; Sätze ohne geladene Partie bleiben immer stehen
    void run.lc.konten?.length, run.lc.ratingVon, run.lc.ratingBis;
    return FS.zeilen(FZ.fazit.d.saetze, run.data?.partien ?? {}).filter((z) => !z.g || LC.imZeitraum(z.g, run.lc.von, run.lc.bis));
  });
  const labels = $derived(FZ.labelListe());
  const nachId = $derived(new Map(labels.map((l) => [l.id, l])));
  const tempi = $derived(FS.teile(alle, 'tempo').filter(Boolean));
  $effect(() => {
    if (label && label !== 'ohne' && !nachId.has(label)) label = '';
    if (tempo && !tempi.includes(tempo)) tempo = '';
  });
  /** Grundlage der Diagramme: ohne Suche und ohne gewähltes Label */
  const basis = $derived(alle.filter((z) => (!farbe || z.g?.farbe === farbe) && (!tempo || (z.g && LC.tempoVon(z.g) === tempo))));
  const eroeffnung = (z: FS.FazitZeile) => (z.g?.opening ? LC.eroeffnungName(z.g) : '');
  const liste = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    return basis.filter(
      (z) =>
        (!label || (label === 'ohne' ? !z.satz.labels.some((x) => nachId.has(x)) : z.satz.labels.includes(label))) &&
        (!q || [z.satz.text, z.g?.gegner, eroeffnung(z), ...z.satz.labels.map((x) => nachId.get(x)?.name)].some((x) => x?.toLowerCase().includes(q))),
    );
  });

  const ids = $derived(labels.map((l) => l.id));
  const stat = $derived(FS.labelStat(basis, ids, nach));
  const teile = $derived(FS.teile(basis, nach));
  const max = $derived(Math.max(1, ...stat.map((s) => s.n)));
  const verlauf = $derived(FS.verlauf(basis, ids));
  const vMax = $derived(Math.max(1, ...Object.values(verlauf.werte).flat()));
  const mitSatz = $derived(stat.filter((s) => s.id && s.n));

  // Farben je Abschnitt: fest an den Wert gebunden, nicht an die Reihenfolge
  const TEMPO_FARBE: Record<string, string> = { UltraBullet: '--fz-6', Bullet: '--fz-1', Blitz: '--fz-0', Rapid: '--fz-2', Classical: '--fz-3', Correspondence: '--fz-4' };
  const FARBE: Record<string, string> = { S: 'var(--fz-0)', R: 'var(--fz-neutral)', N: 'var(--fz-1)', white: 'var(--fz-weiss)', black: 'var(--fz-schwarz)' };
  const teilFarbe = (k: string) => FARBE[k] ?? (TEMPO_FARBE[k] ? `var(${TEMPO_FARBE[k]})` : 'var(--line)');
  const teilName = (k: string) => (!k ? t('fz.unbekannt') : k in FARBE ? t(`fz.${k}` as never) : k);
  const labelName = (id: string) => nachId.get(id)?.name ?? t('fz.ohne');
  const pz = (p: number | null) => (p === null ? '–' : Math.round(p) + ' %');
  const waehlen = (id: string) => (label = label === (id || 'ohne') ? '' : id || 'ohne');

  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  const datum = (ms: number) => new Date(ms).toLocaleDateString(sprache, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const monat = (m: string) => new Date(m + '-15').toLocaleDateString(sprache, { month: 'short', year: '2-digit' });

  async function umbenennen(id: string) {
    const n = await promptText(t('fz.umbenennenF', { n: labelName(id) }), labelName(id));
    if (typeof n === 'string' && n.trim()) await FZ.labelUmbenennen(id, n);
  }
  async function loeschen(id: string) {
    const m = Object.values(FZ.fazit.d.saetze).filter((s) => !s.weg && s.labels.includes(id)).length;
    if (!m || (await ask(t('fz.loeschenF', { n: labelName(id), m }), t('fz.loeschen')))) await FZ.labelLoeschen(id);
  }
  async function oeffnen(z: FS.FazitZeile) {
    const a = (await loadSaved()).find((x) => x.id === z.satz.analyse);
    if (a) return openSaved(a);
    if (!z.g) return message(t('fz.fehlt'));
    await openInAnalysis(START, nachspielen(z.g.moves).uci, 0, `${z.g.gegner}, ${datum(z.zeit)}`, z.g.farbe === 'black', {}, z.id);
  }
</script>

<div class="bericht-tab fz">
  {#if !FZ.fazit.geladen}
    <p class="muted">…</p>
  {:else if !Object.values(FZ.fazit.d.saetze).some((s) => !s.weg)}
    <h3>{t('fz.leer')}</h3>
    <p class="muted">{t('fz.leerWie')}</p>
    <a href="#games/tab-list">{t('fz.zuPartien')}</a>
  {:else}
    <div class="filter">
      <span class="seg-ik txt" role="group" aria-label={t('ao.farbe')}>
        {#each ['', 'white', 'black'] as const as f (f)}
          <button class:an={farbe === f} aria-pressed={farbe === f} onclick={() => (farbe = f)}>{f ? t(`fz.${f}`) : t('gm.both')}</button>
        {/each}
      </span>
      {#if tempi.length > 1}
        <select bind:value={tempo} aria-label={t('fz.nachTempo')}>
          <option value="">{t('fz.alleTempi')}</option>
          {#each tempi as x (x)}<option value={x}>{x}</option>{/each}
        </select>
      {/if}
      <Help text={t('fz.hilfe')} />
    </div>

    {#if !labels.length}
      <p class="muted">{t('fz.keineLabels')}</p>
    {:else}
      <GrafikTabelle id="fazit">
        {#snippet kopf()}{t('fz.vergleich')}{/snippet}
        {#snippet grafik()}
          <div class="oben">
            <label>{t('fz.nach')} <select bind:value={nach}>{#each NACH as n (n)}<option value={n}>{t(({ ergebnis: 'fz.nachErgebnis', farbe: 'fz.nachFarbe', tempo: 'fz.nachTempo' } as const)[n])}</option>{/each}</select></label>
            <span class="leg">{#each teile as k (k)}<span><i class="kst" style:background={teilFarbe(k)}></i>{teilName(k)}</span>{/each}</span>
          </div>
          <div class="balken">
            {#each stat as s (s.id)}
              <div class="zeile" class:gewaehlt={label === (s.id || 'ohne')}>
                <button class="wahl" aria-pressed={label === (s.id || 'ohne')} title={t('fz.nurDies', { n: labelName(s.id) }) + '\n' + teile.filter((k) => s.teile[k]).map((k) => `${teilName(k)}: ${s.teile[k]}`).join('\n')} onclick={() => waehlen(s.id)}>
                  <span class="name" class:muted={!s.id}>{#if nachId.get(s.id)}<i class="fz-{nachId.get(s.id)!.farbe}"></i>{/if}<span>{labelName(s.id)}</span></span>
                  <span class="spur">
                    {#each teile.filter((k) => s.teile[k]) as k (k)}<span class="teil" style:background={teilFarbe(k)} style:width="{(100 * s.teile[k]) / max}%"></span>{/each}
                  </span>
                  <span class="wert"><b>{s.n}</b> <span class="muted" title={t('fz.punkteT')}>{pz(s.punkte)}{s.punkte === null ? '' : ' ' + t('fz.punkte')}</span></span>
                </button>
                <span class="werkzeug">
                  {#if s.id}
                    <button class="ik" title={t('fz.umbenennen')} aria-label="{t('fz.umbenennen')}: {labelName(s.id)}" onclick={() => umbenennen(s.id)}><Icon name="edit" size={14} /></button>
                    <button class="ik" title={t('fz.loeschen')} aria-label="{t('fz.loeschen')}: {labelName(s.id)}" onclick={() => loeschen(s.id)}><Icon name="del" size={14} /></button>
                  {/if}
                </span>
              </div>
            {/each}
          </div>
          {#if verlauf.monate.length > 1 && mitSatz.length}
            <h3>{t('fz.verlauf')}</h3>
            <p class="hinweis">{t('fz.verlaufH')}</p>
            <div class="klein-raster">
              {#each mitSatz as s (s.id)}
                <figure>
                  <figcaption><i class="fz-{nachId.get(s.id)!.farbe}"></i>{labelName(s.id)}</figcaption>
                  <div class="saeulen">
                    {#each verlauf.werte[s.id] as v, i (i)}
                      <span class="slot" title="{monat(verlauf.monate[i])}: {v}"><span style:height="{(100 * v) / vMax}%"></span></span>
                    {/each}
                  </div>
                  <div class="achse muted"><span>{monat(verlauf.monate[0])}</span><span>{monat(verlauf.monate.at(-1)!)}</span></div>
                </figure>
              {/each}
            </div>
          {/if}
        {/snippet}
        {#snippet tabelle()}
          <div class="roll">
            <table>
              <thead><tr><th>{t('fz.label')}</th><th>{t('fz.saetze')}</th>{#each teile as k (k)}<th>{teilName(k)}</th>{/each}<th title={t('fz.punkteT')}>{t('fz.punkte')}</th></tr></thead>
              <tbody>
                {#each stat as s (s.id)}<tr><td>{labelName(s.id)}</td><td>{s.n}</td>{#each teile as k (k)}<td>{s.teile[k] ?? 0}</td>{/each}<td>{pz(s.punkte)}</td></tr>{/each}
              </tbody>
            </table>
            {#if verlauf.monate.length > 1 && mitSatz.length}
              <table>
                <thead><tr><th>{t('fz.monat')}</th>{#each mitSatz as s (s.id)}<th>{labelName(s.id)}</th>{/each}</tr></thead>
                <tbody>
                  {#each verlauf.monate.map((m, i) => ({ m, i })).reverse() as { m, i } (m)}<tr><td>{monat(m)}</td>{#each mitSatz as s (s.id)}<td>{verlauf.werte[s.id][i]}</td>{/each}</tr>{/each}
                </tbody>
              </table>
            {/if}
          </div>
        {/snippet}
      </GrafikTabelle>
    {/if}

    <div class="filter listen-kopf">
      <h3>{t('fz.tabelle')}</h3>
      <span class="muted">{t('fz.nVonM', { n: liste.length, m: alle.length })}</span>
      {#if label}<button class="nur" onclick={() => (label = '')}>{label === 'ohne' ? t('fz.ohne') : labelName(label)} ✕</button>{/if}
      <input type="search" bind:value={suche} placeholder={t('fz.suche')} aria-label={t('fz.suche')} />
    </div>
    {#if !liste.length}
      <p class="muted">{t('fz.nichts')}</p>
    {:else}
      <table class="saetze">
        <thead><tr><th>{t('fz.datum')}</th><th>{t('fz.gegner')}</th><th>{t('fz.erg')}</th><th>{t('fz.eroeffnung')}</th><th>{t('fz.satz')}</th><th>{t('fz.labels')}</th></tr></thead>
        <tbody>
          {#each liste as z (z.id)}
            {@const r = z.g ? ownResult(z.g) : ''}
            <tr>
              <td class="d">{datum(z.zeit)}</td>
              <td>{#if z.g}<span title={t(`fz.${z.g.farbe}`)}>{z.g.farbe === 'white' ? '♔' : '♚'}</span> {z.g.gegner}{/if}</td>
              <td>{r ? t(`fz.${r}`) : ''}</td>
              <td class="er">{eroeffnung(z)}</td>
              <td class="satz"><button class="link" title={t('fz.oeffnen')} onclick={() => oeffnen(z)}>{z.satz.text}</button></td>
              <td class="lb"><FazitLabels partie={z.id} /></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
</div>

<style>
  .fz {
    --fz-neutral: #a3a3a0;
    --fz-weiss: #d9d9d4;
    --fz-schwarz: #4a4a48;
    max-width: 1100px;
  }
  :global(:root.dark) .fz {
    --fz-neutral: #7c7c7a;
    --fz-weiss: #e0e0dc;
    --fz-schwarz: #5c5c5a;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 8px;
  }
  .muted {
    color: var(--muted);
  }
  .oben {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin: 4px 0 8px;
    font-size: 0.85rem;
  }
  .leg {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    color: var(--muted);
  }
  .kst {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: -1px;
  }
  .balken {
    max-width: 860px;
    font-size: 0.88rem;
  }
  .zeile {
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: 6px;
  }
  .zeile:hover,
  .zeile.gewaehlt {
    background: var(--accent-soft);
  }
  .wahl {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(90px, 200px) 1fr 130px;
    gap: 16px;
    align-items: center;
    padding: 4px 8px;
    border: 0;
    background: none;
    text-align: left;
    font: inherit;
    color: var(--text);
    white-space: normal;
  }
  .name {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .spur {
    display: flex;
    gap: 2px;
    height: 16px;
  }
  .teil {
    min-width: 2px;
  }
  .teil:last-child {
    border-radius: 0 4px 4px 0;
  }
  .wert {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    font-variant-numeric: tabular-nums;
  }
  .werkzeug {
    display: flex;
    gap: 2px;
    width: 58px;
    opacity: 0;
  }
  .zeile:hover .werkzeug,
  .werkzeug:focus-within {
    opacity: 1;
  }
  @media (hover: none) {
    .werkzeug {
      opacity: 1;
    }
  }
  .ik {
    padding: 4px 8px;
    line-height: 0;
  }
  .klein-raster {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
    gap: 16px 32px;
    max-width: 860px;
  }
  figure {
    margin: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }
  figcaption {
    font-size: 0.82rem;
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 4px;
    overflow-wrap: anywhere;
  }
  .saeulen {
    display: flex;
    height: 56px;
    border-bottom: 1px solid var(--line);
  }
  .slot {
    flex: 1;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }
  .slot:hover {
    background: var(--accent-soft);
  }
  .slot span {
    width: 62%;
    max-width: 22px;
    background: var(--accent);
    border-radius: 3px 3px 0 0;
  }
  .achse {
    display: flex;
    justify-content: space-between;
    font-size: 0.72rem;
    margin-top: 2px;
  }
  .roll {
    overflow-x: auto;
    overflow-y: hidden;
  }
  .listen-kopf {
    margin-top: 32px;
  }
  .listen-kopf h3 {
    margin: 0;
  }
  .listen-kopf input {
    margin-left: auto;
    flex: 0 1 280px;
    min-width: 0;
  }
  .nur {
    font-size: 12.5px;
    padding: 2px 8px;
    border-radius: 12px;
  }
  .saetze {
    width: 100%;
  }
  .saetze th,
  .saetze td {
    text-align: left;
    vertical-align: top;
    padding: 7px 14px 7px 0;
  }
  .saetze .d {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .saetze .er {
    max-width: 180px;
    color: var(--muted);
  }
  .saetze .satz {
    width: 40%;
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    font-size: 0.92rem;
    color: var(--text);
    text-align: left;
    white-space: pre-line;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .link:hover {
    text-decoration: underline;
  }
  @media (max-width: 700px) {
    .wahl {
      grid-template-columns: 1fr 124px;
      gap: 4px 8px;
    }
    .spur {
      grid-row: 2;
      grid-column: 1 / -1;
      height: 12px;
    }
    .listen-kopf input {
      flex: 1 1 100%;
      margin: 0;
    }
    .saetze thead {
      display: none;
    }
    .saetze,
    .saetze tbody {
      display: block;
    }
    .saetze tr {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
    }
    .saetze td {
      padding: 0;
      border: 0;
      color: var(--muted);
      max-width: none;
    }
    .saetze .satz,
    .saetze .lb {
      flex: 1 1 100%;
      width: auto;
    }
    .saetze .er:empty {
      display: none;
    }
  }
</style>

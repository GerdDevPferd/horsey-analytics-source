<script module lang="ts">
  import { FILTER_LEER, type PartieFilter, type Spalte } from './partieDb';
  // bleibt, bis die App neu lädt: Man öffnet oft mehrere Partien aus derselben Auswahl
  const merk = $state<{ f: PartieFilter; offen: boolean; suche: string; sort: Spalte; ab: boolean }>({ f: { ...FILTER_LEER }, offen: false, suche: '', sort: 'zeit', ab: true });
</script>

<script lang="ts">
  // Analyse › Öffnen › Eigene Partien (Leon 28.12.): alle Partien der Auswertung, zum Suchen, Filtern und Öffnen
  import type { Saved } from './analysis';
  import { werte } from './analyseFilter';
  import * as FZ from './fazit.svelte';
  import { ensureLoaded, run } from './gamesRun.svelte';
  import { ownResult, type GameEntry } from './games';
  import { i18n, t } from './i18n.svelte';
  import Icon from './Icon.svelte';
  import { eroeffnungName, EROEFFNUNG_UNBEKANNT, plyCount, tempoVon } from './lc';
  import * as PD from './partieDb';

  let { saved, aktiv, onoeffne }: { saved: Saved[]; aktiv?: string; onoeffne: (g: GameEntry) => void } = $props();

  FZ.fazitLaden();
  let geladen = $state(!!run.data);
  ensureLoaded().finally(() => (geladen = true));

  const f = $derived(merk.f);
  const alle = $derived.by(() => {
    void run.version;
    return Object.values(run.data?.partien ?? {});
  });
  const notizen = $derived(new Set(saved.flatMap((a) => a.partie ?? [])));
  const wahl = $derived({ eroeffnung: werte(alle, (g) => [PD.familie(g)]), tempo: werte(alle, (g) => [tempoVon(g)]).filter(([x]) => x !== '?') });
  const labels = $derived(FZ.labelListe());
  const beide = $derived(new Set(alle.map((g) => g.plattform)).size > 1);
  // Label oder Eröffnung gibt es nicht mehr: Der Filter liefe sonst unsichtbar weiter
  $effect(() => {
    if (!alle.length) return;
    for (const k of ['eroeffnung', 'tempo'] as const) if (f[k] && !wahl[k].some(([x]) => x === f[k])) f[k] = '';
    if (f.label && FZ.fazit.geladen && !labels.some((l) => l.id === f.label)) f.label = '';
  });
  const nFilter = $derived(Object.values(f).filter(Boolean).length);
  const liste = $derived.by(() => {
    const q = merk.suche.trim().toLowerCase();
    const l = alle.filter((g) => {
      const satz = FZ.satzVon(g.id);
      if (!PD.passt(g, f, satz?.labels ?? null, notizen.has(g.id))) return false;
      return !q || [g.gegner, g.opening, satz?.text, datum(g.zeit_ms)].some((x) => x?.toLowerCase().includes(q));
    });
    return PD.sortieren(l, merk.sort, merk.ab);
  });
  const SEITE = 100;
  let zeige = $state(SEITE);
  let rolle = $state<HTMLElement>();
  // Andere Auswahl: wieder von oben. Nicht bei jeder Änderung der Liste, im Hintergrund kommen laufend Werte dazu.
  const auswahl = $derived(JSON.stringify([f, merk.suche, merk.sort, merk.ab]));
  $effect(() => {
    void auswahl;
    zeige = SEITE;
    if (rolle) rolle.scrollTop = 0;
  });
  function mehr(node: HTMLElement) {
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (zeige += SEITE), { rootMargin: '400px 0px' });
    io.observe(node);
    return { destroy: () => io.disconnect() };
  }

  const SPALTEN: [Spalte, () => string, string?][] = [
    ['zeit', () => t('am.date')],
    ['gegner', () => t('ep.gegner')],
    ['elo', () => t('ep.elo'), 'zahl'],
    ['ergebnis', () => t('am.result')],
    ['eroeffnung', () => t('ao.opening')],
    ['tempo', () => t('ep.tempo'), 'breit'],
    ['zuege', () => t('ep.zuege'), 'zahl breit'],
  ];
  function sortiere(s: Spalte) {
    if (merk.sort === s) merk.ab = !merk.ab;
    else {
      merk.sort = s;
      merk.ab = s === 'zeit' || s === 'elo' || s === 'zuege';
    }
  }
  const kurz = (ms: number) => (ms ? new Date(ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
  const datum = (ms: number) => (ms ? new Date(ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  let sucheEl = $state<HTMLInputElement>();
  $effect(() => {
    // am Handy ginge sonst gleich die Tastatur auf
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => sucheEl?.focus(), 60);
  });
</script>

<div class="kopf">
  <input bind:this={sucheEl} class="suche" type="search" bind:value={merk.suche} placeholder={t('ep.suche')} onkeydown={(e) => { if (e.key === 'Enter' && liste.length === 1) onoeffne(liste[0]); }} />
  <span class="muted small">{liste.length} / {alle.length}</span>
  <button class:an={nFilter > 0} aria-expanded={merk.offen} disabled={!alle.length} onclick={() => (merk.offen = !merk.offen)}>{t('ao.filter')}{nFilter ? ` (${nFilter})` : ''} {merk.offen ? '▴' : '▾'}</button>
</div>
{#if merk.offen && alle.length}
  <div class="filter">
    <select bind:value={f.farbe} aria-label={t('ao.farbe')}>
      <option value="">{t('ao.farbe')}: {t('ao.alle')}</option>
      <option value="white">{t('am.weiss')}</option>
      <option value="black">{t('am.schwarz')}</option>
    </select>
    <select bind:value={f.ergebnis} aria-label={t('am.result')}>
      <option value="">{t('am.result')}: {t('ao.alle')}</option>
      <option value="S">{t('fz.S')}</option>
      <option value="R">{t('fz.R')}</option>
      <option value="N">{t('fz.N')}</option>
    </select>
    {#each [['eroeffnung', t('ao.opening')], ['tempo', t('ep.tempo')]] as [k, name] (k)}
      <select bind:value={f[k as 'tempo']} aria-label={name}>
        <option value="">{name}: {t('ao.alle')}</option>
        {#each wahl[k as 'tempo'] as [x, n] (x)}<option value={x}>{x} ({n})</option>{/each}
      </select>
    {/each}
    {#if beide}
      <select bind:value={f.plattform} aria-label={t('ep.plattform')}>
        <option value="">{t('ep.plattform')}: {t('ao.alle')}</option>
        <option value="lichess">Lichess</option>
        <option value="chesscom">Chess.com</option>
      </select>
    {/if}
    {#if labels.length}
      <select bind:value={f.label} aria-label={t('ao.fazitLabel')}>
        <option value="">{t('ao.fazitLabel')}: {t('ao.alle')}</option>
        {#each labels as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
      </select>
    {/if}
    <select bind:value={f.tage} aria-label={t('ao.zeitraum')}>
      <option value={0}>{t('ao.zeitraum')}: {t('ao.alle')}</option>
      {#each [30, 90, 365] as d (d)}<option value={d}>{t('ao.tage', { n: d })}</option>{/each}
    </select>
    <select bind:value={f.nur} aria-label={t('ao.inhalt')}>
      <option value="">{t('ao.inhalt')}: {t('ao.alle')}</option>
      <option value="notiz">{t('ep.mitNotiz')}</option>
      <option value="fazit">{t('ao.mitFazit')}</option>
    </select>
    {#if nFilter}<button onclick={() => (merk.f = { ...FILTER_LEER })}>{t('ao.zuruecksetzen')}</button>{/if}
  </div>
{/if}
{#if !alle.length}
  <p class="muted">{geladen ? t('ep.leer') : '…'}</p>
{:else if !liste.length}
  <p class="muted">{t('ep.nichts')}</p>
{:else}
  <div class="tab-wrap" bind:this={rolle}>
    <table>
      <thead>
        <tr>
          {#each SPALTEN as [s, n, cls] (s)}
            <th class={cls} class:akt={merk.sort === s} aria-sort={merk.sort === s ? (merk.ab ? 'descending' : 'ascending') : 'none'}><button onclick={() => sortiere(s)}>{n()}{#if merk.sort === s}<span class="pfeil">{merk.ab ? '▾' : '▴'}</span>{/if}</button></th>
          {/each}
          <th aria-label={t('ep.mitNotiz')}></th>
        </tr>
      </thead>
      <tbody>
        {#each liste.slice(0, zeige) as g (g.id)}
          {@const satz = FZ.satzVon(g.id)}
          {@const r = ownResult(g)}
          {@const eroeff = eroeffnungName(g)}
          <tr class:akt={g.id === aktiv} onclick={() => onoeffne(g)}>
            <td class="d" title={datum(g.zeit_ms)}>{kurz(g.zeit_ms)}</td>
            <td class="nm"><button class="name"><span class="farbe {g.farbe}" title={g.farbe === 'white' ? t('ep.duWeiss') : t('ep.duSchwarz')}></span>{g.gegner}</button></td>
            <td class="zahl">{g.gegnerElo ?? ''}</td>
            <td class="erg">{r ? t(`fz.${r}`) : ''}</td>
            <td class="er" title={eroeff}>{eroeff === EROEFFNUNG_UNBEKANNT ? '' : eroeff}</td>
            <td class="breit">{tempoVon(g) === '?' ? '' : tempoVon(g)}</td>
            <td class="zahl breit">{Math.ceil(plyCount(g) / 2)}</td>
            <td class="zeichen">
              {#if notizen.has(g.id)}<span title={t('ep.notizT')}><Icon name="edit" size={14} /></span>{/if}
              {#if satz}<span title={satz.text}><Icon name="message" size={14} /></span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if liste.length > zeige}<div use:mehr class="muted small">…</div>{/if}
  </div>
{/if}

<style>
  .kopf,
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .kopf .an {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .filter select {
    max-width: 220px;
    min-width: 0;
  }
  .suche {
    flex: 1;
    min-width: 0;
    max-width: 320px;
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
    padding: 0;
    border-bottom: 1px solid var(--line);
    position: sticky;
    top: 0;
    background: var(--panel);
  }
  th button {
    padding: 4px 8px;
    border: none;
    background: none;
    font: inherit;
    font-weight: 600;
    white-space: nowrap;
    color: inherit;
  }
  th.akt {
    color: var(--accent);
  }
  .pfeil {
    margin-left: 4px;
    font-size: 11px;
  }
  td {
    padding: 4px 8px;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 260px;
  }
  tbody tr {
    cursor: pointer;
  }
  tbody tr:hover,
  tr.akt {
    background: var(--accent-soft);
  }
  .name {
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    font-weight: 500;
    color: inherit;
  }
  .d,
  .zahl {
    font-variant-numeric: tabular-nums;
  }
  .zahl {
    text-align: right;
  }
  .zeichen {
    color: var(--muted);
  }
  .farbe {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 8px;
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
  .small {
    font-size: 12px;
  }
  @media (max-width: 700px) {
    .breit {
      display: none;
    }
    td {
      padding: 8px 4px;
      max-width: 34vw;
    }
    th button {
      padding: 4px;
    }
  }
</style>

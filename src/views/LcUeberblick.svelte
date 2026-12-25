<script lang="ts">
  // Auswertung › Überblick (Leon 25.12.): die vielsagendsten Aussagen aus allen Auswertungen und was sich mit der Zeit
  // verbessert oder verschlechtert. Welche Aussagen gelten, entscheidet kernpunkte.ts; jede führt zur passenden Ansicht.
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import { url } from '../lib/adressen';
  import * as KP from '../lib/kernpunkte';
  import * as LC from '../lib/lc';

  let { erlaubt }: { erlaubt: string[] } = $props();

  ensureLoaded().catch(() => {});
  const partien = $derived.by(() => {
    void run.version;
    void run.lc.konten?.length, run.lc.ratingVon, run.lc.ratingBis;
    return Object.values(run.data?.partien ?? {}).filter((g) => LC.imZeitraum(g, run.lc.von, run.lc.bis));
  });
  const e = $derived(KP.kernpunkte(partien));
  const reihe = (x: KP.Aussage) => LC.TEMPO_REIHE[x.tempo] ?? 9;
  // erst das Sichere, dann nach Tempo mit den meisten Partien
  const ordnen = (l: KP.Aussage[]) => [...l].sort((a, b) => +!!b.sicher - +!!a.sicher || (e.partien[b.tempo] ?? 0) - (e.partien[a.tempo] ?? 0) || reihe(a) - reihe(b) || a.p - b.p);
  const trends = $derived(ordnen(e.aussagen.filter((x) => x.art === 'trend')));
  const stand = $derived(ordnen(e.aussagen.filter((x) => x.art === 'stand')));
  const gezeigt = $derived(new Set(e.aussagen));
  const offen = $derived(e.geprueft.filter((x) => !gezeigt.has(x)).sort((a, b) => a.p - b.p));
  const trendGeprueft = $derived(e.geprueft.some((x) => x.art === 'trend'));

  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  const datum = (ms: number) => new Date(ms).toLocaleDateString(sprache, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const zahl = (v: number, stellen = 0) => {
    const s = Math.abs(v).toLocaleString(sprache, { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
    return (/[1-9]/.test(s) && v < 0 ? '−' : '') + s;
  };
  const mitVz = (v: number) => (Math.round(v) > 0 ? '+' : '') + zahl(v);
  const dauer = (prozent: number, basis: number) => {
    const s = Math.round((prozent * basis) / 100);
    const b = Math.abs(s);
    return (s > 0 ? '+' : s < 0 ? '−' : '') + (b < 60 ? `${b} s` : `${Math.floor(b / 60)}:${String(b % 60).padStart(2, '0')} min`);
  };
  const eroeffnung = (x: KP.Aussage) => `${x.name!.replace(/ \(übrige\)$/, ' ' + t('gm.rest'))} (${t(x.farbe === 'white' ? 'ed.white' : 'ed.black')})`;
  const konto = (k: string) => k.replace(/^li:/, 'Lichess ').replace(/^cc:/, 'Chess.com ').trim();

  function satz(x: KP.Aussage): string {
    if (x.kennzahl === 'farbe') return t(x.farbe === 'white' ? 'ub.farbeW' : 'ub.farbeS');
    const k = `ub.${x.art === 'trend' ? 't' : ''}${x.kennzahl}${x.diff > 0 ? '+' : '-'}`;
    return t(k as never, { z: KP.UHR_ZUG, o: x.kennzahl === 'eroeffnung' ? eroeffnung(x) : '', p: x.kennzahl === 'phase' ? t(`fk.${x.name}` as never) : '' });
  }
  /** ohne Behauptung, für alles, was Zufall sein kann */
  const thema = (x: KP.Aussage) =>
    x.kennzahl === 'eroeffnung' ? eroeffnung(x) : x.kennzahl === 'phase' ? t(`fk.${x.name}` as never) : t(`ub.th${x.kennzahl}${x.kennzahl === 'farbe' ? (x.farbe === 'white' ? 'W' : 'S') : ''}` as never, { z: KP.UHR_ZUG });
  function werte(x: KP.Aussage): string {
    if (x.art === 'trend') {
      if (x.kennzahl === 'uhr') return t('ub.tuhrD', { z: KP.UHR_ZUG, a: dauer(x.a, x.basis!), b: dauer(x.b, x.basis!) });
      const plus = x.kennzahl === 'nachEroeffnung' ? 50 : 0;
      return t(`ub.t${x.kennzahl}D` as never, { a: zahl(x.a + plus), b: zahl(x.b + plus), k: konto(x.name ?? '') });
    }
    if (x.kennzahl === 'uhr') return t('ub.uhrD', { a: dauer(x.a, x.basis!), b: zahl(x.basis! / 60, x.basis! % 60 ? 1 : 0) });
    if (x.kennzahl === 'aufZeit') return t('ub.aufZeitD', { a: zahl(x.a), b: zahl(x.b) });
    if (x.kennzahl === 'phase') return t('ub.phaseD', { a: zahl(x.a, 1), b: zahl(x.b, 1) });
    return t('ub.erwD', { a: t('ub.punkte', { x: mitVz(x.a) }), b: mitVz(x.b) });
  }
  const umfang = (x: KP.Aussage) => (x.art === 'trend' ? t('ub.seit', { d: datum(x.seit!), n: x.nA }) : t('ub.partien', { n: x.nA }));
  const urteil = (x: KP.Aussage) => t(!x.gut ? 'ub.neutral' : x.art === 'trend' ? (x.gut > 0 ? 'ub.besser' : 'ub.schlechter') : x.gut > 0 ? 'ub.staerke' : 'ub.schwaeche');
  const zeichen = (x: KP.Aussage) => (x.art === 'trend' ? (x.diff > 0 ? '↗' : '↘') : x.gut > 0 ? '+' : x.gut < 0 ? '−' : '•');

  function ziel(x: KP.Aussage): string {
    const stell = (name: string) => `#games/tab-stell/openings-${x.farbe === 'white' ? 'w' : 's'}-${encodeURIComponent(name)}`;
    const z = {
      leistung: '#start',
      uhr: '#games/tab-zeit',
      aufZeit: '#games/tab-zeit',
      treue: '#games/tab-partien/deviations',
      abweichenPunkte: '#games/tab-partien/deviations',
      nachEroeffnung: erlaubt.includes('bew') ? '#games/tab-bew' : '#games/tab-partien',
      farbe: stell(''),
      eroeffnung: stell(x.name ?? ''),
      phase: '#games/tab-fehler',
    }[x.kennzahl];
    return url(z);
  }
  /** Die Zielansicht gleich auf dieses Tempo bzw. diese Phase stellen */
  function vorbereiten(x: KP.Aussage) {
    try {
      if (x.kennzahl === 'uhr' || x.kennzahl === 'aufZeit') localStorage.setItem('zeit-tempo', x.tempo);
      if (x.kennzahl === 'phase') localStorage.setItem('fk-filter', JSON.stringify({ ...JSON.parse(localStorage.getItem('fk-filter') ?? '{}'), seite: 'eigen', phase: x.name }));
    } catch { /* dann ohne Voreinstellung */ }
  }

  // kleine Kurve: gleich viele Partien je Punkt, „zuletzt“ hervorgehoben
  const B = 150, H = 44, R = 5;
  function kurve(v: KP.Punkt[]) {
    const [min, max] = [Math.min(...v.map((p) => p.wert)), Math.max(...v.map((p) => p.wert))];
    const [von, bis] = [v[0].zeit, v.at(-1)!.zeit];
    return v.map((p) => ({ ...p, x: R + ((B - 2 * R) * (p.zeit - von)) / Math.max(1, bis - von), y: H - R - ((H - 2 * R) * (p.wert - min)) / (max - min || 1) }));
  }
  const pfad = (l: { x: number; y: number }[]) => l.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
</script>

{#snippet zeile(x: KP.Aussage)}
  <li>
    <a href={ziel(x)} onclick={() => vorbereiten(x)} data-id={x.id}>
      <span class="zeichen" class:plus={x.gut > 0} class:minus={x.gut < 0} title={urteil(x)} role="img" aria-label={urteil(x)}>{zeichen(x)}</span>
      <span class="text">
        <span class="satz"><b>{x.tempo}: {satz(x)}</b>{#if !x.sicher}&nbsp;<span class="wohl" title={t('ub.wahrschT')}>{t('ub.wahrsch')}</span>{/if}</span>
        <span class="werte">{werte(x)}</span>
        <span class="umfang">{umfang(x)}</span>
      </span>
      {#if x.verlauf && x.verlauf.length > 2}
        {@const l = kurve(x.verlauf)}
        {@const i = l.findIndex((p) => p.neu)}
        <svg width={B} height={H} role="img" aria-label={t('ub.diagramm', { a: datum(l[0].zeit), b: datum(l.at(-1)!.zeit) })}>
          <polyline points={pfad(l.slice(0, i + 1))} class="alt" />
          <polyline points={pfad(l.slice(i))} class="neu" />
          {#each l.slice(i) as p (p.zeit)}<circle cx={p.x} cy={p.y} r="3" />{/each}
        </svg>
      {/if}
    </a>
  </li>
{/snippet}

<div class="bericht-tab ub">
  {#if !run.data}
    <p class="muted">…</p>
  {:else if !e.geprueft.length}
    <h3>{t('ub.wenig')}</h3>
    <p class="muted">{t('ub.wenigWie', { n: 2 * KP.MIN_GRUPPE })}</p>
  {:else}
    <h3>{t('ub.neu')} <Help text={t('ub.hilfe')} /></h3>
    {#if trends.length}
      <ul class="liste">{#each trends as x (x.id)}{@render zeile(x)}{/each}</ul>
    {:else}
      <p class="muted">{trendGeprueft ? t('ub.nichtsNeu') : t('ub.wenigNeu', { n: 2 * KP.ZULETZT_PARTIEN })}</p>
    {/if}
    <h3>{t('ub.auffaellig')}</h3>
    {#if stand.length}
      <ul class="liste">{#each stand as x (x.id)}{@render zeile(x)}{/each}</ul>
    {:else}
      <p class="muted">{t('ub.nichtsAuf')}</p>
    {/if}
    {#if offen.length}
      <details>
        <summary>{t('ub.offen', { n: offen.length })}</summary>
        <p class="hinweis">{t('ub.offenH')}</p>
        <ul class="rest">
          {#each offen as x (x.id)}
            <li><a href={ziel(x)} onclick={() => vorbereiten(x)}>{thema(x)}</a> <span class="muted">{x.tempo} · {werte(x)} · {umfang(x)}</span></li>
          {/each}
        </ul>
      </details>
    {/if}
    <p class="hinweis fuss">{t('ub.unter', { n: e.geprueft.length, m: zahl(Object.values(e.partien).reduce((a, b) => a + b, 0)) })}</p>
  {/if}
</div>

<style>
  .ub {
    max-width: 860px;
  }
  .muted {
    color: var(--muted);
  }
  .liste,
  .rest {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .liste a {
    display: grid;
    grid-template-columns: 24px minmax(0, 1fr) auto;
    gap: 4px 8px;
    align-items: center;
    padding: 12px 8px;
    border-bottom: 1px solid var(--line);
    color: var(--text);
    text-decoration: none;
  }
  .liste a:hover {
    background: var(--accent-soft);
  }
  .zeichen {
    align-self: start;
    font-weight: 700;
    line-height: 1.4;
    text-align: center;
    color: var(--muted);
  }
  .zeichen.plus {
    color: #00897b;
  }
  .zeichen.minus {
    color: #e65100;
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    line-height: 1.4;
  }
  .satz b {
    font-weight: 600;
  }
  .wohl,
  .umfang {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .werte {
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
  }
  polyline {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .alt {
    stroke: #8a8a86;
  }
  .neu {
    stroke: var(--accent);
  }
  circle {
    fill: var(--accent);
  }
  details {
    margin-top: 32px;
  }
  summary {
    cursor: pointer;
  }
  .rest li {
    padding: 4px 0;
    font-size: 0.85rem;
  }
  .fuss {
    margin-top: 16px;
  }
  @media (max-width: 700px) {
    .liste svg {
      grid-column: 2 / -1;
    }
  }
</style>

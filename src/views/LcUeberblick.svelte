<script lang="ts">
  // Auswertung › Überblick (Leon 25.12.): die vielsagendsten Aussagen aus allen Auswertungen und wann sie auffielen: neu,
  // nicht mehr oder durchgehend. Was gilt, entscheidet kernpunkte.ts; jede Zeile führt zur passenden Ansicht.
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
  const lage = (l: KP.Lage) => ordnen(e.aussagen.filter((x) => x.lage === l));
  const neu = $derived(lage('neu'));
  const vorbei = $derived(lage('vorbei'));
  const durchgehend = $derived(lage('durchgehend'));
  const gezeigt = $derived(new Set(e.aussagen));
  const offen = $derived(e.geprueft.filter((x) => !gezeigt.has(x)).sort((a, b) => a.p - b.p));

  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  const monat = (ms: number) => new Date(ms).toLocaleDateString(sprache, { month: 'short', year: 'numeric' });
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

  function satz(x: KP.Aussage): string {
    const plus = x.zeigt.diff > 0;
    if (x.kennzahl === 'farbe') return t(plus ? 'ub.farbeS' : 'ub.farbeW');
    return t(`ub.${x.kennzahl}${plus ? '+' : '-'}` as never, { z: KP.UHR_ZUG, o: x.kennzahl === 'eroeffnung' ? eroeffnung(x) : '', p: x.kennzahl === 'phase' ? t(`fk.${x.name}` as never) : '' });
  }
  /** ohne Behauptung, für alles, was Zufall sein kann */
  const thema = (x: KP.Aussage) => (x.kennzahl === 'eroeffnung' ? eroeffnung(x) : x.kennzahl === 'phase' ? t(`fk.${x.name}` as never) : t(`ub.th${x.kennzahl}` as never, { z: KP.UHR_ZUG }));
  function werte(x: KP.Aussage, s: KP.Abschnitt): string {
    if (x.kennzahl === 'uhr') return t('ub.uhrD', { a: dauer(s.a, x.basis!), b: zahl(x.basis! / 60, x.basis! % 60 ? 1 : 0) });
    if (x.kennzahl === 'nachEroeffnung') return t('ub.nachEroeffnungD', { z: LC.BEWERTUNG_NACH_ZUG, a: zahl(50 + s.a) });
    if (x.kennzahl === 'phase') return t('ub.phaseD', { a: zahl(s.a, 1), b: zahl(s.b, 1) });
    if (x.kennzahl === 'aufZeit' || x.kennzahl === 'treue') return t(`ub.${x.kennzahl}D`, { a: zahl(s.a), b: zahl(s.b) });
    if (x.kennzahl === 'farbe') return t('ub.farbeD', { a: mitVz(s.a), b: mitVz(s.b) });
    return t('ub.erwD', { a: t('ub.punkte', { x: mitVz(s.a) }), b: mitVz(s.b) });
  }
  const zeitraum = (x: KP.Aussage, i: number) => {
    const s = x.abschnitte[i];
    const [a, b] = [monat(s.von), monat(s.bis)];
    return i === x.abschnitte.length - 1 ? t('ub.seitM', { a }) : a === b ? a : t('ub.vonBis', { a, b });
  };
  const urteil = (x: KP.Aussage) => t(!x.gut ? 'ub.neutral' : x.lage === 'vorbei' ? (x.gut > 0 ? 'ub.schwaecheWeg' : 'ub.staerkeWeg') : x.gut > 0 ? 'ub.staerke' : 'ub.schwaeche');
  const zeichen = (x: KP.Aussage) => (x.lage === 'vorbei' && x.gut >= 0 ? '✓' : x.gut > 0 ? '+' : x.gut < 0 ? '−' : '•');

  function ziel(x: KP.Aussage): string {
    const stell = (name: string) => `#games/tab-stell/openings-${x.farbe === 'black' ? 's' : 'w'}-${encodeURIComponent(name)}`;
    const z = {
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

  // kleine Kurve: ähnlich viele Partien je Punkt; farbig, wo es auffiel; 0 = unauffällig
  const B = 150, H = 44, R = 5;
  function kurve(v: KP.Punkt[]) {
    const [min, max] = [Math.min(0, ...v.map((p) => p.wert)), Math.max(0, ...v.map((p) => p.wert))];
    const [von, bis] = [v[0].zeit, v.at(-1)!.zeit];
    const y = (w: number) => H - R - ((H - 2 * R) * (w - min)) / (max - min || 1);
    const punkte = v.map((p) => ({ ...p, x: R + ((B - 2 * R) * (p.zeit - von)) / Math.max(1, bis - von), y: y(p.wert) }));
    // je Zustand ein Zug; der Übergang gehört zum neuen
    const zuege: { auf: boolean; l: typeof punkte }[] = [];
    punkte.forEach((p, i) => {
      if (!i || p.zustand !== punkte[i - 1].zustand) zuege.push({ auf: !!p.zustand, l: i ? [punkte[i - 1], p] : [p] });
      else zuege.at(-1)!.l.push(p);
    });
    return { punkte, zuege, null: y(0) };
  }
  const pfad = (l: { x: number; y: number }[]) => l.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
</script>

{#snippet zeile(x: KP.Aussage)}
  <li>
    <a href={ziel(x)} onclick={() => vorbereiten(x)} data-id={x.id}>
      <span class="zeichen" class:plus={x.gut > 0} class:minus={x.gut < 0} title={urteil(x)} role="img" aria-label={urteil(x)}>{zeichen(x)}</span>
      <span class="text">
        <span class="satz"><b>{x.tempo}: {satz(x)}</b>{#if !x.sicher}&nbsp;<span class="wohl" title={t('ub.wahrschT')}>{t('ub.wahrsch')}</span>{/if}</span>
        {#if x.lage === 'durchgehend'}
          <span class="werte">{werte(x, x.gesamt)}</span>
          <span class="umfang">{t('ub.partien', { n: x.gesamt.n })}</span>
        {:else}
          {#each x.abschnitte as s, i (s.von)}
            <span class="werte" class:leise={!s.zustand}><b>{zeitraum(x, i)}</b>: {werte(x, s)} <span class="umfang">{s.zustand ? '' : t('ub.unauf') + ' · '}<span class="nw">{t('ub.partien', { n: s.n })}</span></span></span>
          {/each}
        {/if}
      </span>
      {#if x.verlauf.length > 2}
        {@const k = kurve(x.verlauf)}
        <svg width={B} height={H} role="img" aria-label={t('ub.diagramm', { a: monat(k.punkte[0].zeit), b: monat(k.punkte.at(-1)!.zeit) })}>
          <line x1={R} x2={B - R} y1={k.null} y2={k.null} />
          {#each k.zuege as z, i (i)}<polyline points={pfad(z.l)} class:auf={z.auf} />{/each}
          <circle cx={k.punkte.at(-1)!.x} cy={k.punkte.at(-1)!.y} r="3" class:auf={!!k.punkte.at(-1)!.zustand} />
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
    {#if neu.length}
      <h3>{t('ub.neu')} <Help text={t('ub.hilfe')} /></h3>
      <ul class="liste">{#each neu as x (x.id)}{@render zeile(x)}{/each}</ul>
    {/if}
    {#if vorbei.length}
      <h3>{t('ub.vorbei')} {#if !neu.length}<Help text={t('ub.hilfe')} />{/if}</h3>
      <ul class="liste">{#each vorbei as x (x.id)}{@render zeile(x)}{/each}</ul>
    {/if}
    <h3>{t('ub.durchgehend')} {#if !neu.length && !vorbei.length}<Help text={t('ub.hilfe')} />{/if}</h3>
    {#if durchgehend.length}
      <ul class="liste">{#each durchgehend as x (x.id)}{@render zeile(x)}{/each}</ul>
    {:else}
      <p class="muted">{t('ub.nichtsAuf')}</p>
    {/if}
    {#if !neu.length && !vorbei.length}<p class="muted">{t('ub.keinWechsel')}</p>{/if}
    {#if offen.length}
      <details>
        <summary>{t('ub.offen', { n: offen.length })}</summary>
        <p class="hinweis">{t('ub.offenH')}</p>
        <ul class="rest">
          {#each offen as x (x.id)}
            <li><a href={ziel(x)} onclick={() => vorbereiten(x)}>{thema(x)}</a> <span class="muted">{x.tempo} · {werte(x, x.gesamt)} · {t('ub.partien', { n: x.gesamt.n })}</span></li>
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
  .nw { white-space: nowrap; }
  .umfang {
    font-size: 0.8rem;
    color: var(--muted);
  }
  .leise {
    color: var(--muted);
  }
  .werte b {
    font-weight: 600;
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
  polyline,
  circle {
    stroke: #8a8a86;
  }
  circle {
    fill: #8a8a86;
    stroke: none;
  }
  polyline.auf {
    stroke: var(--accent);
  }
  circle.auf {
    fill: var(--accent);
  }
  line {
    stroke: var(--muted);
    stroke-dasharray: 3 3;
    opacity: 0.5;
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

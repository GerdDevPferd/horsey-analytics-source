<script lang="ts">
  // Auswertung › Phasen (Leon 25.12.): in welcher Spielphase wie oft Fehler passieren und wie die Gewinnchance im
  // Schnitt verläuft. Rechnung und Ausgleich der Auswahl (mehr Niederlagen analysiert) in phasen.ts.
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  import { run, ensureLoaded, berichtPartien } from '../lib/gamesRun.svelte';
  import PartienStand from '../lib/PartienStand.svelte';
  import NachrechnenStand from '../lib/NachrechnenStand.svelte';
  import * as PH from '../lib/phasen';
  import type { Stufe } from '../lib/fehlerKarte';
  import type { Phase } from '../lib/phase';
  import * as LC from '../lib/lc';
  import { ownResult, type Color } from '../lib/games';
  import { url } from '../lib/adressen';

  ensureLoaded().catch(() => {});
  const auswahl = $derived(berichtPartien());
  const gefiltert = $derived(auswahl.filter(ownResult));
  // einmal rechnen; Tempo, Farbe und Fehlerstärke filtern danach nur noch
  const alleWerte = $derived(PH.auswerten(gefiltert));

  const LS = (k: string) => {
    try {
      return localStorage.getItem('ph-' + k) ?? '';
    } catch {
      return '';
    }
  };
  let tempoWahl = $state(LS('tempo'));
  let farbe = $state<'' | Color>(LS('farbe') as '');
  let stufe = $state<Stufe>((LS('stufe') as Stufe) || 'fehler');
  let einheit = $state<'100' | 'partie'>(LS('einheit') === 'partie' ? 'partie' : '100');
  $effect(() => {
    for (const [k, v] of Object.entries({ tempo: tempoWahl, farbe, stufe, einheit })) localStorage.setItem('ph-' + k, v);
  });
  const tempi = $derived.by(() => {
    const n = new Map<string, number>();
    for (const w of alleWerte) n.set(w.tempo, (n.get(w.tempo) ?? 0) + 1);
    return [...n].sort((a, b) => (LC.TEMPO_REIHE[a[0]] ?? 9) - (LC.TEMPO_REIHE[b[0]] ?? 9));
  });
  const tempo = $derived(tempi.length > 1 && tempi.some(([k]) => k === tempoWahl) ? tempoWahl : '');

  const alle = $derived(gefiltert.filter((g) => (!tempo || LC.tempoVon(g) === tempo) && (!farbe || g.farbe === farbe)));
  const werte = $derived(alleWerte.filter((w) => (!tempo || w.tempo === tempo) && (!farbe || w.g.farbe === farbe)));
  const gew = $derived(PH.gewichte(werte, alle));
  const zeilen = $derived(PH.phasenFehler(werte, gew, stufe));
  const verlauf = $derived(PH.chancenVerlauf(werte, gew));

  // Auswahl gegen alle Partien
  const anteilBew = $derived(PH.anteile(werte.map((w) => w.erg)));
  const anteilAlle = $derived(PH.anteile(alle.map(ownResult)));
  const fehltErg = $derived(PH.ERGEBNISSE.some((e) => anteilAlle[e] > 0 && !anteilBew[e]));
  const mehrN = $derived(anteilBew.N - anteilAlle.N);

  const schlimmste = $derived([...zeilen].sort((a, b) => b.anteil - a.anteil)[0]);
  const LEIT: Record<Phase, 'ph.leitEroeffnung' | 'ph.leitMittelspiel' | 'ph.leitEndspiel'> = { eroeffnung: 'ph.leitEroeffnung', mittelspiel: 'ph.leitMittelspiel', endspiel: 'ph.leitEndspiel' };
  const jePartie = $derived(zeilen.reduce((a, z) => a + z.ichPartie, 0));
  const ich = (z: PH.PhasenZeile) => (einheit === '100' ? z.ich : z.ichPartie);
  const er = (z: PH.PhasenZeile) => (einheit === '100' ? z.er : z.erPartie);
  const max = $derived(Math.max(0.01, ...zeilen.flatMap((z) => [ich(z), er(z)])));

  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  const zahl = (v: number, d = 1) => v.toLocaleString(sprache, { minimumFractionDigits: d, maximumFractionDigits: d });
  const pz = (v: number | null) => (v === null ? '–' : `${Math.round(v)} %`);
  const vz = (v: number) => (Math.round(v * 10) === 0 ? '0' : (v > 0 ? '+' : '−') + zahl(Math.abs(v)));

  /** Die Fehlerkarte gleich auf diese Phase und Fehlerstärke stellen */
  function karteVorbereiten(phase: Phase) {
    try {
      localStorage.setItem('fk-filter', JSON.stringify({ ...JSON.parse(localStorage.getItem('fk-filter') ?? '{}'), seite: 'eigen', phase, stufe, farbe }));
    } catch { /* dann ohne Voreinstellung */ }
  }

  // Liniengrafik in echter Breite, damit die Schrift auch auf dem Handy lesbar bleibt
  let breite = $state(700);
  const H = 270, L = 40, R = 86, O = 20, U = 34;
  const letzter = $derived(verlauf.at(-1)?.zug ?? 1);
  const x = (zug: number) => L + ((breite - L - R) * zug) / Math.max(1, letzter);
  const y = (v: number) => O + (H - O - U) * (1 - v / 100);
  type Linie = 'alle' | PH.Ergebnis;
  const pfad = (k: Linie) => verlauf.flatMap((p) => (p[k] === null ? [] : [`${x(p.zug).toFixed(1)},${y(p[k]).toFixed(1)}`])).join(' ');
  /** eine Linie aus einer Handvoll Partien wäre nur Gezappel */
  const LINIEN = $derived(PH.ERGEBNISSE.filter((e) => werte.filter((w) => w.erg === e).length >= PH.MIN_ZELLE));
  /** Beschriftung am rechten Rand, mit Abstand, wo Linien nah beieinander enden */
  const schilder = $derived.by(() => {
    const p = verlauf.at(-1);
    if (!p) return [];
    const l = (['alle', ...LINIEN] as Linie[]).flatMap((k) => (p[k] === null ? [] : [{ k, y: y(p[k]) }])).sort((a, b) => a.y - b.y);
    // der Schnitt bleibt an seiner Linie, Nachbarn weichen aus
    const m = l.findIndex((s) => s.k === 'alle');
    for (let i = m - 1; i >= 0; i--) l[i].y = Math.min(l[i].y, l[i + 1].y - 16);
    for (let i = m + 1; i < l.length; i++) l[i].y = Math.max(l[i].y, l[i - 1].y + 16);
    return l;
  });
  const marken = $derived(zeilen.filter((z) => z.phase !== 'eroeffnung' && z.abZug <= letzter));
  let hover = $state<number | null>(null);
  function zeigen(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    hover = Math.max(0, Math.min(verlauf.length - 1, Math.round(((e.clientX - r.left - L) / (breite - L - R)) * letzter)));
  }
  const lesen = $derived(verlauf[hover ?? Math.min(20, verlauf.length - 1)]);
</script>

<div class="bericht-tab ph">
  {#if !run.data}
    <p class="muted">…</p>
  {:else if !alleWerte.length}
    <h3>{t('ph.leer')}</h3>
    <p class="muted">{t('ph.leerWie')}</p>
    <PartienStand n={werte.length} gesamt={auswahl.length} fehlt={[['ps.bewertung', alle.length - werte.length], ['ps.wahl', gefiltert.length - alle.length], ['ps.ergebnis', auswahl.length - gefiltert.length]]} />
    <NachrechnenStand />
  {:else}
    {#if schlimmste && jePartie > 0}
      <div class="leit"><b>{pz(schlimmste.anteil)}</b><span>{t(LEIT[schlimmste.phase])}</span></div>
    {:else}
      <div class="leit"><b>0</b><span>{t('ph.keineFehler')}</span></div>
    {/if}
    <div class="neben">
      <span><b>{zahl(jePartie)}</b> {t('ph.jePartieN')}</span>
      <span><b>{werte.length}</b> {t('gz.partien')}</span>
    </div>
    <PartienStand n={werte.length} gesamt={auswahl.length} fehlt={[['ps.bewertung', alle.length - werte.length], ['ps.wahl', gefiltert.length - alle.length], ['ps.ergebnis', auswahl.length - gefiltert.length]]} />
    <NachrechnenStand />
    <div class="filter">
      {#if tempi.length > 1}
        <span class="seg-ik txt" role="group" aria-label={t('zn.tempo')}>
          <button class:an={!tempo} aria-pressed={!tempo} onclick={() => (tempoWahl = '')}>{t('ph.alle')}</button>
          {#each tempi as [k, n] (k)}<button class:an={tempo === k} aria-pressed={tempo === k} title={`${n} ${t('gz.partien')}`} onclick={() => (tempoWahl = k)}>{k}</button>{/each}
        </span>
      {/if}
      <span class="seg-ik txt" role="group" aria-label={t('gm.color')}>
        <button class:an={!farbe} aria-pressed={!farbe} onclick={() => (farbe = '')}>{t('gm.both')}</button>
        <button class:an={farbe === 'white'} aria-pressed={farbe === 'white'} title={t('ed.white')} aria-label={t('ed.white')} onclick={() => (farbe = 'white')}>♔</button>
        <button class:an={farbe === 'black'} aria-pressed={farbe === 'black'} title={t('ed.black')} aria-label={t('ed.black')} onclick={() => (farbe = 'black')}>♚</button>
      </span>
      <Help text={t('ph.hilfe')} />
    </div>
    {#if fehltErg}
      <p class="hinweis auswahl">{t('ph.fehltErg')}</p>
    {:else if Math.abs(mehrN) >= 1.5}
      <p class="hinweis auswahl">{t(mehrN > 0 ? 'ph.mehrN' : 'ph.wenigerN', { a: pz(anteilBew.N), b: pz(anteilAlle.N) })}</p>
    {/if}
    {#if werte.length < 30}<p class="hinweis">{t('ph.wenig', { n: werte.length })}</p>{/if}

    {#if werte.length}
      <GrafikTabelle id="phasen-fehler">
        {#snippet kopf()}{t('ph.fehler')}{/snippet}
        {#snippet grafik()}
          <div class="filter wahl">
            <span class="seg-ik txt" role="group" aria-label={t('fk.stufe')}>
              {#each ['ungenau', 'fehler', 'blunder'] as const as s (s)}<button class:an={stufe === s} aria-pressed={stufe === s} onclick={() => (stufe = s)}>{t(`fk.${s}`)}</button>{/each}
            </span>
            <span class="seg-ik txt" role="group" aria-label={t('ph.fehler')}>
              <button class:an={einheit === '100'} aria-pressed={einheit === '100'} onclick={() => (einheit = '100')}>{t('ph.je100')}</button>
              <button class:an={einheit === 'partie'} aria-pressed={einheit === 'partie'} onclick={() => (einheit = 'partie')}>{t('ph.jePartie')}</button>
            </span>
          </div>
          <div class="balken">
            {#each zeilen as z (z.phase)}
              <div class="zeile">
                <span class="name"><a href={url('#games/tab-fehler')} title={t('ph.karte')} onclick={() => karteVorbereiten(z.phase)}>{t(`fk.${z.phase}`)}</a>{#if z.phase !== 'eroeffnung'}<br /><span class="muted">{z.anteilPartien < 95 ? t('ph.ab2', { z: z.abZug, p: pz(z.anteilPartien) }) : t('ph.ab', { z: z.abZug })}</span>{/if}</span>
                <span class="spur"><i style:width={`${(100 * ich(z)) / max}%`}></i><i class="er" style:width={`${(100 * er(z)) / max}%`}></i></span>
                <span class="wert"><b>{zahl(ich(z))}</b> <span class="muted">{t('zn.gegner')} {zahl(er(z))}</span><br /><span class="muted">{t(`ph.klar${z.klar}`)}</span></span>
              </div>
            {/each}
          </div>
        {/snippet}
        {#snippet tabelle()}
          <div class="rollen">
          <table>
            <thead><tr><th>{t('ph.phase')}</th><th>{t('ph.je100')}: {t('zn.du')}</th><th>{t('zn.gegner')}</th><th>{t('ph.jePartie')}: {t('zn.du')}</th><th>{t('zn.gegner')}</th><th>{t('ph.anteil')}</th><th>{t('ph.delta')}</th><th>{t('ph.erreicht')}</th></tr></thead>
            <tbody>
              {#each zeilen as z (z.phase)}<tr><td>{t(`fk.${z.phase}`)}</td><td>{zahl(z.ich)}</td><td>{zahl(z.er)}</td><td>{zahl(z.ichPartie)}</td><td>{zahl(z.erPartie)}</td><td>{pz(z.anteil)}</td><td>{vz(z.delta)} <span class="n">± {zahl(z.deltaPm)}</span></td><td>{z.n}</td></tr>{/each}
            </tbody>
          </table>
          </div>
        {/snippet}
      </GrafikTabelle>

      <GrafikTabelle id="phasen-chance">
        {#snippet kopf()}{t('ph.verlauf')}{/snippet}
        {#snippet grafik()}
          <p class="lesen" aria-live="off">
            {#if lesen}<span>{lesen.zug ? t('zn.nachZug', { z: lesen.zug }) : t('ph.start')}</span> <span>{t('ph.imSchnitt')} <b>{pz(lesen.alle)}</b></span>
              {#each LINIEN as k (k)}{#if lesen[k] !== null}<span class="muted">{t(`ph.${k}`)} {pz(lesen[k])}</span>{/if}{/each}
              <span class="muted">{t('ph.laufen', { p: pz(lesen.laufen) })}</span>{/if}
          </p>
          <div class="grafik" bind:clientWidth={breite}>
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <svg class="chart" width={breite} height={H} role="img" aria-label={t('ph.verlauf')} onpointermove={zeigen} onpointerdown={zeigen} onpointerleave={() => (hover = null)}>
              {#each [0, 25, 50, 75, 100] as v (v)}
                <line x1={L} x2={breite - R} y1={y(v)} y2={y(v)} class={v === 50 ? 'base' : 'grid'} />
                <text x={L - 6} y={y(v) + 4} class="ax" text-anchor="end">{v} %</text>
              {/each}
              {#each [10, 20, 30, 40, 50, 60, 70, 80].filter((z) => z <= letzter) as z (z)}
                <text x={x(z)} y={H - 18} class="ax" text-anchor="middle">{z}</text>
              {/each}
              <text x={L} y={H - 3} class="ax">{t('zn.achse')}</text>
              {#each marken as m (m.phase)}
                <line x1={x(m.abZug - 1)} x2={x(m.abZug - 1)} y1={O - 6} y2={H - U} class="marke" />
                <text x={x(m.abZug - 1) + 4} y={O - 8} class="ax">{t(m.phase === 'endspiel' ? 'ph.endspiel' : 'ph.mittelspiel')}</text>
              {/each}
              {#if hover !== null && lesen}<line x1={x(lesen.zug)} x2={x(lesen.zug)} y1={O} y2={H - U} class="kreuz" />{/if}
              {#each LINIEN as k (k)}<polyline points={pfad(k)} class="linie neben-l" />{/each}
              <polyline points={pfad('alle')} class="linie" />
              {#if lesen}
                {#each LINIEN as k (k)}{#if lesen[k] !== null}<circle cx={x(lesen.zug)} cy={y(lesen[k])} r="4" class="neben-l" />{/if}{/each}
                <circle cx={x(lesen.zug)} cy={y(lesen.alle)} r="5" />
              {/if}
              {#each schilder as s (s.k)}<text x={breite - R + 8} y={s.y + 4} class="val" class:fett={s.k === 'alle'}>{t(s.k === 'alle' ? 'ph.imSchnitt' : `ph.${s.k}`)}</text>{/each}
            </svg>
          </div>
        {/snippet}
        {#snippet tabelle()}
          <table>
            <thead><tr><th>{t('zn.zug')}</th><th>{t('ph.imSchnitt')}</th>{#each LINIEN as k (k)}<th>{t(`ph.${k}`)}</th>{/each}<th>{t('ph.laufenK')}</th></tr></thead>
            <tbody>
              {#each verlauf.filter((p) => p.zug % 5 === 0 || p === verlauf.at(-1)) as p (p.zug)}
                <tr><td>{p.zug}</td><td>{pz(p.alle)}</td>{#each LINIEN as k (k)}<td>{pz(p[k])}</td>{/each}<td>{pz(p.laufen)}</td></tr>
              {/each}
            </tbody>
          </table>
        {/snippet}
      </GrafikTabelle>
    {/if}
  {/if}
</div>

<style>
  .ph {
    --er: #8a8a86;
  }
  .muted {
    color: var(--muted);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .auswahl {
    max-width: 70ch;
    margin-top: 8px;
  }
  .wahl {
    margin: 0 0 8px;
  }
  .balken {
    font-size: 0.88rem;
  }
  .zeile {
    display: grid;
    grid-template-columns: minmax(120px, 220px) 1fr 170px;
    gap: 4px 16px;
    align-items: center;
    padding: 8px 0;
  }
  .name .muted,
  .wert br + .muted {
    font-size: 0.8rem;
  }
  .spur {
    display: flex;
    flex-direction: column;
    gap: 2px;
    height: 18px;
  }
  .spur i {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 0 4px 4px 0;
  }
  .spur i.er {
    background: var(--er);
  }
  .wert {
    font-variant-numeric: tabular-nums;
  }
  .rollen {
    overflow-x: auto;
    overflow-y: hidden;
  }
  .lesen {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0 0 4px;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .grafik {
    min-width: 0;
    overflow: hidden;
  }
  .chart {
    touch-action: pan-y;
  }
  .linie {
    fill: none;
    stroke: var(--accent);
    stroke-width: 3;
    stroke-linejoin: round;
  }
  .linie.neben-l {
    stroke: var(--er);
    stroke-width: 1.5;
  }
  circle {
    fill: var(--accent);
    stroke: var(--bg);
    stroke-width: 2;
  }
  circle.neben-l {
    fill: var(--er);
  }
  .kreuz {
    stroke: var(--muted);
    opacity: 0.4;
  }
  .marke {
    stroke: var(--muted);
    stroke-dasharray: 3 4;
    opacity: 0.6;
  }
  .fett {
    font-weight: 600;
  }
  @media (max-width: 700px) {
    .zeile {
      grid-template-columns: 1fr auto;
    }
    .spur {
      grid-row: 2;
      grid-column: 1 / -1;
    }
  }
</style>

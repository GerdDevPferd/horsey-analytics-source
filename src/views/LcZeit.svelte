<script lang="ts">
  // Auswertung › Zeit (Leon 25.12.): Restzeit im Vergleich zum Gegner, Punkte nach Uhrstand, Niederlagen auf Zeit in
  // besserer Stellung, Bedenkzeit im Repertoire (neutral, ohne Urteil) und danach. Rechnung in zeitnutzung.ts.
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import PartienStand from '../lib/PartienStand.svelte';
  import Help from '../lib/Help.svelte';
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  import { run, ensureLoaded, pruefen, berichtPartien } from '../lib/gamesRun.svelte';
  import { istBeispiel } from '../lib/beispiel';
  import * as ZN from '../lib/zeitnutzung';
  import * as LC from '../lib/lc';
  import { ownResult, type GameEntry } from '../lib/games';
  import { partieOeffnen } from '../lib/partieLink';

  ensureLoaded().catch(() => {});
  const gefiltert = $derived(berichtPartien());
  const mitUhr = $derived(gefiltert.filter(ZN.hatUhr));
  const fehlen = $derived(istBeispiel ? 0 : gefiltert.filter((g) => g.uhr === undefined && g.tc !== '-').length);

  // Tempo: Bullet und Rapid lassen sich nicht mitteln, deshalb immer genau eines; zuerst das häufigste
  const tempi = $derived.by(() => {
    const n = new Map<string, number>();
    for (const g of mitUhr) n.set(LC.tempoVon(g), (n.get(LC.tempoVon(g)) ?? 0) + 1);
    return [...n].sort((a, b) => (LC.TEMPO_REIHE[a[0]] ?? 9) - (LC.TEMPO_REIHE[b[0]] ?? 9));
  });
  let wahl = $state(localStorage.getItem('zeit-tempo') ?? '');
  const tempo = $derived(tempi.some(([k]) => k === wahl) ? wahl : ([...tempi].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''));
  function tempoSetzen(k: string) {
    wahl = k;
    localStorage.setItem('zeit-tempo', k);
    mehr = 10;
  }
  const partien = $derived(mitUhr.filter((g) => LC.tempoVon(g) === tempo));

  const kurve = $derived(ZN.restzeit(partien));
  const standName = (s: ZN.Uhrstand) => t(s === 'mehr' ? 'zn.mehrZeit' : `zn.${s}`);
  const LEIT = 20;
  const leit = $derived(kurve.find((p) => p.zug === LEIT) ?? kurve.at(-1));
  const diff = $derived(leit ? Math.round(leit.ich - leit.er) : 0);
  const ZUEGE = [10, 20, 30];
  let beiZug = $state(20);
  const uhr = $derived(ZN.punkteNachUhr(partien, beiZug));
  const ende = $derived(ZN.zeitenden(partien));
  const teile = $derived(ZN.zeitTeile(partien));
  const teilMax = $derived(Math.max(1, ...teile.flatMap((x) => [x.ich, x.er])));
  const teilName = (x: ZN.Teil) => t(x === 'rep' ? 'zn.imRep' : 'zn.nachRep');
  const proZug = (s: number) => `${s.toLocaleString(sprache, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  let pTeil = $state<ZN.Teil>('danach');
  const pausen = $derived(ZN.pausen(partien, pTeil));
  let mehr = $state(10);
  let mehrE = $state(5);

  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  const datum = (ms: number) => new Date(ms).toLocaleDateString(sprache, { day: '2-digit', month: '2-digit', year: '2-digit' });
  const dauer = (s: number) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')} min`);
  const pz = (v: number | null) => (v === null ? '–' : `${Math.round(v)} %`);
  const zugNr = (ply: number) => `${(ply >> 1) + 1}${ply % 2 ? '…' : '.'}`;
  const erg = (g: GameEntry) => (ownResult(g) ? t(`fz.${ownResult(g) as 'S' | 'R' | 'N'}`) : '');
  const urteil = (v: number | null) => (v === null ? '' : v >= 15 ? t('zn.patzer') : v >= 10 ? t('zn.fehler') : v >= 5 ? t('zn.ungenau') : t('zn.gut'));
  const oeffnen = (g: GameEntry, ply: number) => partieOeffnen(g.id, ply);

  // Liniengrafik in echter Breite, damit die Schrift auch auf dem Handy lesbar bleibt
  let breite = $state(700);
  const H = 230, L = 40, R = 74, O = 12, U = 34;
  const letzter = $derived(kurve.at(-1)?.zug ?? 1);
  const oben = $derived(Math.max(104, ...kurve.flatMap((p) => [p.ichP, p.erP])));
  const x = (zug: number) => L + ((breite - L - R) * zug) / Math.max(1, letzter);
  const y = (v: number) => O + (H - O - U) * (1 - v / oben);
  const pfad = (k: 'ichP' | 'erP') => kurve.map((p) => `${x(p.zug).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const schild = $derived.by(() => {
    const p = kurve.at(-1);
    if (!p) return { ich: 0, er: 0 };
    const [a, b] = [y(p.ichP), y(p.erP)];
    const zu = 16 - Math.abs(a - b);
    if (zu <= 0) return { ich: a, er: b };
    const s = a > b ? 1 : -1;
    return { ich: a + (s * zu) / 2, er: b - (s * zu) / 2 };
  });
  let hover = $state<ZN.Punkt | null>(null);
  function zeigen(e: PointerEvent) {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const zug = Math.round(((e.clientX - r.left - L) / (breite - L - R)) * letzter);
    hover = kurve[Math.max(0, Math.min(kurve.length - 1, zug - 1))] ?? null;
  }
  const lesen = $derived(hover ?? leit);
</script>

<div class="bericht-tab zn">
  {#if !run.data}
    <p class="muted">…</p>
  {:else}
    {#if fehlen}
      <p class="hinweis fehlt">{t('zn.fehlen', { n: fehlen })} <button class="small" disabled={run.busy} onclick={() => pruefen('voll')}>{t('zn.laden')}</button></p>
    {/if}
    {#if !partien.length || !leit}
      <h3>{t('zn.leer')}</h3>
      <p class="muted">{t('zn.leerWie')}</p>
      <PartienStand n={partien.length} gesamt={gefiltert.length} fehlt={[['ps.tempo', mitUhr.length - partien.length], ['ps.uhr', gefiltert.length - mitUhr.length]]} />
    {:else}
      <div class="leit"><b>{diff > 0 ? '+' : diff < 0 ? '−' : ''}{dauer(Math.abs(diff))}</b><span>{t('zn.leit', { z: leit.zug })}</span></div>
      <div class="neben">
        <span><b>{partien.length}</b> {t('gz.partien')}</span>
        <span><b>{ende.gewonnen}</b> {t('zn.zeitsiege')}</span>
        <span><b>{ende.verloren}</b> {t('zn.zeitniederlagen')}</span>
      </div>
      <PartienStand n={partien.length} gesamt={gefiltert.length} fehlt={[['ps.tempo', mitUhr.length - partien.length], ['ps.uhr', gefiltert.length - mitUhr.length]]} />
      <div class="filter">
        <span class="seg-ik txt" role="group" aria-label={t('zn.tempo')}>
          {#each tempi as [k, n] (k)}<button class:an={tempo === k} aria-pressed={tempo === k} title={`${n} ${t('gz.partien')}`} onclick={() => tempoSetzen(k)}>{k}</button>{/each}
        </span>
        <Help text={t('zn.hilfe')} />
      </div>

      <GrafikTabelle id="zeit-rest">
        {#snippet kopf()}{t('zn.rest')}{/snippet}
        {#snippet grafik()}
          <p class="lesen" aria-live="off">
            {#if lesen}<span>{t('zn.nachZug', { z: lesen.zug })}</span> <span><i class="ich"></i>{t('zn.du')} <b>{dauer(lesen.ich)}</b></span> <span><i class="er"></i>{t('zn.gegner')} <b>{dauer(lesen.er)}</b></span> <span class="muted">{lesen.n} {t('gz.partien')}</span>{/if}
          </p>
          <div class="grafik" bind:clientWidth={breite}>
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <svg class="chart" width={breite} height={H} role="img" aria-label={t('zn.rest')} onpointermove={zeigen} onpointerdown={zeigen} onpointerleave={() => (hover = null)}>
              {#each [0, 25, 50, 75, 100, 125, 150].filter((v) => v <= oben) as v (v)}
                <line x1={L} x2={breite - R} y1={y(v)} y2={y(v)} class={v ? 'grid' : 'base'} />
                <text x={L - 6} y={y(v) + 4} class="ax" text-anchor="end">{v} %</text>
              {/each}
              {#each [10, 20, 30, 40, 50, 60].filter((z) => z <= letzter) as z (z)}
                <text x={x(z)} y={H - 18} class="ax" text-anchor="middle">{z}</text>
              {/each}
              <text x={L} y={H - 3} class="ax">{t('zn.achse')}</text>
              {#if hover}<line x1={x(hover.zug)} x2={x(hover.zug)} y1={O} y2={H - U} class="kreuz" />{/if}
              <polyline points={pfad('erP')} class="linie er" />
              <polyline points={pfad('ichP')} class="linie ich" />
              {#if lesen}
                <circle cx={x(lesen.zug)} cy={y(lesen.erP)} r="4" class="er" />
                <circle cx={x(lesen.zug)} cy={y(lesen.ichP)} r="4" class="ich" />
              {/if}
              <text x={breite - R + 8} y={schild.er + 4} class="val">{t('zn.gegner')}</text>
              <text x={breite - R + 8} y={schild.ich + 4} class="val fett">{t('zn.du')}</text>
            </svg>
          </div>
        {/snippet}
        {#snippet tabelle()}
          <table>
            <thead><tr><th>{t('zn.zug')}</th><th>{t('zn.du')}</th><th>{t('zn.gegner')}</th><th>{t('zn.unterschied')}</th><th>{t('gz.partien')}</th></tr></thead>
            <tbody>
              {#each kurve.filter((p) => p.zug % 5 === 0 || p === kurve.at(-1)) as p (p.zug)}
                {@const d = Math.round(p.ich - p.er)}
                <tr><td>{p.zug}</td><td>{dauer(p.ich)}</td><td>{dauer(p.er)}</td><td>{d > 0 ? '+' : d < 0 ? '−' : ''}{Math.abs(d)} s</td><td>{p.n}</td></tr>
              {/each}
            </tbody>
          </table>
        {/snippet}
      </GrafikTabelle>

      {#if teile.length}
        <GrafikTabelle id="zeit-teile">
          {#snippet kopf()}{t('zn.jeZug')}{/snippet}
          {#snippet grafik()}
            <div class="balken">
              {#each teile as x (x.teil)}
                <div class="zeile" title={t('zn.jePartieT', { a: dauer(x.ichPartie), b: dauer(x.erPartie) })}>
                  <span>{teilName(x.teil)}</span>
                  <span class="spur zwei"><i style:width={`${(100 * x.ich) / teilMax}%`}></i><i class="er" style:width={`${(100 * x.er) / teilMax}%`}></i></span>
                  <span class="wert"><b>{proZug(x.ich)}</b> <span class="muted">{t('zn.gegner')} {proZug(x.er)}</span></span>
                </div>
              {/each}
            </div>
          {/snippet}
          {#snippet tabelle()}
            <table>
              <thead><tr><th></th><th>{t('zn.du')}</th><th>{t('zn.gegner')}</th><th>{t('zn.jePartie')}: {t('zn.du')}</th><th>{t('zn.jePartie')}: {t('zn.gegner')}</th><th>{t('gz.partien')}</th></tr></thead>
              <tbody>
                {#each teile as x (x.teil)}<tr><td>{teilName(x.teil)}</td><td>{proZug(x.ich)}</td><td>{proZug(x.er)}</td><td>{dauer(x.ichPartie)}</td><td>{dauer(x.erPartie)}</td><td>{x.n}</td></tr>{/each}
              </tbody>
            </table>
          {/snippet}
        </GrafikTabelle>
      {/if}

      <GrafikTabelle id="zeit-punkte">
        {#snippet kopf()}{t('zn.punkte')}{/snippet}
        {#snippet grafik()}
          <div class="wahl">
            <span class="seg-ik txt" role="group" aria-label={t('zn.zug')}>
              {#each ZUEGE as z (z)}<button class:an={beiZug === z} aria-pressed={beiZug === z} onclick={() => (beiZug = z)}>{t('zn.nachZug', { z })}</button>{/each}
            </span>
          </div>
          <div class="balken">
            {#each uhr as u (u.stand)}
              <div class="zeile" class:duenn={u.n < 20} title={u.n < 20 ? t('zn.wenig') : undefined}>
                <span>{standName(u.stand)}</span>
                <span class="spur"><i style:width={`${u.punkte ?? 0}%`}></i></span>
                <span class="wert"><b>{pz(u.punkte)}</b> <span class="muted">{u.n} {t('gz.partien')}</span></span>
              </div>
            {/each}
          </div>
          <p class="hinweis">{t('zn.punkteH')}</p>
        {/snippet}
        {#snippet tabelle()}
          <table>
            <thead><tr><th>{t('zn.zug')}</th>{#each ZN.UHRSTAENDE as s (s)}<th>{standName(s)}</th>{/each}</tr></thead>
            <tbody>
              {#each ZUEGE as z (z)}<tr><td>{z}</td>{#each ZN.punkteNachUhr(partien, z) as u (u.stand)}<td>{pz(u.punkte)} <span class="n">({u.n})</span></td>{/each}</tr>{/each}
            </tbody>
          </table>
        {/snippet}
      </GrafikTabelle>

      <h3>{t('zn.verloren')}</h3>
      {#if ende.besser.length}
        <p class="hinweis">{t('zn.verlorenH', { n: ende.besser.length, m: ende.verloren })}{ende.offen ? ' ' + t('zn.offen', { n: ende.offen }) : ''}</p>
        <ul class="liste">
          {#each ende.besser.slice(0, mehrE) as z (z.g.id)}
            <li><button onclick={() => oeffnen(z.g, z.ply)} title={t('zn.oeffnen')}>
              <span class="wann">{datum(z.g.zeit_ms)}</span>
              <span class="wer">{z.g.farbe === 'white' ? '♔' : '♚'} {z.g.gegner}</span>
              <span>{t('zn.zuege', { n: Math.ceil(z.ply / 2) })}</span>
              <span>{t('zn.chance', { p: pz(z.chance) })}</span>
            </button></li>
          {/each}
        </ul>
        {#if ende.besser.length > mehrE}<button class="small" onclick={() => (mehrE += 10)}>{t('zn.mehr')}</button>{/if}
      {:else}
        <p class="muted">{ende.offen ? t('zn.offen', { n: ende.offen }) : t('zn.keine')}</p>
      {/if}

      <h3>{t('zn.pausen')}</h3>
      {#if teile.some((x) => x.teil === 'rep')}
        <div class="wahl">
          <span class="seg-ik txt" role="group" aria-label={t('zn.pausen')}>
            {#each ['danach', 'rep'] as const as x (x)}<button class:an={pTeil === x} aria-pressed={pTeil === x} onclick={() => ((pTeil = x), (mehr = 10))}>{teilName(x)}</button>{/each}
          </span>
        </div>
      {/if}
      {#if pausen.length}
        <p class="hinweis">{t('zn.pausenH')}</p>
        <ul class="liste">
          {#each pausen.slice(0, mehr) as p (p.g.id + p.ply)}
            <li><button onclick={() => oeffnen(p.g, p.ply)} title={t('zn.oeffnen')}>
              <span class="lang"><b>{dauer(p.sek)}</b></span>
              <span class="wer">{zugNr(p.ply)} {zeigeSan(p.san)}{#if p.verlust !== null && pTeil === 'danach'}&nbsp;<span class="muted">· {urteil(p.verlust)}</span>{/if}</span>
              <span class="geg">{p.g.farbe === 'white' ? '♔' : '♚'} {p.g.gegner}, {erg(p.g)}</span>
              <span class="wann">{datum(p.g.zeit_ms)}</span>
            </button></li>
          {/each}
        </ul>
        {#if pausen.length > mehr}<button class="small" onclick={() => (mehr += 20)}>{t('zn.mehr')}</button>{/if}
      {:else}
        <p class="muted">{t('zn.keinePausen')}</p>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .zn {
    --er: #8a8a86;
  }
  .muted {
    color: var(--muted);
  }
  .filter,
  .fehlt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .lesen {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0 0 4px;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .lesen i {
    display: inline-block;
    width: 12px;
    height: 3px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: middle;
  }
  .lesen i.ich {
    background: var(--accent);
  }
  .lesen i.er {
    background: var(--er);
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
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .linie.ich {
    stroke: var(--accent);
  }
  .linie.er {
    stroke: var(--er);
  }
  circle {
    stroke: var(--bg);
    stroke-width: 2;
  }
  circle.ich {
    fill: var(--accent);
  }
  circle.er {
    fill: var(--er);
  }
  .kreuz {
    stroke: var(--muted);
    opacity: 0.4;
  }
  .fett {
    font-weight: 600;
  }
  .wahl {
    margin: 0 0 8px;
  }
  .balken {
    font-size: 0.88rem;
  }
  .zeile {
    display: grid;
    grid-template-columns: minmax(120px, 220px) 1fr 140px;
    gap: 4px 16px;
    align-items: center;
    padding: 4px 0;
  }
  .duenn {
    opacity: 0.5;
  }
  .spur {
    height: 14px;
  }
  .spur.zwei {
    display: flex;
    flex-direction: column;
    gap: 2px;
    height: 18px;
  }
  .spur i.er {
    background: var(--er);
  }
  .spur i {
    display: block;
    height: 100%;
    background: var(--accent);
    border-radius: 0 4px 4px 0;
  }
  .wert {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .liste {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
  }
  .liste button {
    display: grid;
    grid-template-columns: 90px minmax(0, 1.2fr) minmax(0, 1.4fr) 150px;
    gap: 4px 16px;
    width: 100%;
    padding: 8px;
    border: 0;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    background: none;
    color: var(--text);
    font: inherit;
    font-size: 0.88rem;
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  .liste button:hover {
    background: var(--accent-soft);
  }
  .liste span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wann {
    color: var(--muted);
  }
  @media (max-width: 700px) {
    .zeile {
      grid-template-columns: 1fr auto;
    }
    .spur {
      grid-row: 2;
      grid-column: 1 / -1;
      height: 12px;
    }
    .liste button {
      grid-template-columns: 74px minmax(0, 1fr);
    }
    .liste .geg {
      order: 1;
    }
  }
</style>

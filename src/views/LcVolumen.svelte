<script lang="ts">
  import { berichtBreite } from '../lib/handy.svelte';
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  // Reiter „Spielvolumen“ wie im alten Bericht (spielvolumen_abschnitt): Stunden pro Woche der letzten 52 Wochen
  // als gestapelte Säulen je Tempo, darunter die Monate mit Partien, Stunden, Ø Dauer und Aufteilung nach Tempo.
  import Help from '../lib/Help.svelte';
  import { t } from '../lib/i18n.svelte';
  import { run, berichtPartien } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { get } from '../lib/db';

  const SERIEN_FARBEN = ['#2f6fd6', '#c62828', '#2e7d32', '#b08a00', '#6a4fb3', '#00838f'];
  let wochenStart = $state<'montag' | 'sonntag'>('montag');
  get<'montag' | 'sonntag'>('wochen-start').then((v) => v && (wochenStart = v));
  const fmt = (v: number) => LC.fx(v, 1).replace('.', ',');

  const vol = $derived.by(() => {
    const partien = berichtPartien();
    if (!partien.length) return null;
    const fenster = LC.wochenImZeitraum(run.lc.von, run.lc.bis, wochenStart);
    const NW = fenster.length;
    const tempi: string[] = [];
    for (const g of partien) {
      const tp = LC.tempoVon(g);
      if (!tempi.includes(tp)) tempi.push(tp);
    }
    tempi.sort((a, b) => (LC.TEMPO_REIHE[a] ?? 9) - (LC.TEMPO_REIHE[b] ?? 9));
    const wo = new Map(tempi.map((tp) => [tp, new Array<number>(NW).fill(0)]));
    const monate = new Map<string, Map<string, [number, number, number]>>();
    let echt = 0;
    let geschaetzt = 0;
    for (const g of partien) {
      const ts = g.zeit_ms || 0;
      const [d, gs] = LC.partieDauer(g);
      const tp = LC.tempoVon(g);
      if (d) gs ? geschaetzt++ : echt++;
      if (ts >= fenster[0].ts && d) {
        for (let i = NW - 1; i >= 0; i--)
          if (ts >= fenster[i].ts) {
            wo.get(tp)![i] += d / 3600;
            break;
          }
      }
      if (ts) {
        const dt = new Date(ts);
        const m = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
        if (!monate.has(m)) monate.set(m, new Map());
        const zel = monate.get(m)!;
        if (!zel.has(tp)) zel.set(tp, [0, 0, 0]);
        const z = zel.get(tp)!;
        z[0] += 1;
        z[1] += d || 0;
        z[2] += d ? 1 : 0;
      }
    }
    // gestapelte Säulen: kumulierte Summen, größte zuerst zeichnen
    const serien: { name: string; farbe: string; werte: (number | null)[] }[] = [];
    let summe = new Array<number>(NW).fill(0);
    tempi.forEach((tp, j) => {
      summe = summe.map((a, i) => a + wo.get(tp)![i]);
      serien.push({ name: tp, farbe: SERIEN_FARBEN[j % 6], werte: summe.map((v) => v || null) });
    });
    serien.reverse();
    const ges = summe.reduce((a, b) => a + b, 0);
    const zeilen = [...monate.keys()]
      .sort()
      .reverse()
      .slice(0, 24)
      .map((m) => {
        const zel = monate.get(m)!;
        const z = [...zel.values()];
        const n = z.reduce((a, x) => a + x[0], 0);
        const h = z.reduce((a, x) => a + x[1], 0) / 3600;
        const nd = z.reduce((a, x) => a + x[2], 0);
        const teil = tempi
          .filter((tp) => zel.has(tp))
          .map((tp) => t('lsv.part', { t: tp, n: zel.get(tp)![0], h: fmt(zel.get(tp)![1] / 3600) }))
          .join(' · ');
        return { monat: `${m.slice(5, 7)}/${m.slice(0, 4)}`, n, h, dauer: nd ? t('lsv.min', { m: LC.fx((h * 60) / nd, 0) }) : '–', teil };
      });
    return { fenster, serien, ges, zeilen, echt, geschaetzt };
  });

  const zeitraum = $derived(!!(run.lc.von || run.lc.bis));
  const hinweis = $derived(
    vol ? t('lsv.hint', { n: vol.echt }) + (vol.geschaetzt ? t('lsv.hintEst', { n: vol.geschaetzt }) : '') + t('lsv.hintEnd') : '',
  );

  // Grafik wie linien_svg(balken=True) im alten Programm
  const B = $derived(berichtBreite(880));
  const H = 170, L = 34, R = 6, O = 8, U = 18;
  const chart = $derived.by(() => {
    if (!vol) return null;
    const alle = vol.serien.flatMap((s) => s.werte).filter((v): v is number => v !== null);
    if (!alle.length) return null;
    let hi = Math.max(...alle);
    if (hi === 0) hi = 1;
    const pad = hi * 0.08;
    const hi2 = hi + pad;
    const n = vol.fenster.length;
    const x = (i: number) => L + ((B - L - R) * (i + 0.5)) / n;
    const y = (v: number) => O + (H - O - U) * (1 - v / hi2);
    const bw = Math.min(40, ((B - L - R) / n) * 0.7);
    return { x, y, bw, ticks: [0, hi2 / 2, hi], labels: [...new Set([0, n >> 1, n - 1])].sort((a, b) => a - b) };
  });
</script>

<div class="bericht-tab">
  {#if !vol}
    <p class="muted">{t('le.none')}</p>
  {:else}
    <div class="leit"><b>{fmt(vol.ges)}</b><span>{t('lsv.h')} {t(zeitraum ? 'gz.stundenZr' : 'gz.stunden')}</span></div>
    <div class="neben"><span>{t('gz.woche', { h: fmt(vol.ges / vol.fenster.length) })}</span></div>
    <GrafikTabelle id="lsv">
    {#snippet kopf()}{t('lsv.title')}<Help text={hinweis} />{/snippet}
    {#snippet grafik()}
    <div class="gk">
      <div class="t">
        <b>{t(zeitraum ? 'lsv.chartTitleZr' : 'lsv.chartTitle')}</b>
        <span class="klein">{t('lsv.weekFrom', { d: wochenStart === 'sonntag' ? t('lsv.sunday') : t('lsv.monday') })}</span>
      </div>
      {#if chart}
        <svg viewBox="0 0 {B} {H}" class="lg" preserveAspectRatio="none" style="height:{H}px">
          {#each chart.ticks as v}
            <line x1={L} x2={B - R} y1={chart.y(v)} y2={chart.y(v)} stroke="currentColor" opacity=".12" />
            <text x={L - 4} y={chart.y(v) + 3.5} text-anchor="end" class="ax">{fmt(v)}</text>
          {/each}
          {#each chart.labels as i}
            <text x={chart.x(i)} y={H - 4} text-anchor="middle" class="ax">{vol.fenster[i].label}</text>
          {/each}
          {#each vol.serien as s}
            {#each s.werte as v, i}
              {#if v}
                <rect x={chart.x(i) - chart.bw / 2} y={chart.y(v)} width={chart.bw} height={chart.y(0) - chart.y(v)} rx="1.5" fill={s.farbe}
                  ><title>{`${vol.fenster[i].label}: ${fmt(v)} ${t('lsv.h')}`}</title></rect
                >
              {/if}
            {/each}
          {/each}
        </svg>
        <div class="leg">
          {#each vol.serien as s}<span><i style="background:{s.farbe}"></i>{s.name}</span>{/each}
        </div>
      {:else}
        <div class="klein leer">{t('lsv.noData')}</div>
      {/if}
    </div>
    {/snippet}
    {#snippet tabelle()}
    <table>
      <thead><tr><th>{t('lv.month')}</th><th>{t('lv.games')}</th><th>{t('lsv.hours')}</th><th>{t('lsv.avg')}</th><th>{t('lsv.byTempo')}</th></tr></thead>
      <tbody>
        {#each vol.zeilen as z}
          <tr><td>{z.monat}</td><td>{z.n}</td><td><b>{fmt(z.h)}</b></td><td>{z.dauer}</td><td>{z.teil}</td></tr>
        {/each}
      </tbody>
    </table>
    {/snippet}
    </GrafikTabelle>
  {/if}
</div>

<style>
  .gk {
    padding: 8px 0 8px;
  }
  .t {
    font-size: 12.5px;
    color: var(--muted);
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .t b {
    color: var(--text);
    font-size: 13px;
  }
  .klein {
    font-size: 11.5px;
  }
  .leer {
    padding: 32px 0;
    text-align: center;
  }
  svg.lg {
    width: 100%;
    display: block;
    overflow: visible;
  }
  svg.lg .ax {
    font: 9.5px 'Segoe UI', sans-serif;
    fill: currentColor;
    opacity: 0.55;
  }
  .leg {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 11.5px;
    color: var(--muted);
    margin-top: 2px;
  }
  .leg i {
    display: inline-block;
    width: 9px;
    height: 9px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: -1px;
  }
</style>

<script lang="ts">
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  // Reiter „Bewertung“ wie im alten Bericht (bewertung_auswertung + genauigkeit_auswertung):
  // drei Messpunkte je Gruppe und Zeitformat, Linien je Zeitformat, „Nach dem Repertoire“, Balken je Gruppe/Monat.
  import PartienStand from '../lib/PartienStand.svelte';
  import Help from '../lib/Help.svelte';
  import DivBars from '../lib/charts/DivBars.svelte';
  import Lines from '../lib/charts/Lines.svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import { run, berichtPartien } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { sortable } from '../lib/sortable';
  import type { GameEntry } from '../lib/games';

  const ein = $derived(run.lc.bewEinheit);
  const mass = $derived(run.lc.bewMass);
  const en = $derived(i18n.lang === 'en');
  const auswahl = $derived(berichtPartien());
  const games = $derived(auswahl.filter((g) => g.check && g.check.status !== 'nicht_im_rep'));
  const analysiert = $derived(games.filter((g) => LC.MESSPUNKTE.some((mp) => LC.bewertung(g, mp))));
  const vonLichess = $derived(analysiert.filter((g) => g.evals?.length).length);
  const MP_NAME = $derived<Record<LC.Messpunkt, string>>({ rep: t('lb.mpRep'), z10: t('lb.mpZ10'), li: t('lb.mpLi') });
  const txt = (w: number) => LC.einheitText(w, ein);

  function schnitt(liste: GameEntry[], mp: LC.Messpunkt): [number, number] {
    const werte = liste.map((g) => LC.bewertung(g, mp)).filter((b) => b !== null).map((b) => LC.einheitWert(b!.w, ein));
    if (!werte.length) return [0, 0];
    const w = Number(LC.fx(LC.mitte(werte, mass)!, 2));
    return [w === 0 ? 0 : w, werte.length];
  }
  const gruppenVon = (l: GameEntry[]): [string, GameEntry[]][] => [
    [t('lb.all'), l],
    [t('ed.white'), l.filter((g) => g.farbe === 'white')],
    [t('ed.black'), l.filter((g) => g.farbe === 'black')],
    [t('lb.dev'), l.filter((g) => g.check?.status === 'abweichung')],
    [t('lb.nov'), l.filter((g) => g.check?.status === 'neuerung')],
    [t('lb.end'), l.filter((g) => g.check?.status === 'ende')],
  ];
  const FORMATE = ['Classical', 'Rapid', 'Blitz', 'Bullet'];
  const FARBEN: Record<string, string> = { Alle: '#455a64', Classical: '#6a1b9a', Rapid: '#1565c0', Blitz: '#ef6c00', Bullet: '#c62828' };
  // Gewählter Messpunkt: gilt für die große Zahl und alle Balken; die Auswahl steht oben und unten
  let mpWahl = $state<LC.Messpunkt>('rep');
  const LEIT = { rep: ['gz.bew', 'gz.bewMed'], z10: ['gz.bewZ10', 'gz.bewMedZ10'], li: ['gz.bewLi', 'gz.bewMedLi'] } as const;
  const gesamt = $derived(schnitt(games, mpWahl));
  const tabellen = $derived.by(() => {
    const out: { titel: string; rows: { name: string; cells: [number, number][] }[] }[] = [];
    const add = (titel: string, l: GameEntry[]) =>
      out.push({ titel, rows: gruppenVon(l).map(([name, gl]) => ({ name, cells: LC.MESSPUNKTE.map((mp) => schnitt(gl, mp)) })) });
    add(t('lb.allFormats'), games);
    for (const f of FORMATE) {
      const l = games.filter((g) => LC.zeitformat(g) === f);
      if (l.length) add(f, l);
    }
    return out;
  });
  const serien = $derived.by(() => {
    const s: { name: string; color: string; werte: (number | null)[]; ns: number[] }[] = [];
    for (const f of FORMATE) {
      const l = games.filter((g) => LC.zeitformat(g) === f);
      if (!l.length) continue;
      const sc = LC.MESSPUNKTE.map((mp) => schnitt(l, mp));
      if (sc.filter(([, n]) => n).length >= 2) s.push({ name: f, color: FARBEN[f], werte: sc.map(([w, n]) => (n ? w : null)), ns: sc.map(([, n]) => n) });
    }
    if (s.length) {
      const sc = LC.MESSPUNKTE.map((mp) => schnitt(games, mp));
      s.unshift({ name: t('lb.all'), color: FARBEN.Alle, werte: sc.map(([w, n]) => (n ? w : null)), ns: sc.map(([, n]) => n) });
    }
    return s;
  });
  const linienMax = $derived(LC.maxAbs(serien.flatMap((s) => s.werte.filter((w): w is number => w !== null)), ein, 0.5));
  const fmtLineAxis = (v: number) => (ein === 'cp' ? (v >= 0 ? '+' : '') + v.toFixed(1) : (v >= 0 ? '+' : '') + String(+v.toFixed(2)).replace('.', ',') + ' %');
  const fmtDivAxis = (v: number) => (ein === 'cp' ? (v >= 0 ? '+' : '') + LC.fx(v, 1) : (v >= 0 ? '+' : '') + LC.fx(v, 0) + ' %');

  // Nach dem Repertoire
  const genau = $derived(games.map((g) => [g, LC.genauigkeitNachRep(g)] as const).filter(([, x]) => x));
  const genauRows = $derived.by(() => {
    const rows: { name: string; n: number; d: number }[] = [];
    const z = (name: string, l: typeof genau) => {
      if (!l.length) return;
      const d = LC.mitte(l.map(([, x]) => (ein === 'cp' ? x!.deltaCp : x!.delta)), mass)!;
      rows.push({ name, n: l.length, d });
    };
    z(t('lb.all'), genau);
    z(t('ed.white'), genau.filter(([g]) => g.farbe === 'white'));
    z(t('ed.black'), genau.filter(([g]) => g.farbe === 'black'));
    for (const f of FORMATE) z(f, genau.filter(([g]) => LC.zeitformat(g) === f));
    z(t('lb.dev'), genau.filter(([g]) => g.check?.status === 'abweichung'));
    z(t('lb.nov'), genau.filter(([g]) => g.check?.status === 'neuerung'));
    z(t('lb.end'), genau.filter(([g]) => g.check?.status === 'ende'));
    return rows;
  });
  const dText = (d: number) => (ein === 'cp' ? (d >= 0 ? '+' : '') + LC.fx(d, 2) : (d >= 0 ? '+' : '') + LC.fx(d, 1) + ' %');

  // Balken je Gruppe/Monat für den gewählten Messpunkt
  const mz = $derived(mass === 'median' ? 'Median' : 'Ø');
  const balken = $derived.by(() => {
    const zeilen: { name: string; v: number; tip: string }[] = [];
    for (const [name, l] of gruppenVon(games)) {
      const [w, n] = schnitt(l, mpWahl);
      if (n) zeilen.push({ name: `${name} (${n})`, v: w, tip: t('lb.tip', { name, mz, w: txt(w), n }) });
    }
    const mzeilen: { name: string; v: number; tip: string }[] = [];
    for (const [k, l] of LC.monate(games).slice(-24).reverse()) {
      const [w, n] = schnitt(l, mpWahl);
      const name = LC.monatKurz(k, en);
      if (n) mzeilen.push({ name: `${name} (${n})`, v: w, tip: t('lb.tip', { name, mz, w: txt(w), n }) });
    }
    const max = LC.maxAbs([...zeilen, ...mzeilen].map((z) => z.v), ein, 1);
    return { zeilen, mzeilen, max };
  });
  const hint = $derived(
    t('lb.hint', {
      einheit: ein === 'cp' ? t('lb.inPawns') : t('lb.inChance'),
      mass: mass === 'median' ? t('lb.median') : t('lb.mean') + '.',
    }),
  );
</script>

{#snippet messpunktWahl(ort: string)}
  <div class="filter">
    {t('lb.chartsFor')}
    {#each LC.MESSPUNKTE as mp}
      <label><input type="radio" name="mpwahl-{ort}" value={mp} bind:group={mpWahl} /> {MP_NAME[mp]}</label>
    {/each}
  </div>
{/snippet}

<div class="bericht-tab">
  {#if gesamt[1]}<div class="leit"><b>{txt(gesamt[0])}</b><span>{t(LEIT[mpWahl][mass === 'median' ? 1 : 0])}</span></div>{/if}
  <h3>{t('lb.title')}<Help text={hint} /></h3>
  <PartienStand n={games.length} gesamt={auswahl.length} fehlt={[['ps.rep', auswahl.length - games.length]]} />
  <p class="klein">{@html t('lb.count', { a: analysiert.length, n: games.length, li: vonLichess, sf: analysiert.length - vonLichess })}</p>
  {#if !analysiert.length}
    <p class="hinweis"><i>{t('lb.none')}</i></p>
  {:else}
    {@render messpunktWahl('oben')}
    {#key [ein, mass, run.version, run.lc.von, run.lc.bis, run.zf].join('|')}
      {#each tabellen as tab, ti}
        {#if ti === 1 && serien.length}
          <h4 class="tab-titel">{t('lb.linesTitle')}<Help text={t('lb.linesHint')} /></h4>
          <Lines {serien} labels={LC.MESSPUNKTE.map((m) => MP_NAME[m])} max={linienMax} fmtAxis={fmtLineAxis} fmtVal={txt} gamesWord={t('gm.games')} />
        {/if}
        <GrafikTabelle id={'lb-' + ti} spalte={LC.MESSPUNKTE.indexOf(mpWahl) + 1}>
        {#snippet kopf()}{tab.titel}{/snippet}
        {#snippet tabelle()}
        <table use:sortable={t('lb.sortTip')}>
          <thead><tr><th></th>{#each LC.MESSPUNKTE as mp}<th>{MP_NAME[mp]}</th>{/each}</tr></thead>
          <tbody>
            {#each tab.rows as r}
              <tr>
                <td>{r.name}</td>
                {#each r.cells as [w, n]}
                  {#if n}<td><b class={w >= 0 ? 'plus' : 'minus'}>{txt(w)}</b> <span class="n">({n})</span></td>{:else}<td>–</td>{/if}
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
        {/snippet}
        </GrafikTabelle>
      {/each}

      <h3>{t('lb.afterTitle', { n: LC.GENAU_ZUEGE })}<Help text={t(ein === 'cp' ? 'lb.afterHintCp' : 'lb.afterHint', { n: LC.GENAU_ZUEGE, mass: mass === 'median' ? 'Median' : t('lb.mean') })} /></h3>
      {#if !genau.length}
        <p class="hinweis"><i>{t('lb.afterNone')}</i></p>
      {:else}
        <GrafikTabelle id="lb-genau" spalte={2}>
        {#snippet tabelle()}
        <table use:sortable={t('lb.sortTip')}>
          <thead><tr><th></th><th>{t('gm.games')}</th><th>{ein === 'cp' ? t('lb.deltaCp') : t('lb.deltaChance')}</th></tr></thead>
          <tbody>
            {#each genauRows as r}
              <tr class:unsicher={r.n < 10 && r.name !== t('lb.all')}>
                <td>{r.name}</td>
                <td>{r.n}</td>
                <td><b class={r.d >= 0 ? 'plus' : 'minus'}>{dText(r.d)}</b></td>
              </tr>
            {/each}
          </tbody>
        </table>
        {/snippet}
        </GrafikTabelle>
      {/if}
    {/key}

    {@render messpunktWahl('unten')}
    {#if balken.zeilen.length}<DivBars rows={balken.zeilen} max={balken.max} fmtAxis={fmtDivAxis} fmtVal={txt} />{/if}
    {#if balken.mzeilen.length}
      <h4 class="tab-titel">{t('lb.perMonth')} <span class="n">{t('lb.newestTop')}</span></h4>
      <DivBars rows={balken.mzeilen} max={balken.max} fmtAxis={fmtDivAxis} fmtVal={txt} />
    {/if}
  {/if}
</div>

<style>
  .klein {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .filter {
    margin: 16px 0;
    padding: 8px;
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
</style>

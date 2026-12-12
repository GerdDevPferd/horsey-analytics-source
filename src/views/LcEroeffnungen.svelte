<script lang="ts">
  // Reiter „Eröffnungen“ wie im alten Bericht (eroeffnungen_tabelle): je Farbe Streudiagramm und Tabelle
  // „Bewertung je Eröffnung“ an allen Messpunkten + Δ 5 Züge danach, gewichtet sortierbar, Zeile → Partien.
  import Help from '../lib/Help.svelte';
  import Scatter from '../lib/charts/Scatter.svelte';
  import { t } from '../lib/i18n.svelte';
  import { run } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { ownResult, type Color, type GameEntry } from '../lib/games';
  import { sortable } from '../lib/sortable';

  let { onfilter }: { onfilter: (farbe: Color, name: string) => void } = $props();

  const ein = $derived(run.lc.bewEinheit);
  const mass = $derived(run.lc.bewMass);
  let farbe = $state<Color>(localStorage.getItem('eroeff-farbe') === 's' ? 'black' : 'white');
  function setFarbe(f: Color) {
    farbe = f;
    localStorage.setItem('eroeff-farbe', f === 'white' ? 'w' : 's');
  }
  const games = $derived.by(() => {
    void run.version;
    return run.data
      ? Object.values(run.data.partien).filter((g) => g.check && g.check.status !== 'nicht_im_rep' && LC.imZeitraum(g, run.lc.von, run.lc.bis))
      : [];
  });
  const gruppen = $derived(LC.eroeffnungenZuordnen(games));
  const txt = (w: number) => LC.einheitText(w, ein);
  const dTxt = (w: number) => (ein === 'cp' ? (w >= 0 ? '+' : '') + LC.fx(w, 2) : (w >= 0 ? '+' : '') + LC.fx(w, 1) + ' %');
  const SP = 4; // drei Messpunkte + Δ danach

  const tabelle = $derived.by(() => {
    const reihen: { name: string; anzahl: number; spalten: number[][]; quote: number | null }[] = [];
    for (const gr of gruppen.values()) {
      if (gr.farbe !== farbe) continue;
      const l: GameEntry[] = gr.games;
      const spalten = LC.MESSPUNKTE.map((mp) => l.map((g) => LC.bewertung(g, mp)).filter((b) => b).map((b) => LC.einheitWert(b!.w, ein)));
      spalten.push(l.map(LC.genauigkeitNachRep).filter((x) => x).map((x) => (ein === 'cp' ? x!.deltaCp : x!.delta)));
      const pk = l.map(ownResult).filter((x) => x);
      reihen.push({ name: gr.name, anzahl: l.length, spalten, quote: pk.length ? pk.reduce((a, x) => a + (x === 'S' ? 1 : x === 'R' ? 0.5 : 0), 0) / pk.length : null });
    }
    const schnitte = Array.from({ length: SP }, (_, i) => {
      const alle = reihen.flatMap((r) => r.spalten[i]);
      return alle.length ? LC.mitte(alle, mass)! : 0;
    });
    const gew = (w: number[], i: number) => (LC.mitte(w, mass)! * w.length + 10 * schnitte[i]) / (w.length + 10);
    const rows = reihen.map((r) => ({
      ...r,
      cells: r.spalten.map((w, i) => {
        if (!w.length) return null;
        let v = LC.mitte(w, mass)!;
        if (Math.abs(v) < 0.005) v = 0;
        return { v, n: w.length, s: gew(w, i) };
      }),
      sort: r.spalten[0].length ? gew(r.spalten[0], 0) : -1e9,
    }));
    rows.sort((a, b) => b.sort - a.sort || b.anzahl - a.anzahl);
    const streu = reihen.filter((r) => r.quote !== null && r.spalten[0].length >= 3).map((r) => ({ name: r.name, x: LC.mitte(r.spalten[0], mass)!, y: r.quote!, n: r.spalten[0].length }));
    let max = 0;
    if (streu.length >= 2) {
      const m = Math.max(...streu.map((p) => Math.abs(p.x)));
      max = ein === 'cp' ? Math.max(0.5, Math.min(10, Math.ceil(m * 2) / 2)) : Math.max(5, Math.min(50, Math.ceil(m / 5) * 5));
    }
    return { rows, streu, max };
  });
  const fmtAxis = (v: number) => (ein === 'cp' ? (v >= 0 ? '+' : '') + LC.fx(v, 1) : (v >= 0 ? '+' : '') + LC.fx(v, 0) + ' %');
  const nameOf = (n: string) => (n === LC.EROEFFNUNG_UNBEKANNT ? t('gm.other') : n.replace(/ \(übrige\)$/, ' ' + t('gm.rest')));
</script>

<div class="bericht-tab">
  <h3>{t('le.title')}<Help text={t(ein === 'cp' ? 'le.hintCp' : 'le.hint', { mass: mass === 'median' ? 'Median' : t('lb.mean'), n: LC.GENAU_ZUEGE }) + (tabelle.max ? '<br>' + t('le.streuHint') : '')} /></h3>
  <div class="filter">
    {t('gm.color')}
    <span class="seg">
      <button class:akt={farbe === 'white'} onclick={() => setFarbe('white')}>♔ {t('ed.white')}</button>
      <button class:akt={farbe === 'black'} onclick={() => setFarbe('black')}>♚ {t('ed.black')}</button>
    </span>
  </div>
  {#if !gruppen.size}
    <p class="hinweis"><i>{t('le.none')}</i></p>
  {:else}
    {#key [farbe, ein, mass, run.version, run.lc.von, run.lc.bis].join('|')}
      {#if tabelle.max}
        <Scatter
          punkte={tabelle.streu}
          max={tabelle.max}
          {fmtAxis}
          fmtVal={txt}
          texts={{ xTitle: t('le.xTitle'), yTitle: t('le.yTitle'), good: t('le.good'), bad: t('le.bad'), games: t('gm.games'), points: t('le.points'), rest: t('gm.rest') }}
          onpick={(n) => onfilter(farbe, n)}
        />
      {/if}
      <table use:sortable={t('lb.sortTip')}>
        <thead>
          <tr>
            <th>{t('rp.opening')}</th>
            <th>{t('gm.games')}</th>
            <th data-sortiert="ab">{t('lb.mpRep')}</th>
            <th>{t('lb.mpZ10')}</th>
            <th>{t('lb.mpLi')}</th>
            <th>{t('le.delta', { n: LC.GENAU_ZUEGE })}</th>
          </tr>
        </thead>
        <tbody>
          {#each tabelle.rows as r}
            <tr class="erzeile" class:unsicher={r.anzahl < 10} title={t('le.rowT')} onclick={() => onfilter(farbe, r.name)}>
              <td>{nameOf(r.name)}</td>
              <td>{r.anzahl}</td>
              {#each r.cells as c, i}
                {#if c}
                  <td data-s={c.s.toFixed(4)} title={t('le.sortVal', { v: i < 3 ? txt(c.s) : dTxt(c.s) })}><b class={c.v >= 0 ? 'plus' : 'minus'}>{i < 3 ? txt(c.v) : dTxt(c.v)}</b> <span class="n">({c.n})</span></td>
                {:else}<td>–</td>{/if}
              {/each}
            </tr>
          {:else}
            <tr><td>{t('le.noGames')}</td></tr>
          {/each}
        </tbody>
      </table>
    {/key}
  {/if}
</div>

<style>
  .filter {
    margin: 0.6rem 0;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }
  .seg button {
    border: 0;
    border-radius: 0;
    padding: 3px 10px;
    background: var(--panel);
  }
  .seg button + button {
    border-left: 1px solid var(--line);
  }
  .seg button.akt {
    background: var(--accent);
    color: var(--accent-text);
  }
  tr.erzeile {
    cursor: pointer;
  }
  tr.erzeile:hover td {
    background: var(--accent-soft);
  }
</style>

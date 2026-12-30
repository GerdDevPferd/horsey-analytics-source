<script lang="ts">
  // Reiter „Eröffnungen“ wie im alten Bericht (eroeffnungen_tabelle): je Farbe Streudiagramm und Tabelle
  // „Bewertung je Eröffnung“ an allen Messpunkten + Δ 5 Züge danach, gewichtet sortierbar, Zeile → Partien.
  import EroeffnungHover from '../lib/EroeffnungHover.svelte';
  import PartienStand from '../lib/PartienStand.svelte';
  import Help from '../lib/Help.svelte';
  import Scatter from '../lib/charts/Scatter.svelte';
  import { t } from '../lib/i18n.svelte';
  import { run, berichtPartien } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { ownResult, type Color, type GameEntry } from '../lib/games';
  import { sortable } from '../lib/sortable';

  interface Props {
    onfilter: (farbe: Color, name: string) => void;
    /** Sprung zu einer Eröffnung (ohne Variante): Farbe wählen, zur Tabelle blättern, ihre Zeilen hervorheben */
    ziel?: { farbe: Color; name: string } | null;
  }
  let { onfilter, ziel = null }: Props = $props();

  const ein = $derived(run.lc.bewEinheit);
  const mass = $derived(run.lc.bewMass);
  let farbe = $state<Color>(localStorage.getItem('eroeff-farbe') === 's' ? 'black' : 'white');
  function setFarbe(f: Color) {
    farbe = f;
    localStorage.setItem('eroeff-farbe', f === 'white' ? 'w' : 's');
  }
  const auswahl = $derived(berichtPartien());
  const games = $derived(auswahl.filter((g) => g.check && g.check.status !== 'nicht_im_rep'));
  const gruppen = $derived(LC.eroeffnungenZuordnen(games));
  const txt = (w: number) => LC.einheitText(w, ein);
  const dTxt = (w: number) => (ein === 'cp' ? (w >= 0 ? '+' : '') + LC.fx(w, 2) : (w >= 0 ? '+' : '') + LC.fx(w, 1) + ' %');
  const SP = 4; // drei Messpunkte + Δ danach

  const tabelle = $derived.by(() => {
    const reihen: { name: string; games: GameEntry[]; anzahl: number; spalten: number[][]; quote: number | null; wrv: [number, number, number]; treue: number; abw: number; zuege: number }[] = [];
    for (const gr of gruppen.values()) {
      if (gr.farbe !== farbe) continue;
      const l: GameEntry[] = gr.games;
      const spalten = LC.MESSPUNKTE.map((mp) => l.map((g) => LC.bewertung(g, mp)).filter((b) => b).map((b) => LC.einheitWert(b!.w, ein)));
      spalten.push(l.map(LC.genauigkeitNachRep).filter((x) => x).map((x) => (ein === 'cp' ? x!.deltaCp : x!.delta)));
      const pk = l.map(ownResult).filter((x) => x);
      // Ausbeute (Sieg/Remis/Niederlage) und Repertoire-Treue (Partien ohne eigene Abweichung)
      const wrv: [number, number, number] = [pk.filter((x) => x === 'S').length, pk.filter((x) => x === 'R').length, pk.filter((x) => x === 'N').length];
      const abw = l.filter((g) => g.check?.status === 'abweichung').length;
      const zuege = l.reduce((a, g) => a + (g.check?.halbzuege ?? 0), 0) / Math.max(1, l.length) / 2;
      reihen.push({ name: gr.name, games: l, anzahl: l.length, spalten, quote: pk.length ? pk.reduce((a, x) => a + (x === 'S' ? 1 : x === 'R' ? 0.5 : 0), 0) / pk.length : null, wrv, treue: 1 - abw / Math.max(1, l.length), abw, zuege });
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
    rows.sort((a, b) => +(a.anzahl < 10) - +(b.anzahl < 10) || b.sort - a.sort || b.anzahl - a.anzahl);
    const streu = reihen.filter((r) => r.quote !== null && r.spalten[0].length >= 3).map((r) => ({ name: r.name, x: LC.mitte(r.spalten[0], mass)!, y: r.quote!, n: r.spalten[0].length }));
    let max = 0;
    if (streu.length >= 2) {
      const m = Math.max(...streu.map((p) => Math.abs(p.x)));
      max = ein === 'cp' ? Math.max(0.5, Math.min(10, Math.ceil(m * 2) / 2)) : Math.max(5, Math.min(50, Math.ceil(m / 5) * 5));
    }
    return { rows, streu, max };
  });
  let tabEl = $state<HTMLTableElement>();
  let erledigt: typeof ziel = null;
  $effect(() => {
    if (ziel && ziel !== erledigt) setFarbe(ziel.farbe);
  });
  $effect(() => {
    // erst, wenn die Partien da sind (der Partien-Check läuft nach dem ersten Laden noch)
    if (!ziel || ziel === erledigt || !tabEl || !tabelle.rows.length || farbe !== ziel.farbe) return;
    erledigt = ziel;
    blaettern();
  });
  /** Die Grafiken darüber wachsen erst nach und nach: kurz nachführen, bis du selbst etwas tust */
  function blaettern() {
    const hin = () => (tabEl?.querySelector('tr.gesucht') ?? tabEl)?.scrollIntoView({ block: 'center' });
    const ro = new ResizeObserver(hin);
    ro.observe(document.body);
    const EIGENES = ['wheel', 'pointerdown', 'touchstart', 'keydown'];
    const schluss = () => {
      ro.disconnect();
      clearTimeout(ende);
      EIGENES.forEach((n) => removeEventListener(n, schluss));
    };
    const ende = setTimeout(schluss, 3000);
    EIGENES.forEach((n) => addEventListener(n, schluss, { passive: true }));
  }
  const gesucht = (n: string) => !!ziel && ziel.farbe === farbe && (n === ziel.name || LC.eroeffnungUnter(n, ziel.name) || n.startsWith(ziel.name + ' ('));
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
  <PartienStand n={games.length} gesamt={auswahl.length} fehlt={[['ps.rep', auswahl.length - games.length]]} />
  {#if !gruppen.size}
    <p class="hinweis"><i>{t('le.none')}</i></p>
  {:else}
    {#key [farbe, ein, mass, run.version, run.lc.von, run.lc.bis, run.zf].join('|')}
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
      <table bind:this={tabEl} use:sortable={t('lb.sortTip')}>
        <thead>
          <tr>
            <th>{t('rp.opening')}</th>
            <th>{t('gm.games')}</th>
            <th title={t('le.ausbeuteT')}>{t('le.ausbeute')}</th>
            <th title={t('le.treueT')}>{t('le.treue')}</th>
            <th data-sortiert="ab">{t('lb.mpRep')}</th>
            <th>{t('lb.mpZ10')}</th>
            <th>{t('lb.mpLi')}</th>
            <th>{t('le.delta', { n: LC.GENAU_ZUEGE })}</th>
          </tr>
        </thead>
        <tbody>
          {#each tabelle.rows as r}
            {@const sum = r.wrv[0] + r.wrv[1] + r.wrv[2] || 1}
            <tr class="erzeile" class:gesucht={gesucht(r.name)} class:unsicher={r.anzahl < 10} title={t('le.rowT')} onclick={() => onfilter(farbe, r.name)}>
              <td>{#if r.name === LC.EROEFFNUNG_UNBEKANNT}{nameOf(r.name)}{:else}<EroeffnungHover name={r.name.replace(/ \(übrige\)$/, '')} {farbe} partien={() => r.games} text={nameOf(r.name)} />{/if}</td>
              <td>{r.anzahl}</td>
              <td data-s={(r.quote ?? -1).toFixed(4)} title={t('le.ausbeuteZ', { s: r.wrv[0], r: r.wrv[1], n: r.wrv[2], p: r.quote === null ? '–' : Math.round(r.quote * 100) })}>
                <span class="wrv"><span class="g" style:width="{(r.wrv[0] / sum) * 100}%"></span><span class="r" style:width="{(r.wrv[1] / sum) * 100}%"></span><span class="v" style:width="{(r.wrv[2] / sum) * 100}%"></span></span>
                <span class="n">{r.quote === null ? '–' : Math.round(r.quote * 100) + ' %'}</span>
              </td>
              <td data-s={r.treue.toFixed(4)} title={t('le.treueZ', { ok: r.anzahl - r.abw, n: r.anzahl, z: r.zuege.toFixed(1) })}>{Math.round(r.treue * 100)} % <span class="n">({r.zuege.toFixed(1)})</span></td>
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
  .wrv {
    display: inline-flex;
    width: 90px;
    height: 10px;
    border-radius: 3px;
    overflow: hidden;
    vertical-align: middle;
    margin-right: 8px;
    background: var(--line);
  }
  .wrv .g { background: #2e7d32; }
  .wrv .r { background: #9e9e9e; }
  .wrv .v { background: #c62828; }
  .filter {
    margin: 8px 0;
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
  tr.gesucht td,
  tr.erzeile:hover td {
    background: var(--accent-soft);
  }
</style>

<script lang="ts">
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  // Reiter „Verlauf & Ausbeute“ wie im alten Bericht: oben die fünf Kennzahlen-Karten (_lc_karten),
  // darunter Repertoire-Tiefe, Verlauf der Eröffnung, Punkteausbeute und Zeitformate (baue_auswertung).
  import PartienStand from '../lib/PartienStand.svelte';
  import Help from '../lib/Help.svelte';
  import Bars from '../lib/charts/Bars.svelte';
  import Stacked from '../lib/charts/Stacked.svelte';
  import KzCard from '../lib/charts/KzCard.svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import { run, berichtPartien } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { sortable } from '../lib/sortable';
  import { unsicher } from '../lib/unsicher';
  import { ownResult, type GameEntry, type Status } from '../lib/games';
  import { get } from '../lib/db';

  const en = $derived(i18n.lang === 'en');
  const mass = $derived(run.lc.bewMass);
  let wochenStart = $state<'montag' | 'sonntag'>('montag');
  get<'montag' | 'sonntag'>('wochen-start').then((v) => v && (wochenStart = v));

  const imZr = $derived(berichtPartien().filter((g) => g.zeit_ms));
  const imRep = (l: GameEntry[]) => l.filter((g) => g.check && g.check.status !== 'nicht_im_rep');
  const partien = $derived(imRep(imZr));
  const tiefe = (g: GameEntry) => (g.check?.halbzuege ?? 0) / 2;
  const f1 = (v: number) => LC.fx(v, 1);
  const f1k = (v: number) => LC.fx(v, 1).replace('.', ',');
  const f0 = (v: number) => LC.fx(v, 0);
  const one = (werte: number[], leer = '–') => (werte.length ? f1(LC.mitte(werte, mass)!) : leer);
  const pct = (z: number, n: number) => f0((z / n) * 100);
  const ST: [Status, string, string][] = $derived([
    ['abweichung', t('lv.stDev'), '#c62828'],
    ['neuerung', t('lv.stNov'), '#2e7d32'],
    ['ende', t('lv.stEnd'), '#1565c0'],
  ]);
  const fmtName = (n: string) => (en ? ({ Fernschach: 'Correspondence', Sonstige: 'Other' } as Record<string, string>)[n] ?? n : n);
  const monatLang = (k: string) => LC.monatKurz(k, en, true);

  // ---------------------------------------------------------------- Kennzahlen-Karten
  const karten = $derived.by(() => {
    const games = imZr;
    if (!games.length) return null;
    const ym = (g: GameEntry) => {
      const d = new Date(g.zeit_ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    };
    const { von, bis } = run.lc;
    const heute = new Date();
    const erster = games.map(ym).sort()[0];
    const [aj, am] = (von || erster).split('-').map(Number);
    const [ej, em] = (bis || `${heute.getFullYear()}-${String(heute.getMonth() + 1).padStart(2, '0')}`).split('-').map(Number);
    let keys: string[] = [];
    for (let j = aj, m = am; (j < ej || (j === ej && m <= em)) && keys.length < 240; m === 12 ? (j++, (m = 1)) : m++)
      keys.push(`${j}-${String(m).padStart(2, '0')}`);
    let eimer: (g: GameEntry) => string | null = ym;
    let woche = false;
    let labels: string[];
    if (keys.length <= 3) {
      // kurzer Zeitraum: Wochen statt Monate
      woche = true;
      const start = new Date(aj, am - 1, 1);
      const wd = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - (wochenStart === 'sonntag' ? (wd + 1) % 7 : wd));
      const monatsEnde = new Date(ej, em, 0);
      const ende = heute < monatsEnde ? new Date(heute.getFullYear(), heute.getMonth(), heute.getDate()) : monatsEnde;
      const tage: Date[] = [];
      for (const d = new Date(start); d <= ende; d.setDate(d.getDate() + 7)) tage.push(new Date(d));
      keys = tage.map((d) => String(d.getTime()));
      eimer = (g) => {
        const d = new Date(g.zeit_ms);
        const tag = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const k = tage.filter((x) => x.getTime() <= tag);
        return k.length ? String(k[k.length - 1].getTime()) : null;
      };
      const p2 = (n: number) => String(n).padStart(2, '0');
      labels = tage.map((d) => `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`);
    } else labels = keys.map((k) => `${k.slice(5, 7)}/${k.slice(0, 4)}`);
    const pro = new Map(keys.map((k) => [k, [] as GameEntry[]]));
    for (const g of games) pro.get(eimer(g) ?? '')?.push(g);
    const st = (g: GameEntry) => g.check?.status;
    const quote = (s: Status) =>
      keys.map((k) => {
        const ir = imRep(pro.get(k)!);
        return ir.length ? (100 * ir.filter((g) => st(g) === s).length) / ir.length : null;
      });
    const alleIr = imRep(games);
    const zaehl = (s: Status) => games.filter((g) => st(g) === s).length;
    const anteil = (s: Status) => (alleIr.length ? `${f0((100 * zaehl(s)) / alleIr.length)} %` : '');
    const tz = (ir: GameEntry[]) => ir.map(tiefe);
    const tiefen = keys.map((k) => {
      const ir = imRep(pro.get(k)!);
      return ir.length ? LC.mitte(tz(ir), mass) : null;
    });
    const tGes = alleIr.length ? f1k(LC.mitte(tz(alleIr), mass)!) : '0,0';
    const mt = (m: string) => (m ? LC.monatKurz(m, en, true) : '');
    const zr = von || bis ? `${mt(von) || t('lv.zrFrom')} – ${mt(bis) || t('lv.zrTo')}` : t('lv.zrAll');
    const einheit = woche ? t('lv.week') : t('lv.month');
    const vt = t('lv.vt', { e: einheit, zr });
    const common = { labels, xTitel: woche ? t('lv.xWeek') : t('lv.xMonth') };
    return [
      {
        titel: mass === 'median' ? t('lv.kDepthMed') : t('lv.kDepth'),
        wert: tGes,
        einheit: t('lv.moves'),
        werte: tiefen,
        farbe: 'var(--accent)',
        tip: t(mass === 'median' ? 'lv.tDepthMed' : 'lv.tDepth', { vt }),
        yEinheit: t('lv.moves'),
        null0: false,
        ...common,
      },
      { titel: t('lv.kGames'), wert: LC.tsd(games.length), werte: keys.map((k) => pro.get(k)!.length), farbe: 'var(--muted)', tip: t('lv.tGames', { e: einheit, zr }), yEinheit: t('lv.games'), ...common },
      { titel: t('lv.kDev'), wert: LC.tsd(zaehl('abweichung')), einheit: anteil('abweichung'), werte: quote('abweichung'), farbe: '#c62828', tip: t('lv.tDev', { vt }), yEinheit: '%', ...common },
      { titel: t('lv.kNov'), wert: LC.tsd(zaehl('neuerung')), einheit: anteil('neuerung'), werte: quote('neuerung'), farbe: '#2e7d32', tip: t('lv.tNov', { vt }), yEinheit: '%', ...common },
      { titel: t('lv.kEnd'), wert: LC.tsd(zaehl('ende')), einheit: anteil('ende'), werte: quote('ende'), farbe: '#1565c0', tip: t('lv.tEnd', { vt }), yEinheit: '%', ...common },
    ];
  });

  // ---------------------------------------------------------------- 1. Tiefe pro Monat
  const monate = $derived(LC.monate(partien));
  const tiefeMonat = $derived.by(() => {
    const balken = monate.map(([k, l]) => {
      const alle = l.map(tiefe);
      const v = LC.mitte(alle, mass)!;
      const label = LC.monatKurz(k, en);
      return { label, v, tip: t(mass === 'median' ? 'lv.depthTipMed' : 'lv.depthTip', { l: label, v: f1(v), n: alle.length }) };
    });
    const maxAlle = Math.max(1, ...monate.map(([, l]) => Math.max(LC.mitte(l.map(tiefe), 'mittel')!, LC.mitte(l.map(tiefe), 'median')!)));
    const zeilen = monate
      .map(([k, l]) => {
        const w = l.filter((g) => g.farbe === 'white').map(tiefe);
        const s = l.filter((g) => g.farbe === 'black').map(tiefe);
        return { name: monatLang(k), w, s, alle: l.map(tiefe) };
      })
      .reverse();
    return { balken: balken.slice(-24), max: Math.max(1, Math.ceil(maxAlle / 2) * 2), zeilen };
  });
  const fz = (v: number) => f1(v).replace(/0+$/, '').replace(/\.$/, '');

  // ---------------------------------------------------------------- 1b. Verlauf pro Monat
  const verlaufMonat = $derived.by(() => {
    const letzte = monate.slice(-24);
    const zeilen = letzte.map(([k, l]) => {
      const anz = l.length;
      const zahlen = ST.map(([s]) => l.filter((g) => g.check?.status === s).length);
      const name = LC.monatKurz(k, en);
      return {
        name: `${name} (${anz})`,
        anteile: zahlen.map((z) => z / anz),
        tips: zahlen.map((z, i) => t('lv.segTip', { name, lab: ST[i][1], z, n: anz, p: pct(z, anz) })),
        tab: { monat: monatLang(k), anz, zahlen },
      };
    });
    return zeilen.reverse(); // neueste oben
  });

  // ---------------------------------------------------------------- 2./3. Punkteausbeute
  function quote(liste: GameEntry[]) {
    const erg = liste.map(ownResult);
    const s = erg.filter((x) => x === 'S').length;
    const r = erg.filter((x) => x === 'R').length;
    const n = erg.filter((x) => x === 'N').length;
    const anz = s + r + n;
    return { s, r, n, anz, punkte: anz ? ((s + 0.5 * r) / anz) * 100 : 0, tiefen: liste.map(tiefe) };
  }
  const nachVerlauf = $derived.by(() => {
    const gruppen: [string, Status, string][] = [
      [t('lv.gDev'), 'abweichung', '#c62828'],
      [t('lv.gNov'), 'neuerung', '#2e7d32'],
      [t('lv.gEnd'), 'ende', '#1565c0'],
    ];
    const zeilen = gruppen.map(([name, s, farbe]) => ({ name, farbe, q: quote(partien.filter((g) => g.check?.status === s)) }));
    const balken = zeilen.filter((z) => z.q.anz).map((z) => ({ label: z.name.slice(2), v: z.q.punkte, tip: t('lv.scoreTip', { name: z.name.slice(2), p: f0(z.q.punkte), n: z.q.anz }) }));
    const farben = zeilen.filter((z) => z.q.anz).map((z) => z.farbe);
    return { zeilen, balken, farben, alle: quote(partien) };
  });
  const STUFEN: [number, number, string][] = [
    [0, 2, '0–2'],
    [3, 4, '3–4'],
    [5, 6, '5–6'],
    [7, 8, '7–8'],
    [9, 10, '9–10'],
    [11, 12, '11–12'],
    [13, 999, '13+'],
  ];
  const nachTiefe = $derived.by(() => {
    const zeilen: { name: string; anz: number; ant: number; q: ReturnType<typeof quote> }[] = [];
    const balken: { label: string; v: number; tip: string }[] = [];
    for (const [von, bis, name] of STUFEN) {
      const liste = partien.filter((g) => {
        const x = Math.trunc(tiefe(g));
        return von <= x && x <= bis;
      });
      if (!liste.length) continue;
      const q = quote(liste);
      zeilen.push({ name: t('lv.movesN', { s: name }), anz: liste.length, ant: (liste.length / partien.length) * 100, q });
      if (q.anz) balken.push({ label: name, v: q.punkte, tip: t('lv.scoreTip', { name: t('lv.movesN', { s: name }), p: f0(q.punkte), n: q.anz }) });
    }
    return { zeilen, balken };
  });

  // ---------------------------------------------------------------- 4. Zeitformat
  const nachFormat = $derived.by(() => {
    const reihe = [...LC.ZEITFORMATE.map(([, n]) => n), 'Sonstige'];
    const by = new Map<string, GameEntry[]>();
    for (const g of partien) {
      const f = LC.zeitformat(g);
      if (!by.has(f)) by.set(f, []);
      by.get(f)!.push(g);
    }
    const out: { name: string; anteile: number[]; tips: string[]; anz: number; zahlen: number[]; tiefen: number[]; punkte: number }[] = [];
    for (const f of reihe) {
      const l = by.get(f);
      if (!l?.length) continue;
      const anz = l.length;
      const zahlen = ST.map(([s]) => l.filter((g) => g.check?.status === s).length);
      const q = quote(l);
      out.push({
        name: fmtName(f),
        anteile: zahlen.map((z) => z / anz),
        tips: zahlen.map((z, i) => t('lv.segTip', { name: fmtName(f), lab: ST[i][1], z, n: anz, p: pct(z, anz) })),
        anz,
        zahlen,
        tiefen: q.tiefen,
        punkte: q.punkte,
      });
    }
    return out;
  });
  const depthHead = $derived(mass === 'median' ? t('lv.medDepth') : t('lv.avgDepth'));
</script>

<div class="bericht-tab" use:unsicher>
  {#if karten}
    <div class="karten">
      {#each karten as k, i (k.titel)}
        <KzCard {...k} leit={i === 0} />
      {/each}
    </div>
  {/if}

  <PartienStand n={partien.length} gesamt={imZr.length} fehlt={[['ps.rep', imZr.length - partien.length]]} />
  {#if !partien.length}
    <p class="muted">{t('lv.none')}</p>
  {:else}
    <GrafikTabelle id="lv-tiefe">
      {#snippet kopf()}{mass === 'median' ? t('lv.depthTitleMed') : t('lv.depthTitle')}<Help text={t('lv.depthHint')} />{/snippet}
      {#snippet grafik()}<Bars werte={tiefeMonat.balken} max={tiefeMonat.max} farben="#607d8b" fmt={fz} yTitel={t('lv.moves')} />{/snippet}
      {#snippet tabelle()}
      {#key run.bericht}
        <table use:sortable={t('lb.sortTip')}>
          <thead><tr><th>{t('lv.month')}</th><th>{t('ed.white')}</th><th>{t('ed.black')}</th><th>{t('lv.total')}</th></tr></thead>
          <tbody>
            {#each tiefeMonat.zeilen as z}
              <tr>
                <td>{z.name}</td>
                <td>{#if z.w.length}{one(z.w)} <span class="n">({z.w.length})</span>{:else}–{/if}</td>
                <td>{#if z.s.length}{one(z.s)} <span class="n">({z.s.length})</span>{:else}–{/if}</td>
                <td><b>{one(z.alle)}</b> <span class="n">({z.alle.length})</span></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/key}
      {/snippet}
    </GrafikTabelle>

    <GrafikTabelle id="lv-verlauf">
      {#snippet kopf()}{t('lv.courseTitle')}<Help text={t('lv.courseHint')} />{/snippet}
      {#snippet grafik()}
        <div class="legende">{#each ST as [, lab, f]}<i style="background:{f}"></i>{lab}{/each}</div>
        <Stacked zeilen={verlaufMonat} farben={ST.map(([, , f]) => f)} />
      {/snippet}
      {#snippet tabelle()}
      {#key run.bericht}
        <table use:sortable={t('lb.sortTip')}>
          <thead><tr><th>{t('lv.month')}</th><th>{t('lv.games')}</th><th>{t('lv.stDev')}</th><th>{t('lv.stNov')}</th><th>{t('lv.stEndShort')}</th></tr></thead>
          <tbody>
            {#each verlaufMonat as z}
              <tr>
                <td>{z.tab.monat}</td>
                <td>{z.tab.anz}</td>
                {#each z.tab.zahlen as n}<td>{n} <span class="n">({pct(n, z.tab.anz)} %)</span></td>{/each}
              </tr>
            {/each}
          </tbody>
        </table>
      {/key}
      {/snippet}
    </GrafikTabelle>

    <GrafikTabelle id="lv-ausbeute">
      {#snippet kopf()}{t('lv.scoreTitle')}<Help text={t('lv.scoreHint')} />{/snippet}
      {#snippet grafik()}<Bars werte={nachVerlauf.balken} max={100} farben={nachVerlauf.farben} fmt={(v) => f0(v) + ' %'} />{/snippet}
      {#snippet tabelle()}
    {#key run.bericht}
      <table use:sortable={t('lb.sortTip')}>
        <thead>
          <tr><th></th><th>{t('lv.games')}</th><th>{t('lv.wins')}</th><th>{t('lv.draws')}</th><th>{t('lv.losses')}</th><th>{t('lv.points')}</th><th>{depthHead}</th></tr>
        </thead>
        <tbody>
          {#each nachVerlauf.zeilen as z}
            <tr>
              <td><i class="dot" style="background:{z.farbe}"></i>{z.name}</td>
              <td>{z.q.anz}</td><td>{z.q.s}</td><td>{z.q.r}</td><td>{z.q.n}</td>
              <td><b>{f0(z.q.punkte)} %</b></td><td>{one(z.q.tiefen, '0.0')}</td>
            </tr>
          {/each}
          <tr>
            <td>{t('lb.all')}</td>
            <td>{nachVerlauf.alle.anz}</td><td>{nachVerlauf.alle.s}</td><td>{nachVerlauf.alle.r}</td><td>{nachVerlauf.alle.n}</td>
            <td><b>{f0(nachVerlauf.alle.punkte)} %</b></td><td>{one(nachVerlauf.alle.tiefen, '0.0')}</td>
          </tr>
        </tbody>
      </table>
    {/key}
      {/snippet}
    </GrafikTabelle>

    <GrafikTabelle id="lv-tiefe-ausbeute">
      {#snippet kopf()}{t('lv.depthScoreTitle')}<Help text={t('lv.depthScoreHint')} />{/snippet}
      {#snippet grafik()}<Bars werte={nachTiefe.balken} max={100} farben="#607d8b" fmt={(v) => f0(v) + ' %'} yTitel={t('lv.points')} />{/snippet}
      {#snippet tabelle()}
    {#key run.bericht}
      <table use:sortable={t('lb.sortTip')}>
        <thead>
          <tr><th></th><th>{t('lv.games')}</th><th>{t('lv.share')}</th><th>{t('lv.wins')}</th><th>{t('lv.draws')}</th><th>{t('lv.losses')}</th><th>{t('lv.points')}</th></tr>
        </thead>
        <tbody>
          {#each nachTiefe.zeilen as z}
            <tr>
              <td>{z.name}</td><td>{z.anz}</td><td data-s={z.ant.toFixed(3)}>{f0(z.ant)} %</td>
              <td>{z.q.s}</td><td>{z.q.r}</td><td>{z.q.n}</td><td><b>{f0(z.q.punkte)} %</b></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/key}
      {/snippet}
    </GrafikTabelle>

    <GrafikTabelle id="lv-format">
      {#snippet kopf()}{t('lv.tfTitle')}<Help text={t('lv.courseHint')} />{/snippet}
      {#snippet grafik()}
        <div class="legende">{#each ST as [, lab, f]}<i style="background:{f}"></i>{lab}{/each}</div>
        <Stacked zeilen={nachFormat.map((z) => ({ ...z, name: `${z.name} (${z.anz})` }))} farben={ST.map(([, , f]) => f)} />
      {/snippet}
      {#snippet tabelle()}
    {#key run.bericht}
      <table use:sortable={t('lb.sortTip')}>
        <thead>
          <tr><th>{t('lv.tf')}</th><th>{t('lv.games')}</th><th>{t('lv.stDev')}</th><th>{t('lv.stNov')}</th><th>{t('lv.stEndShort')}</th><th>{depthHead}</th><th>{t('lv.points')}</th></tr>
        </thead>
        <tbody>
          {#each nachFormat as z}
            <tr>
              <td>{z.name}</td><td>{z.anz}</td>
              {#each z.zahlen as n}<td>{n} <span class="n">({pct(n, z.anz)} %)</span></td>{/each}
              <td>{one(z.tiefen)}</td><td><b>{f0(z.punkte)} %</b></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/key}
      {/snippet}
    </GrafikTabelle>
  {/if}
</div>

<style>
  .karten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 8px;
    margin: 4px 0 8px;
  }
  .legende {
    font-size: 0.8rem;
    color: var(--muted);
    margin: 4px 0 16px;
  }
  .legende i {
    display: inline-block;
    width: 12px;
    height: 12px;
    vertical-align: middle;
    margin: 0 4px 0 16px;
  }
  .dot {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
    margin-right: 8px;
  }
  details summary {
    cursor: pointer;
    font-size: 0.85rem;
    color: var(--muted);
    margin: 4px 0;
  }
</style>

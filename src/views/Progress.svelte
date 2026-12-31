<script lang="ts">
  // Trainer › Fortschritt wie fortschritt_html im alten Programm: Kennzahlen, Lernstand je Datei / kritische
  // Stellungen / Taktik, Trainingsverlauf (blasse Säulen = nur aus „zuletzt“ geschätzt), Fällig in 30 Tagen,
  // Gelernt über die Zeit (stand_tage).
  import { t, i18n } from '../lib/i18n.svelte';
  import type { LoadedRep } from '../lib/repertoires';
  import * as TR from '../lib/trainer';
  import * as KR from '../lib/critical';
  import { loadTactics } from '../lib/tactics';
  import { get } from '../lib/db';
  import { Chess } from 'chessops/chess';
  import { parseSan } from 'chessops/san';
  import { makeUci } from 'chessops/util';
  import { normalizeMove } from 'chessops/chess';
  import { buildIndex, loadGames, checkGame, type GameEntry } from '../lib/games';
  import StapelSaeulen from '../lib/charts/StapelSaeulen.svelte';
  import MiniLines from '../lib/charts/MiniLines.svelte';

  let { reps, data }: { reps: LoadedRep[]; data: TR.TrainerData | null } = $props();
  const en = $derived(i18n.lang === 'en');

  const STUFEN: { id: TR.Stage; color: string }[] = [
    { id: 'neu', color: '#c5cad3' },
    { id: 'lern', color: '#e0a43a' },
    { id: 'kurz', color: '#a8d5ad' },
    { id: 'mittel', color: '#58a86f' },
    { id: 'sicher', color: '#1f6b41' },
  ];

  const karten = $derived(TR.buildCards(reps.map((r) => ({ name: r.name, color: r.color, games: r.games }))));
  // gelöschte Taktik-Aufgaben haben noch einen Lernstand, sind aber nie mehr dran
  let tkDa = $state.raw<Record<string, unknown> | null>(null);
  loadTactics().then((d) => (tkDa = d.aufgaben));
  const dabei = (k: string) => !k.startsWith('taktik|') || !tkDa || k.slice(7) in tkDa;
  let crit = $state.raw<KR.CriticalData>({ geprueft: {} });
  let stufe = $state<KR.Stufe>('mittel');
  let partien = $state.raw<GameEntry[]>([]);
  $effect(() => {
    KR.loadCritical().then((c) => (crit = c));
    get<KR.Stufe>('kr-stufe').then((s) => s && (stufe = s));
  });
  $effect(() => {
    const rs = reps;
    loadGames().then((g) => {
      const idx = buildIndex(rs);
      partien = Object.values(g.partien).map((e) => (e.check ? e : { ...e, check: checkGame(e, idx) }));
    });
  });

  /** tr_partien_vorkommen: wie oft jede Repertoire-Stellung in deinen Partien vorkam: [richtig, abgewichen] */
  const vork = $derived.by(() => {
    const aus = new Map<string, [number, number]>();
    for (const g of partien) {
      if (!g.check || !['abweichung', 'neuerung', 'ende'].includes(g.check.status) || !g.moves) continue;
      const r = g.check.halbzuege;
      const sans = g.moves.split(' ').filter(Boolean);
      const pos = Chess.default();
      for (let i = 0; i < Math.min(r + 1, sans.length); i++) {
        const m = parseSan(pos, sans[i]);
        if (!m) break;
        if (pos.turn === g.farbe) {
          const k = `${g.farbe}|${TR.epd(pos)}`;
          const kt = karten.get(k);
          if (kt) {
            const z = aus.get(k) ?? [0, 0];
            if (kt.loesung.includes(makeUci(normalizeMove(pos, m)))) z[0]++;
            else if (i === r) z[1]++;
            aus.set(k, z);
          }
        }
        pos.play(m);
      }
    }
    return aus;
  });

  type Zeile = { name: string; n: number; anz: Record<TR.Stage, number>; wdh: number; falsch: number; faellig: number; geuebt: number; inP: [number, number] | null };
  function zeile(name: string, schluessel: string[], vorkommen = true): Zeile {
    const anz: Record<TR.Stage, number> = { neu: 0, lern: 0, kurz: 0, mittel: 0, sicher: 0 };
    let wdh = 0;
    let falsch = 0;
    let faellig = 0;
    const inP: [number, number] = [0, 0];
    const jetzt = Date.now() / 1000;
    for (const k of schluessel) {
      const x = data?.karten[k];
      const kt = karten.get(k);
      anz[TR.stage(x, kt)]++;
      if (x) {
        wdh += (x.richtig ?? 0) + (x.falsch ?? 0);
        falsch += x.falsch ?? 0;
        if (dabei(k) && TR.istFaellig(x, kt, jetzt)) faellig++;
      }
      const v = vorkommen ? vork.get(k) : undefined;
      if (v) {
        inP[0] += v[0];
        inP[1] += v[1];
      }
    }
    return { name, n: schluessel.length, anz, wdh, falsch, faellig, geuebt: schluessel.length - anz.neu, inP: vorkommen ? inP : null };
  }

  const tk = $derived(data ? Object.keys(data.karten).filter((k) => k.startsWith('taktik|')) : []);
  const tab = $derived.by(() => {
    const dateien = new Map<string, { schwarz: boolean; name: string; ks: string[] }>();
    for (const [k, kt] of karten) {
      const id = `${kt.farbe !== 'white' ? 1 : 0}|${kt.datei}`;
      if (!dateien.has(id)) dateien.set(id, { schwarz: kt.farbe !== 'white', name: kt.datei, ks: [] });
      dateien.get(id)!.ks.push(k);
    }
    const sortiert = [...dateien.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const zeilenE = sortiert.map(([, d]) => zeile((d.schwarz ? '♚ ' : '♔ ') + d.name, d.ks));
    const alleE = zeile(t('fs.alleE'), [...karten.keys()]);
    const krit = zeile(t('fs.krit'), [...KR.visible(karten, crit, stufe).keys()]);
    const zTk = zeile(t('fs.taktik'), tk, false);
    return { zeilenE, alleE, krit, zTk };
  });

  const fz1 = (v: number) => (en ? v.toFixed(1) : v.toFixed(1).replace('.', ','));
  const pad = (n: number) => String(n).padStart(2, '0');
  const tagKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const kurz = (d: Date) => (en ? `${pad(d.getMonth() + 1)}/${pad(d.getDate())}` : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`);
  const vonKey = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  // --- Kennzahlen
  const kz = $derived.by(() => {
    const verlauf = data?.verlauf ?? {};
    const heute = tagKey(new Date());
    const vh = verlauf[heute] ?? {};
    let serie = 0;
    const tag = new Date();
    if (!(vh.rep || vh.tk)) tag.setDate(tag.getDate() - 1);
    for (;;) {
      const v = verlauf[tagKey(tag)] ?? {};
      if (!(v.rep || v.tk)) break;
      serie++;
      tag.setDate(tag.getDate() - 1);
    }
    return { heute: (vh.rep ?? 0) + (vh.tk ?? 0), serie };
  });

  // --- Trainingsverlauf
  const verl = $derived.by(() => {
    if (!data) return null;
    const verlauf = data.verlauf ?? {};
    const heute = tagKey(new Date());
    const seit = (data.verlauf_seit as string | undefined) || heute;
    const alt: Record<string, Record<string, number>> = {};
    for (const [k, x] of Object.entries(data.karten)) {
      const z = x.zuletzt;
      if (!z) continue;
      const tg = tagKey(new Date(z * 1000));
      if (tg >= seit) continue;
      const art = k.startsWith('taktik|') ? 'tk' : (x.partie as { t?: number } | undefined)?.t === z ? 'partie' : 'rep';
      (alt[tg] ??= {})[art] = (alt[tg][art] ?? 0) + 1;
    }
    const tageMit = [...new Set([...Object.keys(verlauf), ...Object.keys(alt)])].sort();
    if (!tageMit.length) return null;
    const heute0 = vonKey(heute);
    const vor = (n: number) => new Date(heute0.getFullYear(), heute0.getMonth(), heute0.getDate() - n);
    let erster = vonKey(tageMit[0] > tagKey(vor(364)) ? tageMit[0] : tagKey(vor(364)));
    if (erster > vor(13)) erster = vor(13);
    const tage: Date[] = [];
    for (let d = new Date(erster); d <= heute0; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) tage.push(d);
    const woechentlich = tage.length > 70;
    const gruppen: [Date, string[]][] = [];
    for (const tg of tage) {
      const schl = woechentlich ? new Date(tg.getFullYear(), tg.getMonth(), tg.getDate() - ((tg.getDay() + 6) % 7)) : tg;
      if (!gruppen.length || gruppen[gruppen.length - 1][0].getTime() !== schl.getTime()) gruppen.push([schl, []]);
      gruppen[gruppen.length - 1][1].push(tagKey(tg));
    }
    const werte: Record<'rep' | 'partie' | 'tk', number[]> = { rep: [], partie: [], tk: [] };
    let hell = -1;
    gruppen.forEach(([, liste], i) => {
      for (const a of ['rep', 'partie', 'tk'] as const)
        werte[a].push(
          liste.reduce((s, tg) => {
            const v = (verlauf[tg] && Object.keys(verlauf[tg]).length ? verlauf[tg] : alt[tg] ?? {}) as Record<string, number>;
            return s + (v[a] || 0);
          }, 0),
        );
      if (liste[0] < seit) hell = i;
    });
    // Leon 19.12.: Verlauf der Quote richtiger Züge (nur Tage mit Zählung „falsch“, also ab verlauf_seit)
    const quote: Record<'rep' | 'tk', (number | null)[]> = { rep: [], tk: [] };
    for (const [, liste] of gruppen) {
      for (const a of ['rep', 'tk'] as const) {
        let ges = 0;
        let fal = 0;
        for (const tg of liste) {
          const v = verlauf[tg];
          if (!v) continue;
          ges += v[a] || 0;
          fal += v[`${a}_f`] || 0;
        }
        quote[a].push(ges >= 3 ? (100 * (ges - fal)) / ges : null);
      }
    }
    const labels = gruppen.map(([s]) => (woechentlich ? t('fs.wocheAb') : '') + kurz(s));
    const seitD = vonKey(seit);
    const seitTxt = en ? seit : `${pad(seitD.getDate())}.${pad(seitD.getMonth() + 1)}.${seitD.getFullYear()}`;
    return { labels, werte, hell, woechentlich, seitTxt, quote };
  });

  // --- Fällig in den nächsten 30 Tagen
  const faellig = $derived.by(() => {
    const fE = new Array(31).fill(0);
    const fT = new Array(31).fill(0);
    if (data) {
      const h = new Date();
      const heute0 = new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() / 1000;
      const erlaubtT = new Set(tk);
      for (const [k, x] of Object.entries(data.karten)) {
        if (!karten.has(k) && !(erlaubtT.has(k) && dabei(k))) continue;
        const i = TR.geaendert(x, karten.get(k)) ? 0 : Math.max(0, Math.floor((TR.faelligAm(x) - heute0) / 86400));
        if (i <= 30) (k.startsWith('taktik|') ? fT : fE)[i]++;
      }
    }
    const h = new Date();
    const labels = [t('fs.heute'), ...Array.from({ length: 30 }, (_, i) => kurz(new Date(h.getFullYear(), h.getMonth(), h.getDate() + i + 1)))];
    return { fE, fT, labels };
  });

  // --- Gelernt über die Zeit
  const stand = $derived.by(() => {
    const st = (data?.stand_tage ?? {}) as Record<string, { e: number; es: number; t: number; ts: number }>;
    const tg = Object.keys(st).sort().slice(-120);
    return { tg, st, labels: tg.map((x) => kurz(vonKey(x))) };
  });

  const quote = (z: Zeile) => (z.wdh ? `${Math.round((100 * (z.wdh - z.falsch)) / z.wdh)} %` : '–');
  const schnitt = (z: Zeile) => (z.geuebt ? fz1(z.wdh / z.geuebt) : '–');
  const pct = (a: number, g: number) => (100 * a) / (g || 1);
</script>

{#snippet balken(anz: Record<TR.Stage, number>)}
  {@const ges = Object.values(anz).reduce((a, b) => a + b, 0) || 1}
  <div class="sbar">
    {#each STUFEN as s}{#if anz[s.id]}<i style:width="{pct(anz[s.id], ges).toFixed(2)}%" style:background={s.color} title="{t(`pr.${s.id}` as never)}: {anz[s.id]} ({Math.round(pct(anz[s.id], ges))} %) – {t((s.id === "sicher" ? "fs.sicherST" : `fs.${s.id}T`) as never)}"></i>{/if}{/each}
  </div>
{/snippet}

{#snippet trZeile(z: Zeile, klasse = '')}
  <tr class={klasse}>
    <td>{z.name}</td><td>{z.n}</td><td class="bar">{@render balken(z.anz)}</td>
    <td>{z.geuebt}</td><td>{z.anz.sicher}</td><td>{z.faellig}</td><td>{z.wdh}</td><td>{schnitt(z)}</td><td>{quote(z)}</td>
    <td>{#if z.inP}{z.inP[0]}{#if z.inP[1]} <span class="klein" title={t('fs.davonAbgew')}>/ {z.inP[1]}✗</span>{/if}{:else}–{/if}</td>
  </tr>
{/snippet}

<div class="fs">
  <div class="kz">
    <div class="gk"><b>{tab.alleE.geuebt} / {tab.alleE.n}</b><span>{t('fs.kzE')}</span></div>
    <div class="gk"><b>{tab.alleE.anz.sicher}</b><span>{t('fs.kzES')}</span></div>
    <div class="gk"><b>{tab.zTk.geuebt} / {tab.zTk.n}</b><span>{t('fs.kzT')}</span></div>
    <div class="gk"><b>{kz.heute}</b><span>{t('fs.kzHeute')}</span></div>
    <div class="gk" title={t('fs.kzSerieT')}><b>{kz.serie}</b><span>{t('fs.kzSerie')}</span></div>
  </div>

  <h3>{t('fs.lernstand')}</h3>
  <div class="gk fs-w">
    <table class="fs-t">
      <thead>
        <tr>
          <th>{t('fs.bereich')}</th>
          <th title={t('fs.anzahlT')}>{t('fs.anzahl')}</th>
          <th style="text-align:left">{t('fs.lernstand')}</th>
          <th title={t('fs.geuebtT')}>{t('fs.geuebt')}</th>
          <th title={t('fs.sicherT')}>{t('fs.sicher')}</th>
          <th>{t('fs.faellig')}</th>
          <th title={t('fs.wdhT')}>{t('fs.wdh')}</th>
          <th title={t('fs.schnittT')}>{t('fs.schnitt')}</th>
          <th title={t('fs.richtigT')}>{t('fs.richtig')}</th>
          <th title={t('fs.inPT')}>{t('fs.inP')}</th>
        </tr>
      </thead>
      <tbody>
        {#each tab.zeilenE as z}{@render trZeile(z)}{/each}
        {#if tab.zeilenE.length > 1}{@render trZeile(tab.alleE, 'summe')}{/if}
        {#if tab.krit.n}{@render trZeile(tab.krit)}{/if}
        {@render trZeile(tab.zTk)}
      </tbody>
    </table>
  </div>
  <div class="leg" style="margin-top:8px">
    {#each STUFEN as s}<span title={t((s.id === "sicher" ? "fs.sicherST" : `fs.${s.id}T`) as never)}><i style:background={s.color}></i>{t(`pr.${s.id}` as never)}</span>{/each}
  </div>

  <h3>{t('fs.verlauf')} <span class="klein" style="font-weight:400">{verl?.woechentlich ? t('fs.jeWoche') : t('fs.jeTag')}</span></h3>
  <div class="gk">
    {#if verl}
      <StapelSaeulen
        labels={verl.labels}
        serien={[
          { name: t('fs.sRep'), color: '#2f6fd6', werte: verl.werte.rep },
          { name: t('fs.sPartie'), color: '#8fb3ea', werte: verl.werte.partie },
          { name: t('fs.taktik'), color: '#e0a43a', werte: verl.werte.tk },
        ]}
        einheit={t('fs.wdhE')}
        hellBis={verl.hell}
        leer={t('fs.keineDaten')}
      />
      {#if verl.hell >= 0}<div class="klein" style="margin-top:4px">{t('fs.blass', { d: verl.seitTxt })}</div>{/if}
      {#if verl.quote.rep.some((x) => x !== null) || verl.quote.tk.some((x) => x !== null)}
        <div class="t" style="margin-top:16px"><b>{t('fs.quoteVerlauf')}</b> <span class="klein">{t('fs.quoteVerlaufT')}</span></div>
        <MiniLines
          labels={verl.labels}
          serien={[
            { name: t('fs.eroeff'), color: '#2f6fd6', werte: verl.quote.rep },
            { name: t('fs.taktik'), color: '#e0a43a', werte: verl.quote.tk },
          ]}
          einheit="%"
          breite={720}
          hoehe={150}
          fmt={(v) => Math.round(v) + ' %'}
        />
      {/if}
    {:else}
      <StapelSaeulen labels={[]} serien={[]} leer={t('fs.keineDaten')} />
    {/if}
  </div>

  <div class="grafiken" style="margin-top:16px">
    <div class="gk">
      <div class="t"><b>{t('fs.faellig30')}</b></div>
      <StapelSaeulen
        labels={faellig.labels}
        serien={[
          { name: t('fs.eroeff'), color: '#2f6fd6', werte: faellig.fE },
          { name: t('fs.taktik'), color: '#e0a43a', werte: faellig.fT },
        ]}
        einheit={t('fs.faelligE')}
        breite={600}
        leer={t('fs.keineDaten')}
      />
    </div>
    <div class="gk">
      <div class="t"><b>{t('fs.gelernt')}</b></div>
      {#if stand.tg.length >= 2}
        <MiniLines
          serien={[
            { name: t('fs.lEG'), color: '#8fb3ea', werte: stand.tg.map((x) => stand.st[x].e) },
            { name: t('fs.lES'), color: '#2f6fd6', werte: stand.tg.map((x) => stand.st[x].es) },
            { name: t('fs.lTG'), color: '#e0a43a', werte: stand.tg.map((x) => stand.st[x].t) },
          ]}
          labels={stand.labels}
          hoehe={170}
          breite={600}
          yNull
        />
      {:else}
        <div class="klein leer">{t('fs.abHeute')}</div>
      {/if}
    </div>
  </div>
</div>

<style>
  .fs { padding: 4px 0 32px; }
  .fs h3 { font-size: 15px; margin: 32px 0 8px; }
  .gk { border-top: 1px solid var(--line); padding: 8px 2px; }
  .kz { display: flex; gap: 8px; flex-wrap: wrap; }
  .kz > div { padding: 8px 16px; min-width: 140px; }
  .kz b { display: block; font-size: 17px; font-variant-numeric: tabular-nums; }
  .kz span { font-size: 12px; color: var(--muted); }
  .fs-w { padding: 0; overflow-x: auto; }
  table.fs-t { border-collapse: collapse; width: 100%; font-size: 13px; }
  table.fs-t th { font-weight: 600; font-size: 12px; color: var(--muted); text-align: right; padding: 6px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  table.fs-t th:first-child, table.fs-t td:first-child { text-align: left; }
  table.fs-t td { padding: 5px 8px; border-bottom: 1px solid var(--line); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  table.fs-t tr.summe td { font-weight: 650; border-top: 1px solid var(--muted); }
  table.fs-t td.bar { width: 38%; min-width: 180px; }
  .sbar { display: flex; height: 14px; border-radius: 4px; overflow: hidden; background: var(--line); }
  .sbar i { display: block; height: 100%; }
  .grafiken { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); gap: 16px; }
  .t { margin-bottom: 8px; }
  .klein { font-size: 12px; color: var(--muted); }
  .leer { padding: 32px 0; text-align: center; }
  .leg { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--muted); }
  .leg i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
</style>

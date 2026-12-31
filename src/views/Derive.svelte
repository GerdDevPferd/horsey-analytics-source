<script lang="ts">
  import { starte } from '../lib/prozesse.svelte';
  // Repertoire › Ableiten wie seite_ableiten + ab_html im alten Programm.
  import { onMount } from 'svelte';
  import { t, i18n, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { lichess } from '../lib/lichess.svelte';
  import { folder, exportSchreiben } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import { ask } from '../lib/dialog.svelte';
  import Menu from '../lib/Menu.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import * as D from '../lib/derive';
  import * as M from '../lib/merge';

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const en = $derived(i18n.lang === 'en');
  const vorMonaten = (n: number) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - n + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  interface Laden {
    name: string;
    plattform?: 'lichess' | 'chesscom';
    anzahl: number;
    tempi: string[];
    von: string;
    bis: string;
  }
  let accounts = $state.raw<Record<string, D.Account>>({});
  let sel = $state('');
  let ld = $state<Laden>({ name: '', plattform: 'lichess', anzahl: 500, tempi: ['blitz', 'rapid'], von: vorMonaten(12), bis: '' });
  let s = $state<D.DSettings>({ ...D.DEFAULTS });
  let sEin = $state<D.DSettings>({ ...D.DEFAULTS });
  let zrOffen = $state(false);
  let loading = $state(false);
  let progress = $state('');
  let error = $state('');
  let meldung = $state('');
  let ctrl: AbortController | null = null;

  onMount(async () => {
    accounts = await D.loadAccounts();
    const st = await get<{ s: D.DSettings; sel: string }>('derive-settings');
    if (st) {
      s = { ...D.DEFAULTS, ...st.s };
      sel = st.sel;
    }
    sEin = { ...s };
    const l = await get<Laden>('derive-load');
    if (l) ld = { ...ld, ...l };
    else if (sel && accounts[sel]) ld.name = accounts[sel].name;
  });
  const saveSettings = () => set('derive-settings', { s: $state.snapshot(s), sel });

  const acc = $derived(accounts[sel] ?? null);
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monat = (ym: string) => {
    const m = /^(\d{4})-(\d{2})$/.exec(ym);
    return m ? `${(en ? MON_EN : MON)[+m[2] - 1]} ${m[1]}` : '';
  };
  const zrKurz = $derived(ld.von || ld.bis ? `${monat(ld.von) || t('ab.anfang')} – ${monat(ld.bis) || t('ab.heute')}` : t('gm.all'));
  /** steht neben dem zugeklappten „Mehr Einstellungen“ */
  const abweichend = $derived([
    ld.anzahl !== 500 && `${t('ab.letzte')} ${ld.anzahl} ${t('rp.games')}`,
    [...ld.tempi].sort().join() !== 'blitz,rapid' && (ld.tempi.join(', ') || t('gm.all')),
    (ld.von !== vorMonaten(12) || !!ld.bis) && `${t('ab.zeitraum')}: ${zrKurz}`,
    s.anteil !== D.DEFAULTS.anteil && `${t('ab.anteil')} ${s.anteil} %`,
    s.min !== D.DEFAULTS.min && `${t('ab.mindestens')} ${s.min} ${t('rp.games')}`,
    s.abdeckung !== D.DEFAULTS.abdeckung && `${t('ab.abdeckung')} ${s.abdeckung} %`,
    s.tiefe !== D.DEFAULTS.tiefe && `${t('ab.tiefe')} ${s.tiefe}`,
    s.gewichtet && t('ab.gewKurz', { n: s.halbwert }),
  ]);

  async function load() {
    error = '';
    meldung = '';
    loading = true;
    ctrl = new AbortController();
    const q = { anzahl: Math.min(D.MAX_GAMES, Math.max(50, Math.round(ld.anzahl) || 500)), tempi: [...ld.tempi], von: ld.von, bis: ld.bis };
    await set('derive-load', $state.snapshot(ld));
    const store = async (a: D.Account) => {
      accounts = { ...accounts, [D.kontoKey(a)]: { ...a, spiele: [...a.spiele] } };
      await D.saveAccounts(accounts);
    };
    const c = ctrl;
    const pr = starte(t('pr.ableiten', { n: ld.name.trim() }), () => c.abort());
    try {
      const fort = (n: number) => pr.status((progress = t('ab.progress', { n, max: q.anzahl })));
      const a = ld.plattform === 'chesscom' ? await D.fetchAccountChesscom(ld.name.trim(), q, ctrl.signal, fort, store) : await D.fetchAccount(ld.name.trim(), q, lichess.token, ctrl.signal, fort, store);
      if (!a.spiele.length) throw new Error(t('ab.noGames'));
      pr.fertig(t('ab.progress', { n: a.spiele.length, max: q.anzahl }));
      await store(a);
      if (a.fehlend) error = t('ab.fehlt', { m: a.fehlend.join(', ') });
      sel = D.kontoKey(a);
      saveSettings();
    } catch (e) {
      const m = (e as Error).message;
      error = m === 'name' ? t('ab.badName') : m === 'notfound' ? t('ab.notFound') : m;
      if ((e as Error).name === 'AbortError') pr.fertig(t('pr.abgebrochen'));
      else pr.fehler(error);
    } finally {
      loading = false;
      progress = '';
      ctrl = null;
    }
  }
  async function remove(k: string) {
    const nm = accounts[k]?.name.replace(/[^A-Za-z0-9_-]/g, '') ?? k;
    if (!(await ask(t('ab.loeschenFrage', { n: nm }), t('ab.delete')))) return;
    const { [k]: _, ...rest } = accounts;
    accounts = rest;
    await D.saveAccounts(rest);
    if (sel === k) sel = '';
    saveSettings();
  }
  function waehle(k: string) {
    sel = k;
    ld.name = accounts[k].name;
    ld.plattform = accounts[k].plattform === 'chesscom' ? 'chesscom' : 'lichess';
    saveSettings();
  }
  function anwenden(e: SubmitEvent) {
    e.preventDefault();
    const z = (v: number, max: number, std: number) => Math.max(1, Math.min(max, Math.round(Number(v)) || std));
    s = { anteil: z(sEin.anteil, 100, 25), min: z(sEin.min, 100, 3), abdeckung: z(sEin.abdeckung, 100, 80), tiefe: z(sEin.tiefe, 100, 15), gewichtet: !!sEin.gewichtet, halbwert: z(sEin.halbwert, 120, 12) };
    sEin = { ...s };
    saveSettings();
  }
  function standard(e: MouseEvent) {
    e.preventDefault();
    s = { ...D.DEFAULTS };
    sEin = { ...s };
    saveSettings();
  }
  function zr(n: number) {
    ld.von = n ? vorMonaten(n) : '';
    ld.bis = '';
  }

  async function speichern(white: boolean) {
    if (!acc) return;
    const name = `Derived ${acc.name.replace(/[^A-Za-z0-9_-]/g, '')} ${white ? 'White' : 'Black'} ${new Date().toISOString().slice(0, 10)}.pgn`;
    meldung = '✓ ' + (await exportSchreiben('Derived Repertoires', name, D.pgn(acc, white, $state.snapshot(s), en)));
  }
  async function toMerger(white: boolean) {
    if (!acc) return;
    const reps = (await loadAll()).filter((r) => r.color === (white ? 'white' : 'black'));
    const old = await M.loadInput();
    const target = reps.find((r) => r.file.path === old?.target)?.file.path ?? reps[0]?.file.path ?? old?.target ?? '';
    await M.saveInput({ name: `${acc.name} ${white ? t('ed.white') : t('ed.black')} (${t('ab.derived')})`, pgn: D.pgn(acc, white, $state.snapshot(s), en), target });
    location.hash = '#merger';
  }

  // je Farbe Baum, Linien, Stellungen; Tabellen sortierbar (TABELLEN_SORT_SKRIPT)
  type SortK = 'linie' | 'n' | 'w' | 'p';
  let sortW = $state<{ k: SortK; ab: boolean }>({ k: 'n', ab: true });
  let sortB = $state<{ k: SortK; ab: boolean }>({ k: 'n', ab: true });
  const farben = $derived.by(() => {
    if (!acc) return [];
    return [true, false].map((white) => {
      const baum = D.tree(acc.spiele, white, s);
      return { white, baum, lines: D.lines(baum), stell: D.stellungenAmZug(baum) };
    });
  });
  function sortiert(l: D.DLine[], so: { k: SortK; ab: boolean }) {
    const v = (x: D.DLine): number | string => (so.k === 'linie' ? D.sansOfLine(x).join(' ') : so.k === 'p' ? (x.p ?? -1) : x[so.k]);
    return [...l].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number);
      return so.ab ? -c : c;
    });
  }
  function sortSetzen(white: boolean, k: SortK) {
    const so = white ? sortW : sortB;
    const neu = { k, ab: so.k === k ? !so.ab : k !== 'linie' };
    if (white) sortW = neu;
    else sortB = neu;
  }
  const pfeil = (so: { k: SortK; ab: boolean }, k: SortK) => (so.k === k ? (so.ab ? '▼' : '▲') : '');
  function zuege(l: D.DLine) {
    let nr = 1;
    let weiss = true;
    return l.weg.map((c, i) => {
      const s_ = (weiss ? `${nr}.` : i === 0 ? `${nr}…` : '') + c.san;
      if (!weiss) nr++;
      weiss = !weiss;
      return { s: s_, eigen: c.eigen, tip: `${c.n} ${t('rp.games')}, ${D.rund(c.a * 100)} %` };
    });
  }
  const datum = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const sortiertNachZeit = $derived(Object.entries(accounts).sort((a, b) => b[1].zeit - a[1].zeit));
</script>

<div class="ab-mehr">
<form class="kopf" onsubmit={(e) => { e.preventDefault(); if (!loading) load(); }}>
  <select bind:value={ld.plattform} title={t('ab.plattformT')}><option value="lichess">Lichess</option><option value="chesscom">Chess.com</option></select>
  {t('ab.name')} <input bind:value={ld.name} class="name" required />
  {#if loading}<button type="button" onclick={() => ctrl?.abort()}>{t('pg.cancel')}</button>
  {:else}<button class="primary">{t('ab.load')}</button>{/if}
</form>
  <Mehr {abweichend}>
    <div class="ab-e">
  {t('ab.letzte')} <input type="number" bind:value={ld.anzahl} min="50" max={D.MAX_GAMES} step="50" class="anz" /> {t('rp.games')}
  <span class="klein">{#each D.TEMPI as x}<label><input type="checkbox" checked={ld.tempi.includes(x)} onchange={() => (ld.tempi = ld.tempi.includes(x) ? ld.tempi.filter((y) => y !== x) : [...ld.tempi, x])} /> {x}</label> {/each}</span>
  <Menu label={`${t('ab.zeitraum')}: ${zrKurz}`} title={t('ab.zeitraumT')} bind:open={zrOffen}>
    <div class="menue">
      <div title={t('ab.leerT')}>{t('ab.from')} <input type="month" aria-label={t('ab.from')} bind:value={ld.von} /> {t('ab.to')} <input type="month" aria-label={t('ab.to')} bind:value={ld.bis} /></div>
      <span class="klein">{t('ab.schnell')}: <a href="#derive" onclick={(e) => { e.preventDefault(); zr(12); }}>12 {t('ab.monate')}</a> ·
        <a href="#derive" onclick={(e) => { e.preventDefault(); zr(6); }}>6 {t('ab.monate')}</a> ·
        <a href="#derive" onclick={(e) => { e.preventDefault(); zr(0); }}>{t('ab.alles')}</a></span>
    </div>
  </Menu>
    </div>
<form class="ab-e" onsubmit={anwenden}>
  <label title={t('ab.anteilTip')}>{t('ab.anteil')} <input type="number" bind:value={sEin.anteil} min="1" max="100" /> %</label>
  <label title={t('ab.minTip')}>{t('ab.mindestens')} <input type="number" bind:value={sEin.min} min="1" max="100" /> {t('rp.games')}</label>
  <label title={t('ab.abdeckungTip')}>{t('ab.abdeckung')} <input type="number" bind:value={sEin.abdeckung} min="1" max="100" /> % {t('ab.abdeckungW')}</label>
  <label>{t('ab.tiefe')} <input type="number" bind:value={sEin.tiefe} min="1" max="30" /></label>
  <label title={t('ab.gewTip')}><input type="checkbox" bind:checked={sEin.gewichtet} /> {t('ab.gew')}</label>
  <label><input type="number" bind:value={sEin.halbwert} min="1" max="120" /> {t('ab.monate')}</label>
  <button>{t('rs.anwenden')}</button> <a href="#derive" class="klein" onclick={standard}>{t('ab.standard')}</a>
</form>
  </Mehr>
  {#if meldung}<span class="klein voll">{meldung}</span>{/if}
</div>

<div class="inhalt">
  {#if sortiertNachZeit.length}
    <div class="gchips">
      <span class="klein">{t('ab.gespeichert')}</span>
      {#each sortiertNachZeit as [k, a] (k)}
        <span class="gchip" class:akt={k === sel}>
          <button class="link" title={`${t('ab.stand')} ${datum(a.zeit)} · ${a.spiele.length} ${t('rp.games')}`} onclick={() => waehle(k)}>{a.name}{a.plattform === 'chesscom' ? ' (Chess.com)' : ''}</button>
          <button class="x" title={t('ab.delete')} onclick={() => remove(k)}>×</button>
        </span>
      {/each}
    </div>
  {/if}
  {#if loading}<p class="klein">{progress || t('ab.lade')}</p>{/if}
  {#if error}<div class="fehler">{error}</div>{/if}
  {#if !acc || loading}
    {#if !sortiertNachZeit.length && !loading}<p class="klein">{t('ab.hint')}</p>{/if}
  {:else}
    {@const q = acc.quelle}
    <h3>{acc.name} <span class="klein">· {t('ab.stand')} {datum(acc.zeit)} · {acc.spiele.length} {t('rp.games')}{q?.tempi?.length ? ' · ' + q.tempi.join(', ') : ''}</span></h3>
    {#each farben as f (f.white)}
      {@const so = f.white ? sortW : sortB}
      <details open>
        <summary>
          <b>{f.white ? '♔' : '♚'} {t(f.white ? 'ab.mitWeiss' : 'ab.mitSchwarz', { n: acc.name })}</b>
          <span class="klein">{f.baum.n} {t('rp.games')} · {f.lines.length} {t('ab.linien')} · {f.stell} {t('ab.stellAmZug')}</span>
          {#if f.lines.length}
            <button title={t('ab.speichernT')} onclick={(e) => { e.preventDefault(); speichern(f.white); }}>{t('ab.speichern')}</button>
            <button title={t('ab.mergerT')} disabled={folder.status !== 'ready'} onclick={(e) => { e.preventDefault(); toMerger(f.white); }}>{t('ab.toMerger')}</button>
          {/if}
        </summary>
        {#if !f.lines.length}
          <p class="klein">{t('ab.keineLinie')}</p>
        {:else}
          <div class="wrap">
            <table>
              <thead>
                <tr>
                  <th class="click" onclick={() => sortSetzen(f.white, 'linie')}>{t('ab.line')}{pfeil(so, 'linie')}</th>
                  <th class="click num" title={t('ab.partienT')} onclick={() => sortSetzen(f.white, 'n')}>{t('rp.games')}{pfeil(so, 'n')}</th>
                  <th class="click num" title={t('ab.probTip')} onclick={() => sortSetzen(f.white, 'w')}>{t('ab.prob')}{pfeil(so, 'w')}</th>
                  <th class="click num" title={t('ab.punkteT')} onclick={() => sortSetzen(f.white, 'p')}>{t('rp.points')}{pfeil(so, 'p')}</th>
                </tr>
              </thead>
              <tbody>
                {#each sortiert(f.lines, so) as l}
                  <tr class="klick" onclick={() => openInAnalysis(START, l.weg.map((c) => c.u), l.weg.length, '', !f.white)}>
                    <td class="linie">{#each zuege(l) as z, i}{#if i}{' '}{/if}<span title={z.tip}>{#if z.eigen}<b>{zz(z.s)}</b>{:else}{zz(z.s)}{/if}</span>{/each}</td>
                    <td class="num">{l.n}</td>
                    <td class="num">{D.prozText(l.w, en)}</td>
                    <td class="num">{l.p === null ? '–' : D.rund(l.p * 100) + ' %'}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {/if}
      </details>
    {/each}
  {/if}
</div>

<style>
  /* das Formular selbst ohne Kasten: das Regler-Symbol steht so in derselben Zeile */
  .kopf { display: contents; }
  .name { width: 150px; }
  .anz { width: 80px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .klein label { margin-right: 8px; }
  .menue { display: flex; flex-direction: column; gap: 8px; min-width: 340px; }
  .ab-mehr { display: flex; flex-wrap: wrap; gap: 8px 8px; align-items: center; padding: 2px 0; font-size: 13px; }
  .voll { order: 4; flex: 1 1 100%; }
  .ab-e { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding: 4px 0 8px; font-size: 13px; }
  .ab-e input[type='number'] { width: 58px; }
  .ab-e label { white-space: nowrap; }
  .inhalt { padding: 4px 0 16px; }
  .gchips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 4px 0 8px; }
  .gchip { display: inline-flex; align-items: center; gap: 2px; border: 1px solid var(--line); border-radius: 14px; padding: 1px 4px 1px 10px; font-size: 13px; }
  .gchip.akt { background: var(--accent-soft); border-color: var(--accent); }
  .link { border: none; background: none; padding: 0; color: var(--accent); cursor: pointer; }
  .x { border: none; background: none; color: var(--muted); font-size: 14px; padding: 0 4px; }
  .fehler { background: #fde7e7; border: 1px solid #e08080; padding: 8px 16px; border-radius: 6px; color: #222; }
  h3 { font-size: 16px; margin: 8px 0 4px; }
  details { margin-top: 16px; }
  summary { cursor: pointer; }
  summary button { margin-left: 8px; font-size: 12px; padding: 1px 8px; }
  .wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  th { text-align: left; color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--line); padding: 4px 6px; white-space: nowrap; }
  th.click { cursor: pointer; user-select: none; }
  td { padding: 3px 6px; border-bottom: 1px solid var(--line); }
  td.linie { min-width: 320px; }
  tr.klick { cursor: pointer; }
  tr.klick:hover td { background: var(--accent-soft); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>

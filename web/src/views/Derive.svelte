<script lang="ts">
  import { onMount } from 'svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { lichess } from '../lib/lichess.svelte';
  import { folder } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import * as D from '../lib/derive';
  import * as M from '../lib/merge';
  import { moveText } from '../lib/check';

  let accounts = $state.raw<Record<string, D.Account>>({});
  let sel = $state('');
  let name = $state('');
  let anzahl = $state(2000);
  let tempi = $state<string[]>(['blitz', 'rapid', 'classical']);
  let von = $state('');
  let bis = $state('');
  let s = $state<D.DSettings>({ ...D.DEFAULTS });
  let white = $state(true);
  let loading = $state(false);
  let progress = $state('');
  let error = $state('');
  let ctrl: AbortController | null = null;

  onMount(async () => {
    accounts = await D.loadAccounts();
    const st = await get<{ s: D.DSettings; sel: string }>('derive-settings');
    if (st) {
      s = { ...D.DEFAULTS, ...st.s };
      sel = st.sel;
    }
    if (!accounts[sel]) sel = Object.keys(accounts)[0] ?? '';
  });
  const saveSettings = () => set('derive-settings', { s: $state.snapshot(s), sel });

  const acc = $derived(accounts[sel] ?? null);
  const tree = $derived(acc ? D.tree(acc.spiele, white, s) : null);
  const lines = $derived(tree ? D.lines(tree) : []);
  const nWhite = $derived(acc ? acc.spiele.filter((g) => g.w).length : 0);

  async function load() {
    error = '';
    loading = true;
    ctrl = new AbortController();
    const q = { anzahl: Math.min(D.MAX_GAMES, Math.max(1, anzahl)), tempi: [...tempi], von, bis };
    const store = async (a: D.Account) => {
      accounts = { ...accounts, [a.name.toLowerCase()]: { ...a, spiele: [...a.spiele] } };
      await D.saveAccounts(accounts);
    };
    try {
      const a = await D.fetchAccount(name.trim(), q, lichess.token, ctrl.signal, (n) => (progress = t('ab.progress', { n, max: q.anzahl })), store);
      if (!a.spiele.length) throw new Error(t('ab.noGames'));
      await store(a);
      sel = a.name.toLowerCase();
      saveSettings();
    } catch (e) {
      const m = (e as Error).message;
      error = m === 'name' ? t('ab.badName') : m === 'notfound' ? t('ab.notFound') : m;
    } finally {
      loading = false;
      progress = '';
      ctrl = null;
    }
  }
  async function remove() {
    const { [sel]: _, ...rest } = accounts;
    accounts = rest;
    await D.saveAccounts(rest);
    sel = Object.keys(rest)[0] ?? '';
  }
  function toggle(x: string) {
    tempi = tempi.includes(x) ? tempi.filter((y) => y !== x) : [...tempi, x];
  }
  function download() {
    if (!acc) return;
    const blob = new Blob([D.pgn(acc, white, $state.snapshot(s), i18n.lang === 'en')], { type: 'application/x-chess-pgn' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Derived ${acc.name.replace(/[^A-Za-z0-9_-]/g, '')} ${white ? 'White' : 'Black'} ${new Date().toISOString().slice(0, 10)}.pgn`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function toMerger() {
    if (!acc) return;
    const reps = (await loadAll()).filter((r) => r.color === (white ? 'white' : 'black'));
    const old = await M.loadInput();
    const target = reps.find((r) => r.file.path === old?.target)?.file.path ?? reps[0]?.file.path ?? '';
    await M.saveInput({ name: `${acc.name} ${white ? t('ed.white') : t('ed.black')} (${t('ab.derived')})`, pgn: D.pgn(acc, white, $state.snapshot(s), i18n.lang === 'en'), target });
    location.hash = '#merger';
  }
  const pc = (x: number) => (x * 100).toLocaleString(navigator.language, { maximumFractionDigits: x < 0.1 ? 1 : 0 }) + ' %';
</script>

<section class="panel form">
  <label>Lichess <input bind:value={name} placeholder={t('gm.name')} size="14" /></label>
  <label title={t('ab.maxTip')}>{t('ab.max')} <input type="number" min="1" max={D.MAX_GAMES} step="100" bind:value={anzahl} class="n" /></label>
  <span class="tempi">{#each D.TEMPI as x}<label class="small"><input type="checkbox" checked={tempi.includes(x)} onchange={() => toggle(x)} /> {x}</label>{/each}</span>
  <label class="small">{t('ab.from')} <input type="month" bind:value={von} /></label>
  <label class="small">{t('ab.to')} <input type="month" bind:value={bis} /></label>
  {#if loading}<button onclick={() => ctrl?.abort()}>{t('pg.cancel')}</button> <span class="muted small">{progress}</span>
  {:else}<button class="primary" onclick={load} disabled={!name.trim()}>{t('ab.load')}</button>{/if}
  {#if error}<span class="error small">{error}</span>{/if}
</section>

{#if Object.keys(accounts).length}
  <section class="panel">
    <div class="row">
      <select bind:value={sel} onchange={saveSettings}>
        {#each Object.entries(accounts) as [k, a]}<option value={k}>{a.name} · {a.spiele.length} {t('rp.games')}{a.fertig ? '' : ' …'}</option>{/each}
      </select>
      <button class="x" title={t('ab.delete')} onclick={remove}>×</button>
      <span class="seg">
        <button class:active={white} onclick={() => (white = true)}>♔ {t('ed.white')} ({nWhite})</button>
        <button class:active={!white} onclick={() => (white = false)}>♚ {t('ed.black')} ({acc ? acc.spiele.length - nWhite : 0})</button>
      </span>
    </div>
    <div class="row small">
      <label title={t('ab.anteilTip')}>{t('ab.anteil')} <input type="number" min="1" max="100" bind:value={s.anteil} onchange={saveSettings} class="n s" />%</label>
      <label title={t('ab.minTip')}>{t('ab.min')} <input type="number" min="1" bind:value={s.min} onchange={saveSettings} class="n s" /></label>
      <label title={t('ab.abdeckungTip')}>{t('ab.abdeckung')} <input type="number" min="1" max="100" bind:value={s.abdeckung} onchange={saveSettings} class="n s" />%</label>
      <label title={t('ab.tiefeTip')}>{t('ab.tiefe')} <input type="number" min="1" max="30" bind:value={s.tiefe} onchange={saveSettings} class="n s" /></label>
      <label title={t('ab.gewTip')}><input type="checkbox" bind:checked={s.gewichtet} onchange={saveSettings} /> {t('ab.gew')}</label>
      {#if s.gewichtet}<label>{t('ab.halbwert')} <input type="number" min="1" bind:value={s.halbwert} onchange={saveSettings} class="n s" /></label>{/if}
    </div>
    <div class="row">
      <button onclick={download} disabled={!lines.length}>{t('ab.download')}</button>
      <button class="primary" onclick={toMerger} disabled={!lines.length || folder.status !== 'ready'}>{t('ab.toMerger')}</button>
      <span class="muted small">{t('ab.lines', { n: lines.length })}</span>
    </div>
    <table>
      <thead><tr><th>{t('ab.line')}</th><th class="num">{t('rp.games')}</th><th class="num" title={t('ab.probTip')}>{t('ab.prob')}</th><th class="num">{t('rp.points')}</th></tr></thead>
      <tbody>
        {#each lines.slice(0, 200) as l}
          <tr class:unsure={l.n < 10}>
            <td>{moveText(D.sansOfLine(l))}</td>
            <td class="num">{l.n}</td>
            <td class="num">{pc(l.w)}</td>
            <td class="num">{l.p === null ? '–' : pc(l.p)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{:else}
  <p class="muted">{t('ab.hint')}</p>
{/if}

<style>
  .form, .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .row { margin-bottom: 8px; }
  .tempi label { margin-right: 6px; }
  input.n { width: 80px; }
  input.n.s { width: 52px; }
  select { font: inherit; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); padding: 3px 6px; }
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: hidden; }
  .seg button { border: none; border-radius: 0; background: none; padding: 4px 10px; }
  .seg button.active { background: var(--accent-soft); }
  .x { border: none; background: none; color: var(--muted); font-size: 15px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th { text-align: left; color: var(--muted); font-weight: 500; border-bottom: 1px solid var(--line); padding: 4px 6px; }
  td { padding: 3px 6px; border-bottom: 1px solid var(--line); }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  tr.unsure td { color: var(--muted); }
  .error { color: #c62828; }
</style>

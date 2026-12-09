<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import { folder } from '../lib/files.svelte';
  import { loadAll } from '../lib/repertoires';
  import * as TR from '../lib/trainer';
  import * as G from '../lib/games';
  import { form } from '../lib/report';
  import { trSettings } from '../lib/trainerSettings.svelte';
  import { run, ensureLoaded, fetchNew, names } from '../lib/gamesRun.svelte';

  // Chromium bietet die Installation über dieses Ereignis an.
  let installEvent = $state<(Event & { prompt: () => Promise<void> }) | null>(null);
  const standalone = matchMedia('(display-mode: standalone)').matches;

  let tr = $state<{ due: number; newToday: number; learned: number; total: number } | null>(null);
  let hasName = $state(true);
  let started = false;

  onMount(() => {
    const h = (e: Event) => {
      e.preventDefault();
      installEvent = e as Event & { prompt: () => Promise<void> };
    };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  });

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      load();
    }
  });

  async function load() {
    const n = await names();
    hasName = !!(n.lichess || n.chesscom);
    const reps = await loadAll();
    const sel = reps.filter((r) => !trSettings.files.length || trSettings.files.includes(r.file.path));
    const cards = TR.buildCards(sel.map((r) => ({ name: r.name, color: r.color, games: r.games })));
    tr = TR.counts(await TR.loadData(), cards, trSettings.newPerDay);
    await ensureLoaded();
  }

  async function update() {
    await fetchNew();
    await load();
  }

  const all = $derived.by(() => {
    void run.version;
    return run.data ? Object.values(run.data.partien) : [];
  });
  const fresh = $derived(all.filter((g) => g.neu).sort((a, b) => b.zeit_ms - a.zeit_ms));
  const recent = $derived(fresh.length ? fresh : [...all].sort((a, b) => b.zeit_ms - a.zeit_ms).slice(0, 5));
  const f = $derived(all.length ? form(all, 12) : null);
  const maxN = $derived(f ? Math.max(1, ...f.perWeek.map((w) => w.n)) : 1);

  function moveNo(ply: number) {
    return `${Math.floor(ply / 2) + 1}.${ply % 2 ? '..' : ''}`;
  }
  function statusText(g: G.GameEntry): string {
    const c = g.check;
    if (!c) return '';
    if (c.status === 'abweichung') return t('gm.devText', { mv: moveNo(c.halbzuege) + c.gespielt, exp: (c.erwartet ?? []).join(', ') });
    if (c.status === 'neuerung') return t('gm.novText', { mv: moveNo(c.halbzuege) + c.gespielt });
    if (c.status === 'ende') return t('gm.endText', { n: Math.ceil(c.halbzuege / 2) });
    return t('gm.notInRep');
  }

  async function install() {
    await installEvent?.prompt();
    installEvent = null;
  }
</script>

<div class="start">
  <header>
    <img src="./icons/logo.svg" alt="" class="logo" />
    <h1>{t('start.title')}</h1>
  </header>

  {#if folder.status !== 'ready'}
    <section class="panel">
      <p>{t('start.setup')}</p>
      <a class="primary btn" href="#settings">{t('start.toSettings')}</a>
    </section>
  {:else}
    <div class="grid">
      <section class="panel">
        <h2>{t('nav.trainer')}</h2>
        {#if tr}
          <p class="big"><strong>{tr.due}</strong> {t('start.due')} · <strong>{tr.newToday}</strong> {t('start.new')}</p>
          <p class="muted small">{t('start.learned', { n: tr.learned, total: tr.total })}</p>
          <a class="primary btn" href="#trainer">{t('start.practice')}</a>
        {:else}
          <p class="muted">…</p>
        {/if}
      </section>

      <section class="panel">
        <h2>{t('start.form')}</h2>
        {#if f}
          <div class="ratings">
            {#each f.ratings as r}
              <span><span class="muted">{r.tempo}</span> <strong>{r.rating}</strong>
                {#if r.delta}<span class={r.delta > 0 ? 'up' : 'down'}>{r.delta > 0 ? '+' : ''}{r.delta}</span>{/if}</span>
            {/each}
          </div>
          <div class="bars" title={t('start.perWeek')}>
            {#each f.perWeek as w}
              <div class="bar" title="{new Date(w.start).toLocaleDateString()}: {w.n} · {w.pts}">
                <div class="fill" style:height="{(w.n / maxN) * 100}%">
                  <div class="pts" style:height="{w.n ? (w.pts / w.n) * 100 : 0}%"></div>
                </div>
              </div>
            {/each}
          </div>
          <p class="muted small">{t('start.perWeek')}</p>
        {:else}
          <p class="muted">{t('start.noGames')}</p>
        {/if}
      </section>

      <section class="panel wide">
        <div class="head">
          <h2>{fresh.length ? t('start.newGames', { n: fresh.length }) : t('start.lastGames')}</h2>
          {#if hasName}
            <button onclick={update} disabled={run.busy}>{t('gm.fetch')}</button>
          {:else}
            <a href="#settings">{t('start.enterName')}</a>
          {/if}
          <span class="muted small">{run.progress}</span>
        </div>
        {#if run.error}<p class="error">{run.error}</p>{/if}
        {#each recent as g (g.id)}
          {@const r = G.ownResult(g)}
          <a class="game" href={`#games/partie-${g.id}`}>
            <span class="res {r}">{r === 'S' ? '1' : r === 'N' ? '0' : r === 'R' ? '½' : '–'}</span>
            <span>{g.farbe === 'white' ? '♔' : '♚'} {g.gegner}</span>
            <span class="muted">{g.tempo}</span>
            <span class="status {g.check?.status}">{statusText(g)}</span>
          </a>
        {:else}
          <p class="muted">{t('start.noGames')}</p>
        {/each}
      </section>
    </div>
  {/if}

  <footer class="muted small">
    {#if standalone}
      {t('start.installed')}
    {:else if installEvent}
      <button onclick={install}>{t('start.install')}</button>
    {:else}
      {t('start.installHint')}
    {/if}
  </footer>
</div>

<style>
  .start { max-width: 900px; margin: 24px auto; padding: 0 16px; }
  header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .logo { width: 40px; height: 40px; }
  :global(.dark) .logo { filter: invert(1); }
  h1 { font-size: 22px; margin: 0; }
  h2 { font-size: 15px; margin: 0 0 8px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .wide { grid-column: 1 / -1; }
  .big { font-size: 16px; margin: 4px 0; }
  .btn { display: inline-block; margin-top: 8px; text-decoration: none; padding: 6px 14px; border-radius: 6px; }
  .ratings { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 8px; }
  .up { color: #2e7d32; font-size: 12px; }
  .down { color: #c62828; font-size: 12px; }
  .bars { display: flex; align-items: flex-end; gap: 3px; height: 60px; }
  .bar { flex: 1; height: 100%; display: flex; align-items: flex-end; }
  .fill { width: 100%; background: color-mix(in srgb, currentColor 18%, transparent); border-radius: 2px; display: flex; align-items: flex-end; }
  .pts { width: 100%; background: color-mix(in srgb, currentColor 45%, transparent); border-radius: 2px; }
  .head { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
  .head h2 { margin: 0; }
  .game { display: grid; grid-template-columns: 24px 1fr 80px 2fr; gap: 8px; padding: 4px 0; color: inherit; text-decoration: none; border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent); }
  .res.S { color: #2e7d32; } .res.N { color: #c62828; }
  .status.abweichung { color: #c62828; }
  .status.neuerung { color: #b26a00; }
  footer { margin-top: 20px; text-align: center; }
  @media (max-width: 700px) { .grid { grid-template-columns: 1fr; } }
</style>

<script lang="ts">
  import { openInAnalysis as openAnalysisTab } from '../lib/analysis';
  import { normalizeMove, type Position } from 'chessops/chess';
  import { makeSanVariation, makeSan } from 'chessops/san';
  import { parseUci, makeUci, parseSquare, makeSquare } from 'chessops/util';
  import { chessgroundMove } from 'chessops/compat';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Progress from './Progress.svelte';
  import { t } from '../lib/i18n.svelte';
  import { set } from '../lib/db';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import * as TR from '../lib/trainer';
  import * as FA from '../lib/traps';
  import * as KR from '../lib/critical';
  import * as B from '../lib/batch.svelte';
  import { buildIndex } from '../lib/games';
  import { get } from '../lib/db';
  import { trSettings, saveTrSettings } from '../lib/trainerSettings.svelte';

  type Phase = 'loading' | 'ask' | 'second' | 'correct' | 'wrong' | 'done' | 'empty';

  let tab = $state<'openings' | 'critical' | 'traps' | 'progress'>('openings');
  let crit = $state.raw<KR.CriticalData>({ geprueft: {} });
  let stufe = $state<KR.Stufe>('mittel');
  let allCards = $state.raw<Map<string, TR.Card>>(new Map());
  let reps = $state.raw<LoadedRep[]>([]);
  let cards = $state.raw<Map<string, TR.Card>>(new Map());
  let data = $state<TR.TrainerData | null>(null);
  let phase = $state<Phase>('loading');
  let card = $state.raw<TR.Card | null>(null);
  let shown = $state.raw<Position | null>(null);
  let lastMove = $state<[string, string] | undefined>();
  let shapes = $state<DrawShape[]>([]);
  let orientation = $state<'white' | 'black'>('white');
  let note = $state('');
  let showComment = $state(false);
  let previewDays = $state<Record<number, number>>({});
  let showFiles = $state(false);
  let skipKey = '';

  const selected = $derived(reps.filter((r) => !trSettings.files.length || trSettings.files.includes(r.file.path)));
  const c = $derived(data ? TR.counts(data, cards, trSettings.newPerDay) : null);
  const askPos = $derived(card ? TR.positionOf(card) : null);

  const lineText = $derived.by(() => {
    if (!card) return '';
    const p = TR.positionOf({ ...card, weg: [] });
    try {
      return makeSanVariation(p, card.weg.map((u) => parseUci(u)!));
    } catch {
      return '';
    }
  });

  async function rebuild() {
    phase = 'loading';
    reps = await loadAll();
    if (tab === 'traps') {
      const fs = (await get<{ share: number; loss: number }>('traps-settings')) ?? { share: 10, loss: 15 };
      const list = FA.entries(FA.oppPositions(selected), await FA.loadTraps(), buildIndex(selected), fs.share, fs.loss);
      cards = FA.cards(list, (x) => t(x.antwort.length ? 'fa.cardText' : 'fa.cardTextSf', { mv: x.san, a: Math.round(x.m.anteil * 100), l: Math.round(x.m.verlust) }));
    } else if (tab === 'critical') {
      crit = await KR.loadCritical();
      stufe = (await get<KR.Stufe>('kr-stufe')) ?? 'mittel';
      allCards = TR.buildCards(reps.map((r) => ({ name: r.name, color: r.color, games: r.games })));
      cards = KR.visible(TR.buildCards(selected.map((r) => ({ name: r.name, color: r.color, games: r.games }))), crit, stufe);
    } else cards = TR.buildCards(selected.map((r) => ({ name: r.name, color: r.color, games: r.games })));
    data = await TR.loadData();
    next();
  }

  function next() {
    if (!data) return;
    note = '';
    shapes = [];
    showComment = false;
    const q = TR.queue(data, cards, trSettings.newPerDay);
    const list = q.filter((k) => k !== skipKey);
    const key = list[0] ?? q[0];
    skipKey = '';
    if (!key) {
      card = null;
      phase = cards.size ? 'done' : 'empty';
      return;
    }
    card = cards.get(key)!;
    orientation = card.farbe;
    phase = 'ask';
    showComment = trSettings.commentMode === 'vorher' && !!card.kom;
    // Stellung vor dem letzten Gegnerzug zeigen, dann den Zug vorspielen
    const full = TR.positionOf(card);
    if (card.weg.length) {
      const before = TR.positionOf({ ...card, weg: card.weg.slice(0, -1) });
      shown = before;
      lastMove = undefined;
      const mv = parseUci(card.weg[card.weg.length - 1])!;
      const k = card.key;
      setTimeout(() => {
        if (card?.key !== k) return;
        shown = full;
        const [a, b] = chessgroundMove(mv);
        lastMove = [a, b];
      }, 350);
    } else {
      shown = full;
      lastMove = undefined;
    }
  }

  function solutionShapes(): DrawShape[] {
    if (!card) return [];
    return card.loesung.map((u) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'green' }));
  }

  async function save() {
    if (data) await TR.saveData($state.snapshot(data) as TR.TrainerData);
  }

  function tryMove(orig: string, dest: string, promotion?: Role) {
    if (!card || !askPos || !data) return;
    if (phase !== 'ask' && phase !== 'second') return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(askPos, m);
    if (!askPos.isLegal(nm)) return;
    const uci = makeUci(nm);
    const after = askPos.clone();
    const san = makeSan(askPos, nm);
    after.play(nm);
    shown = after;
    lastMove = [orig, dest];

    if (phase === 'second') {
      const ok = card.loesung.includes(uci);
      note = ok ? t('tr.rightSecond') : t('tr.wrong', { san });
      shapes = ok ? [] : solutionShapes();
      phase = 'wrong';
      showComment = !!card.kom;
      return;
    }

    const ok = TR.answer(data, card, uci);
    save();
    if (ok) {
      previewDays = TR.preview(data.karten[card.key]);
      showComment = !!card.kom;
      note = t('tr.right');
      if (trSettings.rating) phase = 'correct';
      else {
        rateCard(3);
      }
    } else if (trSettings.commentMode === 'falsch' && card.kom && !showComment) {
      // Kommentar als Hinweis, zweiter Versuch (die Karte zählt trotzdem als falsch)
      showComment = true;
      note = t('tr.hintSecond');
      phase = 'second';
      setTimeout(() => {
        shown = askPos;
        lastMove = undefined;
      }, 500);
    } else {
      note = t('tr.wrong', { san });
      shapes = solutionShapes();
      showComment = !!card.kom;
      phase = 'wrong';
    }
  }

  function rateCard(n: 1 | 2 | 3 | 4) {
    if (!card || !data || (phase !== 'correct' && trSettings.rating)) return;
    TR.rate(data, card, n);
    save();
    setTimeout(next, trSettings.rating ? 0 : 500);
    if (trSettings.rating) phase = 'loading';
  }

  function oneClick(sq: string) {
    if (!trSettings.oneClick || !askPos || !card || (phase !== 'ask' && phase !== 'second')) return;
    const to = parseSquare(sq)!;
    const cands: string[] = [];
    for (const [from, dests] of askPos.allDests()) if (dests.has(to)) cands.push(makeSquare(from));
    if (!cands.length) return;
    const fromRep = card.loesung.find((u) => u.slice(2, 4) === sq && cands.includes(u.slice(0, 2)));
    const from = cands.length === 1 ? cands[0] : fromRep?.slice(0, 2);
    if (!from) return;
    const piece = askPos.board.get(parseSquare(from)!);
    const promo = piece?.role === 'pawn' && (sq[1] === '8' || sq[1] === '1') ? ('queen' as Role) : undefined;
    tryMove(from, sq, promo);
  }

  function hint() {
    if (!card || (phase !== 'ask' && phase !== 'second')) return;
    shapes = [...new Set(card.loesung.map((u) => u.slice(0, 2)))].map((s) => ({ orig: s as Key, brush: 'green' }));
  }

  async function openInAnalysis() {
    if (!card) return;
    await openAnalysisTab(card.start, card.weg, card.weg.length, '', orientation === 'black');
  }

  function onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tab === 'progress') return;
    if (phase === 'correct' && ['1', '2', '3', '4'].includes(e.key)) rateCard(Number(e.key) as 1 | 2 | 3 | 4);
    else if (phase === 'correct' && (e.key === ' ' || e.key === 'Enter')) rateCard(3);
    else if (phase === 'wrong' && (e.key === ' ' || e.key === 'Enter')) next();
    else if (e.key === 'h' || e.key === 'H') hint();
    else if (e.key === 'f' || e.key === 'F') orientation = orientation === 'white' ? 'black' : 'white';
    else if (e.key === 'a' || e.key === 'A') openInAnalysis();
    else if ((e.key === 's' || e.key === 'S') && card) {
      skipKey = card.key;
      next();
    } else return;
    e.preventDefault();
  }

  async function searchCritical() {
    await B.runCritical([...allCards.values()], (d) => (crit = d));
    rebuild();
  }

  function toggleFile(path: string) {
    const all = reps.map((r) => r.file.path);
    const cur = trSettings.files.length ? trSettings.files : all;
    const nextSel = cur.includes(path) ? cur.filter((x) => x !== path) : [...cur, path];
    trSettings.files = nextSel.length === all.length ? [] : nextSel;
    saveTrSettings();
    rebuild();
  }

  let started = false;
  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      rebuild();
    }
  });

  const ivText = (d: number) => (d === 0 ? t('tr.now') : d === 1 ? t('tr.day1') : t('tr.days', { n: d }));
</script>

<svelte:window onkeydown={onKey} />

<div class="tabs">
  <button class:active={tab === 'openings'} onclick={() => { tab = 'openings'; rebuild(); }}>{t('tr.openings')}</button>
  <button class:active={tab === 'critical'} onclick={() => { tab = 'critical'; rebuild(); }}>{t('tr.critical')}</button>
  <button class:active={tab === 'traps'} onclick={() => { tab = 'traps'; rebuild(); }}>{t('tr.traps')}</button>
  <button class:active={tab === 'progress'} onclick={() => (tab = 'progress')}>{t('tr.progress')}</button>
</div>

{#if folder.status === 'none'}
  <div class="panel narrow">
    <p>{t('ed.intro')}</p>
    <button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button>
  </div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else if tab === 'progress'}
  <Progress {reps} {data} />
{:else}
  <div class="trainer">
    <div class="col-board">
      {#if shown}
        <Board pos={shown} {orientation} {lastMove} {shapes} interactive={phase === 'ask' || phase === 'second'} onmove={tryMove} ontarget={oneClick} />
      {:else}
        <div class="placeholder panel">
          {#if phase === 'loading'}<p class="muted">{t('tr.loading')}</p>
          {:else if phase === 'empty'}<p>{tab === 'traps' ? t('fa.trEmpty') : tab === 'critical' ? t('kr.empty') : t('tr.empty')}</p>
          {:else if phase === 'done'}<p class="big">{t('tr.done')}</p>{/if}
        </div>
      {/if}
    </div>

    <div class="col-side">
      <section class="panel head">
        <div class="row">
          <div class="menu">
            <button onclick={() => (showFiles = !showFiles)}>{t('tr.repertoires')} ▾</button>
            {#if showFiles}
              <div class="dropdown panel">
                {#each reps as r}
                  <label><input type="checkbox" checked={!trSettings.files.length || trSettings.files.includes(r.file.path)} onchange={() => toggleFile(r.file.path)} /> {r.color === 'white' ? '♔' : '♚'} {r.file.path.replace(/\.pgn$/i, '')}</label>
                {/each}
              </div>
            {/if}
          </div>
          {#if c}
            <span class="stat"><strong>{c.due}</strong> {t('tr.due')}</span>
            <span class="stat"><strong>{c.newToday}</strong> {t('tr.new')}</span>
            <span class="stat muted">{c.learned} / {c.total} {t('tr.learned')}</span>
          {/if}
        </div>
        {#if tab === 'critical'}
          <div class="row switches">
            <select bind:value={stufe} onchange={() => { set('kr-stufe', stufe); rebuild(); }} title={t('kr.stufeTip')}>
              <option value="streng">{t('kr.streng')}</option>
              <option value="mittel">{t('kr.mittel')}</option>
              <option value="locker">{t('kr.locker')}</option>
            </select>
            {#if B.job.kind === 'critical'}<span class="muted">{B.job.text}</span> <button onclick={B.cancel}>{t('pg.cancel')}</button>
            {:else}<button class:primary={!crit.zeit} onclick={searchCritical} disabled={B.job.busy} title={t('kr.searchTip')}>{crit.zeit ? t('kr.again') : t('kr.search')}</button>
              <span class="muted">{crit.zeit ? t('kr.stand', { d: new Date(crit.zeit).toLocaleDateString(), n: cards.size, of: allCards.size }) : t('kr.never')}</span>{/if}
            {#if B.job.error}<span class="error">{B.job.error}</span>{/if}
          </div>
        {/if}
        <div class="row switches">
          <label><input type="checkbox" bind:checked={trSettings.rating} onchange={saveTrSettings} /> {t('tr.rating')}</label>
          <label><input type="checkbox" bind:checked={trSettings.oneClick} onchange={saveTrSettings} /> {t('tr.oneClick')}</label>
          <label><input type="checkbox" bind:checked={trSettings.fromGames} onchange={saveTrSettings} /> {t('gm.asReview')}</label>
          <label>{t('ed.comment')}
            <select bind:value={trSettings.commentMode} onchange={saveTrSettings}>
              <option value="nachher">{t('tr.comAfter')}</option>
              <option value="vorher">{t('tr.comBefore')}</option>
              <option value="falsch">{t('tr.comWrong')}</option>
            </select>
          </label>
        </div>
      </section>

      {#if card}
        <section class="panel">
          <p class="file muted">{card.datei} · {data?.karten[card.key] ? t('tr.interval', { iv: ivText(TR.interval(data.karten[card.key])) }) : t('tr.newCard')}</p>
          <p class="line">{lineText || t('ed.start')}</p>
          {#if card.text}<p class="small trap">{card.text}</p>{/if}
          <p class="task">{phase === 'ask' ? (card.text ? t('fa.task') : t(card.farbe === 'white' ? 'tr.findWhite' : 'tr.findBlack')) : note}</p>
          {#if showComment && card.kom}<p class="comment">{card.kom}</p>{/if}

          {#if phase === 'correct'}
            <div class="rate">
              {#each [1, 2, 3, 4] as n}
                <button class:primary={n === 3} onclick={() => rateCard(n as 1 | 2 | 3 | 4)}>
                  <span>{n} {t(`tr.r${n}` as never)}</span>
                  <small>{ivText(previewDays[n] ?? 0)}</small>
                </button>
              {/each}
            </div>
          {:else if phase === 'wrong'}
            <button class="primary" onclick={next}>{t('tr.next')}</button>
          {/if}
          <div class="tools">
            <button onclick={hint} disabled={phase !== 'ask' && phase !== 'second'}>{t('tr.hint')}</button>
            <button onclick={() => { if (card) { skipKey = card.key; next(); } }}>{t('tr.skip')}</button>
            <button onclick={openInAnalysis}>{t('tr.analysis')}</button>
          </div>
        </section>
      {/if}
      <p class="muted keys">{t('tr.keys')}</p>
    </div>
  </div>
{/if}

<style>
  .tabs {
    display: flex;
    gap: 4px;
    margin-bottom: 16px;
  }
  .tabs button {
    border: none;
    background: none;
    padding: 6px 12px;
    border-radius: 6px;
    font-weight: 500;
    color: var(--muted);
  }
  .tabs button.active {
    background: var(--panel);
    color: var(--text);
    box-shadow: 0 0 0 1px var(--line);
  }
  .narrow {
    max-width: 560px;
  }
  .trainer {
    display: grid;
    grid-template-columns: minmax(300px, 620px) minmax(300px, 440px);
    gap: 20px;
    align-items: start;
  }
  .placeholder {
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .big {
    font-size: 18px;
  }
  .col-side {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .row {
    display: flex;
    gap: 14px;
    align-items: center;
    flex-wrap: wrap;
  }
  .switches {
    margin-top: 10px;
    font-size: 13px;
  }
  .menu {
    position: relative;
  }
  .dropdown {
    position: absolute;
    top: 34px;
    left: 0;
    z-index: 20;
    min-width: 260px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.15);
  }
  .stat {
    font-size: 13px;
  }
  select {
    font: inherit;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--text);
    padding: 2px 4px;
  }
  .file {
    font-size: 12px;
  }
  .line {
    font-size: 14px;
    line-height: 1.5;
  }
  .task {
    font-size: 16px;
    font-weight: 600;
    margin: 10px 0;
  }
  .comment {
    color: var(--accent);
  }
  .rate {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    margin: 8px 0;
  }
  .rate button {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 6px 4px;
  }
  .rate small {
    opacity: 0.75;
    font-size: 11px;
  }
  .tools {
    display: flex;
    gap: 6px;
    margin-top: 12px;
    flex-wrap: wrap;
  }
  .error {
    color: #c62828;
  }
  .trap {
    color: var(--muted);
  }
  .keys {
    font-size: 12px;
  }
</style>

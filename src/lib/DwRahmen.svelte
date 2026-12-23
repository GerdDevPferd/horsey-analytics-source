<script lang="ts">
  // Brett links, Aufgabe rechts: gemeinsamer Rahmen für die Schritte von „Partie durcharbeiten“.
  import type { Snippet } from 'svelte';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Role } from 'chessops/types';
  import { normalizeMove } from 'chessops/chess';
  import { makeUci, parseUci } from 'chessops/util';
  import type { NormalMove } from 'chessops/types';
  import Board from './Board.svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { tippt } from './tippen';
  import { istAktiv } from './ansicht.svelte';
  import { stellung } from './durcharbeiten';
  import { einKlickZug } from './einKlick';
  import { LABEL_FARBE, LABEL_ZEICHEN, type Label } from './review';
  import Icon from './Icon.svelte';
  import { trSettings } from './trainerSettings.svelte';

  interface Props {
    fen: string;
    seite: 'white' | 'black';
    letzter?: string;
    shapes?: DrawShape[];
    /** Zug auf dem Brett (UCI, chessops-Schreibweise); fehlt = nur anschauen */
    onzug?: (uci: string) => void;
    /** Zugliste zum Blättern */
    san?: string[];
    /** gezeigte Halbzüge */
    ply?: number;
    onply?: (n: number) => void;
    /** Zeichen hinter Zügen (Halbzug-Index → „??“) */
    marken?: Record<number, string>;
    /** Halbzug der Partie, bei dem die Zugliste beginnt (für die Zugnummern) */
    ab?: number;
    /** Zeichen und Farben der Review in der Zugliste (Halbzug-Index) */
    labels?: Record<number, Label>;
    children: Snippet;
    /** unter der Zugliste */
    danach?: Snippet;
  }
  let { fen, seite, letzter, shapes = [], onzug, san = [], ply = 0, onply, marken = {}, ab = 0, labels = {}, children, danach }: Props = $props();
  const ansichtAktiv = istAktiv();
  let kasten = $state<HTMLElement>();
  const pos = $derived(stellung(fen));
  const setzen = (n: number) => onply?.(Math.max(0, Math.min(san.length, n)));

  // Am Handy steht das Brett über der Zugliste: Ist man dran, muss es wieder zu sehen sein
  let brettEl = $state<HTMLElement>();
  const dran = $derived(!!onzug);
  $effect(() => {
    if (dran) brettEl?.scrollIntoView({ block: 'nearest' });
  });

  function ziehen(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(pos, m);
    if (pos.isLegal(nm)) onzug?.(makeUci(nm));
  }
  function einKlick(sq: string) {
    if (!trSettings.oneClick || !onzug) return;
    const u = einKlickZug(pos, sq);
    if (u) onzug(u);
  }
  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv() || tippt(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    // Leertaste/Enter = hervorgehobener Knopf, wie im Trainer
    if ((e.key === ' ' || e.key === 'Enter') && !(e.target as HTMLElement)?.closest?.('button, a')) {
      const k = kasten?.querySelector<HTMLButtonElement>('.knoepfe .primary:not(:disabled)');
      if (k) (e.preventDefault(), k.click());
      return;
    }
    if (!onply) return;
    const n = ({ ArrowRight: ply + 1, ArrowLeft: ply - 1, Home: 0, End: san.length } as Record<string, number>)[e.key];
    if (n === undefined) return;
    e.preventDefault();
    setzen(n);
  }
</script>

<svelte:window onkeydown={taste} />

<div class="dw">
  <div class="brett" bind:this={brettEl}>
    <Board {pos} orientation={seite} lastMove={letzter ? [letzter.slice(0, 2), letzter.slice(2, 4)] : undefined} {shapes} interactive={!!onzug} onmove={ziehen} ontarget={einKlick} keyinput={!!onzug} toene />
    {#if onply}
      <div class="nav">
        <button type="button" onclick={() => setzen(0)} disabled={ply === 0} aria-label={t('dw.anfang')}>|◀</button>
        <button type="button" onclick={() => setzen(ply - 1)} disabled={ply === 0} aria-label={t('dw.zurueck')}>◀</button>
        <button type="button" onclick={() => setzen(ply + 1)} disabled={ply >= san.length} aria-label={t('dw.vor')}>▶</button>
        <button type="button" onclick={() => setzen(san.length)} disabled={ply >= san.length} aria-label={t('dw.ende')}>▶|</button>
      </div>
    {/if}
  </div>
  <div class="rechts" bind:this={kasten}>
    {@render children()}
    {#if onply}
      <div class="zuege">
        {#each san as s, i (i)}<button type="button" class="z" class:akt={i === ply - 1} class:mk={!!marken[i]} style:color={labels[i] && labels[i] !== 'buch' && i !== ply - 1 ? LABEL_FARBE[labels[i]] : null} onclick={() => setzen(i + 1)}>{#if (i + ab) % 2 === 0 || !i}<span class="nr">{Math.floor((i + ab) / 2) + 1}{(i + ab) % 2 ? '…' : '.'}</span>{/if}{zeigeSan(s)}{#if labels[i] === 'buch'}<span title={t('rv.l.buch')}><Icon name="buch" size={11} stroke={2.2} /></span>{:else if labels[i]}<span title={t(('rv.l.' + labels[i]) as never)}>{LABEL_ZEICHEN[labels[i]]}</span>{/if}{marken[i] ?? ''}</button>{' '}{/each}
      </div>
    {/if}
    {@render danach?.()}
  </div>
</div>

<style>
  .dw {
    --fit: min(var(--brett-fit), calc(var(--vh) - 190px));
    display: grid;
    grid-template-columns: auto minmax(320px, 560px);
    gap: 10px 30px;
    justify-content: start;
    align-items: start;
  }
  .brett {
    width: var(--fit);
    min-width: 280px;
  }
  .nav {
    display: flex;
    justify-content: center;
    gap: 6px;
    margin-top: 6px;
  }
  .nav button {
    min-width: 46px;
  }
  .rechts {
    min-width: 0;
  }
  .zuege {
    font-size: 14px;
    line-height: 1.7;
    margin-top: 12px;
    max-height: 34vh;
    overflow-y: auto;
  }
  .z {
    border: none;
    background: none;
    padding: 0 2px;
    min-height: 0;
    min-width: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  .z:hover {
    color: var(--accent);
  }
  .z.akt {
    background: var(--accent-soft);
    border-radius: 3px;
  }
  .z.mk {
    color: #c62828;
    font-weight: 700;
  }
  .nr {
    color: var(--muted);
    margin-right: 2px;
  }
  .rechts :global(.aufgabe) {
    font-size: 15px;
    font-weight: 600;
    margin: 0 0 8px;
  }
  .rechts :global(.knoepfe) {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin: 8px 0;
  }
  .rechts :global(.meldung) {
    font-size: 15px;
    margin: 8px 0 4px;
  }
  .rechts :global(.meldung.ok) {
    color: #2e7d32;
  }
  .rechts :global(.meldung.nein) {
    color: #c62828;
  }
  .rechts :global(.erkl) {
    font-size: 14px;
    line-height: 1.5;
    margin: 4px 0;
  }
  @media (max-width: 1000px) {
    .dw {
      grid-template-columns: 1fr;
    }
    .brett {
      width: min(var(--brett), 92vw);
    }
  }
  @media (max-width: 700px) {
    .brett {
      width: var(--brett-fit);
      min-width: 0;
    }
    .zuege {
      max-height: none;
    }
  }
</style>

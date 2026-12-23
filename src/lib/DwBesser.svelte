<script lang="ts">
  // Schritt 3: die kleineren Fehler der Partie als „Welcher Zug ist besser?“
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import DwRahmen from './DwRahmen.svelte';
  import * as DW from './durcharbeiten';
  import * as BL from './blunder';
  import type { GameEntry } from './games';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { istAktiv } from './ansicht.svelte';
  import { bewText } from './bewText';

  let { g, v, faelle, ev, onfertig }: { g: GameEntry; v: DW.Verlauf; faelle: BL.Fall[]; ev: BL.Ev; onfertig: (e: DW.Ergebnis) => void } = $props();

  const ansichtAktiv = istAktiv();
  let i = $state(0);
  let von = 0;
  let richtig = 0;
  let vor = $state.raw<BL.Vorbereitet | null>(null);
  let kandidaten = $state<string[]>([]);
  let gewaehlt = $state<string | null>(null);
  let ply = $state(0);
  const fall = $derived(faelle[i]);
  const fen0 = $derived(fall.fens[fall.ply]);
  const dein = $derived(fall.uci[fall.ply]);
  const san = (u: string) => zeigeSan(makeSan(DW.stellung(fen0), parseUci(u)!));
  const nr = (p: number) => Math.floor(p / 2) + 1 + (p % 2 ? '…' : '.');
  const FARBEN = ['blue', 'purple'];

  let weg = false;
  $effect(() => () => void (weg = true));
  async function laden(n: number) {
    if (n >= faelle.length) return onfertig({ richtig, von });
    i = n;
    vor = null;
    gewaehlt = null;
    const f = faelle[n];
    ply = f.ply;
    const x = await BL.vorbereiten(f, ev);
    if (weg) return;
    // Stockfish hält den Partiezug bei längerem Rechnen doch für den besten
    if (!x.best || x.best === f.uci[f.ply]) {
      const st = await BL.staendeLaden();
      await BL.weglegen(st, 'besser', f.id);
      return laden(n + 1);
    }
    kandidaten = Math.random() < 0.5 ? [f.uci[f.ply], x.best] : [x.best, f.uci[f.ply]];
    vor = x;
  }
  laden(0);

  async function waehlen(u: string) {
    if (gewaehlt || !vor) return;
    gewaehlt = u;
    const ok = u === vor.best;
    von++;
    if (ok) richtig++;
    await BL.ergebnisMerken(await BL.staendeLaden(), 'besser', fall.id, ok);
    lernstandGeaendert();
  }
  const pfeile = $derived.by((): DrawShape[] => {
    if (!vor || ply !== fall.ply) return [];
    return kandidaten.map((u, k) => ({ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush: !gewaehlt ? FARBEN[k] : u === vor!.best ? 'green' : 'red' }));
  });
  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    const k = ({ a: 0, b: 1, '1': 0, '2': 1 } as Record<string, number>)[e.key];
    if (k !== undefined && !gewaehlt && vor && !(e.target as HTMLElement)?.matches?.('input, textarea') && !e.ctrlKey && !e.metaKey) waehlen(kandidaten[k]);
  }
</script>

<svelte:window onkeydown={taste} />

<DwRahmen fen={v.fens[ply]} seite={g.farbe} letzter={v.uci[ply - 1]} shapes={pfeile} san={v.san} {ply} onply={gewaehlt ? (n) => (ply = n) : undefined} marken={{ [fall.ply]: '?' }}>
  <p class="erkl muted">{t('dw.beNr', { i: i + 1, n: faelle.length })}</p>
  {#if !vor}
    <p class="muted">{t('bl.rechnet')}</p>
  {:else}
    <p class="aufgabe">{t('bl.besserAufgabe', { z: nr(fall.ply) })}</p>
    <div class="kand">
      {#each kandidaten as k, n (k)}
        <button type="button" class="k{n}" class:richtig={gewaehlt && k === vor.best} class:falsch={gewaehlt === k && k !== vor.best} disabled={!!gewaehlt} onclick={() => waehlen(k)}>
          <span class="bu">{'AB'[n]}</span> {san(k)}
          {#if gewaehlt}<span class="w">{bewText(vor.werte[k], g.farbe)}{k === dein ? ' · ' + t('bl.deinZug') : ' · Stockfish'}</span>{/if}
        </button>
      {/each}
    </div>
    {#if gewaehlt}
      <p class="meldung" class:ok={gewaehlt === vor.best} class:nein={gewaehlt !== vor.best}>{t(gewaehlt === vor.best ? 'bl.besserRichtig' : 'bl.besserFalsch', { z: san(vor.best!) })}</p>
      <div class="knoepfe"><button type="button" class="primary" onclick={() => laden(i + 1)}>{i + 1 < faelle.length ? t('bl.weiter') : t('dw.weiter')}</button></div>
    {/if}
  {/if}
</DwRahmen>

<style>
  .kand {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .kand button {
    min-width: 130px;
    padding: 8px 14px;
    font-size: 16px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    border-width: 2px;
  }
  .kand button:disabled {
    opacity: 1;
    cursor: default;
  }
  .kand .k0 {
    border-color: #003088;
  }
  .kand .k1 {
    border-color: #68217a;
  }
  .bu,
  .w {
    font-size: 12px;
    color: var(--muted);
  }
  .kand button.richtig {
    background: color-mix(in srgb, #2e7d32 14%, transparent);
  }
  .kand button.falsch {
    background: color-mix(in srgb, #c62828 12%, transparent);
  }
</style>

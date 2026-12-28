<script lang="ts" module>
  import type { Baum } from './zugbaum';
  /** Brett neben dem Buch: Stellung eines Diagramms mit eigenen Zügen */
  export interface BuchStand extends Baum {
    dreh: boolean;
    seite: number;
  }
</script>

<script lang="ts">
  // Einfaches Brett neben der Buchseite (Leon 23.12.): Züge, Navigation und Varianten, alles knapp unter dem Brett.
  import { Chess, type Position } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';
  import type { Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import Board from './Board.svelte';
  import Icon from './Icon.svelte';
  import { anmelden } from './ansichtMenue.svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { tippt } from './tippen';
  import { istAktiv } from './ansicht.svelte';
  import * as TB from './tasten.svelte';
  import * as A from './analysis';
  import * as Z from './zugbaum';

  interface Props {
    stand: BuchStand;
    onaendern: () => void;
    onanalyse: () => void;
    onaufbauen: () => void;
    onzu: () => void;
    /** false: die Tasten gehören gerade dem Buch */
    tasten?: boolean;
  }
  let { stand = $bindable(), onaendern, onanalyse, onaufbauen, onzu, tasten = true }: Props = $props();
  const ansichtAktiv = istAktiv();
  let eingabe = $state<HTMLDivElement | null>(null);

  const N = $derived(stand.knoten);
  const node = $derived(N[stand.akt]!);
  const pos = $derived.by((): Position => Chess.fromSetup(parseFen(node.f).unwrap()).unwrap());
  const lastMove = $derived<[string, string] | undefined>(node.u ? [node.u.slice(0, 2), node.u.slice(2, 4)] : undefined);
  const zeichnung = $derived(A.zeichnungVonText(node.a) as DrawShape[]);
  function zeichnen(s: DrawShape[]) {
    const neu = A.zeichnungZuText(s);
    if ((node.a ?? []).join() === neu.join()) return;
    if (neu.length) node.a = neu;
    else delete node.a;
    onaendern();
  }

  function tun(f: () => unknown) {
    f();
    onaendern();
  }
  const waehle = (id: number | undefined) => id !== undefined && tun(() => (stand.akt = id));
  function ziehen(orig: string, dest: string, promotion?: Role) {
    tun(() => Z.spielen(stand, orig + dest + (promotion ? (promotion === 'knight' ? 'n' : promotion[0]) : '')));
  }
  const AKTION: Record<string, () => unknown> = {
    anfang: () => waehle(0),
    zurueck: () => waehle(node.p),
    vor: () => waehle(node.k[0]),
    ende: () => waehle(Z.linienEnde(stand)),
    drehen: () => tun(() => (stand.dreh = !stand.dreh)),
    rueckgaengig: () => tun(() => Z.rueckgaengig(stand)),
    loeschen: () => tun(() => Z.loeschen(stand)),
  };
  function taste(e: KeyboardEvent) {
    if (!tasten || !ansichtAktiv() || tippt(e.target)) return;
    const a = TB.welche(e, Object.keys(AKTION));
    if (!a) return;
    e.preventDefault();
    AKTION[a]();
  }
  // der gewählte Zug bleibt in der Zugliste sichtbar
  let liste = $state<HTMLDivElement>();
  $effect(() => {
    void stand.akt;
    void N.length;
    const z = liste?.querySelector<HTMLElement>('.akt');
    if (!liste || !z) return;
    const [l, r] = [liste.getBoundingClientRect(), z.getBoundingClientRect()];
    if (r.top < l.top) liste.scrollTop -= l.top - r.top + 4;
    else if (r.bottom > l.bottom) liste.scrollTop += r.bottom - l.bottom + 4;
  });
  const nr = (f: string) => f.split(' ')[5] + (f.split(' ')[1] === 'w' ? '.' : '…');
  anmelden({
    titel: () => t('mn.brett'),
    ord: 1,
    punkte: () => [
      { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: AKTION.drehen },
      { icon: 'first', text: t('nk.anfang'), taste: 'anfang', aus: !stand.akt, tun: AKTION.anfang },
      { icon: 'last', text: t('nk.ende'), taste: 'ende', aus: !node.k.length, tun: AKTION.ende },
      { icon: 'undo', text: t('nk.undo'), taste: 'rueckgaengig', titel: t('an.undo'), tun: AKTION.rueckgaengig },
      { icon: 'main', text: t('an.main'), titel: t('an.mainT'), aus: !stand.akt, tun: () => tun(() => Z.zurHauptlinie(stand)) },
      { icon: 'del', text: t('nk.loeschen'), taste: 'loeschen', aus: !stand.akt, tun: AKTION.loeschen },
      { icon: 'brett', text: t('nk.analyseT'), titel: t('bu.inAnalyse'), tun: onanalyse },
    ],
  });
</script>

<svelte:window onkeydown={taste} />

{#snippet knopf(name: string, icon: string, titel: string, aus = false)}
  <button class="ik" title={titel} aria-label={titel} disabled={aus} onclick={AKTION[name]}><Icon name={icon} size={16} /></button>
{/snippet}

{#snippet zug(id: number, mitNr: boolean)}
  {@const n = N[id]!}
  {@const f = N[n.p!]!.f}
  <button class="z" class:akt={id === stand.akt} onclick={() => waehle(id)}>{#if mitNr || f.split(' ')[1] === 'w'}<span class="nr">{nr(f)}</span>{/if}{zeigeSan(n.s ?? '')}</button>{' '}
{/snippet}

{#snippet linie(id: number, erste: boolean)}
  {@const k = N[id]!.k}
  {#if k.length}
    {@render zug(k[0], erste)}
    {#each k.slice(1) as v (v)}<span class="var">{@render zug(v, true)}{@render linie(v, false)}</span>{/each}
    {@render linie(k[0], k.length > 1)}
  {/if}
{/snippet}

<div class="bb">
  <div class="brett"><Board {pos} orientation={stand.dreh ? 'black' : 'white'} {lastMove} onmove={ziehen} inputZiel={eingabe} griff={false} {zeichnung} onzeichnung={zeichnen} /></div>
  <!-- Leon 24.12.: wie unter den anderen Brettern nur zurück, vor, drehen; der Rest steht im Menü ⚙︎ oben rechts -->
  <div class="reihe">
    {@render knopf('zurueck', 'prev', t('an.prev'), !stand.akt)}
    {@render knopf('vor', 'next', t('an.next'), !node.k.length)}
    {@render knopf('drehen', 'flip', t('an.flipT'))}
    <div class="eingabe" bind:this={eingabe}></div>
    <span class="muted seite">{t('bu.s')} {stand.seite}</span>
    <button class="ik" title={t('bu.brettZu')} aria-label={t('bu.brettZu')} onclick={onzu}>×</button>
  </div>
  <!-- Leon 28.12.: das Diagramm landet ohne Nachfrage hier, deshalb beide Wege weiter direkt am Brett -->
  <div class="wege">
    <button onclick={onaufbauen}>{t('sa.titel')}</button>
    <button onclick={onanalyse}>{t('bu.inAnalyse')}</button>
  </div>
  <div class="zuege" bind:this={liste}>
    {#if N[0]!.k.length}{@render linie(0, true)}{:else}<span class="muted">{t('bu.brettLeer')}</span>{/if}
  </div>
</div>

<style>
  .bb {
    display: flex;
    flex-direction: column;
    gap: 8px;
    height: 100%;
    min-height: 0;
  }
  /* unter dem Brett bleiben immer eine Knopfreihe und einige Zeilen Züge frei */
  .brett {
    width: min(100%, var(--platz, 100vh) - 136px);
    margin: 0 auto;
    flex: none;
  }
  .reihe {
    display: flex;
    gap: 4px;
    align-items: center;
    flex: none;
  }
  .eingabe {
    flex: 1;
    min-width: 0;
  }
  .eingabe :global(.brett-tasten) {
    width: 100%;
    margin: 0;
    box-sizing: border-box;
  }
  .seite {
    margin: 0 4px;
    white-space: nowrap;
    font-size: 12px;
  }
  .zuege {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-size: 14px;
    line-height: 1.6;
    border-top: 1px solid var(--line);
    padding-top: 4px;
  }
  .zuege .muted {
    font-size: 12px;
  }
  .wege {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .z {
    border: none;
    background: none;
    padding: 0 4px;
    border-radius: 4px;
    font-weight: 500;
  }
  .z:hover {
    background: var(--accent-soft);
  }
  .z.akt {
    background: var(--accent);
    color: var(--accent-text);
  }
  .nr {
    color: var(--muted);
    font-size: 12px;
    margin-right: 2px;
  }
  .z.akt .nr {
    color: inherit;
  }
  .var {
    display: block;
    margin-left: 8px;
    padding-left: 8px;
    border-left: 2px solid var(--line);
    font-size: 13px;
  }
  @media (max-width: 700px) {
    .bb {
      height: auto;
    }
    .brett {
      width: 100%;
    }
    .zuege {
      min-height: 60px;
    }
  }
</style>

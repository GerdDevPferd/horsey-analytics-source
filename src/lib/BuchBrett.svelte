<script lang="ts" module>
  import type { Baum } from './zugbaum';
  /** Brett neben dem Buch: Stellung eines Diagramms mit eigenen Zügen */
  export interface BuchStand extends Baum {
    dreh: boolean;
    seite: number;
    /** Nummer des ersten Zugs im Buch, wenn das Diagramm mitten in der Partie steht */
    ab?: number;
  }
  /** „Züge erraten“ läuft */
  export interface Raten {
    /** diese Seite rät, die andere spielt das Buch */
    seite: 'w' | 'b';
    richtig: number;
    gesamt: number;
    /** beim aktuellen Zug schon danebengelegen oder Hilfe geholt */
    geholfen: boolean;
    tipp: boolean;
    text: string;
  }
  export interface Schwebend {
    /** was an der erkannten Stellung nicht sicher ist */
    zweifel: { zug: boolean; felder: string[] } | null;
    /** wer am Zug ist, festlegen; fehlt bei Stellungen, die aus einer Zugfolge kommen */
    onzug?: (seite: 'w' | 'b') => void;
    groesse: number;
    ongroesse: (g: number) => void;
  }
  /** Brettgrößen am Handy, Anteil der Bildschirmbreite */
  export const GROESSEN = [
    [0.54, 'bu.klein'],
    [0.72, 'bu.mittel'],
    [0.97, 'bu.gross'],
  ] as const;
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
  import { buchzug, type Brettknoten } from './buchBaum';

  interface Props {
    stand: BuchStand;
    onaendern: () => void;
    onanalyse: () => void;
    onaufbauen: () => void;
    onzu: () => void;
    /** false: die Tasten gehören gerade dem Buch */
    tasten?: boolean;
    raten?: Raten | null;
    /** am Handy: ziehbares Brett über der Seite (Leon 30.12.), alles Weitere hinter dem Knopf „Optionen“ */
    schwebend?: Schwebend | null;
  }
  let { stand = $bindable(), raten = $bindable(null), onaendern, onanalyse, onaufbauen, onzu, tasten = true, schwebend = null }: Props = $props();
  const ansichtAktiv = istAktiv();
  let eingabe = $state<HTMLDivElement | null>(null);

  const N = $derived(stand.knoten);
  const node = $derived(N[stand.akt]!);
  let versuche = $state(0);
  const pos = $derived.by((): Position => {
    // nach einem falschen Zug beim Raten springt die Figur zurück
    void versuche;
    return stellung(node.f);
  });
  const stellung = (f: string): Position => Chess.fromSetup(parseFen(f).unwrap()).unwrap();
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
  const waehle = (id: number | undefined) => id !== undefined && !raten && tun(() => (stand.akt = id));
  function ziehen(orig: string, dest: string, promotion?: Role) {
    const u = orig + dest + (promotion ? (promotion === 'knight' ? 'n' : promotion[0]) : '');
    if (raten) return rate(u);
    tun(() => Z.spielen(stand, u));
  }

  // ---- Züge erraten: das Buch verdeckt die Fortsetzung, der Leser findet sie
  const naechster = $derived(buchzug(stand));
  function ratenStart() {
    raten = { seite: node.f.split(' ')[1] as 'w' | 'b', richtig: 0, gesamt: 0, geholfen: false, tipp: false, text: '' };
  }
  function weiter(text: string) {
    if (!raten || naechster === undefined) return;
    raten = { ...raten, gesamt: raten.gesamt + 1, richtig: raten.richtig + (raten.geholfen ? 0 : 1), geholfen: false, tipp: false, text };
    tun(() => (stand.akt = naechster));
  }
  // die andere Seite antwortet mit dem Buchzug
  $effect(() => {
    if (!raten || naechster === undefined || pos.turn[0] === raten.seite) return;
    const id = naechster;
    const uhr = setTimeout(() => tun(() => (stand.akt = id)), 450);
    return () => clearTimeout(uhr);
  });
  function rate(uci: string) {
    const r = A.playUci(node.f, uci);
    if (!raten || !r || naechster === undefined || pos.turn[0] !== raten.seite) return void versuche++;
    if (N[naechster]!.u === r.u) return weiter(t('bu.ratenGut'));
    versuche++;
    const auch = node.k.some((c) => N[c]!.u === r.u && ((N[c] as Brettknoten).b || (N[c] as Brettknoten).m));
    raten = { ...raten, geholfen: raten.geholfen || !auch, text: t(auch ? 'bu.ratenVariante' : 'bu.ratenFalsch', { zug: zeigeSan(r.s) }) };
  }
  const tipp = $derived<DrawShape[]>(raten?.tipp && naechster !== undefined ? [{ orig: N[naechster]!.u!.slice(0, 2) as DrawShape['orig'], brush: 'green' }] : []);
  /** beim Raten nur die Züge bis hierher */
  const pfad = $derived.by(() => {
    const aus: number[] = [];
    for (let i = stand.akt; N[i]?.u; i = N[i]!.p!) aus.unshift(i);
    return aus;
  });
  let optionen = $state(false);
  const kreise = $derived<DrawShape[]>(stand.akt || raten ? [] : (schwebend?.zweifel?.felder ?? []).map((f) => ({ orig: f as DrawShape['orig'], brush: 'yellow' })));
  const AKTION: Record<string, () => unknown> = {
    anfang: () => waehle(0),
    zurueck: () => waehle(node.p),
    vor: () => waehle(node.k[0]),
    ende: () => waehle(Z.linienEnde(stand)),
    drehen: () => tun(() => (stand.dreh = !stand.dreh)),
    rueckgaengig: () => raten || tun(() => Z.rueckgaengig(stand)),
    loeschen: () => raten || tun(() => Z.loeschen(stand)),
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
  const nr = (f: string) => +f.split(' ')[5] + (stand.ab ?? 1) - 1 + (f.split(' ')[1] === 'w' ? '.' : '…');
  anmelden({
    titel: () => t('mn.brett'),
    ord: 1,
    punkte: () => [
      { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: AKTION.drehen },
      { icon: 'first', text: t('nk.anfang'), taste: 'anfang', aus: !stand.akt || !!raten, tun: AKTION.anfang },
      { icon: 'last', text: t('nk.ende'), taste: 'ende', aus: !node.k.length || !!raten, tun: AKTION.ende },
      { icon: 'undo', text: t('nk.undo'), taste: 'rueckgaengig', titel: t('an.undo'), tun: AKTION.rueckgaengig },
      { icon: 'main', text: t('an.main'), titel: t('an.mainT'), aus: !stand.akt || !!raten, tun: () => tun(() => Z.zurHauptlinie(stand)) },
      { icon: 'del', text: t('nk.loeschen'), taste: 'loeschen', aus: !stand.akt || !!raten, tun: AKTION.loeschen },
      { icon: 'brett', text: t('nk.analyseT'), titel: t('bu.inAnalyse'), tun: onanalyse },
    ],
  });
</script>

<svelte:window onkeydown={taste} />

{#snippet knopf(name: string, icon: string, titel: string, aus = false)}
  <button class="ik" title={titel} aria-label={titel} disabled={aus} onclick={AKTION[name]}><Icon name={icon} size={schwebend ? 24 : 16} /></button>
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

{#snippet ratenTeil()}
  <div class="raten" aria-live="polite">
    <div>{raten!.text} {#if naechster === undefined}{t('bu.ratenEnde')}{:else if pos.turn[0] === raten!.seite}{t(raten!.seite === 'w' ? 'bu.ratenW' : 'bu.ratenS')}{/if}</div>
    {#if raten!.gesamt}<div class="muted">{t('bu.ratenStand', { x: raten!.richtig, y: raten!.gesamt })}</div>{/if}
  </div>
  <div class="wege">
    <button disabled={naechster === undefined || raten!.tipp || pos.turn[0] !== raten!.seite} onclick={() => raten && (raten = { ...raten, tipp: true, geholfen: true })}>{t('bu.ratenTipp')}</button>
    <button disabled={naechster === undefined || pos.turn[0] !== raten!.seite} onclick={() => { raten!.geholfen = true; weiter(''); }}>{t('bu.ratenLoesung')}</button>
    <button onclick={() => (raten = null)}>{t('bu.ratenAus')}</button>
  </div>
{/snippet}

{#snippet zugliste()}
  <div class="zuege" bind:this={liste}>
    {#if raten}{#each pfad as id, i (id)}{@render zug(id, !i)}{/each}
    {:else if N[0]!.k.length}{@render linie(0, true)}{:else}<span class="muted">{t('bu.brettLeer')}</span>{/if}
  </div>
{/snippet}

{#if schwebend}
<div class="bb frei">
  <div class="oben ziehbar">
    <span class="muted">{t('bu.s')} {stand.seite}</span>
    <i></i>
    <button class="ik" title={t('bu.brettZu')} aria-label={t('bu.brettZu')} onclick={onzu}>×</button>
  </div>
  <div class="brett"><Board {pos} orientation={stand.dreh ? 'black' : 'white'} {lastMove} onmove={ziehen} keyinput={false} griff={false} {zeichnung} shapes={[...tipp, ...kreise]} onzeichnung={zeichnen} /></div>
  <div class="reihe ziehbar">
    {@render knopf('zurueck', 'prev', t('an.prev'), !stand.akt || !!raten)}
    {@render knopf('vor', 'next', t('an.next'), !node.k.length || !!raten)}
    <span class="zugtext">{node.s ? nr(N[node.p!]!.f) + zeigeSan(node.s) : t(pos.turn === 'white' ? 'bu.wZieht' : 'bu.sZieht')}</span>
    <button class="ik" class:an={optionen} title={t('bu.optionen')} aria-label={t('bu.optionen')} aria-expanded={optionen} onclick={() => (optionen = !optionen)}><Icon name="regler" size={20} /></button>
  </div>
  {#if raten}
    <div class="mehr">{@render ratenTeil()}</div>
  {:else}
    {#if schwebend.zweifel && !optionen}
      <button class="zweifel" onclick={() => (optionen = true)}>{t(schwebend.zweifel.felder.length ? 'bu.zweifelFelder' : 'bu.zweifelZug')}</button>
    {/if}
    {#if optionen}
      <div class="mehr">
        {#if schwebend.onzug}
          {@const am = N[0]!.f.split(' ')[1]}
          <div class="wahl" class:offen={schwebend.zweifel?.zug}><span>{t('sa.amZug')}</span>
            {#each [['w', 'ed.white'], ['b', 'ed.black']] as const as [s, k] (s)}<button class:primary={am === s && !schwebend.zweifel?.zug} aria-pressed={am === s} onclick={() => schwebend!.onzug!(s)}>{t(k)}</button>{/each}
          </div>
        {/if}
        <div class="wahl"><span>{t('bu.groesse')}</span>
          {#each GROESSEN as [g, k] (g)}<button class:primary={schwebend.groesse === g} aria-pressed={schwebend.groesse === g} onclick={() => schwebend!.ongroesse(g)}>{t(k)}</button>{/each}
        </div>
        <div class="wege">
          <button onclick={onaufbauen}>{t('sa.titel')}</button>
          <button onclick={AKTION.drehen}>{t('nk.drehen')}</button>
          {#if naechster !== undefined}<button title={t('bu.ratenT')} onclick={() => { optionen = false; ratenStart(); }}>{t('bu.raten')}</button>{/if}
          <button onclick={onanalyse}>{t('bu.inAnalyse')}</button>
        </div>
        {#if N[0]!.k.length}{@render zugliste()}{/if}
      </div>
    {/if}
  {/if}
</div>
{:else}
<div class="bb">
  <div class="brett"><Board {pos} orientation={stand.dreh ? 'black' : 'white'} {lastMove} onmove={ziehen} inputZiel={eingabe} griff={false} {zeichnung} shapes={tipp} onzeichnung={zeichnen} /></div>
  <!-- Leon 24.12.: wie unter den anderen Brettern nur zurück, vor, drehen; der Rest steht im Menü ⚙︎ oben rechts -->
  <div class="reihe">
    {@render knopf('zurueck', 'prev', t('an.prev'), !stand.akt || !!raten)}
    {@render knopf('vor', 'next', t('an.next'), !node.k.length || !!raten)}
    {@render knopf('drehen', 'flip', t('an.flipT'))}
    <div class="eingabe" bind:this={eingabe}></div>
    <span class="muted seite">{t('bu.s')} {stand.seite}</span>
    <button class="ik" title={t('bu.brettZu')} aria-label={t('bu.brettZu')} onclick={onzu}>×</button>
  </div>
  <!-- Leon 28.12.: das Diagramm landet ohne Nachfrage hier, deshalb beide Wege weiter direkt am Brett -->
  {#if raten}
    {@render ratenTeil()}
  {:else}
    <div class="wege">
      {#if naechster !== undefined}<button title={t('bu.ratenT')} onclick={ratenStart}>{t('bu.raten')}</button>{/if}
      <button onclick={onaufbauen}>{t('sa.titel')}</button>
      <button onclick={onanalyse}>{t('bu.inAnalyse')}</button>
    </div>
  {/if}
  {@render zugliste()}
</div>
{/if}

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
  .raten {
    font-size: 14px;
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
  /* ziehbares Brett am Handy */
  .frei {
    gap: 0;
    height: auto;
  }
  .frei .brett {
    width: 100%;
  }
  .oben {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    height: 30px;
    padding-left: 8px;
    font-size: 12px;
  }
  .oben i {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--muted);
    opacity: 0.6;
  }
  .oben .ik {
    justify-self: end;
    width: 44px;
    height: 30px;
    border: none;
    background: none;
    font-size: 20px;
  }
  .frei .reihe {
    gap: 0;
  }
  .frei .reihe .ik {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: min(48px, 24%);
    padding: 0;
    height: 44px;
    border: none;
    background: none;
  }
  .frei .reihe .ik.an {
    color: var(--accent);
  }
  .zugtext {
    flex: 1;
    min-width: 0;
    text-align: center;
    font-size: 14px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .zweifel {
    margin: 0 8px 8px;
    border-color: var(--accent);
    background: var(--accent-soft);
    white-space: normal;
    font-size: 13px;
  }
  .mehr {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 0 8px 8px;
    font-size: 13px;
  }
  .wahl {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .wahl span {
    flex: 1 0 100%;
    color: var(--muted);
    font-size: 12px;
  }
  .wahl button {
    flex: 1;
    padding: 6px 4px;
  }
  .wahl.offen button {
    border-color: var(--accent);
  }
  .frei .wege button {
    flex: 1 1 auto;
    padding: 6px 8px;
  }
  .frei .zuege {
    flex: none;
    max-height: 96px;
  }
</style>

<script lang="ts" module>
  import { tippt, fokusFreigeben } from './tippen';
  import * as TB from './tasten.svelte';
  // gemeinsam für alle Bretter: wurde zuletzt getippt? Taste Z fokussiert das sichtbare Feld.
  export const typing = { on: false };
  let zInstalled = false;
  function installZ() {
    if (zInstalled) return;
    zInstalled = true;
    document.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement)?.closest?.('input.brett-tasten')) typing.on = false;
    }, true);
    document.addEventListener('keydown', (e) => {
      if (!TB.ist(e, 'zugEingabe')) return;
      if (tippt(e.target)) return;
      const f = [...document.querySelectorAll<HTMLInputElement>('input.brett-tasten')].find((x) => x.offsetParent !== null);
      if (f) {
        e.preventDefault();
        f.focus();
      }
    });
  }
</script>

<script lang="ts">
  import { markerEindeutig } from './markerEindeutig';
  import { pfeileAuffrischen } from './pfeileAuffrischen';
  import { opt } from './options.svelte';
  import { ton } from './toene';
  import { anzeige, gewinnchance } from './analyseAnzeige.svelte';
  import { formatScore } from './engine';
  // Gemeinsames Brett für alle Ansichten: Chessground (das Brett von Lichess),
  // Zugregeln kommen von chessops. Rechte Maustaste zeichnet Pfeile und Kreise.
  import { onMount } from 'svelte';
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import type { Position } from 'chessops/chess';
  import { chessgroundDests } from 'chessops/compat';
  import { makeFen } from 'chessops/fen';
  import { parseSquare } from 'chessops/util';
  import type { Role } from 'chessops/types';
  import { matchTyped } from './moveinput';
  import { BRUSHES } from './arrows';
  import { t } from './i18n.svelte';
  import { brett, setBrett } from './brettGroesse.svelte';

  interface Props {
    pos: Position;
    orientation?: 'white' | 'black';
    lastMove?: [string, string] | undefined;
    shapes?: DrawShape[];
    onmove?: (orig: string, dest: string, promotion?: Role) => void;
    /** false: nur anschauen, keine Züge */
    interactive?: boolean;
    /** Koordinaten am Rand (Diagramme im Bericht ohne, wie im alten Programm) */
    coords?: boolean;
    /** Klick auf ein Feld, auf dem keine eigene Figur steht und nichts ausgewählt ist („1 Klick“) */
    ontarget?: (square: string) => void;
    /** Felder statt Züge: jeder Klick auf ein Feld, auch auf eine Figur (Endspiellektionen) */
    feldwahl?: (square: string) => void;
    /** Zugtöne auch, wenn das Brett gerade nicht bedienbar ist (Trainer: Vorspielen, eigener Zug; Leon 19.12.) */
    toene?: boolean;
    /** Griff zum Ziehen der gemeinsamen Brettgröße (aus, wenn das Brett eine eigene Größe hat) */
    griff?: boolean;
    /** Feld „Zug eingeben (Z) …“ unter dem Brett (Standard: an, wenn man ziehen kann) */
    keyinput?: boolean;
    /** Zug-Eingabefeld woanders hinsetzen (Leon: Steuerfelder links unter den anderen Elementen) */
    inputZiel?: HTMLElement | null;
    /** größeres Brett (Editor/Analyse, wenn die Steuerfelder links stehen) */
    gross?: boolean;
    /** Felder einfärben (Feld → CSS-Klasse, z. B. Feldkontrolle der sichtbaren Bewertung) */
    felder?: Map<string, string>;
    /** Figuren der Stellung verblassen (Pläne: nur die Vorschau-Figuren aus shapes stehen kräftig) */
    blass?: boolean;
    /** selbst gezeichnete Pfeile/Kreise dieser Stellung (Analyse: werden mit dem Zug gespeichert) */
    zeichnung?: DrawShape[];
    /** Rückmeldung, wenn Pfeile/Kreise gezeichnet oder gelöscht werden */
    onzeichnung?: (s: DrawShape[]) => void;
  }
  let { pos, orientation = 'white', lastMove, shapes = [], onmove, interactive = true, ontarget, feldwahl, keyinput = true, coords = true, inputZiel = null, gross = false, felder, blass = false, zeichnung, onzeichnung, toene, griff = true }: Props = $props();
  // Eingabefeld per „Portal“ ins Ziel verschieben
  function portal(node: HTMLElement, ziel: HTMLElement | null) {
    const setzen = (z: HTMLElement | null) => z && z.appendChild(node);
    setzen(ziel);
    return { update: setzen, destroy: () => node.remove() };
  }

  let el: HTMLDivElement;
  let wrapEl: HTMLDivElement;

  // Größe am Eck unten rechts ziehen (wie Lichess), gilt für alle Bretter; Doppelklick = Standard.
  // Vorschau-Bretter ohne Koordinaten (Listen, Karten) haben keinen Griff.
  const ziehbar = $derived(coords && griff);
  function griffDown(e: PointerEvent) {
    e.preventDefault();
    const start = wrapEl.getBoundingClientRect().width;
    const [x0, y0] = [e.clientX, e.clientY];
    const eck = e.currentTarget as HTMLElement;
    eck.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => setBrett(start + Math.max(ev.clientX - x0, ev.clientY - y0));
    const up = () => {
      eck.removeEventListener('pointermove', move);
      eck.removeEventListener('pointerup', up);
      eck.removeEventListener('pointercancel', up);
      setBrett(brett.px, true);
    };
    eck.addEventListener('pointermove', move);
    eck.addEventListener('pointerup', up);
    eck.addEventListener('pointercancel', up);
  }
  let cg: Api | undefined;
  let promo = $state<{ orig: string; dest: string; color: 'white' | 'black'; file: number } | null>(null);

  function config() {
    return {
      fen: makeFen(pos.toSetup()),
      orientation,
      turnColor: pos.turn,
      check: pos.isCheck(),
      lastMove: lastMove as Key[] | undefined,
      highlight: { lastMove: true, check: true, custom: (felder ?? new Map()) as Map<Key, string> },
      movable: {
        free: false,
        color: interactive && !feldwahl ? pos.turn : undefined,
        dests: chessgroundDests(pos) as Map<Key, Key[]>,
        showDests: opt.brett_hinweise,
      },
      // Leon 19.12.: ziehen, anklicken oder beides (Optionen › Darstellung)
      draggable: { enabled: opt.brett_ziehen !== 'klicken', showGhost: true },
      selectable: { enabled: !!feldwahl || opt.brett_ziehen !== 'ziehen' },
    };
  }

  function afterMove(orig: Key, dest: Key) {
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) {
      promo = { orig, dest, color: piece.color, file: dest.charCodeAt(0) - 97 };
      return;
    }
    onmove?.(orig, dest);
  }

  function choose(role: Role | null) {
    const p = promo;
    promo = null;
    if (p && role) onmove?.(p.orig, p.dest, role);
    else cg?.set(config()); // abgebrochen: Brett zurücksetzen
  }

  onMount(() => {
    cg = Chessground(el, {
      ...config(),
      coordinates: coords,
      animation: { enabled: true, duration: 150 },
      premovable: { enabled: false },
      drawable: { enabled: true, eraseOnMovablePieceClick: !onzeichnung, autoShapes: shapes, brushes: { ...BRUSHES } as never, onChange: (s: DrawShape[]) => onzeichnung?.(s.map((x) => ({ orig: x.orig, dest: x.dest, brush: x.brush }))) },
      movable: { ...config().movable, events: { after: afterMove } },
      events: {
        select: (key: Key) => {
          if (feldwahl) {
            queueMicrotask(() => {
              cg?.selectSquare(null);
              feldwahl(key);
            });
            return;
          }
          if (!interactive || !ontarget) return;
          const piece = pos.board.get(parseSquare(key)!);
          if (piece?.color === pos.turn) return;
          // „select“ kommt VOR dem Zug: ist eine eigene Figur gewählt, die dorthin darf,
          // ist es ein normaler Zug. Sonst (nichts gewählt, oder eine Figur, die dort nicht
          // hinkann) gilt der Klick als 1-Klick-Ziel. Früher wurde nach dem letzten Zug
          // gefragt – das verschluckte „Bauer schlägt“ auf das Feld, auf das der Gegner
          // gerade gezogen hatte (Leon 19.12.).
          const gewaehlt = cg?.state.selected;
          if (gewaehlt && cg?.state.movable.dests?.get(gewaehlt)?.includes(key)) return;
          queueMicrotask(() => {
            cg?.selectSquare(null);
            ontarget(key);
          });
        },
      },
    });
    const mAus = markerEindeutig(el);
    const pAus = pfeileAuffrischen(el, cg);
    return () => {
      mAus();
      pAus();
      cg?.destroy();
    };
  });

  // Bewertungsbalken und Bedrohungspfeil (Ideen aus Ruru), nur auf Brettern mit Stockfish-Kasten
  const fenJetzt = $derived(makeFen(pos.toSetup()));
  const balken = $derived(interactive && opt.bewertungsbalken && anzeige.linie && anzeige.fen === fenJetzt ? anzeige.linie : null);
  // Zahl im Balken lesbar halten (Leon 13.12.): eine Nachkommastelle, ohne Plus
  const balkenText = (l: NonNullable<typeof balken>) => {
    const t = formatScore(l).replace(/^\+/, '');
    const z = /^-?\d+\.\d+$/.test(t) ? parseFloat(t) : NaN;
    return isNaN(z) ? t : Math.abs(z) >= 10 ? Math.round(z).toString() : z.toFixed(1);
  };
  const balkenWeiss = $derived(balken ? gewinnchance(balken) : 50);
  const drohPfeil = $derived<DrawShape[]>(
    interactive && anzeige.bedrohungAn && anzeige.bedrohung?.fen === fenJetzt
      ? [{ orig: anzeige.bedrohung.orig as Key, dest: anzeige.bedrohung.dest as Key, brush: 'droh' }]
      : [],
  );

  // Zugton, wenn sich Stellung und letzter Zug ändern (auch beim Blättern, wie Lichess)
  let tonVorher: { fen: string; n: number; lm: string } | null = null;
  $effect(() => {
    const fen = makeFen(pos.toSetup());
    const n = pos.board.occupied.size();
    const lm = lastMove ? lastMove.join('') : '';
    const v = tonVorher;
    tonVorher = { fen, n, lm };
    if (!v || v.fen === fen || !lm || !(toene ?? interactive)) return;
    ton(pos.isCheck() ? 'Check' : n < v.n ? 'Capture' : 'Move');
  });
  $effect(() => {
    cg?.set(config());
    cg?.setAutoShapes([...shapes, ...drohPfeil]);
  });
  // gespeicherte Zeichnung der Stellung zeigen (nur wo jemand sie verwaltet)
  $effect(() => {
    const z = zeichnung;
    void pos;
    if (onzeichnung) cg?.setShapes(z ? z.map((x) => ({ ...x })) : []);
  });

  // ---- Zugeingabe per Tastatur (wie BRETT_JS im alten Programm)
  let inp = $state<HTMLInputElement>();
  let typed = $state('');
  let wrong = $state(false);
  const showInput = $derived(keyinput && !!onmove);

  function check(force: boolean): boolean {
    const r = matchTyped(pos, typed);
    wrong = !!typed && !r.exact.length && !r.prefix;
    if (interactive && r.exact.length === 1 && (force || !r.prefix)) {
      const m = r.exact[0];
      typed = '';
      wrong = false;
      typing.on = true;
      onmove?.(m.from, m.to, m.promotion);
      return true;
    }
    return false;
  }

  function onInputKey(e: KeyboardEvent) {
    if (e.key === 'Enter' && typed) {
      e.preventDefault();
      e.stopPropagation();
      if (!check(true)) wrong = true;
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      typing.on = false;
      typed = '';
      wrong = false;
      inp?.blur();
      return;
    }
    // leeres Feld: Tasten, mit denen kein Zug beginnt (Leertaste, 1–9, Pfeile …), gehen an die Seite
    if (!typed && !e.ctrlKey && !e.altKey && !e.metaKey && (/^[1-9 ]$/.test(e.key) || /^(Arrow|Home|End|Delete|PageUp|PageDown|Enter)/.test(e.key))) {
      e.preventDefault();
      e.stopPropagation();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, bubbles: true, cancelable: true }));
    }
  }

  onMount(() => {
    installZ();
    // Wer zuletzt getippt hat, bleibt im Feld – auch wenn die Ansicht ein neues Brett aufbaut
    if (typing.on) setTimeout(() => {
      const a = document.activeElement as HTMLElement | null;
      if (inp?.isConnected && inp.offsetParent !== null && !tippt(a)) inp.focus({ preventScroll: true });
    }, 0);
  });

  const roles = ['queen', 'knight', 'rook', 'bishop'] as const;
  const promoLeft = $derived(promo ? ((orientation === 'white' ? promo.file : 7 - promo.file) * 12.5) : 0);
  const promoTop = $derived(promo && (promo.dest[1] === '8') !== (orientation === 'black'));
</script>

<div class="board-wrap" class:gross class:blass bind:this={wrapEl} onpointerdown={() => fokusFreigeben(wrapEl)}>
  {#if balken}
    <div class="eval-balken" class:schwarz-unten={orientation === 'black'} title={formatScore(balken)}>
      <div class="weiss" style:height="{balkenWeiss}%"></div>
      <span class="wert" class:oben={(orientation === 'white') === balkenWeiss < 50} class:hell={balkenWeiss < 50}>{balkenText(balken)}</span>
    </div>
  {/if}
  <div class="board" bind:this={el}></div>
  {#if ziehbar}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="griff" title={t('bt.groesse')} onpointerdown={griffDown} ondblclick={() => setBrett(null, true)}></div>
  {/if}
  {#if promo}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="promo-bg" onclick={() => choose(null)}>
      <div class="promo" class:top={promoTop} style:left="{promoLeft}%">
        {#each roles as role (role)}
          <!-- cg-wrap: Bild aus dem gewählten Figurensatz, wie auf dem Brett (Leon 30.12.) -->
          <button class="cg-wrap" aria-label={t(`bt.um.${role}`)} onclick={(e) => { e.stopPropagation(); choose(role); }}><piece class="{role} {promo.color}"></piece></button>
        {/each}
      </div>
    </div>
  {/if}
</div>
{#if showInput}
  <input
    use:portal={inputZiel}
    class="brett-tasten"
    class:falsch={wrong}
    bind:this={inp}
    bind:value={typed}
    oninput={() => check(false)}
    onkeydown={onInputKey}
    autocomplete="off"
    spellcheck="false"
    placeholder={t('bt.placeholder')}
    title={t('bt.title')}
  />
{/if}

<style>
  .brett-tasten {
    display: block;
    width: 180px;
    margin: 8px auto 0;
    padding: 4px 8px;
    font-size: 13px;
    text-align: center;
  }
  .brett-tasten:focus {
    outline: 2px solid var(--accent);
    outline-offset: 0;
  }
  /* Touch-Geräte: Zugeingabe per Tastatur blendet nur die Bildschirmtastatur ein */
  @media (hover: none) and (pointer: coarse) {
    .brett-tasten {
      display: none;
    }
  }
  .brett-tasten.falsch {
    border-color: #c62828;
    color: #c62828;
  }
  .board-wrap {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
  }
  .board-wrap.blass :global(cg-board piece) {
    opacity: 0.28;
    transition: opacity 0.12s;
  }
  .board-wrap.blass :global(cg-auto-pieces piece) {
    opacity: 1;
  }
  .board-wrap.gross {
    min-width: 280px;
  }
  .board {
    width: 100%;
    height: 100%;
  }
  .griff {
    position: absolute;
    right: -9px;
    bottom: -9px;
    width: 18px;
    height: 18px;
    cursor: nwse-resize;
    z-index: 5;
    touch-action: none;
    opacity: 0;
    transition: opacity 0.15s;
    background: linear-gradient(135deg, transparent 45%, var(--muted) 45% 55%, transparent 55% 65%, var(--muted) 65% 75%, transparent 75%);
  }
  .board-wrap:hover .griff {
    opacity: 0.8;
  }
  /* Feldkontrolle (Leon 14.12.): Rahmen leicht innerhalb des Feldes, damit man ihn dem Feld zuordnen kann;
     blau = Weiß, schwarz = Schwarz, gelb = umkämpft; dicker = wichtiger bzw. fester beherrscht */
  .board :global(square.vk-w1) { outline: 2px solid rgba(21, 70, 230, 0.9); outline-offset: -5px; }
  .board :global(square.vk-w2) { outline: 3.5px solid rgba(21, 70, 230, 0.95); outline-offset: -6.5px; }
  .board :global(square.vk-w3) { outline: 5px solid rgb(21, 70, 230); outline-offset: -8px; }
  .board :global(square.vk-b1) { outline: 2px solid rgba(15, 15, 15, 0.85); outline-offset: -5px; }
  .board :global(square.vk-b2) { outline: 3.5px solid rgba(15, 15, 15, 0.9); outline-offset: -6.5px; }
  .board :global(square.vk-b3) { outline: 5px solid rgb(10, 10, 10); outline-offset: -8px; }
  .board :global(square.vk-u1) { outline: 2px solid rgba(240, 210, 30, 0.95); outline-offset: -5px; }
  /* Figurenbewertung: farbiger Schein hinter der Figur (wie ChessBase „Visual evaluation“) */
  .board :global(square.fb-g) { background: radial-gradient(circle, rgba(60, 220, 60, 0.85) 0%, rgba(60, 220, 60, 0.45) 38%, transparent 66%); }
  .board :global(square.fb-y) { background: radial-gradient(circle, rgba(235, 220, 40, 0.9) 0%, rgba(235, 220, 40, 0.45) 38%, transparent 66%); }
  .board :global(square.fb-r) { background: radial-gradient(circle, rgba(235, 40, 40, 0.9) 0%, rgba(235, 40, 40, 0.45) 38%, transparent 66%); }
  /* abgerundete Ecken wie bei Lichess */
  .board :global(cg-board) {
    border-radius: 4px;
  }
  /* Leon 19.12.: bündig am Brett im schmalen Rand davor (main hat 24px Rand), das Brett rückt dafür nicht nach rechts */
  .eval-balken {
    position: absolute;
    right: calc(100% + 2px);
    top: 0;
    bottom: 0;
    width: 18px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    background: #403d39;
    border-radius: 3px;
    overflow: hidden;
    display: flex;
    flex-direction: column-reverse;
  }
  .eval-balken.schwarz-unten {
    flex-direction: column;
  }
  .eval-balken .weiss {
    background: #f0f0f0;
    transition: height 0.4s;
  }
  .eval-balken .wert {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 2px;
    font-size: 9px;
    font-weight: 700;
    text-align: center;
    color: #403d39;
  }
  .eval-balken .wert.oben {
    bottom: auto;
    top: 2px;
  }
  .eval-balken .wert.hell {
    color: #f0f0f0;
  }
  /* Handy: kein Rand vor dem Brett – schmaler Balken auf dem Brettrand, ohne Zahl */
  @media (max-width: 700px), (max-height: 500px) and (orientation: landscape) and (pointer: coarse) {
    .eval-balken {
      right: auto;
      left: 0;
      width: 7px;
      z-index: 3;
      border: none;
      border-radius: 4px 0 0 4px;
      opacity: 0.9;
    }
    .eval-balken .wert {
      display: none;
    }
    /* Zahlen am Rand neben dem Balken statt darunter */
    .eval-balken + .board :global(cg-container coords.ranks) {
      left: 9px;
    }
  }
  .promo-bg {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    z-index: 10;
  }
  .promo {
    position: absolute;
    width: 12.5%;
    display: flex;
    flex-direction: column;
    bottom: 0;
  }
  .promo.top {
    top: 0;
    bottom: auto;
  }
  .promo button {
    aspect-ratio: 1;
    box-sizing: border-box;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: #b0b0b0;
  }
  .promo button:hover:not(:disabled) {
    background: #d59020;
  }
  /* so groß wie die Figuren auf dem Brett */
  .promo piece {
    width: 100%;
    height: 100%;
  }
</style>

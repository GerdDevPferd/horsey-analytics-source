<script lang="ts">
  import { markerEindeutig } from './markerEindeutig';
  import { pfeileAuffrischen } from './pfeileAuffrischen';
  // Stellung aufbauen (Leon 15.12.): Figuren frei ziehen, aus der Leiste setzen oder vom Brett ziehen zum Entfernen,
  // dazu Zugrecht, Rochaderechte und FEN. „Übernehmen“ öffnet die Stellung als neuen Analyse-Tab.
  import { onMount } from 'svelte';
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { Key, Piece } from '@lichess-org/chessground/types';
  import { parseFen, makeFen, makeBoardFen, INITIAL_FEN, EMPTY_BOARD_FEN } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import { parseSquare } from 'chessops/util';
  import type { SquareName } from 'chessops/types';
  import { t } from './i18n.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    fen: string;
    onok: (fen: string) => void;
    onzu: () => void;
    /** Vorlage zum Abgleichen, z. B. das Diagramm aus dem Buch (Bild-URL) */
    bild?: string;
    /** schmale Fassung ohne Abdunkeln für die rechte Spalte (Buchleser, Leon 23.12.) */
    seitlich?: boolean;
    /** Beschriftung von „Übernehmen“ und ein zweiter Weg daneben */
    okText?: string;
    zweiter?: { text: string; onok: (fen: string) => void };
    hinweis?: string;
    /** eingekreiste Felder, die man genauer ansehen sollte („e4“) */
    unsicher?: string[];
    /** wer am Zug ist, ist nur geraten: Auswahl hervorheben */
    zugOffen?: boolean;
    /** Schwarz unten zeigen */
    schwarzUnten?: boolean;
    /** Diagramm neu lesen, weil im Buch die andere Seite unten steht */
    onunten?: (seite: 'w' | 'b') => void;
  }
  let { fen, onok, onzu, bild, seitlich = false, okText, zweiter, hinweis, unsicher = [], zugOffen = false, schwarzUnten = false, onunten }: Props = $props();

  // svelte-ignore state_referenced_locally
  const start = ((r) => (r.isOk ? r.value : parseFen(INITIAL_FEN).unwrap()))(parseFen(fen));
  let zug = $state<'w' | 'b'>(start.turn === 'white' ? 'w' : 'b');
  const rechte0 = makeFen(start).split(' ')[2];
  let rochade = $state({ K: rechte0.includes('K'), Q: rechte0.includes('Q'), k: rechte0.includes('k'), q: rechte0.includes('q') });
  let brettFen = $state(makeBoardFen(start.board));
  // svelte-ignore state_referenced_locally
  let dreh = $state(schwarzUnten);
  let werkzeug = $state<string>('');
  let fehler = $state('');
  let el: HTMLDivElement;
  let cg: Api | undefined;

  const ROLLEN = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const;
  const fenText = $derived(`${brettFen} ${zug} ${(rochade.K ? 'K' : '') + (rochade.Q ? 'Q' : '') + (rochade.k ? 'k' : '') + (rochade.q ? 'q' : '') || '-'} - 0 1`);

  function lesen() {
    if (!cg) return;
    brettFen = cg.getFen();
    kreise();
  }
  /** Kreise nur, solange auf dem Feld noch steht, was erkannt wurde */
  // svelte-ignore state_referenced_locally
  const erkannt = start.board;
  function kreise() {
    if (!cg || !unsicher.length) return;
    const jetzt = parseFen(`${cg.getFen()} w - - 0 1`);
    if (jetzt.isErr) return;
    const gleich = (k: string) => {
      const a = jetzt.value.board.get(parseSquare(k as SquareName));
      const b = erkannt.get(parseSquare(k as SquareName));
      return a?.role === b?.role && a?.color === b?.color;
    };
    cg.setAutoShapes(unsicher.filter(gleich).map((k) => ({ orig: k as Key, brush: 'yellow' })));
  }
  onMount(() => {
    cg = Chessground(el, {
      fen: brettFen,
      orientation: dreh ? 'black' : 'white',
      coordinates: true,
      movable: { free: true, color: 'both', showDests: false },
      draggable: { deleteOnDropOff: true, showGhost: true },
      premovable: { enabled: false },
      animation: { enabled: false },
      highlight: { lastMove: false },
      events: {
        change: lesen,
        select: (k: Key) => {
          if (!werkzeug) return;
          queueMicrotask(() => {
            if (werkzeug === 'weg') cg!.setPieces(new Map([[k, undefined]]));
            else {
              const [c, r] = werkzeug.split('-');
              cg!.setPieces(new Map([[k, { color: c as 'white' | 'black', role: r as Piece['role'] }]]));
            }
            cg!.selectSquare(null);
            lesen();
          });
        },
      },
    });
    kreise();
    const mAus = markerEindeutig(el);
    const pAus = pfeileAuffrischen(el, cg);
    return () => {
      mAus();
      pAus();
      cg?.destroy();
    };
  });
  function setze(f: string) {
    brettFen = f;
    cg?.set({ fen: f });
    kreise();
  }
  function fenEingabe(v: string) {
    const s = parseFen(v.trim());
    if (s.isErr) {
      fehler = t('sa.fenFalsch');
      return;
    }
    fehler = '';
    setze(makeBoardFen(s.value.board));
    zug = s.value.turn === 'white' ? 'w' : 'b';
    const r = makeFen(s.value).split(' ')[2];
    rochade = { K: r.includes('K'), Q: r.includes('Q'), k: r.includes('k'), q: r.includes('q') };
  }
  function uebernehmen(ziel: (fen: string) => void) {
    // Rochaderechte, die nicht zur Stellung passen, still entfernen (chessops prüft das selbst)
    const s = parseFen(fenText);
    if (s.isErr) {
      fehler = t('sa.fenFalsch');
      return;
    }
    const p = Chess.fromSetup(s.value);
    if (p.isErr) {
      fehler = t('sa.ungueltig');
      return;
    }
    ziel(makeFen(p.value.toSetup()));
  }
  function drehen() {
    dreh = !dreh;
    cg?.set({ orientation: dreh ? 'black' : 'white' });
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && seitlich) onzu(); }} />

<div class="bg" class:seitlich role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget && !seitlich) onzu(); }}>
  <div class="dlg panel" role="dialog" aria-label={t('sa.titel')}>
    <h3>{t('sa.titel')}{#if seitlich}<button class="ik zu" title={t('dlg.cancel')} aria-label={t('dlg.cancel')} onclick={onzu}>×</button>{/if}</h3>
    {#if hinweis}<p class="muted klein hinweis">{hinweis}</p>{/if}
    <div class="inhalt">
      <div class="brett-spalte">
        {#each [dreh ? 'white' : 'black', dreh ? 'black' : 'white'] as farbe, i (farbe)}
          <div class="leiste" style:order={i === 0 ? 0 : 2}>
            {#each ROLLEN as r (r)}
              <button class="fig cg-wrap" class:an={werkzeug === `${farbe}-${r}`} title={t('sa.setzenT')} onclick={() => (werkzeug = werkzeug === `${farbe}-${r}` ? '' : `${farbe}-${r}`)}>
                <piece class="{farbe} {r}"></piece>
              </button>
            {/each}
            {#if i === 1}
              <button class="fig weg" class:an={werkzeug === 'weg'} title={t('sa.wegT')} onclick={() => (werkzeug = werkzeug === 'weg' ? '' : 'weg')}><Icon name="del" size={18} /></button>
            {/if}
          </div>
        {/each}
        <div class="brett" style:order="1"><div class="cg" bind:this={el}></div></div>
      </div>
      <div class="seite">
        {#if bild}<img class="vorlage" src={bild} alt={t('sa.vorlage')} title={t('sa.vorlage')} />{/if}
        <label>{t('sa.amZug')}
          <select bind:value={zug} class:offen={zugOffen}>
            <option value="w">{t('ed.white')}</option>
            <option value="b">{t('ed.black')}</option>
          </select>
        </label>
        {#if onunten}
          <label>{t('bu.untenBuch')}
            <select value={schwarzUnten ? 'b' : 'w'} onchange={(e) => onunten(e.currentTarget.value as 'w' | 'b')}>
              <option value="w">{t('ed.white')}</option>
              <option value="b">{t('ed.black')}</option>
            </select>
          </label>
        {/if}
        <fieldset>
          <legend>{t('sa.rochade')}</legend>
          <label class="h"><input type="checkbox" bind:checked={rochade.K} /> {t('ed.white')} O-O</label>
          <label class="h"><input type="checkbox" bind:checked={rochade.Q} /> {t('ed.white')} O-O-O</label>
          <label class="h"><input type="checkbox" bind:checked={rochade.k} /> {t('ed.black')} O-O</label>
          <label class="h"><input type="checkbox" bind:checked={rochade.q} /> {t('ed.black')} O-O-O</label>
        </fieldset>
        <div class="knoepfe">
          <button onclick={() => { setze(makeBoardFen(parseFen(INITIAL_FEN).unwrap().board)); zug = 'w'; rochade = { K: true, Q: true, k: true, q: true }; }}>{t('sa.grund')}</button>
          <button onclick={() => { setze(EMPTY_BOARD_FEN); rochade = { K: false, Q: false, k: false, q: false }; }}>{t('sa.leer')}</button>
          <button class="ik" title={t('ed.drehT')} aria-label={t('ed.drehT')} onclick={drehen}><Icon name="flip" size={16} /></button>
        </div>
        <label>FEN
          <input class="fen" value={fenText} onchange={(e) => fenEingabe(e.currentTarget.value)} spellcheck="false" />
        </label>
        <p class="muted klein ziehT">{t('sa.hinweis')}</p>
        {#if fehler}<p class="error klein">{fehler}</p>{/if}
      </div>
    </div>
    <div class="btns">
      {#if zweiter}<button onclick={() => uebernehmen(zweiter.onok)}>{zweiter.text}</button>{/if}
      <button class="primary" onclick={() => uebernehmen(onok)}>{okText ?? t('sa.ok')}</button>
      {#if !seitlich}<button onclick={onzu}>{t('dlg.cancel')}</button>{/if}
    </div>
  </div>
</div>

<style>
  .vorlage { display: block; width: 100%; max-width: 280px; height: auto; border: 1px solid var(--line); margin-bottom: 8px; image-rendering: auto; }
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.38);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    width: min(820px, 96vw);
    max-height: 96vh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .inhalt {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
  .brett-spalte {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(440px, 86vw);
  }
  .brett {
    width: 100%;
    aspect-ratio: 1;
  }
  .cg {
    width: 100%;
    height: 100%;
  }
  .leiste {
    display: flex;
    gap: 4px;
  }
  .fig {
    width: 46px;
    height: 46px;
    padding: 2px;
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .fig piece {
    position: absolute;
    inset: 3px;
    width: auto;
    height: auto;
    background-size: cover;
  }
  .fig.an {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .seite {
    flex: 1;
    min-width: 220px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 13px;
  }
  .seite label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .seite label.h {
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 8px 8px 8px;
    margin: 0;
  }
  legend {
    font-size: 12px;
    color: var(--muted);
  }
  .knoepfe {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .fen {
    font: 12px ui-monospace, monospace;
    width: 100%;
  }
  .offen {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .klein {
    font-size: 12px;
  }
  .btns {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  /* rechte Spalte: alles untereinander; nur das Brett schrumpft, wenn die Höhe knapp ist, damit nichts scrollt */
  .seitlich {
    position: static;
    background: none;
    display: block;
    height: 100%;
  }
  .seitlich .dlg {
    width: 100%;
    height: 100%;
    max-height: none;
    box-sizing: border-box;
    gap: 8px;
    padding: 0;
    border: none;
    background: none;
    box-shadow: none;
  }
  .seitlich h3,
  .seitlich .hinweis {
    order: -2;
  }
  .seitlich h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 14px;
  }
  .seitlich .hinweis {
    margin: 0;
    line-height: 1.3;
  }
  .seitlich .inhalt,
  .seitlich .brett-spalte {
    flex: 0 1 auto;
    min-height: 0;
  }
  .seitlich .inhalt {
    flex-direction: column;
    flex-wrap: nowrap;
    gap: 8px;
  }
  .seitlich .brett-spalte {
    width: 100%;
    gap: 4px;
  }
  .seitlich .leiste {
    flex: none;
    justify-content: center;
  }
  .seitlich .brett {
    flex: 0 1 auto;
    min-height: 0;
    container-type: size;
  }
  .seitlich .cg {
    width: min(100cqw, 100cqh);
    height: min(100cqw, 100cqh);
    margin: 0 auto;
  }
  .seitlich .fig {
    width: 32px;
    height: 32px;
  }
  .seitlich .seite {
    flex: none;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 8px;
    min-width: 0;
    align-items: start;
    font-size: 12px;
  }
  .seitlich .vorlage {
    width: 112px;
    margin: 0;
    grid-row: span 3;
  }
  .seitlich .seite label {
    flex-direction: row;
    align-items: center;
    gap: 8px;
  }
  .seitlich fieldset {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: start;
    gap: 2px 16px;
    padding: 2px 8px 4px;
    grid-column: 2;
  }
  .seitlich .knoepfe {
    grid-column: 2;
  }
  .seitlich .knoepfe button {
    padding: 2px 8px;
  }
  .seitlich .seite > label:has(.fen),
  .seitlich .seite > .error {
    grid-column: 1 / -1;
    margin: 0;
  }
  .seitlich .ziehT {
    display: none;
  }
  /* am PC liegt das Diagramm offen daneben: ohne Vorlage bleibt mehr Höhe für das Brett */
  @media (min-width: 701px) {
    .seitlich .vorlage {
      display: none;
    }
    .seitlich .knoepfe {
      justify-self: end;
    }
    .seitlich fieldset {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      gap: 2px 8px;
      justify-content: space-between;
      order: 1;
      padding: 0 8px 4px;
    }
    .seitlich fieldset label.h {
      gap: 4px;
      white-space: nowrap;
    }
    .seitlich fieldset input {
      margin: 0;
    }
    .seitlich .seite > label:has(.fen),
    .seitlich .seite > .error {
      order: 2;
    }
  }
  /* oben, denn unten rechts liegt das Prozess-Fenster */
  .seitlich .btns {
    order: -1;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 8px;
  }
  .seitlich .btns button {
    padding: 4px 8px;
    font-size: 12.5px;
  }
  /* Handy quer: lieber rollen als ein winziges Brett */
  @media (max-height: 500px) and (pointer: coarse) {
    .seitlich .dlg {
      height: auto;
    }
    .seitlich .inhalt,
    .seitlich .brett-spalte,
    .seitlich .brett {
      flex: none;
    }
    .seitlich .brett {
      height: 260px;
    }
  }
</style>

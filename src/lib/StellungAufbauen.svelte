<script lang="ts">
  import { markerEindeutig } from './markerEindeutig';
  // Stellung aufbauen (Leon 15.12.): Figuren frei ziehen, aus der Leiste setzen oder vom Brett ziehen zum Entfernen,
  // dazu Zugrecht, Rochaderechte und FEN. „Übernehmen“ öffnet die Stellung als neuen Analyse-Tab.
  import { onMount } from 'svelte';
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { Key, Piece } from '@lichess-org/chessground/types';
  import { parseFen, makeFen, makeBoardFen, INITIAL_FEN, EMPTY_BOARD_FEN } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import { t } from './i18n.svelte';
  import Icon from './Icon.svelte';

  interface Props {
    fen: string;
    onok: (fen: string) => void;
    onzu: () => void;
    /** Vorlage zum Abgleichen, z. B. das Diagramm aus dem Buch (Bild-URL) */
    bild?: string;
  }
  let { fen, onok, onzu, bild }: Props = $props();

  // svelte-ignore state_referenced_locally
  const start = ((r) => (r.isOk ? r.value : parseFen(INITIAL_FEN).unwrap()))(parseFen(fen));
  let zug = $state<'w' | 'b'>(start.turn === 'white' ? 'w' : 'b');
  const rechte0 = makeFen(start).split(' ')[2];
  let rochade = $state({ K: rechte0.includes('K'), Q: rechte0.includes('Q'), k: rechte0.includes('k'), q: rechte0.includes('q') });
  let brettFen = $state(makeBoardFen(start.board));
  let dreh = $state(false);
  let werkzeug = $state<string>('');
  let fehler = $state('');
  let el: HTMLDivElement;
  let cg: Api | undefined;

  const ROLLEN = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const;
  const fenText = $derived(`${brettFen} ${zug} ${(rochade.K ? 'K' : '') + (rochade.Q ? 'Q' : '') + (rochade.k ? 'k' : '') + (rochade.q ? 'q' : '') || '-'} - 0 1`);

  function lesen() {
    if (cg) brettFen = cg.getFen();
  }
  onMount(() => {
    cg = Chessground(el, {
      fen: brettFen,
      orientation: 'white',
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
    const mAus = markerEindeutig(el);
    return () => {
      mAus();
      cg?.destroy();
    };
  });
  function setze(f: string) {
    brettFen = f;
    cg?.set({ fen: f });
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
  function uebernehmen() {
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
    onok(makeFen(p.value.toSetup()));
  }
  function drehen() {
    dreh = !dreh;
    cg?.set({ orientation: dreh ? 'black' : 'white' });
  }
</script>

<div class="bg" role="presentation" onmousedown={(e) => { if (e.target === e.currentTarget) onzu(); }}>
  <div class="dlg panel" role="dialog" aria-label={t('sa.titel')}>
    <h3>{t('sa.titel')}</h3>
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
          <select bind:value={zug}>
            <option value="w">{t('ed.white')}</option>
            <option value="b">{t('ed.black')}</option>
          </select>
        </label>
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
        <p class="muted klein">{t('sa.hinweis')}</p>
        {#if fehler}<p class="error klein">{fehler}</p>{/if}
      </div>
    </div>
    <div class="btns">
      <button class="primary" onclick={uebernehmen}>{t('sa.ok')}</button>
      <button onclick={onzu}>{t('dlg.cancel')}</button>
    </div>
  </div>
</div>

<style>
  .vorlage { display: block; width: 100%; max-width: 280px; height: auto; border: 1px solid var(--line); margin-bottom: 6px; image-rendering: auto; }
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
    gap: 10px;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  .inhalt {
    display: flex;
    gap: 22px;
    flex-wrap: wrap;
  }
  .brett-spalte {
    display: flex;
    flex-direction: column;
    gap: 6px;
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
    gap: 10px;
    font-size: 13px;
  }
  .seite label {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .seite label.h {
    flex-direction: row;
    align-items: center;
    gap: 6px;
  }
  fieldset {
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 6px 10px 8px;
    margin: 0;
  }
  legend {
    font-size: 12px;
    color: var(--muted);
  }
  .knoepfe {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .fen {
    font: 12px ui-monospace, monospace;
    width: 100%;
  }
  .klein {
    font-size: 12px;
  }
  .btns {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>

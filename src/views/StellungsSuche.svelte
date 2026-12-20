<script lang="ts">
  import { markerEindeutig } from '../lib/markerEindeutig';
  // Repertoire › Werkzeuge › Stellungssuche (Leon 19.12., Punkt 26): Muster aufbauen, in Repertoire,
  // eigenen Partien und eigenen Datenbanken suchen, Treffer im Analysebrett öffnen.
  import { onMount } from 'svelte';
  import { Chessground } from '@lichess-org/chessground';
  import type { Api } from '@lichess-org/chessground/api';
  import type { Key, Piece } from '@lichess-org/chessground/types';
  import { EMPTY_BOARD_FEN, INITIAL_FEN } from 'chessops/fen';
  import { t } from '../lib/i18n.svelte';
  import Icon from '../lib/Icon.svelte';
  import Help from '../lib/Help.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import * as S from '../lib/stellungsSuche';
  import * as E from '../lib/eigeneDbs.svelte';

  const START = INITIAL_FEN;
  const ROLLEN = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'] as const;
  const LS = 'ss-einst';
  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem(LS) ?? '{}') as Partial<S.Suche>;
    } catch {
      return {};
    }
  })();
  let s = $state<S.Suche>({ boardFen: '8/8/8/8/3P4/8/8/8', modus: 'figuren', gespiegelt: false, bisPly: 40, rep: true, eigene: true, dbs: [], ...gespeichert });
  let werkzeug = $state('white-pawn');
  let dreh = $state(false);
  let el: HTMLDivElement;
  let cg: Api | undefined;
  let laeuft = $state('');
  let stopp = false;
  let erg = $state.raw<{ treffer: S.Treffer[]; voll: boolean } | null>(null);
  let filter = $state<'alle' | S.Treffer['quelle']>('alle');

  E.laden().then(() => (s.dbs = s.dbs.filter((id) => E.edb.liste.some((d) => d.id === id))));

  onMount(() => {
    cg = Chessground(el, {
      fen: s.boardFen,
      coordinates: true,
      movable: { free: true, color: 'both', showDests: false },
      draggable: { deleteOnDropOff: true, showGhost: true },
      premovable: { enabled: false },
      animation: { enabled: false },
      highlight: { lastMove: false },
      events: {
        change: () => (s.boardFen = cg!.getFen()),
        select: (k: Key) => {
          if (!werkzeug) return;
          queueMicrotask(() => {
            if (werkzeug === 'weg') cg!.setPieces(new Map([[k, undefined]]));
            else {
              const [c, r] = werkzeug.split('-');
              const alt = cg!.state.pieces.get(k);
              // gleiche Figur noch einmal antippen = entfernen
              if (alt && alt.color === c && alt.role === r) cg!.setPieces(new Map([[k, undefined]]));
              else cg!.setPieces(new Map([[k, { color: c as 'white' | 'black', role: r as Piece['role'] }]]));
            }
            cg!.selectSquare(null);
            s.boardFen = cg!.getFen();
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
    s.boardFen = f;
    cg?.set({ fen: f });
  }
  function drehen() {
    dreh = !dreh;
    cg?.set({ orientation: dreh ? 'black' : 'white' });
  }

  async function suchen() {
    localStorage.setItem(LS, JSON.stringify($state.snapshot(s)));
    stopp = false;
    erg = null;
    laeuft = t('ss.sucht');
    try {
      erg = await S.suchen(
        $state.snapshot(s),
        (q, n) => (laeuft = t('ss.suchtIn', { q: q === 'rep' ? t('ss.rep') : q === 'eigene' ? t('ex.meine') : q, n })),
        () => stopp,
      );
    } finally {
      laeuft = '';
    }
  }
  const zahl = (q: S.Treffer['quelle']) => erg?.treffer.filter((x) => x.quelle === q).length ?? 0;
  const gezeigt = $derived(erg ? erg.treffer.filter((x) => filter === 'alle' || x.quelle === filter) : []);
  function oeffnen(x: S.Treffer) {
    openInAnalysis(START, x.ucis, x.ply, x.titel, x.dreh);
  }
  function dbUmschalten(id: string) {
    s.dbs = s.dbs.includes(id) ? s.dbs.filter((x) => x !== id) : [...s.dbs, id];
  }
</script>

<div class="ss">
  <div class="links">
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
    <div class="knoepfe" style:order="3">
      <button onclick={() => setze(EMPTY_BOARD_FEN)}>{t('sa.leer')}</button>
      <button onclick={() => setze(START.split(' ')[0])}>{t('sa.grund')}</button>
      <button class="ik" title={t('ed.drehT')} aria-label={t('ed.drehT')} onclick={drehen}><Icon name="flip" size={16} /></button>
    </div>
  </div>

  <div class="rechts">
    <h3>{t('ss.titel')}<Help text={t('ss.hilfe')} /></h3>
    <fieldset>
      <legend>{t('ss.wie')}</legend>
      <label><input type="radio" bind:group={s.modus} value="figuren" /> {t('ss.mFiguren')}</label>
      <label><input type="radio" bind:group={s.modus} value="bauern" /> {t('ss.mBauern')}</label>
      <label><input type="radio" bind:group={s.modus} value="genau" /> {t('ss.mGenau')}</label>
      <label class="neben"><input type="checkbox" bind:checked={s.gespiegelt} /> {t('ss.gespiegelt')}</label>
    </fieldset>
    <fieldset>
      <legend>{t('ss.wo')}</legend>
      <label><input type="checkbox" bind:checked={s.rep} /> {t('ss.rep')}</label>
      <label><input type="checkbox" bind:checked={s.eigene} /> {t('ex.meine')}</label>
      {#each E.edb.liste as d (d.id)}
        <label><input type="checkbox" checked={s.dbs.includes(d.id)} onchange={() => dbUmschalten(d.id)} /> {d.name} <span class="muted">({d.n})</span></label>
      {/each}
      <label class="neben">{t('ss.bis')} <input type="number" min="2" max="200" bind:value={s.bisPly} /> {t('ss.halbzuege')}</label>
    </fieldset>
    <div class="aktion">
      {#if laeuft}
        <button onclick={() => (stopp = true)}>{t('pq.cancel')}</button> <span class="muted">{laeuft}</span>
      {:else}
        <button class="primary" disabled={S.musterLeer(s.boardFen) || (!s.rep && !s.eigene && !s.dbs.length)} onclick={suchen}>{t('ss.suchen')}</button>
        {#if S.musterLeer(s.boardFen)}<span class="muted">{t('ss.leer')}</span>{/if}
      {/if}
    </div>

    {#if erg}
      <div class="kopf">
        <b>{t('ss.treffer', { n: erg.treffer.length })}{erg.voll ? '+' : ''}</b>
        <span class="seg">
          <button class:an={filter === 'alle'} onclick={() => (filter = 'alle')}>{t('ss.alle')}</button>
          {#if zahl('rep')}<button class:an={filter === 'rep'} onclick={() => (filter = 'rep')}>{t('ss.rep')} {zahl('rep')}</button>{/if}
          {#if zahl('eigene')}<button class:an={filter === 'eigene'} onclick={() => (filter = 'eigene')}>{t('ex.meine')} {zahl('eigene')}</button>{/if}
          {#if zahl('edb')}<button class:an={filter === 'edb'} onclick={() => (filter = 'edb')}>{t('edb.kurz')} {zahl('edb')}</button>{/if}
        </span>
      </div>
      {#if erg.voll}<p class="muted klein">{t('ss.voll')}</p>{/if}
      {#if !erg.treffer.length}<p class="muted">{t('ss.keine')}</p>{/if}
      <ul class="liste">
        {#each gezeigt as x, i (i)}
          <li>
            <button class="link" title={t('ss.oeffnenT')} onclick={() => oeffnen(x)}>{x.titel}</button>
            <span class="muted klein">{t('ss.zug', { n: Math.ceil(x.ply / 2) })} · {x.unter}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>

<style>
  .ss {
    display: grid;
    grid-template-columns: auto minmax(280px, 1fr);
    justify-content: start;
    gap: 24px;
    align-items: start;
  }
  .links {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(440px, 90vw);
  }
  .brett {
    width: 100%;
    aspect-ratio: 1;
  }
  .cg {
    width: 100%;
    height: 100%;
  }
  .leiste,
  .knoepfe {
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
  .rechts {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 13px;
    min-width: 0;
  }
  h3 {
    margin: 0;
    font-size: 16px;
  }
  fieldset {
    border: none;
    border-top: 1px solid var(--line);
    padding: 6px 0 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  legend {
    color: var(--muted);
    padding: 0 6px 0 0;
  }
  .neben {
    margin-top: 4px;
  }
  .neben input[type='number'] {
    width: 56px;
  }
  .kopf {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 14px;
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    background: none;
    padding: 2px 10px;
    font-size: 12px;
  }
  .seg button + button {
    border-left: 1px solid var(--line);
  }
  .seg button.an {
    background: var(--accent);
    color: var(--accent-text, #fff);
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 60vh;
    overflow: auto;
  }
  .liste li {
    display: flex;
    flex-direction: column;
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
  }
  .liste .link {
    text-align: left;
    padding: 0;
    border: none;
    background: none;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
  }
  .liste .link:hover {
    text-decoration: underline;
  }
  .klein {
    font-size: 12px;
    margin: 0;
  }
  @media (max-width: 700px) {
    .ss {
      grid-template-columns: 1fr;
    }
  }
</style>

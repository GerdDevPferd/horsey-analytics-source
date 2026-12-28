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
  import Mehr from '../lib/Mehr.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { partieOeffnen } from '../lib/partieLink';
  import * as S from '../lib/stellungsSuche';
  import * as E from '../lib/eigeneDbs.svelte';
  import MiniBrett from '../lib/MiniBrett.svelte';
  import LabelWahl from '../lib/LabelWahl.svelte';
  import { epdVon } from '../lib/labels.svelte';
  import { openInEditor } from '../lib/nav';
  import { Chess } from 'chessops/chess';
  import { parseFen } from 'chessops/fen';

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
    if (x.partie) return partieOeffnen(x.partie, x.ply);
    openInAnalysis(START, x.ucis, x.ply, x.titel, x.dreh);
  }
  // Vorschau beim Überfahren der Liste (Leon 20.12.)
  let vorschau = $state<{ x: S.Treffer; top: number; left: number } | null>(null);
  const vorschauPos = $derived.by(() => {
    if (!vorschau) return null;
    const f = parseFen(vorschau.x.fen);
    if (f.isErr) return null;
    const p = Chess.fromSetup(f.value);
    return p.isErr ? null : p.value;
  });
  function zeigen(e: MouseEvent, x: S.Treffer) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const B = 220;
    const left = r.left - B - 12 > 0 ? r.left - B - 12 : Math.min(innerWidth - B - 8, r.right + 12);
    vorschau = { x, top: Math.max(8, Math.min(innerHeight - B - 8, r.top + r.height / 2 - B / 2)), left };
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
    </fieldset>
    <fieldset>
      <legend>{t('ss.wo')}</legend>
      <label><input type="checkbox" bind:checked={s.rep} /> {t('ss.rep')}</label>
      <label><input type="checkbox" bind:checked={s.eigene} /> {t('ex.meine')}</label>
      {#each E.edb.liste as d (d.id)}
        <label><input type="checkbox" checked={s.dbs.includes(d.id)} onchange={() => dbUmschalten(d.id)} /> {d.name} <span class="muted">({d.n})</span></label>
      {/each}
    </fieldset>
    <div class="aktion">
      {#if laeuft}
        <button onclick={() => (stopp = true)}>{t('pq.cancel')}</button> <span class="muted">{laeuft}</span>
      {:else}
        <button class="primary" disabled={S.musterLeer(s.boardFen) || (!s.rep && !s.eigene && !s.dbs.length)} onclick={suchen}>{t('ss.suchen')}</button>
        {#if S.musterLeer(s.boardFen)}<span class="muted">{t('ss.leer')}</span>{/if}
      {/if}
      <Mehr abweichend={[s.gespiegelt && t('ss.gespiegelt'), s.bisPly !== 40 && `${t('ss.bis')} ${s.bisPly} ${t('ss.halbzuege')}`]}>
        <div class="weitere">
          <label class="neben"><input type="checkbox" bind:checked={s.gespiegelt} /> {t('ss.gespiegelt')}</label>
          <label class="neben">{t('ss.bis')} <input type="number" min="2" max="200" bind:value={s.bisPly} /> {t('ss.halbzuege')}</label>
        </div>
      </Mehr>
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
          <li onmouseenter={(e) => zeigen(e, x)} onmouseleave={() => (vorschau = null)}>
            <div class="zeile">
              <button class="link" title={t('ss.oeffnenT')} onclick={() => oeffnen(x)}>{x.titel}</button>
              <span class="ziele">
                <button class="ik" title={t('ss.analyseT')} aria-label={t('ss.analyseT')} onclick={() => oeffnen(x)}><Icon name="brett" size={15} /></button>
                <button class="ik" title={t('ss.editorT')} aria-label={t('ss.editorT')} onclick={() => openInEditor(x.dreh ? 'black' : 'white', x.sans)}><Icon name="baum" size={15} /></button>
              </span>
            </div>
            <span class="muted klein">{t('ss.zug', { n: Math.ceil(x.ply / 2) })} · {x.unter}</span>
            <LabelWahl epd={epdVon(x.fen)} />
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>
{#if vorschau && vorschauPos}
  <div class="vorschau" style:top="{vorschau.top}px" style:left="{vorschau.left}px" aria-hidden="true">
    <MiniBrett pos={vorschauPos} orientation={vorschau.x.dreh ? 'black' : 'white'} />
  </div>
{/if}

<style>
  .ss {
    display: grid;
    grid-template-columns: auto minmax(280px, 1fr);
    justify-content: start;
    gap: 32px;
    align-items: start;
  }
  .links {
    display: flex;
    flex-direction: column;
    gap: 8px;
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
  .aktion {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 8px;
    align-items: center;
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
    gap: 8px;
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
    padding: 8px 0 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  legend {
    color: var(--muted);
    padding: 0 8px 0 0;
  }
  .weitere {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .neben input[type='number'] {
    width: 56px;
  }
  .kopf {
    display: flex;
    gap: 16px;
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
  .liste .zeile {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .liste .zeile .link {
    flex: 1;
    min-width: 0;
  }
  .ziele {
    display: inline-flex;
    gap: 2px;
  }
  .ziele .ik {
    padding: 2px 4px;
    line-height: 0;
  }
  .liste li {
    gap: 2px;
  }
  .vorschau {
    position: fixed;
    width: 220px;
    height: 220px;
    z-index: 80;
    pointer-events: none;
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.25);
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

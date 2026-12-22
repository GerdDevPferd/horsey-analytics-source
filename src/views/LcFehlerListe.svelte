<script lang="ts">
  // Auswertung › Fehler, unterer Teil (Leon 22.12.): die häufigsten Fehler je Repertoire
  import { makeSquare, parseUci } from 'chessops/util';
  import type { NormalMove } from 'chessops/types';
  import type { Position } from 'chessops/chess';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Help from '../lib/Help.svelte';
  import Icon from '../lib/Icon.svelte';
  import { t, zeigeSan, zeigeZuege } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { haeufigsteFehler, type Fehler, type RepFehler } from '../lib/fehlerListe';
  import { STUFEN, type Stufe } from '../lib/fehlerKarte';
  import { linkAt, type Color, type GameEntry } from '../lib/games';
  import { run, selectedReps } from '../lib/gamesRun.svelte';
  import { openInEditor } from '../lib/nav';
  import { pathText } from '../lib/report';
  import { sichereUrl } from '../lib/sicher';

  let { partien, stufe, farbe }: { partien: GameEntry[]; stufe: Stufe; farbe: '' | Color } = $props();

  const ZEIGE = 5;
  const ARTEN = ['alle', 'rep', 'bew'] as const;
  type Art = (typeof ARTEN)[number];
  const gemerkt = localStorage.getItem('fl-art') as Art;
  let art = $state<Art>(ARTEN.includes(gemerkt) ? gemerkt : 'alle');
  $effect(() => localStorage.setItem('fl-art', art));
  let offen = $state<Record<string, boolean>>({});

  const alle = $derived.by(() => {
    void run.version;
    return haeufigsteFehler(partien, selectedReps(run.reps), STUFEN[stufe]);
  });
  const reps = $derived(alle.filter((r) => !farbe || r.farbe === farbe));
  const passend = (r: RepFehler) => r.fehler.filter((f) => art === 'alle' || (art === 'rep') === !!f.erwartet.length);

  function pfeil(pos: Position, uci: string, brush: string): DrawShape {
    const m = parseUci(uci) as NormalMove;
    const p = pos.board.get(m.from);
    const z = pos.board.get(m.to);
    // Rochade steht als „König schlägt Turm“, der Pfeil zeigt auf das Zielfeld des Königs
    const ziel = p?.role === 'king' && z?.role === 'rook' && z.color === p.color ? (m.to > m.from ? 6 : 2) + (m.from & ~7) : m.to;
    return { orig: makeSquare(m.from) as Key, dest: makeSquare(ziel) as Key, brush };
  }
  const pfeile = (f: Fehler) => [...f.erwartet.map((e) => pfeil(f.pos, e.uci, 'green')), pfeil(f.pos, f.uci, 'red')];
  const zug = (f: Fehler, san: string) => `${f.pos.fullmoves}.${f.pos.turn === 'black' ? '..' : ''}${zeigeSan(san)}`;
  const datum = (ms: number) => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  /** die neueste Partie mit diesem Fehler, an der Stelle vor dem Fehler */
  function analyse(r: RepFehler, f: Fehler) {
    const { g, ply } = f.games[0];
    openInAnalysis('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', f.sans, ply, `${r.name}: ${zug(f, f.san)}`, g.farbe === 'black');
  }
</script>

<section class="fl" id="fehler-je-repertoire">
  <div class="kopf">
    <h3>{t('fl.titel')}</h3>
    <Help text={t('fl.hilfe')} />
    <span class="seg">
      {#each ARTEN as a (a)}<button class:akt={art === a} aria-pressed={art === a} title={t(`fl.${a}T`)} onclick={() => (art = a)}>{t(`fl.${a}`)}</button>{/each}
    </span>
  </div>
  {#if !reps.length}<p class="muted">{t('fl.keinRep')}</p>{/if}
  {#each reps as r (r.pfad)}
    {@const liste = passend(r)}
    <div class="rep">
      <h4><span aria-hidden="true">{r.farbe === 'white' ? '♔' : '♚'}</span> {r.name} <span class="muted">{t('fl.partien', { n: r.partien })}</span></h4>
      {#if !liste.length}
        <p class="muted">{t(r.partien ? 'fl.leer' : 'fl.keinePartie')}</p>
      {:else}
        <ol>
          {#each offen[r.pfad] ? liste : liste.slice(0, ZEIGE) as f (f.key)}
            <li>
              <button class="bild" title={t('fl.analyseT')} aria-label={t('fl.analyseT')} onclick={() => analyse(r, f)}>
                <Board pos={f.pos} orientation={r.farbe} shapes={pfeile(f)} interactive={false} keyinput={false} coords={false} />
              </button>
              <div class="text">
                <div class="zeile"><b class="san">{zug(f, f.san)}</b> <span title={t('fl.vonT')}>{t('fl.von', { n: f.games.length, m: f.gesamt })}</span></div>
                {#if f.erwartet.length}<div class="richtig">{t('fl.richtig')} <b>{f.erwartet.map((e) => zug(f, e.san)).join(', ')}</b></div>{/if}
                {#if f.verlust !== null}<div>{t('fl.verlust', { p: f.verlust < 0.5 ? '0' : '−' + Math.round(f.verlust) })}</div>{/if}
                <div class="muted">{zeigeZuege(pathText(f.sans, f.sans.length))}</div>
                <div class="muted">
                  {t('lr.games')}
                  {#each f.games.slice(0, 4) as x, i (x.g.id)}{i ? ' · ' : ''}<a href={sichereUrl(linkAt(x.g, x.ply + 1)) || undefined} target="_blank" rel="noopener">{datum(x.g.zeit_ms)}</a>{/each}{f.games.length > 4 ? ' …' : ''}
                  <button class="ik" title={t('gm.edT')} aria-label={t('gm.edT')} onclick={() => openInEditor(r.farbe, f.sans)}><Icon name="baum" size={15} /></button>
                </div>
              </div>
            </li>
          {/each}
        </ol>
        {#if liste.length > ZEIGE}
          <button class="mehr-fehler" onclick={() => (offen[r.pfad] = !offen[r.pfad])}>{offen[r.pfad] ? t('fl.weniger') : t('fl.alleN', { n: liste.length })}</button>
        {/if}
      {/if}
    </div>
  {/each}
</section>

<style>
  .fl {
    margin-top: 1.4rem;
    border-top: 1px solid var(--line);
    padding-top: 1rem;
  }
  .kopf {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .kopf .seg {
    margin-left: 10px;
  }
  h3,
  h4 {
    margin: 0;
    font-size: 1rem;
  }
  h4 {
    font-size: 0.95rem;
  }
  h4 .muted {
    font-weight: 400;
    font-size: 0.8rem;
    margin-left: 4px;
  }
  .rep {
    margin-top: 1.1rem;
  }
  .rep > p {
    margin: 0.3rem 0 0;
    font-size: 0.85rem;
  }
  ol {
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
    gap: 14px 24px;
  }
  li {
    display: flex;
    gap: 12px;
    min-width: 0;
  }
  .bild {
    flex: none;
    width: 150px;
    height: 150px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    overflow: hidden;
    cursor: pointer;
  }
  .bild:hover {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .text {
    min-width: 0;
    font-size: 0.85rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .san {
    color: var(--error);
    font-size: 0.95rem;
  }
  .text .muted {
    font-size: 0.78rem;
  }
  .text a {
    color: var(--accent);
  }
  .ik {
    padding: 1px 5px;
    vertical-align: middle;
    margin-left: 4px;
  }
  .mehr-fehler {
    margin-top: 8px;
  }
  .muted {
    color: var(--muted);
  }
  .seg {
    display: inline-flex;
  }
  .seg button {
    border-radius: 0;
    margin-left: -1px;
  }
  .seg button:first-child {
    border-radius: 6px 0 0 6px;
  }
  .seg button:last-child {
    border-radius: 0 6px 6px 0;
  }
  .seg button.akt {
    background: var(--accent);
    color: var(--accent-text);
    border-color: var(--accent);
  }
</style>

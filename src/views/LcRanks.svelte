<script lang="ts">
  import { druck } from '../lib/druck.svelte';
  // Reiter „Neuerungen & Repertoire-Ende“ wie im alten Bericht: Schwelle „Zählen ab n ×“, zwei Ranglisten
  // (aufklappbar), je Stellung Diagramm (Klick → Editor), Häufigkeit, Punkte, Zugfolge, deine Antworten, Partien.
  import { Chess } from 'chessops/chess';
  import { parseSan } from 'chessops/san';
  import { makeSquare } from 'chessops/util';
  import Board from '../lib/Board.svelte';
  import Help from '../lib/Help.svelte';
  import { t, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { run, saveLc, berichtPartien } from '../lib/gamesRun.svelte';
  import { partieLink } from '../lib/partieLink';
  import { openInEditor } from '../lib/nav';
  import * as R from '../lib/report';
  import { beimErreichen } from '../lib/nachladen';

  const games = $derived(berichtPartien());
  const nov = $derived(run.index ? R.novelties(games, run.index) : []);
  const end = $derived(run.index ? R.ends(games, run.index) : []);
  const schwelle = $derived(run.lc.schwelle);

  let zu = $state<Record<string, boolean>>({ neu: localStorage.getItem('lc-klapp-neu') === '1', ende: localStorage.getItem('lc-klapp-ende') === '1' });
  function klapp(k: string, e: MouseEvent) {
    if ((e.target as HTMLElement).closest('.q, .help-pop, button:not(.klapp-h), a, input')) return;
    zu[k] = !zu[k];
    localStorage.setItem('lc-klapp-' + k, zu[k] ? '1' : '0');
  }

  let sw = $state(run.lc.schwelle);
  let swT: ReturnType<typeof setTimeout>;
  function setSw() {
    clearTimeout(swT);
    swT = setTimeout(() => {
      const v = Math.round(Number(sw));
      if (v >= 2 && v <= 99 && v !== run.lc.schwelle) {
        run.lc.schwelle = v;
        saveLc();
      }
    }, 500);
  }

  // Lange Listen (Schwelle 2) kommen beim Scrollen nach: jedes Diagramm ist ein eigenes Brett
  const PORTION = 30;
  let gezeigt = $state<Record<string, number>>({ neu: PORTION, ende: PORTION });
  const nachStand = $derived([schwelle, run.zf, run.lc.von, run.lc.bis].join('|'));
  $effect(() => {
    void nachStand;
    gezeigt = { neu: PORTION, ende: PORTION };
  });

  const sansOf = (path: string) => path.split(' ').map((x) => x.replace(/^\d+\.(\.\.)?/, '')).filter(Boolean);
  function lastMove(path: string): [string, string] | undefined {
    const pos = Chess.default();
    let last: [string, string] | undefined;
    for (const s of sansOf(path)) {
      const m = parseSan(pos, s);
      if (!m || !('from' in m)) return last;
      last = [makeSquare(m.from), makeSquare(m.to)];
      pos.play(m);
    }
    return last;
  }
  const fmtD = (ms: number, y: '2-digit' | 'numeric') => new Date(ms).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: y });
  function answers(gr: R.Group): string {
    const pre = `${gr.fen.fullmoves}.${gr.fen.turn === 'black' ? '..' : ''}`;
    return [...gr.answers.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([z, k]) => `${pre}${z} (${k}×)`)
      .join(', ');
  }
</script>

<div class="lc-schwelle" title={t('lr.swT')}>
  {t('lr.swA')} <input type="number" min="2" max="99" bind:value={sw} oninput={setSw} onchange={setSw} /> {t('lr.swB')}
</div>

{#each [['neu', nov, t('lr.novTitle', { n: schwelle }), t('lr.novHint'), t('lr.novEmpty', { n: schwelle })], ['ende', end, t('lr.endTitle', { n: schwelle }), t('lr.endHint'), t('lr.endEmpty', { n: schwelle })]] as [k, groups, title, hint, empty] (k)}
  {@const list = (groups as R.Group[]).filter((g) => g.games.length >= schwelle)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <h3 class="klapp" class:zu={zu[k as string] && !druck.an} onclick={(e) => klapp(k as string, e)}>{title}<Help text={hint as string} /></h3>
  {#if !zu[k as string] || druck.an}
    {#if !list.length}
      <p class="hinweis"><i>{empty}</i></p>
    {/if}
    {#each druck.an ? list : list.slice(0, gezeigt[k as string]) as gr, i (gr.key)}
      <div class="rang">
        <div class="rangnr" class:ende={k === 'ende'}>{i + 1}.</div>
        <button class="rangbild" title={t('rp.editor')} onclick={() => openInEditor(gr.farbe, sansOf(gr.path))}>
          <Board pos={gr.fen} orientation={gr.farbe} lastMove={lastMove(gr.path)} interactive={false} keyinput={false} coords={false} />
        </button>
        <div class="rangtext">
          <div class="rangkopf">
            <b>{gr.games.length}×</b> · {gr.farbe === 'white' ? t('ed.white') : t('ed.black')} · {t('lr.points')} <b>{gr.points ?? 0} %</b> · {t('lr.last')}
            {fmtD(gr.last, 'numeric')}
          </div>
          <div class="detail">{zz(gr.path)}</div>
          {#if gr.answers.size}<div class="weiter">{t('lr.answers')} {zz(answers(gr))}</div>{/if}
          <div class="meta">
            {t('lr.games')}
            {#each gr.games.slice(0, 6) as x, j}{#if j}{' · '}{/if}<a {...partieLink(x.g, x.ply)}>{fmtD(x.g.zeit_ms, '2-digit')}</a>{/each}{gr.games.length > 6 ? ' …' : ''}
          </div>
        </div>
      </div>
    {/each}
    {#if !druck.an && list.length > gezeigt[k as string]}<div class="mehr" use:beimErreichen={() => (gezeigt[k as string] += PORTION)}></div>{/if}
  {/if}
{/each}

<style>
  .mehr {
    height: 1px;
  }
  .lc-schwelle {
    font-size: 0.85rem;
    color: var(--muted);
    margin: 8px 0 4px;
  }
  .lc-schwelle input {
    width: 52px;
    padding: 2px 4px;
    margin: 0 2px;
  }
  h3 {
    font-size: 1rem;
    margin: 16px 0 4px;
  }
  h3.klapp {
    cursor: pointer;
    user-select: none;
  }
  h3.klapp::before {
    content: '▾ ';
    color: #888;
  }
  h3.klapp.zu::before {
    content: '▸ ';
  }
  .hinweis {
    color: var(--muted);
    font-size: 0.8rem;
    margin: 2px 0 8px;
  }
  .rang {
    display: flex;
    gap: 16px;
    border-top: 1px solid var(--line);
    padding: 8px 0;
  }
  .rangnr {
    width: 2.2rem;
    flex: none;
    font-size: 1.3rem;
    font-weight: 700;
    color: var(--gut);
  }
  .rangnr.ende {
    color: var(--neu);
  }
  .rangbild {
    flex: none;
    width: 220px;
    height: 220px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    overflow: hidden;
    cursor: pointer;
  }
  .rangbild:hover {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .rangtext {
    flex: 1;
    min-width: 0;
  }
  .rangkopf {
    margin-bottom: 4px;
  }
  .detail {
    font-size: 0.9rem;
  }
  .weiter {
    font-size: 0.85rem;
    margin: 4px 0;
  }
  .meta {
    color: var(--muted);
    font-size: 0.75rem;
    margin-top: 4px;
  }
</style>

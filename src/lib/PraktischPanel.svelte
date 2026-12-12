<script lang="ts">
  import { starte } from './prozesse.svelte';
  // „Beste praktische Züge“: auf Knopfdruck für die aktuelle Stellung (lib/praktisch.ts).
  import { onDestroy } from 'svelte';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { parseUci } from 'chessops/util';
  import type { Move } from 'chessops/types';
  import { Engine } from './engine';
  import { explore, explorerFilter, NeedsLogin, RateLimited } from './explorer.svelte';
  import { get, set, del } from './db';
  import * as P from './praktisch';
  import { t } from './i18n.svelte';
  import { log } from './log.svelte';

  interface Props {
    pos: Position;
    onplay?: (m: Move) => void;
    onhover?: (u: string | null) => void;
  }
  let { pos, onplay, onhover }: Props = $props();

  const fen = $derived(makeFen(pos.toSetup()));
  let tiefe = $state(Number(localStorage.getItem('pz-tiefe') ?? 3) || 3);
  let laeuft = $state(false);
  let warten = $state(false);
  let fortschritt = $state({ sf: 0, db: 0 });
  let fehler = $state('');
  let erg = $state<P.Ergebnis | null>(null);
  let abbruch = false;
  let eng: Engine | null = null;
  onDestroy(() => {
    abbruch = true;
    eng?.destroy();
  });

  const filterKey = () => JSON.stringify($state.snapshot(explorerFilter));
  const schluessel = (f: string, d: number) => 'pz|' + d + '|' + filterKey() + '|' + f.split(' ').slice(0, 4).join(' ');

  // gespeichertes Ergebnis zur Stellung zeigen (gleiche Tiefe, gleicher Filter)
  $effect(() => {
    const f = fen;
    const d = tiefe;
    if (laeuft) return;
    fehler = '';
    let weg = false;
    get<P.Ergebnis>(schluessel(f, d)).then((r) => {
      if (!weg) erg = r ?? null;
    });
    return () => {
      weg = true;
    };
  });

  const pause = (ms: number) =>
    new Promise<void>((res) => {
      const bis = Date.now() + ms;
      const iv = setInterval(() => {
        if (abbruch || Date.now() >= bis) {
          clearInterval(iv);
          res();
        }
      }, 250);
    });

  async function mitWarten(f: string) {
    for (;;) {
      try {
        return await explore(f);
      } catch (e) {
        if (!(e instanceof RateLimited)) throw e;
        warten = true;
        log(t('pz.warten'));
        await pause(60000);
        warten = false;
        if (abbruch) throw new P.Aborted();
      }
    }
  }

  async function starten() {
    localStorage.setItem('pz-tiefe', String(tiefe));
    const f = fen;
    const d = tiefe;
    laeuft = true;
    abbruch = false;
    fehler = '';
    erg = null;
    fortschritt = { sf: 0, db: 0 };
    const pr = starte(t('pz.titel'), () => (abbruch = true));
    try {
      eng ??= new Engine();
      await eng.whenReady();
      const e = eng;
      const r = await P.berechnen(f, d, {
        evalOnce: (x, ms, moves, mpv) => e.evalOnce(x, ms, moves, mpv),
        explore: mitWarten,
        aborted: () => abbruch,
        progress: (sf, db) => {
          fortschritt = { sf, db };
          pr.status(t('pz.fort', { sf: String(sf), db: String(db) }));
        },
      });
      await set(schluessel(f, d), $state.snapshot(r));
      if (f === fen) erg = r;
      pr.fertig(r.kandidaten[0] ? `${r.kandidaten[0].san} ${pz(r.kandidaten[0].praktisch)} %` : '');
    } catch (e) {
      if (e instanceof NeedsLogin) fehler = t('ex.login');
      else if (!(e instanceof P.Aborted)) fehler = String((e as Error).message ?? e);
      if (fehler) pr.fehler(fehler);
      else pr.fertig(t('pr.abgebrochen'));
    } finally {
      laeuft = false;
      warten = false;
    }
  }

  const pz = (x: number | null) => (x === null ? '–' : x.toFixed(1).replace('.', t('rv.komma')));
</script>

<section class="panel praktisch">
  <header>
    <h2 title={t('pz.titelT')}>{t('pz.titel')}</h2>
    <select class="small" bind:value={tiefe} disabled={laeuft} title={t('pz.tiefeT')}>
      {#each [2, 3, 4] as d}<option value={d}>{t('pz.tiefe', { n: String(d) })}</option>{/each}
    </select>
    {#if laeuft}
      <span class="muted small" title={t('pz.fortT')}>{warten ? t('pz.warten') : t('pz.fort', { sf: String(fortschritt.sf), db: String(fortschritt.db) })}</span>
      <button type="button" class="small" onclick={() => (abbruch = true)}>{t('rv.stop')}</button>
    {:else}
      <button type="button" class="small primary" onclick={starten} disabled={pos.isEnd()} title={t('pz.startT')}>{t('pz.start')}</button>
      {#if erg}<button type="button" class="small" title={t('pz.wegT')} onclick={() => { del(schluessel(fen, tiefe)); erg = null; }}>×</button>{/if}
    {/if}
  </header>
  {#if fehler}<p class="error small">{fehler}</p>{/if}
  {#if erg && erg.kandidaten.length}
    <table class="pz">
      <thead>
        <tr>
          <th>{t('pz.zug')}</th>
          <th title={t('pz.praktischT')}>{t('pz.praktisch')}</th>
          <th title={t('pz.sfT')}>SF</th>
          <th title={t('pz.dbT')}>{t('pz.db')}</th>
          <th title={t('pz.anteilT')}>{t('pz.anteil')}</th>
        </tr>
      </thead>
      <tbody>
        {#each erg.kandidaten as k, i (k.uci)}
          <tr class:beste={i === 0} onclick={() => { onhover?.(null); onplay?.(parseUci(k.uci)!); }} onmouseenter={() => onhover?.(k.uci)} onmouseleave={() => onhover?.(null)}>
            <td><b>{k.san}</b> <span class="muted" title={k.ausSf && k.ausDb ? t('pz.ausBeide') : k.ausSf ? t('pz.ausSf') : t('pz.ausDb')}>{k.ausSf ? 'SF' : ''}{k.ausSf && k.ausDb ? '·' : ''}{k.ausDb ? 'DB' : ''}</span></td>
            <td><b>{pz(k.praktisch)} %</b></td>
            <td>{pz(k.sf)}</td>
            <td title={k.partien ? t('pz.partien', { n: k.partien.toLocaleString() }) : ''}>{pz(k.db)}</td>
            <td>{k.anteil === null ? '–' : Math.round(k.anteil * 100) + ' %'}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="muted small">{t('pz.info', { sf: String(erg.sf), db: String(erg.db) })}</p>
  {:else if erg}
    <p class="muted small">{t('pz.keine')}</p>
  {:else if !laeuft && !fehler}
    <p class="muted small">{t('pz.leer')}</p>
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  .small {
    font-size: 12px;
    padding: 1px 6px;
  }
  .pz {
    width: 100%;
    margin-top: 6px;
    font-size: 13px;
    border-collapse: collapse;
  }
  .pz th,
  .pz td {
    text-align: right;
    padding: 1px 4px;
  }
  .pz th:first-child,
  .pz td:first-child {
    text-align: left;
  }
  .pz tbody tr {
    cursor: pointer;
  }
  .pz tbody tr:hover {
    background: var(--hover, rgba(127, 127, 127, 0.15));
  }
  .pz tr.beste td:nth-child(2) {
    color: var(--accent);
  }
  .error {
    color: #c62828;
  }
</style>

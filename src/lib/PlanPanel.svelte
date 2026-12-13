<script lang="ts">
  import { sichereUrl } from './sicher';
  // Analysebrett › Pläne (Leons Liste 24): häufige Figurenziele und Szenarien aus eigenen und geladenen Partien
  import type { Position } from 'chessops/chess';
  import type { Color } from 'chessops/types';
  import { makeFen } from 'chessops/fen';
  import * as P from './plaene';
  import { t, zeigeSan } from './i18n.svelte';

  interface Props {
    pos: Position;
    onhover?: (u: string | null) => void;
    /** Partie im Analysebrett öffnen (Start, Züge, Halbzug, Name) */
    onoeffne?: (ucis: string[], bis: number, name: string, dreh: boolean) => void;
  }
  let { pos, onhover, onoeffne }: Props = $props();

  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem('an-plan') ?? '{}');
    } catch {
      return {};
    }
  })();
  let quellen = $state<P.PlanQuelle[]>(gespeichert.quellen ?? ['eigene', 'gegner', 'ableiten']);
  let horizont = $state<number>(gespeichert.horizont ?? 20);
  let seiteWahl = $state<'zug' | Color>(gespeichert.seite ?? 'zug');
  const seite = $derived<Color>(seiteWahl === 'zug' ? pos.turn : seiteWahl);
  $effect(() => {
    try {
      localStorage.setItem('an-plan', JSON.stringify({ quellen, horizont, seite: seiteWahl }));
    } catch { /* egal */ }
  });

  let erg = $state<P.PlanErgebnis | null>(null);
  let laedt = $state(false);
  let offen = $state('');
  const fen = $derived(makeFen(pos.toSetup()));
  $effect(() => {
    const p = pos;
    const s = seite;
    const q = [...quellen];
    const h = horizont;
    void fen;
    let weg = false;
    laedt = true;
    const tm = setTimeout(async () => {
      const r = await P.plaene(p, s, q, h);
      if (!weg) {
        erg = r;
        laedt = false;
        offen = '';
      }
    }, 150);
    return () => {
      weg = true;
      clearTimeout(tm);
    };
  });

  const QUELLEN: [P.PlanQuelle, string][] = [['eigene', 'pl.eigene'], ['gegner', 'pl.gegner'], ['ableiten', 'pl.ableiten']];
  function quelleUm(q: P.PlanQuelle, an: boolean) {
    quellen = an ? [...quellen, q] : quellen.filter((x) => x !== q);
  }
  const pct = (x: number) => Math.round(x * 100) + ' %';
  const zielSan = (key: string) => {
    const z = erg?.ziele.find((x) => x.key === key);
    return z ? zeigeSan(z.san) : key;
  };
  const pfeil = (z: P.PlanZiel) => (z.von ? z.von + z.nach : null);
  const ergText = (w: number) => (w === 1 ? '1-0' : w === 0 ? '0-1' : '½-½');
</script>

<section class="panel plan">
  <header>
    <h2 title={t('pl.titelT')}>{t('pl.titel')}</h2>
    <select class="small" bind:value={seiteWahl} title={t('pl.seiteT')}>
      <option value="zug">{t('pl.amZug')}</option>
      <option value="white">{t('pl.weiss')}</option>
      <option value="black">{t('pl.schwarz')}</option>
    </select>
    <select class="small" bind:value={horizont} title={t('pl.horizontT')}>
      {#each [10, 20, 30] as h}<option value={h}>{t('pl.zuege', { n: h / 2 })}</option>{/each}
    </select>
  </header>
  <div class="quellen">
    {#each QUELLEN as [q, k] (q)}
      <label><input type="checkbox" checked={quellen.includes(q)} onchange={(e) => quelleUm(q, e.currentTarget.checked)} /> {t(k as never)}</label>
    {/each}
  </div>
  {#if !erg}
    <p class="muted">{t('ex.loading')}</p>
  {:else if !erg.n}
    <p class="muted">{t('pl.keine')}</p>
  {:else}
    <p class="muted klein" class:laedt>{t('pl.summe', { n: erg.n, p: pct(erg.punkte) })}</p>
    {#if erg.szenarien.length}
      <h3>{t('pl.szenarien')}</h3>
      <ul class="sz">
        {#each erg.szenarien as s (s.ziele.join())}
          <li>
            <span class="z">{zielSan(s.ziele[0])} + {zielSan(s.ziele[1])}</span>
            <span class="n">{s.n}</span>
            <span class="p" class:gut={s.punkte >= erg.punkte + 0.05} class:schlecht={s.punkte <= erg.punkte - 0.05}>{pct(s.punkte)}</span>
          </li>
        {/each}
      </ul>
    {/if}
    <h3>{t('pl.ziele')}</h3>
    <ul class="zl">
      {#each erg.ziele.slice(0, 25) as z (z.key)}
        <li>
          <button class="zeile" class:akt={offen === z.key} onmouseenter={() => onhover?.(pfeil(z))} onmouseleave={() => onhover?.(null)} onclick={() => (offen = offen === z.key ? '' : z.key)} title={t('pl.zielT')}>
            <span class="z">{zeigeSan(z.san)}</span>
            <span class="balken"><span style="width:{Math.round((z.n / erg.n) * 100)}%"></span></span>
            <span class="n">{pct(z.n / erg.n)}</span>
            <span class="p" class:gut={z.punkte >= erg.punkte + 0.05} class:schlecht={z.punkte <= erg.punkte - 0.05}>{pct(z.punkte)}</span>
          </button>
          {#if offen === z.key}
            <ul class="partien">
              {#each z.partien.slice(0, 8) as gi (gi)}
                {@const g = erg.games[gi]}
                <li>
                  <button class="link" onclick={() => onoeffne?.(g.z, Math.min(g.z.length, (erg?.ply.get(gi) ?? 0) + horizont), g.name, seite === 'black')}>{g.name}</button>
                  <span class="muted">{ergText(g.w)} · {t(('pl.' + g.quelle) as never)}</span>
                  {#if sichereUrl(g.link)}<a href={sichereUrl(g.link)} target="_blank" rel="noopener" class="muted">↗</a>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 6px 8px;
    align-items: baseline;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0;
    cursor: help;
  }
  h3 {
    font-size: 12px;
    margin: 8px 0 2px;
    color: var(--muted);
    font-weight: 600;
  }
  select.small {
    font-size: 12px;
    padding: 1px 20px 1px 6px;
    background-position: calc(100% - 10px) 55%, calc(100% - 6px) 55%;
  }
  .quellen {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    font-size: 12px;
    margin-top: 4px;
  }
  .klein {
    font-size: 12px;
    margin: 6px 0 0;
  }
  .laedt {
    opacity: 0.5;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    font-size: 13px;
  }
  .sz li,
  .zeile {
    display: grid;
    grid-template-columns: minmax(70px, 1fr) auto 48px;
    gap: 8px;
    align-items: center;
    line-height: 20px;
  }
  .zeile {
    grid-template-columns: 56px 1fr 44px 44px;
    width: 100%;
    background: none;
    border: 0;
    padding: 0 2px;
    text-align: left;
    color: inherit;
    font: inherit;
    cursor: pointer;
    border-radius: 3px;
  }
  .zeile:hover,
  .zeile.akt {
    background: var(--accent-soft);
  }
  .z {
    font-weight: 600;
  }
  .n,
  .p {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .balken {
    height: 6px;
    background: var(--line);
    border-radius: 3px;
    overflow: hidden;
  }
  .balken span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .gut {
    color: #2e7d32;
    font-weight: 600;
  }
  .schlecht {
    color: #c62828;
    font-weight: 600;
  }
  .partien {
    margin: 2px 0 6px 12px;
    font-size: 12px;
  }
  .partien li {
    display: flex;
    gap: 6px;
    align-items: baseline;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
    text-decoration: underline;
  }
</style>

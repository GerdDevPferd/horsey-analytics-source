<script lang="ts">
  // Auswertung › Zeit, unterer Teil (Leon 29.12.): Ergebnisse nach Uhrzeit und Wochentag. Rechnung in spielzeiten.ts.
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import GrafikTabelle from '../lib/GrafikTabelle.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { get } from '../lib/db';
  import { spielzeiten, STUNDEN, type Zeile } from '../lib/spielzeiten';

  ensureLoaded().catch(() => {});
  let wochenStart = $state<'montag' | 'sonntag'>('montag');
  get<'montag' | 'sonntag'>('wochen-start').then((v) => v && (wochenStart = v));

  const d = $derived.by(() => {
    void run.version;
    void run.lc.konten?.length, run.lc.ratingVon, run.lc.ratingBis;
    return spielzeiten(Object.values(run.data?.partien ?? {}).filter((g) => LC.imZeitraum(g, run.lc.von, run.lc.bis)), wochenStart);
  });
  const sprache = $derived(i18n.lang === 'en' ? 'en-GB' : 'de-DE');
  // 4. Januar 2026 war ein Sonntag
  const tagName = (k: number) => new Date(2026, 0, 4 + k).toLocaleDateString(sprache, { weekday: 'long' });
  const name = (z: Zeile) => (z.art === 'tag' ? tagName(z.k) : t('sz.uhr', { a: z.k, b: z.k + STUNDEN }));
  const wort = (z: Zeile) => t(z.diff! > 0 ? 'sz.mehr' : 'sz.weniger', { n: Math.abs(Math.round(z.diff!)) });
  const auffaellig = $derived([...d.uhrzeit, ...d.tag].filter((z) => z.auffaellig));
  const tip = (z: Zeile) => `${name(z)}: ${t('sz.tip', { s: z.s, r: z.r, v: z.v })}`;
  const WENIG = 20;
</script>

{#snippet block(titel: string, zeilen: Zeile[], id: string)}
  <GrafikTabelle {id}>
    {#snippet kopf()}{titel}{/snippet}
    {#snippet grafik()}
      <div class="balken">
        {#each zeilen.filter((z) => z.n) as z (z.k)}
          <div class="zeile" class:duenn={z.n < WENIG} title={tip(z) + (z.n < WENIG ? '\n' + t('zn.wenig') : '')}>
            <span class:fett={z.auffaellig}>{name(z)}</span>
            <span class="spur" role="img" aria-label={tip(z)}>
              {#each [['s', z.s], ['r', z.r], ['v', z.v]] as [k, n] (k)}{#if n}<i class={k as string} style:flex-grow={n}></i>{/if}{/each}
            </span>
            <span class="wert"><b>{Math.round(z.punkte)} %</b> <span class="muted">{z.n} {t('gz.partien')}</span></span>
          </div>
        {/each}
      </div>
    {/snippet}
    {#snippet tabelle()}
      <table>
        <thead><tr><th></th><th>{t('lv.games')}</th><th>{t('lv.wins')}</th><th>{t('lv.draws')}</th><th>{t('lv.losses')}</th><th>{t('lv.points')}</th><th title={t('sz.diffT')}>{t('sz.diff')}</th></tr></thead>
        <tbody>
          {#each zeilen.filter((z) => z.n) as z (z.k)}
            <tr class:duenn={z.n < WENIG}><td>{name(z)}</td><td>{z.n}</td><td>{z.s}</td><td>{z.r}</td><td>{z.v}</td><td><b>{Math.round(z.punkte)} %</b></td><td class:fett={z.auffaellig}>{z.diff === null ? '–' : (Math.round(z.diff) > 0 ? '+' : Math.round(z.diff) < 0 ? '−' : '') + Math.abs(Math.round(z.diff))}</td></tr>
          {/each}
        </tbody>
      </table>
    {/snippet}
  </GrafikTabelle>
{/snippet}

{#if d.n}
  <div class="bericht-tab sz">
    <h3>{t('sz.titel')}<Help text={t('sz.hilfe')} /></h3>
    {#if auffaellig.length}
      <ul class="satz">
        {#each auffaellig as z (z.art + z.k)}<li><b>{name(z)}</b>: {wort(z)}</li>{/each}
      </ul>
    {:else}
      <p class="satz">{t(d.geprueft ? 'sz.nichts' : 'sz.zuWenig')}</p>
    {/if}
    <p class="legende"><span><i class="s"></i>{t('lv.wins')}</span><span><i class="r"></i>{t('lv.draws')}</span><span><i class="v"></i>{t('lv.losses')}</span></p>
    {@render block(t('sz.uhrzeit'), d.uhrzeit, 'sz-uhrzeit')}
    {@render block(t('sz.tag'), d.tag, 'sz-tag')}
  </div>
{/if}

<style>
  .sz {
    max-width: 860px;
  }
  .muted {
    color: var(--muted);
  }
  .fett {
    font-weight: 700;
  }
  .satz {
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }
  .legende {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 0;
    font-size: 0.8rem;
    color: var(--muted);
  }
  .legende i {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 2px;
    margin-right: 4px;
    vertical-align: -1px;
  }
  .s {
    background: #2e7d32;
  }
  .r {
    background: #9e9e9a;
  }
  .v {
    background: #c62828;
  }
  .balken {
    font-size: 0.88rem;
  }
  .zeile {
    display: grid;
    grid-template-columns: 120px 1fr 150px;
    gap: 4px 16px;
    align-items: center;
    padding: 4px 0;
  }
  .duenn {
    opacity: 0.5;
  }
  .spur {
    display: flex;
    gap: 2px;
    height: 14px;
  }
  .spur i {
    flex: 0 1 0;
    min-width: 2px;
    border-radius: 2px;
  }
  .wert {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  @media (max-width: 700px) {
    .zeile {
      grid-template-columns: 1fr auto;
    }
    .spur {
      grid-row: 2;
      grid-column: 1 / -1;
      height: 12px;
    }
  }
</style>

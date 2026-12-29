<script lang="ts">
  // Auswertung › Zeit, ganz unten (Leon 29.12.): aktuelle Serie, längste Sieges- und Niederlagenserie. Rechnung in serien.ts.
  import { t, i18n } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import { run } from '../lib/gamesRun.svelte';
  import * as LC from '../lib/lc';
  import { partieLink } from '../lib/partieLink';
  import { serien, type Serie } from '../lib/serien';
  import type { GameEntry } from '../lib/games';

  const d = $derived.by(() => {
    void run.version;
    void run.lc.konten?.length, run.lc.ratingVon, run.lc.ratingBis;
    return serien(Object.values(run.data?.partien ?? {}).filter((g) => LC.imZeitraum(g, run.lc.von, run.lc.bis)));
  });
  const datum = (g: GameEntry) => new Date(g.zeit_ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const wort = (s: Serie) => t(s.n === 1 ? `sr.${s.art}1` : `sr.${s.art}`, { n: s.n });
</script>

{#snippet partie(g: GameEntry)}<a {...partieLink({ id: g.id, link: g.link })} title={g.gegner}>{datum(g)}</a>{/snippet}

{#if d}
  <div class="bericht-tab sr">
    <h3>{t('sr.titel')}<Help text={t('sr.hilfe')} /></h3>
    <dl>
      {#each [['sr.aktuell', d.aktuell], ['sr.siege', d.siege], ['sr.niederlagen', d.niederlagen]] as const as [k, s] (k)}
        {#if s}
          <dt>{t(k)}</dt>
          <dd><b>{wort(s)}</b> <span class="wann">{@render partie(s.erste)}{#if datum(s.letzte) !== datum(s.erste)}{' – '}{@render partie(s.letzte)}{/if}</span></dd>
        {/if}
      {/each}
    </dl>
  </div>
{/if}

<style>
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 8px 16px;
    margin: 0 0 16px;
    font-size: 0.9rem;
  }
  dt {
    color: var(--muted);
  }
  dd {
    display: flex;
    flex-wrap: wrap;
    gap: 0 16px;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .wann a {
    color: var(--muted);
  }
  @media (max-width: 700px) {
    dl {
      grid-template-columns: 1fr;
      gap: 4px;
    }
    dd {
      margin: 0 0 8px;
    }
  }
</style>

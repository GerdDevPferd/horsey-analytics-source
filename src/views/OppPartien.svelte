<script lang="ts">
  // Spielerseite › Partien: geladene Partien des Spielers, neueste zuerst. Klick öffnet die Eröffnung im Analysebrett.
  import { t, i18n } from '../lib/i18n.svelte';
  import type { Account, DGame } from '../lib/derive';
  import * as S from '../lib/spieler';
  import { openInAnalysis, START } from '../lib/analysis';
  import Icon from '../lib/Icon.svelte';

  let { acc, tab, tempoName }: { acc: Account; tab: Record<string, string> | null; tempoName: (c: string) => string } = $props();
  const STUFE = 50;
  let seite = $state<'' | 'white' | 'black'>('');
  let such = $state('');
  let zeige = $state(STUFE);
  const name = (g: DGame) => (tab ? S.eroeffnungVon(g, tab).familie : '');
  const liste = $derived.by(() => {
    const q = such.trim().toLowerCase();
    return acc.spiele
      .filter((g) => (!seite || g.w === (seite === 'white')) && (!q || (g.g ?? '').toLowerCase().includes(q) || name(g).toLowerCase().includes(q)))
      .sort((a, b) => (b.t ?? 0) - (a.t ?? 0));
  });
  const datum = (s: number) => new Date(s * 1000).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const oeffnen = (g: DGame) => openInAnalysis(START, g.z, Math.min(g.z.length, 20), `${g.w ? acc.name : g.g || '?'} – ${g.w ? g.g || '?' : acc.name}`, !g.w);
</script>

<div class="kopfz">
  <select bind:value={seite} aria-label={t('sp.farbe')} onchange={() => (zeige = STUFE)}>
    <option value="">{t('sp.beideFarben')}</option><option value="white">{t('sp.mitWeiss')}</option><option value="black">{t('sp.mitSchwarz')}</option>
  </select>
  <input type="search" bind:value={such} placeholder={t('sp.suchen')} aria-label={t('sp.suchen')} oninput={() => (zeige = STUFE)} />
  <span class="muted klein">{liste.length} {t('rp.games')}</span>
</div>
{#if liste.length}
  <table>
    <tbody>
      {#each liste.slice(0, zeige) as g (g)}
        {@const url = S.partieUrl(acc, g)}
        <tr onclick={() => oeffnen(g)}>
          <td class="erg {g.e === 1 ? 'g' : g.e === 0 ? 'v' : ''}" title={t('sp.ergT', { name: acc.name })}>{g.e === null ? '–' : g.e === 0.5 ? '½' : g.e}</td>
          <td><button type="button" class="link" title={t('sp.partieT')} onclick={(e) => { e.stopPropagation(); oeffnen(g); }}>{g.w ? '♔' : '♚'} {g.g ? t('sp.gegen', { g: g.g }) : t(g.w ? 'sp.mitWeiss' : 'sp.mitSchwarz')}{g.gr ? ` (${g.gr})` : ''}</button><div class="klein muted">{[name(g), g.c && tempoName(g.c)].filter(Boolean).join(' · ')}</div></td>
          <td class="dat">{g.t ? datum(g.t) : ''}</td>
          <td class="ln">{#if url}<a href={url} target="_blank" rel="noopener" title={t(acc.plattform === 'chesscom' ? 'sp.beiCc' : 'sp.beiLi')} aria-label={t(acc.plattform === 'chesscom' ? 'sp.beiCc' : 'sp.beiLi')} onclick={(e) => e.stopPropagation()}><Icon name="ext" size={16} /></a>{/if}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if liste.length > zeige}<button class="mehr" onclick={() => (zeige += STUFE)}>{t('sp.mehrPartien')}</button>{/if}
{:else}
  <p class="muted">{t('sp.keinePartien')}</p>
{/if}

<style>
  .kopfz { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 8px; }
  .kopfz input { width: 220px; }
  .klein { font-size: 12.5px; }
  table { width: 100%; max-width: 900px; border-collapse: collapse; font-size: 13.5px; }
  td { padding: 6px; border-top: 1px solid var(--line); }
  tbody tr { cursor: pointer; }
  tbody tr:hover td { background: var(--accent-soft); }
  .erg { width: 28px; text-align: center; font-weight: 700; font-size: 15px; }
  .erg.g { color: #2e7d32; }
  .erg.v { color: #c62828; }
  .link { border: none; background: none; padding: 0; font: inherit; text-align: left; color: var(--text); overflow-wrap: anywhere; }
  .dat { text-align: right; white-space: nowrap; color: var(--muted); font-variant-numeric: tabular-nums; }
  .ln { width: 24px; }
  .mehr { margin-top: 8px; }
</style>

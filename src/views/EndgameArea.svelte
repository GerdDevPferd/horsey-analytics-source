<script lang="ts">
  // Trainer › Endspiele: Lektionen (Endspielschule) | Gewonnen oder remis? | Praxis | Aus deinen Partien (bisheriger Endspiel-Trainer).
  // Die Ansicht steht auch in der Adresse: #trainer/endgames/quiz, …/practical, …/games
  import type { ComponentProps } from 'svelte';
  import { t } from '../lib/i18n.svelte';
  import { inSicht } from '../lib/handy.svelte';
  import { schritt } from '../lib/verlauf.svelte';
  import Endgames from './Endgames.svelte';
  import EndgameSchool from './EndgameSchool.svelte';
  import EndspielPraxis from './EndspielPraxis.svelte';
  import EndspielQuiz from './EndspielQuiz.svelte';

  type Ansicht = 'schule' | 'quiz' | 'praxis' | 'partien';
  const TEIL: Record<Ansicht, string> = { schule: '', quiz: '/quiz', praxis: '/practical', partien: '/games' };
  const ANSICHTEN = Object.keys(TEIL) as Ansicht[];
  const ausAdresse = (): Ansicht | undefined => {
    const teil = /^#trainer\/(?:endgames|endspiele)(\/.+)$/.exec(location.hash)?.[1];
    return ANSICHTEN.find((a) => a !== 'schule' && TEIL[a] === teil);
  };
  const lies = (): Ansicht => {
    try {
      const a = sessionStorage.getItem('es-ansicht') as Ansicht;
      return ANSICHTEN.includes(a) ? a : 'schule';
    } catch {
      return 'schule';
    }
  };
  let ansicht = $state<Ansicht>(ausAdresse() ?? lies());
  let kapitel = $state('');
  let praxisThema = $state('');
  let auftrag = $state.raw<ComponentProps<typeof EndgameSchool>['auftrag']>(null);
  function setze(a: Ansicht, adresse = true) {
    ansicht = a;
    if (a !== 'partien') kapitel = '';
    if (a !== 'schule') auftrag = null;
    if (a !== 'praxis') praxisThema = '';
    if (adresse) schritt('#trainer/endgames' + TEIL[a]);
    try {
      sessionStorage.setItem('es-ansicht', a);
    } catch {}
  }
  function hashGeaendert() {
    if (!/^#trainer\/(endgames|endspiele)/.test(location.hash)) return;
    const a = ausAdresse() ?? 'schule';
    if (a !== ansicht) setze(a, false);
  }
  const NAMEN: Record<Ansicht, [string, string]> = {
    schule: ['esk.lektionen', 'esk.lektionenT'],
    quiz: ['eq.titel', 'eq.titelT'],
    praxis: ['epx.titel', 'epx.titelT'],
    partien: ['esk.partien', 'esk.partienT'],
  };
</script>

<svelte:window onhashchange={hashGeaendert} />

{#snippet umschalter()}
  <span class="seg" role="tablist">
    {#each ANSICHTEN as a (a)}
      <button role="tab" use:inSicht={ansicht === a} aria-selected={ansicht === a} class:an={ansicht === a} title={t(NAMEN[a][1] as never)} onclick={() => setze(a)}>{t(NAMEN[a][0] as never)}</button>
    {/each}
  </span>
{/snippet}

{#if ansicht === 'schule'}
  <EndgameSchool vorne={umschalter} {auftrag} zurPraxis={(x) => { praxisThema = x; setze('praxis'); }} zuPartien={(k) => { setze('partien'); kapitel = k; }} />
{:else if ansicht === 'quiz'}
  <EndspielQuiz vorne={umschalter} zurLektion={(a) => { setze('schule'); auftrag = a; }} />
{:else if ansicht === 'praxis'}
  <EndspielPraxis vorne={umschalter} wahl={praxisThema} />
{:else}
  <Endgames vorne={umschalter} {kapitel} onKapitelWeg={() => (kapitel = '')} />
{/if}

<style>
  .seg { display: inline-flex; border: 1px solid var(--line); border-radius: 6px; overflow: auto hidden; max-width: 100%; scrollbar-width: none; margin-right: 8px; }
  .seg button { flex: none; border: none; border-radius: 0; padding: 4px 12px; font-size: 13px; background: var(--panel); }
  .seg button + button { border-left: 1px solid var(--line); }
  .seg button.an { background: var(--accent); color: var(--accent-text); }
</style>

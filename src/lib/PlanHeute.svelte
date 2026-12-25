<script lang="ts">
  // Aufgaben des Trainingsplans für heute (Trainer › Plan und Startseite)
  import { t } from './i18n.svelte';
  import { plan, planLaden, heuteAufgaben, freiSetzen, erledigtAm, tagesSprung, heute, partienZaehler, abhaken, zaehltPartien, ZIEL_HASH, type Stand, type Art, type PartienZaehler } from './plan.svelte';
  import Pferd from './Pferd.svelte';
  import { run, ensureLoaded } from './gamesRun.svelte';

  let { kompakt = false }: { kompakt?: boolean } = $props();

  planLaden();
  ensureLoaded().catch(() => {});

  /** eigene Partien je Tag und Tempo (aus der Auswertung) */
  const partien = $derived.by<PartienZaehler>(() => {
    void run.version;
    return partienZaehler(Object.values(run.data?.partien ?? {}));
  });
  // jede Minute neu rechnen (gemessene Zeit läuft im Hintergrund weiter)
  let tick = $state(0);
  $effect(() => {
    const i = setInterval(() => tick++, 30_000);
    return () => clearInterval(i);
  });
  const liste = $derived.by(() => {
    void tick;
    void plan.log;
    return plan.geladen ? heuteAufgaben(partien) : [];
  });
  const fertigN = $derived(liste.filter((s) => s.fertig).length);

  // Leon 25.12.: Tagesziel geschafft → das Pferd springt über die zuletzt erledigte Aufgabe. Einmal am Tag von selbst,
  // außerdem jedes Mal, wenn man die letzte Aufgabe hier von Hand abhakt.
  let el = $state<HTMLElement>();
  let geklickt = '';
  let sprung = $state<{ id: string; x: number; y: number; von: number; bis: number } | null>(null);
  let warAlles = false;
  $effect(() => {
    const alles = liste.length > 0 && fertigN === liste.length;
    if (alles && !warAlles) {
      const id = geklickt || liste.at(-1)!.a.id;
      const r = el?.querySelectorAll('li')[liste.findIndex((s) => s.a.id === id)]?.getBoundingClientRect();
      if (!r?.width) return; // Ansicht ist gerade ausgeblendet
      const jetzt = tagesSprung();
      // am PC in den Rändern neben der Aufgabe landen, am Handy darin
      const rand = r.left > 60 ? -16 : 16;
      if (jetzt || geklickt) sprung = { id, x: r.left, y: innerHeight - r.bottom, von: rand, bis: r.width + (rand < 0 ? 6 : -rand) };
    }
    warAlles = alles;
    geklickt = '';
  });
  const haken = (s: Stand, an: boolean) => {
    geklickt = an ? s.a.id : '';
    if (s.a.art === 'frei' && s.a.haken) freiSetzen(s.a, heute(), { fertig: an });
    else abhaken(s.a, heute(), an);
  };

  const ZIEL = ZIEL_HASH;
  const name = (s: Stand) => s.a.titel?.trim() || (s.a.art === 'partien' ? t('pl.partienT', { tempo: s.a.tempo && s.a.tempo !== 'alle' ? s.a.tempo : '' }).trim() : t(('pl.art.' + s.a.art) as never));
  const einheit = (s: Stand) => (s.a.art === 'partien' ? '' : zaehltPartien(s.a) ? ' ' + t('pl.partienKurz') : ' ' + t('pl.min'));
  const vonHand = (s: Stand) => !!plan.log[heute()]?.[s.a.id]?.fertig;
  const zahl = (v: number) => (v >= 10 ? Math.floor(v) : Math.floor(v * 10) / 10).toLocaleString();
  const buchName = (id?: string) => plan.p.buecher.find((b) => b.id === id)?.titel;
</script>

{#if plan.geladen && plan.p.an && liste.length}
  <div class="ph" class:kompakt bind:this={el}>
    {#if kompakt}<div class="kopf"><a href="#trainer/plan">{t('pl.heute')}</a><span class="muted">{t('pl.nVon', { a: fertigN, b: liste.length })}</span></div>{/if}
    <ul>
      {#each liste as s (s.a.id)}
        {@const ziel = ZIEL[s.a.art]}
        <li class:fertig={s.fertig}>
          {#if s.a.art === 'frei' && s.a.haken}
            <span class="haken" aria-hidden="true">{s.fertig ? '✓' : ''}</span>
          {:else}
            <!-- Leon 20.12.: jede Aufgabe abhakbar (z. B. außerhalb der App erledigt) -->
            <input class="hk" type="checkbox" checked={s.fertig} disabled={s.fertig && !vonHand(s)} title={t('pl.abhakenT')} aria-label={t('pl.abhaken')} onchange={(e) => haken(s, e.currentTarget.checked)} />
          {/if}
          <span class="name">
            {name(s)}{#if s.a.buch && buchName(s.a.buch)}<span class="muted"> · {buchName(s.a.buch)}</span>{/if}
            {#if s.a.zeitraum === 'woche'}<span class="muted klein"> · {t('pl.dieseWoche')}</span>{/if}
          </span>
          {#if s.a.art === 'frei' && s.a.haken}
            <input type="checkbox" checked={s.fertig} onchange={(e) => haken(s, e.currentTarget.checked)} aria-label={t('pl.abhaken')} />
          {:else}
            <span class="wert" title={s.uebertrag ? t('pl.uebertragT', { n: zahl(s.uebertrag) }) : ''}>
              {#if s.a.art === 'frei'}
                <input class="min" type="number" min="0" step="5" value={Math.round(erledigtAm(s.a, heute()))} onchange={(e) => freiSetzen(s.a, heute(), { minuten: +e.currentTarget.value })} aria-label={t('pl.minEintragen')} title={t('pl.minHeute')} />
                {#if s.a.zeitraum === 'woche'}<span class="muted">Σ {zahl(s.erledigt)}</span>{/if}
              {:else}{zahl(s.erledigt)}{/if} / {zahl(s.ziel)}{einheit(s)}{#if s.uebertrag}<sup>+</sup>{/if}
            </span>
          {/if}
          <span class="balken"><i style:width="{Math.min(100, (100 * s.erledigt) / Math.max(s.ziel, 0.01))}%"></i></span>
          {#if ziel && !s.fertig}<a class="los" href={ziel} title={t('pl.losT')}>›</a>{:else}<span class="los"></span>{/if}
          {#if sprung?.id === s.a.id}<span class="sprung" style:left="{sprung.x}px" style:bottom="{sprung.y}px"><Pferd art="sprung" h={40} von={sprung.von} bis={sprung.bis} onende={() => (sprung = null)} /></span>{/if}
        </li>
      {/each}
    </ul>
  </div>
{:else if !kompakt && plan.geladen && plan.p.an}
  <p class="muted">{t('pl.heuteLeer')}</p>
{/if}

<style>
  .ph ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .kopf {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: 8px;
    font-weight: 600;
  }
  .kopf a {
    color: inherit;
    text-decoration: none;
  }
  .kopf .muted {
    font-weight: 400;
    font-size: 12px;
  }
  .sprung {
    /* am Fenster statt an der Zeile: die Spalten der Startseite schneiden ab, was in den Rand ragt */
    position: fixed;
    z-index: 50;
  }
  li {
    display: grid;
    grid-template-columns: 16px minmax(0, 1fr) auto 70px 18px;
    align-items: center;
    gap: 8px;
    padding: 4px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
  }
  .kompakt li {
    grid-template-columns: 14px minmax(0, 1fr) auto 18px;
    font-size: 13px;
  }
  .kompakt .balken {
    display: none;
  }
  .hk {
    margin: 0;
  }
  .haken {
    color: #2e7d32;
    font-weight: 700;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  li.fertig .name {
    color: var(--muted);
  }
  .wert {
    font-variant-numeric: tabular-nums;
    font-size: 13px;
    white-space: nowrap;
  }
  .wert .muted {
    color: var(--muted);
  }
  .wert sup {
    color: #ef6c00;
  }
  .min {
    width: 52px;
    padding: 1px 4px;
  }
  .balken {
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--line) 70%, transparent);
    overflow: hidden;
  }
  .balken i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  li.fertig .balken i {
    background: #2e7d32;
  }
  .los {
    text-decoration: none;
    font-size: 18px;
    line-height: 1;
    color: var(--accent);
    text-align: center;
  }
  .klein {
    font-size: 12px;
  }
</style>

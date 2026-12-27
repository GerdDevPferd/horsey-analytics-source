<script lang="ts">
  // Reiter Hilfe: links das Inhaltsverzeichnis nach Bereichen wie die Seitenleiste, rechts immer nur EIN Abschnitt
  // (Leon 13.12.: alle untereinander war unübersichtlich). Suche über alle Abschnitte. Anker als #help/<abschnitt>.
  import { adresse, url } from '../lib/adressen';
  import { onMount, tick } from 'svelte';
  import BeispielKnopf from '../lib/BeispielKnopf.svelte';
  import { istBeispiel } from '../lib/beispiel';
  import { rundgangStarten } from '../lib/rundgang.svelte';
  import { HILFE } from '../lib/hilfe';
  import { i18n, t } from '../lib/i18n.svelte';

  // Leon 21.12.: nach der heutigen Navigation sortiert
  const GRUPPEN: [string, string[]][] = [
    ['hl.gStart', ['ueberblick', 'start', 'ablauf', 'startseite']],
    ['nav.trainer', ['trainer', 'taktik', 'woodpecker', 'blunder', 'buch', 'endspiele', 'verwerten', 'spielen', 'plan']],
    ['nav.editor', ['editor', 'stellungen', 'bauer', 'selten', 'generator', 'suche', 'merger', 'ableiten', 'gegner']],
    ['nav.games', ['lc', 'kernpunkte', 'fehlerkarte', 'phasen', 'zeit', 'fortschritt', 'auswertung', 'rc']],
    ['nav.analysis', ['analyse', 'review', 'edb']],
    ['nav.export', ['export']],
    ['hl.gEinst', ['darstellung', 'drive', 'prozesse', 'sicherung', 'tasten', 'dateien', 'probleme', 'ueber']],
  ];
  const teile = $derived(
    HILFE.map((x) => {
      const s = i18n.lang === 'en' ? x.en : x.de;
      return { a: x.a, t: s.t, kurz: s.t.replace(/^(Trainer|Repertoire|Stellungen|Positions|Werkzeuge|Tools|Auswertung|Insights|Analyse|Analysis): /, ''), h: s.h.replace(/href='#([a-z]+)'/g, (_, a) => `href='${url('#hilfe/' + a)}'`) };
    }),
  );
  const nachAnker = $derived(new Map(teile.map((x) => [x.a, x])));
  const reihenfolge = $derived(GRUPPEN.flatMap(([, l]) => l).filter((a) => nachAnker.has(a)));
  let ziel = $state('ueberblick');
  let suche = $state('');
  const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');
  const treffer = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    if (q.length < 2) return null;
    return teile
      .map((x) => {
        const tx = text(x.h);
        const i = tx.toLowerCase().indexOf(q);
        const imTitel = x.t.toLowerCase().includes(q);
        if (i < 0 && !imTitel) return null;
        const aus = i >= 0 ? '… ' + tx.slice(Math.max(0, i - 50), i + q.length + 70).replace(/\s+/g, ' ').trim() + ' …' : '';
        return { x, aus, imTitel };
      })
      .filter((r): r is NonNullable<typeof r> => !!r)
      .sort((a, b) => Number(b.imTitel) - Number(a.imTitel));
  });
  const akt = $derived(nachAnker.get(ziel) ?? teile[0]);
  const pos = $derived(reihenfolge.indexOf(akt?.a ?? ''));
  const vorher = $derived(pos > 0 ? nachAnker.get(reihenfolge[pos - 1]) : null);
  const nachher = $derived(pos >= 0 && pos < reihenfolge.length - 1 ? nachAnker.get(reihenfolge[pos + 1]) : null);
  let inhaltEl = $state<HTMLElement>();
  let verzeichnisEl = $state<HTMLElement>();

  async function springe() {
    const a = adresse().split('/')[1] ?? '';
    const gewaehlt = !!a && nachAnker.has(a);
    if (gewaehlt) ziel = a;
    await tick();
    // Leon 22.12.: Auf dem Handy steht das Verzeichnis über dem Text; nach der Wahl eines Themas gleich zum Text
    if (gewaehlt && schmal()) return inhaltEl?.scrollIntoView();
    inhaltEl?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }
  /** wie die Umbruchbreite unten im CSS */
  const schmal = () => matchMedia('(max-width: 760px)').matches;
  /** Klick auf ein Thema: ist es schon offen, ändert sich die Adresse nicht, gesprungen wird trotzdem */
  function thema(a: string) {
    suche = '';
    if (adresse() === '#hilfe/' + a) springe();
  }
  function oeffne(a: string) {
    thema(a);
    location.hash = url('#hilfe/' + a);
  }
  onMount(springe);
</script>

<svelte:window onhashchange={springe} />

<div class="hw">
  <nav class="inhalt" bind:this={verzeichnisEl}>
    <input type="search" class="suche" bind:value={suche} placeholder={t('hl.suche')} />
    {#each GRUPPEN as [g, liste] (g)}
      <b>{t(g as never)}</b>
      <ul>
        {#each liste.filter((a) => nachAnker.has(a)) as a (a)}
          <li class:sub={a === 'bauer' || a === 'selten'}><a href={url('#hilfe/' + a)} class:akt={!treffer && ziel === a} onclick={() => thema(a)}>{nachAnker.get(a)!.kurz}</a></li>
        {/each}
      </ul>
    {/each}
    <a class="fb-link" href="#feedback">{t('fb.titel')}</a>
  </nav>
  <div class="teile" bind:this={inhaltEl}>
    {#if treffer}
      <section>
        <h2>{t('hl.treffer', { n: treffer.length, q: suche.trim() })}</h2>
        {#if !treffer.length}<p class="muted">{t('hl.keine')}</p>{/if}
        <ul class="treffer">
          {#each treffer as r (r.x.a)}
            <li>
              <button class="link" onclick={() => oeffne(r.x.a)}>{r.x.t}</button>
              {#if r.aus}<div class="aus muted">{r.aus}</div>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {:else if akt}
      <section id={'hl-' + akt.a}>
        <h2>{akt.t}</h2>
        {#if akt.a === 'start' || akt.a === 'ueberblick'}
          <div class="rundgang"><span>{t('hl.rundgang')}</span>{#if istBeispiel}<button onclick={() => rundgangStarten(i18n.lang === 'en')}>{t('bs.rundgang')}</button>{:else}<BeispielKnopf />{/if}</div>
        {/if}
        {@html akt.h}
        <div class="blaettern">
          {#if vorher}<a href={url('#hilfe/' + vorher.a)}>‹ {vorher.t}</a>{:else}<span></span>{/if}
          {#if nachher}<a href={url('#hilfe/' + nachher.a)}>{nachher.t} ›</a>{/if}
        </div>
        <button class="hoch" onclick={() => verzeichnisEl?.scrollIntoView()}>↑ {t('hl.uebersicht')}</button>
      </section>
    {/if}
  </div>
</div>

<style>
  .rundgang {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 8px 16px;
    margin-bottom: 16px;
    border: 1px solid var(--line);
    border-left: 3px solid #f0b400;
    border-radius: 8px;
  }
  .rundgang span {
    flex: 1 1 240px;
  }
  /* Leon 13.12.: Platz links nutzen, Überschriften deutlicher */
  .hw {
    display: flex;
    gap: 32px;
    max-width: 1280px;
    padding: 0;
  }
  .inhalt {
    width: 260px;
    flex: none;
    position: sticky;
    top: var(--tb-h);
    align-self: flex-start;
    max-height: calc(var(--vh) - 48px);
    overflow-y: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 10px 8px;
    box-sizing: border-box;
  }
  .inhalt b {
    display: block;
    margin-top: 8px;
    padding: 8px 10px 3px;
    font-size: 14px;
    font-weight: 700;
    color: var(--text);
    border-top: 1px solid var(--line);
  }
  .suche + b {
    border-top: 0;
    margin-top: 2px;
  }
  .inhalt li.sub a {
    padding-left: 24px;
    font-size: 13px;
  }
  .suche {
    width: 100%;
    margin-bottom: 2px;
  }
  .blaettern {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin-top: 16px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
    font-size: 13.5px;
  }
  .blaettern a {
    color: var(--accent);
    text-decoration: none;
  }
  .treffer {
    list-style: none;
    padding: 0;
  }
  .treffer li {
    margin: 0 0 8px;
  }
  .treffer .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .aus {
    font-size: 13px;
  }
  .inhalt ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .inhalt a {
    display: block;
    padding: 3px 10px;
    border-radius: 6px;
    color: var(--text);
    text-decoration: none;
    font-size: 13.5px;
  }
  .inhalt a:hover,
  .inhalt a.akt {
    background: var(--accent-soft);
  }
  .inhalt a.akt {
    font-weight: 600;
  }
  .teile {
    flex: 1;
    min-width: 0;
  }
  .inhalt,
  .teile {
    scroll-margin-top: calc(env(safe-area-inset-top, 0px) + 12px);
  }
  .hoch {
    display: none;
  }
  section {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 4px 16px 16px;
    margin-bottom: 16px;
    scroll-margin-top: 12px;
    line-height: 1.5;
  }
  section h2 {
    font-size: 20px;
    margin: 16px 0 8px;
    padding-bottom: 8px;
    border-bottom: 2px solid var(--accent);
  }
  section :global(h3) {
    font-size: 15.5px;
    margin: 16px 0 8px;
    color: var(--accent);
  }
  section :global(b) {
    color: var(--text);
  }
  section :global(a) {
    color: var(--accent);
  }
  section :global(li) {
    margin: 4px 0;
  }
  section :global(table.tasten-t) {
    border-collapse: collapse;
    margin: 8px 0 8px;
    width: 100%;
  }
  section :global(table.tasten-t th) {
    text-align: left;
    padding: 10px 6px 4px;
    font-size: 14px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.35);
  }
  section :global(table.tasten-t td) {
    padding: 3px 6px;
    vertical-align: top;
  }
  section :global(table.tasten-t td:first-child) {
    white-space: nowrap;
    width: 1%;
    padding-right: 18px;
  }
  section :global(td.klein) {
    font-size: 12px;
    color: var(--muted);
  }
  section :global(kbd) {
    display: inline-block;
    padding: 0 5px;
    border: 1px solid rgba(128, 128, 128, 0.5);
    border-bottom-width: 2px;
    border-radius: 4px;
    font: 12px Consolas, monospace;
    line-height: 18px;
  }
  @media (max-width: 760px) {
    .hw {
      flex-direction: column;
    }
    .inhalt {
      position: static;
      width: auto;
      max-height: none;
    }
    .hoch {
      display: block;
      margin: 16px auto 0;
    }
  }
  .fb-link { display: block; margin: 8px 0 4px; font-weight: 600; }
</style>

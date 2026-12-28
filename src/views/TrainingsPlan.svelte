<script lang="ts">
  // Trainer › Plan (Leon 19.12.): Trainingsplan mit Aufgaben je Tag/Woche, Wochentagen, Übertrag und Bücherliste
  import { t } from '../lib/i18n.svelte';
  import Help from '../lib/Help.svelte';
  import PlanHeute from '../lib/PlanHeute.svelte';
  import {
    plan, planLaden, planSpeichern, neueAufgabe, neuesBuch, standAm, erledigtAm, wochenStart, heute, tagVon, partienZaehler,
    ARTEN, TEMPI, GEMESSEN, ANALYSE_MIN_SEK, zaehltPartien, type Art, type Aufgabe,
  } from '../lib/plan.svelte';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';

  planLaden();
  ensureLoaded().catch(() => {});
  const partien = $derived.by(() => {
    void run.version;
    return partienZaehler(Object.values(run.data?.partien ?? {}));
  });

  let speichernTimer: ReturnType<typeof setTimeout> | null = null;
  function geaendert() {
    if (speichernTimer) clearTimeout(speichernTimer);
    speichernTimer = setTimeout(() => planSpeichern(), 400);
  }

  function anschalten(an: boolean) {
    plan.p.an = an;
    if (an && !plan.p.aufgaben.length) beispiel();
    if (an) plan.p.seit = plan.p.seit || heute();
    geaendert();
  }
  function beispiel() {
    const a = (art: Art, ziel: number, x: Partial<Aufgabe> = {}) => ({ ...neueAufgabe(art), ziel, ...x });
    plan.p.aufgaben = [
      a('eroeffnungen', 15),
      a('taktik', 20),
      a('endspiele', 10, { tage: [2, 4, 6] }),
      a('partien', 2, { tempo: 'Rapid' }),
      a('analyse', 1),
      a('frei', 60, { titel: t('pl.beispielTheorie'), zeitraum: 'woche', haken: false }),
    ];
    plan.p.seit = heute();
  }

  let neueArt = $state<Art>('eroeffnungen');
  function hinzu() {
    plan.p.aufgaben = [...plan.p.aufgaben, neueAufgabe(neueArt)];
    geaendert();
  }
  function weg(id: string) {
    plan.p.aufgaben = plan.p.aufgaben.filter((a) => a.id !== id);
    geaendert();
  }
  function hoch(i: number) {
    if (i <= 0) return;
    const l = [...plan.p.aufgaben];
    [l[i - 1], l[i]] = [l[i], l[i - 1]];
    plan.p.aufgaben = l;
    geaendert();
  }
  function tagUmschalten(a: Aufgabe, d: number) {
    a.tage = a.tage.includes(d) ? a.tage.filter((x) => x !== d) : [...a.tage, d].sort();
    geaendert();
  }

  // Mo–So in der Anzeige, gespeichert als getDay()-Zahlen
  const WOCHE = [1, 2, 3, 4, 5, 6, 0];
  const tagKurz = (d: number) => t(('pl.wt' + d) as never);

  // ---- Wochenübersicht
  const wochenTage = $derived.by(() => {
    const s = wochenStart(new Date());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(s);
      d.setDate(d.getDate() + i);
      return d;
    });
  });
  const heuteStr = heute();
  const zelle = (a: Aufgabe, d: Date) => {
    if (tagVon(d) > heuteStr || tagVon(d) < plan.p.seit) return null;
    if (a.zeitraum === 'woche') {
      const e = erledigtAm(a, tagVon(d), partien);
      return { ziel: 0, erledigt: e, fertig: false };
    }
    return standAm(a, d, partien);
  };
  const aufgabeName = (a: Aufgabe) =>
    a.titel?.trim() || (a.art === 'partien' ? t('pl.partienT', { tempo: a.tempo && a.tempo !== 'alle' ? a.tempo : '' }).trim() : t(('pl.art.' + a.art) as never));
  const zahl = (v: number) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString();

  // ---- Bücher
  let neuerTitel = $state('');
  function buchHinzu() {
    if (!neuerTitel.trim()) return;
    plan.p.buecher = [...plan.p.buecher, neuesBuch(neuerTitel.trim())];
    neuerTitel = '';
    geaendert();
  }
  function buchWeg(id: string) {
    plan.p.buecher = plan.p.buecher.filter((b) => b.id !== id);
    for (const a of plan.p.aufgaben) if (a.buch === id) a.buch = undefined;
    geaendert();
  }
</script>

<div class="plan">
  {#if !plan.geladen}
    <p class="muted">…</p>
  {:else}
    <div class="kopfzeile">
      <label class="schalter"><input type="checkbox" checked={plan.p.an} onchange={(e) => anschalten(e.currentTarget.checked)} /> {t('pl.aktiv')}</label>
      {#if plan.p.an}
        <label class="schalter" title={t('pl.uebertragenT')}><input type="checkbox" bind:checked={plan.p.uebertragen} onchange={geaendert} /> {t('pl.uebertragen')}</label>
      {/if}
      <span class="rechts"><Help text={t('pl.hilfe')} /></span>
    </div>

    {#if !plan.p.an}
      <p class="intro">{t('pl.intro')}</p>
    {:else}
      <div class="raster">
        <section>
          <h2>{t('pl.heute')}</h2>
          <PlanHeute />

          <h2>{t('pl.woche')}</h2>
          {#if plan.p.aufgaben.length}
            <div class="tab-wrap">
              <table class="woche">
                <thead>
                  <tr>
                    <th></th>
                    {#each wochenTage as d (tagVon(d))}<th class:heute={tagVon(d) === heuteStr}>{tagKurz(d.getDay())}</th>{/each}
                  </tr>
                </thead>
                <tbody>
                  {#each plan.p.aufgaben as a (a.id)}
                    <tr>
                      <th class="n" title={aufgabeName(a)}>{aufgabeName(a)}</th>
                      {#each wochenTage as d (tagVon(d))}
                        {@const z = zelle(a, d)}
                        <td class:heute={tagVon(d) === heuteStr} class:ok={z?.fertig} class:offen={z && !z.fertig && z.ziel > 0 && tagVon(d) < heuteStr}>
                          {#if z && (z.ziel > 0 || z.erledigt > 0)}{zahl(z.erledigt)}{#if a.zeitraum === 'tag'}<span class="muted">/{zahl(z.ziel)}</span>{/if}{:else if !z && tagVon(d) > heuteStr && a.zeitraum === 'tag' && (!a.tage.length || a.tage.includes(d.getDay()))}<span class="muted">{zahl(a.ziel)}</span>{/if}
                        </td>
                      {/each}
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>
          {/if}
        </section>

        <section>
          <h2>{t('pl.aufgaben')}</h2>
          <ul class="aufgaben">
            {#each plan.p.aufgaben as a, i (a.id)}
              <li>
                <div class="zeile1">
                  <select bind:value={a.art} onchange={geaendert} aria-label={t('pl.art')}>
                    {#each ARTEN as x (x)}<option value={x}>{t(('pl.art.' + x) as never)}</option>{/each}
                  </select>
                  {#if a.art === 'frei'}
                    <input class="titel" type="text" bind:value={a.titel} oninput={geaendert} placeholder={t('pl.titelPh')} />
                  {:else if a.art === 'partien'}
                    <select bind:value={a.tempo} onchange={geaendert} aria-label={t('pl.tempo')}>
                      {#each TEMPI as x (x)}<option value={x}>{x === 'alle' ? t('pl.alleTempi') : x}</option>{/each}
                    </select>
                  {/if}
                  <span class="aktionen">
                    <button type="button" class="mini" onclick={() => hoch(i)} disabled={i === 0} title={t('pl.hoch')} aria-label={t('pl.hoch')}>↑</button>
                    <button type="button" class="mini" onclick={() => weg(a.id)} title={t('pl.loeschen')} aria-label={t('pl.loeschen')}>✕</button>
                  </span>
                </div>
                <div class="zeile2">
                  {#if !(a.art === 'frei' && a.haken)}
                    <input class="zahl" type="number" min="1" step={zaehltPartien(a) ? 1 : 5} bind:value={a.ziel} onchange={geaendert} aria-label={t('pl.ziel')} />
                    {#if a.art === 'analyse'}
                      <select bind:value={a.einheit} onchange={geaendert} aria-label={t('pl.einheit')}>
                        <option value="partien">{t('pl.eigenePartien')}</option>
                        <option value="min">{t('pl.min')}</option>
                      </select>
                    {:else}
                      <span>{a.art === 'partien' ? t('pl.partien') : t('pl.min')}</span>
                    {/if}
                  {/if}
                  <select bind:value={a.zeitraum} onchange={geaendert} aria-label={t('pl.zeitraum')}>
                    <option value="tag">{t('pl.jeTag')}</option>
                    <option value="woche">{t('pl.jeWoche')}</option>
                  </select>
                  {#if a.zeitraum === 'tag'}
                    <span class="tage" role="group" aria-label={t('pl.tage')}>
                      {#each WOCHE as d (d)}
                        <button type="button" class="tag" class:an={!a.tage.length || a.tage.includes(d)} onclick={() => tagUmschalten(a, d)} title={t('pl.tageT')}>{tagKurz(d)}</button>
                      {/each}
                    </span>
                  {/if}
                </div>
                {#if a.art === 'frei'}
                  <div class="zeile2">
                    <label class="klein"><input type="checkbox" checked={!!a.haken} onchange={(e) => ((a.haken = e.currentTarget.checked), (a.ziel = a.haken ? 1 : 30), geaendert())} /> {t('pl.nurHaken')}</label>
                    {#if plan.p.buecher.length}
                      <select bind:value={a.buch} onchange={geaendert} aria-label={t('pl.buch')}>
                        <option value={undefined}>{t('pl.keinBuch')}</option>
                        {#each plan.p.buecher as b (b.id)}<option value={b.id}>{b.titel}</option>{/each}
                      </select>
                    {/if}
                  </div>
                {:else if a.art === 'analyse' && a.einheit !== 'min'}
                  <div class="klein muted">{t('pl.analyseGezaehlt', { n: ANALYSE_MIN_SEK / 60 })}</div>
                {:else if GEMESSEN.includes(a.art)}
                  <div class="klein muted">{t('pl.gemessen')}</div>
                {:else}
                  <div class="klein muted">{t('pl.partienGezaehlt')}</div>
                {/if}
              </li>
            {/each}
          </ul>
          <div class="neu">
            <select bind:value={neueArt} aria-label={t('pl.art')}>
              {#each ARTEN as x (x)}<option value={x}>{t(('pl.art.' + x) as never)}</option>{/each}
            </select>
            <button type="button" onclick={hinzu}>+ {t('pl.hinzu')}</button>
          </div>

          <h2>{t('pl.buecher')}</h2>
          {#if plan.p.buecher.length}
            <ul class="buecher">
              {#each plan.p.buecher as b (b.id)}
                <li class:fertig={b.fertig}>
                  <input type="checkbox" bind:checked={b.fertig} onchange={geaendert} title={t('pl.buchFertig')} aria-label={t('pl.buchFertig')} />
                  <input class="titel" type="text" bind:value={b.titel} oninput={geaendert} aria-label={t('pl.buchTitel')} />
                  <input class="autor" type="text" bind:value={b.autor} oninput={geaendert} placeholder={t('pl.autor')} />
                  <span class="seiten">
                    <input class="zahl" type="number" min="0" bind:value={b.seite} onchange={geaendert} placeholder="0" aria-label={t('pl.seite')} />
                    /
                    <input class="zahl" type="number" min="0" bind:value={b.seiten} onchange={geaendert} placeholder="?" aria-label={t('pl.seiten')} />
                  </span>
                  <button type="button" class="mini" onclick={() => buchWeg(b.id)} title={t('pl.loeschen')} aria-label={t('pl.loeschen')}>✕</button>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="klein muted">{t('pl.buecherLeer')}</p>
          {/if}
          <form class="neu" onsubmit={(e) => (e.preventDefault(), buchHinzu())}>
            <input type="text" bind:value={neuerTitel} placeholder={t('pl.buchTitel')} />
            <button type="submit" disabled={!neuerTitel.trim()}>+ {t('pl.buchHinzu')}</button>
          </form>
        </section>
      </div>
    {/if}
  {/if}
</div>

<style>
  .plan {
    max-width: 1200px;
  }
  .kopfzeile {
    display: flex;
    gap: 16px;
    align-items: center;
    margin-bottom: 8px;
  }
  .rechts {
    margin-left: auto;
  }
  .schalter {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .intro {
    max-width: 640px;
    line-height: 1.5;
  }
  .raster {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 32px;
  }
  @media (max-width: 900px) {
    .raster {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  h2 {
    font-size: 15px;
    margin: 16px 0 8px;
    padding-bottom: 4px;
    border-bottom: 1px solid var(--line);
  }
  section > h2:first-child {
    margin-top: 0;
  }
  .tab-wrap {
    overflow-x: auto;
    overflow-y: hidden;
  }
  table.woche {
    border-collapse: collapse;
    width: 100%;
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }
  .woche th,
  .woche td {
    padding: 4px 4px;
    text-align: center;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
  }
  .woche th.n {
    text-align: left;
    font-weight: 400;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .woche .heute {
    background: var(--accent-soft);
  }
  .woche td.ok {
    color: #2e7d32;
    font-weight: 600;
  }
  .woche td.offen {
    color: #c62828;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .aufgaben li {
    padding: 8px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .zeile1,
  .zeile2 {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .aktionen {
    margin-left: auto;
    display: flex;
    gap: 4px;
  }
  .mini {
    padding: 1px 8px;
    font-size: 12px;
  }
  .titel {
    flex: 1;
    min-width: 120px;
  }
  .zahl {
    width: 60px;
  }
  .tage {
    display: inline-flex;
    gap: 2px;
  }
  .tag {
    padding: 1px 4px;
    font-size: 11.5px;
    min-width: 26px;
    opacity: 0.55;
  }
  .tag.an {
    opacity: 1;
    background: var(--accent);
    color: var(--accent-text);
    border-color: var(--accent);
  }
  .neu {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
  .neu input {
    flex: 1;
  }
  .buecher li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 4px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
  }
  .buecher li.fertig .titel {
    text-decoration: line-through;
    color: var(--muted);
  }
  .autor {
    width: 120px;
  }
  .seiten {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    white-space: nowrap;
  }
  .seiten .zahl {
    width: 56px;
  }
  .klein {
    font-size: 12px;
  }
  .muted {
    color: var(--muted);
  }
</style>

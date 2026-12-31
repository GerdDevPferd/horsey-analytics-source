<script lang="ts">
  // Schwebende Anzeige unten rechts (wie details.log.schwebend im alten Programm): sichtbar, solange etwas läuft,
  // 4 s nach dem Ende und bei Fehlern (bis ✕). Klick klappt die Ausgabe auf.
  import { prozesse, starte, unfertig, unfertigAufnehmen, unfertigVerwerfen, erneut, prozessAbbrechen, type Griff } from './prozesse.svelte';
  import { job, cancel as jobCancel } from './batch.svelte';
  import { run, cancel as runCancel } from './gamesRun.svelte';
  import { t } from './i18n.svelte';
  import { dauerText, nach, nachrechnenSetzen } from './nachrechnen.svelte';
  import { opt } from './options.svelte';
  import { ersterTag } from './modus.svelte';
  import { untrack } from 'svelte';
  import { bildschirm, bildschirmSetzen, kannBildschirm } from './takt.svelte';

  // Hintergrund-Läufe aus batch (Bewerten, Prognose, Schwache, Fallen, Kritische, Taktik, Endspiele)
  let jg: Griff | null = null;
  $effect(() => {
    const busy = job.busy;
    const kind = job.kind;
    const text = job.text;
    const err = job.error;
    untrack(() => {
    if (busy && !jg) jg = starte(t(('pr.' + (kind || 'job')) as never), jobCancel);
    if (busy && jg && text) jg.status(text);
    if (!busy && jg) {
      if (err) jg.fehler(err);
      else jg.fertig(job.abort ? t('pr.abgebrochen') : undefined);
      jg = null;
    }
    });
  });
  // Partien prüfen (neue Partien laden, Analysen, Abgleich)
  let rg: Griff | null = null;
  $effect(() => {
    const busy = run.busy;
    const text = run.progress;
    const err = run.error;
    untrack(() => {
    if (busy && !rg) rg = starte(t('pr.partien'), runCancel);
    if (busy && rg && text) rg.status(text);
    if (!busy && rg) {
      if (err) rg.fehler(err);
      else rg.fertig(text);
      rg = null;
    }
    });
  });

  let jetzt = $state(Date.now());
  $effect(() => {
    const iv = setInterval(() => (jetzt = Date.now()), 1000);
    return () => clearInterval(iv);
  });
  let weg = $state<number[]>([]);
  let offen = $state(false);
  // Abgebrochenes verschwindet gleich (Leon 29.12.)
  const sichtbar = $derived(prozesse.liste.filter((p) => !weg.includes(p.id) && (p.laeuft || p.fehler || (!p.abgebrochen && jetzt - p.ende < (offen ? 600000 : 4000)))));
  const fehler = $derived(sichtbar.some((p) => p.fehler));
  const wartend = $derived(prozesse.wartend);
  // Leon 20.12.: solange etwas läuft oder wartet, lässt sich das Fenster nicht wegklicken
  const laeuft = $derived(sichtbar.some((p) => p.laeuft) || wartend.length > 0);
  // Leon 21.12.: beim Start fragen, ob nicht fertig gewordene Läufe wieder aufgenommen werden
  const alt = $derived(unfertig.liste);
  if (unfertig.liste.length) offen = true;
  const altNamen = $derived([...new Set(alt.map((m) => m.name ?? m.key))].join(', '));
  // Leon 22.12.: Im Titel steht nur, was gerade läuft. Fertige stehen in der aufgeklappten Liste, Fehler als Zahl
  const imTitel = $derived(laeuft ? sichtbar.filter((p) => p.laeuft) : sichtbar.filter((p) => p.fehler));
  const nFehler = $derived(sichtbar.filter((p) => p.fehler).length);
  // Balken, sobald der Lauf seinen Fortschritt nennt, sonst der Kreis. Kein Pferd hier (Leon 25.12.: störte)
  const balken = $derived(sichtbar.find((p) => p.laeuft && p.anteil !== null));
  // Leon 28.12.: Das Nachrechnen im Hintergrund steht als ruhige Zeile dabei. Es klappt nichts auf, zählt nicht als
  // laufender Prozess und lässt sich ausblenden (bis zum nächsten Start).
  let nebenbeiWeg = $state(false);
  const nebenbei = $derived(nach.an && !nach.akku && nach.rest > 0 && opt.lc_lokale_analyse && !nebenbeiWeg && !ersterTag());
  const nurNebenbei = $derived(nebenbei && !sichtbar.length && !wartend.length && !alt.length);
  const nebenbeiText = $derived(t('nr.stand', { i: nach.gesamt - nach.rest, n: nach.gesamt }) + ' · ' + (nach.wartet ? t('nr.wartet') : t('nr.noch', { d: dauerText(nach.zuege) })));
  let pre = $state<HTMLPreElement>();
  $effect(() => {
    void sichtbar.map((p) => p.zeilen.length);
    if (pre) pre.scrollTop = pre.scrollHeight;
  });
</script>

{#if sichtbar.length || wartend.length || alt.length || nebenbei}
  <details class="schwebend" class:mitfehler={fehler && !laeuft} bind:open={offen}>
    <summary>
      {#if laeuft && !balken}<span class="dreh"></span>{/if}
      <span class="st">
        {#if nurNebenbei}<span title={t('nr.hilfe')}>{t('nr.name')}: {nebenbeiText}</span>{/if}
        {#if alt.length && !sichtbar.length}<b>{t('pr.unfertig')}</b>: {altNamen}{/if}
        {#each imTitel as p, i (p.id)}{i ? ' · ' : ''}<b>{p.name}</b>{p.fehler ? ': ' + p.fehler : p.status ? ': ' + p.status : ' …'}{:else}{#if sichtbar.length}{t('pr.allesFertig')}{/if}{/each}
      </span>
      {#if laeuft && nFehler}<span class="anz">✗ {t('pr.nFehler', { n: nFehler })}</span>{/if}
      {#if wartend.length}<span class="anz" title={t('pr.schlange')}>+{wartend.length} {t('pr.wartet')}</span>{/if}
      {#if !offen}
        {#each sichtbar.filter((p) => p.laeuft && p.abbrechen) as p (p.id)}
          <button type="button" class="ab" title={t('pr.abbrechenT', { n: p.name })} disabled={p.abgebrochen} onclick={(e) => { e.preventDefault(); prozessAbbrechen(p); }}>{t('rv.stop')}</button>
        {/each}
      {/if}
      {#if !offen}
        {#each sichtbar.filter((p) => p.fehler && p.merk) as p (p.id)}
          <button type="button" class="ab gut" onclick={(e) => { e.preventDefault(); weg = [...weg, p.id]; erneut(p.merk!); }}>{t('pr.erneut')}</button>
        {/each}
      {/if}
      {#if nurNebenbei && !offen}
        <button type="button" class="ab" title={t('nr.anhaltenT')} onclick={(e) => { e.preventDefault(); nachrechnenSetzen(false); }}>{t('nr.anhalten')}</button>
      {/if}
      {#if !laeuft && !alt.length}
        <span class="zu" role="button" tabindex="0" title={t('pr.ausblenden')} onclick={(e) => { e.preventDefault(); e.stopPropagation(); if (nurNebenbei) nebenbeiWeg = true; weg = [...weg, ...sichtbar.map((p) => p.id)]; offen = false; }} onkeydown={() => {}}>✕</span>
      {/if}
      {#if balken}
        <span class="bahn">
          <span class="voll" style:width="{(balken.anteil ?? 0) * 100}%"></span>
        </span>
      {:else if nurNebenbei}
        <span class="bahn leise"><span class="voll" style:width="{(100 * (nach.gesamt - nach.rest)) / (nach.gesamt || 1)}%"></span></span>
      {/if}
    </summary>
    <!-- Leon 20.12.: aufgeklappt jeder Prozess mit Stand und Abbrechen, dann die Warteschlange -->
    {#if alt.length}
      <div class="alt">
        <span>{t('pr.unfertigT', { n: altNamen })}</span>
        <button type="button" class="ab gut" onclick={() => unfertigAufnehmen()}>{t('pr.aufnehmen')}</button>
        <button type="button" class="ab" onclick={() => unfertigVerwerfen()}>{t('pr.verwerfen')}</button>
      </div>
    {/if}
    {#if laeuft && kannBildschirm}
      <label class="wach" title={t('pr.wachT')}><input type="checkbox" checked={bildschirm.an} onchange={(e) => bildschirmSetzen(e.currentTarget.checked)} /> {t('pr.wach')}</label>
    {/if}
    {#if sichtbar.length || wartend.length || nebenbei}
    <ul class="liste">
      {#each sichtbar as p (p.id)}
        <li>
          <span class="zst">{p.laeuft ? '▶' : p.fehler ? '✗' : '✓'}</span>
          <b>{p.name}</b>
          <span class="txt">{p.fehler || p.status || (p.laeuft ? '…' : '')}</span>
          {#if p.laeuft && p.abbrechen}<button type="button" class="ab" disabled={p.abgebrochen} onclick={() => prozessAbbrechen(p)}>{t('rv.stop')}</button>{/if}
          {#if p.fehler && p.merk}<button type="button" class="ab gut" onclick={() => { weg = [...weg, p.id]; erneut(p.merk!); }}>{t('pr.erneut')}</button>{/if}
        </li>
      {/each}
      {#each wartend as w, i (w.id)}
        <li class="w">
          <span class="zst">{i + 1}.</span>
          <b>{w.name}</b>
          <span class="txt">{t('pr.wartet')}</span>
          <button type="button" class="ab" onclick={() => w.abbrechen()}>{t('rv.stop')}</button>
        </li>
      {/each}
      {#if nebenbei}
        <li class="w nebenbei">
          <span class="zst">{nach.wartet ? '' : '▶'}</span>
          <b>{t('nr.name')}</b>
          <span class="txt" title={t('nr.hilfe')}>{nebenbeiText}</span>
          <button type="button" class="ab" title={t('nr.anhaltenT')} onclick={() => nachrechnenSetzen(false)}>{t('nr.anhalten')}</button>
        </li>
      {/if}
    </ul>
    {/if}
    {#if sichtbar.length || wartend.length}
    <pre bind:this={pre}>{#each sichtbar as p (p.id)}{p.name}
{p.zeilen.map((z) => '  ' + z).join('\n')}{p.laeuft && p.status && p.zeilen[p.zeilen.length - 1] !== p.status ? '\n  ' + p.status : ''}
{/each}</pre>
    {/if}
  </details>
{/if}

<style>
  .wach { display: flex; align-items: center; gap: 8px; padding: 8px 8px 0; font-size: 12.5px; }
  .schwebend {
    max-width: min(720px, calc(100vw - 32px));
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 6px 22px rgba(0, 0, 0, 0.28);
    background: #1e1e1e;
    color: #ddd;
  }
  .schwebend:has(.bahn) {
    min-width: min(320px, calc(100vw - 32px));
  }
  .schwebend[open] {
    width: min(720px, calc(100vw - 32px));
  }
  summary {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 7px 12px;
    font-size: 12.5px;
    background: #2b2b2b;
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  /* Balken in eigener Zeile unter dem Text */
  .bahn {
    position: relative;
    flex: 0 0 100%;
    height: 4px;
    margin: 0 0 4px;
    border-radius: 2px;
    background: #4a4a4a;
  }
  .bahn .voll {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 2px;
    background: #8ab4ff;
    transition: width 0.4s linear;
  }
  .bahn.leise .voll {
    background: #8a8a86;
  }
  .st {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .mitfehler summary {
    background: #7a2323;
  }
  .zu {
    margin-left: auto;
    padding: 0 2px 0 8px;
    opacity: 0.7;
    cursor: pointer;
  }
  .zu:hover {
    opacity: 1;
  }
  .anz {
    flex: none;
    opacity: 0.8;
  }
  .alt {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
    padding: 8px 16px;
    font-size: 12.5px;
    border-bottom: 1px solid #3a3a3a;
    background: #262a33;
  }
  .alt span {
    flex: 1;
    min-width: 200px;
  }
  .alt .ab {
    font-size: 12.5px;
    padding: 2px 10px;
    background: #444;
    color: #eee;
    border: 1px solid #555;
    border-radius: 5px;
    cursor: pointer;
  }
  .alt .ab.gut {
    background: #2d5a8a;
    border-color: #3d6fa5;
  }
  .liste {
    list-style: none;
    margin: 0;
    padding: 8px 16px;
    font-size: 12.5px;
    border-bottom: 1px solid #3a3a3a;
  }
  .liste li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 4px 0;
  }
  .liste li.w b {
    font-weight: 500;
  }
  .liste .ab {
    background: #444;
    color: #eee;
    border: 1px solid #555;
    border-radius: 5px;
    cursor: pointer;
  }
  .liste .ab:hover {
    background: #7a2323;
  }
  .liste .zst {
    width: 16px;
    flex: none;
    text-align: right;
  }
  .liste .txt {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #aaa;
  }
  /* Leon 21.12.: Knöpfe im hellen Modus genauso dunkel wie im dunklen */
  .ab {
    font-size: 11.5px;
    padding: 0 6px;
    flex: none;
    background: #444;
    color: #eee;
    border: 1px solid #555;
    border-radius: 5px;
    cursor: pointer;
    min-height: 0;
  }
  .ab:hover {
    background: #7a2323;
  }
  .ab.gut {
    background: #2d5a8a;
    border-color: #3d6fa5;
  }
  .ab.gut:hover {
    background: #3d6fa5;
  }
  .dreh {
    display: inline-block;
    width: 10px;
    height: 10px;
    border: 2px solid #8ab4ff;
    border-top-color: transparent;
    border-radius: 50%;
    animation: dreh 1s linear infinite;
    flex: none;
  }
  @keyframes dreh {
    to {
      transform: rotate(360deg);
    }
  }
  pre {
    margin: 0;
    padding: 8px 16px;
    font: 12.5px Consolas, monospace;
    white-space: pre-wrap;
    overflow: auto;
    max-height: 260px;
  }
</style>

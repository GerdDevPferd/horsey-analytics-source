<script lang="ts">
  import { starte } from './prozesse.svelte';
  // Partie-Review (Idee aus Ruru): Gewinnchance-Kurve, Genauigkeit je Seite, Ungenauigkeiten/Fehler/Patzer.
  import { onDestroy } from 'svelte';
  import { Engine } from './engine';
  import { mitCloud } from './cloud';
  import type { Knoten } from './analysis';
  import * as R from './review';
  import { bewertungenSichern } from './durchSpeicher.svelte';
  import { t } from './i18n.svelte';
  import ReviewWerte from './ReviewWerte.svelte';
  import FazitFeld from './FazitFeld.svelte';

  interface Props {
    N: (Knoten | null)[];
    akt: number;
    review: R.ReviewDaten | undefined;
    erg: R.ReviewErgebnis;
    onwaehle: (id: number) => void;
    onaendern: (r: R.ReviewDaten | undefined) => void;
    /** Punkte auf der Kurve (Leon 21.12.: letzter Buchzug und eigene Züge mit Bewertung) */
    punkte?: { id: number; label: R.Label }[];
    /** eigene Partie: Die Bewertungen kommen auch an die Partie (für Trainer und Auswertung) */
    partieId?: string;
    /** „Partie durcharbeiten“ starten (nur bei eigenen Partien) */
    ondurch?: () => void;
    /** Satz „Das nehme ich mit“ (nur bei eigenen Partien) */
    onfazit?: (partie: string, text: string) => Promise<void>;
    /** Review aus Werten, die schon da sind; fehlt, solange die Partie nicht ganz bewertet ist */
    fertig?: () => R.ReviewDaten | undefined;
    /** Durchlauf beendet */
    onbewertet?: (partie: string) => void;
  }
  let { N, akt, review, erg, onwaehle, onaendern, punkte = [], partieId, ondurch, onfazit, fertig, onbewertet }: Props = $props();

  let sek = $state(Number(localStorage.getItem('rv-sek') ?? 1) || 1);
  let laeuft = $state(false);
  let fortschritt = $state({ n: 0, von: 0 });
  let abbruch = false;
  let eng: Engine | null = null;
  let nebenbei: Engine | null = null;
  onDestroy(() => {
    abbruch = true;
    eng?.destroy();
    nebenbei?.destroy();
  });

  /** ohne Warten: Kurve, Genauigkeit und Fehler aus den fertigen Werten, danach die besseren Züge an den Fehlerstellen */
  let sucht = $state(false);
  async function sofort() {
    const r = fertig?.();
    if (!r) return starten();
    const setzen = onaendern;
    const linie = N;
    setzen(r);
    const offen = R.ohneBesten(linie, r);
    if (!offen.length) return;
    sucht = true;
    abbruch = false;
    try {
      nebenbei ??= new Engine();
      await nebenbei.whenReady();
      const best = { ...r.best };
      for (const id of offen) {
        const { best: b } = await nebenbei.evalOnce(linie[id]!.f, 300);
        if (abbruch) return;
        if (b) best[id] = b;
      }
      setzen({ ...r, best });
    } catch (e) {
      console.warn('Review:', e); // Stockfish ausgefallen: Meldung unten rechts
    } finally {
      sucht = false;
    }
  }

  async function starten() {
    localStorage.setItem('rv-sek', String(sek));
    laeuft = true;
    abbruch = false;
    fortschritt = { n: 0, von: 0 };
    const pr = starte(t('rv.titel'), () => (abbruch = true));
    eng ??= new Engine();
    try {
      await eng.whenReady();
    } catch (e) {
      pr.fehler(e);
      laeuft = false;
      return;
    }
    const partie = partieId;
    const setzen = onaendern;
    const linie = N;
    let letzte: R.ReviewDaten | undefined;
    await R.bewerten(N, review, sek, mitCloud((...a) => eng!.evalOnce(...a)), () => abbruch, (d, n, von) => {
      fortschritt = { n, von };
      pr.status(`${n}/${von}`);
      letzte = d;
      if (n) setzen(d);
    });
    pr.fertig(abbruch ? t('pr.abgebrochen') : `${fortschritt.n}/${fortschritt.von}`);
    laeuft = false;
    if (letzte) await bewertungenSichern(partie, linie, letzte);
    if (letzte && partie) onbewertet?.(partie);
  }

  const hatDaten = $derived(erg.kurve.some((x) => x !== null));
</script>

<section class="panel review">
  <header>
    <h2>{t('rv.titel')}</h2>
    <select class="small" bind:value={sek} disabled={laeuft} title={t('rv.sekT')}>
      {#each [0.3, 0.5, 1, 2, 5] as s}<option value={s}>{t('rv.sek', { n: String(s).replace('.', t('rv.komma')) })}</option>{/each}
    </select>
    {#if laeuft}
      <span class="muted small">{fortschritt.n}/{fortschritt.von}</span>
      <button type="button" class="small" onclick={() => (abbruch = true)}>{t('rv.stop')}</button>
    {:else if fertig && !hatDaten}
      <button type="button" class="small primary" disabled={sucht} onclick={sofort} title={t('rv.sofortT')}>{t('rv.start')}</button>
    {:else}
      <button type="button" class="small" class:primary={review?.sek !== 0} disabled={erg.ids.length < 2 || sucht} onclick={starten} title={t('rv.startT')}>{review?.sek === 0 ? t('rv.genauer') : hatDaten && !erg.vollstaendig ? t('rv.weiter') : t('rv.start')}</button>
      {#if hatDaten}<button type="button" class="small" title={t('rv.wegT')} onclick={() => { abbruch = true; onaendern(undefined); }}>×</button>{/if}
    {/if}
  </header>
  {#if ondurch}
    <button type="button" class="durch" onclick={ondurch} title={t('dw.startT')}><b>{t('dw.start')}</b><span>{t('dw.startU')}</span></button>
  {/if}
  {#if hatDaten}
    {#if review?.sek === 0 && !laeuft}<p class="muted small">{sucht ? t('rv.sucht') : t('rv.vorab')}</p>{/if}
    <ReviewWerte {N} {akt} {erg} {onwaehle} {punkte} />
    {#if !erg.vollstaendig && !laeuft}<p class="muted small">{t('rv.unvollst')}</p>{/if}
  {:else if !laeuft}
    <p class="muted small">{fertig ? t('rv.leerFertig') : t('rv.leer')}</p>
  {/if}
  {#if partieId && onfazit}
    {#key partieId}<FazitFeld partie={partieId} onsichern={onfazit} zeilen={2} />{/key}
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .durch {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 1px;
    width: 100%;
    margin-top: 8px;
    padding: 8px 8px;
    text-align: left;
    border-color: var(--accent);
  }
  .durch span {
    font-size: 12px;
    color: var(--muted);
    white-space: normal;
  }
  h2 {
    font-size: 15px;
    margin: 0 4px 0 0;
  }
  .small {
    font-size: 12px;
    padding: 1px 8px;
  }
</style>

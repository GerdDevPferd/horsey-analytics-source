<script lang="ts">
  // Letzter Abschnitt von „Partie durcharbeiten“: die ganze Review wie im Analysebrett (Leon 23.12.), dazu die Ergebnisse
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import DwRahmen from './DwRahmen.svelte';
  import ReviewWerte from './ReviewWerte.svelte';
  import FazitFeld from './FazitFeld.svelte';
  import type { Knoten } from './analysis';
  import type { Verlauf } from './durcharbeiten';
  import type { GameEntry } from './games';
  import { eroeffnungsTabelle } from './eroeffnungsTabelle';
  import * as RV from './review';
  import { i18n, t } from './i18n.svelte';

  interface Props {
    g: GameEntry;
    v: Verlauf;
    N: (Knoten | null)[];
    r: RV.ReviewDaten | undefined;
    rechnet: { n: number; von: number; fertig: boolean };
    /** Abschnitt, Ergebnis */
    ergebnisse: [string, string][];
    onfazit: (partie: string, text: string) => Promise<void>;
    onzu: () => void;
    onvonvorn: () => void;
  }
  let { g, v, N, r, rechnet, ergebnisse, onfazit, onzu, onvonvorn }: Props = $props();

  let buch = $state.raw<Record<string, string> | null>(null);
  eroeffnungsTabelle().then((x) => (buch = x)).catch(() => {});
  let ply = $state(0);
  const erg = $derived(RV.auswerten(N, r));
  const labels = $derived(RV.partieLabels(N, erg, buch));
  const akt = $derived(erg.ids[ply] ?? 0);
  const punkte = $derived(RV.kurvenPunkte(erg, labels, g.farbe === 'white'));
  const inListe = $derived(Object.fromEntries([...labels.liste].map(([id, l]) => [erg.ids.indexOf(id) - 1, l])));
  // Pfeile und Plakette wie im Analysebrett: grün der bessere Zug, rot die starke Antwort
  const zeichen = $derived.by((): DrawShape[] => {
    const l = labels.alle.get(akt);
    const pf = RV.erklaeren(N, erg, r, akt, l, i18n.lang === 'en')?.pfeile ?? [];
    return [
      ...pf.map(([o, d, brush]) => ({ orig: o as Key, dest: d as Key, brush })),
      ...(l && ply ? [{ orig: v.uci[ply - 1].slice(2, 4) as Key, customSvg: { html: RV.plakette(l) } }] : []),
    ];
  });
</script>

<div class="abschluss">
  <DwRahmen fen={v.fens[ply]} seite={g.farbe} letzter={v.uci[ply - 1]} shapes={zeichen} san={v.san} {ply} onply={(n) => (ply = n)} labels={inListe}>
    <h2>{t('dw.abschluss')}</h2>
    {#if !erg.vollstaendig && !rechnet.fertig}<p class="muted">{t('dw.rechnetNoch', { n: rechnet.n, m: rechnet.von })}</p>{/if}
    {#if erg.kurve.some((x) => x !== null)}
      <div class="review"><ReviewWerte {N} {akt} {erg} {punkte} onwaehle={(id) => (ply = Math.max(0, erg.ids.indexOf(id)))} /></div>
    {/if}
    {#snippet danach()}
      <table class="erg">
        <tbody>
          {#each ergebnisse as [name, text] (name)}<tr><td>{name}</td><td>{text}</td></tr>{/each}
        </tbody>
      </table>
      <FazitFeld partie={g.id} onsichern={onfazit} />
      <div class="unten">
        <button type="button" class="primary" onclick={onzu}>{t('dw.zurReview')}</button>
        <button type="button" onclick={onvonvorn}>{t('dw.vonVorn')}</button>
      </div>
    {/snippet}
  </DwRahmen>
</div>

<style>
  h2 {
    font-size: 17px;
    margin: 0 0 4px;
  }
  .erg {
    margin-top: 16px;
  }
  .erg td {
    padding: 3px 18px 3px 0;
  }
  .unten {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
</style>

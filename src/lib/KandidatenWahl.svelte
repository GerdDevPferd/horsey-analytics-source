<script lang="ts">
  // „Welcher Zug ist besser?“: zwei oder drei Züge zur Wahl, danach Bewertung und Erklärung (Trainer und Review).
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import * as BL from './blunder';
  import { stellung } from './durcharbeiten';
  import { t, zeigeSan } from './i18n.svelte';
  import { tippt } from './tippen';
  import { istAktiv } from './ansicht.svelte';
  import { bewText } from './bewText';

  interface Props {
    fall: BL.Fall;
    vor: BL.Vorbereitet;
    wahl: BL.Wahl;
    gewaehlt: string | null;
    onwahl: (u: string) => void;
  }
  let { fall, vor, wahl, gewaehlt, onwahl }: Props = $props();
  const ansichtAktiv = istAktiv();
  const fen = $derived(fall.fens[fall.ply]);
  const dein = $derived(fall.uci[fall.ply]);
  const farbe = $derived(fall.partie.farbe);
  const san = (u: string, f = fen) => zeigeSan(makeSan(stellung(f), parseUci(u)!));
  const w = (u: string) => bewText(vor.werte[u], farbe);
  const nr = $derived(Math.floor(fall.ply / 2) + 1 + (fall.ply % 2 ? '…' : '.'));
  const pct = (x: number) => Math.round(x) + ' %';
  const antwort = (u: string, a: string) => {
    const p = stellung(fen);
    p.play(parseUci(u)!);
    return zeigeSan(makeSan(p, parseUci(a)!));
  };
  const saetze = $derived.by(() => {
    const out: string[] = [];
    if (wahl.richtig === dein) out.push(t('bl.warRichtig', { z: san(dein), w: w(dein) }));
    else out.push(t('bl.inPartie', { e: san(dein), we: w(dein), b: san(wahl.richtig), wb: w(wahl.richtig), vor: pct(fall.vor), nach: pct(fall.nach) }));
    if (vor.best && vor.best !== wahl.richtig && vor.best in vor.werte) out.push(t('bl.auch', { z: san(vor.best), w: w(vor.best) }));
    const f = vor.falle;
    if (f) {
      const x = { z: san(f.u), p: pct(f.p * 100), w: w(f.u) };
      out.push(t(f.quelle === 'db' ? 'bl.falleDb' : 'bl.falleMaia', x) + (f.antwort ? ' ' + t('bl.falleAntwort', { a: antwort(f.u, f.antwort) }) : ''));
    }
    return out;
  });
  function taste(e: KeyboardEvent) {
    if (!ansichtAktiv() || gewaehlt || tippt(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = ['a', 'b', 'c'].indexOf(e.key.toLowerCase());
    const u = wahl.optionen[k >= 0 ? k : Number(e.key) - 1];
    if (!u) return;
    e.preventDefault();
    onwahl(u);
  }
</script>

<svelte:window onkeydown={taste} />

<p class="aufgabe">{t(wahl.optionen.length > 2 ? 'bl.besserAufgabe3' : 'bl.besserAufgabe', { z: nr })}</p>
<div class="kand">
  {#each wahl.optionen as k, i (k)}
    <button type="button" class="k{i}" class:richtig={gewaehlt && k === wahl.richtig} class:falsch={gewaehlt === k && k !== wahl.richtig} disabled={!!gewaehlt} onclick={() => onwahl(k)}>
      <span class="bu">{'ABC'[i]}</span> {san(k)}
      {#if gewaehlt}<span class="w">{w(k)}{k === dein ? ' · ' + t('bl.deinZug') : k === vor.best ? ' · Stockfish' : ''}</span>{/if}
    </button>
  {/each}
</div>
{#if gewaehlt}
  <p class="meldung" class:ok={gewaehlt === wahl.richtig} class:nein={gewaehlt !== wahl.richtig}>{t(gewaehlt === wahl.richtig ? 'bl.besserRichtig' : 'bl.besserFalsch', { z: san(wahl.richtig) })}</p>
  {#each saetze as s (s)}<p class="erkl">{s}</p>{/each}
{/if}

<style>
  .aufgabe {
    font-size: 15px;
    font-weight: 600;
    margin: 0 0 8px;
  }
  .kand {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .kand button {
    min-width: 112px;
    padding: 8px 14px;
    font-size: 16px;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    border-width: 2px;
  }
  .kand button:disabled {
    opacity: 1;
    cursor: default;
  }
  .kand .k0 {
    border-color: #003088;
  }
  .kand .k1 {
    border-color: #68217a;
  }
  .kand .k2 {
    border-color: #e68f00;
  }
  .bu,
  .w {
    font-size: 12px;
    color: var(--muted);
  }
  .kand button.richtig {
    background: color-mix(in srgb, #2e7d32 14%, transparent);
  }
  .kand button.falsch {
    background: color-mix(in srgb, #c62828 12%, transparent);
  }
  .meldung {
    font-size: 15px;
    margin: 8px 0 4px;
  }
  .meldung.ok {
    color: #2e7d32;
  }
  .meldung.nein {
    color: #c62828;
  }
  .erkl {
    font-size: 14px;
    line-height: 1.5;
    margin: 4px 0;
  }
</style>

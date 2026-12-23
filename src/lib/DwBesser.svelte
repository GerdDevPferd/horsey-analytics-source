<script lang="ts">
  // Schritt 3: die kleineren Fehler der Partie als „Welcher Zug ist besser?“, dazwischen gute Züge mit einer Falle daneben
  import DwRahmen from './DwRahmen.svelte';
  import KandidatenWahl from './KandidatenWahl.svelte';
  import * as DW from './durcharbeiten';
  import * as BL from './blunder';
  import type { GameEntry } from './games';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { menschlich } from './verlockend';
  import { t, zeigeSan } from './i18n.svelte';
  import { wahlSaetze } from './wahlText';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';

  let { g, v, faelle, gute, ev, onfertig }: { g: GameEntry; v: DW.Verlauf; faelle: BL.Fall[]; gute: BL.Fall[]; ev: BL.Ev; onfertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void } = $props();

  let erledigt = $state.raw<string[]>([]);
  let von = 0;
  let rueck: DW.Rueck[] = [];
  let richtig = 0;
  let fall = $state.raw<BL.Fall | null>(null);
  let vor = $state.raw<BL.Vorbereitet | null>(null);
  let wahl = $state.raw<BL.Wahl | null>(null);
  let gewaehlt = $state<string | null>(null);
  let ply = $state(0);
  // gute Züge können noch dazukommen, solange im Hintergrund gesucht wird; durchgegangen wird in Partiereihenfolge
  const offen = $derived([...faelle, ...gute].filter((f) => !erledigt.includes(f.id)).sort((a, b) => a.ply - b.ply));

  let weg = false;
  $effect(() => () => void (weg = true));
  async function laden() {
    const f = offen[0];
    if (!f) return onfertig({ richtig, von }, rueck);
    wahl = vor = gewaehlt = null;
    fall = f;
    ply = f.ply;
    const x = await BL.vorbereiten(f, ev, menschlich);
    if (weg) return;
    const w = BL.wahl(f, x);
    if (!w) {
      // Der Partiezug ist bei längerem Rechnen doch gut, und es gibt keine Falle
      await BL.weglegen(await BL.staendeLaden(), 'besser', f.id);
      erledigt = [...erledigt, f.id];
      return laden();
    }
    vor = x;
    wahl = w;
  }
  laden();

  async function waehlen(u: string) {
    if (gewaehlt || !wahl || !fall) return;
    gewaehlt = u;
    erledigt = [...erledigt, fall.id];
    const ok = u === wahl.richtig;
    von++;
    if (ok) richtig++;
    const san = (x: string) => zeigeSan(makeSan(DW.stellung(v.fens[fall!.ply]), parseUci(x)!));
    rueck.push({
      name: Math.floor(fall.ply / 2) + 1 + (fall.ply % 2 ? '…' : '.') + ' ' + san(v.uci[fall.ply]),
      ok,
      texte: [t(ok ? 'bl.besserRichtig' : 'bl.besserFalsch', { z: san(wahl.richtig) }), ...(ok ? [] : [t('bl.gewaehlt', { z: san(u) })]), ...wahlSaetze(fall, vor!, wahl)],
      ply: fall.ply,
      pfeile: wahl.optionen.map((x) => [x, x === wahl!.richtig ? 'green' : 'red']),
    });
    await BL.ergebnisMerken(await BL.staendeLaden(), 'besser', fall.id, ok);
    lernstandGeaendert();
  }
  const pfeile = $derived(wahl && ply === fall?.ply ? BL.wahlPfeile(wahl, !!gewaehlt) : []);
</script>

<!-- Ob der Zug der Partie gut war, soll man nicht vorher sehen: kein Zeichen in der Zugliste, sie kommt erst danach -->
<DwRahmen fen={v.fens[ply]} seite={g.farbe} letzter={v.uci[ply - 1]} shapes={pfeile} san={v.san} {ply} onply={gewaehlt ? (n) => (ply = n) : undefined}>
  {#if !vor || !wahl || !fall}
    <p class="muted">{t('bl.rechnet')}</p>
  {:else}
    <KandidatenWahl {fall} {vor} {wahl} {gewaehlt} onwahl={waehlen} />
    {#if gewaehlt}
      <div class="knoepfe"><button type="button" class="primary" onclick={laden}>{offen.length ? t('bl.weiter') : t('dw.weiter')}</button></div>
    {/if}
  {/if}
</DwRahmen>

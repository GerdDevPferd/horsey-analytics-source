<script lang="ts">
  // Schritt 1: raten, wer das Repertoire wo verlassen hat, dann den Repertoirezug spielen (Idee von Leon, 23.12.).
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import { parseSan } from 'chessops/san';
  import { normalizeMove } from 'chessops/chess';
  import { makeUci } from 'chessops/util';
  import DwRahmen from './DwRahmen.svelte';
  import * as DW from './durcharbeiten';
  import type { GameEntry } from './games';
  import * as TR from './trainer';
  import { selectedReps } from './gamesRun.svelte';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { t, zeigeSan } from './i18n.svelte';

  let { g, v, onfertig }: { g: GameEntry; v: DW.Verlauf; onfertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void } = $props();
  // Die Prüfung gegen das Repertoire kann währenddessen neu laufen; die Aufgabe bleibt, wie sie begonnen hat
  // svelte-ignore state_referenced_locally
  const c = g.check!;
  // svelte-ignore state_referenced_locally
  const stelle = v.fens[c.halbzuege];
  const erwartet = (c.erwartet ?? []).flatMap((s) => {
    const p = DW.stellung(stelle);
    const m = parseSan(p, s);
    return m ? [makeUci(normalizeMove(p, m))] : [];
  });

  let ply = $state(0);
  let phase = $state<'raten' | 'spielen' | 'fertig'>('raten');
  let geraten = $state(false);
  let gespielt = $state<string | null>(null);
  let zugOk = $state<boolean | null>(null);

  const eigener = $derived(ply > 0 && (ply % 2 === 1) === (g.farbe === 'white'));
  const nr = (i: number) => Math.floor(i / 2) + 1 + (i % 2 ? '…' : '.');
  const zug = (i: number) => nr(i) + ' ' + zeigeSan(v.san[i] ?? '');
  const erwText = $derived((c.erwartet ?? []).map((s) => zeigeSan(s)).join(', '));

  function raten(p: number | null) {
    geraten = DW.abweichungRichtig(c, p);
    phase = c.status === 'abweichung' && erwartet.length ? 'spielen' : 'fertig';
    ply = c.halbzuege + (c.status === 'neuerung' ? 1 : 0);
  }
  async function spielen(u: string) {
    if (phase !== 'spielen') return;
    zugOk = erwartet.includes(u);
    gespielt = u;
    phase = 'fertig';
    // zählt als Antwort auf die Karte dieser Stellung im Eröffnungstrainer
    const karte = TR.buildCards(selectedReps().map((r) => ({ name: r.name, color: r.color, games: r.games }))).get(`${g.farbe}|${c.epd}`);
    if (!karte) return;
    const d = await TR.loadData();
    if (TR.answer(d, karte, u)) TR.rate(d, karte, 3);
    await TR.saveData(d);
    lernstandGeaendert();
  }
  const fen = $derived(phase === 'fertig' && gespielt && ply === c.halbzuege ? DW.nachZug(stelle, gespielt) : v.fens[ply]);
  const letzter = $derived(phase === 'fertig' && gespielt && ply === c.halbzuege ? gespielt : v.uci[ply - 1]);
  const pfeile = $derived.by((): DrawShape[] =>
    phase === 'fertig' && c.status !== 'ende' && ply === c.halbzuege && !gespielt
      ? erwartet.map((u) => ({ orig: u.slice(0, 2) as never, dest: u.slice(2, 4) as never, brush: 'green' }))
      : [],
  );
  const ergebnis = (): DW.Ergebnis => (c.status === 'abweichung' && erwartet.length ? { richtig: +geraten + +!!zugOk, von: 2 } : { richtig: +geraten, von: 1 });
  // eine Quelle für Auflösung und Rückschau
  const aufloesung = $derived(
    t(geraten ? 'dw.richtig' : 'dw.falsch') +
      ' ' +
      (c.status === 'abweichung' ? t('dw.abWarIch', { z: zug(c.halbzuege) }) : c.status === 'neuerung' ? t('dw.abWarGegner', { z: zug(c.halbzuege), e: erwText }) : t('dw.abWarNiemand', { n: Math.ceil(c.halbzuege / 2) })),
  );
  const zugText = $derived(zugOk === null ? '' : t(zugOk ? 'dw.abZugOk' : 'dw.abZugNein', { e: erwText }));
  const rueck = (): DW.Rueck[] => [
    {
      name: c.status === 'ende' ? t('dw.s.abweichung') : zug(c.halbzuege),
      ok: geraten && zugOk !== false,
      texte: [aufloesung, ...(zugText ? [zugText] : [])],
      ply: c.halbzuege,
      pfeile: c.status === 'ende' ? [] : [...(gespielt && !zugOk ? ([[gespielt, 'blue']] as DW.Rueck['pfeile']) : []), ...erwartet.map((u): [string, 'green'] => [u, 'green'])],
    },
  ];
</script>

<DwRahmen {fen} seite={g.farbe} {letzter} shapes={pfeile} onzug={phase === 'spielen' ? spielen : undefined} san={v.san} {ply} onply={phase === 'spielen' ? undefined : (n) => (ply = n)} marken={phase === 'raten' || c.status === 'ende' ? {} : { [c.halbzuege]: ' ✗' }}>
  {#if phase === 'raten'}
    <p class="aufgabe">{t('dw.abAufgabe')}</p>
    <p class="erkl muted">{t('dw.abHinweis')}</p>
    <div class="knoepfe">
      <button type="button" class="primary" disabled={ply === 0} onclick={() => raten(ply - 1)}>{ply === 0 ? t('dw.abWaehle') : t(eigener ? 'dw.abIch' : 'dw.abGegner', { z: zug(ply - 1) })}</button>
      <button type="button" onclick={() => raten(null)}>{t('dw.abNiemand')}</button>
    </div>
  {:else}
    <p class="meldung" class:ok={geraten} class:nein={!geraten}>
      {aufloesung}
    </p>
    {#if phase === 'spielen'}
      <p class="aufgabe">{t('dw.abSpielen')}</p>
    {:else}
      {#if zugOk !== null}<p class="meldung" class:ok={zugOk} class:nein={!zugOk}>{zugText}</p>{/if}
      <div class="knoepfe"><button type="button" class="primary" onclick={() => onfertig(ergebnis(), rueck())}>{t('dw.weiter')}</button></div>
    {/if}
  {/if}
</DwRahmen>

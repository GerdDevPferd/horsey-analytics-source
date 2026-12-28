<script module lang="ts">
  import type { Frage } from '../lib/endspielVorrat';

  interface Antwort {
    f: Frage;
    ok: boolean;
    zuSpaet: boolean;
    ms: number;
  }
  /** Die Runde bleibt, wenn man zwischendurch eine Stellung ausspielt oder eine Lektion liest. */
  const runde = $state<{ frage: Frage | null; antwort: Antwort | null; fertig: Antwort[] }>({ frage: null, antwort: null, fertig: [] });
</script>

<script lang="ts">
  // Trainer › Endspiele › Gewonnen oder remis? (Leon 28.12.): Stellung sehen, in wenigen Sekunden entscheiden, danach den
  // Weg ansehen oder selbst ausspielen. Fragen aus lib/endspielVorrat.ts: fast gleiche Paare, eins gewonnen, eins remis.
  import { onDestroy, untrack, type Snippet } from 'svelte';
  import { Chess } from 'chessops/chess';
  import { makeFen, parseFen } from 'chessops/fen';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { beiWechsel, istAktiv } from '../lib/ansicht.svelte';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import * as TB from '../lib/tasten.svelte';
  import * as ES from '../lib/endgames';
  import * as S from '../lib/endspielSchule';
  import * as VR from '../lib/endspielVorrat';
  import { get, set } from '../lib/db';

  let { vorne, zurLektion }: { vorne?: Snippet; zurLektion: (a: { lektion: string; u?: S.Uebung; seite?: 'w' | 'b' }) => void } = $props();

  const ansichtAktiv = istAktiv();
  const RUNDE = 10;
  const ZEITEN = [5, 10, 20, 0];
  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('eq-' + k);
      localStorage.setItem('eq-' + k, v);
    } catch { /* ohne Speicher gilt es nur jetzt */ }
    return null;
  };
  let sek = $state(ZEITEN.includes(Number(LS('sek') ?? 10)) ? Number(LS('sek') ?? 10) : 10);
  /** '' = alle, sonst Kapitel oder Lektion */
  let thema = $state(LS('thema') ?? '');
  $effect(() => {
    LS('sek', String(sek));
    LS('thema', thema);
  });

  const tx = (x?: { de: string; en: string }) => (x ? x[i18n.lang === 'en' ? 'en' : 'de'] : '');
  let paare = $state.raw<VR.Paare | null>(null);
  let daten = $state.raw<VR.BlitzDaten>({});
  let fehler = $state(false);
  Promise.all([VR.ladePaare(), get<VR.BlitzDaten>('es-blitz')]).then(([p, d]) => {
    daten = d ?? {};
    paare = p;
  }, () => (fehler = true));
  // der Abgleich kann inzwischen Neues gebracht haben
  beiWechsel(async () => (daten = (await get<VR.BlitzDaten>('es-blitz')) ?? {}));

  const kapitel = $derived(S.KAPITEL.map((k) => ({ k, l: k.lektionen.filter((l) => paare?.[l.id]?.length) })).filter((x) => x.l.length));
  const lektionen = $derived(new Map(kapitel.flatMap(({ l }) => l.map((x) => [x.id, x] as const))));
  const auswahl = $derived(kapitel.find((x) => x.k.id === thema)?.l.map((l) => l.id) ?? (lektionen.has(thema) ? [thema] : []));
  const themaWert = $derived(auswahl.length ? thema : '');

  // ---------------- Frage und Uhr
  const frage = $derived(runde.frage);
  const antwort = $derived(runde.antwort);
  const rundeVorbei = $derived(!!antwort && runde.fertig.length >= RUNDE);
  let zeigErgebnis = $state(false);
  let vergangen = $state(0);
  $effect(() => {
    if (!frage || antwort) return;
    vergangen = 0;
    let letzt = performance.now();
    const h = setInterval(() => {
      const j = performance.now();
      // in einem anderen Reiter steht die Uhr
      if (ansichtAktiv() && !document.hidden) vergangen += j - letzt;
      letzt = j;
      if (untrack(() => sek) && vergangen >= untrack(() => sek) * 1000) antworten(null);
    }, 50);
    return () => clearInterval(h);
  });

  function naechste() {
    if (!paare) return;
    if (rundeVorbei) {
      zeigErgebnis = true;
      runde.frage = null;
      return;
    }
    const f = VR.neueFrage(paare, daten, auswahl, frage?.lektion);
    runde.antwort = null;
    runde.frage = f;
  }
  function beginnen() {
    zeigErgebnis = false;
    runde.frage = null;
    runde.antwort = null;
    runde.fertig = [];
    naechste();
  }
  function abbrechen() {
    runde.frage = null;
    runde.antwort = null;
    zeigErgebnis = runde.fertig.length > 0;
  }
  /** null = Zeit abgelaufen */
  function antworten(gewonnen: boolean | null) {
    if (!frage || antwort) return;
    const f = frage;
    const a = { f, ok: gewonnen === f.gewonnen, zuSpaet: gewonnen === null, ms: vergangen };
    runde.antwort = a;
    runde.fertig = [...runde.fertig, a];
    daten = VR.eintragen(daten, f.lektion, a.ok, a.ms);
    void set('es-blitz', daten);
  }

  // ---------------- der Weg: Zug für Zug aus der Tablebase, erst beim Weiterklicken geholt
  let linie = $state.raw<string[]>([]);
  let stelle = $state(0);
  let gute = $state.raw<string[]>([]);
  let holt = $state(false);
  let ohneNetz = $state(false);
  let wegFen = '';
  $effect(() => {
    const f = antwort?.f.fen ?? '';
    if (f === wegFen) return;
    wegFen = f;
    linie = [];
    stelle = 0;
    gute = [];
    ohneNetz = false;
    if (f) untrack(() => void zuegeHolen());
  });
  const fromFen = (f: string) => Chess.fromSetup(parseFen(f).unwrap()).unwrap();
  const pos = $derived.by(() => {
    if (!frage) return null;
    const p = fromFen(frage.fen);
    for (const u of linie.slice(0, stelle)) p.play(parseUci(u)!);
    return p;
  });
  const zuEnde = $derived(!!pos && (pos.isEnd() || (stelle > 0 && linie[stelle - 1].length === 5)));
  /** Züge, die das Ergebnis halten; die Stellung ist die gezeigte */
  async function zuegeHolen(): Promise<string[] | null> {
    if (!pos || pos.isEnd()) return null;
    const fen = makeFen(pos.toSetup());
    holt = true;
    const z = await ES.tbZuege(fen);
    holt = false;
    if (!pos || makeFen(pos.toSetup()) !== fen) return null;
    ohneNetz = !z;
    gute = z ?? [];
    return z;
  }
  async function vor() {
    if (!antwort || holt || zuEnde) return;
    if (stelle < linie.length) stelle++;
    else {
      const z = gute.length ? gute : await zuegeHolen();
      if (!z?.length) return;
      linie = [...linie, z[0]];
      stelle++;
    }
    gute = [];
    await zuegeHolen();
  }
  async function zurueck() {
    if (!antwort || !stelle || holt) return;
    stelle--;
    gute = [];
    await zuegeHolen();
  }
  const shapes = $derived.by((): DrawShape[] => (antwort ? gute.slice(0, 4).map((u, i) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: i ? 'paleGreen' : 'green' })) : []));
  const lastMove = $derived.by((): [string, string] | undefined => {
    const u = linie[stelle - 1];
    return u ? [u.slice(0, 2), u.slice(2, 4)] : undefined;
  });
  const sans = $derived.by(() => {
    if (!frage) return [];
    const p = fromFen(frage.fen);
    let nr = 1;
    return linie.map((u, i) => {
      const weiss = p.turn === 'white';
      const m = parseUci(u)!;
      const txt = (weiss ? `${nr}. ` : i ? '' : `${nr}… `) + zeigeSan(makeSan(p, m));
      p.play(m);
      if (!weiss) nr++;
      return txt;
    });
  });

  function ausspielen() {
    if (!frage) return;
    const [stark, schwach] = frage.stark === 'white' ? (['w', 'b'] as const) : (['b', 'w'] as const);
    zurLektion({ lektion: frage.lektion, u: { fen: frage.fen, ziel: frage.gewonnen ? 'gewinn' : 'remis' }, seite: frage.gewonnen ? stark : schwach });
  }

  let dreh = $state(false);
  const orientation = $derived<'white' | 'black'>(((frage?.stark ?? 'white') === 'black') !== dreh ? 'black' : 'white');
  onDestroy(() => {
    // eine offene Frage gilt nach dem Verlassen nicht als falsch, sie kommt nur nicht wieder
    if (runde.frage && !runde.antwort) runde.frage = null;
  });

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv() || e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    const a = TB.welche(e, ['weiter', 'drehen', 'vor', 'zurueck']);
    const enter = e.key === 'Enter' || a === 'weiter';
    if ((e.target as HTMLElement)?.closest?.('button,a') && enter) return; // der Knopf selbst
    const z = e.key.toLowerCase();
    if (frage && !antwort && (z === 'g' || z === 'w' || z === '1')) antworten(true);
    else if (frage && !antwort && (z === 'r' || z === 'd' || z === '2')) antworten(false);
    else if (antwort && frage && a === 'vor') void vor();
    else if (antwort && frage && a === 'zurueck') void zurueck();
    else if (enter && !frage) beginnen();
    else if (enter && antwort) naechste();
    else if (a === 'drehen') dreh = !dreh;
    else return;
    e.preventDefault();
  }

  // ---------------- Anzeige
  const farbe = (c: 'white' | 'black') => t(c === 'white' ? 'ed.white' : 'ed.black');
  const zahl = (ms: number) => (ms / 1000).toLocaleString(i18n.lang === 'en' ? 'en-US' : 'de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const gesamt = $derived(Object.entries(daten).filter(([l]) => lektionen.has(l)).reduce((a, [, b]) => ({ n: a.n + b.n, richtig: a.richtig + b.richtig, zeit: a.zeit + b.zeit }), { n: 0, richtig: 0, zeit: 0 }));
  const nRichtig = $derived(runde.fertig.filter((a) => a.ok).length);
  /** Themen mit Bilanz, die schwächsten zuerst */
  const themen = $derived([...lektionen.values()].filter((l) => daten[l.id]?.n).sort((a, b) => VR.gewicht(daten[b.id]) - VR.gewicht(daten[a.id])));
  const falsch = $derived([...new Set(runde.fertig.filter((a) => !a.ok).map((a) => a.f.lektion))]);
</script>

<svelte:window onkeydown={onKey} />

{#snippet auswahlZeile()}
  <div class="wahl">
    <label>{t('eq.thema')}
      <select value={themaWert} onchange={(e) => (thema = e.currentTarget.value)}>
        <option value="">{t('eq.alle')}</option>
        {#each kapitel as { k, l } (k.id)}
          <optgroup label={tx(k.titel)}>
            <option value={k.id}>{t('eq.ganz', { k: tx(k.titel) })}</option>
            {#each l as x (x.id)}<option value={x.id}>{tx(x.titel)}</option>{/each}
          </optgroup>
        {/each}
      </select>
    </label>
    <span class="zeit" title={t('eq.zeitT')}>{t('eq.zeit')}
      <span class="seg-ik" role="group" aria-label={t('eq.zeit')}>
        {#each ZEITEN as z (z)}<button type="button" class:an={sek === z} aria-pressed={sek === z} onclick={() => (sek = z)}>{z ? z + ' s' : t('vv.ohneUhr')}</button>{/each}
      </span>
    </span>
  </div>
{/snippet}

<div class="tr">
  <div class="brett">
    {#if pos}
      <Board {pos} {orientation} {lastMove} {shapes} interactive={false} toene={!!linie.length} />
    {:else}
      <div class="leer-brett"></div>
    {/if}
  </div>
  <div class="tr-r">
    <div class="kopf">{@render vorne?.()}</div>
    {#if fehler}
      <p class="nein">{t('eq.fehler')}</p>
    {:else if frage}
      <div class="kasten">
        <p class="klein">{t('eq.nr', { n: runde.fertig.length + (antwort ? 0 : 1), m: RUNDE })}{#if runde.fertig.length}{" · "}{t('eq.richtigN', { n: nRichtig })}{/if}</p>
        {#if !antwort}
          <p class="aufgabe">{t('eq.frage', { d: farbe(frage.fen.split(' ')[1] === 'w' ? 'white' : 'black'), f: farbe(frage.stark) })}</p>
          <div class="balken" class:aus={!sek} role="timer" aria-label={t('eq.zeit')}><i style:width={sek ? Math.max(0, 100 - vergangen / sek / 10) + '%' : '0'}></i></div>
          <div class="antworten">
            <button type="button" class="primary" title={t('eq.tasteG')} onclick={() => antworten(true)}>{t('eq.gewonnen')}</button>
            <button type="button" class="primary" title={t('eq.tasteR')} onclick={() => antworten(false)}>{t('eq.remis')}</button>
          </div>
          <p><button type="button" class="link" onclick={abbrechen}>{t('eq.beenden')}</button></p>
        {:else}
          <p class="aufgabe" role="status"><span class={antwort.ok ? 'ok' : 'nein'}>{t(antwort.ok ? 'eq.ok' : antwort.zuSpaet ? 'eq.spaet' : 'eq.falsch')}</span> {t(frage.gewonnen ? 'eq.istGewonnen' : 'eq.istRemis', { f: farbe(frage.stark) })}</p>
          <p class="merk"><b>{tx(lektionen.get(frage.lektion)?.titel)}.</b> {tx(VR.MERKSATZ[frage.lektion])}</p>
          <div class="weg">
            <button type="button" class="ikon" title={t('eq.zurT')} aria-label={t('eq.zurT')} disabled={!stelle} onclick={zurueck}><Icon name="prev" /></button>
            <button type="button" class="ikon" title={t('eq.vorT')} aria-label={t('eq.vorT')} disabled={zuEnde || ohneNetz} onclick={vor}><Icon name="next" /></button>
            <span class="klein">{#if ohneNetz}{t('eq.ohneNetz')}{:else if !linie.length}{t(frage.gewonnen ? 'eq.wegG' : 'eq.wegR')}{:else}{#each sans as s, i (i)}<span class:letzt={i === stelle - 1}>{s}</span>{' '}{/each}{/if}</span>
          </div>
          <div class="knoepfe">
            <button type="button" class="primary" onclick={naechste}>{t(rundeVorbei ? 'eq.ergebnis' : 'eq.weiter')}</button>
            <button type="button" title={t('eq.ausspielenT')} onclick={ausspielen}>{t('eq.ausspielen')}</button>
            <button type="button" onclick={() => frage && zurLektion({ lektion: frage.lektion })}>{t('eq.lektion')}</button>
          </div>
        {/if}
      </div>
    {:else if zeigErgebnis && runde.fertig.length}
      <div class="leit"><b>{nRichtig}</b><span>{t('eq.vonRichtig', { n: runde.fertig.length })}</span></div>
      <div class="punkte" aria-hidden="true">{#each runde.fertig as a, i (i)}<i class:gut={a.ok}></i>{/each}</div>
      {#if falsch.length}
        <p class="klein">{t('eq.nachlesen')}</p>
        <ul>{#each falsch as l (l)}<li><button type="button" class="link" onclick={() => zurLektion({ lektion: l })}>{tx(lektionen.get(l)?.titel)}</button></li>{/each}</ul>
      {/if}
      <div class="knoepfe"><button type="button" class="primary" onclick={beginnen}>{t('eq.neueRunde')}</button></div>
      {@render auswahlZeile()}
    {:else}
      {#if gesamt.n}
        <div class="leit"><b>{Math.round((100 * gesamt.richtig) / gesamt.n)} %</b><span>{t('eq.richtig')}</span></div>
        <div class="neben"><span><b>{gesamt.n}</b> {t('eq.fragen')}</span>{#if gesamt.richtig}<span><b>{zahl(gesamt.zeit / gesamt.richtig)} s</b> {t('eq.schnitt')}</span>{/if}</div>
      {/if}
      <p>{t('eq.intro', { m: RUNDE })}</p>
      <div class="knoepfe"><button type="button" class="primary" disabled={!paare} onclick={beginnen}>{t('eq.start')}</button></div>
      {@render auswahlZeile()}
      {#if themen.length}
        <div class="liste">
          <table>
            <thead><tr><th>{t('eq.thema')}</th><th>{t('eq.richtig')}</th></tr></thead>
            <tbody>
              {#each themen as l (l.id)}
                {@const b = daten[l.id]}
                <tr><td><button type="button" class="link" onclick={() => zurLektion({ lektion: l.id })}>{tx(l.titel)}</button></td><td>{b.richtig}/{b.n}</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .tr { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto minmax(320px, 560px); gap: 8px 32px; justify-content: start; align-items: start; }
  .brett { width: var(--fit); min-width: 280px; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .tr-r { min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .kopf { min-height: 32px; font-size: 13px; padding-bottom: 8px; border-bottom: 1px solid var(--line); min-width: 0; }
  p, ul { margin: 0; }
  ul { padding-left: 16px; font-size: 14px; }
  .kasten { display: flex; flex-direction: column; gap: 8px; }
  .klein { font-size: 13px; color: var(--muted); }
  .aufgabe { font-size: 18px; line-height: 1.35; font-weight: 600; }
  .merk { font-size: 14px; line-height: 1.5; }
  .balken { height: 6px; border-radius: 3px; background: var(--line); overflow: hidden; }
  .balken.aus { visibility: hidden; }
  .balken i { display: block; height: 100%; background: var(--accent); }
  .antworten { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; max-width: 420px; }
  .antworten button { padding: 12px 8px; font-size: 16px; justify-content: center; }
  .weg { display: flex; gap: 8px; align-items: center; }
  .weg .letzt { color: var(--text); font-weight: 700; }
  .ikon { flex: none; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 8px 0; }
  .wahl { display: flex; gap: 8px 16px; flex-wrap: wrap; align-items: center; font-size: 14px; }
  .wahl label { display: flex; gap: 8px; align-items: center; min-width: 0; }
  .wahl select { min-width: 0; max-width: 240px; }
  .zeit { display: flex; gap: 8px; align-items: center; }
  .zeit button { width: auto; padding: 4px 8px; font-size: 13px; }
  .link { border: none; background: none; padding: 0; font: inherit; color: var(--accent); cursor: pointer; text-align: left; }
  .link:hover { text-decoration: underline; }
  .ok { color: #2e7d32; }
  .nein { color: #c62828; }
  .punkte { display: flex; gap: 4px; }
  .punkte i { width: 16px; height: 6px; border-radius: 3px; background: #c62828; }
  .punkte i.gut { background: #2e7d32; }
  .liste { margin-top: 8px; max-height: calc(var(--vh) - 420px); min-height: 160px; overflow: auto; }
  table { border-collapse: collapse; width: 100%; max-width: 420px; font-size: 13px; }
  td, th { padding: 4px; border-bottom: 1px solid var(--line); text-align: left; }
  td:last-child, th:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  @media (max-width: 1000px) { .tr { grid-template-columns: 1fr; } .brett { width: min(var(--brett), 92vw); } }
  @media (max-width: 700px) { .brett { width: var(--brett-fit); min-width: 0; } .liste { max-height: none; } .antworten { max-width: none; } }
</style>

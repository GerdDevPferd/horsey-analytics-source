<script lang="ts">
  // Schritt 4: die Taktiken der Partie lösen, auch die deines Gegners. Zählt wie im Taktik-Tab.
  import { onDestroy } from 'svelte';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import DwRahmen from './DwRahmen.svelte';
  import * as DW from './durcharbeiten';
  import * as TK from './tactics';
  import { taktikPruefer } from './taktikPruefer';
  import * as TR from './trainer';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { t, zeigeSan } from './i18n.svelte';

  let { aufgaben, onfertig }: { aufgaben: TK.Aufgabe[]; onfertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void } = $props();

  let i = $state(0);
  let richtig = $state(0);
  let rueck: DW.Rueck[] = [];
  /** gespielte Züge der Lösung; −1 = Stellung vor dem letzten Zug des Gegners */
  let schritt = $state(-1);
  let fertig = $state(false);
  let fehler = $state(false);
  let meldung = $state('');
  let ok = $state<boolean | null>(null);
  let prueft = $state(false);
  /** im Lauf gekürzte Lösungen */
  let kuerzer = $state.raw<Record<string, TK.Aufgabe>>({});
  /** anderer Zug, der genauso gewinnt wie der Zug der Lösung */
  let auch = $state('');
  /** Mattzug, der nicht der Zug der Lösung ist */
  let anders = $state<string | null>(null);
  let endstand = $state.raw<{ fen: string; zug: string } | null>(null);
  /** falscher Zug, kurz gezeigt, dann springt die Figur zurück */
  let daneben = $state<string | null>(null);
  const a = $derived(kuerzer[aufgaben[i].id] ?? aufgaben[i]);
  const pruefer = taktikPruefer();

  const uhren = new Set<ReturnType<typeof setTimeout>>();
  const spaeter = (ms: number, f: () => void) => {
    const u = setTimeout(() => (uhren.delete(u), f()), ms);
    uhren.add(u);
  };
  let weg = false;
  onDestroy(() => {
    weg = true;
    uhren.forEach(clearTimeout);
    pruefer.ende();
  });

  const fens = $derived.by(() => {
    const out = [a.fen];
    for (const u of a.loesung) out.push(DW.nachZug(out.at(-1)!, u));
    return out;
  });
  const extra = $derived(daneben ?? anders);
  const fen = $derived(endstand ? endstand.fen : schritt < 0 ? a.fen0 : extra ? DW.nachZug(fens[schritt], extra) : fens[schritt]);
  const letzter = $derived(endstand ? endstand.zug : schritt < 0 ? undefined : (extra ?? (schritt ? a.loesung[schritt - 1] : a.letzter)));
  const dran = $derived(!fertig && !prueft && !daneben && schritt >= 0 && schritt % 2 === 0);
  const zuege = $derived((a.loesung.length + 1) >> 1);
  const loesung = $derived(TK.sans(a).map((x) => zeigeSan(x)).join(' '));
  const partiezug = $derived(Math.floor(a.halbzug / 2) + 1 + (a.halbzug % 2 ? '…' : '.') + ' ' + zeigeSan(TK.info(a, '').gespielt));

  /** Lösung alter Aufgaben im Hintergrund auf ein zu frühes Ende geprüft */
  let ergaenzt: Promise<void> = Promise.resolve();
  function beginnen() {
    schritt = -1;
    fertig = fehler = false;
    ok = anders = daneben = endstand = null;
    meldung = auch = '';
    const vorher = a;
    ergaenzt = pruefer.ergaenzen(vorher).then((neu) => {
      if (neu !== vorher && !weg) kuerzer = { ...kuerzer, [neu.id]: neu };
    });
    spaeter(600, () => (schritt = 0));
  }
  beginnen();

  async function merken(gut: boolean) {
    const key = 'taktik|' + a.id;
    const d = await TR.loadData();
    if (gut) {
      TR.tkRichtig(d, key);
      TR.rateKey(d, key, 3);
    } else TR.tkFalsch(d, key);
    await TR.saveData(d);
    lernstandGeaendert();
  }
  function falsch() {
    if (!fehler) merken(false);
    fehler = true;
  }
  async function spielen(u: string) {
    if (!dran) return;
    const p = DW.stellung(fens[schritt]);
    p.play(parseUci(u)!);
    const matt = p.isCheckmate();
    if (u !== a.loesung[schritt] && !matt) {
      const vor = fens[schritt];
      const san = zeigeSan(makeSan(DW.stellung(vor), parseUci(u)!));
      prueft = true;
      daneben = u;
      ok = null;
      meldung = t('tk.prueft');
      const urteil = await pruefer.pruefen(a, vor, a.loesung[schritt], u);
      if (weg) return;
      prueft = false;
      if (urteil === 'gleich') {
        // Brett bleibt nach dem gespielten Zug stehen
        endstand = { fen: DW.nachZug(vor, u), zug: u };
        daneben = null;
        auch = san;
        const kurz = await TK.kuerzenUndSpeichern(a, schritt);
        if (kurz !== a) {
          kuerzer = { ...kuerzer, [a.id]: kurz };
          lernstandGeaendert();
        }
        return ende();
      }
      if (urteil === 'gewinnt') {
        daneben = null;
        ok = true;
        meldung = t('tk.auchMatt', { z: san });
        return;
      }
      falsch();
      ok = false;
      meldung = t('tk.falsch');
      spaeter(500, () => (daneben = null));
      return;
    }
    if (u !== a.loesung[schritt]) anders = u;
    else schritt++;
    if (!matt && schritt >= a.loesung.length && TK.endeOffen(a)) {
      prueft = true;
      await ergaenzt;
      if (weg) return;
      prueft = false;
    }
    if (matt || schritt >= a.loesung.length) return ende();
    ok = true;
    meldung = t('tk.weiter');
    spaeter(450, () => schritt++);
  }
  function ende() {
    fertig = true;
    ok = !fehler;
    meldung = fehler ? '' : t('tk.geloest');
    if (fehler) return;
    richtig++;
    merken(true);
  }
  function zeigen() {
    falsch();
    fertig = true;
    ok = false;
    meldung = '';
    const vor = () => {
      if (schritt >= a.loesung.length) return;
      schritt++;
      spaeter(600, vor);
    };
    vor();
  }
  const ausgang = $derived(t(a.art === 'gefunden' || a.gegner_fand ? 'dw.tkGefunden' : 'dw.tkVerpasst', { z: partiezug }));
  function weiter() {
    rueck.push({
      name: t('dw.tkName', { i: i + 1 }),
      ok: !fehler,
      texte: [t('tk.loes') + loesung, (a.art === 'gegner' ? t('dw.tkGegnerSatz') + ' ' : '') + ausgang],
      ply: 0,
      pfeile: [[a.loesung[0], 'green']],
      linie: { fen: a.fen, zuege: [...a.loesung], letzter: a.letzter, ab: a.halbzug, seite: a.farbe },
    });
    uhren.forEach(clearTimeout);
    uhren.clear();
    if (i + 1 >= aufgaben.length) return onfertig({ richtig, von: aufgaben.length }, rueck);
    i++;
    beginnen();
  }
</script>

<DwRahmen {fen} seite={a.farbe} {letzter} onzug={dran ? spielen : undefined}>
  <p class="aufgabe">{t('tk.finde')}{t(a.farbe === 'white' ? 'ed.white' : 'ed.black')}</p>
  <p class="erkl muted">
    {#if aufgaben.length > 1}{t('dw.tkNr', { i: i + 1, n: aufgaben.length })} · {/if}{zuege}{t(zuege === 1 ? 'tk.zug' : 'tk.zuege')}{#if a.art === 'gegner'}{' · '}{t('dw.tkGegner')}{/if}
  </p>
  {#if meldung}<p class="meldung" class:ok={ok === true} class:nein={ok === false}>{meldung}</p>{/if}
  {#if fertig}
    <p class="meldung">{t('tk.loes')}<b>{loesung}</b></p>
    {#if auch}<p class="erkl">{t('tk.auch', { z: auch })}</p>{/if}
    <p class="erkl">{ausgang}</p>
    <div class="knoepfe"><button type="button" class="primary" onclick={weiter}>{t(i + 1 < aufgaben.length ? 'dw.tkNaechste' : 'dw.weiter')}</button></div>
  {:else}
    <div class="knoepfe"><button type="button" disabled={!dran} onclick={zeigen}>{t('tr.loesZeigen')}</button></div>
  {/if}
</DwRahmen>

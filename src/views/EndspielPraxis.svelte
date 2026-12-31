<script lang="ts">
  // Trainer › Endspiele › Praxis (Leon 28.12.): Endspiele mit mehr Figuren gegen den menschlichen Gegner ausspielen.
  // Themen, Vorrat und Ende in lib/endspielPraxis.ts, der Gegner (Maia mit Tablebase und Stockfish) in lib/gegner.ts.
  import { onDestroy, untrack, type Snippet } from 'svelte';
  import { fehlerText } from '../lib/netz';
  import { normalizeMove } from 'chessops/chess';
  import { parseUci, makeUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import Board from '../lib/Board.svelte';
  import EigeneEndspiele from '../lib/EigeneEndspiele.svelte';
  import Icon from '../lib/Icon.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { Engine } from '../lib/engine';
  import * as TB from '../lib/tasten.svelte';
  import * as M from '../lib/maia';
  import * as ES from '../lib/endgames';
  import * as GG from '../lib/gegner';
  import * as V from '../lib/vorteil';
  import * as P from '../lib/endspielPraxis';
  import { rangliste } from '../lib/endspielEigene';
  import { funde, sucheFunde } from '../lib/eigeneFunde.svelte';
  import { ladeFortschritt, aendereFortschritt, type FortschrittDaten } from '../lib/endspielSchule';
  import { staerkeLesen } from '../lib/staerke';
  import { esGrund } from '../lib/esText';

  /** wahl: von außen gewähltes Thema („Für dich zuerst“) */
  let { vorne, wahl = '' }: { vorne?: Snippet; wahl?: string } = $props();

  const ansichtAktiv = istAktiv();
  const tx = (x: { de: string; en: string }) => (i18n.lang === 'en' ? x.en : x.de);
  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('ep-' + k);
      localStorage.setItem('ep-' + k, v);
    } catch { /* ohne Speicher gilt es nur jetzt */ }
    return null;
  };
  /** Maia-Stärke, 0 = etwa wie du */
  let elo = $state(Number(LS('elo')) || 0);
  let warnen = $state(LS('warnen') !== '0');
  let themaId = $state((P.thema(untrack(() => wahl)) ?? P.thema(LS('thema') ?? '') ?? P.THEMEN[0]).id);
  $effect(() => {
    LS('elo', String(elo));
    LS('warnen', warnen ? '1' : '0');
    LS('thema', themaId);
  });
  const ELOS = Array.from({ length: (V.MAIA_BIS - V.MAIA_VON) / 200 + 1 }, (_, i) => V.MAIA_VON + i * 200);
  const staerke = $derived(elo || staerkeLesen() || 1500);
  const thema = $derived(P.thema(themaId)!);

  let fort = $state.raw<FortschrittDaten>({});
  let vorrat = $state.raw<P.Vorrat | null>(null);
  let fehler = $state(false);
  const lesen = async () => (fort = await ladeFortschritt());
  void lesen();
  beiWechsel(lesen);
  P.ladeVorrat().then((v) => (vorrat = v), () => (fehler = true));
  $effect(sucheFunde);
  const raenge = $derived(rangliste(funde(), (id) => P.geuebt(fort, id)));
  const zahl = (id: string, z: P.Ziel) => fort[P.zaehlId(id, z)];

  // ---------------- Partie
  let lauf = $state.raw<P.Lauf | null>(null);
  /** Kennung des laufenden Zugs: Zurücknehmen oder eine neue Stellung macht eine spätere Antwort ungültig */
  let nr = 0;
  let denkt = $state(false);
  let maiaLaedt = $state(1);
  let ohneMaia = $state(false);
  let meldung = $state('');
  let dreh = $state(false);
  let zeich = $state.raw<{ h: number; shapes: DrawShape[] }>({ h: 0, shapes: [] });
  /** Index des Zugs, dessen Warnung mit „Weiterspielen“ weggeklickt ist */
  let gesehen = $state(-1);
  let endeZeit = 0;

  let engine: Engine | null = null;
  const ev: ES.Ev = async (...a) => {
    engine ??= new Engine();
    await engine.whenReady();
    return engine.evalOnce(...a);
  };
  onDestroy(() => engine?.destroy());

  /** ohne laufende Partie zeigt das Brett ein Beispiel zum Thema */
  const beispiel = $derived.by(() => {
    const v = vorrat?.[thema.id.replace(/^p-/, '')];
    const k = v?.g?.[0] ?? v?.r?.[0];
    return k ? P.lauf(thema.id, `${k} - - 0 1`, 'gewinn') : null;
  });
  const br = $derived(lauf ? V.brett(lauf) : beispiel ? V.brett(beispiel) : null);
  const dran = $derived(!!lauf && !!br && !lauf.ende && !denkt && br.pos.turn === lauf.ich);
  const wegIndex = $derived(lauf && !lauf.ende && warnen ? P.verschenkt(lauf) : null);
  const warnung = $derived(wegIndex !== null && wegIndex !== gesehen && dran ? wegIndex : null);
  // Test-Hilfe (nur Entwicklung): aktuelle Stellung für Playwright
  $effect(() => {
    if (import.meta.env.DEV) (window as unknown as { __epFen: string | null }).__epFen = br ? V.fenVon(br.pos) : null;
  });

  function neuerZustand() {
    nr++;
    denkt = false;
    meldung = '';
    gesehen = -1;
    zeich = { h: 0, shapes: [] };
  }
  function beginnen(l: P.Lauf | null) {
    if (!l) return;
    neuerZustand();
    dreh = false;
    ohneMaia = false;
    lauf = l;
    // schon jetzt laden, damit die erste Antwort nicht darauf wartet
    M.laden((x) => (maiaLaedt = x)).then(() => (maiaLaedt = 1), () => (maiaLaedt = 1));
  }
  const neue = (ziel: P.Ziel) => vorrat && beginnen(P.neuerLauf(vorrat, thema.id, ziel, zahl(thema.id, ziel)?.geschafft ?? 0));
  const nochmal = () => lauf && beginnen(P.lauf(lauf.aufgabe, lauf.start, lauf.ziel));
  const weiter = () => neue(lauf?.ziel ?? thema.ziele[0]);
  function zurListe() {
    neuerZustand();
    lauf = null;
  }
  function waehle(id: string) {
    themaId = id;
    zurListe();
  }

  /** nach jedem Zug: Ende? Gibt true zurück, wenn die Partie vorbei ist */
  async function endeTesten(): Promise<boolean> {
    if (!lauf) return true;
    const e = P.pruefeEnde(lauf);
    if (e.ende) await beenden(e);
    return !!e.ende;
  }
  async function beenden(e: Pick<V.Lauf, 'ende' | 'grund'>) {
    if (!lauf || lauf.ende) return;
    nr++;
    denkt = false;
    endeZeit = Date.now();
    lauf = { ...lauf, ...e };
    // am gespeicherten Stand ändern: Lektionen teilen sich den Lernstand
    const l = lauf;
    fort = await aendereFortschritt((d) => P.abschluss(d, l));
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!lauf || !br || !dran) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(br.pos, m);
    if (!br.pos.isLegal(nm)) return;
    zeich = { h: 0, shapes: [] };
    meldung = '';
    lauf = { ...lauf, zuege: [...lauf.zuege, makeUci(nm)] };
    if (!(await endeTesten())) await antwort();
  }

  async function antwort() {
    if (!lauf) return;
    const mein = ++nr;
    denkt = true;
    const { pos } = V.brett(lauf);
    try {
      const z = await GG.gegnerZug(pos, {
        maia: async (p) => (await M.vorhersage(p, staerke, staerke)).zuege,
        ev,
        tb: ES.tbHolen,
        vorher: lauf.gegnerStand,
      });
      if (mein !== nr || !lauf || !z) return;
      ohneMaia = !!z.ohneMaia;
      lauf = { ...lauf, stand: { ...lauf.stand, [lauf.zuege.length]: V.standAus(z) } };
      if (await endeTesten()) return;
      lauf = { ...lauf, zuege: [...lauf.zuege, z.uci], gegnerStand: z.nach };
      await endeTesten();
    } catch (ex) {
      if (mein === nr) meldung = 'Engine: ' + fehlerText(ex);
    } finally {
      if (mein === nr) denkt = false;
    }
  }

  function zurueck(index = lauf ? V.letzterEigener(lauf) : -1) {
    if (!lauf || lauf.ende || index < 0) return;
    neuerZustand();
    lauf = { ...lauf, ...V.zurueckVor(lauf, index) };
  }
  const aufgeben = () => void beenden({ ende: 'verloren', grund: 'aufgegeben' });

  async function hinweis() {
    if (!lauf || !br || !dran) return;
    if (zeich.h === 2) {
      zeich = { h: 0, shapes: [] };
      return;
    }
    const mein = nr;
    const r = await ES.hinweis(V.fenVon(br.pos), lauf.ich === 'white' ? 'w' : 'b', ev);
    if (mein !== nr || !lauf || !dran) return;
    if ('fehler' in r) {
      meldung = r.fehler;
      return;
    }
    if (zeich.h === 0) {
      lauf = { ...lauf, hilfen: lauf.hilfen + 1 };
      zeich = { h: 1, shapes: r.von.map((v) => ({ orig: v as Key, brush: 'blue' })) };
    } else zeich = { h: 2, shapes: r.zuege.map((u) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'blue' })) };
  }
  const zurAnalyse = () => {
    const l = lauf ?? beispiel;
    if (l) void openInAnalysis(l.start, l.zuege, l.zuege.length, '', l.ich === 'black');
  };

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv() || (e.target as HTMLElement)?.closest?.('input,textarea,select,button,a')) return;
    const a = TB.welche(e, ['rueckgaengig', 'esNochmal', 'hinweis', 'esAufgeben', 'weiter', 'drehen', 'analyse']);
    const vor = a === 'weiter' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey);
    if (vor && !lauf) weiter();
    // Enter vom letzten getippten Zug soll das Ergebnis nicht überspringen
    else if (vor && lauf?.ende && Date.now() - endeZeit > 700) weiter();
    else if (a === 'rueckgaengig') zurueck();
    else if (a === 'esNochmal' && lauf) nochmal();
    else if (a === 'hinweis') void hinweis();
    else if (a === 'esAufgeben' && lauf && !lauf.ende) aufgeben();
    else if (a === 'drehen') dreh = !dreh;
    else if (a === 'analyse') zurAnalyse();
    else return;
    e.preventDefault();
  }

  // ---------------- Anzeige
  const orientation = $derived<'white' | 'black'>((lauf?.ich === 'black') !== dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    const u = lauf?.zuege.at(-1);
    return u ? [u.slice(0, 2), u.slice(2, 4)] : undefined;
  });
  const zuege = $derived.by(() => {
    if (!lauf || !br) return [];
    const versatz = lauf.start.split(' ')[1] === 'b' ? 1 : 0;
    return br.sans.map((san, i) => {
      const h = i + versatz;
      return { san: zeigeSan(san), nr: Math.floor(h / 2) + 1 + (h % 2 ? '…' : '.'), vorn: i === 0 || h % 2 === 0 };
    });
  });
  const ergebnis = $derived.by(() => {
    if (!lauf?.ende) return null;
    const gut = P.geschafft(lauf);
    const grund = lauf.grund === 'gegner_auf' ? t('vv.g.auf') : lauf.grund === 'angebot' ? t('epx.g.angebot') : esGrund(lauf.grund);
    const txt = lauf.ende === 'gewonnen' ? t(P.sterne(lauf) === 3 ? 'vv.ohneHilfe' : 'vv.gewonnen') : lauf.ende === 'verloren' ? t('vv.verloren') : gut ? t(P.sterne(lauf) === 3 ? 'epx.gehaltenOhne' : 'epx.gehalten') : t('vv.remis');
    return { txt, grund, gut };
  });
  const zugText = (i: number) => `${zuege[i].nr} ${zuege[i].san}`;
  const knopf = (z: P.Ziel) => t(z === 'gewinn' ? 'epx.gewinnen' : 'epx.halten');
  const bilanz = (id: string) => {
    const l = P.thema(id)!.ziele.map((z) => zahl(id, z)).filter((x) => x?.versuche);
    return l.length ? `${l.reduce((n, x) => n + x!.geschafft, 0)}/${l.reduce((n, x) => n + x!.versuche, 0)}` : '';
  };
  anmelden({
    titel: () => t('epx.titel'),
    ord: 1,
    punkte: () => [
      { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: () => (dreh = !dreh) },
      { icon: 'brett', text: t('nk.analyseT'), taste: 'analyse', aus: !br, tun: zurAnalyse },
      { icon: 'undo', text: t('es.nochmal'), taste: 'esNochmal', aus: !lauf, tun: () => void nochmal() },
    ],
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet starten()}
  <div class="knoepfe">
    {#each thema.ziele as z, i (z)}
      <button type="button" class:primary={!i} title={t(z === 'gewinn' ? 'epx.gewinnenT' : 'epx.haltenT')} disabled={!vorrat} onclick={() => neue(z)}>{knopf(z)}</button>
    {/each}
  </div>
{/snippet}

<div class="tr">
  <div class="brett">
    {#if br}
      <Board pos={br.pos} {orientation} {lastMove} shapes={zeich.shapes} interactive={dran} toene={!!lauf} onmove={ziehen} />
    {:else}
      <div class="leer-brett"></div>
    {/if}
  </div>
  <div class="tr-r">
    {@render vorne?.()}
    <Mehr abweichend={[!!elo && `Maia ${elo}`, !warnen && t('epx.ohneWarnen')]}>
      <label title={t('epx.staerkeT')}>{t('vv.staerke')}
        <select bind:value={elo}>
          <option value={0}>{t('epx.wieDu')}</option>
          {#each ELOS as e}<option value={e}>{e}</option>{/each}
        </select>
      </label>
      <label><input type="checkbox" bind:checked={warnen} /> {t('epx.warnen')}</label>
    </Mehr>

    {#if lauf}
      <p class="quelle">{tx(thema.titel)} · {t('es.du')} {t(lauf.ich === 'white' ? 'ed.white' : 'ed.black')}</p>
      {#if ergebnis}
        <p class="aufgabe" class:ok={ergebnis.gut} class:nein={!ergebnis.gut}>{ergebnis.txt}{#if ergebnis.grund}{' '}<span class="grund">· {ergebnis.grund}</span>{/if}</p>
        <div class="knoepfe">
          <button type="button" class="primary" onclick={weiter}>{t('vv.naechste')}</button>
          <button type="button" title={t('es.nochmalT')} onclick={nochmal}>{t('es.nochmal')}</button>
          <button type="button" onclick={zurListe}>{t('epx.themen')}</button>
        </div>
        {@render regeln()}
      {:else}
        <p class="aufgabe">{t(lauf.ziel === 'gewinn' ? 'epx.aufgabeG' : 'epx.aufgabeR')}</p>
        {#if warnung !== null}
          <p class="warnung" role="status">{t(lauf.ziel === 'gewinn' ? 'epx.wegG' : 'epx.wegR', { zug: zugText(warnung) })}</p>
          <div class="knoepfe">
            <button type="button" class="primary" onclick={() => zurueck(warnung)}>{t('vv.zurueckVor')}</button>
            <button type="button" onclick={() => (gesehen = warnung)}>{t('vv.trotzdem')}</button>
          </div>
        {:else}
          <p class="status" role="status">{denkt ? (maiaLaedt < 1 ? t('vv.maiaLaedt', { p: Math.round(maiaLaedt * 100) }) : t('vv.denkt')) : t('es.dran') + (br?.pos.isCheck() ? t('es.schach') : '')}</p>
          <div class="knoepfe">
            <button type="button" class="ikon" title={t('es.zurT')} aria-label={t('es.zurT')} disabled={!lauf.zuege.length} onclick={() => zurueck()}><Icon name="undo" /></button>
            <button type="button" title={t('vv.hintT')} disabled={!dran} onclick={hinweis}>{t('tr.hint')}</button>
            <button type="button" title={t('es.aufT')} onclick={aufgeben}>{t('es.aufgeben')}</button>
            <button type="button" onclick={zurListe}>{t('epx.themen')}</button>
          </div>
        {/if}
      {/if}
      {#if meldung}<p class="nein">{meldung}</p>{/if}
      <p class="quelle">{ohneMaia ? t('epx.gegnerSf') : t('epx.gegner', { elo: staerke })}</p>
      {#if zuege.length}<p class="verlauf">{#each zuege as z, i (i)}<span class:letzt={i === zuege.length - 1}>{z.vorn ? z.nr + ' ' : ''}{z.san}</span>{' '}{/each}</p>{/if}
    {:else}
      <p class="aufgabe">{tx(thema.titel)}</p>
      {@render starten()}
      {#if fehler}<p class="nein">{t('epx.fehler')}</p>{/if}
      {@render regeln()}
      <EigeneEndspiele rang={raenge.find((r) => r.lektion === thema.id)} />
      <div class="liste" role="list">
        {#each P.THEMEN as x (x.id)}
          {@const b = bilanz(x.id)}
          <button type="button" class="zeile" class:akt={x.id === thema.id} aria-pressed={x.id === thema.id} onclick={() => waehle(x.id)}>
            <span>{tx(x.titel)}</span>{#if b}<span class="muted" title={t('es.bilanz')}>{b}</span>{/if}
          </button>
        {/each}
      </div>
      <p class="muted">{t('epx.intro')}</p>
    {/if}
  </div>
</div>

{#snippet regeln()}
  <ul class="regeln">{#each thema.regeln as r (r.de)}<li>{tx(r)}</li>{/each}</ul>
{/snippet}

<style>
  .tr { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto minmax(320px, 560px); gap: 8px 32px; justify-content: start; align-items: start; }
  .brett { width: var(--fit); min-width: 280px; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .tr-r { min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
  p { margin: 0; }
  .quelle, .muted { font-size: 12.5px; color: var(--muted); }
  .aufgabe { font-size: 18px; line-height: 1.35; font-weight: 600; }
  .grund { font-weight: 400; font-size: 15px; }
  .regeln { margin: 0; padding-left: 16px; font-size: 14px; line-height: 1.5; }
  .status { font-size: 14px; line-height: 1.5; }
  .warnung { font-size: 15px; line-height: 1.4; color: #c62828; }
  .ok { color: #2e7d32; }
  .nein { color: #c62828; }
  .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 4px 0; }
  .verlauf { font-size: 14px; line-height: 1.7; max-height: 30vh; overflow: auto; }
  .verlauf .letzt { background: var(--accent-soft); border-radius: 3px; padding: 0 2px; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  .liste { width: 100%; border-top: 1px solid var(--line); padding-top: 8px; }
  .zeile { display: flex; justify-content: space-between; gap: 8px; width: 100%; padding: 4px 8px; border: none; border-radius: 6px; background: none; font: inherit; font-size: 13.5px; color: inherit; text-align: left; cursor: pointer; }
  .zeile:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .zeile.akt { background: var(--accent-soft); }
  @media (max-width: 1000px) { .tr { grid-template-columns: 1fr; } .brett { width: min(var(--brett), 92vw); } }
  @media (max-width: 700px) { .brett { width: var(--brett-fit); min-width: 0; } }
</style>

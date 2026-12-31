<script lang="ts">
  // Trainer › Vorteil verwerten (Leon 25.12.): klar bessere Stellungen aus eigenen, nicht gewonnenen Partien zu Ende
  // spielen. Rechnung in lib/vorteil.ts, der Gegner (Maia mit Tablebase und Stockfish) in lib/gegner.ts.
  import { onDestroy } from 'svelte';
  import { fehlerText } from '../lib/netz';
  import { normalizeMove } from 'chessops/chess';
  import { parseUci, makeUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import { partieLink } from '../lib/partieLink';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { Engine } from '../lib/engine';
  import * as TB from '../lib/tasten.svelte';
  import * as B from '../lib/batch.svelte';
  import * as M from '../lib/maia';
  import * as ES from '../lib/endgames';
  import * as GG from '../lib/gegner';
  import * as V from '../lib/vorteil';
  import { loadGames, mitWerten, type GameEntry } from '../lib/games';
  import { esGrund } from '../lib/esText';

  const ansichtAktiv = istAktiv();
  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('vv-' + k);
      localStorage.setItem('vv-' + k, v);
    } catch { /* ohne Speicher gilt es nur jetzt */ }
    return null;
  };
  /** Maia-Stärke, 0 = wie in der Partie */
  let elo = $state(Number(LS('elo')) || 0);
  let phase = $state<'' | V.Aufgabe['phase']>((LS('phase') as '') ?? '');
  let warnen = $state(LS('warnen') !== '0');
  let gibtAuf = $state(LS('auf') !== '0');
  let uhr = $state(V.UHREN.includes(LS('uhr') ?? '') ? (LS('uhr') ?? '') : '');
  $effect(() => {
    LS('uhr', uhr);
    LS('elo', String(elo));
    LS('phase', phase);
    LS('warnen', warnen ? '1' : '0');
    LS('auf', gibtAuf ? '1' : '0');
  });
  const ELOS = Array.from({ length: (V.MAIA_BIS - V.MAIA_VON) / 200 + 1 }, (_, i) => V.MAIA_VON + i * 200);

  // ---------------- Daten
  let d = $state.raw<V.VorteilDaten>({ partien: {}, aufgaben: {}, geloescht: [] });
  let partien = $state.raw<GameEntry[]>([]);
  let geladen = $state(false);
  /** Partien mit Lichess-Analyse gehen ohne Stockfish und werden darum bei jedem Öffnen gleich durchsucht */
  async function einlesen() {
    partien = Object.values((await loadGames()).partien);
    let x = await V.laden();
    if (B.job.kind !== 'vorteil') {
      const vorher = Object.keys(x.partien).length;
      V.ausAnalysen(partien.map(mitWerten), x);
      if (Object.keys(x.partien).length !== vorher) {
        const neu = x;
        x = await V.vorteilAendern((g) => {
          V.zusammenfuehren(neu, g);
          return neu;
        });
      }
    }
    d = x;
    geladen = true;
  }
  einlesen();
  beiWechsel(einlesen);

  const alle = $derived(Object.values(d.aufgaben));
  const reihe = $derived(V.reihenfolge(alle.filter((a) => !phase || a.phase === phase)));
  const ohneAnalyse = $derived(V.offene(partien, d).ohne.length);
  const nGewonnen = $derived(alle.filter((a) => a.geschafft).length);
  const nFaellig = $derived(alle.filter((a) => a.versuche && (a.faellig ?? 0) <= Date.now()).length);
  const sucht = $derived(B.job.kind === 'vorteil');
  const suchen = () => (sucht ? B.cancel() : void B.runVorteil((x) => (d = x)));

  // ---------------- Partie
  let lauf = $state.raw<V.Lauf | null>(null);
  /** Kennung des laufenden Zugs: Zurücknehmen oder eine neue Aufgabe macht eine spätere Antwort ungültig */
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

  const akt = $derived(lauf ? (d.aufgaben[lauf.aufgabe] ?? null) : null);
  /** ohne laufende Partie zeigt das Brett die Stellung, die als Nächstes kommt */
  const gezeigt = $derived(akt ?? reihe[0] ?? null);
  const br = $derived(lauf ? V.brett(lauf) : gezeigt ? V.brett(V.neuerLauf(gezeigt)) : null);
  const dran = $derived(!!lauf && !!br && !lauf.ende && !denkt && br.pos.turn === lauf.ich);
  const maiaStaerke = $derived(akt ? V.maiaElo(akt, elo) : 1500);
  const wegIndex = $derived(lauf && !lauf.ende && warnen ? V.verschenkt(lauf) : null);
  const warnung = $derived(wegIndex !== null && wegIndex !== gesehen && dran ? wegIndex : null);

  // ---------------- Uhr: läuft nur für dich, ab deinem ersten Zug; nicht, solange die Meldung auf eine Wahl wartet
  let zeit = $state.raw<{ start: number; plus: number } | null>(null);
  let rest = $state(0);
  const tickt = $derived(!!zeit && dran && warnung === null && !!lauf?.zuege.length);
  $effect(() => {
    if (!tickt) return;
    let letzt = performance.now();
    const h = setInterval(() => {
      const j = performance.now();
      if (ansichtAktiv()) rest = Math.max(0, rest - (j - letzt));
      letzt = j;
      if (!rest && lauf) void beenden(V.zeitAus(lauf));
    }, 100);
    return () => clearInterval(h);
  });
  function uhrStellen() {
    zeit = V.uhrAus(uhr);
    rest = zeit?.start ?? 0;
  }
  function uhrWaehlen(e: MouseEvent, u: string) {
    uhr = u;
    // vor dem ersten Zug gilt die Wahl schon für diese Stellung
    if (lauf && !lauf.zuege.length) uhrStellen();
    // nach einem Mausklick gehören Leertaste und Enter wieder der Aufgabe
    if (e.detail) (e.currentTarget as HTMLElement).blur();
  }
  const uhrText = (ms: number) => {
    const s = Math.ceil(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function neuerZustand() {
    nr++;
    denkt = false;
    meldung = '';
    gesehen = -1;
    zeich = { h: 0, shapes: [] };
  }
  function uebe(a: V.Aufgabe | undefined) {
    if (!a) return;
    neuerZustand();
    dreh = false;
    lauf = V.neuerLauf(a);
    uhrStellen();
    ohneMaia = false;
    // schon jetzt laden, damit die erste Antwort nicht darauf wartet
    const { pos } = V.brett(lauf);
    if (pos.board.occupied.size() > 7)
      ev(a.fen, 400).then((r) => {
        if (lauf?.aufgabe === a.id && !(0 in lauf.stand)) lauf = { ...lauf, stand: { ...lauf.stand, 0: a.farbe === 'white' ? r.cp : -r.cp } };
      }, () => {});
    M.laden((x) => (maiaLaedt = x)).then(() => (maiaLaedt = 1), () => (maiaLaedt = 1));
  }
  function zurListe() {
    neuerZustand();
    lauf = null;
  }

  /** nach jedem Zug: Ende? Gibt true zurück, wenn die Partie vorbei ist */
  async function endeTesten(): Promise<boolean> {
    if (!lauf) return true;
    const e = V.pruefeEnde(lauf, gibtAuf);
    if (e.ende) await beenden(e);
    return !!e.ende;
  }
  async function beenden(e: Pick<V.Lauf, 'ende' | 'grund'>) {
    if (!lauf || lauf.ende) return;
    nr++;
    denkt = false;
    endeZeit = Date.now();
    lauf = { ...lauf, ...e };
    // frisch lesen: die Suche im Hintergrund kann inzwischen gespeichert haben
    const l = lauf;
    d = await V.vorteilAendern((x) => V.abschluss(x, l));
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!lauf || !br || !dran) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(br.pos, m);
    if (!br.pos.isLegal(nm)) return;
    zeich = { h: 0, shapes: [] };
    meldung = '';
    if (zeit && lauf.zuege.length) rest += zeit.plus;
    lauf = { ...lauf, zuege: [...lauf.zuege, makeUci(nm)] };
    if (!(await endeTesten())) await antwort();
  }

  async function antwort() {
    if (!lauf || !akt) return;
    const mein = ++nr;
    denkt = true;
    const { pos } = V.brett(lauf);
    const staerke = maiaStaerke;
    const gegen = akt.eigeneElo ? Math.max(V.MAIA_VON, Math.min(V.MAIA_BIS, akt.eigeneElo)) : staerke;
    try {
      const z = await GG.gegnerZug(pos, {
        maia: async (p) => (await M.vorhersage(p, staerke, gegen)).zuege,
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
    lauf = V.zurueckVor(lauf, index);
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

  /** die nächste Aufgabe der Reihe, nicht noch einmal dieselbe */
  const weiter = () => uebe(reihe.find((a) => a.id !== lauf?.aufgabe) ?? reihe[0]);
  async function loeschen(id: string) {
    const x = await V.vorteilAendern((x) => {
      delete x.aufgaben[id];
      x.geloescht = [...new Set([...x.geloescht, id])];
    });
    if (lauf?.aufgabe === id) zurListe();
    d = x;
  }
  const zurAnalyse = () => {
    const l = lauf ?? (gezeigt && V.neuerLauf(gezeigt));
    if (l) void openInAnalysis(l.start, l.zuege, l.zuege.length, '', l.ich === 'black');
  };

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv() || (e.target as HTMLElement)?.closest?.('input,textarea,select,button,a')) return;
    const a = TB.welche(e, ['rueckgaengig', 'esNochmal', 'hinweis', 'esAufgeben', 'weiter', 'drehen', 'analyse']);
    const vor = a === 'weiter' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey);
    if (vor && !lauf) uebe(reihe[0]);
    // Enter vom letzten getippten Zug soll das Ergebnis nicht überspringen
    else if (vor && lauf?.ende && Date.now() - endeZeit > 700) weiter();
    else if (a === 'rueckgaengig') zurueck();
    else if (a === 'esNochmal' && akt) uebe(akt);
    else if (a === 'hinweis') void hinweis();
    else if (a === 'esAufgeben' && lauf && !lauf.ende) aufgeben();
    else if (a === 'drehen') dreh = !dreh;
    else if (a === 'analyse') zurAnalyse();
    else return;
    e.preventDefault();
  }

  // ---------------- Anzeige
  const cpText = (cp: number) => (cp >= 9000 ? '#' : (cp >= 0 ? '+' : '−') + (Math.abs(cp) / 100).toLocaleString(i18n.lang === 'en' ? 'en-US' : 'de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const datum = (z: number) => (z ? new Date(z).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '?');
  const farbe = (a: V.Aufgabe) => t(a.farbe === 'white' ? 'ed.white' : 'ed.black');
  const zugNr = (halbzug: number) => Math.floor(halbzug / 2) + 1 + (halbzug % 2 ? '…' : '.');
  const orientation = $derived<'white' | 'black'>(((gezeigt?.farbe ?? 'white') === 'black') !== dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    const u = lauf?.zuege.at(-1);
    return u ? [u.slice(0, 2), u.slice(2, 4)] : undefined;
  });
  const zuege = $derived((br?.sans ?? []).map((san, i) => ({ san: zeigeSan(san), nr: zugNr((akt?.halbzug ?? 0) + i), vorn: i === 0 || ((akt?.halbzug ?? 0) + i) % 2 === 0 })));
  const ergebnis = $derived.by(() => {
    if (!lauf?.ende) return null;
    const grund = lauf.grund === 'gegner_auf' ? t('vv.g.auf') : lauf.grund === 'zeit' ? t('vv.g.zeit') : esGrund(lauf.grund);
    const txt = lauf.ende === 'gewonnen' ? t(V.sterne(lauf) === 3 ? 'vv.ohneHilfe' : 'vv.gewonnen') : t(lauf.ende === 'remis' ? 'vv.remis' : 'vv.verloren');
    return { txt, grund, gut: lauf.ende === 'gewonnen' };
  });
  const inPartie = (a: V.Aufgabe) => {
    const e = t(a.punkte === 0.5 ? 'vv.e.remis' : 'vv.e.verloren');
    if (!a.fehler) return t('vv.inPartieBis', { e });
    return t('vv.inPartie', { zug: `${zugNr(a.fehler.halbzug)} ${zeigeSan(a.fehler.san)}`, a: cpText(a.fehler.vorher), b: cpText(a.fehler.nachher), e });
  };
  const wegText = (i: number) => {
    const z = zuege[i];
    const cp = lauf!.stand[i + 1];
    const zug = `${z.nr} ${z.san}`;
    return cp === 0 || cp === -V.TB_CP ? t('vv.wegTb', { zug }) : t('vv.weg', { zug, cp: cpText(cp) });
  };
  anmelden({
    titel: () => t('tr.verwerten'),
    ord: 1,
    punkte: () => [
      { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: () => (dreh = !dreh) },
      { icon: 'brett', text: t('nk.analyseT'), taste: 'analyse', aus: !gezeigt, tun: zurAnalyse },
      { icon: 'undo', text: t('es.nochmal'), taste: 'esNochmal', aus: !akt, tun: () => akt && uebe(akt) },
      { icon: 'del', text: t('vv.loeschen'), titel: t('vv.loeschenT'), aus: !gezeigt, tun: () => gezeigt && void loeschen(gezeigt.id) },
    ],
  });
</script>

<svelte:window onkeydown={onKey} />

{#snippet uhrWahl()}
  <div class="uhrwahl" title={t('vv.uhrT')}>
    <span>{t('vv.uhr')}</span>
    <span class="seg-ik" role="group" aria-label={t('vv.uhr')}>
      {#each V.UHREN as u (u)}<button type="button" class:an={uhr === u} aria-pressed={uhr === u} onclick={(e) => uhrWaehlen(e, u)}>{u || t('vv.ohneUhr')}</button>{/each}
    </span>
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
    <Mehr abweichend={[!!elo && `Maia ${elo}`, !!phase && t(phase === 'endspiel' ? 'vv.endspiel' : 'vv.mittelspiel'), !warnen && t('vv.ohneWarnen'), !gibtAuf && t('vv.ohneAuf')]}>
      <label title={t('vv.staerkeT')}>{t('vv.staerke')}
        <select bind:value={elo}>
          <option value={0}>{t('vv.wiePartie')}</option>
          {#each ELOS as e}<option value={e}>{e}</option>{/each}
        </select>
      </label>
      <label>{t('vv.phase')}
        <select bind:value={phase}>
          <option value="">{t('vv.alle')}</option>
          <option value="mittelspiel">{t('vv.mittelspiel')}</option>
          <option value="endspiel">{t('vv.endspiel')}</option>
        </select>
      </label>
      <label><input type="checkbox" bind:checked={warnen} /> {t('vv.warnen')}</label>
      <label><input type="checkbox" bind:checked={gibtAuf} /> {t('vv.gibtAuf')}</label>
    </Mehr>

    {#if !geladen}
      <p class="muted">…</p>
    {:else if lauf && akt}
      <div class="kasten">
        <p class="quelle">
          {t('vv.quelle', { g: akt.gegner || '?', d: datum(akt.zeit), f: farbe(akt) })}
          {#if lauf.ende && partieLink({ id: akt.partie, link: akt.link, eigen: true }).href}· <a {...partieLink({ id: akt.partie, link: akt.link, eigen: true }, akt.halbzug)}>{t('vv.partie')}</a>{/if}
        </p>
        {#if ergebnis}
          <p class="aufgabe" class:ok={ergebnis.gut} class:nein={!ergebnis.gut}>{ergebnis.txt}{#if ergebnis.grund}{" "}<span class="grund">· {ergebnis.grund}</span>{/if}</p>
          <p class="erkl">{inPartie(akt)}</p>
          <div class="knoepfe">
            <button type="button" class="primary" onclick={weiter}>{t('vv.naechste')}</button>
            <button type="button" title={t('es.nochmalT')} onclick={() => akt && uebe(akt)}>{t('es.nochmal')}</button>
            <button type="button" onclick={zurListe}>{t('vv.liste')}</button>
          </div>
          {@render uhrWahl()}
        {:else}
          {#if zeit}<p class="uhr" class:knapp={rest < 10000} title={t('vv.uhrT')}>{uhrText(rest)}</p>{/if}
          <p class="aufgabe">{t('vv.aufgabe', { cp: cpText(akt.cp) })}</p>
          {#if warnung !== null}
            <p class="warnung" role="status">{wegText(warnung)}</p>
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
              <button type="button" onclick={zurListe}>{t('vv.liste')}</button>
            </div>
            {#if !lauf.zuege.length}{@render uhrWahl()}{/if}
          {/if}
        {/if}
        {#if meldung}<p class="nein">{meldung}</p>{/if}
        <p class="quelle">{ohneMaia ? t('vv.gegnerSf') : t('vv.gegner', { elo: maiaStaerke })}</p>
        {#if zuege.length}<p class="verlauf">{#each zuege as z, i (i)}<span class:letzt={i === zuege.length - 1}>{z.vorn ? z.nr + ' ' : ''}{z.san}</span>{' '}{/each}</p>{/if}
      </div>
    {:else}
      <div class="leit"><b>{alle.length}</b><span>{t(alle.length === 1 ? 'vv.stellung1' : 'vv.stellungen')}</span></div>
      <div class="neben">
        <span><b>{nGewonnen}</b> {t('vv.geschafftN')}</span>
        {#if nFaellig}<span><b>{nFaellig}</b> {t('vv.faelligN')}</span>{/if}
      </div>
      {#if !alle.length}<p class="muted">{t(partien.length ? 'vv.leer' : 'vv.keinePartien')}</p>
      {:else if !reihe.length}<p class="muted">{t('vv.leerFilter')}</p>{/if}
      <div class="knoepfe">
        {#if reihe.length}<button type="button" class="primary" onclick={() => uebe(reihe[0])}>{t('vv.ueben')}</button>{/if}
        {#if sucht || ohneAnalyse}
          <button type="button" class:primary={!reihe.length && !sucht} title={t('vv.suchenT')} disabled={B.job.busy && !sucht} onclick={suchen}>{sucht ? t('pg.cancel') : t(ohneAnalyse === 1 ? 'vv.suchen1' : 'vv.suchen', { n: ohneAnalyse })}</button>
        {/if}
        {#if sucht}<span class="muted">{B.job.text}</span>{/if}
      </div>
      {#if reihe.length}{@render uhrWahl()}{/if}
      <p class="erkl">{t('vv.intro')}</p>
      {#if reihe.length}
        <div class="liste">
          <table>
            <thead><tr><th>{t('vv.th.partie')}</th><th>{t('vv.th.stellung')}</th><th>{t('vv.th.vorteil')}</th><th title={t('es.bilanz')}>✓</th></tr></thead>
            <tbody>
              {#each reihe as a (a.id)}
                <tr onclick={() => uebe(a)}>
                  <td><button type="button" class="zl">{a.gegner || '?'}</button><br /><span class="muted">{datum(a.zeit)}{a.tempo ? ' · ' + a.tempo : ''}</span></td>
                  <td>{t(a.phase === 'endspiel' ? 'vv.endspiel' : 'vv.mittelspiel')}<br /><span class="muted">{farbe(a)}, {t('vv.zug')} {Math.floor(a.halbzug / 2) + 1}</span></td>
                  <td>{cpText(a.cp)}</td>
                  <td>{#if a.versuche}<span class={a.geschafft ? 'ok' : 'nein'}>{a.geschafft}/{a.versuche}</span>{:else}–{/if}</td>
                </tr>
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
  p { margin: 0; }
  .kasten { display: flex; flex-direction: column; gap: 8px; }
  .quelle, .muted { font-size: 12.5px; color: var(--muted); }
  .aufgabe { font-size: 18px; line-height: 1.35; font-weight: 600; }
  .uhr { font-size: 32px; line-height: 1; font-weight: 700; font-variant-numeric: tabular-nums; }
  .uhr.knapp { color: #c62828; }
  .uhrwahl { display: flex; gap: 8px; align-items: center; font-size: 14px; }
  .uhrwahl button { width: auto; padding: 4px 8px; font-size: 13px; }
  .grund { font-weight: 400; font-size: 15px; }
  .erkl, .status { font-size: 14px; line-height: 1.5; }
  .warnung { font-size: 15px; line-height: 1.4; color: #c62828; }
  .ok { color: #2e7d32; }
  .nein { color: #c62828; }
  .knoepfe { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 8px 0; }
  .verlauf { font-size: 14px; line-height: 1.7; max-height: 30vh; overflow: auto; }
  .verlauf .letzt { background: var(--accent-soft); border-radius: 3px; padding: 0 2px; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  .liste { max-height: calc(var(--vh) - 408px); min-height: 160px; overflow: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  td, th { padding: 4px; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
  tbody tr { cursor: pointer; }
  tbody tr:hover td { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .zl { border: none; background: none; padding: 0; font: inherit; font-weight: 600; color: inherit; text-align: left; }
  @media (max-width: 1000px) { .tr { grid-template-columns: 1fr; } .brett { width: min(var(--brett), 92vw); } }
  @media (max-width: 700px) { .brett { width: var(--brett-fit); min-width: 0; } .liste { max-height: none; } }
</style>

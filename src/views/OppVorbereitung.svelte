<script lang="ts">
  // Spielerseite › Vorbereitung (Leon 29.12.): eigenes kleines Repertoire gegen einen Gegner, je Farbe, zum Üben.
  // Was er spielt, kommt aus seinen Partien; deine Züge kommen aus dem Repertoire oder gelten nur gegen ihn.
  import { onDestroy, untrack, type Snippet } from 'svelte';
  import { Chess, normalizeMove, type Position } from 'chessops/chess';
  import { makeSan } from 'chessops/san';
  import { makeUci, parseUci } from 'chessops/util';
  import type { Move, NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { istAktiv } from '../lib/ansicht.svelte';
  import * as TB from '../lib/tasten.svelte';
  import Board from '../lib/Board.svelte';
  import OppBrett from '../lib/OppBrett.svelte';
  import NavKachel from '../lib/NavKachel.svelte';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import Menu from '../lib/Menu.svelte';
  import { t, i18n, zeigeSan, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { folder, chooseFolder } from '../lib/files.svelte';
  import type { RepIndex } from '../lib/games';
  import { epd } from '../lib/trainer';
  import { trSettings } from '../lib/trainerSettings.svelte';
  import { einKlickZug } from '../lib/einKlick';
  import { moveText } from '../lib/check';
  import { openInEditor } from '../lib/nav';
  import { openInAnalysis, START } from '../lib/analysis';
  import { weitergeben } from '../lib/weitergeben';
  import { ask } from '../lib/dialog.svelte';
  import { prozText, type Account } from '../lib/derive';
  import * as O from '../lib/opponent';
  import * as V from '../lib/vorbereitung';

  let { konto, acc, idx, s = $bindable(), farbe = $bindable(), kopf, onsave }: {
    konto: string;
    acc: Account;
    idx: RepIndex | null;
    s: O.OppSettings;
    /** Farbe des Gegners */
    farbe: 'white' | 'black';
    kopf: Snippet;
    onsave: () => void;
  } = $props();
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();

  const meine = $derived(farbe === 'white' ? ('black' as const) : ('white' as const));
  let v = $state.raw<V.Vorbereitung>(V.leer());
  let geladenFuer = $state('');
  $effect(() => {
    const f = meine;
    V.laden(konto, f).then((x) => {
      if (f !== meine) return;
      v = x;
      geladenFuer = f;
    });
  });
  const bereit = $derived(geladenFuer === meine && (folder.status !== 'ready' || !!idx));
  const rep = $derived(idx?.[meine]);
  const w = $derived(O.weightFn(s));
  const zaehlung = $derived(V.zaehle(acc.spiele, farbe === 'white'));
  // einzeln, damit eine Antwort beim Üben nicht den ganzen Baum neu rechnet
  const zuege = $derived(v.zuege);
  const gegner = $derived(v.gegner);
  const min = $derived(v.min);
  const plan = $derived(V.plan({ zuege, gegner, min }, zaehlung, rep, meine, w));
  const luecken = $derived(V.luecken(plan));
  const uebbar = $derived(V.uebbar(plan));
  const offen = $derived(uebbar.filter((k) => !V.sitzt(v, k)));

  function setze(neu: V.Vorbereitung) {
    v = neu;
    V.speichern(konto, meine, neu);
  }

  // ---------------------------------------------------------------- Ansehen und Ändern
  let weg = $state.raw<string[]>([]);
  let vor = $state.raw<string[]>([]);
  let dreh = $state(false);
  let eingabeEl = $state<HTMLDivElement | null>(null);
  let sf = $state(false);
  let meldung = $state.raw<{ text: string; vorher: V.Vorbereitung; weg: string[] } | null>(null);

  const st = $derived(O.replay(weg));
  const key = $derived(epd(st.pos));
  const ichDran = $derived(st.pos.turn === meine);
  const mein = $derived(V.deinZug(v, rep, key));
  const repZuege = $derived([...(rep?.get(key) ?? [])]);
  const zeilen = $derived(V.zeilen(zaehlung, st.pos, w));
  const ergaenzt = $derived(v.gegner[key] ?? []);
  const san = (u: string, pos: Position = st.pos) => {
    const m = parseUci(u);
    return m && pos.isLegal(m) ? zeigeSan(makeSan(pos, m)) : u;
  };
  const linie = (l: string[]) => (l.length ? zz(moveText(O.replay(l).sans)) : t('gg.grund'));

  // Rochade als Königszug zeichnen (chessops: e1h1 → e1g1)
  function pfeil(pos: Position, u: string, brush: string): DrawShape {
    let dest = u.slice(2, 4);
    const m = parseUci(u) as NormalMove;
    if (pos.board.get(m.from)?.role === 'king' && pos.board.get(m.to)?.color === pos.turn) dest = (m.to > m.from ? 'g' : 'c') + u[3];
    return { orig: u.slice(0, 2) as Key, dest: dest as Key, brush };
  }

  function geheZu(l: string[]) {
    weg = l;
    vor = [];
    meldung = null;
  }
  /** Zug auf dem Brett, aus der Tabelle oder von Stockfish: deiner gilt ab jetzt gegen ihn, seiner wird ergänzt */
  function spiele(u: string) {
    const vorher = { text: '', vorher: v, weg: st.weg };
    const da = st.weg;
    let text = '';
    if (ichDran) {
      if (!mein.loesung.length || mein.loesung[0] !== u) {
        text = t('vb.gesetzt', { z: san(u), name: acc.name });
        setze(V.zugSetzen(v, rep, key, u));
      }
    } else if (!ergaenzt.includes(u) && (zeilen.find((z) => z.u === u)?.n ?? 0) < v.min) {
      text = t('vb.ergaenzt', { z: san(u) });
      setze(V.gegnerZug(v, key, u, true));
    }
    geheZu([...da, u]);
    if (text) meldung = { ...vorher, text };
  }
  function rueckgaengig() {
    if (!meldung) return;
    const m = meldung;
    // nur die Züge zurück, nicht was inzwischen geübt wurde
    setze({ ...v, zuege: m.vorher.zuege, gegner: m.vorher.gegner, zeit: Date.now() });
    geheZu(m.weg);
  }
  const spieleMove = (m: Move) => spiele(makeUci(normalizeMove(st.pos, m)));
  function aufBrett(orig: string, dest: string, promotion?: Role) {
    const pos = ueben ? frage : st.pos;
    if (!pos) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    if (ueben) antworten(makeUci(nm));
    else spiele(makeUci(nm));
  }
  function zurueck() {
    if (!weg.length) return;
    vor = [...vor, weg[weg.length - 1]];
    weg = weg.slice(0, -1);
    meldung = null;
  }
  function vorwaerts() {
    const u = vor.at(-1) ?? (ichDran ? mein.loesung[0] : zeilen.find((z) => z.n >= v.min)?.u ?? ergaenzt[0]);
    if (!u) return;
    weg = [...weg, u];
    vor = vor.slice(0, -1);
    meldung = null;
  }
  function seite(f: 'white' | 'black') {
    if (f === meine) return;
    beenden();
    farbe = f === 'white' ? 'black' : 'white';
    geheZu([]);
  }
  async function pgnSpeichern() {
    const titel = t('vb.pgnTitel', { name: acc.name, farbe: t(meine === 'white' ? 'ed.white' : 'ed.black') });
    await weitergeben(new File([V.alsPgn(plan, titel, meine)], `${titel.replace(/[^\p{L}\p{N} _-]+/gu, '')}.pgn`, { type: 'application/x-chess-pgn' }));
  }
  async function zuruecksetzen() {
    if (!(await ask(t('vb.resetFrage', { name: acc.name })))) return;
    beenden();
    setze({ ...V.leer(), min: v.min, zeit: Date.now() });
    geheZu([]);
  }

  // ---------------------------------------------------------------- Üben
  let ueben = $state(false);
  let rest = $state.raw<string[]>([]);
  let gesamt = $state(0);
  let fehler = $state(0);
  let fertig = $state(false); // Antwort gegeben
  let ergebnis = $state<'' | 'richtig' | 'falsch' | 'gezeigt'>('');
  let hinweis = $state(0);
  let laeuft = $state(false); // Züge davor laufen ab
  let shown = $state.raw<string[]>([]);
  let uhr: ReturnType<typeof setTimeout> | undefined;
  /** noch nicht beantwortet oder nach einem Fehler wieder dran */
  const karte = $derived(rest.length ? plan.karten.find((k) => k.key === rest[0]) : undefined);
  const frage = $derived(ueben && karte && !fertig && !laeuft ? O.replay(karte.weg).pos : null);
  const brettStand = $derived(O.replay(ueben ? shown : weg));

  function starten() {
    // erst was noch nicht sitzt; sitzt alles, noch einmal alles
    const l = offen.length ? offen : uebbar;
    if (!l.length) return;
    rest = l.map((k) => k.key);
    gesamt = l.length;
    fehler = 0;
    ueben = true;
    shown = [];
    frageZeigen();
  }
  function beenden() {
    clearTimeout(uhr);
    if (!ueben) return;
    ueben = false;
    laeuft = false;
    geheZu(shown);
  }
  /** Züge davor vorspielen, ab der Stelle, an der sich die Linie vom gezeigten Brett trennt */
  function frageZeigen() {
    clearTimeout(uhr);
    fertig = false;
    ergebnis = '';
    hinweis = 0;
    if (!karte) return;
    const ziel = karte.weg;
    let ab = 0;
    while (ab < ziel.length && ab < shown.length && shown[ab] === ziel[ab]) ab++;
    const ms = { aus: 0, schnell: 110, normal: 320, langsam: 650 }[trSettings.vorspielen];
    if (!ms) {
      shown = ziel;
      laeuft = false;
      return;
    }
    laeuft = true;
    shown = ziel.slice(0, ab);
    const schritt = () => {
      if (shown.length >= ziel.length) return void (laeuft = false);
      shown = ziel.slice(0, shown.length + 1);
      uhr = setTimeout(schritt, shown.length < ziel.length ? ms : 0);
    };
    uhr = setTimeout(schritt, ab < ziel.length ? ms : 0);
  }
  function antworten(u: string) {
    if (!karte || fertig || laeuft) return;
    const k = karte;
    const richtig = k.loesung.includes(u);
    setze(V.antwort(v, k, richtig));
    fertig = true;
    ergebnis = richtig ? 'richtig' : u ? 'falsch' : 'gezeigt';
    shown = [...k.weg, richtig ? u : k.loesung[0]];
    if (!richtig) fehler++;
    else uhr = setTimeout(weiter, 650);
  }
  function weiter() {
    if (!fertig) return;
    const k = rest[0];
    rest = ergebnis === 'richtig' ? rest.slice(1) : V.nachFehler(rest, k);
    if (rest.length) frageZeigen();
    else fertig = false;
  }
  onDestroy(() => clearTimeout(uhr));
  // Bedenkzeit oder Partien haben sich geändert: die Liste gilt nicht mehr
  $effect(() => {
    void acc;
    void idx;
    untrack(beenden);
  });

  const lastMove = $derived.by((): [string, string] | undefined => {
    const u = brettStand.weg.at(-1);
    return u ? [u.slice(0, 2), u.slice(2, 4)] : undefined;
  });
  const shapes = $derived.by<DrawShape[]>(() => {
    if (ueben) {
      if (!karte || fertig || laeuft || !hinweis) return [];
      return hinweis === 1 ? [{ orig: karte.loesung[0].slice(0, 2) as Key, brush: 'hover' }] : [pfeil(brettStand.pos, karte.loesung[0], 'hover')];
    }
    if (ichDran) return mein.loesung.slice(0, 1).map((u) => pfeil(st.pos, u, 'ggG'));
    return zeilen.filter((z) => z.n >= v.min).slice(0, 5).map((z) => ({ ...pfeil(st.pos, z.u, 'hover'), modifiers: { lineWidth: Math.round(4 + 10 * Math.min(1, z.a / 0.6)) } }));
  });

  function keys(e: KeyboardEvent) {
    if (!ansichtAktiv() || (e.target as HTMLElement).closest('input,select,textarea')) return;
    const enter = e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !(e.target as HTMLElement).closest('button,a');
    if (ueben) {
      const a = TB.welche(e, ['loesung', 'hinweis', 'weiter', 'drehen']);
      if (a === 'drehen') dreh = !dreh;
      else if (a === 'hinweis' && frage) hinweis = (hinweis + 1) % 3;
      else if (a === 'loesung' && frage) antworten('');
      else if ((a === 'weiter' || enter) && fertig) {
        clearTimeout(uhr);
        weiter();
      } else if (e.key === 'Escape') beenden();
      else return;
    } else {
      const a = TB.welche(e, ['zurueck', 'vor', 'anfang', 'drehen']);
      if (a === 'zurueck') zurueck();
      else if (a === 'vor') vorwaerts();
      else if (a === 'anfang') geheZu([]);
      else if (a === 'drehen') dreh = !dreh;
      else return;
    }
    e.preventDefault();
  }
  const letzterGegnerzug = $derived.by(() => {
    if (!karte?.weg.length) return '';
    const d = O.replay(karte.weg.slice(0, -1));
    return san(karte.weg.at(-1)!, d.pos);
  });
  const loesungText = $derived(karte ? karte.loesung.map((u) => san(u, O.replay(karte.weg).pos)).join(', ') : '');
</script>

<svelte:window onkeydown={keys} />

<OppBrett {kopf}>
  {#snippet brett()}
    <div class="tr-m brett">
      <Board
        pos={brettStand.pos}
        orientation={(meine === 'white') !== dreh ? 'white' : 'black'}
        {lastMove}
        {shapes}
        interactive={ueben ? !!frage : bereit}
        toene
        onmove={aufBrett}
        ontarget={(sq) => { if (frage && trSettings.oneClick) { const u = einKlickZug(frage, sq, karte?.loesung); if (u) antworten(u); } }}
        inputZiel={eingabeEl}
      />
      {#if ueben}
        <div class="unter"><div class="eingabe" bind:this={eingabeEl}></div></div>
      {:else}
        <NavKachel
          bind:eingabe={eingabeEl}
          anfang={() => geheZu([])}
          {zurueck}
          vor={vorwaerts}
          drehen={() => (dreh = !dreh)}
          analyse={() => openInAnalysis(START, st.weg, st.weg.length, '', meine === 'black')}
          editor={() => openInEditor(meine, st.sans)}
          menue={[
            { icon: 'export', text: t('vb.pgn'), aus: !plan.baum.length, tun: pgnSpeichern },
            { icon: 'del', text: t('vb.reset'), tun: zuruecksetzen },
          ]}
          pfad={linie(st.weg)}
          zuege={st.weg}
        />
      {/if}
    </div>
  {/snippet}

  <Menu label={t('vb.titel')} oben>
    <label class="schalter">{t('vb.min', { name: acc.name })}
      <select value={v.min} onchange={(e) => { beenden(); setze({ ...v, min: +e.currentTarget.value, zeit: Date.now() }); }}>
        {#each V.MIN_WAHL as m (m)}<option value={m}>{t(m === 1 ? 'vb.ab1' : 'vb.abN', { n: m })}</option>{/each}
      </select>
    </label>
    <label class="schalter" title={t('gg.gewT')}><input type="checkbox" bind:checked={s.gewichtet} onchange={onsave} /> {t('gg.gew')}</label>
  </Menu>

  {#if ueben}
    <div class="balken"><div class="spur"><div style:width="{gesamt ? (100 * (gesamt - rest.length)) / gesamt : 100}%"></div></div><span class="klein">{gesamt - rest.length} / {gesamt}</span></div>
    {#if karte}
      <div class="aufgabe">
        {#if fertig}
          <div class="gross {ergebnis === 'richtig' ? 'ok' : 'falsch'}">{ergebnis === 'richtig' ? t('tr.richtig') : ergebnis === 'falsch' ? t('vb.falsch') : ''} <span class="lsg">{t('vb.deinZug')} <b>{loesungText}</b></span></div>
        {:else}
          <div class="gross">{letzterGegnerzug ? t('vb.frage', { name: acc.name, z: letzterGegnerzug }) : t('vb.frage0')}</div>
        {/if}
        <div class="knoepfe">
          {#if !fertig}
            <button disabled={!frage} title={t('tr.hintT')} onclick={() => (hinweis = (hinweis + 1) % 3)}>{t('tr.hint')}</button>
            <button disabled={!frage} title={t('tr.loesT')} onclick={() => antworten('')}>{t('tr.loesZeigen')}</button>
          {:else if ergebnis !== 'richtig'}
            <button class="primary" title={t('tr.weiterT')} onclick={weiter}>{t('tr.weiterL')}</button>
          {/if}
          <button class="ende" onclick={beenden}>{t('vb.beenden')}</button>
        </div>
      </div>
    {:else}
      <div class="leit"><b>{gesamt}</b><span>{t(fehler === 0 ? 'vb.fertig0' : fehler === 1 ? 'vb.fertig1' : 'vb.fertigN', { n: fehler })}</span></div>
      <button class="primary haupt" onclick={beenden}>{t('vb.zurueck')}</button>
      <button onclick={starten}>{t('vb.nochmal')}</button>
    {/if}
  {:else}
    <div class="seitenwahl">
      <button class:primary={meine === 'white'} onclick={() => seite('white')}>{t('vb.duWeiss')}</button>
      <button class:primary={meine === 'black'} onclick={() => seite('black')}>{t('vb.duSchwarz')}</button>
    </div>
    {#if !bereit}
      <p class="muted">{t('tr.loading')}</p>
    {:else}
      {#if uebbar.length}
        <div class="leit"><b>{uebbar.length - offen.length}</b><span>{t('vb.sitzen', { n: uebbar.length })}</span></div>
        <button class="primary haupt" onclick={starten}>{offen.length ? t('vb.ueben', { n: offen.length }) : t('vb.nochmal')}</button>
      {/if}
      {#if folder.status !== 'ready'}<p class="klein">{t('gg.noFolder')} <button onclick={chooseFolder}>{t('ed.choose')}</button></p>{/if}
      {#if !zaehlung.size}<p class="klein">{t('vb.keinePartien', { name: acc.name, farbe: t(farbe === 'white' ? 'ed.white' : 'ed.black') })}</p>{/if}

      {#if meldung}<div class="meldung"><span>{meldung.text}</span> <button class="link" onclick={rueckgaengig}>{t('vb.undo')}</button></div>{/if}
      <section>
        {#if ichDran}
          <div class="zug">
            {#if mein.quelle === 'luecke'}
              <b class="fehlt">{t('vb.keinZug')}</b> <span class="klein">{t('vb.keinZugT', { name: acc.name })}</span>
            {:else}
              {t('vb.deinZug')} <b>{san(mein.loesung[0])}</b>
              <span class="klein">{mein.quelle === 'eigen' ? t('vb.nurGegen', { name: acc.name }) : t('vb.ausRep')}</span>
              {#if mein.quelle === 'eigen'}<button class="link" onclick={() => setze(V.zugEntfernen(v, key))}>{repZuege.length ? t('vb.wiederRep', { z: san(repZuege[0]) }) : t('vb.entfernen')}</button>{/if}
              {#each repZuege.slice(1) as u (u)}{#if u !== mein.loesung[0]}<button class="alt" title={t('vb.stattT', { name: acc.name })} onclick={() => spiele(u)}>{t('vb.statt', { z: san(u) })}</button>{/if}{/each}
            {/if}
          </div>
        {/if}
        {#if zeilen.length || ergaenzt.length}
          <h3>{ichDran ? t('vb.andere', { name: acc.name }) : t('gg.zuegeVon', { name: acc.name })}</h3>
          <table>
            <thead><tr><th>{t('gg.move')}</th><th class="n">{t('sp.partien')}</th><th class="n">{t('gg.share')}</th><th class="n">{t('gg.score', { name: acc.name })}</th><th></th></tr></thead>
            <tbody>
              {#each zeilen.slice(0, 12) as z (z.u)}
                {@const drin = ichDran ? mein.loesung[0] === z.u : z.n >= v.min || ergaenzt.includes(z.u)}
                <tr onclick={() => spiele(z.u)} class:blass={!drin}>
                  <td><button class="link" onclick={(e) => { e.stopPropagation(); spiele(z.u); }}>{zeigeSan(z.san)}</button></td>
                  <td class="n">{z.n}</td><td class="n">{Math.round(z.a * 100)} %</td><td class="n">{z.p === null ? '–' : z.p + ' %'}</td>
                  <td class="klein">{#if ichDran}{drin ? t('vb.deiner') : ''}{:else if !drin}{t('vb.selten')}{:else if ergaenzt.includes(z.u)}{t('vb.vonDir')}{/if}</td>
                </tr>
              {/each}
              {#each ergaenzt.filter((u) => !zeilen.some((z) => z.u === u)) as u (u)}
                <tr onclick={() => spiele(u)}><td><button class="link" onclick={(e) => { e.stopPropagation(); spiele(u); }}>{san(u)}</button></td><td class="n">0</td><td class="n">–</td><td class="n">–</td>
                  <td class="klein">{t('vb.vonDir')} <button class="link" onclick={(e) => { e.stopPropagation(); setze(V.gegnerZug(v, key, u, false)); }}>{t('vb.entfernen')}</button></td></tr>
              {/each}
            </tbody>
          </table>
        {:else if !ichDran}
          <p class="klein">{t('vb.ende', { name: acc.name })}</p>
        {/if}
      </section>
      <EnginePanel pos={st.pos} bind:on={sf} onplay={spieleMove} />
      {#if luecken.length}
        <section>
          <h3>{t(luecken.length === 1 ? 'vb.luecke1' : 'vb.lueckeN', { n: luecken.length })}</h3>
          <ul>
            {#each luecken.slice(0, 40) as k (k.key)}
              <li><button class:akt={k.key === key} onclick={() => geheZu(k.weg)}><span>{linie(k.weg)}</span><span class="klein" title={t('vb.wahrschT')}>{k.p ? prozText(k.p, i18n.lang === 'en') : t('vb.vonDir')}</span></button></li>
            {/each}
          </ul>
        </section>
      {:else if uebbar.length}
        <p class="klein">{t('vb.ohneLuecke', { name: acc.name })}</p>
      {/if}
    {/if}
  {/if}
</OppBrett>

<style>
  .klein { font-size: 12.5px; color: var(--muted); }
  .seitenwahl, .knoepfe { display: flex; flex-wrap: wrap; gap: 8px; }
  .haupt { width: 100%; padding: 12px; font-size: 16px; font-weight: 600; }
  .leit { margin-top: 8px; }
  h3 { font-size: 13.5px; margin: 8px 0 4px; }
  .link { border: none; background: none; padding: 0; font: inherit; color: var(--accent); text-align: left; }
  .meldung { padding: 6px 8px; border-radius: 6px; background: var(--accent-soft); font-size: 13.5px; }
  .zug { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; font-size: 15px; }
  .alt { padding: 1px 8px; font-size: 12.5px; }
  .fehlt { color: var(--error); }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th { text-align: left; font-size: 12px; color: var(--muted); padding: 3px 6px; }
  td { padding: 4px 6px; border-top: 1px solid var(--line); }
  tbody tr { cursor: pointer; }
  tbody tr:hover td { background: var(--accent-soft); }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  td .link { font-weight: 600; }
  .blass td .link { color: var(--muted); font-weight: 400; }
  ul { list-style: none; margin: 0; padding: 0; }
  li button { display: flex; justify-content: space-between; gap: 16px; width: 100%; padding: 6px; border: none; border-top: 1px solid var(--line); border-radius: 0; background: none; text-align: left; font-size: 13.5px; }
  li button:hover, li button.akt { background: var(--accent-soft); }
  li .klein { white-space: nowrap; }
  .balken { display: flex; align-items: center; gap: 8px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .spur { flex: 1; height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .spur div { height: 100%; background: #2e7d32; transition: width 0.3s; }
  .aufgabe { display: flex; flex-direction: column; gap: 16px; }
  .gross { font-size: 20px; line-height: 1.4; }
  .gross.ok { color: #2e7d32; }
  .gross.falsch { color: #c62828; }
  .gross .lsg { color: var(--text); }
  .knoepfe .ende { margin-left: auto; border-color: transparent; background: none; color: var(--muted); }
  .unter { display: flex; justify-content: flex-end; }
  .eingabe { flex: 0 1 240px; }
  .eingabe:empty { display: none; }
  .schalter { display: flex; align-items: center; gap: 8px; }
  @media (min-width: 1001px) { section { flex: none; } }
  @media (max-width: 700px) {
    li button { padding: 10px 6px; }
    td { padding: 8px 6px; }
    .knoepfe button { flex: 1 1 0; min-height: 44px; }
    .aufgabe { gap: 8px; }
  }
</style>

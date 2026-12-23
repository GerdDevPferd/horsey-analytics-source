<script lang="ts">
  import { istAktiv } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import { sichereUrl } from '../lib/sicher';
  import * as TB from '../lib/tasten.svelte';
  // Trainer › Endspiele wie im alten Programm (endspiele_html, ENDSPIEL_JS, sp_*/es_*): verschenkte Endspiele aus deinen
  // Partien gegen Stockfish nachspielen; Stand per Tablebase/Stockfish mit Kipp-Anzeige, Hinweis in drei Stufen,
  // eigene Schwierigkeit (7 Stufen), Filter Steine/Art/Sortierung.
  import { onDestroy, type Snippet } from 'svelte';
  import { normalizeMove } from 'chessops/chess';
  import { parseUci, makeUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { beiLernstandWechsel } from '../lib/durchSpeicher.svelte';
  import { names } from '../lib/gamesRun.svelte';
  import { Engine } from '../lib/engine';
  import * as ES from '../lib/endgames';
  import * as FP from '../lib/fremdePartien';
  import * as B from '../lib/batch.svelte';
  import * as TK from '../lib/tactics';
  import * as SCH from '../lib/endspielSchule';

  let { vorne, kapitel = '', onKapitelWeg }: { vorne?: Snippet; kapitel?: string; onKapitelWeg?: () => void } = $props();
  const en = $derived(i18n.lang === 'en');
  const kapName = $derived(SCH.KAPITEL.find((k) => k.id === kapitel)?.titel[en ? 'en' : 'de'] ?? '');
  let d = $state.raw<ES.EsData>({ partien: {}, aufgaben: {}, geloescht: [] });
  let ich = $state('');
  let spiel = $state.raw<ES.Spiel | null>(null);
  let st = $state.raw<ES.Stand | null>(null);
  let denkt = $state(false);
  let dreh = $state(false);
  let meldung = $state('');
  let zeich = $state<{ h: number; shapes: DrawShape[] }>({ h: 0, shapes: [] });
  let lageHtml = $state('');
  let geladen = $state(false);

  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('es-' + k);
      localStorage.setItem('es-' + k, v);
    } catch {}
    return null;
  };
  let fSteine = $state(Number(LS('steine') ?? 0));
  let fArt = $state(LS('art') ?? '');
  let fSort = $state<'leicht' | 'schwer' | 'datum'>((LS('sort') as 'leicht') ?? 'leicht');

  let engine: Engine | null = null;
  const ev: ES.Ev = async (...a) => {
    engine ??= new Engine();
    await engine.whenReady();
    return engine.evalOnce(...a);
  };
  onDestroy(() => engine?.destroy());

  const esc = (x: string) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const ichName = $derived(ich || (en ? 'You' : 'Du'));
  const alle = $derived(ES.liste(d, ichName, en));
  const artZahl = $derived.by(() => {
    const z: Record<string, number> = {};
    for (const a of alle) z[a.kurz] = (z[a.kurz] ?? 0) + 1;
    return z;
  });
  const GG = $derived(en ? ' vs ' : ' gegen ');
  const artOptionen = $derived.by(() => {
    const keys = Object.keys(artZahl).sort((x, y) => artZahl[y] - artZahl[x] || x.localeCompare(y));
    const lb = Math.max(0, ...keys.map((k) => k.indexOf(GG)));
    return keys.map((k) => {
      const i = k.indexOf(GG);
      return { k, text: (i < 0 ? k : ' '.repeat(lb - i) + k) + ` (${artZahl[k]})` };
    });
  });
  const steineMax = $derived(Math.max(7, ...alle.map((a) => a.steine || 0)));
  const artWert = $derived(artZahl[fArt] ? fArt : '');
  const reihe = $derived.by(() => {
    const l = alle.filter((a) => (!fSteine || a.steine <= fSteine) && (!artWert || a.kurz === artWert) && (!kapitel || SCH.kapitelVon(a.fen) === kapitel));
    if (fSort === 'leicht') l.sort((x, y) => x.stufe - y.stufe || x.schwer - y.schwer);
    else if (fSort === 'schwer') l.sort((x, y) => y.stufe - x.stufe || y.schwer - x.schwer);
    return l;
  });
  const akt = $derived(st ? (alle.find((x) => x.id === st!.endspiel) ?? null) : null);
  const stufen = $derived(en ? ['very easy', 'easy', 'fairly easy', 'medium', 'fairly hard', 'hard', 'very hard'] : ['sehr leicht', 'leicht', 'eher leicht', 'mittel', 'eher schwer', 'schwer', 'sehr schwer']);
  const GRUND = $derived<Record<string, string>>({
    matt: t('es.g.matt'),
    patt: t('es.g.patt'),
    wiederholung: t('es.g.wdh'),
    '50': t('es.g.f50'),
    '20': t('es.g.f20'),
    material: t('es.g.mat'),
    aufgegeben: t('es.g.auf'),
    koenig_allein: t('es.g.allein'),
  });

  async function laden() {
    d = await ES.loadEndgames();
    ich = (await names()).lichess;
    spiel = await ES.loadSpiel();
    if (spiel && !d.aufgaben[spiel.endspiel]) spiel = null;
    geladen = true;
    if (spiel) await aktualisieren();
    weiter();
  }
  laden();

  beiLernstandWechsel(async () => (d = await ES.loadEndgames()));

  async function speichernD() {
    const x = { ...d };
    await ES.saveEndgames(x);
    d = x;
  }

  /** sp_stand + _sp_abschluss */
  async function aktualisieren() {
    if (!spiel) {
      st = null;
      return;
    }
    const s = { ...spiel, zuege: [...spiel.zuege] };
    const r = await ES.stand(s, d, ev);
    if (ES.abschluss(s, d)) await speichernD();
    spiel = s;
    await ES.saveSpiel(s);
    st = r;
    lageHolen();
  }

  function weiter() {
    if (st && st.endspiel && !st.ergebnis && !st.dranIch && !denkt) engineZug(false);
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!st || !spiel || !st.dranIch || denkt) return;
    meldung = '';
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(st.pos, m);
    if (!st.pos.isLegal(nm)) {
      meldung = t('es.ungueltig');
      return;
    }
    zeich = { h: 0, shapes: [] };
    spiel = { ...spiel, zuege: [...spiel.zuege, makeUci(nm)] };
    await aktualisieren();
    weiter();
  }

  /** sp_engine; mich = Stockfish zieht für dich */
  async function engineZug(mich: boolean) {
    if (!st || !spiel || st.ergebnis) return;
    if (st.dranIch !== mich) return;
    denkt = true;
    try {
      const r = await ev(st.fen, ES.ES_ZEIT);
      if (r.best && spiel) spiel = { ...spiel, zuege: [...spiel.zuege, r.best] };
    } catch (ex) {
      meldung = 'Engine: ' + String(ex);
    }
    denkt = false;
    await aktualisieren();
  }

  async function sfFuerMich() {
    if (!st || st.ergebnis || !st.dranIch || denkt) return;
    zeich = { h: 0, shapes: [] };
    await engineZug(true);
    weiter();
  }

  async function starten(id: string) {
    denkt = false;
    dreh = false;
    meldung = '';
    zeich = { h: 0, shapes: [] };
    const s = await ES.neu(d, id, ev);
    if (!s) {
      meldung = t('es.nichtGefunden');
      return;
    }
    await speichernD();
    spiel = s;
    await aktualisieren();
    weiter();
  }

  async function zuruecknehmen() {
    if (denkt || !spiel) return;
    const s = { ...spiel, zuege: [...spiel.zuege] };
    ES.zurueck(s);
    spiel = s;
    zeich = { h: 0, shapes: [] };
    await aktualisieren();
  }

  async function aufgeben() {
    if (!spiel || spiel.ergebnis) return;
    const s = { ...spiel, ergebnis: spiel.ich === 'w' ? '0-1' : '1-0', grund: 'aufgegeben' };
    spiel = s;
    await aktualisieren();
  }

  async function hinweis() {
    if (!st || st.ergebnis || !st.dranIch || denkt) return;
    const h = zeich.h;
    if (h === 2) {
      zeich = { h: 0, shapes: [] };
      return;
    }
    const fen = st.fen;
    const r = await ES.hinweis(fen, st.ich, ev);
    if (!st || st.fen !== fen) return;
    if ('fehler' in r) {
      meldung = r.fehler;
      return;
    }
    if (h === 1 && r.zuege.length) {
      zeich = {
        h: 2,
        shapes: r.zuege.map((u) => {
          const m = parseUci(u) as NormalMove;
          // Rochade (König schlägt Turm) als Königszug zeigen
          const p = st!.pos.board.get(m.from);
          let to = u.slice(2, 4);
          if (p?.role === 'king' && st!.pos.board.get(m.to)?.role === 'rook' && st!.pos.board.get(m.to)?.color === p.color) to = ((m.to & 7) > (m.from & 7) ? 'g' : 'c') + u[1];
          return { orig: u.slice(0, 2) as Key, dest: to as Key, brush: 'blue' };
        }),
      };
    } else if (r.von.length) zeich = { h: 1, shapes: r.von.map((v) => ({ orig: v as Key, brush: 'blue' })) };
  }

  async function zurAnalyse() {
    if (!st) return;
    await openInAnalysis(st.start, st.zuege, st.zuege.length, '', st.ich === 'b');
  }

  // ---------------- Stand der Stellung; Kippen fällt auf
  const RANG = { gewinn: 2, remis: 1, verlust: 0 };
  let lageFen = '';
  let lageSpiel = '';
  let lageVorher: ES.Lage['lage'] | null = null;
  let kippText = '';
  async function lageHolen() {
    const s = st;
    if (!s || !s.endspiel || s.grund === 'aufgegeben') {
      lageHtml = '';
      lageFen = '';
      return;
    }
    const sp = s.endspiel + '|' + s.start;
    if (sp !== lageSpiel) {
      lageSpiel = sp;
      lageVorher = null;
      kippText = '';
    }
    if (s.fen === lageFen) return;
    lageFen = s.fen;
    const fen = s.fen;
    const r = await ES.lage(fen, s.ich, ev, ES.brett(spiel!).hist);
    if (fen !== lageFen || r.fehler || !r.lage) return;
    const LN = { gewinn: t('es.gewinn'), remis: t('es.remisL'), verlust: t('es.verlust') };
    if (lageVorher && r.lage !== lageVorher)
      kippText =
        (RANG[r.lage] < RANG[lageVorher] ? '<span class="kipp">' + t('es.kippt', { n: LN[r.lage], a: LN[lageVorher] }) : '<span class="kipp gut">' + t('es.gerettet', { n: LN[r.lage] })) + '</span>';
    lageVorher = r.lage;
    lageHtml =
      esc(t('es.lage')) +
      `: <span class="lg ${r.lage}">${esc(LN[r.lage])}</span><span class="klein">` +
      (r.quelle === 'tablebase' ? esc(t('es.tb')) : r.quelle === 'stockfish' ? esc(t('es.sf')) + (r.wert ? ' ' + esc(r.wert) : '') : '') +
      '</span>' +
      kippText;
  }

  // ---------------- Liste
  async function suchen() {
    if (B.job.kind === 'endgames') {
      B.cancel();
      return;
    }
    await B.runEndgames((x) => (d = x));
  }
  // fremde Partien (Leons Liste 22): beide Seiten, die ein gewonnenes/remises Endspiel verschenkt haben
  let pgnMeldung = $state('');
  async function pgnSuchen(e: Event) {
    const fs = [...((e.target as HTMLInputElement).files ?? [])];
    if (!fs.length) return;
    const partien = (await Promise.all(fs.map((f) => f.text()))).flatMap((x) => FP.lesePgn(x));
    pgnMeldung = t('tk.pgnN', { n: partien.length });
    if (!partien.length) return;
    const eintraege = partien.flatMap((p) => [
      { ...FP.alsEintrag(p, 'white'), ichName: p.weiss },
      { ...FP.alsEintrag(p, 'black'), ichName: p.schwarz },
    ]);
    await B.runEndgames((x) => (d = x), eintraege);
  }
  async function entfernen(id: string) {
    const x = { ...d, aufgaben: { ...d.aufgaben }, geloescht: [...d.geloescht], papierkorb: { ...(d.papierkorb ?? {}) } };
    ES.loeschen(x, id);
    await ES.saveEndgames(x);
    d = x;
  }
  async function stufe(delta: number) {
    const a = akt;
    if (!a) return;
    const n = Math.max(0, Math.min(6, a.stufe + delta));
    if (n === a.stufe) return;
    const x = { ...d, aufgaben: { ...d.aufgaben, [a.id]: { ...d.aufgaben[a.id] } } };
    ES.stufeSetzen(x, a.id, n);
    await ES.saveEndgames(x);
    d = x;
  }
  function naechstes() {
    const id = st?.endspiel;
    const R = reihe.map((a) => a.id);
    const i = id ? R.indexOf(id) : -1;
    const n = R.filter((x) => x !== id);
    if (!n.length) {
      if (id) starten(id);
      return;
    }
    let k = i < 0 ? 0 : i + 1;
    if (k >= R.length) {
      meldung = t('es.ende');
      k = 0;
    }
    let z = R[k];
    if (z === id) z = R[(k + 1) % R.length];
    starten(z);
  }
  async function loeschenAkt() {
    if (!st) return;
    const id = st.endspiel;
    const R = reihe.map((a) => a.id);
    const i = R.indexOf(id);
    await entfernen(id);
    const R2 = reihe.map((a) => a.id);
    const z = R2.length ? R2[Math.min(Math.max(i, 0), R2.length - 1)] : null;
    if (z) starten(z);
    else {
      spiel = null;
      st = null;
      await ES.saveSpiel(null);
    }
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    const a = TB.welche(e, ['rueckgaengig', 'esStockfish', 'esNochmal', 'hinweis', 'esAufgeben', 'weiter', 'loeschen', 'esSchwerer', 'esLeichter', 'drehen', 'analyse']);
    const fertig = !!st?.ergebnis;
    const weiter = a === 'weiter' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey);
    if (a === 'rueckgaengig') {
      e.preventDefault();
      zuruecknehmen();
    } else if (a === 'esStockfish') {
      e.preventDefault();
      sfFuerMich();
    } else if (a === 'esNochmal') {
      e.preventDefault();
      if (st) starten(st.endspiel);
    } else if (a === 'hinweis') {
      e.preventDefault();
      hinweis();
    } else if (a === 'esAufgeben' && !fertig) {
      e.preventDefault();
      aufgeben();
    } else if (fertig && weiter) {
      e.preventDefault();
      naechstes();
    } else if (fertig && a === 'loeschen') {
      e.preventDefault();
      loeschenAkt();
    } else if (a === 'esSchwerer') {
      e.preventDefault();
      stufe(1);
    } else if (a === 'esLeichter') {
      e.preventDefault();
      stufe(-1);
    } else if (a === 'drehen') dreh = !dreh;
    else if (a === 'analyse') zurAnalyse();
  }

  const datum = (z: number) => (z ? new Date(z).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const statusText = $derived.by(() => {
    if (!st) return { txt: t('es.start'), kl: '' };
    if (st.ergebnis) {
      const p = st.ergebnis === '1/2-1/2' ? 0.5 : (st.ergebnis === '1-0') === (st.ich === 'w') ? 1 : 0;
      let txt = (p === 1 ? t('es.sieg') : p === 0.5 ? t('es.remis') : t('es.verl')) + ' (' + st.ergebnis.replace('1/2-1/2', '½–½') + (GRUND[st.grund] ? ', ' + GRUND[st.grund] : '') + ')';
      const kl = (st.ziel !== undefined ? p < st.ziel : p === 0) ? 'verloren' : 'ende';
      if (st.ziel !== undefined) txt += ' · ' + (p >= st.ziel ? t('es.ok') : t('es.nein'));
      return { txt, kl };
    }
    if (denkt || !st.dranIch) return { txt: t('es.denkt'), kl: '' };
    return { txt: t('es.dran') + (st.schach ? t('es.schach') : ''), kl: '' };
  });
  const zugZeilen = $derived.by(() => {
    if (!st) return [];
    const teile = st.start.split(' ');
    const weissStart = teile[1] !== 'b';
    let nr = +(teile[5] || 1);
    const zeilen: { nr: string; z: string[] }[] = [];
    st.sans.forEach((z, i) => {
      const w = weissStart ? i % 2 === 0 : i % 2 === 1;
      if (w || i === 0) zeilen.push({ nr: nr + (w ? '.' : '…'), z: w ? [] : [''] });
      zeilen[zeilen.length - 1].z.push(zeigeSan(z));
      if (!w) nr++;
    });
    return zeilen;
  });
  let zuegeEl = $state<HTMLDivElement>();
  $effect(() => {
    void zugZeilen;
    if (zuegeEl) zuegeEl.scrollTop = 1e6;
  });
  const orientation = $derived<'white' | 'black'>((st?.ich === 'b') !== dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    const m = st?.letzter;
    return m ? [m.slice(0, 2), m.slice(2, 4)] : undefined;
  });
  const standText = $derived(
    d.zeit ? t('es.zuletzt', { d: TK.zeitText(d.zeit, en), n: Object.keys(d.partien).length }) : '',
  );
</script>

<svelte:window onkeydown={onKey} />

<div class="ed">
  <!-- Leon 19.12.: Kopfzeile rechts neben dem Brett, damit das Brett oben steht wie in den anderen Trainer-Reitern -->
  <div class="kopf">
    {@render vorne?.()}
    {#if kapitel}<span class="kap-chip" title={t('esk.kapFilterT')}>{t('esk.kapFilter', { k: kapName })} <button aria-label="×" onclick={() => onKapitelWeg?.()}>×</button></span>{/if}
    <button class:primary={B.job.kind !== 'endgames'} title={t('es.suchenT')} disabled={B.job.busy && B.job.kind !== 'endgames'} onclick={suchen}>{B.job.kind === 'endgames' ? t('pg.cancel') : t('es.suchen')}</button>
    <span class="klein">{B.job.error && !B.job.busy ? B.job.error : B.job.kind === 'endgames' ? B.job.text : pgnMeldung || standText}</span>
    <Mehr speicher="es-mehr" abweichend={[!!fSteine && `${t('es.steine')} ≤ ${fSteine}`, !!artWert && `${t('es.art')}: ${artOptionen.find((o) => o.k === artWert)?.text ?? artWert}`, fSort !== 'leicht' && `${t('es.sort')}: ${t(fSort === 'schwer' ? 'es.sortSchwer' : 'es.sortDatum')}`]}>
    <div class="weitere">
    <label title={t('es.steineT')}>{t('es.steine')}
      <select bind:value={fSteine} onchange={() => LS('steine', String(fSteine))}>
        <option value={0}>{t('tr.alle')}</option>
        {#each Array.from({ length: steineMax - 2 }, (_, i) => i + 3) as n}<option value={n}>≤ {n}</option>{/each}
      </select>
    </label>
    <label title={t('es.artT')}>{t('es.art')}
      <select class="mono" value={artWert} onchange={(e) => { fArt = e.currentTarget.value; LS('art', fArt); }}>
        <option value="">{t('tr.alle')}</option>
        {#each artOptionen as o}<option value={o.k}>{o.text}</option>{/each}
      </select>
    </label>
    <label>{t('es.sort')}
      <select bind:value={fSort} onchange={() => LS('sort', fSort)}>
        <option value="leicht">{t('es.sortLeicht')}</option>
        <option value="schwer">{t('es.sortSchwer')}</option>
        <option value="datum">{t('es.sortDatum')}</option>
      </select>
    </label>
    <label class="button" title={t('es.pgnT')}>{t('tk.importP')}<input type="file" accept=".pgn" multiple hidden onchange={pgnSuchen} disabled={B.job.busy} /></label>
    </div>
    </Mehr>
  </div>
  <div class="ed-l kasten es-liste">
    {#if !geladen}
      <div class="klein">{t('tr.loading')}</div>
    {:else if !alle.length}
      <div class="klein">{t('es.keine')}</div>
    {:else if !reihe.length}
      <div class="klein">{t('es.keineF')}</div>
    {:else}
      <table>
        <thead><tr><th>{t('es.datum')}</th><th>{t('es.mat2')}</th><th>{t('es.zielS')}</th><th title={t('es.schwer')}>◆</th><th title={t('es.bilanz')}>✓</th><th></th></tr></thead>
        <tbody>
          {#each reihe as a (a.id)}
            {@const sp = '♔ ' + a.weiss + ' – ♚ ' + a.schwarz}
            <tr class="es-z" class:akt={a.id === st?.endspiel} onclick={(e) => { if (!(e.target as HTMLElement).closest('a,.x')) starten(a.id); }}>
              <td>{#if sichereUrl(a.link)}<a href={sichereUrl(a.link)} target="_blank" rel="noopener" title={sp}>{datum(a.zeit)}</a>{:else}<span title={sp}>{datum(a.zeit)}</span>{/if}<br /><span class="klein">{a.tempo}</span></td>
              <td>{a.art}<br /><span class="klein">{a.material} · {a.steine}</span></td>
              <td><b>{a.soll}</b><br /><span class="klein">{t('es.inPartie')}: {a.ist}</span></td>
              <td class="st" class:eigen={a.eigen} title={t('es.schwer') + ': ' + stufen[a.stufe] + (a.eigen ? ' (' + t('es.eigenS') + ')' : '')}><b>{a.stufe + 1}</b><span class="klein">/7</span></td>
              <td>{#if a.versuche}<span class={a.letztes === 'ja' ? 'ok' : 'nein'}>{a.geschafft}/{a.versuche}</span>{:else}–{/if}</td>
              <td><span class="x" role="button" tabindex="-1" title={t('es.loe')} onclick={() => entfernen(a.id)} onkeydown={() => {}}>×</span></td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
  <div class="ed-m">
    <div class="brett">
      {#if st}
        <Board pos={st.pos} {orientation} {lastMove} shapes={zeich.shapes} interactive={st.dranIch && !denkt} toene onmove={ziehen} />
      {:else}
        <div class="leer-brett"></div>
      {/if}
    </div>
    {#if meldung}<div class="meldung">{meldung}</div>{/if}
  </div>
  <div class="ed-r">
    <div class="kasten">
      <div class="sp-status {statusText.kl}">{statusText.txt}</div>
      {#if st}
        <div class="klein">
          {t('es.du')} {st.ich === 'w' ? t('ed.white') : t('ed.black')} · {t('es.voll')}
          {#if akt}<br />{t('es.ziel')}: <b>{st.ziel === 1 ? t('es.gew') : t('es.rem')}</b> ({t('es.inPartie')}: {akt.ist}; {t('es.gespielt')}: {zeigeSan(akt.gespielt)}){/if}
        </div>
      {/if}
      <div class="es-lage">{@html lageHtml}</div>
      {#if st?.ergebnis}
        <div class="es-ende">
          <button class="primary" title={t('es.weiterT')} onclick={naechstes}>{t('es.weiter')}</button>
          <button title={t('es.nochmalT')} onclick={() => st && starten(st.endspiel)}>{t('es.nochmal')}</button>
          <button class="ikon" title={t('es.loeT')} aria-label={t('es.loeT')} onclick={loeschenAkt}><Icon name="del" /></button>
        </div>
      {/if}
      {#if akt}
        <div class="es-stufe">
          <span class="klein">{t('es.schwer')}</span>
          <button title={t('es.runterT')} disabled={akt.stufe <= 0} onclick={() => stufe(-1)}>−</button>
          <span class="s-wert"><b>{'◆'.repeat(akt.stufe + 1)}</b>{'◇'.repeat(6 - akt.stufe)}<br /><span class="klein">{akt.stufe + 1}/7 · {stufen[akt.stufe]}{akt.eigen ? '' : ' (' + t('es.autoS') + ')'}</span></span>
          <button title={t('es.hochT')} disabled={akt.stufe >= 6} onclick={() => stufe(1)}>+</button>
        </div>
      {/if}
    </div>
    <div class="kasten sp-knoepfe">
      <button class="ikon" title={t('es.zurT')} aria-label={t('es.zurT')} disabled={!st || !st.zuege.length || !!st.ergebnis} onclick={zuruecknehmen}><Icon name="undo" /></button>
      <button title={t('es.hintT')} disabled={!st || !!st.ergebnis || !st.dranIch || denkt} onclick={hinweis}>{t('tr.hint')}</button>
      <button title={t('es.sfT')} disabled={!st || !!st.ergebnis || !st.dranIch || denkt} onclick={sfFuerMich}>Stockfish</button>
      <button title={t('es.aufT')} disabled={!st || !!st.ergebnis} onclick={aufgeben}>{t('es.aufgeben')}</button>
      <button title={t('es.nochmalT')} disabled={!st} onclick={() => st && starten(st.endspiel)}>{t('es.nochmal')}</button>
      <button class="ikon" title={t('es.drehT')} aria-label={t('es.drehT')} onclick={() => (dreh = !dreh)}><Icon name="flip" /></button>
      <button class="ikon" title={t('es.anT')} aria-label={t('es.anT')} disabled={!st} onclick={zurAnalyse}><Icon name="brett" /></button>
    </div>
    <div class="kasten sp-zuege" bind:this={zuegeEl}>
      {#each zugZeilen as zl, i}
        <div><span class="nr">{zl.nr}</span>{#each zl.z as z, j}<span class="z" class:letzt={i === zugZeilen.length - 1 && j === zl.z.length - 1}>{z}</span>{/each}</div>
      {/each}
    </div>
  </div>
</div>

<style>
  .weitere { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; }
  .kopf { display: flex; gap: 6px 10px; align-items: center; flex-wrap: wrap; min-height: 32px; white-space: nowrap; margin-bottom: 8px; font-size: 13px; }
  .kap-chip { display: inline-flex; align-items: center; gap: 4px; background: rgba(47, 111, 214, 0.15); border-radius: 12px; padding: 2px 4px 2px 10px; }
  .kap-chip button { border: none; background: none; padding: 0 4px; cursor: pointer; font-size: 14px; }
  .kopf select { font: inherit; font-size: 13px; width: auto; }
  .kopf select.mono { font-family: Consolas, 'Cascadia Mono', monospace; font-size: 12.5px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .kopf > .klein { order: 1; }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto 300px minmax(260px, 1fr); grid-template-rows: auto 1fr; gap: 10px 26px; align-items: start; justify-content: start; }
  .ed > .kopf { grid-column: 2 / 4; grid-row: 1; margin-bottom: 0; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .ed > .ed-m { grid-column: 1; grid-row: 1 / 3; }
  .ed > .ed-l { grid-column: 2; grid-row: 2; }
  .ed > .ed-r { grid-column: 3; grid-row: 2; }
  .kasten { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
  .ed-r .kasten { overflow-wrap: anywhere; }
  td:first-child, th:first-child { white-space: nowrap; }
  .ed-l { width: 300px; flex: none; max-height: calc(var(--vh) - 150px); overflow: auto; }
  .ed-m { order: -3; flex: none; display: flex; flex-direction: column; gap: 6px; }
  .brett { width: var(--fit); min-width: 280px; }
  .meldung { font-size: 13px; color: #c62828; }
  .ed-r { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 8px; max-height: calc(var(--vh) - 150px); }
  table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
  td, th { padding: 3px 4px; border-bottom: 1px solid rgba(128, 128, 128, 0.2); text-align: left; vertical-align: top; }
  tr.es-z { cursor: pointer; }
  tr.es-z:hover td { background: rgba(47, 111, 214, 0.12); }
  tr.akt td { background: rgba(47, 111, 214, 0.22); }
  .ok { color: #2e7d32; font-weight: 600; }
  .nein { color: #c62828; }
  .x { cursor: pointer; color: #999; padding: 0 4px; }
  .x:hover { color: #c62828; }
  .st { letter-spacing: 1px; white-space: nowrap; }
  .st b { color: #e65100; }
  .eigen { color: #2f6fd6; }
  .sp-status { font-size: 16px; font-weight: 600; min-height: 22px; }
  .sp-status.ende { color: #2e7d32; }
  .sp-status.verloren { color: #c62828; }
  .es-lage { margin-top: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
  .es-lage :global(.lg) { font-weight: 700; padding: 2px 10px; border-radius: 12px; color: #fff; }
  .es-lage :global(.lg.gewinn) { background: #2e7d32; }
  .es-lage :global(.lg.remis) { background: #757575; }
  .es-lage :global(.lg.verlust) { background: #c62828; }
  .es-lage :global(.kipp) { font-weight: 600; color: #c62828; animation: es-blink 0.6s ease-in-out 4; }
  .es-lage :global(.kipp.gut) { color: #2e7d32; }
  .es-lage :global(.klein) { font-size: 12.5px; color: var(--muted); }
  @keyframes es-blink { 50% { opacity: 0.25; } }
  .es-ende { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
  .es-stufe { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
  .es-stufe button { padding: 1px 9px; }
  .s-wert { min-width: 120px; text-align: center; font-size: 13px; line-height: 1.3; }
  .sp-knoepfe { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .sp-zuege { flex: 1 1 0; min-height: 60px; overflow: auto; font-size: 14px; line-height: 1.75; font-variant-numeric: tabular-nums; }
  .sp-zuege .nr { color: #888; display: inline-block; min-width: 30px; }
  .sp-zuege .z { display: inline-block; min-width: 64px; }
  .sp-zuege .z.letzt { font-weight: 700; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 900px) { .ed { display: flex; flex-direction: column; } .ed > .kopf { order: -1; } .ed-l { width: auto; } .brett { width: min(var(--brett), 92vw); } }
  /* Handy (Leon 15.12.): Liste kurz und scrollbar, Brett bildschirmbreit */
  @media (max-width: 700px) { .ed { gap: 8px; align-items: stretch; } .ed-l { max-height: 32vh; } .ed-m { align-items: center; } .ed-r { min-width: 0; max-height: none; } .brett { width: var(--brett-fit); min-width: 0; } }
</style>

<script lang="ts">
  import { adresse, url } from '../lib/adressen';
  import { istAktiv } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import { imRating } from '../lib/lc';
  import KeinOrdner from '../lib/KeinOrdner.svelte';
  import NavKachel from '../lib/NavKachel.svelte';
  import { schritt } from '../lib/verlauf.svelte';
  import { einreihen, starte, wartendStreichen } from '../lib/prozesse.svelte';
  import * as TB from '../lib/tasten.svelte';
  import Icon from '../lib/Icon.svelte';
  // Repertoire › Stellungen wie im alten Programm (seite_stellungen/ST_JS): Kategorien Neue | Seltene | Schwache | Fallen
  // mit Zahlen, Kopfzeile je Kategorie, Liste links (× ignorieren, ✎ Entwurf), Brett in der Mitte, rechts Stockfish,
  // Datenbank und Info mit dem Entwurf. Was man auf dem Brett zieht, wird zum Entwurf; ins Repertoire kommt erst
  // etwas mit „Übernehmen“.
  import { onMount, onDestroy, tick } from 'svelte';
  import { Chess, normalizeMove } from 'chessops/chess';
  import type { Position } from 'chessops/chess';
  import type { NormalMove, Role, Move } from 'chessops/types';
  import { parseUci, makeUci, makeSquare } from 'chessops/util';
  import { makeSan } from 'chessops/san';
  import { makeFen } from 'chessops/fen';
  import Board from '../lib/Board.svelte';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import { sfArrows, hoverArrow, repArrows } from '../lib/arrows';
  import type { EngineLine } from '../lib/engine';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import { t, zeigeSan, i18n } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { ask } from '../lib/dialog.svelte';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { run, ensureLoaded, recheck } from '../lib/gamesRun.svelte';
  import { exploreWarten, peek, NeedsLogin, explorerFilter, SPEEDS, RATINGS } from '../lib/explorer.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import { openInEditor } from '../lib/nav';
  import { openInAnalysis, lichessUrl, lineKnoten, START as A_START } from '../lib/analysis';
  import * as PS from '../lib/positions';
  import * as RA from '../lib/rare';
  import * as WK from '../lib/weak';
  import * as FA from '../lib/traps';
  import * as B from '../lib/batch.svelte';
  import { loadAll } from '../lib/repertoires';
  import type { Color, RepIndex } from '../lib/games';
  import { buildIndex } from '../lib/games';
  import Menu from '../lib/Menu.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import { message as meldeDialog } from '../lib/dialog.svelte';
  import { rbEinst, rbExtra, RB_FILTER_STD, loadBuilder, saveBuilder, builderReps, ordnerDateien, extraHinzufuegen, extraEntfernen, importInfo, filterText, TEMPI, ELOS, type RbFilter } from '../lib/builder.svelte';
  import type { LoadedRep } from '../lib/repertoires';

  type Kat = 'neu' | 'selten' | 'schwach' | 'fallen';
  const KATS: Kat[] = ['neu', 'selten', 'schwach', 'fallen'];
  interface Entry {
    key: string;
    farbe: Color;
    weg: string[];
    titel: string;
    klein: string;
    info: string;
  }
  /** Knoten des Entwurfs: fest = gehört schon zum Weg bzw. ist übernommen */
  interface DNode {
    u?: string;
    p?: number;
    k: number[];
    fest?: boolean;
  }
  interface Draft {
    knoten: DNode[];
    akt: number;
    farbe: Color;
    titel: string;
    katName: string;
  }
  interface Store {
    ignored: Record<string, { title: string; t: number; kat?: Kat; farbe?: Color }>;
  }

  // ---------------- Daten der Kategorien
  let settings = $state<PS.PosSettings>({ ...PS.DEFAULT_SETTINGS });
  let sEingabe = $state({ schwelle: 5, horizont: 1000 });
  let store = $state<Store>({ ignored: {} });
  let drafts = $state<Record<string, Draft>>({});
  let counted = $state.raw(new Map<string, PS.Counted>());
  let ahead = $state.raw(new Map<string, PS.Ahead>());
  let aheadState = $state<'idle' | 'wartet' | 'running' | 'done' | 'login' | 'error'>('idle');
  let aheadText = $state('');
  let gen = 0;
  let started = false;

  let kat = $state<Kat>('neu');
  let rare = $state.raw<(RA.RareResult & { abfragen?: number }) | null>(null);
  let rareEingabe = $state({ n: 10000, s: '0,69' });
  let rareState = $state<'idle' | 'wartet' | 'running' | 'error'>('idle');
  let rareText = $state('');
  let rareGen = 0;
  let weak = $state.raw<WK.WeakData>({ zuege: {}, enden: {} });
  let weakBasis = $state.raw<WK.Basis[]>([]);
  let wkS = $state({ loss: 10, end: 40, einheit: 'pp' as 'pp' | 'cp', lossCp: 100, endCp: -100 });
  let traps = $state.raw<FA.TrapData>({ filter: '', stellungen: {} });
  let trapPos = $state.raw<FA.OppPos[]>([]);
  let faS = $state({ share: 10, loss: 15 });

  // Repertoire des Builders (Repertoire-Dateien ▾) und seine Statistik-Grundlage ▾
  let rbIdx = $state.raw<RepIndex | null>(null);
  let rbReps = $state.raw<LoadedRep[]>([]);
  let ordner = $state.raw<{ rep: LoadedRep; farbe: Color }[]>([]);
  let wahl = $state<Record<string, boolean>>({});
  let dateienOffen = $state(false);
  let filterOffen = $state(false);
  let ohneOffen = $state(false);
  let fEingabe = $state<RbFilter>({ db: 'lichess', speeds: [], ratings: [], von: '', bis: '' });
  let ohneErg = $state<{ farbe: Color; datei: string; ziel: string | null; entfernt: number; text: string }[] | null>(null);
  let ohneLaeuft = $state(false);
  async function bauIndex() {
    await loadBuilder();
    rbReps = await builderReps();
    rbIdx = buildIndex(rbReps);
    ordner = await ordnerDateien();
    wahl = Object.fromEntries(ordner.map(({ rep, farbe }) => [rep.file.path, !rbEinst.dateien[farbe] || rbEinst.dateien[farbe]!.includes(rep.file.path)]));
    fEingabe = { ...$state.snapshot(rbEinst.filter) } as RbFilter;
  }
  const eigeneZahl = (f: Color) => {
    if (!rbIdx) return 0;
    let n = 0;
    for (const [e, z] of rbIdx[f]) if (z.size && e.split(' ')[1] === (f === 'white' ? 'w' : 'b')) n++;
    return n;
  };
  async function auswahlUebernehmen() {
    for (const f of ['white', 'black'] as Color[]) {
      const alle = ordner.filter((x) => x.farbe === f).map((x) => x.rep.file.path);
      const an = alle.filter((p) => wahl[p]);
      rbEinst.dateien[f] = an.length === alle.length ? null : an;
    }
    await saveBuilder();
    dateienOffen = false;
    await neuRechnen();
  }
  async function farbeTauschen(r: LoadedRep, farbe: Color) {
    const neu: Color = farbe === 'white' ? 'black' : 'white';
    if (neu === r.color) delete rbEinst.farbe[r.file.path];
    else rbEinst.farbe[r.file.path] = neu;
    await saveBuilder();
    await neuRechnen();
  }
  async function extraNeu(f: Color) {
    const fehler = await extraHinzufuegen(f);
    if (fehler) return meldeDialog(fehler);
    await neuRechnen();
  }
  async function extraWeg(f: Color, i: number) {
    await extraEntfernen(f, i);
    await neuRechnen();
  }
  async function filterUebernehmen(e: Event) {
    e.preventDefault();
    rbEinst.filter = { ...fEingabe, speeds: fEingabe.speeds.length ? [...fEingabe.speeds] : rbEinst.filter.speeds, ratings: fEingabe.ratings.length ? [...fEingabe.ratings] : rbEinst.filter.ratings };
    await saveBuilder();
    filterOffen = false;
    await neuRechnen();
  }
  async function neuRechnen() {
    await bauIndex();
    recount();
    startAhead();
  }
  async function ohneSelteneErstellen() {
    if (!rare) return;
    ohneLaeuft = true;
    try {
      ohneErg = await RA.ohneSelteneErstellen(rare, rbReps);
    } catch (e) {
      ohneErg = [{ farbe: 'white', datei: '', ziel: null, entfernt: 0, text: String((e as Error).message ?? e) }];
    } finally {
      ohneLaeuft = false;
    }
  }
  const umschalten = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

  const ignoredSet = $derived(new Set(Object.keys(store.ignored)));
  const en = $derived(i18n.lang === 'en');
  const fmt1 = (x: number) => x.toLocaleString(navigator.language, { maximumFractionDigits: 1 });
  const fmtE = (x: number) => (x === 0 ? '0' : x < 0.01 ? (en ? '< 0.01' : '< 0,01') : x.toLocaleString(en ? 'en' : 'de', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const fmtCp = (cp: number) => {
    const s = (cp >= 0 ? '+' : '−') + (Math.abs(cp) / 100).toFixed(2);
    return en ? s : s.replace('.', ',');
  };
  const zeit = (ms?: number) => (ms ? new Date(ms).toLocaleString(en ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' }) : '');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

  /** „1.e4 e5 2.Sf3“ wie _st_text */
  function text(ucis: string[]): string {
    const pos = Chess.default();
    const teile: string[] = [];
    for (const u of ucis) {
      const m = parseUci(u);
      if (!m || !pos.isLegal(m)) break;
      const nr = pos.fullmoves;
      teile.push((pos.turn === 'white' ? `${nr}.` : !teile.length ? `${nr}…` : '') + zeigeSan(makeSan(pos, m)));
      pos.play(m);
    }
    return teile.join(' ');
  }
  function sanNach(ucis: string[], u: string): string {
    const pos = PS.replayUci(ucis).pos;
    const m = parseUci(u);
    return m && pos.isLegal(m) ? zeigeSan(makeSan(pos, m)) : u;
  }

  function neuListe(): Entry[] {
    if (!rbIdx) return [];
    return PS.candidates(counted, ahead, rbIdx, new Set(), settings).map((c) => {
      const gesp = [...c.zuege.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, n]) => `${sanNach(c.pfad, u)} (${n}×)`);
      return {
        key: c.key, farbe: c.farbe, weg: c.pfad, titel: text(c.pfad) || t('ed.grund'),
        klein: t('ps.seenExp', { n: c.anzahl, e: fmt1(c.erwartet) }),
        info: `<p>${t('st.neuInfo', { n: c.anzahl, e: fmt1(c.erwartet) })}</p>` + (gesp.length ? `<p>${t('st.gespielt')}: ${esc(gesp.join(', '))}</p>` : '') + `<p class="klein">${t('st.fehlt')}</p>`,
      };
    });
  }
  function seltenListe(): Entry[] {
    if (!rare) return [];
    const out: Entry[] = [];
    const st = (n: number) => `${n} ${t(n === 1 ? 'st.stellung' : 'st.stellungen')}`;
    for (const f of ['white', 'black'] as Color[]) {
      const r = rare.farben[f];
      if (!r) continue;
      for (const c of r.schnitte)
        out.push({
          key: `s|${f}|${c.ucis.join(',')}`, farbe: f, weg: c.ucis, titel: text(c.ucis) || t('ed.grund'),
          klein: `≈${fmtE(c.erwartet)}× · ${st(c.darunter)}`,
          info: `<p>${t('ra.info', { N: rare.partien.toLocaleString(en ? 'en' : 'de'), e: fmtE(c.erwartet), p: Math.round(c.p1 * 100) })}</p><p>${t('ra.info2', { n: c.darunter, mv: esc(c.eigen.map(zeigeSan).join(', ')) })}</p><p class="klein">${t('ra.cand')}</p>`,
        });
      for (const g of r.luecken)
        out.push({ key: `s|${f}|${g.ucis.join(',')}`, farbe: f, weg: g.ucis, titel: text(g.ucis) || t('ed.grund'), klein: `${t('st.ohneDaten')} · ${st(g.darunter)}`, info: `<p>${t('ra.noData')}</p>` });
    }
    return out;
  }
  function schwachListe(): Entry[] {
    const cp = wkS.einheit === 'cp';
    const roh = WK.entries(weakBasis, weak, cp ? 0 : wkS.loss, cp ? 100 : wkS.end);
    const out: Entry[] = [];
    for (const w of roh) {
      if (w.kind === 'move') {
        const lossCp = (w.bestCp ?? 0) - w.cp;
        if (cp && lossCp < wkS.lossCp) continue;
        const mein = sanNach(w.weg, w.mine!);
        const best = sanNach(w.weg, w.best!);
        out.push({
          key: w.key, farbe: w.farbe, weg: w.weg, titel: (w.weg.length ? text(w.weg) + ' ' : '') + '→ ' + mein,
          klein: (cp ? `${mein}: −${fmtCp(lossCp).slice(1)}` : t('st.wkKlein', { mv: mein, loss: Math.round(w.loss) })) + ` · ${t('st.besser')} ${best}`,
          info: `<p>${t('wk.info', { mv: esc(mein), g: Math.round(w.chance), cp: fmtCp(w.cp) })}</p><p>${t('wk.info2', { mv: esc(best), g: Math.round(w.bestChance!), cp: fmtCp(w.bestCp!) })}</p><p>${t('wk.info3', { loss: Math.round(w.loss) })}</p>`,
          sort: cp ? lossCp / 10 : w.loss,
        } as Entry & { sort: number });
      } else {
        if (cp && w.cp > wkS.endCp) continue;
        out.push({
          key: w.key, farbe: w.farbe, weg: w.weg, titel: text(w.weg),
          klein: t('wk.endSmall', { g: Math.round(w.chance), cp: fmtCp(w.cp) }),
          info: `<p>${t('wk.endInfo', { g: Math.round(w.chance), cp: fmtCp(w.cp) })}</p><p class="klein">${t('wk.endHint')}</p>`,
          sort: 50 - w.chance + 100,
        } as Entry & { sort: number });
      }
    }
    return (out as (Entry & { sort: number })[]).sort((a, b) => b.sort - a.sort);
  }
  function fallenListe(): Entry[] {
    return FA.entries(trapPos, traps, run.index, faS.share, faS.loss).map((x) => ({
      key: x.key, farbe: x.farbe, weg: x.weg, titel: text(x.weg),
      klein: t('fa.small', { mv: zeigeSan(x.san), a: Math.round(x.m.anteil * 100), l: Math.round(x.m.verlust) }) + (x.antwort.length ? '' : ' · ' + t('fa.noReply')),
      info:
        `<p>${t('fa.info', { mv: esc(zeigeSan(x.san)), a: Math.round(x.m.anteil * 100), n: x.m.n, l: Math.round(x.m.verlust), best: esc(zeigeSan(x.best || '?')) })}</p>` +
        `<p>${t('fa.info2', { p: Math.round(x.m.punkte * 100) }) + (x.strafe ? ' · ' + t('fa.refute', { mv: esc(zeigeSan(x.strafe)) }) : '')}</p>` +
        (x.antwortSan.length ? `<p>${t('fa.answer', { mv: esc(x.antwortSan.map(zeigeSan).join(', ')) })}</p>` : `<p class="klein">${t('fa.noAnswer')}</p>`),
    }));
  }
  const listen = $derived.by((): Record<Kat, Entry[]> => {
    void run.version;
    return { neu: neuListe(), selten: seltenListe(), schwach: schwachListe(), fallen: fallenListe() };
  });
  const istIgnoriert = (k: string) => ignoredSet.has(k);
  const zahl = (k: Kat) => listen[k].filter((e) => !istIgnoriert(e.key)).length;
  const sicht = $derived(listen[kat].filter((e) => !istIgnoriert(e.key)));
  const ignoriertHier = $derived(Object.entries(store.ignored).filter(([, v]) => (v.kat ?? 'neu') === kat));
  const andereEntwuerfe = $derived(Object.keys(drafts).filter((k) => !listen[kat].some((e) => e.key === k)));
  const katName = (k: Kat) => t(`st.k.${k}` as never);

  // ---------------- geöffneter Eintrag mit Entwurf
  let ein = $state.raw<Entry | null>(null);
  let N = $state.raw<(DNode | null)[]>([{ k: [], fest: true }]);
  let akt = $state(0);
  let dreh = $state(false);
  let neuSt: number[] = [];
  let meldung = $state('');
  let meldungOk = $state(false);
  let speichT: ReturnType<typeof setTimeout> | undefined;

  /** Stellungen aller Entwurfsknoten */
  const P = $derived.by(() => {
    const out: { pos: Position; san?: string }[] = [];
    N.forEach((n, i) => {
      if (!n) return;
      if (n.p === undefined) out[i] = { pos: Chess.default() };
    });
    const lauf = (i: number) => {
      const n = N[i]!;
      for (const c of n.k) {
        const cn = N[c];
        if (!cn || !cn.u) continue;
        const pos = out[i].pos.clone();
        const m = parseUci(cn.u)!;
        const san = makeSan(pos, m);
        pos.play(m);
        out[c] = { pos, san };
        lauf(c);
      }
    };
    if (N[0]) lauf(0);
    return out;
  });
  const pos = $derived(P[akt]?.pos ?? Chess.default());
  const epd = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');
  const repZuege = $derived.by(() => {
    const idx = rbIdx ?? run.index;
    return ein && idx ? [...(idx[ein.farbe].get(epd(pos)) ?? [])] : [];
  });
  const known = $derived(
    repZuege.map((u) => {
      const m = parseUci(u);
      return m && pos.isLegal(m) ? makeSan(pos, m).replace(/[+#!?]/g, '') : '';
    }),
  );
  let sfLines = $state<EngineLine[]>([]);
  let engineOn = $state(lsGet('st-sf') !== '0');
  let hover = $state<string | null>(null);
  const shapes = $derived<DrawShape[]>([...repArrows(repZuege), ...(hover ? hoverArrow(hover) : engineOn ? sfArrows(sfLines, pos.turn) : [])]);
  const lastMove = $derived.by((): [string, string] | undefined => {
    const u = N[akt]?.u;
    if (!u) return undefined;
    const m = parseUci(u) as NormalMove;
    return [makeSquare(m.from), makeSquare(m.to)];
  });

  function lsGet(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  }
  $effect(() => {
    try {
      localStorage.setItem('st-sf', engineOn ? '1' : '0');
    } catch {
      /* egal */
    }
  });

  const wegIds = (id: number) => {
    const w: number[] = [];
    for (let c = id; N[c] && N[c]!.p !== undefined; c = N[c]!.p!) w.unshift(c);
    return w;
  };
  const ucis = (id: number) => wegIds(id).map((x) => N[x]!.u!);
  function wegText(id: number, ab = 0): string {
    const w = wegIds(id).slice(ab);
    return w
      .map((x, i) => {
        const p = P[N[x]!.p!].pos;
        const ww = p.turn === 'white';
        return (ww ? `${p.fullmoves}. ` : i === 0 ? `${p.fullmoves}… ` : '') + zeigeSan(P[x].san!);
      })
      .join(' ');
  }

  function oeffne(k: string) {
    let e = listen[kat].find((x) => x.key === k) ?? Object.values(listen).flat().find((x) => x.key === k);
    const d = drafts[k];
    if (!e && d) e = { key: k, farbe: d.farbe, titel: d.titel, klein: '', info: '', weg: [] };
    if (!e) return;
    ein = e;
    dreh = e.farbe === 'black';
    neuSt = [];
    meldung = '';
    if (d?.knoten) {
      N = d.knoten.map((n) => ({ ...n, k: [...n.k] }));
      akt = Math.min(d.akt || 0, N.length - 1);
    } else {
      const neu: DNode[] = [{ k: [], fest: true }];
      let c = 0;
      for (const u of e.weg) {
        neu.push({ u, p: c, k: [], fest: true });
        neu[c].k.push(neu.length - 1);
        c = neu.length - 1;
      }
      N = neu;
      akt = c;
    }
    try {
      history.replaceState(history.state, '', url(`#positions/${kat}`));
    } catch {
      /* egal */
    }
    tick().then(() => document.querySelector('.st-e.akt')?.scrollIntoView({ block: 'nearest' }));
  }
  function waehle(id: number | undefined) {
    if (id === undefined || !N[id]) return;
    akt = id;
    meldung = '';
  }

  function spielen(m: Move) {
    if (!ein) return;
    const n = N[akt]!;
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    const u = makeUci(nm);
    const kind = n.k.find((c) => N[c]?.u === u);
    if (kind !== undefined) return waehle(kind);
    const neu = [...N];
    neu.push({ u, p: akt, k: [] });
    const id = neu.length - 1;
    neu[akt] = { ...n, k: [...n.k, id] };
    N = neu;
    neuSt.push(id);
    akt = id;
    geaendert();
  }
  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    spielen(m);
  }

  function kompakt(): { knoten: DNode[]; akt: number } {
    const map: Record<number, number> = {};
    const neu: DNode[] = [];
    N.forEach((n, i) => {
      if (n) {
        map[i] = neu.length;
        neu.push(n);
      }
    });
    return {
      knoten: neu.map((n) => {
        const x: DNode = { k: n.k.filter((c) => N[c]).map((c) => map[c]) };
        if (n.fest) x.fest = true;
        if (n.u) {
          x.u = n.u;
          x.p = map[n.p!];
        }
        return x;
      }),
      akt: map[akt] ?? 0,
    };
  }
  const hatEntwurf = () => N.some((n) => n && !n.fest);
  function geaendert() {
    if (!ein) return;
    clearTimeout(speichT);
    const k = ein.key;
    if (hatEntwurf()) {
      const c = kompakt();
      drafts[k] = { knoten: c.knoten, akt: c.akt, farbe: ein.farbe, titel: ein.titel, katName: katName(kat) };
    } else delete drafts[k];
    speichT = setTimeout(() => set('st-drafts', $state.snapshot(drafts)), 400);
  }

  // Entwurf: Linien (Wurzel bis Blatt mit eigenen Zügen) und Übernehmen
  const blaetter = $derived.by(() => {
    const aus: number[] = [];
    const st = [0];
    while (st.length) {
      const i = st.pop()!;
      const n = N[i];
      if (!n) continue;
      const k = n.k.filter((c) => N[c]);
      if (!k.length) {
        if (!n.fest) aus.push(i);
      } else st.push(...k);
    }
    return aus;
  });
  function linieText(i: number) {
    const w = wegIds(i);
    let ab = 0;
    while (ab < w.length && N[w[ab]]!.fest) ab++;
    return wegText(i, Math.max(0, ab - 1));
  }
  let busy = $state(false);
  async function uebernehmen(ids: number[]) {
    if (!ein || busy) return;
    busy = true;
    try {
      let neu = 0;
      const dateien = new Set<string>();
      for (const i of ids) {
        const r = await PS.insertLine(ein.farbe, ucis(i));
        neu += r.added;
        if (r.added) dateien.add(r.name);
      }
      const fest = [...N];
      for (const i of ids) for (const x of wegIds(i)) fest[x] = { ...fest[x]!, fest: true };
      N = fest;
      geaendert();
      meldung = '✓ ' + (neu ? t('st.uebernommen', { n: neu, d: [...dateien].sort().join(', ') }) : t('ps.already'));
      meldungOk = true;
      run.checkedFor = null;
      await recheck();
      await bauIndex();
      recount();
      startAhead();
    } catch (e) {
      const msg = (e as Error).message;
      meldung = msg === 'no-file' ? t('ps.noFile') : String(msg ?? e);
      meldungOk = false;
    } finally {
      busy = false;
    }
  }
  async function verwerfen() {
    if (!(await ask(t('st.verwF')))) return;
    const neu = N.map((n) => (n && !n.fest ? null : n));
    N = neu.map((n) => (n ? { ...n, k: n.k.filter((c) => neu[c]) } : n));
    let c = akt;
    while (!N[c]) c = 0;
    akt = c;
    geaendert();
  }

  // ---------------- Werkzeuge
  const anfang = () => waehle(0);
  const zurueck = () => waehle(N[akt]?.p);
  const vor = () => waehle(N[akt]?.k.filter((c) => N[c])[0]);
  function ende() {
    let c = akt;
    for (;;) {
      const k = N[c]!.k.filter((x) => N[x]);
      if (!k.length) break;
      c = k[0];
    }
    waehle(c);
  }
  function undo() {
    while (neuSt.length) {
      const id = neuSt.pop()!;
      const n = N[id];
      if (!n || n.k.some((c) => N[c])) continue;
      const neu = [...N];
      neu[n.p!] = { ...neu[n.p!]!, k: neu[n.p!]!.k.filter((c) => c !== id) };
      neu[id] = null;
      N = neu;
      akt = n.p!;
      geaendert();
      return;
    }
  }
  function loeschen() {
    if (!akt || N[akt]!.fest) return;
    const p = N[akt]!.p!;
    const neu = [...N];
    const st = [akt];
    while (st.length) {
      const x = st.pop()!;
      if (!neu[x]) continue;
      st.push(...neu[x]!.k);
      neu[x] = null;
    }
    neu[p] = { ...neu[p]!, k: neu[p]!.k.filter((c) => c !== akt) };
    N = neu;
    akt = p;
    geaendert();
  }
  function hochstufen() {
    let c = akt;
    const neu = [...N];
    while (c) {
      const p = neu[c]!.p!;
      const k = [...neu[p]!.k];
      const i = k.indexOf(c);
      if (i > 0) {
        k.splice(i, 1);
        k.splice(i - 1, 0, c);
        neu[p] = { ...neu[p]!, k };
        N = neu;
        geaendert();
        break;
      }
      c = p;
    }
  }
  function zurAnalyse() {
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    openInAnalysis(START, ucis(akt), ucis(akt).length, '', dreh);
  }
  function zumEditor() {
    const sans = wegIds(akt).map((x) => P[x].san!);
    openInEditor(ein?.farbe ?? 'white', sans);
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
    const a = TB.welche(e, ['rueckgaengig', 'besterZug', 'stockfish', 'zurueck', 'vor', 'anfang', 'ende', 'drehen', 'loeschen', 'analyse', 'editor', 'varHoch', 'varRunter', 'listeVor', 'listeZurueck']);
    if (a === 'rueckgaengig') undo();
    else if (a === 'besterZug') {
      const u = sfLines[0]?.pv[0];
      if (u) spielen(parseUci(u)!);
    } else if (a === 'stockfish') engineOn = !engineOn;
    else if (a === 'zurueck') zurueck();
    else if (a === 'vor') vor();
    else if (a === 'anfang') anfang();
    else if (a === 'ende') ende();
    else if (a === 'drehen') dreh = !dreh;
    else if (a === 'loeschen') loeschen();
    else if (a === 'analyse') zurAnalyse();
    else if (a === 'editor') zumEditor();
    else if (a === 'varHoch' || a === 'varRunter') {
      const p = N[akt]?.p;
      if (p === undefined) return;
      const g = N[p]!.k.filter((c) => N[c]);
      const j = g.indexOf(akt) + (a === 'varRunter' ? 1 : -1);
      if (g[j] === undefined) return;
      waehle(g[j]);
    } else if (a === 'listeVor' || a === 'listeZurueck') {
      const z = [...document.querySelectorAll<HTMLElement>('.st-liste .st-e')];
      const i = z.findIndex((x) => x.classList.contains('akt'));
      const n = z[i + (a === 'listeVor' ? 1 : -1)] ?? z[0];
      if (n) oeffne(n.dataset.k!);
    } else return;
    e.preventDefault();
  }

  // ---------------- Liste: ignorieren, zurückholen, Entwurf verwerfen
  async function ignorieren(k: string, titel: string) {
    const e = listen[kat].find((x) => x.key === k);
    if (!e && drafts[k]) {
      if (!(await ask(t('st.verwF')))) return;
      delete drafts[k];
      set('st-drafts', $state.snapshot(drafts));
      return;
    }
    store.ignored[k] = { title: titel, t: Date.now(), kat, farbe: e?.farbe };
    await PS.saveStore($state.snapshot(store) as PS.PosStore);
    if (kat === 'neu') recount();
  }
  async function zurueckholen(k: string) {
    delete store.ignored[k];
    await PS.saveStore($state.snapshot(store) as PS.PosStore);
    if (kat === 'neu') {
      recount();
      startAhead();
    }
  }

  // ---------------- Berechnungen
  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      init();
    }
  });
  $effect(() => {
    if (aheadState === 'done' && rbIdx) set('start-offen', PS.candidates(counted, ahead, rbIdx, ignoredSet, settings).length);
  });
  {
    const hk = /#positions\/(neu|selten|schwach|fallen)/.exec(adresse());
    if (hk) kat = hk[1] as Kat;
  }
  // Kategorie gewechselt oder Liste neu: ersten sichtbaren Eintrag öffnen, wenn noch keiner offen ist
  let geoeffnetFuer = '';
  $effect(() => {
    const k = kat;
    const erst = sicht[0]?.key;
    if (geoeffnetFuer === k || !erst) return;
    geoeffnetFuer = k;
    oeffne(erst);
  });

  onMount(async () => {
    settings = (await get<PS.PosSettings>('positions-settings')) ?? { ...PS.DEFAULT_SETTINGS };
    sEingabe = { ...settings };
    store = (await PS.loadStore()) as Store;
    drafts = (await get<Record<string, Draft>>('st-drafts')) ?? {};
    rare = (await get<RA.RareResult & { abfragen?: number }>('rare')) ?? null;
    const rs = await get<{ n: number; s: number }>('rare-settings');
    const rn = rs?.n ?? rare?.partien ?? 10000;
    const rsw = rs?.s ?? rare?.schwelle ?? 0.69;
    rareEingabe = { n: rn, s: String(rsw).replace('.', en ? '.' : ',') };
    weak = await WK.loadWeak();
    const w = await get<Partial<typeof wkS>>('weak-settings');
    if (w) wkS = { ...wkS, ...w };
    traps = await FA.loadTraps();
    const fs = await get<{ share: number; loss: number }>('traps-settings');
    if (fs) faS = fs;
    refreshBasis();
    refreshTraps();
  });
  onDestroy(() => {
    gen++;
    wartendStreichen(t('pr.vorausschau'));
    // Seltene Stellungen laufen weiter (Anzeige unten rechts, dort abbrechbar)
  });

  async function refreshBasis() {
    if (folder.status === 'ready') weakBasis = WK.basis(await loadAll());
  }
  async function refreshTraps() {
    if (folder.status === 'ready') trapPos = FA.oppPositions(await loadAll());
  }
  const filterSig = () => JSON.stringify($state.snapshot(explorerFilter));
  async function startTraps() {
    await refreshTraps();
    await B.runTraps(await loadAll(), filterSig(), (d) => (traps = d));
  }
  async function startWeak() {
    await refreshBasis();
    await B.runWeak(await loadAll(), (d) => (weak = d));
  }
  const saveWeak = () => set('weak-settings', $state.snapshot(wkS));
  const saveTraps = () => set('traps-settings', $state.snapshot(faS));

  async function init() {
    await ensureLoaded();
    await bauIndex();
    recount();
    startAhead();
  }
  function recount() {
    if (!rbIdx) return;
    counted = PS.countGames(run.data ? Object.values(run.data.partien).filter(imRating) : [], rbIdx, ignoredSet);
  }
  const conv = (r: { white: number; draws: number; black: number; moves: { uci: string; white: number; draws: number; black: number }[] }) => ({
    total: r.white + r.draws + r.black,
    moves: r.moves.map((m) => ({ uci: m.uci, n: m.white + m.draws + m.black })),
  });

  // Leon 22.12.: Die Vorausschau lief neben anderen Prozessen her. Jetzt zeigt sie sofort, was schon gespeichert ist;
  // fehlen Datenbank-Antworten, reiht sich der Rest wie alle anderen Läufe ein.
  async function startAhead() {
    if (!rbIdx) return;
    const my = ++gen;
    wartendStreichen(t('pr.vorausschau'));
    const idx = rbIdx;
    const s = $state.snapshot(settings);
    const f = $state.snapshot(rbEinst.filter) as RbFilter;
    aheadState = 'running';
    aheadText = '';
    const suchen = async (stat: (fen: string) => Promise<PS.Stat | null>) => {
      const found = new Map<string, PS.Ahead>();
      let lastFlush = Date.now();
      await PS.lookahead(idx, ignoredSet, s, stat, (k, a) => {
        found.set(k, a);
        // schon Gezeigtes bleibt stehen, bis der Lauf fertig ist
        if (Date.now() - lastFlush > 500 && my === gen) {
          lastFlush = Date.now();
          ahead = new Map([...ahead, ...found]);
        }
      }, () => my !== gen);
      if (my === gen) ahead = found;
      return found;
    };
    try {
      let fehlt = false;
      ahead = new Map();
      await suchen(async (fen) => {
        const r = await peek(fen, f);
        fehlt ||= !r;
        return r && conv(r);
      });
      if (my !== gen) return;
      if (fehlt) {
        if (!lichess.token) {
          aheadState = 'login';
          return;
        }
        aheadState = 'wartet';
        await einreihen(t('pr.vorausschau'), () => aheadHolen(my, f, suchen));
        // im Prozess-Fenster aus der Warteschlange genommen
        if (my === gen && aheadState === 'wartet') aheadState = 'idle';
        if (my !== gen || (aheadState as string) !== 'done') return;
      } else aheadState = 'done';
      // wie im alten Programm nach der Vorausschau – aber nur, wenn sich Repertoire oder Einstellungen geändert haben
      startRare(true);
    } catch (e) {
      if (my !== gen) return;
      aheadState = e instanceof NeedsLogin ? 'login' : 'error';
      aheadText = String((e as Error).message ?? e);
    }
  }
  async function aheadHolen(my: number, f: RbFilter, suchen: (stat: (fen: string) => Promise<PS.Stat | null>) => Promise<Map<string, PS.Ahead>>) {
    if (my !== gen) return;
    aheadState = 'running';
    const pr = starte(t('pr.vorausschau'), () => { gen++; aheadState = 'idle'; });
    let requests = 0;
    try {
      const found = await suchen(async (fen) => {
        const da = await peek(fen, f);
        if (da) return conv(da);
        const r = await exploreWarten(fen, f, () => my !== gen, (an) => an && (aheadText = t('pg.wait')));
        if (!r) return null;
        requests++;
        aheadText = t('ps.requests', { n: requests });
        pr.status(aheadText);
        return conv(r);
      });
      if (my !== gen) return pr.fertig(t('pr.abgebrochen'));
      aheadState = 'done';
      pr.fertig(t('pr.stellungen', { n: found.size, q: requests }));
    } catch (e) {
      if (my !== gen) return pr.fertig(t('pr.abgebrochen'));
      pr.fehler(e);
      throw e;
    }
  }
  async function saveSettings(e: Event) {
    e.preventDefault();
    settings = { schwelle: Math.max(1, +sEingabe.schwelle || 1), horizont: Math.max(0, +sEingabe.horizont || 0) };
    await set('positions-settings', $state.snapshot(settings));
    recount();
    startAhead();
  }

  async function startRare(auto = false) {
    if (!rbIdx || !lichess.token) return;
    const n = Math.max(100, +rareEingabe.n || 10000);
    const s = Math.max(0.01, parseFloat(String(rareEingabe.s).replace(',', '.')) || 0.69);
    const sig = RA.rareSig(rbIdx, { n, s, f: $state.snapshot(rbEinst.filter) });
    if (auto) {
      if (RA.rareLauf.an) return;
      const alt = await get<RA.RareResult>('rare');
      if (alt?.sig === sig) return;
    }
    const my = ++rareGen;
    wartendStreichen(t('pr.selten'));
    rareState = 'wartet';
    RA.rareLauf.an = true;
    await einreihen(t('pr.selten'), () => rareRechnen(my, n, s, sig));
    // im Prozess-Fenster aus der Warteschlange genommen
    if (my === rareGen && rareState === 'wartet') rareState = 'idle';
    if (my === rareGen) RA.rareLauf.an = false;
  }
  async function rareRechnen(my: number, n: number, s: number, sig: string) {
    if (my !== rareGen || !rbIdx) return;
    rareState = 'running';
    rareText = '';
    const f = $state.snapshot(rbEinst.filter) as RbFilter;
    const pr = starte(t('pr.selten'), () => { rareGen++; rareState = 'idle'; RA.rareLauf.an = false; });
    let abfragen = 0;
    const holen = async (fen: string, filter: RbFilter) => {
      const r = await exploreWarten(fen, filter, () => my !== rareGen, (an) => an && (rareText = t('pg.wait')));
      return r && conv(r);
    };
    try {
      const r = await RA.computeRare(
        rbIdx,
        n,
        s,
        (fen) => holen(fen, f),
        (fen) => holen(fen, { db: 'lichess', speeds: [...SPEEDS], ratings: [0, ...RATINGS], von: '', bis: '' }),
        (q) => {
          abfragen = q;
          rareText = t('ps.requests', { n: q });
          pr.status(rareText);
        },
        () => my !== rareGen,
      );
      if (my !== rareGen || !r) return pr.fertig(t('pr.abgebrochen'));
      pr.fertig(t('ps.requests', { n: abfragen }));
      rare = { ...r, abfragen, sig };
      await set('rare', rare);
      rareState = 'idle';
    } catch (e) {
      if (my !== rareGen) return pr.fertig(t('pr.abgebrochen'));
      pr.fehler(e);
      rareState = 'error';
      rareText = String((e as Error).message ?? e);
    }
  }
  async function saveRare(e: Event) {
    e.preventDefault();
    await set('rare-settings', { n: Math.max(100, +rareEingabe.n || 10000), s: Math.max(0.01, parseFloat(String(rareEingabe.s).replace(',', '.')) || 0.69) });
    startRare();
  }

  function katWahl(k: Kat) {
    if (k === kat) return;
    kat = k;
    geoeffnetFuer = '';
    ein = null;
    schritt(`#positions/${k}`);
    if (k === 'schwach') refreshBasis();
    if (k === 'fallen') refreshTraps();
  }

  function passHoehe(node: HTMLElement) {
    const fit = () => (node.style.height = Math.max(320, innerHeight - node.getBoundingClientRect().top - 26) + 'px');
    fit();
    addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    return { destroy: () => (removeEventListener('resize', fit), ro.disconnect()) };
  }
  let eingabeEl = $state<HTMLDivElement | null>(null);
  /** steht neben dem zugeklappten „Mehr Einstellungen“: was vom Üblichen abweicht */
  const abw = $derived.by(() => {
    const filter = JSON.stringify($state.snapshot(rbEinst.filter)) !== JSON.stringify(RB_FILTER_STD) && filterText(rbEinst.filter, en);
    if (kat === 'neu')
      return [
        settings.schwelle !== 5 && `${t('st.aufnehmen')} ${settings.schwelle}×`,
        settings.horizont !== 1000 && t('st.abwVoraus', { n: settings.horizont }),
        (!!rbEinst.dateien.white || !!rbEinst.dateien.black || rbExtra.white.length + rbExtra.black.length > 0) && t('st.abwDateien'),
        filter,
      ];
    if (kat === 'selten') return [(+rareEingabe.n !== 10000 || parseFloat(String(rareEingabe.s).replace(',', '.')) !== 0.69) && `${t('st.seltenerAls')} ${rareEingabe.s}× ${t('st.gesehenIn')} ${rareEingabe.n} ${t('st.partien')}`, filter];
    if (kat === 'schwach')
      return wkS.einheit === 'cp'
        ? [`Centipawns: ${t('st.schlechterUm')} ${fmtCp(wkS.lossCp).slice(1)}, ${t('st.endeBis')} ${fmtCp(wkS.endCp)}`]
        : [wkS.loss !== 10 && `${t('st.schlechterUm')} −${wkS.loss} ${t('st.pp')}`, wkS.end !== 40 && `${t('st.endeBis')} ${wkS.end} %`];
    return [faS.share !== 10 && `${t('st.faAnteil')} ${faS.share} %`, faS.loss !== 15 && `${t('st.faVerlust')} −${faS.loss} ${t('st.pp')}`];
  });
</script>

<svelte:window onkeydown={onKey} onhashchange={() => { const h = /#positions\/(neu|selten|schwach|fallen)/.exec(adresse()); if (h && h[1] !== kat) katWahl(h[1] as Kat); }} />

{#snippet zeile(e: { key: string; farbe: Color; titel: string; klein: string }, mitIg: boolean)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="st-e" class:akt={ein?.key === e.key} data-k={e.key} onclick={() => oeffne(e.key)}>
    <span class="tx">{e.farbe === 'white' ? '♔ ' : '♚ '}{e.titel}{#if drafts[e.key]} <span class="ew" title={t('st.hatE')}>✎</span>{/if}<span class="klein">{e.klein}</span></span>
    {#if mitIg}
      <button class="ig" title={t('st.ig')} onclick={(ev) => { ev.stopPropagation(); ignorieren(e.key, e.titel); }}>×</button>
    {:else}
      <button class="ig" title={t('st.zur')} onclick={(ev) => { ev.stopPropagation(); zurueckholen(e.key); }}>↺</button>
    {/if}
  </div>
{/snippet}

{#if folder.status === 'none'}
  <KeinOrdner />
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}

  <div class="ed">
    <div class="links" use:passHoehe>
    <!-- Leon 19.12.: Unterreiter rechts neben dem Brett, damit das Brett oben steht wie überall -->
    <nav class="st-kats">
      {#each KATS as k}
        <button class:akt={k === kat} title={t(`st.tipp.${k}` as never)} onclick={() => katWahl(k)}>{katName(k)} ({zahl(k)})</button>
      {/each}
    </nav>
        <!-- Optionen links statt in einer eigenen Zeile über dem Brett (Leon 13.12.) -->
    <div class="panel kopf">
        {#if kat === 'neu'}
          {#if aheadState === 'running' || aheadState === 'wartet'}<button onclick={() => { gen++; aheadState = 'idle'; wartendStreichen(t('pr.vorausschau')); }}>{t('pg.cancel')}</button>{:else}<button class="primary" title={t('st.sucheT')} onclick={startAhead} disabled={!rbIdx}>{t('st.suche')}</button>{/if}
          {#if aheadState === 'running'}<span class="klein">{t('st.vorausschau')}: {aheadText || '…'}</span>
          {:else if aheadState === 'wartet'}<span class="klein">{t('st.vorausschau')}: {t('st.wartet')}</span>
          {:else if aheadState === 'login'}<span class="klein">{t('ps.login')}</span>
          {:else if aheadState === 'error'}<span class="fehler">{aheadText}</span>{/if}
    <Mehr speicher="st-mehr" abweichend={abw}><div class="weitere">
          <form onsubmit={saveSettings}>
            {t('st.aufnehmen')} <input type="number" min="1" bind:value={sEingabe.schwelle} class="n" />× {t('st.gesehenVoraus')}
            <input type="number" min="0" step="100" bind:value={sEingabe.horizont} class="n w" /> {t('st.partien')} <button>{t('st.uebernehmenK')}</button>
          </form>
          <Menu label={t('st.dateien')} title={(['white', 'black'] as Color[]).map((f) => `${t(f === 'white' ? 'ed.white' : 'ed.black')}: ${rbReps.filter((r) => r.color === f).map((r) => r.name).join(', ') || '–'}`).join(' · ')} bind:open={dateienOffen}>
            <div class="menue-breit">
              <div class="klein">{t('st.dateienInfo', { o: folder.name })}</div>
              {#each ['white', 'black'] as Color[] as f}
                <div class="dzeile"><b class="fname">{t(f === 'white' ? 'ed.white' : 'ed.black')}</b>
                  {#each ordner.filter((x) => x.farbe === f) as x (x.rep.file.path)}
                    <label><input type="checkbox" bind:checked={wahl[x.rep.file.path]} /> {x.rep.name}</label><button class="tausch" title={t('st.tauschT')} onclick={() => farbeTauschen(x.rep, f)}>⇄</button>
                  {:else}<span class="klein">{t('st.keine')}</span>{/each}
                </div>
              {/each}
              <div><button class="primary" onclick={auswahlUebernehmen}>{t('st.auswahlUebn')}</button></div>
              {#each ['white', 'black'] as Color[] as f}
                <div class="dzeile"><b class="fname">{t(f === 'white' ? 'ed.white' : 'ed.black')}</b>
                  {#each rbExtra[f] as h, i}<span class="klein">{h.name}</span> <button title={t('st.entfernen')} onclick={() => extraWeg(f, i)}>✕</button> {/each}
                  <button onclick={() => extraNeu(f)}>{t('op.browse')}</button>
                </div>
                <div class="klein einger">{importInfo(f, rbReps, eigeneZahl(f), en)}</div>
              {/each}
              <div class="klein">{t('st.dateienHinweis')}</div>
            </div>
          </Menu>
          <Menu label={t('st.statistik')} title={filterText(rbEinst.filter, en)} bind:open={filterOffen}>
            <form class="menue-breit" onsubmit={filterUebernehmen}>
              <div><b>{t('st.datenbank')}</b> <label><input type="radio" bind:group={fEingabe.db} value="lichess" /> {t('st.lichessPartien')}</label> <label><input type="radio" bind:group={fEingabe.db} value="masters" /> {t('st.meisterPartien')}</label></div>
              <div><b title={t('st.nurLichess')}>{t('st.tempo')}</b>
                {#each TEMPI as x}<label><input type="checkbox" checked={fEingabe.speeds.includes(x)} onchange={() => (fEingabe.speeds = umschalten(fEingabe.speeds, x))} /> {t(`st.tempo.${x}` as never)}</label> {/each}
                <button type="button" onclick={() => (fEingabe.speeds = [...TEMPI])}>{t('st.alleK')}</button></div>
              <div><b title={t('st.eloT')}>Elo</b>
                {#each ELOS as x}<label><input type="checkbox" checked={fEingabe.ratings.includes(x)} onchange={() => (fEingabe.ratings = umschalten(fEingabe.ratings, x))} /> {x === 0 ? '<1000' : x}</label> {/each}
                <button type="button" onclick={() => (fEingabe.ratings = [...ELOS])}>{t('st.alleK')}</button></div>
              <div><b title={t('st.zeitraumT')}>{t('st.zeitraum')}</b> {t('st.von')} <input type="month" bind:value={fEingabe.von} /> {t('st.bis')} <input type="month" bind:value={fEingabe.bis} /></div>
              <div><button class="primary" title={t('st.filterUebnT')}>{t('st.filterUebn')}</button></div>
            </form>
          </Menu>
        </div></Mehr>
        {:else if kat === 'selten'}
          {#if rareState === 'running' || rareState === 'wartet'}<button onclick={() => { rareGen++; rareState = 'idle'; RA.rareLauf.an = false; wartendStreichen(t('pr.selten')); }}>{t('pg.cancel')}</button>{:else}<button class="primary" title={t('st.sucheT')} onclick={() => startRare()} disabled={!rbIdx || !lichess.token}>{t('st.suche')}</button>{/if}
          <span class="klein">
            {#if rareState === 'running'}{t('st.rareLaeuft')} {rareText}
            {:else if rareState === 'wartet'}{t('st.wartet')}
            {:else if rareState === 'error'}<span class="fehler">{rareText}</span>
            {:else if !lichess.token}{t('ps.login')}
            {:else if rare}{t('st.rareStand', { z: zeit(rare.zeit), n: rare.abfragen ?? 0 })}
            {:else}{t('st.rareNoch')}{/if}
          </span>
    <Mehr speicher="st-mehr" abweichend={abw}><div class="weitere">
          <form onsubmit={saveRare}>
            {t('st.seltenerAls')} <input bind:value={rareEingabe.s} inputmode="decimal" class="n" title={t('st.seltenerT')} />× {t('st.gesehenIn')}
            <input type="number" min="100" step="1000" bind:value={rareEingabe.n} class="n w" title={t('st.haelfte')} /> {t('st.partien')} <button>{t('st.uebernehmenK')}</button>
          </form>
          <Menu label={t('st.statistik')} title={filterText(rbEinst.filter, en)} bind:open={filterOffen}>
            <form class="menue-breit" onsubmit={filterUebernehmen}>
              <div><b>{t('st.datenbank')}</b> <label><input type="radio" bind:group={fEingabe.db} value="lichess" /> {t('st.lichessPartien')}</label> <label><input type="radio" bind:group={fEingabe.db} value="masters" /> {t('st.meisterPartien')}</label></div>
              <div><b title={t('st.nurLichess')}>{t('st.tempo')}</b>
                {#each TEMPI as x}<label><input type="checkbox" checked={fEingabe.speeds.includes(x)} onchange={() => (fEingabe.speeds = umschalten(fEingabe.speeds, x))} /> {t(`st.tempo.${x}` as never)}</label> {/each}
                <button type="button" onclick={() => (fEingabe.speeds = [...TEMPI])}>{t('st.alleK')}</button></div>
              <div><b title={t('st.eloT')}>Elo</b>
                {#each ELOS as x}<label><input type="checkbox" checked={fEingabe.ratings.includes(x)} onchange={() => (fEingabe.ratings = umschalten(fEingabe.ratings, x))} /> {x === 0 ? '<1000' : x}</label> {/each}
                <button type="button" onclick={() => (fEingabe.ratings = [...ELOS])}>{t('st.alleK')}</button></div>
              <div><b title={t('st.zeitraumT')}>{t('st.zeitraum')}</b> {t('st.von')} <input type="month" bind:value={fEingabe.von} /> {t('st.bis')} <input type="month" bind:value={fEingabe.bis} /></div>
              <div><button class="primary" title={t('st.filterUebnT')}>{t('st.filterUebn')}</button></div>
            </form>
          </Menu>
          <Menu label={t('st.ohne')} bind:open={ohneOffen}>
            <div class="menue-breit">
              <p class="ohne-p">{t('st.ohneText')} <span class="klein">{t('st.ohneHilfe')}</span></p>
              <div><button class="primary" onclick={ohneSelteneErstellen} disabled={!rare || ohneLaeuft}>{t('st.ohneKnopf')}</button></div>
              {#if ohneLaeuft}<div class="klein">{t('st.ohneLaeuft')}</div>{/if}
              {#if ohneErg}
                <ul class="ohne-l">{#each ohneErg as z}<li>{z.datei}: {#if z.ziel}<b>{z.ziel}</b> {t('st.ohneErstellt', { n: z.entfernt, l: t(z.entfernt === 1 ? 'ed.linie' : 'ed.linien') })}{:else}{z.text}{/if}</li>{/each}</ul>
              {/if}
            </div>
          </Menu>
        </div></Mehr>
        {:else if kat === 'schwach'}
          {#if B.job.kind === 'weak'}
            <button onclick={B.cancel}>{t('pg.cancel')}</button><span class="klein">{B.job.text}</span>
          {:else}
            <button class="primary" title={t('st.wkStartT')} onclick={startWeak}>{t('st.wkStart')}</button>
            <span class="klein">{weak.zeit ? t('st.stand', { z: zeit(weak.zeit) }) : t('st.nochNichtGeprueft')}</span>
          {/if}
          {#if B.job.error && B.job.kind === 'weak'}<span class="fehler">{B.job.error}</span>{/if}
    <Mehr speicher="st-mehr" abweichend={abw}><div class="weitere">
          <label title={t('st.massT')}>{t('st.mass')}
            <select bind:value={wkS.einheit} onchange={saveWeak}><option value="pp">{t('st.gewinnchance')}</option><option value="cp">Centipawns</option></select></label>
          {#if wkS.einheit === 'cp'}
            <label title={t('st.schlechterCpT')}>{t('st.schlechterUm')}
              <select bind:value={wkS.lossCp} onchange={saveWeak}>{#each [30, 50, 75, 100, 150, 200, 300] as v}<option value={v}>{fmtCp(v).slice(1)}</option>{/each}</select></label>
            <label title={t('st.endeCpT')}>{t('st.endeBis')}
              <select bind:value={wkS.endCp} onchange={saveWeak}>{#each [0, -50, -100, -150, -200, -300] as v}<option value={v}>{v === 0 ? (en ? '+0.00' : '+0,00') : fmtCp(v)}</option>{/each}</select></label>
          {:else}
            <label title={t('st.schlechterT')}>{t('st.schlechterUm')}
              <select bind:value={wkS.loss} onchange={saveWeak}>{#each [5, 10, 15, 20] as v}<option value={v}>−{v} {t('st.pp')}</option>{/each}</select></label>
            <label title={t('st.endeT')}>{t('st.endeBis')}
              <select bind:value={wkS.end} onchange={saveWeak}>{#each [30, 35, 40, 45] as v}<option value={v}>{v} %</option>{/each}</select></label>
          {/if}
        </div></Mehr>
        {:else}
          {#if B.job.kind === 'traps'}
            <button onclick={B.cancel}>{t('pg.cancel')}</button><span class="klein">{B.job.text}</span>
          {:else if !lichess.token}
            <span class="klein">{t('fa.needLogin')}</span>
          {:else}
            <button class="primary" title={t('st.faStartT')} onclick={startTraps}>{t('st.faStart')}</button>
            <span class="klein">{traps.zeit ? t('st.stand', { z: zeit(traps.zeit) }) : t('st.nochNichtGesucht')}</span>
          {/if}
          {#if B.job.error && B.job.kind === 'traps'}<span class="fehler">{B.job.error}</span>{/if}
    <Mehr speicher="st-mehr" abweichend={abw}><div class="weitere">
          <label title={t('st.faAnteilT')}>{t('st.faAnteil')}
            <select bind:value={faS.share} onchange={saveTraps}>{#each [5, 10, 15, 20, 30] as v}<option value={v}>{v} %</option>{/each}</select></label>
          <label title={t('st.faVerlustT')}>{t('st.faVerlust')}
            <select bind:value={faS.loss} onchange={saveTraps}>{#each [10, 15, 20, 30] as v}<option value={v}>−{v} {t('st.pp')}</option>{/each}</select></label>
        </div></Mehr>
        {/if}
      </div>
      <div class="panel st-liste">
        {#if !sicht.length}<div class="klein">{t(`st.leer.${kat}` as never)}</div>{/if}
        {#each sicht as e (e.key)}{@render zeile(e, true)}{/each}
        {#if ignoriertHier.length}
          <details class="st-ig">
            <summary>{t('st.igL')} ({ignoriertHier.length})</summary>
            {#each ignoriertHier as [k, v] (k)}{@render zeile({ key: k, farbe: listen[kat].find((x) => x.key === k)?.farbe ?? v.farbe ?? (k.startsWith('black') ? 'black' : 'white'), titel: v.title, klein: listen[kat].find((x) => x.key === k)?.klein ?? '' }, false)}{/each}
          </details>
        {/if}
        {#if andereEntwuerfe.length}
          <details class="st-ig" open>
            <summary>{t('st.weitere')} ({andereEntwuerfe.length})</summary>
            {#each andereEntwuerfe as k (k)}{@render zeile({ key: k, farbe: drafts[k].farbe, titel: drafts[k].titel || k, klein: drafts[k].katName || '' }, true)}{/each}
          </details>
        {/if}
      </div>
      <!-- Zugnavigation links wie in Analyse/Editor (Leon 13.12.) -->

    </div>

    <div class="mitte">
      <Board {pos} orientation={dreh ? 'black' : 'white'} {lastMove} {shapes} onmove={onBoardMove} interactive={!!ein} inputZiel={eingabeEl} />
      <NavKachel bind:eingabe={eingabeEl} {anfang} {zurueck} {vor} {ende} drehen={() => (dreh = !dreh)} analyse={zurAnalyse} editor={zumEditor} lichess={() => window.open(lichessUrl(lineKnoten(A_START, ucis(akt))), '_blank', 'noopener')} pfad={wegText(akt) || t('ed.grund')} zuege={ucis(akt)} {meldung} {meldungOk}>
        {#snippet extra()}
          <span></span>
          <button class="nk-b" title={t('st.undoT')} aria-label={t('st.undoT')} onclick={undo}><Icon size={16} name="undo" /></button>
          <button class="nk-b" title={t('ed.promote') + ': ' + t('ed.promoteT')} aria-label={t('ed.promote')} onclick={hochstufen}><Icon size={16} name="up" /></button>
          <button class="nk-b" title={t('ed.delete') + ': ' + t('ed.deleteT')} aria-label={t('ed.delete')} onclick={loeschen}><Icon size={16} name="del" /></button>
        {/snippet}
      </NavKachel>
    </div>

    <div class="rechts" use:passHoehe>
      <EnginePanel {pos} bind:on={engineOn} bind:lines={sfLines} onplay={spielen} />
      <div class="db">
        <ExplorerPanel {pos} {known} ls="st" farbe={ein?.farbe ?? 'white'} onplay={spielen} onhover={(u) => (hover = u)} musterAuto={!!ein && repZuege.length === 0} />
      </div>
      <section class="panel st-info">
        <div class="info">{@html ein?.info ?? ''}</div>
        <div class="st-lin">
          {#if !ein}
            <span class="klein">{t('st.waehle')}</span>
          {:else if !blaetter.length}
            <span class="klein">{t('st.keinE')}</span>
          {:else}
            <b>{t('st.entw')}</b>
            {#each blaetter as i (i)}
              <div class="l"><span title={wegText(i)}>{linieText(i)}</span><button onclick={() => uebernehmen([i])} disabled={busy}>{t('st.uebn')}</button></div>
            {/each}
            <div class="l alle"><button class="primary" onclick={() => uebernehmen(blaetter)} disabled={busy}>{t('st.alle')}</button><button onclick={verwerfen}>{t('st.verw')}</button></div>
          {/if}
        </div>
      </section>
    </div>
  </div>
{/if}

<style>
  .narrow {
    max-width: 560px;
  }
  .st-kats {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 14px;
    border-bottom: 1px solid var(--line);
    margin: -6px 0 2px;
  }
  .st-kats button {
    padding: 5px 0;
    border: none;
    border-radius: 6px 6px 0 0;
    background: none;
    font-size: 13px;
    opacity: 0.75;
  }
  .st-kats button:hover {
    opacity: 1;
  }
  .st-kats button.akt {
    font-weight: 600;
    opacity: 1;
    color: var(--accent);
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  .kopf {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px 8px;
    flex-wrap: wrap;
    padding: 8px 10px;
    font-size: 12.5px;
  }
  .kopf > .klein {
    order: 1; /* Stand unter die Knöpfe, damit das Regler-Symbol neben dem Hauptknopf bleibt */
    flex-basis: 100%;
    white-space: normal;
    overflow: visible;
  }
  .weitere {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
  }
  .kopf form {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }
  .kopf label {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .n {
    width: 64px;
  }
  .n.w {
    width: 80px;
  }
  .menue-breit {
    display: flex;
    flex-direction: column;
    gap: 6px;
    white-space: normal;
    min-width: 520px;
    font-size: 13px;
  }
  .menue-breit label {
    white-space: nowrap;
  }
  .dzeile {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 6px;
    align-items: center;
  }
  .fname {
    display: inline-block;
    width: 70px;
  }
  .tausch {
    padding: 0 5px;
    margin-right: 8px;
  }
  .einger {
    margin-left: 76px;
  }
  .ohne-p {
    margin: 0 0 4px;
    max-width: 520px;
  }
  .ohne-l {
    margin: 4px 0;
    padding-left: 18px;
  }
  .klein {
    font-size: 12px;
    color: var(--muted);
  }
  .fehler {
    color: var(--error, #c62828);
    font-size: 12px;
  }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 200px));
    display: grid;
    grid-template-columns: auto minmax(260px, 320px) minmax(280px, 1fr);
    gap: 10px 26px; /* Leon 15.12.: Brett links, Navigation darunter */
    align-items: start;
  }
  .links {
    display: flex;
    flex-direction: column;
    min-height: 0;
    gap: 8px;
  }
  .st-liste {
    flex: 1;
    overflow: auto;
    min-height: 0;
    padding: 8px;
  }
  .st-e {
    display: flex;
    gap: 4px;
    align-items: flex-start;
    padding: 4px 6px;
    border-radius: 5px;
    cursor: pointer;
    font-size: 13px;
  }
  .st-e:hover {
    background: var(--accent-soft);
  }
  .st-e.akt {
    background: color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .st-e .tx {
    flex: 1;
    min-width: 0;
  }
  .st-e .tx .klein {
    display: block;
  }
  .ew {
    color: #e65100;
    font-weight: 700;
  }
  .ig {
    border: none;
    background: none;
    padding: 0 4px;
    color: #999;
    font-size: 14px;
    line-height: 16px;
  }
  .ig:hover {
    color: #c62828;
  }
  details.st-ig {
    margin-top: 8px;
  }
  details.st-ig summary {
    cursor: pointer;
    font-size: 12.5px;
    color: var(--muted);
  }
  .mitte {
    order: -1;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    width: var(--fit);
    min-width: 280px;
  }
  .rechts {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    min-height: 0;
  }
  .db {
    flex: 1 1 auto;
    min-height: 90px;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .st-info {
    flex: none;
    max-height: 42%;
    overflow: auto;
    font-size: 13.5px;
  }
  .info :global(p) {
    margin: 4px 0;
  }
  .info :global(.klein) {
    font-size: 12px;
    color: var(--muted);
  }
  .st-lin {
    margin-top: 8px;
    border-top: 1px solid var(--line);
    padding-top: 6px;
  }
  .st-lin .l {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 12.5px;
    padding: 2px 0;
  }
  .st-lin .l span {
    flex: 1;
    min-width: 0;
  }
  .st-lin .l.alle {
    margin-top: 4px;
  }
  .st-lin button {
    padding: 1px 8px;
    font-size: 12px;
  }
  /* Handy (Leon 15.12.): eine Spalte, Brett zuerst und bildschirmbreit; Zugbaum und Datenbank darunter mit eigener Bildlaufleiste. Am PC unverändert. */
  @media (max-width: 700px) {
    .ed { grid-template-columns: minmax(0, 1fr); gap: 8px; }
    .mitte { order: -1; width: var(--brett-fit); min-width: 0; justify-self: center; }
    .links { height: auto !important; max-height: 50vh; min-width: 0; }
    .rechts { height: auto !important; max-height: none; min-width: 0; }
    .rechts .db { max-height: 50vh; }
  }
</style>

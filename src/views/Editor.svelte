<script lang="ts">
  import { tippt } from '../lib/tippen';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import KeinOrdner from '../lib/KeinOrdner.svelte';
  import NavKachel from '../lib/NavKachel.svelte';
  import * as TB from '../lib/tasten.svelte';
  // Repertoire › Editor wie im alten Programm (EDITOR_HTML/EDITOR_JS): alle Kapitel der Datei in einem Baum,
  // Zugumstellungen (⇄) innerhalb der Datei abgleichen, Rückfragen beim zweiten eigenen Zug und beim Löschen,
  // + Repertoire / Papierkorb / + Kapitel, Kommentar mit Autosave, Strg+Z für eben eingegebene Züge.
  import { tick, untrack, onDestroy } from 'svelte';
  import { normalizeMove, Chess } from 'chessops/chess';
  import type { Position } from 'chessops/chess';
  import { makeFen } from 'chessops/fen';
  import { parseUci, makeSquare, makeUci } from 'chessops/util';
  import { parseSan } from 'chessops/san';
  import { ChildNode, Node, type PgnNodeData } from 'chessops/pgn';
  import type { Move, NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import EnginePanel from '../lib/EnginePanel.svelte';
  import ExplorerPanel from '../lib/ExplorerPanel.svelte';
  import { sfArrows, hoverArrow, repArrows } from '../lib/arrows';
  import type { EngineLine } from '../lib/engine';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { get, set, del } from '../lib/db';
  import { ask, promptText, message } from '../lib/dialog.svelte';
  import { loadAll } from '../lib/repertoires';
  import { folder, chooseFolder, regrant, readFile, writeFile, ChangedOutside, neuesRepertoire, repertoireLoeschen, importieren, zipHerunterladen, type RepFile } from '../lib/files.svelte';
  import * as T from '../lib/pgntree';
  import { openInAnalysis, lineKnoten, lichessUrl, START as A_START } from '../lib/analysis';
  import PlanPanel from '../lib/PlanPanel.svelte';
  import { planShapes } from '../lib/arrows';
  import type { PlanVorschau } from '../lib/plaene';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import { wikiLaden, wikiMoeglich, wikiDeutsch, wikiDeutschGespeichert, uebersetzerStatus } from '../lib/wiki';

  type Farbe = 'white' | 'black';
  /** ein Knoten des Baums mit Stellung (für Zugumstellungen, Brett und Zugnummern) */
  interface E {
    key: string;
    ci: number;
    path: number[];
    node: Node<PgnNodeData>;
    parent: E | null;
    kids: E[];
    pos: Position;
    fen: string;
    epd: string;
    uci?: string;
    san?: string;
    ev?: string;
    kom: string;
  }

  let file = $state<RepFile | null>(null);
  let games = $state.raw<T.PgnGame[]>([]);
  let lastModified = 0;
  let version = $state(0);
  let selKey = $state('0:');
  let dreh = $state(false);
  let engineOn = $state(lsGet('ed-sf') === '1');
  let lines = $state<EngineLine[]>([]);
  let zeigEv = $state(lsGet('ed-ev2') === '1');
  let zeigKom = $state(lsGet('ed-kom2') === '1');
  let stand = $state('');
  let meldung = $state('');
  let komText = $state('');
  let komKey: string | null = null;
  let saveChain: Promise<unknown> = Promise.resolve();
  let auch = $state<{ f: RepFile; epd: string }[]>([]);
  let colors = $state<Record<string, Farbe>>({});
  let kmenue = $state<{ key: string; x: number; y: number } | null>(null);
  /** in dieser Sitzung eingegebene Züge (für Strg+Z) */
  const NEU: { pfad: string; epd: string; uci: string }[] = [];

  function lsGet(k: string) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  }
  function lsSet(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* egal */
    }
  }
  const epdOf = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');

  function evalText(n: Node<PgnNodeData>): string | undefined {
    const e = T.evalOf(n);
    if (!e) return undefined;
    if (e.startsWith('#')) return e;
    const v = parseFloat(e);
    return isNaN(v) ? e : (v >= 0 ? '+' : '') + v.toFixed(2);
  }

  // ---------------- Index aller Knoten (alle Kapitel) mit Stellungen
  const index = $derived.by(() => {
    void version;
    const map = new Map<string, E>();
    const roots: E[] = [];
    games.forEach((g, ci) => {
      let start: Position;
      try {
        start = T.startPos(g);
      } catch {
        return;
      }
      const fen = makeFen(start.toSetup());
      const root: E = { key: `${ci}:`, ci, path: [], node: g.moves, parent: null, kids: [], pos: start, fen, epd: epdOf(start), kom: T.getComment(g, []) };
      roots.push(root);
      map.set(root.key, root);
      const stack: E[] = [root];
      while (stack.length) {
        const e = stack.pop()!;
        const neu: E[] = [];
        e.node.children.forEach((c, i) => {
          const m = parseSan(e.pos, c.data.san);
          if (!m) return;
          const p = e.pos.clone();
          p.play(m);
          const path = [...e.path, i];
          const k: E = {
            key: `${ci}:${path.join('.')}`, ci, path, node: c, parent: e, kids: [], pos: p, fen: makeFen(p.toSetup()), epd: epdOf(p),
            uci: makeUci(m), san: c.data.san, ev: evalText(c), kom: T.visibleComment((c.data.comments ?? []).join(' ')),
          };
          e.kids.push(k);
          map.set(k.key, k);
          neu.push(k);
        });
        for (let i = neu.length - 1; i >= 0; i--) stack.push(neu[i]);
      }
    });
    // Reihenfolge wie die Knoten-Nummern im alten Programm: Kapitel für Kapitel, Tiefensuche, Hauptzug zuerst
    const geordnet: E[] = [];
    const lauf = (e: E) => {
      geordnet.push(e);
      e.kids.forEach(lauf);
    };
    roots.forEach(lauf);
    // MEHR: Stellung → Züge, die dorthin führen (nur wenn mehr als einer); MARKE: wo Linien wirklich zusammenlaufen
    const alle = new Map<string, E[]>();
    for (const e of geordnet) if (e.parent) (alle.get(e.epd) ?? alle.set(e.epd, []).get(e.epd)!).push(e);
    const mehr = new Map<string, E[]>();
    for (const [k, l] of alle) if (l.length > 1) mehr.set(k, l);
    const marke = new Set<string>();
    for (const l of mehr.values()) {
      const vor = new Set(l.map((x) => x.parent!.epd));
      for (const x of l) if (vor.size > 1 || !mehr.has(x.parent!.epd) || !x.parent!.parent) marke.add(x.key);
    }
    return { map, roots, geordnet, mehr, marke };
  });

  const cur = $derived(index.map.get(selKey) ?? index.roots[0] ?? null);
  const meineFarbe = $derived<Farbe>(file ? (colors[file.path] ?? 'white') : 'white');
  const orientation = $derived<Farbe>(dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    if (!cur?.parent || !cur.uci) return undefined;
    const m = parseUci(cur.uci) as NormalMove;
    return [makeSquare(m.from), makeSquare(m.to)];
  });
  const known = $derived(cur ? cur.kids.map((c) => c.san!.replace(/[+#!?]/g, '')) : []);
  let hover = $state<string | null>(null);
  const shapes = $derived.by((): DrawShape[] => {
    if (planAn && planVorschau) return planShapes(planVorschau);
    const rep = repArrows(cur ? cur.kids.map((c) => c.uci!) : []);
    if (hover) return [...rep, ...hoverArrow(hover)];
    return [...rep, ...(engineOn && cur ? sfArrows(lines, cur.pos.turn) : [])];
  });
  const trans = $derived(cur?.parent ? index.mehr.get(cur.epd) : undefined);

  const zugNr = (p: E, mitNr: boolean) => (p.pos.turn === 'white' ? `${p.pos.fullmoves}.` : mitNr ? `${p.pos.fullmoves}…` : '');
  function wegText(e: E): string {
    const weg: E[] = [];
    for (let c: E | null = e; c?.parent; c = c.parent) weg.unshift(c);
    return weg.map((x, i) => zugNr(x.parent!, i === 0) + (x.parent!.pos.turn === 'white' || i === 0 ? ' ' : '') + zeigeSan(x.san!)).join(' ');
  }
  const pfad = $derived(cur ? (cur.parent ? wegText(cur) : `${T.chapterName(games[cur.ci], cur.ci)} · ${t('ed.grund')}`) : '');
  function zugText(e: E) {
    const p = e.parent!;
    return (p.pos.turn === 'white' ? `${p.pos.fullmoves}.` : `${p.pos.fullmoves}...`) + zeigeSan(e.san!);
  }

  // ---------------- Dateien
  async function laden(f: RepFile, ziel?: { epd?: string; key?: string }) {
    meldung = '';
    const { text, lastModified: lm } = await readFile(f);
    const parsed = T.parseFile(text);
    komKey = null;
    file = f;
    games = parsed.length ? parsed : T.parseFile('[Event "?"]\n\n*');
    lastModified = lm;
    colors[f.path] = T.colorOf(games);
    dreh = colors[f.path] === 'black';
    version++;
    set('editor-place', { file: f.path });
    if (ziel?.key && index.map.has(ziel.key)) waehle(index.map.get(ziel.key)!);
    else if (ziel?.epd) waehle(index.geordnet.find((e) => e.epd === ziel.epd) ?? index.roots[0]);
    else waehle(posHolen() ?? index.roots[0]);
  }

  // Leon (2026-12-09): je Datei die zuletzt gewählte Stellung (Kapitel + Zugfolge) merken
  function posMerken(e: E) {
    if (!file) return;
    const u: string[] = [];
    for (let c: E | null = e; c?.parent; c = c.parent) u.unshift(c.uci!);
    lsSet('ed-pos:' + file.path, JSON.stringify({ k: e.ci, u }));
  }
  function posHolen(): E | null {
    try {
      const g = JSON.parse(lsGet('ed-pos:' + file!.path) ?? 'null') as { k: number; u: string[] } | null;
      if (!g) return null;
      let e: E | undefined = index.roots.find((r) => r.ci === g.k);
      if (!e) return null;
      for (const u of g.u) {
        const c: E | undefined = e.kids.find((x) => x.uci === u);
        if (!c) break;
        e = c;
      }
      return e;
    } catch {
      return null;
    }
  }

  function speichern(nachher?: () => void) {
    if (!file) return;
    const f = file;
    const text = T.writeFile(games);
    saveChain = saveChain.then(async () => {
      try {
        lastModified = await writeFile(f, text, lastModified);
        nachher?.();
      } catch (e) {
        if (e instanceof ChangedOutside) {
          const k = selKey;
          await laden(f, { key: k });
          meldung = t('ed.changedOutside', { file: f.name });
        } else meldung = String(e);
      }
    });
  }

  // ---------------- Auswahl
  function waehle(e: E | null | undefined) {
    if (!e) return;
    komSichern();
    selKey = e.key;
    meldung = '';
    komText = e.kom;
    posMerken(e);
  }

  /** Knoten nach einer Änderung wiederfinden (Pfade können sich verschieben) */
  function finde(n: Node<PgnNodeData>): E | undefined {
    return index.geordnet.find((e) => e.node === n);
  }

  async function spielen(m: Move) {
    const e = cur;
    if (!e || !file) return;
    const nm = normalizeMove(e.pos, m);
    if (!e.pos.isLegal(nm)) return;
    const uci = makeUci(nm);
    const da = e.kids.find((c) => c.uci === uci);
    if (da) return waehle(da);
    // Leon (2026-12-08): warnen, wenn hier schon ein eigener Zug steht
    if (e.kids.length && e.pos.turn === meineFarbe) {
      const ok = await ask(t('ed.zweiter', { z: e.kids.map(zugText).join(', ') }), t('ed.trotzdem'), t('dlg.cancel'), undefined, true);
      if (!ok) return;
    }
    const r = T.addMove(games[e.ci], e.path, e.pos, nm);
    NEU.push({ pfad: file.path, epd: e.epd, uci });
    version++;
    speichern();
    const neu = index.map.get(`${e.ci}:${r.path.join('.')}`);
    waehle(neu);
    if (neu) await abgleichAnbieten(neu, uci);
  }

  function onBoardMove(orig: string, dest: string, promotion?: Role) {
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    spielen(m);
  }

  // ---------------- Zugumstellungen (Leon, 2026-12-08): dieselbe Stellung in mehreren Linien derselben Datei abgleichen
  const gleiche = (e: E) => index.geordnet.filter((x) => x !== e && x.parent && x.epd === e.epd);
  function teilbaum(e: E) {
    let z = 0;
    const st = [...e.kids];
    while (st.length) {
      const x = st.pop()!;
      z++;
      st.push(...x.kids);
    }
    return z;
  }
  function istVorfahr(a: E, b: E) {
    for (let c = b.parent; c; c = c.parent) if (c === a) return true;
    return false;
  }

  async function abgleichAnbieten(neu: E, uci: string) {
    const vor = neu.parent;
    if (!vor) return;
    const fehlt = gleiche(vor).filter((x) => !x.kids.some((c) => c.uci === uci));
    let quelle: E | null = null;
    let zq = 0;
    for (const x of gleiche(neu)) {
      if (istVorfahr(neu, x) || istVorfahr(x, neu)) continue;
      const z = teilbaum(x);
      if (z > zq) {
        zq = z;
        quelle = x;
      }
    }
    if (!fehlt.length && !quelle) return;
    const zt = zugText(neu);
    let ziele: E[] = [];
    if (fehlt.length) {
      const n = fehlt.length;
      const txt = t(n === 1 ? 'ed.auchEins' : 'ed.auchMehr', { n, weg: wegText(fehlt[0]), z: zt });
      if ((await ask(txt, t('ed.ueberall'), t('ed.nurHier'))) === true) ziele = fehlt;
    }
    if (quelle) {
      const txt = t(zq === 1 ? 'ed.fortEins' : 'ed.fortMehr', { z: zt, n: zq, weg: wegText(quelle) }) + (ziele.length ? t('ed.fortAlle', { n: ziele.length + 1 }) : '') + '?';
      if (!(await ask(txt, t('ed.fortJa'), t('ed.nein')))) quelle = null;
    }
    if (!ziele.length && !quelle) return;
    const neue: { node: Node<PgnNodeData>; entry: E | null; parent: E }[] = [{ node: neu.node, entry: neu, parent: vor }];
    for (const z of ziele) {
      const m = parseUci(uci)!;
      if (!z.pos.isLegal(m)) continue;
      const da = z.kids.find((c) => c.uci === uci);
      if (da) neue.push({ node: da.node, entry: da, parent: z });
      else {
        T.addMove(games[z.ci], z.path, z.pos, m);
        neue.push({ node: z.node.children[z.node.children.length - 1], entry: null, parent: z });
      }
    }
    if (quelle) {
      const q = quelle;
      for (const k of neue) {
        if (k.entry === q) continue;
        // Quelle liegt auf dem Weg dorthin bzw. dahinter: nicht in sich selbst kopieren
        if (q === k.parent || istVorfahr(q, k.parent) || (k.entry && istVorfahr(k.entry, q))) continue;
        fortsetzungKopieren(q.node, k.node);
      }
    }
    const merk = neu.node;
    version++;
    speichern(() => (stand = t('ed.abgeglichen')));
    waehle(finde(merk));
  }

  /** Alle Folgezüge von quelle unter ziel einfügen (vorhandene bleiben, Kommentare/Zeichen nur bei neuen) */
  function fortsetzungKopieren(quelle: Node<PgnNodeData>, ziel: Node<PgnNodeData>) {
    const strip = (s: string) => s.replace(/[+#!?]/g, '');
    for (const v of quelle.children) {
      let neu = ziel.children.find((c) => strip(c.data.san) === strip(v.data.san));
      if (!neu) {
        neu = new ChildNode<PgnNodeData>({ san: v.data.san, comments: v.data.comments ? [...v.data.comments] : undefined, nags: v.data.nags ? [...v.data.nags] : undefined });
        ziel.children.push(neu);
      }
      fortsetzungKopieren(v, neu);
    }
  }

  // ---------------- Löschen, Hochstufen, Zur Hauptlinie
  async function loeschFrage(e: E): Promise<E[] | true | false> {
    let zuege = 0;
    let linien = 0;
    const st = [e];
    while (st.length) {
      const x = st.pop()!;
      zuege++;
      if (!x.kids.length) linien++;
      st.push(...x.kids);
    }
    const danach = zuege - 1;
    const z = zugText(e);
    const text = danach ? t(danach === 1 ? 'ed.loeEins' : 'ed.loeMehr', { z, n: danach, l: linien, linien: t(linien === 1 ? 'ed.linie' : 'ed.linien') }) : t('ed.loeNur', { z });
    const andere = gleiche(e.parent!).map((x) => x.kids.find((c) => c.uci === e.uci)).filter((x): x is E => !!x);
    if (!andere.length) return ask(text, t('ed.delete'), t('dlg.cancel'));
    const m = andere.length;
    const w = await ask(text + ' ' + t(m === 1 ? 'ed.loeAuchEins' : 'ed.loeAuchMehr', { n: m, weg: wegText(andere[0]) }), t('ed.loeUeberall'), t('dlg.cancel'), t('ed.nurHier'));
    return w === true ? andere : w === 2 ? true : false;
  }

  async function aktion(a: 'loeschen' | 'hoch' | 'haupt', e: E | null = cur) {
    if (!e?.parent) return;
    komSichern();
    if (a === 'loeschen') {
      const w = await loeschFrage(e);
      if (!w) return;
      const weg = [e, ...(Array.isArray(w) ? w : [])];
      const ziel = e.parent.node;
      for (const x of weg) {
        const ch = x.parent!.node.children;
        const i = ch.indexOf(x.node as ChildNode<PgnNodeData>);
        if (i >= 0) ch.splice(i, 1);
      }
      version++;
      speichern();
      waehle(finde(ziel));
      return;
    }
    const n = e.node;
    const ch = e.parent.node.children;
    const i = ch.indexOf(n as ChildNode<PgnNodeData>);
    // wie python-chess: promote = eine Stufe nach oben, promote_to_main = an die erste Stelle (nur an dieser Verzweigung)
    if (i > 0) {
      ch.splice(i, 1);
      ch.splice(a === 'hoch' ? i - 1 : 0, 0, n as ChildNode<PgnNodeData>);
    }
    version++;
    speichern();
    waehle(finde(n));
  }

  async function rueckgaengig() {
    while (NEU.length) {
      const x = NEU.pop()!;
      if (!file || x.pfad !== file.path) continue;
      const e = index.geordnet.find((n) => n.uci === x.uci && n.parent && n.parent.epd === x.epd && !n.kids.length);
      if (!e) continue;
      const p = e.parent!.node;
      p.children.splice(p.children.indexOf(e.node as ChildNode<PgnNodeData>), 1);
      version++;
      speichern();
      waehle(finde(p));
      return;
    }
  }

  // ---------------- Kommentar: Autosave 1,5 s nach der letzten Eingabe und beim Verlassen des Felds
  let komT: ReturnType<typeof setTimeout> | undefined;
  function komInput() {
    komKey ??= selKey;
    clearTimeout(komT);
    komT = setTimeout(komSichern, 1500);
  }
  function komSichern(immer = false) {
    clearTimeout(komT);
    const k = komKey ?? (immer ? selKey : null);
    komKey = null;
    const e = k ? index.map.get(k) : null;
    if (!e) return;
    if (!immer && e.kom.trim() === komText.trim()) return;
    T.setComment(games[e.ci], e.path, komText);
    version++;
    speichern(() => (stand = t('ed.komGespeichert')));
  }

  // ---------------- Dateien und Kapitel anlegen/löschen
  // Firefox: PGNs in den Browser-Speicher übernehmen
  async function ffImport(e: Event) {
    const inp = e.target as HTMLInputElement;
    const fs = [...(inp.files ?? [])];
    inp.value = '';
    if (fs.length) await importieren(fs);
  }

  async function neueDatei() {
    const name = await promptText(t('ed.neuRepName'), '', t('ed.weiter'));
    if (!name?.trim()) return;
    const f = await ask(t('ed.neuRepFarbe', { name }), t('ed.weissK'), t('dlg.cancel'), t('ed.schwarzK'));
    if (!f) return;
    const r = await neuesRepertoire(name, f === 2 ? 'black' : 'white');
    if (r.fehler) return message(r.fehler === 'name' ? t('ed.nameFehlt') : r.fehler.startsWith('exists:') ? t('ed.gibtEs', { n: r.fehler.slice(7) }) : r.fehler);
    const neu = folder.files.find((x) => x.path === r.pfad);
    if (neu) {
      colors[neu.path] = f === 2 ? 'black' : 'white';
      await laden(neu);
    }
  }
  async function dateiLoeschen() {
    if (!file) return;
    const zuege = index.geordnet.filter((e) => e.parent).length;
    if (!(await ask(t('ed.repLoeschen', { n: file.name, z: zuege, zw: t(zuege === 1 ? 'ed.zug' : 'ed.zuege') }), t('ed.delete')))) return;
    komSichern();
    await saveChain;
    const fehler = await repertoireLoeschen(file);
    if (fehler) return message(fehler);
    file = null;
    games = [];
    const f = folder.files[0];
    if (f) await laden(f);
  }
  async function neuesKapitel() {
    if (!file) return;
    const name = await promptText(t('ed.neuKap'), '');
    if (name === null) return;
    const headers = new Map<string, string>([['Event', name.trim() || t('ed.neuesKapitel')], ['Orientation', meineFarbe]]);
    games = [...games, { headers, comments: [], moves: new Node<PgnNodeData>() }];
    version++;
    speichern();
    waehle(index.roots[index.roots.length - 1]);
  }

  // ---------------- Tasten
  // Linie bis zur aktuellen Stellung im Analysebrett bzw. auf Lichess öffnen (Leons Liste 18)
  function linieBisHier(): { start: string; ucis: string[] } | null {
    if (!cur) return null;
    const ucis: string[] = [];
    let e: E = cur;
    while (e.parent) {
      if (e.uci) ucis.unshift(e.uci);
      e = e.parent;
    }
    return { start: e.fen, ucis };
  }
  function zurAnalyse() {
    const l = linieBisHier();
    if (l) openInAnalysis(l.start, l.ucis, l.ucis.length, '', orientation === 'black');
  }
  function aufLichess() {
    const l = linieBisHier();
    if (l) window.open(lichessUrl(lineKnoten(l.start, l.ucis)), '_blank', 'noopener');
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if (TB.ist(e, 'speichern')) {
      e.preventDefault();
      komSichern(true);
      return;
    }
    if (tippt(e.target) || !cur) return;
    const a = TB.welche(e, ['rueckgaengig', 'stockfish', 'loeschen', 'zurueck', 'vor', 'anfang', 'ende', 'drehen', 'umstellung', 'varHoch', 'varRunter', 'analyse']);
    if (a === 'rueckgaengig') rueckgaengig();
    else if (a === 'analyse') zurAnalyse();
    else if (a === 'stockfish') engineOn = !engineOn;
    else if (a === 'loeschen') aktion('loeschen');
    else if (a === 'zurueck') waehle(cur.parent);
    else if (a === 'vor') waehle(cur.kids[0]);
    else if (a === 'anfang') anfang();
    else if (a === 'ende') ende();
    else if (a === 'drehen') dreh = !dreh;
    else if (a === 'umstellung' && trans) naechsteUmstellung();
    else if (a === 'varHoch' || a === 'varRunter') {
      const g = cur.parent?.kids;
      const j = (g?.indexOf(cur) ?? -1) + (a === 'varRunter' ? 1 : -1);
      if (!g?.[j]) return;
      waehle(g[j]);
    } else return;
    e.preventDefault();
  }
  const anfang = () => cur && waehle(index.roots.find((r) => r.ci === cur.ci));
  function ende() {
    let c = cur;
    while (c?.kids.length) c = c.kids[0];
    waehle(c);
  }
  function naechsteUmstellung(von: E | null = cur) {
    const m = von ? index.mehr.get(von.epd) : undefined;
    if (!m || !von) return;
    const i = m.indexOf(m.includes(cur!) ? cur! : von);
    waehle(m[(i + 1) % m.length]);
  }

  $effect(() => {
    lsSet('ed-sf', engineOn ? '1' : '0');
  });

  // aktiven Zug im Baum sichtbar halten
  let baumEl: HTMLDivElement | undefined = $state();

  // Eröffnungserklärung (Wikibooks, wie Lichess) statt Zugliste – nur solange es dafür eine Seite gibt
  const STARTFEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const wikiSans = $derived.by((): string[] | null => {
    if (!cur) return null;
    const out: string[] = [];
    let e: E = cur;
    while (e.parent) {
      out.unshift(e.san!);
      e = e.parent;
    }
    return e.fen === STARTFEN && wikiMoeglich(out) ? out : null;
  });
  let wikiHtml = $state('');
  let wikiAn = $state(localStorage.getItem('ed-wiki') !== 'pgn');
  // Pläne im Editor (Leon 13.12.: vor allem für Eröffnungen interessant)
  let planAn = $state(localStorage.getItem('ed-plan') === '1');
  let planVorschau = $state<PlanVorschau | null>(null);
  function planSchalten(an: boolean) {
    planAn = an;
    if (!an) planVorschau = null;
    localStorage.setItem('ed-plan', an ? '1' : '0');
  }
  function planOeffnen(start: string, ucis: string[], bis: number, name: string, drehen: boolean) {
    if (!start) return openInAnalysis(A_START, ucis, bis, name, drehen);
    const l = linieBisHier();
    if (l) openInAnalysis(l.start, [...l.ucis, ...ucis], l.ucis.length + bis, name, drehen);
  }
  const repEnden = () =>
    index.geordnet.filter((e) => e.parent && !e.kids.length).map((e) => ({ key: e.key, fen: e.fen, name: wegText(e) }));
  let wikiDe = $state('');
  let wikiQuelle: string[] = [];
  let deStatus = $state<'bereit' | 'laden' | 'nein'>('nein');
  let deLaeuft = $state(false);
  let wikiOriginal = $state(false);
  let naechsteAktion: (() => void) | null = null;
  const aktionLoesen = () => {
    if (!naechsteAktion) return;
    removeEventListener('pointerdown', naechsteAktion, true);
    removeEventListener('keydown', naechsteAktion, true);
    naechsteAktion = null;
  };
  /** einmalig beim nächsten Klick/Tastendruck (Nutzeraktion, die der Browser zum Laden des Sprachmodells verlangt) */
  function beiNaechsterAktion(f: () => void) {
    aktionLoesen();
    const h = () => {
      aktionLoesen();
      f();
    };
    naechsteAktion = h;
    addEventListener('pointerdown', h, true);
    addEventListener('keydown', h, true);
  }
  onDestroy(aktionLoesen);
  async function wikiUebersetzen() {
    if (deLaeuft) return;
    deLaeuft = true;
    const d = await wikiDeutsch(wikiHtml, wikiQuelle);
    deLaeuft = false;
    if (d) {
      wikiDe = d;
      deStatus = 'bereit';
    }
  }
  $effect(() => {
    const s = wikiSans;
    if (!s) {
      wikiHtml = '';
      return;
    }
    let weg = false;
    const tm = setTimeout(async () => {
      const h = await wikiLaden(s);
      if (weg) return;
      wikiHtml = h ?? '';
      wikiDe = '';
      wikiQuelle = s;
      // Deutsch: eingebauter Übersetzer von Chrome/Edge (Leon 13.12.), automatisch beim Laden und gespeichert (Leon 15.12.).
      // Muss der Browser das Sprachmodell erst laden, verlangt er eine Nutzeraktion: dann startet der nächste Klick
      // oder Tastendruck irgendwo in der App die Übersetzung, ein eigener Knopf ist nicht nötig.
      if (h && i18n.lang === 'de') {
        const alt = await wikiDeutschGespeichert(h, s);
        if (weg) return;
        if (alt) {
          wikiDe = alt;
          deStatus = 'bereit';
          return;
        }
        deStatus = await uebersetzerStatus();
        if (weg) return;
        if (deStatus === 'bereit') {
          const d = await wikiDeutsch(h, s);
          if (!weg) wikiDe = d ?? '';
        } else if (deStatus === 'laden') beiNaechsterAktion(() => !weg && !wikiDe && wikiUebersetzen());
      }
    }, 300);
    return () => {
      weg = true;
      clearTimeout(tm);
    };
  });
  function wikiSchalten(an: boolean) {
    planSchalten(false);
    wikiAn = an;
    localStorage.setItem('ed-wiki', an ? 'wiki' : 'pgn');
    if (!an && cur) tick().then(() => baumEl?.querySelector(`[data-k="${cur.key}"]`)?.scrollIntoView({ block: 'nearest' }));
  }
  let steuerEl = $state<HTMLDivElement | null>(null);
  $effect(() => {
    const k = selKey;
    void version;
    tick().then(() => baumEl?.querySelector(`[data-k="${k}"]`)?.scrollIntoView({ block: 'nearest' }));
  });

  // ---------------- Start: Sprung von anderswo, sonst zuletzt geöffnete Datei
  let restoredFor: string | null = null;
  $effect(() => {
    // Schlüssel mit „Dateien da?“: Firefox-Import in einen leeren Browser-Speicher lädt danach die erste Datei
    const schl = folder.name + (folder.files.length ? '+' : '-');
    if (folder.status !== 'ready' || restoredFor === schl) return;
    restoredFor = schl;
    untrack(() => start());
  });

  // Reiter bleibt im Speicher: „Im Editor öffnen“ aus anderen Reitern beim Zurückkommen ausführen
  beiWechsel(async () => {
    if (folder.status !== 'ready') return;
    const goto = await get<{ farbe: Farbe; sans: string[] }>('editor-goto');
    if (!goto) return;
    await del('editor-goto');
    await farbenLesen();
    await linieSuchen(goto.farbe, goto.sans);
  });

  async function start() {
    const goto = await get<{ farbe: Farbe; sans: string[] }>('editor-goto');
    await farbenLesen();
    if (goto) {
      await del('editor-goto');
      if (await linieSuchen(goto.farbe, goto.sans)) return;
    }
    const place = await get<{ file: string }>('editor-place');
    const f = folder.files.find((x) => x.path === place?.file) ?? sortiert()[0];
    if (f) await laden(f);
  }

  async function farbenLesen() {
    for (const x of folder.files) {
      if (colors[x.path]) continue;
      try {
        colors[x.path] = T.colorOf(T.parseFile((await readFile(x)).text));
      } catch {
        /* unlesbar: bleibt bei Weiß */
      }
    }
  }
  const sortiert = () =>
    [...folder.files].sort((a, b) => +(colors[a.path] === 'black') - +(colors[b.path] === 'black') || a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }));

  /** Wie ed_linie_suchen: die tiefste Stellung der Zugfolge, die in einer Datei vorkommt (auch über Zugumstellungen).
   *  Dateien der passenden Farbe gehen vor, bei Gleichstand die zuletzt geöffnete; gleich gute andere Dateien → Hinweisleiste. */
  async function linieSuchen(farbe: Farbe, sans: string[]): Promise<boolean> {
    const pos = Chess.default();
    const ziele = [epdOf(pos)];
    for (const s of sans) {
      const m = parseSan(pos, s);
      if (!m) break;
      pos.play(m);
      ziele.push(epdOf(pos));
    }
    const rang = new Map(ziele.map((e, i) => [e, i]));
    const letzte = (await get<{ file: string }>('editor-place'))?.file;
    const treffer: { tiefe: number; passt: boolean; zuletzt: boolean; f: RepFile; epd: string }[] = [];
    for (const rep of await loadAll()) {
      let beste = -1;
      for (const g of rep.games) {
        const st: [Node<PgnNodeData>, Position][] = [[g.moves, T.startPos(g)]];
        while (st.length) {
          const [n, p] = st.pop()!;
          beste = Math.max(beste, rang.get(epdOf(p)) ?? -1);
          for (const c of n.children) {
            const m = parseSan(p, c.data.san);
            if (!m) continue;
            const q = p.clone();
            q.play(m);
            st.push([c, q]);
          }
        }
      }
      if (beste >= 0) treffer.push({ tiefe: beste, passt: rep.color === farbe, zuletzt: rep.file.path === letzte, f: rep.file, epd: ziele[beste] });
    }
    if (!treffer.length) return false;
    treffer.sort((a, b) => +b.passt - +a.passt || b.tiefe - a.tiefe || +b.zuletzt - +a.zuletzt);
    const [erster] = treffer;
    await laden(erster.f, { epd: erster.epd });
    auch = treffer.slice(1).filter((x) => x.passt === erster.passt && x.tiefe === erster.tiefe && erster.tiefe > 0).map((x) => ({ f: x.f, epd: x.epd }));
    return true;
  }

  function dateiWahl(ev: Event) {
    const f = folder.files.find((x) => x.path === (ev.target as HTMLSelectElement).value);
    if (f) {
      komSichern();
      auch = [];
      laden(f);
    }
  }
  const weisseDateien = $derived(sortiert().filter((f) => colors[f.path] !== 'black'));
  const schwarzeDateien = $derived(sortiert().filter((f) => colors[f.path] === 'black'));

  function kontext(ev: MouseEvent, e: E) {
    ev.preventDefault();
    kmenue = { key: e.key, x: ev.clientX, y: ev.clientY };
  }
  function kmenueAktion(a: 'loeschen' | 'hoch' | 'haupt') {
    const e = kmenue && index.map.get(kmenue.key);
    kmenue = null;
    if (!e) return;
    if (e !== cur) waehle(e);
    aktion(a, e);
  }
  function kmenuePlatz(node: HTMLElement) {
    const r = node.getBoundingClientRect();
    if (r.bottom > innerHeight) node.style.top = `${kmenue!.y - r.height}px`;
    if (r.right > innerWidth) node.style.left = `${kmenue!.x - r.width}px`;
  }

  function passHoehe(node: HTMLElement) {
    const fit = () => (node.style.height = Math.max(320, innerHeight - node.getBoundingClientRect().top - 26) + 'px');
    fit();
    addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    return { destroy: () => (removeEventListener('resize', fit), ro.disconnect()) };
  }
</script>

<svelte:window onkeydown={onKey} onmousedowncapture={(e) => { if (kmenue && !(e.target as HTMLElement).closest?.('.kmenue')) kmenue = null; }} onbeforeunload={() => komSichern()} />

{#snippet zug(e: E, mitNr: boolean)}
  {@const m = index.mehr.get(e.epd)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <span class="z" class:akt={e.key === selKey} data-k={e.key} onclick={() => waehle(e)} oncontextmenu={(ev) => kontext(ev, e)}
    >{#if mitNr || e.parent!.pos.turn === 'white'}<span class="nr">{zugNr(e.parent!, true)}</span>{/if}{zeigeSan(e.san!)}{#if m && index.marke.has(e.key)}<sup
        class="zu"
        title={t(m.length === 2 ? 'ed.zuEins' : 'ed.zuMehr', { n: m.length - 1 })}
        onclick={(ev) => { ev.stopPropagation(); naechsteUmstellung(e); }}>⇄</sup
      >{/if}</span
  >{#if e.ev && zeigEv}<span class="ev">{e.ev}</span>{/if}
{/snippet}

{#snippet linie(start: E, erste: boolean)}
  {@const kette = (() => { const l: E[] = []; for (let c = start; c.kids.length; c = c.kids[0]) l.push(c); return l; })()}
  {#each kette as n, i}
    {@const haupt = n.kids[0]}
    {@const nrNoetig = i === 0 ? erste : !!kette[i - 1].kids[0].kom || kette[i - 1].kids.length > 1}
    {@render zug(haupt, nrNoetig)}{' '}{#if haupt.kom && zeigKom}<span class="kom">{haupt.kom}</span>{/if}
    {#each n.kids.slice(1) as v (v.key)}
      <span class="var">{@render zug(v, true)}{' '}{#if v.kom && zeigKom}<span class="kom">{v.kom}</span>{/if}{@render linie(v, false)}</span>
    {/each}
  {/each}
{/snippet}

{#if !folder.supported}
  <div class="panel narrow"><p>{t('ed.noSupport')}</p></div>
{:else if folder.status === 'none'}
  <KeinOrdner />
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow">
    <button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button>
    <button onclick={chooseFolder}>{t('ed.change')}</button>
  </div>
{:else}
  {#if auch.length}
    <div class="auch">
      {t('ed.auchIn')}
      {#each auch as a, i}{#if i} · {/if}<button class="link" onclick={() => { const x = a; auch = []; laden(x.f, { epd: x.epd }); }}>{a.f.name}</button>{/each}
    </div>
  {/if}
  <div class="kopf">
    <label class="datei">{t('ed.datei')}
      <span class="fpunkt" class:schwarz={meineFarbe === 'black'} title={meineFarbe === 'black' ? t('ed.black') : t('ed.white')}></span>
      <select value={file?.path} onchange={dateiWahl}>
        {#if weisseDateien.length}<optgroup label={t('ed.white')}>{#each weisseDateien as f (f.path)}<option value={f.path}>{f.name}</option>{/each}</optgroup>{/if}
        {#if schwarzeDateien.length}<optgroup label={t('ed.black')}>{#each schwarzeDateien as f (f.path)}<option value={f.path}>{f.name}</option>{/each}</optgroup>{/if}
      </select>
    </label>
    <button title={t('ed.neuRepT')} onclick={neueDatei}>{t('ed.neuRep')}</button>
    <button class="ikon" title={t('ed.wegRepT')} aria-label={t('ed.wegRepT')} onclick={dateiLoeschen} disabled={!file}>
      <Icon name="del" />
    </button>
    <button title={t('ed.neuKapT')} onclick={neuesKapitel} disabled={!file}>{t('ed.neuKapK')}</button>
    {#if folder.intern}
      <!-- Firefox: Repertoires im Browser-Speicher -->
      <label class="button" title={t('ff.dateienT')}>{t('ff.dateien')}<input type="file" multiple accept=".pgn" hidden onchange={ffImport} /></label>
      <button title={t('ff.zipT')} onclick={() => zipHerunterladen()} disabled={!folder.files.length}>{t('ff.zip')}</button>
    {/if}
    <label class="schalter" title={t('ed.showEvalT')}><input type="checkbox" bind:checked={zeigEv} onchange={() => lsSet('ed-ev2', zeigEv ? '1' : '0')} /> {t('ed.showEval')}</label>
    <label class="schalter" title={t('ed.showCommentsT')}><input type="checkbox" bind:checked={zeigKom} onchange={() => lsSet('ed-kom2', zeigKom ? '1' : '0')} /> {t('ed.showComments')}</label>
    <span class="stand muted">{stand}</span>
  </div>

  <div class="ed">
    <div class="links" use:passHoehe>
      <div class="panel baum" bind:this={baumEl}>
        <div class="wiki-umschalter">
          {#if wikiHtml}<button class:an={wikiAn && !planAn} title={t('ed.wikiT')} onclick={() => wikiSchalten(true)}>{t('ed.wiki')}</button>{/if}
          <button class:an={(!wikiAn || !wikiHtml) && !planAn} title={t('ed.wikiPgnT')} onclick={() => wikiSchalten(false)}>{t('ed.wikiPgn')}</button>
          <button class:an={planAn} title={t('ed.plaeneT')} onclick={() => planSchalten(true)}>{t('ed.plaene')}</button>
        </div>
        {#if planAn && cur}
          <PlanPanel pos={cur.pos} eingebettet ls="ed-plan-o" repSeite={meineFarbe} repId={file?.path ?? ''} {repEnden} onspring={(k) => waehle(index.map.get(k))} onvorschau={(v) => (planVorschau = v)} onoeffne={planOeffnen} />
        {:else if wikiHtml && wikiAn}
          {#if i18n.lang === 'de' && deStatus !== 'nein'}
            <div class="wiki-de muted">
              {#if wikiDe}
                {wikiOriginal ? t('ed.wikiEn') : t('ed.wikiDe')} · <button class="link" onclick={() => (wikiOriginal = !wikiOriginal)}>{wikiOriginal ? t('ed.wikiZeigDe') : t('ed.wikiZeigEn')}</button>
              {:else if deStatus === 'laden'}
                <button class="link" disabled={deLaeuft} title={t('ed.wikiUebT')} onclick={wikiUebersetzen}>{deLaeuft ? t('ed.wikiUebLaeuft') : t('ed.wikiUeb')}</button>
              {:else}{t('ed.wikiUebLaeuft')}{/if}
            </div>
          {/if}
          <div class="wiki">{@html wikiDe && !wikiOriginal ? wikiDe : wikiHtml}</div>
        {:else}
          {#if !folder.files.length}<span class="muted">{t('ed.keine')}</span>{/if}
          {#each index.roots as r (r.key)}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="kap" class:akt={r.key === selKey} data-k={r.key} onclick={() => waehle(r)}>{T.chapterName(games[r.ci], r.ci)}</div>
            <div>{#if r.kom && zeigKom}<span class="kom">{r.kom}</span>{/if}{@render linie(r, true)}</div>
          {/each}
        {/if}
      </div>
      <NavKachel bind:eingabe={steuerEl} {anfang} zurueck={() => waehle(cur?.parent)} vor={() => waehle(cur?.kids[0])} {ende} drehen={() => (dreh = !dreh)} analyse={zurAnalyse} lichess={aufLichess} pfad={pfad} {meldung}>
        {#snippet extra()}
          {#if trans && cur}<button class="nk-b breit" title={t('ed.transT')} onclick={() => naechsteUmstellung()}><Icon name="trans" size={14} /> {trans.indexOf(cur) + 1}/{trans.length}</button>{/if}
        {/snippet}
      </NavKachel>
    </div>

    <div class="mitte">
      {#if cur}
        <Board pos={cur.pos} {orientation} {lastMove} {shapes} blass={planAn && !!planVorschau} onmove={onBoardMove} inputZiel={steuerEl} gross />
      {/if}
    </div>

    <div class="rechts" use:passHoehe>
      {#if cur}
        <EnginePanel pos={cur.pos} bind:on={engineOn} bind:lines onplay={spielen} />
        <div class="db">
          <ExplorerPanel pos={cur.pos} {known} ls="ed" farbe={meineFarbe} onplay={spielen} onhover={(u) => (hover = u)} musterAuto={known.length === 0} />
        </div>
      {/if}
      <section class="panel kombox">
        <div class="kom-kopf">
          <h2>{t('ed.comment')}</h2>
          <span class="knoepfe">
            <button class="ik" title={t('ed.komSp') + ': ' + t('ed.komSpT')} aria-label={t('ed.komSp')} onclick={() => komSichern(true)}><Icon name="save" /></button>
            <span class="sep"></span>
            <button class="ik" title={t('ed.mainline') + ': ' + t('ed.mainlineT')} aria-label={t('ed.mainline')} onclick={() => aktion('haupt')}><Icon name="main" /></button>
            <button class="ik" title={t('ed.promote') + ': ' + t('ed.promoteT')} aria-label={t('ed.promote')} onclick={() => aktion('hoch')}><Icon name="up" /></button>
            <button class="ik" title={t('ed.delete') + ': ' + t('ed.deleteT')} aria-label={t('ed.delete')} onclick={() => aktion('loeschen')}><Icon name="del" /></button>
          </span>
        </div>
        <textarea rows="2" placeholder={t('ed.komPlatz')} bind:value={komText} oninput={komInput} onblur={() => komSichern()}></textarea>
      </section>
    </div>
  </div>

  {#if kmenue}
    <div class="kmenue" style:left="{kmenue.x}px" style:top="{kmenue.y}px" use:kmenuePlatz>
      <button onclick={() => kmenueAktion('loeschen')}>{t('ed.delete')}</button>
      <button onclick={() => kmenueAktion('haupt')}>{t('ed.mainline')}</button>
      <button onclick={() => kmenueAktion('hoch')}>{t('ed.promote')}</button>
    </div>
  {/if}
{/if}

<style>
  .wiki-de {
    font-size: 12px;
    margin-bottom: 4px;
  }
  .wiki-de .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
  }
  .wiki-de { font-size: 12px; margin-bottom: 4px; }
  .wiki-de .link { border: none; background: none; padding: 0; color: var(--accent); cursor: pointer; font: inherit; }
  .wiki-umschalter { position: sticky; top: -8px; z-index: 1; display: flex; gap: 2px; margin: -2px 0 8px; background: var(--panel); padding: 2px 0; }
  .wiki-umschalter button { font: inherit; font-size: 12px; padding: 2px 10px; border: 1px solid var(--line); background: transparent; color: var(--muted); cursor: pointer; }
  .wiki-umschalter button:first-child { border-radius: 6px 0 0 6px; }
  .wiki-umschalter button:last-child { border-radius: 0 6px 6px 0; }
  .wiki-umschalter button.an { background: var(--accent-soft); color: var(--text); }
  .wiki { font-size: 13px; line-height: 1.5; }
  .wiki :global(p) { margin: 0 0 8px; }
  .wiki :global(h2), .wiki :global(h3) { font-size: 14px; margin: 12px 0 6px; }
  .wiki :global(a) { color: var(--accent); }
  .narrow {
    max-width: 560px;
  }
  .narrow button {
    margin-top: 10px;
  }
  .auch {
    padding: 4px 12px;
    font-size: 12.5px;
    background: var(--accent-soft);
    border-radius: 6px;
    margin-bottom: 6px;
  }
  .link {
    border: none;
    background: none;
    padding: 0;
    color: var(--accent);
    text-decoration: underline;
    font-size: inherit;
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 8px;
    font-size: 13px;
  }
  .datei {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .fpunkt {
    display: inline-block;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 1px solid #8a8f98;
    background: #fff;
    box-sizing: border-box;
  }
  .fpunkt.schwarz {
    background: #111;
  }
  select {
    padding: 3px 22px 3px 6px;
  }
  .ikon {
    width: 32px;
    height: 28px;
    padding: 3px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .ikon :global(svg) {
    width: 18px;
    height: 18px;
  }
  .schalter {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 6px;
  }
  .stand {
    margin-left: auto;
    font-size: 12px;
  }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 125px));
    display: grid;
    grid-template-columns: 300px auto minmax(280px, 1fr);
    gap: 10px 26px; /* Platz für den Bewertungsbalken links am Brett */
    align-items: start;
  }
  .links {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .baum {
    flex: 1;
    overflow: auto;
    font-size: 13.5px;
    line-height: 1.7;
    padding: 8px 10px;
  }
  .kap {
    font-weight: 600;
    margin: 8px 0 2px;
    cursor: pointer;
  }
  .kap:first-child {
    margin-top: 0;
  }
  .kap.akt {
    color: var(--accent);
  }
  .z {
    cursor: pointer;
    padding: 1px 3px;
    border-radius: 4px;
    white-space: nowrap;
  }
  .z:hover {
    background: var(--accent-soft);
  }
  .z.akt {
    background: var(--accent);
    color: var(--accent-text);
  }
  .nr {
    color: var(--muted);
    margin-right: 2px;
  }
  .z.akt .nr {
    color: #fff;
  }
  .zu {
    color: var(--accent);
    cursor: pointer;
    font-size: 10px;
    margin-left: 1px;
    opacity: 0.85;
  }
  .z.akt .zu {
    color: #fff;
  }
  .zu:hover {
    opacity: 1;
    text-decoration: underline;
  }
  .var {
    display: block;
    margin: 2px 0 2px 12px;
    padding-left: 8px;
    border-left: 2px solid var(--line);
    color: var(--muted-text, inherit);
  }
  .kom {
    color: #2e7d32;
    font-style: italic;
    margin: 0 3px;
  }
  .ev {
    color: var(--muted);
    font-size: 11.5px;
    margin: 0 3px 0 1px;
    font-variant-numeric: tabular-nums;
  }
  .mitte {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: var(--fit);
    min-width: 280px;
  }
  /* bleibt in der Kachel, auch mit dem Zugumstellungs-Knopf (Leon 13.12.) */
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
  }
  .kombox {
    flex: none;
    margin-top: auto;
  }
  h2 {
    font-size: 14px;
    margin: 0 0 6px;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    min-height: 60px;
    font: inherit;
    font-size: 13px;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 6px;
    padding: 6px 8px;
    resize: vertical;
  }
  .kom-kopf {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }
  .kom-kopf h2 {
    margin: 0;
  }
  .knoepfe {
    display: flex;
    gap: 4px;
    margin-left: auto;
  }
  .sep {
    width: 8px;
  }
  .ik {
    padding: 5px 7px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .kmenue {
    position: fixed;
    z-index: 999;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 6px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.3);
    padding: 4px 0;
    min-width: 150px;
    display: flex;
    flex-direction: column;
  }
  .kmenue button {
    border: none;
    background: none;
    text-align: left;
    padding: 5px 14px;
    border-radius: 0;
    font-size: 13px;
  }
  .kmenue button:hover {
    background: var(--accent-soft);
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

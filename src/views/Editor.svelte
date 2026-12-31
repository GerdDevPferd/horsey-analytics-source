<script lang="ts">
  import { varianteHeraus } from '../lib/ergaenzen';
  import { fehlerText } from '../lib/netz';
  import { spaltenZeilen } from '../lib/notation';
  // Handy: welcher der zwei Tab-Bereiche offen ist (auf dem PC sind immer beide offen, die Klasse wirkt nur ≤700px)
  let bereich = $state<'oben' | 'unten'>(localStorage.getItem('ed-bereich') === 'oben' ? 'oben' : 'unten');
  function bereichSetzen(b: 'oben' | 'unten') {
    bereich = b;
    localStorage.setItem('ed-bereich', b);
  }
  // Leon 20.12. (Handy): Tippen auf den offenen Tab bzw. die gewählte Zugquelle schließt den oberen Bereich wieder
  const handy = () => matchMedia('(max-width: 700px)').matches;
  function segKlick(e: MouseEvent) {
    const b = (e.target as HTMLElement).closest('button');
    if (handy() && bereich === 'oben' && b?.classList.contains('an')) bereichSetzen('unten');
    else bereichSetzen('oben');
  }

  import RepBaum from '../lib/RepBaum.svelte';
  import LabelWahl from '../lib/LabelWahl.svelte';
  import * as LB from '../lib/labels.svelte';
  const labels = LB.labels;
  LB.labelsLaden();
  import { rbEinst, loadBuilder } from '../lib/builder.svelte';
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
  import EigeneDbPanel from '../lib/EigeneDbPanel.svelte';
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
  import MaiaPanel from '../lib/MaiaPanel.svelte';
  import SichtPanel from '../lib/SichtPanel.svelte';
  import Reiter from '../lib/Reiter.svelte';
  import Menu from '../lib/Menu.svelte';
  import * as VS from '../lib/sichtbar';
  import type { Key } from '@lichess-org/chessground/types';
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
  /** Stand jeder Datei beim letzten Lesen oder Schreiben. Je Datei: Ein Speichern kann noch laufen, wenn schon die nächste offen ist */
  const inhaltStand = new Map<string, number>();
  let ladeNr = 0;
  let version = $state(0);
  let selKey = $state('0:');
  let dreh = $state(false);
  let engineOn = $state(lsGet('ed-sf') === '1');
  let lines = $state<EngineLine[]>([]);
  let zeigEv = $state(lsGet('ed-ev2') === '1');
  let zeigKom = $state(lsGet('ed-kom2') === '1');
  // Leon 21.12.: Nebenvarianten einklappbar (die Variante mit dem aktuellen Zug bleibt offen)
  let zuVar = $state(new Set<string>());
  const aktPfad = $derived.by(() => {
    const out = new Set<string>();
    for (let e: E | null | undefined = cur; e; e = e.parent) out.add(e.key);
    return out;
  });
  const varOffen = (v: E) => !zuVar.has(v.key) || aktPfad.has(v.key);
  const varKlappen = (v: E) => {
    const n = new Set(zuVar);
    if (n.has(v.key)) n.delete(v.key);
    else {
      n.add(v.key);
      // steht der aktuelle Zug in dieser Variante, springt er an ihren Anfang zurück, sonst bliebe sie offen
      if (aktPfad.has(v.key) && v.parent) waehle(v.parent);
    }
    zuVar = n;
  };
  const alleKlappen = () => {
    if (zuVar.size) return (zuVar = new Set());
    const out = new Set<string>();
    const geh = (e: E) => {
      e.kids.slice(1).forEach((v) => out.add(v.key));
      e.kids.forEach(geh);
    };
    index.roots.forEach(geh);
    zuVar = out;
  };
  // Leon 21.12.: Notation in Spalten wie auf Lichess (wie in der Analyse)
  let spaltenAn = $state(lsGet('ed-spalten') !== '0');
  const spaltenVon = (r: E) =>
    spaltenZeilen(r, { kids: (e) => e.kids, weissAmZug: (e) => e.pos.turn === 'white', nummer: (e) => e.pos.fullmoves, kom: (e) => (zeigKom ? e.kom : '') });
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
    /** ungültige Züge: Der Rest der Linie fehlt dann auch in Trainer und Auswertung */
    const kaputt: string[] = [];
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
          if (!m) return void kaputt.push(c.data.san);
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
    return { map, roots, geordnet, mehr, marke, kaputt };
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
    const rep = [...sichtKreise, ...repArrows(cur ? cur.kids.map((c) => c.uci!) : [])];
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
  // Züge der Linie für den Eröffnungsnamen darunter (Leon 22.12.)
  const namensLinie = $derived.by(() => {
    const zuege: string[] = [];
    let e = cur;
    for (; e?.parent; e = e.parent) zuege.unshift(e.uci!);
    return { zuege, start: e?.fen };
  });
  function zugText(e: E) {
    const p = e.parent!;
    return (p.pos.turn === 'white' ? `${p.pos.fullmoves}.` : `${p.pos.fullmoves}...`) + zeigeSan(e.san!);
  }

  // ---------------- Dateien
  async function laden(f: RepFile, ziel?: { epd?: string; key?: string }, ausKette = false) {
    meldung = '';
    const nr = ++ladeNr;
    if (!ausKette) await saveChain; // sonst käme beim schnellen Zurückwechseln der Text von vor dem Speichern
    const { text, stand: lm } = await readFile(f);
    if (nr !== ladeNr) return; // inzwischen ist eine andere Datei gewählt
    const parsed = T.parseFile(text);
    komKey = null;
    file = f;
    games = parsed.length ? parsed : T.parseFile('[Event "?"]\n\n*');
    inhaltStand.set(f.path, lm);
    colors[f.path] = rbEinst.farbe[f.path] ?? T.colorOf(games, f.name);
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
        inhaltStand.set(f.path, await writeFile(f, text, inhaltStand.get(f.path) ?? 0));
        nachher?.();
      } catch (e) {
        if (e instanceof ChangedOutside) {
          if (file?.path === f.path) await laden(f, { key: selKey }, true);
          meldung = t('ed.changedOutside', { file: f.name });
        } else meldung = fehlerText(e);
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
    if (fs.length) await importieren(fs).catch((x) => message(fehlerText(x)));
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
  /** Leon 22.12.: Variante ab der Stellung (mit den Zügen davor) als eigene Repertoire-Datei, auf Wunsch hier entfernen */
  async function varianteHerausloesen(e: E | null = cur) {
    if (!e?.parent || !file) return;
    komSichern();
    const farbe = meineFarbe;
    const name = await promptText(t('ed.varName', { z: wegText(e) }), `${file.name} ${wegText(e)}`.replace(/[\\/:*?"<>|]/g, '').slice(0, 78), t('ed.weiter'));
    if (!name?.trim()) return;
    const w = await ask(t('ed.varFrage', { z: wegText(e), f: file.name }), t('ed.varBehalten'), t('dlg.cancel'), t('ed.varEntfernen'));
    if (!w) return;
    const r = await neuesRepertoire(name, farbe, '*', T.writeFile([varianteHeraus(games[e.ci], e.path, name.trim(), farbe)]));
    if (r.fehler) return message(r.fehler === 'name' ? t('ed.nameFehlt') : r.fehler.startsWith('exists:') ? t('ed.gibtEs', { n: r.fehler.slice(7) }) : r.fehler);
    if (r.pfad) colors[r.pfad] = farbe;
    if (w === 2) {
      const oben = e.parent.node;
      oben.children.splice(oben.children.indexOf(e.node as ChildNode<PgnNodeData>), 1);
      version++;
      speichern();
      waehle(finde(oben));
    }
    message(t('ed.varFertig', { n: r.pfad! }));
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
  // Pläne im Editor (Leon 13.12.: vor allem für Eröffnungen interessant)
  // Leon 15.12.: rechts oben Tabs Züge (Datenbank/eigene Partien/Maia) · Stockfish · Pläne/Sichtbare Bewertung,
  // darunter Tabs Züge (PGN) · Erklärung · Kommentar
  type Oben = 'zuege' | 'engine' | 'plan';
  // ---- eigene Labels (Leon 19.12.): Stellungen mit einem Label in diesem Repertoire durchklicken
  let lbWahl = $state(localStorage.getItem('ed-label') ?? '');
  $effect(() => localStorage.setItem('ed-label', lbWahl));
  const lbZahl = $derived.by(() => {
    void labels.d;
    const m = new Map<string, number>();
    const gesehen = new Set<string>();
    for (const e of index.geordnet) {
      if (gesehen.has(e.epd)) continue;
      gesehen.add(e.epd);
      for (const n of labels.d.pos[e.epd] ?? []) m.set(n, (m.get(n) ?? 0) + 1);
    }
    return m;
  });
  const lbTreffer = $derived.by(() => {
    void labels.d;
    if (!lbWahl) return [] as E[];
    const gesehen = new Set<string>();
    return index.geordnet.filter((e) => {
      if (gesehen.has(e.epd) || !(labels.d.pos[e.epd] ?? []).includes(lbWahl)) return false;
      gesehen.add(e.epd);
      return true;
    });
  });
  const lbPos = $derived(cur ? lbTreffer.findIndex((e) => e.epd === cur.epd) : -1);
  function lbSpringen(d: number) {
    if (!lbTreffer.length) return;
    const i = lbPos < 0 ? (d > 0 ? 0 : lbTreffer.length - 1) : (lbPos + d + lbTreffer.length) % lbTreffer.length;
    waehle(lbTreffer[i]);
  }
  async function lbUmbenennen() {
    const n = await promptText(t('lb.umbenennenFrage'), lbWahl);
    if (typeof n === 'string' && n.trim() && n.trim() !== lbWahl) {
      await LB.umbenennen(lbWahl, n);
      lbWahl = n.trim();
    }
  }
  async function lbLoeschen() {
    if (!(await ask(t('lb.loeschenFrage', { n: lbWahl }), t('lb.loeschen')))) return;
    await LB.loeschen(lbWahl);
    lbWahl = '';
  }

  type Unten = 'moves' | 'rbaum' | 'labels' | 'wiki' | 'kom';
  let obenTab = $state<Oben>(((v) => (['zuege', 'engine', 'plan'].includes(v) ? (v as Oben) : 'zuege'))(localStorage.getItem('ed-oben') ?? ''));
  let zugQuelle = $state<'l' | 'm' | 'maia' | 'muster' | 'edb'>(((v) => (v === 'm' || v === 'maia' || v === 'muster' || v === 'edb' ? v : 'l'))(localStorage.getItem('ed-zq') ?? ''));
  let planArt = $state<'plan' | 'sicht'>(localStorage.getItem('ed-pa') === 'sicht' ? 'sicht' : 'plan');
  let untenTab = $state<Unten>(((v) => (['moves', 'rbaum', 'labels', 'wiki', 'kom'].includes(v) ? (v as Unten) : 'moves'))(localStorage.getItem('ed-unten') ?? ''));
  const planAn = $derived(obenTab === 'plan' && planArt === 'plan');
  let planVorschau = $state<PlanVorschau | null>(null);
  function obenWahl(k: string) {
    obenTab = k as Oben;
    if (!planAn) planVorschau = null;
    localStorage.setItem('ed-oben', k);
  }
  function untenWahl(k: string) {
    untenTab = k as Unten;
    localStorage.setItem('ed-unten', k);
    if (k === 'moves' && cur) tick().then(() => baumEl?.querySelector(`[data-k="${cur.key}"]`)?.scrollIntoView({ block: 'nearest' }));
  }
  // Sichtbare Bewertung auch im Editor (wie Analyse, eigene Schalter)
  let sicht = $state<VS.Sicht>((() => {
    try {
      return { kontrolle: false, vorposten: false, haengend: false, ...JSON.parse(localStorage.getItem('ed-sicht') ?? '{}') };
    } catch {
      return { kontrolle: false, vorposten: false, haengend: false };
    }
  })());
  $effect(() => {
    try {
      localStorage.setItem('ed-sicht', JSON.stringify(sicht));
    } catch { /* egal */ }
  });
  const sichtAn = $derived(obenTab === 'plan' && planArt === 'sicht');
  const felder = $derived.by(() => {
    if (!sichtAn || !cur) return new Map<string, string>();
    const m = sicht.kontrolle ? VS.kontrollFelder(cur.pos) : new Map<string, string>();
    if (sicht.haengend) for (const [sq, b] of VS.figurenBewertung(cur.pos)) m.set(sq, ((m.get(sq) ?? '') + ' fb-' + b).trim());
    return m;
  });
  const sichtKreise = $derived.by((): DrawShape[] => {
    if (!sichtAn || !cur || !sicht.angreifer) return [];
    return VS.beziehungen(cur.pos, lastMove?.[1]).map((b) => ({ orig: b.von as Key, dest: b.nach as Key, brush: b.art === 'an' ? 'angr' : 'vert' }));
  });
  let optOffen = $state(false);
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
  let steuerEl = $state<HTMLDivElement | null>(null);
  $effect(() => {
    const k = selKey;
    void version;
    if (index.roots[0]?.key === k) return; // Grundstellung: am Handy sonst gleich am Repertoire-Menü vorbeigerollt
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
    await loadBuilder();
    for (const x of folder.files) {
      if (colors[x.path]) continue;
      try {
        colors[x.path] = rbEinst.farbe[x.path] ?? T.colorOf(T.parseFile((await readFile(x)).text), x.name);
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

{#snippet zelle(e: E | null)}
  {#if e === null}<span class="nt-z leer">…</span>{:else}
    {@const m = index.mehr.get(e.epd)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions -->
    <span class="nt-z" class:akt={e.key === selKey} data-k={e.key} onclick={() => waehle(e)} oncontextmenu={(ev) => kontext(ev, e)}
      >{zeigeSan(e.san!)}{#if m && index.marke.has(e.key)}<sup
          class="zu"
          title={t(m.length === 2 ? 'ed.zuEins' : 'ed.zuMehr', { n: m.length - 1 })}
          onclick={(ev) => { ev.stopPropagation(); naechsteUmstellung(e); }}>⇄</sup
        >{/if}{#if e.ev && zeigEv}<span class="ev">{e.ev}</span>{/if}</span
    >
  {/if}
{/snippet}

{#snippet spalten(r: E)}
  {@const zeilen = spaltenVon(r)}
  <div class="nt-spalten">
    {#each zeilen as z, i (i)}
      {#if z.art === 'z'}
        <span class="nt-nr">{z.nr}</span>{@render zelle(z.w)}{#if z.b !== null || z.w === null}{@render zelle(z.b)}{:else if zeilen[i + 1]?.art === 'e'}{@render zelle(null)}{:else}<span class="nt-z leer"></span>{/if}
      {:else}
        <div class="nt-ein">
          {#if z.kom}<span class="kom">{z.kom}</span>{/if}
          {#each z.vars as v (v.key)}{@render variante(v)}{/each}
        </div>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet variante(v: E)}
  {@const offen = varOffen(v)}
  <span class="var" class:zu={!offen}><button type="button" class="vk" title={offen ? t('an.varZu') : t('an.varAuf')} aria-label={offen ? t('an.varZu') : t('an.varAuf')} onclick={() => varKlappen(v)}>{offen ? '−' : '+'}</button>{@render zug(v, true)}{' '}{#if offen}{#if v.kom && zeigKom}<span class="kom">{v.kom}</span>{/if}{@render linie(v, false)}{:else}<button type="button" class="vmehr" onclick={() => varKlappen(v)}>…</button>{/if}</span>
{/snippet}

{#snippet linie(start: E, erste: boolean)}
  {@const kette = (() => { const l: E[] = []; for (let c = start; c.kids.length; c = c.kids[0]) l.push(c); return l; })()}
  {#each kette as n, i}
    {@const haupt = n.kids[0]}
    {@const nrNoetig = i === 0 ? erste : !!kette[i - 1].kids[0].kom || kette[i - 1].kids.length > 1}
    {@render zug(haupt, nrNoetig)}{' '}{#if haupt.kom && zeigKom}<span class="kom">{haupt.kom}</span>{/if}
    {#each n.kids.slice(1) as v (v.key)}
      {@render variante(v)}
    {/each}
  {/each}
{/snippet}

{#if !folder.supported}
  <div class="panel narrow"><p>{t('ed.noSupport')}</p></div>
{:else if folder.status === 'none'}
  <KeinOrdner bereich="editor" />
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
  <div class="ed">
    <div class="mitte">
      {#if cur}
        <Board pos={cur.pos} {orientation} {lastMove} {shapes} {felder} blass={planAn && !!planVorschau} onmove={onBoardMove} inputZiel={steuerEl} gross />
      {/if}
      <NavKachel bind:eingabe={steuerEl} {anfang} zurueck={() => waehle(cur?.parent)} vor={() => waehle(cur?.kids[0])} {ende} drehen={() => (dreh = !dreh)} analyse={zurAnalyse} lichess={aufLichess} pfad={pfad} zuege={namensLinie.zuege} start={namensLinie.start} meldung={meldung || (index.kaputt.length ? t('ed.kaputt', { n: index.kaputt.length, z: index.kaputt.slice(0, 3).join(', ') }) : '')}>
        {#snippet extra()}
          {#if trans && cur}<button class="nk-b" title={t('ed.transT')} onclick={() => naechsteUmstellung()}><Icon name="trans" size={14} /> {trans.indexOf(cur) + 1}/{trans.length}</button>{/if}
        {/snippet}
      </NavKachel>
    </div>

    <div class="rechts" use:passHoehe>
      <!-- Kopfzeile zum Repertoire (Leon 15.12.): Auswahl, der Rest hinter dem Zahnrad -->
      <div class="kopf">
        <span class="fpunkt" class:schwarz={meineFarbe === 'black'} title={meineFarbe === 'black' ? t('ed.black') : t('ed.white')}></span>
        <select class="datei" value={file?.path} onchange={dateiWahl} title={t('ed.datei')} aria-label={t('ed.datei')}>
          {#if weisseDateien.length}<optgroup label={t('ed.white')}>{#each weisseDateien as f (f.path)}<option value={f.path}>{f.name}</option>{/each}</optgroup>{/if}
          {#if schwarzeDateien.length}<optgroup label={t('ed.black')}>{#each schwarzeDateien as f (f.path)}<option value={f.path}>{f.name}</option>{/each}</optgroup>{/if}
        </select>
        <span class="stand muted">{stand}</span>
        <Menu label={t('nav.editor')} oben bind:open={optOffen}>
          <button class="m-b" title={t('ed.neuRepT')} onclick={() => { optOffen = false; neueDatei(); }}>{t('ed.neuRep')}</button>
          <button class="m-b" title={t('ed.neuKapT')} onclick={() => { optOffen = false; neuesKapitel(); }} disabled={!file}>{t('ed.neuKapK')}</button>
          <button class="m-b" title={t('ed.varHerausT')} onclick={() => { optOffen = false; varianteHerausloesen(); }} disabled={!cur?.parent}>{t('ed.varHeraus')}</button>
          {#if folder.intern}
            <!-- Firefox/ohne Ordner: Repertoires im Browser-Speicher -->
            <label class="m-b button" title={t('ff.dateienT')}>{t('ff.dateien')}<input type="file" multiple accept=".pgn" hidden onchange={(e) => { optOffen = false; ffImport(e); }} /></label>
            <button class="m-b" title={t('ff.zipT')} onclick={() => { optOffen = false; zipHerunterladen(); }} disabled={!folder.files.length}>{t('ff.zip')}</button>
          {/if}
          <button class="m-b gefahr" title={t('ed.wegRepT')} onclick={() => { optOffen = false; dateiLoeschen(); }} disabled={!file}><Icon name="del" size={15} /> {t('ed.wegRep')}</button>
        </Menu>
      </div>

      <section class="oben" class:eingeklappt={bereich !== 'oben'}>
        <Reiter tabs={[['zuege', t('ed.tZuege')], ['engine', t('an.engine')], ['plan', t('ed.tPlan')]]} aktiv={obenTab} onwahl={(k) => { if (handy() && bereich === 'oben' && k === obenTab) return bereichSetzen('unten'); obenWahl(k); bereichSetzen('oben'); }}>
          {#snippet rechts()}
            {#if obenTab === 'zuege'}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<span class="seg" onclickcapture={segKlick}>
                <button class:an={zugQuelle === 'l'} onclick={() => { zugQuelle = 'l'; localStorage.setItem('ed-zq', 'l'); }}>{t('ed.qDb')}</button>
                <button class:an={zugQuelle === 'm'} onclick={() => { zugQuelle = 'm'; localStorage.setItem('ed-zq', 'm'); }}>{t('ex.meine')}</button>
                <button class:an={zugQuelle === 'maia'} onclick={() => { zugQuelle = 'maia'; localStorage.setItem('ed-zq', 'maia'); }}>Maia</button>
                <button class:an={zugQuelle === 'muster'} title={t('ex.musterT')} onclick={() => { zugQuelle = 'muster'; localStorage.setItem('ed-zq', 'muster'); }}>{t('ex.musterKurz')}</button>
                <button class:an={zugQuelle === 'edb'} title={t('edb.titelT')} onclick={() => { zugQuelle = 'edb'; localStorage.setItem('ed-zq', 'edb'); }}>{t('edb.kurz')}</button>
              </span>
            {:else if obenTab === 'plan'}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<span class="seg" onclickcapture={segKlick}>
                <button class:an={planArt === 'plan'} onclick={() => { planArt = 'plan'; localStorage.setItem('ed-pa', 'plan'); }}>{t('ed.plaene')}</button>
                <button class:an={planArt === 'sicht'} onclick={() => { planArt = 'sicht'; planVorschau = null; localStorage.setItem('ed-pa', 'sicht'); }}>{t('vs.titel')}</button>
              </span>
            {/if}
          {/snippet}
        </Reiter>
        <div class="tab-inhalt">
          <!-- Stockfish bleibt geladen, damit die Pfeile auch in den anderen Tabs stehen -->
          <div hidden={obenTab !== 'engine'}>{#if cur}<EnginePanel pos={cur.pos} bind:on={engineOn} bind:lines onplay={spielen} />{/if}</div>
          {#if cur && obenTab === 'zuege'}
            {#if zugQuelle === 'maia'}
              <MaiaPanel pos={cur.pos} onplay={spielen} onhover={(u) => (hover = u)} />
            {:else if zugQuelle === 'edb'}
              <EigeneDbPanel pos={cur.pos} {known} ls="ed" onplay={spielen} onhover={(u) => (hover = u)} />
            {:else}
              <ExplorerPanel pos={cur.pos} {known} ls="ed" farbe={meineFarbe} quelleFest={zugQuelle} onplay={spielen} onhover={(u) => (hover = u)} musterAuto={known.length === 0} />
            {/if}
          {:else if cur && obenTab === 'plan'}
            {#if planArt === 'plan'}
              <PlanPanel pos={cur.pos} eingebettet ls="ed-plan-o" repSeite={meineFarbe} repId={file?.path ?? ''} {repEnden} onspring={(k) => waehle(index.map.get(k))} onvorschau={(v) => (planVorschau = v)} onoeffne={planOeffnen} />
            {:else}
              <SichtPanel bind:sicht />
            {/if}
          {/if}
        </div>
      </section>

      <section class="unten" class:eingeklappt={bereich !== 'unten'}>
        <Reiter klein tabs={[['moves', t('ed.wikiPgn')], ['rbaum', t('rb.tab'), t('rb.tabT')], ['labels', t('lb.tab'), t('lb.tabT')], ['wiki', t('ed.wiki'), t('ed.wikiT')], ['kom', t('ed.comment')]]} aktiv={untenTab} onwahl={(k) => { untenWahl(k); bereichSetzen('unten'); }}>
          {#snippet rechts()}
            {#if untenTab === 'kom'}
              <button class="ik" title={t('ed.komSp') + ': ' + t('ed.komSpT')} aria-label={t('ed.komSp')} onclick={() => komSichern(true)}><Icon name="save" size={16} /></button>
            {/if}
            {#if untenTab === 'moves'}
              <button class="ik" class:an={zeigEv} title={t('ed.showEval') + ': ' + t('ed.showEvalT')} aria-label={t('ed.showEval')} onclick={() => { zeigEv = !zeigEv; lsSet('ed-ev2', zeigEv ? '1' : '0'); }}><Icon name="gauge" size={16} /></button>
              <button class="ik" class:an={zeigKom} title={t('ed.showComments') + ': ' + t('ed.showCommentsT')} aria-label={t('ed.showComments')} onclick={() => { zeigKom = !zeigKom; lsSet('ed-kom2', zeigKom ? '1' : '0'); }}><Icon name="message" size={16} /></button>
              <button class="ik" class:an={zuVar.size > 0} title={t('an.alleVarT')} aria-label={t('an.alleVarT')} onclick={alleKlappen}><Icon name={zuVar.size ? 'unfold' : 'fold'} size={16} /></button>
              <button class="ik" class:an={spaltenAn} title={t('an.spaltenT')} aria-label={t('an.spaltenT')} onclick={() => { spaltenAn = !spaltenAn; lsSet('ed-spalten', spaltenAn ? '1' : '0'); }}><Icon name="table" size={16} /></button>
            {/if}
            <button class="ik" title={t('ed.mainline') + ': ' + t('ed.mainlineT')} aria-label={t('ed.mainline')} onclick={() => aktion('haupt')}><Icon name="main" size={16} /></button>
            <button class="ik" title={t('ed.promote') + ': ' + t('ed.promoteT')} aria-label={t('ed.promote')} onclick={() => aktion('hoch')}><Icon name="up" size={16} /></button>
            <button class="ik" title={t('ed.delete') + ': ' + t('ed.deleteT')} aria-label={t('ed.delete')} onclick={() => aktion('loeschen')}><Icon name="del" size={16} /></button>
          {/snippet}
        </Reiter>
        <div class="baum" bind:this={baumEl} hidden={untenTab !== 'moves'}>
          {#if !folder.files.length}<span class="muted">{t('ed.keine')}</span>{/if}
          {#each index.roots as r (r.key)}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
            <div class="kap" class:akt={r.key === selKey} data-k={r.key} onclick={() => waehle(r)}>{T.chapterName(games[r.ci], r.ci)}</div>
            <div>{#if r.kom && zeigKom}<span class="kom">{r.kom}</span>{/if}{#if spaltenAn}{@render spalten(r)}{:else}{@render linie(r, true)}{/if}</div>
          {/each}
        </div>
        {#if untenTab === 'rbaum'}
          <div class="baum"><RepBaum roots={index.roots} farbe={meineFarbe} aktiv={cur?.key ?? ''} onwahl={(k) => waehle(index.map.get(k.key))} /></div>
        {:else if untenTab === 'labels'}
          <div class="baum">
            {#if cur}
              <div class="lb-zeile"><span class="muted">{t('lb.diese')}</span> <LabelWahl epd={cur.epd} /></div>
            {/if}
            {#if labels.d.namen.length}
              <div class="lb-zeile">
                <select bind:value={lbWahl} aria-label={t('lb.waehlen')}>
                  <option value="">{t('lb.waehlen')}</option>
                  {#each labels.d.namen as n (n)}<option value={n}>{n} ({lbZahl.get(n) ?? 0})</option>{/each}
                </select>
                {#if lbWahl}
                  <button type="button" onclick={() => lbSpringen(-1)} disabled={!lbTreffer.length} aria-label={t('lb.zurueck')} title={t('lb.zurueck')}>◀</button>
                  <button type="button" onclick={() => lbSpringen(1)} disabled={!lbTreffer.length} aria-label={t('lb.vor')} title={t('lb.vor')}>▶</button>
                  <span class="muted">{lbPos >= 0 ? lbPos + 1 + ' / ' : ''}{lbTreffer.length}</span>
                  <button type="button" class="link" onclick={lbUmbenennen}>{t('lb.umbenennen')}</button>
                  <button type="button" class="link" onclick={lbLoeschen}>{t('lb.loeschen')}</button>
                {/if}
              </div>
              {#if lbWahl}
                <ul class="lb-liste">
                  {#each lbTreffer as e (e.key)}
                    <li><button type="button" class="link" class:akt={e.key === cur?.key} onclick={() => waehle(e)}>{e.parent ? wegText(e) : T.chapterName(games[e.ci], e.ci)}</button></li>
                  {:else}
                    <li class="muted">{t('lb.keineHier')}</li>
                  {/each}
                </ul>
              {/if}
            {:else}
              <p class="muted">{t('lb.leer')}</p>
            {/if}
          </div>
        {:else if untenTab === 'wiki'}
          <div class="baum">
            {#if wikiHtml}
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
              <span class="muted">{t('ed.keinWiki')}</span>
            {/if}
          </div>
        {:else if untenTab === 'kom'}
          <div class="kom-box">
            <textarea placeholder={t('ed.komPlatz')} bind:value={komText} oninput={komInput} onblur={() => komSichern()}></textarea>
          </div>
        {/if}
      </section>
    </div>
  </div>

  {#if kmenue}
    <div class="kmenue" style:left="{kmenue.x}px" style:top="{kmenue.y}px" use:kmenuePlatz>
      <button onclick={() => kmenueAktion('loeschen')}>{t('ed.delete')}</button>
      <button onclick={() => kmenueAktion('haupt')}>{t('ed.mainline')}</button>
      <button onclick={() => kmenueAktion('hoch')}>{t('ed.promote')}</button>
      <button onclick={() => { const e = kmenue && index.map.get(kmenue.key); kmenue = null; varianteHerausloesen(e || null); }}>{t('ed.varHeraus')}</button>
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
  .wiki { font-size: 13px; line-height: 1.5; }
  .wiki :global(p) { margin: 0 0 8px; }
  .wiki :global(h2), .wiki :global(h3) { font-size: 14px; margin: 16px 0 8px; }
  .wiki :global(a) { color: var(--accent); }
  .narrow {
    max-width: 560px;
  }
  .narrow button {
    margin-top: 8px;
  }
  .auch {
    padding: 4px 16px;
    font-size: 12.5px;
    background: var(--accent-soft);
    border-radius: 6px;
    margin-bottom: 8px;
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
    font-size: 13px;
    padding-bottom: 8px;
  }
  .kopf .datei {
    font-size: 14px;
    font-weight: 600;
    min-width: 0;
    max-width: 60%;
  }
  .fpunkt {
    display: inline-block;
    flex: none;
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
  .stand {
    font-size: 12px;
  }
  /* Leon 15.12.: Brett links mit Navigation darunter, rechts oben Tabs (Züge, Stockfish, Pläne), darunter Züge/Erklärung/Kommentar */
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 200px));
    display: grid;
    grid-template-columns: auto minmax(360px, 1fr);
    gap: 8px 32px;
    align-items: start;
  }
  .rechts {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    max-width: 760px;
  }
  .oben,
  .unten {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .oben {
    flex: 1 1 45%;
  }
  .unten {
    flex: 1 1 55%;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .tab-inhalt {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  .tab-inhalt :global(section.panel) {
    padding-top: 0;
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 6px;
    overflow: hidden;
  }
  .seg button {
    border: none;
    border-radius: 0;
    background: none;
    padding: 2px 9px;
    font-size: 12px;
    color: var(--muted);
  }
  .seg button + button {
    border-left: 1px solid var(--line);
  }
  .seg button.an {
    background: var(--accent-soft);
    color: var(--text);
  }
  .kom-box {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .kom-box textarea {
    flex: 1;
    resize: none;
  }
  .baum {
    flex: 1;
    min-height: 0;
    overflow: auto;
    font-size: 13.5px;
    line-height: 1.7;
    padding: 2px 2px 8px;
  }
  .baum[hidden] {
    display: none;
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
    padding: 1px 4px;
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
    margin: 2px 0 2px 16px;
    padding-left: 8px;
    border-left: 2px solid var(--line);
    color: var(--muted-text, inherit);
  }
  .kom {
    color: #2e7d32;
    font-style: italic;
    margin: 0 4px;
  }
  .ev {
    color: var(--muted);
    font-size: 11.5px;
    margin: 0 4px 0 1px;
    font-variant-numeric: tabular-nums;
  }
  .mitte {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    width: var(--fit);
    min-width: 280px;
    /* Leon 19.12.: kein Extra-Platz links – der Bewertungsbalken steht im schmalen Rand vor dem Brett */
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
  .ik {
    padding: 4px 8px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .ik.an {
    color: var(--accent);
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
    .mitte { width: var(--brett-fit); min-width: 0; justify-self: center; margin-left: 0; }
    .rechts { height: auto !important; min-width: 0; }
    .tab-inhalt, .baum { max-height: 32vh; }
    /* Handy (Leon 15.12.): kein langes Scrollen – beide Tab-Bereiche scrollen selbst, Umschalter kleiner */
    /* Handy (Leon 15.12.): nur ein Bereich offen – der andere zeigt nur seine Tableiste; Tippen auf einen Tab öffnet ihn */
    section.eingeklappt > :not(:first-child) { display: none !important; }
    section.oben:not(.eingeklappt) .tab-inhalt, section.unten:not(.eingeklappt) > :not(:first-child) { max-height: max(220px, calc(var(--vh) - var(--brett-fit) - 250px)); overflow: auto; }
    .seg button { font-size: 12px; padding: 3px 7px; white-space: nowrap; }
  }
  .lb-zeile {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .lb-liste {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 13px;
  }
  .lb-liste li {
    padding: 2px 0;
  }
  .lb-liste .akt {
    font-weight: 600;
  }
</style>

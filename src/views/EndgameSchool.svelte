<script lang="ts">
  import { istAktiv } from '../lib/ansicht.svelte';
  import { fehlerText } from '../lib/netz';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  // Trainer › Endspiele › Lektionen (Leon 13.12.): systematischer Endspielkurs. Links Kapitel und Lektionen mit Sternen,
  // Mitte Brett, rechts Prinzip und Übung. Gegner = Lichess-Tablebase (bis 7 Steine), sonst Stockfish.
  import { onDestroy, onMount, tick as gezeichnet, untrack, type Snippet } from 'svelte';
  import { normalizeMove } from 'chessops/chess';
  import { parseUci, makeUci } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import { parseFen } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import Help from '../lib/Help.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import * as TB from '../lib/tasten.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { Engine } from '../lib/engine';
  import * as ES from '../lib/endgames';
  import { schmal } from '../lib/handy.svelte';
  import * as S from '../lib/endspielSchule';
  import { tageBis } from '../lib/faelligkeit';
  import * as VR from '../lib/endspielVorrat';
  import * as EE from '../lib/endspielEigene';
  import { funde, sucheFunde } from '../lib/eigeneFunde.svelte';
  import { geuebt, thema } from '../lib/endspielPraxis';
  import EigeneEndspiele, { kommtVor, verpasst } from '../lib/EigeneEndspiele.svelte';

  /** auftrag: von außen gewählte Lektion, wahlweise mit einer Stellung zum Ausspielen (aus „Gewonnen oder remis?“) */
  let { vorne, zuPartien, zurPraxis, auftrag }: { vorne?: Snippet; zurPraxis?: (thema: string) => void; zuPartien?: (kapitel: string) => void; auftrag?: { lektion: string; u?: S.Uebung; seite?: 'w' | 'b' } | null } = $props();

  const en = $derived(i18n.lang === 'en');
  const tx = (x: { de: string; en: string } | undefined) => (x ? (en ? x.en : x.de) : '');

  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('esk-' + k);
      localStorage.setItem('esk-' + k, v);
    } catch {}
    return null;
  };

  let fort = $state.raw<S.FortschrittDaten>({});
  S.ladeFortschritt().then((d) => (fort = d));

  // „Für dich zuerst“: Lektionen und Praxis-Themen nach dem, was in deinen Partien vorkam und Punkte kostete
  const ERSTE = 5;
  let zuerstOffen = $state(LS('zuerst') !== '0');
  $effect(sucheFunde);
  const raenge = $derived(EE.rangliste(funde(), (id) => (thema(id) ? geuebt(fort, id) : (fort[id + '#neu']?.geschafft ?? 0))));
  const zuerst = $derived((raenge.some((r) => r.punkte) ? raenge.filter((r) => r.punkte) : raenge).slice(0, ERSTE));

  // Endspiele aus deinen Partien je Kapitel (Zuordnung nach Material)
  let ausPartien = $state.raw<Record<string, number>>({});
  ES.loadEndgames().then((d) => {
    const z: Record<string, number> = {};
    for (const a of Object.values(d.aufgaben)) {
      const k = S.kapitelVon(a.fen);
      if (k) z[k] = (z[k] ?? 0) + 1;
    }
    ausPartien = z;
  });

  // Wiederholung: Liste der fälligen Übungen (beim Start festgehalten), Position darin
  let wdh = $state.raw<string[] | null>(null);
  let wdhPos = $state(0);
  let jetzt = $state(Date.now());
  const tick = setInterval(() => (jetzt = Date.now()), 30000);
  onDestroy(() => clearInterval(tick));
  const faellig = $derived(S.faellige(fort, jetzt));
  const naechste = $derived(faellig.length ? null : S.naechsteFaellig(fort, jetzt));
  /** heute mit Uhrzeit, in den nächsten Tagen mit Wochentag, sonst mit Datum: „Fr“ allein hieß auch in drei Wochen */
  function wannText(z: number): string {
    const tage = tageBis(jetzt, z);
    const o: Intl.DateTimeFormatOptions = tage < 1 ? { hour: '2-digit', minute: '2-digit' } : tage < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' };
    return new Date(z).toLocaleString(en ? 'en-GB' : 'de-DE', o);
  }
  function wiederholen() {
    if (!faellig.length) return;
    wdh = [...faellig];
    wdhPos = 0;
    wdhStarte();
  }
  function wdhStarte() {
    if (!wdh) return;
    const id = wdh[wdhPos];
    const f = S.finde(id);
    if (!f) return;
    lekId = f.l.id;
    dreh = false;
    // schon einmal geschafft: das Thema wiederholen, nicht die auswendig gelernte Stellung
    const neu = f.i >= 0 && S.artVon(f.u) === 'spiel' && f.u.stufe !== 1 && !f.u.matt && (fort[id]?.box ?? 0) >= 1 && vorrat ? VR.neueUebung(vorrat, f.l.id, nNeu(f.l), f.u.ziel) : null;
    spiele(neu ?? f.u, f.i, id);
  }

  // Neue Stellungen aus dem Vorrat
  let vorrat = $state.raw<VR.Vorrat | null>(null);
  VR.ladeVorrat().then((v) => (vorrat = v), () => {}); // offline ohne Vorrat bleiben die festen Stellungen
  const nNeu = (l: S.Lektion) => fort[S.neuId(l)]?.geschafft ?? 0;
  function neue() {
    const u = vorrat && VR.neueUebung(vorrat, akt.l.id, nNeu(akt.l));
    if (!u) return;
    wdh = null;
    dreh = false;
    spiele(u, NEU, '');
  }

  const ALLE = S.KAPITEL.flatMap((k) => k.lektionen.map((l) => ({ k, l })));
  let lekId = $state(LS('lektion') && ALLE.some((x) => x.l.id === LS('lektion')) ? LS('lektion')! : ALLE[0].l.id);
  const akt = $derived(ALLE.find((x) => x.l.id === lekId) ?? ALLE[0]);
  // Handy: nach dem letzten Zug Ergebnis und „Weiter“ ins Bild holen
  $effect(() => {
    if (lauf?.ende && schmal.current) gezeichnet().then(() => wurzel?.querySelector('.aufgabe-kasten .es-ende')?.scrollIntoView({ block: 'nearest' }));
  });
  const gibtNeue = $derived(!!vorrat?.[akt.l.id]);
  let wurzel = $state<HTMLElement>();
  // Handy (Leon 30.12.: „Lektionen kann man nicht wirklich auswählen und spielen“): erst die Liste über die ganze Seite,
  // nach dem Antippen Brett und Lektion ohne Liste. Am PC steht beides nebeneinander.
  let inLektion = $state(false);
  const zeigeListe = $derived(!schmal.current || !inLektion);
  const zeigeLektion = $derived(!schmal.current || inLektion);
  async function zurListe() {
    inLektion = false;
    wdh = null;
    await gezeichnet();
    wurzel?.querySelector('.lek.akt:not(.grund)')?.scrollIntoView({ block: 'center' });
  }
  /** Handy: neuer Schritt, der Text unter dem Brett beginnt wieder oben */
  async function nachOben() {
    if (!schmal.current) return;
    await gezeichnet();
    for (let e = wurzel?.querySelector('.ed-r') as HTMLElement | null; e && e.tagName !== 'MAIN'; e = e.parentElement) e.scrollTop = 0;
    window.scrollTo(0, 0);
  }
  const LESEN = -1;
  const NEU = -2;
  /** Nummer der festen Übung, LESEN = Prinzip lesen, NEU = Stellung aus dem Vorrat (auch einzeln gemerkte) */
  let uIdx = $state(LESEN);
  let uebung = $state.raw<S.Uebung | null>(null);
  /** worunter das Ergebnis vermerkt wird; '' = neue Stellung */
  let merkId = '';
  let seite: 'w' | 'b' | undefined;
  let lauf = $state.raw<S.Lauf | null>(null);
  let denkt = $state(false);
  // Schritte ohne Tablebase: Felder anklicken, Antwort wählen, geführte Zugfolge
  const art = $derived(uebung ? S.artVon(uebung) : 'spiel');
  let gewaehlt = $state.raw<string[]>([]);
  let daneben = $state.raw<string[]>([]);
  let nichtDer = $state(false);
  const folge = $derived(uebung?.folge && lauf ? S.folgeStand(uebung, lauf) : null);
  let dreh = $state(false);
  let meldung = $state('');
  let lage = $state.raw<ES.Lage | null>(null);
  let zeich = $state<{ h: number; shapes: DrawShape[] }>({ h: 0, shapes: [] });
  let offenKap = $state<Record<string, boolean>>({});
  // Enter/Leertaste direkt nach dem letzten Zug (z. B. beim Tippen des Zugs) soll das Ergebnis nicht überspringen
  let endeZeit = 0;

  let engine: Engine | null = null;
  const ev: ES.Ev = async (...a) => {
    engine ??= new Engine();
    await engine.whenReady();
    return engine.evalOnce(...a);
  };
  onDestroy(() => engine?.destroy());

  const fromFen = (f: string) => Chess.fromSetup(parseFen(f).unwrap()).unwrap();
  const br = $derived(lauf ? S.brett(lauf) : null);
  // Test-Hilfe (nur Entwicklung): aktuelle Stellung für Playwright
  $effect(() => {
    if (import.meta.env.DEV) (window as unknown as { __eskFen: string | null }).__eskFen = br ? S.fenVon(br.b) : null;
  });
  const dran = $derived(!!lauf && !!br && S.dranIch(lauf, br.b));

  function waehle(id: string) {
    wdh = null;
    inLektion = true;
    nachOben();
    lekId = id;
    LS('lektion', id);
    uIdx = LESEN;
    uebung = null;
    lauf = null;
    lage = null;
    meldung = '';
    zeich = { h: 0, shapes: [] };
    dreh = false;
  }

  function starte(i: number) {
    const u = akt.l.uebungen[i];
    if (u) return spiele(u, i, S.uebungId(akt.l, i));
  }
  const nochmal = () => uebung && spiele(uebung, uIdx, merkId, seite);
  async function spiele(u: S.Uebung, i: number, id: string, fuer?: 'w' | 'b') {
    uebung = u;
    inLektion = true;
    nachOben();
    uIdx = i < 0 ? NEU : i;
    merkId = id;
    seite = fuer;
    meldung = '';
    zeich = { h: 0, shapes: [] };
    lage = null;
    denkt = false;
    gewaehlt = [];
    daneben = [];
    nichtDer = false;
    lauf = S.neuerLauf(akt.l, u, fuer);
    if (S.artVon(u) === 'spiel') await nachZug();
  }

  async function schrittFertig() {
    if (!lauf || !uebung || lauf.ende) return;
    endeZeit = Date.now();
    lauf = { ...lauf, ende: 'geschafft', grund: '' };
    const [id, u, st] = [merkId, uebung, S.sterne(lauf)];
    fort = await S.aendereFortschritt((d) => S.vermerkeSchritt(d, id, u, true, st));
  }
  function feld(f: string) {
    if (!uebung?.richtig || !lauf || lauf.ende || gewaehlt.includes(f) || daneben.includes(f)) return;
    zeich = { h: 0, shapes: [] };
    if (uebung.richtig.includes(f)) {
      gewaehlt = [...gewaehlt, f];
      if (gewaehlt.length === uebung.richtig.length) schrittFertig();
    } else {
      daneben = [...daneben, f];
      lauf = { ...lauf, zurueck: lauf.zurueck + 1 };
    }
  }
  function antwort(i: number) {
    if (!uebung?.antworten || !lauf || lauf.ende || daneben.includes('' + i)) return;
    if (i === uebung.loesung) {
      gewaehlt = ['' + i];
      schrittFertig();
    } else {
      daneben = [...daneben, '' + i];
      lauf = { ...lauf, zurueck: lauf.zurueck + 2 };
    }
  }
  async function folgeZug(zug: string) {
    if (!lauf || !uebung || !folge?.zug) return;
    zeich = { h: 0, shapes: [] };
    if (zug !== folge.zug) {
      nichtDer = true;
      lauf = { ...lauf, zurueck: lauf.zurueck + 1 };
      return;
    }
    nichtDer = false;
    lauf = { ...lauf, zuege: [...lauf.zuege, zug] };
    const l = lauf;
    const a = S.folgeStand(uebung, l).antwort;
    if (a) {
      await new Promise((f) => setTimeout(f, 450));
      if (lauf !== l) return;
      lauf = { ...l, zuege: [...l.zuege, a] };
    }
    if (l.zuege.length + 1 >= uebung.folge!.length * 2) schrittFertig();
  }

  /** nach jedem Zug: prüfen, ggf. Ergebnis speichern, ggf. Gegner ziehen lassen */
  async function nachZug() {
    if (!lauf) return;
    const s: S.Lauf = { ...lauf, zuege: [...lauf.zuege] };
    const r = await S.pruefe(s, ev);
    if (lauf.start !== s.start) return;
    lauf = s;
    if (r?.lage) lage = r;
    if (s.ende) {
      endeZeit = Date.now();
      const ok = s.ende === 'geschafft';
      const [id, u, l] = [merkId, uebung, akt.l];
      if (id && !id.includes('#f:')) fort = await S.aendereFortschritt((d) => S.vermerke(d, id, ok, S.sterne(s)));
      else if (u) fort = await S.aendereFortschritt((d) => S.vermerkeNeu(d, l, u, ok, S.sterne(s)));
      return;
    }
    const { b } = S.brett(s);
    if (!S.dranIch(s, b)) await gegner();
  }

  async function gegner() {
    if (!lauf || lauf.ende) return;
    denkt = true;
    const start = lauf.start;
    const n = lauf.zuege.length;
    try {
      const { b } = S.brett(lauf);
      const z = await S.gegnerZug(S.fenVon(b), ev);
      if (z && lauf && lauf.start === start && lauf.zuege.length === n) lauf = { ...lauf, zuege: [...lauf.zuege, z] };
    } catch (ex) {
      meldung = 'Engine: ' + fehlerText(ex);
      denkt = false;
      return; // sonst fragte nachZug() gleich wieder
    }
    denkt = false;
    await nachZug();
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!lauf || !br || !dran || denkt) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(br.b, m);
    if (!br.b.isLegal(nm)) return;
    if (art === 'folge') return folgeZug(makeUci(nm));
    meldung = '';
    zeich = { h: 0, shapes: [] };
    lauf = { ...lauf, zuege: [...lauf.zuege, makeUci(nm)] };
    await nachZug();
  }

  async function zurueck() {
    if (!lauf || denkt || !lauf.zuege.length || art !== 'spiel') return;
    const s = { ...lauf, zuege: [...lauf.zuege] };
    S.zuruecknehmen(s);
    lauf = s;
    zeich = { h: 0, shapes: [] };
    meldung = '';
    const r = await ES.lage(S.fenVon(S.brett(s).b), s.ich, ev);
    if (lauf === s && r.lage) lage = r;
  }

  async function hinweis() {
    if (!lauf || !br || !dran || denkt) return;
    if (zeich.h === 2) {
      zeich = { h: 0, shapes: [] };
      return;
    }
    if (art === 'wahl') return;
    if (art === 'felder') {
      const f = uebung?.richtig?.find((x) => !gewaehlt.includes(x));
      if (!f || zeich.h) return;
      zeich = { h: 1, shapes: [{ orig: f as Key, brush: 'blue' }] };
      lauf = { ...lauf, hilfen: lauf.hilfen + 1 };
      return;
    }
    const fen = S.fenVon(br.b);
    const r = art === 'folge' ? { zuege: folge?.zug ? [folge.zug] : [] } : await ES.hinweis(fen, lauf.ich, ev);
    if (!lauf || !br || S.fenVon(br.b) !== fen) return;
    if ('fehler' in r) {
      meldung = r.fehler;
      return;
    }
    if (zeich.h === 0) lauf = { ...lauf, hilfen: lauf.hilfen + 1 };
    const zuege = r.zuege.slice(0, 3);
    if (zeich.h === 1 && zuege.length) zeich = { h: 2, shapes: zuege.map((u) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'blue' })) };
    else zeich = { h: 1, shapes: [...new Set(zuege.map((u) => u.slice(0, 2)))].map((v) => ({ orig: v as Key, brush: 'blue' })) };
  }

  function weiter() {
    if (wdh) {
      if (wdhPos + 1 < wdh.length) {
        wdhPos++;
        wdhStarte();
      } else {
        wdh = null;
        meldung = t('esk.wdhFertig');
      }
      return;
    }
    if (uIdx >= 0 && uIdx + 1 < akt.l.uebungen.length) starte(uIdx + 1);
    else if (gibtNeue) neue();
    else naechsteLektion();
  }
  const lekNr = $derived(ALLE.findIndex((x) => x.l.id === akt.l.id));
  const naechsteLektion = () => lekNr + 1 < ALLE.length && waehle(ALLE[lekNr + 1].l.id);

  if (untrack(() => auftrag)) {
    const a = untrack(() => auftrag)!;
    waehle(a.lektion);
    if (a.u) spiele(a.u, NEU, '', a.seite);
    // Lektion in der Liste zeigen
    onMount(() => {
      const e = wurzel?.querySelector<HTMLElement>('.lek.akt');
      const l = e?.closest<HTMLElement>('.liste');
      if (e && l) l.scrollTop = e.offsetTop - l.offsetTop - l.clientHeight / 2;
    });
  }

  async function zurAnalyse() {
    if (!lauf) return;
    await openInAnalysis(lauf.start, lauf.zuege, lauf.zuege.length, '', lauf.ich === 'b');
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
    const a = TB.welche(e, ['rueckgaengig', 'esNochmal', 'hinweis', 'weiter', 'drehen', 'analyse']);
    const enter = e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey;
    if (a === 'rueckgaengig') {
      e.preventDefault();
      zurueck();
    } else if (a === 'esNochmal' && lauf) {
      e.preventDefault();
      nochmal();
    } else if (a === 'hinweis') {
      e.preventDefault();
      hinweis();
    } else if ((a === 'weiter' || enter) && uIdx === LESEN) {
      e.preventDefault();
      starte(S.naechsterSchritt(fort, akt.l));
    } else if ((a === 'weiter' || enter) && lauf?.ende && Date.now() - endeZeit > 700) {
      e.preventDefault();
      if (lauf.ende === 'geschafft') weiter();
      else nochmal();
    } else if (a === 'drehen') dreh = !dreh;
    else if (a === 'analyse') zurAnalyse();
  }

  // ---------------- Anzeige
  const bildPos = $derived.by(() => {
    try {
      return fromFen(akt.l.bild?.fen ?? akt.l.uebungen[0].fen);
    } catch {
      return fromFen(akt.l.uebungen[0].fen);
    }
  });
  const formen = (b?: S.Marken): DrawShape[] => [
    ...(b?.felder ?? []).map((f) => ({ orig: f as Key, brush: 'green' })),
    ...(b?.rot ?? []).map((f) => ({ orig: f as Key, brush: 'red' })),
    ...(b?.pfeile ?? []).map((p) => ({ orig: p.slice(0, 2) as Key, dest: p.slice(2, 4) as Key, brush: 'green' })),
  ];
  const bildShapes = $derived(formen(akt.l.bild));
  const laufShapes = $derived([
    ...(lauf && !lauf.zuege.length ? formen(uebung?.marken) : []),
    ...(art === 'felder' ? formen({ felder: gewaehlt, rot: daneben }) : []),
    ...zeich.shapes,
  ]);
  // Schritte einer Lektion nach Stufen, für die Leiste
  const stufen = $derived(([1, 2, 3] as const).map((st) => ({ st, ix: akt.l.uebungen.flatMap((u, i) => ((u.stufe ?? 2) === st ? [i] : [])) })).filter((x) => x.ix.length));
  const zielText = $derived.by(() => {
    if (!uebung) return '';
    if (uebung.matt) return t('esk.zielMattIn', { n: uebung.matt });
    if (uebung.koenigAuf || uebung.ichAuf) return t('esk.zielAuftrag');
    if (uebung.ziel === 'remis') return t('esk.zielRemis') + (uebung.halten ? ' (' + t('esk.zielZuege', { n: uebung.halten }) + ')' : '');
    return akt.l.bis === 'matt' ? t('esk.zielMatt') : t('esk.zielGewinn');
  });
  const auftragJetzt = $derived(art === 'folge' && !lauf?.ende ? tx([...(uebung?.folge ?? [])].slice(0, (folge?.nr ?? 0) + 1).reverse().find((f) => f.t)?.t) : tx(uebung?.auftrag));
  const zeigePos = $derived(lauf && br ? br.b : bildPos);
  // Fragen immer aus Sicht von Weiß: Vergleichspaare mit Weiß und Schwarz am Zug sollen gleich aussehen
  const orientation = $derived<'white' | 'black'>(((art === 'wahl' ? 'w' : lauf ? lauf.ich : akt.l.uebungen[0]?.fen.split(' ')[1]) === 'b') !== dreh ? 'black' : 'white');
  const lastMove = $derived.by((): [string, string] | undefined => {
    const m = lauf?.zuege.at(-1);
    return m ? [m.slice(0, 2), m.slice(2, 4)] : undefined;
  });
  const GRUND = $derived<Record<string, string>>({
    matt: t('es.g.matt'),
    patt: t('es.g.patt'),
    wiederholung: t('es.g.wdh'),
    '50': t('es.g.f50'),
    material: t('es.g.mat'),
    umgewandelt: t('esk.g.umw'),
    gehalten: t('esk.g.gehalten', { n: uebung?.halten ?? S.HALTEN }),
    koenig_allein: t('es.g.allein'),
    gekippt: '',
    erreicht: '',
    zuLang: t('esk.g.zuLang', { n: uebung?.matt ?? 0 }),
  });
  const status = $derived.by(() => {
    if (!lauf) return { txt: '', kl: '' };
    if (lauf.ende === 'geschafft') {
      const st = S.sterne(lauf);
      return { txt: t('esk.geschafft') + ' ' + '★'.repeat(st) + '☆'.repeat(3 - st) + (GRUND[lauf.grund] ? ' · ' + GRUND[lauf.grund] : ''), kl: 'ende' };
    }
    if (lauf.ende === 'verpasst' && lauf.grund === 'gekippt') return { txt: lauf.ziel === 'gewinn' ? t('esk.verpasstG') : t('esk.verpasstR'), kl: 'verloren' };
    if (lauf.ende) return { txt: t('esk.nicht') + (GRUND[lauf.grund] ? ' · ' + GRUND[lauf.grund] : ''), kl: 'verloren' };
    if (art === 'felder') return daneben.length && !gewaehlt.length ? { txt: t('esk.felderNein'), kl: '' } : { txt: t('esk.felderNoch', { n: (uebung?.richtig?.length ?? 0) - gewaehlt.length }), kl: '' };
    if (art === 'wahl') return { txt: daneben.length ? t('esk.wahlNein') : '', kl: 'verloren' };
    if (art === 'folge' && nichtDer) return { txt: t('esk.folgeNein'), kl: 'verloren' };
    if (denkt || !dran) return { txt: t('es.denkt'), kl: '' };
    return { txt: t('es.dran') + (br?.b.isCheck() ? t('es.schach') : ''), kl: '' };
  });
  const LN = $derived({ gewinn: t('es.gewinn'), remis: t('es.remisL'), verlust: t('es.verlust') });
  const zugZeilen = $derived.by(() => {
    if (!lauf || !br) return [];
    const teile = lauf.start.split(' ');
    const weissStart = teile[1] !== 'b';
    let nr = +(teile[5] || 1);
    const zeilen: { nr: string; z: string[] }[] = [];
    br.sans.forEach((z, i) => {
      const w = weissStart ? i % 2 === 0 : i % 2 === 1;
      if (w || i === 0) zeilen.push({ nr: nr + (w ? '.' : '…'), z: w ? [] : [''] });
      zeilen[zeilen.length - 1].z.push(zeigeSan(z));
      if (!w) nr++;
    });
    return zeilen;
  });
  const kapSterne = (k: S.Kapitel) => k.lektionen.reduce((a, l) => {
    const x = S.lektionSterne(fort, l);
    return { s: a.s + x.sterne, m: a.m + x.max };
  }, { s: 0, m: 0 });
</script>

<svelte:window onkeydown={onKey} />

{#snippet beginnen()}
  {@const ls = S.lektionSterne(fort, akt.l)}
  <button class="primary" onclick={() => starte(S.naechsterSchritt(fort, akt.l))}>{ls.fertig && ls.fertig < akt.l.uebungen.length ? t('esk.weiter') : t('esk.beginnen')}</button>
{/snippet}
{#snippet leiste()}
  <div class="uebungen">
    {#each stufen as x (x.st)}
      <span class="stufe" title={t(('esk.stufeT' + x.st) as 'esk.stufeT1')}>{t(('esk.stufe' + x.st) as 'esk.stufe1')}</span>
      {#each x.ix as i}
        {@const f = fort[S.uebungId(akt.l, i)]}
        <button class="u" class:akt={i === uIdx} disabled={!!wdh} class:ok={!!f?.geschafft} onclick={() => starte(i)} title={f?.geschafft ? '★'.repeat(f.sterne) : ''}>{i + 1}</button>
      {/each}
    {/each}
    {#if lauf && gibtNeue}<button class="u" class:akt={uIdx === NEU} disabled={!!wdh} title={t('esk.neueT')} onclick={neue}>{t('esk.neue')}</button>{/if}
    {#if wdh}<span class="klein wdh-z">{t('esk.wdh')} {wdhPos + 1}/{wdh.length}</span>{/if}
  </div>
{/snippet}

<div class="ed" class:rollt={!zeigeLektion} bind:this={wurzel}>
  <!-- Leon 19.12.: Kopfzeile rechts neben dem Brett, damit das Brett oben steht wie in den anderen Trainer-Reitern -->
  <div class="kopf">
    {#if zeigeListe}{@render vorne?.()}{:else}<button class="zur-liste" onclick={zurListe}>‹ {t('esk.alleLektionen')}</button>{#if lauf && uIdx >= 0}<span class="klein">{tx(akt.l.titel)} · {uIdx + 1}/{akt.l.uebungen.length}</span>{/if}{/if}
    <span style="margin-left:auto"></span>
    {#if zeigeListe}<Help text={t('esk.kopf')} />{:else if uIdx === LESEN}{@render beginnen()}{/if}
  </div>
  {#if zeigeListe}<div class="ed-l kasten liste">
    <div class="wdh">
      {#if wdh}
        <span><b>{t('esk.wdh')}</b> {wdhPos + 1}/{wdh.length}</span>
        <button class="klein-k" onclick={() => (wdh = null)}>{t('esk.wdhStop')}</button>
      {:else if faellig.length}
        <button class="primary" title={t('esk.wdhT')} onclick={wiederholen}>{t('esk.wdhN', { n: faellig.length })}</button>
      {:else}
        <span class="klein" title={t('esk.wdhT')}>{naechste ? t('esk.wdhNaechste', { z: wannText(naechste) }) : t('esk.wdhLeer')}</span>
      {/if}
    </div>
    {#if zuerst.length}
      <div class="kap zuerst">
        <button class="kap-t" title={t('ef.titelT')} aria-expanded={zuerstOffen} onclick={() => { zuerstOffen = !zuerstOffen; LS('zuerst', zuerstOffen ? '1' : '0'); }}>
          <span>{zuerstOffen ? '▾' : '▸'} {t('ef.titel')}</span>
        </button>
        {#if zuerstOffen}
          {#each zuerst as r (r.lektion)}
            <button class="lek grund" class:akt={r.lektion === lekId} onclick={() => (thema(r.lektion) ? zurPraxis?.(r.lektion) : waehle(r.lektion))}>
              <span>{tx(thema(r.lektion)?.titel ?? ALLE.find((x) => x.l.id === r.lektion)?.l.titel)}</span>
              <span class="klein">{r.punkte ? `${t('ef.verpasst')} ${verpasst(r, 'ef.g', 'ef.r')}` : kommtVor(r)}</span>
            </button>
          {/each}
        {/if}
      </div>
    {/if}
    {#each S.KAPITEL as k, ki (k.id)}
      {@const ks = kapSterne(k)}
      {@const zu = offenKap[k.id] === false}
      <div class="kap">
        <button class="kap-t" onclick={() => (offenKap = { ...offenKap, [k.id]: zu })} aria-expanded={!zu}>
          <span>{zu ? '▸' : '▾'} {ki + 1}. {tx(k.titel)}</span><span class="klein">★ {ks.s}/{ks.m}</span>
        </button>
        {#if !zu}
          {#each k.lektionen as l (l.id)}
            {@const ls = S.lektionSterne(fort, l)}
            <button class="lek" class:akt={l.id === lekId} onclick={() => waehle(l.id)}>
              <span>{tx(l.titel)}</span>
              <span class="st" class:voll={ls.fertig === l.uebungen.length} title={t('esk.fertigT', { n: ls.fertig, m: l.uebungen.length }) + (nNeu(l) ? ' · ' + t('esk.neuT', { n: nNeu(l) }) : '')}>{nNeu(l) ? `+${nNeu(l)} · ` : ''}{ls.fertig}/{l.uebungen.length} · ★ {ls.sterne}</span>
            </button>
          {/each}
          {#if ausPartien[k.id] && zuPartien}
            <button class="aus-partien" title={t('esk.ausPartienT')} onclick={() => zuPartien?.(k.id)}>{t('esk.ausPartien', { n: ausPartien[k.id] })} ›</button>
          {/if}
        {/if}
      </div>
    {/each}
  </div>{/if}
  {#if zeigeLektion}<div class="ed-m">
    <div class="brett">
      {#if zeigePos}
        <Board pos={zeigePos} {orientation} {lastMove} shapes={lauf ? laufShapes : bildShapes} interactive={!!lauf && dran && !denkt && art !== 'wahl'} feldwahl={lauf && art === 'felder' ? feld : undefined} keyinput={art !== 'felder' && art !== 'wahl'} onmove={ziehen} />
      {:else}
        <div class="leer-brett"></div>
      {/if}
    </div>
    {#if meldung}<div class="meldung">{meldung}</div>{/if}
  </div>
  <div class="ed-r">
    <div class="kasten prinzip" class:kurz={!!lauf}>
      <div class="lek-kopf">
        <b>{tx(akt.l.titel)}</b>
        <span class="klein">{tx(akt.k.titel)}</span>
        {#if akt.k.lichess}<a class="li" href={akt.k.lichess} target="_blank" rel="noopener" title={t('esk.lichessT')}><LichessLogo /> {t('esk.lichess')}</a>{/if}
      </div>
      {#if uIdx === LESEN && akt.k.lektionen[0].id === akt.l.id}<p class="einl">{tx(akt.k.einleitung)}</p>{/if}
      {#if lauf}
        <details class="nachlesen"><summary>{t('esk.nachlesen')}</summary><div class="text">{@html tx(akt.l.prinzip)}</div></details>
        {#if schmal.current}<div class="leiste-u">{@render leiste()}</div>{/if}
      {:else}
        <div class="text">{@html tx(akt.l.prinzip)}</div>
      {/if}
      {#if uIdx === LESEN}<EigeneEndspiele rang={raenge.find((r) => r.lektion === akt.l.id)} />{/if}
      {#if uIdx === LESEN}
        {@render leiste()}
        <div class="es-ende">
          {@render beginnen()}
          {#if gibtNeue}<button title={t('esk.neueT')} onclick={neue}>{t('esk.neue')}</button>{/if}
        </div>
      {/if}
    </div>
    {#if uebung && lauf}
      <div class="kasten aufgabe-kasten">
        {#if !schmal.current}{@render leiste()}{/if}
        {#if uebung.text}<div class="text schritt-text">{@html tx(uebung.text)}</div>{/if}
        {#if auftragJetzt}<div class="auftrag">{#if art === 'folge' && !lauf.ende}<span class="klein">{t('esk.zugNr', { n: (folge?.nr ?? 0) + 1, m: uebung.folge?.length ?? 0 })}</span>{' '}{/if}{auftragJetzt}</div>{/if}
        {#if art === 'spiel'}<div class="klein ziel">{t('esk.ziel')}: <b>{zielText}</b> · {t('es.du')} {lauf.ich === 'w' ? t('ed.white') : t('ed.black')}</div>{/if}
        {#if uebung.antworten}
          <div class="antworten">
            {#each uebung.antworten as a, i}
              <button class:richtig={gewaehlt.includes('' + i)} class:falsch={daneben.includes('' + i)} disabled={!!lauf.ende || daneben.includes('' + i)} onclick={() => antwort(i)}>{tx(a)}</button>
            {/each}
          </div>
        {/if}
        <div class="sp-status {status.kl}">{status.txt}</div>
        {#if lauf.ende === 'geschafft' && uebung.schluss}<div class="schluss">{tx(uebung.schluss)}</div>{/if}
        {#if lage?.lage}
          <div class="es-lage">{t('es.lage')}: <span class="lg {lage.lage}">{LN[lage.lage]}</span>{#if lage.quelle === 'tablebase'}<span class="klein">{t('es.tb')}{lage.dtm ? ' · ' + t('esk.dtm', { n: Math.ceil(Math.abs(lage.dtm) / 2) }) : ''}</span>{:else if lage.quelle === 'stockfish'}<span class="klein">{t('es.sf')} {lage.wert ?? ''}</span>{/if}</div>
        {/if}
        {#if lauf.ende}
          <div class="es-ende">
            {#if lauf.ende === 'geschafft'}
              <button class="primary" onclick={weiter}>{wdh ? (wdhPos + 1 < wdh.length ? t('esk.naechste') : t('esk.wdhEnde')) : uIdx >= 0 && uIdx + 1 < akt.l.uebungen.length ? t('esk.schrittW') : gibtNeue ? t('esk.neue') : t('esk.naechsteL')}</button>
              <button onclick={nochmal}>{t('es.nochmal')}</button>
              {#if !wdh && gibtNeue && lekNr + 1 < ALLE.length && (uIdx < 0 || uIdx + 1 >= akt.l.uebungen.length)}<button onclick={naechsteLektion}>{t('esk.naechsteL')}</button>{/if}
            {:else}
              <button class="primary" onclick={zurueck} disabled={!lauf.zuege.length}>{t('esk.zurueckVersuch')}</button>
              <button onclick={nochmal}>{t('es.nochmal')}</button>
            {/if}
          </div>
        {/if}
      </div>
      <div class="kasten sp-knoepfe">
        {#if art === 'spiel'}<button class="ikon" title={t('es.zurT')} aria-label={t('es.zurT')} disabled={!lauf.zuege.length || denkt} onclick={zurueck}><Icon name="undo" /></button>{/if}
        {#if art !== 'wahl'}<button title={art === 'felder' ? t('esk.hintFeldT') : t('esk.hintT')} disabled={!!lauf.ende || !dran || denkt} onclick={hinweis}>{t('tr.hint')}</button>{/if}
        <button title={t('es.nochmalT')} onclick={nochmal}>{t('es.nochmal')}</button>
        <button class="ikon" title={t('es.drehT')} aria-label={t('es.drehT')} onclick={() => (dreh = !dreh)}><Icon name="flip" /></button>
        <button class="ikon" title={t('es.anT')} aria-label={t('es.anT')} onclick={zurAnalyse}><Icon name="brett" /></button>
        {#if art === 'spiel'}<span class="klein">{t('esk.hilfen', { h: lauf.hilfen, z: lauf.zurueck })}</span>{/if}
      </div>
      {#if art === 'spiel' || art === 'folge'}<div class="kasten sp-zuege">
        {#each zugZeilen as zl, i}
          <div><span class="nr">{zl.nr}</span>{#each zl.z as z, j}<span class="z" class:letzt={i === zugZeilen.length - 1 && j === zl.z.length - 1}>{z}</span>{/each}</div>
        {/each}
      </div>{/if}
    {/if}
  </div>{/if}
</div>

<style>
  .kopf { display: flex; gap: 8px 8px; align-items: center; flex-wrap: wrap; min-height: 32px; white-space: nowrap; margin-bottom: 8px; font-size: 13px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto 300px minmax(260px, 1fr); grid-template-rows: auto 1fr; gap: 8px 32px; align-items: start; justify-content: start; }
  .ed > .kopf { grid-column: 2 / 4; grid-row: 1; margin-bottom: 0; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .ed > .ed-m { grid-column: 1; grid-row: 1 / 3; }
  .ed > .ed-l { grid-column: 2; grid-row: 2; }
  .ed > .ed-r { grid-column: 3; grid-row: 2; }
  .kasten { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 8px 16px; }
  .ed-l { width: 300px; flex: none; max-height: calc(var(--vh) - 150px); overflow: auto; padding: 8px; }
  .ed-m { order: -3; flex: none; display: flex; flex-direction: column; gap: 8px; }
  .brett { width: var(--fit); min-width: 280px; }
  .meldung { font-size: 13px; color: #c62828; }
  .ed-r { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 8px; max-height: calc(var(--vh) - 150px); }
  .kap + .kap { margin-top: 8px; }
  .wdh { display: flex; align-items: center; gap: 8px; justify-content: space-between; padding: 4px 8px 8px; border-bottom: 1px solid var(--line); margin-bottom: 8px; font-size: 13px; }
  .liste .wdh button.primary { width: auto; background: var(--accent); color: var(--accent-text); justify-content: center; }
  .liste .wdh .klein-k { width: auto; font-size: 12.5px; color: var(--muted); text-decoration: underline; }
  .liste .aus-partien { font-size: 12.5px; color: var(--accent); padding-left: 16px; justify-content: flex-start; }
  .wdh-z { color: var(--accent) !important; font-weight: 600; }
  .liste button { display: flex; justify-content: space-between; gap: 8px; width: 100%; text-align: left; background: none; border: none; border-radius: 6px; padding: 5px 8px; font: inherit; color: inherit; cursor: pointer; }
  .kap-t { font-weight: 600; font-size: 14px; }
  .lek { font-size: 13px; padding-left: 16px !important; }
  .liste button:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .lek.akt { background: var(--accent-soft); }
  .liste .grund { flex-direction: column; gap: 0; }
  .st { white-space: nowrap; color: var(--muted); font-size: 12px; }
  .st.voll { color: #2e7d32; font-weight: 600; }
  .prinzip { overflow: auto; flex: 0 1 auto; min-height: 80px; font-size: 14px; line-height: 1.5; }
  .prinzip.kurz { max-height: 32vh; }
  .prinzip .text :global(p) { margin: 0 0 8px; }
  .prinzip .text :global(ul) { margin: 0 0 8px; padding-left: 16px; }
  .einl { margin: 8px 0 8px; font-style: italic; color: var(--muted); }
  .lek-kopf { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; font-size: 15px; }
  .li { margin-left: auto; font-size: 12.5px; display: inline-flex; align-items: center; gap: 4px; }
  .li :global(svg) { width: 14px; height: 14px; }
  .uebungen { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .uebungen .u { min-width: 28px; padding: 2px 8px; }
  .uebungen .u.ok { border-color: #2e7d32; color: #2e7d32; }
  .uebungen .u.akt { background: var(--accent); color: var(--accent-text); border-color: var(--accent); }
  .uebungen .klein { margin-left: 8px; }
  .stufe { font-size: 12.5px; color: var(--muted); }
  .stufe:not(:first-child) { margin-left: 8px; }
  .auftrag { margin-top: 8px; font-size: 15px; font-weight: 600; }
  .schritt-text { margin-top: 8px; font-size: 14px; line-height: 1.5; }
  .schritt-text :global(p) { margin: 0 0 8px; }
  .schritt-text :global(ul) { margin: 0 0 8px; padding-left: 16px; }
  .ziel { margin-top: 4px; }
  .schluss { margin-top: 4px; font-size: 14px; line-height: 1.5; }
  .antworten { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
  .antworten button { text-align: left; }
  .antworten .richtig { border-color: #2e7d32; color: #2e7d32; opacity: 1; }
  .antworten .falsch { border-color: #c62828; color: #c62828; }
  .nachlesen summary { cursor: pointer; font-size: 13px; color: var(--accent); }
  .nachlesen .text { margin-top: 8px; }
  .aufgabe-kasten { overflow: auto; flex: 0 1 auto; min-height: 160px; }
  .sp-status { font-size: 16px; font-weight: 600; min-height: 22px; margin-top: 8px; }
  .sp-status.ende { color: #2e7d32; }
  .sp-status.verloren { color: #c62828; }
  .es-lage { margin-top: 8px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
  .lg { font-weight: 700; padding: 2px 10px; border-radius: 12px; color: #fff; }
  .lg.gewinn { background: #2e7d32; }
  .lg.remis { background: #757575; }
  .lg.verlust { background: #c62828; }
  .es-ende { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .sp-knoepfe { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .sp-zuege { flex: 1 1 0; min-height: 50px; overflow: auto; font-size: 14px; line-height: 1.75; font-variant-numeric: tabular-nums; }
  .sp-zuege .nr { color: #888; display: inline-block; min-width: 30px; }
  .sp-zuege .z { display: inline-block; min-width: 64px; }
  .sp-zuege .z.letzt { font-weight: 700; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 900px) { .ed { display: flex; flex-direction: column; } .ed > .kopf { order: -1; } .ed-l { width: auto; } .brett { width: min(var(--brett), 92vw); } }
  /* Handy: Liste oder Lektion über die ganze Seite, Brett bildschirmbreit, Text darunter */
  @media (max-width: 700px) { .ed { gap: 8px; align-items: stretch; } .ed-l { max-height: none; } .liste button { padding: 10px 8px; } .lek { font-size: 15px; } .st { font-size: 13px; } .uebungen { gap: 8px; } .uebungen .u { min-width: 40px; min-height: 36px; } .ed-m { align-items: center; } .ed-r { min-width: 0; max-height: none; } .prinzip.kurz { max-height: none; order: 1; } .leiste-u { margin-top: 16px; } .aufgabe-kasten { min-height: 0; } .auftrag, .schritt-text { margin-top: 0; } .kopf { white-space: normal; } .zur-liste { flex: none; } .kopf .klein { flex: 1 1 0; min-width: 0; } .brett { width: var(--brett-fit); min-width: 0; } }
</style>

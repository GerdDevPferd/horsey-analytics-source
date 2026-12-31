<script lang="ts">
  import { schmal, inSicht } from '../lib/handy.svelte';
  import { fehlerText } from '../lib/netz';
  import { adresse } from '../lib/adressen';
  import { istAktiv, beiWechsel } from '../lib/ansicht.svelte';
  import { beiLernstandWechsel } from '../lib/durchSpeicher.svelte';
  /** versteckt (Reiter im Speicher): keine Tasten */
  const ansichtAktiv = istAktiv();
  import KeinOrdner from '../lib/KeinOrdner.svelte';
  import { escHtml } from '../lib/sicher';
  import { partieLinkHtml } from '../lib/partieLink';
  import TabLeiste from '../lib/TabLeiste.svelte';
  import TrainingsPlan from './TrainingsPlan.svelte';
  import LabelWahl from '../lib/LabelWahl.svelte';
  import { epdVon } from '../lib/labels.svelte';
  import { variantenLaden } from '../lib/varianten.svelte';
  import BlunderTraining from './BlunderTraining.svelte';
  import Woodpecker from './Woodpecker.svelte';
  import BuchLeser from './BuchLeser.svelte';
  import { modus as ansichtModus, hat, type Profil } from '../lib/modus.svelte';
  import { schritt } from '../lib/verlauf.svelte';
  import * as TB from '../lib/tasten.svelte';
  import Icon from '../lib/Icon.svelte';
  import Pferd from '../lib/Pferd.svelte';
  import { opt } from '../lib/options.svelte';
  // Trainer wie seite_trainer im alten Programm: Unterreiter Eröffnungen, Kritische Stellungen, Fallen, Fortschritt.
  // Ablauf wie TRAINER_JS (Züge davor vorspielen, Antwort, Bewertung 1–4 oder „Kommt wieder“, Hinweis in drei Stufen),
  // Rechnung wie tr_naechste/tr_antwort/tr_bewerten/tr_partien_einarbeiten.
  import { openInAnalysis as openAnalysisTab } from '../lib/analysis';
  import { normalizeMove, Chess, type Position } from 'chessops/chess';
  import { makeSan } from 'chessops/san';
  import { parseFen, makeFen } from 'chessops/fen';
  import { parseUci, makeUci, parseSquare, makeSquare } from 'chessops/util';
  import type { NormalMove, Role } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Menu from '../lib/Menu.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import Mehr from '../lib/Mehr.svelte';
  import Help from '../lib/Help.svelte';
  import Tactics from './Tactics.svelte';
  import EndgameArea from './EndgameArea.svelte';
  import Vorteil from './Vorteil.svelte';
  import Spielen from './Spielen.svelte';
  import { t, i18n, zeigeZuege as zz, zeigeSan } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { folder, chooseFolder, regrant, dateiStand } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { openInEditor } from '../lib/nav';
  import * as TR from '../lib/trainer';
  import { trainerZusammen } from '../lib/zusammen';
  import { solangeLeer } from '../lib/wiederkehr.svelte';
  import EroeffnungsName from '../lib/EroeffnungsName.svelte';
  import { eroeffnungsTabelle } from '../lib/eroeffnungsTabelle';
  import { kommentarSetzen } from '../lib/trainerKommentar';
  import { epd } from '../lib/trainer';
  import * as FA from '../lib/traps';
  import * as KR from '../lib/critical';
  import * as B from '../lib/batch.svelte';
  import { haeufigkeiten, rangSetzen } from '../lib/haeufigkeit';
  import { peek, explorerFilter, type Filter } from '../lib/explorer.svelte';
  import { rbEinst, loadBuilder } from '../lib/builder.svelte';
  import { eigeneZuege } from '../lib/eigene';
  import { rareCuts, type RareResult } from '../lib/rare';
  import { buildIndex, checkGame, type RepIndex } from '../lib/games';
  import { run, ensureLoaded } from '../lib/gamesRun.svelte';
  import { wunschAbholen, wunschOffen } from '../lib/startHeld';
  import { trSettings, saveTrSettings, istHandy } from '../lib/trainerSettings.svelte';
  import { wiederText } from '../lib/wiederText';

  type Modus = 'wiederholen' | 'taktik' | 'kritisch' | 'fallen' | 'blunder' | 'besser' | 'woodpecker' | 'buch' | 'endspiele' | 'verwerten' | 'spielen' | 'plan' | 'fortschritt';
  const MODI: Modus[] = ['wiederholen', 'taktik', 'kritisch', 'fallen', 'blunder', 'besser', 'woodpecker', 'buch', 'endspiele', 'verwerten', 'spielen', 'plan', 'fortschritt'];
  const NAMEN: Record<Modus, string> = { wiederholen: 'tr.openings', taktik: 'tr.tactics', kritisch: 'tr.critical', fallen: 'tr.traps', endspiele: 'tr.endgames', verwerten: 'tr.verwerten', spielen: 'tr.play', blunder: 'bl.finden', besser: 'bl.besserTab', woodpecker: 'tr.woodpecker', buch: 'tr.buch', plan: 'tr.plan', fortschritt: 'tr.progress' };
  // Leon 20.12.: Blunder finden, Besserer Zug und Woodpecker sind Tabs unter „Taktiken“ (wie die Werkzeuge im Editor)
  const TAKTIK: Modus[] = ['taktik', 'blunder', 'besser', 'woodpecker'];
  const TAKTIK_NAMEN: Partial<Record<Modus, string>> = { taktik: 'tr.ausPartien' };
  const fromHash = (): Modus => {
    const m = adresse().slice(1).split('/')[1] as Modus;
    return MODI.includes(m) ? m : 'wiederholen';
  };
  let modus = $state<Modus>(fromHash());
  // Anwendungsprofile (Leon 14.12.): Basis = Eröffnungen trainieren, Endspiele, Spielen; der Rest je Profil
  const PROFIL_VON: Partial<Record<Modus, Profil[]>> = { kritisch: ['eroeffnungen', 'vorbereiten'], fallen: ['eroeffnungen'], fortschritt: ['eroeffnungen', 'lernen'], taktik: ['lernen', 'vorbereiten'], endspiele: ['lernen', 'vorbereiten'], verwerten: ['lernen', 'vorbereiten'], plan: ['lernen'], blunder: ['lernen', 'vorbereiten'], besser: ['lernen', 'vorbereiten'], woodpecker: ['lernen'], buch: ['lernen'] };
  const modi = $derived(MODI.filter((m) => !PROFIL_VON[m] || hat(...PROFIL_VON[m]!)));
  // Leon 15.12.: Fortschritt steht in der Auswertung; Kritisch und Fallen sind eine Auswahl im Tab „Eröffnungen“
  const ARTEN: Modus[] = ['wiederholen', 'fallen', 'kritisch'];
  const arten = $derived(ARTEN.filter((m) => modi.includes(m)));
  const taktikModi = $derived(TAKTIK.filter((m) => modi.includes(m)));
  const tabModi = $derived(
    modi
      .filter((m) => m !== 'kritisch' && m !== 'fallen' && m !== 'fortschritt' && (!TAKTIK.includes(m) || m === taktikModi[0]))
      .map((m) => (TAKTIK.includes(m) ? 'taktik' : m)) as Modus[],
  );
  // Leon 22.12.: Reiter aus anderen Profilen stehen unten im Menü ⚙︎; ein Klick schaltet das Profil dazu
  const weitere = $derived(
    (['taktik', 'buch', 'endspiele', 'verwerten', 'plan'] as Modus[])
      .filter((m) => !modi.includes(m))
      .map((m) => ({ k: m as string, label: () => (m === 'taktik' ? `${t('tr.tactics')} (${t('bl.finden')}, ${t('tr.woodpecker')})` : t(NAMEN[m] as never)), profil: 'lernen' as Profil })),
  );
  const tabAktiv = $derived(ARTEN.includes(modus) ? 'wiederholen' : TAKTIK.includes(modus) ? 'taktik' : modus);
  const tabSchluessel = $derived(hat('alles') ? 'tr-tabs' : 'tr-tabs-' + (ansichtModus.profile.join('-') || 'einfach'));
  $effect(() => {
    if (!modi.includes(modus)) go('wiederholen');
  });
  const en = $derived(i18n.lang === 'en');

  let reps = $state.raw<LoadedRep[]>([]);
  let cards = $state.raw<Map<string, TR.Card>>(new Map());
  let allCards = $state.raw<Map<string, TR.Card>>(new Map());
  let zKarten = $state.raw<Map<string, TR.Card>>(new Map()); // tr_zahlen zählt immer die gewählten Repertoire-Stellungen
  let data = $state<TR.TrainerData | null>(null);
  let crit = $state.raw<KR.CriticalData>({ geprueft: {} });
  let stufe = $state<KR.Stufe>('mittel');
  let fallenZeit = $state<number | undefined>();
  let rare = $state.raw<RareResult | null>(null);
  let geladen = $state(false);

  // Karte und Brett
  let card = $state.raw<TR.Card | null>(null);
  let leer = $state(false);
  let shown = $state.raw<Position | null>(null);
  let lastMove = $state<[string, string] | undefined>();
  let rahmen = $state('');
  /** Auswahl „sofort“ bei „Automatisch weiter“ */
  const SOFORT = 0.01;
  /** stärkster Hinweis bei dieser Aufgabe (0 keiner, 1 Figur, 2 Zug), auch wenn er wieder ausgeblendet ist */
  let geholfen = $state(0);
  const hoechste = $derived(TR.hoechstNote(geholfen));
  /** ohne eigene Bewertung zählt richtig als „Gut“, mit Hinweis weniger */
  const note = $derived(Math.min(3, hoechste) as 1 | 2 | 3);
  const hilfeText = () => (geholfen ? `<br><span class=klein>${esc(t(geholfen > 1 ? 'tr.hilfeZug' : 'tr.hilfeFigur'))}</span>` : '');
  let zeich = $state<{ h: number; shapes: DrawShape[] }>({ h: 0, shapes: [] });
  let umg = $state(false); // F: Brett gedreht
  let fertig = $state(false);
  let offen = $state(false); // Bewertung 1–4 offen
  let laeuft = $state(false); // Züge werden vorgespielt
  let zweiter = $state(false); // zweiter Versuch nach Kommentar-Hinweis
  let knoepfe = $state<'frage' | 'weiter' | 'noten' | ''>('');
  let aufgabe = $state(''); // HTML
  let info = $state(''); // HTML
  let vorschau = $state<Record<number, number>>({});
  let gezeigt: { start: string; weg: string[] } | null = null;
  let anim = 0;
  let idxAlle: RepIndex | null = null;
  let menuOffen = $state(false);
  let wahl = $state<string[]>([]);

  const askPos = $derived(card ? TR.positionOf(card) : null);
  const orientation = $derived<'white' | 'black'>(((card?.farbe ?? 'white') === 'black') !== umg ? 'black' : 'white');
  /** zählt hoch, solange nichts zu üben ist: Zahlen hängen auch an der Uhr */
  let takt = $state(0);
  const z = $derived(takt >= 0 && data ? TR.counts(data, zKarten, trSettings.newPerDay) : null);
  /** falsch Gespieltes, das in der nächsten Stunde wiederkommt */
  function gleichWieder(karten: Map<string, TR.Card>): number {
    const bald = Date.now() / 1000 + 3600;
    let n = 0;
    for (const k of karten.keys()) {
      const x = data?.karten[k];
      if (x && !TR.interval(x) && TR.faelligAm(x) <= bald) n++;
    }
    return n;
  }
  const gleich = $derived(z && !(z.due + z.newToday) ? gleichWieder(zKarten) : 0);
  /** Leon 25.12.: heute ist nichts mehr fällig oder neu. Nicht, wenn die Auswahl leer ist oder eine falsch gespielte
   *  Stellung gleich wiederkommt */
  const allesGelernt = $derived(modus === 'wiederholen' && !!z && !!cards.size && !(z.due + z.newToday) && !gleich);
  const selected = $derived(reps.filter((r) => !trSettings.files.length || trSettings.files.includes(r.file.path)));
  const kurz = $derived(selected.length === reps.length ? t('tr.alle') : t('tr.nVon', { n: selected.length, m: reps.length }));

  function taktikZuletzt(): Modus {
    const m = sessionStorage.getItem('tr-taktik') as Modus;
    return taktikModi.includes(m) ? m : (taktikModi[0] ?? 'taktik');
  }
  function go(m: Modus) {
    if (TAKTIK.includes(m)) sessionStorage.setItem('tr-taktik', m);
    modus = m;
    schritt(`#trainer/${m}`);
    if (ARTEN.includes(m)) rebuild();
  }

  const esc = (x: string) => escHtml(x);
  const files = (rs: LoadedRep[]) => rs.map((r) => ({ name: r.name, color: r.color, games: r.games }));

  // Reiter bleibt im Speicher: nach Änderungen am Repertoire (Editor, Merger …) beim Zurückkommen neu aufbauen
  let gebautBei = -1;
  beiWechsel(() => {
    takt++;
    if (folder.status !== 'ready') return;
    if (gebautBei === dateiStand.n) {
      // von der Startseite kommt eine bestimmte Stellung; beim Neuaufbau holt naechste() sie von selbst
      if (modus === 'wiederholen' && geladen && wunschOffen()) {
        anim++;
        laeuft = false;
        naechste();
      }
      return;
    }
    if (ARTEN.includes(modus)) rebuild();
    else loadAll().then(async (r) => ((reps = r), (data = await TR.loadData()), (gebautBei = dateiStand.n)));
  });

  const reihe = () => (modus === 'wiederholen' ? TR.queue(data!, cards, trSettings.newPerDay) : TR.queueAll(data!, cards));
  solangeLeer(
    () => leer && geladen && ARTEN.includes(modus),
    () => {
      if (!data || laeuft) return;
      if (reihe().length) naechste();
      else takt++;
    },
  );

  // „Partie durcharbeiten“ (Analyse) hat Karten beantwortet: sonst schriebe der nächste Zug hier den alten Stand zurück
  beiLernstandWechsel(async () => {
    if (data) data = await TR.loadData();
  });

  async function rebuild() {
    gebautBei = dateiStand.n;
    geladen = false;
    await variantenLaden();
    reps = await loadAll();
    idxAlle = null;
    rare = (await get<RareResult>('rare')) ?? null;
    const cuts = trSettings.ohneSelten ? rareCuts(rare) : null;
    if (modus === 'fallen') {
      const fs = (await get<{ share: number; loss: number }>('traps-settings')) ?? { share: 10, loss: 15 };
      const td = await FA.loadTraps();
      fallenZeit = td.zeit;
      const list = FA.entries(FA.oppPositions(reps), td, buildIndex(reps), fs.share, fs.loss);
      zKarten = TR.buildCards(files(selected), cuts);
      cards = FA.cards(list, (x) => t(x.antwort.length ? 'fa.cardText' : 'fa.cardTextSf', { mv: zeigeSan(x.san), a: Math.round(x.m.anteil * 100), l: Math.round(x.m.verlust) }));
    } else if (modus === 'kritisch') {
      crit = await KR.loadCritical();
      stufe = (await get<KR.Stufe>('kr-stufe')) ?? 'mittel';
      allCards = TR.buildCards(files(reps));
      zKarten = TR.buildCards(files(selected), cuts);
      await raenge(zKarten);
      cards = KR.visible(zKarten, crit, stufe);
    } else {
      const neu = TR.buildCards(files(selected), cuts);
      await raenge(neu);
      cards = neu;
      allCards = zKarten = cards;
    }
    data = await TR.loadData();
    if (TR.zuegeErgaenzen(data, zKarten)) await save();
    geladen = true;
    gezeigt = null;
    naechste();
  }

  /** Leon 22.12.: neue Stellungen nach Häufigkeit – Zahlen nur aus dem Speicher (Abdeckung, Stellungen, Editor) */
  async function raenge(karten: Map<string, TR.Card>) {
    if (!trSettings.haeufigZuerst) return;
    await loadBuilder();
    const filter = [await get<Filter>('rs-filter'), $state.snapshot(rbEinst.filter), $state.snapshot(explorerFilter)].filter((f): f is Filter => !!f && f.db !== 'masters');
    const p = await haeufigkeiten(files(selected), {
      db: async (pos) => {
        const fen = makeFen(pos.toSetup());
        for (const f of filter) {
          const r = await peek(fen, f);
          if (r) return r;
        }
        return null;
      },
      eigene: eigeneZuege,
    });
    rangSetzen(karten, p);
  }

  async function save() {
    const x = data && ($state.snapshot(data) as TR.TrainerData);
    try {
      // Karten, die ein anderes Fenster inzwischen beantwortet hat, auch hier übernehmen
      if (x && (await TR.saveData(x)) && data) trainerZusammen(data, x);
    } catch { /* gemeldet von db.ts; der Stand bleibt im Speicher und geht mit der nächsten Antwort mit */ }
  }

  /** wofür zuletzt eingearbeitet wurde: Partien, Karten, Lernstand */
  let eingearbeitet: unknown[] = [];
  // tr_partien_einarbeiten: vor jeder Karte im Modus Eröffnungen, gerechnet nur, wenn sich etwas geändert hat
  async function partienEinarbeiten() {
    if (!data || !trSettings.fromGames) return;
    const g = await ensureLoaded().catch(() => null);
    if (!g || !data) return;
    const jetzt = () => [run.version, cards, data];
    if (jetzt().every((x, i) => x === eingearbeitet[i])) return;
    // ergebnis_check: gespeicherten Abgleich nehmen, sonst jetzt gegen alle Repertoires prüfen
    idxAlle ??= buildIndex(reps);
    const list = Object.values(g.partien).map((e) => (e.check ? e : { ...e, check: checkGame(e, idxAlle!) }));
    // am einfachen Objekt rechnen: über den $state-Proxy dauert es bei vielen Karten ein Vielfaches
    const roh = $state.snapshot(data) as TR.TrainerData;
    if (TR.applyGames(roh, cards, list as never) > 0) {
      data = roh;
      eingearbeitet = jetzt();
      await save();
    } else eingearbeitet = jetzt();
  }

  const ivText = (n: number) => `${n} ${n === 1 ? t('tr.tag') : t('tr.tage')}`;
  const tageText = (n: number) => (n === 0 ? wiederText() : t('tr.inTagen', { n, t: n === 1 ? t('tr.tag') : t('tr.tageDat') }));

  function startPos(c: TR.Card): Position {
    return Chess.fromSetup(parseFen(c.start).unwrap()).unwrap();
  }
  function sansOf(c: TR.Card, weg = c.weg): string[] {
    const p = startPos(c);
    const out: string[] = [];
    for (const u of weg) {
      const m = parseUci(u)!;
      out.push(makeSan(p, m));
      p.play(m);
    }
    return out;
  }
  function wegText(c: TR.Card): string {
    const sans = sansOf(c);
    if (!sans.length) return t('tr.start');
    const p = startPos(c);
    let nr = p.fullmoves;
    let w = p.turn === 'white';
    return sans
      .map((s, i) => {
        const x = (w ? nr + '. ' : i === 0 ? nr + '… ' : '') + s;
        if (!w) nr++;
        w = !w;
        return x;
      })
      .join(' ');
  }
  const pfad = $derived(card ? wegText(card) : '');
  // Leon 19.12.: Linie unter dem Brett – Maus über einem Zug zeigt die Stellung danach auf dem Brett
  const pfadZuege = $derived.by(() => {
    if (!card) return [] as { text: string; i: number }[];
    const sans = sansOf(card);
    const p = startPos(card);
    let nr = p.fullmoves;
    let w = p.turn === 'white';
    return sans.map((sx, i) => {
      const text = (w ? nr + '. ' : i === 0 ? nr + '… ' : '') + sx;
      if (!w) nr++;
      w = !w;
      return { text, i };
    });
  });
  let pfadVorschau = $state<{ pos: Position; last: [string, string] } | null>(null);
  function pfadZeigen(i: number | null) {
    if (i === null || !card || laeuft) return (pfadVorschau = null);
    const p = startPos(card);
    for (let j = 0; j <= i; j++) p.play(parseUci(card.weg[j])!);
    const u = card.weg[i];
    pfadVorschau = { pos: p, last: [u.slice(0, 2), u.slice(2, 4)] };
  }
  // Kommentar direkt im Trainer bearbeiten (Leon 19.12.) – nach der Lösung per ✎
  let komEdit = $state<string | null>(null);
  let komMeldung = $state('');
  async function komSpeichern() {
    if (!card || komEdit === null) return;
    const c = card;
    const alt = c.kom;
    const neu = komEdit.trim();
    try {
      const n = await kommentarSetzen(c, neu, reps);
      c.kom = neu;
      const altHtml = alt ? `<br><i>${esc(alt)}</i>` : '';
      const neuHtml = neu ? `<br><i>${esc(neu)}</i>` : '';
      if (altHtml && aufgabe.includes(altHtml)) aufgabe = aufgabe.replace(altHtml, neuHtml);
      else if (neuHtml) aufgabe = aufgabe.replace(/(<b>[^]*?<\/b>)/, `$1${neuHtml}`);
      komMeldung = n ? t('tr.komGespeichert', { n }) : t('tr.komNichtGefunden');
    } catch (e) {
      komMeldung = fehlerText(e);
    }
    komEdit = null;
  }
  // Eröffnungsname (Optionen › Trainer): tiefste benannte Stellung der Linie; vor der Lösung ohne den Lösungszug
  let namen = $state.raw<Record<string, string> | null>(null);
  $effect(() => {
    if (trSettings.nameMode !== 'nie' && !namen) eroeffnungsTabelle().then((x) => (namen = x)).catch(() => {});
  });
  function nameVon(c: TR.Card, mitLoesung: boolean): string {
    if (!namen || trSettings.nameMode === 'nie') return '';
    const p = startPos(c);
    let n = namen[epd(p)] ?? '';
    for (const u of mitLoesung ? [...c.weg, c.loesung[0]] : c.weg) {
      p.play(parseUci(u)!);
      n = namen[epd(p)] ?? n;
    }
    return n;
  }
  /** Nach der Lösung: „nachher“ immer, „nach Fehler“ nur bei falsch, „vorher“ nur, wenn der Lösungszug einen neuen
   *  Namen bringt – sonst stand derselbe Name doppelt da (Leon 20.12.). */
  function nameNachher(c: TR.Card, richtig: boolean): boolean {
    const n = nameVon(c, true);
    if (!n) return false;
    const m = trSettings.nameMode;
    return m === 'nachher' || (m === 'falsch' && !richtig) || (m === 'vorher' && n !== nameVon(c, false));
  }
  const nameHtml = (c: TR.Card, mitLoesung: boolean) => {
    const n = nameVon(c, mitLoesung);
    return n ? `<span class=eroeff>${esc(n)}</span>` : '';
  };

  async function naechste(skip = '') {
    if (laeuft || !data) return;
    TR.tagPruefen(data);
    takt++;
    if (modus === 'wiederholen') await partienEinarbeiten();
    const alle = reihe();
    const liste = alle.filter((k) => k !== skip);
    // Startseite: mit der Stellung anfangen, die dort auf dem Brett stand (auch wenn sie nicht fällig ist)
    const wunsch = modus === 'wiederholen' ? wunschAbholen() : '';
    const k = cards.has(wunsch) ? wunsch : (liste.length ? liste : alle)[0];
    fertig = false;
    offen = false;
    zweiter = false;
    komEdit = null;
    komMeldung = '';
    geholfen = 0;
    rahmen = '';
    zeich = { h: 0, shapes: [] };
    knoepfe = 'frage';
    if (!k) {
      card = null;
      leer = true;
      shown = null;
      aufgabe = esc(t(allesGelernt ? 'tr.allesGelernt' : gleichWieder(cards) ? 'tr.gleichWieder' : 'tr.leer'));
      info = '';
      knoepfe = '';
      return;
    }
    leer = false;
    const c = cards.get(k)!;
    card = c;
    const x = data.karten[k];
    aufgabe =
      `<b>${esc(t('tr.dran'))}</b> (${esc(c.farbe === 'white' ? t('ed.white') : t('ed.black'))})` +
      (c.datei ? ` · <span class=klein>${esc(c.datei)}</span>` : '') +
      (x ? ` · <span class=klein>${esc(t('tr.iv'))} ${esc(ivText(TR.interval(x)))}</span>` : ` · <span class=klein>${esc(t('tr.neuK'))}</span>`);
    let inf = '';
    if (modus === 'kritisch') {
      const e = crit.geprueft[KR.sig(c)];
      if (e) inf = esc(t('tr.krit', { v: String(e.vorsprung).replace('.', en ? '.' : ',') })) + '. ' + (e.anteil !== null ? esc(t('tr.kritB', { a: e.anteil })) + ' ' : '') + (e.flach ? esc(t('tr.kritC')) : '');
    } else if (modus === 'fallen') inf = esc(c.text ?? '');
    else if (x?.partie) {
      const p = x.partie as { t: number; link?: string; ok: boolean; halbzug?: number; zug?: string };
      const dt = new Date(p.t * 1000).toLocaleDateString(en ? 'en-GB' : 'de-DE');
      inf =
        esc(t('tr.partieP')) +
        partieLinkHtml({ link: p.link, eigen: true }, p.halbzug, dt) +
        ': ' +
        (p.ok ? esc(t('tr.partieOk')) : esc(t('tr.partieAb')) + (p.zug ? ` (${esc(zz(p.zug))})` : ''));
    }
    if (c.kom && trSettings.commentMode === 'vorher') inf += (inf ? '<br>' : '') + `<i>${esc(c.kom)}</i>`;
    info = inf;
    vorspielen(c);
  }

  // Züge davor rasch vorspielen – ab der Stelle, an der sich die Linie vom gerade gezeigten Brett trennt
  function vorspielen(c: TR.Card) {
    const id = ++anim;
    let ab = 0;
    if (gezeigt && gezeigt.start === c.start) while (ab < gezeigt.weg.length && ab < c.weg.length && gezeigt.weg[ab] === c.weg[ab]) ab++;
    const stellungen: { pos: Position; last?: string }[] = [];
    const p = startPos(c);
    for (let i = 0; i <= c.weg.length; i++) {
      if (i >= ab) stellungen.push({ pos: p.clone(), last: c.weg[i - 1] });
      if (i < c.weg.length) p.play(parseUci(c.weg[i])!);
    }
    const zeig = (s: { pos: Position; last?: string }) => {
      shown = s.pos;
      lastMove = s.last ? [s.last.slice(0, 2), s.last.slice(2, 4)] : undefined;
    };
    const los = () => {
      laeuft = false;
      zeig(stellungen[stellungen.length - 1]);
      gezeigt = { start: c.start, weg: [...c.weg] };
    };
    if (stellungen.length <= 1 || trSettings.vorspielen === 'aus') return los();
    laeuft = true;
    const ms = trSettings.vorspielen === 'schnell' ? 110 : trSettings.vorspielen === 'langsam' ? 650 : stellungen.length > 8 ? 220 : 320;
    let i = 0;
    const schritt = () => {
      if (id !== anim) return;
      if (i >= stellungen.length - 1) return los();
      zeig(stellungen[i++]);
      setTimeout(schritt, ms);
    };
    schritt();
  }

  function zugZeigen(c: TR.Card, uci: string, farbe: string) {
    const p = TR.positionOf(c);
    const m = parseUci(uci);
    if (m && p.isLegal(m)) p.play(m);
    shown = p;
    lastMove = [uci.slice(0, 2), uci.slice(2, 4)];
    rahmen = farbe;
    gezeigt = { start: c.start, weg: [...c.weg, uci] };
  }

  /** Lösungen, die zählen: mit „Nur Hauptzüge“ nur der erste eigene Zug (★), sonst alle (Leon 16.12.) */
  const gueltig = (c: TR.Card) => (trSettings.nurHaupt && modus === 'wiederholen' ? c.loesung.slice(0, 1) : c.loesung);
  function loesungText(c: TR.Card): string {
    const p = TR.positionOf(c);
    const mehr = c.loesung.length > 1;
    return c.loesung.map((u, i) => (mehr && i === 0 ? '★' : '') + esc(zeigeSan(makeSan(p, parseUci(u)!)))).join(', ');
  }

  async function antworten(uci: string, aufgeben: boolean) {
    if (!card || !data || fertig || laeuft) return;
    const c = card;
    const richtig = !aufgeben && gueltig(c).includes(uci);
    if (!aufgeben && !richtig && c.loesung.includes(uci)) {
      // Nebenzug bei „Nur Hauptzüge“: weder richtig noch falsch, nochmal versuchen
      const p = TR.positionOf(c);
      info = `<span class=klein>${esc(t('tr.nebenzug', { z: zeigeSan(makeSan(p, parseUci(uci)!)) }))}</span>`;
      shown = p;
      lastMove = c.weg.length ? [c.weg[c.weg.length - 1].slice(0, 2), c.weg[c.weg.length - 1].slice(2, 4)] : undefined;
      return;
    }
    if (zweiter) {
      // zweiter Versuch: ändert die Lernstände nicht mehr
      fertig = true;
      zugZeigen(c, richtig ? uci : c.loesung[0], richtig ? '#2e7d32' : '#c62828');
      aufgabe =
        (richtig ? `<span class=ok>${esc(t('tr.richtig'))}${esc(t('tr.imZweiten'))}</span>` : `<span class=falsch>${esc(t('tr.falsch'))}</span>`) +
        ` ${esc(t('tr.loes'))}<b>${loesungText(c)}</b>` +
        (c.kom ? `<br><i>${esc(c.kom)}</i>` : '') +
        `<br><span class=klein>${esc(t('tr.wieder'))}${esc(wiederText())}</span>`;
      knoepfe = 'weiter';
      return;
    }
    TR.answer(data, c, richtig ? uci : '\u0000');
    await save();
    if (!richtig && !aufgeben && c.kom && trSettings.commentMode === 'falsch') {
      // Kommentar als Hinweis, zweiter Versuch (zählt trotzdem als falsch)
      zweiter = true;
      shown = TR.positionOf(c);
      lastMove = c.weg.length ? [c.weg[c.weg.length - 1].slice(0, 2), c.weg[c.weg.length - 1].slice(2, 4)] : undefined;
      info = `<span class=falsch>${esc(t('tr.falsch'))}</span> ${esc(t('tr.ausKom'))}<i>${esc(c.kom)}</i>` + (trSettings.nameMode === 'falsch' || trSettings.nameMode === 'vorher' ? (nameVon(c, false) ? '<br>' + nameHtml(c, false) : '') : '') + `<br><span class=klein>${esc(t('tr.nochmal'))}</span>`;
      return;
    }
    fertig = true;
    if (richtig && !trSettings.rating && trSettings.autoWeiter > 0 && trSettings.autoWeiter <= SOFORT) {
      // Leon 22.12.: bei „sofort“ geht es ohne grünen Rahmen und ohne „Richtig“ weiter, beides blitzte nur kurz auf
      zugZeigen(c, uci, '');
      TR.rate(data, c, note);
      await save();
      if (card === c && fertig) await naechste();
      return;
    }
    zugZeigen(c, richtig ? uci : c.loesung[0], richtig ? '#2e7d32' : '#c62828');
    let h =
      (richtig ? `<span class=ok>${esc(t('tr.richtig'))}</span>` : `<span class=falsch>${aufgeben ? '' : esc(t('tr.falsch'))}</span>`) +
      ` ${esc(t('tr.loes'))}<b>${loesungText(c)}</b>` +
      (nameNachher(c, richtig) ? `<br>${nameHtml(c, true)}` : '') +
      (c.kom && trSettings.commentMode !== 'nie' ? `<br><i>${esc(c.kom)}</i>` : '');
    if (richtig) vorschau = TR.preview(data.karten[c.key]);
    if (richtig) h += hilfeText();
    if (richtig && trSettings.rating && hoechste > 1) {
      offen = true;
      if (!geholfen) h += `<br><span class=klein>${esc(t('tr.bewerten'))}</span>`;
      knoepfe = 'noten';
    } else if (richtig) {
      TR.rate(data, c, note);
      await save();
      h += `<br><span class=klein>${esc(t('tr.wieder'))}${esc(tageText(vorschau[note]))}</span>`;
      knoepfe = 'weiter';
      // Leon 21.12.: auf Wunsch ohne Leertaste weiter
      if (trSettings.autoWeiter > 0) {
        const k = c;
        setTimeout(() => {
          if (card === k && fertig && !offen) naechste();
        }, trSettings.autoWeiter * 1000);
      }
    } else {
      h += `<br><span class=klein>${esc(t('tr.wieder'))}${esc(wiederText())}</span>`;
      knoepfe = 'weiter';
    }
    aufgabe = h;
  }

  async function bewerten(n: 1 | 2 | 3 | 4) {
    if (!offen || !card || !data) return;
    offen = false;
    TR.rate(data, card, Math.min(n, hoechste) as typeof n);
    await save();
    naechste();
  }

  function tryMove(orig: string, dest: string, promotion?: Role) {
    if (!askPos || fertig || laeuft) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(askPos, m);
    if (!askPos.isLegal(nm)) return;
    antworten(makeUci(nm), false);
  }

  // 1 Klick: ein Klick aufs Zielfeld genügt; können mehrere Figuren dorthin, zählt der Repertoire-Zug
  function oneClick(sq: string) {
    if (!trSettings.oneClick || !askPos || !card || fertig || laeuft) return;
    const to = parseSquare(sq)!;
    const kand: string[] = [];
    // Rochade: Klick auf g1/c1 (g8/c8) – chessops führt sie als König → Turmfeld (Leon 19.12.)
    const koenig = askPos.board.kingOf(askPos.turn);
    if (koenig !== undefined && !askPos.board.get(to)) {
      const kd = askPos.dests(koenig);
      const reihe = askPos.turn === 'white' ? '1' : '8';
      for (const turm of kd) {
        if (askPos.board.get(turm)?.role !== 'rook' || askPos.board.get(turm)?.color !== askPos.turn) continue;
        const ziel = (turm > koenig ? 'g' : 'c') + reihe;
        if (ziel === sq) kand.push(makeUci(normalizeMove(askPos, { from: koenig, to: turm } as NormalMove)));
      }
    }
    for (const [from, dests] of askPos.allDests()) {
      if (!dests.has(to)) continue;
      const piece = askPos.board.get(from);
      const promo = piece?.role === 'pawn' && (sq[1] === '8' || sq[1] === '1');
      const u = makeUci(normalizeMove(askPos, { from, to } as NormalMove));
      kand.push(promo ? makeSquare(from) + sq + 'q' : u);
    }
    if (!kand.length) return;
    const ohneUmw = kand.filter((m) => m.length === 4 || m[4] === 'q');
    if (ohneUmw.length === 1) return antworten(ohneUmw[0], false);
    const z = gueltig(card).find((m) => kand.includes(m)) ?? card.loesung.find((m) => kand.includes(m));
    antworten(z || ohneUmw[0] || kand[0], false);
  }

  // Hinweis in drei Stufen: Startfeld(er) → Zug → wieder weg
  function hinweis() {
    if (!card || fertig || laeuft) return;
    geholfen = Math.max(geholfen, (zeich.h + 1) % 3);
    const BLAU = 'hover';
    if (zeich.h === 2) {
      zeich = { h: 0, shapes: [] };
      return;
    }
    if (zeich.h === 1) {
      zeich = { h: 2, shapes: gueltig(card).map((u) => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: BLAU })) };
      return;
    }
    zeich = { h: 1, shapes: [...new Set(gueltig(card).map((u) => u.slice(0, 2)))].sort().map((s) => ({ orig: s as Key, brush: BLAU })) };
  }

  async function zurAnalyse() {
    if (!card) return;
    const name = (modus === 'kritisch' ? t('tr.kritPrefix') : '') + wegText(card);
    await openAnalysisTab(card.start, card.weg, card.weg.length, name, card.farbe === 'black');
  }
  function zumEditor() {
    if (!card) return;
    openInEditor(card.farbe, sansOf(card));
  }

  function onKey(e: KeyboardEvent) {
    if (!ansichtAktiv()) return;
    if (!ARTEN.includes(modus) || (e.target as HTMLElement)?.closest?.('input,textarea,select') ) return;
    const a = TB.welche(e, ['loesung', 'ueberspringen', 'hinweis', 'analyse', 'drehen', 'nochmal', 'schwer', 'gut', 'leicht', 'weiter']);
    const weiter = a === 'weiter' || (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey);
    const note = ({ nochmal: 1, schwer: 2, gut: 3, leicht: 4 } as Record<string, 1 | 2 | 3 | 4>)[a ?? ''];
    if (a === 'loesung' && knoepfe === 'frage') antworten('', true);
    else if (a === 'ueberspringen' && knoepfe === 'frage') naechste(card?.key);
    else if (a === 'hinweis' && knoepfe === 'frage') hinweis();
    else if (a === 'analyse') zurAnalyse();
    else if (a === 'drehen') umg = !umg;
    else if (offen && note) bewerten(note);
    else if (offen && weiter) bewerten(3);
    else if (fertig && !offen && weiter) naechste();
    else return;
    e.preventDefault();
  }

  async function searchCritical() {
    await B.runCritical([...allCards.values()], (d) => (crit = d));
    rebuild();
  }
  function uebernehmen(e: SubmitEvent) {
    e.preventDefault();
    trSettings.files = wahl.length === reps.length ? [] : [...wahl];
    saveTrSettings();
    menuOffen = false;
    rebuild();
  }
  $effect(() => {
    if (menuOffen) wahl = selected.map((r) => r.file.path);
  });
  function schalter(neu: boolean) {
    saveTrSettings();
    if (neu) rebuild();
  }

  let started = false;
  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      if (ARTEN.includes(modus)) rebuild();
      else loadAll().then(async (r) => ((reps = r), (data = await TR.loadData())));
    }
  });
  $effect(() => {
    if (modus === 'fortschritt' && folder.status === 'ready' && !data) TR.loadData().then((d) => (data = d));
  });

  const shapes = $derived(zeich.shapes);
  const selten = $derived(rare ? rare.farben.white.schnitte.length + rare.farben.black.schnitte.length : 0);
  const nKrit = $derived(modus === 'kritisch' ? cards.size : 0);
  let eingabeEl = $state<HTMLDivElement | null>(null);
  // Handy: Schalter der Kopfzeile hinter einem Knopf, damit das Brett oben bleibt
  let kopfOffen = $state(false);
  anmelden({
    titel: () => t('nav.trainer'),
    ord: 1,
    punkte: () =>
      !ARTEN.includes(modus)
        ? []
        : [
            { icon: 'help', text: t('tr.hint'), titel: t('tr.hintT'), taste: 'hinweis', aus: knoepfe !== 'frage', tun: hinweis },
            { icon: 'last', text: t('tr.skip'), titel: t('tr.skipT'), taste: 'ueberspringen', aus: knoepfe !== 'frage', tun: () => naechste(card?.key) },
            { icon: 'flip', text: t('nk.drehen'), taste: 'drehen', tun: () => (umg = !umg) },
            { icon: 'brett', text: t('nk.analyseT'), taste: 'analyse', aus: !card, tun: zurAnalyse },
            { icon: 'baum', text: t('mn.editor'), aus: !card, tun: zumEditor },
            ...(modus === 'wiederholen' ? [{ icon: 'edit', text: t('mn.kommentar'), titel: t('tr.komBearbT'), aus: !card || !fertig, tun: () => (komEdit = card?.kom ?? '') }] : []),
            { icon: 'chart', text: t('mn.fortschritt'), tun: () => void (location.hash = '#games/tab-volume') },
          ],
  });
</script>

<svelte:window onkeydown={onKey} onhashchange={() => { const m = fromHash(); if (location.hash.startsWith('#trainer') && m !== modus && modi.includes(m)) { if (m === 'fortschritt') location.hash = '#games/tab-volume'; else go(m); } }} />

<div class="tabs titelzeile reiterleiste">
  {#key tabSchluessel}
  <TabLeiste tabs={tabModi.map((m) => [m, () => t(NAMEN[m] as never)])} aktiv={tabAktiv} onwahl={(k) => go(k === 'wiederholen' ? ((sessionStorage.getItem('tr-art') as Modus) || 'wiederholen') : k === 'taktik' ? taktikZuletzt() : (k as Modus))} speicher={tabSchluessel + '-2'} weitere={weitere}>
    {#snippet knopf(k: string, label: string, aktiv: boolean, klick: () => void)}<button class:active={aktiv} onclick={klick} data-tab={k}>{label}</button>{/snippet}
  </TabLeiste>
  {/key}
  <!-- Leon 20.12.: Unter-Tabs der Taktiken in derselben Zeile, damit das Brett an seiner Stelle bleibt -->
  {#if !schmal.current}{@render unterTabs()}{/if}
  <span class="rechts"><Help text={t('tr.hilfe')} /></span>
</div>

<!-- Leon 22.12.: am Handy lagen sie rechts außerhalb des Bildschirms, darum dort eine eigene Zeile -->
{#if schmal.current}{@render unterTabs()}{/if}
{#snippet unterTabs()}
  {#if TAKTIK.includes(modus) && taktikModi.length > 1}
    <span class="unterreiter" role="tablist">
      {#each taktikModi as m (m)}<button role="tab" use:inSicht={modus === m} class:active={modus === m} aria-selected={modus === m} onclick={() => go(m)}>{t((TAKTIK_NAMEN[m] ?? NAMEN[m]) as never)}</button>{/each}
    </span>
  {/if}
{/snippet}

{#if modus === 'endspiele'}
  <EndgameArea />
{:else if modus === 'verwerten'}
  <Vorteil />
{:else if modus === 'spielen'}
  <Spielen />
{:else if modus === 'plan'}
  <TrainingsPlan />
{:else if modus === 'blunder' || modus === 'besser'}
  {#key modus}<BlunderTraining art={modus === 'blunder' ? 'finden' : 'besser'} />{/key}
{:else if modus === 'woodpecker'}
  <Woodpecker />
{:else if modus === 'buch'}
  <BuchLeser />
{:else if folder.status === 'none'}
  <KeinOrdner bereich="trainer" />
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else if modus === 'taktik'}
  <Tactics />
{:else}
  <div class="tr">
    <div class="tr-m">
      <div class="brett" style:--rahmen={rahmen || 'transparent'}>
        {#if shown}
          <Board inputZiel={eingabeEl} pos={pfadVorschau?.pos ?? shown} {orientation} lastMove={pfadVorschau?.last ?? lastMove} {shapes} interactive={!!card && !fertig && !laeuft && !pfadVorschau} toene={!pfadVorschau} onmove={tryMove} ontarget={oneClick} />
        {:else}
          <div class="leer-brett"></div>
        {/if}
      </div>
      <div class="unter">
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="pfad" onmouseleave={() => pfadZeigen(null)}>
          {#if pfadZuege.length}{#each pfadZuege as z (z.i)}<span class="pz-zug" onmouseenter={() => pfadZeigen(z.i)}>{zz(z.text)}</span>{' '}{/each}{:else}{zz(pfad)}{/if}
        </div>
        <div class="eingabe" bind:this={eingabeEl}></div>
      </div>
      <!-- Leon 22.12.: Eröffnungsname unter der Linie; „nach der Lösung“ und „nach Fehlern“ halten ihn bis dahin zurück -->
      {#if card && (fertig || trSettings.nameMode === 'nie' || trSettings.nameMode === 'vorher')}<EroeffnungsName zuege={card.weg} start={card.start} />{/if}
    </div>
    <div class="tr-r">
    <div class="kopf" class:offen={kopfOffen}>
      <!-- Leon 24.12.: neben dem Brett nur die Hauptsache; die Auswahl steht im Menü ⚙︎, eine besondere Auswahl nennt diese Zeile -->
      <Mehr titel={t('mn.uebung')} abweichend={[modus !== 'wiederholen' && t(modus === 'fallen' ? 'tr.traps' : 'tr.critical'), modus !== 'fallen' && selected.length < reps.length && t('tr.repsMenu', { x: kurz })]}>
      {#if arten.length > 1}
        <label>{t('mn.auswahl')} <select class="art" value={modus} title={t('tr.artT')} onchange={(e) => { const m = e.currentTarget.value as Modus; sessionStorage.setItem('tr-art', m); go(m); }}>
          {#each arten as m (m)}<option value={m}>{t(m === 'wiederholen' ? 'tr.artAlle' : m === 'fallen' ? 'tr.traps' : 'tr.critical')}</option>{/each}
        </select></label>
      {/if}
      {#if modus !== 'fallen'}
        <Menu label={t('tr.repsMenu', { x: kurz })} bind:open={menuOffen}>
          <form class="auswahl" onsubmit={uebernehmen}>
            {#each ['white', 'black'] as const as c}
              {@const rs = reps.filter((r) => r.color === c)}
              {#if rs.length}
                <b class="klein">{c === 'white' ? t('ed.white') : t('ed.black')}</b>
                {#each rs as r}<label><input type="checkbox" checked={wahl.includes(r.file.path)} onchange={(e) => (wahl = e.currentTarget.checked ? [...wahl, r.file.path] : wahl.filter((p) => p !== r.file.path))} /> {r.name}</label>{/each}
              {/if}
            {/each}
            {#if !reps.length}<span class="klein">{t('tr.keineDateien')}</span>{/if}
            <div class="zeile"><button class="primary">{t('tr.uebernehmen')}</button></div>
          </form>
        </Menu>
      {/if}
      </Mehr>
      <Menu label={t('tr.einstellungen')} oben bind:open={kopfOffen}>
      <label class="schalter m" title={t('tr.notenT')}><input type="checkbox" bind:checked={trSettings.rating} onchange={() => schalter(false)} /> {t('tr.rating')}</label>
      {#if modus !== 'fallen'}
        <label class="schalter m" title={rare ? t('tr.seltenT', { n: selten }) : t('tr.seltenErst')}><input type="checkbox" bind:checked={trSettings.ohneSelten} disabled={!rare} onchange={() => schalter(true)} /> {t('tr.ohneSelten')}</label>
      {/if}
      {#if modus !== 'fallen'}
        <label class="schalter m" title={t('tr.haeufigT')}><input type="checkbox" bind:checked={trSettings.haeufigZuerst} onchange={() => schalter(true)} /> {t('tr.haeufig')}</label>
      {/if}
      <label class="schalter m" title={t('tr.partienT')}><input type="checkbox" bind:checked={trSettings.fromGames} onchange={() => schalter(true)} /> {t('gm.asReview')}</label>
      <label class="schalter m" title={t('tr.nurHauptT')}><input type="checkbox" bind:checked={trSettings.nurHaupt} onchange={() => schalter(false)} /> {t('tr.nurHaupt')}</label>
      <label class="schalter m" title={t('tr.einklickT')}><input type="checkbox" bind:checked={trSettings.oneClick} onchange={() => schalter(false)} /> {t('tr.oneClick')}</label>
      <label class="schalter m" title={t('tr.komT')}>{t('ed.comment')}
        <select bind:value={trSettings.commentMode} onchange={() => schalter(false)}>
          <option value="nie">{t('op.trNie')}</option>
          <option value="nachher">{t('tr.comAfter')}</option>
          <option value="vorher">{t('tr.comBefore')}</option>
          <option value="falsch">{t('tr.comWrong')}</option>
        </select>
      </label>
      <label class="schalter m" title={t('op.trNameH')}>{t('op.trName')}
        <select bind:value={trSettings.nameMode} onchange={() => schalter(false)}>
          <option value="nie">{t('op.trNie')}</option>
          <option value="vorher">{t('tr.comBefore')}</option>
          <option value="nachher">{t('tr.comAfter')}</option>
          <option value="falsch">{t('tr.comWrong')}</option>
        </select>
      </label>
      <label class="schalter m" title={t('op.autoWeiterH')}>{t('op.autoWeiter')}
        <select bind:value={trSettings.autoWeiter} onchange={() => schalter(false)}>
          <option value={0}>{t('op.vsAus')}</option>
          <option value={SOFORT}>{t('op.sofort')}</option>
          {#each [0.5, 1, 2, 3] as x (x)}<option value={x}>{t('op.nachSek', { n: String(x).replace('.', t('rv.komma')) })}</option>{/each}
        </select>
      </label>
      <a class="klein" href="#settings" onclick={() => localStorage.setItem('op-gruppe', 'tr')}>{t('tr.mehrOptionen')}</a>
      </Menu>
      <div class="kopf-unten">
      {#if modus === 'kritisch'}
        {#if B.job.kind === 'critical'}
          <button onclick={B.cancel}>{t('pg.cancel')}</button> <span class="klein">{B.job.text}</span>
        {:else}
          <button class:primary={true} onclick={searchCritical} title={t('kr.searchTip')}>{crit.zeit ? t('kr.again') : t('kr.search')}</button>
          <select bind:value={stufe} onchange={() => { set('kr-stufe', stufe); rebuild(); }} title={t('kr.stufeTip')}>
            <option value="streng" title={t('kr.strengT')}>{t('kr.streng')}</option>
            <option value="mittel" title={t('kr.mittelT')}>{t('kr.mittel')}</option>
            <option value="locker" title={t('kr.lockerT')}>{t('kr.locker')}</option>
          </select>
          <span class="klein">{crit.zeit ? t('kr.stand', { d: new Date(crit.zeit).toLocaleString(en ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', ''), n: nKrit, of: allCards.size }) : t('kr.never')}</span>
        {/if}
        {#if B.job.error}<span class="fehler">{B.job.error}</span>{/if}
      {:else if modus === 'fallen'}
        <span class="klein">{fallenZeit ? t('tr.fallenStand', { n: cards.size, d: new Date(fallenZeit).toLocaleString(en ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') }) : t('tr.fallenNie')}
          · {t('tr.fallenWo')} <a href="#positions/traps">{t('tr.fallenLink')}</a></span>
      {/if}
    </div>
    </div>

      {#if z && data}
        {@const erledigt = data.tag.richtig + data.tag.falsch}
        {@const offenHeute = z.due + z.newToday}
        <!-- Leon 24.12.: Ist eine Aufgabe offen, ist sie das Große; sonst die Zahl der fälligen Stellungen -->
        {#if !card && cards.size}<div class="leit"><b>{z.due}</b><span>{t(z.due === 1 ? 'gz.trainer1' : 'gz.trainer')}</span></div>{/if}
        <div class="heute-balken" title={t('tr.heuteT', { a: erledigt, b: erledigt + offenHeute })}>
          <div class="hb-spur"><div class="hb-voll" style:width="{erledigt + offenHeute ? (erledigt / (erledigt + offenHeute)) * 100 : 100}%"></div></div>
          <span class="klein">{offenHeute ? t('tr.nochHeute', { n: offenHeute }) : gleich ? t('tr.gleichN', { n: gleich }) : t('tr.heuteFertig')}</span>
        </div>
      {/if}
        <div class="kasten">
          {#if !geladen}
            <div class="gross klein">{t('tr.loading')}</div>
          {:else}
            <div class="gross">{@html aufgabe}</div>
            <div class="klein info">{@html info}</div>
            {#if !card && allesGelernt && opt.pferd}<div class="wiese"><Pferd art="grasen" h={istHandy ? 84 : 112} /></div>{/if}
            <div class="knoepfe">
              {#if knoepfe === 'frage'}
                <button title={t('tr.hintT')} onclick={hinweis}>{t('tr.hint')}</button>
                <button title={t('tr.loesT')} onclick={() => antworten('', true)}>{t('tr.loesZeigen')}</button>
              {:else if knoepfe === 'weiter'}
                <button class="primary weiter" title={t('tr.weiterT')} onclick={() => naechste()}>{istHandy ? t('tr.weiterL').replace(/\s*\([^()]*\)$/, '') : t('tr.weiterL')}</button>
              {:else if knoepfe === 'noten'}
                <span class="noten">
                  {#each ([1, 2, 3, 4] as const).filter((n) => n <= hoechste) as n}
                    <button class="note{n}" class:primary={n === note} title={t(`tr.n${n}T` as never)} onclick={() => bewerten(n)}><span><b>{n}</b> {t(`tr.r${n}` as never)}</span><span class="klein">{tageText(vorschau[n] ?? 0)}</span></button>
                  {/each}
                </span>
              {/if}
              <span style="flex:1"></span>
              {#if card && fertig && modus === 'wiederholen'}
                <button class="ikon" title={t('tr.komBearbT')} aria-label={t('tr.komBearbT')} onclick={() => (komEdit = komEdit === null ? card?.kom ?? '' : null)}><Icon name="edit" /></button>
              {/if}
              {#if card && fertig}
                <button class="ikon" title={t('tr.anT')} aria-label={t('tr.anT')} onclick={zurAnalyse}>
                  <Icon name="brett" />
                </button>
                <button class="ikon" title={t('tr.edT')} aria-label={t('tr.edT')} onclick={zumEditor}>
                  <Icon name="baum" />
                </button>
              {/if}
            </div>
            {#if card && askPos && fertig}
              <div class="tr-labels"><LabelWahl epd={epdVon(makeFen(askPos.toSetup()))} /></div>
            {/if}
            {#if komEdit !== null}
              <div class="kom-edit">
                <!-- svelte-ignore a11y_autofocus -->
                <textarea bind:value={komEdit} rows="3" autofocus placeholder={t('tr.komPh')} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) komSpeichern(); if (e.key === 'Escape') komEdit = null; }}></textarea>
                <div class="zeile"><button class="primary" onclick={komSpeichern}>{t('tr.komSpeichern')}</button> <button onclick={() => (komEdit = null)}>{t('dlg.cancel')}</button></div>
              </div>
            {/if}
            {#if komMeldung}<div class="klein">{komMeldung}</div>{/if}
          {/if}
        </div>
      {#if z && data && (!card || fertig)}
        {@const erledigt = data.tag.richtig + data.tag.falsch}
        <div class="neben">
          <span><b>{z.newToday}</b> {t('tr.neuHeute')}</span>
          <span><b>{z.learned} / {z.total}</b> {t('tr.learned')}{#if z.ausPartien}{' '}{t(z.ausPartien === 1 ? 'tr.ausPartien1' : 'tr.vonPartien', { n: z.ausPartien })}{/if}</span>
          {#if erledigt}<span><b>{data.tag.richtig} / {erledigt}</b> {t('tr.richtigHeute')} ({Math.round((100 * data.tag.richtig) / erledigt)} %)</span>{/if}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .tabs { margin: -8px 0 16px; }
  .tabs .rechts { margin-left: auto; }
  .narrow { max-width: 560px; }
  /* eine Zeile, feste Höhe: das Brett steht in allen Trainer-Reitern an derselben Stelle (Leons Liste 10) */
  /* Leon 15.12.: Optionen rechts über der Aufgabe – Auswahl Alle/Fallen/Kritisch, Repertoires, Zahnrad, Link zum Fortschritt */
  .kopf { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-height: 32px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .kopf:not(:has(:global(button, span, select, a))) { display: none; }
  .kopf-unten { flex-basis: 100%; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .kopf-unten:not(:has(*)) { display: none; }
  .schalter.m { margin-left: 0; white-space: nowrap; }
  .kopf > .klein { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .schalter { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; margin-left: 8px; }
  .schalter input { margin: 0; }
  .kopf select { font: inherit; font-size: 13px; width: auto; }
  .auswahl { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 260px; }
  .auswahl label { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
  .zeile { margin-top: 8px; }
  .wiese { padding: 32px 0 0 150px; --auge: var(--bg); }
  .klein { font-size: 12.5px; color: var(--muted); }
  .unterreiter { display: inline-flex; gap: 2px; margin-left: 16px; padding-left: 16px; border-left: 1px solid var(--line); align-self: center; }
  .unterreiter button { border: none; background: none; padding: 3px 8px; font-size: 13px; color: var(--muted); border-radius: 5px; cursor: pointer; }
  .unterreiter button:hover { color: var(--text); }
  .unterreiter button.active { color: var(--text); background: var(--accent-soft); font-weight: 600; }
  @media (max-width: 700px) { .unterreiter { display: flex; flex-wrap: wrap; margin: -8px 0 8px; padding-left: 0; border-left: none; } .unterreiter button { padding: 6px 9px; font-size: 14px; } }
  .fehler { color: #c62828; }
  /* Leon 15.12.: Brett links, darunter Linie und Zugeingabe; rechts Optionen, Zahlen und Aufgabe */
  .tr { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: grid; grid-template-columns: auto minmax(320px, 560px); gap: 8px 32px; justify-content: start; align-items: start; }
  .unter { display: flex; gap: 16px; align-items: center; }
  .eingabe { flex: 0 1 220px; margin-left: auto; }
  .eingabe:empty { display: none; }
  .eingabe :global(.brett-tasten) { margin: 0; width: 100%; box-sizing: border-box; }
  .tr-m { flex: none; display: flex; flex-direction: column; gap: 8px; }
  .brett { width: var(--fit); min-width: 280px; border-radius: 2px; }
  /* am Chessground-Brett selbst (es ist auf ganze 8 px abgerundet und etwas kleiner als der Rahmen drumherum) */
  .brett :global(cg-board) { box-shadow: 0 0 0 4px var(--rahmen); }
  .pfad { font-size: 13px; color: var(--muted); flex: 1; min-width: 0; }
  .pz-zug { cursor: default; border-radius: 3px; }
  .tr-labels { margin-top: 8px; }
  .kom-edit { margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }
  .kom-edit textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 13px; }
  .pz-zug:hover { color: var(--text); background: var(--accent-soft); }
  .gross :global(.eroeff) { color: var(--accent); font-weight: 600; font-size: 13.5px; }
  .info :global(.eroeff) { color: var(--accent); font-weight: 600; }
  .tr-r { min-width: 0; display: flex; flex-direction: column; gap: 16px; }
  /* die Linie des Fortschrittsbalkens darüber reicht */
  .tr .tr-r .kasten.kasten { border-top: none; }
  .kasten { padding: 2px 0 0; }
  .heute-balken { display: flex; align-items: center; gap: 8px; padding-bottom: 16px; border-bottom: 1px solid var(--line); }
  .hb-spur { flex: 1; height: 8px; border-radius: 4px; background: var(--line); overflow: hidden; }
  .hb-voll { height: 100%; background: linear-gradient(90deg, #e07b00, #2e7d32); border-radius: 4px; transition: width 0.3s; }
  .heute-balken .klein { white-space: nowrap; }
  .gross { font-size: 20px; line-height: 1.4; }
  .gross :global(.ok) { color: #2e7d32; font-weight: 600; }
  .gross :global(.falsch), .info :global(.falsch) { color: #c62828; font-weight: 600; }
  .gross :global(.klein) { font-size: 12.5px; color: var(--muted); }
  .info { margin-top: 8px; }
  .knoepfe { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; align-items: center; }
  .noten { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
  .noten button { display: flex; flex-direction: column; align-items: center; min-width: 78px; line-height: 1.25; }
  .noten .klein { font-size: 11px; opacity: 0.8; color: inherit; }
  .note1 { border-color: #c62828 !important; }
  .note2 { border-color: #ef6c00 !important; }
  .note4 { border-color: #2e7d32 !important; }
  .leer-brett { aspect-ratio: 1; background: repeating-conic-gradient(#b58863 0% 25%, #f0d9b5 0% 50%) 0 0 / 25% 25%; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 1000px) { .tr { grid-template-columns: 1fr; } .brett { width: min(var(--brett), 92vw); } }
  /* Handy (Leon 15.12.): Brett zuerst und bildschirmbreit, darunter Aufgabe und Knöpfe; Schalter hinter ⚙ */
  @media (max-width: 700px) {
    /* eine Zeile, seitlich wischen; das ⚙︎-Menü liegt auf dem Handy fest über der Seite und wird nicht abgeschnitten */
    .tabs { margin: 0 0 8px; }
    .tabs > button { flex: none; }
    /* „?“ steht links neben dem ▾, das ganz rechts stehen bleibt */
    .tabs .rechts { position: sticky; right: 32px; order: 8; align-self: stretch; background: var(--bg); padding: 0 4px; margin-right: -16px; }
    .tr { gap: 8px; }
    .brett { width: var(--brett-fit); min-width: 0; }
    .pfad { max-width: 100%; }
    /* Leon 19.12.: Knöpfe direkt unter dem Brett und ÜBER Aufgabe/Kommentar, damit „Weiter“ nicht wandert;
       Knöpfe teilen sich die Breite statt Lücke in der Mitte */
    .kasten { display: flex; flex-direction: column; }
    .kasten .knoepfe { order: -1; margin: 0 0 8px; flex-wrap: nowrap; gap: 4px; }
    .kasten .knoepfe > span[style] { display: none; }
    .knoepfe > button:not(.ikon) { flex: 1 1 0; min-width: 0; padding-left: 4px; padding-right: 4px; }
    .knoepfe .noten { flex: 1; grid-template-columns: repeat(4, 1fr); gap: 4px; }
    .noten button { min-width: 0; padding: 2px; }
    .knoepfe button { min-height: 40px; }
    .knoepfe .ikon { min-width: 40px; display: inline-flex; align-items: center; justify-content: center; }
    .noten button { min-height: 48px; }
    /* Handy (Leon 15.12.): Aufgabe gleich unter dem Brett, Zahlen und Kopf danach */
    .tr-r .kasten { order: -1; }
    .heute-balken { padding-bottom: 8px; }
  }
</style>

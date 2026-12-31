<script lang="ts">
  import * as AL from '../lib/abdeckungLauf.svelte';
  import PlanHeute from '../lib/PlanHeute.svelte';
  // Startseite (Leon 15.12. abends): leer und ruhig. Gruß mit Profil-Dropdown, drei Spalten Trainer | Repertoire |
  // Auswertung mit großem Symbol, darunter Rating (Link zur Startseite der Plattform) und eine Liste der Datenabfragen,
  // Berechnungen und Sicherungen mit Alter (grün → orange → rot) und Aktualisieren je Zeile oder für alle.
  import { untrack } from 'svelte';
  import * as TB from '../lib/tasten.svelte';
  import { tippt } from '../lib/tippen';
  import { hat, modus, willkommen } from '../lib/modus.svelte';
  import * as KS from '../lib/komplettSicherung';
  import * as GD from '../lib/drive.svelte';
  import Paarung from '../lib/Paarung.svelte';
  import Icon from '../lib/Icon.svelte';
  import { anmelden } from '../lib/ansichtMenue.svelte';
  import ProfilMenu from '../lib/ProfilMenu.svelte';
  import Einstieg from '../lib/Einstieg.svelte';
  import ChesscomLogo from '../lib/ChesscomLogo.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import * as PF from '../lib/profile';
  import { message, promptText } from '../lib/dialog.svelte';
  import { Chess } from 'chessops/chess';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { log } from '../lib/log.svelte';
  import { folder, newestBackup, sichernAlle } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { lichess, login } from '../lib/lichess.svelte';
  import { run, ensureLoaded, names, fetchNew } from '../lib/gamesRun.svelte';
  import * as B from '../lib/batch.svelte';
  import * as G from '../lib/games';
  import * as LC from '../lib/lc';
  import * as TR from '../lib/trainer';
  import * as C from '../lib/check';
  import * as PS from '../lib/positions';
  import * as KR from '../lib/critical';
  import * as TK from '../lib/tactics';
  import { opt } from '../lib/options.svelte';
  import * as SS from '../lib/startseite';
  import * as SH from '../lib/startHeld';
  import MiniBrett from '../lib/MiniBrett.svelte';
  import { plan, planLaden, heuteAufgaben, partienZaehler, zaehltPartien } from '../lib/plan.svelte';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import { trSettings, loadTrSettings } from '../lib/trainerSettings.svelte';
  import { partieOeffnen } from '../lib/partieLink';
  import ProfilWahl from '../lib/ProfilWahl.svelte';
  import { lesen as nutzung, MINDEST } from '../lib/feedbackBitte';
  import { istBeispiel, beispielEntfernen } from '../lib/beispiel';
  import { rundgangStarten } from '../lib/rundgang.svelte';
  import { erfolgDa, inst, installieren, installHinweis, hinweisGezeigt, hinweisWeg, getrennt } from '../lib/installieren.svelte';
  import * as FIDE from '../lib/fideSchaetzung';

  const en = $derived(i18n.lang === 'en');
  const zwei = (n: number) => String(n).padStart(2, '0');
  const TAG = 86_400_000;

  // ------------------------------------------------------------ Gespeichertes
  let trDaten = $state.raw<TR.TrainerData | null>(null);
  let lichessName = $state('');
  let ccName = $state('');
  let profilName = $state(PF.aktivesProfil().name);
  let profilStand = $state(0);
  $effect(() => {
    if (willkommen.offen) return;
    untrack(() => {
      profilName = PF.aktivesProfil().name;
      profilStand++;
    });
  });
  let ratingVerlauf = $state.raw<{ name: string; points: [number, number, number, number][] }[]>([]);
  let offenGespeichert = $state<number | null>(null);
  let reps = $state.raw<LoadedRep[]>([]);
  let abd = $state.raw<{ zeit: number; w: number | null; b: number | null; zug: number } | null>(null);
  let jetzt = $state(Date.now());
  /** Lernstand und Partien sind gelesen (vorher stünde oben kurz das Falsche) */
  let bereit = $state(false);
  let repsDa = $state(false);
  // Zeitpunkte der Liste „Daten und Sicherungen“
  let z = $state({ rc: 0, abd: 0, kritisch: 0, taktik: 0, ordner: 0 });

  let tkDaten = $state.raw<{ d: TK.TacticsData; s: TK.TkSettings } | null>(null);

  async function zeitenLesen() {
    z.rc = (await get<number>('rc-zeit')) ?? 0;
    abd = (await get<typeof abd>('start-abdeckung')) ?? null;
    z.abd = abd?.zeit ?? 0;
    z.kritisch = (await KR.loadCritical()).zeit ?? 0;
    tkDaten = { d: await TK.loadTactics(), s: await TK.loadTkSettings() };
    const tz = tkDaten.d.zeit;
    z.taktik = typeof tz === 'number' ? tz : tz ? Date.parse(tz) || 0 : 0;
    z.ordner = await newestBackup();
    jetzt = Date.now();
  }

  (async () => {
    trDaten = await TR.loadData();
    await loadTrSettings();
    const n = await names();
    // Leon 21.12.: Lichess-Rating verschwand – der Name kam oft erst nach dem Start (Lichess-Konto lädt nebenher),
    // dann blieb die Lichess-Spalte leer. Jetzt auch der zuletzt bekannte Kontoname; später kommt er per $effect nach.
    lichessName = n.lichess || lichess.username || ((await get<string>('lichess-username')) ?? '');
    ccName = n.chesscom.trim();
    // ganz neu (noch kein Name): einmal nach dem Profilnamen fragen
    if (!profilName && lichessName && !localStorage.getItem('profil-name-gefragt')) {
      localStorage.setItem('profil-name-gefragt', '1');
      const name = await promptText(t('pf.ersterName'), lichessName);
      if (name?.trim()) {
        PF.profilUmbenennen(PF.aktivesProfil().id, name as string);
        profilName = PF.aktivesProfil().name;
        profilStand++;
      }
    }
    void ratingAuffrischen();
    offenGespeichert = (await get<number>('start-offen')) ?? null;
    await zeitenLesen();
    await ensureLoaded().catch(() => {});
    bereit = true;
  })();
  // Rating-Verlauf auch ohne Partien-Check auffrischen (höchstens alle 6 Stunden, eine kleine Abfrage)
  async function ratingAuffrischen() {
    const name = lichessName;
    const rh = await get<{ stand: number; verlauf: typeof ratingVerlauf }>('rating-history');
    if (!name || (rh?.stand && Date.now() - rh.stand < 6 * 3600_000 && rh.verlauf?.length)) return;
    try {
      const r = await fetch(`https://lichess.org/api/user/${encodeURIComponent(name)}/rating-history`);
      if (!r.ok) return log(`Lichess-Rating: HTTP ${r.status}`);
      const verlauf = await r.json();
      if (Array.isArray(verlauf) && verlauf.length) {
        await set('rating-history', { stand: Date.now(), verlauf });
        ratingVerlauf = verlauf;
      }
    } catch {
      /* offline: alter Stand bleibt */
    }
  }
  $effect(() => {
    const u = lichess.username;
    if (u && !lichessName) {
      lichessName = u;
      void ratingAuffrischen();
    }
  });
  $effect(() => {
    void run.version;
    get<{ verlauf: typeof ratingVerlauf }>('rating-history').then((r) => (ratingVerlauf = r?.verlauf ?? []));
    jetzt = Date.now();
  });
  let einstiegBenutzt = $state(false);
  const einstiegAn = $derived(einstiegBenutzt || (folder.gelesen && !folder.files.length && folder.status !== 'needs-permission' && folder.supported));
  $effect(() => {
    if (folder.status === 'ready') {
      void folder.files.length;
      ensureLoaded();
      loadAll().then((r) => ((reps = r), (repsDa = true)));
      newestBackup().then((x) => (z.ordner = x));
    }
  });
  // Hinweis zur Installation: erst nach dem Willkommen
  const hinweisAn = $derived(!istBeispiel && !willkommen.offen && installHinweis());
  $effect(() => {
    if (hinweisAn) hinweisGezeigt();
  });
  // Leon 30.12.: Die Frage „Wofür willst du die App nutzen?“ steht nicht mehr im Willkommen. Wer die App kennengelernt hat
  // (erster Erfolg, zweiter Nutzungstag) und nur die Grundlage sieht, bekommt die Auswahl einmal hier angeboten.
  const LS_MEHR = 'mehr-profil-nein';
  let mehrWeg = $state(!!localStorage.getItem(LS_MEHR));
  let mehrWahl = $state(false);
  const benutzt = nutzung();
  const mehrAn = $derived(!mehrWeg && !istBeispiel && !willkommen.offen && !hinweisAn && (mehrWahl || (modus.einfach && erfolgDa() && benutzt.tage >= 2)));
  function mehrFertig() {
    mehrWeg = true;
    localStorage.setItem(LS_MEHR, '1');
  }
  /** Um Feedback bitten erst, wenn jemand die App ein paar Minuten benutzt hat (Leon 30.12.) */
  const feedbackAn = benutzt.s >= MINDEST || benutzt.tage >= 2;
  // alle Minute: Alter neu einfärben
  $effect(() => {
    const id = setInterval(() => (jetzt = Date.now()), 60_000);
    return () => clearInterval(id);
  });

  // ------------------------------------------------------------ Spalten nach Wunsch (Leon 28.12., Optionen › Darstellung)
  const spalten = $derived(SS.folge(opt).filter((s) => SS.spalteAn(opt, s) && (s !== 'daten' || !neuling)));
  const zeigt = (s: SS.Spalte, inhalt: string) => SS.inhaltAn(opt, s, inhalt);
  const breite = (l: SS.Spalte[]) => l.map((s) => `minmax(0, ${s === 'daten' ? 1.15 : 1}fr)`).join(' ');
  function spaltenWaehlen() {
    localStorage.setItem('op-gruppe', 'dar');
    location.hash = '#settings';
    dispatchEvent(new Event('op-gruppe'));
    setTimeout(() => document.getElementById('op-startseite')?.scrollIntoView({ block: 'center' }), 200);
  }

  // ------------------------------------------------------------ Gruß
  const gruss = $derived.by(() => {
    const h = new Date(jetzt).getHours();
    // „Good afternoon“ erst ab 12 Uhr (Leon 29.12.), „Guten Tag“ passt schon ab 11
    const mittag = i18n.lang === 'en' ? 12 : 11;
    return t(h >= 5 && h < mittag ? 'sx.morning' : h >= mittag && h < 18 ? 'sx.day' : 'sx.evening');
  });
  const anzeigeName = $derived(profilName || lichessName);

  // ------------------------------------------------------------ Trainer
  const heuteKey = () => {
    const d = new Date();
    return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}`;
  };
  // dieselbe Auswahl wie im Trainer („Repertoires ▾“)
  const karten = $derived(TR.buildCards(reps.filter((r) => !trSettings.files.length || trSettings.files.includes(r.file.path)).map((r) => ({ name: r.name, color: r.color, games: r.games }))));
  let nachgetragen = false;
  $effect(() => {
    if (!bereit || !repsDa || !trDaten || !karten.size || nachgetragen) return;
    nachgetragen = true;
    void TR.zuegeNachtragen(trDaten, karten);
  });
  const training = $derived.by(() => {
    if (!trDaten || !reps.length) return null;
    const c = TR.counts(trDaten, karten, trSettings.newPerDay);
    // wie im Trainer: ohne gelöschte Aufgaben und nur die dort gewählten Arten
    const taktik = tkDaten ? TK.zahlen(tkDaten.d, tkDaten.s, trDaten.karten).faellig : 0;
    const tag = trDaten.verlauf?.[heuteKey()] ?? {};
    const heute = Object.entries(tag).reduce((a, [k, n]) => a + (k.endsWith('_f') ? 0 : n), 0);
    return { faellig: c.due, neu: c.newToday, gelernt: c.learned, ausPartien: c.ausPartien, gesamt: c.total, taktik, heute, geuebt: tag.rep ?? 0 };
  });
  const zeigtTaktik = $derived(hat('lernen', 'vorbereiten'));

  void planLaden();
  const planHeute = $derived.by(() => {
    void jetzt;
    return plan.geladen && plan.p.an && hat('lernen') && zeigt('trainer', 'plan') ? heuteAufgaben(partienZaehler(partien)) : [];
  });
  /** Leon 30.12.: sind die Eröffnungen erledigt, führt „Jetzt üben“ zur nächsten Aufgabe im Plan (Ansicht mit Spalten) */
  const planWeiter = $derived(SH.naechsteAufgabe(planHeute, training ? training.faellig + training.neu : 0));

  // ------------------------------------------------------------ Repertoire
  const partien = $derived.by(() => {
    void run.version;
    return run.data ? Object.values(run.data.partien) : [];
  });
  // Leon 22.12.: ganz am Anfang erklären die Spalten, wozu sie da sind; Rating, Daten und Sicherungen kommen erst mit
  // den ersten eigenen Daten (vorher stand dort überall ein rotes „nie“)
  const neuling = $derived(!folder.files.length && !partien.length && folder.status !== 'needs-permission');
  const offen = $derived.by(() => {
    if (offenGespeichert !== null) return offenGespeichert;
    if (!run.index) return null;
    void run.version;
    const counted = PS.countGames(partien.filter(LC.imRating), run.index, new Set());
    return PS.candidates(counted, new Map(), run.index, new Set(), PS.DEFAULT_SETTINGS).length;
  });
  const stellungen = $derived.by(() => {
    let n = 0;
    for (const f of ['white', 'black'] as const) {
      const eigene = reps.filter((r) => r.color === f);
      if (!eigene.length) continue;
      for (const [, occ] of C.collect(eigene)) if (occ.some((o) => o.turn === f && o.next.size)) n++;
    }
    return n;
  });
  const pz = (v: number | null | undefined) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)} %`);

  // ------------------------------------------------------------ Auswertung: letzte Partien
  const sortiert = $derived([...partien].sort((a, b) => (b.zeit_ms || 0) - (a.zeit_ms || 0)));
  const letzte = $derived(sortiert.slice(0, opt.start_partien));
  const neuAnzahl = $derived(partien.filter((g) => g.neu).length);
  const SYM: Record<string, [string, string]> = { abweichung: ['✗', 'x'], neuerung: ['?', 'q'], ende: ['✓', 'ok'] };
  const datum = (ms: number) => {
    const d = new Date(ms || 0);
    return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.`;
  };
  const ichVon = (g: G.GameEntry) => g.meta?.[g.farbe] ?? (g.plattform === 'chesscom' ? ccName : lichessName);
  function analyse(g: G.GameEntry) {
    const n = g.moves.split(' ').filter(Boolean).length;
    partieOeffnen(g.id, Math.min(n, (g.check?.halbzuege ?? 0) + (g.check?.status === 'neuerung' ? 1 : 0)) || n);
  }

  // ------------------------------------------------------------ Aufgeräumte Ansicht (Leon 29.12.): eine Hauptsache, Zeilen
  // Ganz am Anfang führt der Einstieg; dort bleiben die Spalten mit ihren Erklärungen
  const zeilenAnsicht = $derived(opt.start_ansicht !== 'spalten' && !einstiegAn);
  const index = $derived(run.index ?? (reps.length ? G.buildIndex(reps) : null));
  const heldFertig = $derived(bereit && folder.gelesen && (repsDa || folder.status !== 'ready') && plan.geladen);
  const held = $derived.by(() => {
    if (!zeilenAnsicht || !heldFertig) return null;
    void jetzt;
    return SH.held({
      daten: trDaten,
      karten,
      neuProTag: trSettings.newPerDay,
      partien: sortiert,
      check: (g) => g.check ?? (index ? G.checkGame(g, index) : undefined),
      luecken: reps.length ? (offen ?? 0) : 0,
      plan: spalten.includes('trainer') ? planHeute : [],
      zeigt: { faellig: spalten.includes('trainer') && zeigt('trainer', 'faellig'), partien: spalten.includes('games'), luecken: spalten.includes('rep') && zeigt('rep', 'neue') },
    });
  });
  const zahl = (k: string, n: number) => t((n === 1 ? k + '1' : k) as never, { n });
  /** Überschrift, Satz darunter, Knopf mit Ziel */
  const heldText = $derived.by(() => {
    const h = held;
    if (!h) return null;
    const w = 'pos' in h && h.pos.turn === 'white';
    switch (h.art) {
      case 'plan': {
        const { a, ziel, erledigt } = h.s;
        const n = Math.max(1, Math.ceil(ziel - erledigt));
        return { titel: a.titel?.trim() || t(('pl.art.' + a.art) as never), satz: zaehltPartien(a) ? zahl('sh.planPartien', n) : t('sh.planMin', { n }), knopf: t('sh.ueben'), ziel: h.ziel };
      }
      case 'faellig':
        return { titel: zahl('sh.faellig', h.n), satz: t(w ? 'sh.weiss' : 'sh.schwarz'), knopf: t('sh.ueben'), ziel: '#trainer/openings' };
      case 'neu':
        return { titel: zahl('sh.neu', h.n), satz: t(w ? 'sh.neuWeiss' : 'sh.neuSchwarz'), knopf: t('sh.lernen'), ziel: '#trainer/openings' };
      case 'abweichung':
        return { titel: t('sh.abw'), satz: '', knopf: t('sh.abwUeben'), ziel: '#trainer/openings' };
      case 'luecken':
        return { titel: zahl('sh.luecken', h.n), satz: t('sh.lueckenText'), knopf: t('sh.ansehen'), ziel: '#positions' };
      default:
        return { titel: t('sh.partie'), satz: '', knopf: t('sh.analysieren'), ziel: `#games/game-${h.g.id}` };
    }
  });
  /** Satz zur Abweichung in Teilen, damit die beiden Züge farbig stehen können */
  const abwTeile = $derived.by(() => {
    if (held?.art !== 'abweichung') return [];
    const x: Record<string, string> = { '\u0001': zeigeSan(held.gespielt), '\u0002': held.soll.map(zeigeSan).join(' / ') };
    return t('sh.abwText', { n: held.zug, a: '\u0001', b: '\u0002' })
      .split(/([\u0001\u0002])/)
      .map((s) => ({ s: x[s] ?? s, art: s === '\u0001' ? 'schlecht' : s === '\u0002' ? 'gut' : '' }));
  });
  /** Zugfolge bis zur gezeigten Stellung, für Vorlesehilfen */
  const heldWeg = $derived.by(() => {
    const h = held;
    if (!h || !('karte' in h)) return '';
    const p = TR.positionOf({ ...h.karte, weg: [] });
    return h.karte.weg
      .map((u) => {
        const m = parseUci(u)!;
        const vor = p.turn === 'white' ? p.fullmoves + '. ' : '';
        const san = zeigeSan(makeSan(p, m));
        p.play(m);
        return vor + san;
      })
      .join(' ');
  });
  function heldLos(e: MouseEvent) {
    if (!held) return;
    if (held.art === 'partie') {
      e.preventDefault();
      analyse(held.g);
    } else if ('karte' in held) SH.trainerWunsch(held.karte.key);
  }

  // ------------------------------------------------------------ Rating je Plattform und Tempo (letzte 12 Wochen)
  const REIHE = ['correspondence', 'classical', 'rapid', 'blitz', 'bullet', 'ultrabullet'];
  const ord = (x: string) => (REIHE.includes(x) ? REIHE.indexOf(x) : 99);
  const tempoName = (x: string) => (x.toLowerCase() === 'ultrabullet' ? 'UltraBullet' : x.slice(0, 1).toUpperCase() + x.slice(1).toLowerCase());
  function ratingVon(pf: 'lichess' | 'chesscom') {
    // Wert = letzter Stand; Veränderung über 12 Wochen. Formate zählen, wenn im letzten Jahr gespielt (Leon 20.12.:
    // Lichess-Rating fehlte, weil in den letzten 12 Wochen keine Lichess-Partie dabei war)
    const seit = Date.now() - 84 * TAG;
    const jahr = Date.now() - 365 * TAG;
    const imFenster = partien.filter((g) => g.plattform === pf && (g.zeit_ms || 0) >= jahr);
    const gespielt = new Set(imFenster.map((g) => LC.tempoVon(g).toLowerCase()));
    const reihen: { name: string; wert: number; diff: number | null }[] = [];
    // Leon 21.12.: Lichess-Rating verschwand wieder – jetzt allein aus dem Lichess-Verlauf: jedes Format, das im letzten
    // Jahr einen Punkt hat (unabhängig davon, welche Partien geladen sind)
    if (pf === 'lichess')
      for (const perf of ratingVerlauf) {
        const pn = perf.name ?? '';
        if (!perf.points?.length || !REIHE.includes(pn.toLowerCase())) continue;
        const pkt = perf.points.map((p) => [new Date(p[0], p[1], p[2]).getTime(), p[3]] as [number, number]).sort((a, b) => a[0] - b[0]);
        if (pkt[pkt.length - 1][0] < jahr) continue;
        const vorher = pkt.filter(([ts]) => ts < seit);
        const start = vorher.length ? vorher[vorher.length - 1][1] : pkt[0][1];
        const letzt = pkt[pkt.length - 1][1];
        reihen.push({ name: pn, wert: letzt, diff: letzt - start });
      }
    if (!reihen.length)
      for (const tempo of gespielt) {
        const r = imFenster
          .filter((g) => LC.tempoVon(g).toLowerCase() === tempo && g.eigeneElo)
          .sort((a, b) => (a.zeit_ms || 0) - (b.zeit_ms || 0));
        if (!r.length) continue;
        const vor = r.filter((g) => (g.zeit_ms || 0) < seit);
        const start = (vor.length ? vor[vor.length - 1] : r[0]).eigeneElo!;
        const letzt = r[r.length - 1].eigeneElo!;
        reihen.push({ name: tempo, wert: letzt, diff: letzt - start });
      }
    return reihen.sort((a, b) => ord(a.name.toLowerCase()) - ord(b.name.toLowerCase()));
  }
  const ratings = $derived.by(() => {
    void ratingVerlauf;
    const out: { pf: 'lichess' | 'chesscom'; url: string; reihen: ReturnType<typeof ratingVon> }[] = [];
    if (lichessName) out.push({ pf: 'lichess', url: 'https://lichess.org/', reihen: ratingVon('lichess') });
    if (ccName) out.push({ pf: 'chesscom', url: 'https://www.chess.com/home', reihen: ratingVon('chesscom') });
    return out.filter((r) => r.reihen.length);
  });
  // Leon 19.12. (46): FIDE nur geschätzt (ChessGoals-Tabellen), kein FIDE-Konto
  const fide = $derived(FIDE.gesamt(ratings.flatMap((r) => r.reihen.map((x) => ({ pf: r.pf, tempo: x.name, wert: x.wert })))));
  // Zeilen = Formate, Spalten = Lichess | Chess.com | FIDE (je Format geschätzt, Mittel der Plattformen)
  const ratingTabelle = $derived.by(() => {
    const tempi = [...new Set(ratings.flatMap((r) => r.reihen.map((x) => x.name.toLowerCase())))].sort((a, b) => ord(a) - ord(b));
    return tempi.map((tempo) => {
      const von = (pf: 'lichess' | 'chesscom') => ratings.find((r) => r.pf === pf)?.reihen.find((x) => x.name.toLowerCase() === tempo) ?? null;
      const es = fide.einzeln.filter((e) => e.tempo.toLowerCase() === tempo);
      const mit = es.filter((e) => e.s.wert !== null);
      return {
        tempo,
        lichess: von('lichess'),
        chesscom: von('chesscom'),
        fide: mit.length ? Math.round(mit.reduce((a, e) => a + e.s.wert!, 0) / mit.length / 5) * 5 : null,
        fideTief: !mit.length && es.some((e) => e.s.zuNiedrig),
      };
    });
  });
  const fideTitel = $derived(
    fide.einzeln
      .map((e) => `${e.pf === 'chesscom' ? 'Chess.com' : 'Lichess'} ${tempoName(e.tempo)} ${e.wert} → ${e.s.wert ?? (e.s.zuNiedrig ? t('st.fideTief') : '–')}`)
      .join('\n'),
  );

  // ------------------------------------------------------------ Daten und Sicherungen
  type Zeile = { key: string; name: string; zeit: number; gruen: number; orange: number; tun?: () => Promise<unknown>; seite?: string; link?: string; inAlle: boolean };
  let laeuft = $state('');
  const zeilen = $derived.by((): Zeile[] => {
    const l: Zeile[] = [];
    if (GD.driveMoeglich && GD.drive.an && !GD.drive.aus) l.push({ key: 'drive', name: t('st.dDrive'), zeit: GD.drive.zuletzt ?? 0, gruen: 1, orange: 7, tun: () => GD.jetztAbgleichen(), inAlle: GD.angemeldet() });
    l.push({ key: 'partien', name: t('st.dPartien'), zeit: run.data?.lauf?.zeit ?? run.data?.zuletzt_geladen ?? 0, gruen: 1, orange: 7, tun: () => fetchNew(), inAlle: true });
    if (hat('eroeffnungen', 'vorbereiten')) {
      // Leon 20.12.: direkt hier prüfbar (Link zur Seite steht am Namen)
      l.push({ key: 'rc', name: t('st.dCheck'), zeit: z.rc, gruen: 7, orange: 30, tun: () => AL.repCheckLaufen(), link: '#check', inAlle: true });
      l.push({ key: 'abd', name: t('st.dAbdeckung'), zeit: z.abd, gruen: 7, orange: 30, tun: () => AL.abdeckungLaufen(), link: '#stats', inAlle: true });
    }
    if (hat('eroeffnungen', 'lernen') && trDaten)
      l.push({
        key: 'kritisch',
        name: t('st.dKritisch'),
        zeit: z.kritisch,
        gruen: 7,
        orange: 30,
        tun: async () => {
          const karten = TR.buildCards(reps.map((r) => ({ name: r.name, color: r.color, games: r.games })));
          await B.runCritical([...karten.values()], () => {});
        },
        inAlle: true,
      });
    if (zeigtTaktik) l.push({ key: 'taktik', name: t('st.dTaktik'), zeit: z.taktik, gruen: 3, orange: 14, tun: () => B.runTactics(() => {}), inAlle: true });
    if (folder.status === 'ready' && !folder.intern)
      l.push({ key: 'ordner', name: t('st.dOrdner'), zeit: z.ordner, gruen: 1, orange: 7, tun: () => sichernAlle(opt), inAlle: true });
    l.push({ key: 'komplett', name: t('st.dKomplett'), zeit: KS.zuletztGesichert(), gruen: 7, orange: 30, tun: () => KS.sichern(false), inAlle: false });
    return l;
  });
  function alter(ms: number): { text: string; kl: string } {
    if (!ms) return { text: t('st.nie'), kl: '' };
    const d = (jetzt - ms) / 1000;
    const text =
      d < 3600 ? t('sx.minAgo', { n: Math.max(1, Math.floor(d / 60)) }) : d < 86400 ? t('sx.hAgo', { n: Math.floor(d / 3600) }) : d < 2 * 86400 ? t('sx.yesterday') : t('sx.dAgo', { n: Math.floor(d / 86400) });
    return { text, kl: '' };
  }
  // solange das Willkommen offen ist, steht dort noch keine Zeit
  const frisch = $derived(willkommen.offen || Date.now() - (Number(localStorage.getItem('willkommen')) || 0) < 7 * TAG);
  const farbe = (r: Zeile) => {
    if (!r.zeit) return frisch ? 'grau' : 'rot'; // in der ersten Woche ist „nie“ noch kein Versäumnis
    const tage = (jetzt - r.zeit) / TAG;
    return tage <= r.gruen ? 'gruen' : tage <= r.orange ? 'orange' : 'rot';
  };
  const tageText = (n: number) => (n === 1 ? t('st.tag') : t('st.tage', { n }));
  const voll = (d: Date) => `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.${d.getFullYear()} ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  async function aktualisieren(r: Zeile) {
    if (r.seite) {
      location.hash = r.seite;
      return;
    }
    if (!r.tun || laeuft) return;
    laeuft = r.key;
    try {
      await r.tun();
    } catch (e) {
      // die übrigen Vorgänge zeigen ihre Fehler selbst (Protokoll)
      if (r.key === 'drive') void message(t('gd.fehlgeschlagen', { m: GD.driveFehlerText(e) }));
    } finally {
      laeuft = '';
      await zeitenLesen();
    }
  }
  // Leon 20.12.: Tastenkürzel auch auf der Startseite (in den Optionen änderbar, Bereich „Startseite“)
  function onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || tippt(e.target) || document.querySelector('.dlg, dialog[open], [role="dialog"]')) return;
    const n = !e.ctrlKey && !e.altKey && !e.metaKey && /^[1-9]$/.test(e.key) ? +e.key : 0;
    const a = n ? '' : TB.welche(e, ['stAnalyse', 'stAkt']);
    if (n) {
      if (!letzte[n - 1] || !spalten.includes('games')) return;
      analyse(letzte[n - 1]);
    } else if (a === 'stAnalyse') {
      if (!letzte[0]) return;
      analyse(letzte[0]);
    } else if (a === 'stAkt') alleAktualisieren();
    else return;
    e.preventDefault();
  }
  anmelden({
    titel: () => t('nav.start'),
    ord: 1,
    punkte: () => [{ icon: 'undo', text: t('mn.aktualisieren'), taste: 'stAkt', tun: () => void alleAktualisieren() }, { icon: 'settings', text: t('st.spaltenWaehlen'), tun: spaltenWaehlen }],
  });
  async function alleAktualisieren() {
    if (laeuft) return;
    // Leon 20.12.: erst die roten, dann die orangen, zuletzt die grünen
    const rang = { rot: 0, grau: 0, orange: 1, gruen: 2 } as const;
    const liste = zeilen.filter((x) => x.inAlle && x.tun).map((r, i) => ({ r, i, k: rang[farbe(r) as keyof typeof rang] }));
    liste.sort((a, b) => a.k - b.k || a.i - b.i);
    for (const { r } of liste) {
      laeuft = r.key;
      try {
        await r.tun!();
      } catch {
        /* weiter mit dem Nächsten */
      }
      await zeitenLesen();
    }
    laeuft = '';
  }

  // ------------------------------------------------------------ Zeilen der aufgeräumten Ansicht
  const LS_ZEILEN = 'start-zeilen';
  let auf = $state<string[]>((localStorage.getItem(LS_ZEILEN) ?? '').split(',').filter(Boolean));
  function umklappen(k: string) {
    auf = auf.includes(k) ? auf.filter((x) => x !== k) : [...auf, k];
    localStorage.setItem(LS_ZEILEN, auf.join());
  }
  const ratingZeigen = $derived(zeigt('daten', 'rating') && (ratings.length > 0 || (!lichess.token && !istBeispiel)));
  const datenZeigen = $derived(!istBeispiel && zeigt('daten', 'sicherungen'));
  /** Farbe des Bereichs, zu dem Zeile und Knopf führen */
  const BEREICH: Record<string, string | undefined> = { trainer: 'trainer', rep: 'editor', games: 'games', rating: 'games' };
  const BEREICH_ZIEL = { plan: 'trainer', faellig: 'trainer', neu: 'trainer', abweichung: 'trainer', luecken: 'editor', partie: 'analysis' };
  type Klapp = { k: string; icon: string; name: string; wert: string; punkt?: string };
  const klapp = $derived.by((): Klapp[] =>
    spalten.flatMap((s): Klapp[] => {
      if (s === 'trainer') {
        const wert = planHeute.length ? t('sh.zPlan', { a: planHeute.filter((x) => x.fertig).length, b: planHeute.length }) : training?.gesamt ? t('sh.zGelernt', { a: LC.tsd(training.gelernt), b: LC.tsd(training.gesamt) }) : '';
        return [{ k: s, icon: 'target', name: t('nav.trainer'), wert }];
      }
      if (s === 'rep') return [{ k: s, icon: 'baum', name: t('nav.editor'), wert: !reps.length ? '' : offen && zeigt('rep', 'neue') ? zahl('sh.zNeue', offen) : t('sh.zStellungen', { n: LC.tsd(stellungen) }) }];
      if (s === 'games') return [{ k: s, icon: 'games', name: t('nav.games'), wert: neuAnzahl ? zahl('sh.zPartien', neuAnzahl) : letzte[0] ? datum(letzte[0].zeit_ms) : '' }];
      const l: Klapp[] = [];
      if (ratingZeigen) {
        // das Tempo der letzten Partie, sonst das erste
        const tempo = letzte[0] ? LC.tempoVon(letzte[0]).toLowerCase() : '';
        const z = ratingTabelle.find((x) => x.tempo === tempo) ?? ratingTabelle[0];
        const pf = letzte[0]?.plattform === 'chesscom' ? (z?.chesscom ?? z?.lichess) : (z?.lichess ?? z?.chesscom);
        l.push({ k: 'rating', icon: 'chart', name: t('sx.rating'), wert: pf ? `${tempoName(z.tempo)} ${pf.wert}` : '' });
      }
      if (datenZeigen) {
        const alt = zeilen.filter((r) => ['orange', 'rot'].includes(farbe(r)));
        l.push({ k: 'daten', icon: 'save', name: t('st.daten'), wert: laeuft ? t('st.laeuft') : alt.length ? t('sh.zAlt', { n: alt.length }) : t('sh.zAktuell'), punkt: alt.some((r) => farbe(r) === 'rot') ? 'rot' : alt.length ? 'orange' : 'gruen' });
      }
      return l;
    }),
  );
</script>

<svelte:window onkeydown={onKey} />

<!-- Leon 28.12.: gut sichtbarer Aufruf zu Feedback; neben dem Gruß, bei ganz Neuen auf
     schmalem Bildschirm erst unter dem Einstieg -->
{#snippet feedbackAufruf(unten: boolean)}
  <a class="fb-aufruf" class:unten class:nurbreit={einstiegAn && !unten} href="#feedback">
    <Icon name="message" size={22} />
    <span class="fb-text">{t('st.fbText')}</span>
    <span class="fb-knopf">{t('st.fbKnopf')}</span>
  </a>
{/snippet}

{#snippet partienListe()}
        <ul class="partien">
          {#each letzte as g, i (g.id)}
            {@const s = SYM[g.check?.status ?? ''] ?? ['–', 'na']}
            <li>
              <span class="s {s[1]}">{s[0]}</span>
              <span class="klein">{datum(g.zeit_ms)}</span>
              <a class="pg" href="#games/game-{g.id}"><Paarung farbe={g.farbe} gegner={g.gegner} ergebnis={g.ergebnis} ich={ichVon(g)} /></a>
              <span class="klein">{g.ergebnis}</span>
              <button class="ik" title={i < 9 ? `${t('st.analyse')} (${i + 1})` : t('st.analyse')} aria-label={t('st.analyse')} onclick={() => analyse(g)}><Icon name="brett" /></button>
            </li>
          {/each}
        </ul>
{/snippet}
{#snippet ratingInhalt()}
        {#if ratingTabelle.length}
          <table class="rt-tab">
            <thead>
              <tr>
                <th></th>
                <th>{#if lichessName}<a href="https://lichess.org/" target="_blank" rel="noopener" title={t('st.ratingT', { p: 'Lichess' })}><LichessLogo size={15} /> Lichess</a>{:else}<LichessLogo size={15} /> Lichess{/if}</th>
                <th>{#if ccName}<a href="https://www.chess.com/home" target="_blank" rel="noopener" title={t('st.ratingT', { p: 'Chess.com' })}><ChesscomLogo size={15} /> Chess.com</a>{:else}<ChesscomLogo size={15} /> Chess.com{/if}</th>
                <th title={fideTitel + '\n\n' + t('st.fideT', { s: FIDE.STREUUNG })}>{t('st.fideKurz')}</th>
              </tr>
            </thead>
            <tbody>
              {#each ratingTabelle as z (z.tempo)}
                <tr>
                  <td class="klein">{tempoName(z.tempo)}</td>
                  {#each [z.lichess, z.chesscom] as x}
                    <td>{#if x}<b>{x.wert}</b>{#if x.diff}<span class="rd" class:plus={x.diff > 0}>{x.diff > 0 ? '+' + x.diff : '−' + -x.diff}</span>{/if}{/if}</td>
                  {/each}
                  <td title={fideTitel}>{#if z.fide !== null}<span class="fide-w">{z.fide}</span>{:else if z.fideTief}<span class="klein" title={t('st.fideTief')}>&lt; 1550</span>{/if}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          {#if fide.wert !== null}
            <div class="fide klein" title={fideTitel + '\n\n' + t('st.fideT', { s: FIDE.STREUUNG })}>
              {t('st.fide')} <b>≈ {fide.wert}</b> ±{FIDE.STREUUNG} · <a class="quelle" href={FIDE.QUELLE} target="_blank" rel="noopener">ChessGoals</a>
            </div>
          {/if}
        {/if}
        {#if !lichess.token}<button class="link" onclick={() => login()} title={t('sx.noTokenT')}>{t('sx.noToken')}</button>{/if}
{/snippet}
{#snippet datenInhalt()}
      <table>
        <tbody>
          {#each zeilen as r (r.key)}
            {@const a = alter(r.zeit)}
            <tr>
              <td><span class="punkt {farbe(r)}" title={t('st.alterT', { g: tageText(r.gruen), o: tageText(r.orange) })}></span>{#if r.link}<a class="zlink" href={r.link}>{r.name}</a>{:else}{r.name}{/if}</td>
              <td class="alter {farbe(r)}" title={r.zeit ? voll(new Date(r.zeit)) : ''}>{laeuft === r.key ? t('st.laeuft') : a.text}</td>
              <td class="knopf">
                <button class="ik" title={r.seite ? t('st.oeffnen') : t('st.akt')} aria-label={t('st.akt')} disabled={!!laeuft && !r.seite} onclick={() => aktualisieren(r)}>
                  <Icon name={r.seite ? 'link' : 'refresh'} />
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if !opt.sich_aktiv && folder.status === 'ready'}<p class="klein">{t('sx.backupAt', { z: '' })}{t('sx.autoOff')}</p>{/if}
{/snippet}

<!-- Aufgeräumte Ansicht (Leon 29.12.): oben eine Hauptsache mit Brett und Knopf -->
{#snippet heldBrett()}
  {#if !heldFertig}
    <div class="hbrett leer" class:unsichtbar={!folder.gelesen} aria-hidden="true"></div>
  {:else if held && 'pos' in held && heldText}
    <a class="hbrett" href={heldText.ziel} onclick={heldLos} aria-label={heldWeg ? t('sh.brett', { z: heldWeg }) : heldText.knopf}>
      <MiniBrett pos={held.pos} orientation={held.farbe} pfeile={held.art === 'abweichung' ? held.pfeile : []} />
    </a>
  {/if}
{/snippet}
{#snippet heldKopf()}
  {#if held && heldText}
    {#if training?.geuebt && held.art !== 'faellig'}<p class="geuebt"><Icon name="check" size={18} stroke={2.5} />{zahl('sh.geuebt', training.geuebt)}</p>{/if}
    <h1>{heldText.titel}</h1>
    {#if held.art === 'abweichung'}
      <p class="hsatz">{#if held.g.opening}{held.g.opening.split(':')[0] + ', '}{/if}{#each abwTeile as x}{#if x.art}<b class={x.art}>{x.s}</b>{:else}{x.s}{/if}{/each}</p>
    {:else if held.art === 'partie'}
      <p class="hsatz"><Paarung farbe={held.g.farbe} gegner={held.g.gegner} ergebnis={held.g.ergebnis} ich={ichVon(held.g)} /> · {held.g.ergebnis}</p>
    {:else}
      <p class="hsatz">{heldText.satz}</p>
    {/if}
  {:else if heldFertig && reps.length === 0}
    <p class="hsatz">{t('sx.trainLeer')}</p>
  {/if}
{/snippet}
{#snippet klappInhalt(k: string)}
  {#if k === 'trainer'}
    {#if planHeute.length}<PlanHeute />{/if}
    {#if training?.gesamt}
      {#if zeigt('trainer', 'faellig')}
        <a class="paar" href="#trainer/openings"><span>{t('gz.trainer')}</span><b>{training.faellig}</b></a>
        <a class="paar" href="#trainer/openings"><span>{t('st.neuHeute')}</span><b>{training.neu}</b></a>
        {#if zeigtTaktik}<a class="paar" href="#trainer/tactics"><span>{t('st.taktik')}</span><b>{training.taktik}</b></a>{/if}
      {/if}
      {#if zeigt('trainer', 'fortschritt')}
        <div class="balken"><i style:width="{(100 * training.gelernt) / training.gesamt}%"></i></div>
        <div class="muted">{t('st.gelernt', { a: LC.tsd(training.gelernt), b: LC.tsd(training.gesamt) })}{#if training.ausPartien}{' '}{t(training.ausPartien === 1 ? 'tr.ausPartien1' : 'tr.vonPartien', { n: LC.tsd(training.ausPartien) })}{/if}</div>
      {/if}
    {:else}
      <p class="muted">{t('sx.trainLeer')}</p>
    {/if}
    <a class="weiter" href="#trainer">{t('sh.zuTrainer')}</a>
  {:else if k === 'rep'}
    {#if reps.length}
      {#if zeigt('rep', 'neue')}<a class="paar" href="#positions" title={t('st.neueStellungenT')}><span>{t('st.neueStellungen')}</span><b>{offen ?? '–'}</b></a>{/if}
      {#if zeigt('rep', 'gesamt')}<a class="paar" href="#editor"><span>{t('st.gesamt')}</span><b>{LC.tsd(stellungen)}</b></a>{/if}
      {#if zeigt('rep', 'abdeckung')}<a class="paar" href="#stats" title={t('st.abdeckungT', { n: abd?.zug ?? 4 })}><span>{t('st.abdeckung')}</span>{#if abd}<b>♔ {pz(abd.w)}  ♚ {pz(abd.b)}</b>{:else}<span class="muted">{t('st.abdeckungNoch')}</span>{/if}</a>{/if}
    {:else}
      <p class="muted">{t('sx.noFiles')}</p>
    {/if}
    <a class="weiter" href="#editor">{t('sh.zuRep')}</a>
  {:else if k === 'games'}
    {#if letzte.length}{@render partienListe()}{:else}<p class="muted">{t('st.keinePartien')}</p>{/if}
    <a class="weiter" href="#games">{t('sh.zuGames')}</a>
  {:else if k === 'rating'}
    <div class="rating">{@render ratingInhalt()}</div>
  {:else}
    <div class="daten">{@render datenInhalt()}</div>
    <button class="link weiter" title={t('st.alleAkt')} disabled={!!laeuft} onclick={alleAktualisieren}>{t('mn.aktualisieren')}</button>
  {/if}
{/snippet}
{#snippet aufgeraeumt()}
  <div class="held" class:ohne={heldFertig && (!held || !('pos' in held))}>
    <div class="hkopf">{@render heldKopf()}</div>
    {@render heldBrett()}
    <div class="hrest">
      {#if heldText}<a class="button primary gross" data-bereich={held?.art === 'plan' && held.s.a.art === 'analyse' ? 'analysis' : BEREICH_ZIEL[held?.art ?? 'faellig']} href={heldText.ziel} onclick={heldLos}>{heldText.knopf}</a>{/if}
      {@render hinweise()}
      <div class="klapp">
        {#each klapp as z (z.k)}
          {@const offenZ = auf.includes(z.k)}
          <section data-zeile={z.k} data-bereich={BEREICH[z.k]}>
            <h2>
              <button class="kz" aria-expanded={offenZ} onclick={() => umklappen(z.k)}>
                <span class="kz-ik"><Icon name={z.icon} size={22} stroke={1.75} /></span>
                <span class="kz-name">{z.name}</span>
                {#if z.punkt}<span class="punkt {z.punkt}"></span>{/if}
                <span class="kz-wert">{z.wert}</span>
                <span class="pfeil" class:auf={offenZ}><Icon name="next" size={18} /></span>
              </button>
            </h2>
            {#if offenZ}<div class="kz-inhalt">{@render klappInhalt(z.k)}</div>{/if}
          </section>
        {:else}
          <button class="link" onclick={spaltenWaehlen}>{t('st.spaltenWaehlen')}</button>
        {/each}
        <a class="kz fb-zeile" href="#feedback" title={t('st.fbText')}>
          <span class="kz-ik"><Icon name="message" size={22} stroke={1.75} /></span>
          <span class="kz-name">{t('st.fbKnopf')}</span>
          <span class="pfeil"><Icon name="next" size={18} /></span>
        </a>
      </div>
    </div>
  </div>
{/snippet}

{#snippet spTrainer()}
    <section class="sp" data-bereich="trainer">
      <a class="kopf" href="#trainer"><span class="gross-ik"><Icon name="target" size={34} stroke={1.6} /></span><span>{t('nav.trainer')}</span></a>
      {#if hat('lernen') && zeigt('trainer', 'plan')}<div class="plan-heute"><PlanHeute kompakt /></div>{/if}
      {#if training && training.gesamt}
        {#if zeigt('trainer', 'faellig')}
        <!-- Leon 24.12.: die fälligen Stellungen sind das Größte auf der Startseite -->
        <a href="#trainer/openings" class="leit"><b>{training.faellig}</b><span>{t(training.faellig === 1 ? 'gz.trainer1' : 'gz.trainer')}</span></a>
        <div class="neben">
          <a href="#trainer/openings"><b>{training.neu}</b> {t('st.neuHeute')}</a>
          {#if zeigtTaktik}<a href="#trainer/tactics"><b>{training.taktik}</b> {t('st.taktik')}</a>{/if}
        </div>
        {/if}
        {#if zeigt('trainer', 'fortschritt')}
        <div class="balken" title={t('st.gelernt', { a: LC.tsd(training.gelernt), b: LC.tsd(training.gesamt) })}><i style:width="{(100 * training.gelernt) / training.gesamt}%"></i></div>
        <div class="klein">{t('st.gelernt', { a: LC.tsd(training.gelernt), b: LC.tsd(training.gesamt) })}{#if training.ausPartien}{' '}{t(training.ausPartien === 1 ? 'tr.ausPartien1' : 'tr.vonPartien', { n: LC.tsd(training.ausPartien) })}{/if}</div>
        {/if}
        {#if zeigt('trainer', 'faellig')}
          {#if planWeiter}
            <a class="button primary los" href={planWeiter.ziel} title={planWeiter.s.a.titel?.trim() || t(('pl.art.' + planWeiter.s.a.art) as never)}>{t('st.trainLos')}</a>
          {:else if training.faellig + training.neu > 0}
            <a class="button primary los" href="#trainer/openings">{t('st.trainLos')}</a>
          {:else}
            <div class="klein ok">{t('st.allesErledigt')}</div>
          {/if}
        {/if}
      {:else if zeigt('trainer', 'faellig') || zeigt('trainer', 'fortschritt')}
        <p class="klein">{t(neuling ? 'st.wozuTrainer' : 'sx.trainLeer')}</p>
      {/if}
    </section>
{/snippet}

{#snippet spRep()}
    <section class="sp" data-bereich="editor">
      <a class="kopf" href="#editor"><span class="gross-ik"><Icon name="baum" size={34} stroke={1.6} /></span><span>{t('nav.editor')}</span></a>
      {#if reps.length}
        {#if zeigt('rep', 'neue') || zeigt('rep', 'gesamt')}
        <div class="werte">
          {#if zeigt('rep', 'neue')}<a href="#positions" class="wert" title={t('st.neueStellungenT')}><b>{offen ?? '–'}</b><span>{t('st.neueStellungen')}</span></a>{/if}
          {#if zeigt('rep', 'gesamt')}<a href="#editor" class="wert"><b>{LC.tsd(stellungen)}</b><span>{t('st.gesamt')}</span></a>{/if}
        </div>
        {/if}
        {#if zeigt('rep', 'abdeckung')}
        <a class="abd" href="#stats" title={t('st.abdeckungT', { n: abd?.zug ?? 4 })}>
          <span class="klein">{t('st.abdeckung')}</span>
          {#if abd}
            <span>♔ <b>{pz(abd.w)}</b></span><span>♚ <b>{pz(abd.b)}</b></span>
          {:else}
            <span class="klein">{t('st.abdeckungNoch')}</span>
          {/if}
        </a>
        {/if}
      {:else}
        <p class="klein">{t(neuling ? 'st.wozuRep' : 'sx.noFiles')}</p>
      {/if}
    </section>
{/snippet}

{#snippet spGames()}
    <section class="sp" data-bereich="games">
      <a class="kopf" href="#games"
        ><span class="gross-ik"><Icon name="games" size={34} stroke={1.6} /></span><span>{t('nav.games')}</span>
        {#if neuAnzahl}<span class="neu-chip">{t('st.neuSeit', { n: neuAnzahl })}</span>{/if}</a
      >
      {#if letzte.length}
        {@render partienListe()}
      {:else}
        <p class="klein">{t(neuling ? 'st.wozuGames' : 'st.keinePartien')}</p>
      {/if}
    </section>
{/snippet}

    <!-- Leon 20.12.: Rating als Tabelle je Format (Lichess | Chess.com | FIDE), darunter (unten in der Spalte) Daten und Sicherungen -->
{#snippet spDaten()}
    <section class="sp rechts">
    {#if zeigt('daten', 'rating') && (ratings.length || (!lichess.token && !istBeispiel))}
      <div class="block rating">
        <h2>{t('sx.rating')}</h2>
        {@render ratingInhalt()}
      </div>
    {/if}
    {#if !istBeispiel && zeigt('daten', 'sicherungen')}
    <div class="block daten">
      <h2>
        {t('st.daten')}
        <button class="ik" title={t('st.alleAkt')} aria-label={t('st.alleAkt')} disabled={!!laeuft} onclick={alleAktualisieren}><Icon name="refresh" /></button>
      </h2>
      {@render datenInhalt()}
    </div>
    {/if}
    </section>
{/snippet}

<!-- Beispiel verlassen, App installieren, weitere Funktionen -->
{#snippet hinweise()}
  {#if istBeispiel}
    <div class="bsp">
      <span>{t('bs.leiste')}</span>
      <button onclick={() => rundgangStarten(en)}>{t('bs.rundgang')}</button>
      <button class="primary" onclick={beispielEntfernen}>{t('bs.eigene')}</button>
    </div>
  {:else if hinweisAn}
    <div class="bsp">
      <span>{t(getrennt ? 'in.hinweisSafari' : 'st.instText')}</span>
      <button class="primary" onclick={installieren}>{t(inst.event ? 'wk.instKnopf' : 'in.zeigen')}</button>
      <button onclick={hinweisWeg}>{t('st.instNein')}</button>
    </div>
  {:else if mehrAn}
    <div class="bsp mehrp">
      <span>{t('st.mehrProfil')}</span>
      {#if mehrWahl}
        <div class="wahl"><ProfilWahl /></div>
        <button class="primary" onclick={mehrFertig}>{t('st.mehrProfilFertig')}</button>
      {:else}
        <button class="primary" onclick={() => (mehrWahl = true)}>{t('st.mehrProfilKnopf')}</button>
        <button onclick={mehrFertig}>{t('st.instNein')}</button>
      {/if}
    </div>
  {/if}
{/snippet}

<div class="seite" class:einstieg={einstiegAn || zeilenAnsicht} class:zeilen={zeilenAnsicht}>
<div class="sw">
  <div class="oben">
  <svelte:element this={zeilenAnsicht ? 'p' : 'h1'} class="gruss">
    {gruss}{#if anzeigeName},{/if}
    <span class="profil" class:ohne={!anzeigeName}><ProfilMenu schlicht anzeige={anzeigeName || t('st.profil')} stand={profilStand} onumbenannt={(id, n) => id === PF.aktivesProfil().id && (profilName = n)} /></span>
  </svelte:element>
  {#if !zeilenAnsicht && feedbackAn}{@render feedbackAufruf(false)}{/if}
  </div>

  {#if !zeilenAnsicht}{@render hinweise()}{/if}
  {#if einstiegAn}<p class="satz">{t('wk.satz')}</p><Einstieg pferd onstart={() => (einstiegBenutzt = true)} onfertig={() => ((profilName = PF.aktivesProfil().name), profilStand++)} />{#if feedbackAn}{@render feedbackAufruf(true)}{/if}{/if}

  {#if zeilenAnsicht}
    {@render aufgeraeumt()}
  {:else if spalten.length}
    <div class="spalten" style:--n={spalten.length} style:--spalten={breite(spalten)} style:--spalten-mittel={spalten.length > 1 ? 'repeat(2, minmax(0, 1fr))' : '1fr'}>
      {#each spalten as s (s)}
        {#if s === 'trainer'}{@render spTrainer()}{:else if s === 'rep'}{@render spRep()}{:else if s === 'games'}{@render spGames()}{:else}{@render spDaten()}{/if}
      {/each}
    </div>
  {:else}
    <p class="klein"><button class="link" onclick={spaltenWaehlen}>{t('st.spaltenWaehlen')}</button></p>
  {/if}

</div>
<p class="rechtliches"><a href="./privacy.html" target="_blank" rel="noopener">{t('re.datenschutz')}</a> · <a href="./terms.html" target="_blank" rel="noopener">{t('re.bedingungen')}</a> · <a href="#help/about">{t('re.ueber')}</a> · <a href="https://github.com/GerdDevPferd/horsey-analytics-source" target="_blank" rel="noopener">{t('re.quelltext')}</a></p>
</div>

<style>
  /* Leon 20.12.: Datenschutz/Bedingungen/Über bleiben ganz unten, Gruß mit mehr Luft nach oben */
  .seite {
    display: flex;
    flex-direction: column;
    min-height: calc(var(--vh) - 48px);
  }
  .sw {
    max-width: 1440px;
    width: 100%;
    box-sizing: border-box;
    margin: 0 auto;
    padding: max(56px, 9vh) 8px 0;
  }
  /* Leon 20.12. abends: Daten bleiben in der vierten Spalte, aber unten (wenn Platz ist) */
  .daten:not(:first-child) {
    margin-top: auto;
  }
  .daten {
    padding-top: 16px;
  }
  .bsp {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    padding: 8px 16px;
    margin: -2vh 0 4vh;
    border: 1px solid var(--line);
    border-left: 3px solid #f0b400;
    border-radius: 8px;
  }
  .bsp .wahl {
    flex: 1 1 100%;
  }
  .bsp.mehrp {
    border-left-color: var(--accent);
  }
  .bsp > span {
    flex: 1 1 260px;
  }
  .satz {
    font-size: 19px;
    line-height: 1.45;
    max-width: 760px;
    margin: -2vh 0 16px;
  }
  .profil.ohne :global(.sum) {
    font-size: 15px;
    font-weight: 400;
    color: var(--muted);
  }
  .zlink {
    color: inherit;
    text-decoration: none;
  }
  .zlink:hover {
    color: var(--accent);
    text-decoration: underline;
  }
  .rt-tab {
    border-collapse: collapse;
    font-size: 13.5px;
  }
  .rt-tab th {
    font-size: 12px;
    font-weight: 500;
    color: var(--muted);
    text-align: left;
    padding: 0 10px 4px 0;
    white-space: nowrap;
  }
  .rt-tab th a {
    color: inherit;
    text-decoration: none;
  }
  .rt-tab th a:hover {
    color: var(--accent);
  }
  .rt-tab td {
    padding: 2px 10px 2px 0;
    white-space: nowrap;
  }
  .rt-tab td b {
    font-size: 16px;
  }
  .fide-w {
    font-weight: 600;
  }
  .rating .fide {
    margin-top: 8px;
  }
  .gruss {
    font-size: 30px;
    font-weight: 600;
    margin: 0 0 6vh;
    display: flex;
    align-items: baseline;
    gap: 2px;
    flex-wrap: wrap;
  }
  .oben {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    column-gap: 32px;
  }
  .fb-aufruf {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px 6px 12px;
    margin-bottom: 16px;
    border: 1px solid var(--accent);
    border-radius: 8px;
    background: var(--accent-soft);
    color: var(--text);
    font-size: 14px;
    line-height: 1.35;
    text-decoration: none;
  }
  .fb-aufruf.unten {
    display: none;
    margin: 16px 0;
  }
  .fb-aufruf :global(svg) {
    flex: none;
    color: var(--accent);
  }
  .fb-knopf {
    flex: none;
    padding: 5px 12px;
    border-radius: 6px;
    background: var(--accent);
    color: var(--accent-text);
    font-weight: 600;
  }
  .fb-aufruf:hover .fb-knopf {
    text-decoration: underline;
  }
  /* Name als Dropdown: wie Text, mit kleinem Pfeil */
  .profil :global(.sum) {
    font: inherit;
    border: none;
    background: none;
    padding: 0 4px;
    color: inherit;
    cursor: pointer;
  }
  .profil :global(.sum:hover),
  .profil :global(.sum.open) {
    background: var(--accent-soft);
    border-radius: 6px;
  }
  .profil :global(.drop) {
    font-size: 14px;
    font-weight: 400;
    width: 320px;
    white-space: normal;
    line-height: 1.4;
  }
  .spalten {
    display: grid;
    grid-template-columns: var(--spalten);
    /* ein oder zwei Spalten nicht über die ganze Breite ziehen */
    max-width: calc(var(--n) * 560px);
    gap: 0;
  }
  .sp {
    padding: 4px 16px 8px;
    border-left: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  .sp:first-child {
    border-left: none;
    padding-left: 0;
  }
  .kopf {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 19px;
    font-weight: 600;
    color: inherit;
    text-decoration: none;
  }
  .kopf:hover {
    color: var(--accent);
  }
  .gross-ik {
    display: inline-flex;
    color: var(--accent);
  }
  .werte {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
  }
  .wert {
    display: flex;
    flex-direction: column;
    color: inherit;
    text-decoration: none;
  }
  .wert b {
    font-size: 20px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .wert span {
    font-size: 12px;
    color: var(--muted);
  }
  .wert:hover span {
    text-decoration: underline;
  }
  .leit,
  .neben a {
    color: inherit;
    text-decoration: none;
  }
  .leit:hover span,
  .neben a:hover {
    text-decoration: underline;
  }
  .balken {
    height: 6px;
    border-radius: 3px;
    background: var(--line);
    overflow: hidden;
  }
  .balken i {
    display: block;
    height: 100%;
    background: #2e7d32;
  }
  .klein {
    font-size: 12px;
    color: var(--muted);
  }
  .klein.ok {
    color: var(--gut);
  }
  .los {
    align-self: flex-start;
    text-decoration: none;
  }
  .abd {
    display: flex;
    gap: 16px;
    align-items: baseline;
    color: inherit;
    text-decoration: none;
  }
  .abd b {
    font-size: 17px;
  }
  .neu-chip {
    font-size: 12px;
    font-weight: 600;
    color: var(--accent-text);
    background: var(--accent);
    border-radius: 10px;
    padding: 1px 8px;
    white-space: nowrap;
    flex: none;
  }
  .partien {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .partien li {
    display: grid;
    grid-template-columns: 16px 42px minmax(0, 1fr) auto auto;
    gap: 8px;
    align-items: center;
    padding: 4px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
    font-size: 13px;
  }
  .pg {
    color: inherit;
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pg:hover {
    text-decoration: underline;
  }
  .s {
    font-weight: 700;
    text-align: center;
  }
  .s.x {
    color: #c62828;
  }
  .s.q {
    color: var(--gut);
  }
  .s.ok {
    color: var(--neu);
  }
  .s.na {
    color: var(--muted);
  }
  button.ik {
    border: none;
    background: none;
    padding: 3px;
    cursor: pointer;
    color: var(--muted);
    display: inline-flex;
    border-radius: 5px;
  }
  button.ik:hover:not(:disabled) {
    color: var(--accent);
    background: var(--accent-soft);
  }
  button.ik:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .rechts {
    gap: 32px;
  }
  .block h2 {
    font-size: 15px;
    margin: 0 0 8px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .fide {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .fide .quelle {
    color: inherit;
    opacity: 0.6;
  }
  .rd {
    font-size: 12px;
    margin-left: 4px;
    color: #c62828;
  }
  .rd.plus {
    color: var(--gut);
  }
  button.link {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    font-size: 13px;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
  }
  .daten table {
    border-collapse: collapse;
    font-size: 13px;
    width: 100%;
  }
  .daten td {
    padding: 3px 8px 3px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
  }
  .daten td.knopf {
    padding-right: 0;
    width: 1%;
  }
  .daten td.alter {
    white-space: nowrap;
    width: 1%;
  }
  .punkt {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    margin-right: 8px;
    vertical-align: 1px;
  }
  .punkt.gruen {
    background: #2e7d32;
  }
  .punkt.orange {
    background: #ef6c00;
  }
  .punkt.rot {
    background: #c62828;
  }
  .alter.gruen {
    color: var(--gut);
  }
  .alter.orange {
    color: #ef6c00;
  }
  .alter.rot {
    color: #c62828;
  }
  .rechtliches {
    margin: auto 0 0;
    padding-top: 3vh;
    font-size: 12px;
    color: var(--muted);
    text-align: center;
  }
  .rechtliches a {
    color: inherit;
  }
  /* Leon 21.12.: Startseite ohne Scrollen – Seite genau so hoch wie das Fenster, Abstände oben dichter; reicht der Platz
     trotzdem nicht, scrollt nur die betroffene Spalte */
  @media (min-width: 1251px) {
    .seite {
      height: calc(var(--vh) - 48px);
      min-height: 0;
    }
    /* mit Einstieg passt nicht alles ins Fenster: Seite scrollt, sonst läge die Fußzeile auf der Karte */
    .seite.einstieg {
      height: auto;
      min-height: calc(var(--vh) - 48px);
    }
    .seite.einstieg .sw {
      flex-shrink: 0;
    }
    /* Platz für das Zahnrad oben rechts */
    .fb-aufruf {
      margin-right: 32px;
    }
    .sw {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      padding-top: clamp(4px, 2.5vh, 40px);
    }
    .gruss {
      margin-bottom: clamp(8px, 2.5vh, 36px);
    }
    /* Leon 21.12.: die vierte Spalte soll weder hoch noch quer scrollen */
    .sp.rechts {
      overflow-x: hidden;
      gap: 8px;
    }
    .daten td {
      padding-top: 1px;
      padding-bottom: 1px;
    }
    .spalten {
      flex: 1 1 auto;
      min-height: 0;
      align-items: stretch;
    }
    .sp {
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: thin;
    }
  }
  /* mittlere Breite: zwei mal zwei Spalten */
  @media (max-width: 1250px) and (min-width: 901px) {
    .spalten {
      grid-template-columns: var(--spalten-mittel);
      row-gap: 32px;
    }
    .sp:nth-child(odd) {
      border-left: none;
      padding-left: 0;
    }
  }
  @media (max-width: 900px) {
    .spalten {
      max-width: none;
      grid-template-columns: 1fr;
    }
    .sp,
    .sp:first-child {
      border-left: none;
      border-top: 1px solid var(--line);
      padding: 16px 0;
    }
    .sp:first-child {
      border-top: none;
    }
    .gruss {
      font-size: 24px;
      margin-bottom: 3vh;
    }
    .sw {
      padding-top: 32px;
    }
    .fb-aufruf {
      width: 100%;
      box-sizing: border-box;
    }
    .fb-aufruf.unten {
      display: flex;
    }
    .fb-aufruf.nurbreit {
      display: none;
    }
    .fb-text {
      flex: 1;
    }
    .fb-knopf {
      padding: 10px 12px;
    }
  }
  .plan-heute:not(:last-child):has(:global(.ph)) {
    margin-bottom: 16px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }

  /* ------------------------------ Aufgeräumte Ansicht (Leon 29.12.) */
  .zeilen .sw {
    max-width: 1120px;
    padding-top: 0;
  }
  .zeilen .gruss {
    font-size: 16px;
    font-weight: 400;
    color: var(--muted);
    margin: 0 0 16px;
    min-height: 32px;
    align-items: center;
  }
  .held {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    grid-template-areas: 'brett kopf' 'brett rest';
    grid-template-rows: auto 1fr;
    column-gap: 64px;
  }
  .held.ohne {
    grid-template-columns: minmax(0, 640px);
    grid-template-areas: 'kopf' 'rest';
  }
  .hkopf {
    grid-area: kopf;
    min-height: 88px;
  }
  .hrest {
    grid-area: rest;
    min-width: 0;
  }
  .hbrett {
    grid-area: brett;
    display: block;
    width: 100%;
    max-width: calc(var(--vh) - 200px);
    aspect-ratio: 1;
    border-radius: 8px;
    overflow: hidden;
    justify-self: end;
    align-self: start;
  }
  .hbrett.leer {
    background: var(--line);
    opacity: 0.5;
  }
  .hbrett.unsichtbar {
    visibility: hidden;
  }
  .hbrett:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  .hkopf h1 {
    margin: 0;
    font-size: 42px;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }
  .hsatz {
    margin: 8px 0 0;
    font-size: 17px;
    line-height: 1.4;
    color: var(--muted);
  }
  .hsatz b.schlecht {
    color: var(--error);
  }
  .hsatz b.gut,
  .geuebt {
    color: var(--gut);
  }
  :global(.dark) .hsatz b.gut,
  :global(.dark) .geuebt {
    color: #7cc47f;
  }
  .geuebt {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    font-size: 15px;
    font-weight: 600;
  }
  .gross {
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    width: 260px;
    max-width: 100%;
    min-height: 56px;
    margin: 16px 0 32px;
    border-radius: 12px;
    font-size: 18px;
    font-weight: 600;
    text-decoration: none;
  }
  .zeilen .bsp {
    margin: 0 0 16px;
  }
  .klapp {
    border-bottom: 1px solid var(--line);
  }
  .klapp h2 {
    margin: 0;
    font-size: inherit;
  }
  .kz {
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    width: 100%;
    min-height: 52px;
    padding: 0;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0;
    background: none;
    color: var(--text);
    font-size: 16px;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
  }
  .kz:hover {
    border-color: var(--line);
  }
  .kz:hover .kz-name {
    color: var(--accent);
  }
  .kz-ik {
    display: flex;
    width: 28px;
    color: var(--accent);
  }
  .kz-name {
    flex: 1;
    min-width: 0;
    font-weight: 600;
  }
  .kz-wert {
    color: var(--muted);
    font-size: 14px;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }
  .kz .punkt {
    margin: 0;
  }
  .pfeil {
    display: flex;
    color: var(--muted);
  }
  .pfeil.auf {
    transform: rotate(90deg);
  }
  .kz-inhalt {
    padding: 0 0 16px 36px;
  }
  .paar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    min-height: 36px;
    font-size: 15px;
    color: inherit;
    text-decoration: none;
  }
  .paar:hover span:first-child {
    text-decoration: underline;
  }
  .paar b {
    font-variant-numeric: tabular-nums;
    white-space: pre;
  }
  .kz-inhalt .balken {
    margin: 8px 0;
  }
  .kz-inhalt .partien li,
  .kz-inhalt .daten table {
    font-size: 15px;
  }
  .kz-inhalt .partien .klein,
  .kz-inhalt .rating .klein {
    font-size: 13px;
  }
  .kz-inhalt .rt-tab {
    width: 100%;
    font-size: 15px;
  }
  .kz-inhalt .daten {
    padding: 0;
  }
  .weiter,
  button.link.weiter {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 15px;
    font-weight: 600;
  }
  @media (max-width: 900px) {
    .held,
    .held.ohne {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'kopf' 'brett' 'rest';
      grid-template-rows: none;
    }
    .zeilen .gruss {
      margin-bottom: 0;
      min-height: 40px;
      font-size: 15px;
    }
    .hkopf {
      min-height: 72px;
      padding-bottom: 16px;
    }
    .hkopf h1 {
      font-size: 30px;
    }
    .hsatz {
      font-size: 16px;
    }
    /* Knopf bleibt ohne Rollen erreichbar */
    .hbrett {
      max-width: max(220px, calc(var(--vh) - 330px));
      justify-self: center;
    }
    .gross {
      width: 100%;
      margin-bottom: 16px;
    }
    .kz {
      min-height: 56px;
    }
    .paar {
      min-height: 44px;
    }
    .kz-inhalt {
      padding-left: 0;
    }
    .kz-inhalt button.ik {
      width: 44px;
      height: 44px;
      align-items: center;
      justify-content: center;
    }
    .kz-inhalt .partien li {
      padding: 0;
    }
  }
</style>

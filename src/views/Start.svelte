<script lang="ts">
  import Paarung from '../lib/Paarung.svelte';
  import Icon from '../lib/Icon.svelte';
  import ProfilMenu from '../lib/ProfilMenu.svelte';
  import Einstieg from '../lib/Einstieg.svelte';
  import ChesscomLogo from '../lib/ChesscomLogo.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import * as PF from '../lib/profile';
  import { promptText } from '../lib/dialog.svelte';
  // Startseite wie im alten Programm (seite_start): 3 × 3 Kacheln – Seit dem letzten Abgleich, Rating je Tempo,
  // Spielvolumen, Wie die Partien das Repertoire verlassen, Repertoire-Tiefe, Repertoire, Stärkste/Schwächste Eröffnungen.
  import { parseSan, makeSan } from 'chessops/san';
  import { Chess } from 'chessops/chess';
  import type { ChildNode, PgnNodeData } from 'chessops/pgn';
  import { t, i18n, zeigeZuege as zz } from '../lib/i18n.svelte';
  import { get, set } from '../lib/db';
  import { folder, newestBackup } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { lichess, login } from '../lib/lichess.svelte';
  import { run, ensureLoaded, names } from '../lib/gamesRun.svelte';
  import * as G from '../lib/games';
  import * as LC from '../lib/lc';
  import * as TR from '../lib/trainer';
  import * as C from '../lib/check';
  import * as PS from '../lib/positions';
  import type { RareResult } from '../lib/rare';
  import { pathText } from '../lib/report';
  import { UNSICHER_MIN } from '../lib/unsicher';
  import MiniLines from '../lib/charts/MiniLines.svelte';
  import { opt } from '../lib/options.svelte';

  const en = $derived(i18n.lang === 'en');
  const fmt1 = (v: number) => (en ? LC.fx(v, 1) : LC.fx(v, 1).replace('.', ','));

  // ------------------------------------------------------------ Einstellungen und gespeicherte Daten
  let nw = $state(12);
  let wochenStart = $state<'montag' | 'sonntag'>('montag');
  let volArt = $state<'spiel' | 'training'>('spiel');
  let trVerlauf = $state.raw<Record<string, Record<string, number>>>({});
  let plattformWahl = $state('lichess');
  let tempiWahl = $state<string[]>([]);
  let lichessName = $state('');
  // Begrüßung mit dem Profilnamen (Leon 13.12.); beim ersten Start wird nach dem Namen gefragt
  let profilName = $state(PF.aktivesProfil().name);
  let profilStand = $state(0);
  let ccName = $state('');
  let ratingVerlauf = $state.raw<{ name: string; points: [number, number, number, number][] }[]>([]);
  let rcZeit = $state(0);
  let sichZeit = $state(0);
  let offenGespeichert = $state<number | null>(null);
  let rare = $state.raw<RareResult | null>(null);
  let reps = $state.raw<LoadedRep[]>([]);
  let jetzt = $state(Date.now());

  (async () => {
    nw = Math.max(4, Math.min(104, (await get<number>('start-wochen')) || 12));
    wochenStart = (await get<'montag' | 'sonntag'>('wochen-start')) ?? 'montag';
    volArt = (await get<'spiel' | 'training'>('start-volart')) ?? 'spiel';
    trVerlauf = (await TR.loadData()).verlauf ?? {};
    plattformWahl = (await get<string>('start-plattform')) ?? 'lichess';
    tempiWahl = (await get<string[]>('start-tempi')) ?? [];
    const n = await names();
    lichessName = n.lichess;
    // ganz neu (noch kein Name): nicht fragen – der Einstieg übernimmt den Spielernamen als Profilnamen
    if (!profilName && lichessName && !localStorage.getItem('profil-name-gefragt')) {
      localStorage.setItem('profil-name-gefragt', '1');
      const name = await promptText(t('pf.ersterName'), lichessName);
      if (name?.trim()) {
        PF.profilUmbenennen(PF.aktivesProfil().id, name as string);
        profilName = PF.aktivesProfil().name;
        profilStand++;
      }
    }
    ccName = n.chesscom.trim();
    rcZeit = (await get<number>('rc-zeit')) ?? 0;
    offenGespeichert = (await get<number>('start-offen')) ?? null;
    rare = (await get<RareResult>('rare')) ?? null;
    await ensureLoaded();
  })();
  $effect(() => {
    // nach jedem Lauf (neue Partien, neuer Rating-Verlauf) neu lesen
    void run.version;
    get<{ verlauf: typeof ratingVerlauf }>('rating-history').then((r) => (ratingVerlauf = r?.verlauf ?? []));
    jetzt = Date.now();
  });
  // Einstieg bleibt sichtbar, bis man die Seite verlässt – auch nachdem er Repertoires angelegt hat (Ergebnis)
  let einstiegBenutzt = $state(false);
  const einstiegAn = $derived(einstiegBenutzt || (!folder.files.length && folder.status !== 'needs-permission' && folder.supported));
  $effect(() => {
    if (folder.status === 'ready') {
      void folder.files.length;
      ensureLoaded(); // Partien gegen das Repertoire prüfen
      loadAll().then((r) => (reps = r));
      newestBackup().then((z) => (sichZeit = z));
    }
  });

  // ------------------------------------------------------------ Kopf
  const gruss = $derived.by(() => {
    const h = new Date(jetzt).getHours();
    return t(h >= 5 && h < 11 ? 'sx.morning' : h >= 11 && h < 18 ? 'sx.day' : 'sx.evening');
  });
  const zwei = (n: number) => String(n).padStart(2, '0');
  const kurz = (ts: number) => {
    if (!ts) return '–';
    const d = new Date(ts);
    return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}. ${zwei(d.getHours())}:${zwei(d.getMinutes())}`;
  };
  /** _zeit_text: Datum mit Uhrzeit und „vor …“ */
  function zeitText(ts: number): { abs: string; rel: string } {
    if (!ts) return { abs: '–', rel: '' };
    const d = (jetzt - ts) / 1000;
    const rel =
      d < 3600
        ? t('sx.minAgo', { n: Math.max(1, Math.floor(d / 60)) })
        : d < 86400
          ? t('sx.hAgo', { n: Math.floor(d / 3600) })
          : d < 2 * 86400
            ? t('sx.yesterday')
            : t('sx.dAgo', { n: Math.floor(d / 86400) });
    const x = new Date(ts);
    return { abs: `${zwei(x.getDate())}.${zwei(x.getMonth() + 1)}.${x.getFullYear()} ${zwei(x.getHours())}:${zwei(x.getMinutes())}`, rel };
  }
  const zt = (ts: number) => {
    const z = zeitText(ts);
    return z.rel ? `${z.abs} (${z.rel})` : z.abs;
  };

  // ------------------------------------------------------------ Partien
  const partien = $derived.by(() => {
    void run.version;
    return run.data ? Object.values(run.data.partien) : [];
  });
  const laufZeit = $derived.by(() => {
    void run.version;
    return run.data?.lauf?.zeit ?? run.data?.zuletzt_geladen ?? 0;
  });
  const nachZeit = $derived([...partien].sort((a, b) => (b.zeit_ms || 0) - (a.zeit_ms || 0)));
  const neu = $derived(nachZeit.filter((g) => g.neu));
  // als eigene Objekte, damit die Liste nach dem Abgleich (Status ändert sich in denselben Partien) neu gezeichnet wird
  type Zeile = { id: string; sym: string; kl: string; datum: string; farbe: G.Color; gegner: string; ergebnis: string; tempo: string; zug: string; ich: string } | null;
  const zeile = (g: G.GameEntry): Zeile => {
    const [sym, kl] = SYM[g.check?.status ?? ''] ?? ['–', 'na'];
    return { id: g.id, sym, kl, datum: datum(g.zeit_ms), farbe: g.farbe, gegner: g.gegner, ergebnis: g.ergebnis, tempo: LC.tempoVon(g), zug: zugText(g), ich: g.plattform === 'chesscom' ? ccName : lichessName };
  };
  const zeigen = $derived.by((): Zeile[] => {
    void run.version;
    if (!neu.length) return nachZeit.slice(0, 16).map(zeile);
    const z: Zeile[] = neu.slice(0, 16).map(zeile);
    if (z.length < 16) {
      const ids = new Set(neu.map((g) => g.id));
      z.push(null, ...nachZeit.filter((g) => !ids.has(g.id)).slice(0, 16 - z.length).map(zeile));
    }
    return z;
  });
  const anzahl = (st: G.Status) => neu.filter((g) => g.check?.status === st).length;
  const SYM: Record<string, [string, string]> = { abweichung: ['✗', 'x'], neuerung: ['?', 'q'], ende: ['✓', 'ok'] };
  const datum = (ms: number) => {
    const d = new Date(ms || 0);
    return `${zwei(d.getDate())}.${zwei(d.getMonth() + 1)}.`;
  };
  function zugText(g: G.GameEntry): string {
    const st = g.check?.status;
    const n = g.check?.halbzuege ?? 0;
    if (st === 'abweichung' || st === 'neuerung') return t('sx.move', { n: Math.floor(n / 2) + 1 });
    if (st === 'ende' && n) return t('sx.toMove', { n: Math.floor((n - 1) / 2) + 1 });
    return '';
  }
  const geh = (h: string) => (location.hash = h);

  // ------------------------------------------------------------ Form: Wochen
  const fenster = $derived(LC.wochenFenster(nw, wochenStart));
  const lab = $derived(fenster.map((w) => w.label));
  function inWochen(f: { ts: number }[]): G.GameEntry[][] {
    const w: G.GameEntry[][] = f.map(() => []);
    for (const g of partien) {
      const ts = g.zeit_ms || 0;
      for (let i = f.length - 1; i >= 0; i--)
        if (ts >= f[i].ts) {
          w[i].push(g);
          break;
        }
    }
    return w;
  }
  const wochen = $derived(inWochen(fenster));
  const GL = 4; // gleitender Schnitt über 4 Wochen
  const wochenX = $derived(inWochen(LC.wochenFenster(nw + GL - 1, wochenStart)));
  const IM_REP = new Set(['abweichung', 'neuerung', 'ende']);
  function gleitend(i: number): G.GameEntry[] {
    const ir = wochenX.slice(i, i + GL).flat().filter((g) => IM_REP.has(g.check?.status ?? ''));
    return ir.length >= 5 ? ir : [];
  }

  // Rating je Tempo
  const REIHE = ['correspondence', 'classical', 'rapid', 'blitz', 'bullet', 'ultrabullet'];
  const ord = (x: string) => (REIHE.includes(x) ? REIHE.indexOf(x) : 99);
  const tempoName = (x: string) => (x.toLowerCase() === 'ultrabullet' ? 'UltraBullet' : x.slice(0, 1).toUpperCase() + x.slice(1).toLowerCase());
  const plattform = $derived(ccName && plattformWahl === 'chesscom' ? 'chesscom' : 'lichess');
  const istPf = (g: G.GameEntry) => (g.plattform === 'chesscom') === (plattform === 'chesscom');
  const rating = $derived.by(() => {
    const imFenster = wochen.flat().filter(istPf);
    const wahl = tempiWahl.map((x) => x.toLowerCase());
    let gespielt = new Set(imFenster.map((g) => LC.tempoVon(g).toLowerCase()));
    const alle = [...gespielt].sort((a, b) => ord(a) - ord(b));
    if (wahl.length) gespielt = new Set([...gespielt].filter((x) => wahl.includes(x)));
    const zahl = new Map<string, number>();
    for (const g of imFenster) zahl.set(LC.tempoVon(g).toLowerCase(), (zahl.get(LC.tempoVon(g).toLowerCase()) ?? 0) + 1);
    const reihen: { name: string; wert: number; diff: number | null; n: number }[] = [];
    const beginn = fenster[0]?.ts ?? 0;
    for (const perf of plattform === 'lichess' ? ratingVerlauf : []) {
      const pn = perf.name ?? '';
      if (!gespielt.has(pn.toLowerCase()) || !perf.points?.length) continue;
      const pkt = perf.points.map((p) => [new Date(p[0], p[1], p[2]).getTime(), p[3]] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const vorher = pkt.filter(([ts]) => ts < beginn).map(([, r]) => r);
      const im = pkt.filter(([ts]) => ts >= beginn).map(([, r]) => r);
      const start = vorher.length ? vorher[vorher.length - 1] : im.length ? im[0] : null;
      const letzt = pkt[pkt.length - 1][1];
      reihen.push({ name: pn, wert: letzt, diff: start !== null ? letzt - start : null, n: zahl.get(pn.toLowerCase()) ?? 0 });
    }
    if (!reihen.length) {
      for (const tempo of [...gespielt].sort()) {
        const r = [...imFenster]
          .sort((a, b) => (a.zeit_ms || 0) - (b.zeit_ms || 0))
          .filter((g) => LC.tempoVon(g).toLowerCase() === tempo && g.eigeneElo)
          .map((g) => g.eigeneElo!);
        if (r.length) reihen.push({ name: tempo.slice(0, 1).toUpperCase() + tempo.slice(1), wert: r[r.length - 1], diff: r[r.length - 1] - r[0], n: zahl.get(tempo) ?? 0 });
      }
    }
    reihen.sort((a, b) => ord(a.name.toLowerCase()) - ord(b.name.toLowerCase()));
    return { reihen, alle };
  });
  const profil = $derived(
    plattform === 'chesscom'
      ? `https://www.chess.com/member/${encodeURIComponent(ccName)}`
      : lichessName
        ? `https://lichess.org/@/${encodeURIComponent(lichessName)}`
        : 'https://lichess.org',
  );
  let tempiOffen = $state(false);
  let tempiAuswahl = $state<string[]>([]);
  $effect(() => {
    if (tempiOffen) tempiAuswahl = rating.alle.filter((x) => !tempiWahl.length || tempiWahl.map((y) => y.toLowerCase()).includes(x));
  });
  async function tempiUebernehmen() {
    tempiWahl = [...tempiAuswahl];
    tempiOffen = false;
    await set('start-tempi', tempiWahl);
  }
  async function setPlattform(p: string) {
    plattformWahl = p;
    await set('start-plattform', p);
  }
  function profilOeffnen(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('button,details,input,label,a')) return;
    window.open(profil, '_blank', 'noopener');
  }

  function setVolArt(a: 'spiel' | 'training') {
    volArt = a;
    set('start-volart', a);
  }
  // Trainingsvolumen: Wiederholungen im Trainer je Woche (Eröffnungen/Kritisch/Fallen und Taktik, ohne Partien)
  const training = $derived.by(() => {
    const werte = fenster.map(() => 0);
    for (const [tag, v] of Object.entries(trVerlauf)) {
      const [y, m, d] = tag.split('-').map(Number);
      const ts = new Date(y, m - 1, d).getTime();
      for (let i = fenster.length - 1; i >= 0; i--)
        if (ts >= fenster[i].ts) {
          werte[i] += (v.rep ?? 0) + (v.tk ?? 0);
          break;
        }
    }
    return { werte, summe: werte.reduce((a, b) => a + b, 0) };
  });

  // Spielvolumen
  const volumen = $derived.by(() => {
    let geschaetzt = 0;
    const std = wochen.map((w) => {
      let s = 0;
      for (const g of w) {
        const [d, gs] = LC.partieDauer(g);
        if (d) {
          s += d;
          if (gs) geschaetzt++;
        }
      }
      return s / 3600;
    });
    const summe = std.reduce((a, b) => a + b, 0);
    return { std, geschaetzt, summe, n: wochen.reduce((a, w) => a + w.length, 0) };
  });

  // Anteile und Tiefe (geglättet)
  const anteil = (st: G.Status) =>
    fenster.map((_, i) => {
      const ir = gleitend(i);
      return ir.length ? (100 * ir.filter((g) => g.check?.status === st).length) / ir.length : null;
    });
  const verlassen = $derived.by(() => {
    void wochenX;
    return [
      { name: t('sx.dev'), color: '#c62828', werte: anteil('abweichung') },
      { name: t('sx.nov'), color: '#2e7d32', werte: anteil('neuerung') },
      { name: t('sx.end'), color: '#1565c0', werte: anteil('ende') },
    ];
  });
  const tiefe = $derived(
    fenster.map((_, i) => {
      const ir = gleitend(i);
      return ir.length ? LC.mitte(ir.map((g) => (g.check?.halbzuege ?? 0) / 2), run.lc.bewMass) : null;
    }),
  );

  // Stärkste / schwächste Eröffnungen
  const cp = $derived(run.lc.bewEinheit === 'cp');
  const ranking = $derived(LC.eroeffnungenRanking(partien, run.lc.bewEinheit, run.lc.bewMass, fenster[0]?.ts ?? 0));
  const listen = $derived.by(() => {
    const out = {} as Record<'w' | 's', [ReturnType<typeof LC.eroeffnungenRanking>, ReturnType<typeof LC.eroeffnungenRanking>]>;
    for (const [fk, farbe] of [['w', 'white'], ['s', 'black']] as const) {
      const z = ranking.filter((r) => r.farbe === farbe);
      const h = (z.length + 1) >> 1; // obere Hälfte „stärkste“, Rest „schwächste“ – jede genau einmal
      out[fk] = [z.slice(0, h), z.slice(h).reverse()];
    }
    return out;
  });
  let erFarbe = $state<'w' | 's'>(localStorage.getItem('eroeff-farbe') === 's' ? 's' : 'w');
  function setErFarbe(f: 'w' | 's') {
    erFarbe = f;
    localStorage.setItem('eroeff-farbe', f);
  }
  const einheitKurz = $derived(
    (cp ? t('sx.unitCp') : t('sx.unitWin')) + (run.lc.bewMass === 'median' ? ' · Median' : ' · Ø') + ' · ' + t('sx.weeksShort', { n: nw }),
  );
  const erText = (a: number) => (cp ? (a >= 0 ? '+' : '-') + LC.fx(Math.abs(a), 2) : (a >= 0 ? '+' : '-') + LC.fx(Math.abs(a), 1) + ' %').replace('-', '−');
  const farbName = (fk: 'w' | 's') => t(fk === 'w' ? 'ed.white' : 'ed.black');

  // ------------------------------------------------------------ Repertoire
  const ohneSf = null as number | null; // Stockfish-Bewertung der offenen Stellungen gibt es in der Web-App noch nicht
  const offen = $derived.by(() => {
    if (offenGespeichert !== null) return offenGespeichert;
    if (!run.index) return null;
    void run.version;
    const counted = PS.countGames(partien, run.index, new Set());
    return PS.candidates(counted, new Map(), run.index, new Set(), PS.DEFAULT_SETTINGS).length;
  });
  const selten = $derived(rare ? Object.values(rare.farben).reduce((a, f) => a + (f?.schnitte.length ?? 0), 0) : null);

  /** Stamm einer Datei (stamm_text): je Kapitel so weit, wie es nur eine Fortsetzung gibt, bis inkl. erstem eigenem Zug;
   *  davon der gemeinsame Anfang aller Kapitel. Und die Zahl der Stellungen mit deinem Zug. */
  function dateiInfo(r: LoadedRep): { stamm: string; n: number } {
    const staemme: string[][] = [];
    for (const g of r.games) {
      if (g.headers.get('FEN')) continue;
      const st: string[] = [];
      let node = g.moves;
      const pos = Chess.default();
      while (node.children.length === 1) {
        const c = node.children[0] as ChildNode<PgnNodeData>;
        const m = parseSan(pos, c.data.san);
        if (!m) break;
        const eigener = pos.turn === r.color;
        st.push(makeSan(pos, m));
        pos.play(m);
        node = c;
        if (eigener) break;
      }
      staemme.push(st);
    }
    const gemeinsam: string[] = [];
    if (staemme.length)
      for (let i = 0; i < Math.min(...staemme.map((s) => s.length)); i++) {
        if (new Set(staemme.map((s) => s[i])).size !== 1) break;
        gemeinsam.push(staemme[0][i]);
      }
    let n = 0;
    for (const [, occ] of C.collect([r])) if (occ.some((o) => o.turn === r.color && o.next.size)) n++;
    return { stamm: gemeinsam.length ? pathText(gemeinsam, gemeinsam.length) : t('pg.start'), n };
  }
  const dateien = $derived(
    (['white', 'black'] as const).flatMap((f) => reps.filter((r) => r.color === f).map((r) => ({ r, ...dateiInfo(r) }))),
  );
</script>

<div class="sw">
  <h1>
    {gruss}{(profilName || lichessName) ? ', ' + (profilName || lichessName) : ''}
    <span class="profil"><ProfilMenu stand={profilStand} onumbenannt={(id, n) => id === PF.aktivesProfil().id && (profilName = n)} /></span>
    <div class="zustand-k">
      <span title={zt(laufZeit)}>{t('sx.lcAt', { z: kurz(laufZeit) })}</span>
      <span title={zt(rcZeit)}>{t('sx.rcAt', { z: kurz(rcZeit) })}</span>
      <span>{t('sx.backupAt', { z: kurz(sichZeit) })}{#if !opt.sich_aktiv} <b style="color:#c62828">{t('sx.autoOff')}</b>{/if}</span>
      {#if !lichess.token}<button class="link" onclick={() => login()} title={t('sx.noTokenT')}>{t('sx.noToken')}</button>{/if}
    </div>
  </h1>
  {#if einstiegAn}<Einstieg onstart={() => (einstiegBenutzt = true)} onfertig={() => ((profilName = PF.aktivesProfil().name), profilStand++)} />{/if}
  <div class="raster">
    <!-- Seit dem letzten Abgleich -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <section
      class="block k-abg ganz"
      title={t('sx.openLc')}
      onclick={(e) => !(e.target as HTMLElement).closest('a,button,input,select,summary,li') && geh('#games')}
    >
      <h2>{t('sx.since')}</h2>
      {#if !partien.length}
        <p class="klein">{t('sx.noGames')}</p>
      {:else}
        {#if neu.length}
          <div class="zahlen">
            <span><b>{neu.length}</b> {t('sx.newGames')}</span>
            <span style="color:#c62828"><b>{anzahl('abweichung')}</b> {t('sx.devs')}</span>
            <span style="color:#2e7d32"><b>{anzahl('neuerung')}</b> {t('sx.novs')}</span>
            <span style="color:#1565c0"><b>{anzahl('ende')}</b> {t('sx.ends')}</span>
          </div>
          <div class="klein" style="margin:-4px 0 6px">
            {t('sx.checkAt', { z: zeitText(laufZeit).abs })} <span class="klein">({zeitText(laufZeit).rel})</span>
          </div>
        {:else}
          <p class="klein">{t('sx.noneNew', { z: zt(laufZeit) })}</p>
        {/if}
        <ul class="liste-p">
          {#each zeigen as g, i (g ? g.id + g.sym + g.zug : 'trenner' + i)}
            {#if g === null}
              <li class="trenner"><span></span><span></span><span class="klein">{t('sx.before')}</span><span></span></li>
            {:else}
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
              <li onclick={() => geh(`#games/partie-${g.id}`)} title={t('sx.showGame')}>
                <span class="s {g.kl}">{g.sym}</span><span class="klein">{g.datum}</span>
                <span><Paarung farbe={g.farbe} gegner={g.gegner} ergebnis={g.ergebnis} ich={g.ich} /> · {g.ergebnis} <span class="klein">{g.tempo}</span></span>
                <span class="klein">{zz(g.zug)}</span>
              </li>
            {/if}
          {/each}
          {#if neu.length > 16}
            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
            <li onclick={() => geh('#games')}><span></span><span></span><span class="klein">{t('sx.more', { n: neu.length - 16 })}</span><span></span></li>
          {/if}
        </ul>
      {/if}
    </section>

    <!-- Repertoire -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
    <section
      class="block k-rep ganz"
      title={t('sx.openRep')}
      onclick={(e) => !(e.target as HTMLElement).closest('a,button,input,select,summary,li') && geh('#positions')}
    >
      <h2>{t('sx.rep')}</h2>
      <div class="zahlen">
        <span><a href="#positions"><b>{offen ?? '–'}</b> {t('sx.open')}</a></span>
        <span><b>{ohneSf ?? '–'}</b> {t('sx.noSf')}</span>
        <span><a href="#positions/selten"><b>{selten ?? '–'}</b> {t('sx.rare')}</a></span>
      </div>
      <table class="rep">
        <tbody>
          {#each dateien as d (d.r.file.path)}
            <tr>
              <td>{d.r.color === 'white' ? '♔' : '♚'} {d.r.name}</td>
              <td class="klein">{zz(d.stamm)}</td>
              <td>{t('sx.withMove', { n: LC.tsd(d.n) })}</td>
            </tr>
          {:else}
            <tr><td class="klein" style="white-space:normal;text-align:left">{t('sx.noFiles')}</td></tr>
          {/each}
        </tbody>
      </table>
    </section>

    {#if partien.length}
      <!-- Rating je Tempo: die ganze Kachel öffnet das Profil -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="gk k-rat rt-ganz" title={t('sx.profile', { p: plattform === 'chesscom' ? 'Chess.com' : 'Lichess' })} onclick={profilOeffnen}>
        <div class="t">
          <b title={t('sx.change', { n: nw })}>{t('sx.rating')}</b>
          {#if ccName}
            <span class="fseg" title={t('sx.ratingPf')}>
              <button type="button" class:akt={plattform === 'lichess'} title="Lichess" aria-label="Lichess" onclick={() => setPlattform('lichess')}><LichessLogo size={15} /></button>
              <button type="button" class:akt={plattform === 'chesscom'} title="Chess.com" aria-label="Chess.com" onclick={() => setPlattform('chesscom')}><ChesscomLogo size={15} /></button>
            </span>
          {/if}
          {#if rating.alle.length}
            <details class="rt-menue" bind:open={tempiOffen}>
              <summary class="ik-sum" title={t('sx.tempiT')} aria-label={t('sx.tempiT')}><Icon name="stopwatch" /></summary>
              <div class="rt-panel">
                {#each rating.alle as x}
                  <label><input type="checkbox" value={x} bind:group={tempiAuswahl} /> {tempoName(x)}</label>
                {/each}
                <button type="button" onclick={tempiUebernehmen}>{t('sx.apply')}</button>
              </div>
            </details>
          {/if}
        </div>
        <div class="ratings">
          {#each rating.reihen as r}
            {@const kl = !r.diff ? 'gl' : r.diff > 0 ? 'plus' : 'minus'}
            <div class="rz">
              <span class="rn">{tempoName(r.name)}</span><span class="rw">{r.wert}</span>
              <span class="rd {kl}">{!r.diff ? '±0' : r.diff > 0 ? '+' + r.diff : '−' + -r.diff}</span>
              <span class="ra">{t('sx.nGames', { n: r.n })}</span>
            </div>
          {:else}
            <div class="klein" style="padding:30px 0;text-align:center">{t('sx.noData')}</div>
          {/each}
        </div>
      </div>

      <!-- Spielvolumen ⇄ Trainingsvolumen (Leon, 09.12.) -->
      <a class="gk k-vol" href={volArt === 'training' ? '#trainer/fortschritt' : '#games/tab-vol'} title={volArt === 'training' ? t('sx.trVolT') : t('sx.volT')}>
        <div class="t">
          {#if volArt === 'training'}
            <b title={t('sx.trVolText', { n: training.summe })}>{t('sx.trVol')}</b>
          {:else}
            <b title={t('sx.volText', { h: volumen.summe >= 10 ? LC.fx(volumen.summe, 0) : fmt1(volumen.summe), n: volumen.n }) + (volumen.geschaetzt ? t('sx.estimated', { n: volumen.geschaetzt }) : '')}>{t('sx.vol')}</b>
          {/if}
          <span class="fseg" title={t('sx.volArtT')}>
            <button type="button" class:akt={volArt === 'spiel'} onclick={(e) => { e.preventDefault(); setVolArt('spiel'); }}>{t('sx.volSpiel')}</button>
            <button type="button" class:akt={volArt === 'training'} onclick={(e) => { e.preventDefault(); setVolArt('training'); }}>{t('sx.volTraining')}</button>
          </span>
        </div>
        {#if volArt === 'training'}
          <MiniLines serien={[{ name: '', color: '#2e7d32', werte: training.summe ? training.werte : training.werte.map(() => null) }]} labels={lab} einheit={t('sx.wdh')} balken breite={360} hoehe={150} meet fmt={(v) => LC.fx(v, 0)} leer={t('sx.noData')} />
        {:else}
          <MiniLines
            serien={[{ name: '', color: '#2f6fd6', werte: volumen.std }]}
            labels={lab}
            einheit={t('sx.hours')}
            balken
            breite={360}
            hoehe={150}
            meet
            fmt={fmt1}
            leer={t('sx.noData')}
          />
        {/if}
      </a>

      <!-- Wie die Partien das Repertoire verlassen -->
      <a class="gk k-verl" href="#games/tab-verlauf" title={t('sx.toVerlauf')}>
        <div class="t">
          <b title={t('sx.share', { n: nw }) + ' – ' + t('sx.smoothT')}>{t('sx.leave')}</b>
        </div>
        <MiniLines serien={verlassen} labels={lab} einheit="%" yNull breite={360} hoehe={150} meet fmt={(v) => LC.fx(v, 0) + ' %'} leer={t('sx.noData')} />
      </a>

      <!-- Repertoire-Tiefe -->
      <a class="gk k-tief" href="#games/tab-verlauf" title={t('sx.toVerlauf')}>
        <div class="t">
          <b title={t('sx.depthSub', { m: run.lc.bewMass === 'median' ? 'Median' : 'Ø', n: nw }) + ' – ' + t('sx.smoothT')}>{t('sx.depth')}</b>
        </div>
        <MiniLines
          serien={[{ name: '', color: '#6a4fb3', werte: tiefe }]}
          labels={lab}
          einheit={t('sx.moves')}
          yNull
          breite={360}
          hoehe={150}
          meet
          fmt={fmt1}
          leer={t('sx.noData')}
        />
      </a>

      <!-- Stärkste / Schwächste Eröffnungen -->
      {#each [t('sx.strong'), t('sx.weak')] as titel, i}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class="gk k-eroeff"
          title={t('sx.toOpen')}
          onclick={(e) => !(e.target as HTMLElement).closest('tr[data-n],button') && geh('#games/tab-eroeff')}
        >
          <div class="t">
            <b title={einheitKurz + ' – ' + t('sx.openHint', { n: nw })}>{titel}</b>
            <span class="fseg">
              <button type="button" class:akt={erFarbe === 'w'} onclick={() => setErFarbe('w')}>♔ {t('ed.white')}</button>
              <button type="button" class:akt={erFarbe === 's'} onclick={() => setErFarbe('s')}>♚ {t('ed.black')}</button>
            </span>
          </div>
          <div class="eroeff-roll">
            <table class="eroeff">
              <tbody>
                {#each listen[erFarbe][i] as z (z.name)}
                  {@const uns = z.n < UNSICHER_MIN}
                  <tr
                    data-n={z.n}
                    class:unsicher={uns}
                    onclick={() => geh(`#games/filter-${erFarbe}-${encodeURIComponent(z.name)}`)}
                    title={(uns ? t('sx.unsure', { n: z.n }) : '') + t('sx.openRow', { name: z.name, f: farbName(erFarbe) })}
                  >
                    <td>{z.name}</td>
                    <td class="z">{z.n}</td>
                    <td class="z"><b style:color={z.anzeige >= 0 ? '#00897b' : '#e65100'}>{erText(z.anzeige)}</b></td>
                  </tr>
                {:else}
                  <tr><td class="klein">{t('sx.noOpen', { f: farbName(erFarbe), n: nw })}</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
        </div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .sw {
    padding: 0;
    box-sizing: border-box;
  }
  h1 {
    font-size: 18px;
    margin: 0 0 14px;
    min-height: 24px;
    display: flex;
    align-items: baseline;
    gap: 16px;
  }
  .profil {
    font-size: 13px;
    font-weight: normal;
  }
  .zustand-k button.link {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    color: var(--accent);
    cursor: pointer;
    text-decoration: underline;
  }
  .zustand-k {
    margin-left: auto;
    display: flex;
    gap: 14px;
    font-size: 12px;
    font-weight: 400;
    opacity: 0.65;
    white-space: nowrap;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0 0 10px;
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .klein {
    font-size: 12px;
    opacity: 0.7;
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(3, minmax(0, 1fr));
    gap: 16px;
    height: max(540px, calc(var(--vh) - 100px));
  }
  .k-abg {
    grid-area: 1/1/3/2;
  }
  .k-rep {
    grid-area: 3/1;
  }
  .k-rat {
    grid-area: 1/2;
    overflow: visible !important;
  }
  .k-vol {
    grid-area: 1/3;
  }
  .k-verl {
    grid-area: 2/2;
  }
  .k-tief {
    grid-area: 2/3;
  }
  .k-eroeff {
    grid-row: 3;
    cursor: pointer;
  }
  .block,
  .gk {
    background: var(--panel, #fff);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 14px 18px 12px;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-sizing: border-box;
    color: inherit;
    text-decoration: none;
  }
  .block > *,
  .gk > * {
    flex-shrink: 0;
  }
  .gk {
    cursor: pointer;
    transition: box-shadow 0.15s;
  }
  .gk:hover,
  .block.ganz:hover {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
  }
  .block.ganz {
    cursor: pointer;
  }
  .gk .t {
    font-size: 12px;
    margin-bottom: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    align-items: baseline;
    opacity: 1;
  }
  .gk .t b {
    font-size: 15px;
    white-space: nowrap;
  }
  .gk .t .rechts {
    margin-left: auto;
    text-align: right;
    opacity: 0.7;
  }
  .ik-sum :global(svg) { width: 15px; height: 15px; display: block; }
  .rt-menue {
    position: relative;
    font-size: 12px;
  }
  .rt-menue summary {
    cursor: pointer;
    list-style: none;
    font-weight: 400;
  }
  .rt-panel {
    position: absolute;
    left: 0;
    top: 20px;
    z-index: 5;
    background: var(--panel, #fff);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    white-space: nowrap;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.15);
  }
  .fseg {
    display: inline-flex;
    border: 1px solid var(--line);
    border-radius: 7px;
    overflow: hidden;
  }
  .fseg button {
    border: 0;
    background: transparent;
    padding: 1px 8px;
    font-size: 12px;
    cursor: pointer;
    color: inherit;
    border-radius: 0;
  }
  .fseg button + button {
    border-left: 1px solid var(--line);
  }
  .fseg button.akt {
    background: var(--accent) !important;
    color: var(--accent-text) !important;
  }
  .ratings {
    display: flex;
    flex-direction: column;
    flex: 1;
    justify-content: space-evenly;
    padding: 0 2px;
  }
  .rz {
    display: grid;
    grid-template-columns: 1fr auto 70px 90px;
    align-items: baseline;
    gap: 10px;
    padding: 2px 0;
    border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  }
  .rz:last-child {
    border-bottom: 0;
  }
  .rn {
    font-size: 14px;
  }
  .rw {
    font-size: 19px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .rd {
    font-size: 15px;
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .rd.plus {
    color: #2e7d32;
  }
  .rd.minus {
    color: #c62828;
  }
  .rd.gl {
    opacity: 0.55;
  }
  .ra {
    font-size: 12px;
    opacity: 0.55;
    text-align: right;
  }
  .eroeff-roll {
    flex: 1 1 0 !important;
    min-height: 0;
    overflow-y: auto;
  }
  table.eroeff {
    border-collapse: collapse;
    width: 100%;
    table-layout: fixed;
    font-size: 13px;
  }
  table.eroeff td {
    padding: 5px 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 19px;
    border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  }
  table.eroeff td.z {
    width: 34px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  table.eroeff td.z:last-child {
    width: 58px;
  }
  table.eroeff tr {
    cursor: pointer;
  }
  table.eroeff tr:hover td {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .liste-p {
    list-style: none;
    margin: 0;
    padding: 0;
    flex: 1 1 0 !important;
    min-height: 0;
    overflow: auto;
  }
  .liste-p li {
    display: grid;
    grid-template-columns: 16px 44px minmax(0, 1fr) auto;
    white-space: nowrap;
    gap: 6px;
    align-items: center;
    padding: 4px 6px;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
  }
  .liste-p li > span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .liste-p li:hover {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .liste-p li.trenner {
    cursor: default;
    margin-top: 4px;
    border-top: 1px solid color-mix(in srgb, currentColor 10%, transparent);
    border-radius: 0;
  }
  .liste-p li.trenner:hover {
    background: none;
  }
  .liste-p .s {
    font-weight: 700;
    text-align: center;
  }
  .liste-p .x {
    color: #c62828;
  }
  .liste-p .q {
    color: #2e7d32;
  }
  .liste-p .ok {
    color: #1565c0;
  }
  .liste-p .na {
    opacity: 0.5;
  }
  .zahlen {
    display: flex;
    gap: 4px 14px;
    flex-wrap: wrap;
    margin: 0 0 8px;
    font-size: 13px;
  }
  .zahlen b {
    font-size: 15px;
  }
  table.rep {
    border-collapse: collapse;
    width: 100%;
    font-size: 12.5px;
  }
  table.rep td {
    padding: 4px 5px;
    border-bottom: 1px solid color-mix(in srgb, currentColor 10%, transparent);
  }
  table.rep td:last-child {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  @media (max-width: 900px) {
    .raster {
      grid-template-columns: 1fr;
      grid-template-rows: none;
      height: auto;
    }
    .raster > * {
      grid-area: auto !important;
      grid-row: auto !important;
      min-height: 200px;
    }
  }
</style>

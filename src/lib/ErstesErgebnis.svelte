<script lang="ts">
  // Ergebnis gleich nach dem Laden (Leon 24.12.): eine Stelle auf dem Brett, darunter die häufigsten Eröffnungen.
  // Mit eigenem Repertoire: wie oft und wo du zuerst abweichst. Ohne: der wiederholte Zug, der am meisten kostet.
  import { onDestroy } from 'svelte';
  import { makeSquare, parseUci } from 'chessops/util';
  import type { NormalMove } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from './Board.svelte';
  import { t, i18n, zeigeSan } from './i18n.svelte';
  import { openInAnalysis, START } from './analysis';
  import { buildIndex, type Color } from './games';
  import { folder } from './files.svelte';
  import { loadAll } from './repertoires';
  import { eroeffnungsTabelle } from './eroeffnungsTabelle';
  import { Engine } from './engine';
  import { url } from './adressen';
  import * as EE from './erstesErgebnis';
  import type { EinstiegErgebnis, Quelle } from './einstieg';

  let { erg }: { erg: EinstiegErgebnis } = $props();

  let abw = $state.raw<EE.Abweichung | null>(null);
  /** undefined = wird noch gesucht */
  let teuer = $state.raw<EE.Stelle | null | undefined>(undefined);
  let suche = $state<{ i: number; n: number } | null>(null);
  let wenig = $state(false);
  let ausfall = $state(false);
  let schwach = $state.raw<EE.Schwaechste | null>(null);
  let listen = $state.raw<{ farbe: Color; titel: 'ee.weiss' | 'ee.schwarz'; l: EE.Eroeffnung[] }[]>([]);

  let engine: Engine | null = null;
  let weg = false;
  onDestroy(() => {
    weg = true;
    engine?.destroy();
  });

  // auch nach dem Hochladen weiterer PGN-Dateien neu vergleichen
  $effect(() => {
    void folder.files.length;
    loadAll().then((reps) => {
      const eigene = reps.filter((r) => !erg.angelegt.includes(r.file.path));
      const a = eigene.length ? EE.abweichungen(erg.spiele, buildIndex(eigene)) : null;
      if (weg) return;
      abw = a?.partien ? a : null;
      if (!abw?.haeufigste) void teurenSuchen();
    });
  });

  let gesucht = false;
  async function teurenSuchen() {
    if (gesucht) return;
    gesucht = true;
    const zuege = EE.wiederholteZuege(erg.spiele);
    if (!zuege.length) {
      wenig = true;
      teuer = null;
      return;
    }
    try {
      const e = (engine = new Engine());
      // startet Stockfish nicht (z. B. offline beim ersten Mal), nicht ewig warten
      await Promise.race([e.whenReady(), new Promise((_, nein) => setTimeout(() => nein(new Error('Stockfish')), 60_000))]);
      const gefunden = await EE.teuersterZug(zuege, (fen, ms) => e.evalOnce(fen, ms), (i, n) => (suche = { i: i + 1, n }));
      if (!weg) teuer = gefunden;
    } catch (err) {
      console.warn('Erstes Ergebnis:', err);
      ausfall = true;
      teuer = null;
    } finally {
      engine?.destroy();
      engine = null;
    }
  }

  eroeffnungsTabelle().then(
    (tab) => {
      schwach = EE.schwaechsteEroeffnung(erg.spiele, tab);
      listen = [
        { farbe: 'white' as const, titel: 'ee.weiss' as const, l: EE.eroeffnungen(erg.spiele, 'white', tab) },
        { farbe: 'black' as const, titel: 'ee.schwarz' as const, l: EE.eroeffnungen(erg.spiele, 'black', tab) },
      ].filter((x) => x.l.length);
    },
    () => {}, // offline: ohne Namen keine Liste
  );

  const stelle = $derived(abw?.haeufigste ?? teuer ?? null);
  const sucht = $derived(!abw?.haeufigste && teuer === undefined);
  const nr = (s: EE.Stelle, san: string) => `${s.pos.fullmoves}.${s.pos.turn === 'black' ? '..' : ''}${zeigeSan(san)}`;

  const name = (q: Quelle) => (q.plattform === 'chesscom' ? 'Chess.com' : 'Lichess');
  const herkunft = (q: Quelle) =>
    q.begrenzt && q.seit
      ? t('ee.qNeueste', { p: name(q), n: q.n, d: new Date(q.seit * 1000).toLocaleDateString(i18n.lang) })
      : t(q.n === 1 ? 'ee.qAlle1' : 'ee.qAlle', { p: name(q), n: q.n });

  /** Auswertung › Stellungen, dort die Tabelle der Eröffnungen */
  const zurTabelle = (farbe: Color, name: string) => url(`#games/tab-stell/openings-${farbe === 'white' ? 'w' : 's'}-${encodeURIComponent(name)}`);

  function pfeil(s: EE.Stelle, uci: string, brush: string): DrawShape {
    const m = parseUci(uci) as NormalMove;
    const p = s.pos.board.get(m.from);
    const z = s.pos.board.get(m.to);
    // Rochade steht als „König schlägt Turm“, der Pfeil zeigt auf das Zielfeld des Königs
    const ziel = p?.role === 'king' && z?.role === 'rook' && z.color === p.color ? (m.to > m.from ? 6 : 2) + (m.from & ~7) : m.to;
    return { orig: makeSquare(m.from) as Key, dest: makeSquare(ziel) as Key, brush };
  }
  const pfeile = (s: EE.Stelle) => [...s.besser.map((b) => pfeil(s, b.uci, 'green')), pfeil(s, s.uci, 'red')];
  const ansehen = (s: EE.Stelle) =>
    openInAnalysis(START, [...s.weg, s.uci], s.weg.length, nr(s, s.san), s.farbe === 'black', { [s.weg.length]: s.besser.map((b) => b.uci) });
</script>

<div class="ee">
  <p class="aus">{t(!abw?.farbe ? 'ee.aus' : abw.farbe === 'white' ? 'ee.ausWeiss' : 'ee.ausSchwarz', { n: abw?.partien ?? erg.partien })}</p>
  <p class="quellen">
    {#each erg.quellen as q (q.plattform)}<span>{herkunft(q)}</span>{/each}
    <span>{t('ee.qTempi')}</span>
    {#each erg.quellen.filter((q) => q.fehlend.length) as q (q.plattform)}<span class="fehlt" role="alert">{t('ee.qFehlt', { p: name(q), m: q.fehlend.join(', ') })}</span>{/each}
  </p>
  {#if abw}
    {#if abw.zuerst}
      <p class="leitzahl"><b>{Math.round((100 * abw.zuerst) / abw.partien)} %</b> <span>{t('ee.zuerst')}</span></p>
    {:else}
      <p class="treu">{t('ee.treu', { n: abw.partien })}</p>
    {/if}
  {/if}
  {#if stelle}
    <div class="stelle">
      <button class="bild" title={t('ee.brett')} aria-label={t('ee.brett')} onclick={() => ansehen(stelle)}>
        <Board pos={stelle.pos} orientation={stelle.farbe} shapes={pfeile(stelle)} interactive={false} keyinput={false} coords={false} />
      </button>
      <div class="text">
        <h2>{t(abw?.haeufigste ? 'ee.hier' : 'ee.teuerT')}</h2>
        <p>{t(abw?.haeufigste ? 'ee.statt' : 'ee.besser', { a: nr(stelle, stelle.san), b: stelle.besser.map((b) => nr(stelle, b.san)).join(' / ') })}</p>
        <p class="muted">
          {t('ee.oft', { n: stelle.n, m: stelle.gesamt })}
          {#if stelle.verlust}{t('ee.verlust', { p: Math.round(stelle.verlust) })}{/if}
        </p>
      </div>
    </div>
  {:else if sucht}
    <div class="stelle">
      <div class="bild leer" aria-hidden="true"></div>
      <div class="text" role="status">
        <h2>{t('ee.sucheT')}</h2>
        <p class="muted">{suche ? t('ee.suche', suche) : t('ee.sucheStart')}</p>
        <progress max={suche?.n ?? 1} value={suche?.i ?? 0}></progress>
      </div>
    </div>
  {:else if schwach}
    <!-- ohne wiederholten Fehler ist die schwächste Eröffnung das Ergebnis -->
    <h2>{t('ee.schwachT', { name: schwach.name })}</h2>
    <p>{t(schwach.farbe === 'white' ? 'ee.schwachW' : 'ee.schwachS', { p: schwach.punkte, n: schwach.n, s: schwach.schnitt })}</p>
    <p class="muted dazu">{t(ausfall ? 'ee.ausfall' : wenig ? 'ee.wenig' : 'ee.kein')}</p>
  {:else if ausfall}
    <p>{t('ee.ausfall')}</p>
  {:else}
    <h2>{t(wenig ? 'ee.wenigT' : 'ee.keinT')}</h2>
    <p>{t(wenig ? 'ee.wenig' : 'ee.kein')}</p>
  {/if}

  <div class="knoepfe">
    {#if stelle}<button class="primary" onclick={() => ansehen(stelle)}>{t('ee.brett')}</button>{/if}
    {#if !stelle && !sucht && schwach}<a class="button primary" href={zurTabelle(schwach.farbe, schwach.name)}>{t('ee.eroeffnungen')}</a>{/if}
    <a class="button" href={url('#games/tab-partien/deviations')}>{t('ei.abweichungen')}</a>
    <a class="button" href="#trainer">{t('ei.trainieren')}</a>
  </div>

  {#if listen.length}
    <div class="listen">
      {#each listen as x (x.titel)}
        <div>
          <h3>{t(x.titel)}</h3>
          <ul>
            {#each x.l as o (o.name)}
              <li><a class="name" href={zurTabelle(x.farbe, o.name)} title={t('ee.zurTabelle')}>{o.name}</a><span class="muted">{o.n === 1 ? t('ee.zeile1') : t('ee.zeile', { n: o.n })}{o.punkte === null ? '' : ` · ${t('ee.punkte', { p: o.punkte })}`}</span></li>
            {/each}
          </ul>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  p {
    margin: 0;
    line-height: 1.45;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 19px;
    text-align: left;
  }
  .dazu {
    margin-top: 8px;
    font-size: 14px;
  }
  .aus {
    font-size: 13px;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .quellen {
    display: flex;
    flex-direction: column;
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 16px;
  }
  .fehlt {
    color: var(--error);
  }
  .leitzahl {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 8px;
    font-size: 17px;
    font-weight: 500;
    margin-bottom: 16px;
  }
  .leitzahl b {
    font-size: 46px;
    line-height: 1.1;
    letter-spacing: -0.025em;
    font-variant-numeric: tabular-nums;
  }
  .treu {
    font-size: 17px;
    margin-bottom: 16px;
  }
  .stelle {
    display: flex;
    gap: 16px;
    align-items: center;
  }
  .bild {
    flex: none;
    width: 210px;
    height: 210px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    overflow: hidden;
    cursor: pointer;
  }
  .bild.leer {
    background: var(--line);
    opacity: 0.5;
    cursor: default;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .text .muted {
    font-size: 14px;
  }
  progress {
    width: 100%;
    accent-color: var(--accent);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0;
  }
  .listen {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 16px 32px;
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 13px;
  }
  li {
    padding: 3px 0;
  }
  .name {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  li .muted {
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 460px) {
    .stelle {
      flex-direction: column;
      align-items: stretch;
      gap: 16px;
    }
    .bild {
      width: 200px;
      height: auto;
      aspect-ratio: 1;
      align-self: center;
    }
  }
</style>

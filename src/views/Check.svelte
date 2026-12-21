<script lang="ts">
  import KeinOrdner from '../lib/KeinOrdner.svelte';
  import { sichereUrl } from '../lib/sicher';
  import { starte } from '../lib/prozesse.svelte';
  // Repertoire › Prüfen wie seite_rc + repertoire_check.py (baue_html, RC_BERICHT_SKRIPT) im alten Programm.
  import { get, set } from '../lib/db';
  import { parseFen } from 'chessops/fen';
  import { Chess, type Position } from 'chessops/chess';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Menu from '../lib/Menu.svelte';
  import { t, i18n, zeigeZuege as zz, zeigeSan } from '../lib/i18n.svelte';
  import { folder, chooseFolder, regrant } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { run, ensureLoaded, recheck } from '../lib/gamesRun.svelte';
  import { openInEditor } from '../lib/nav';
  import { ask } from '../lib/dialog.svelte';
  import { RC_FARBEN } from '../lib/arrows';
  import * as C from '../lib/check';
  import type { Color } from '../lib/games';

  const en = $derived(i18n.lang === 'en');
  C.setStartText(() => t('rc.start'));

  interface Erg {
    farbe: Color;
    dateien: string[];
    n: number;
    an: C.Analysis;
    st: C.Positions;
  }
  interface Bericht {
    zeit: number;
    quelle: string;
    alle: boolean;
    erg: Erg[];
    other: Record<Color, C.OtherFind[]> | null;
    tr: Record<Color, C.TransFind[]> | null;
    gefuellt: C.Gefuellt[];
    uebernommen: C.Uebernommen[];
  }
  interface Verlauf {
    zeit: number;
    w: number;
    s: number;
    k: number;
    l: number;
    v: number;
  }

  let reps = $state.raw<LoadedRep[]>([]);
  let auswahl = $state<string[]>([]); // EINST rc_repertoires (leer = alle)
  let wahl = $state<string[]>([]);
  let menuOffen = $state(false);
  let aendernOffen = $state(false);
  let alle = $state(false);
  let bericht = $state.raw<Bericht | null>(null);
  let ignored = $state<Record<string, string>>({});
  let busy = $state('');
  let meldung = $state('');
  let verlauf = $state<Verlauf[]>([]);
  let erledigt = $state<Record<string, string>>({}); // Fund → „✓ übernommen“ bzw. Fehlertext
  let started = false;

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      start();
    }
  });

  async function start() {
    ignored = await C.loadIgnored();
    auswahl = (await get<string[]>('rc-repertoires')) ?? [];
    alle = (await get<boolean>('rc-alle')) ?? false;
    verlauf = (await get<Verlauf[]>('rc-verlauf')) ?? [];
    reps = await loadAll();
    // Bericht des letzten Laufs: neu rechnen (ist schnell) – vor der ersten Prüfung „Noch kein Bericht“
    if (await get<number>('rc-zeit')) await pruefen();
  }

  const gewaehlt = (r: LoadedRep) => !auswahl.length || auswahl.includes(r.file.path);
  const kurz = $derived.by(() => {
    const n = reps.filter(gewaehlt).length;
    return n === reps.length ? t('gm.all') : t('gm.nOf', { n, m: reps.length });
  });
  $effect(() => {
    if (menuOffen) wahl = reps.filter(gewaehlt).map((r) => r.file.path);
  });

  async function pruefen(extra: Partial<Bericht> = {}) {
    busy = 'pruefen';
    const pr = starte(t('pr.pruefen'));
    try {
      reps = await loadAll();
      await set('rc-alle', $state.snapshot(alle));
      const dabei = reps.filter(gewaehlt);
      const erg: Erg[] = [];
      for (const farbe of ['white', 'black'] as Color[]) {
        const eigene = dabei.filter((r) => r.color === farbe);
        if (!eigene.length) continue;
        const st = C.collect(eigene);
        erg.push({ farbe, dateien: eigene.map((r) => r.name), n: st.size, an: C.analyse(st, farbe, alle), st });
      }
      const w = erg.find((e) => e.farbe === 'white');
      const s = erg.find((e) => e.farbe === 'black');
      const other = w && s ? { white: C.otherColor(w.st, 'white', s.st), black: C.otherColor(s.st, 'black', w.st) } : null;
      await ensureLoaded();
      const games = run.data ? Object.values(run.data.partien) : null;
      const tr = games ? { white: w ? C.gameTranspositions(w.st, 'white', games) : [], black: s ? C.gameTranspositions(s.st, 'black', games) : [] } : null;
      const zeit = Date.now();
      bericht = { zeit, quelle: folder.name, alle, erg, other, tr, gefuellt: [], uebernommen: [], ...extra };
      erledigt = {};
      await set('rc-zeit', zeit); // Startseite: „Repertoire-Check …“
      const sum = (f: (a: C.Analysis) => number) => erg.reduce((x, e) => x + f(e.an), 0);
      verlauf = [...verlauf, { zeit, w: w?.n ?? 0, s: s?.n ?? 0, k: sum((a) => a.conflicts.length), l: sum((a) => a.gaps.length), v: sum((a) => a.sides.length) }].slice(-60);
      await set('rc-verlauf', $state.snapshot(verlauf));
      pr.fertig(erg.map((e) => `${e.dateien.length} ${e.farbe === 'white' ? '○' : '●'} · ${e.n}`).join(' | '));
    } catch (e) {
      pr.fehler(e);
      throw e;
    } finally {
      busy = '';
    }
  }

  async function auswahlUebernehmen() {
    if (!wahl.length) {
      meldung = t('rc.mindestens');
      return;
    }
    menuOffen = false;
    auswahl = wahl.length === reps.length ? [] : [...wahl];
    await set('rc-repertoires', $state.snapshot(auswahl));
    meldung = '';
    await pruefen();
  }

  const nur = () => (auswahl.length ? $state.snapshot(auswahl) : null);
  async function nachAenderung(extra: Partial<Bericht>) {
    await pruefen(extra);
    run.checkedFor = null;
    await recheck();
  }
  async function aendern(art: 'fuellen' | 'uebernehmen' | 'namen') {
    aendernOffen = false;
    const warn = t('rc.warn');
    if (!(await ask(art === 'namen' ? t('rc.namenFrage') + ' ' + warn : warn, t('dlg.yes')))) return;
    busy = art;
    meldung = '';
    const pr = starte(t(('pr.rc.' + art) as never));
    try {
      if (art === 'fuellen') {
        const g = await C.fillGaps(nur());
        meldung = t('rc.gefuelltN', { n: g.length });
        await nachAenderung({ gefuellt: g });
      } else if (art === 'uebernehmen') {
        if (!bericht?.tr) await pruefen();
        const tr = bericht?.tr;
        if (!tr) {
          meldung = t('rc.keinePartien');
          return;
        }
        const ohneIgn = (c: Color) => tr[c].filter((f) => !ignored[`${c === 'white' ? 'ZW' : 'ZS'}|${f.epd}|${f.san}`]);
        const u = await C.adoptTranspositions(nur(), { white: ohneIgn('white'), black: ohneIgn('black') });
        meldung = t('rc.uebernommenN', { n: u.length });
        await nachAenderung({ uebernommen: u });
      } else {
        const r = await C.namenEntfernen(nur());
        meldung = r.map((x) => (x.n ? t('rc.namenN', { d: x.datei, n: x.n }) : t('rc.namenKeine', { d: x.datei }))).join(' · ');
        await nachAenderung({});
      }
      pr.fertig(meldung);
    } catch (e) {
      pr.fehler(e);
      meldung = String((e as Error).message ?? e);
    } finally {
      busy = '';
    }
  }

  // ---------------------------------------------------------------- Ignorieren (× / ↺)
  const fa = (c: Color, z = false) => (z ? (c === 'white' ? 'ZW' : 'ZS') : c === 'white' ? 'W' : 'S');
  async function ignorieren(keys: string[], pfad: string, zurueck: boolean) {
    for (const k of keys) {
      if (zurueck) delete ignored[k];
      else ignored[k] = pfad;
    }
    await C.saveIgnored($state.snapshot(ignored));
  }
  /** filtere_ignoriert: Züge eines Funds aufteilen in übrige und ignorierte */
  function teilen(fs: C.OtherFind[], c: Color) {
    const rest: C.OtherFind[] = [];
    const weg: C.OtherFind[] = [];
    for (const f of fs) {
      const a = new Map<string, string>();
      const b = new Map<string, string>();
      for (const [u, s] of f.missing) (ignored[`${fa(c)}|${f.epd}|${s}`] !== undefined ? b : a).set(u, s);
      if (a.size) rest.push({ ...f, missing: a });
      if (b.size) weg.push({ ...f, missing: b });
    }
    return { rest, weg };
  }

  // ---------------------------------------------------------------- Übernehmen / Linien angleichen
  async function zugUeb(f: C.TransFind, c: Color) {
    const k = `t|${c}|${f.epd}|${f.uci}`;
    const d = await C.zugUebernehmen(f.fen, f.uci, c, true);
    if (d.fehler || d.schon) return fertig(k, d);
    let fort = false;
    if (d.fortsetzung) fort = (await ask(t(d.fortsetzung === 1 ? 'rc.fort1' : 'rc.fortN', { n: d.fortsetzung }), t('rc.fortJa'), t('rc.fortNein'))) === true;
    fertig(k, await C.zugUebernehmen(f.fen, f.uci, c, false, fort));
  }
  async function angleichen(g: C.Occ[], c: Color) {
    const k = `v|${c}|${g[0].fen}`;
    const d = await C.verteiltAngleichen(g[0].fen, c, g[0].file, true);
    if (d.fehler) return fertig(k, d);
    if (!d.zuege) return fertig(k, {});
    const text = en
      ? `Add ${zz(d.namen!.join(', '))} to ${d.linien} line(s), with their continuations (${d.zuege} moves)?`
      : `${zz(d.namen!.join(', '))} in ${d.linien} ${d.linien === 1 ? 'Linie' : 'Linien'} eintragen, samt Fortsetzung (${d.zuege} Züge)?`;
    if (!(await ask(text, t('rc.eintragen')))) return;
    fertig(k, await C.verteiltAngleichen(g[0].fen, c, g[0].file, false));
  }
  function fertig(k: string, d: { fehler?: string }) {
    erledigt[k] = d.fehler ? '!' + t(`rc.f.${d.fehler}` as never) : 'ok';
  }

  // ---------------------------------------------------------------- Anzeige
  const posOf = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const pfeil = (u: string, brush: string): DrawShape => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush });
  /** diagramm(): jeder Zug eine eigene Farbe, SAN alphabetisch */
  function legende(g: C.Occ[]) {
    const z = new Map<string, string>();
    for (const o of g) for (const [u, s] of o.next) z.set(s, u);
    const sans = [...z.keys()].sort();
    return { farben: new Map(sans.map((s, i) => [s, RC_FARBEN[i % RC_FARBEN.length]])), shapes: sans.map((s, i) => pfeil(z.get(s)!, `rc${i % RC_FARBEN.length}`)) };
  }
  const kuerzeste = (g: C.Occ[]) => g.reduce((a, b) => (b.pfad.length < a.pfad.length ? b : a));
  const zugNr = (fen: string, san: string) => {
    const p = posOf(fen);
    return p.turn === 'white' ? `${p.fullmoves}.${zeigeSan(san)}` : `${p.fullmoves}...${zeigeSan(san)}`;
  };
  const datum = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getFullYear()).slice(2)}`;
  };
  const link = (l: string, c: Color, hz: number) => (l.startsWith('https://lichess.org/') ? l.replace(/\/$/, '') + (c === 'white' ? '' : '/black') + `#${hz}` : l);
  const stand = (ms: number) => {
    const d = new Date(ms);
    return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const fname = (c: Color) => t(c === 'white' ? 'ed.white' : 'ed.black');
  const karten = $derived.by(() => {
    if (!bericht) return [];
    const l = verlauf.slice(-20);
    const labels = l.map((v) => stand(v.zeit));
    const sum = (f: (a: C.Analysis) => number) => bericht!.erg.reduce((x, e) => x + f(e.an), 0);
    const tip = t('rc.verlaufT');
    const k = [
      { titel: t('ck.conflicts'), wert: String(sum((a) => a.conflicts.length)), werte: l.map((v) => v.k), farbe: '#c62828', tip, labels },
      { titel: t('ck.gaps'), wert: String(sum((a) => a.gaps.length)), werte: l.map((v) => v.l), farbe: '#b08a00', tip, labels },
      { titel: t('ck.sides'), wert: String(sum((a) => a.sides.length)), werte: l.map((v) => v.v), farbe: '#777', tip, labels },
    ];
    for (const e of bericht.erg)
      k.push({ titel: t('rc.stellungenF', { f: fname(e.farbe) }), wert: e.n.toLocaleString(en ? 'en' : 'de'), werte: l.map((v) => (e.farbe === 'white' ? v.w : v.s)), farbe: 'var(--accent)', tip, labels });
    return k;
  });
</script>

{#snippet bild(fen: string, c: Color, shapes: DrawShape[], sans: string[])}
  <button class="bild" title={t('rc.zumEditor')} onclick={() => openInEditor(c, sans)}>
    <Board pos={posOf(fen)} orientation={c} {shapes} interactive={false} keyinput={false} coords={false} />
  </button>
{/snippet}

{#snippet block(g: C.Occ[], c: Color, klasse: string, art: string, vt: boolean)}
  {@const lg = legende(g)}
  {@const k = `v|${c}|${g[0].fen}`}
  <div class="fund {klasse}" class:erledigt={erledigt[k] === 'ok'}>
    {@render bild(g[0].fen, c, lg.shapes, kuerzeste(g).sans)}
    <div class="text">
      {#if art || vt}
        <div class="art">{art}
          {#if vt}<button class="rc-ueb" disabled={erledigt[k] === 'ok'} title={erledigt[k]?.startsWith('!') ? erledigt[k].slice(1) : t('rc.angleichenT')} onclick={() => angleichen(g, c)}>{erledigt[k] === 'ok' ? t('rc.ok') : erledigt[k] ? '!' : t('rc.angleichen')}</button>{/if}
        </div>
      {/if}
      <ul>
        {#each g as o}
          <li>
            <span class="pfad">{zz(o.pfad)}</span> →
            {#if o.next.size}{#each [...o.next.values()].sort() as s, i}{#if i}{' / '}{/if}<b style="color:{lg.farben.get(s)}">{zeigeSan(s)}</b>{/each}
            {:else}<span class="endet">{t('rc.endet')}</span>{/if}
            <span class="quelle">{o.file} · {o.chapter}</span>
          </li>
        {/each}
      </ul>
      <div class="fen">FEN: {g[0].fen}</div>
    </div>
  </div>
{/snippet}

{#snippet abschnitt(titel: string, hinweis: string, liste: C.Occ[][], c: Color, klasse: string, offen: boolean, art: (g: C.Occ[]) => string, vt = false)}
  {#if !liste.length}
    <details class="abschnitt"><summary>{titel} <span class="anz ok">0</span></summary></details>
  {:else}
    <details class="abschnitt" open={offen}>
      <summary>{titel} <span class="anz {klasse}">{liste.length}</span></summary>
      <p class="hinweis">{hinweis}</p>
      {#each liste as g}{@render block(g, c, klasse, art(g), vt)}{/each}
    </details>
  {/if}
{/snippet}

{#snippet otherFund(f: C.OtherFind, c: Color, ign: boolean)}
  {@const andere = t(c === 'white' ? 'ed.black' : 'ed.white')}
  {@const fehlend = [...f.missing.values()].sort().map((s) => zugNr(f.fen, s)).join(', ')}
  {@const bekannt = [...f.known.values()].sort().map((s) => zugNr(f.fen, s)).join(', ')}
  <div class="fund a">
    {@render bild(f.fen, c, [...[...f.known.keys()].map((u) => pfeil(u, 'rcG')), ...[...f.missing.keys()].map((u) => pfeil(u, 'rcO'))], f.sansThis)}
    <div class="text">
      <div class="art">{t('ck.missing')}: {fehlend}
        <button class="rc-ign" title={ign ? t('rc.wieder') : t('rc.ignA')} onclick={() => ignorieren([...f.missing.values()].map((s) => `${fa(c)}|${f.epd}|${s}`), f.pathThis, ign)}>{ign ? '↺' : '×'}</button>
      </div>
      <ul>
        <li><span class="pfad">{zz(f.pathOther)}</span> → <b style="color:#e65100">{fehlend}</b><span class="quelle">{t('rc.soSpielst', { f: andere })}</span></li>
        <li><span class="pfad">{zz(f.pathThis)}</span> → <b style="color:#15781B">{bekannt}</b><span class="quelle">{t('ck.prepared', { file: f.file })}</span></li>
      </ul>
    </div>
  </div>
{/snippet}

{#snippet trFund(f: C.TransFind, c: Color, ign: boolean)}
  {@const ps = [...f.games].sort((a, b) => (b.g.zeit_ms ?? 0) - (a.g.zeit_ms ?? 0))}
  {@const zt = zugNr(f.fen, f.san)}
  {@const k = `t|${c}|${f.epd}|${f.uci}`}
  <div class="fund {f.attachable ? 'z' : 'v'}" class:erledigt={erledigt[k] === 'ok'}>
    {@render bild(f.fen, c, [pfeil(f.uci, 'rcG')], f.sansGame)}
    <div class="text">
      <div class="art">{ps.length}× · {t('ck.oppPlayed', { mv: zt })}
        <button class="rc-ign" title={ign ? t('rc.wieder') : t('rc.ignZ')} onclick={() => ignorieren([`${fa(c, true)}|${f.epd}|${f.san}`], f.pathGame, ign)}>{ign ? '↺' : '×'}</button>
        {#if f.attachable && !ign}<button class="rc-ueb" disabled={erledigt[k] === 'ok'} title={erledigt[k]?.startsWith('!') ? erledigt[k].slice(1) : t('rc.uebT')} onclick={() => zugUeb(f, c)}>{erledigt[k] === 'ok' ? t('rc.ok') : erledigt[k] ? '!' : t('rc.ueb')}</button>{/if}
      </div>
      <ul>
        <li><span class="pfad">{zz(f.pathGame)} <b>{zt}</b></span><span class="quelle">{t('ck.inGames')}</span></li>
        <li><span class="pfad">{zz(f.pathRep)}</span><span class="quelle">{t('ck.inRep')}</span></li>
      </ul>
      {#if !f.attachable}<div class="quelle">{t('ck.notAttachable')}</div>{/if}
      <div class="quelle">{t('rc.partien')}: {#each ps.slice(0, 6).filter((x) => x.g.link && x.g.zeit_ms) as x, i}{#if i}{' · '}{/if}<a href={sichereUrl(link(x.g.link, c, x.ply))} target="_blank" rel="noreferrer">{datum(x.g.zeit_ms)}</a>{/each}{ps.length > 6 ? ' …' : ''}</div>
    </div>
  </div>
{/snippet}

{#if folder.status === 'none'}
  <KeinOrdner />
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <section class="panel bar">
    <button class="primary" disabled={!!busy} onclick={() => pruefen()}>{t('rc.pruefen')}</button>
    <Menu label={t('rc.reps', { x: kurz })} title={t('rc.repsT')} bind:open={menuOffen}>
      <div class="menue">
        {#each ['white', 'black'] as Color[] as c}
          {@const rs = reps.filter((r) => r.color === c)}
          {#if rs.length}
            <b class="small">{fname(c)}</b>
            {#each rs as r}<label><input type="checkbox" checked={wahl.includes(r.file.path)} onchange={(e) => (wahl = e.currentTarget.checked ? [...wahl, r.file.path] : wahl.filter((p) => p !== r.file.path))} /> {r.name}</label>{/each}
          {/if}
        {/each}
        {#if !reps.length}<span class="small muted">{t('rc.keineReps')}</span>{/if}
        <span class="small">
          <a href="#check" onclick={(e) => { e.preventDefault(); wahl = reps.map((r) => r.file.path); }}>{t('gm.all')}</a> ·
          <a href="#check" onclick={(e) => { e.preventDefault(); wahl = []; }}>{t('gm.none2')}</a>
        </span>
        <div><button disabled={!!busy} title={t('rc.uebernehmenT')} onclick={auswahlUebernehmen}>{t('gm.apply')}</button></div>
      </div>
    </Menu>
    <label class="small" title={t('rc.alleT')}><input type="checkbox" bind:checked={alle} /> {t('rc.alle')}</label>
    <Menu label={t('rc.aendern')} bind:open={aendernOffen}>
      <div class="menue">
        <button disabled={!!busy} title={t('rc.fuellenT')} onclick={() => aendern('fuellen')}>{t('ck.fill')}</button>
        <button disabled={!!busy} title={t('rc.uebernehmenAT')} onclick={() => aendern('uebernehmen')}>{t('rc.uebernehmenA')}</button>
        <button disabled={!!busy} onclick={() => aendern('namen')}>{t('rc.namen')}</button>
      </div>
    </Menu>
    {#if busy}<span class="small muted">{t('rc.laeuft')}</span>{/if}
    {#if meldung}<span class="small">{meldung}</span>{/if}
  </section>

  {#if !bericht}
    <p class="leer">{busy ? t('rc.laeuft') : t('rc.keinBericht')}</p>
  {:else}
    <div class="bericht">
      <h1>{t('rc.titel')}</h1>
      <div class="stand">{stand(bericht.zeit)} · {t('rc.quelle')}: {bericht.quelle}</div>
      <!-- Leon 21.12.: keine bunten Verlaufsgrafen mehr, nur die Zahlen -->
      <div class="zahlen">{#each karten as k (k.titel)}<div class="zahl"><b>{k.wert}</b><span>{k.titel}</span></div>{/each}</div>

      {#if bericht.gefuellt.length}
        <details class="abschnitt gefuellt" open>
          <summary>{t('rc.geradeGefuellt')} <span class="anz ok">{bericht.gefuellt.length}</span></summary>
          <p class="hinweis">{t('rc.geradeGefuelltH')}</p>
          <ul>{#each bericht.gefuellt as g}<li><span class="pfad">{zz(g.pfad)}</span> <span class="plus">+{g.n} {t('rc.halbzuege')}</span><span class="quelle">{g.datei} · {t('rc.ausQuelle')}: {zz(g.qpfad)}{g.qdatei === g.datei ? '' : ` (${g.qdatei})`}</span></li>{/each}</ul>
        </details>
      {/if}
      {#if bericht.uebernommen.length}
        <details class="abschnitt gefuellt" open>
          <summary>{t('rc.geradeUeb')} <span class="anz ok">{bericht.uebernommen.length}</span></summary>
          <p class="hinweis">{t('rc.geradeUebH')}</p>
          <ul>{#each bericht.uebernommen as u}<li><span class="pfad">{zz(u.pfad)} <b>{zeigeSan(u.san)}</b></span><span class="quelle">{u.datei}</span></li>{/each}</ul>
        </details>
      {/if}

      {#each bericht.erg as e (e.farbe)}
        {@const c = e.farbe}
        <h2>{fname(c)} <span class="dateien">{e.dateien.join(', ')} · {t('rc.nStellungen', { n: e.n })}</span></h2>
        {#if !e.an.conflicts.length && !e.an.gaps.length}<p class="allesgut">{t('rc.allesGut')}</p>{/if}
        {@render abschnitt(t('ck.conflicts'), t('rc.konflikteH'), e.an.conflicts, c, 'x', true, (g) => t('rc.festgelegt') + ': ' + [...new Set(g.flatMap((o) => [...o.next.values()]))].sort().join(', '))}
        {@render abschnitt(t('ck.gaps'), t('rc.lueckenH'), e.an.gaps, c, 'q', true, () => '')}
        {@render abschnitt(t('ck.sides'), t('rc.seitenH'), e.an.sides, c, 'v', false, () => '')}
        {#if bericht.other}
          {@const tl = teilen(bericht.other[c], c)}
          {@const titel = t('ck.other', { c: t(c === 'white' ? 'ed.black' : 'ed.white') })}
          <details class="abschnitt" open={tl.rest.length > 0 || tl.weg.length > 0}>
            <summary>{titel} <span class="anz {tl.rest.length ? 'a' : 'ok'}">{tl.rest.length}</span></summary>
            {#if tl.rest.length}<p class="hinweis">{t('rc.otherH', { f: t(c === 'white' ? 'ed.black' : 'ed.white') })}</p>{/if}
            {#each tl.rest as f}{@render otherFund(f, c, false)}{/each}
            {#if tl.weg.length}<details class="ign"><summary>{t('ck.ignored', { n: tl.weg.length })}</summary>{#each tl.weg as f}{@render otherFund(f, c, true)}{/each}</details>{/if}
          </details>
        {/if}
        {#if bericht.tr}
          {@const alleTr = bericht.tr[c]}
          {@const ign = alleTr.filter((f) => ignored[`${fa(c, true)}|${f.epd}|${f.san}`] !== undefined)}
          {@const rest = alleTr.filter((f) => !ign.includes(f))}
          {#if !rest.length && !ign.length}
            <details class="abschnitt"><summary>{t('ck.trans')} <span class="anz ok">0</span></summary></details>
          {:else}
            <details class="abschnitt" open>
              <summary>{t('ck.trans')} <span class="anz {rest.length ? 'z' : 'ok'}">{rest.length}</span></summary>
              <p class="hinweis">{t('rc.transH', { n: rest.filter((f) => f.attachable).length })}</p>
              {#each rest as f}{@render trFund(f, c, false)}{/each}
              {#if ign.length}<details class="ign"><summary>{t('ck.ignored', { n: ign.length })}</summary>{#each ign as f}{@render trFund(f, c, true)}{/each}</details>{/if}
            </details>
          {/if}
        {/if}
        {#if bericht.alle}
          {@render abschnitt(t('rc.verteilt'), t('rc.verteiltH'), e.an.spread, c, 'v', false, () => '', true)}
        {/if}
      {/each}
    </div>
  {/if}
{/if}

<style>
  .bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .menue { display: flex; flex-direction: column; gap: 6px; min-width: 300px; align-items: flex-start; }
  .menue label { display: block; }
  .leer { text-align: center; color: var(--muted); padding: 40px; }
  .bericht { max-width: 1000px; margin: 0 auto; }
  h1 { font-size: 1.3rem; margin: 0.6rem 0 0.2rem; }
  h2 { font-size: 1.2rem; margin: 1.6rem 0 0.4rem; }
  .dateien { font-size: 0.8rem; font-weight: normal; color: var(--muted); margin-left: 0.5rem; }
  .stand { color: var(--muted); }
  .zahlen { display: flex; flex-wrap: wrap; gap: 8px 28px; margin: 12px 0 14px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
  .zahl { display: flex; flex-direction: column; }
  .zahl b { font-size: 20px; font-variant-numeric: tabular-nums; }
  .zahl span { font-size: 12.5px; color: var(--muted); }
  .allesgut { color: #2e7d32; font-weight: 600; }
  .abschnitt { background: var(--panel); border: 1px solid var(--line); border-radius: 6px; padding: 0.5rem 0.9rem; margin: 0.5rem 0; }
  .abschnitt > summary { font-weight: 600; cursor: pointer; }
  .anz { display: inline-block; min-width: 1.4em; text-align: center; border-radius: 8px; padding: 0 6px; font-size: 0.8rem; color: #fff; background: #999; margin-left: 0.3rem; }
  .anz.z { background: #15781b; }
  .anz.a { background: #e65100; }
  .anz.x { background: #c62828; }
  .anz.q { background: #c9a000; }
  .anz.ok { background: #2e7d32; }
  .hinweis { color: var(--muted); font-size: 0.85rem; margin: 0.3rem 0 0.6rem; }
  .ign { margin: 0.6rem 0; color: var(--muted); font-size: 0.85rem; }
  .ign > summary { cursor: pointer; }
  .fund { border-left: 5px solid #bbb; padding: 0.6rem 0.8rem; margin: 0.6rem 0; background: color-mix(in srgb, var(--panel) 92%, var(--text)); border-radius: 4px; display: flex; gap: 1rem; align-items: flex-start; color: var(--text); font-size: 14px; }
  .fund.x { border-color: #c62828; }
  .fund.q { border-color: #f2c300; }
  .fund.a { border-color: #e65100; }
  .fund.z { border-color: #15781b; }
  .fund.erledigt { opacity: 0.6; }
  .bild { width: 260px; flex: none; padding: 0; border: none; background: none; cursor: pointer; line-height: 0; border-radius: 4px; }
  .bild:hover { outline: 2px solid var(--accent); }
  .text { flex: 1; min-width: 0; }
  .art { font-weight: 600; margin-bottom: 0.3rem; }
  ul { margin: 0.2rem 0; padding-left: 1.1rem; }
  li { margin: 0.35rem 0; }
  .pfad { font-family: Consolas, Menlo, monospace; font-size: 0.9rem; }
  .quelle { display: block; color: var(--muted); font-size: 0.78rem; }
  .endet { color: #c62828; font-style: italic; }
  .plus { color: #2e7d32; font-weight: 600; margin-left: 0.4rem; }
  .fen { color: var(--muted); opacity: 0.7; font-size: 0.72rem; margin-top: 0.4rem; font-family: Consolas, monospace; }
  .rc-ign { float: right; border: 1px solid #bbb; border-radius: 5px; background: none; font-size: 15px; line-height: 1; color: var(--muted); padding: 2px 7px; margin-left: 6px; }
  .rc-ign:hover { color: #c62828; border-color: #c62828; }
  .rc-ueb { float: right; margin-left: 6px; font-size: 12.5px; padding: 2px 10px; border-radius: 5px; border: 1px solid #15781b; background: #15781b; color: #fff; font-weight: 400; }
  .rc-ueb:disabled { background: none; color: #15781b; }
  .narrow { max-width: 480px; }
</style>

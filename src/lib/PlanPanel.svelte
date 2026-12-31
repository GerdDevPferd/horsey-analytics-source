<script lang="ts">
  import { partieLink } from './partieLink';
  import { fehlerText } from './netz';
  // Pläne (Leons Liste 24, überarbeitet 13.12.): häufige Figurenziele und Szenarien aus der Lichess-Datenbank
  // und/oder geladenen Partien. Hover/Klick zeigt das Szenario auf dem Brett (andere Figuren verblassen).
  import type { Position } from 'chessops/chess';
  import type { Color } from 'chessops/types';
  import { makeFen, parseFen } from 'chessops/fen';
  import { Chess, normalizeMove } from 'chessops/chess';
  import { makeSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import * as P from './plaene';
  import { NeedsLogin } from './explorer.svelte';
  import { starte } from './prozesse.svelte';
  import { get, set } from './db';
  import { untrack } from 'svelte';
  import { t, zeigeSan } from './i18n.svelte';

  export interface RepEnde {
    key: string;
    fen: string;
    name: string;
  }
  interface Props {
    pos: Position;
    /** Vorschau auf dem Brett (null = keine) */
    onvorschau?: (v: P.PlanVorschau | null) => void;
    /** Linie im Analysebrett öffnen (Startstellung, Züge, Halbzug, Name, drehen) */
    onoeffne?: (start: string, ucis: string[], bis: number, name: string, dreh: boolean) => void;
    /** ohne eigenen Rahmen (im Editor links) */
    eingebettet?: boolean;
    /** Editor: Enden des Repertoires für „ganzes Repertoire“ */
    repEnden?: () => RepEnde[];
    repSeite?: Color;
    repId?: string;
    onspring?: (key: string) => void;
    ls?: string;
  }
  let { pos, onvorschau, onoeffne, eingebettet = false, repEnden, repSeite, repId = '', onspring, ls = 'an-plan' }: Props = $props();

  const gespeichert = (() => {
    try {
      return JSON.parse(localStorage.getItem(ls) ?? '{}');
    } catch {
      return {};
    }
  })();
  // Standard: Datenbank (Leon: „Meine Partien“ als Grundlage nicht so wichtig)
  let quellen = $state<P.PlanQuelle[]>(gespeichert.quellen2 ?? ['db']);
  let horizont = $state<number>(gespeichert.horizont ?? 20);
  let seiteWahl = $state<'zug' | 'meine' | Color>(gespeichert.seite ?? (ls === 'an-plan' ? 'zug' : 'meine'));
  let nachElo = $state<boolean>(gespeichert.nachElo ?? false);
  const seite = $derived<Color>(seiteWahl === 'zug' ? pos.turn : seiteWahl === 'meine' ? (repSeite ?? pos.turn) : seiteWahl);
  $effect(() => {
    try {
      localStorage.setItem(ls, JSON.stringify({ quellen2: quellen, horizont, seite: seiteWahl, nachElo }));
    } catch { /* egal */ }
  });

  let erg = $state<P.PlanErgebnis | null>(null);
  let laedt = $state(false);
  let abfragen = $state(0);
  let wartet = $state(false);
  let ergFen = '';
  let ergSeite = '';
  let fehler = $state('');
  let mehr = $state(0); // „weiter rechnen“: mehr Abfragen erlauben
  const fen = $derived(makeFen(pos.toSetup()));
  $effect(() => {
    const p = pos;
    const s = seite;
    const q = [...quellen];
    const h = horizont;
    const e = nachElo;
    const stufen = mehr ? [250 + mehr * 250] : [60, 250];
    void fen;
    const abbruch = { ab: false };
    laedt = true;
    fehler = '';
    abfragen = 0;
    wartet = false;
    // alte Vorschläge nicht in der neuen Stellung stehen lassen (Leon 13.12.)
    if (untrack(() => erg && (ergFen !== fen || ergSeite !== s))) {
      erg = null;
      fest = null;
      hover = null;
    }
    const tm = setTimeout(async () => {
      try {
        // erst ein schneller Überblick, dann genauer (die ersten Abfragen kommen dann aus dem Zwischenspeicher)
        for (const max of stufen) {
          const r = await P.plaene(p, s, q, h, { nachElo: e, maxAbfragen: max, abbruch, fortschritt: (n) => (abfragen = n), warten: (w) => (wartet = w) });
          if (abbruch.ab) break;
          ergFen = makeFen(p.toSetup());
          ergSeite = s;
          // Auswahl behalten, wenn es dasselbe Szenario/Ziel noch gibt
          const alt = fest && erg ? (fest.art === 's' ? erg.szenarien[fest.i]?.ziele.join() : erg.ziele[fest.i]?.key) : null;
          const altArt = fest?.art;
          const ersteStufe = max === stufen[0];
          erg = r;
          if (ersteStufe || !alt) fest = null;
          else {
            const i = altArt === 's' ? r.szenarien.findIndex((x) => x.ziele.join() === alt) : r.ziele.findIndex((x) => x.key === alt);
            fest = i >= 0 ? { art: altArt!, i } : null;
          }
          if (!r.db?.unvollstaendig) break;
        }
      } catch (x) {
        if (!abbruch.ab) fehler = x instanceof NeedsLogin ? t('pl.login') : fehlerText(x, 'Lichess');
      }
      if (!abbruch.ab) laedt = false;
    }, 400);
    return () => {
      abbruch.ab = true;
      clearTimeout(tm);
    };
  });
  // neue Stellung: wieder mit der normalen Grenze anfangen
  $effect(() => {
    void fen;
    mehr = 0;
  });

  // ---------------- Auswahl und Vorschau
  type Wahl = { art: 's' | 'z'; i: number };
  let hover = $state<Wahl | null>(null);
  let fest = $state<Wahl | null>(null);
  const zielVon = (key: string) => erg?.ziele.find((x) => x.key === key);
  function zieleVon(w: Wahl | null): P.PlanZiel[] {
    if (!w || !erg) return [];
    if (w.art === 'z') return erg.ziele[w.i] ? [erg.ziele[w.i]] : [];
    return (erg.szenarien[w.i]?.ziele ?? []).map(zielVon).filter((z): z is P.PlanZiel => !!z);
  }
  let vorschauKey = '';
  $effect(() => {
    const z = zieleVon(hover ?? fest);
    const v = z.length ? P.vorschau(z, seite) : null;
    const k = JSON.stringify(v);
    if (k === vorschauKey) return;
    vorschauKey = k;
    untrack(() => onvorschau?.(v));
  });
  $effect(() => () => onvorschau?.(null));
  function blaettern(d: number) {
    if (!erg?.szenarien.length) return;
    const n = erg.szenarien.length;
    const i = fest?.art === 's' ? fest.i : d > 0 ? -1 : 0;
    fest = { art: 's', i: (i + d + n) % n };
  }

  const QUELLEN: [P.PlanQuelle, string][] = [['db', 'pl.db'], ['eigene', 'pl.eigene'], ['gegner', 'pl.gegner'], ['ableiten', 'pl.ableiten']];
  function quelleUm(q: P.PlanQuelle, an: boolean) {
    quellen = an ? [...quellen, q] : quellen.filter((x) => x !== q);
  }
  const pct = (x: number) => Math.round(x * 100) + ' %';
  const zielSan = (key: string) => {
    const z = zielVon(key);
    return z ? zeigeSan(z.san) : key;
  };
  const ergText = (w: number) => (w === 1 ? '1-0' : w === 0 ? '0-1' : '½-½');
  function linieSan(start: Position, ucis: string[]): string {
    const q = start.clone();
    const out: string[] = [];
    for (const u of ucis) {
      const r = parseUci(u);
      const m = r && normalizeMove(q, r);
      if (!m || !q.isLegal(m)) break;
      const nr = q.turn === 'white' ? `${q.fullmoves}.` : out.length === 0 ? `${q.fullmoves}…` : '';
      out.push((nr ? nr + ' ' : '') + zeigeSan(makeSan(q, m)));
      q.play(m);
    }
    return out.join(' ');
  }
  const festSz = $derived(fest?.art === 's' && erg ? erg.szenarien[fest.i] : null);

  // ---------------- ganzes Repertoire (Editor)
  interface Uebersicht {
    key: string;
    name: string;
    n: number;
    punkte: number;
    plan: string;
    planP: number;
  }
  let uebersicht = $state<Uebersicht[]>([]);
  let repLaeuft = $state(false);
  let zeigUeb = $state(false);
  $effect(() => {
    const id = repId;
    if (!id) return;
    get<Uebersicht[]>('plan-rep|' + id).then((u) => (uebersicht = u ?? []));
  });
  async function ganzesRepertoire() {
    if (!repEnden) return;
    const enden = repEnden();
    const abbruch = { ab: false };
    repLaeuft = true;
    const g = starte(t('pl.repProzess'), () => (abbruch.ab = true));
    const out: Uebersicht[] = [];
    const s = repSeite ?? 'white';
    try {
      for (let i = 0; i < enden.length && !abbruch.ab; i++) {
        const e = enden[i];
        g.status(t('pl.repStand', { i: i + 1, n: enden.length }));
        const ps = parseFen(e.fen);
        const pp = ps.isOk ? Chess.fromSetup(ps.value) : null;
        if (!pp || pp.isErr) continue; // ungültige Stellung überspringen statt den ganzen Lauf abzubrechen
        const p = pp.value;
        const r = await P.plaene(p, s, ['db'], horizont, { nachElo, maxAbfragen: 40, abbruch });
        const sz = r.szenarien[0];
        out.push({ key: e.key, name: e.name, n: r.db?.n ?? 0, punkte: r.punkte, plan: sz ? sz.ziele.map((k) => r.ziele.find((z) => z.key === k)?.san ?? k).join(' → ') : (r.ziele[0]?.san ?? ''), planP: sz ? sz.punkte : (r.ziele[0]?.punkte ?? r.punkte) });
      }
      uebersicht = out;
      if (repId) await set('plan-rep|' + repId, $state.snapshot(out));
      g.fertig(t('pl.repFertig', { n: out.length }));
      zeigUeb = true;
    } catch (x) {
      g.fehler(x instanceof NeedsLogin ? t('pl.login') : x);
    }
    repLaeuft = false;
  }
</script>

<section class="plan" class:panel={!eingebettet}>
  <header>
    <h2 title={t('pl.titelT')}>{t('pl.titel')}</h2>
    <select class="small" bind:value={seiteWahl} title={t('pl.seiteT')}>
      {#if repSeite}<option value="meine">{t('pl.meine')}</option>{/if}
      <option value="zug">{t('pl.amZug')}</option>
      <option value="white">{t('pl.weiss')}</option>
      <option value="black">{t('pl.schwarz')}</option>
    </select>
    <select class="small" bind:value={horizont} title={t('pl.horizontT')}>
      {#each [10, 20, 30] as h}<option value={h}>{t('pl.zuege', { n: h / 2 })}</option>{/each}
    </select>
  </header>
  <div class="quellen">
    {#each QUELLEN as [q, k] (q)}
      <label><input type="checkbox" checked={quellen.includes(q)} onchange={(e) => quelleUm(q, e.currentTarget.checked)} /> {t(k as never)}</label>
    {/each}
    <label title={t('pl.eloT')}><input type="checkbox" bind:checked={nachElo} /> {t('pl.elo')}</label>
  </div>
  {#if repEnden}
    <div class="rep">
      <button class="small" disabled={repLaeuft} title={t('pl.repT')} onclick={ganzesRepertoire}>{repLaeuft ? t('pl.repLaeuft') : t('pl.rep')}</button>
      {#if uebersicht.length}<button class="link" onclick={() => (zeigUeb = !zeigUeb)}>{zeigUeb ? t('pl.repZu') : t('pl.repZeig', { n: uebersicht.length })}</button>{/if}
    </div>
    {#if zeigUeb && uebersicht.length}
      <ul class="ueb">
        {#each [...uebersicht].sort((a, b) => b.n - a.n) as u (u.key)}
          <li>
            <button class="zeile ue" onclick={() => onspring?.(u.key)} title={u.name}>
              <span class="name"><bdi>{zeigeSan(u.name)}</bdi></span>
              <span class="z">{zeigeSan(u.plan)}</span>
              <span class="n">{u.n}</span>
              <span class="p" class:gut={u.planP >= u.punkte + 0.05} class:schlecht={u.planP <= u.punkte - 0.05}>{pct(u.planP)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
  {#if fehler}
    <p class="fehler">{fehler}</p>
  {:else if !erg}
    <p class="muted">{wartet ? t('pl.wartet') : t('ex.loading')}{abfragen ? ` · ${t('pl.abfragen', { n: abfragen })}` : ''}</p>
  {:else if !erg.n}
    <p class="muted" class:laedt>{laedt ? t('ex.loading') : t('pl.keine')}</p>
  {:else}
    <p class="muted klein" class:laedt>
      {t('pl.summe2', { n: erg.anzahl, p: pct(erg.punkte) })}
      {#if laedt && wartet}· {t('pl.wartet')}{:else if laedt && abfragen}· {t('pl.genauer')} {t('pl.abfragen', { n: abfragen })}{/if}
      {#if !laedt && erg.db?.unvollstaendig}· <button class="link" title={t('pl.weiterT')} onclick={() => mehr++}>{t('pl.weiter')}</button>{/if}
    </p>
    {#if erg.szenarien.length}
      <h3>
        {t('pl.szenarien')}
        <span class="blaettern">
          <button class="pfeil" title={t('pl.vorigesT')} onclick={() => blaettern(-1)}>‹</button>
          <span>{festSz ? `${fest!.i + 1}/${erg.szenarien.length}` : erg.szenarien.length}</span>
          <button class="pfeil" title={t('pl.naechstesT')} onclick={() => blaettern(1)}>›</button>
        </span>
      </h3>
      <ul class="sz">
        {#each erg.szenarien as s, i (s.ziele.join())}
          <li>
            <button class="zeile" class:akt={fest?.art === 's' && fest.i === i} onmouseenter={() => (hover = { art: 's', i })} onmouseleave={() => (hover = null)} onclick={() => (fest = fest?.art === 's' && fest.i === i ? null : { art: 's', i })} title={t('pl.szT')}>
              <span class="z">{s.ziele.map(zielSan).join(' → ')}</span>
              <span class="n">{pct(s.n / erg.n)}</span>
              <span class="p" class:gut={s.punkte >= erg.punkte + 0.05} class:schlecht={s.punkte <= erg.punkte - 0.05}>{pct(s.punkte)}</span>
            </button>
            {#if fest?.art === 's' && fest.i === i && s.beispiel.length}
              <div class="bsp">
                <span class="muted">{t('pl.beispiel')}:</span>
                <button class="link" title={t('pl.oeffnenT')} onclick={() => onoeffne?.(fen, s.beispiel, s.beispiel.length, s.ziele.map(zielSan).join(' → '), seite === 'black')}>{linieSan(pos, s.beispiel)}</button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    <h3>{t('pl.ziele')}</h3>
    <ul class="zl">
      {#each erg.ziele.slice(0, 25) as z, i (z.key)}
        <li>
          <button class="zeile ziel" class:akt={fest?.art === 'z' && fest.i === i} onmouseenter={() => (hover = { art: 'z', i })} onmouseleave={() => (hover = null)} onclick={() => (fest = fest?.art === 'z' && fest.i === i ? null : { art: 'z', i })} title={t('pl.zielT')}>
            <span class="z">{zeigeSan(z.san)}</span>
            <span class="balken"><span style="width:{Math.round((z.n / erg.n) * 100)}%"></span></span>
            <span class="n">{pct(z.n / erg.n)}</span>
            <span class="p" class:gut={z.punkte >= erg.punkte + 0.05} class:schlecht={z.punkte <= erg.punkte - 0.05}>{pct(z.punkte)}</span>
          </button>
          {#if fest?.art === 'z' && fest.i === i && z.partien.length}
            <ul class="partien">
              {#each z.partien.slice(0, 8) as gi (gi)}
                {@const g = erg.games[gi]}
                <li>
                  <button class="link" onclick={() => onoeffne?.('', g.z, Math.min(g.z.length, (erg?.ply.get(gi) ?? 0) + horizont), g.name, seite === 'black')}>{g.name}</button>
                  <span class="muted">{ergText(g.w)} · {t(('pl.' + g.quelle) as never)}</span>
                  {#if partieLink(g).href}<a {...partieLink(g, Math.min(g.z.length, (erg?.ply.get(gi) ?? 0) + horizont))} class="muted" aria-label={g.name}>↗</a>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  header {
    display: flex;
    gap: 8px 8px;
    align-items: baseline;
    flex-wrap: wrap;
  }
  h2 {
    font-size: 15px;
    margin: 0;
    cursor: help;
  }
  h3 {
    font-size: 12px;
    margin: 8px 0 2px;
    color: var(--muted);
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .blaettern {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-weight: 400;
  }
  .pfeil {
    background: none;
    border: 1px solid var(--line);
    border-radius: 4px;
    color: inherit;
    cursor: pointer;
    padding: 0 8px;
    line-height: 16px;
    font: inherit;
  }
  select.small {
    font-size: 12px;
    padding: 1px 20px 1px 6px;
    background-position: calc(100% - 10px) 55%, calc(100% - 6px) 55%;
  }
  .quellen {
    display: flex;
    gap: 4px 8px;
    flex-wrap: wrap;
    font-size: 12px;
    margin-top: 4px;
  }
  .rep {
    display: flex;
    gap: 8px;
    align-items: baseline;
    margin-top: 8px;
    font-size: 12px;
  }
  .klein {
    font-size: 12px;
    margin: 8px 0 0;
  }
  .laedt {
    opacity: 0.5;
  }
  .fehler {
    color: #c62828;
    font-size: 12px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0;
    font-size: 13px;
  }
  .zeile {
    display: grid;
    grid-template-columns: 1fr 44px 44px;
    gap: 8px;
    align-items: center;
    line-height: 20px;
    width: 100%;
    background: none;
    border: 0;
    padding: 0 2px;
    text-align: left;
    color: inherit;
    font: inherit;
    cursor: pointer;
    border-radius: 3px;
  }
  .zeile.ziel {
    grid-template-columns: 56px 1fr 44px 44px;
  }
  .zeile.ue {
    grid-template-columns: minmax(60px, 1fr) minmax(80px, 1.4fr) 50px 44px;
    font-size: 12px;
  }
  .ue .name {
    direction: rtl;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ueb {
    max-height: 220px;
    overflow: auto;
    margin: 4px 0;
    border-bottom: 1px solid var(--line);
  }
  .zeile:hover,
  .zeile.akt {
    background: var(--accent-soft);
  }
  .z {
    font-weight: 600;
  }
  .n,
  .p {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .balken {
    height: 6px;
    background: var(--line);
    border-radius: 3px;
    overflow: hidden;
  }
  .balken span {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .gut {
    color: #2e7d32;
    font-weight: 600;
  }
  .schlecht {
    color: #c62828;
    font-weight: 600;
  }
  .bsp {
    margin: 2px 0 8px 16px;
    font-size: 12px;
  }
  .partien {
    margin: 2px 0 8px 16px;
    font-size: 12px;
  }
  .partien li {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--accent);
    cursor: pointer;
    font: inherit;
    text-decoration: underline;
    text-align: left;
  }
</style>

<script lang="ts" module>
  /** Knoten, wie ihn der Editor-Index liefert (nur was der Baum braucht) */
  export interface BaumKnoten {
    key: string;
    san?: string;
    epd: string;
    fen: string;
    pos: { turn: 'white' | 'black' };
    kids: BaumKnoten[];
    parent: BaumKnoten | null;
  }
</script>

<script lang="ts">
  // Repertoire-Baum (Leon 16.12.): aufklappbar, je Zug wie oft er in deinen Partien vorkam, Anteil in der Datenbank
  // (aus dem Zwischenspeicher, nichts wird nachgeladen), abgedeckter Anteil der Gegnerzüge, Haupt- und Nebenzüge.
  // Klick springt im Editor zur Stellung.
  import { untrack } from 'svelte';
  import { t, zeigeSan } from './i18n.svelte';
  import { peek, type ExplorerResult } from './explorer.svelte';
  import { run, ensureLoaded } from './gamesRun.svelte';
  import { parseSan } from 'chessops/san';
  import { Chess } from 'chessops/chess';
  import { makeFen, parseFen } from 'chessops/fen';
  import { makeUci } from 'chessops/util';
  import { normalizeMove } from 'chessops/chess';
  import * as VA from './varianten.svelte';
  VA.variantenLaden();
  /** UCI eines Zuges (SAN) in Stellung k, wie im Trainer (normalisiert) */
  function uciVon(k: BaumKnoten, san: string): string {
    const p = Chess.fromSetup(parseFen(k.fen).unwrap()).unwrap();
    const m = parseSan(p, san);
    return m ? makeUci(normalizeMove(p, m)) : '';
  }

  let { roots, farbe, aktiv = '', onwahl }: { roots: BaumKnoten[]; farbe: 'white' | 'black'; aktiv?: string; onwahl: (k: BaumKnoten) => void } = $props();

  const ohne = (s: string) => s.replace(/[+#!?]/g, '');
  const epdVon = (f: string) => f.split(' ').slice(0, 4).join(' ');

  // ---- offen/zu: Standard die ersten 4 Halbzüge und der Weg zur aktuellen Stellung
  let offen = $state<Set<string>>(new Set());
  let zu = $state<Set<string>>(new Set());
  const tiefe = (k: BaumKnoten) => {
    let n = 0;
    for (let p = k.parent; p; p = p.parent) n++;
    return n;
  };
  const wegAktiv = $derived.by(() => {
    const s = new Set<string>();
    const finde = (k: BaumKnoten): boolean => {
      if (k.key === aktiv) return true;
      for (const c of k.kids)
        if (finde(c)) {
          s.add(k.key);
          return true;
        }
      return false;
    };
    roots.forEach(finde);
    return s;
  });
  const istOffen = (k: BaumKnoten) => !zu.has(k.key) && (offen.has(k.key) || wegAktiv.has(k.key) || tiefe(k) < 4);
  function umschalten(k: BaumKnoten) {
    const o = istOffen(k);
    const a = new Set(offen);
    const b = new Set(zu);
    if (o) {
      a.delete(k.key);
      b.add(k.key);
    } else {
      b.delete(k.key);
      a.add(k.key);
    }
    offen = a;
    zu = b;
  }

  // ---- Ansicht „Gabelungen“ (Leon 19.12.): nur Stellungen, in denen DU mehrere Züge hast; Gegner-Verästelungen
  // ohne eigene Alternativen werden nicht aufgezählt, sondern stecken im Linientext bis zur nächsten Gabelung.
  let modus = $state<'gabel' | 'alle'>(localStorage.getItem('rb-modus') === 'alle' ? 'alle' : 'gabel');
  function modusSetzen(m: 'gabel' | 'alle') {
    modus = m;
    localStorage.setItem('rb-modus', m);
  }
  const istGabel = (k: BaumKnoten) => k.pos.turn === farbe && k.kids.length > 1;
  /** nächste Gabelungen unterhalb von k (ohne k selbst), ohne durch eine andere Gabelung zu gehen */
  function gabelnUnter(k: BaumKnoten): BaumKnoten[] {
    const aus: BaumKnoten[] = [];
    const geh = (x: BaumKnoten) => {
      for (const c of x.kids) {
        if (istGabel(c)) aus.push(c);
        else geh(c);
      }
    };
    geh(k);
    return aus;
  }
  const gabelZahl = $derived.by(() => {
    const m = new Map<string, number>();
    const z = (k: BaumKnoten): number => {
      let n = istGabel(k) ? 1 : 0;
      for (const c of k.kids) n += z(c);
      m.set(k.key, n);
      return n;
    };
    roots.forEach(z);
    return m;
  });
  /** Züge von „ab“ (ausschließlich) bis „bis“ (einschließlich) mit Zugnummern */
  function linienText(ab: BaumKnoten | null, bis: BaumKnoten): string {
    const weg: BaumKnoten[] = [];
    for (let x: BaumKnoten | null = bis; x && x !== ab; x = x.parent) if (x.san) weg.unshift(x);
    return weg
      .map((x, i) => {
        const vor = x.parent!;
        const nr = vor.fen.split(' ')[5] ?? '';
        if (vor.pos.turn === 'white') return `${nr}.${zeigeSan(x.san!)}`;
        return (i === 0 ? `${nr}…` : '') + zeigeSan(x.san!);
      })
      .join(' ');
  }
  /** Zugnummer vor einem eigenen Zug in Stellung k */
  const zugNr = (k: BaumKnoten) => (k.fen.split(' ')[5] ?? '') + (k.pos.turn === 'white' ? '.' : '…');

  // ---- Stellungen mit deinem Zug darunter
  const unter = $derived.by(() => {
    const m = new Map<string, number>();
    const zaehle = (k: BaumKnoten): number => {
      let n = k.kids.length && k.pos.turn === farbe ? 1 : 0;
      for (const c of k.kids) n += zaehle(c);
      m.set(k.key, n);
      return n;
    };
    roots.forEach(zaehle);
    return m;
  });

  // ---- Häufigkeit in deinen Partien (Stellung erreicht, eigene Farbe)
  let eigene = $state.raw<Map<string, number>>(new Map());
  $effect(() => {
    void run.version;
    void farbe;
    untrack(async () => {
      await ensureLoaded();
      const m = new Map<string, number>();
      for (const g of Object.values(run.data?.partien ?? {})) {
        if (g.farbe !== farbe) continue;
        const pos = Chess.default();
        const gesehen = new Set<string>();
        for (const s of g.moves.split(' ').filter(Boolean).slice(0, 40)) {
          const mv = parseSan(pos, s);
          if (!mv) break;
          pos.play(mv);
          const e = epdVon(makeFen(pos.toSetup()));
          if (gesehen.has(e)) continue;
          gesehen.add(e);
          m.set(e, (m.get(e) ?? 0) + 1);
        }
      }
      eigene = m;
    });
  });

  // ---- Datenbank-Anteile aus dem Zwischenspeicher (nur für aufgeklappte Stellungen)
  let db = $state.raw<Map<string, ExplorerResult | null>>(new Map());
  const angefragt = new Set<string>();
  function dbHolen(k: BaumKnoten) {
    if (angefragt.has(k.key)) return;
    angefragt.add(k.key);
    peek(k.fen)
      .then((r) => (db = new Map(db).set(k.key, r)))
      .catch(() => {});
  }
  function anteil(k: BaumKnoten): number | null {
    if (!k.parent || !k.san) return null;
    const r = db.get(k.parent.key);
    if (!r) return null;
    const summe = r.moves.reduce((a, m) => a + m.white + m.draws + m.black, 0);
    const m = r.moves.find((x) => ohne(x.san) === ohne(k.san!));
    return summe ? (m ? (m.white + m.draws + m.black) / summe : 0) : null;
  }
  /** Gegner am Zug: welcher Anteil seiner Datenbank-Züge steht im Repertoire */
  function abgedeckt(k: BaumKnoten): number | null {
    if (k.pos.turn === farbe || !k.kids.length) return null;
    const r = db.get(k.key);
    if (!r) return null;
    const summe = r.moves.reduce((a, m) => a + m.white + m.draws + m.black, 0);
    if (!summe) return null;
    const drin = new Set(k.kids.map((c) => ohne(c.san ?? '')));
    return r.moves.filter((m) => drin.has(ohne(m.san))).reduce((a, m) => a + m.white + m.draws + m.black, 0) / summe;
  }
  const pz = (v: number) => (v >= 0.995 ? '100' : v < 0.01 && v > 0 ? '<1' : String(Math.round(v * 100))) + ' %';
</script>

{#snippet knoten(k: BaumKnoten)}
  {@const kinder = k.kids}
  {@const auf = istOffen(k)}
  {@const eigenZug = k.parent?.pos.turn === farbe}
  {@const neben = eigenZug && k.parent!.kids.length > 1 && k.parent!.kids[0] !== k}
  {@const haupt = eigenZug && k.parent!.kids.length > 1 && k.parent!.kids[0] === k}
  {@const a = anteil(k)}
  {@const ab = abgedeckt(k)}
  {@const n = eigene.get(k.epd) ?? 0}
  {#if auf && kinder.length}{dbHolen(k), ''}{/if}
  <li>
    <div class="z" class:akt={k.key === aktiv}>
      {#if kinder.length}
        <button class="pfeil" aria-label={auf ? t('rb.zu') : t('rb.auf')} onclick={() => umschalten(k)}>{auf ? '▾' : '▸'}</button>
      {:else}
        <span class="pfeil"></span>
      {/if}
      <button class="zug" class:eigen={eigenZug} class:neben onclick={() => onwahl(k)} title={neben ? t('rb.nebenT') : haupt ? t('rb.hauptT') : ''}>
        {#if haupt}<span class="stern">★</span>{/if}{k.san ? zeigeSan(k.san) : t('rb.start')}
      </button>
      {#if neben}<span class="marke">{t('rb.neben')}</span>{/if}
      <span class="zahlen">
        {#if a !== null && !eigenZug}<span title={t('rb.anteilT')}>{pz(a)}</span>{/if}
        {#if ab !== null}<span class="abd" class:voll={ab >= 0.8} title={t('rb.abdT')}>{t('rb.abd', { p: pz(ab) })}</span>{/if}
        {#if n}<span title={t('rb.eigeneT')}>{n}×</span>{/if}
        {#if !auf && unter.get(k.key)}<span class="klein" title={t('rb.unterT')}>{unter.get(k.key)}</span>{/if}
      </span>
    </div>
    {#if auf && kinder.length}
      <ul>
        {#each kinder as c (c.key)}{@render knoten(c)}{/each}
      </ul>
    {/if}
  </li>
{/snippet}

{#snippet gabel(g: BaumKnoten, ab: BaumKnoten | null)}
  {@const weg = linienText(ab, g)}
  <li class="gabel">
    <button class="weg" class:akt={g.key === aktiv} onclick={() => onwahl(g)} title={t('rb.gabelT')}>{weg || t('rb.start')}</button>
    <ul>
      {#each g.kids as c, i (c.key)}
        {@const tiefer = gabelnUnter(c)}
        {@const auf = !zu.has(c.key)}
        {@const n = eigene.get(c.epd) ?? 0}
        <li>
          <div class="z" class:akt={c.key === aktiv}>
            {#if tiefer.length}
              <button class="pfeil" aria-label={auf ? t('rb.zu') : t('rb.auf')} onclick={() => umschalten(c)}>{auf ? '▾' : '▸'}</button>
            {:else}
              <span class="pfeil"></span>
            {/if}
            {#if c.san}
              {@const u = uciVon(g, c.san)}
              <input type="checkbox" class="an" checked={!VA.istAus(g.epd, u)} onchange={(e) => VA.setzen(g.epd, u, e.currentTarget.checked)} title={t('rb.anT')} aria-label={t('rb.anT')} />
            {/if}
            <span class="nr">{zugNr(g)}</span>
            <button class="zug eigen" class:neben={i > 0} class:aus={c.san && VA.istAus(g.epd, uciVon(g, c.san))} onclick={() => onwahl(c)} title={i > 0 ? t('rb.nebenT') : t('rb.hauptT')}>
              {#if i === 0}<span class="stern">★</span>{/if}{zeigeSan(c.san ?? '')}
            </button>
            <span class="zahlen">
              {#if n}<span title={t('rb.eigeneT')}>{n}×</span>{/if}
              {#if gabelZahl.get(c.key)}<span class="klein" title={t('rb.gabelnT')}>{t('rb.gabeln', { n: gabelZahl.get(c.key)! })}</span>{/if}
            </span>
          </div>
          {#if auf && tiefer.length}
            <ul>
              {#each tiefer as h (h.key)}{@render gabel(h, c)}{/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  </li>
{/snippet}

<div class="baum">
  <div class="modus">
    <button type="button" class:an={modus === 'gabel'} onclick={() => modusSetzen('gabel')} title={t('rb.gabelModusT')}>{t('rb.gabelModus')}</button>
    <button type="button" class:an={modus === 'alle'} onclick={() => modusSetzen('alle')}>{t('rb.alleModus')}</button>
  </div>
  {#if modus === 'gabel'}
    {@const oben = roots.flatMap((r) => (istGabel(r) ? [r] : gabelnUnter(r)))}
    <p class="hinweis">{t('rb.gabelHinweis')}</p>
    {#if oben.length}
      <ul class="wurzel">
        {#each oben as g (g.key)}{@render gabel(g, null)}{/each}
      </ul>
    {:else}
      <p class="hinweis">{t('rb.keineGabel')}</p>
    {/if}
  {:else}
    <p class="hinweis">{t('rb.hinweis')}</p>
    <ul class="wurzel">
      {#each roots as r (r.key)}{@render knoten(r)}{/each}
    </ul>
  {/if}
</div>

<style>
  .baum {
    font-size: 13px;
  }
  .hinweis {
    margin: 0 0 6px;
    font-size: 12px;
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0 0 0 14px;
    border-left: 1px solid color-mix(in srgb, var(--line) 70%, transparent);
  }
  ul.wurzel {
    padding-left: 0;
    border-left: none;
  }
  .z {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 1px 0;
    border-radius: 4px;
  }
  .z.akt {
    background: var(--accent-soft);
  }
  .pfeil {
    width: 16px;
    flex: none;
    border: none;
    background: none;
    padding: 0;
    cursor: pointer;
    color: var(--muted);
    font-size: 11px;
  }
  .zug {
    border: none;
    background: none;
    padding: 1px 4px;
    font: inherit;
    cursor: pointer;
    color: inherit;
    border-radius: 4px;
  }
  .zug:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  .zug.eigen {
    font-weight: 600;
  }
  .zug.neben {
    font-weight: 400;
    color: var(--muted);
  }
  .stern {
    color: #e0a100;
    margin-right: 2px;
  }
  .marke {
    font-size: 11px;
    color: var(--muted);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 0 5px;
  }
  .zahlen {
    margin-left: auto;
    display: flex;
    gap: 10px;
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .abd {
    color: #ef6c00;
  }
  .abd.voll {
    color: #2e7d32;
  }
  .klein {
    opacity: 0.8;
  }
  .modus {
    display: flex;
    gap: 4px;
    margin-bottom: 6px;
  }
  .modus button {
    font-size: 12px;
    padding: 2px 10px;
  }
  .modus button.an {
    background: var(--accent);
    color: var(--accent-text);
    border-color: var(--accent);
  }
  .gabel {
    margin-top: 4px;
  }
  .weg {
    border: none;
    background: none;
    padding: 1px 4px;
    font: inherit;
    font-size: 12px;
    color: var(--muted);
    cursor: pointer;
    text-align: left;
    border-radius: 4px;
  }
  .weg:hover {
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  .weg.akt {
    background: var(--accent-soft);
  }
  .an {
    margin: 0 2px 0 0;
  }
  .zug.aus {
    text-decoration: line-through;
    opacity: 0.55;
  }
  .nr {
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>

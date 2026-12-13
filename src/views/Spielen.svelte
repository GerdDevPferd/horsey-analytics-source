<script lang="ts">
  // Trainer › Spielen: gegen den Regel-Gegner (Level 1–6 nach Leons Schachblatt), Maia oder Stockfish in Stufen.
  // Beim Regel-Gegner steht nach jedem Zug, welche Regel gegriffen hat; die Zeile leuchtet im Regelblatt auf.
  // „Was würde das Blatt ziehen?“ zeigt den Regelzug für dich, der Regel-Check bewertet deinen Zug.
  import { onDestroy, tick } from 'svelte';
  import { Chess, normalizeMove } from 'chessops/chess';
  import { parseFen, makeFen, INITIAL_FEN } from 'chessops/fen';
  import { makeSanAndPlay } from 'chessops/san';
  import { parseUci, makeUci, opposite } from 'chessops/util';
  import type { NormalMove, Role, Color } from 'chessops/types';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import Icon from '../lib/Icon.svelte';
  import Help from '../lib/Help.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { openInAnalysis } from '../lib/analysis';
  import { Engine } from '../lib/engine';
  import * as RG from '../lib/regelGegner';
  import * as BOT from '../lib/lichessBot.svelte';
  import { ask } from '../lib/dialog.svelte';
  import LichessLogo from '../lib/LichessLogo.svelte';
  import { SPIELEN_HILFE } from '../lib/regelErklaerung';

  type Art = 'regeln' | 'maia' | 'stockfish';
  const MAIA_ELO = [1100, 1300, 1500, 1700, 1900];
  // Stockfish-Stufen ähnlich Lichess: Skill Level, Tiefe, Zeit
  const SF = [
    { skill: 0, depth: 1, ms: 50 },
    { skill: 2, depth: 2, ms: 100 },
    { skill: 4, depth: 4, ms: 150 },
    { skill: 7, depth: 5, ms: 200 },
    { skill: 10, depth: 6, ms: 300 },
    { skill: 13, depth: 8, ms: 400 },
    { skill: 16, depth: 13, ms: 500 },
    { skill: 20, depth: 22, ms: 1000 },
  ];

  const LS = (k: string, v?: string) => {
    try {
      if (v === undefined) return localStorage.getItem('sp-' + k);
      localStorage.setItem('sp-' + k, v);
    } catch {}
    return null;
  };
  let art = $state<Art>((LS('art') as Art) ?? 'regeln');
  let level = $state<RG.Level>((Number(LS('level')) || 1) as RG.Level);
  let maiaElo = $state(Number(LS('maia')) || 1500);
  let sfStufe = $state(Number(LS('sf')) || 3);
  let farbeWahl = $state<'white' | 'black' | 'zufall'>((LS('farbe') as 'white') ?? 'white');
  let zufall = $state(LS('zufall') !== '0');
  let check = $state(LS('check') !== '0');
  let fenEingabe = $state('');

  interface Zug { uci: string; san: string; wer: 'ich' | 'gegner'; regel?: RG.Entscheidung; pruef?: RG.Pruefung }
  let startFen = $state(INITIAL_FEN);
  let ich = $state<Color>('white');
  let zuege = $state.raw<Zug[]>([]);
  let denkt = $state(false);
  let ergebnis = $state('');
  let meldung = $state('');
  let hinweis = $state.raw<RG.Entscheidung | null>(null);
  let gegnerName = $state('');
  let laeuft = $state(false);

  const posAus = (fen: string, ucis: string[]) => {
    const p = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    for (const u of ucis) p.play(parseUci(u)!);
    return p;
  };
  const pos = $derived(posAus(startFen, zuege.map((z) => z.uci)));
  const dranIch = $derived(pos.turn === ich);
  const letzter = $derived(zuege.length ? zuege[zuege.length - 1] : null);
  const lastMove = $derived.by((): [string, string] | undefined => {
    if (!letzter) return undefined;
    return [letzter.uci.slice(0, 2), letzter.uci.slice(2, 4)];
  });
  const letzteRegel = $derived([...zuege].reverse().find((z) => z.regel)?.regel ?? null);
  const leuchtet = $derived(hinweis ? RG.blattZeile(hinweis) : letzteRegel && art === 'regeln' ? RG.blattZeile(letzteRegel) : '');

  const shapes = $derived.by((): DrawShape[] => {
    if (!hinweis) return [];
    const u = hinweis.uci;
    return [{ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush: 'blue' }];
  });

  // ---------- Texte ----------
  const fig = (r: string | number) => (r ? t(('rg.fig.' + r) as never) : '');
  function erklaere(e: RG.Entscheidung): string {
    const p: Record<string, string | number> = { ...e.p };
    for (const k of ['figur', 'opfer', 'bedroht']) if (p[k]) p[k] = fig(p[k]);
    if (p.typ) p.typ = t(('rg.t.' + p.typ) as never);
    if (p.prinzip) p.prinzip = t(('rg.p.' + p.prinzip) as never);
    let s = t(('rg.r.' + e.regel) as never, p);
    if (e.regel === 'schlagen' && e.p.tausch) s += ' ' + t('rg.tausch');
    if (e.gleich > 1) s += ' ' + t(e.zufall ? 'rg.gleichZufall' : 'rg.gleich', { n: e.gleich });
    return gross(s);
  }
  const gross = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const regelName = (e: RG.Entscheidung) => t(('rg.n.' + e.regel) as never);
  function pruefText(z: Zug): { kl: string; txt: string } | null {
    const p = z.pruef;
    if (!p) return null;
    if (p.matt) return { kl: 'schlecht', txt: t('rg.ck.matt') };
    if (p.verlust > 0) return { kl: 'schlecht', txt: t('rg.ck.verlust', { n: p.verlust, feld: p.feld ?? '' }) };
    if (p.passt) return { kl: 'gut', txt: t('rg.ck.passt', { regel: p.blatt ? regelName(p.blatt) : '' }) };
    if (p.blatt) {
      const san = sanVon(posVor(z), p.blatt.uci);
      return { kl: 'neutral', txt: t('rg.ck.anders', { zug: zeigeSan(san), regel: erklaere(p.blatt) }) };
    }
    return null;
  }
  const posVor = (z: Zug) => posAus(startFen, zuege.slice(0, zuege.indexOf(z)).map((x) => x.uci));
  const sanVon = (p: Chess, u: string) => makeSanAndPlay(p.clone(), parseUci(u)!);

  const zugZeilen = $derived.by(() => {
    const out: { nr: string; z: Zug[] }[] = [];
    const p0 = posAus(startFen, []);
    let nr = p0.fullmoves;
    let i = 0;
    if (p0.turn === 'black' && zuege.length) {
      out.push({ nr: nr + '…', z: [zuege[0]] });
      i = 1;
      nr++;
    }
    for (; i < zuege.length; i += 2) {
      out.push({ nr: nr + '.', z: zuege.slice(i, i + 2) });
      nr++;
    }
    return out;
  });

  // ---------- Gegner ----------
  let engine: Engine | null = null;
  onDestroy(() => engine?.destroy());
  let lauf = 0;

  async function gegnerZug() {
    if (ergebnis || dranIch || denkt) return;
    const meinLauf = lauf;
    denkt = true;
    meldung = '';
    try {
      const p = pos.clone();
      let uci = '';
      let regel: RG.Entscheidung | undefined;
      if (art === 'regeln') {
        await new Promise((r) => setTimeout(r, 250));
        const e = RG.waehle(p, level, { zufall });
        if (e) { uci = e.uci; regel = e; }
      } else if (art === 'maia') {
        const M = await import('../lib/maia');
        const r = await M.vorhersage(p, maiaElo, maiaElo);
        let w = r.zuege[0];
        if (zufall) {
          let x = Math.random();
          for (const z of r.zuege) { x -= z.p; if (x <= 0) { w = z; break; } }
        }
        uci = w?.uci ?? '';
      } else {
        engine ??= new Engine();
        await engine.whenReady();
        const s = SF[sfStufe - 1];
        engine.setOption('Skill Level', s.skill);
        const r = await engine.evalOnce(makeFen(p.toSetup()), s.ms, undefined, 1, s.depth, true);
        uci = r.best ?? '';
      }
      if (meinLauf !== lauf || !uci) return;
      const san = sanVon(pos, uci);
      zuege = [...zuege, { uci, san, wer: 'gegner', regel }];
      endeTesten();
    } catch (ex) {
      meldung = String(ex);
    } finally {
      if (meinLauf === lauf) denkt = false;
    }
  }

  function endeTesten() {
    const p = pos;
    if (p.isCheckmate()) ergebnis = p.turn === ich ? t('rg.e.verloren') : t('rg.e.gewonnen');
    else if (p.isStalemate()) ergebnis = t('rg.e.patt');
    else if (p.isInsufficientMaterial()) ergebnis = t('rg.e.material');
    else if (p.halfmoves >= 100) ergebnis = t('rg.e.fuenfzig');
    else {
      const key = (q: Chess) => makeFen(q.toSetup()).split(' ').slice(0, 4).join(' ');
      const jetzt = key(p);
      let n = 0;
      const q = posAus(startFen, []);
      if (key(q) === jetzt) n++;
      for (const z of zuege) { q.play(parseUci(z.uci)!); if (key(q) === jetzt) n++; }
      if (n >= 3) ergebnis = t('rg.e.wiederholung');
    }
  }

  async function ziehen(orig: string, dest: string, promotion?: Role) {
    if (!dranIch || denkt || ergebnis) return;
    const m = parseUci(orig + dest) as NormalMove;
    if (promotion) m.promotion = promotion;
    const nm = normalizeMove(pos, m);
    if (!pos.isLegal(nm)) return;
    const uci = makeUci(nm);
    const pruef = check ? RG.pruefe(pos, uci, level) : undefined;
    hinweis = null;
    zuege = [...zuege, { uci, san: sanVon(pos, uci), wer: 'ich', pruef }];
    endeTesten();
    await tick();
    gegnerZug();
  }

  function neu() {
    lauf++;
    denkt = false;
    let fen = INITIAL_FEN;
    if (fenEingabe.trim()) {
      const s = parseFen(fenEingabe.trim());
      const c = s.isOk ? Chess.fromSetup(s.unwrap()) : null;
      if (!c || !c.isOk) { meldung = t('rg.fenFalsch'); return; }
      fen = makeFen(c.unwrap().toSetup());
    }
    startFen = fen;
    ich = farbeWahl === 'zufall' ? (Math.random() < 0.5 ? 'white' : 'black') : farbeWahl;
    zuege = [];
    ergebnis = '';
    meldung = '';
    hinweis = null;
    gegnerName = gegnerText();
    laeuft = true;
    tick().then(gegnerZug);
  }
  function gegnerText() {
    if (art === 'regeln') return t('rg.gegnerRegeln', { l: level, name: t(('rg.l' + level) as never) });
    if (art === 'maia') return 'Maia ' + maiaElo;
    return t('rg.gegnerSf', { n: sfStufe });
  }
  function zurueck() {
    lauf++;
    denkt = false;
    ergebnis = '';
    hinweis = null;
    let z = [...zuege];
    while (z.length && z[z.length - 1].wer === 'gegner') z.pop();
    if (z.length) z.pop();
    zuege = z;
    if (!dranIch) tick().then(gegnerZug);
  }
  function aufgeben() {
    lauf++;
    denkt = false;
    ergebnis = t('rg.e.aufgegeben');
  }
  function blattHinweis() {
    if (!dranIch || ergebnis) return;
    hinweis = hinweis ? null : RG.waehle(pos, level, { zufall: false });
  }
  function zurAnalyse() {
    openInAnalysis(startFen, zuege.map((z) => z.uci), zuege.length, gegnerName, ich === 'black');
  }
  const speichern = () => {
    LS('art', art); LS('level', String(level)); LS('maia', String(maiaElo)); LS('sf', String(sfStufe));
    LS('farbe', farbeWahl); LS('zufall', zufall ? '1' : '0'); LS('check', check ? '1' : '0');
  };
  $effect(() => { void [art, level, maiaElo, sfStufe, farbeWahl, zufall, check]; speichern(); });

  const statusText = $derived.by(() => {
    if (!laeuft) return { kl: '', txt: t('rg.waehle') };
    if (ergebnis) return { kl: 'ende', txt: ergebnis };
    if (denkt) return { kl: '', txt: t('rg.denkt', { name: gegnerName }) };
    return { kl: '', txt: dranIch ? t('rg.duAmZug') : '' };
  });
  const blattZeilen = $derived(RG.BLATT.filter((b) => b.level <= (art === 'regeln' ? level : level)));
  // ---------- Lichess-Bot ----------
  let botToken = $state(LS('bot-token') ?? '');
  let botNur = $state(LS('bot-nur') ?? '');
  let botChat = $state(LS('bot-chat') === '1');
  let botKonto = $state<{ name: string; bot: boolean } | null>(null);
  let botFehler = $state('');
  let fordName = $state('');
  let fordMin = $state(3);
  let fordInk = $state(2);
  let fordWert = $state(true);
  $effect(() => { LS('bot-token', botToken.trim()); LS('bot-nur', botNur); LS('bot-chat', botChat ? '1' : '0'); });
  async function botPruefen() {
    botFehler = '';
    botKonto = null;
    try { botKonto = await BOT.konto(botToken.trim()); } catch (ex) { botFehler = t('rg.bot.tokenFehler', { f: String(ex) }); }
  }
  async function botUpgrade() {
    if (!botKonto) return;
    if (!(await ask(t('rg.bot.upgradeFrage', { name: botKonto.name }), t('rg.bot.upgrade'), undefined, undefined, true))) return;
    try { await BOT.zumBot(botToken.trim()); await botPruefen(); } catch (ex) { botFehler = String(ex); }
  }
  function botStart() {
    BOT.starten({ token: botToken.trim(), level, chat: botChat, nurVon: botNur, erklaere: (e) => erklaere(e), hallo: t('rg.bot.hallo', { l: level, name: t(('rg.l' + level) as never) }) });
  }
  async function botFordern() {
    try { await BOT.herausfordern(fordName.trim(), fordMin, fordInk, fordWert); } catch (ex) { botFehler = String(ex); }
  }
  let erklOffen = $state(false);
  let zuegeEl = $state<HTMLDivElement | null>(null);
  $effect(() => { void zuege.length; if (zuegeEl) zuegeEl.scrollTop = zuegeEl.scrollHeight; });
</script>

<div class="ed">
  <div class="ed-l">
    <div class="kasten">
      <div class="zeile">
        <span class="lbl">{t('rg.gegner')}</span>
        <select bind:value={art}>
          <option value="regeln">{t('rg.artRegeln')}</option>
          <option value="maia">Maia</option>
          <option value="stockfish">Stockfish</option>
        </select>
      </div>
      <div class="zeile">
        <span class="lbl">{art === 'regeln' ? t('rg.level') : t('rg.levelCheck')}</span>
        <select bind:value={level}>
          {#each RG.LEVELS as l}<option value={l}>{l} · {t(('rg.l' + l) as never)} (≈{RG.ELO[l]})</option>{/each}
        </select>
      </div>
      {#if art === 'maia'}
        <div class="zeile">
          <span class="lbl">{t('rg.staerke')}</span>
          <select bind:value={maiaElo}>{#each MAIA_ELO as e}<option value={e}>{e}</option>{/each}</select>
        </div>
      {:else if art === 'stockfish'}
        <div class="zeile">
          <span class="lbl">{t('rg.stufe')}</span>
          <select bind:value={sfStufe}>{#each SF as _, i}<option value={i + 1}>{i + 1}</option>{/each}</select>
        </div>
      {/if}
      <div class="zeile">
        <span class="lbl">{t('rg.farbe')}</span>
        <select bind:value={farbeWahl}>
          <option value="white">{t('ed.white')}</option>
          <option value="black">{t('ed.black')}</option>
          <option value="zufall">{t('rg.zufallFarbe')}</option>
        </select>
      </div>
      <div class="zeile"><input class="fen" placeholder={t('rg.fenPh')} bind:value={fenEingabe} /></div>
      <label class="haken"><input type="checkbox" bind:checked={zufall} /> {t('rg.zufall')}</label>
      <label class="haken"><input type="checkbox" bind:checked={check} /> {t('rg.check')}</label>
      <div class="zeile"><button class="primary" onclick={neu}>{t('rg.neu')}</button><span class="rechts"><Help text={t('rg.hilfe')} /></span></div>
    </div>
    <details class="kasten bot">
      <summary><LichessLogo /> {t('rg.bot.titel')}{#if BOT.botStatus.laeuft} · <b class="online">online</b>{/if}</summary>
      <p class="klein">{t('rg.bot.erkl')}</p>
      <div class="zeile"><input type="password" class="fen" placeholder={t('rg.bot.tokenPh')} bind:value={botToken} autocomplete="off" /></div>
      <div class="zeile">
        <button onclick={botPruefen} disabled={!botToken.trim()}>{t('rg.bot.pruefen')}</button>
        <a class="klein" href="https://lichess.org/account/oauth/token/create?scopes[]=bot:play&description=Horsey+Analytics+Bot" target="_blank" rel="noopener">{t('rg.bot.tokenLink')}</a>
      </div>
      {#if botKonto}
        <div class="klein">{botKonto.name}: {botKonto.bot ? t('rg.bot.istBot') : t('rg.bot.keinBot')}</div>
        {#if !botKonto.bot}<div class="zeile"><button onclick={botUpgrade}>{t('rg.bot.upgrade')}</button></div>{/if}
      {/if}
      {#if botFehler}<div class="meldung">{botFehler}</div>{/if}
      <div class="zeile"><input class="fen" placeholder={t('rg.bot.nurPh')} bind:value={botNur} /></div>
      <label class="haken"><input type="checkbox" bind:checked={botChat} /> {t('rg.bot.chat')}</label>
      <div class="zeile">
        {#if BOT.botStatus.laeuft}
          <button onclick={BOT.stoppen}>{t('rg.bot.stop')}</button>
        {:else}
          <button class="primary" disabled={!botKonto?.bot} onclick={botStart}>{t('rg.bot.start', { l: level })}</button>
        {/if}
      </div>
      {#if BOT.botStatus.laeuft}
        <div class="zeile"><input class="fen" placeholder={t('rg.bot.fordPh')} bind:value={fordName} /></div>
        <div class="zeile ford">
          <input type="number" min="1" max="60" bind:value={fordMin} title={t('rg.bot.min')} />+<input type="number" min="0" max="30" bind:value={fordInk} title={t('rg.bot.ink')} />
          <label class="haken"><input type="checkbox" bind:checked={fordWert} /> {t('rg.bot.gewertet')}</label>
          <button disabled={!fordName.trim()} onclick={botFordern}>{t('rg.bot.fordern')}</button>
        </div>
      {/if}
      {#each Object.entries(BOT.botStatus.partien) as [id, p] (id)}
        <div class="klein"><a href={'https://lichess.org/' + id} target="_blank" rel="noopener">{id}</a> · {p.gegner} · {p.zuege} {t('rg.bot.zuege')}{p.ende ? ' · ' + p.ende : ''}</div>
      {/each}
      {#if BOT.botStatus.log.length}<div class="bot-log">{#each BOT.botStatus.log as l}<div>{l}</div>{/each}</div>{/if}
    </details>
    <div class="kasten blatt">
      <div class="b-titel">{t('rg.blatt')} <button class="link" onclick={() => (erklOffen = true)}>{t('rg.alle')}</button></div>
      {#each blattZeilen as b (b.id)}
        <div class="b-zeile lv{b.level}" class:an={leuchtet === b.id}><span class="b-lv">{b.level}</span>{t(('rg.b.' + b.id) as never)}</div>
      {/each}
    </div>
  </div>
  <div class="ed-m">
    <div class="brett">
      <Board {pos} orientation={ich} {lastMove} {shapes} interactive={laeuft && dranIch && !denkt && !ergebnis} onmove={ziehen} />
    </div>
    {#if meldung}<div class="meldung">{meldung}</div>{/if}
  </div>
  <div class="ed-r">
    <div class="kasten">
      <div class="sp-status {statusText.kl}">{statusText.txt}</div>
      {#if laeuft}<div class="klein">{t('rg.gegen', { name: gegnerName })}</div>{/if}
      {#if hinweis}
        <div class="hinweis"><b>{t('rg.blattZug')}: {zeigeSan(sanVon(pos, hinweis.uci))}</b><br />{erklaere(hinweis)}</div>
      {:else if letzter}
        {@const pt = pruefText(letzter.wer === 'ich' ? letzter : (zuege[zuege.length - 2] ?? letzter))}
        {#if letzter.regel}
          <div class="regel"><b>{zeigeSan(letzter.san)}</b> · {regelName(letzter.regel)}<br />{erklaere(letzter.regel)}</div>
        {/if}
        {#if pt}<div class="pruef {pt.kl}">{t('rg.deinZug')}: {pt.txt}</div>{/if}
      {/if}
    </div>
    <div class="kasten sp-knoepfe">
      <button class="ikon" title={t('rg.zurueck')} aria-label={t('rg.zurueck')} disabled={!laeuft || !zuege.some((z) => z.wer === 'ich')} onclick={zurueck}><Icon name="undo" /></button>
      <button title={t('rg.hinweisT')} disabled={!laeuft || !dranIch || denkt || !!ergebnis} onclick={blattHinweis}>{t('rg.hinweis')}</button>
      <button disabled={!laeuft || !!ergebnis} onclick={aufgeben}>{t('rg.aufgeben')}</button>
      <button class="ikon" title={t('rg.analyse')} aria-label={t('rg.analyse')} disabled={!zuege.length} onclick={zurAnalyse}><Icon name="brett" /></button>
    </div>
    <div class="kasten sp-zuege" bind:this={zuegeEl}>
      {#each zugZeilen as zl}
        <div class="zz">
          <span class="nr">{zl.nr}</span>
          {#each zl.z as z}
            {@const pt = pruefText(z)}
            <span class="z" class:ich={z.wer === 'ich'} title={z.regel ? erklaere(z.regel) : (pt?.txt ?? '')}>
              <span class="san">{zeigeSan(z.san)}{#if pt && pt.kl !== 'neutral'}<span class="ck {pt.kl}">{pt.kl === 'schlecht' ? '?' : '✓'}</span>{/if}</span>
              {#if z.regel}<span class="r-tag lv{z.regel.level}">{regelName(z.regel)}</span>{/if}
            </span>
          {/each}
        </div>
      {/each}
    </div>
  </div>
</div>

{#if erklOffen}
  <div class="erkl-hg" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) erklOffen = false; }} onkeydown={(e) => { if (e.key === 'Escape') erklOffen = false; }}>
    <div class="erkl" role="dialog" aria-modal="true" aria-label={t('rg.alle')}>
      <div class="erkl-kopf"><b>{SPIELEN_HILFE[i18n.lang === 'en' ? 'en' : 'de'].t}</b><button onclick={() => (erklOffen = false)}>{t('rg.schliessen')}</button></div>
      <div class="erkl-text">{@html SPIELEN_HILFE[i18n.lang === 'en' ? 'en' : 'de'].h}</div>
    </div>
  </div>
{/if}
<svelte:window onkeydown={(e) => { if (erklOffen && e.key === 'Escape') erklOffen = false; }} />

<style>
  .klein { font-size: 12.5px; color: var(--muted); }
  .ed { --fit: min(var(--brett-fit), calc(var(--vh) - 130px)); display: flex; gap: 10px 26px; align-items: flex-start; }
  .kasten { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 10px 12px; }
  .ed-l { width: 300px; flex: none; max-height: calc(var(--vh) - 150px); overflow: auto; display: flex; flex-direction: column; gap: 8px; }
  .ed-m { flex: none; display: flex; flex-direction: column; gap: 6px; }
  .brett { width: var(--fit); min-width: 280px; }
  .meldung { font-size: 13px; color: #c62828; }
  .ed-r { flex: 1; min-width: 260px; display: flex; flex-direction: column; gap: 8px; max-height: calc(var(--vh) - 150px); }
  .zeile { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; font-size: 13px; }
  .zeile .lbl { width: 78px; color: var(--muted); flex: none; }
  .zeile select { flex: 1; font: inherit; font-size: 13px; min-width: 0; }
  .zeile .rechts { margin-left: auto; }
  .fen { width: 100%; font-size: 12px; }
  .haken { display: flex; gap: 6px; align-items: center; font-size: 13px; margin-bottom: 4px; }
  .bot summary { cursor: pointer; font-weight: 600; font-size: 13px; display: flex; gap: 6px; align-items: center; }
  .bot summary :global(svg) { width: 16px; height: 16px; }
  .bot p { margin: 8px 0; }
  .online { color: #2e7d32; }
  .ford input[type='number'] { width: 48px; }
  .ford .haken { margin: 0; }
  .bot-log { max-height: 120px; overflow: auto; font-size: 11.5px; color: var(--muted); margin-top: 6px; font-family: Consolas, monospace; }
  .b-titel .link { background: none; border: none; padding: 0; color: #2f6fd6; cursor: pointer; font-size: 12.5px; font-weight: 400; margin-left: 6px; text-decoration: underline; }
  .erkl-hg { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); z-index: 50; display: flex; align-items: center; justify-content: center; }
  .erkl { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; width: min(860px, 94vw); max-height: 88vh; display: flex; flex-direction: column; }
  .erkl-kopf { display: flex; justify-content: space-between; align-items: center; padding: 10px 16px; border-bottom: 1px solid var(--line); }
  .erkl-text { overflow: auto; padding: 4px 18px 14px; font-size: 14px; line-height: 1.5; }
  .erkl-text :global(h3) { font-size: 15px; margin: 14px 0 4px; }
  .erkl-text :global(li) { margin-bottom: 4px; }
  .b-titel { font-weight: 600; margin-bottom: 6px; font-size: 13px; }
  .b-zeile { font-size: 12.5px; line-height: 1.35; padding: 3px 6px; border-radius: 5px; border-left: 4px solid transparent; margin-bottom: 2px; }
  .b-lv { display: inline-block; min-width: 14px; font-weight: 700; color: var(--muted); }
  .b-zeile.an { background: rgba(47, 111, 214, 0.22); font-weight: 600; }
  .lv1 { border-left-color: #9e9e9e; }
  .lv2 { border-left-color: #616161; }
  .lv3 { border-left-color: #00acc1; }
  .lv4 { border-left-color: #43a047; }
  .lv5 { border-left-color: #fbc02d; }
  .lv6 { border-left-color: #d81b60; }
  .sp-status { font-size: 16px; font-weight: 600; min-height: 22px; }
  .sp-status.ende { color: #2e7d32; }
  .regel, .hinweis, .pruef { margin-top: 8px; font-size: 13px; line-height: 1.4; }
  .hinweis { color: #2f6fd6; }
  .pruef.gut { color: #2e7d32; }
  .pruef.schlecht { color: #c62828; }
  .sp-knoepfe { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .sp-zuege { flex: 1 1 0; min-height: 220px; overflow: auto; font-size: 14px; line-height: 1.75; font-variant-numeric: tabular-nums; }
  .zz { display: grid; grid-template-columns: 34px 1fr 1fr; gap: 6px; padding: 2px 0; border-bottom: 1px solid rgba(128, 128, 128, 0.15); }
  .sp-zuege .nr { color: #888; }
  .sp-zuege .z { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
  .sp-zuege .z.ich { font-weight: 600; }
  .r-tag { font-size: 11px; font-weight: 400; color: var(--muted); border-left: 3px solid; padding-left: 4px; margin-top: 1px; }
  .ck { margin-left: 3px; }
  .ck.gut { color: #2e7d32; }
  .ck.schlecht { color: #c62828; font-weight: 700; }
  .ikon :global(svg) { width: 16px; height: 16px; display: block; }
  @media (max-width: 900px) { .ed { flex-direction: column; } .ed-l { width: auto; } .brett { width: min(var(--brett), 92vw); } }
</style>

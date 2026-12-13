<script lang="ts">
  import * as TB from '../lib/tasten.svelte';
  import Icon from '../lib/Icon.svelte';
  // Repertoire › Merger wie seite_merger + MERGER_JS im alten Programm: links die Unterschiede, in der Mitte das Brett,
  // rechts die Entscheidung. Tasten ↑/↓, M/T/B bzw. 1–3, N, F.
  import { parseFen } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import type { DrawShape } from '@lichess-org/chessground/draw';
  import type { Key } from '@lichess-org/chessground/types';
  import Board from '../lib/Board.svelte';
  import { t, i18n, zeigeSan } from '../lib/i18n.svelte';
  import { folder, chooseFolder, regrant, readFile } from '../lib/files.svelte';
  import { loadAll, type LoadedRep } from '../lib/repertoires';
  import { run, recheck } from '../lib/gamesRun.svelte';
  import { ask } from '../lib/dialog.svelte';
  import { MG_FARBEN } from '../lib/arrows';
  import * as M from '../lib/merge';
  import * as T from '../lib/pgntree';

  type KDec = { neu: string[]; alt: string[] };
  let reps = $state.raw<LoadedRep[]>([]);
  let input = $state<M.MergeInput | null>(null);
  let ziel = $state('');
  let eintraege = $state.raw<M.Entry[]>([]);
  let fehler = $state('');
  let ent = $state<Record<string, M.Decision>>({});
  let akt = $state(0);
  let dreh = $state(false);
  let nurOffen = $state(false);
  let meldung = $state('');
  let meldungOk = $state(false);
  let busy = $state(false);
  let dateiEl = $state<HTMLInputElement>();
  let listeEl = $state<HTMLDivElement>();
  let started = false;

  const en = $derived(i18n.lang === 'en');
  const zielRep = $derived(reps.find((r) => r.file.path === ziel) ?? null);
  const weiss = $derived((zielRep?.color ?? 'white') === 'white');

  $effect(() => {
    if (folder.status === 'ready' && !started) {
      started = true;
      init();
    }
  });

  async function init() {
    reps = await loadAll();
    input = await M.loadInput();
    ziel = input?.target && reps.some((r) => r.file.path === input!.target) ? input.target : (reps[0]?.file.path ?? '');
    await analyse();
  }

  async function analyse() {
    fehler = '';
    eintraege = [];
    ent = {};
    akt = 0;
    dreh = !weiss;
    if (!zielRep || !input?.pgn) return;
    const games = T.parseFile(input.pgn).filter((g) => g.moves.children.length);
    if (!games.length) {
      fehler = t('mg.leerDatei');
      return;
    }
    const { text } = await readFile(zielRep.file);
    eintraege = M.analyse(games, zielRep.color, M.altMap(T.parseFile(text))).entries;
  }

  async function zielWahl() {
    if (input) {
      input.target = ziel;
      await M.saveInput($state.snapshot(input));
    } else await M.saveInput({ name: '', pgn: '', target: ziel });
    meldung = '';
    await analyse();
  }
  async function dateiGewaehlt() {
    const f = dateiEl?.files?.[0];
    if (dateiEl) dateiEl.value = '';
    if (!f) return;
    const text = await f.text();
    if (!text.trim()) {
      meldung = t('mg.leer2');
      meldungOk = false;
      return;
    }
    input = { name: f.name.slice(0, 120), pgn: text, target: ziel };
    await M.saveInput($state.snapshot(input));
    meldung = '';
    await analyse();
  }

  // ---------------------------------------------------------------- Entscheidungen (wie MERGER_JS)
  const std = (e: M.Entry): M.Decision => (e.kind === 'konflikt' ? { alt: e.alt.map((x) => x.u), neu: [] } : true);
  const d = (e: M.Entry): M.Decision => (ent[e.key] !== undefined ? ent[e.key] : std(e));
  function status(e: M.Entry) {
    const x = d(e);
    if (e.kind !== 'konflikt') return x ? 'auf' : 'weg';
    const { alt, neu } = x as KDec;
    return neu.length && alt.length ? 'beide' : neu.length ? 'neu' : 'mein';
  }
  function genommen(schl: string, u: string): boolean {
    const e = eintraege.find((x) => x.key === schl);
    if (!e) return true;
    const x = d(e);
    const ok = e.kind === 'konflikt' ? (x as KDec).neu.includes(u) : !!x;
    return ok && aktiv(e);
  }
  function aktiv(e: M.Entry): boolean {
    return !e.eltern || genommen(e.eltern[0], e.eltern[1]);
  }
  const offen = $derived(eintraege.filter((e) => ent[e.key] === undefined).length);

  function waehle(w: number) {
    const e = eintraege[akt];
    if (!e) return;
    if (e.kind === 'konflikt') {
      const A = e.alt.map((x) => x.u);
      const N = e.neu.map((x) => x.u);
      ent[e.key] = w === 1 ? { alt: A, neu: [] } : w === 2 ? { alt: A.filter((u) => N.includes(u)), neu: N } : { alt: A, neu: N };
    } else ent[e.key] = w !== 1;
  }
  function kippe(seite: 'alt' | 'neu', u: string) {
    const e = eintraege[akt];
    if (e.kind !== 'konflikt') {
      ent[e.key] = !d(e);
      return;
    }
    const x = JSON.parse(JSON.stringify(d(e))) as KDec;
    const l = x[seite];
    const i = l.indexOf(u);
    if (i >= 0) l.splice(i, 1);
    else l.push(u);
    ent[e.key] = x;
  }
  function geh(r: number) {
    const n = eintraege.length;
    if (n) akt = (akt + r + n) % n;
  }
  function alleZusaetze(an: boolean) {
    for (const e of eintraege) if (e.kind !== 'konflikt') ent[e.key] = an;
  }
  $effect(() => {
    void akt;
    void nurOffen;
    listeEl?.querySelector('.akt')?.scrollIntoView({ block: 'nearest' });
  });

  function onKey(ev: KeyboardEvent) {
    const tg = ev.target as HTMLElement;
    if (/INPUT|TEXTAREA|SELECT/.test(tg.tagName) || document.querySelector('.dlg')) return;
    const a = TB.welche(ev, ['mgMeins', 'mgNeu', 'mgBeide', 'mgOffen', 'varRunter', 'vor', 'varHoch', 'zurueck', 'drehen']);
    const k = ev.ctrlKey || ev.altKey || ev.metaKey ? '' : ev.key;
    const w = a === 'mgMeins' ? 1 : a === 'mgNeu' ? 2 : a === 'mgBeide' ? 3 : '123'.includes(k) && k.length === 1 ? +k : 0;
    if (a === 'varRunter' || a === 'vor') {
      ev.preventDefault();
      geh(1);
    } else if (a === 'varHoch' || a === 'zurueck') {
      ev.preventDefault();
      geh(-1);
    } else if (w) {
      const e = eintraege[akt];
      if (e && (w !== 3 || e.kind === 'konflikt')) waehle(w);
    } else if (a === 'mgOffen') {
      const n = eintraege.length;
      for (let j = 1; j <= n; j++) {
        const i = (akt + j) % n;
        if (ent[eintraege[i].key] === undefined) {
          akt = i;
          break;
        }
      }
    } else if (a === 'drehen') dreh = !dreh;
  }

  async function uebernehmen() {
    if (!eintraege.length || !zielRep || !input) return;
    const daten: Record<string, M.Decision> = {};
    let loe = 0;
    for (const e of eintraege) {
      const x = aktiv(e) ? d(e) : std(e);
      daten[e.key] = $state.snapshot(x) as M.Decision;
      if (e.kind === 'konflikt' && aktiv(e)) loe += e.alt.length - (x as KDec).alt.length;
    }
    const n = Object.keys(ent).length;
    const frage = en
      ? `Apply? ${n} decision(s); ${loe ? loe + ' of your moves will be deleted (with their lines). ' : ''}A backup of every changed file is made first.`
      : `Übernehmen? ${n} Entscheidung(en); ${loe ? loe + ' deiner Züge werden gelöscht (samt ihren Linien). ' : ''}Von jeder geänderten Datei wird vorher eine Sicherung angelegt.`;
    if (!(await ask(frage, t('mg.ueb')))) return;
    busy = true;
    try {
      const r = await M.apply(zielRep.file, zielRep.color, T.parseFile(input.pgn), daten, input.name || 'Merger');
      reps = await loadAll();
      await analyse();
      const dateien = r.added || r.removed ? ` (${zielRep.name})` : '';
      meldung = en ? `${r.added} moves added, ${r.removed} deleted${dateien}.` : `${r.added} Züge ergänzt, ${r.removed} gelöscht${dateien}.`;
      meldungOk = true;
      run.checkedFor = null;
      await recheck();
    } catch (e) {
      meldung = String((e as Error).message ?? e);
      meldungOk = false;
    } finally {
      busy = false;
    }
  }

  // ---------------------------------------------------------------- Anzeige
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const e = $derived(eintraege[akt] ?? null);
  const pos = $derived(Chess.fromSetup(parseFen(e?.fen ?? START).unwrap()).unwrap());
  const farbeIdx = (i: number) => i % MG_FARBEN.length;
  const pfeil = (u: string, brush: string): DrawShape => ({ orig: u.slice(0, 2) as Key, dest: u.slice(2, 4) as Key, brush });
  const shapes = $derived.by(() => {
    if (!e) return [];
    const x = d(e);
    const s: DrawShape[] = [];
    if (e.kind === 'konflikt') for (const a of e.alt) s.push(pfeil(a.u, `mg5${(x as KDec).alt.includes(a.u) ? 1 : 0}`));
    else for (const a of e.alt) s.push(pfeil(a.u, 'mg60'));
    e.neu.forEach((n, i) => {
      const an = e.kind === 'konflikt' ? (x as KDec).neu.includes(n.u) : !!x;
      s.push(pfeil(n.u, `mg${farbeIdx(i)}${an ? 1 : 0}`));
    });
    return s;
  });
  const deZeile = (s: string) => s.split(' ').map((x) => (/^[NBRQK]/.test(x) ? zeigeSan(x) : x)).join(' ');
  const statusText = (s: string) => t(({ mein: 'mg.mein', neu: 'mg.neu', beide: 'mg.beide', auf: 'mg.auf', weg: 'mg.weg' } as const)[s as 'mein']);
  const sichtbar = $derived(eintraege.map((x, i) => [x, i] as const).filter(([x, i]) => !nurOffen || ent[x.key] === undefined || i === akt));
</script>

<svelte:window onkeydown={onKey} />

{#if folder.status === 'none'}
  <div class="panel narrow"><p>{t('ed.intro')}</p><button class="primary" onclick={chooseFolder}>{t('ed.choose')}</button></div>
{:else if folder.status === 'needs-permission'}
  <div class="panel narrow"><button class="primary" onclick={regrant}>{t('ed.regrant', { name: folder.name })}</button></div>
{:else}
  <div class="kopf">
    <label class="datei" title={t('mg.zielT')}>{t('mg.ziel')}
      <span class="fpunkt" class:schwarz={!weiss} title={weiss ? t('ed.white') : t('ed.black')}></span>
      <select bind:value={ziel} onchange={zielWahl}>
        {#each ['white', 'black'] as const as c}
          {@const rs = reps.filter((r) => r.color === c)}
          {#if rs.length}<optgroup label={t(c === 'white' ? 'ed.white' : 'ed.black')}>{#each rs as r (r.file.path)}<option value={r.file.path}>{r.name}</option>{/each}</optgroup>{/if}
        {/each}
      </select>
    </label>
    <button onclick={() => dateiEl?.click()}>{t('mg.laden')}</button>
    <input type="file" accept=".pgn,.txt" bind:this={dateiEl} onchange={dateiGewaehlt} hidden />
    <span class="mg-name" title={input?.name || ''}>{#if input?.name}{t('mg.geladen')} <b>{input.name}</b>{:else}<span class="muted">{t('mg.keineGeladen')}</span>{/if}</span>
    <span class="rechts-ab"></span>
    <span class="muted klein">{eintraege.length ? t('mg.info', { n: eintraege.length, o: offen }) : ''}</span>
    <button class="primary" disabled={busy} onclick={uebernehmen}>{t('mg.ueb')}</button>
  </div>

  <div class="ed">
    <div class="links">
      <div class="panel kasten listenkopf">
        <b>{t('mg.liste')}</b>
        <label class="klein rechts-ab"><input type="checkbox" bind:checked={nurOffen} /> {t('mg.nurOffen')}</label>
        <button class="klein" onclick={() => alleZusaetze(true)}>{t('mg.alleAn')}</button>
        <button class="klein" onclick={() => alleZusaetze(false)}>{t('mg.alleAus')}</button>
      </div>
      <div class="panel liste" bind:this={listeEl}>
        {#each sichtbar as [x, i] (x.key)}
          {@const s = status(x)}
          {@const of = ent[x.key] === undefined}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <div class="mg-z" class:akt={i === akt} class:aus={!aktiv(x)} onclick={() => (akt = i)}>
            <span class="ic">{x.kind === 'konflikt' ? '⚔' : x.kind === 'weiter' ? '→' : '+'}</span>
            <span class="tx" title={deZeile(x.weg)}>{deZeile(x.weg) || t('mg.start')} <b>{x.neu.map((n) => zeigeSan(n.s)).join(', ')}</b></span>
            <span class="st" class:neu={s === 'neu' || s === 'auf'} class:beide={s === 'beide'}>{of ? '· ' : ''}{statusText(s)}</span>
          </div>
        {/each}
      </div>
      <!-- Zugnavigation links wie in Analyse/Editor (Leon 13.12.) -->
      <section class="panel steuer">
        <div class="nav">
          <button class="ik" title={t('mg.zurT')} onclick={() => geh(-1)}><Icon name="prev" /></button>
          <button class="ik" title={t('mg.vorT')} onclick={() => geh(1)}><Icon name="next" /></button>
          <button class="ik" title={t('mg.drehT')} onclick={() => (dreh = !dreh)}><Icon name="flip" /></button>
        </div>
        <div class="pfad muted">{e ? deZeile(e.weg) || t('mg.start') : ''}</div>
        <div class="meldung" class:ok={meldungOk}>{fehler || meldung}</div>
      </section>
    </div>

    <div class="mitte">
      <Board {pos} orientation={dreh ? 'black' : 'white'} {shapes} interactive={false} keyinput={false} />
    </div>

    <div class="rechts">
      <div class="panel detail">
        {#if !e}
          <div class="mg-leer" title={input?.name ? '' : t('mg.leerT')}>{input?.name ? fehler || t('mg.keine') : t('mg.leer')}</div>
        {:else}
          {@const x = d(e)}
          <div class="mg-titel">{t(e.kind === 'konflikt' ? 'mg.k' : e.kind === 'weiter' ? 'mg.w' : 'mg.g')}</div>
          {#if !aktiv(e)}<div class="klein" style="color:#c62828">{t('mg.ausT')}</div>{/if}
          <div class="mg-chips">
            {#if e.kind === 'konflikt'}
              {#each e.alt as a}
                {@const an = (x as KDec).alt.includes(a.u)}
                <button class="mg-chip" class:an style="border-color:#2e7d32;{an ? 'background:#2e7d32' : ''}" title={t('mg.deine')} onclick={() => kippe('alt', a.u)}>{zeigeSan(a.s)}</button>
              {/each}
            {/if}
            {#each e.neu as n, i}
              {@const an = e.kind === 'konflikt' ? (x as KDec).neu.includes(n.u) : !!x}
              <button class="mg-chip" class:an style="border-color:{MG_FARBEN[farbeIdx(i)]};{an ? 'background:' + MG_FARBEN[farbeIdx(i)] : ''}" title={t('mg.neue')} onclick={() => kippe('neu', n.u)}>{zeigeSan(n.s)}</button>
            {/each}
          </div>
          <div class="mg-knoepfe">
            {#if e.kind === 'konflikt'}
              <button title="M / 1" onclick={() => waehle(1)}>{t('mg.mein')}<kbd>M</kbd></button>
              <button title="T / 2" onclick={() => waehle(2)}>{t('mg.neu')}<kbd>T</kbd></button>
              <button title="B / 3" onclick={() => waehle(3)}>{t('mg.beide')}<kbd>B</kbd></button>
            {:else}
              <button title="M / 1" onclick={() => waehle(1)}>{t('mg.weg')}<kbd>M</kbd></button>
              <button title="T / 2" onclick={() => waehle(2)}>{t('mg.auf')}<kbd>T</kbd></button>
            {/if}
          </div>
          {#if e.kind === 'gegner' && e.alt.length}<p class="klein">{t('mg.deine')}: {e.alt.map((a) => zeigeSan(a.s)).join(', ')}</p>{/if}
          <h3>{t('mg.neue')}</h3>
          {#each e.neu as n, i}
            <div class="mg-v" style="border-color:{MG_FARBEN[farbeIdx(i)]}"><b>{zeigeSan(n.s)}</b> · {deZeile(n.preview)} <span class="klein">({n.count} {t('mg.zuege')})</span>{#if n.comment}<span class="kom">{n.comment}</span>{/if}</div>
          {/each}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -->
          <div class="mg-hilfe">{@html t('mg.hilfe')}</div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .kopf { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; font-size: 13px; }
  .datei { display: inline-flex; align-items: center; gap: 4px; }
  .fpunkt { display: inline-block; width: 11px; height: 11px; border-radius: 50%; border: 1px solid #8a8f98; background: #fff; box-sizing: border-box; }
  .fpunkt.schwarz { background: #111; }
  select { font: inherit; padding: 3px 6px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); color: var(--text); }
  .rechts-ab { margin-left: auto; }
  .mg-name { font-size: 13.5px; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .klein { font-size: 12px; }
  .ed { --fit: min(var(--brett-fit), calc(100vh - 125px)); display: grid; grid-template-columns: 300px auto minmax(280px, 1fr); gap: 10px 26px; align-items: start; }
  .links { display: flex; flex-direction: column; gap: 6px; height: var(--fit); min-height: 320px; }
  .steuer { flex: none; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 10px; }
  .listenkopf { flex: none; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; padding: 8px 10px; }
  .listenkopf b { font-size: 14px; }
  .liste { flex: 1; overflow: auto; font-size: 13px; padding: 4px; }
  .mg-z { padding: 4px 6px; border-radius: 5px; cursor: pointer; display: flex; gap: 6px; align-items: baseline; border-bottom: 1px solid rgba(128, 128, 128, 0.22); }
  .mg-z:hover { background: rgba(47, 111, 214, 0.1); }
  .mg-z.akt { background: rgba(47, 111, 214, 0.22); }
  .mg-z.aus { opacity: 0.45; }
  .mg-z .ic { width: 16px; flex: none; text-align: center; font-weight: 700; }
  .mg-z .tx { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mg-z .st { flex: none; font-size: 11.5px; padding: 0 5px; border-radius: 8px; background: #eceff3; color: #444; }
  .mg-z .st.neu { background: #ffe0cc; color: #8a3200; }
  .mg-z .st.beide { background: #e8dcf5; color: #4a1f7a; }
  .mitte { display: flex; flex-direction: column; align-items: center; gap: 6px; width: var(--fit); min-width: 280px; }
  .nav { display: flex; gap: 4px; }
  .nav button { min-width: 34px; }
  .pfad { font-size: 12.5px; text-align: center; }
  .meldung { font-size: 12.5px; color: var(--error, #c62828); min-height: 16px; }
  .meldung.ok { color: #2e7d32; }
  .detail { overflow: auto; max-height: calc(100vh - 150px); }
  .mg-titel { font-weight: 600; font-size: 14px; margin-bottom: 4px; }
  .mg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
  .mg-chip { border: 2px solid #999; border-radius: 14px; padding: 2px 10px; font-size: 13px; background: none; color: var(--text); }
  .mg-chip.an { color: #fff; }
  .mg-knoepfe { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 6px; }
  kbd { font-size: 11px; border: 1px solid #bbb; border-radius: 3px; padding: 0 3px; margin-left: 4px; color: var(--muted); }
  h3 { margin: 12px 0 4px; font-size: 14px; }
  .mg-v { font-size: 13px; margin: 5px 0; padding-left: 8px; border-left: 4px solid #ccc; }
  .mg-v .kom { color: #2e7d32; font-style: italic; display: block; }
  .mg-hilfe { font-size: 12px; color: var(--muted); margin-top: 8px; line-height: 1.6; }
  .mg-hilfe :global(kbd) { font-size: 11px; border: 1px solid #bbb; border-radius: 3px; padding: 0 3px; }
  .mg-leer { padding: 30px; font-size: 14px; color: var(--muted); max-width: 640px; }
  .narrow { max-width: 480px; }
</style>

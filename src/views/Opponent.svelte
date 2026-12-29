<script lang="ts">
  // Editor › Gegner: Seite eines Spielers (Leon 29.12., vorher nur der Explorer aus seite_gegner im alten Programm).
  // Hier stehen Laden, Auswahl und Kopf; die Unterseiten sind OppUeberblick, OppEroeffnungen, OppExplorer,
  // OppVorbereitung und OppPartien.
  import { onMount, untrack } from 'svelte';
  import { adresse } from '../lib/adressen';
  import { schritt } from '../lib/verlauf.svelte';
  import { schmal, inSicht } from '../lib/handy.svelte';
  import { starte } from '../lib/prozesse.svelte';
  import Icon from '../lib/Icon.svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import { lichess } from '../lib/lichess.svelte';
  import { folder, dateiStand } from '../lib/files.svelte';
  import { beiWechsel } from '../lib/ansicht.svelte';
  import { loadAll } from '../lib/repertoires';
  import { buildIndex, type RepIndex } from '../lib/games';
  import { eroeffnungsTabelle } from '../lib/eroeffnungsTabelle';
  import { ask } from '../lib/dialog.svelte';
  import * as D from '../lib/derive';
  import * as O from '../lib/opponent';
  import * as V from '../lib/vorbereitung';
  import { tempi } from '../lib/spieler';
  import OppUeberblick from './OppUeberblick.svelte';
  import OppEroeffnungen from './OppEroeffnungen.svelte';
  import OppExplorer from './OppExplorer.svelte';
  import OppVorbereitung from './OppVorbereitung.svelte';
  import OppPartien from './OppPartien.svelte';

  const SEITEN = ['ueberblick', 'eroeffnungen', 'explorer', 'vorbereitung', 'partien'] as const;
  type Seite = (typeof SEITEN)[number];
  const ausHash = (): Seite | null => {
    const [k, s] = adresse().slice(1).split('/');
    return k === 'opponent' && (SEITEN as readonly string[]).includes(s) ? (s as Seite) : null;
  };
  let seite = $state<Seite>(ausHash() ?? 'ueberblick');
  const mitBrett = $derived(seite === 'explorer' || seite === 'vorbereitung');
  function go(s: Seite) {
    seite = s;
    schritt(`#opponent/${s}`);
  }

  let accounts = $state.raw<Record<string, D.Account>>({});
  let s = $state<O.OppSettings>({ ...O.OPP_DEFAULTS });
  let name = $state('');
  let anzahl = $state(200);
  let plattform = $state<'lichess' | 'chesscom' | 'pgn'>('lichess');
  let farbe = $state<'white' | 'black'>('white'); // Farbe des Spielers
  let weg = $state<string[]>([]); // Zugfolge im Explorer
  let idx = $state.raw<RepIndex | null>(null);
  let tab = $state.raw<Record<string, string> | null>(null);
  let geladen = $state(false);
  let formOffen = $state(false);
  let loading = $state(false);
  let stand = $state('');
  let error = $state('');

  onMount(async () => {
    accounts = await O.loadOpponents();
    s = await O.loadOppSettings();
    const a = accounts[s.sel];
    name = a?.name ?? s.sel;
    plattform = a?.plattform ?? 'lichess';
    geladen = true;
  });
  // ohne Netz bleiben die Namen leer; die Eröffnungen heißen dann nach den ersten Zügen
  onMount(() => void eroeffnungsTabelle().then((x) => (tab = x), () => (tab = {})));
  let idxStand = -1;
  function repertoire() {
    if (folder.status !== 'ready' || idxStand === dateiStand.n) return;
    idxStand = dateiStand.n;
    loadAll().then((r) => (idx = buildIndex(r)));
  }
  $effect(repertoire);
  beiWechsel(repertoire);
  const save = () => O.saveOppSettings($state.snapshot(s));

  const ganz = $derived(loading ? null : (accounts[s.sel] ?? null));
  const tempoListe = $derived(ganz ? tempi(ganz.spiele) : []);
  const tempo = $derived(tempoListe.includes(s.tempo) ? s.tempo : '');
  /** die Partien der gewählten Bedenkzeit */
  const acc = $derived(ganz && tempo ? { ...ganz, spiele: ganz.spiele.filter((g) => g.c === tempo) } : ganz);
  const zuletzt = $derived(ganz ? ganz.spiele.reduce((m, g) => Math.max(m, g.t ?? 0), 0) : 0);
  const ohneDetails = $derived(!!ganz?.spiele.length && ganz.plattform !== 'pgn' && !ganz.spiele.some((g) => g.id));
  const chips = $derived(Object.entries(accounts).sort((a, b) => b[1].zeit - a[1].zeit));
  const mitForm = $derived(geladen && (formOffen || !ganz));
  const tempoName = (c: string) => t(('st.tempo.' + c) as never);

  // Es beginnt die Farbe, in der mehr Partien in dein Repertoire liefen (im_rep)
  let gestartet = '';
  $effect(() => {
    if (!idx || !ganz || gestartet === s.sel) return;
    gestartet = s.sel;
    const r = O.auswerten(ganz, idx).imRep;
    if (untrack(() => !weg.length)) farbe = r.black >= r.white ? 'white' : 'black';
  });
  function fertigGeladen() {
    weg = [];
    gestartet = '';
    formOffen = false;
  }

  async function auswerten() {
    if (loading) return;
    error = '';
    loading = true;
    stand = t('ab.lade');
    const n = Math.min(O.OPP_MAX, Math.max(O.OPP_MIN, Math.round(anzahl) || 200));
    const pr = starte(t('pr.gegner', { n: name.trim() }));
    if (plattform === 'pgn') {
      try {
        if (!pgnText) throw new Error(t('gg.pgnWaehlen'));
        const a = D.accountAusPgn(pgnText, name);
        if (!a.spiele.length) throw new Error(t('gg.pgnKeine', { n: name }));
        pr.fertig(t('gg.pgnFertig', { n: a.spiele.length, d: pgnDatei }));
        accounts = { ...accounts, [D.kontoKey(a)]: a };
        await O.saveOpponent(D.kontoKey(a), a);
        s.sel = D.kontoKey(a);
        save();
        fertigGeladen();
      } catch (err) {
        error = (err as Error).message;
        pr.fehler(error);
      } finally {
        loading = false;
        stand = '';
      }
      return;
    }
    try {
      const q = { anzahl: n, tempi: [], von: '', bis: '' };
      const fort = (k: number) => pr.status(t('ab.progress', { n: k, max: n }));
      const a = plattform === 'chesscom' ? await D.fetchAccountChesscom(name.trim(), q, new AbortController().signal, fort, async () => {}, true) : await D.fetchAccount(name.trim(), q, lichess.token, new AbortController().signal, fort, async () => {}, true);
      stand = t('gg.werteAus');
      pr.fertig(t('ab.progress', { n: a.spiele.length, max: n }));
      if (!a.spiele.length) throw new Error(t('ab.noGames'));
      if (a.fehlend) error = t('ab.fehlt', { m: a.fehlend.join(', ') });
      accounts = { ...accounts, [D.kontoKey(a)]: a };
      await O.saveOpponent(D.kontoKey(a), a);
      s.sel = D.kontoKey(a);
      save();
      fertigGeladen();
    } catch (err) {
      const m = (err as Error).message;
      error = m === 'name' ? t('ab.badName') : m === 'notfound' ? t('ab.notFound') : m;
      pr.fehler(error);
    } finally {
      loading = false;
      stand = '';
    }
  }
  function neuLaden() {
    if (!ganz) return;
    name = ganz.name;
    plattform = ganz.plattform ?? 'lichess';
    anzahl = ganz.quelle.anzahl || 200;
    auswerten();
  }
  function waehle(k: string) {
    s.sel = k;
    name = accounts[k]?.name ?? '';
    plattform = accounts[k]?.plattform ?? 'lichess';
    save();
    weg = [];
    formOffen = false;
  }
  async function remove(k: string) {
    const nm = (accounts[k]?.name ?? k).replace(/[^A-Za-z0-9_-]/g, '');
    if (!(await ask(t('gg.loeschenFrage', { n: nm })))) return;
    const { [k]: _, ...rest } = accounts;
    accounts = rest;
    await O.deleteOpponent(k);
    await V.loeschen(k);
    if (s.sel === k) {
      s.sel = '';
      weg = [];
    }
    save();
  }
  function zeigen(f: 'white' | 'black', w: string[]) {
    farbe = f;
    weg = w;
    go('explorer');
  }
  const datum = (ms: number, zeit = false) =>
    new Date(ms).toLocaleString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', ...(zeit ? { hour: '2-digit', minute: '2-digit' } : {}) }).replace(',', '');
  // Zugbaum aus einer PGN-Datei (Openingtree, Leon 13.12.): Vereinsgegner, Turnierpartien …
  let pgnText = $state('');
  let pgnDatei = $state('');
  let pgnSpieler = $state<[string, number][]>([]);
  async function pgnLaden(e: Event) {
    const inp = e.target as HTMLInputElement;
    const f = inp.files?.[0];
    inp.value = '';
    if (!f) return;
    pgnText = await f.text();
    pgnDatei = f.name;
    pgnSpieler = D.pgnSpieler(pgnText);
    name = pgnSpieler[0]?.[0] ?? '';
    error = pgnSpieler.length ? '' : t('gg.pgnLeer');
  }
</script>

<svelte:window onhashchange={() => (seite = ausHash() ?? seite)} />

{#snippet kopf()}
  <div class="sp-kopf">
    {#if chips.length}
      <div class="chips">
        {#each chips as [k, a] (k)}
          <span class="gchip" class:akt={k === s.sel} use:inSicht={k === s.sel}>
            <button type="button" class="link" title={`${t('ab.stand')} ${datum(a.zeit, true)}`} onclick={() => waehle(k)}>{a.name}{a.plattform === 'chesscom' ? ' (Chess.com)' : a.plattform === 'pgn' ? ' (PGN)' : ''}</button>
            <button type="button" class="x" title={t('gg.loeschenT')} aria-label={t('gg.loeschenT')} onclick={() => remove(k)}>×</button>
          </span>
        {/each}
        {#if ganz}<button type="button" class="plus" aria-expanded={formOffen} onclick={() => (formOffen = !formOffen)}>{t('sp.neu')}</button>{/if}
      </div>
    {/if}
    {#if mitForm || loading}
    <form class="neu" onsubmit={(e) => (e.preventDefault(), auswerten())}>
      <select bind:value={plattform} title={t('ab.plattformT')}><option value="lichess">Lichess</option><option value="chesscom">Chess.com</option><option value="pgn">{t('gg.pgn')}</option></select>
      {#if plattform === 'pgn'}
        <label class="button" title={t('gg.pgnT')}>{pgnDatei || t('gg.pgnDatei')}<input type="file" accept=".pgn,text/plain" hidden onchange={pgnLaden} /></label>
        {#if pgnSpieler.length}
          {t('gg.pgnSpieler')}
          <select bind:value={name} class="name">
            {#each pgnSpieler.slice(0, 200) as [sp, k] (sp)}<option value={sp}>{sp} ({k})</option>{/each}
          </select>
        {/if}
      {:else}
        {t('ab.name')} <input bind:value={name} class="name" required />
        {t('ab.letzte')} <input type="number" bind:value={anzahl} min={O.OPP_MIN} max={O.OPP_MAX} step="10" class="anz" /> {t('rp.games')}
      {/if}
      <button class="primary" disabled={loading}>{t('gg.auswerten')}</button>
    </form>
    {/if}
    {#if loading}<div class="klein">{stand}</div>{/if}
    {#if error}<div class="fehler">{error}</div>{/if}
    {#if ganz && acc}
      <!-- am Handy braucht das Brett den Platz; der Name steht dort schon in der Auswahl darüber -->
      {#if !(schmal.current && mitBrett)}
      <div class="wer">
        <h2>{ganz.name}</h2>
        <span class="klein">{ganz.spiele.length} {t('rp.games')}{#if zuletzt}{' · '}{t('sp.zuletzt', { d: datum(zuletzt * 1000) })}{/if}</span>
        {#if ganz.plattform !== 'pgn'}<button type="button" class="ik" title={t('sp.neuLadenT', { d: datum(ganz.zeit, true) })} aria-label={t('sp.neuLaden')} onclick={neuLaden}><Icon name="refresh" /></button>{/if}
        {#if tempoListe.length > 1}
          <select class="tempo" aria-label={t('sp.tempo')} value={tempo} onchange={(e) => { s.tempo = e.currentTarget.value; save(); }}>
            <option value="">{t('sp.alleTempi')}</option>
            {#each tempoListe as c (c)}<option value={c}>{tempoName(c)}</option>{/each}
          </select>
        {/if}
      </div>
      {/if}
      {#if ohneDetails && !mitBrett}<p class="klein alt">{t('sp.ohneDetails')}</p>{/if}
      <div class="seiten" role="tablist">
        {#each SEITEN as x (x)}<button role="tab" use:inSicht={seite === x} aria-selected={seite === x} class:an={seite === x} data-sp={x} onclick={() => go(x)}>{t(('sp.' + x) as never)}</button>{/each}
      </div>
    {/if}
  </div>
{/snippet}

{#if acc && seite === 'explorer'}
  <OppExplorer {acc} {idx} bind:s bind:farbe bind:weg {kopf} onsave={save} />
{:else if acc && seite === 'vorbereitung'}
  {#key s.sel}<OppVorbereitung konto={s.sel} {acc} {idx} bind:s bind:farbe {kopf} onsave={save} />{/key}
{:else}
  {@render kopf()}
  {#if acc}
    {#key ganz}
      {#if seite === 'ueberblick'}
        <OppUeberblick {acc} vorbereiten={() => go('vorbereitung')} {tab} {tempoName} oeffne={zeigen} zuEroeffnungen={(f) => ((farbe = f), go('eroeffnungen'))} />
      {:else if seite === 'eroeffnungen'}
        <OppEroeffnungen {acc} {tab} bind:farbe oeffne={zeigen} />
      {:else}
        <OppPartien {acc} {tab} {tempoName} />
      {/if}
    {/key}
  {:else if geladen && !loading}
    <p class="muted leer">{t('sp.leer')}</p>
  {/if}
{/if}

<style>
  .sp-kopf { display: flex; flex-direction: column; gap: 8px; min-width: 0; margin-bottom: 16px; }
  .neu { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; font-size: 13px; }
  .neu .name { width: 160px; }
  .neu .anz { width: 70px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .klein { font-size: 12.5px; color: var(--muted); }
  .alt { margin: 0; }
  .leer { max-width: 560px; }
  .fehler { color: var(--error); }
  .gchip { display: inline-flex; align-items: center; gap: 2px; border: 1px solid var(--line); border-radius: 14px; padding: 1px 4px 1px 10px; font-size: 13px; flex: none; }
  .gchip.akt { background: var(--accent-soft); border-color: var(--accent); }
  .gchip .link { border: none; background: none; padding: 0; color: var(--accent); cursor: pointer; font: inherit; }
  .gchip .x { border: none; background: none; color: var(--muted); font-size: 15px; padding: 0 4px; cursor: pointer; }
  .plus { flex: none; border: none; background: none; padding: 3px 6px; font-size: 13px; color: var(--accent); }
  .wer { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .wer h2 { font-size: 20px; margin: 0; overflow-wrap: anywhere; }
  .wer .tempo { margin-left: auto; width: auto; font-size: 13px; }
  .seiten { display: flex; gap: 4px; border-bottom: 1px solid var(--line); overflow: auto hidden; scrollbar-width: none; }
  .seiten button { flex: none; border: none; border-bottom: 2px solid transparent; border-radius: 0; background: none; padding: 6px 8px; font-size: 14px; color: var(--muted); }
  .seiten button:hover { color: var(--text); }
  .seiten button.an { color: var(--text); font-weight: 600; border-bottom-color: var(--accent); }
  @media (max-width: 700px) {
    .sp-kopf { margin-bottom: 8px; }
    .wer { gap: 4px 8px; }
    .wer h2 { flex-basis: 100%; }
    .chips { flex-wrap: nowrap; overflow: auto hidden; scrollbar-width: none; }
    .seiten button { padding: 8px; }
  }
</style>

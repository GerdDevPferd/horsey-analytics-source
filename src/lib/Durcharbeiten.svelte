<script lang="ts">
  // „Partie durcharbeiten“ (Leon 23.12.): die Aufgaben aus den Trainer-Tabs nacheinander zu einer eigenen Partie.
  // Während der Schritte rechnet Stockfish im Hintergrund die Review; Kurve und Zeichen kommen erst danach.
  import { onDestroy } from 'svelte';
  import { fehlerText } from './netz';
  import { Engine } from './engine';
  import { starte } from './prozesse.svelte';
  import * as DW from './durcharbeiten';
  import * as BL from './blunder';
  import { menschlich } from './verlockend';
  import * as RV from './review';
  import { lineKnoten, START, type Knoten } from './analysis';
  import type { GameEntry } from './games';
  import { run } from './gamesRun.svelte';
  import { bewertungenSichern, lernstandGeaendert } from './durchSpeicher.svelte';
  import { t } from './i18n.svelte';
  import DwAbweichung from './DwAbweichung.svelte';
  import DwBlunder from './DwBlunder.svelte';
  import DwBesser from './DwBesser.svelte';
  import DwTaktik from './DwTaktik.svelte';
  import DwEndspiel from './DwEndspiel.svelte';
  import DwRueck from './DwRueck.svelte';
  import DwAbschluss from './DwAbschluss.svelte';
  import Ansicht from './Ansicht.svelte';
  import { aufgabenHolen, type PartieAufgaben } from './durchAufgaben';

  interface Props {
    g: GameEntry;
    knoten: (Knoten | null)[];
    review: RV.ReviewDaten | undefined;
    onreview: (r: RV.ReviewDaten) => void;
    /** Satz „Das nehme ich mit“: speichert die ganze Review */
    onfazit: (partie: string, text: string) => Promise<void>;
    /** alle Stellungen sind bewertet */
    onbewertet: () => void;
    onzu: () => void;
  }
  let { g, knoten, review, onreview, onfazit, onbewertet, onzu }: Props = $props();

  // svelte-ignore state_referenced_locally
  const v = DW.nachspielen(g.moves);
  // Hat jemand die Hauptlinie geändert, gehört die Review des Bretts nicht mehr zur Partie: dann eigene Linie
  // svelte-ignore state_referenced_locally
  const linie = RV.hauptlinie(knoten).slice(1).map((id) => knoten[id]!.u);
  // svelte-ignore state_referenced_locally
  const gleich = knoten[0]?.f === START && linie.join() === v.uci.join();
  // svelte-ignore state_referenced_locally
  const N: (Knoten | null)[] = gleich ? ($state.snapshot(knoten) as (Knoten | null)[]) : lineKnoten(START, v.uci);

  let schritt = $state(-1);
  let erg = $state.raw<DW.Ergebnisse>({});
  let rueck = $state.raw<DW.Rueckschau>({});
  /** Abschnitt, der gerade statt des offenen gezeigt wird */
  let sicht = $state<DW.Schritt | null>(null);
  let gute = $state.raw<BL.Fall[]>([]);
  let mehr = $state.raw<PartieAufgaben | null>(null);

  // ---------- Stockfish: einer im Hintergrund (Review, Vorrechnen), einer für die Antworten
  let abbruch = $state(false);
  // svelte-ignore state_referenced_locally
  let r = $state.raw<RV.ReviewDaten | undefined>(gleich ? ($state.snapshot(review) as RV.ReviewDaten | undefined) : undefined);
  let rechnet = $state({ n: 0, von: 0, fertig: false, fehler: '' });
  let hinten: Engine | null = null;
  let vorn: Engine | null = null;
  const ev: Engine['evalOnce'] = async (...a) => {
    vorn ??= new Engine();
    await vorn.whenReady();
    return vorn.evalOnce(...a);
  };
  onDestroy(() => {
    abbruch = true;
    hinten?.destroy();
    vorn?.destroy();
    pr?.fertig(rechnet.fertig ? '' : t('pr.abgebrochen'));
  });
  let pr: ReturnType<typeof starte> | null = null;
  async function rechnen() {
    abbruch = false;
    rechnet = { n: 0, von: 0, fertig: false, fehler: '' };
    pr = starte(t('rv.titel'), () => (abbruch = true));
    try {
      hinten ??= new Engine();
      await hinten.whenReady();
      const e = hinten;
      const hev = (...a: Parameters<Engine['evalOnce']>) => e.evalOnce(...a);
      const ganz = await RV.bewerten(N, r, r?.sek || 0.5, hev, () => abbruch, (d, n, von) => {
        rechnet = { ...rechnet, n, von };
        pr?.status(`${n}/${von}`);
        r = d;
        if (gleich && n) onreview(d);
      });
      // schon im Hintergrund bewertet: Die Aufgaben sollen nicht mitten im Durcharbeiten wechseln
      if (r && !DW.bewertet(gl, v.uci.length)) await bewertungenSichern(g.id, N, r);
      if (!ganz) return;
      if (gleich) onbewertet();
      rechnet = { ...rechnet, fertig: true };
      const { blunder, besser } = DW.faelleDerPartie(gl);
      // Vorrechnen lohnt nur, solange „Besserer Zug“ noch kommt
      const vorbei = () => abbruch || schritt > DW.SCHRITTE.indexOf('besser');
      for (const f of besser) {
        if (vorbei()) break;
        await BL.vorbereiten(f, hev, menschlich);
      }
      // bis zu zwei Stellungen, in denen du richtig lagst: Dein Zug ist sonst immer der falsche
      gute = await BL.guteSuchen(gl, hev, menschlich, 2, 6, vorbei);
      if (abbruch) return;
      mehr = await aufgabenHolen(gl, new Set([...blunder, ...besser].map((f) => f.ply)), hev, () => abbruch);
      if (mehr?.neu) lernstandGeaendert();
    } catch (e) {
      rechnet = { ...rechnet, fehler: fehlerText(e) };
    } finally {
      pr?.fertig(abbruch ? t('pr.abgebrochen') : '');
      pr = null;
    }
  }

  // Ein Abgleich kann die Partienliste austauschen: immer die Partie von dort nehmen
  const gl = $derived((void run.version, run.data?.partien[g.id] ?? g));
  const faelle = $derived((void run.version, DW.bewertet(gl, v.uci.length) ? DW.faelleDerPartie(gl) : null));

  // ---------- Ablauf
  const aktuell = $derived<DW.Schritt | null>(DW.SCHRITTE[schritt] ?? null);
  const leer = (s: DW.Schritt): boolean | null => {
    if (s === 'abweichung') return !DW.hatRepertoire(g);
    if (s === 'taktik' || s === 'endspiel') return mehr ? !mehr[s].length : null;
    return faelle ? !faelle[s].length : null;
  };
  function weiter(e: DW.Ergebnis | null, r: DW.Rueck[] = []) {
    if (aktuell) (erg = { ...erg, [aktuell]: e }), (rueck = { ...rueck, [aktuell]: r });
    schritt++;
    sichern();
  }
  /** übersprungene (oder vor der Rückschau gelöste) Abschnitte lassen sich nachholen */
  function nachgeholt(s: DW.Schritt, e: DW.Ergebnis, r: DW.Rueck[]) {
    erg = { ...erg, [s]: e };
    rueck = { ...rueck, [s]: r };
    sichern();
  }
  const sichern = () => void DW.standSichern(g.id, { schritt, erg, rueck, zeit: Date.now() });
  // Schritte, zu denen es in dieser Partie nichts gibt, fallen weg
  $effect(() => {
    if (aktuell && leer(aktuell)) weiter({ richtig: 0, von: 0 });
  });
  function vonVorn() {
    erg = {};
    rueck = {};
    sicht = null;
    schritt = 0;
    sichern();
  }
  (async () => {
    const s = await DW.standLaden(g.id);
    if (s) (erg = s.erg), (rueck = s.rueck ?? {});
    schritt = s?.schritt ?? 0;
    rechnen();
  })();

  const name = (s: DW.Schritt | null) => t(s ? (`dw.s.${s}` as never) : 'dw.s.review');
  /** in dieser Partie gab es dazu Aufgaben */
  const klickbar = (s: DW.Schritt, i: number) => i < schritt && erg[s]?.von !== 0;
  const ergText = (s: DW.Schritt) => {
    const e = erg[s];
    return !e ? t('dw.uebersprungen') : !e.von ? t(s === 'abweichung' ? 'dw.keinRep' : 'dw.nichts') : t('dw.nVonM', { n: e.richtig, m: e.von });
  };
</script>

<div class="durch">
  <div class="kopf">
    <ol>
      {#each DW.SCHRITTE as s, i (s)}
        {@const hier = sicht ? sicht === s : i === schritt}
        <li class:akt={hier} class:fertig={i < schritt} aria-current={hier ? 'step' : undefined}>
          {#if klickbar(s, i) || (i === schritt && sicht)}
            <button type="button" title={i === schritt ? undefined : t(rueck[s]?.length ? 'dw.ansehenT' : 'dw.nachholenT')} onclick={() => (sicht = i === schritt ? null : s)}>{name(s)}</button>
          {:else}{name(s)}{/if}
        </li>
      {/each}
      <li class:akt={!aktuell && !sicht} aria-current={!aktuell && !sicht ? 'step' : undefined}>
        {#if !aktuell && sicht}<button type="button" onclick={() => (sicht = null)}>{name(null)}</button>{:else}{name(null)}{/if}
      </li>
    </ol>
    <span class="rechts">
      {#if aktuell && !sicht}<button type="button" onclick={() => weiter(null)}>{t('dw.ueberspringen')}</button>{/if}
      <button type="button" onclick={onzu} title={t('dw.schliessenT')}>{t('dw.schliessen')}</button>
    </span>
  </div>

  <!-- Der offene Abschnitt bleibt beim Zurückblättern im Speicher, samt halb gelöster Aufgabe -->
  <Ansicht aktiv={!sicht}>
    {#if aktuell}
      {@render abschnitt(aktuell, weiter)}
    {:else if schritt >= DW.SCHRITTE.length}
      <DwAbschluss {g} {v} {N} {r} {rechnet} ergebnisse={DW.SCHRITTE.map((s) => [name(s), ergText(s)])} {onfazit} {onzu} onvonvorn={vonVorn} />
    {/if}
  </Ansicht>
  {#if sicht}
    {@const s = sicht}
    {#key s}
      {#if rueck[s]?.length}
        <DwRueck eintraege={rueck[s]} {v} seite={g.farbe} naechster={name(aktuell)} onweiter={() => (sicht = null)} />
      {:else}
        {@render abschnitt(s, (e, r) => nachgeholt(s, e, r))}
      {/if}
    {/key}
  {/if}
</div>

{#snippet abschnitt(s: DW.Schritt, fertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void)}
  {#if leer(s) === null}
    <div class="warten">
      {#if rechnet.fehler || abbruch}
        {#if rechnet.fehler}<p class="error">{rechnet.fehler}</p>{/if}
        <button type="button" onclick={rechnen}>{t('dw.nochmalRechnen')}</button>
      {:else}
        <p>{rechnet.fertig ? t('dw.sucht') : t('dw.warten', { n: rechnet.n, m: rechnet.von })}</p>
        <progress value={rechnet.fertig ? undefined : rechnet.n} max={rechnet.von || 1}></progress>
      {/if}
    </div>
  {:else if leer(s)}
    <p class="muted">{t('dw.nichts')}</p>
  {:else if s === 'abweichung'}
    <DwAbweichung {g} {v} onfertig={fertig} />
  {:else if s === 'blunder' && faelle}
    <DwBlunder {g} {v} faelle={faelle.blunder} {ev} onfertig={fertig} />
  {:else if s === 'besser' && faelle}
    <DwBesser {g} {v} faelle={faelle.besser} {gute} {ev} onfertig={fertig} />
  {:else if s === 'taktik' && mehr}
    <DwTaktik aufgaben={mehr.taktik} onfertig={fertig} />
  {:else if s === 'endspiel' && mehr}
    <DwEndspiel aufgaben={mehr.endspiel} {ev} onfertig={fertig} />
  {/if}
{/snippet}

<style>
  .kopf {
    display: flex;
    align-items: center;
    gap: 8px 16px;
    flex-wrap: wrap;
    margin: 4px 0 16px;
  }
  .kopf .rechts {
    display: flex;
    gap: 8px;
  }
  ol {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    list-style: none;
    counter-reset: s;
    margin: 0;
    padding: 0;
    font-size: 13.5px;
    color: var(--muted);
  }
  li {
    counter-increment: s;
  }
  li::before {
    content: counter(s) '. ';
  }
  li.fertig::before {
    content: '✓ ';
  }
  li.akt {
    color: var(--text);
    font-weight: 600;
  }
  .warten progress {
    width: min(360px, 90%);
  }
  li button {
    border: none;
    background: none;
    padding: 0;
    min-height: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  li button:hover {
    color: var(--accent);
  }
</style>

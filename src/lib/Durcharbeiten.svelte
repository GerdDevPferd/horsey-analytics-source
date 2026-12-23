<script lang="ts">
  // „Partie durcharbeiten“ (Leon 23.12.): die Aufgaben aus den Trainer-Tabs nacheinander zu einer eigenen Partie.
  // Während der Schritte rechnet Stockfish im Hintergrund die Review; Kurve und Zeichen kommen erst danach.
  import { onDestroy } from 'svelte';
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
  import { aufgabenHolen, type PartieAufgaben } from './durchAufgaben';

  interface Props {
    g: GameEntry;
    knoten: (Knoten | null)[];
    review: RV.ReviewDaten | undefined;
    onreview: (r: RV.ReviewDaten) => void;
    onnotiz: (text: string) => void;
    onzu: () => void;
  }
  let { g, knoten, review, onreview, onnotiz, onzu }: Props = $props();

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
  let gute = $state.raw<BL.Fall[]>([]);
  let mehr = $state.raw<PartieAufgaben | null>(null);
  let notiz = $state('');
  let notizDa = $state(false);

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
      const ganz = await RV.bewerten(N, r, r?.sek ?? 0.5, hev, () => abbruch, (d, n, von) => {
        rechnet = { ...rechnet, n, von };
        pr?.status(`${n}/${von}`);
        r = d;
        if (gleich && n) onreview(d);
      });
      if (r) await bewertungenSichern(g.id, N, r);
      if (!ganz) return;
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
      mehr = await aufgabenHolen(gl, v.uci.length, new Set([...blunder, ...besser].map((f) => f.ply)), hev, () => abbruch);
      if (mehr?.neu) lernstandGeaendert();
    } catch (e) {
      rechnet = { ...rechnet, fehler: String((e as Error).message ?? e) };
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
  function weiter(e: DW.Ergebnis | null) {
    if (aktuell) erg = { ...erg, [aktuell]: e };
    schritt++;
    sichern();
  }
  const sichern = () => void DW.standSichern(g.id, { schritt, erg, zeit: Date.now() });
  // Schritte, zu denen es in dieser Partie nichts gibt, fallen weg
  $effect(() => {
    if (aktuell && leer(aktuell)) weiter({ richtig: 0, von: 0 });
  });
  function vonVorn() {
    erg = {};
    schritt = 0;
    sichern();
  }
  (async () => {
    const s = await DW.standLaden(g.id);
    if (s) erg = s.erg;
    schritt = s?.schritt ?? 0;
    rechnen();
  })();

  const auswertung = $derived(schritt >= DW.SCHRITTE.length ? RV.auswerten(N, r) : null);
  const genau = $derived(auswertung?.vollstaendig ? auswertung.genauigkeit[g.farbe === 'white' ? 'weiss' : 'schwarz'] : null);
  const ergText = (s: DW.Schritt) => {
    const e = erg[s];
    return !e ? t('dw.uebersprungen') : !e.von ? t(s === 'abweichung' ? 'dw.keinRep' : 'dw.nichts') : t('dw.nVonM', { n: e.richtig, m: e.von });
  };
  function notizSichern() {
    const x = notiz.trim();
    if (!x) return;
    onnotiz(x);
    notizDa = true;
  }
</script>

<div class="durch">
  <div class="kopf">
    <ol>
      {#each DW.SCHRITTE as s, i (s)}
        <li class:akt={i === schritt} class:fertig={i < schritt} aria-current={i === schritt ? 'step' : undefined}>{t(`dw.s.${s}` as never)}</li>
      {/each}
    </ol>
    <span class="rechts">
      {#if aktuell}<button type="button" onclick={() => weiter(null)}>{t('dw.ueberspringen')}</button>{/if}
      <button type="button" onclick={onzu} title={t('dw.schliessenT')}>{t('dw.schliessen')}</button>
    </span>
  </div>

  {#if aktuell === 'abweichung' && !leer('abweichung')}
    <DwAbweichung {g} {v} onfertig={weiter} />
  {:else if aktuell && leer(aktuell) === null}
    <div class="warten">
      {#if rechnet.fehler}
        <p class="error">{rechnet.fehler}</p>
        <button type="button" onclick={rechnen}>{t('dw.nochmalRechnen')}</button>
      {:else if abbruch}
        <button type="button" onclick={rechnen}>{t('dw.nochmalRechnen')}</button>
      {:else}
        <p>{rechnet.fertig ? t('dw.sucht') : t('dw.warten', { n: rechnet.n, m: rechnet.von })}</p>
        <progress value={rechnet.fertig ? undefined : rechnet.n} max={rechnet.von || 1}></progress>
      {/if}
    </div>
  {:else if aktuell === 'blunder' && faelle?.blunder.length}
    <DwBlunder {g} {v} faelle={faelle.blunder} {ev} onfertig={weiter} />
  {:else if aktuell === 'besser' && faelle?.besser.length}
    <DwBesser {g} {v} faelle={faelle.besser} {gute} {ev} onfertig={weiter} />
  {:else if aktuell === 'taktik' && mehr?.taktik.length}
    <DwTaktik aufgaben={mehr.taktik} onfertig={weiter} />
  {:else if aktuell === 'endspiel' && mehr?.endspiel.length}
    <DwEndspiel aufgaben={mehr.endspiel} {ev} onfertig={weiter} />
  {:else if schritt >= DW.SCHRITTE.length}
    <div class="abschluss">
      <h2>{t('dw.abschluss')}</h2>
      <table>
        <tbody>
          {#each DW.SCHRITTE as s (s)}<tr><td>{t(`dw.s.${s}` as never)}</td><td>{ergText(s)}</td></tr>{/each}
          <tr><td>{t('dw.genau')}</td><td>{genau === null ? t('dw.rechnetNoch', { n: rechnet.n, m: rechnet.von }) : genau.toFixed(1).replace('.', t('rv.komma')) + ' %'}</td></tr>
        </tbody>
      </table>
      <label for="dw-notiz">{t('dw.notiz')}</label>
      <textarea id="dw-notiz" rows="3" bind:value={notiz} disabled={notizDa} placeholder={t('dw.notizPh')}></textarea>
      <div class="knoepfe">
        <button type="button" onclick={notizSichern} disabled={!notiz.trim() || notizDa}>{notizDa ? t('dw.notizDa') : t('dw.notizSichern')}</button>
        <button type="button" class="primary" onclick={onzu}>{t('dw.zurReview')}</button>
        <button type="button" onclick={vonVorn}>{t('dw.vonVorn')}</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .kopf {
    display: flex;
    align-items: center;
    gap: 8px 20px;
    flex-wrap: wrap;
    margin: 4px 0 12px;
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
  .abschluss {
    max-width: 560px;
  }
  .abschluss h2 {
    font-size: 17px;
    margin: 0 0 8px;
  }
  .abschluss td {
    padding: 3px 18px 3px 0;
  }
  .abschluss label {
    display: block;
    margin: 14px 0 4px;
    font-weight: 600;
  }
  .abschluss textarea {
    width: 100%;
    box-sizing: border-box;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
</style>

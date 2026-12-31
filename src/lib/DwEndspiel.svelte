<script lang="ts">
  // Schritt 5: ein verschenktes Endspiel der Partie gegen Stockfish zu Ende spielen. Zählt wie im Endspiel-Tab.
  // Ein dort angefangenes Endspiel bleibt unberührt.
  import DwRahmen from './DwRahmen.svelte';
  import { fehlerText } from './netz';
  import type * as DW from './durcharbeiten';
  import * as ES from './endgames';
  import { esGrund } from './esText';
  import { lernstandGeaendert } from './durchSpeicher.svelte';
  import { t, zeigeSan } from './i18n.svelte';

  let { aufgaben, ev, onfertig }: { aufgaben: ES.EsAufgabe[]; ev: ES.Ev; onfertig: (e: DW.Ergebnis, r: DW.Rueck[]) => void } = $props();

  let i = $state(0);
  /** je Endspiel zählt der erste Versuch */
  let erg = $state.raw<boolean[]>([]);
  let rueck: DW.Rueck[] = [];
  let spiel = $state.raw<ES.Spiel | null>(null);
  let st = $state.raw<ES.Stand | null>(null);
  let ziel = $state(1);
  let fehler = $state('');
  let lauf = 0;
  const a = $derived(aufgaben[i]);

  /** Ein Schritt nach dem anderen; wird neu begonnen, ist das Ergebnis des alten Laufs egal */
  async function tun(f: (gilt: () => boolean) => Promise<void>) {
    const l = ++lauf;
    fehler = '';
    try {
      await f(() => l === lauf);
    } catch (e) {
      if (l === lauf) fehler = fehlerText(e);
    }
  }
  const starten = () =>
    tun(async (gilt) => {
      spiel = st = null;
      ziel = a.erwartet;
      const d: ES.EsData = { partien: {}, aufgaben: { [a.id]: { ...a } }, geloescht: [] };
      const s = await ES.neu(d, a.id, ev);
      if (!gilt() || !s) return;
      ziel = d.aufgaben[a.id].erwartet;
      await stellen(s, gilt);
    });
  starten();

  /** Stand nach einem Zug, dann bei Bedarf die Antwort von Stockfish */
  async function stellen(s: ES.Spiel, gilt: () => boolean) {
    const d: ES.EsData = { partien: {}, aufgaben: { [a.id]: { ...a, erwartet: ziel } }, geloescht: [] };
    const r = await ES.stand(s, d, ev);
    if (!gilt()) return;
    spiel = s;
    st = r;
    if (r.ergebnis) return vermerken(s);
    if (r.dranIch) return;
    const z = await ev(r.fen, ES.ES_ZEIT);
    if (gilt() && z.best) await stellen({ ...s, zuege: [...s.zuege, z.best] }, gilt);
  }
  async function vermerken(s: ES.Spiel) {
    if (erg[i] === undefined) {
      erg = [...erg, geschafft(s)];
      rueck.push({
        name: t('dw.esName', { i: i + 1 }),
        ok: geschafft(s),
        texte: [endText, t(ziel === 1 ? 'dw.esGewinn' : 'dw.esRemis'), woher],
        ply: 0,
        pfeile: [],
        linie: { fen: a.fen, zuege: [...s.zuege], letzter: a.vorher.at(-1), ab: a.halbzug, seite: a.farbe },
      });
    }
    const z = ziel;
    await ES.endspieleAendern((d) => {
      if (!d.aufgaben[s.endspiel]) return;
      d.aufgaben[s.endspiel].erwartet = z;
      ES.abschluss(s, d);
    });
    lernstandGeaendert();
  }
  const punkte = (s: { ergebnis: string; ich: 'w' | 'b' }) => (s.ergebnis === '1/2-1/2' ? 0.5 : (s.ergebnis === '1-0') === (s.ich === 'w') ? 1 : 0);
  const geschafft = (s: ES.Spiel) => punkte(s) >= ziel;

  function spielen(u: string) {
    const s = spiel;
    if (s && st?.dranIch) tun((gilt) => stellen({ ...s, zuege: [...s.zuege, u] }, gilt));
  }
  function zurueck() {
    if (!spiel) return;
    const s = { ...spiel, zuege: [...spiel.zuege] };
    ES.zurueck(s);
    tun((gilt) => stellen(s, gilt));
  }
  function aufgeben() {
    const s = spiel;
    if (s) tun((gilt) => stellen({ ...s, ergebnis: s.ich === 'w' ? '0-1' : '1-0', grund: 'aufgegeben' }, gilt));
  }
  function weiter() {
    if (i + 1 >= aufgaben.length) return onfertig({ richtig: erg.filter(Boolean).length, von: aufgaben.length }, rueck);
    i++;
    starten();
  }
  const endText = $derived.by(() => {
    if (!st?.ergebnis) return '';
    const p = punkte(st);
    const grund = esGrund(st.grund);
    return `${t(p === 1 ? 'es.sieg' : p === 0.5 ? 'es.remis' : 'es.verl')}${grund ? ` (${grund})` : ''}. ${t(p >= ziel ? 'es.ok' : 'es.nein')}`;
  });
  const woher = $derived(t(a.punkte === 0.5 ? 'dw.esWarRemis' : 'dw.esWarVerl', { z: Math.floor(a.halbzug / 2) + 1 }));
  const gut = $derived(!!st?.ergebnis && punkte(st) >= ziel);
</script>

<DwRahmen fen={st?.fen ?? a.fen} seite={a.farbe} letzter={st?.letzter || a.vorher.at(-1)} onzug={st?.dranIch ? spielen : undefined}>
  <p class="aufgabe">{t(ziel === 1 ? 'dw.esGewinn' : 'dw.esRemis')}</p>
  <p class="erkl muted">{#if aufgaben.length > 1}{t('dw.esNr', { i: i + 1, n: aufgaben.length })}{' '}{/if}{woher}</p>
  {#if fehler}<p class="error">{fehler}</p>{/if}
  {#if st?.ergebnis}
    <p class="meldung" class:ok={gut} class:nein={!gut}>{endText}</p>
    <div class="knoepfe">
      <button type="button" class="primary" onclick={weiter}>{t(i + 1 < aufgaben.length ? 'dw.esNaechstes' : 'dw.weiter')}</button>
      <button type="button" onclick={starten}>{t('es.nochmal')}</button>
    </div>
  {:else}
    <p>{st?.dranIch ? t('es.dran') + (st.schach ? t('es.schach') : '') : t('es.denkt')}</p>
    <div class="knoepfe">
      <button type="button" disabled={!spiel?.zuege.length} onclick={zurueck}>{t('dw.esZurueck')}</button>
      <button type="button" disabled={!spiel} onclick={aufgeben}>{t('es.aufgeben')}</button>
    </div>
  {/if}
  {#if st?.sans.length}<p class="erkl">{st.sans.map((x) => zeigeSan(x)).join(' ')}</p>{/if}
</DwRahmen>

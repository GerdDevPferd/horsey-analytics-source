<script lang="ts">
  // Spielerseite › Überblick: wie gut, wie aktiv und womit der Spieler spielt.
  import { t, i18n } from '../lib/i18n.svelte';
  import type { Account } from '../lib/derive';
  import * as S from '../lib/spieler';
  import { ensureLoaded, run } from '../lib/gamesRun.svelte';
  import { partieLink } from '../lib/partieLink';
  import ErgebnisBalken from '../lib/ErgebnisBalken.svelte';
  import MiniLines from '../lib/charts/MiniLines.svelte';

  let { acc, tab, tempoName, oeffne, zuEroeffnungen, vorbereiten }: {
    acc: Account;
    /** Eröffnungsnamen; null, solange sie laden */
    tab: Record<string, string> | null;
    tempoName: (c: string) => string;
    /** Zugfolge im Explorer zeigen; Farbe des Spielers */
    oeffne: (farbe: 'white' | 'black', weg: string[]) => void;
    zuEroeffnungen: (farbe: 'white' | 'black') => void;
    vorbereiten: () => void;
  } = $props();

  const FARBEN = ['var(--accent)', '#c77700', '#2e7d32', '#8e5bb5', '#9e9e9e'];
  const ges = $derived(S.bilanz(acc.spiele));
  const seiten = $derived((['white', 'black'] as const).map((f) => {
    const gs = acc.spiele.filter((g) => g.w === (f === 'white'));
    return { f, n: gs.length, b: S.bilanz(gs), er: tab ? S.eroeffnungen(gs, f === 'white', tab).slice(0, 3) : [] };
  }));
  const mon = $derived(S.monate(acc.spiele));
  const wert = $derived(S.wertungen(acc.spiele));
  const gegner = $derived(S.haeufigeGegner(acc.spiele).slice(0, 8));
  // sonst fehlen die Partien gegen dich, solange noch keine andere Ansicht sie geladen hat
  if (!run.data) void ensureLoaded().catch(() => {});
  const dich = $derived(S.gegenDich(acc, Object.values(run.data?.partien ?? {})));
  const monText = (m: number) => new Date(Math.floor(m / 12), m % 12, 1).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { month: 'short', year: '2-digit' });
  const datum = (ms: number) => new Date(ms).toLocaleDateString(i18n.lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const labels = $derived(mon.map((x) => monText(x.m)));
</script>

<div class="ueber">
  <section>
    {#if ges.n}<div class="leit"><b>{ges.p} %</b><span>{t('sp.punkteAus', { n: ges.n })}</span></div>{/if}
    {#if wert.length}<div class="neben">{#each wert as w (w.c)}<span>{w.c ? tempoName(w.c) : t('sp.wertung')} <b>{w.r}</b></span>{/each}</div>{/if}
    <button class="primary haupt" onclick={vorbereiten}>{t('vb.start', { name: acc.name })}</button>
  </section>

  {#if dich.length}
    <section>
      <h3>{t('sp.gegenDich')}</h3>
      <div class="dich"><span>{t('sp.gegenDichN', { n: dich.length })}</span><span class="b"><ErgebnisBalken b={S.bilanz(dich)} /></span></div>
      <p class="klein">{#each dich.slice(0, 6) as g, i (g.id)}{#if i}{' · '}{/if}<a {...partieLink({ id: g.id, link: g.link, eigen: true })}>{datum(g.zeit_ms)}</a> {t(g.e === 1 ? 'sp.gewonnen' : g.e === 0 ? 'sp.verloren' : 'sp.remis')}{/each}</p>
    </section>
  {/if}

  <div class="zwei">
    {#each seiten as x (x.f)}
      <section>
        <h3>{x.f === 'white' ? '♔' : '♚'} {t(x.f === 'white' ? 'sp.mitWeiss' : 'sp.mitSchwarz')} <span class="klein">{x.n} {t('rp.games')}</span></h3>
        <ErgebnisBalken b={x.b} />
        <div class="er">
          {#each x.er as e (e.name)}
            <button type="button" title={t('sp.imExplorer')} onclick={() => oeffne(x.f, e.weg)}><span class="n">{e.name}</span><span class="klein">{Math.round((100 * e.partien) / x.n)} %</span></button>
          {/each}
          {#if x.er.length === 3}<button type="button" class="alle" onclick={() => zuEroeffnungen(x.f)}>{t('sp.alleEroeffnungen')}</button>{/if}
        </div>
      </section>
    {/each}
  </div>

  {#if mon.length > 1}
    <div class="zwei">
      <section>
        <h3>{t('sp.aktivitaet')}</h3>
        <MiniLines balken serien={[{ name: '', color: 'var(--accent)', werte: mon.map((x) => x.n) }]} {labels} einheit={t('rp.games')} hoehe={120} />
      </section>
      {#if wert.length}
        <section>
          <h3>{t('sp.wertung')}</h3>
          <MiniLines serien={wert.slice(0, FARBEN.length).map((w, i) => ({ name: w.c ? tempoName(w.c) : t('sp.wertung'), color: FARBEN[i], werte: mon.map((x) => x.wertung[w.c] ?? null) }))} {labels} hoehe={120} />
        </section>
      {/if}
    </div>
  {/if}

  {#if gegner.length}
    <section>
      <h3>{t('sp.gegner')}</h3>
      <table>
        <thead><tr><th>{t('sp.name')}</th><th class="z">{t('sp.partien')}</th><th>{t('sp.ergebnis')}</th></tr></thead>
        <tbody>{#each gegner as g (g.name)}<tr><td class="gn">{g.name}</td><td class="z">{g.partien}</td><td class="bk"><ErgebnisBalken b={g} /></td></tr>{/each}</tbody>
      </table>
    </section>
  {/if}
</div>

<style>
  .ueber { display: flex; flex-direction: column; gap: 32px; max-width: 900px; }
  .zwei { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
  section { min-width: 0; }
  h3 { font-size: 15px; margin: 0 0 8px; }
  .klein { font-size: 12.5px; color: var(--muted); font-weight: 400; }
  .leit + .neben { margin-bottom: 0; }
  .haupt { width: 100%; margin-top: 16px; padding: 12px; font-size: 16px; font-weight: 600; }
  .dich { display: flex; align-items: center; gap: 16px; }
  .dich .b { flex: 0 1 260px; }
  .er { display: flex; flex-direction: column; margin-top: 8px; }
  .er button { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; padding: 6px 4px; border: none; border-top: 1px solid var(--line); border-radius: 0; background: none; text-align: left; font-size: 13.5px; }
  .er button:first-child { border-top: none; }
  .er button:hover { background: var(--accent-soft); }
  .er .n { min-width: 0; overflow-wrap: anywhere; }
  .er .alle { color: var(--accent); }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th { text-align: left; font-size: 12px; color: var(--muted); padding: 3px 6px; }
  td { padding: 4px 6px; border-top: 1px solid var(--line); }
  .z { text-align: right; font-variant-numeric: tabular-nums; }
  .gn { overflow-wrap: anywhere; }
  .bk { width: 45%; }
  @media (max-width: 700px) { .zwei { grid-template-columns: 1fr; } .er button { padding: 10px 4px; } }
</style>

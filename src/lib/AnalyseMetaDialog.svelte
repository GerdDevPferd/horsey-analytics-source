<script lang="ts">
  // Analyse › Speichern/Ändern (Leon 14.12.): Name und Partiedaten (Veranstaltung, Spieler, Wertung, Ergebnis, Datum …).
  // Spielernamen und Veranstaltungen schlägt das Feld beim Tippen aus den bisherigen Analysen vor.
  import type { Meta } from './analysis';
  import { metaName } from './analysis';
  import { t } from './i18n.svelte';

  interface Props {
    titel: string;
    name: string;
    meta: Meta;
    spieler: string[];
    events: string[];
    orte: string[];
    onok: (name: string, meta: Meta) => void;
    onabbruch: () => void;
  }
  let { titel, name: name0, meta: meta0, spieler, events, orte, onok, onabbruch }: Props = $props();
  // svelte-ignore state_referenced_locally
  let name = $state(name0);
  // svelte-ignore state_referenced_locally
  let m = $state<Meta>({ ...meta0 });
  // svelte-ignore state_referenced_locally
  let nameVonHand = $state(!!name0 && name0 !== metaName(meta0));
  const vorschlag = $derived(metaName(m));
  let nameEl = $state<HTMLInputElement>();
  $effect(() => {
    setTimeout(() => nameEl?.select(), 60);
  });

  function ok() {
    const sauber: Meta = {};
    for (const [k, v] of Object.entries(m) as [keyof Meta, string][]) if (v?.trim()) (sauber as Record<string, string>)[k] = v.trim();
    onok((nameVonHand ? name : name || vorschlag).trim(), sauber);
  }
  function taste(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === 'Escape') onabbruch();
    else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
      e.preventDefault();
      ok();
    }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div class="bg" onmousedown={(e) => { if (e.target === e.currentTarget) onabbruch(); }} onkeydown={taste}>
  <div class="dlg panel" role="dialog" aria-label={titel}>
    <h3>{titel}</h3>
    <label class="voll">{t('am.name')}
      <input bind:this={nameEl} value={nameVonHand ? name : name || vorschlag} placeholder={vorschlag || t('am.namePh')} oninput={(e) => { name = e.currentTarget.value; nameVonHand = true; }} />
    </label>
    <div class="raster">
      <label>{t('am.event')}<input list="am-events" bind:value={m.event} placeholder={t('am.eventPh')} /></label>
      <label>{t('am.round')}<input bind:value={m.round} class="kurz" /></label>
      <label>{t('am.white')}<input list="am-spieler" bind:value={m.white} /></label>
      <label>{t('am.elo')}<input bind:value={m.whiteElo} inputmode="numeric" class="kurz" /></label>
      <label>{t('am.black')}<input list="am-spieler" bind:value={m.black} /></label>
      <label>{t('am.elo')}<input bind:value={m.blackElo} inputmode="numeric" class="kurz" /></label>
      <label>{t('am.date')}<input type="date" bind:value={m.date} /></label>
      <label>{t('am.result')}
        <select bind:value={m.result}>
          <option value={undefined}>–</option>
          <option value="1-0">1-0</option>
          <option value="1/2-1/2">½-½</option>
          <option value="0-1">0-1</option>
          <option value="*">{t('am.offen')}</option>
        </select>
      </label>
      <label>{t('am.site')}<input list="am-orte" bind:value={m.site} /></label>
      <label>{t('am.tc')}<input bind:value={m.timeControl} placeholder="90+30" class="kurz" /></label>
    </div>
    <label class="voll">{t('am.notiz')}<textarea rows="2" bind:value={m.notiz}></textarea></label>
    <datalist id="am-spieler">{#each spieler as s (s)}<option value={s}></option>{/each}</datalist>
    <datalist id="am-events">{#each events as s (s)}<option value={s}></option>{/each}</datalist>
    <datalist id="am-orte">{#each orte as s (s)}<option value={s}></option>{/each}</datalist>
    <div class="btns">
      <button class="primary" onclick={ok}>{t('am.ok')}</button>
      <button onclick={onabbruch}>{t('dlg.cancel')}</button>
    </div>
  </div>
</div>

<style>
  .bg {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.38);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dlg {
    width: min(520px, 94vw);
    max-height: 92vh;
    overflow: auto;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  h3 {
    margin: 0 0 2px;
    font-size: 16px;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
    color: var(--muted);
    min-width: 0;
  }
  input,
  select,
  textarea {
    font-size: 14px;
    color: var(--text);
    width: 100%;
    box-sizing: border-box;
  }
  .raster {
    display: grid;
    grid-template-columns: 1fr 90px;
    gap: 8px 10px;
  }
  .btns {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 4px;
  }
</style>

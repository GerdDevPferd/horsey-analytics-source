<script lang="ts">
  // Noch kein Repertoire (Leon 13.12., Einstieg in 30 Sekunden): statt „Ordner wählen“ zuerst der Weg über die
  // eigenen Partien, dann PGN-Dateien in den Browser laden; ein Ordner ist nur eine Möglichkeit unter mehreren.
  import { t } from './i18n.svelte';
  import { folder, chooseFolder, importieren } from './files.svelte';
  import { message } from './dialog.svelte';
  import { fehlerText } from './netz';
  import Einstieg from './Einstieg.svelte';

  /** sagt neuen Nutzern, was dieser Reiter kann, solange er leer ist (Leon 22.12.) */
  let { bereich }: { bereich?: 'trainer' | 'editor' | 'games' } = $props();

  async function laden(e: Event) {
    const inp = e.target as HTMLInputElement;
    const fs = [...(inp.files ?? [])];
    inp.value = '';
    if (fs.length) await importieren(fs).catch((x) => message(fehlerText(x)));
  }
</script>

<div class="kein-ordner">
  {#if bereich}<p class="wozu">{t(('ko.' + bereich) as never)}</p>{/if}
  <Einstieg kompakt pferd />
  <div class="panel oder">
    <h3>{t('ko.oder')}</h3>
    <div class="knoepfe">
      <label class="button">{t('ff.dateien')}<input type="file" multiple accept=".pgn" hidden onchange={laden} /></label>
      {#if folder.picker}
        <button onclick={chooseFolder} title={t('ed.intro')}>{t('ko.ordner')}</button>
      {:else}
        <label class="button">{t('ff.ordner')}<input type="file" webkitdirectory hidden onchange={laden} /></label>
        <button onclick={chooseFolder}>{t('ff.leer')}</button>
      {/if}
    </div>
    <p class="klein">{folder.picker ? t('ko.hinweisOrdner') : t('ff.hinweis')}</p>
  </div>
</div>

<style>
  .wozu {
    font-size: 17px;
    line-height: 1.45;
    margin: 0 0 16px;
  }
  .kein-ordner {
    max-width: 760px;
    margin: 0 auto;
    padding: 8px 0;
  }
  .oder h3 {
    margin: 0 0 8px;
    font-size: 15px;
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .klein {
    font-size: 12px;
    opacity: 0.75;
    margin: 8px 0 0;
  }
</style>

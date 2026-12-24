<script lang="ts">
  // Analyse › Werkzeug „Kommentar“ (Leon 14.12.): Text zum aktuellen Zug, landet im PGN in {} und im PDF;
  // „Diagramm im PDF“ merkt die Stellung für ein Stellungsdiagramm vor.
  import type { Knoten } from './analysis';
  import { t } from './i18n.svelte';

  let { node, zug, onaendern }: { node: Knoten; zug: string; onaendern: () => void } = $props();
  let el = $state<HTMLTextAreaElement>();
</script>

<section class="panel kom">
  <header>
    <h2>{t('ak.titel')}</h2>
    <span class="muted small">{zug}</span>
    <label class="dia" title={t('ak.diaT')}><input type="checkbox" checked={!!node.d} onchange={(e) => { if (e.currentTarget.checked) node.d = 1; else delete node.d; onaendern(); }} /> {t('ak.dia')}</label>
  </header>
  <textarea
    bind:this={el}
    rows="4"
    value={node.c ?? ''}
    placeholder={node.u ? t('ak.ph') : t('ak.phStart')}
    oninput={(e) => { const v = e.currentTarget.value; if (v.trim()) node.c = v; else delete node.c; onaendern(); }}
    onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Escape') el?.blur(); }}
  ></textarea>
</section>

<style>
  header {
    display: flex;
    gap: 8px;
    align-items: baseline;
    flex-wrap: wrap;
    margin-bottom: 8px;
  }
  h2 {
    font-size: 15px;
    margin: 0;
  }
  .dia {
    margin-left: auto;
    font-size: 12.5px;
    display: inline-flex;
    gap: 4px;
    align-items: center;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    font-family: inherit;
    font-size: 14px;
    line-height: 1.45;
    resize: vertical;
  }
  .small {
    font-size: 12px;
  }
</style>

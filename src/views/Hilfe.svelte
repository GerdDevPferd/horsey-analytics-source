<script lang="ts">
  // Reiter Hilfe wie seite_hilfe im alten Programm: links das Inhaltsverzeichnis, rechts alle Abschnitte untereinander.
  // Anker als #hilfe/<abschnitt>, damit die Hash-Navigation der App nicht wechselt.
  import { onMount, tick } from 'svelte';
  import { HILFE } from '../lib/hilfe';
  import { i18n, t } from '../lib/i18n.svelte';

  const teile = $derived(
    HILFE.map((x) => {
      const s = i18n.lang === 'en' ? x.en : x.de;
      return { a: x.a, t: s.t, h: s.h.replace(/href='#([a-z]+)'/g, "href='#hilfe/$1'") };
    }),
  );
  let ziel = $state('');

  async function springe() {
    const a = location.hash.split('/')[1] ?? '';
    ziel = a;
    await tick();
    const el = a ? document.getElementById('hl-' + a) : null;
    if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 12), behavior: 'smooth' });
  }
  onMount(springe);
</script>

<svelte:window onhashchange={springe} />

<div class="hw">
  <nav class="inhalt">
    <b>{t('nav.help')}</b>
    <ul>
      {#each teile as x (x.a)}
        <li><a href={'#hilfe/' + x.a} class:akt={ziel === x.a}>{x.t}</a></li>
      {/each}
    </ul>
  </nav>
  <div class="teile">
    {#each teile as x (x.a)}
      <section id={'hl-' + x.a} class:ziel={ziel === x.a}>
        <h2>{x.t}</h2>
        {@html x.h}
      </section>
    {/each}
  </div>
</div>

<style>
  .hw {
    display: flex;
    gap: 24px;
    max-width: 1100px;
    margin: 0 auto;
    padding: 16px 20px;
  }
  .inhalt {
    width: 210px;
    flex: none;
    position: sticky;
    top: 16px;
    align-self: flex-start;
    max-height: calc(100vh - 32px);
    overflow-y: auto;
  }
  .inhalt b {
    display: block;
    padding: 0 10px 6px;
  }
  .inhalt ul {
    list-style: none;
    padding: 0;
    margin: 0;
  }
  .inhalt a {
    display: block;
    padding: 5px 10px;
    border-radius: 6px;
    color: var(--text);
    text-decoration: none;
    font-size: 14px;
  }
  .inhalt a:hover,
  .inhalt a.akt {
    background: var(--line);
  }
  .teile {
    flex: 1;
    min-width: 0;
  }
  section {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 4px 20px 12px;
    margin-bottom: 16px;
    scroll-margin-top: 12px;
    line-height: 1.5;
  }
  section.ziel {
    box-shadow: 0 0 0 3px #9ab8ef;
  }
  section h2 {
    font-size: 17px;
    margin: 12px 0 6px;
  }
  section :global(li) {
    margin: 3px 0;
  }
  section :global(table.tasten-t) {
    border-collapse: collapse;
    margin: 6px 0 10px;
    width: 100%;
  }
  section :global(table.tasten-t th) {
    text-align: left;
    padding: 10px 6px 4px;
    font-size: 14px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.35);
  }
  section :global(table.tasten-t td) {
    padding: 3px 6px;
    vertical-align: top;
  }
  section :global(table.tasten-t td:first-child) {
    white-space: nowrap;
    width: 1%;
    padding-right: 18px;
  }
  section :global(td.klein) {
    font-size: 12px;
    color: var(--muted);
  }
  section :global(kbd) {
    display: inline-block;
    padding: 0 5px;
    border: 1px solid rgba(128, 128, 128, 0.5);
    border-bottom-width: 2px;
    border-radius: 4px;
    font: 12px Consolas, monospace;
    line-height: 18px;
  }
  @media (max-width: 760px) {
    .hw {
      flex-direction: column;
    }
    .inhalt {
      position: static;
      width: auto;
      max-height: none;
    }
  }
</style>

<script lang="ts">
  // Protokoll wie im alten Programm: Reiter „Protokoll“ (alle Ausgaben seit dem Start, Kopierknopf) und
  // „Daten & Listen“ (gespeicherte Listen mit Umfang, Quelle, Stand, Größe – Zurücksetzen legt sie beiseite).
  import { schritt } from '../lib/verlauf.svelte';
  import { t, i18n } from '../lib/i18n.svelte';
  import Icon from '../lib/Icon.svelte';
  import { protokoll } from '../lib/log.svelte';
  import { ask } from '../lib/dialog.svelte';
  import * as DL from '../lib/datenlisten';

  type Reiter = 'log' | 'daten';
  const fromHash = (): Reiter => (location.hash.startsWith('#log/daten') ? 'daten' : 'log');
  let reiter = $state<Reiter>(fromHash());
  function go(r: Reiter) {
    reiter = r;
    schritt(r === 'daten' ? '#log/daten' : '#log');
    if (r === 'daten') ladeListen();
  }

  let kopiert = $state('');
  async function kopieren() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(protokoll.text);
      ok = true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = protokoll.text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
      ta.remove();
    }
    kopiert = ok ? t('log.kopiert') : t('log.nichtKopiert');
    setTimeout(() => (kopiert = ''), 4000);
  }

  let logEl = $state<HTMLPreElement>();
  let unten = true;
  $effect.pre(() => {
    void protokoll.text;
    if (logEl) unten = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 20;
  });
  $effect(() => {
    void protokoll.text;
    if (logEl && unten) logEl.scrollTop = logEl.scrollHeight;
  });

  let zeilen = $state.raw<DL.Zeile[]>([]);
  let erledigt = $state<Record<string, string>>({});
  async function ladeListen() {
    zeilen = await DL.zeilen(i18n.lang === 'en');
  }
  if (fromHash() === 'daten') ladeListen();

  async function zuruecksetzen(z: DL.Zeile) {
    if ((await ask(t('log.zsFrage', { n: z.name }))) !== true) return;
    const f = await DL.zuruecksetzen(z.key);
    erledigt = { ...erledigt, [z.key]: f || t('log.zsOk') };
    await ladeListen();
  }
</script>

<svelte:window onhashchange={() => { if (location.hash.startsWith('#log') && fromHash() !== reiter) go(fromHash()); }} />

<div class="prot-tabs titelzeile">
  <button class:akt={reiter === 'log'} onclick={() => go('log')}>{t('log.tab')}</button>
  <button class:akt={reiter === 'daten'} onclick={() => go('daten')}>{t('log.daten')}</button>
</div>

{#if reiter === 'log'}
  <div class="leiste">
    <b>{t('log.tab')}</b><span class="klein">{t('log.hinweis')}</span>
    <button class="ik" style="margin-left:auto" title={t('log.kopieren')} aria-label={t('log.kopieren')} onclick={kopieren}><Icon name="copy" size={18} /></button>
    <span class="klein">{kopiert}</span>
    <a href="#feedback" class="klein">{t('fb.fehlerMelden')}</a>
  </div>
  <pre class="log" bind:this={logEl}>{protokoll.text}</pre>
{:else}
  <p class="klein">{t('log.dlHinweis')}</p>
  <table class="dl">
    <thead><tr><th>{t('log.liste')}</th><th>{t('log.umfang')}</th><th>{t('log.quelle')}</th><th>{t('log.stand')}</th><th>{t('log.groesse')}</th><th>{t('log.schluessel')}</th><th></th></tr></thead>
    <tbody>
      {#each zeilen as z (z.key)}
        <tr>
          <td><b>{z.name}</b></td>
          <td>{#if z.vorhanden}{z.umfang}{:else}<span class="klein">{t('log.keine')}</span>{/if}</td>
          <td class="klein">{z.quelle}</td>
          <td>{z.stand}</td>
          <td class="klein">{z.groesse}</td>
          <td class="klein">{z.schluessel.join(', ')}</td>
          <td>
            {#if z.zs}<button disabled={!z.vorhanden || !!erledigt[z.key]} onclick={() => zuruecksetzen(z)}>{erledigt[z.key] ? erledigt[z.key] : t('log.zs')}</button>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/if}

<style>
  .prot-tabs { display: flex; gap: 4px; border-bottom: 2px solid var(--line); margin: -8px 0 10px; }
  .prot-tabs button { padding: 5px 12px; border-radius: 7px 7px 0 0; border: none; background: rgba(128, 128, 128, 0.15); font-weight: 600; font-size: 13px; color: inherit; }
  .prot-tabs button.akt { background: rgba(128, 128, 128, 0.32); }
  .leiste { display: flex; gap: 10px; align-items: center; margin-bottom: 8px; }
  .klein { font-size: 12.5px; color: var(--muted); }
  pre.log { height: calc(var(--vh) - 130px); margin: 0; overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 10px; font-size: 12.5px; white-space: pre-wrap; }
  table.dl { border-collapse: collapse; width: 100%; font-size: 13px; }
  table.dl th, table.dl td { text-align: left; padding: 5px 8px; border-bottom: 1px solid rgba(128, 128, 128, 0.25); vertical-align: top; }
  table.dl th { font-size: 12px; color: var(--muted); font-weight: 600; }
</style>

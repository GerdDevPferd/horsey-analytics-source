<script lang="ts">
  // Anwendungsprofile wählen (Leon 14.12.): Basis immer, Profile dazu, „Alles“ für jede Funktion.
  // Steht im Menü unten links, in den Optionen und im Willkommens-Ablauf.
  import { modus, setProfil, PROFILE, type Profil } from './modus.svelte';
  import { t } from './i18n.svelte';

  let { gross = false }: { gross?: boolean } = $props();
  const NAME: Record<Profil, string> = { eroeffnungen: 'pf.eroeffnungen', lernen: 'pf.lernen', vorbereiten: 'pf.vorbereiten', alles: 'pf.alles' };
</script>

<div class="pw" class:gross>
  <div class="basis"><span class="haken">✓</span><span><b>{t('pf.basis')}</b><small>{t('pf.basisT')}</small></span></div>
  {#each PROFILE as p (p)}
    <label class:alles={p === 'alles'}>
      <input type="checkbox" checked={modus.profile.includes(p)} onchange={(e) => setProfil(p, e.currentTarget.checked)} />
      <span><b>{t(NAME[p] as never)}</b><small>{t((NAME[p] + 'T') as never)}</small></span>
    </label>
  {/each}
</div>

<style>
  .pw {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-size: 13px;
  }
  .pw.gross {
    gap: 10px;
    font-size: 15px;
  }
  label,
  .basis {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    cursor: pointer;
    padding: 4px 6px;
    border-radius: 6px;
  }
  .basis {
    cursor: default;
    opacity: 0.85;
  }
  label:hover {
    background: var(--accent-soft);
  }
  .gross label,
  .gross .basis {
    border: 1px solid var(--line);
    padding: 8px 10px;
  }
  .haken {
    width: 16px;
    text-align: center;
    color: var(--accent);
    font-weight: 700;
  }
  input {
    margin-top: 2px;
  }
  span {
    display: flex;
    flex-direction: column;
  }
  small {
    color: var(--muted);
    font-size: 0.86em;
    line-height: 1.35;
  }
  .alles {
    margin-top: 2px;
    border-top: 1px dashed var(--line);
    padding-top: 7px;
  }
</style>

<!-- Auswahlliste der Rule-Bot-Stufen, nach den vier Bereichen gruppiert (steht in einem <select>) -->
<script lang="ts">
  import * as RG from '../../packages/regel-engine/src/index';
  import { BEREICH_FARBE } from './regelErklaerung';

  let { sprache, elo = false }: { sprache: RG.Sprache; elo?: boolean } = $props();
</script>

{#each RG.BEREICHE as b (b.id)}
  <optgroup label="{b.von}–{b.bis} · {RG.bereichName(b.id, sprache)}" style:--f={BEREICH_FARBE[b.id]}>
    {#each RG.STUFEN.slice(b.von - 1, b.bis) as s (s.nr)}<option value={s.nr}>{s.nr} · {RG.stufeName(s.nr, sprache)}{elo ? ` (${s.grob ? '~' : '≈'}${s.elo})` : ''}</option>{/each}
  </optgroup>
{/each}

<style>
  optgroup { color: color-mix(in srgb, var(--f) 65%, var(--text)); }
  option { color: var(--text); }
</style>

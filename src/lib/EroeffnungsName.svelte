<script lang="ts">
  // Eröffnungsname unter der Linie (Leon 22.12.): der tiefste bekannte Name, wie auf Lichess auch bei Zugumstellungen.
  import { parseFen } from 'chessops/fen';
  import { Chess } from 'chessops/chess';
  import { parseSan } from 'chessops/san';
  import { parseUci } from 'chessops/util';
  import { epd } from './trainer';
  import { ecoVon } from './eroeffnungsTabelle';

  let { zuege, start }: { /** UCI oder SAN */ zuege: string[]; /** FEN; fehlt = Grundstellung */ start?: string } = $props();
  let name = $state('');
  // als Text, damit gleiche Züge in einer neuen Liste nichts neu suchen
  const schluessel = $derived(zuege.slice(0, 40).join(' '));
  $effect(() => {
    let weg = false;
    const setup = start ? parseFen(start) : null;
    const gebaut = setup?.isOk ? Chess.fromSetup(setup.value) : null;
    const pos = gebaut?.isOk ? gebaut.value : Chess.default();
    const epds: string[] = [];
    for (const z of schluessel.split(' ').filter(Boolean)) {
      const m = parseUci(z) ?? parseSan(pos, z);
      if (!m || !pos.isLegal(m)) break;
      pos.play(m);
      epds.push(epd(pos));
    }
    ecoVon(epds).then((e) => {
      if (!weg) name = e ? `${e.eco} ${e.name}` : '';
    });
    return () => (weg = true);
  });
</script>

{#if name}<div class="ename muted" title={name}>{name}</div>{/if}

<style>
  .ename {
    font-size: 12px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
</style>

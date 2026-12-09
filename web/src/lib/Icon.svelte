<script lang="ts">
  // Symbole für Steuerknöpfe (Leon, 09.12.: Steuerknöpfe nur als Symbole, Text im Tooltip).
  const P: Record<string, string> = {
    first: 'M6 5v14M18 6l-8 6 8 6z',
    prev: 'M16 6l-8 6 8 6z',
    next: 'M8 6l8 6-8 6z',
    last: 'M18 5v14M6 6l8 6-8 6z',
    flip: 'M7 20V4M4 7l3-3 3 3M17 4v16M14 17l3 3 3-3',
    undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
    main: 'M12 3.5l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.4l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z',
    up: 'M12 19V5M5 12l7-7 7 7',
    del: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
    save: 'M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm2 0v5h8V3M7 21v-7h10v7',
    trans: 'M4 8h14l-3-3M20 16H6l3 3',
  };
  let { name }: { name: string } = $props();
</script>

<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={P[name] ?? ''} fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" /></svg>

<style>
  .icon { width: 16px; height: 16px; display: block; }
</style>

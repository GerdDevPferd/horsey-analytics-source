<script lang="ts" module>
  /** Platz als Anteil am freien Raum (0 = links/oben, 1 = rechts/unten), passt so auch nach dem Drehen des Handys */
  export interface Ort {
    x: number;
    y: number;
  }
</script>

<script lang="ts">
  // Ziehbares Fenster über der Buchseite (Leon 30.12.). Ziehen lässt es sich an allem mit der Klasse „ziehbar“;
  // Knöpfe darin bleiben Knöpfe, solange der Finger sich nicht bewegt.
  import { tick, type Snippet } from 'svelte';

  interface Props {
    ort: Ort;
    breite: string;
    /** verdeckte Höhe am unteren und oberen Rand der Fläche, damit die Seite darunter weiter rollen kann */
    onverdeckt?: (oben: number, unten: number) => void;
    children: Snippet;
  }
  let { ort = $bindable(), breite, onverdeckt, children }: Props = $props();
  let [W, H, w, h] = $state([0, 0, 0, 0]);
  const x = $derived(Math.max(0, W - w) * ort.x);
  const y = $derived(Math.max(0, H - h) * ort.y);
  $effect(() => {
    if (W && h) onverdeckt?.(ort.y < 0.5 ? y + h : 0, ort.y < 0.5 ? 0 : H - y);
    void x;
    // Chessground merkt sich die Lage des Bretts und vergisst sie nur beim Scrollen
    tick().then(() => document.dispatchEvent(new Event('scroll')));
  });

  let gezogen = false;
  function runter(e: PointerEvent) {
    gezogen = false;
    if (e.button || !(e.target as Element).closest('.ziehbar')) return;
    const el = e.currentTarget as HTMLElement;
    const [x0, y0, l0, o0] = [e.clientX, e.clientY, x, y];
    el.onpointermove = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const [dx, dy] = [ev.clientX - x0, ev.clientY - y0];
      if (!gezogen) {
        if (Math.hypot(dx, dy) < 6) return;
        gezogen = true;
        el.setPointerCapture(e.pointerId);
      }
      const anteil = (v: number, frei: number, sonst: number) => (frei > 0 ? Math.min(1, Math.max(0, v / frei)) : sonst);
      ort = { x: anteil(l0 + dx, W - w, ort.x), y: anteil(o0 + dy, H - h, ort.y) };
    };
    el.onpointerup = el.onpointercancel = () => (el.onpointermove = el.onpointerup = el.onpointercancel = null);
  }
  function klick(e: MouseEvent) {
    // der Klick am Ende des Ziehens gehört keinem Knopf
    if (gezogen) e.stopPropagation();
    gezogen = false;
  }
</script>

<div class="feld" bind:clientWidth={W} bind:clientHeight={H}>
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div class="schwebt" style:left="{x}px" style:top="{y}px" style:width={breite} style:visibility={h ? 'visible' : 'hidden'} bind:offsetWidth={w} bind:offsetHeight={h} onpointerdown={runter} onclickcapture={klick}>{@render children()}</div>
</div>

<style>
  .feld {
    position: fixed;
    z-index: 100;
    top: calc(4px + env(safe-area-inset-top, 0px));
    bottom: calc(60px + env(safe-area-inset-bottom, 0px));
    left: calc(4px + env(safe-area-inset-left, 0px));
    right: calc(4px + env(safe-area-inset-right, 0px));
    pointer-events: none;
  }
  .schwebt {
    position: absolute;
    box-sizing: border-box;
    max-width: 100%;
    max-height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    pointer-events: auto;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
    user-select: none;
    -webkit-user-select: none;
  }
  .schwebt :global(.ziehbar) {
    touch-action: none;
    cursor: grab;
  }
</style>

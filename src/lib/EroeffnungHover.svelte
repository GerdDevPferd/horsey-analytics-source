<script lang="ts">
  // Eröffnungsname, der beim Überfahren mit der Maus die früheste Stellung der Eröffnung zeigt (Leon 25.12.).
  import type { Position } from 'chessops/chess';
  import { eroeffnungsStellung } from './eroeffnungsBrett';
  import { eroeffnungsTabelle } from './eroeffnungsTabelle';
  import type { Color, GameEntry } from './games';
  import MiniBrett from './MiniBrett.svelte';

  interface Props {
    /** Name aus der Lichess-Liste, ohne „(übrige)“ */
    name: string;
    farbe: Color;
    /** Partien der Eröffnung; erst beim ersten Zeigen gefragt */
    partien: () => GameEntry[];
    text: string;
  }
  let { name, farbe, partien, text }: Props = $props();

  const SEITE = 208;
  let pos = $state.raw<Position | null>(null);
  let ort = $state<{ x: number; y: number } | null>(null);
  let fuer = '';
  let drauf = false;

  async function zeigen(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    drauf = true;
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const k = `${farbe}|${name}`;
    if (fuer !== k) {
      // ohne Netz beim ersten Mal gibt es die Liste nicht: dann die gemeinsame Stellung der Partien
      const tab = await eroeffnungsTabelle().catch(() => ({}));
      pos = eroeffnungsStellung(name, partien().map((g) => g.moves), tab);
      fuer = k;
    }
    if (!drauf) return;
    // neben der Ansicht, wenn dort Platz ist, damit nichts verdeckt wird; sonst unter oder über dem Namen
    const rand = (el.closest('.bericht-tab')?.getBoundingClientRect().right ?? innerWidth) + 8;
    const unten = r.bottom + 8 + SEITE <= innerHeight;
    if (rand + SEITE + 8 <= innerWidth) ort = { x: rand, y: Math.max(8, Math.min(r.top, innerHeight - SEITE - 8)) };
    else ort = { x: Math.max(8, Math.min(r.left, innerWidth - SEITE - 8)), y: unten ? r.bottom + 8 : Math.max(8, r.top - SEITE - 8) };
  }
  function weg() {
    drauf = false;
    ort = null;
  }
</script>

<svelte:window onscrollcapture={weg} />
<!-- leerer title: sonst legt sich der Hinweis der Zeile über das Brett -->
<span class="name" role="presentation" title="" onpointerenter={zeigen} onpointerleave={weg}>{text}{#if ort && pos}<span class="brett" style:left="{ort.x}px" style:top="{ort.y}px" style:width="{SEITE}px" style:height="{SEITE}px"><MiniBrett {pos} orientation={farbe} /></span>{/if}</span>

<style>
  .name:hover {
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
  .brett {
    position: fixed;
    z-index: 60;
    display: block;
    border-radius: 3px;
    box-shadow: 0 4px 16px rgb(0 0 0 / 35%);
    pointer-events: none;
  }
</style>

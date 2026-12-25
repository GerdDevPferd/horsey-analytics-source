<script lang="ts">
  // Das Logo-Pferd in Bewegung (Leon 25.12.): kurz, still, abschaltbar (Optionen › Darstellung). Rechnet nur, solange
  // es sich bewegt. Wer im System weniger Bewegung eingestellt hat, sieht die Endhaltung. Farbe = Textfarbe, Auge --auge.
  import { onMount, untrack } from 'svelte';
  import * as P from './pferd';
  import { opt } from './options.svelte';

  interface Props {
    art: P.Auftritt;
    /** Höhe in px */
    h: number;
    /** Sprung: Mitte links und rechts, von der linken Kante aus */
    von?: number;
    bis?: number;
    /** schauen: Kopf zum Eingabefeld senken */
    runter?: boolean;
    onende?: () => void;
  }
  let { art, h, von = 0, bis = 0, runter = false, onende }: Props = $props();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let t = $state(0);
  /** folgt `runter` weich */
  let senken = $state(0);
  const z = $derived.by<P.Haltung>(() => {
    if (art === 'sprung') return P.sprung(t, von, bis);
    if (art !== 'schauen') return P[art](t);
    const s = P.schauen(t);
    return { ...s, hals: s.hals! + 0.36 * senken, nick: s.nick! + 0.12 * senken };
  });
  const b = $derived(P.zeichne(h, z));

  onMount(() => {
    if (still && art === 'sprung') onende?.();
  });
  $effect(() => {
    const dauer = P.DAUER[art];
    const ziel = runter ? 1 : 0;
    if (still) {
      t = art === 'trab' ? 0 : dauer;
      senken = ziel;
      return;
    }
    let vorher = 0;
    let id = requestAnimationFrame(function bild(jetzt) {
      // nach einer Pause (Fenster im Hintergrund) nicht springen
      const dt = vorher ? Math.min(0.05, (jetzt - vorher) / 1000) : 0;
      vorher = jetzt;
      t = Math.min(dauer, t + dt);
      senken += Math.max(-dt * 4, Math.min(dt * 4, ziel - senken));
      if (t < dauer || senken !== ziel) id = requestAnimationFrame(bild);
      else if (art === 'sprung') onende?.();
    });
    return () => cancelAnimationFrame(id);
  });
  // anderer Auftritt: von vorn
  let zuletzt = untrack(() => art);
  $effect.pre(() => {
    if (art !== zuletzt) {
      zuletzt = art;
      t = 0;
    }
  });

  // Wiese: feste Halme, an der Fressstelle etwas kürzer
  const halm = (x: number, y: number, hoch: number, neig: number, b: number) =>
    `M${x - b / 2} ${y}Q${x + neig * 0.3} ${y - hoch * 0.6} ${x + neig} ${y - hoch}Q${x + neig * 0.3 + b} ${y - hoch * 0.5} ${x + b} ${y}Z`;
  const wiese = $derived(
    Array.from({ length: 34 }, (_, i) => {
      const r = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1;
      const x = h * (-1.25 + i * 0.064 + r * 0.03);
      return halm(x, 0, h * (0.09 + 0.1 * r) * (Math.abs(x + h * 0.55) < h * 0.14 ? 0.6 : 1), h * (r - 0.5) * 0.06, h * 0.021);
    }).join(''),
  );
  const imMaul = $derived(!z.halm || z.halm < 0.02 ? '' : halm(b.maul[0], b.maul[1], -h * 0.13 * z.halm, -h * 0.05, h * 0.021) + halm(b.maul[0] + h * 0.03, b.maul[1], -h * 0.1 * z.halm, h * 0.04, h * 0.021));
</script>

{#if opt.pferd && !(still && art === 'sprung')}
  <svg class="pferd {art}" style:height="{h}px" aria-hidden="true">
    <g transform="translate(0 {h})">
    <path d={b.d} />
    <ellipse class="auge" cx={b.auge.x} cy={b.auge.y} rx={b.auge.rx} ry={b.auge.ry} transform="rotate({b.auge.dreh} {b.auge.x} {b.auge.y})" />
    {#if art === 'grasen'}<path class="gras" d={wiese + imMaul} />{/if}
    </g>
  </svg>
{/if}

<style>
  /* Nullpunkt unten links; was unter den Boden ragt, ist abgeschnitten (Auftauchen, Verschwinden) */
  .pferd {
    display: block;
    width: 1px;
    overflow: visible;
    pointer-events: none;
    fill: currentColor;
    clip-path: inset(-200vh -200vw 0 -200vw);
  }
  .auge {
    fill: var(--auge, var(--bg));
  }
  .gras {
    fill: #5f9a45;
  }
</style>

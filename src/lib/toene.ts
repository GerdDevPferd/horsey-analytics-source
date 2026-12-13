// Zugtöne (Idee aus En Croissant). Freie Lichess-Sätze von Enigmahack (AGPLv3+, public/licenses/lichess-sounds.txt);
// der Lichess-Standardsatz ist nicht frei und deshalb nicht dabei. Dazu (Leon 13.12.): „Holz“ aus Kenneys
// Impact Sounds (CC0, public/licenses/kenney-sounds.txt) und „Brett“, ein eigener Satz, der im Browser erzeugt wird.
import { opt } from './options.svelte';

export const TON_SAETZE = ['aus', 'brett', 'kenney', 'sfx', 'nes', 'piano', 'futuristic'] as const;
export type TonArt = 'Move' | 'Capture' | 'Check';

const cache = new Map<string, HTMLAudioElement>();
let zuletzt = 0;

/** Ton abspielen; satz/lautstaerke nur für die Vorschau in den Optionen */
export function ton(art: TonArt, satz = opt.ton_satz, lautstaerke = opt.ton_lautstaerke) {
  if (!satz || satz === 'aus' || lautstaerke <= 0) return;
  const jetzt = performance.now();
  if (jetzt - zuletzt < 40) return; // mehrere Bretter / schnelles Blättern: nicht stapeln
  zuletzt = jetzt;
  if (satz === 'brett') return brettTon(art, Math.max(0, Math.min(1, lautstaerke / 100)));
  const url = `${import.meta.env.BASE_URL}sound/${satz}/${art}.mp3`;
  let a = cache.get(url);
  if (!a) {
    a = new Audio(url);
    a.preload = 'auto';
    cache.set(url, a);
  }
  a.volume = Math.max(0, Math.min(1, lautstaerke / 100));
  a.currentTime = 0;
  a.play().catch(() => {});
}

// ---------------- eigener Satz „Brett“: Holzklick aus gefiltertem Rauschen und einem kurzen tiefen Anschlag
let ctx: AudioContext | null = null;
let rauschen: AudioBuffer | null = null;
function klick(c: AudioContext, t0: number, laut: number, freq: number, tief: number, dauer: number) {
  if (!rauschen) {
    rauschen = c.createBuffer(1, Math.round(c.sampleRate * 0.12), c.sampleRate);
    const d = rauschen.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.012));
  }
  // Holz: Rauschen durch zwei Bandpässe (Resonanz des Bretts)
  const q = c.createBufferSource();
  q.buffer = rauschen;
  const b1 = c.createBiquadFilter();
  b1.type = 'bandpass';
  b1.frequency.value = freq;
  b1.Q.value = 6;
  const b2 = c.createBiquadFilter();
  b2.type = 'bandpass';
  b2.frequency.value = freq * 2.7;
  b2.Q.value = 9;
  const g = c.createGain();
  g.gain.setValueAtTime(laut * 1.6, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dauer);
  q.connect(b1).connect(g);
  q.connect(b2).connect(g);
  g.connect(c.destination);
  q.start(t0);
  q.stop(t0 + dauer + 0.02);
  // tiefer Anschlag (Figur setzt auf)
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(tief, t0);
  o.frequency.exponentialRampToValueAtTime(tief * 0.6, t0 + 0.05);
  const og = c.createGain();
  og.gain.setValueAtTime(laut * 0.5, t0);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.06);
  o.connect(og).connect(c.destination);
  o.start(t0);
  o.stop(t0 + 0.08);
}
function brettTon(art: TonArt, laut: number) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t0 = ctx.currentTime + 0.005;
    if (art === 'Move') klick(ctx, t0, laut, 1400, 170, 0.07);
    else if (art === 'Capture') {
      // zwei Figuren: kurzer Doppelklick, tiefer und kräftiger
      klick(ctx, t0, laut * 0.8, 1100, 140, 0.06);
      klick(ctx, t0 + 0.045, laut, 950, 120, 0.09);
    } else {
      // Schach: Klick und ein kurzer heller Ton
      klick(ctx, t0, laut, 1400, 170, 0.07);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 1320;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(laut * 0.25, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(t0 + 0.03);
      o.stop(t0 + 0.27);
    }
  } catch {
    /* kein Audio */
  }
}

// Regelblatt als PDF: jede Regel steht darauf, die fett gesetzten Stellen gibt es im Regeltext, jede Stufe lässt sich ablesen.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blattFuerStufe, STUFEN } from '../packages/regel-engine/src/engine';
import { blattText } from '../packages/regel-engine/src/texte';
import { SPIELEN_HILFE } from '../src/lib/regelErklaerung';
import { DATEI, EINFACH_BIS, FETT, regelblattHtml, zeilen } from '../scripts/regelblatt';

describe('Regelblatt als PDF', () => {
  it('ergibt für jede Stufe genau die Regeln der App in derselben Reihenfolge', () => {
    for (const s of STUFEN) for (const bis of s.nr <= EINFACH_BIS ? [EINFACH_BIS, STUFEN.length] : [STUFEN.length]) {
      const soll = blattFuerStufe(s.nr).map((b) => b.id).filter((id) => !id.startsWith('allgemein'));
      expect(zeilen(bis).filter((z) => z.stufen.includes(s.nr)).map((z) => z.id)).toEqual(soll);
    }
  });

  it('kennt nur zusammenhängende Stufen je Zeile („3–4“ oder „ab 5“)', () => {
    for (const z of zeilen()) expect(z.stufen.at(-1)! - z.stufen[0] + 1, z.id).toBe(z.stufen.length);
  });

  it('setzt nur Stellen fett, die im Regeltext vorkommen, und hebt in jeder Hauptzeile etwas hervor', () => {
    for (const l of ['de', 'en'] as const) {
      for (const [id, fett] of Object.entries(FETT[l])) expect(blattText(id, STUFEN.length, l), id).toContain(fett);
      const haupt = regelblattHtml('voll', l).match(/<div class="z b\d">.*?<\/p>/g)!;
      expect(haupt.filter((x) => !x.includes('<b>'))).toEqual([]);
    }
  });

  it('liegt in der App in der Fassung der aktuellen Regeln und ist in der Hilfe verlinkt', () => {
    const stand = createHash('sha256');
    for (const l of ['de', 'en'] as const) for (const f of ['einfach', 'voll'] as const) {
      stand.update(regelblattHtml(f, l));
      expect(fs.existsSync('public/rulesheets/' + DATEI[l][f])).toBe(true);
      expect(SPIELEN_HILFE[l].h).toContain(`href="rulesheets/${DATEI[l][f]}" download`);
    }
    expect(fs.readFileSync('public/rulesheets/stand.txt', 'utf8').trim(), 'Regeln, Texte oder Ratings geändert: node scripts/regelblatt_pdf.mjs ausführen').toBe(stand.digest('hex'));
  });
});

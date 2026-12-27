import { describe, expect, it } from 'vitest';
import { umbruch, winAnsi } from '../src/lib/druckPdf';

describe('PDF-Datei fürs iPhone', () => {
  it('Umlaute, Striche und Anführungszeichen stehen in der Schrift, Figurinen nicht', () => {
    expect(winAnsi('ä„–…½')).toEqual([0xe4, 0x84, 0x96, 0x85, 0xbd]);
    expect(winAnsi('♘f3')).toBeNull();
    expect(winAnsi('Kovačević')).toBeNull();
  });
  it('schneidet keinen Block durch und hält Überschriften beim Text', () => {
    const zeilen = Array.from({ length: 12 }, (_, i) => ({ oben: i * 10, unten: i * 10 + 9 }));
    expect(umbruch(zeilen, 50)).toEqual([0, 50, 100]);
    expect(umbruch([{ oben: 0, unten: 30 }, { oben: 30, unten: 40, danach: 20 }, { oben: 40, unten: 60 }], 50)).toEqual([0, 30]);
    expect(umbruch([{ oben: 0, unten: 5 }, { oben: 10, unten: 15, neu: true }], 50)).toEqual([0, 10]);
  });
});

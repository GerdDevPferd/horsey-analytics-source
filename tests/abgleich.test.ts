// Abgleich zwischen zwei Geräten: keine Änderung geht still verloren, Gelöschtes bleibt gelöscht (Prüfung vom 30.12.)
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/options.svelte', () => ({ opt: {} }));
type Wert = unknown;
const kv = vi.hoisted(() => new Map<string, unknown>());
const kopie = (v: Wert) => (v && typeof v === 'object' && !('kind' in v) ? structuredClone(v) : v);
vi.mock('../src/lib/db', () => ({
  get: async (k: string) => kopie(kv.get(k)),
  set: async (k: string, v: Wert) => void kv.set(k, kopie(v)),
  del: async (k: string) => void kv.delete(k),
  entries: async () => [...kv].filter(([, v]) => !(v as { kind?: string })?.kind),
  aendern: async (k: string, f: (x: Wert) => Wert) => void kv.set(k, f(kopie(kv.get(k)))),
  profilWert: async (_: string, k: string) => kv.get(k),
  GLOBAL: new Set(),
}));

// ---- nachgebauter Ordner auf der Festplatte
let uhr = 1;
class Datei {
  kind = 'file';
  data = new Uint8Array();
  zeit = 0;
  constructor(public name: string) {}
  async getFile() {
    return new File([this.data], this.name, { lastModified: this.zeit });
  }
  async createWritable() {
    let neu = new Uint8Array();
    return {
      write: async (x: string | ArrayBuffer | Uint8Array) => void (neu = typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x as ArrayBuffer)),
      close: async () => {
        this.data = neu;
        this.zeit = ++uhr;
      },
    };
  }
}
class Ordner {
  kind = 'directory';
  k = new Map<string, Ordner | Datei>();
  constructor(public name: string) {}
  private holen(n: string, neu: () => Ordner | Datei, create?: boolean) {
    if (!this.k.has(n)) {
      if (!create) throw new DOMException(n, 'NotFoundError');
      this.k.set(n, neu());
    }
    return this.k.get(n);
  }
  async getDirectoryHandle(n: string, o?: { create?: boolean }) {
    return this.holen(n, () => new Ordner(n), o?.create) as Ordner;
  }
  async getFileHandle(n: string, o?: { create?: boolean }) {
    return this.holen(n, () => new Datei(n), o?.create) as Datei;
  }
  async removeEntry(n: string) {
    this.k.delete(n);
  }
  async isSameEntry(o: unknown) {
    return o === this;
  }
  async *entries() {
    yield* [...this.k];
  }
  [Symbol.asyncIterator]() {
    return this.entries();
  }
}
const text = (d: Ordner | Datei) => new TextDecoder().decode((d as Datei).data);
async function schreib(d: Ordner, pfad: string, t: string) {
  const teile = pfad.split('/');
  const n = teile.pop()!;
  for (const x of teile) d = await d.getDirectoryHandle(x, { create: true });
  const w = await (await d.getFileHandle(n, { create: true })).createWritable();
  await w.write(t);
  await w.close();
}
const alle = (d: Ordner, p = ''): Record<string, string> =>
  Object.assign({}, ...[...d.k].map(([n, h]) => (h instanceof Ordner ? alle(h, p + n + '/') : { [p + n]: text(h) })));
const sicherungen = (d: Ordner) => Object.values(alle((d.k.get('Web-Backups') as Ordner) ?? new Ordner('')));

let rep: Ordner;
let waehlen: Ordner;
type AB = typeof import('../src/lib/abgleich');
type FI = typeof import('../src/lib/files.svelte');
let A: AB;
let F: FI;
async function neuStarten() {
  vi.resetModules();
  A = await import('../src/lib/abgleich');
  F = await import('../src/lib/files.svelte');
  await F.initFolder();
}
const fremd = (p: Awaited<ReturnType<AB['paketBauen']>>, mehr = {}) => ({ ...p, id: crypto.randomUUID(), geraet: 'Handy', db: [], ...mehr });
async function bearbeiten(name: string, t: string) {
  const f = F.folder.files.find((x) => x.path === name)!;
  await F.writeFile(f, t, (await F.readFile(f)).lastModified);
}

beforeEach(async () => {
  kv.clear();
  rep = waehlen = new Ordner('Rep');
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('showDirectoryPicker', async () => waehlen);
  await neuStarten();
});

describe('Repertoire-Dateien', () => {
  const gemeinsam = async (t: string) => {
    await schreib(rep, 'Weiß.pgn', t);
    await F.chooseFolder();
    const p = await A.paketBauen();
    await A.paketAngekommen(p);
    return p;
  };
  it('eine Änderung überlebt ein gescheitertes Hochladen', async () => {
    const handy = fremd(await gemeinsam('v1'));
    await A.paketAnwenden(handy);
    await bearbeiten('Weiß.pgn', 'v2');
    for (let i = 0; i < 2; i++) {
      const b = await A.paketAnwenden(handy);
      expect(b.dateienAktualisiert + b.konflikte.length).toBe(0);
      await A.paketBauen(); // Hochladen scheitert
    }
    expect(alle(rep)['Weiß.pgn']).toBe('v2');
  });
  it('gesperrter Ordner: die Dateien in Drive gehen unverändert weiter und kommen an, sobald er offen ist', async () => {
    const p = await gemeinsam('v1');
    const handy = fremd(p, { dateien: [{ ...p.dateien[0], text: 'vom Handy', hash: 'anders' }] });
    F.folder.status = 'needs-permission'; // wie nach einem Neustart vor der Freigabe
    await A.paketAnwenden(handy);
    const eigenes = await A.paketBauen(handy);
    await A.paketAngekommen(eigenes);
    expect(eigenes).toMatchObject({ durchgereicht: true, dateien: handy.dateien });
    expect(alle(rep)).toEqual({ 'Weiß.pgn': 'v1' });
    expect(F.folder.intern).toBe(false);
    F.folder.status = 'ready';
    const b = await A.paketAnwenden(eigenes, true);
    expect(b).toMatchObject({ dateienAktualisiert: 1, konflikte: [] });
    expect(alle(rep)['Weiß.pgn']).toBe('vom Handy');
  });
  it('weist Pakete mit Pfaden außerhalb des Ordners ab und lässt kaputte Analysen weg', async () => {
    const p = await gemeinsam('v1');
    const lesen = (x: object) => A.paketLesen(new File([JSON.stringify({ ...p, ...x })], 'p.json'));
    for (const pfad of ['../raus.pgn', 'a/../../b.pgn', '/x.pgn', 'a\\b.pgn', 'x.exe', 5]) await expect(lesen({ dateien: [{ pfad, text: 'x', hash: 'x' }] })).rejects.toThrow('format');
    expect((await lesen({})).dateien).toHaveLength(1);
    kv.delete('analyses');
    await A.paketAnwenden(fremd(p, { db: [['analyses', [{ kaputt: 1 }, { id: 'a', zeit: 1, knoten: [{ f: 'x', k: [] }] }]], ['trainer', { karten: 5 }]] }));
    expect((kv.get('analyses') as { id: string }[]).map((x) => x.id)).toEqual(['a']);
    expect(kv.get('trainer')).toBeUndefined();
  });
  it('eine Änderung überlebt, wenn das andere Gerät zugleich hochlädt', async () => {
    const jetzt = vi.spyOn(Date, 'now').mockReturnValue(1e12); // beide Pakete in derselben Millisekunde
    const vorher = await gemeinsam('v1');
    const erst = fremd(vorher);
    await A.paketAnwenden(erst);
    await bearbeiten('Weiß.pgn', 'v2');
    await A.paketAngekommen(await A.paketBauen());
    await A.paketAnwenden(fremd(vorher)); // ohne Kenntnis unseres letzten Pakets
    jetzt.mockRestore();
    expect(alle(rep)['Weiß.pgn']).toBe('v2');
  });
  it('übernimmt, was nur drüben geändert wurde, und sichert vorher', async () => {
    await gemeinsam('v1');
    await bearbeiten('Weiß.pgn', 'v2');
    const p = await A.paketBauen();
    await A.paketAngekommen(p);
    const b = await A.paketAnwenden(fremd(p, { dateien: [{ ...p.dateien[0], text: 'v3', hash: 'anders' }] }));
    expect(b).toMatchObject({ dateienAktualisiert: 1, konflikte: [] });
    expect(alle(rep)['Weiß.pgn']).toBe('v3');
    expect(sicherungen(rep)).toEqual(expect.arrayContaining(['v2']));
  });
  it('auf beiden geändert: das Paket gewinnt, die eigene Fassung ist gesichert', async () => {
    const p = await gemeinsam('v1');
    await bearbeiten('Weiß.pgn', 'meins');
    const b = await A.paketAnwenden(fremd(p, { dateien: [{ ...p.dateien[0], text: 'deins', hash: 'anders' }] }));
    expect(b.konflikte).toEqual(['Weiß.pgn']);
    expect(sicherungen(rep)).toContain('meins');
  });
  it('hier Gelöschtes wird weitergegeben, auch nach einem gescheiterten Hochladen', async () => {
    const p = await gemeinsam('v1');
    await rep.removeEntry('Weiß.pgn');
    await F.scan();
    await A.paketBauen();
    expect((await A.paketBauen()).geloescht).toMatchObject([{ pfad: 'Weiß.pgn' }]);
    await A.paketAnwenden(fremd(p));
    expect(alle(rep)['Weiß.pgn']).toBeUndefined();
  });
  it('ein anderer Ordner gilt nicht als Löschung, derselbe schon', async () => {
    await gemeinsam('v1');
    waehlen = new Ordner('Neu');
    await schreib(waehlen, 'C.pgn', 'c');
    await F.chooseFolder();
    expect((await A.paketBauen()).geloescht).toEqual([]);
    await A.paketAngekommen(await A.paketBauen());
    await waehlen.removeEntry('C.pgn');
    await F.chooseFolder();
    expect((await A.paketBauen()).geloescht).toMatchObject([{ pfad: 'C.pgn' }]);
  });
  it('gleichnamige Dateien in zwei Ordnern haben getrennte Sicherungen', async () => {
    await schreib(rep, 'Weiß/Sizilianisch.pgn', 'weiß');
    await schreib(rep, 'Schwarz/Sizilianisch.pgn', 'schwarz');
    await F.chooseFolder();
    await F.sichernAlle({ sich_jahre: 0, sich_monate: 6, sich_wochen: 4, sich_tage: 7 });
    expect(sicherungen(rep).sort()).toEqual(['schwarz', 'weiß']);
    for (const f of [...F.folder.files]) await F.repertoireLoeschen(f);
    expect(Object.values(alle((rep.k.get('Web-Backups') as Ordner).k.get('Deleted repertoires') as Ordner)).sort()).toEqual(['schwarz', 'weiß']);
  });
});

describe('Gelöschtes bleibt gelöscht', () => {
  it('Taktik, Endspiele und Vorteil', () => {
    for (const [k, weg, leer] of [['tactics', { x: 1 }, {}], ['endgames', ['x'], []], ['vorteil', ['x'], []]] as const) {
      const mit = { partien: {}, aufgaben: { x: { id: 'x' }, y: { id: 'y' } }, geloescht: leer };
      const ohne = { partien: {}, aufgaben: { y: { id: 'y' } }, geloescht: weg };
      const [hier, n] = A.eintragZusammen(k, ohne, mit) as [typeof mit, number];
      expect(Object.keys(hier.aufgaben)).toEqual(['y']);
      expect(n).toBe(0);
      const [dort, m] = A.eintragZusammen(k, mit, ohne) as [typeof mit, number];
      expect(Object.keys(dort.aufgaben)).toEqual(['y']);
      expect(m).toBeGreaterThan(0);
    }
  });
  it('Analysen: gelöscht auf einem Gerät, es sei denn, danach geändert', async () => {
    const p = await A.paketBauen();
    kv.set('analyses', [{ id: 'b', zeit: 10 }, { id: 'c', zeit: 10 }]);
    kv.set(A.AN_WEG, { a: 20 });
    const knoten = [{ f: 'x', k: [] }];
    const db = [['analyses', [{ id: 'a', zeit: 10, knoten }, { id: 'c', zeit: 40, knoten }]], [A.AN_WEG, { b: 30, c: 30 }]];
    const b = await A.paketAnwenden(fremd(p, { db }));
    expect((kv.get('analyses') as { id: string }[]).map((x) => x.id)).toEqual(['c']);
    expect(b.schluessel).toContain('analyses');
    expect((await A.paketAnwenden(fremd(p, { db }))).eintraege).toBe(0);
  });
  it('Labels: Entfernen zählt, wenn es das Letzte war', async () => {
    const { labelsZusammen } = await import('../src/lib/labels.svelte');
    const alt = { pos: { p: ['a', 'b'], q: ['a'] }, namen: ['a', 'b'], zeit: 1 };
    const neu = { pos: { p: ['a'] }, namen: ['a'], zeit: 5, zeiten: { p: 5, q: 5 }, namenWeg: { b: { z: 5, weg: true } } };
    for (const [x, y, n] of [[alt, neu, 1], [neu, alt, 0]] as const) {
      const [d, k] = labelsZusammen(x, y);
      expect(d.pos).toEqual({ p: ['a'] });
      expect(d.namen).toEqual(['a']);
      expect(k).toBe(n);
    }
    // ohne Zeiten (alter Stand) geht nichts verloren
    expect(labelsZusammen({ pos: { p: ['a'] }, namen: ['a'], zeit: 1 }, { pos: { q: ['b'] }, namen: ['b'], zeit: 2 })[0].pos).toEqual({ p: ['a'], q: ['b'] });
  });
});

describe('Google Drive', () => {
  it('merkt sich den Stand erst nach dem Hochladen und überschreibt kein neueres Paket', async () => {
    const ls = new Map([['drive-abgleich', '{"an":true,"auto":true}'], ['drive-token', JSON.stringify({ token: 'x', ablauf: 9e15 })]]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) });
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    await neuStarten();
    const D = await import('../src/lib/drive.svelte');
    await schreib(rep, 'Weiß.pgn', 'v1');
    await F.chooseFolder();
    let datei = null as null | { name: string; inhalt: Blob; modifiedTime: string };
    let kaputt = false;
    let listen = 0;
    let dazwischen = async () => {};
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      if (init.method === 'POST') datei = { name: JSON.parse(String(init.body)).name, inhalt: new Blob([]), modifiedTime: String(++uhr) };
      else if (url.includes('/upload/')) {
        if (kaputt) throw new Error('kein Netz');
        datei = { ...datei!, inhalt: init.body as Blob, modifiedTime: String(++uhr) };
      } else if (url.includes('alt=media')) return new Response(datei!.inhalt);
      else if (!init.method) {
        if (++listen === 2) await dazwischen();
        return Response.json({ files: datei ? [{ id: '1', name: datei.name, modifiedTime: datei.modifiedTime, size: String(datei.inhalt.size), description: 'x' }] : [] });
      }
      return Response.json({ id: '1' });
    });
    const abgleich = async () => {
      listen = 0;
      const b = await D.abgleichen();
      return b;
    };
    await abgleich();
    expect(D.drive.fehler).toBe('');
    const inDrive = async () => A.paketLesen(new File([datei!.inhalt], 'x'));
    expect((await inDrive()).dateien[0].text).toBe('v1');
    // das Handy lädt hoch, dann scheitert hier das Hochladen nach einer Änderung
    const alsHandy = async (mehr = {}) => {
      const p = await inDrive();
      const g = await A.paketAlsDatei(fremd(p, { kennt: { ...p.kennt, handy: Date.now() }, ...mehr }) as typeof p);
      datei = { ...datei!, inhalt: g, modifiedTime: String(++uhr) };
    };
    await alsHandy();
    await bearbeiten('Weiß.pgn', 'v2');
    kaputt = true;
    expect(await abgleich()).toBeNull();
    kaputt = false;
    // während des Abgleichs lädt das Handy noch einmal hoch, mit einer neuen Datei
    dazwischen = () => alsHandy({ dateien: [...F.folder.files.map(() => ({ pfad: 'Neu.pgn', text: 'n', hash: 'n' }))] });
    const b = await abgleich();
    expect(b?.dateienNeu).toBe(1);
    expect(alle(rep)).toMatchObject({ 'Weiß.pgn': 'v2', 'Neu.pgn': 'n' });
    expect((await inDrive()).dateien.map((d) => d.text).sort()).toEqual(['n', 'v2']);
  });
});

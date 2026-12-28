// Gemeinsames für Rauchtest und Ablauftest: Seite mit Test-Repertoire, ohne Zugriff auf fremde Dienste.
export const LADEN = async ({ pgn, kv, dateien = {} }) => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('Repertoires', { create: true });
  for (const [name, text] of Object.entries({ 'Weiß.pgn': pgn, ...dateien })) {
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
    await w.write(text);
    await w.close();
  }
  await new Promise((ok, nein) => {
    const r = indexedDB.open('horsey-analytics');
    r.onerror = nein;
    r.onsuccess = () => {
      const tx = r.result.transaction('kv', 'readwrite');
      for (const [k, v] of Object.entries({ 'repertoire-intern': 'Repertoires', ...kv })) tx.objectStore('kv').put(v, k);
      tx.oncomplete = () => (r.result.close(), ok());
      tx.onerror = nein;
    };
  });
};

/** Nachgebautes Google Drive (nur der App-Ordner), von mehreren Seiten gemeinsam nutzbar */
export class DriveAttrappe {
  dateien = []; // { id, name, description, modifiedTime, inhalt }
  hochgeladen = 0;
  uhr = Date.now();
  async antworten(r) {
    const q = r.request();
    const u = new URL(q.url());
    const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: kopf });
    const json = (body, status = 200) => r.fulfill({ status, json: body, headers: kopf });
    if (process.env.LAUT) console.log(q.method(), u.pathname, q.postDataBuffer()?.length);
    const id = /\/files\/([^/]+)$/.exec(u.pathname)?.[1];
    const d = this.dateien.find((x) => x.id === id);
    const jetzt = () => new Date((this.uhr += 1000)).toISOString();
    if (id && !d) return json({}, 404);
    // Angaben und Inhalt in einer Anfrage (sichtbarer Ordner, lib/driveOrdner.ts)
    const zusammen = u.searchParams.get('uploadType') === 'multipart';
    const teile = () => {
      const roh = q.postDataBuffer();
      const grenze = /boundary=(.+)$/.exec(q.headers()['content-type'])[1];
      const a = roh.indexOf('\r\n\r\n') + 4;
      const b = roh.indexOf(`\r\n--${grenze}`, a);
      const c = roh.indexOf('\r\n\r\n', b + 4) + 4;
      return { angaben: JSON.parse(roh.subarray(a, b).toString()), inhalt: roh.subarray(c, roh.lastIndexOf(`\r\n--${grenze}--`)) };
    };
    const bedingung = u.searchParams.get('q') ?? '';
    if (q.method() === 'GET' && !id && u.searchParams.get('spaces') !== 'appDataFolder') {
      if (this.ohneOrdner) return json({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, 403);
      const marken = [...bedingung.matchAll(/key='([^']+)' and value='([^']+)'/g)];
      const eltern = /'([^']+)' in parents/.exec(bedingung)?.[1];
      const files = this.dateien.filter((x) => x.appProperties && marken.every(([, k, v]) => x.appProperties[k] === v) && (!eltern || x.parents?.includes(eltern)));
      return json({ files: files.map(({ inhalt, ...x }) => x) });
    }
    if (zusammen) {
      const { angaben, inhalt } = teile();
      this.kopien = (this.kopien ?? 0) + 1;
      if (d) Object.assign(d, angaben, { inhalt, modifiedTime: jetzt() });
      else this.dateien.push({ ...angaben, inhalt, id: 'f' + (this.uhr += 1), modifiedTime: jetzt() });
      return json({ id: d?.id ?? this.dateien.at(-1).id });
    }
    if (q.method() === 'GET' && !id) {
      const name = /name='([^']+)'/.exec(u.searchParams.get('q') ?? '')?.[1];
      const files = this.dateien.filter((x) => !name || x.name === name).map(({ inhalt, ...x }) => ({ ...x, size: String(inhalt?.length ?? 0) }));
      return json({ files: files.sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime)) });
    }
    if (q.method() === 'GET') return r.fulfill({ body: d.inhalt ?? Buffer.alloc(0), headers: { ...kopf, 'content-type': 'application/gzip' } });
    if (q.method() === 'POST') {
      const neu = { ...q.postDataJSON(), id: 'f' + (this.uhr += 1), modifiedTime: jetzt() };
      neu.webViewLink = 'https://drive.google.com/drive/folders/' + neu.id;
      this.dateien.push(neu);
      return json({ id: neu.id, webViewLink: neu.webViewLink });
    }
    if (q.method() === 'DELETE') {
      this.dateien = this.dateien.filter((x) => x !== d);
      return r.fulfill({ status: 204, headers: kopf });
    }
    d.modifiedTime = jetzt();
    if (u.pathname.startsWith('/upload/')) {
      d.inhalt = q.postDataBuffer();
      this.hochgeladen++;
    } else Object.assign(d, q.postDataJSON());
    return json({ id });
  }
}

/** Was in einem Profil steht: Trainer-Karten, Partien und Repertoire-Dateien */
export const profilDaten = (p, id) =>
  p.evaluate(async (id) => {
    const kv = (k) =>
      new Promise((ok, nein) => {
        const r = indexedDB.open(id === 'standard' ? 'horsey-analytics' : 'horsey-analytics-p-' + id);
        r.onerror = nein;
        r.onsuccess = () => {
          const g = r.result.transaction('kv').objectStore('kv').get(k);
          g.onsuccess = () => (r.result.close(), ok(g.result));
        };
      });
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle((await kv('repertoire-intern')) ?? 'Repertoires');
    const dateien = [];
    for await (const [n, h] of dir) if (h.kind === 'file') dateien.push(n);
    return { karten: Object.keys((await kv('trainer'))?.karten ?? {}), partien: Object.keys((await kv('games'))?.partien ?? {}), dateien: dateien.sort() };
  }, id);

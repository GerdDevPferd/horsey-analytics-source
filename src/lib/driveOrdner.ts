// Sichtbarer Ordner „Horsey Analytics“ im Google Drive des Nutzers (Leon 28.12.: „ein sichtbarer ordner wäre nice“),
// zusätzlich zum versteckten Abgleich: je Profil ein Unterordner mit den Repertoires als PGN und je Gerät einer Kopie der
// Komplett-Sicherung. Nur in eine Richtung: Die App liest hier nichts zurück und löscht nichts. Verschieben, Umbenennen
// oder Löschen in Drive stört deshalb weder den Ordner noch den Abgleich. Berechtigung drive.file: Die App sieht nur, was
// sie selbst angelegt hat. Ihre Dateien erkennt sie an appProperties, nicht am Namen.

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const ORDNER = 'application/vnd.google-apps.folder';

type Api = (url: string, init?: RequestInit) => Promise<Response>;
interface Eintrag {
  id: string;
  webViewLink?: string;
  appProperties?: Record<string, string>;
}
export interface Kopie {
  /** woran die App die Datei wiedererkennt (höchstens etwa 100 Zeichen) */
  kennung: string;
  name: string;
  typ: string;
  inhalt: Blob;
}

export async function pruefsumme(b: Blob, zeichen = 24): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, zeichen);
}

async function liste(api: Api, bedingung: string): Promise<Eintrag[]> {
  const out: Eintrag[] = [];
  let seite = '';
  do {
    const q = new URLSearchParams({ q: `${bedingung} and trashed=false`, fields: 'nextPageToken,files(id,webViewLink,appProperties)', orderBy: 'createdTime', pageSize: '1000', ...(seite ? { pageToken: seite } : {}) });
    const j = (await (await api(`${API}?${q}`)).json()) as { files?: Eintrag[]; nextPageToken?: string };
    out.push(...(j.files ?? []));
    seite = j.nextPageToken ?? '';
  } while (seite);
  return out;
}
const mit = (k: string, v: string) => `appProperties has { key='${k}' and value='${v}' }`;

/** Ordner an seiner Markierung finden, sonst anlegen. Legen zwei Geräte ihn gleichzeitig an, gilt der ältere. */
async function ordner(api: Api, name: string, marke: Record<string, string>, eltern?: string): Promise<Eintrag> {
  const da = await liste(api, Object.entries(marke).map(([k, v]) => mit(k, v)).join(' and '));
  if (da.length) return da[0];
  const r = await api(`${API}?fields=id,webViewLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: ORDNER, appProperties: marke, ...(eltern ? { parents: [eltern] } : {}) }),
  });
  return r.json();
}

/** Angaben und Inhalt in einer Anfrage: Bricht sie ab, bleibt die alte Fassung stehen */
async function hochladen(api: Api, k: Kopie, summe: string, ziel: { id?: string; ordner: string }) {
  const grenze = 'ha' + crypto.getRandomValues(new Uint32Array(3)).join('');
  const angaben = { appProperties: { ha: 'datei', kennung: k.kennung, summe }, ...(ziel.id ? {} : { name: k.name, parents: [ziel.ordner] }) };
  const body = new Blob([
    `--${grenze}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(angaben)}\r\n--${grenze}\r\nContent-Type: ${k.typ}\r\n\r\n`,
    k.inhalt,
    `\r\n--${grenze}--`,
  ]);
  await api(`${UPLOAD}${ziel.id ? '/' + ziel.id : ''}?uploadType=multipart`, { method: ziel.id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${grenze}` }, body });
}

/** Kennung einer Repertoire-Datei; Drive erlaubt je Eigenschaft nur 124 Byte, Pfade können länger sein */
export const pgnKennung = async (pfad: string) => 'pgn-' + (await pruefsumme(new Blob([pfad])));

/** Geänderte Dateien in den Ordner des Profils legen. `stand` = Name seiner Abgleich-Datei, auf allen Geräten gleich.
 *  Gibt die Adresse des Ordners zurück. */
export async function ordnerFuellen(api: Api, stand: string, profilName: string, kopien: Kopie[]): Promise<string> {
  const wurzel = await ordner(api, 'Horsey Analytics', { ha: 'wurzel' });
  const o = await ordner(api, profilName, { ha: 'profil', stand }, wurzel.id);
  const da = new Map((await liste(api, `'${o.id}' in parents`)).map((e) => [e.appProperties?.kennung, e]));
  for (const k of kopien) {
    const summe = await pruefsumme(k.inhalt);
    const alt = da.get(k.kennung);
    if (alt?.appProperties?.summe !== summe) await hochladen(api, k, summe, { id: alt?.id, ordner: o.id });
  }
  return wurzel.webViewLink ?? '';
}

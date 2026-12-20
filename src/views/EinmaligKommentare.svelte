<script lang="ts">
  // Einmal-Werkzeug (Leon 20.12.): Eröffnungsnamen aus den Kommentaren der Repertoire-Dateien entfernen.
  // Nur über die Adresse #kommentare-bereinigen erreichbar, eigener Code-Teil, der NICHT vorab in den App-Speicher
  // geladen wird (globIgnores in vite.config.ts); die Namensliste wird nur für den Lauf geladen und nicht gespeichert.
  // Wird nach Gebrauch wieder aus der App entfernt. Trainer-Fortschritt bleibt (Karten hängen an Farbe|Stellung).
  import { folder, readFile, writeFile, type RepFile } from '../lib/files.svelte';
  import { i18n } from '../lib/i18n.svelte';

  const en = $derived(i18n.lang === 'en');
  interface Treffer {
    datei: RepFile;
    von: number; // Position der öffnenden Klammer
    bis: number; // Position nach der schließenden Klammer
    alt: string;
    neu: string; // '' = Kommentar fällt ganz weg
    an: boolean;
  }
  let treffer = $state<Treffer[]>([]);
  let stand = $state('');
  let fertig = $state('');
  let gesucht = $state(false);
  let laeuft = $state(false);

  async function namenLaden(): Promise<string[]> {
    const namen = new Set<string>();
    for (const b of 'abcde') {
      const r = await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${b}.tsv`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      for (const zeile of (await r.text()).split('\n').slice(1)) {
        const name = zeile.split('\t')[1]?.trim();
        if (!name) continue;
        namen.add(name.toLowerCase());
        // auch die Familie ohne Variante („Sicilian Defense“ aus „Sicilian Defense: Najdorf Variation“)
        const fam = name.split(':')[0].trim();
        if (fam.length > 5) namen.add(fam.toLowerCase());
      }
    }
    return [...namen].sort((a, b) => b.length - a.length);
  }

  const TRENN = /^[\s.,;:!\-–—/|()]*/;
  const ECO = /^\(?[A-E]\d\d\)?[\s:.\-–]*/;
  const grenze = (c: string | undefined) => c === undefined || !/[\p{L}\p{N}]/u.test(c);

  /** Kommentar ohne Eröffnungsnamen am Anfang oder Ende; null = unverändert */
  function bereinigen(text: string, namen: string[]): string | null {
    let t = text.trim();
    let geaendert = false;
    for (let runde = 0; runde < 3; runde++) {
      let s = t.replace(ECO, (m) => ((geaendert = geaendert || !!m), ''));
      const klein = s.toLowerCase();
      const vorn = namen.find((n) => klein.startsWith(n) && grenze(s[n.length]));
      if (vorn) {
        s = s.slice(vorn.length).replace(TRENN, '');
        geaendert = true;
      }
      const klein2 = s.toLowerCase();
      const hinten = namen.find((n) => klein2.endsWith(n) && grenze(s[s.length - n.length - 1]));
      if (hinten) {
        s = s.slice(0, s.length - hinten.length).replace(/[\s,;:\-–—(/|]*$/, '');
        // ECO-Code direkt davor („… B90 Sicilian Defense“)
        s = s.replace(/[\s(]*[A-E]\d\d\)?\s*$/, '');
        geaendert = true;
      }
      if (s === t) break;
      t = s.trim();
      if (!vorn && !hinten) break;
    }
    return geaendert ? t : null;
  }

  async function suchen() {
    laeuft = true;
    fertig = '';
    treffer = [];
    try {
      stand = en ? 'Loading the opening names from Lichess …' : 'Lade die Eröffnungsnamen von Lichess …';
      const namen = await namenLaden();
      const liste: Treffer[] = [];
      for (const [i, datei] of folder.files.entries()) {
        stand = `${i + 1} / ${folder.files.length}: ${datei.name}`;
        const { text } = await readFile(datei);
        // Kommentare außerhalb der Kopfzeilen
        const re = /\{([^}]*)\}/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text))) {
          const zeilenAnfang = text.lastIndexOf('\n', m.index) + 1;
          if (text[zeilenAnfang] === '[') continue;
          const neu = bereinigen(m[1], namen);
          if (neu !== null) liste.push({ datei, von: m.index, bis: m.index + m[0].length, alt: m[1].trim(), neu, an: true });
        }
      }
      treffer = liste;
      gesucht = true;
      stand = '';
    } catch (e) {
      stand = (en ? 'Error: ' : 'Fehler: ') + String((e as Error).message ?? e);
    } finally {
      laeuft = false;
    }
  }

  async function anwenden() {
    laeuft = true;
    let n = 0;
    const dateien = new Map<RepFile, Treffer[]>();
    for (const x of treffer) if (x.an) dateien.set(x.datei, [...(dateien.get(x.datei) ?? []), x]);
    try {
      for (const [datei, liste] of dateien) {
        const { text, lastModified } = await readFile(datei);
        let neu = text;
        for (const x of [...liste].sort((a, b) => b.von - a.von)) {
          if (neu.slice(x.von + 1, x.bis - 1).trim() !== x.alt) continue; // Datei inzwischen geändert
          if (x.neu) neu = neu.slice(0, x.von) + `{${x.neu}}` + neu.slice(x.bis);
          else {
            // Kommentar ganz weg: Leerzeichen davor und danach zu einem zusammenfassen
            const vor = neu.slice(0, x.von).replace(/[ \t]+$/, '');
            const nach = neu.slice(x.bis).replace(/^[ \t]+/, '');
            neu = vor + (/\n$/.test(vor) || /^\n/.test(nach) ? '' : ' ') + nach;
          }
          n++;
        }
        if (neu !== text) await writeFile(datei, neu, lastModified);
      }
      fertig = en ? `${n} comments changed in ${dateien.size} files. Backups are in “Web-Backups”.` : `${n} Kommentare in ${dateien.size} Dateien geändert. Sicherungen liegen in „Web-Backups“.`;
      treffer = [];
      gesucht = false;
    } catch (e) {
      fertig = (en ? 'Error: ' : 'Fehler: ') + String((e as Error).message ?? e);
    } finally {
      laeuft = false;
    }
  }
  const anzahlAn = $derived(treffer.filter((x) => x.an).length);
</script>

<div class="ek">
  <h2>{en ? 'Remove opening names from comments (one-off tool)' : 'Eröffnungsnamen aus Kommentaren entfernen (Einmal-Werkzeug)'}</h2>
  <p class="muted">
    {en
      ? 'Finds comments in your repertoire files that start or end with an opening name (Lichess list, also with ECO code) and removes the name. Nothing is changed until you apply. Before writing, each file is backed up once. Trainer progress is not affected.'
      : 'Sucht in deinen Repertoire-Dateien Kommentare, die mit einem Eröffnungsnamen beginnen oder enden (Lichess-Liste, auch mit ECO-Code), und entfernt den Namen. Geändert wird erst mit „Anwenden“; vorher wird jede Datei einmal gesichert. Der Trainer-Fortschritt bleibt erhalten.'}
  </p>
  {#if folder.status !== 'ready'}
    <p>{en ? 'Open the app’s repertoire first (Repertoire tab), then come back here.' : 'Öffne zuerst dein Repertoire in der App (Reiter Repertoire) und komm dann hierher zurück.'}</p>
  {:else}
    <p>
      <button class="primary" disabled={laeuft} onclick={suchen}>{en ? 'Search' : 'Suchen'}</button>
      {#if gesucht && treffer.length}
        <button class="primary" disabled={laeuft || !anzahlAn} onclick={anwenden}>{en ? `Apply (${anzahlAn})` : `Anwenden (${anzahlAn})`}</button>
        <button disabled={laeuft} onclick={() => treffer.forEach((x) => (x.an = !treffer.every((y) => y.an)))}>{en ? 'All / none' : 'Alle / keine'}</button>
      {/if}
      <span class="muted">{stand}</span>
    </p>
    {#if fertig}<p class="ok">{fertig}</p>{/if}
    {#if gesucht && !treffer.length}<p>{en ? 'No comments with opening names found.' : 'Keine Kommentare mit Eröffnungsnamen gefunden.'}</p>{/if}
    {#if treffer.length}
      <table>
        <thead><tr><th></th><th>{en ? 'File' : 'Datei'}</th><th>{en ? 'Comment now' : 'Kommentar jetzt'}</th><th>{en ? 'Afterwards' : 'Danach'}</th></tr></thead>
        <tbody>
          {#each treffer as x, i (i)}
            <tr class:aus={!x.an}>
              <td><input type="checkbox" bind:checked={x.an} /></td>
              <td class="muted">{x.datei.name}</td>
              <td>{x.alt}</td>
              <td>{#if x.neu}{x.neu}{:else}<i class="muted">{en ? '(removed)' : '(fällt weg)'}</i>{/if}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  {/if}
  <p><a href="#start">{en ? 'Back to the app' : 'Zurück zur App'}</a></p>
</div>

<style>
  .ek { max-width: 1000px; padding: 10px 4px 40px; }
  h2 { font-size: 20px; margin: 0 0 8px; }
  .muted { color: var(--muted); }
  .ok { color: #2e7d32; }
  table { border-collapse: collapse; width: 100%; font-size: 13px; }
  th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid var(--line); vertical-align: top; }
  tr.aus td:not(:first-child) { opacity: 0.45; }
  button { margin-right: 6px; }
</style>

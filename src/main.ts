import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './app.css';
import { loeschenBeimStart } from './lib/datenLoeschen'; // ganz zuerst: „Alle meine Daten löschen“
import { willkommen } from './lib/modus.svelte'; // zuerst: erkennt neue Nutzer, bevor andere etwas speichern
import { mount } from 'svelte';
import App from './App.svelte';
import { url } from './lib/adressen';
import { loadLang } from './lib/i18n.svelte';
import { loadTheme } from './lib/theme.svelte';
import { loadBrett } from './lib/brettGroesse.svelte';
import { einstiegRest } from './lib/einstiegRest';
import { initLichess } from './lib/lichess.svelte';
import { requestPersistence } from './lib/db';
import { profileAufraeumen } from './lib/profile';
import { beispielAufraeumen, istBeispiel } from './lib/beispiel';
import { erfolgDa, erfolgMerken } from './lib/installieren.svelte'; // merkt sich das Angebot des Browsers, bevor eine Ansicht offen ist
import { initFolder, loadExtraOrdner, sichernAlle } from './lib/files.svelte';
import { loadExplorerFilter } from './lib/explorer.svelte';
import { loadTrSettings } from './lib/trainerSettings.svelte';
import { loadTasten } from './lib/tasten.svelte';
import { loadOptionen, opt } from './lib/options.svelte';
import { get } from './lib/db';
import { pruefen, names } from './lib/gamesRun.svelte';
import { nachPartienCheck } from './lib/batch.svelte';
import { initLog } from './lib/log.svelte';
import { fassungenBeobachten, nachNeuladenFortsetzen } from './lib/neuladen.svelte';
import { bildschirmWache } from './lib/takt.svelte';
import { nachrechnenStarten } from './lib/nachrechnen.svelte';
import { zeitMessen } from './lib/plan.svelte';
import { rueckkehrAuswerten, beimStart as driveStart, imHintergrund, imVordergrund, ablaufPruefen } from './lib/drive.svelte';

initLog();

// Installierte App mit Window Controls Overlay (Chrome/Edge): Klasse wco, solange die Titelleiste uns gehört –
// dann rückt die Kopfzeile des Reiters in die Leiste neben den Fensterknöpfen (Leon 15.12.)
{
  const wco = (navigator as Navigator & { windowControlsOverlay?: EventTarget & { visible: boolean } }).windowControlsOverlay;
  const setzen = () => document.documentElement.classList.toggle('wco', !!wco?.visible);
  wco?.addEventListener('geometrychange', setzen);
  setzen();
}

fassungenBeobachten();

async function start() {
  // Rückkehr von der Lichess-Anmeldung aus dem Einstieg: wieder in den Reiter von vorher
  if (einstiegRest?.hash && !einstiegRest.willkommen && !location.hash) history.replaceState(history.state, '', location.pathname + location.search + url(einstiegRest.hash));
  // Rückkehr von der Google-Anmeldung: vor dem Einhängen, sonst hielte die App #access_token=… für einen Reiter
  rueckkehrAuswerten();
  await loeschenBeimStart();
  await beispielAufraeumen();
  await profileAufraeumen();
  await Promise.all([loadLang(), loadTheme(), loadBrett(), loadExplorerFilter(), loadTrSettings(), loadOptionen(), loadTasten()]);
  const ordner = initFolder();
  mount(App, { target: document.getElementById('app')! });
  // im Hintergrund: Lichess-Anmeldung abschließen/prüfen, Speicher dauerhaft machen
  const li = initLichess();
  requestPersistence();
  // „Beim Programmstart prüfen“ (lc_autostart, Standard an): einmal den vollen Partien-Check laufen lassen
  await Promise.allSettled([ordner, li]);
  if (location.hash.startsWith('#report')) return;
  nachNeuladenFortsetzen();
  // Abgleich PC ↔ Handy über Google Drive: beim Start und wenn die App in den Hintergrund geht
  driveStart();
  // Trainingsplan: Übungszeit in Trainer, Taktik, Endspielen, Spielen und Analyse messen
  zeitMessen(istBeispiel || erfolgDa() ? undefined : erfolgMerken);
  bildschirmWache();
  nachrechnenStarten();
  setInterval(ablaufPruefen, 60_000);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? imHintergrund() : imVordergrund()));
  // Sicherungskopien: beim Start und danach stündlich (Optionen › Automatisch sichern)
  loadExtraOrdner();
  const sichern = () => opt.sich_aktiv && sichernAlle(opt).catch(() => {});
  setTimeout(sichern, 15000);
  setInterval(sichern, 3600 * 1000);
  if (location.hash.startsWith('#report')) return; // Druckansicht des Reports in eigenem Tab
  if ((await get<boolean>('lc-autostart')) === false) return;
  if (willkommen.offen) return; // der Einstieg lädt die Partien selbst
  const n = await names();
  if (n.lichess || n.chesscom) await pruefen('voll', nachPartienCheck);
}

start();

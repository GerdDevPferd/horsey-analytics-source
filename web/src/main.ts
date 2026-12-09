import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import './app.css';
import { mount } from 'svelte';
import { registerSW } from 'virtual:pwa-register';
import App from './App.svelte';
import { loadLang } from './lib/i18n.svelte';
import { loadTheme } from './lib/theme.svelte';
import { initLichess } from './lib/lichess.svelte';
import { requestPersistence } from './lib/db';
import { initFolder } from './lib/files.svelte';
import { loadExplorerFilter } from './lib/explorer.svelte';
import { loadTrSettings } from './lib/trainerSettings.svelte';

registerSW({ immediate: true });

async function start() {
  await Promise.all([loadLang(), loadTheme(), loadExplorerFilter(), loadTrSettings()]);
  initFolder();
  mount(App, { target: document.getElementById('app')! });
  // im Hintergrund: Lichess-Anmeldung abschließen/prüfen, Speicher dauerhaft machen
  initLichess();
  requestPersistence();
}

start();

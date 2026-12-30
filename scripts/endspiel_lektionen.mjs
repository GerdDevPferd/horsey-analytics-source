// Gibt die Endspiellektionen als JSON aus (für scripts/pruefe_endspiele.py).
import { createServer } from 'vite';
const s = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const m = await s.ssrLoadModule('/src/lib/endspielLektionen.ts');
process.stdout.write(JSON.stringify(m.KAPITEL), () => s.close().then(() => process.exit(0)));

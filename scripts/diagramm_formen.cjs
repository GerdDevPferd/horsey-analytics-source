// Umrisse der Figurensätze für die Diagramm-Erkennung im Buchleser (Schritt 1): rastert jede Figur auf 64×64
// (Grauwert + Alpha). Aufruf im Repo: node scripts/diagramm_formen.cjs /tmp/formen-roh.json
// Schritt 2: python3 scripts/diagramm_formen.py /tmp/formen-roh.json src/lib/diagrammFormen.json
const fs = require('fs');
const { chromium } = require('playwright');
const sets = { cburnett: 'node_modules/@lichess-org/chessground/assets/chessground.cburnett.css' };
for (const s of ['merida','maestro','staunty','cardinal','tatiana','california','chessnut','mpchess','celtic','fresca']) sets[s] = `public/pieces/${s}.css`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const out = {};
  for (const [name, f] of Object.entries(sets)) {
    const css = fs.readFileSync(f, 'utf8');
    for (const role of ['pawn','knight','bishop','rook','queen','king']) for (const col of ['white','black']) {
      const re = new RegExp(`piece\\.${role}\\.${col}[^{]*\\{\\s*background-image:\\s*url\\(['"]?(data:[^'")]+)`);
      const m = css.match(re) || css.match(new RegExp(`piece\\.${col}\\.${role}[^{]*\\{\\s*background-image:\\s*url\\(['"]?(data:[^'")]+)`));
      if (!m) { console.log('fehlt', name, role, col); continue; }
      out[`${name}|${role}|${col}`] = await p.evaluate(async (u) => {
        const img = new Image(); img.src = u; await img.decode();
        const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
        x.drawImage(img, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data;
        const g = [], a = [];
        for (let i = 0; i < 4096; i++) { a.push(d[i*4+3]); g.push(Math.round(0.299*d[i*4]+0.587*d[i*4+1]+0.114*d[i*4+2])); }
        return { g, a };
      }, m[1]);
    }
  }
  fs.writeFileSync(process.argv[2] || 'formen-roh.json', JSON.stringify(out));
  await b.close();
})();

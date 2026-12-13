// Hell/Dunkel und Farbschema vor dem ersten Zeichnen setzen (eigene Datei statt Inline-Skript, damit die CSP keine Inline-Skripte erlauben muss)
try {
  var c = JSON.parse(localStorage.getItem('design-cache') || 'null');
  if (c) {
    if (c.dark) document.documentElement.classList.add('dark');
    if (c.schema) document.documentElement.dataset.schema = c.schema;
    if (c.bg) document.querySelector('meta[name="theme-color"]').setAttribute('content', c.bg);
  } else if (matchMedia('(prefers-color-scheme: dark)').matches) {
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#161616');
  }
} catch (e) {}

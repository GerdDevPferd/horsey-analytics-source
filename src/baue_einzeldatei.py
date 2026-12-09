"""Baut die Auslieferungsdatei: hängt die drei Werkzeuge gepackt an „Repertoire Tools.pyw“ an."""
import base64, sys, zlib
from pathlib import Path
quelle_dir = Path(__file__).parent
ziel = Path(sys.argv[1])
pyw = (quelle_dir / "Repertoire Tools.pyw").read_text(encoding="utf-8").rstrip("\n")
teile = [pyw, "", "",
         "# " + "=" * 70,
         "# Eingebettete Werkzeuge (Partien-Check, Repertoire-Check, Repertoire-Builder) – gepackter",
         "# Quelltext, wird beim Start gelesen. Nicht von Hand ändern.",
         "# " + "=" * 70]
for name in ("lichess_check", "repertoire_check", "repertoire_builder"):
    roh = base64.b64encode(zlib.compress((quelle_dir / f"{name}.py").read_bytes(), 9)).decode()
    teile += [f"#@{name}:{roh[i:i + 110]}" for i in range(0, len(roh), 110)]
import subprocess
subprocess.run([sys.executable, str(quelle_dir / "i18n" / "baue_tabelle.py")], check=True)
roh = base64.b64encode(zlib.compress((quelle_dir / "i18n" / "en.json").read_bytes(), 9)).decode()
teile += [f"#@sprache_en:{roh[i:i + 110]}" for i in range(0, len(roh), 110)]
ziel.write_text("\n".join(teile) + "\n", encoding="utf-8")
print(ziel, ziel.stat().st_size)

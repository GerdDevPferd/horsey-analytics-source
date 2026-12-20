"""Umrisse für die Diagramm-Erkennung (Schritt 2): aus den gerasterten Figuren (scripts/diagramm_formen.cjs)
je Figur den Umriss (Alpha > 0,5) auf 32×32, Ausschnitt um die Figur auf 20×20 (Bits, Base64) plus Höhe/Breite im Feld.
Aufruf: python3 scripts/diagramm_formen.py <formen-roh.json> src/lib/diagrammFormen.json
"""
import base64
import json
import sys

import numpy as np
from PIL import Image

R = 32
roh = json.load(open(sys.argv[1]))
out = []
for k, v in roh.items():
    _, rolle, _ = k.split('|')
    a = np.array(v['a']).reshape(64, 64) / 255.0
    sil = np.asarray(Image.fromarray(((a > 0.5) * 255).astype(np.uint8)).resize((R, R), Image.BILINEAR)) > 127
    ys, xs = np.where(sil)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    sub = sil[y0:y1, x0:x1]
    box = np.asarray(Image.fromarray((sub * 255).astype(np.uint8)).resize((20, 20), Image.BILINEAR)) > 127
    bits = np.packbits(box.flatten())
    out.append(['n' if rolle == 'knight' else rolle[0], round((y1 - y0) / R, 3), round((x1 - x0) / R, 3), base64.b64encode(bits.tobytes()).decode()])
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(out), 'Umrisse')

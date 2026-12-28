"""Gewichte (npz aus train.py) als 8-Bit-Zahlen nach src/lib/figurNetz.json. Aufruf: python3 export.py netz.npz ziel.json"""
import base64
import json
import sys

import numpy as np

p = np.load(sys.argv[1])
out = []
for w, b in (('w0', 'b0'), ('w1', 'b1'), ('w2', 'b2'), ('wd', 'bd')):
    a = p[w].reshape(-1, p[w].shape[-1])
    s = np.abs(a).max(0) / 127
    q = np.clip(np.round(a / s), -127, 127) + 128
    out.append({'n': a.shape[1], 's': [float(f'{x:.5g}') for x in s], 'w': base64.b64encode(q.astype(np.uint8).tobytes()).decode(), 'b': [float(f'{x:.5g}') for x in p[b]]})
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))

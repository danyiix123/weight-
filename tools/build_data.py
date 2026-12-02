"""Combine data/manual_data.json and data/cg_envelope.json into data/data.js (window.WEIGHT_DATA).

  python tools/extract_cg_envelope.py --pdf "<CSTO XX1C-130H-1 change 7.pdf>"   (once)
  python tools/build_data.py
Both inputs are git-ignored (derived from export-controlled manuals).
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(os.path.join(ROOT, "data", "manual_data.json"), encoding="utf-8"))
d["envelope"] = json.load(open(os.path.join(ROOT, "data", "cg_envelope.json"), encoding="utf-8"))
with open(os.path.join(ROOT, "data", "data.js"), "w", encoding="utf-8") as f:
    f.write("window.WEIGHT_DATA=" + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("wrote data/data.js")

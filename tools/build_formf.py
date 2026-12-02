"""Make the DD Form 365-4 (Form F - Transport) template the app fills in.

From a copy of the official fillable PDF it writes:
  formf/dd365-4-blank.pdf  page 1 (Transport side) only, unencrypted, form fields removed (so no sample entries
                           remain), Helvetica added to the page resources and an empty last content stream that the
                           app replaces (PDF incremental update) with the filled-in values.
  formf/formf.js           window.FORMF: field layout (PDF points, origin top-left), Helvetica widths, the template
                           (base64) and what the app needs to append to it, and the blank page as SVG for the screen.
  python tools/build_formf.py --pdf "<DD 365-4 fillable PDF>"
DD Form 365-4 is a public DoD form; the template holds no manual data.
"""
import argparse, base64, json, os, re
from collections import defaultdict
import warnings; warnings.filterwarnings("ignore")
import fitz

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser(); ap.add_argument("--pdf", required=True); a = ap.parse_args()

src = fitz.open(a.pdf)
pg = src[0]
R = lambda r: [round(r.x0, 1), round(r.y0, 1), round(r.x1, 1), round(r.y1, 1)]

# ---- field layout (page 1) ----
text, digit_rows = {}, defaultdict(list)
for w in pg.widgets():
    if w.text_maxlen == 1: digit_rows[round(w.rect.y0)].append(w.rect)
    else: text[w.field_name] = R(w.rect) + [w.text_fontsize or 9]
digit_rows = {y: [R(r) for r in sorted(rs, key=lambda r: r.x0)] for y, rs in digit_rows.items()}
assert all(len(v) == 12 for v in digit_rows.values()), {y: len(v) for y, v in digit_rows.items()}

# Form F reference lines -> digit row (y of the row's top edge, PDF points from the top)
REF = {"1": 121, "2": 131, "3": 145, "4": 155, "5": 169, "6": 181, "7": 193, "8": 203, "9": 215, "10": 227,
       "11": 239, "12": 251, "15": 577, "15b": 588, "16": 600, "18": 624, "19": 638, "21": 660, "22": 672,
       "22a": 685, "22b": 696, "22c": 708, "23": 720, "24": 734}
digits = {k: digit_rows[y] for k, y in REF.items()}
# payload table (block 13): 20 lines; 10 columns (compt/arm, item, change wt, change mom, pax no, pax wt, pax compt,
# cargo, cargo, cargo compt) + 12 weight / moment boxes
col_fields = [(n, r) for n, r in text.items() if n.startswith("FillText") and 296 <= r[1] <= 532 and r[0] < 450]
pay_ys = sorted(y for y in digit_rows if 296 <= y <= 532)
payload = []
for y in pay_ys:
    cols = sorted([r for n, r in col_fields if abs(r[1] - y) <= 2], key=lambda r: r[0])
    assert len(cols) == 10, (y, len(cols))
    payload.append({"cols": [c[:4] for c in cols], "digits": digit_rows[y]})
assert len(payload) == 20

def t(n): return text[n][:4]
layout = {
    "page": [612, 792],
    "text": {k: t(v) for k, v in {
        "date": "date", "acftType": "acft_type", "from": "from", "homeStation": "home_stn", "mission": "mission",
        "serial": "serial", "to": "to", "pilot": "pilot", "momDivisor": "index", "remarks": "rmks_1",
        "item2": "line_2", "crewNo": "CREW_No", "item8": "line_8", "fuelGal": "fuel", "loadAdjuster": "load_adj",
        "correction": "corr", "payloadNote": "dist_all", "zfw": "zero_fuel", "zfwMom": "zero_ind", "zfwMac": "pct_mac",
        "item15": "FillText453", "item15b": "CONDITION2", "toMac": "FillText469", "toMacCorr": "FillText473",
        "item22a": "FillText486", "item22b": "FillText499", "item22c": "FillText512", "ldgMac": "ESTIMATED_LANDING_CG_IN",
        "limGrossTO": "ALLOWABLE_GROSS_WEIGHT", "limGrossLDG": "ALLOWABLE_GROSS_WEIGHT1", "limGrossZF": "ALLOWABLE_GROSS_WEIGHT2",
        "limTotalTO": "FillText466", "limOpFuelLDG": "Ref_9__Ref_2", "limOpZF": "OPERATING_WT_Ref_2",
        "limLoadTO": "FillText470", "limLoadLDG": "FillText471", "limLoadZF": "FillText472",
        "cgFwdTO": "FORWARD1", "cgAftTO": "AFT1", "cgFwdLDG": "FORWARD2", "cgAftLDG": "AFT2", "cgFwdZF": "FORWARD3", "cgAftZF": "AFT3",
        "computedBy": "comp_sign", "authority": "wt_authsign", "pilotSign": "pilot_sign"}.items()},
    "digits": digits,
    "payload": payload,
}

# ---- blank template ----
doc = fitz.open(a.pdf)
doc.select([0])
p = doc[0]
for w in list(p.widgets()): p.delete_widget(w)
assert not list(p.widgets())
p.insert_text((-100, -100), "x", fontname="helv", fontsize=1)   # adds Helvetica (/helv) and a last content stream
last = p.get_contents()[-1]
doc.update_stream(last, b" ")                                   # empty: the app replaces this object
out_dir = os.path.join(ROOT, "formf"); os.makedirs(out_dir, exist_ok=True)
tpl = os.path.join(out_dir, "dd365-4-blank.pdf")
doc.save(tpl, garbage=4, deflate=True, encryption=fitz.PDF_ENCRYPT_NONE, use_objstms=0)
doc.close()

d2 = fitz.open(tpl)
p2 = d2[0]
last = p2.get_contents()[-1]
res = d2.xref_get_key(p2.xref, "Resources")
font_name = "helv"
blob = open(tpl, "rb").read()
startxref = int(re.findall(rb"startxref\s+(\d+)", blob)[-1])
root = d2.pdf_catalog()
trailer = d2.pdf_trailer()
extra = " ".join(m.group(0) for m in [re.search(r"/Info \d+ 0 R", trailer), re.search(r"/ID \[[^\]]*\]", trailer)] if m)
assert b"/XRef" not in blob[startxref:startxref + 200], "template must use a classic xref table"
# blank page for the screen (SVG, text kept as text)
svg = p2.get_svg_image(text_as_path=False)
svg = re.sub(r"<\?xml[^>]*>", "", svg)
widths = {chr(c): round(fitz.get_text_length(chr(c), fontname="helv", fontsize=1000)) for c in range(32, 127)}

FORMF = {
    "layout": layout, "helvWidths": widths, "font": font_name,
    "pdf": {"base64": base64.b64encode(blob).decode(), "overlayXref": last, "size": d2.xref_length(),
            "root": f"{root} 0 R", "startxref": startxref, "trailerExtra": re.sub(r"\s+", " ", extra)},
    "svg": svg,
}
js = os.path.join(out_dir, "formf.js")
with open(js, "w", encoding="utf-8") as f:
    f.write("window.FORMF=" + json.dumps(FORMF, separators=(",", ":")) + ";\n")
print(f"template {len(blob)/1e3:.0f} kB, svg {len(svg)/1e3:.0f} kB, overlay object {last}, size {d2.xref_length()}, startxref {startxref}, resources {res}")
print("text fields", len(layout["text"]), "digit rows", len(digits), "payload lines", len(payload))

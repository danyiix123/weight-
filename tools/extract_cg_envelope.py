"""Digitize the C-130H CG envelope (CSTO XX1C-130H-1 Figure 5-9) from the PDF vectors.

Writes data/cg_envelope.json (git-ignored: derived from an export-controlled manual):
  outline : closed polygon [%MAC, gross weight 1000 lb] of the recommended area
  extFwd  : forward limit with fuel in external tanks  (polyline)
  extAft  : aft limit with fuel in external tanks      (polyline)
Axes are fitted from the printed tick labels (least squares) and reported.

  python tools/extract_cg_envelope.py --pdf "<CSTO XX1C-130H-1 change 7.pdf>" --page 811 [--pylib <dir>]
"""
import argparse, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def lsq(pts):
    n = len(pts); mx = sum(p[0] for p in pts) / n; my = sum(p[1] for p in pts) / n
    b = sum((x - mx) * (y - my) for x, y in pts) / sum((x - mx) ** 2 for x, _ in pts)
    a = my - b * mx
    return a, b, max(abs(a + b * x - y) for x, y in pts)


def bez(p0, p1, p2, p3, n=24):
    out = []
    for i in range(1, n + 1):
        t = i / n; u = 1 - t
        out.append((u**3*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t**3*p3.x, u**3*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t**3*p3.y))
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--pdf", required=True); ap.add_argument("--page", type=int, default=811); ap.add_argument("--pylib")
    a = ap.parse_args()
    if a.pylib: sys.path.insert(0, a.pylib)
    import warnings; warnings.filterwarnings("ignore"); import fitz
    pg = fitz.open(a.pdf)[a.page - 1]
    ws = [w for w in pg.get_text("words") if re.fullmatch(r"\d+", w[4])]
    xt = [(int(w[4]), (w[0] + w[2]) / 2) for w in ws if 14 <= int(w[4]) <= 32 and (w[1] + w[3]) / 2 > 630]
    yt = [(int(w[4]), (w[1] + w[3]) / 2) for w in ws if 70 <= int(w[4]) <= 180 and (w[0] + w[2]) / 2 < 140]
    # snap each tick label to the major grid line it labels (labels are not exactly centred)
    hl, vl = [], []
    for d in pg.get_drawings():
        if abs((d.get("width") or 0) - 0.5) > 0.05: continue
        for it in d["items"]:
            if it[0] == "l":
                p, q = it[1], it[2]
                if abs(p.y - q.y) < 0.3 and abs(p.x - q.x) > 200: hl.append(p.y)
                if abs(p.x - q.x) < 0.3 and abs(p.y - q.y) > 200: vl.append(p.x)
            elif it[0] == "re":
                hl += [it[1].y0, it[1].y1]; vl += [it[1].x0, it[1].x1]
    snap = lambda c, lines: min(lines, key=lambda l: abs(l - c)) if lines and min(abs(l - c) for l in lines) < 5 else c
    xt = [(v, snap(c, vl)) for v, c in xt]; yt = [(v, snap(c, hl)) for v, c in yt]
    ax, bx, ex = lsq(xt); ay, by, ey = lsq(yt)
    print(f"x axis: {len(xt)} ticks, max error {ex:.2f} pt | y axis: {len(yt)} ticks, max error {ey:.2f} pt")
    mac = lambda x: (x - ax) / bx
    gw = lambda y: (y - ay) / by
    paths = []
    for d in pg.get_drawings():
        if abs((d.get("width") or 0) - 1.0) > 0.05: continue
        pts = []
        for it in d["items"]:
            if it[0] == "l":
                if not pts: pts.append((it[1].x, it[1].y))
                pts.append((it[2].x, it[2].y))
            elif it[0] == "c":
                if not pts: pts.append((it[1].x, it[1].y))
                pts += bez(*it[1:5])
        paths.append([[round(mac(x), 3), round(gw(y), 3)] for x, y in pts])
    paths.sort(key=len, reverse=True)
    outline = paths[0]
    rest = sorted(paths[1:], key=lambda p: min(q[0] for q in p))   # forward-most first
    out = {"source": "CSTO XX1C-130H-1 Figure 5-9 Center of Gravity Limitations", "outline": outline, "extFwd": rest[0], "extAft": rest[1],
           "axisFit": {"xErrPt": round(ex, 2), "yErrPt": round(ey, 2)}}
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    json.dump(out, open(os.path.join(ROOT, "data", "cg_envelope.json"), "w"), indent=1)
    ys = [p[1] for p in outline]; xs = [p[0] for p in outline]
    print(f"outline {len(outline)} pts: %MAC {min(xs):.2f}..{max(xs):.2f}, GW {min(ys):.1f}..{max(ys):.1f}k | extFwd {len(rest[0])} pts, extAft {len(rest[1])} pts")
    print("extFwd ends", rest[0][0], rest[0][-1], "| extAft", rest[1][0], rest[1][-1])


if __name__ == "__main__":
    main()

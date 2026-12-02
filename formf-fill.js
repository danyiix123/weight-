// Fills DD Form 365-4 (Form F - Transport) from a WeightEngine result.
// One list of text placements drives both outputs:
//   FormFill.svg(items)  the official form on screen (blank page as SVG + values)
//   FormFill.pdf(items)  a PDF: the blank template (formf/formf.js) plus one appended content stream (incremental update)
// Layout: formf/formf.js (window.FORMF, built by tools/build_formf.py), PDF points with the origin at the top left.
(function (root) {
  "use strict";
  const F = root.FORMF;

  // ---------- text placement ----------
  const ascii = (s) => String(s == null ? "" : s)
    .replace(/[–—−]/g, "-").replace(/[·•]/g, "-").replace(/×/g, "x").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/Δ/g, "D").replace(/°/g, " deg")
    .replace(/[^\x20-\x7e]/g, "?");
  const width = (s, fs) => [...s].reduce((w, c) => w + (F.helvWidths[c] || 556), 0) * fs / 1000;

  function wrap(text, maxW, fs) {
    const out = [];
    for (const para of String(text).split(/\r?\n/).map(ascii)) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? line + " " + word : word;
        if (width(t, fs) <= maxW || !line) line = t; else { out.push(line); line = word; }
      }
      out.push(line);
    }
    return out;
  }

  function build(v) {
    const L = F.layout, items = [];
    // single line in a box; align l / c / r
    const put = (box, s, o) => {
      if (s === "" || s === null || s === undefined || !box) return;
      const fs = (o && o.fs) || Math.min(9, (box[3] - box[1]) * 0.8);
      let t = ascii(s);
      const maxW = box[2] - box[0] - 3;
      while (t.length > 1 && width(t, fs) > maxW) t = t.slice(0, -1); // never spill out of the box
      items.push({ box, text: t, fs, align: (o && o.align) || "l" });
    };
    const txt = (key, s, o) => put(L.text[key], s, o);
    // weight and moment, right-aligned in the 6 + 6 one-digit boxes of a line
    const digits = (boxes, w, m) => {
      const fill = (ds, n) => {
        if (n === null || n === undefined || n === "") return;
        const s = String(Math.round(Math.abs(n)));
        if (s.length > ds.length) { put([ds[0][0], ds[0][1], ds[ds.length - 1][2], ds[0][3]], s, { align: "r" }); return; }
        [...s].forEach((c, i) => put(ds[ds.length - s.length + i], c, { align: "c", fs: 8.5 }));
      };
      fill(boxes.slice(0, 6), w); fill(boxes.slice(6), m);
    };
    const ref = (k, w, m) => { if (w) digits(L.digits[k], w, m); };

    txt("date", v.date); txt("acftType", v.acftType); txt("from", v.from); txt("to", v.to); txt("homeStation", v.homeStation);
    txt("mission", v.mission); txt("serial", v.serial); txt("pilot", v.pilot); txt("momDivisor", "1000", { fs: 7 });
    const rb = L.text.remarks, rfs = 7.5;
    wrap(v.remarks || "", rb[2] - rb[0] - 4, rfs).slice(0, Math.floor((rb[3] - rb[1] - 2) / (rfs * 1.2)))
      .forEach((line, i) => put([rb[0], rb[1] + 2 + i * rfs * 1.2, rb[2], rb[1] + 2 + (i + 1) * rfs * 1.2], line, { fs: rfs }));

    for (const it of v.items) ref(it.ref, it.weight, it.moment);
    txt("crewNo", v.crewNo, { fs: 8 });
    txt("fuelGal", v.fuelGal, { align: "r", fs: 8 });
    // block 13: payload lines
    v.payload.slice(0, L.payload.length).forEach((p, i) => {
      const row = L.payload[i], c = row.cols;
      put(c[0], p.compt, { fs: 7 }); put(c[1], p.item, { fs: 7 });
      put(c[4], p.paxNo, { align: "c", fs: 8 }); put(c[5], p.paxWt, { align: "r", fs: 8 }); put(c[6], p.paxArm, { align: "c", fs: 7.5 });
      put(c[7], p.cargo, { fs: 7 }); put(c[8], p.cargoWt, { align: "r", fs: 8 }); put(c[9], p.cargoArm, { align: "c", fs: 7.5 });
      digits(row.digits, p.weight, p.moment);
    });
    txt("item15", "TOTAL PAYLOAD", { fs: 7.5 }); ref("15", v.payloadW, v.payloadM);
    ref("16", v.toc.w, v.toc.m); txt("toMac", v.toc.cg, { align: "c", fs: 8.5 });
    ref("19", v.toc.w, v.toc.m); txt("toMacCorr", v.toc.cg, { align: "c", fs: 8.5 });
    txt("zfw", v.zf.wText, { align: "c", fs: 8.5 }); txt("zfwMom", v.zf.mText, { align: "c", fs: 8.5 }); txt("zfwMac", v.zf.cg, { align: "c", fs: 8.5 });
    ref("21", v.zf.w, v.zf.m);
    if (v.airdrop.w) ref("22", v.airdrop.w, v.airdrop.m);
    ref("23", v.ldgFuel.w, v.ldgFuel.m); ref("24", v.ldg.w, v.ldg.m); txt("ldgMac", v.ldg.cg, { align: "c", fs: 8.5 });
    // limitations
    const lim = v.lim;
    txt("limGrossTO", lim.grossTO, { align: "c", fs: 8 }); txt("limGrossLDG", lim.grossLDG, { align: "c", fs: 8 }); txt("limGrossZF", lim.grossZF, { align: "c", fs: 8 });
    txt("limTotalTO", lim.totalTO, { align: "c", fs: 8 }); txt("limOpFuelLDG", lim.opFuelLDG, { align: "c", fs: 8 }); txt("limOpZF", lim.opZF, { align: "c", fs: 8 });
    txt("limLoadTO", lim.loadTO, { align: "c", fs: 8 }); txt("limLoadLDG", lim.loadLDG, { align: "c", fs: 8 }); txt("limLoadZF", lim.loadZF, { align: "c", fs: 8 });
    for (const [k, c] of [["TO", v.cgLim.to], ["LDG", v.cgLim.ldg], ["ZF", v.cgLim.zf]]) {
      txt("cgFwd" + k, c ? c[0] : "", { align: "c", fs: 8 }); txt("cgAft" + k, c ? c[1] : "", { align: "c", fs: 8 });
    }
    txt("computedBy", v.computedBy, { fs: 8 });
    return items;
  }

  // baseline of a line of text vertically centred in its box
  const baseline = (it) => (it.box[1] + it.box[3]) / 2 + it.fs * 0.35;
  const xOf = (it) => {
    const w = width(it.text, it.fs);
    return it.align === "c" ? (it.box[0] + it.box[2] - w) / 2 : it.align === "r" ? it.box[2] - 1.5 - w : it.box[0] + 2;
  };

  // ---------- screen ----------
  function svg(items) {
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const over = items.map((it) => `<text x="${xOf(it).toFixed(2)}" y="${baseline(it).toFixed(2)}" font-size="${it.fs}" textLength="${width(it.text, it.fs).toFixed(2)}" lengthAdjust="spacingAndGlyphs">${esc(it.text)}</text>`).join("");
    return F.svg.replace(/<svg\b([^>]*?)\swidth="[^"]*"\s*height="[^"]*"/, '<svg$1 class="formf-svg" preserveAspectRatio="xMidYMin meet"')
      .replace(/<\/svg>\s*$/, `<g class="formf-fill" font-family="Helvetica, Arial, sans-serif" fill="#000">${over}</g></svg>`);
  }

  // ---------- PDF (incremental update of the blank template) ----------
  function pdf(items) {
    const P = F.pdf, H = F.layout.page[1];
    const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const ops = items.map((it) => `BT /${F.font} ${it.fs} Tf ${xOf(it).toFixed(2)} ${(H - baseline(it)).toFixed(2)} Td (${esc(it.text)}) Tj ET`);
    const content = "q 0 g\n" + ops.join("\n") + "\nQ";
    const bin = atob(P.base64), base = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) base[i] = bin.charCodeAt(i);
    const pre = "\n";
    const obj = `${P.overlayXref} 0 obj\n<</Length ${content.length}>>\nstream\n${content}\nendstream\nendobj\n`;
    const objAt = base.length + pre.length, xrefAt = objAt + obj.length;
    const tail = `xref\n0 1\n0000000000 65535 f\r\n${P.overlayXref} 1\n${String(objAt).padStart(10, "0")} 00000 n\r\n` +
      `trailer\n<</Size ${P.size} /Root ${P.root} ${P.trailerExtra || ""} /Prev ${P.startxref}>>\nstartxref\n${xrefAt}\n%%EOF\n`;
    const add = new TextEncoder().encode(pre + obj + tail);
    const out = new Uint8Array(base.length + add.length);
    out.set(base); out.set(add, base.length);
    return out;
  }

  root.FormFill = { build, svg, pdf };
})(typeof self !== "undefined" ? self : this);

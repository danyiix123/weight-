// DD Form 365-4 filler: builds the placements and the PDF for a full Form F and checks the PDF structure.
//   node test/formf.test.js [out.pdf]
const fs = require("fs"), path = require("path");
global.self = global; global.window = global;
global.atob = global.atob || ((b) => Buffer.from(b, "base64").toString("binary"));
require("../formf/formf.js");
require("../formf-fill.js");
const { compute } = require("../weight.js");
const src = fs.readFileSync(path.join(__dirname, "..", "data", "data.js"), "utf8");
const D = JSON.parse(src.slice(src.indexOf("=") + 1).trim().replace(/;$/, ""));

let fail = 0;
const ok = (name, cond, extra) => { if (!cond) fail++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra ? ": " + extra : ""}`); };

const v = {
  date: "20261202", acftType: "C-130H", from: "DTTA", to: "DTTJ", homeStation: "DTTA", mission: "TEST01", serial: "83-0489 (Z21012)", pilot: "CAPT TEST",
  remarks: "TAIL Z21012.\nTO FUEL 1/2/3/4 8310/7657/7657/8310 (test) - PRIMARY",
  items: [{ ref: "1", weight: 81286, moment: 43513 }, { ref: "3", weight: 2000, moment: 550 }, { ref: "9", weight: 83786, moment: 44198 }],
  crewNo: "5", fuelGal: "4,853",
  payload: [{ paxNo: 63, paxWt: "15,750", paxArm: 420, weight: 15750, moment: 6615 }, { cargo: "PALLET 5", cargoWt: "5,512", cargoArm: 692, weight: 5512, moment: 3814.3 }],
  payloadW: 21262, payloadM: 10429.3,
  toc: { w: 152378, m: 81010, cg: "26.9 % MAC (531.6)" },
  zf: { w: 119378, m: 62794, wText: "119,378", mText: "62,794", cg: "23.5 %" },
  airdrop: { w: 0, m: 0 }, ldgFuel: { w: 20000, m: 11040 }, ldg: { w: 139378, m: 73834, cg: "25.7 % MAC (529.7)" },
  lim: { grossTO: "155,000", grossLDG: "155,000", grossZF: "-", totalTO: "116,786", opFuelLDG: "103,786", opZF: "-", loadTO: "38,214", loadLDG: "51,214", loadZF: "-" },
  cgLim: { to: ["23.0", "30.0"], ldg: ["21.5", "30.0"], zf: ["18.6", "30.0"] }, computedBy: "LT (TEST)",
};
const items = FormFill.build(v);
ok("placements built", items.length > 100, items.length + " texts");
ok("every placement inside the page", items.every((i) => i.box[0] >= 0 && i.box[2] <= 612 && i.box[1] >= 0 && i.box[3] <= 792));
ok("special characters made printable", FormFill.build({ ...v, mission: "A–B ≤ Δ" }).find((i) => i.box === FORMF.layout.text.mission).text === "A-B <= D");
const L = FORMF.layout;
const at = (box) => items.filter((i) => i.box === box).map((i) => i.text).join("");
ok("item 1 weight in the digit boxes", L.digits["1"].slice(0, 6).map(at).join("") === "81286", L.digits["1"].slice(0, 6).map(at).join(""));
ok("item 1 moment in the digit boxes", L.digits["1"].slice(6).map(at).join("") === "43513");
ok("takeoff condition (line 16)", L.digits["16"].map(at).join("") === "15237881010");
ok("remarks keep their lines", items.filter((i) => i.box[0] === L.text.remarks[0] && i.fs === 7.5).length >= 2);

const pdf = Buffer.from(FormFill.pdf(items));
const s = pdf.toString("latin1");
const base = Buffer.from(FORMF.pdf.base64, "base64");
ok("PDF starts with the template", pdf.subarray(0, base.length).equals(base));
const sx = +/startxref\s+(\d+)\s+%%EOF\s*$/.exec(s)[1];
ok("new startxref points at the new xref", s.slice(sx, sx + 4) === "xref");
const off = +new RegExp(`${FORMF.pdf.overlayXref} 1\\n(\\d{10}) 00000 n`).exec(s.slice(sx))[1];
ok("xref entry points at the overlay object", s.slice(off, off + 12).startsWith(`${FORMF.pdf.overlayXref} 0 obj`));
const len = +/<<\/Length (\d+)>>/.exec(s.slice(off))[1];
const body = s.slice(s.indexOf("stream\n", off) + 7);
ok("stream length matches", body.slice(len, len + 10).startsWith("\nendstream"));
ok("trailer chains to the template xref", s.slice(sx).includes(`/Prev ${FORMF.pdf.startxref}`));
if (process.argv[2]) fs.writeFileSync(process.argv[2], pdf), console.log("wrote " + process.argv[2]);
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);

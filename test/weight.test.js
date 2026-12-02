// Engine tests:
//  1. reproduces the Form F of weight.xlsx (its cached values) for the workbook's own example
//  2. CG envelope: limits read back from the digitized Figure 5-9 match the chart's printed corners
//  3. compartment / pallet checks behave as the -9 limits say
//   node test/weight.test.js
const fs = require("fs"), path = require("path");
const { compute, cgLimits } = require("../weight.js");
const src = fs.readFileSync(path.join(__dirname, "..", "data", "data.js"), "utf8");
const D = JSON.parse(src.slice(src.indexOf("=") + 1).trim().replace(/;$/, ""));

let fail = 0;
const near = (name, got, want, tol) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${+got.toFixed(4)} (expected ${want}, tol ${tol})`);
};

// 1. workbook example (Z21012). The workbook converts kg with 2.2; use the same factor here.
const ex = D.workbookExample, e = ex.expect, def = D.defaults, t = D.fleet.find((f) => f.tail === ex.inputs.tail);
const inp = {
  basicWeight: t.basicWeight, basicMoment: t.basicMoment,
  crew: def.crew, crewBaggage: def.crewBaggage, steward: def.steward, emergency: def.emergency, extra: def.extra,
  fuelTakeoff: { outboard: ex.inputs.fuel.outboard[0], inboard: ex.inputs.fuel.inboard[0] },
  fuelLanding: { outboard: ex.inputs.fuel.outboard[1], inboard: ex.inputs.fuel.inboard[1] },
  pax: { count: ex.inputs.pax, each: def.paxWeight, arm: def.paxArm },
  pallets: ex.inputs.palletsKg.map((kg, i) => ({ weight: kg * e.kgToLbUsed, arm: D.pallets.positions[i].arm })),
  netsWeight: D.pallets.defaultNets,
};
// The workbook's operating weight (item 9 = S5+S7+S8+S11) leaves out item 5 (steward equipment)
// and item 6 (emergency equipment). First reproduce it exactly with those two items omitted,
// then check that the correct sum differs only by the steward equipment.
const wbBug = compute({ ...inp, steward: { weight: 0, moment: 0 }, emergency: { weight: 0, arm: 0 } }, D);
near("[as workbook] take-off weight", wbBug.takeoff.weight, e.takeoffWeight, 0.01);
near("[as workbook] take-off %MAC", wbBug.takeoff.mac, e.takeoffMac, 1e-6);
near("[as workbook] landing %MAC", wbBug.landing.mac, e.landingMac, 1e-6);
const r = compute(inp, D);
const S = def.steward;
e.operatingWeight += S.weight; e.operatingMoment += S.moment; e.totalAircraftWeight += S.weight;
e.takeoffWeight += S.weight; e.takeoffMoment += S.moment; e.zeroFuelWeight += S.weight; e.zeroFuelMoment += S.moment;
e.landingWeight += S.weight; e.landingMoment += S.moment;
e.takeoffArm = (e.takeoffMoment * 1000) / e.takeoffWeight; e.takeoffMac = ((e.takeoffArm - D.mac.lemac) / D.mac.length) * 100;
e.landingMac = (((e.landingMoment * 1000) / e.landingWeight - D.mac.lemac) / D.mac.length) * 100;
console.log("     correct Form F (item 5 included):");
near("operating weight", r.operating.weight, e.operatingWeight, 0.01);
near("operating moment", r.operating.moment, e.operatingMoment, 0.01);
near("total aircraft weight", r.totalAircraft.weight, e.totalAircraftWeight, 0.01);
near("payload weight", r.payload.weight, e.payload, 0.01);
near("payload moment", r.payload.moment, e.payloadMoment, 0.01);
near("take-off weight", r.takeoff.weight, e.takeoffWeight, 0.01);
near("take-off moment", r.takeoff.moment, e.takeoffMoment, 0.01);
near("take-off arm", r.takeoff.arm, e.takeoffArm, 1e-6);
near("take-off %MAC", r.takeoff.mac, e.takeoffMac, 1e-6);
near("zero fuel weight", r.zeroFuel.weight, e.zeroFuelWeight, 0.01);
near("zero fuel moment", r.zeroFuel.moment, e.zeroFuelMoment, 0.01);
near("landing weight", r.landing.weight, e.landingWeight, 0.01);
near("landing moment", r.landing.moment, e.landingMoment, 0.01);
near("landing %MAC", r.landing.mac, e.landingMac, 1e-6);

// 2. envelope read-back against the corners printed on Figure 5-9
const L = (gw, ext) => cgLimits(D.envelope, gw, ext);
near("fwd limit at 90,000 lb (vertical 15 % line)", L(90000).fwd, 15, 0.05);
near("aft limit at 150,000 lb (30 % line)", L(150000).aft, 30, 0.05);
near("aft limit at 150,000 lb with external fuel (29.1 % line)", L(150000, true).aft, 29.11, 0.05);
near("fwd limit at 76,000 lb", L(76000).fwd, 15, 0.05);
console.log(`     envelope at 120k: ${L(120000).fwd.toFixed(2)}–${L(120000).aft.toFixed(2)} % (ext fuel ${L(120000, true).fwd.toFixed(2)}–${L(120000, true).aft.toFixed(2)})`);
if (L(70000) !== null || L(180000) !== null) { fail++; console.log("FAIL weights off the chart must give no limits"); } else console.log("ok   weights off the chart give no limits");

// 3. limits
const heavyRamp = compute({ ...inp, pallets: inp.pallets.map((p, i) => ({ ...p, weight: i === 5 ? 5000 : 0 })) }, D);
const ramp = heavyRamp.checks.find((c) => c.name === "Pallet position 6 limit");
if (!ramp || ramp.ok) { fail++; console.log("FAIL 5,000 lb ramp pallet should exceed the 4,664 lb ramp limit"); } else console.log("ok   ramp pallet over 4,664 lb flagged");
const compM = heavyRamp.compartments.find((c) => c.id === "M");
near("ramp pallet split into L and M (half each)", compM.load, 2500, 0.01);

// 4. fuel balance / fuel management (CSTO XX1C-130H-1 Section 5; Examples 4-6 of "Using the charts")
const { fuelManagement } = require("../weight.js");
const FM = (tanks, o) => fuelManagement(tanks, D, { foam: true, phase: "takeoff", ...(o || {}) });
const item = (fm, re) => fm.items.find((i) => re.test(i.name));
const is = (name, got, want) => { const ok = got === want; if (!ok) fail++; console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got} (expected ${want})`); };
const ex4 = FM({ t1: 7000, t4: 7000, t2: 6000, t3: 6000, auxL: 5000, auxR: 5000 });
is("Example 4 is secondary fuel management", ex4.primary, false);
near("Example 4 inboard entry (manual: 12,000)", ex4.entryInboard, 12000, 0);
const ex5 = FM({ t1: 8000, t4: 8000, auxL: 4000, auxR: 4000, extL: 4000, extR: 4000 });
is("Example 5 is secondary", ex5.primary, false);
near("Example 5 inboard entry (manual: 0)", ex5.entryInboard, 0, 0);
const ex6 = FM({ t2: 7500, t3: 7500, auxL: 4000, auxR: 4000, extL: 4000, extR: 4000 });
near("Example 6 inboard entry (manual: 0)", ex6.entryInboard, 0, 0);
const C = D.fuel.capacity.foam;
const full = FM({ t1: C.outboard, t4: C.outboard, t2: C.inboard, t3: C.inboard, auxL: C.auxiliary, auxR: C.auxiliary, extL: C.external, extR: C.external });
is("full tanks (foam) are primary", full.primary, true);
is("full tanks within capacity", item(full, /capacity/).ok, true);
is("primary mains-only 7,000/6,300", FM({ t1: 7000, t4: 7000, t2: 6300, t3: 6300 }).primary, true);
is("outboard only 300 lb above inboard -> secondary", FM({ t1: 7000, t4: 7000, t2: 6700, t3: 6700 }).primary, false);
is("pair No.1/No.4 1,100 lb apart -> NO-GO", item(FM({ t1: 8000, t4: 6900, t2: 7000, t3: 6000 }), /pairs/).ok, false);
is("one aux full, other empty, rest symmetrical -> wing OK", item(FM({ t1: 8310, t4: 8310, t2: 7657, t3: 7657, auxL: 5814 }), /wing/).ok, true);
is("aux exception but rest unbalanced to the same side -> NO-GO", item(FM({ t1: 8310, t4: 7710, t2: 7657, t3: 7657, auxL: 5814 }), /wing/).ok, false);
is("wing 1,400 lb without aux -> OK", item(FM({ t1: 8000, t4: 7300, t2: 7300, t3: 6600 }), /wing/).ok, true);
is("over capacity flagged", item(FM({ t1: 9000, t4: 9000, t2: 8000, t3: 8000 }), /capacity/).ok, false);
is("without foam the same load fits", item(FM({ t1: 8700, t4: 8700, t2: 8000, t3: 8000 }, { foam: false }), /capacity/).ok, true);
const ld = (t, gw) => FM(t, { phase: "landing", grossWeight: gw }).landing.maxSink;
is("landing 125k, No.1/4 6,000, mains 22,600 (foam) -> 540 fpm", ld({ t1: 6000, t4: 6000, t2: 5300, t3: 5300 }, 125000), 540);
is("landing No.1 6,500 (> 6,200 with foam) -> 300 fpm", ld({ t1: 6500, t4: 6500, t2: 5800, t3: 5800 }, 125000), 300);
is("landing 135k -> 300 fpm", ld({ t1: 3000, t4: 3000, t2: 2300, t3: 2300 }, 135000), 300);
is("38,000 EBH: secondary is NO-GO", item(FM({ t1: 7000, t4: 7000, t2: 7000, t3: 7000 }, { ebh38k: true }), /fuel management/).ok, false);
const { distributePrimary } = require("../weight.js");
for (const [tot, foam] of [[46000, true], [20000, true], [32000, false], [12000, true], [1200, true], [61364, true], [64654, false]]) {
  const t = distributePrimary(tot, D, foam), f = FM(t, { foam });
  const s = Object.values(t).reduce((a, b) => a + b, 0);
  const ok = f.primary && f.items.every((i) => i.ok !== false) && Math.abs(s - tot) <= 4;
  if (!ok) fail++;
  console.log(`${ok ? "ok  " : "FAIL"} fill ${tot} lb (${foam ? "foam" : "no foam"}) -> primary, within limits: ${JSON.stringify(t)}`);
}

console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);

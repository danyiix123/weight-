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
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);

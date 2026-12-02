// C-130H weight & balance (Form F) engine.
// All weights in pounds, moments in inch-pounds / 1000 (as on the Form F), arms in inches (fuselage station).
// Data (limits, envelope, defaults) comes from data/data.js (built by tools/build_data.py); every value names its source.
// Works in the browser (window.WeightEngine) and in Node (module.exports).
(function (root) {
  "use strict";

  const mom = (w, arm) => (w * arm) / 1000;
  const sum = (a) => a.reduce((s, x) => s + x, 0);

  // ---------- CG envelope (CSTO XX1C-130H-1 Figure 5-9) ----------
  function xsAt(poly, y, closed) {
    const out = [];
    const n = poly.length, m = closed ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
      if ((y >= Math.min(y1, y2)) && (y <= Math.max(y1, y2)) && y1 !== y2) out.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      else if (y1 === y2 && y === y1) out.push(x1, x2);
    }
    return out;
  }
  // forward / aft CG limits (%MAC) at a gross weight; external = fuel in external tanks
  function cgLimits(env, grossLb, external) {
    const y = grossLb / 1000;
    const xs = xsAt(env.outline, y, true);
    if (xs.length < 2) return null; // outside the chart
    let fwd = Math.min(...xs), aft = Math.max(...xs);
    if (external) {
      const f = xsAt(env.extFwd, y, false), a = xsAt(env.extAft, y, false);
      if (f.length) fwd = Math.max(fwd, Math.min(...f));
      if (a.length) aft = Math.min(aft, Math.max(...a));
    }
    return { fwd, aft };
  }

  // ---------- Form F computation ----------
  function compute(inp, D) {
    const mac = (arm) => ((arm - D.mac.lemac) / D.mac.length) * 100;
    const arm = (w, m) => (w ? (m * 1000) / w : 0);
    const n = (v) => (typeof v === "number" && isFinite(v) ? v : 0);
    const tanks = ["outboard", "inboard", "auxiliary", "external"];
    const fArm = (t) => n(inp.fuelArm && inp.fuelArm[t]) || D.defaults.fuelArm[t];

    // items 1-9: operating weight
    const items = [];
    const add = (ref, name, w, m) => { items.push({ ref, name, weight: n(w), moment: n(m) }); };
    add("1", "Basic weight", inp.basicWeight, inp.basicMoment);
    add("3", "Crew", inp.crew.weight, inp.crew.moment);
    add("4", "Crew baggage", inp.crewBaggage.weight, mom(n(inp.crewBaggage.weight), n(inp.crewBaggage.arm)));
    add("5", "Steward equipment", inp.steward.weight, inp.steward.moment);
    add("6", "Emergency equipment", inp.emergency.weight, mom(n(inp.emergency.weight), n(inp.emergency.arm)));
    add("7", "Extra equipment", inp.extra.weight, mom(n(inp.extra.weight), n(inp.extra.arm)));
    const opW = sum(items.map((i) => i.weight)), opM = sum(items.map((i) => i.moment));

    // fuel
    const fuel = (set) => {
      const per = tanks.map((t) => ({ tank: t, weight: n(set && set[t]), moment: mom(n(set && set[t]), fArm(t)) }));
      return { per, weight: sum(per.map((p) => p.weight)), moment: sum(per.map((p) => p.moment)) };
    };
    const fTO = fuel(inp.fuelTakeoff), fLD = fuel(inp.fuelLanding);
    const external = n(inp.fuelTakeoff && inp.fuelTakeoff.external) > 0;
    const externalLdg = n(inp.fuelLanding && inp.fuelLanding.external) > 0;
    const totW = opW + fTO.weight, totM = opM + fTO.moment;

    // item 13: payload (passengers, pallets, other cargo)
    const paxW = n(inp.pax.count) * n(inp.pax.each), paxM = mom(paxW, n(inp.pax.arm));
    const pallets = (inp.pallets || []).map((p, i) => ({ pos: i + 1, weight: n(p.weight), arm: n(p.arm), moment: mom(n(p.weight), n(p.arm)) }));
    const cargo = (inp.cargo || []).filter((c) => n(c.weight)).map((c) => ({ name: c.name || "Cargo", weight: n(c.weight), arm: n(c.arm), moment: mom(n(c.weight), n(c.arm)) }));
    const payW = paxW + sum(pallets.map((p) => p.weight)) + sum(cargo.map((c) => c.weight));
    const payM = paxM + sum(pallets.map((p) => p.moment)) + sum(cargo.map((c) => c.moment));

    const cond = (name, w, m, ext) => {
      const a = arm(w, m), lim = cgLimits(D.envelope, w, ext);
      const pm = mac(a);
      return { name, weight: w, moment: m, arm: a, mac: pm, limits: lim, cgOk: lim ? pm >= lim.fwd - 1e-9 && pm <= lim.aft + 1e-9 : null };
    };
    const to = cond("Take-off", totW + payW, totM + payM, external);                         // items 16-17
    const zfw = cond("Zero fuel", to.weight - fTO.weight, to.moment - fTO.moment, false);      // item 21
    const airdrop = { weight: n(inp.airdrop && inp.airdrop.weight), arm: n(inp.airdrop && inp.airdrop.arm) };
    const zfwAfterDrop = { weight: zfw.weight - airdrop.weight, moment: zfw.moment - mom(airdrop.weight, airdrop.arm) }; // item 22
    const ldg = cond("Landing", zfwAfterDrop.weight + fLD.weight, zfwAfterDrop.moment + fLD.moment, externalLdg); // items 23-25

    // allowable load (Form F block 13/limitations)
    const G = D.grossWeight, ebh = !!(inp.options && inp.options.ebh38k);
    const toLimit = ebh ? G.ebh38k.grossMax : G.takeoffMax;
    const ldgLimit = ebh ? Math.min(G.ebh38k.grossMax, G.landingMax) : G.landingMax;
    const allow = {
      takeoff: toLimit - totW,
      landing: ldgLimit - (opW + fLD.weight),
      zeroFuel: ebh ? G.ebh38k.zeroFuelMax - opW : null,
    };
    allow.limiting = Math.min(allow.takeoff, allow.landing, allow.zeroFuel === null ? Infinity : allow.zeroFuel);

    // compartment loads: pallets spread over their length, other cargo at its arm
    const comps = D.compartments.list.map((c) => ({ ...c, load: 0 }));
    const outside = [];
    const put = (w, a0, a1, label) => {
      if (!w) return;
      const len = a1 - a0;
      let placed = 0;
      for (const c of comps) {
        const ov = len > 0 ? Math.max(0, Math.min(a1, c.to) - Math.max(a0, c.from)) / len : (a0 >= c.from && a0 < c.to ? 1 : 0);
        if (ov > 0) { c.load += w * ov; placed += w * ov; }
      }
      if (w - placed > 0.5) outside.push({ label, weight: w - placed });
    };
    const half = D.pallets.length / 2;
    pallets.forEach((p) => put(p.weight, p.arm - half, p.arm + half, "Pallet " + p.pos));
    cargo.forEach((c) => put(c.weight, c.arm, c.arm, c.name));
    comps.forEach((c) => { c.ok = c.load <= c.flight + 1e-9; });

    // pallet position limits (-9 chapter 4B)
    const tare = n(D.pallets.emptyPallet) + n(inp.netsWeight);
    const pchk = pallets.filter((p) => p.weight).map((p) => {
      const lim = D.pallets.positions[p.pos - 1] || {};
      if (lim.maxCargo) return { pos: p.pos, ok: p.weight - tare <= lim.maxCargo, text: `cargo ${Math.round(p.weight - tare)} lb (pallet + nets ${tare} lb removed) vs ${lim.maxCargo}` };
      return { pos: p.pos, ok: p.weight <= lim.maxTotal, text: `${Math.round(p.weight)} lb vs ${lim.maxTotal} lb total${lim.ramp ? " (ramp)" : ""}` };
    });

    // checks
    const checks = [];
    const chk = (name, ok, detail) => checks.push({ name, ok, detail });
    chk(`Take-off weight ≤ ${toLimit.toLocaleString("en-US")} lb`, to.weight <= toLimit,
      to.weight > toLimit && !ebh && to.weight <= G.takeoffOverload ? `overload operation (up to ${G.takeoffOverload.toLocaleString("en-US")} lb) requires command approval` : "");
    chk(`Landing weight ≤ ${ldgLimit.toLocaleString("en-US")} lb`, ldg.weight <= ldgLimit,
      ldg.weight > G.normalLanding && ldg.weight <= ldgLimit ? `above ${G.normalLanding.toLocaleString("en-US")} lb: reduced maximum rate of sink (Fig 5-16)` : "");
    if (ebh) {
      chk(`Zero fuel weight ≤ ${G.ebh38k.zeroFuelMax.toLocaleString("en-US")} lb (38,000 EBH)`, zfw.weight <= G.ebh38k.zeroFuelMax);
      chk(`Landing fuel ≥ ${G.ebh38k.landingFuelMin.toLocaleString("en-US")} lb (38,000 EBH)`, fLD.weight >= G.ebh38k.landingFuelMin);
    }
    for (const c of [to, zfw, ldg]) {
      chk(`${c.name} CG within limits`, c.cgOk,
        c.limits ? `${c.mac.toFixed(1)} % MAC (limits ${c.limits.fwd.toFixed(1)}–${c.limits.aft.toFixed(1)} %)` : "weight outside the CG chart (Fig 5-9)");
    }
    chk("Payload ≤ allowable load", payW <= allow.limiting, `${Math.round(payW).toLocaleString("en-US")} vs ${Math.round(allow.limiting).toLocaleString("en-US")} lb`);
    const over = comps.filter((c) => !c.ok);
    chk("Compartment loads within flight limits (-9 Fig 4A-14)", !over.length, over.map((c) => `${c.id}: ${Math.round(c.load)} > ${c.flight}`).join(", "));
    if (outside.length) chk("All cargo on the cargo floor (compartments C–M)", false, outside.map((o) => `${o.label} ${Math.round(o.weight)} lb outside`).join(", "));
    pchk.forEach((p) => chk(`Pallet position ${p.pos} limit`, p.ok, p.text));

    return {
      items, operating: { weight: opW, moment: opM }, fuelTakeoff: fTO, fuelLanding: fLD,
      totalAircraft: { weight: totW, moment: totM },
      pax: { weight: paxW, moment: paxM }, pallets, cargo, payload: { weight: payW, moment: payM },
      takeoff: to, zeroFuel: zfw, landing: ldg, airdrop, allowable: allow, limits: { takeoff: toLimit, landing: ldgLimit },
      compartments: comps, checks,
    };
  }

  const api = { compute, cgLimits };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WeightEngine = api;
})(typeof self !== "undefined" ? self : this);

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

  // ---------- fuel tanks ----------
  const TANK_KEYS = ["t1", "t2", "auxL", "extL", "extR", "auxR", "t3", "t4"]; // left wing tip to right wing tip
  const TYPE = { outboard: ["t1", "t4"], inboard: ["t2", "t3"], auxiliary: ["auxL", "auxR"], external: ["extL", "extR"] };
  const LEFT = ["t1", "t2", "auxL", "extL"], RIGHT = ["t4", "t3", "auxR", "extR"];
  // per-tank fuel; an old-style set given by tank type ({outboard, inboard, ...}) is split evenly left / right
  function splitTanks(set) {
    const v = (x) => (typeof x === "number" && isFinite(x) ? x : 0);
    const s = set || {}, out = {};
    TANK_KEYS.forEach((k) => (out[k] = v(s[k])));
    for (const t in TYPE) if (v(s[t])) TYPE[t].forEach((k) => (out[k] += v(s[t]) / 2));
    return out;
  }

  // Fuel balance and fuel management (CSTO XX1C-130H-1 Section 1D note, Section 5 Fuel Unbalance Limits,
  // Primary / Secondary Fuel Management, Figures 5-5 to 5-8). phase = "takeoff" | "landing".
  function fuelManagement(set, D, opt) {
    const F = D.fuel, tk = splitTanks(set), o = opt || {};
    const cap = o.foam ? F.capacity.foam : F.capacity.noFoam;
    const tot = TANK_KEYS.reduce((s, k) => s + tk[k], 0);
    const side = (keys) => keys.reduce((s, k) => s + tk[k], 0);
    const capOf = (k) => cap[/^t[14]$/.test(k) ? "outboard" : /^t[23]$/.test(k) ? "inboard" : /^aux/.test(k) ? "auxiliary" : "external"];
    const items = [];
    const add = (name, ok, detail, kind) => items.push({ name, ok, detail: detail || "", kind: kind || "limit" });
    const lb = (x) => Math.round(x).toLocaleString("en-US") + " lb";

    // capacities (Figure 1D-7)
    const over = TANK_KEYS.filter((k) => tk[k] > capOf(k) + 0.5);
    add(`Tank fuel within capacity (Fig 1D-7, ${o.foam ? "with" : "without"} foam)`, !over.length && tot <= cap.total + 0.5,
      over.length ? over.map((k) => `${NAME[k]} ${lb(tk[k])} > ${lb(capOf(k))}`).join(", ") : `total ${lb(tot)} of ${lb(cap.total)}`);

    // unbalance limits
    const pairs = [["t1", "t4"], ["t2", "t3"], ["extL", "extR"]];
    const badPairs = pairs.filter(([a, b]) => Math.abs(tk[a] - tk[b]) > F.unbalance.pair + 1e-9);
    add(`Symmetrical tank pairs within ${lb(F.unbalance.pair)} (No. 1/4, No. 2/3, externals)`, !badPairs.length,
      pairs.map(([a, b]) => `${NAME[a]}/${NAME[b]} Δ ${lb(Math.abs(tk[a] - tk[b]))}`).join(" · "));
    const L = side(LEFT), R = side(RIGHT), wingDiff = L - R;
    const auxDiff = tk.auxL - tk.auxR, otherDiff = wingDiff - auxDiff;
    let wingOk = Math.abs(wingDiff) <= F.unbalance.wing + 1e-9, wingNote = `left ${lb(L)}, right ${lb(R)}, Δ ${lb(Math.abs(wingDiff))}`;
    if (!wingOk && Math.abs(auxDiff) > 0) {
      // exception: one auxiliary tank full, the other empty, all other tanks symmetrical or unbalanced toward the opposite side
      const opposite = Math.abs(otherDiff) < 1e-9 || Math.sign(otherDiff) !== Math.sign(auxDiff);
      if (opposite && Math.abs(otherDiff) <= F.unbalance.wing + 1e-9 && !badPairs.length) {
        wingOk = true; wingNote += " — allowed: auxiliary tank exception (other tanks balanced or unbalanced toward the opposite side)";
      }
    }
    add(`Left / right wing within ${lb(F.unbalance.wing)}`, wingOk, wingNote);

    // primary fuel management requirements
    const reasons = [];
    const OI = F.outboardOverInboard;
    const diffs = [["t1", "t2"], ["t4", "t3"]].map(([a, b]) => ({ a, b, d: tk[a] - tk[b] }));
    if (tot >= OI.exceptTotalBelow) {
      diffs.forEach(({ a, b, d }) => {
        if (d < OI.min - 1e-9 || d > OI.max + 1e-9) reasons.push(`${NAME[a]} − ${NAME[b]} = ${lb(d)} (needs ${OI.min.toLocaleString("en-US")}–${OI.max.toLocaleString("en-US")} lb more in the outboard tank)`);
      });
    }
    const auxExt = tk.auxL + tk.auxR + tk.extL + tk.extR;
    if (auxExt > 0) {
      const notFull = ["t1", "t2", "t3", "t4"].filter((k) => tk[k] < capOf(k) - F.mainFullTolerance);
      if (notFull.length) reasons.push(`fuel in auxiliary / external tanks while main tanks are not full (${notFull.map((k) => NAME[k]).join(", ")})`);
    }
    if (badPairs.length || !wingOk) reasons.push("fuel asymmetry outside the unbalance limits");
    const primary = !reasons.length;
    const inboard = tk.t2 + tk.t3, outboard = tk.t1 + tk.t4;
    const entry = Math.max(0, Math.min(inboard, outboard - F.secondaryEntryOffset));
    const chart = o.foam ? (primary ? "Figure 5-5" : "Figure 5-6") : primary ? "Figure 5-7" : "Figure 5-8";
    add(primary ? `Primary fuel management (${chart})` : `SECONDARY fuel management — use ${chart}`,
      primary ? true : o.ebh38k ? false : null,
      primary ? `No. 1/4 carry ${OI.min.toLocaleString("en-US")}–${OI.max.toLocaleString("en-US")} lb more than No. 2/3; mains full while aux / external tanks hold fuel`
        : `${reasons.join("; ")}. Enter ${chart} on the inboard fuel scale at ${lb(entry)} (smaller of No. 2 + 3 = ${lb(inboard)} and No. 1 + 4 − ${F.secondaryEntryOffset.toLocaleString("en-US")} = ${lb(outboard - F.secondaryEntryOffset)}). Secondary fuel management shortens wing life; avoid unless needed for the mission.` +
          (o.ebh38k ? " Aircraft at 38,000 EBH: only primary fuel management is allowed (Fig 5-4 note)." : ""),
      "mgmt");

    // cautions
    const outLess = diffs.filter(({ d }) => d < 0);
    if (outLess.length && tot >= OI.exceptTotalBelow) add("Outboard tanks hold at least as much fuel as inboard", false,
      "not recommended: less fuel in the outboard than the inboard tank" + ((tk.t1 === 0 || tk.t4 === 0) && tot > 0 ? "; outboard tank empty = emergency / ferry for repair only" : ""), "caution");

    // landing: rate of sink (Figures 5-5 / 5-7 note, maximum effort rules)
    let landing = null;
    if (o.phase === "landing") {
      const lim = o.foam ? F.landing540.foam : F.landing540.noFoam;
      const why = [];
      if (o.grossWeight > F.landing540.grossMax) why.push(`gross weight ${lb(o.grossWeight)} > ${lb(F.landing540.grossMax)}`);
      if (Math.max(tk.t1, tk.t4) > lim.outboardTank) why.push(`tank No. ${tk.t1 >= tk.t4 ? 1 : 4} ${lb(Math.max(tk.t1, tk.t4))} > ${lb(lim.outboardTank)}`);
      const mains = tk.t1 + tk.t2 + tk.t3 + tk.t4;
      if (mains > lim.allMains) why.push(`main tanks ${lb(mains)} > ${lb(lim.allMains)}`);
      const ext = tk.extL + tk.extR;
      landing = { maxSink: why.length ? 300 : 540, reasons: why, externalFuel: ext };
      add(`Landing rate of sink limit ${landing.maxSink} fpm`, why.length ? null : true,
        why.length ? why.join("; ") + `. Maximum effort / substandard airfield landings are planned at 540 fpm: reduce wing fuel.` :
          `gross ≤ ${lb(F.landing540.grossMax)}, No. 1/4 ≤ ${lb(lim.outboardTank)} each, mains ≤ ${lb(lim.allMains)}` + (primary ? "" : "; auxiliary tanks may hold any fuel (secondary)"), "landing");
      if (ext > 0) add("External tanks empty for landing", false, `${lb(ext)} in the external tanks: land with little or no usable external fuel (pylon fatigue); required empty for maximum effort landings`, "caution");
    }
    return { tanks: tk, total: tot, left: L, right: R, primary, reasons, entryInboard: entry, chart, items, landing, capacity: cap };
  }
  // split a total fuel load over the tanks in the primary fuel management pattern: main tanks first, each outboard tank
  // above its inboard tank by half the secondary-chart entry offset (the design difference of the Weight Limitations Chart), mains full before the
  // auxiliary tanks, auxiliaries full before the externals; symmetrical left / right.
  function distributePrimary(total, D, foam) {
    const F = D.fuel, cap = foam ? F.capacity.foam : F.capacity.noFoam, out = {};
    TANK_KEYS.forEach((k) => (out[k] = 0));
    let half = Math.max(0, Math.min(+total || 0, cap.total)) / 2;
    const diff = F.secondaryEntryOffset / 2; // per side
    const mains = Math.min(half, cap.outboard + cap.inboard);
    const ob = Math.ceil(Math.min(cap.outboard, Math.max(mains - cap.inboard, mains <= diff ? mains : (mains + diff) / 2)));
    out.t1 = out.t4 = Math.min(ob, cap.outboard); out.t2 = out.t3 = Math.floor(mains - out.t1);
    half -= mains;
    const aux = Math.min(half, cap.auxiliary); out.auxL = out.auxR = aux; half -= aux;
    out.extL = out.extR = Math.min(half, cap.external);
    TANK_KEYS.forEach((k) => (out[k] = Math.floor(out[k])));
    return out;
  }
  const NAME = { t1: "No. 1", t2: "No. 2", t3: "No. 3", t4: "No. 4", auxL: "L aux", auxR: "R aux", extL: "L ext", extR: "R ext" };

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

    // fuel: entered per tank (No. 1-4, left/right auxiliary, left/right external); arms per tank type
    const fuel = (set) => {
      const tk = splitTanks(set);
      const per = tanks.map((t) => {
        const w = TYPE[t].reduce((s, k) => s + tk[k], 0);
        return { tank: t, weight: w, moment: mom(w, fArm(t)) };
      });
      return { tanks: tk, per, weight: sum(per.map((p) => p.weight)), moment: sum(per.map((p) => p.moment)) };
    };
    const fTO = fuel(inp.fuelTakeoff), fLD = fuel(inp.fuelLanding);
    const external = fTO.per[3].weight > 0;
    const externalLdg = fLD.per[3].weight > 0;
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

    // fuel balance and fuel management
    const fo = { foam: !!(inp.options && inp.options.foam), ebh38k: ebh };
    const fuelMgmt = {
      takeoff: fuelManagement(inp.fuelTakeoff, D, { ...fo, phase: "takeoff", grossWeight: to.weight }),
      landing: fuelManagement(inp.fuelLanding, D, { ...fo, phase: "landing", grossWeight: ldg.weight }),
    };
    for (const [ph, lab] of [["takeoff", "Take-off fuel"], ["landing", "Landing fuel"]])
      fuelMgmt[ph].items.forEach((i) => chk(`${lab}: ${i.name}`, i.ok, i.detail));

    return {
      items, operating: { weight: opW, moment: opM }, fuelTakeoff: fTO, fuelLanding: fLD,
      totalAircraft: { weight: totW, moment: totM },
      pax: { weight: paxW, moment: paxM }, pallets, cargo, payload: { weight: payW, moment: payM },
      takeoff: to, zeroFuel: zfw, landing: ldg, airdrop, allowable: allow, limits: { takeoff: toLimit, landing: ldgLimit },
      compartments: comps, checks, fuelMgmt,
    };
  }

  const api = { compute, cgLimits, fuelManagement, distributePrimary, splitTanks, TANK_KEYS, TANK_NAME: NAME };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WeightEngine = api;
})(typeof self !== "undefined" ? self : this);

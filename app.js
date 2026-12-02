// C-130H weight & balance app: page 1 = inputs, page 2 = Form F + CG envelope + compartment loads + checks.
// Calculations: weight.js (WeightEngine). Data: data/data.js (WEIGHT_DATA).
(function () {
  "use strict";
  const D = window.WEIGHT_DATA, E = window.WeightEngine;
  const K = { inputs: "weight.inputs.v1", fleet: "weight.fleet.v1", unit: "weight.unit", theme: "weight.theme" };
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const KG = D.defaults.kgToLb;
  const TANKS = [["outboard", "Outboard (No. 1 & 4)"], ["inboard", "Inboard (No. 2 & 3)"], ["auxiliary", "Auxiliary"], ["external", "External"]];

  // ---------- state (cargo weights stored in lb) ----------
  function defaults() {
    const d = D.defaults, ex = D.workbookExample.inputs;
    return {
      date: new Date().toISOString().slice(0, 10), mission: "", from: "", to: "", home: "", by: "",
      tail: D.fleet[0].tail, ebh: "No",
      crewW: d.crew.weight, crewM: d.crew.moment, bagW: d.crewBaggage.weight, bagArm: d.crewBaggage.arm,
      stewW: d.steward.weight, stewM: d.steward.moment, emerW: d.emergency.weight, emerArm: d.emergency.arm,
      extraW: d.extra.weight, extraArm: d.extra.arm,
      fuelTO: { outboard: ex.fuel.outboard[0], inboard: ex.fuel.inboard[0], auxiliary: 0, external: 0 },
      fuelLD: { outboard: ex.fuel.outboard[1], inboard: ex.fuel.inboard[1], auxiliary: 0, external: 0 },
      fuelArm: { ...d.fuelArm },
      paxCount: ex.pax, paxEach: d.paxWeight, paxArm: d.paxArm,
      pallets: D.pallets.positions.map((p, i) => ({ w: (ex.palletsKg[i] || 0) * KG, arm: p.arm })),
      nets: D.pallets.defaultNets,
      cargo: [], adW: 0, adArm: 0,
    };
  }
  let st = Object.assign(defaults(), load(K.inputs) || {});
  let unit = load(K.unit) || "kg";
  const fleet = D.fleet.map((f) => ({ ...f }));
  const savedFleet = load(K.fleet);
  if (savedFleet) for (const f of fleet) { const s = savedFleet[f.tail]; if (s) Object.assign(f, s); }
  const tailRec = () => fleet.find((f) => f.tail === st.tail) || fleet[0];
  const persist = () => { save(K.inputs, st); const m = {}; fleet.forEach((f) => (m[f.tail] = { basicWeight: f.basicWeight, basicMoment: f.basicMoment })); save(K.fleet, m); };

  // ---------- units ----------
  const toShow = (lb) => (unit === "kg" ? lb / KG : lb);
  const fromShow = (v) => (unit === "kg" ? v * KG : v);
  const fmt = (x, d) => (x === null || x === undefined || !isFinite(x) ? "" : (+x.toFixed(d ?? 0)).toLocaleString("en-US", { maximumFractionDigits: d ?? 0 }));
  const fmtIn = (x) => (x === null || x === undefined || x === "" ? "" : String(+(+x).toFixed(1)));

  // ---------- inputs page ----------
  const form = document.getElementById("input-form");
  // field: [key, label, kind ("lb" plain pounds | "cw" cargo weight in kg/lb | "num" | "text" | "date"), unit text]
  const row = (key, label, kind, u, val) => {
    const v = val !== undefined ? val : st[key];
    const shown = kind === "cw" ? fmtIn(toShow(+v || 0)) : v ?? "";
    const type = kind === "text" ? "text" : kind === "date" ? "date" : "number";
    return `<label class="field"><span class="flabel">${esc(label)}</span><span class="fctl"><input data-k="${key}" data-kind="${kind}" type="${type}" ${type === "number" ? 'inputmode="decimal" step="any"' : ""} value="${esc(shown)}">${u ? `<span class="unit">${esc(kind === "cw" ? unit : u)}</span>` : ""}</span></label>`;
  };
  const select = (key, label, opts) => `<label class="field"><span class="flabel">${esc(label)}</span><span class="fctl"><select data-k="${key}">${opts.map((o) => `<option${String(o) === String(st[key]) ? " selected" : ""}>${esc(o)}</option>`).join("")}</select></span></label>`;
  const group = (title, body, note) => `<fieldset class="group"><legend>${esc(title)}</legend><div class="grid">${body}</div>${note ? `<p class="hint">${note}</p>` : ""}</fieldset>`;

  function buildForm() {
    const t = tailRec();
    let h = `<div class="unitbar"><span>Cargo &amp; passenger weights in</span><div class="seg"><button type="button" data-unit="kg" class="${unit === "kg" ? "on" : ""}">kg</button><button type="button" data-unit="lb" class="${unit === "lb" ? "on" : ""}">lb</button></div></div>`;
    h += group("Mission", row("date", "Date", "date") + row("mission", "Mission", "text") + row("from", "From", "text") + row("to", "To", "text") + row("home", "Home station", "text") + row("by", "Computed by", "text"));
    h += group("Aircraft",
      select("tail", "Tail number", fleet.map((f) => f.tail)) +
      `<label class="field"><span class="flabel">Basic weight (item 1)</span><span class="fctl"><input data-fleet="basicWeight" type="number" inputmode="decimal" step="any" value="${t.basicWeight ?? ""}" placeholder="enter"><span class="unit">lb</span></span></label>` +
      `<label class="field"><span class="flabel">Basic moment / 1000</span><span class="fctl"><input data-fleet="basicMoment" type="number" inputmode="decimal" step="any" value="${t.basicMoment ?? ""}" placeholder="enter"><span class="unit"></span></span></label>` +
      select("ebh", "Aircraft at 38,000 equivalent baseline hours", ["No", "Yes"]),
      "Basic weight and moment are saved per tail on this device. Only Z21012 came from your workbook; enter the others from each aircraft's weight &amp; balance record.");
    h += group("Crew and equipment (Form F items 3–7, pounds)",
      row("crewW", "Crew weight (item 3)", "num", "lb") + row("crewM", "Crew moment / 1000", "num", "") +
      row("bagW", "Crew baggage weight (item 4)", "num", "lb") + row("bagArm", "Crew baggage arm", "num", "in") +
      row("stewW", "Steward equipment weight (item 5)", "num", "lb") + row("stewM", "Steward equipment moment / 1000", "num", "") +
      row("emerW", "Emergency equipment weight (item 6)", "num", "lb") + row("emerArm", "Emergency equipment arm", "num", "in") +
      row("extraW", "Extra equipment weight (item 7)", "num", "lb") + row("extraArm", "Extra equipment arm", "num", "in"));
    h += `<fieldset class="group"><legend>Fuel (pounds)</legend><table class="ftab"><thead><tr><th>Tank</th><th>Take-off</th><th>Landing</th><th>Arm</th></tr></thead><tbody>` +
      TANKS.map(([k, n]) => `<tr><th>${n}</th><td><input data-fuel="fuelTO.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelTO[k] ?? 0}"></td><td><input data-fuel="fuelLD.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelLD[k] ?? 0}"></td><td><input data-fuel="fuelArm.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelArm[k] ?? ""}"></td></tr>`).join("") +
      `</tbody></table><p class="hint">Fuel arm 552 for every tank as in your workbook (the -5 fuel moment tables were not supplied). Fuel in the external tanks selects the external-fuel CG limits of Figure 5-9.</p></fieldset>`;
    h += group("Passengers", row("paxCount", "Number of passengers", "num", "") + row("paxEach", "Weight per passenger", "cw", "") + row("paxArm", "Passenger arm", "num", "in"), "Workbook values: 250 lb per passenger at arm 420.");
    h += `<fieldset class="group"><legend>Pallets (HCU-6/E, weight as built up)</legend><table class="ftab"><thead><tr><th>Position</th><th>Weight (${unit})</th><th>Arm</th><th>Limit</th></tr></thead><tbody>` +
      st.pallets.map((p, i) => { const L = D.pallets.positions[i]; return `<tr><th>${i + 1}${L.ramp ? " (ramp)" : ""}</th><td><input data-pal="${i}.w" type="number" inputmode="decimal" step="any" value="${fmtIn(toShow(p.w || 0))}"></td><td><input data-pal="${i}.arm" type="number" inputmode="decimal" step="any" value="${p.arm}"></td><td class="lim">${L.maxCargo ? fmt(L.maxCargo) + " lb cargo" : fmt(L.maxTotal) + " lb total"}</td></tr>`; }).join("") +
      `</tbody></table><div class="grid">${row("nets", "Nets weight per pallet (for the position 1–4 cargo check)", "num", "lb")}</div><p class="hint">-9 chapter 4B: positions 1–4 up to 10,000 lb of cargo; position 5 8,500 lb including pallet and nets; position 6 (ramp) 4,664 lb total. Empty pallet 290 lb. Pallet arms from your workbook.</p></fieldset>`;
    h += `<fieldset class="group"><legend>Other cargo</legend><table class="ftab"><thead><tr><th>Item</th><th>Weight (${unit})</th><th>Station (arm)</th><th></th></tr></thead><tbody>` +
      st.cargo.map((c, i) => `<tr><td><input data-cargo="${i}.name" type="text" value="${esc(c.name)}"></td><td><input data-cargo="${i}.w" type="number" inputmode="decimal" step="any" value="${fmtIn(toShow(c.w || 0))}"></td><td><input data-cargo="${i}.arm" type="number" inputmode="decimal" step="any" value="${c.arm ?? ""}"></td><td><button type="button" class="ghost small" data-del="${i}">✕</button></td></tr>`).join("") +
      `</tbody></table><button type="button" class="ghost small" id="add-cargo">+ Add cargo item</button><p class="hint">Vehicles and loose cargo at their CG station. Cargo floor: FS 245 (compartment C) to FS 869 (end of M).</p></fieldset>`;
    h += group("Air drop (Form F item 22)", row("adW", "Air drop load", "cw", "") + row("adArm", "Air drop load arm", "num", "in"));
    form.innerHTML = h;
  }

  form.addEventListener("input", (ev) => {
    const el = ev.target, v = el.value, num = v === "" ? 0 : +v;
    if (el.dataset.k) {
      const k = el.dataset.k, kind = el.dataset.kind;
      st[k] = el.tagName === "SELECT" || kind === "text" || kind === "date" ? v : kind === "cw" ? fromShow(num) : num;
      if (k === "tail") { persist(); buildForm(); return; }
    } else if (el.dataset.fleet) {
      tailRec()[el.dataset.fleet] = v === "" ? null : num;
    } else if (el.dataset.fuel) {
      const [a, b] = el.dataset.fuel.split("."); st[a][b] = num;
    } else if (el.dataset.pal) {
      const [i, f] = el.dataset.pal.split("."); st.pallets[+i][f] = f === "w" ? fromShow(num) : num;
    } else if (el.dataset.cargo) {
      const [i, f] = el.dataset.cargo.split("."); st.cargo[+i][f] = f === "name" ? v : f === "w" ? fromShow(num) : num;
    }
    persist();
  });
  form.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.unit) { unit = b.dataset.unit; save(K.unit, unit); buildForm(); }
    else if (b.id === "add-cargo") { st.cargo.push({ name: "", w: 0, arm: 500 }); persist(); buildForm(); }
    else if (b.dataset.del !== undefined) { st.cargo.splice(+b.dataset.del, 1); persist(); buildForm(); }
  });
  document.getElementById("btn-reset").addEventListener("click", () => {
    if (!confirm("Reset all inputs to the workbook example? (Basic weights per tail are kept.)")) return;
    st = defaults(); persist(); buildForm();
  });
  document.getElementById("btn-compute").addEventListener("click", () => show("card"));

  // ---------- compute + Form F ----------
  function engineInput() {
    const t = tailRec();
    return {
      basicWeight: +t.basicWeight || 0, basicMoment: +t.basicMoment || 0,
      crew: { weight: st.crewW, moment: st.crewM }, crewBaggage: { weight: st.bagW, arm: st.bagArm },
      steward: { weight: st.stewW, moment: st.stewM }, emergency: { weight: st.emerW, arm: st.emerArm }, extra: { weight: st.extraW, arm: st.extraArm },
      fuelTakeoff: st.fuelTO, fuelLanding: st.fuelLD, fuelArm: st.fuelArm,
      pax: { count: st.paxCount, each: st.paxEach, arm: st.paxArm },
      pallets: st.pallets.map((p) => ({ weight: p.w, arm: p.arm })), netsWeight: st.nets,
      cargo: st.cargo.map((c) => ({ name: c.name, weight: c.w, arm: c.arm })),
      airdrop: { weight: st.adW, arm: st.adArm }, options: { ebh38k: st.ebh === "Yes" },
    };
  }

  function render() {
    const t = tailRec();
    const r = E.compute(engineInput(), D);
    const w = (x) => fmt(x), m = (x) => fmt(x, 1);
    const pct = (c) => (c ? c.mac.toFixed(1) + " %" : "");
    const arm1 = (c) => (c ? c.arm.toFixed(1) : "");
    const lim = (c) => (c.limits ? `${c.limits.fwd.toFixed(1)} – ${c.limits.aft.toFixed(1)} %` : "off chart");
    const it = (n) => r.items.find((i) => i.ref === n) || { weight: 0, moment: 0 };
    const line = (ref, name, wt, mo, cls) => `<tr class="${cls || ""}"><td class="ref">${ref}</td><td>${name}</td><td class="n">${wt}</td><td class="n">${mo}</td></tr>`;
    const tank = (k, n) => { const a = r.fuelTakeoff.per.find((p) => p.tank === k), b = r.fuelLanding.per.find((p) => p.tank === k);
      return `<tr><td>${n}</td><td class="n">${w(a.weight)}</td><td class="n">${m(a.moment)}</td><td class="n">${w(b.weight)}</td><td class="n">${m(b.moment)}</td></tr>`; };
    const pay = [];
    if (r.pax.weight) pay.push(line("", `Passengers ${st.paxCount} × ${fmt(st.paxEach)} lb @ ${st.paxArm}`, w(r.pax.weight), m(r.pax.moment)));
    r.pallets.forEach((p) => { if (p.weight) pay.push(line("", `Pallet ${p.pos} @ ${p.arm}`, w(p.weight), m(p.moment))); });
    r.cargo.forEach((c) => pay.push(line("", `${esc(c.name)} @ ${c.arm}`, w(c.weight), m(c.moment))));
    if (!pay.length) pay.push(line("", "—", "", ""));

    document.getElementById("formf").innerHTML = `
      <div class="title">WEIGHT AND BALANCE CLEARANCE · FORM F</div>
      <table class="ff-head"><tr>
        <td><span>DATE</span>${esc(st.date)}</td><td><span>AIRCRAFT TYPE</span>C-130H</td><td><span>FROM</span>${esc(st.from)}</td><td><span>HOME STATION</span>${esc(st.home)}</td></tr><tr>
        <td><span>MISSION</span>${esc(st.mission)}</td><td><span>SERIAL NO.</span>${esc(t.tail)} (${esc(t.serial)})</td><td><span>TO</span>${esc(st.to)}</td><td><span>COMPUTED BY</span>${esc(st.by)}</td></tr></table>
      <div class="ff-cols">
        <div>
          <table class="ff"><thead><tr><th>Fuel</th><th colspan="2">Take-off</th><th colspan="2">Landing</th></tr><tr><th>Tanks</th><th>Weight</th><th>Mom/1000</th><th>Weight</th><th>Mom/1000</th></tr></thead><tbody>
            ${TANKS.map(([k, n]) => tank(k, n.split(" (")[0])).join("")}
            <tr class="tot"><td>Totals</td><td class="n">${w(r.fuelTakeoff.weight)}</td><td class="n">${m(r.fuelTakeoff.moment)}</td><td class="n">${w(r.fuelLanding.weight)}</td><td class="n">${m(r.fuelLanding.moment)}</td></tr></tbody></table>
          <table class="ff"><thead><tr><th>Limitations</th><th>Take-off</th><th>Landing</th><th>Zero fuel</th></tr></thead><tbody>
            <tr><td>Allowable gross weight</td><td class="n">${w(r.limits.takeoff)}</td><td class="n">${w(r.limits.landing)}</td><td class="n">${st.ebh === "Yes" ? w(D.grossWeight.ebh38k.zeroFuelMax) : "—"}</td></tr>
            <tr><td>Total aircraft wt / operating + fuel</td><td class="n">${w(r.totalAircraft.weight)}</td><td class="n">${w(r.operating.weight + r.fuelLanding.weight)}</td><td class="n">${st.ebh === "Yes" ? w(r.operating.weight) : "—"}</td></tr>
            <tr class="tot"><td>Allowable load</td><td class="n">${w(r.allowable.takeoff)}</td><td class="n">${w(r.allowable.landing)}</td><td class="n">${r.allowable.zeroFuel === null ? "—" : w(r.allowable.zeroFuel)}</td></tr>
            <tr><td>CG limits (Fig 5-9)</td><td class="n">${lim(r.takeoff)}</td><td class="n">${lim(r.landing)}</td><td class="n">${lim(r.zeroFuel)}</td></tr>
            <tr class="tot"><td>Limiting allowable load</td><td class="n" colspan="3">${w(r.allowable.limiting)} lb</td></tr></tbody></table>
        </div>
        <div>
          <table class="ff"><thead><tr><th>Ref</th><th>Item</th><th>Weight</th><th>Mom/1000</th></tr></thead><tbody>
            ${line("1", "Basic weight", w(it("1").weight), m(it("1").moment))}
            ${line("3", "Crew", w(it("3").weight), m(it("3").moment))}
            ${line("4", "Crew baggage", w(it("4").weight), m(it("4").moment))}
            ${line("5", "Steward equipment", w(it("5").weight), m(it("5").moment))}
            ${line("6", "Emergency equipment", w(it("6").weight), m(it("6").moment))}
            ${line("7", "Extra equipment", w(it("7").weight), m(it("7").moment))}
            ${line("9", "Operating weight", w(r.operating.weight), m(r.operating.moment), "tot")}
            ${line("10", "Take-off fuel", w(r.fuelTakeoff.weight), m(r.fuelTakeoff.moment))}
            ${line("12", "Total aircraft weight", w(r.totalAircraft.weight), m(r.totalAircraft.moment), "tot")}
            <tr class="sub"><td class="ref">13</td><td colspan="3">Distribution of allowable load</td></tr>
            ${pay.join("")}
            ${line("15", "Total payload", w(r.payload.weight), m(r.payload.moment), "tot")}
            ${line("16", "Take-off condition", w(r.takeoff.weight), m(r.takeoff.moment), "tot")}
            ${line("17", "Take-off CG — arm / % MAC", arm1(r.takeoff), pct(r.takeoff), "cg " + (r.takeoff.cgOk === false ? "bad" : ""))}
            ${line("21", "Zero fuel weight", w(r.zeroFuel.weight), m(r.zeroFuel.moment))}
            ${line("", "Zero fuel CG — arm / % MAC", arm1(r.zeroFuel), pct(r.zeroFuel), "cg " + (r.zeroFuel.cgOk === false ? "bad" : ""))}
            ${line("22", "Less air drop load", r.airdrop.weight ? "−" + w(r.airdrop.weight) : "", r.airdrop.weight ? "−" + m((r.airdrop.weight * r.airdrop.arm) / 1000) : "")}
            ${line("23", "Estimated landing fuel", w(r.fuelLanding.weight), m(r.fuelLanding.moment))}
            ${line("24", "Estimated landing condition", w(r.landing.weight), m(r.landing.moment), "tot")}
            ${line("25", "Landing CG — arm / % MAC", arm1(r.landing), pct(r.landing), "cg " + (r.landing.cgOk === false ? "bad" : ""))}
          </tbody></table>
        </div>
      </div>
      <div class="foot">C-130H · Form F · %MAC = (arm − ${D.mac.lemac}) ÷ ${D.mac.length}</div>`;

    document.getElementById("cgchart").innerHTML = `<h2>CG envelope · Figure 5-9 Center of Gravity Limitations</h2>${cgSvg(r)}<p class="hint">Solid: recommended area. Dashed: limits with fuel in the external tanks${+st.fuelTO.external > 0 ? " (applied to take-off)" : ""}. Digitized from CSTO XX1C-130H-1 Figure 5-9.</p>`;

    document.getElementById("comps").innerHTML = `<h2>Compartment loads (cargo) · -9 Figure 4A-14 flight limits</h2><table class="ctab"><thead><tr><th>Comp</th><th>Stations</th><th>Load lb</th><th>Flight limit</th><th></th></tr></thead><tbody>` +
      r.compartments.map((c) => `<tr class="${c.ok ? "" : "bad"}"><td>${c.id}</td><td>${c.from}–${c.to}</td><td class="n">${c.load ? fmt(c.load) : ""}</td><td class="n">${fmt(c.flight)}</td><td class="bar"><span style="width:${Math.min(100, (c.load / c.flight) * 100).toFixed(0)}%"></span></td></tr>`).join("") +
      `</tbody></table><p class="hint">Pallets are spread over their 88-inch length; other cargo is counted at its station. Ground (loading) limits are higher: see -9 Figure 4A-14 sheet 1.</p>`;

    const banners = [];
    if (!t.basicWeight || !t.basicMoment) banners.push(["bad", `Basic weight / moment for ${t.tail} not entered: enter them on the Inputs page (Aircraft).`]);
    if (r.takeoff.weight > D.grossWeight.takeoffMax && st.ebh !== "Yes") banners.push(["warn", "Take-off weight above 155,000 lb: overload operation, command approval required (Fig 5-16)."]);
    document.getElementById("banners").innerHTML = banners.map(([k, x]) => `<div class="banner ${k}">${esc(x)}</div>`).join("");
    document.getElementById("checks").innerHTML = "<h2>Go / no-go checks</h2>" + r.checks.map((c) =>
      `<div class="chk ${c.ok === null ? "na" : c.ok ? "go" : "nogo"}"><span class="st">${c.ok === null ? "CHECK" : c.ok ? "GO" : "NO-GO"}</span><span>${esc(c.name)}${c.detail ? `<small>${esc(c.detail)}</small>` : ""}</span></div>`).join("");
  }

  // CG envelope chart (SVG, x = %MAC 14..32, y = gross weight 70..180 thousand lb)
  function cgSvg(r) {
    const W = 640, H = 460, L = 58, R = 16, T = 14, B = 44;
    const X = (x) => L + ((x - 14) / 18) * (W - L - R), Y = (y) => T + ((180 - y) / 110) * (H - T - B);
    const env = D.envelope, path = (pts) => pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + "," + Y(p[1]).toFixed(1)).join(" ");
    let g = "";
    for (let x = 14; x <= 32; x += 2) g += `<line class="gl" x1="${X(x)}" y1="${T}" x2="${X(x)}" y2="${H - B}"/><text class="tk" x="${X(x)}" y="${H - B + 16}" text-anchor="middle">${x}</text>`;
    for (let y = 70; y <= 180; y += 10) g += `<line class="gl" x1="${L}" y1="${Y(y)}" x2="${W - R}" y2="${Y(y)}"/><text class="tk" x="${L - 6}" y="${Y(y) + 4}" text-anchor="end">${y}</text>`;
    g += `<path class="env" d="${path(env.outline)} Z"/><path class="ext" d="${path(env.extFwd)}"/><path class="ext" d="${path(env.extAft)}"/>`;
    const pts = [[r.takeoff, "TO", "p-to"], [r.landing, "LDG", "p-ld"], [r.zeroFuel, "ZFW", "p-zf"]];
    for (const [c, lab, cls] of pts) {
      if (!c.weight) continue;
      const x = X(Math.max(13, Math.min(33, c.mac))), y = Y(Math.max(68, Math.min(182, c.weight / 1000)));
      g += `<circle class="${cls}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"/><text class="pl ${cls}" x="${(x + 9).toFixed(1)}" y="${(y - 8).toFixed(1)}">${lab} ${c.mac.toFixed(1)} %</text>`;
    }
    g += `<text class="ax" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">C.G. location – % M.A.C.</text><text class="ax" transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">Gross weight – 1,000 lb</text>`;
    return `<svg class="cgsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="CG envelope with take-off, landing and zero fuel points">${g}</svg>`;
  }

  // ---------- navigation, theme ----------
  function show(page) {
    document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === "page-" + page));
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.page === page));
    if (page === "card") render();
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("[data-page],[data-goto]").forEach((b) => b.addEventListener("click", () => show(b.dataset.page || b.dataset.goto)));
  document.getElementById("btn-print").addEventListener("click", () => window.print());

  const themeBtn = document.getElementById("btn-theme");
  const ICON = { auto: "◐", day: "☀", night: "☾" }, NAME = { auto: "Auto", day: "Day", night: "Night" };
  function applyTheme(mode) {
    if (mode === "day" || mode === "night") document.documentElement.dataset.theme = mode; else delete document.documentElement.dataset.theme;
    const dark = mode === "night" || (mode !== "day" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? "#16181c" : "#f2f3f5";
    themeBtn.innerHTML = `<span aria-hidden="true">${ICON[mode]}</span><span class="tlabel">${NAME[mode]}</span>`;
  }
  let theme = (() => { try { return localStorage.getItem(K.theme) || "auto"; } catch (e) { return "auto"; } })();
  applyTheme(theme);
  themeBtn.addEventListener("click", () => { theme = theme === "auto" ? "day" : theme === "day" ? "night" : "auto"; try { localStorage.setItem(K.theme, theme); } catch (e) {} applyTheme(theme); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme(theme));

  buildForm();
  window.__weight = { render, state: () => st, compute: () => E.compute(engineInput(), D) };
})();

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
  // individual tanks, left wing tip to right wing tip (CSTO XX1C-130H-1 Figure 1D-7)
  const TANK_ROWS = [["t1", "No. 1 (left outboard)"], ["t2", "No. 2 (left inboard)"], ["auxL", "Left auxiliary"], ["extL", "Left external"],
    ["extR", "Right external"], ["auxR", "Right auxiliary"], ["t3", "No. 3 (right inboard)"], ["t4", "No. 4 (right outboard)"]];
  const capKey = (k) => (/^t[14]$/.test(k) ? "outboard" : /^t[23]$/.test(k) ? "inboard" : /^aux/.test(k) ? "auxiliary" : "external");

  // ---------- state (cargo weights stored in lb) ----------
  function defaults() {
    const d = D.defaults, ex = D.workbookExample.inputs;
    return {
      date: new Date().toISOString().slice(0, 10), mission: "", from: "", to: "", home: "", by: "", pilot: "", remarks: "", crewCount: "",
      tail: D.fleet[0].tail, ebh: "No",
      crewW: d.crew.weight, crewM: d.crew.moment, bagW: d.crewBaggage.weight, bagArm: d.crewBaggage.arm,
      stewW: d.steward.weight, stewM: d.steward.moment, emerW: d.emergency.weight, emerArm: d.emergency.arm,
      extraW: d.extra.weight, extraArm: d.extra.arm,
      // the workbook example's totals, spread over the tanks in the primary fuel management pattern
      fuelTO: E.distributePrimary(ex.fuel.outboard[0] + ex.fuel.inboard[0], D, true),
      fuelLD: E.distributePrimary(ex.fuel.outboard[1] + ex.fuel.inboard[1], D, true),
      foam: "Yes",
      fuelArm: { ...d.fuelArm },
      paxCount: ex.pax, paxEach: d.paxWeight, paxArm: d.paxArm,
      pallets: D.pallets.positions.map((p, i) => ({ w: (ex.palletsKg[i] || 0) * KG, arm: p.arm })),
      nets: D.pallets.defaultNets,
      cargo: [], adW: 0, adArm: 0,
    };
  }
  let st = Object.assign(defaults(), load(K.inputs) || {});
  // inputs saved by the first version held fuel by tank type: split them left / right
  for (const k of ["fuelTO", "fuelLD"]) if (st[k] && !("t1" in st[k])) st[k] = E.splitTanks(st[k]);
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
    h += group("Mission", row("date", "Date", "date") + row("mission", "Mission", "text") + row("from", "From", "text") + row("to", "To", "text") + row("home", "Home station", "text") + row("pilot", "Pilot", "text") + row("by", "Computed by", "text") +
      `<label class="field wide"><span class="flabel">Remarks (Form F)</span><span class="fctl"><textarea data-k="remarks" data-kind="text" rows="3">${esc(st.remarks)}</textarea></span></label>`);
    h += group("Aircraft",
      select("tail", "Tail number", fleet.map((f) => f.tail)) +
      `<label class="field"><span class="flabel">Basic weight (item 1)</span><span class="fctl"><input data-fleet="basicWeight" type="number" inputmode="decimal" step="any" value="${t.basicWeight ?? ""}" placeholder="enter"><span class="unit">lb</span></span></label>` +
      `<label class="field"><span class="flabel">Basic moment / 1000</span><span class="fctl"><input data-fleet="basicMoment" type="number" inputmode="decimal" step="any" value="${t.basicMoment ?? ""}" placeholder="enter"><span class="unit"></span></span></label>` +
      select("ebh", "Aircraft at 38,000 equivalent baseline hours", ["No", "Yes"]),
      "Basic weight and moment are saved per tail on this device. Only Z21012 came from your workbook; enter the others from each aircraft's weight &amp; balance record.");
    h += group("Crew and equipment (Form F items 3–7, pounds)",
      row("crewCount", "Number of crew (item 3)", "num", "") + row("crewW", "Crew weight (item 3)", "num", "lb") + row("crewM", "Crew moment / 1000", "num", "") +
      row("bagW", "Crew baggage weight (item 4)", "num", "lb") + row("bagArm", "Crew baggage arm", "num", "in") +
      row("stewW", "Steward equipment weight (item 5)", "num", "lb") + row("stewM", "Steward equipment moment / 1000", "num", "") +
      row("emerW", "Emergency equipment weight (item 6)", "num", "lb") + row("emerArm", "Emergency equipment arm", "num", "in") +
      row("extraW", "Extra equipment weight (item 7)", "num", "lb") + row("extraArm", "Extra equipment arm", "num", "in"));
    const cap = st.foam === "Yes" ? D.fuel.capacity.foam : D.fuel.capacity.noFoam;
    h += `<fieldset class="group"><legend>Fuel by tank (pounds)</legend><div class="grid">${select("foam", "Explosion suppressant foam in fuel tanks", ["Yes", "No"])}</div>` +
      `<table class="ftab"><thead><tr><th>Tank</th><th>Take-off</th><th>Landing</th><th>Capacity</th></tr></thead><tbody>` +
      TANK_ROWS.map(([k, n]) => `<tr${k === "extR" ? ' class="rwing"' : ""}><th>${n}</th><td><input data-fuel="fuelTO.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelTO[k] ?? 0}"></td><td><input data-fuel="fuelLD.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelLD[k] ?? 0}"></td><td class="lim">${fmt(cap[capKey(k)])}</td></tr>`).join("") +
      `<tr class="tot"><th>Total</th><td class="n" id="fuel-to-tot"></td><td class="n" id="fuel-ld-tot"></td><td class="lim">${fmt(cap.total)}</td></tr>` +
      `<tr class="dist"><th>Fill from a total</th><td><input id="dist-to" type="number" inputmode="decimal" step="any" placeholder="total lb"></td><td><input id="dist-ld" type="number" inputmode="decimal" step="any" placeholder="total lb"></td><td><button type="button" class="ghost small" id="btn-dist">Fill tanks</button></td></tr></tbody></table>` +
      `<p class="hint">Fill tanks spreads a total over the tanks in the primary fuel management pattern: main tanks first with No. 1 and No. 4 about ${fmt(D.fuel.secondaryEntryOffset / 2)} lb above No. 2 and No. 3, then the auxiliary tanks, then the externals, left and right equal.</p>` +
      `<p class="hint">Capacities: usable fuel, Figure 1D-7. The Form F page checks the unbalance limits, primary or secondary fuel management and the landing rate-of-sink fuel limits (see Fuel balance there).</p>` +
      `<table class="ftab"><thead><tr><th>Fuel arm (in)</th>${TANKS.map(([, n]) => `<th>${n.split(" (")[0]}</th>`).join("")}</tr></thead><tbody><tr><th>Arm</th>${TANKS.map(([k]) => `<td><input data-fuel="fuelArm.${k}" type="number" inputmode="decimal" step="any" value="${st.fuelArm[k] ?? ""}"></td>`).join("")}</tr></tbody></table>` +
      `<p class="hint">Fuel arms as in your workbook (the -5 fuel moment tables were not supplied). Fuel in the external tanks selects the external-fuel CG limits of Figure 5-9.</p></fieldset>`;
    h += group("Passengers", row("paxCount", "Number of passengers", "num", "") + row("paxEach", "Weight per passenger", "cw", "") + row("paxArm", "Passenger arm", "num", "in"), `Workbook values: ${D.defaults.paxWeight} lb per passenger at arm ${D.defaults.paxArm}.`);
    h += `<fieldset class="group"><legend>Pallets (HCU-6/E, weight as built up)</legend><table class="ftab"><thead><tr><th>Position</th><th>Weight (${unit})</th><th>Arm</th><th>Limit</th></tr></thead><tbody>` +
      st.pallets.map((p, i) => { const L = D.pallets.positions[i]; return `<tr><th>${i + 1}${L.ramp ? " (ramp)" : ""}</th><td><input data-pal="${i}.w" type="number" inputmode="decimal" step="any" value="${fmtIn(toShow(p.w || 0))}"></td><td><input data-pal="${i}.arm" type="number" inputmode="decimal" step="any" value="${p.arm}"></td><td class="lim">${L.maxCargo ? fmt(L.maxCargo) + " lb cargo" : fmt(L.maxTotal) + " lb total"}</td></tr>`; }).join("") +
      `</tbody></table><div class="grid">${row("nets", "Nets weight per pallet (for the position 1–4 cargo check)", "num", "lb")}</div><p class="hint">Limits per position from the -9 chapter 4B (shown in the table); empty pallet ${D.pallets.emptyPallet} lb. Pallet arms from your workbook.</p></fieldset>`;
    h += `<fieldset class="group"><legend>Other cargo</legend><table class="ftab"><thead><tr><th>Item</th><th>Weight (${unit})</th><th>Station (arm)</th><th></th></tr></thead><tbody>` +
      st.cargo.map((c, i) => `<tr><td><input data-cargo="${i}.name" type="text" value="${esc(c.name)}"></td><td><input data-cargo="${i}.w" type="number" inputmode="decimal" step="any" value="${fmtIn(toShow(c.w || 0))}"></td><td><input data-cargo="${i}.arm" type="number" inputmode="decimal" step="any" value="${c.arm ?? ""}"></td><td><button type="button" class="ghost small" data-del="${i}">✕</button></td></tr>`).join("") +
      `</tbody></table><button type="button" class="ghost small" id="add-cargo">+ Add cargo item</button><p class="hint">Vehicles and loose cargo at their CG station, on the cargo floor (compartments C to M).</p></fieldset>`;
    h += group("Air drop (Form F item 22)", row("adW", "Air drop load", "cw", "") + row("adArm", "Air drop load arm", "num", "in"));
    form.innerHTML = h;
    fuelTotals();
  }
  function fuelTotals() {
    const tot = (o) => Object.values(o).reduce((s, x) => s + (+x || 0), 0);
    const a = document.getElementById("fuel-to-tot"), b = document.getElementById("fuel-ld-tot");
    if (a) a.textContent = fmt(tot(st.fuelTO));
    if (b) b.textContent = fmt(tot(st.fuelLD));
  }

  form.addEventListener("input", (ev) => {
    const el = ev.target, v = el.value, num = v === "" ? 0 : +v;
    if (el.dataset.k) {
      const k = el.dataset.k, kind = el.dataset.kind;
      st[k] = el.tagName === "SELECT" || el.tagName === "TEXTAREA" || kind === "text" || kind === "date" ? v : kind === "cw" ? fromShow(num) : num;
      if (k === "tail" || k === "foam") { persist(); buildForm(); return; }
    } else if (el.dataset.fleet) {
      tailRec()[el.dataset.fleet] = v === "" ? null : num;
    } else if (el.dataset.fuel) {
      const [a, b] = el.dataset.fuel.split("."); st[a][b] = num; fuelTotals();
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
    else if (b.id === "btn-dist") {
      for (const [id, k] of [["dist-to", "fuelTO"], ["dist-ld", "fuelLD"]]) {
        const v = document.getElementById(id).value;
        if (v !== "") st[k] = E.distributePrimary(+v, D, st.foam === "Yes");
      }
      persist(); buildForm();
    }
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
      airdrop: { weight: st.adW, arm: st.adArm }, options: { ebh38k: st.ebh === "Yes", foam: st.foam === "Yes" },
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

    lastFormF = formFValues(r, t);
    document.getElementById("formf").innerHTML =
      `<div class="formf-tools"><span class="formf-title">DD Form 365-4 · Weight and Balance Clearance Form F – Transport</span>` +
      `<button type="button" class="primary small" id="btn-pdf">Download PDF</button><button type="button" class="ghost small" id="btn-print2">Print</button></div>` +
      `<div class="formf-scroll">${FormFill.svg(FormFill.build(lastFormF))}</div>` +
      `<p class="hint">Weights in pounds, moments in inch-pounds / 1000 (rounded to whole numbers in the boxes). Lines 19 and 20 repeat 16 and 17 (no corrections). Remarks: fuel by tank and fuel management are added before your own remarks. Sign the form after printing.</p>`;

    document.getElementById("cgchart").innerHTML = `<h2>CG envelope · Figure 5-9 Center of Gravity Limitations</h2>${cgSvg(r)}<p class="hint">Solid: recommended area. Dashed: limits with fuel in the external tanks${r.fuelTakeoff.per[3].weight > 0 ? " (applied to take-off)" : ""}. Digitized from CSTO XX1C-130H-1 Figure 5-9.</p>`;

    document.getElementById("comps").innerHTML = `<h2>Compartment loads (cargo) · -9 Figure 4A-14 flight limits</h2><table class="ctab"><thead><tr><th>Comp</th><th>Stations</th><th>Load lb</th><th>Flight limit</th><th></th></tr></thead><tbody>` +
      r.compartments.map((c) => `<tr class="${c.ok ? "" : "bad"}"><td>${c.id}</td><td>${c.from}–${c.to}</td><td class="n">${c.load ? fmt(c.load) : ""}</td><td class="n">${fmt(c.flight)}</td><td class="bar"><span style="width:${Math.min(100, (c.load / c.flight) * 100).toFixed(0)}%"></span></td></tr>`).join("") +
      `</tbody></table><p class="hint">Pallets are spread over their 88-inch length; other cargo is counted at its station. Ground (loading) limits are higher: see -9 Figure 4A-14 sheet 1.</p>`;

    document.getElementById("fuelbal").innerHTML = fuelPanel(r);

    const banners = [];
    if (!t.basicWeight || !t.basicMoment) banners.push(["bad", `Basic weight / moment for ${t.tail} not entered: enter them on the Inputs page (Aircraft).`]);
    const sec = [!r.fuelMgmt.takeoff.primary && "take-off", !r.fuelMgmt.landing.primary && "landing"].filter(Boolean);
    if (sec.length) banners.push([st.ebh === "Yes" ? "bad" : "warn", `Secondary fuel management (${sec.join(" and ")} fuel)${st.ebh === "Yes" ? ": not allowed at 38,000 EBH" : ""}. See Fuel balance.`]);
    if (r.takeoff.weight > D.grossWeight.takeoffMax && st.ebh !== "Yes") banners.push(["warn", `Take-off weight above ${D.grossWeight.takeoffMax.toLocaleString("en-US")} lb: overload operation, command approval required (Fig 5-16).`]);
    document.getElementById("banners").innerHTML = banners.map(([k, x]) => `<div class="banner ${k}">${esc(x)}</div>`).join("");
    document.getElementById("checks").innerHTML = "<h2>Go / no-go checks</h2>" + r.checks.map((c) =>
      `<div class="chk ${c.ok === null ? "na" : c.ok ? "go" : "nogo"}"><span class="st">${c.ok === null ? "CHECK" : c.ok ? "GO" : "NO-GO"}</span><span>${esc(c.name)}${c.detail ? `<small>${esc(c.detail)}</small>` : ""}</span></div>`).join("");
  }

  // ---------- DD Form 365-4 values ----------
  let lastFormF = null;
  function formFValues(r, t) {
    const w = (x) => fmt(x), cg = (c) => (c && c.weight ? `${c.mac.toFixed(1)} % MAC (${c.arm.toFixed(1)})` : "");
    const lims = (c) => (c && c.limits ? [c.limits.fwd.toFixed(1), c.limits.aft.toFixed(1)] : null);
    const ebh = st.ebh === "Yes", fmT = r.fuelMgmt.takeoff, fmL = r.fuelMgmt.landing;
    const tanks = (fm) => `1/2/3/4 ${[fm.tanks.t1, fm.tanks.t2, fm.tanks.t3, fm.tanks.t4].map(Math.round).join("/")}` +
      (fm.tanks.auxL || fm.tanks.auxR ? ` AUX ${Math.round(fm.tanks.auxL)}/${Math.round(fm.tanks.auxR)}` : "") +
      (fm.tanks.extL || fm.tanks.extR ? ` EXT ${Math.round(fm.tanks.extL)}/${Math.round(fm.tanks.extR)}` : "");
    const auto = [
      `TAIL ${t.tail}${ebh ? " (38,000 EBH LIMITS)" : ""}. FOAM ${st.foam === "Yes" ? "YES" : "NO"}.`,
      `TO FUEL ${tanks(fmT)} - ${fmT.primary ? "PRIMARY" : "SECONDARY"} FUEL MGMT.`,
      `LDG FUEL ${tanks(fmL)} - ${fmL.primary ? "PRIMARY" : "SECONDARY"} FUEL MGMT. MAX SINK ${fmL.landing ? fmL.landing.maxSink : ""} FPM.`,
    ];
    const payload = [];
    if (r.pax.weight) payload.push({ paxNo: st.paxCount, paxWt: w(r.pax.weight), paxArm: st.paxArm, weight: r.pax.weight, moment: r.pax.moment });
    r.pallets.forEach((p) => { if (p.weight) payload.push({ cargo: `PALLET ${p.pos}`, cargoWt: w(p.weight), cargoArm: p.arm, weight: p.weight, moment: p.moment }); });
    r.cargo.forEach((c) => payload.push({ cargo: c.name, cargoWt: w(c.weight), cargoArm: c.arm, weight: c.weight, moment: c.moment }));
    const items = r.items.filter((i) => i.weight).map((i) => ({ ref: i.ref, weight: i.weight, moment: i.moment }));
    items.push({ ref: "9", weight: r.operating.weight, moment: r.operating.moment },
      { ref: "10", weight: r.fuelTakeoff.weight, moment: r.fuelTakeoff.moment },
      { ref: "12", weight: r.totalAircraft.weight, moment: r.totalAircraft.moment });
    const dens = D.fuel.densityLbPerGal;
    return {
      date: (st.date || "").replace(/-/g, ""), acftType: "C-130H", from: st.from, to: st.to, homeStation: st.home,
      mission: st.mission, serial: t.serial ? `${t.serial} (${t.tail})` : t.tail, pilot: st.pilot,
      remarks: auto.join("\n") + (st.remarks ? "\n" + st.remarks : ""),
      items, crewNo: st.crewCount ? String(st.crewCount) : "", fuelGal: r.fuelTakeoff.weight && dens ? fmt(r.fuelTakeoff.weight / dens) : "",
      payload, payloadW: r.payload.weight, payloadM: r.payload.moment,
      toc: { w: r.takeoff.weight, m: r.takeoff.moment, cg: cg(r.takeoff) },
      zf: { w: r.zeroFuel.weight, m: r.zeroFuel.moment, wText: w(r.zeroFuel.weight), mText: fmt(r.zeroFuel.moment), cg: r.zeroFuel.weight ? r.zeroFuel.mac.toFixed(1) + " %" : "" },
      airdrop: { w: r.airdrop.weight, m: (r.airdrop.weight * r.airdrop.arm) / 1000 },
      ldgFuel: { w: r.fuelLanding.weight, m: r.fuelLanding.moment }, ldg: { w: r.landing.weight, m: r.landing.moment, cg: cg(r.landing) },
      lim: {
        grossTO: w(r.limits.takeoff), grossLDG: w(r.limits.landing), grossZF: ebh ? w(D.grossWeight.ebh38k.zeroFuelMax) : "-",
        totalTO: w(r.totalAircraft.weight), opFuelLDG: w(r.operating.weight + r.fuelLanding.weight), opZF: ebh ? w(r.operating.weight) : "-",
        loadTO: w(r.allowable.takeoff), loadLDG: w(r.allowable.landing), loadZF: r.allowable.zeroFuel === null ? "-" : w(r.allowable.zeroFuel),
      },
      cgLim: { to: lims(r.takeoff), ldg: lims(r.landing), zf: lims(r.zeroFuel) },
      computedBy: st.by,
    };
  }
  function saveFormFPdf() {
    if (!lastFormF) render();
    const bytes = FormFill.pdf(FormFill.build(lastFormF));
    const name = `FormF_${tailRec().tail}_${(st.date || "").replace(/-/g, "")}.pdf`;
    if (window.AndroidBridge && window.AndroidBridge.savePdf) {
      let b = ""; for (let i = 0; i < bytes.length; i += 0x8000) b += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      window.AndroidBridge.savePdf(btoa(b), name);
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function printFormF() {
    if (window.AndroidBridge && window.AndroidBridge.print) window.AndroidBridge.print(`Form F ${tailRec().tail}`);
    else window.print();
  }
  document.getElementById("formf").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.id === "btn-pdf") saveFormFPdf(); else if (b.id === "btn-print2") printFormF();
  });

  // fuel balance panel: tanks laid out wing tip to wing tip, unbalance and fuel management per phase
  function fuelPanel(r) {
    const N = E.TANK_NAME, order = E.TANK_KEYS;
    const rowFor = (lab, fm) => {
      const cells = order.map((k) => {
        const c = fm.capacity[capKey(k)], v = fm.tanks[k];
        const pct = c ? Math.max(0, Math.min(100, (v / c) * 100)) : 0;
        return `<td class="tk${v > c + 0.5 ? " over" : ""}"><span class="lvl" style="height:${pct.toFixed(0)}%"></span><b>${fmt(v)}</b></td>`;
      }).join("");
      const d = fm.left - fm.right;
      return `<tr><th>${lab}</th>${cells}</tr><tr class="sum"><td></td><td colspan="4">Left wing ${fmt(fm.left)} lb</td><td colspan="4">Right wing ${fmt(fm.right)} lb</td></tr>` +
        `<tr class="sum"><td></td><td colspan="8">Δ wing ${fmt(Math.abs(d))} lb${d ? (d > 0 ? " left heavy" : " right heavy") : ""} · No.1 − No.2 ${fmt(fm.tanks.t1 - fm.tanks.t2)} · No.4 − No.3 ${fmt(fm.tanks.t4 - fm.tanks.t3)} · ` +
        `<span class="mg ${fm.primary ? "pri" : "sec"}">${fm.primary ? "PRIMARY" : "SECONDARY"} · ${fm.chart}</span>${fm.primary ? "" : ` · inboard entry ${fmt(fm.entryInboard)} lb`}` +
        `${fm.landing ? ` · max rate of sink <b>${fm.landing.maxSink} fpm</b>` : ""}</td></tr>`;
    };
    return `<h2>Fuel balance &amp; fuel management · CSTO XX1C-130H-1 Sections 1D and 5</h2><div class="fscroll"><table class="fbal"><thead><tr><th></th>${order.map((k) => `<th>${N[k]}</th>`).join("")}</tr></thead><tbody>` +
      rowFor("Take-off", r.fuelMgmt.takeoff) + rowFor("Landing", r.fuelMgmt.landing) +
      `</tbody></table></div><p class="hint">Unbalance limits: ${fmt(D.fuel.unbalance.pair)} lb between tanks of a symmetrical pair (main or external); ${fmt(D.fuel.unbalance.wing)} lb wing to wing, except one auxiliary tank full and the other empty when all other tanks are symmetrical or unbalanced toward the opposite side. Primary fuel management: No. 1 and No. 4 carry ${fmt(D.fuel.outboardOverInboard.min)}–${fmt(D.fuel.outboardOverInboard.max)} lb more than No. 2 and No. 3 (unless total fuel is below ${fmt(D.fuel.outboardOverInboard.exceptTotalBelow)} lb), and the main tanks are full while the auxiliary or external tanks hold fuel. Any other distribution is secondary fuel management (Figure 5-6 / 5-8, entered on the inboard fuel scale). Main tanks count as full within ${fmt(D.fuel.mainFullTolerance)} lb of capacity (taxi and take-off fuel; app assumption).</p>`;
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
  document.getElementById("btn-print").addEventListener("click", () => printFormF());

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

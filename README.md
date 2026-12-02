# C-130H Weight & Balance (Form F)

A weight & balance app for the C-130H: page 1 collects the load (aircraft, crew and equipment, fuel by tank, passengers, pallets 1–6, other cargo, air drop); page 2 shows the **Form F** (items 1–25, fuel table, limitations, allowable load), the **CG envelope** with the take-off, landing and zero-fuel points, the **compartment loads**, and go / no-go checks. Cargo weights can be entered in kg or lb. Day / night / auto theme; offline; printable.

> **Planning aid only.** Not an approved technical order. Cross-check against the manuals and the aircraft's weight & balance records before flight.

## Where the numbers come from

| Item | Source |
|---|---|
| CG limits (forward / aft % MAC by gross weight; external-fuel limits) | CSTO XX1C-130H-1, Figure 5-9, digitized from the PDF vectors (`tools/extract_cg_envelope.py`) |
| Gross weight limits (155,000 / 175,000 overload / 130,000 normal landing; 38,000-EBH limits) | CSTO XX1C-130H-1, Section 5, Figure 5-16 and text |
| Compartments, stations, flight / ground capacity | CSTO XX1C-130A-9, Figures 2-5 and 4A-14 |
| Pallet position limits (10,000 / 8,500 / 4,664 ramp), pallet 290 lb | CSTO XX1C-130A-9, chapter 4B |
| LEMAC 487.4, MAC 164.5; pallet arms; passenger weight / arm; fuel arm 552; crew and equipment defaults; Z21012 basic weight | the unit's `weight.xlsx` (not in the supplied manuals) |

Differences from `weight.xlsx`: the workbook's operating weight (item 9) leaves out items 5 and 6 (steward and emergency equipment); its CG-limit tables are the chart rounded to whole percent, in places on the unsafe side; it converts kg with 2.2 instead of 2.20462. The app follows the manuals.

## Data is not in this repository

The data file is transcribed from export-controlled manuals and is **git-ignored**. Generate it locally:

```
python tools/extract_cg_envelope.py --pdf "<path>/CSTO XX1C-130H-1 change 7.pdf"
# write data/manual_data.json (kept locally / with the unit)
python tools/build_data.py
```

## Build and publish

```
node test/weight.test.js            # engine checks (workbook example, envelope, limits)
python tools/build_single.py        # dist/C130-Weight.html, one offline file
node tools/build_pages.mjs          # docs/: passphrase-locked site for GitHub Pages
python android/build_apk.py         # dist/C130-Weight.apk (Android 7.0+)
```

GitHub Pages: *Settings → Pages → Deploy from a branch → `main` / `/docs`*. Only the encrypted `docs/payload.bin` is published. The APK carries the same encrypted payload; its signing key (`android/release.keystore`, `android/keystore.properties`) is git-ignored: keep it, updates must be signed with the same key.

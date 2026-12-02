# C-130H Weight & Balance (Form F)

A weight & balance app for the C-130H: page 1 collects the load (aircraft, crew and equipment, fuel in each of the 8 tanks, passengers, pallets 1–6, other cargo, air drop); page 2 shows the official **DD Form 365-4 (Form F – Transport)** filled in (download as PDF or print), the **CG envelope** with the take-off, landing and zero-fuel points, the **fuel balance** (unbalance limits, primary or secondary fuel management, landing rate of sink), the **compartment loads**, and go / no-go checks. Cargo weights can be entered in kg or lb. Day / night / auto theme; offline; printable.

> **Planning aid only.** Not an approved technical order. Cross-check against the manuals and the aircraft's weight & balance records before flight.

## Where the numbers come from

| Item | Source |
|---|---|
| CG limits (forward / aft % MAC by gross weight; external-fuel limits) | CSTO XX1C-130H-1, Figure 5-9, digitized from the PDF vectors (`tools/extract_cg_envelope.py`) |
| Gross weight limits (design, overload, normal landing; 38,000-EBH limits) | CSTO XX1C-130H-1, Section 5, Figure 5-16 and text |
| Fuel tank capacities, fuel unbalance limits, primary / secondary fuel management, landing rate-of-sink fuel limits | CSTO XX1C-130H-1, Figure 1D-7, Section 1D fuel management note, Section 5 and Figures 5-5 to 5-8 notes |
| Compartments, stations, flight / ground capacity | CSTO XX1C-130A-9, Figures 2-5 and 4A-14 |
| Pallet position limits, empty pallet weight | CSTO XX1C-130A-9, chapter 4B |
| LEMAC and MAC length; pallet arms; passenger weight / arm; fuel arms; crew and equipment defaults; Z21012 basic weight | the unit's `weight.xlsx` (not in the supplied manuals) |

Differences from `weight.xlsx`: the workbook's operating weight (item 9) leaves out items 5 and 6 (steward and emergency equipment); its CG-limit tables are the chart rounded to whole percent, in places on the unsafe side; it converts kg with a rounded factor; it enters fuel as two totals only, so tank capacities, balance and fuel management cannot be checked. The app follows the manuals.

## Data is not in this repository

The data file is transcribed from export-controlled manuals and is **git-ignored**. Generate it locally:

```
python tools/extract_cg_envelope.py --pdf "<path>/CSTO XX1C-130H-1 change 7.pdf"
# write data/manual_data.json (kept locally / with the unit)
python tools/build_data.py
```

## DD Form 365-4

`tools/build_formf.py --pdf <fillable DD 365-4>` makes `formf/formf.js`: the blank Transport side (sample entries and form fields removed), its field layout, and the template the app completes with one appended content stream (`formf-fill.js`). The same placements draw the form on screen and in the PDF. On Android the app saves the PDF through the system "save as" dialog and prints through the Android print service.

## Build and publish

```
node test/weight.test.js            # engine checks (workbook example, envelope, limits, fuel)
node test/formf.test.js             # DD 365-4 placements and PDF structure
python tools/build_single.py        # dist/C130-Weight.html, one offline file
node tools/build_pages.mjs          # docs/: passphrase-locked site for GitHub Pages
python android/build_apk.py         # dist/C130-Weight.apk (Android 7.0+)
```

GitHub Pages: *Settings → Pages → Deploy from a branch → `main` / `/docs`*. Only the encrypted `docs/payload.bin` is published. The APK carries the same encrypted payload; its signing key (`android/release.keystore`, `android/keystore.properties`) is git-ignored: keep it, updates must be signed with the same key.

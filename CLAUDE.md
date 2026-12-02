# fab-viewer: ProVent HCE shop-floor QR app

This app belongs to **ProVent HCE** (Quebec manufacturer of commercial kitchen hoods; brand outside Quebec:
FAST / Fast Kitchen Hoods Inc.). Address used on drawings: 10400, BLVD DU GOLF, ANJOU, QUEBEC, H1J 2Y7,
TÉLÉ: (514) 643-0642. The user is the draftsman (SolidWorks) and works in the controls department.

It is one of several linked projects. The others live on the user's PC (Claude desktop session "ECO",
not visible from a cloud chat):
- **ECO unit model**: `D:\eco\ECO30-NOV30\ECO.SLDASM`, parametric (global variables `H` = interior height,
  `W` = base width = interior width − 1/8"). ECO = grease filtration unit (prefilters → bag filters → absolute filters).
- **Item code system** and **11x17 drawing template** (title block, logo, address).
- Phone tech-support knowledge base.

## How this app ties in
- **The QR code goes in the drawing title block.** The template has room for a ~0.75–1" square picture.
- **Part number = item code.** Use the codes below exactly, uppercase, no spaces.
- One drawing per *base code* covers every size (the drawing carries a size table), so the QR / page id is the
  **base code** (`ECO-T05`). Size variants (`ECO-T05-W24`, `-W36`…) differ only in the sized dimensions.
  Each page has a **Sizes** table from `part.json` → `"sizes": [{ "code": "ECO-T05-W36", "models": ["ECO-30"],
  "blank": { "length": 34.6875, "width": 10.3125 } or null, "current": true }]` (one row per code, same code = same piece;
  `current` = the size the rest of the page describes; `null` blank shows "not modelled yet").
- **Replacing a drawing PDF:** also set `"drawingVersion"` in part.json to the first 8 characters of the new PDF's
  SHA-256 (`sha256sum drawing.pdf | cut -c1-8`). The link becomes `drawing.pdf?v=<that>`, so phones skip their cached
  copy (GitHub Pages lets browsers keep files 10 minutes).
- Page order: key facts (material, gauge, shear) → drawing PDF button (`"drawing": "drawing.pdf"` in the part folder)
  → Sizes → Notes → Bends → cut list / components → welding. No 3D-model download button, no bend-count box.
- Last note on a page = the raw flat-pattern size, written `Unrounded shear: 34.688" x 10.325".` (don't mention
  SolidWorks). Take the exact value from the flat pattern's `Bounding-Box` sketch geometry, then show **3 decimals,
  dropping trailing zeros** (23.75, not 23.750; 34.6875 → 34.688; 10.325306 → 10.325). Round half up after first
  rounding to 6 decimals: the geometry can read 34.68749999999999, which must give 34.688, not 34.687.
- Sample parts BRK-1001 and FRM-2001 are demos and can be deleted once real parts are in.
- **Shear (blank) sizes come from SolidWorks**, never guessed: each part's configuration-specific `Description`
  property is an expression for the flat pattern's bounding box (`$PRPWLD:"Sheet<1>:Bounding Box Length" x …Width`).
  Round to the nearest 1/16" as on the drawings and keep the raw value in the "Unrounded shear" note.
  `parts/ECO-D26` (H24: 23.75 × 10.325 → 23 3/4" × 10 5/16") and `parts/ECO-T05` (W36: 34.688 × 10.325 →
  34 11/16" × 10 5/16") use this.

## Item code system (v3.3, 2026-12-01)
Format `ECO-T05-W36` = family · section letter + the shop's old part number · size suffix.

| Letter | Français (atelier) | English | Contents |
|---|---|---|---|
| T | Top | Top | top subassembly |
| B | Bas | Bottom | bottom subassembly |
| D | Dos | Back | back subassembly |
| F | Fond | Frame | base frame (weldment), `ECO-F01` |
| C | Caisson | Casing | outer panels, collar, flat bar |
| P | Porte | Door | door panels P40 (big) / P41 (small), brackets + bracket covers (P40A/B, P41A/B), door assemblies P90 / P91 |
| A | Accessoires | Accessories | plumbing box (A92 assy, A58 body, A59 door, A60 knob) |
| H | Hardware | Hardware | lock, handle, door stop, hinge |
| M | Multi | Multi | pieces used in several sections |

- Special numbers: `00` = the whole subassembly of a section (`ECO-T00`), `50+` = new parts, `90+` = assemblies of
  accessories/doors (`ECO-P90`, `ECO-P91`, `ECO-A92`).
- Size suffix = nominal **interior filter opening**: widths `W24 W36 W48 W60 W72`, heights `H12 H24 H36 H48`,
  both `W48H24` (width first), `00` = same in every size. The revision is never in the code (REV box).
- Models (interior H × W): ECO-10 12¼×23 11/16 (H12 W24) · ECO-20 24¼×23 11/16 (H24 W24) · ECO-30 24¼×35¼ (H24 W36) ·
  ECO-40 24¼×47¼ (H24 W48) · ECO-50 24¼×58¾ (H24 W60) · ECO-60 FLAT 24¼×70⅞ (H24 W72) · ECO-60 36¼×47¼ (H36 W48) ·
  ECO-80 48¼×47¼ (H48 W48) · ECO-100 48¼×58¾ (H48 W60).
- Gauges used: 16 GA = 0.0598", 18 GA = 0.0478" (steel); 4A casing piece is AISI 430.

## Rules for working here
- Never invent dimensions, blank sizes or gauges: take them from the SolidWorks flat pattern / cut list or ask.
- Keep the shop language simple and bilingual-friendly (Québec shop French is fine).
- The repo is **public**: no prices, customer names or job numbers.

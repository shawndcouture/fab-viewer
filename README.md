# Shop Floor Parts — QR code → 3D model + fab info

Scan the QR code in a drawing's title block and the phone opens a page with:

- a **3D model** you can spin, zoom, and **measure** (tap two points; it snaps to corners and edges)
- **material, gauge/thickness, and shear (blank) size** in big print, in inches with fractions or in mm
- **bends** (angle, up/down, radius)
- **weldment cut list** (qty, length, miter angles, with a small sketch of each cut)
- links to the sheet metal parts inside a weldment, plus weld notes, finish, and notes
- an optional **animation video** and **drawing PDF**
- a **revision check**: if the printed drawing is older than what's on the site, the page shows a warning

It's a plain website with no server, database, or monthly cost. You host it once and add parts by uploading folders.

---

## 1. Put it online (one time, ~15 minutes)

**GitHub Pages is the recommended host.** It's free, and it keeps a history of every change, which gives you a record of revisions.

1. Make a free account at github.com.
2. Click **New repository**. Name it e.g. `fab-viewer` and set it to **Public**. (Free Pages needs a public repo; see *Privacy* below.)
3. Click **uploading an existing file**, drag in **everything inside** this folder (`index.html`, `editor.html`, `assets`, `vendor`, `parts`), and click **Commit**.
4. Go to **Settings › Pages**. Under *Branch* pick `main` and `/ (root)`, then **Save**.
5. About a minute later your site is live at `https://YOURNAME.github.io/fab-viewer/`.
6. Edit `assets/config.js` (on GitHub, click the file, then the pencil icon). Set `SITE_URL` to that address and `SHOP_NAME` to your shop's name.

Other free hosts also work, as long as they serve plain files: Netlify (drag-and-drop the folder at app.netlify.com/drop) and Cloudflare Pages.

> Pick the address carefully. Every QR code you print points at it. If you'd like a custom domain later (e.g. `parts.yourshop.com`), set it up **before** printing drawings.

## 2. Add a part (each time)

1. **Export from SOLIDWORKS:** File › Save As › **STL**. In Options choose **Binary**, units **Inches**, resolution **Fine**. Weldments and assemblies export as one STL. If your version offers **GLB**, that works too and keeps colors.
2. Open **`editor.html`** on your site (there's a link at the bottom of the home page).
3. Fill in the form:
   - **Sheet metal:** material, gauge (thickness fills itself in for standard gauges), and shear size. The shear size comes from the flat pattern's cut list properties, **Bounding Box Length × Width**. Boxes accept `6.79`, `6 13/16`, or `172.5mm`.
   - **Weldment:** right-click the cut list table in your drawing › Save As › Excel. Copy the rows, paste them into *Paste from a SOLIDWORKS cut list*, and click Replace.
   - Add the model file. Check that the size shown matches your part, so you know the units are right.
4. Click **Download part package**. You get a zip containing a `parts` folder.
5. Upload that `parts` folder to your site, merging it with the existing one (GitHub: *Add file › Upload files*, then drag it in).
6. In the drawing: **Insert › Picture** › `qr-PARTNUMBER-revX.png`. Size it about 0.75–1" square in the title block.

**Revising a part:** in the editor, type the part number and click **Load**. Make your changes, **raise the revision letter**, download, upload, and put the new QR on the new drawing. Shop copies of the old drawing will now show the "revision mismatch" warning.

## 3. Adding an animation

In SOLIDWORKS, a Motion Study can be saved as a video (Save Animation). Phones need **MP4**, so if you get an AVI, convert it with the free HandBrake app (preset "Fast 720p"). Add it in section 6 of the editor. A **Video** button then appears on the part page. The frame demo (FRM-2001) includes a sample video.

---

## Good to know

- **Privacy:** anyone with a link can open a part page, and the part numbers can be listed from the home page. If your designs are confidential, either remove `parts/index.json` (the home list then goes away and parts open only by QR or exact number), or host on Cloudflare Pages with Cloudflare Access to require a login.
- **File size:** keep models under ~20 MB so they load fast on a phone over shop Wi-Fi. If one is huge, use a coarser STL resolution. GitHub's web upload limit is 25 MB per file.
- **Measuring accuracy:** points snap to the model's real corners and edges, so corner-to-corner readings are exact (to the nearest 1/16" in fraction display; the decimal is shown underneath). On curved surfaces like holes, the snap lands on the nearest facet of the model, so zoom in for small features. Hole-center snapping isn't built yet.
- **Units:** the in/mm switch at the top is remembered on each phone.
- **Offline libraries:** the 3D engine (three.js), QR generator, and zip tool are bundled in `vendor/`, so nothing depends on outside services except the Barlow font, which falls back to the phone's own font.

## Files

```
index.html          the page the QR opens (also the part search page)
editor.html         office tool: form → part package + QR code
assets/config.js    your shop name + site address   ← edit this
assets/             app code and styles
vendor/             three.js, QR and zip libraries (MIT licensed)
parts/index.json    list of parts for the home page search
parts/<PART#>/      part.json, model.stl, optional animation.mp4, drawing.pdf, qr png
```

### part.json reference

All lengths are inches (or set `"units": "mm"`).

```json
{
  "id": "BRK-1001", "title": "Motor mount bracket", "rev": "B", "type": "sheet", "qty": 4,
  "model": "model.stl", "modelUnits": "in",
  "material": "A36 HR steel", "gauge": "11 GA", "thickness": 0.1196,
  "blank": { "length": 6.79, "width": 6 },
  "bends": [{ "angle": 90, "direction": "UP", "radius": 0.125, "note": "" }],
  "cutList": [{ "item": 1, "qty": 2, "description": "2x2x11GA tube", "length": 48, "angle1": 45, "angle2": 45 }],
  "components": [{ "qty": 2, "id": "BRK-1001", "description": "Bracket" }],
  "weld": "3/16\" fillet all around", "finish": "Powder coat black",
  "notes": ["Deburr all edges"], "animation": "animation.mp4", "drawing": "drawing.pdf"
}
```

`type` is one of `sheet`, `weldment`, `part`, or `assembly`. Sections with no data are hidden automatically.

# City Online — Aerial → 3D City Builder

> Reconstruct an editable Three.js city — buildings, streets, roads, trees and
> vegetation — from an aerial / orthophoto image, and edit it like a level
> editor. The full computer-vision pipeline runs in your browser, zero backend.

Full design document: [`docs/city-online-module-design.md`](../../docs/city-online-module-design.md)
(Chinese, includes the open-source survey the pipeline is built on).

![e2e screenshot](docs/screenshots/e2e-city.png)

## What it does

1. **Imagery in** — click *Generate sample aerial* (a synthetic drone
   orthophoto, complete with cast shadows) or upload your own aerial image and
   optional DSM height map.
2. **Vision pipeline** (100% CPU-side JS, ~0.3 s on a 512² image):
   - per-pixel classification: vegetation (ExG index), road (low saturation),
     shadow (dark, desaturated), water, building candidates;
   - morphological cleanup (chamfer distance-transform dilate/erode/open/close,
     connected components with area filtering);
   - building footprints via marching-squares contour tracing +
     Douglas–Peucker simplification + orthogonal snapping;
   - **building heights from cast shadows** — each footprint casts rays along
     the shadow direction; `h = shadowLength × tan(sunElevation)`; or from a
     DSM height map when provided;
   - road network: Zhang–Suen skeletonization → centerline graph trace with
     junction clustering; per-edge widths sampled from the distance transform;
   - city blocks: flood-fill of the road-buffered free space → block polygons;
   - trees: jittered-grid sampling of the vegetation mask, instanced meshes.
3. **City out** — extruded buildings with facade textures (windows glow at
   night), textured roads with sidewalks on avenues/highways, ambient traffic
   driving the reconstructed road graph, instanced trees, water, block zones.
4. **Edit everything** — six tools: select/move, place building, draw road,
   tree brush, erase, re-zone block. Full undo/redo, JSON export/import,
   localStorage drafts, five themes, day/night with emissive windows, sun
   elevation slider.

## Run

```bash
npm install        # copies three.js into vendor/ (postinstall)
npm run serve      # http://127.0.0.1:4173
```

No bundler — native ES modules via import map.

## Test

```bash
npm test                          # node --test: pure vision algorithms
node scripts/serve.mjs &          # then, in another shell:
node scripts/e2e.mjs              # headless browser end-to-end
```

The e2e smoke (needs the server running) loads `?e2e=1`, reconstructs the
sample aerial, then exercises the edit layer (select a building → change
height → undo → redo) and captures a screenshot to `docs/screenshots/`.
Puppeteer is resolved from the sibling `demo/Robot-Arm-Simulator` install, so
this package stays dependency-free.

## Using your own data

- **Orthophoto**: any aerial/satellite image (JPEG/PNG). Set *Ground
  resolution* to its m/px value. Works best with clear roads and green
  vegetation; tune the road/vegetation sensitivity sliders.
- **DSM height map** (optional): grayscale PNG where white = tall, mapping to
  0–80 m. With a DSM, heights come from the DSM instead of shadow estimation.
  Tip: OpenDroneMap produces both products from drone photo sets —
  `docker run -ti --rm -v /my/project:/datasets/code opendronemap/odm --project-path /datasets --dtm --dsm`
  then export the GeoTIFFs as PNG (QGIS → export, white = max height).
- **Shadow-based heights**: tell the pipeline the sun elevation/azimuth of the
  flight (check the image metadata or eyeball the shadows) — this is the main
  height cue for imagery without a DSM.

## Keyboard

`1–6` tools · `Ctrl+Z` / `Ctrl+Shift+Z` undo/redo · `Del` delete selection ·
`Esc` cancel/deselect · `Enter` finish road · `N` day/night

## Structure

```
src/
├── main.js            assembly: UI ↔ pipeline ↔ city ↔ editor
├── scene.js           renderer / camera / sun / themes
├── theme.js           5 scene themes (daylight…synthwave)
├── textures.js        procedural facades, roads, grass, water (no binary assets)
├── random.js          seeded RNG (deterministic reconstruction)
├── vision/            imagery → vectors (pure JS, node-testable)
│   ├── raster.js  classify.js  morphology.js  contours.js  skeleton.js
│   ├── pipeline.js     orchestration + shadow heights + trace preview
│   └── synthetic.js    sample aerial generator
├── city/
│   ├── model.js        serializable CityModel (source of truth)
│   ├── build.js        CityModel → meshes (extrude/ribbon/instancing)
│   └── cars.js         traffic agents on the road graph
└── edit/
    ├── editor.js       tool state machine + inspector + commands
    ├── history.js      undo/redo command stack
    └── persistence.js  JSON export/import + localStorage draft
```

## Attribution

Sample imagery is generated locally. If you reconstruct from OpenStreetMap
derived products (not required by this demo), credit © OpenStreetMap
contributors.

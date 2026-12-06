# Procedural City · 程序化城市生成器

A seed-driven town and city generator running fully in the browser: street networks with lane markings, junctions, blocks, districts, sidewalks, zebra crossings, procedural buildings and trees — regenerated in under 100 ms.

种子驱动的程序化城镇生成器：路网、路口、街区、人行道、斑马线与建筑全部实时生成，双语界面（English / 简体中文）。

![Procedural City](docs/screenshots/desktop-angle-city.png)

## Highlights

- **Five town characters** — city / crossroads / hill / river / village, each with its own street growth pattern
- **Real road geometry** — lanes, sidewalks, filleted junction corners, dashed centre lines, turn arrows, stop bars
- **Districts & buildings** — downtown towers, shops, suburbs, industrial, parks and parking lots, all from one seed
- **Bilingual UI** — every label in English and 简体中文, toggle from the top bar (`?lang=zh` also works)
- **Camera presets** — Top / Angle / Street / Hero, framing the generated street network
- **URL-driven** — `?seed=7&character=village&view=top`; `?shot=1` hides the UI for screenshots; `?embed=1` tunes the layout for site iframes

## Run

```bash
npm run dev     # zero-dependency static server → http://127.0.0.1:8000
```

Or serve the folder with any static file server — the demo is fully build-free and works offline.

## Attribution

- **[citygen](https://github.com/hxtnv/citygen)** v0.1.1 by hxtnv — MIT License. Bundled unmodified (ESM) at `vendor/citygen/citygen.esm.js` with its license at `vendor/citygen/LICENSE.citygen`.
- **Three.js** r186 — MIT License, vendored at `vendor/three.module.js`.
- Demo shell, scene, camera presets and bilingual UI © AIRobotSim Contributors, MIT.

## Layout

```
index.html                  importmap + HUD shell
src/main.js                 Three.js scene, generation, camera presets, UI wiring
src/i18n.js                 EN/中文 string tables + language switch
src/styles.css              glass HUD styling
vendor/citygen/             bundled citygen ESM + license
vendor/three.module.js      vendored Three.js runtime
scripts/serve.mjs           zero-dependency dev server
```

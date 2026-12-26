# City Simulation · 城市级模拟展示

A unified Three.js showcase that recombines eight city-scale / architectural
models into one bilingual demo with a city dropdown, animated pedestrians and
procedural high-quality trees.

## Scenes

| Group | Scene | Source model | Web asset |
|---|---|---|---|
| Architectural Design | Burj Al Arab | `game/burj-al-arab` (native Blender GLB) | `assets/burj-al-arab.glb` |
| Architectural Design | The Opus | `game/opus` (Three.js baseline GLB) | `assets/opus.glb` |
| Architectural Design | Ping An Finance Centre | `game/pingan-financial-center` | `assets/pingan-financial-center.glb` |
| Architectural Design | Dubai Frame | `game/dubai-frame` (Blender `.blend` → GLB) | `assets/dubai-frame.glb` |
| City 3D Modeling | Dubai Downtown | `game/dubai-city` (12 landmark GLBs + OSM context) | `assets/dubai-city/` |
| City 3D Modeling | KAUST Campus | `game/kaust-campus` | `assets/kaust-campus.glb` |
| City 3D Modeling | Louvre Gallery | `game/louvre-gallery` | `assets/louvre-gallery.glb` |
| City 3D Modeling | Shenzhen Futian | `game/shenzhen-futian` (old 4.35M-tri foliage stripped) | `assets/shenzhen-futian.glb` |

Each city has 4–5 camera presets from the source projects. All scenes share a
gradient sky, studio reflections (`RoomEnvironment`), day/evening lighting,
orbit / auto-orbit camera, Pedestrians and Plants toggles, and EN/中文 UI.

## Layers

- **Pedestrians** (`src/pedestrians.js`): articulated walking figures +
  standing groups, 13 `InstancedMesh` parts per person (torso, pelvis, head,
  neck, hair cap, long hair, upper arms, forearms, hands, thighs, shins,
  shoes, backpacks) so 30+ people cost ~13 draw calls. Two-segment hip/knee
  and shoulder/elbow chains, foot placement, arm counter-swing, torso twist
  and forward lean drive the gait. Bodies are authored in metres and scaled
  through each scene's `metersPerUnit`, including the 0.06-scaled Shenzhen
  model. Toggle: `P` or the Pedestrians button.
- **Vehicles** (`src/vehicles.js`): procedural traffic on per-scene lanes —
  extruded body shell with real wheel-arch cut-outs, roof, A/B/C pillars and
  mirrors; tinted glass volume; tyres + alloy hubs (front pair steers); emissive
  head/tail lamps (brighter in evening mode); taxi roof signs. Sedans, SUVs,
  vans and taxis share one geometry via scale/paint. Burj drives the curved
  island causeway, Opus and Ping An have perimeter rings, Dubai Frame, KAUST
  and Louvre have two-way boulevards, Dubai Downtown follows two real OSM
  boulevard centerlines (`Sheikh Mohammed bin Rashid Blvd`), and Shenzhen
  uses its built-in 24-car animated fleet (togglable with the same button).
  Toggle: `V` or the Vehicles button.
- **Plants** (`src/vegetation.js`): runtime-generated with TreeGen
  (`app/_ProcThreeTree`, MIT) — each scene grows 4–5 species:
  desert/Dubai = Date Palm, Coconut Palm, Bismarck Palm, Canary Island Date
  Palm, California Fan Palm, Windmill Palm, Cuban Royal Palm, Doum Palm;
  Opus/Ping An = Jacaranda, Ginkgo, Red Maple, Oriental Plane, Japanese Cherry,
  Sweetgum; Louvre = Oriental Plane, European Beech, Japanese Cherry, Ginkgo,
  Sweetgum; Shenzhen = Jacaranda, Royal Poinciana, Rainbow Eucalyptus,
  Illawarra Flame Tree, Banana. `ThreeJSTreeGen` grows full-detail masters,
  then `createMeshLOD` produces reduced clones (7K–45K triangles each) that
  sway in the wind. Bundled as `vendor/treegen.bundle.js` (esbuild, `three`
  external). Toggle: `T` or the Plants button.
- **Dubai city context** (`src/dubai-context.js`): landmarks at their OSM
  anchors, 17,185 oriented building masses (`buildings.bin`, one instanced
  draw per style), arterial road ribbons (`roads.bin`), water / park polygons
  and tree spots (`context.json`, pre-processed from `game/dubai-city`).

## Model preparation

Web assets were produced from the source repositories with:

```bash
# geometry + texture optimisation (Meshopt, WebP, simplify)
npx gltf-transform optimize <src.glb> <dst.glb> \
  --compress meshopt --simplify-error 0.001 --simplify-ratio 0.35 \
  --texture-size 1024 --texture-compress webp --palette false
```

- Shenzhen Futian: the source GLB's 4.35M-triangle tree/shrub meshes were
  stripped before optimisation (203K tris remain) and replaced by TreeGen
  vegetation.
- Dubai Frame: exported from `dubai_frame.blend` with Blender 5.3.1, optimised
  with `--join false` to keep named parts (the authored stone ground plane is
  hidden at runtime), and the bogus duplicate normal map on `ring_gold` is
  dropped by the engine.
- Source GLBs are 8–299 MB; the delivered assets are about 45 MB total and
  only the selected city is downloaded on demand.

## Run

```bash
cd demo/City-Simulation
python -m http.server 8766   # or: py -m http.server 8766
# open http://127.0.0.1:8766/index.html
```

No build step is required. URL parameters for captures/debug:
`?scene=<id>&view=<viewId>&night=1&lang=zh&peds=0&trees=0&vehicles=0&orbit=1&tile=1`.

## Verification hooks

`window.__citySim` exposes `{ engine, state, switchScene, setView, setNight }`
and `window.__cityReady` flips to `true` after the model, pedestrians and trees
are ready. `window.__cityError` reports load failures.

## Licences

- Three.js r187 — MIT (`vendor/three.module.js`, `vendor/three.core.js`, addons).
- TreeGen / `threejs-tree-gen` 2.24.0 (`app/_ProcThreeTree`) — MIT.
- Building / city models originate from the project's `D:\Code\AIforGame\game`
  corpus; per-model source notes and licences remain with those projects.

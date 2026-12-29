# Nepal World 3D

A Nepal-inspired realistic open-world 3D game designed to scale cleanly across **200+ phases** via **CBP Bridge v2** (`CREATE` / `PATCH` / `APPEND` / shrink-protected `REPLACE`) while targeting **60 FPS** on integrated GPUs (Lenovo i5) and Android phones.

## Current Status: Phase 3 / 200+ Complete
- **Locked core contract (`js/core/api.js`):** `WORLD.api` + `WORLD.hooks` event bus, deterministic Nepal elevation & belt model (`16,384m × 8,192m`, `128m × 128m` streaming chunks), `NaN` camera/player guards.
- **Crash Shield (`js/core/debug.js`):** Global error & promise interception, exact `file:line:col`, module health checklist, **1-tap Copy Diagnostics**.
- **Complete Nepal World Atlas (`js/data/worldAtlas.js`):**
  - **56 named cities, towns & district villages** across 7 regions (`Bagmati`, `Gandaki`, `Lumbini`, `Koshi`, `Madhesh`, `Karnali`, `Sudurpashchim`).
  - **86 directional landmarks** placed relative to each city (Swayambhunath, Dharahara, Basantapur, Pashupatinath, Boudhanath, Phewa Lake, Tal Barahi, Rara Lake, Shey Phoksundo, etc.).
  - **6 massive jungles & reserves** with inside safari roads/tracks.
  - **5 major rivers** & **60 old + new road links**.
- **Phase 2 Live 3D Engine & Systems:** Three.js r128 renderer, chunked terrain (`terrain3d.js`), procedural landmarks (`landmarks3d.js`), highways & lanes (`roads3d.js`), hydropower/grid/water/streetlights (`utilities3d.js`), day/night/weather (`atmosphere3d.js`), moving vehicles (`traffic3d.js`).
- **Phase 3 Living World & Unlimited Zoom:**
  - **Bridges (`js/world/bridges3d.js`):** Auto-detected road × river crossings — **5 highway girder bridges** + **7 Nepali Jholunge Pul suspension bridges**.
  - **City Details (`js/world/cityDetails3d.js`):** **56 chowks** (clock towers, memorial stupas, Pipal *chautaras*), **326 bazaar stalls**, **80 bus stops**, **28 *pāti* pavilions**, **10 *dhunge dhara* water spouts**, swaying *lung ta* prayer flags, bollards, benches, planters, signposts & crosswalks.
  - **Animated Water (`js/world/waterAnim3d.js`):** **5 flowing river ribbons** with white-water foam & bank boulders, **9 stepped stone river ghats**, **8 animated Atlas lakes** with piers, ripple rings & **20 bobbing *dunga* wooden boats**.
  - **Unlimited Zoom (3D + 2D):** **3D World** unlocked `8m` street close-up ↔ `12,000m` full-Nepal orbital view (adaptive fog & sky dome); **2D Atlas** unlocked `0.02×` ↔ `18.0×` with wheel, Android pinch-to-zoom, `+`/`−`/`0` keys & HUD zoom controls.

## Live Demo
- `https://olipramod20-svg.github.io/nepal-world-3d/`

## Next Phases
- **Phases 4–6:** Elevation-aware highway switchbacks, detailed district villages, farmland terraces & player avatar controller.
- **Phases 7–20:** Enterable interiors, economy, wildlife, save/load, audio ambience & NPCs.
- **Phase 21+:** Real CC0 `.glb` 3D model pipeline via `AssetLoader` with automatic procedural fallback.
- **Phases 41–200+:** City-by-city realistic landmark builds and continuous polish.
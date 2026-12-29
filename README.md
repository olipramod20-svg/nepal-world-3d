# Nepal World 3D

A Nepal-inspired realistic open-world 3D game designed to scale cleanly across **200+ phases** via **CBP Bridge v2** (`CREATE` / `PATCH` / `APPEND` / shrink-protected `REPLACE`) while targeting **60 FPS** on integrated GPUs (Lenovo i5) and Android phones.

## Current Status: Phase 2 / 200+ Complete (~6,200+ Lines)
- **Phase 1 Core (3,263 lines):** `WORLD.api` (`js/core/api.js`), Crash Shield (`js/core/debug.js`), 56-city/86-landmark/6-jungle/5-river/60-road atlas (`js/data/worldAtlas.js`), and interactive 2D Atlas viewport (`js/core/bootstrap.js`).
- **Phase 2 Live 3D World (2,834+ new lines across 8 modules):**
  - **3D Engine & Sky Rig (`js/graphics/engine3d.js`):** WebGL renderer, DPR cap, Himalayan sky dome, day/night cycle, fog, `low`/`medium`/`high` presets, orbit/pan camera rig.
  - **Chunked 3D Terrain (`js/world/terrain3d.js`):** `128m × 128m` streaming chunks, biome vertex colors, city plateaus, slope shading, LRU disposal.
  - **3D Landmarks & Jungles (`js/world/landmarks3d.js`):** Procedural stupas, pagodas, towers, palaces, lakes, gardens, airports, bridges + instanced city buildings & jungle trees.
  - **3D Roads & Rivers (`js/world/roads3d.js`):** Terrain-hugging ribbons for all 60 roads, 5 rivers, and highway electricity pylons.
  - **Electricity, Hydropower & Water (`js/world/utilities3d.js`):** Hydropower dams & spillways, substations, sagging overhead power cables, dusk/night streetlights, hilltop water tanks & pipelines.
  - **Clouds, Mist, Birds & Weather (`js/world/atmosphere3d.js`):** Drifting Himalayan clouds, river valley mist, soaring birds, toggleable **Clear / Mist / Rain / Snow** particles.
  - **Living Traffic (`js/world/traffic3d.js`):** Batched Nepali buses, cargo trucks, micro vans, taxis, mountain jeeps & Terai tempos with terrain slope pitch and night headlights/taillights.
  - **3D Controller (`js/core/controller3d.js`):** Default 3D launch with instant **2D Atlas ↔ 3D World** toggle, WASD/Arrows/Q/E/Shift + mouse/touch controls, Time-of-Day slider, Weather, Traffic & Quality controls.

## Next Phases
- **Phase 3:** Detailed 3D road bridges, highway switchbacks, city intersections, street furniture, and animated river/lake water shaders.
- **Phases 4–20:** City blocks, buildings (houses, schools, shops, companies, gardens), villages, jungles, vehicles, NPCs, weather, save/load.
- **Phase 21+:** Real CC0 `.glb` 3D model pipeline via `AssetLoader` with automatic procedural fallback.
- **Phases 41–200+:** City-by-city realistic landmark builds, interiors, economy, wildlife, and polish.
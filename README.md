# Nepal World 3D

A Nepal-inspired realistic open-world 3D game designed to scale cleanly across **200+ phases** via **CBP Bridge v2** (`CREATE` / `PATCH` / `APPEND` / shrink-protected `REPLACE`) while targeting **60 FPS** on integrated GPUs (Lenovo i5) and Android phones.

## Current Status: Phase 1 / 200+ Complete
- **Locked core contract (`js/core/api.js`):** `WORLD.api` + `WORLD.hooks` event bus, deterministic Nepal elevation & belt model (`16,384m × 8,192m`, `128m × 128m` streaming chunks), `NaN` camera/player guards.
- **Crash Shield (`js/core/debug.js`):** Global error & promise interception, exact `file:line:col`, module health checklist, **1-tap Copy Diagnostics**.
- **Complete Nepal World Atlas (`js/data/worldAtlas.js`):**
  - **56 named cities, towns & district villages** across 7 regions (`Bagmati`, `Gandaki`, `Lumbini`, `Koshi`, `Madhesh`, `Karnali`, `Sudurpashchim`).
  - **Authentic directional landmarks** placed relative to each city (e.g., Kathmandu: **Swayambhunath** west hilltop, **Dharahara** central, **Basantapur** old core, **Pashupatinath** east river bank, **Boudhanath** northeast; **Pokhara**: Phewa Lake, Tal Barahi, World Peace Pagoda, Davis Falls; **Surkhet**: Kakrebihar, Bulbule Lake, Deuti Bajai).
  - **6 massive jungles & reserves** with inside safari roads/tracks.
  - **5 major rivers** & **old + new road network** (highways, avenues, heritage lanes, mountain corridors, trails, safari tracks).
- **Interactive Viewport (`js/core/bootstrap.js`):** Responsive desktop + Android pan/zoom map, live minimap, searchable Atlas modal, fast travel dropdown, FPS/elevation/belt HUD.

## Next Phases
- **Phase 2:** 3D engine bootstrap (Three.js), sky/lighting, chunked 3D terrain streamer (`128m × 128m`), camera rig.
- **Phases 3–6:** Detailed terrain reliefs, rivers/lakes, elevation-aware highways, switchbacks & bridges.
- **Phases 7–20:** City blocks, buildings (houses, schools, shops, companies, gardens), villages, jungles, electricity & water grids, vehicles, NPCs, day/night, weather, save/load.
- **Phase 21+:** Real CC0 `.glb` 3D model pipeline via `AssetLoader` with automatic procedural fallback.
- **Phases 41–200+:** City-by-city realistic landmark builds, interiors, economy, wildlife, and polish.
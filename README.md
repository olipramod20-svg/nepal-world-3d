# Nepal World 3D

A Nepal-inspired realistic open-world 3D game designed to scale cleanly across **200+ phases** via **CBP Bridge v2** (`CREATE` / `PATCH` / `APPEND` / shrink-protected `REPLACE`) while targeting **60 FPS** on integrated GPUs (Lenovo i5) and Android phones.

## Current Status: Phase 4 / 200+ Complete (6,000+ Lines Added)
- **Locked core contract (`js/core/api.js`):** `WORLD.api` + `WORLD.hooks` event bus, deterministic Nepal elevation & belt model (`16,384m × 8,192m`, `128m × 128m` streaming chunks), `NaN` camera/player guards.
- **Crash Shield (`js/core/debug.js`):** Global error & promise interception, exact `file:line:col`, module health checklist, **1-tap Copy Diagnostics**.
- **Complete Nepal World Atlas (`js/data/worldAtlas.js`):** 56 named cities across 7 regions, 86 directional landmarks, 6 jungles/reserves, 5 major rivers, and 60 road links.
- **Phase 2 Live 3D Engine & Systems:** Three.js r128 renderer, chunked terrain (`terrain3d.js`), procedural landmarks (`landmarks3d.js`), highways & lanes (`roads3d.js`), hydropower/grid/water/streetlights (`utilities3d.js`), day/night/weather (`atmosphere3d.js`), moving vehicles (`traffic3d.js`).
- **Phase 3 Living World & Unlimited Zoom:**
  - `js/world/bridges3d.js`: 5 highway girder bridges + 7 Nepali *Jholunge Pul* suspension bridges.
  - `js/world/cityDetails3d.js`: 56 chowks, 326 bazaar stalls, 80 bus stops, 28 *pāti* pavilions, 10 *dhunge dhara* water spouts, swaying prayer flags, benches & crosswalks.
  - `js/world/waterAnim3d.js`: 5 flowing river ribbons, 9 stepped ghats, 8 animated Atlas lakes & 20 bobbing *dunga* boats.
  - Unlocked zoom: **3D World** `8m` ↔ `12,000m`, **2D Atlas** `0.02×` ↔ `18.0×` with Android pinch-to-zoom.
- **Phase 4 Living Country, 172 Villages, Playable Traveler & Wildlife:**
  - `js/world/terracesAndFarms3d.js` (`1,105` lines): 182 hill terrace clusters (`904` steps + stone walls), `828` Terai paddy fields, haystacks, farmer huts, scarecrows, irrigation channels & threshing circles.
  - `js/world/switchbacksAndTunnels3d.js` (`992` lines): arched mountain tunnels (*Surung Marg*) with night lighting & caution beacons, `289` gabion retaining walls, `597` guardrails, `1,128` reflective delineators, `103` milestone pillars, culverts, warning signs, passing bays & blind-curve mirrors.
  - `js/world/villages3d.js` (`1,116` lines): all **172 named outer villages** (`23` Himalaya, `86` Mid-Hills, `63` Terai) with river/jungle-avoiding placement, `1,421` region-authentic houses, `172` *chautaras*, dusk-to-dawn lamps & `1,084` curved foot-trail segments.
  - `js/player/playerController3d.js` (`1,014` lines): playable articulated **Nepali traveler avatar** (*Dhaka Topi*, backpack, night headlamp) with Orbit ↔ Walk toggle (`F`), 1st/3rd-person camera (`C`), coyote-time jumping, sprint stamina, river wading & Android virtual touch hooks.
  - `js/world/wildlifeAndNpcs3d.js` (`801` lines): **30** one-horned rhinos, **18** Bengal tigers, **24** Asian elephants, **54** spotted deer, **46** Himalayan yaks, **26** soaring eagles & **592** walking townsfolk NPCs (scales up to `876` on High) in just **21 draw calls**.
  - Live Phase 4 HUD layer toggles (`Farms`, `Tunnels`, `Villages`, `Wildlife`), player telemetry strip & Android touch D-pad in `index.html`, `style.css`, and `js/core/controller3d.js`.

## Controls
- **Orbit Mode:** Drag/pan, Right-drag/Shift-drag orbit, Scroll/Pinch zoom (`8m–12,000m`), `+`/`−` zoom, `0` Full Nepal, `WASD`/Arrows pan, `Q`/`E` rotate.
- **Playable Traveler Mode:** `F` to enter/exit Walk mode, `C` to toggle 1st/3rd-person camera, `WASD`/Arrows move, `Shift` sprint, `Space` jump, Drag to look (plus on-screen D-pad/Run/Jump on Android).

## Live Demo
- `https://olipramod20-svg.github.io/nepal-world-3d/`

## Next Phases
- **Phases 5–10:** City audio ambience, enterable heritage buildings & tea shops, mini-quests/treks, weather puddles/snow accumulation, and save/load state.
- **Phase 21+:** Real CC0 `.glb` 3D model pipeline via `AssetLoader` with automatic procedural fallback.
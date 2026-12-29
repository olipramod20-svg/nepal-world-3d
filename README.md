# Nepal World 3D

Realistic, open-world 3D exploration game inspired by Nepal (`olipramod20-svg/nepal-world-3d`), engineered to scale cleanly across **200+ phases** at **$0 free tiers** and **60 FPS** on Lenovo i5 integrated graphics and Android phones.

Live demo: https://olipramod20-svg.github.io/nepal-world-3d/

## Completed Phases (1–5)

- **Phase 1 — Core Foundation & 2D Atlas:** `WORLD.api` hook bus, Crash Shield module health monitor, `worldAtlas.js` (`56` cities, `86` landmarks, `6` jungles, `5` rivers, `60` roads), interactive 2D Atlas & minimap.
- **Phase 2 — Live 3D World:** Three.js r128 engine, terrain heightmap, landmarks, roads, utilities/powerlines, day/night/weather atmosphere, and moving traffic.
- **Phase 3 — Unlimited Zoom, Bridges, Cities & Water:** `8m–12,000m` 3D zoom (`0.02×–18.0×` 2D + pinch), `5` highway girder + `7` *Jholunge Pul* suspension bridges, detailed city blocks/props, and animated flowing water.
- **Phase 4 — Living Country & Playable Traveler:** `182` hill terrace clusters & Terai farms, `2` *Surung Marg* tunnels & switchbacks, `172` named outer villages, articulated Nepali traveler avatar (`F` Walk, `C` 1st/3rd POV, coyote-time jump, sprint stamina), rhinos/tigers/elephants/deer/yaks/eagles, `592+` walking NPCs, layer toggles, and Android touch controls.
- **Phase 5 — Audio, Teahouses, Treks & Persistence:**
  - `js/audio/soundscape3d.js` — procedural Web Audio soundscape (mountain wind, river rush, jungle chorus, birds, crickets, city hum, rain/mist beds, temple bell chimes, footsteps).
  - `js/world/interiorsAndTeaShops3d.js` — Himalayan teahouses (*Bhatti*), roadside *Chiya Pasal* dhabas, and tiered pagoda *Pati* shrines with pooled warm dynamic `PointLight`s, animated steam/embers/flags/bells, and `[E]` rest/chiya/bell interactions.
  - `js/gameplay/trekQuests3d.js` — 7 iconic Nepal trek circuits (Kathmandu Heritage Walk, Pokhara Phewa Loop, Chitwan Rhino Safari, Everest Base Camp Trail, Rara Alpine Circuit, Annapurna Sanctuary, Lumbini Peace Pilgrimage), glowing 3D beacon rig, arched guide ribbon, compass/ETA telemetry, XP ranks, and Stamp Passport.
  - `js/core/saveAndSettings3d.js` — versioned `localStorage` autosave (v2 schema + v1 migration), 3 manual backup slots, FNV-1a checksummed JSON export/import, and 1-tap performance presets (`battery`, `balanced`, `ultra`, `cinema`).

## Controls

| Key / Input | Action |
|---|---|
| `W A S D` / `Arrow Keys` | Move / pan camera (Orbit) or walk (Player mode) |
| `Shift` | Boost camera speed (Orbit) or Sprint (Player mode) |
| `Space` | Jump with coyote-time (Player mode) |
| `F` | Toggle Explore Orbit ↔ Playable Traveler Walk mode |
| `C` | Toggle 1st-Person ↔ 3rd-Person camera (Player mode) |
| `Q` / `E` | Rotate camera yaw in Orbit mode |
| `E` | Interact at Teahouse / Dhaba / Shrine (when in range) |
| `+` / `=` · `-` / `_` · `0` | Zoom in · Zoom out · Full Nepal overview |
| `M` | Toggle procedural audio mute / unmute |
| `P` | Open / close Trek Passport, Stamps & Save drawer |
| `T` | Toggle 3D Trek checkpoint beacon & tracker |
| `K` | Quick-save progress to browser storage |
| `Esc` | Close open Passport / Save drawer |
| Android Touch Pad | On-screen D-pad, `Run`, `Jump`, and `Use E` when in Walk mode |
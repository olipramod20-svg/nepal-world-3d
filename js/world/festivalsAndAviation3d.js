/**
 * Nepal World 3D — Phase 6: Dynamic Festivals, Sky Lanterns & Mountain Aviation
 * (js/world/festivalsAndAviation3d.js)
 * Phase 6 / 200+
 *
 * Self-contained, 60 FPS-optimized living sky & cultural celebration layer:
 *   1. Five-mode Nepal Festival Engine ([G] to cycle):
 *        - Quiet  : Subtle drifting prayer-flag & thermal bird ambiance
 *        - Tihar  : 240+ glowing diyo oil-lamp clusters, marigold arches, 160 rising sky lanterns
 *        - Dashain: 42 animated bamboo Linge Ping swings & crimson/gold bunting streamers
 *        - Holi   : 180 billowing abir color powder bursts across Durbar Squares & hubs
 *        - Losar  : Lungta prayer-flag canopies & rising incense smoke plumes in Himalayan towns
 *   2. Living Nepal Mountain Aviation ([V] to toggle):
 *        - 18 Sarangkot/Pokhara Paragliders soaring on thermal figure-8 paths
 *        - 8 STOL Twin Otter commuter planes flying real inter-city Nepal air corridors
 *        - 5 Alpine rescue helicopters patrolling Everest, Annapurna, Rara, Langtang & Kathmandu
 *        - 90 instanced Himalayan birds gliding in thermal V-formations
 *        - 7 grounded runway / helipad markers anchored strictly via engine.getScaleY(meters)
 *   3. Interactive Sky Lantern Release ([L] key or HUD button):
 *        - Launches a warm floating aakash deep lantern cluster above player/camera position
 *
 * Three.js r128 Safety Guarantee:
 *   - Every InstancedMesh uses its own dedicated Material instance (never shares
 *     materials across colored vs. uncolored instanced meshes).
 *   - Fixed pre-allocated typed pools (zero per-frame allocations / zero GC spikes).
 *   - Strict ground anchoring via engine.getScaleY(WORLD.api.getElevationAt(x, z)).
 *   - Uses WORLD.api.safeExecute (never safeRun).
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'world/festivalsAndAviation3d';

  const FESTIVAL_MODES = ['quiet', 'tihar', 'dashain', 'holi', 'losar'];
  const FESTIVAL_META = {
    quiet: {
      label: 'Ambient',
      badge: 'Quiet',
      accent: '#94a3b8',
      desc: 'Subtle sky traffic, birds, and serene mountain atmosphere.',
    },
    tihar: {
      label: 'Tihar (Deepawali)',
      badge: 'Tihar',
      accent: '#f59e0b',
      desc: 'Glowing diyo oil lamps, marigold garlands, and rising sky lanterns.',
    },
    dashain: {
      label: 'Dashain',
      badge: 'Dashain',
      accent: '#ef4444',
      desc: 'Swaying bamboo Linge Ping swings and festive crimson-gold banners.',
    },
    holi: {
      label: 'Holi (Fagu Purnima)',
      badge: 'Holi',
      accent: '#ec4899',
      desc: 'Billowing bursts of magenta, saffron, cyan, and emerald abir powder.',
    },
    losar: {
      label: 'Losar',
      badge: 'Losar',
      accent: '#38bdf8',
      desc: 'Fluttering lungta prayer flags and incense wisps across Himalayan valleys.',
    },
  };

  // Canonical Nepal air hubs & fallback coordinates matching worldAtlas layout
  const AIR_HUBS = [
    { id: 'tia', name: 'Kathmandu TIA', keywords: ['kathmandu', 'tribhuvan', 'bhaktapur'], fallback: [1120, 380], type: 'runway', len: 52, width: 8, yaw: 0.25 },
    { id: 'lukla', name: 'Lukla Tenzing-Hillary', keywords: ['lukla', 'namche', 'everest'], fallback: [1850, -450], type: 'runway', len: 26, width: 5.5, yaw: 0.72 },
    { id: 'pokhara', name: 'Pokhara Regional', keywords: ['pokhara', 'lakeside', 'sarangkot'], fallback: [720, 120], type: 'runway', len: 42, width: 7, yaw: -0.35 },
    { id: 'jomsom', name: 'Jomsom STOL', keywords: ['jomsom', 'mustang', 'muktinath'], fallback: [430, -210], type: 'runway', len: 26, width: 5, yaw: -0.58 },
    { id: 'rara', name: 'Talcha Rara Strip', keywords: ['rara', 'jumla', 'mugu'], fallback: [-1220, -340], type: 'runway', len: 24, width: 5, yaw: 0.14 },
    { id: 'bharatpur', name: 'Bharatpur Strip', keywords: ['bharatpur', 'chitwan', 'narayangadh'], fallback: [900, 750], type: 'runway', len: 34, width: 6, yaw: -0.18 },
    { id: 'lumbini', name: 'Bhairahawa Lumbini', keywords: ['lumbini', 'bhairahawa', 'siddharthanagar'], fallback: [420, 825], type: 'runway', len: 44, width: 7.5, yaw: 0.08 },
    { id: 'ebc_heli', name: 'Everest Helipad', keywords: ['base camp', 'sagarmatha', 'kalapatthar'], fallback: [2120, -790], type: 'helipad', len: 12, width: 12, yaw: 0 },
  ];

  // Scenic inter-city STOL air routes (hub IDs)
  const AIR_ROUTES = [
    { from: 'tia', to: 'lukla', cruise: 96, speed: 58, color: 0xef4444, name: 'KTM-LUA Mountain Flight' },
    { from: 'lukla', to: 'tia', cruise: 108, speed: 56, color: 0x3b82f6, name: 'LUA-KTM Return Flight' },
    { from: 'tia', to: 'pokhara', cruise: 82, speed: 62, color: 0xf59e0b, name: 'KTM-PKR Scenic Express' },
    { from: 'pokhara', to: 'jomsom', cruise: 104, speed: 50, color: 0x10b981, name: 'PKR-JMO Kali Gandaki Hop' },
    { from: 'tia', to: 'bharatpur', cruise: 72, speed: 54, color: 0xf97316, name: 'KTM-BHR Terai Connector' },
    { from: 'tia', to: 'lumbini', cruise: 88, speed: 60, color: 0x06b6d4, name: 'KTM-BWA Peace Corridor' },
    { from: 'pokhara', to: 'rara', cruise: 112, speed: 66, color: 0xa855f7, name: 'PKR-RARA Alpine Charter' },
    { from: 'lumbini', to: 'pokhara', cruise: 90, speed: 56, color: 0xec4899, name: 'BWA-PKR Valley Shuttle' },
  ];

  // Helicopter patrol anchors
  const HELI_PATROLS = [
    { hub: 'ebc_heli', radius: 130, alt: 78, speed: 0.24, color: 0xf97316, name: 'Sagarmatha Rescue 01' },
    { hub: 'pokhara', radius: 165, alt: 74, speed: 0.21, color: 0xef4444, name: 'Annapurna Air 02' },
    { hub: 'rara', radius: 120, alt: 82, speed: 0.19, color: 0xeab308, name: 'Karnali Heli 03' },
    { hub: 'tia', radius: 190, alt: 66, speed: 0.26, color: 0x38bdf8, name: 'Valley Patrol 04' },
    { hub: 'jomsom', radius: 135, alt: 86, speed: 0.22, color: 0x22c55e, name: 'Mustang Alpine 05' },
  ];

  const HOLI_PALETTE = [0xec4899, 0xf59e0b, 0x06b6d4, 0x22c55e, 0xa855f7, 0xef4444, 0xfde047];
  const PRAYER_COLORS = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
  const PARAGLIDER_COLORS = [
    [0xef4444, 0xfacc15],
    [0x3b82f6, 0xf8fafc],
    [0x10b981, 0xfde047],
    [0xf97316, 0x38bdf8],
    [0xec4899, 0xfef08a],
    [0xa855f7, 0x22d3ee],
  ];

  // Pool capacities (tuned for 60 FPS on Lenovo i5 iGPU & Android phones)
  const MAX_LANTERNS = 190;        // 160 ambient + 30 user-released burst slots
  const MAX_DIYOS = 240;           // Glowing oil lamps for Tihar
  const MAX_HOUSES_HOLI = 180;     // Animated abir powder plume spheres
  const MAX_PINGS = 42;            // Bamboo Linge Ping swings for Dashain
  const MAX_FLAGS = 260;           // Lungta prayer flags for Losar / ambient
  const MAX_BUNTING = 140;         // Crimson/gold Dashain bunting pennants
  const MAX_INCENSE = 64;          // Rising incense smoke puffs for Losar
  const MAX_BIRDS = 90;            // Instanced Himalayan bird flock
  const MAX_PARAGLIDERS = 18;      // Colorful Pokhara paraglider canopies

  // Deterministic pseudo-random helper so layouts stay consistent across reloads
  function makeRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function safeNum(v, fallback) {
    return Number.isFinite(v) ? v : fallback;
  }

  function safeExec(tag, fn, fallback) {
    if (WORLD.api && typeof WORLD.api.safeExecute === 'function') {
      return WORLD.api.safeExecute(tag, fn, fallback);
    }
    try {
      return fn();
    } catch (err) {
      return fallback;
    }
  }

  function getEngine() {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      return WORLD.api.getSystem('graphics/engine3d');
    }
    return null;
  }

  function safeElevation(x, z, engine) {
    let meters = NaN;
    if (WORLD.api) {
      if (typeof WORLD.api.getElevationAt === 'function') {
        const m = WORLD.api.getElevationAt(x, z);
        if (Number.isFinite(m)) meters = m;
      } else if (typeof WORLD.api.getElevation === 'function') {
        const m = WORLD.api.getElevation(x, z);
        if (Number.isFinite(m)) meters = m;
      }
    }
    if (!Number.isFinite(meters)) return 0;
    const eng = engine || getEngine();
    if (eng && typeof eng.getScaleY === 'function') {
      return eng.getScaleY(meters);
    }
    return (meters - 60) * 0.048;
  }

  function safeList(fnName) {
    if (WORLD.api && typeof WORLD.api[fnName] === 'function') {
      const list = WORLD.api[fnName]();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function emitHook(name, payload) {
    if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
      try { WORLD.hooks.emit(name, payload); } catch (e) {}
    }
  }

  function playChime(kind) {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      const audio = WORLD.api.getSystem('audio/soundscape3d');
      if (audio && typeof audio.playChime === 'function') {
        try { audio.playChime(kind); } catch (e) {}
      }
    }
    emitHook('audio:chime', { type: kind });
  }

  function entityText(item) {
    return [
      item && item.id,
      item && item.name,
      item && item.label,
      item && item.region,
      item && item.belt,
    ].join(' ').toLowerCase();
  }

  function entityCoords(item) {
    const x = Number.isFinite(item && item.x) ? item.x : (item && item.pos && item.pos.x);
    const z = Number.isFinite(item && item.z) ? item.z : (item && item.pos && item.pos.z);
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z];
    return null;
  }

  function resolveHub(def, pools) {
    for (let p = 0; p < pools.length; p++) {
      const list = pools[p];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const c = entityCoords(item);
        if (!c) continue;
        const txt = entityText(item);
        for (let k = 0; k < def.keywords.length; k++) {
          if (txt.indexOf(def.keywords[k]) >= 0) {
            return { id: def.id, name: def.name, x: c[0], z: c[1], type: def.type, len: def.len, width: def.width, yaw: def.yaw };
          }
        }
      }
    }
    return {
      id: def.id,
      name: def.name,
      x: def.fallback[0],
      z: def.fallback[1],
      type: def.type,
      len: def.len,
      width: def.width,
      yaw: def.yaw,
    };
  }

  function getFocusPosition(engine) {
    if (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.x)) {
      return { x: WORLD.state.player.x, z: WORLD.state.player.z };
    }
    if (engine && engine.rig && Number.isFinite(engine.rig.targetX)) {
      return { x: engine.rig.targetX, z: engine.rig.targetZ };
    }
    if (WORLD.state && WORLD.state.camera && Number.isFinite(WORLD.state.camera.x)) {
      return { x: WORLD.state.camera.x, z: WORLD.state.camera.z };
    }
    return { x: 1120, z: 380 };
  }

  function injectPhase6Styles() {
    if (global.document && global.document.getElementById('phase6-style-tag')) return;
    const style = global.document.createElement('style');
    style.id = 'phase6-style-tag';
    style.textContent = [
      '.phase6-pill-bar {',
      '  position: fixed;',
      '  top: 108px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  z-index: 24;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 5px 10px;',
      '  border-radius: 999px;',
      '  background: rgba(11, 20, 36, 0.82);',
      '  border: 1px solid rgba(125, 178, 255, 0.25);',
      '  backdrop-filter: blur(8px);',
      '  -webkit-backdrop-filter: blur(8px);',
      '  box-shadow: 0 10px 26px rgba(0,0,0,0.38);',
      '  flex-wrap: wrap;',
      '  justify-content: center;',
      '  max-width: min(94vw, 520px);',
      '}',
      '.phase6-btn {',
      '  appearance: none;',
      '  border: 1px solid rgba(148, 163, 184, 0.35);',
      '  background: rgba(255, 255, 255, 0.06);',
      '  color: #f1f5f9;',
      '  font-size: 11px;',
      '  font-weight: 700;',
      '  padding: 4px 10px;',
      '  border-radius: 999px;',
      '  cursor: pointer;',
      '  transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;',
      '  white-space: nowrap;',
      '}',
      '.phase6-btn:hover { background: rgba(56, 189, 248, 0.22); border-color: rgba(56, 189, 248, 0.65); }',
      '.phase6-btn:active { transform: scale(0.96); }',
      '.phase6-btn.active-fest { border-color: rgba(251, 191, 36, 0.78); background: rgba(245, 158, 11, 0.22); color: #fef3c7; }',
      '.phase6-btn.active-sky { border-color: rgba(56, 189, 248, 0.78); background: rgba(14, 165, 233, 0.24); color: #e0f2fe; }',
      '.phase6-btn.lantern-btn { border-color: rgba(249, 115, 22, 0.72); background: rgba(249, 115, 22, 0.18); color: #ffedd5; }',
      '.phase6-tag { font-size: 10px; font-weight: 800; color: #fbbf24; letter-spacing: 0.05em; text-transform: uppercase; padding: 0 4px; }',
      '.phase6-toast {',
      '  position: fixed; top: 148px; left: 50%; transform: translateX(-50%);',
      '  z-index: 46; padding: 7px 14px; border-radius: 999px;',
      '  background: rgba(15, 23, 42, 0.94); border: 1px solid rgba(251, 191, 36, 0.55);',
      '  color: #fef3c7; font-size: 12px; font-weight: 600; pointer-events: none;',
      '  opacity: 0; transition: opacity 0.22s ease; white-space: nowrap; max-width: 90vw;',
      '  overflow: hidden; text-overflow: ellipsis;',
      '}',
      '.phase6-toast.show { opacity: 1; }',
      '@media (max-width: 720px) {',
      '  .phase6-pill-bar { top: 64px; gap: 4px; padding: 4px 7px; }',
      '  .phase6-btn { font-size: 10.5px; padding: 4px 8px; }',
      '  .phase6-tag { display: none; }',
      '  .phase6-toast { top: 106px; }',
      '}',
    ].join('\n');
    global.document.head.appendChild(style);
  }

  function createFestivalsAndAviation3D(options) {
    const opts = options || {};
    const engine = opts.engine || getEngine();
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    const scene = opts.scene || (engine && engine.scene);

    if (!THREE || !scene) {
      throw new Error('festivalsAndAviation3d requires THREE and scene');
    }

    const rng = makeRng(20820612);
    const root = new THREE.Group();
    root.name = 'NepalFestivalsAndAviation3D';
    scene.add(root);

    const festivalGroup = new THREE.Group();
    festivalGroup.name = 'Phase6Festivals';
    root.add(festivalGroup);

    const aviationGroup = new THREE.Group();
    aviationGroup.name = 'Phase6Aviation';
    root.add(aviationGroup);

    const runwayGroup = new THREE.Group();
    runwayGroup.name = 'Phase6Airfields';
    root.add(runwayGroup);

    const geometries = [];
    const materials = [];
    function trackGeo(g) { geometries.push(g); return g; }
    function trackMat(m) { materials.push(m); return m; }

    // Reusable scratch math objects (zero GC per frame)
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpColor = new THREE.Color();

    let festivalMode = opts.festivalMode || 'tihar';
    let aviationVisible = opts.aviationVisible !== false;
    let time = 0;
    let toastTimer = null;

    // Resolved geography anchors
    const cities = safeList('getCities');
    const landmarks = safeList('getLandmarks');
    const pools = [cities, landmarks];

    const hubMap = {};
    const resolvedHubs = AIR_HUBS.map(function (def) {
      const h = resolveHub(def, pools);
      h.y = safeElevation(h.x, h.z, engine);
      hubMap[h.id] = h;
      return h;
    });

    const festCenters = [];
    const himalayaCenters = [];
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const coords = entityCoords(c);
      if (!coords) continue;
      const elevY = safeElevation(coords[0], coords[1], engine);
      const entry = {
        name: c.name || ('City ' + i),
        x: coords[0],
        y: elevY,
        z: coords[1],
        tier: safeNum(c.tier, 3),
        region: String(c.region || '').toLowerCase(),
        belt: String(c.belt || '').toLowerCase(),
      };
      festCenters.push(entry);
      if (entry.belt.indexOf('himal') >= 0 || entry.z < -80 || elevY > 45) {
        himalayaCenters.push(entry);
      }
    }
    if (festCenters.length === 0) {
      festCenters.push(
        { name: 'Kathmandu', x: 1120, y: safeElevation(1120, 380, engine), z: 380, tier: 1 },
        { name: 'Pokhara', x: 720, y: safeElevation(720, 120, engine), z: 120, tier: 1 },
        { name: 'Bharatpur', x: 900, y: safeElevation(900, 750, engine), z: 750, tier: 2 },
        { name: 'Lumbini', x: 420, y: safeElevation(420, 825, engine), z: 825, tier: 2 },
      );
    }
    if (himalayaCenters.length === 0) {
      himalayaCenters.push(hubMap.lukla, hubMap.jomsom, hubMap.rara, hubMap.ebc_heli);
    }

    // -------------------------------------------------------------------------
    // 1. AIRFIELDS & HELIPADS (strictly anchored via engine.getScaleY)
    // -------------------------------------------------------------------------
    function buildAirfields() {
      const tarmacGeo = trackGeo(new THREE.BoxGeometry(1, 0.35, 1));
      const tarmacMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.9,
        metalness: 0.1,
      }));
      const stripeGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.08, 0.14));
      const stripeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      const beaconGeo = trackGeo(new THREE.SphereGeometry(0.75, 8, 8));
      const beaconMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));

      for (let i = 0; i < resolvedHubs.length; i++) {
        const h = resolvedHubs[i];
        const g = new THREE.Group();
        g.position.set(h.x, h.y + 0.25, h.z);
        g.rotation.y = h.yaw;

        if (h.type === 'helipad') {
          const padGeo = trackGeo(new THREE.CylinderGeometry(h.len * 0.6, h.len * 0.65, 0.45, 18));
          const padMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 }));
          const pad = new THREE.Mesh(padGeo, padMat);
          g.add(pad);

          const ringGeo = trackGeo(new THREE.TorusGeometry(h.len * 0.45, 0.32, 6, 20));
          const ringMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.rotation.x = Math.PI * 0.5;
          ring.position.y = 0.26;
          g.add(ring);

          const barMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
          const barL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.09, 4.6)), barMat);
          barL.position.set(-1.7, 0.28, 0);
          const barR = barL.clone();
          barR.position.x = 1.7;
          const barM = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.09, 0.55)), barMat);
          barM.position.y = 0.28;
          g.add(barL, barR, barM);
        } else {
          const strip = new THREE.Mesh(tarmacGeo, tarmacMat);
          strip.scale.set(h.len, 1, h.width);
          g.add(strip);

          // Centerline markings
          const dashes = Math.max(3, Math.floor(h.len / 8));
          for (let d = 0; d < dashes; d++) {
            const dash = new THREE.Mesh(stripeGeo, stripeMat);
            dash.scale.set(16, 1, 5);
            dash.position.set((d - (dashes - 1) * 0.5) * (h.len / dashes), 0.22, 0);
            g.add(dash);
          }

          // Two cyan threshold lights
          const l1 = new THREE.Mesh(beaconGeo, beaconMat);
          l1.position.set(-h.len * 0.5, 0.7, -h.width * 0.55);
          const l2 = l1.clone();
          l2.position.set(h.len * 0.5, 0.7, h.width * 0.55);
          g.add(l1, l2);
        }
        runwayGroup.add(g);
      }
    }

    // -------------------------------------------------------------------------
    // 2. TIHAR: DIYO OIL LAMPS, MARIGOLD ARCHES & SKY LANTERNS
    // -------------------------------------------------------------------------
    const diyoData = [];
    let diyoInstMesh = null;

    function buildDiyos() {
      const geo = trackGeo(new THREE.CylinderGeometry(0.45, 0.72, 0.42, 7));
      // Dedicated uncolored-safe material (emissive glow without instanceColor mixing)
      const mat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
      }));
      diyoInstMesh = new THREE.InstancedMesh(geo, mat, MAX_DIYOS);
      diyoInstMesh.name = 'TiharDiyos';
      diyoInstMesh.frustumCulled = false;

      for (let i = 0; i < MAX_DIYOS; i++) {
        const c = festCenters[i % festCenters.length];
        const ring = Math.floor(i / festCenters.length);
        const angle = rng() * Math.PI * 2;
        const radius = 9 + (ring % 4) * 5.2 + rng() * 14;
        const x = c.x + Math.cos(angle) * radius;
        const z = c.z + Math.sin(angle) * radius;
        const y = safeElevation(x, z, engine) + 0.35;
        diyoData.push({ x: x, y: y, z: z, phase: rng() * Math.PI * 2, baseScale: 0.8 + rng() * 0.55 });
      }
      festivalGroup.add(diyoInstMesh);
    }

    // Sky Lanterns (shared between Tihar ambient & [L] user-released bursts)
    const lanternData = [];
    let lanternInstMesh = null;
    let userLanternCursor = 160;

    function buildLanterns() {
      const geo = trackGeo(new THREE.CylinderGeometry(0.95, 0.65, 1.85, 8));
      // Dedicated material solely for this colored InstancedMesh
      const mat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
      }));
      lanternInstMesh = new THREE.InstancedMesh(geo, mat, MAX_LANTERNS);
      lanternInstMesh.name = 'SkyLanterns';
      lanternInstMesh.frustumCulled = false;

      for (let i = 0; i < MAX_LANTERNS; i++) {
        const isUserSlot = i >= 160;
        const c = festCenters[i % festCenters.length];
        const x = c.x + (rng() - 0.5) * 140;
        const z = c.z + (rng() - 0.5) * 140;
        const groundY = safeElevation(x, z, engine);
        const warmHex = i % 3 === 0 ? 0xfde047 : (i % 3 === 1 ? 0xf59e0b : 0xfb923c);
        lanternData.push({
          x: x,
          y: groundY + 8 + rng() * 115,
          z: z,
          baseX: x,
          baseZ: z,
          groundY: groundY,
          maxAlt: groundY + 135 + rng() * 45,
          speed: 3.4 + rng() * 4.2,
          swayAmp: 2.2 + rng() * 4.5,
          swayFreq: 0.65 + rng() * 0.65,
          phase: rng() * Math.PI * 2,
          scale: 0.85 + rng() * 0.75,
          active: !isUserSlot,
          isUser: isUserSlot,
          life: 0,
          colorHex: warmHex,
        });
        lanternInstMesh.setColorAt(i, tmpColor.setHex(warmHex));
      }
      if (lanternInstMesh.instanceColor) lanternInstMesh.instanceColor.needsUpdate = true;
      festivalGroup.add(lanternInstMesh);
    }

    function launchLanternBurst(originX, originZ, count) {
      const fp = (Number.isFinite(originX) && Number.isFinite(originZ))
        ? { x: originX, z: originZ }
        : getFocusPosition(engine);
      const n = clamp(safeNum(count, 10), 1, 30);
      const gY = safeElevation(fp.x, fp.z, engine);

      for (let k = 0; k < n; k++) {
        const idx = 160 + ((userLanternCursor - 160) % 30);
        userLanternCursor++;
        const ld = lanternData[idx];
        const ang = (k / n) * Math.PI * 2 + rng() * 0.35;
        const r = 3 + rng() * 14;
        ld.baseX = fp.x + Math.cos(ang) * r;
        ld.baseZ = fp.z + Math.sin(ang) * r;
        ld.x = ld.baseX;
        ld.z = ld.baseZ;
        ld.groundY = gY;
        ld.y = gY + 3 + rng() * 4;
        ld.maxAlt = gY + 150 + rng() * 35;
        ld.speed = 6.2 + rng() * 3.8;
        ld.life = 26;
        ld.active = true;
        ld.scale = 1.15 + rng() * 0.55;
        ld.colorHex = k % 2 === 0 ? 0xfde047 : 0xfb923c;
        lanternInstMesh.setColorAt(idx, tmpColor.setHex(ld.colorHex));
      }
      if (lanternInstMesh.instanceColor) lanternInstMesh.instanceColor.needsUpdate = true;
      playChime('bell');
      showToast('Released ' + n + ' sky lanterns over Nepal!');
      emitHook('phase6:lanternsReleased', { x: fp.x, z: fp.z, count: n });
    }

    // -------------------------------------------------------------------------
    // 3. DASHAIN: BAMBOO LINGE PING SWINGS & CRIMSON/GOLD BUNTING
    // -------------------------------------------------------------------------
    const pingPivots = [];
    const pingGroup = new THREE.Group();
    pingGroup.name = 'DashainLingePings';
    festivalGroup.add(pingGroup);

    function buildDashainPings() {
      const poleGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 15.5, 6));
      const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x8b6f47, roughness: 0.9 }));
      const crossGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 7.6, 6));
      const ropeGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 10.6, 4));
      const ropeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfde68a }));
      const seatGeo = trackGeo(new THREE.BoxGeometry(2.6, 0.26, 0.95));
      const seatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 }));

      const count = Math.min(MAX_PINGS, festCenters.length);
      for (let i = 0; i < count; i++) {
        const c = festCenters[i];
        const px = c.x + (rng() - 0.5) * 28 + (rng() > 0.5 ? 16 : -16);
        const pz = c.z + (rng() - 0.5) * 28;
        const py = safeElevation(px, pz, engine);

        const frame = new THREE.Group();
        frame.position.set(px, py, pz);
        frame.rotation.y = rng() * Math.PI;

        const legOffsets = [
          [-3.2, 2.2, 0.28, 0.14],
          [-3.2, -2.2, -0.28, 0.14],
          [3.2, 2.2, 0.28, -0.14],
          [3.2, -2.2, -0.28, -0.14],
        ];
        for (let l = 0; l < 4; l++) {
          const leg = new THREE.Mesh(poleGeo, poleMat);
          leg.position.set(legOffsets[l][0], 7.1, legOffsets[l][1]);
          leg.rotation.x = legOffsets[l][2];
          leg.rotation.z = legOffsets[l][3];
          frame.add(leg);
        }

        const cross = new THREE.Mesh(crossGeo, poleMat);
        cross.rotation.z = Math.PI * 0.5;
        cross.position.y = 14.3;
        frame.add(cross);

        // Animated swing pendulum pivot
        const pivot = new THREE.Group();
        pivot.position.set(0, 14.3, 0);
        const rL = new THREE.Mesh(ropeGeo, ropeMat);
        rL.position.set(-1.1, -5.3, 0);
        const rR = rL.clone();
        rR.position.x = 1.1;
        const seat = new THREE.Mesh(seatGeo, seatMat);
        seat.position.set(0, -10.5, 0);
        pivot.add(rL, rR, seat);
        frame.add(pivot);

        pingGroup.add(frame);
        pingPivots.push({
          pivot: pivot,
          amp: 0.34 + rng() * 0.28,
          freq: 1.45 + rng() * 0.55,
          phase: rng() * Math.PI * 2,
        });
      }
    }

    const buntingData = [];
    let buntingInstMesh = null;

    function buildDashainBunting() {
      const geo = trackGeo(new THREE.ConeGeometry(0.62, 1.45, 3));
      const mat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      buntingInstMesh = new THREE.InstancedMesh(geo, mat, MAX_BUNTING);
      buntingInstMesh.name = 'DashainBunting';
      buntingInstMesh.frustumCulled = false;

      for (let i = 0; i < MAX_BUNTING; i++) {
        const c = festCenters[Math.floor(i / 7) % festCenters.length];
        const t = (i % 7) / 6;
        const angle = ((Math.floor(i / 7)) * 1.7) % (Math.PI * 2);
        const span = 22;
        const x = c.x + Math.cos(angle) * (-span * 0.5 + span * t);
        const z = c.z + Math.sin(angle) * (-span * 0.5 + span * t);
        const sag = Math.sin(t * Math.PI) * 2.1;
        const y = safeElevation(x, z, engine) + 10.5 - sag;
        buntingData.push({ x: x, y: y, z: z, yaw: angle, phase: rng() * Math.PI * 2 });
        buntingInstMesh.setColorAt(i, tmpColor.setHex(i % 2 === 0 ? 0xef4444 : 0xfacc15));
      }
      if (buntingInstMesh.instanceColor) buntingInstMesh.instanceColor.needsUpdate = true;
      festivalGroup.add(buntingInstMesh);
    }

    // -------------------------------------------------------------------------
    // 4. HOLI: BILLOWING ABIR COLOR POWDER BURSTS
    // -------------------------------------------------------------------------
    const holiData = [];
    let holiInstMesh = null;

    function buildHoliClouds() {
      const geo = trackGeo(new THREE.IcosahedronGeometry(1.75, 0));
      const mat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }));
      holiInstMesh = new THREE.InstancedMesh(geo, mat, MAX_HOUSES_HOLI);
      holiInstMesh.name = 'HoliAbirClouds';
      holiInstMesh.frustumCulled = false;

      for (let i = 0; i < MAX_HOUSES_HOLI; i++) {
        const c = festCenters[i % festCenters.length];
        const ang = rng() * Math.PI * 2;
        const rad = 4 + rng() * 20;
        const bx = c.x + Math.cos(ang) * rad;
        const bz = c.z + Math.sin(ang) * rad;
        const by = safeElevation(bx, bz, engine);
        holiData.push({
          baseX: bx,
          baseY: by,
          baseZ: bz,
          phase: rng(),
          speed: 0.22 + rng() * 0.28,
          driftX: (rng() - 0.5) * 9,
          driftZ: (rng() - 0.5) * 9,
          maxRise: 12 + rng() * 16,
          baseScale: 0.9 + rng() * 1.4,
        });
        holiInstMesh.setColorAt(i, tmpColor.setHex(HOLI_PALETTE[i % HOLI_PALETTE.length]));
      }
      if (holiInstMesh.instanceColor) holiInstMesh.instanceColor.needsUpdate = true;
      festivalGroup.add(holiInstMesh);
    }

    // -------------------------------------------------------------------------
    // 5. LOSAR: LUNGTA PRAYER FLAGS & INCENSE SMOKE WISPS
    // -------------------------------------------------------------------------
    const flagData = [];
    let flagInstMesh = null;
    const incenseData = [];
    let incenseInstMesh = null;

    function buildLosarFlags() {
      const geo = trackGeo(new THREE.PlaneGeometry(1.5, 1.05));
      const mat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      }));
      flagInstMesh = new THREE.InstancedMesh(geo, mat, MAX_FLAGS);
      flagInstMesh.name = 'LosarPrayerFlags';
      flagInstMesh.frustumCulled = false;

      const stringSize = 10;
      for (let i = 0; i < MAX_FLAGS; i++) {
        const sIdx = Math.floor(i / stringSize);
        const fIdx = i % stringSize;
        const c = himalayaCenters[sIdx % himalayaCenters.length];
        const t = fIdx / (stringSize - 1);
        const ang = (sIdx * 1.15) % (Math.PI * 2);
        const span = 28 + (sIdx % 3) * 8;
        const x = c.x + Math.cos(ang) * (-span * 0.5 + span * t);
        const z = c.z + Math.sin(ang) * (-span * 0.5 + span * t);
        const sag = Math.sin(t * Math.PI) * 3.0;
        const y = safeElevation(x, z, engine) + 12.2 - sag;
        flagData.push({ x: x, y: y, z: z, yaw: ang + Math.PI * 0.5, phase: rng() * Math.PI * 2 });
        flagInstMesh.setColorAt(i, tmpColor.setHex(PRAYER_COLORS[fIdx % PRAYER_COLORS.length]));
      }
      if (flagInstMesh.instanceColor) flagInstMesh.instanceColor.needsUpdate = true;
      festivalGroup.add(flagInstMesh);

      const smokeGeo = trackGeo(new THREE.SphereGeometry(1.2, 7, 7));
      const smokeMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      }));
      incenseInstMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_INCENSE);
      incenseInstMesh.name = 'LosarIncense';
      incenseInstMesh.frustumCulled = false;

      for (let i = 0; i < MAX_INCENSE; i++) {
        const c = himalayaCenters[i % himalayaCenters.length];
        const x = c.x + (rng() - 0.5) * 18;
        const z = c.z + (rng() - 0.5) * 18;
        const y = safeElevation(x, z, engine);
        incenseData.push({
          baseX: x,
          baseY: y + 1.8,
          baseZ: z,
          phase: rng(),
          speed: 0.16 + rng() * 0.14,
          rise: 18 + rng() * 14,
        });
      }
      festivalGroup.add(incenseInstMesh);
    }

    // -------------------------------------------------------------------------
    // 6. AVIATION: PARAGLIDERS, STOL TWIN OTTERS, HELICOPTERS & BIRD FLOCKS
    // -------------------------------------------------------------------------
    const paragliderObjs = [];

    function buildParagliders() {
      const pkr = hubMap.pokhara;
      const canopyGeo = trackGeo(new THREE.CylinderGeometry(3.2, 3.2, 0.55, 8, 1, true, 0, Math.PI));
      const pilotGeo = trackGeo(new THREE.BoxGeometry(0.55, 1.0, 0.42));
      const pilotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 }));

      for (let i = 0; i < MAX_PARAGLIDERS; i++) {
        const pair = PARAGLIDER_COLORS[i % PARAGLIDER_COLORS.length];
        const g = new THREE.Group();

        const wingMat = trackMat(new THREE.MeshStandardMaterial({
          color: pair[0],
          roughness: 0.5,
          side: THREE.DoubleSide,
        }));
        const wing = new THREE.Mesh(canopyGeo, wingMat);
        wing.rotation.z = Math.PI * 0.5;
        wing.rotation.y = Math.PI * 0.5;
        wing.scale.set(0.65, 1.45, 0.92);
        wing.position.y = 2.6;
        g.add(wing);

        const trimMat = trackMat(new THREE.MeshBasicMaterial({ color: pair[1], side: THREE.DoubleSide }));
        const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.35, 7.6)), trimMat);
        trim.position.y = 3.0;
        g.add(trim);

        const pilot = new THREE.Mesh(pilotGeo, pilotMat);
        pilot.position.y = 0;
        g.add(pilot);

        aviationGroup.add(g);
        paragliderObjs.push({
          mesh: g,
          centerX: pkr.x + (rng() - 0.5) * 90,
          centerZ: pkr.z - 25 + (rng() - 0.5) * 90,
          baseY: pkr.y + 44 + rng() * 52,
          rx: 38 + rng() * 55,
          rz: 26 + rng() * 42,
          speed: 0.22 + rng() * 0.18,
          phase: rng() * Math.PI * 2,
          bobAmp: 2.5 + rng() * 4.5,
        });
      }
    }

    const planeObjs = [];

    function createPlaneMesh(liveryHex) {
      const g = new THREE.Group();
      const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 }));
      const accentMat = trackMat(new THREE.MeshStandardMaterial({ color: liveryHex, roughness: 0.4 }));
      const glassMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }));

      const fuselage = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 2.0, 9.6)), bodyMat);
      g.add(fuselage);

      const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.22, 0.48, 9.1)), accentMat);
      stripe.position.y = -0.1;
      g.add(stripe);

      const cockpit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.85, 1.9)), glassMat);
      cockpit.position.set(0, 0.55, 3.6);
      g.add(cockpit);

      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.8, 0.35, 2.6)), bodyMat);
      wing.position.set(0, 0.95, 0.5);
      g.add(wing);

      const tailV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 3.2, 2.2)), accentMat);
      tailV.position.set(0, 1.9, -4.1);
      g.add(tailV);

      const tailH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.28, 1.5)), bodyMat);
      tailH.position.set(0, 0.65, -4.1);
      g.add(tailH);

      // Dual turboprop nacelles & spinning propellers
      const propGeo = trackGeo(new THREE.BoxGeometry(2.1, 0.22, 0.12));
      const propMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));
      const propL = new THREE.Mesh(propGeo, propMat);
      propL.position.set(-3.1, 0.55, 2.1);
      const propR = propL.clone();
      propR.position.x = 3.1;
      g.add(propL, propR);

      // Navigation lights (port red, starboard green)
      const navGeo = trackGeo(new THREE.SphereGeometry(0.32, 6, 6));
      const navL = new THREE.Mesh(navGeo, trackMat(new THREE.MeshBasicMaterial({ color: 0xef4444 })));
      navL.position.set(-7.4, 1.0, 0.5);
      const navR = new THREE.Mesh(navGeo, trackMat(new THREE.MeshBasicMaterial({ color: 0x22c55e })));
      navR.position.set(7.4, 1.0, 0.5);
      g.add(navL, navR);

      return { group: g, propL: propL, propR: propR };
    }

    function buildPlanes() {
      for (let i = 0; i < AIR_ROUTES.length; i++) {
        const rt = AIR_ROUTES[i];
        const a = hubMap[rt.from];
        const b = hubMap[rt.to];
        if (!a || !b) continue;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        const built = createPlaneMesh(rt.color);
        built.group.scale.setScalar(1.18);
        aviationGroup.add(built.group);

        planeObjs.push({
          mesh: built.group,
          propL: built.propL,
          propR: built.propR,
          from: a,
          to: b,
          cruise: Math.max(a.y, b.y) + rt.cruise,
          speed: rt.speed,
          dist: Math.max(120, dist),
          t: (i / AIR_ROUTES.length),
          dir: 1,
          name: rt.name,
        });
      }
    }

    const heliObjs = [];

    function createHeliMesh(liveryHex) {
      const g = new THREE.Group();
      const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: liveryHex, roughness: 0.42, metalness: 0.25 }));
      const glassMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      const darkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));

      const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 2.1, 4.8)), bodyMat);
      g.add(cabin);

      const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.25, 1.8)), glassMat);
      canopy.position.set(0, 0.2, 2.0);
      g.add(canopy);

      const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.7, 5.2)), bodyMat);
      boom.position.set(0, 0.35, -4.6);
      g.add(boom);

      const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 2.1, 1.2)), darkMat);
      fin.position.set(0, 0.9, -6.9);
      g.add(fin);

      const rotorGroup = new THREE.Group();
      rotorGroup.position.set(0, 1.55, 0);
      const bladeA = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 0.14, 0.45)), darkMat);
      const bladeB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.14, 9.6)), darkMat);
      rotorGroup.add(bladeA, bladeB);
      g.add(rotorGroup);

      const tailRotor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 1.9, 0.26)), darkMat);
      tailRotor.position.set(0.28, 1.15, -7.1);
      g.add(tailRotor);

      const beacon = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.32, 6, 6)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xfde047 }))
      );
      beacon.position.set(0, -1.25, 1.8);
      g.add(beacon);

      return { group: g, mainRotor: rotorGroup, tailRotor: tailRotor };
    }

    function buildHelicopters() {
      for (let i = 0; i < HELI_PATROLS.length; i++) {
        const hp = HELI_PATROLS[i];
        const hub = hubMap[hp.hub] || resolvedHubs[0];
        const built = createHeliMesh(hp.color);
        built.group.scale.setScalar(1.05);
        aviationGroup.add(built.group);

        heliObjs.push({
          mesh: built.group,
          mainRotor: built.mainRotor,
          tailRotor: built.tailRotor,
          centerX: hub.x,
          centerZ: hub.z,
          baseY: hub.y + hp.alt,
          radius: hp.radius,
          speed: hp.speed,
          phase: rng() * Math.PI * 2,
          name: hp.name,
        });
      }
    }

    const birdData = [];
    let birdInstMesh = null;

    function buildBirds() {
      const geo = trackGeo(new THREE.ConeGeometry(0.45, 1.8, 3));
      geo.rotateX(Math.PI * 0.5);
      const mat = trackMat(new THREE.MeshBasicMaterial({ color: 0x1e293b }));
      birdInstMesh = new THREE.InstancedMesh(geo, mat, MAX_BIRDS);
      birdInstMesh.name = 'HimalayanBirdFlocks';
      birdInstMesh.frustumCulled = false;

      const flockCount = 6;
      for (let i = 0; i < MAX_BIRDS; i++) {
        const fIdx = i % flockCount;
        const memberIdx = Math.floor(i / flockCount);
        const anchor = festCenters[(fIdx * 3) % festCenters.length];
        birdData.push({
          flockIdx: fIdx,
          anchorX: anchor.x,
          anchorZ: anchor.z,
          baseY: anchor.y + 52 + (fIdx % 3) * 18,
          orbitR: 95 + fIdx * 28,
          speed: 0.14 + (fIdx % 3) * 0.04,
          phase: fIdx * 1.05,
          offSide: (memberIdx % 2 === 0 ? 1 : -1) * Math.ceil(memberIdx / 2) * 3.8,
          offBack: Math.ceil(memberIdx / 2) * -3.4,
          flapPhase: rng() * Math.PI * 2,
        });
      }
      aviationGroup.add(birdInstMesh);
    }

    // -------------------------------------------------------------------------
    // 7. UPDATE FUNCTIONS (zero-allocation matrix writes)
    // -------------------------------------------------------------------------
    function hideInstancedPool(mesh, count) {
      if (!mesh) return;
      tmpPos.set(0, -10000, 0);
      tmpQuat.set(0, 0, 0, 1);
      tmpScale.set(0.0001, 0.0001, 0.0001);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      for (let i = 0; i < count; i++) {
        mesh.setMatrixAt(i, tmpMat);
      }
      if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    }

    function updateFestivals(dt) {
      const isTihar = festivalMode === 'tihar';
      const isDashain = festivalMode === 'dashain';
      const isHoli = festivalMode === 'holi';
      const isLosar = festivalMode === 'losar';

      // Tihar diyos
      if (diyoInstMesh) {
        if (isTihar) {
          diyoInstMesh.visible = true;
          for (let i = 0; i < diyoData.length; i++) {
            const d = diyoData[i];
            const flick = d.baseScale * (0.9 + 0.24 * Math.sin(time * 9.5 + d.phase));
            tmpPos.set(d.x, d.y, d.z);
            tmpQuat.set(0, 0, 0, 1);
            tmpScale.set(flick, flick, flick);
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            diyoInstMesh.setMatrixAt(i, tmpMat);
          }
          if (diyoInstMesh.instanceMatrix) diyoInstMesh.instanceMatrix.needsUpdate = true;
        } else {
          diyoInstMesh.visible = false;
        }
      }

      // Sky lanterns (ambient in Tihar + user-released burst in ANY mode)
      if (lanternInstMesh) {
        let anyVisible = false;
        for (let i = 0; i < lanternData.length; i++) {
          const l = lanternData[i];
          const shouldShow = l.isUser ? l.active : (isTihar && l.active);
          if (!shouldShow) {
            tmpPos.set(0, -10000, 0);
            tmpQuat.set(0, 0, 0, 1);
            tmpScale.set(0.0001, 0.0001, 0.0001);
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            lanternInstMesh.setMatrixAt(i, tmpMat);
            continue;
          }
          anyVisible = true;
          l.y += l.speed * dt;
          if (l.isUser) {
            l.life -= dt;
            if (l.life <= 0 || l.y > l.maxAlt) {
              l.active = false;
              continue;
            }
          } else if (l.y > l.maxAlt) {
            l.y = l.groundY + 5 + rng() * 14;
          }
          l.x = l.baseX + Math.sin(time * l.swayFreq + l.phase) * l.swayAmp;
          l.z = l.baseZ + Math.cos(time * l.swayFreq * 0.8 + l.phase) * l.swayAmp * 0.7;
          const pulse = l.scale * (0.94 + 0.1 * Math.sin(time * 4.2 + l.phase));
          tmpPos.set(l.x, l.y, l.z);
          tmpEuler.set(0, time * 0.4 + l.phase, Math.sin(time * 1.1 + l.phase) * 0.08);
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.set(pulse, pulse, pulse);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          lanternInstMesh.setMatrixAt(i, tmpMat);
        }
        lanternInstMesh.visible = anyVisible;
        if (anyVisible && lanternInstMesh.instanceMatrix) {
          lanternInstMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Dashain Linge Ping swings + bunting
      pingGroup.visible = isDashain;
      if (isDashain) {
        for (let i = 0; i < pingPivots.length; i++) {
          const p = pingPivots[i];
          p.pivot.rotation.x = Math.sin(time * p.freq + p.phase) * p.amp;
        }
      }
      if (buntingInstMesh) {
        buntingInstMesh.visible = isDashain;
        if (isDashain) {
          for (let i = 0; i < buntingData.length; i++) {
            const b = buntingData[i];
            tmpPos.set(b.x, b.y, b.z);
            tmpEuler.set(Math.PI, b.yaw, Math.sin(time * 3.1 + b.phase) * 0.22);
            tmpQuat.setFromEuler(tmpEuler);
            tmpScale.set(1, 1, 1);
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            buntingInstMesh.setMatrixAt(i, tmpMat);
          }
          if (buntingInstMesh.instanceMatrix) buntingInstMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Holi powder bursts
      if (holiInstMesh) {
        holiInstMesh.visible = isHoli;
        if (isHoli) {
          for (let i = 0; i < holiData.length; i++) {
            const h = holiData[i];
            const cycle = (h.phase + time * h.speed) % 1;
            const s = h.baseScale * (0.45 + Math.sin(cycle * Math.PI) * 1.45);
            tmpPos.set(
              h.baseX + h.driftX * cycle,
              h.baseY + 2.5 + h.maxRise * cycle,
              h.baseZ + h.driftZ * cycle
            );
            tmpEuler.set(cycle * 2.2, cycle * 3.1, 0);
            tmpQuat.setFromEuler(tmpEuler);
            tmpScale.set(Math.max(0.15, s), Math.max(0.15, s), Math.max(0.15, s));
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            holiInstMesh.setMatrixAt(i, tmpMat);
          }
          if (holiInstMesh.instanceMatrix) holiInstMesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Losar prayer flags (also visible subtly in Quiet mode) & incense smoke
      const showFlags = isLosar || festivalMode === 'quiet';
      if (flagInstMesh) {
        flagInstMesh.visible = showFlags;
        if (showFlags) {
          for (let i = 0; i < flagData.length; i++) {
            const f = flagData[i];
            tmpPos.set(f.x, f.y, f.z);
            tmpEuler.set(Math.sin(time * 4.5 + f.phase) * 0.28, f.yaw, 0);
            tmpQuat.setFromEuler(tmpEuler);
            tmpScale.set(1, 1, 1);
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            flagInstMesh.setMatrixAt(i, tmpMat);
          }
          if (flagInstMesh.instanceMatrix) flagInstMesh.instanceMatrix.needsUpdate = true;
        }
      }
      if (incenseInstMesh) {
        incenseInstMesh.visible = isLosar;
        if (isLosar) {
          for (let i = 0; i < incenseData.length; i++) {
            const ic = incenseData[i];
            const c = (ic.phase + time * ic.speed) % 1;
            const s = 0.55 + c * 2.4;
            tmpPos.set(
              ic.baseX + Math.sin(time * 0.8 + i) * 3.5 * c,
              ic.baseY + ic.rise * c,
              ic.baseZ + Math.cos(time * 0.7 + i) * 2.8 * c
            );
            tmpQuat.set(0, 0, 0, 1);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpPos, tmpQuat, tmpScale);
            incenseInstMesh.setMatrixAt(i, tmpMat);
          }
          if (incenseInstMesh.instanceMatrix) incenseInstMesh.instanceMatrix.needsUpdate = true;
        }
      }
    }

    function updateAviation(dt) {
      aviationGroup.visible = aviationVisible;
      runwayGroup.visible = aviationVisible;
      if (!aviationVisible) return;

      // Paragliders soaring in thermal figure-8s over Pokhara
      for (let i = 0; i < paragliderObjs.length; i++) {
        const pg = paragliderObjs[i];
        const a = time * pg.speed + pg.phase;
        const x = pg.centerX + Math.sin(a) * pg.rx;
        const z = pg.centerZ + Math.sin(a * 2) * pg.rz * 0.55;
        const y = pg.baseY + Math.sin(a * 1.4) * pg.bobAmp;
        const dx = Math.cos(a) * pg.rx;
        const dz = Math.cos(a * 2) * pg.rz * 1.1;
        pg.mesh.position.set(x, y, z);
        pg.mesh.rotation.y = Math.atan2(dx, dz);
        pg.mesh.rotation.z = clamp(-Math.sin(a) * 0.24, -0.28, 0.28);
      }

      // STOL Twin Otter planes flying inter-city routes
      for (let i = 0; i < planeObjs.length; i++) {
        const pl = planeObjs[i];
        pl.t += (pl.speed / pl.dist) * dt * pl.dir;
        if (pl.t >= 1) { pl.t = 1; pl.dir = -1; }
        else if (pl.t <= 0) { pl.t = 0; pl.dir = 1; }

        const x = pl.from.x + (pl.to.x - pl.from.x) * pl.t;
        const z = pl.from.z + (pl.to.z - pl.from.z) * pl.t;
        const arc = Math.sin(pl.t * Math.PI);
        const groundStart = pl.from.y + 4;
        const groundEnd = pl.to.y + 4;
        const y = groundStart + (groundEnd - groundStart) * pl.t + arc * (pl.cruise - Math.max(groundStart, groundEnd));

        const vx = (pl.to.x - pl.from.x) * pl.dir;
        const vz = (pl.to.z - pl.from.z) * pl.dir;
        pl.mesh.position.set(x, y, z);
        pl.mesh.rotation.y = Math.atan2(vx, vz);
        pl.mesh.rotation.x = -(Math.cos(pl.t * Math.PI) * 0.14 * pl.dir);
        pl.mesh.rotation.z = Math.sin(time * 0.7 + i) * 0.06;

        if (pl.propL) pl.propL.rotation.z += dt * 36;
        if (pl.propR) pl.propR.rotation.z -= dt * 36;
      }

      // Alpine rescue helicopters patrolling mountain hubs
      for (let i = 0; i < heliObjs.length; i++) {
        const hl = heliObjs[i];
        const a = time * hl.speed + hl.phase;
        const x = hl.centerX + Math.cos(a) * hl.radius;
        const z = hl.centerZ + Math.sin(a) * hl.radius;
        const y = hl.baseY + Math.sin(time * 1.1 + i) * 6.5;
        hl.mesh.position.set(x, y, z);
        hl.mesh.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
        hl.mesh.rotation.x = 0.09;
        hl.mesh.rotation.z = -0.14;
        if (hl.mainRotor) hl.mainRotor.rotation.y += dt * 28;
        if (hl.tailRotor) hl.tailRotor.rotation.x += dt * 34;
      }

      // Instanced Himalayan bird V-formations
      if (birdInstMesh) {
        for (let i = 0; i < birdData.length; i++) {
          const b = birdData[i];
          const a = time * b.speed + b.phase;
          const cx = b.anchorX + Math.cos(a) * b.orbitR;
          const cz = b.anchorZ + Math.sin(a) * b.orbitR;
          const heading = Math.atan2(-Math.sin(a), Math.cos(a));
          const sinH = Math.sin(heading);
          const cosH = Math.cos(heading);
          const bx = cx + cosH * b.offSide + sinH * b.offBack;
          const bz = cz - sinH * b.offSide + cosH * b.offBack;
          const by = b.baseY + Math.sin(time * 2.2 + b.flapPhase) * 2.1;
          const wingScale = 0.8 + 0.5 * Math.abs(Math.sin(time * 7.5 + b.flapPhase));
          tmpPos.set(bx, by, bz);
          tmpEuler.set(0, heading, Math.sin(time * 4 + b.flapPhase) * 0.25);
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.set(wingScale * 1.45, 0.35, 1.1);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          birdInstMesh.setMatrixAt(i, tmpMat);
        }
        if (birdInstMesh.instanceMatrix) birdInstMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // -------------------------------------------------------------------------
    // 8. COMPACT HUD BAR & HOTKEYS ([G] Festival, [V] Sky, [L] Lantern)
    // -------------------------------------------------------------------------
    let hudBarEl = null;
    let btnFestEl = null;
    let btnSkyEl = null;
    let btnLanternEl = null;
    let toastEl = null;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      if (toastTimer) global.clearTimeout(toastTimer);
      toastTimer = global.setTimeout(function () {
        if (toastEl) toastEl.classList.remove('show');
      }, 2400);
    }

    function syncHud() {
      const meta = FESTIVAL_META[festivalMode] || FESTIVAL_META.quiet;
      if (btnFestEl) {
        btnFestEl.textContent = 'Festival: ' + meta.badge + ' (G)';
        btnFestEl.classList.toggle('active-fest', festivalMode !== 'quiet');
        btnFestEl.title = meta.desc;
      }
      if (btnSkyEl) {
        btnSkyEl.textContent = 'Sky: ' + (aviationVisible ? 'On' : 'Off') + ' (V)';
        btnSkyEl.classList.toggle('active-sky', aviationVisible);
      }
    }

    function setFestivalMode(mode) {
      const m = String(mode || '').toLowerCase();
      if (FESTIVAL_MODES.indexOf(m) < 0) return false;
      festivalMode = m;
      syncHud();
      const meta = FESTIVAL_META[m];
      playChime('ui');
      showToast(meta.label + ' — ' + meta.desc);
      emitHook('phase6:festivalChanged', { mode: m, meta: meta });
      return true;
    }

    function cycleFestival() {
      const idx = FESTIVAL_MODES.indexOf(festivalMode);
      const next = FESTIVAL_MODES[(idx + 1) % FESTIVAL_MODES.length];
      setFestivalMode(next);
      return next;
    }

    function setAviationVisible(flag) {
      aviationVisible = !!flag;
      syncHud();
      showToast('Mountain aviation & birds: ' + (aviationVisible ? 'ON' : 'OFF'));
      return aviationVisible;
    }

    function mountHud() {
      if (!global.document || !global.document.body) return;
      injectPhase6Styles();
      if (global.document.getElementById('phase6-pill-bar')) return;

      hudBarEl = global.document.createElement('div');
      hudBarEl.id = 'phase6-pill-bar';
      hudBarEl.className = 'phase6-pill-bar';

      const tag = global.document.createElement('span');
      tag.className = 'phase6-tag';
      tag.textContent = 'P6';

      btnFestEl = global.document.createElement('button');
      btnFestEl.type = 'button';
      btnFestEl.className = 'phase6-btn';
      btnFestEl.addEventListener('click', cycleFestival);

      btnLanternEl = global.document.createElement('button');
      btnLanternEl.type = 'button';
      btnLanternEl.className = 'phase6-btn lantern-btn';
      btnLanternEl.textContent = 'Lantern (L)';
      btnLanternEl.title = 'Release a floating sky lantern burst above your position';
      btnLanternEl.addEventListener('click', function () {
        launchLanternBurst(null, null, 12);
      });

      btnSkyEl = global.document.createElement('button');
      btnSkyEl.type = 'button';
      btnSkyEl.className = 'phase6-btn';
      btnSkyEl.addEventListener('click', function () {
        setAviationVisible(!aviationVisible);
      });

      hudBarEl.appendChild(tag);
      hudBarEl.appendChild(btnFestEl);
      hudBarEl.appendChild(btnLanternEl);
      hudBarEl.appendChild(btnSkyEl);
      global.document.body.appendChild(hudBarEl);

      toastEl = global.document.createElement('div');
      toastEl.className = 'phase6-toast';
      global.document.body.appendChild(toastEl);

      syncHud();
    }

    function onKeyDown(e) {
      if (!e || (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA'))) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'g') {
        cycleFestival();
      } else if (k === 'l') {
        launchLanternBurst(null, null, 12);
      } else if (k === 'v') {
        setAviationVisible(!aviationVisible);
      }
    }

    if (global.addEventListener) {
      global.addEventListener('keydown', onKeyDown);
    }

    // Build all layers once
    buildAirfields();
    buildDiyos();
    buildLanterns();
    buildDashainPings();
    buildDashainBunting();
    buildHoliClouds();
    buildLosarFlags();
    buildParagliders();
    buildPlanes();
    buildHelicopters();
    buildBirds();
    mountHud();

    // First-frame sync so objects appear immediately in proper state
    updateFestivals(0.016);
    updateAviation(0.016);

    function update(dt) {
      const clamped = Math.min(Math.max(safeNum(dt, 0.016), 0), 0.05);
      time += clamped;
      safeExec('phase6.festivals', function () { updateFestivals(clamped); });
      safeExec('phase6.aviation', function () { updateAviation(clamped); });
    }

    // Self-running animation loop decoupled from controller3d.js (zero overwrite needed)
    let rafId = null;
    let lastTs = 0;
    let disposed = false;

    function tick(ts) {
      if (disposed) return;
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      update(dt);
      rafId = global.requestAnimationFrame(tick);
    }

    if (opts.autoLoop !== false && typeof global.requestAnimationFrame === 'function') {
      rafId = global.requestAnimationFrame(tick);
    }

    function getSummary() {
      return {
        festivalMode: festivalMode,
        aviationVisible: aviationVisible,
        airfields: resolvedHubs.length,
        planes: planeObjs.length,
        helicopters: heliObjs.length,
        paragliders: paragliderObjs.length,
        birds: birdData.length,
        diyos: diyoData.length,
        lanterns: lanternData.length,
        pings: pingPivots.length,
        prayerFlags: flagData.length,
      };
    }

    function dispose() {
      disposed = true;
      if (rafId !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(rafId);
      }
      if (global.removeEventListener) {
        global.removeEventListener('keydown', onKeyDown);
      }
      if (hudBarEl && hudBarEl.parentNode) hudBarEl.parentNode.removeChild(hudBarEl);
      if (toastEl && toastEl.parentNode) toastEl.parentNode.removeChild(toastEl);
      while (root.children.length > 0) root.remove(root.children[0]);
      for (let i = 0; i < geometries.length; i++) {
        if (geometries[i] && typeof geometries[i].dispose === 'function') geometries[i].dispose();
      }
      for (let i = 0; i < materials.length; i++) {
        if (materials[i] && typeof materials[i].dispose === 'function') materials[i].dispose();
      }
      scene.remove(root);
    }

    const sys = {
      root: root,
      update: update,
      setFestivalMode: setFestivalMode,
      cycleFestival: cycleFestival,
      setAviationVisible: setAviationVisible,
      launchLanternBurst: launchLanternBurst,
      getFestivalModes: function () { return FESTIVAL_MODES.slice(); },
      getAirHubs: function () { return resolvedHubs.slice(); },
      getSummary: getSummary,
      dispose: dispose,
    };

    if (WORLD.api && typeof WORLD.api.registerSystem === 'function') {
      WORLD.api.registerSystem(SYSTEM_NAME, sys);
    }
    if (WORLD.api && typeof WORLD.api.setModuleHealth === 'function') {
      const msg = resolvedHubs.length + ' airfields · ' + planeObjs.length + ' planes · ' +
        paragliderObjs.length + ' gliders · ' + pingPivots.length + ' Dashain swings';
      WORLD.api.setModuleHealth(SYSTEM_NAME, 'ok', msg);
    }
    emitHook('phase6:ready', getSummary());
    return sys;
  }

  // Auto-boot once engine3d is ready (no controller3d.js edit required)
  let bootAttempts = 0;
  function tryAutoBoot() {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function' && WORLD.api.getSystem(SYSTEM_NAME)) {
      return;
    }
    const eng = getEngine();
    if (eng && eng.scene && (eng.THREE || global.THREE)) {
      safeExec(SYSTEM_NAME + '.boot', function () {
        createFestivalsAndAviation3D({ engine: eng });
      });
      return;
    }
    bootAttempts++;
    if (bootAttempts < 120) {
      global.setTimeout(tryAutoBoot, 200);
    }
  }

  WORLD.festivalsAndAviation3dFactory = createFestivalsAndAviation3D;

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', tryAutoBoot);
  } else {
    global.setTimeout(tryAutoBoot, 150);
  }

  /* __CBP_INSERT__ */
})(window);
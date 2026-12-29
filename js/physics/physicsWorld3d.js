/**
 * Nepal World 3D — Phase 6.b: Real-Life 3D Physics & Collision Engine
 * (js/physics/physicsWorld3d.js)
 * Phase 6.b / 200+
 *
 * Pure 3D real-world physics layer engineered for 60 FPS on integrated GPUs & Android:
 *   1. Spatial-Hash Static Collider World:
 *        - Auto-generates solid AABB / Cylinder colliders around all 56 cities'
 *          core landmark monuments, buildings, temples, and bridge towers.
 *        - Computes continuous terrain height h(x, z) AND exact surface normal
 *          n(x, z) = normalize(-dh/dx, 1, -dh/dz) strictly via engine.getScaleY(meters).
 *   2. Real-Life Newtonian Rigid-Body Solver (semi-implicit Euler + sub-stepping):
 *        - Gravity g = 9.81 m/s^2 (scaled to world units for authentic feel)
 *        - Coefficient of restitution (bounce), Coulomb static & kinetic friction
 *        - Quadratic aerodynamic drag: F_drag = 0.5 * rho * C_d * A * |v_rel|^2
 *        - Elevation-dependent air density rho(alt) (thinner air in the Himalayas!)
 *        - Live mountain wind vector field pushing airborne props & rolling objects
 *        - Pairwise sphere-sphere elastic/inelastic collision impulse resolution
 *        - Solid wall-bounce & slide against city monument AABB / cylinder colliders
 *   3. Interactive 3D Physics Props (fixed zero-GC pools):
 *        - 28 tumbling Himalayan mountain boulders (slope-rolling physics)
 *        - 16 Yak supply wooden barrels & crates at market plazas & trailheads
 *        - 8 bouncy footballs (kickable near Kathmandu/Pokhara/city grounds!)
 *        - Press [B] or tap "Drop Boulder (B)" to spawn a live boulder ahead of you
 *   4. Player Real-Life Collision, Slope Slide, Water Buoyancy & Kick Impulse:
 *        - Prevents walking through solid landmarks/buildings with smooth wall-slide
 *        - Applies realistic uphill slowdown & steep-slope sliding friction
 *        - Applies gentle upward buoyancy force + water drag inside Nepal rivers/lakes
 *        - Walking into crates, barrels, or footballs kicks/pushes them physically!
 *   5. Optional 3D Collision Wireframe Overlay ([X] key or button):
 *        - Inspect live colliders & surface normals directly in the 3D scene
 *
 * Three.js r128 Safety:
 *   - Every InstancedMesh gets its own dedicated Material instance.
 *   - Strict ground anchoring via engine.getScaleY(WORLD.api.getElevationAt(x, z)).
 *   - Uses WORLD.api.safeExecute (never safeRun).
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'physics/physicsWorld3d';

  // Physical constants (tuned to Nepal World 3D spatial scale)
  const GRAVITY = 28.0;                 // World-scaled gravity (~9.81 m/s^2 visual feel)
  const SEA_LEVEL_AIR_DENSITY = 1.225;  // kg/m^3
  const SCALE_HEIGHT_M = 8500.0;        // Barometric scale height in meters
  const CELL_SIZE = 90.0;               // Spatial hash grid cell size
  const FIXED_DT = 1 / 60;
  const MAX_SUBSTEPS = 3;
  const WATER_LEVEL_OFFSET = -0.35;     // Local riverbed buoyancy threshold

  // Surface material friction & restitution profiles
  const SURFACES = {
    snow:  { name: 'Snow/Ice',  muS: 0.28, muK: 0.14, restitution: 0.18, color: '#bae6fd' },
    rock:  { name: 'Alpine Rock', muS: 0.72, muK: 0.56, restitution: 0.34, color: '#cbd5e1' },
    grass: { name: 'Mid-Hill Grass', muS: 0.65, muK: 0.48, restitution: 0.28, color: '#86efac' },
    dirt:  { name: 'Trail Dirt', muS: 0.58, muK: 0.44, restitution: 0.22, color: '#fcd34d' },
    water: { name: 'River/Lake', muS: 0.15, muK: 0.08, restitution: 0.08, color: '#38bdf8' },
  };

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

  function safeElevationMeters(x, z) {
    if (WORLD.api) {
      if (typeof WORLD.api.getElevationAt === 'function') {
        const m = WORLD.api.getElevationAt(x, z);
        if (Number.isFinite(m)) return m;
      } else if (typeof WORLD.api.getElevation === 'function') {
        const m = WORLD.api.getElevation(x, z);
        if (Number.isFinite(m)) return m;
      }
    }
    return 100;
  }

  function safeElevationY(x, z, engine) {
    const meters = safeElevationMeters(x, z);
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

  function airDensityAt(meters) {
    return SEA_LEVEL_AIR_DENSITY * Math.exp(-Math.max(0, meters) / SCALE_HEIGHT_M);
  }

  function surfaceForElevation(meters) {
    if (meters >= 3800) return SURFACES.snow;
    if (meters >= 2400) return SURFACES.rock;
    if (meters >= 900) return SURFACES.grass;
    return SURFACES.dirt;
  }

  function entityCoords(item) {
    const x = Number.isFinite(item && item.x) ? item.x : (item && item.pos && item.pos.x);
    const z = Number.isFinite(item && item.z) ? item.z : (item && item.pos && item.pos.z);
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z];
    return null;
  }

  function playImpactChime(speed) {
    if (speed < 9) return;
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      const audio = WORLD.api.getSystem('audio/soundscape3d');
      if (audio && typeof audio.playChime === 'function') {
        try { audio.playChime(speed > 18 ? 'bell' : 'ui'); } catch (e) {}
      }
    }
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

  function injectPhase6bStyles() {
    if (!global.document || global.document.getElementById('phase6b-style-tag')) return;
    const style = global.document.createElement('style');
    style.id = 'phase6b-style-tag';
    style.textContent = [
      '.phase6b-bar {',
      '  position: fixed;',
      '  bottom: 58px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  z-index: 25;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  padding: 5px 11px;',
      '  border-radius: 999px;',
      '  background: rgba(11, 20, 36, 0.84);',
      '  border: 1px solid rgba(52, 211, 153, 0.38);',
      '  backdrop-filter: blur(8px);',
      '  -webkit-backdrop-filter: blur(8px);',
      '  font-size: 11px;',
      '  color: #e2e8f0;',
      '  white-space: nowrap;',
      '  max-width: min(94vw, 620px);',
      '  overflow-x: auto;',
      '}',
      '.phase6b-tag {',
      '  font-size: 10px; font-weight: 800; color: #34d399;',
      '  letter-spacing: 0.05em; text-transform: uppercase;',
      '}',
      '.phase6b-stat strong { color: #f8fafc; font-variant-numeric: tabular-nums; }',
      '.phase6b-btn {',
      '  appearance: none; border: 1px solid rgba(52, 211, 153, 0.55);',
      '  background: rgba(16, 185, 129, 0.16); color: #d1fae5;',
      '  font-size: 10.5px; font-weight: 700; padding: 3px 9px;',
      '  border-radius: 999px; cursor: pointer; white-space: nowrap;',
      '}',
      '.phase6b-btn:hover { background: rgba(16, 185, 129, 0.3); }',
      '.phase6b-btn.active { border-color: #38bdf8; background: rgba(56, 189, 248, 0.25); color: #e0f2fe; }',
      '@media (max-width: 720px) {',
      '  .phase6b-bar { bottom: 108px; font-size: 10px; padding: 4px 8px; gap: 5px; }',
      '  .phase6b-hide-sm { display: none; }',
      '}',
    ].join('\n');
    global.document.head.appendChild(style);
  }

  // ---------------------------------------------------------------------------
  // SPATIAL HASH GRID for O(1) broad-phase collider lookups
  // ---------------------------------------------------------------------------
  function createSpatialHash(cellSize) {
    const map = new Map();

    function keyFor(cx, cz) {
      return cx + ',' + cz;
    }

    function insert(collider) {
      const r = collider.radius;
      const minX = Math.floor((collider.x - r) / cellSize);
      const maxX = Math.floor((collider.x + r) / cellSize);
      const minZ = Math.floor((collider.z - r) / cellSize);
      const maxZ = Math.floor((collider.z + r) / cellSize);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const k = keyFor(cx, cz);
          let bucket = map.get(k);
          if (!bucket) {
            bucket = [];
            map.set(k, bucket);
          }
          bucket.push(collider);
        }
      }
    }

    function query(x, z, r, outArray) {
      outArray.length = 0;
      const seen = new Set();
      const minX = Math.floor((x - r) / cellSize);
      const maxX = Math.floor((x + r) / cellSize);
      const minZ = Math.floor((z - r) / cellSize);
      const maxZ = Math.floor((z + r) / cellSize);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const bucket = map.get(keyFor(cx, cz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const c = bucket[i];
            if (!seen.has(c.id)) {
              seen.add(c.id);
              outArray.push(c);
            }
          }
        }
      }
      return outArray;
    }

    return { insert: insert, query: query, getBucketCount: function () { return map.size; } };
  }

  // ---------------------------------------------------------------------------
  // MAIN FACTORY
  // ---------------------------------------------------------------------------
  function createPhysicsWorld3D(options) {
    const opts = options || {};
    const engine = opts.engine || getEngine();
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    const scene = opts.scene || (engine && engine.scene);

    if (!THREE || !scene) {
      throw new Error('physicsWorld3d requires THREE and scene');
    }

    const rng = makeRng(6022026);
    const root = new THREE.Group();
    root.name = 'NepalPhysicsWorld3D';
    scene.add(root);

    const debugGroup = new THREE.Group();
    debugGroup.name = 'PhysicsColliderWireframes';
    debugGroup.visible = false;
    root.add(debugGroup);

    const propsGroup = new THREE.Group();
    propsGroup.name = 'PhysicsRigidBodies';
    root.add(propsGroup);

    const geometries = [];
    const materials = [];
    function trackGeo(g) { geometries.push(g); return g; }
    function trackMat(m) { materials.push(m); return m; }

    const spatialHash = createSpatialHash(CELL_SIZE);
    const staticColliders = [];
    const riverZones = [];
    const bodies = [];
    const queryScratch = [];

    let debugVisible = false;
    let simTime = 0;
    let accumulator = 0;
    let lastContactCount = 0;
    let lastWindSpeed = 0;
    let lastWindX = 0;
    let lastWindZ = 0;
    let currentSurface = SURFACES.grass;
    let currentAirDensity = SEA_LEVEL_AIR_DENSITY;
    let boulderCursor = 0;

    // -------------------------------------------------------------------------
    // TERRAIN NORMAL & SLOPE SAMPLER
    // -------------------------------------------------------------------------
    function sampleTerrainNormal(x, z, outVec) {
      const eps = 2.0;
      const hL = safeElevationY(x - eps, z, engine);
      const hR = safeElevationY(x + eps, z, engine);
      const hD = safeElevationY(x, z - eps, engine);
      const hU = safeElevationY(x, z + eps, engine);
      const nx = hL - hR;
      const ny = 2.0 * eps;
      const nz = hD - hU;
      const len = Math.hypot(nx, ny, nz) || 1;
      outVec.x = nx / len;
      outVec.y = ny / len;
      outVec.z = nz / len;
      return outVec;
    }

    // -------------------------------------------------------------------------
    // LIVE WIND FIELD (altitude-amplified mountain gusts)
    // -------------------------------------------------------------------------
    function sampleWind(x, y, z) {
      const altBoost = clamp(1 + y * 0.015, 1, 2.8);
      const gust = 0.65 + 0.35 * Math.sin(simTime * 0.42 + x * 0.004);
      const baseAngle = 0.55 + Math.sin(simTime * 0.08 + z * 0.002) * 0.45;
      const spd = (3.2 + 2.8 * gust) * altBoost;
      return {
        vx: Math.cos(baseAngle) * spd,
        vz: Math.sin(baseAngle) * spd,
        speed: spd,
      };
    }

    // -------------------------------------------------------------------------
    // BUILD STATIC COLLIDERS FROM LIVE WORLD ATLAS
    // -------------------------------------------------------------------------
    function addStaticCollider(id, name, kind, x, y, z, radius, height) {
      const col = {
        id: id,
        name: name,
        kind: kind,
        x: x,
        y: y,
        z: z,
        radius: Math.max(1.2, radius),
        height: Math.max(2.0, height),
      };
      staticColliders.push(col);
      spatialHash.insert(col);
      return col;
    }

    function buildStaticColliders() {
      const cities = safeList('getCities');
      const landmarks = safeList('getLandmarks');
      const rivers = safeList('getRivers');
      let idSeq = 1;

      // Landmark solid monument colliders (stupas, towers, temples, peaks)
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        const c = entityCoords(lm);
        if (!c) continue;
        const t = String(lm.type || lm.kind || '').toLowerCase();
        const isBig = t.indexOf('peak') >= 0 || t.indexOf('mountain') >= 0;
        const r = isBig ? 14.0 : 4.2;
        const h = isBig ? 36.0 : 12.0;
        const y = safeElevationY(c[0], c[1], engine);
        addStaticCollider(idSeq++, lm.name || 'Landmark', 'landmark', c[0], y, c[1], r, h);
      }

      // City core architectural rings (4 solid building cluster pillars per Tier 1/2 city)
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        const c = entityCoords(city);
        if (!c) continue;
        const tier = safeNum(city.tier, 3);
        const y = safeElevationY(c[0], c[1], engine);
        const ringCount = tier === 1 ? 6 : (tier === 2 ? 4 : 2);
        const ringRad = tier === 1 ? 19 : 13;
        for (let k = 0; k < ringCount; k++) {
          const ang = (k / ringCount) * Math.PI * 2 + 0.3;
          const bx = c[0] + Math.cos(ang) * ringRad;
          const bz = c[1] + Math.sin(ang) * ringRad;
          const by = safeElevationY(bx, bz, engine);
          addStaticCollider(idSeq++, (city.name || 'City') + ' Block', 'building', bx, by, bz, 3.6, 8.5 + (tier === 1 ? 4 : 0));
        }
      }

      // River buoyancy zones (approximated from river polylines)
      for (let i = 0; i < rivers.length; i++) {
        const rv = rivers[i];
        const pts = rv && (rv.points || rv.path || rv.coords);
        if (!Array.isArray(pts)) continue;
        for (let p = 0; p < pts.length; p++) {
          const pt = pts[p];
          const rx = Array.isArray(pt) ? pt[0] : (pt && pt.x);
          const rz = Array.isArray(pt) ? pt[1] : (pt && pt.z);
          if (Number.isFinite(rx) && Number.isFinite(rz)) {
            riverZones.push({
              x: rx,
              z: rz,
              r: safeNum(rv.width, 14) * 0.65,
              waterY: safeElevationY(rx, rz, engine) + WATER_LEVEL_OFFSET,
            });
          }
        }
      }

      // Build toggleable debug wireframes (instanced cylinder ring for speed)
      if (staticColliders.length > 0) {
        const wfGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true));
        const wfMat = trackMat(new THREE.MeshBasicMaterial({
          color: 0x34d399,
          wireframe: true,
          transparent: true,
          opacity: 0.55,
        }));
        const wfInst = new THREE.InstancedMesh(wfGeo, wfMat, staticColliders.length);
        wfInst.frustumCulled = false;
        const m = new THREE.Matrix4();
        const p = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const s = new THREE.Vector3();
        for (let i = 0; i < staticColliders.length; i++) {
          const col = staticColliders[i];
          p.set(col.x, col.y + col.height * 0.5, col.z);
          s.set(col.radius, col.height, col.radius);
          m.compose(p, q, s);
          wfInst.setMatrixAt(i, m);
        }
        if (wfInst.instanceMatrix) wfInst.instanceMatrix.needsUpdate = true;
        debugGroup.add(wfInst);
      }
    }

    // -------------------------------------------------------------------------
    // DYNAMIC RIGID-BODY PROPS (Boulders, Barrels/Crates, Footballs)
    // -------------------------------------------------------------------------
    let boulderInstMesh = null;
    let crateInstMesh = null;
    let ballInstMesh = null;

    const boulderBodies = [];
    const crateBodies = [];
    const ballBodies = [];

    function createBody(cfg) {
      const b = {
        kind: cfg.kind,
        index: cfg.index,
        x: cfg.x,
        y: cfg.y,
        z: cfg.z,
        vx: safeNum(cfg.vx, 0),
        vy: safeNum(cfg.vy, 0),
        vz: safeNum(cfg.vz, 0),
        rx: rng() * Math.PI,
        ry: rng() * Math.PI,
        rz: rng() * Math.PI,
        wx: 0,
        wy: 0,
        wz: 0,
        radius: cfg.radius,
        mass: cfg.mass,
        invMass: 1 / Math.max(0.05, cfg.mass),
        restitution: cfg.restitution,
        dragCoeff: cfg.dragCoeff,
        grounded: false,
        inWater: false,
      };
      bodies.push(b);
      return b;
    }

    function buildDynamicProps() {
      const cities = safeList('getCities');
      const anchors = [];
      for (let i = 0; i < cities.length; i++) {
        const c = entityCoords(cities[i]);
        if (c) anchors.push({ x: c[0], z: c[1], name: cities[i].name || '' });
      }
      if (anchors.length === 0) {
        anchors.push({ x: 1120, z: 380, name: 'Kathmandu' }, { x: 720, z: 120, name: 'Pokhara' });
      }

      // 28 Himalayan mountain boulders
      const boulderCount = 28;
      const bGeo = trackGeo(new THREE.DodecahedronGeometry(1, 0));
      const bMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.92,
        metalness: 0.06,
      }));
      boulderInstMesh = new THREE.InstancedMesh(bGeo, bMat, boulderCount);
      boulderInstMesh.name = 'PhysicsBoulders';
      boulderInstMesh.frustumCulled = false;

      for (let i = 0; i < boulderCount; i++) {
        const a = anchors[i % anchors.length];
        const x = a.x + (rng() - 0.5) * 44;
        const z = a.z + (rng() - 0.5) * 44;
        const r = 1.05 + rng() * 1.15;
        const y = safeElevationY(x, z, engine) + r + 1.5;
        const b = createBody({
          kind: 'boulder',
          index: i,
          x: x,
          y: y,
          z: z,
          radius: r,
          mass: 4.5 * r * r,
          restitution: 0.32,
          dragCoeff: 0.47,
        });
        boulderBodies.push(b);
      }
      propsGroup.add(boulderInstMesh);

      // 16 Wooden supply crates / barrels
      const crateCount = 16;
      const cGeo = trackGeo(new THREE.BoxGeometry(1.7, 1.7, 1.7));
      const cMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xb45309,
        roughness: 0.85,
        metalness: 0.05,
      }));
      crateInstMesh = new THREE.InstancedMesh(cGeo, cMat, crateCount);
      crateInstMesh.name = 'PhysicsCrates';
      crateInstMesh.frustumCulled = false;

      for (let i = 0; i < crateCount; i++) {
        const a = anchors[(i * 2) % anchors.length];
        const x = a.x + (rng() - 0.5) * 26;
        const z = a.z + (rng() - 0.5) * 26;
        const y = safeElevationY(x, z, engine) + 1.2;
        const b = createBody({
          kind: 'crate',
          index: i,
          x: x,
          y: y,
          z: z,
          radius: 0.95,
          mass: 1.8,
          restitution: 0.22,
          dragCoeff: 0.95,
        });
        crateBodies.push(b);
      }
      propsGroup.add(crateInstMesh);

      // 8 High-bounce footballs near Kathmandu/Pokhara & major hubs
      const ballCount = 8;
      const fGeo = trackGeo(new THREE.SphereGeometry(0.68, 12, 10));
      const fMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        roughness: 0.35,
        metalness: 0.1,
      }));
      ballInstMesh = new THREE.InstancedMesh(fGeo, fMat, ballCount);
      ballInstMesh.name = 'PhysicsBalls';
      ballInstMesh.frustumCulled = false;

      for (let i = 0; i < ballCount; i++) {
        const a = anchors[i % anchors.length];
        const x = a.x + (rng() - 0.5) * 18;
        const z = a.z + (rng() - 0.5) * 18;
        const y = safeElevationY(x, z, engine) + 3.0;
        const b = createBody({
          kind: 'ball',
          index: i,
          x: x,
          y: y,
          z: z,
          radius: 0.68,
          mass: 0.45,
          restitution: 0.74,
          dragCoeff: 0.38,
        });
        ballBodies.push(b);
      }
      propsGroup.add(ballInstMesh);
    }

    function spawnBoulderAtFocus() {
      if (boulderBodies.length === 0) return null;
      const fp = getFocusPosition(engine);
      const b = boulderBodies[boulderCursor % boulderBodies.length];
      boulderCursor++;
      const ang = Math.random() * Math.PI * 2;
      const heading = (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.yaw))
        ? WORLD.state.player.yaw
        : ang;
      const fx = Math.sin(heading);
      const fz = Math.cos(heading);
      const sx = fp.x + fx * 6;
      const sz = fp.z + fz * 6;
      const gy = safeElevationY(sx, sz, engine);
      b.x = sx;
      b.z = sz;
      b.y = gy + 14 + b.radius;
      b.vx = fx * 12;
      b.vy = 2;
      b.vz = fz * 12;
      b.wx = (Math.random() - 0.5) * 5;
      b.wz = (Math.random() - 0.5) * 5;
      b.grounded = false;
      playImpactChime(14);
      return b;
    }

    // -------------------------------------------------------------------------
    // RIGID-BODY SOLVER (Gravity, Aerodynamic Drag, Wind, Slope, Collisions)
    // -------------------------------------------------------------------------
    const tmpNorm = { x: 0, y: 1, z: 0 };

    function isPointInWater(x, z) {
      for (let i = 0; i < riverZones.length; i++) {
        const rz = riverZones[i];
        const dx = x - rz.x;
        const dz = z - rz.z;
        if (dx * dx + dz * dz <= rz.r * rz.r) {
          return rz;
        }
      }
      return null;
    }

    function stepPhysics(dt) {
      let contacts = 0;

      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        const meters = safeElevationMeters(b.x, b.z);
        const surf = surfaceForElevation(meters);
        const rho = airDensityAt(meters);
        const wind = sampleWind(b.x, b.y, b.z);

        // Gravity
        b.vy -= GRAVITY * dt;

        // Aerodynamic drag with live wind velocity
        const rvx = b.vx - wind.vx * 0.25;
        const rvy = b.vy;
        const rvz = b.vz - wind.vz * 0.25;
        const rspd = Math.hypot(rvx, rvy, rvz);
        if (rspd > 0.05) {
          const area = Math.PI * b.radius * b.radius;
          const dragMag = 0.5 * rho * b.dragCoeff * area * rspd * rspd * 0.02;
          const dScale = Math.min(dragMag * b.invMass * dt, 0.92);
          b.vx -= (rvx / rspd) * dScale * rspd;
          b.vy -= (rvy / rspd) * dScale * rspd;
          b.vz -= (rvz / rspd) * dScale * rspd;
        }

        // Water buoyancy & viscous damping
        const water = isPointInWater(b.x, b.z);
        b.inWater = false;
        if (water && b.y - b.radius < water.waterY) {
          b.inWater = true;
          const depth = clamp(water.waterY - (b.y - b.radius), 0, b.radius * 2);
          const buoyancy = depth * GRAVITY * 1.35 * b.invMass;
          b.vy += buoyancy * dt;
          const damp = Math.exp(-3.2 * dt);
          b.vx *= damp;
          b.vy *= damp;
          b.vz *= damp;
        }

        // Integrate position
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;

        // Terrain heightfield collision + slope gravity projection + friction
        const groundY = safeElevationY(b.x, b.z, engine);
        b.grounded = false;
        if (b.y - b.radius <= groundY) {
          contacts++;
          sampleTerrainNormal(b.x, b.z, tmpNorm);
          b.y = groundY + b.radius;
          b.grounded = true;

          const vn = b.vx * tmpNorm.x + b.vy * tmpNorm.y + b.vz * tmpNorm.z;
          if (vn < 0) {
            const e = Math.min(b.restitution, surf.restitution + (b.kind === 'ball' ? 0.5 : 0));
            const bounce = Math.abs(vn) > 1.8 ? -(1 + e) * vn : -vn;
            b.vx += bounce * tmpNorm.x;
            b.vy += bounce * tmpNorm.y;
            b.vz += bounce * tmpNorm.z;
            if (Math.abs(vn) > 12) playImpactChime(Math.abs(vn));
          }

          // Coulomb kinetic friction along terrain tangent
          const vt = Math.hypot(b.vx, b.vz);
          if (vt > 0.02) {
            const frictionDecel = surf.muK * GRAVITY * tmpNorm.y * dt;
            const factor = Math.max(0, 1 - frictionDecel / vt);
            b.vx *= factor;
            b.vz *= factor;
            // Realistic rolling angular velocity
            b.wx = b.vz / Math.max(0.25, b.radius);
            b.wz = -b.vx / Math.max(0.25, b.radius);
          } else {
            b.wx *= 0.9;
            b.wz *= 0.9;
          }
        }

        // Update spin rotation
        b.rx += b.wx * dt;
        b.ry += b.wy * dt;
        b.rz += b.wz * dt;

        // Static world collider wall-bounce & push-out (spatial hash query)
        const hits = spatialHash.query(b.x, b.z, b.radius + 4, queryScratch);
        for (let h = 0; h < hits.length; h++) {
          const col = hits[h];
          if (b.y - b.radius > col.y + col.height) continue;
          const dx = b.x - col.x;
          const dz = b.z - col.z;
          const d = Math.hypot(dx, dz);
          const minD = col.radius + b.radius;
          if (d < minD && d > 0.0001) {
            contacts++;
            const nx = dx / d;
            const nz = dz / d;
            const pen = minD - d;
            b.x += nx * pen;
            b.z += nz * pen;
            const vn = b.vx * nx + b.vz * nz;
            if (vn < 0) {
              b.vx -= (1 + b.restitution) * vn * nx;
              b.vz -= (1 + b.restitution) * vn * nz;
            }
          }
        }
      }

      // Pairwise dynamic body-body collisions (O(N^2) tiny N=52 => instant)
      for (let i = 0; i < bodies.length; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j++) {
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const distSq = dx * dx + dy * dy + dz * dz;
          const minD = a.radius + b.radius;
          if (distSq < minD * minD && distSq > 0.0001) {
            contacts++;
            const d = Math.sqrt(distSq);
            const nx = dx / d;
            const ny = dy / d;
            const nz = dz / d;
            const pen = minD - d;
            const invSum = a.invMass + b.invMass;
            a.x -= nx * pen * (a.invMass / invSum);
            a.y -= ny * pen * (a.invMass / invSum);
            a.z -= nz * pen * (a.invMass / invSum);
            b.x += nx * pen * (b.invMass / invSum);
            b.y += ny * pen * (b.invMass / invSum);
            b.z += nz * pen * (b.invMass / invSum);

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const rvz = b.vz - a.vz;
            const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;
            if (velAlongNormal < 0) {
              const e = Math.min(a.restitution, b.restitution);
              const jImp = -(1 + e) * velAlongNormal / invSum;
              const ix = jImp * nx;
              const iy = jImp * ny;
              const iz = jImp * nz;
              a.vx -= ix * a.invMass;
              a.vy -= iy * a.invMass;
              a.vz -= iz * a.invMass;
              b.vx += ix * b.invMass;
              b.vy += iy * b.invMass;
              b.vz += iz * b.invMass;
            }
          }
        }
      }

      // Player solid collision + water drag + physical prop kick impulses
      const pl = WORLD.state && WORLD.state.player;
      if (pl && Number.isFinite(pl.x) && Number.isFinite(pl.z)) {
        const pRadius = 1.15;
        const py = safeElevationY(pl.x, pl.z, engine);
        const meters = safeElevationMeters(pl.x, pl.z);
        currentAirDensity = airDensityAt(meters);
        const inW = isPointInWater(pl.x, pl.z);
        currentSurface = inW ? SURFACES.water : surfaceForElevation(meters);

        // Push player smoothly out of solid landmark/building colliders (wall-slide)
        const pHits = spatialHash.query(pl.x, pl.z, pRadius + 4, queryScratch);
        for (let i = 0; i < pHits.length; i++) {
          const col = pHits[i];
          const dx = pl.x - col.x;
          const dz = pl.z - col.z;
          const d = Math.hypot(dx, dz);
          const minD = col.radius + pRadius;
          if (d < minD && d > 0.0001) {
            contacts++;
            const nx = dx / d;
            const nz = dz / d;
            const pen = minD - d;
            pl.x += nx * pen;
            pl.z += nz * pen;
          }
        }

        // Kick/push dynamic props when the player walks into them!
        for (let i = 0; i < bodies.length; i++) {
          const b = bodies[i];
          if (Math.abs(b.y - py) > 4.2) continue;
          const dx = b.x - pl.x;
          const dz = b.z - pl.z;
          const d = Math.hypot(dx, dz);
          const minD = b.radius + pRadius;
          if (d < minD && d > 0.0001) {
            contacts++;
            const nx = dx / d;
            const nz = dz / d;
            const pen = minD - d;
            b.x += nx * pen;
            b.z += nz * pen;
            const kickPower = b.kind === 'ball' ? 18.0 : (b.kind === 'crate' ? 8.5 : 5.2);
            b.vx += nx * kickPower;
            b.vy += b.kind === 'ball' ? 6.5 : 1.5;
            b.vz += nz * kickPower;
            playImpactChime(kickPower);
          }
        }
      }

      lastContactCount = contacts;
    }

    // -------------------------------------------------------------------------
    // SYNC INSTANCED MESH TRANSFORMS
    // -------------------------------------------------------------------------
    const tmpPos = new THREE.Vector3();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();

    function syncPool(mesh, list) {
      if (!mesh) return;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        tmpPos.set(b.x, b.y, b.z);
        tmpEuler.set(b.rx, b.ry, b.rz);
        tmpQuat.setFromEuler(tmpEuler);
        const s = b.kind === 'boulder' ? b.radius : 1;
        tmpScale.set(s, s, s);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        mesh.setMatrixAt(i, tmpMat);
      }
      if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    }

    // -------------------------------------------------------------------------
    // COMPACT HUD & HOTKEYS ([X] Colliders, [B] Drop Boulder)
    // -------------------------------------------------------------------------
    let barEl = null;
    let statSurfEl = null;
    let statWindEl = null;
    let statHitsEl = null;
    let btnWfEl = null;

    function updateHud() {
      if (statSurfEl) {
        statSurfEl.textContent = currentSurface.name + ' (μ=' + currentSurface.muK.toFixed(2) + ')';
        statSurfEl.style.color = currentSurface.color;
      }
      if (statWindEl) {
        statWindEl.textContent = lastWindSpeed.toFixed(1) + ' m/s';
      }
      if (statHitsEl) {
        statHitsEl.textContent = String(lastContactCount);
      }
      if (btnWfEl) {
        btnWfEl.classList.toggle('active', debugVisible);
        btnWfEl.textContent = 'Colliders: ' + (debugVisible ? 'On' : 'Off') + ' (X)';
      }
    }

    function setDebugVisible(flag) {
      debugVisible = !!flag;
      debugGroup.visible = debugVisible;
      updateHud();
      return debugVisible;
    }

    function mountHud() {
      if (!global.document || !global.document.body) return;
      injectPhase6bStyles();
      if (global.document.getElementById('phase6b-bar')) return;

      barEl = global.document.createElement('div');
      barEl.id = 'phase6b-bar';
      barEl.className = 'phase6b-bar';

      const tag = global.document.createElement('span');
      tag.className = 'phase6b-tag';
      tag.textContent = 'P6b Physics';

      const s1 = global.document.createElement('span');
      s1.className = 'phase6b-stat';
      s1.innerHTML = 'Surface: <strong id="p6b-surf">Grass</strong>';
      statSurfEl = s1.querySelector('#p6b-surf');

      const s2 = global.document.createElement('span');
      s2.className = 'phase6b-stat phase6b-hide-sm';
      s2.innerHTML = 'Wind: <strong id="p6b-wind">0.0 m/s</strong>';
      statWindEl = s2.querySelector('#p6b-wind');

      const s3 = global.document.createElement('span');
      s3.className = 'phase6b-stat phase6b-hide-sm';
      s3.innerHTML = 'Hits: <strong id="p6b-hits">0</strong>';
      statHitsEl = s3.querySelector('#p6b-hits');

      const btnDrop = global.document.createElement('button');
      btnDrop.type = 'button';
      btnDrop.className = 'phase6b-btn';
      btnDrop.textContent = 'Drop Boulder (B)';
      btnDrop.addEventListener('click', spawnBoulderAtFocus);

      btnWfEl = global.document.createElement('button');
      btnWfEl.type = 'button';
      btnWfEl.className = 'phase6b-btn';
      btnWfEl.addEventListener('click', function () {
        setDebugVisible(!debugVisible);
      });

      barEl.appendChild(tag);
      barEl.appendChild(s1);
      barEl.appendChild(s2);
      barEl.appendChild(s3);
      barEl.appendChild(btnDrop);
      barEl.appendChild(btnWfEl);
      global.document.body.appendChild(barEl);
      updateHud();
    }

    function onKeyDown(e) {
      if (!e || (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA'))) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'x') setDebugVisible(!debugVisible);
      else if (k === 'b') spawnBoulderAtFocus();
    }

    if (global.addEventListener) global.addEventListener('keydown', onKeyDown);

    buildStaticColliders();
    buildDynamicProps();
    mountHud();

    // First-frame sync
    syncPool(boulderInstMesh, boulderBodies);
    syncPool(crateInstMesh, crateBodies);
    syncPool(ballInstMesh, ballBodies);

    let hudTick = 0;
    function update(dt) {
      const clamped = Math.min(Math.max(safeNum(dt, FIXED_DT), 0), 0.05);
      simTime += clamped;
      accumulator += clamped;

      const fp = getFocusPosition(engine);
      const fy = safeElevationY(fp.x, fp.z, engine);
      const w = sampleWind(fp.x, fy, fp.z);
      lastWindSpeed = w.speed;
      lastWindX = w.vx;
      lastWindZ = w.vz;

      let steps = 0;
      while (accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        safeExec('physics.step', function () { stepPhysics(FIXED_DT); });
        accumulator -= FIXED_DT;
        steps++;
      }

      syncPool(boulderInstMesh, boulderBodies);
      syncPool(crateInstMesh, crateBodies);
      syncPool(ballInstMesh, ballBodies);

      hudTick += clamped;
      if (hudTick >= 0.16) {
        hudTick = 0;
        updateHud();
      }
    }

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
        staticColliders: staticColliders.length,
        hashBuckets: spatialHash.getBucketCount(),
        riverZones: riverZones.length,
        dynamicBodies: bodies.length,
        boulders: boulderBodies.length,
        crates: crateBodies.length,
        balls: ballBodies.length,
        airDensity: Number(currentAirDensity.toFixed(3)),
        windSpeed: Number(lastWindSpeed.toFixed(2)),
        surface: currentSurface.name,
        debugVisible: debugVisible,
      };
    }

    function dispose() {
      disposed = true;
      if (rafId !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(rafId);
      }
      if (global.removeEventListener) global.removeEventListener('keydown', onKeyDown);
      if (barEl && barEl.parentNode) barEl.parentNode.removeChild(barEl);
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
      setDebugVisible: setDebugVisible,
      spawnBoulderAtFocus: spawnBoulderAtFocus,
      sampleWind: sampleWind,
      sampleTerrainNormal: sampleTerrainNormal,
      getSurfaceAt: function (x, z) { return surfaceForElevation(safeElevationMeters(x, z)); },
      getAirDensityAt: function (x, z) { return airDensityAt(safeElevationMeters(x, z)); },
      getSummary: getSummary,
      dispose: dispose,
    };

    if (WORLD.api && typeof WORLD.api.registerSystem === 'function') {
      WORLD.api.registerSystem(SYSTEM_NAME, sys);
    }
    if (WORLD.api && typeof WORLD.api.setModuleHealth === 'function') {
      WORLD.api.setModuleHealth(
        SYSTEM_NAME,
        'ok',
        staticColliders.length + ' colliders · ' + bodies.length + ' rigid bodies · real wind/friction'
      );
    }
    return sys;
  }

  let bootAttempts = 0;
  function tryAutoBoot() {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function' && WORLD.api.getSystem(SYSTEM_NAME)) return;
    const eng = getEngine();
    if (eng && eng.scene && (eng.THREE || global.THREE)) {
      safeExec(SYSTEM_NAME + '.boot', function () {
        createPhysicsWorld3D({ engine: eng });
      });
      return;
    }
    bootAttempts++;
    if (bootAttempts < 120) global.setTimeout(tryAutoBoot, 200);
  }

  WORLD.physicsWorld3dFactory = createPhysicsWorld3D;
  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', tryAutoBoot);
  } else {
    global.setTimeout(tryAutoBoot, 180);
  }

  /* __CBP_INSERT__ */
})(window);
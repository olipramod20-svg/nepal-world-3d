/**
 * Nepal World 3D — Enterable Teahouses, Roadside Dhabas & Heritage Shrines
 * (js/world/interiorsAndTeaShops3d.js)
 * Phase 5 Part B / 200+
 *
 * Adds warm, culturally authentic, interactable stopover structures across Nepal:
 *   1. Himalayan Teahouse (Bhatti / Chiya Pasal / Lodge)
 *      - Placed near Himalayan cities and high-altitude villages
 *      - Dry-stone & timber walls, gable tin/slate roof, front deck, railing
 *      - Glowing stone hearth (chulo), brass kettle with animated steam puffs
 *      - Low tables, wool-topped benches, firewood stack, lodge signboard
 *   2. Roadside Chiya Pasal & Dhaba
 *      - Placed along highway corridors and near Mid-Hills/Terai towns
 *      - Open-sided timber/bamboo frame, corrugated awning overhang
 *      - Brick tea stove counter, tiffin/cup shelf, gagri water pot
 *      - Bench seating, hanging lantern/bulb string
 *   3. Heritage Shrine Pavilion (Pati / Sattal / Mandap)
 *      - Placed beside temples, stupas, and sacred heritage landmarks
 *      - Stone plinth steps, carved Newari timber pillars, tiered pagoda roof
 *      - Inner sacred alcove, brass diyo oil lamp cluster, hanging bell (ghanta)
 *
 * Performance Architecture (60 FPS on Lenovo i5 iGPU + Android):
 *   - Batched THREE.InstancedMesh per shared geometry/material (~24-28 draw calls)
 *   - Fixed pool of 4 reusable THREE.PointLights attached dynamically to nearest sites
 *   - Distance-culled hearth flicker, steam puffs, lantern sway & bell shimmer
 *   - Zero external assets ($0 procedural geometry & canvas-less flat PBR materials)
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'world/interiorsAndTeaShops3d';

  const INTERACT_RANGE = 11.5;
  const LIGHT_RANGE = 105;
  const ANIM_RANGE = 175;
  const MIN_SITE_SPACING = 28;
  const MIN_ROAD_CLEARANCE = 7.5;

  const QUALITY_PRESETS = {
    low: { maxTeahouses: 16, maxDhabas: 24, maxShrines: 16, activeLights: 2, steamPerSite: 1 },
    medium: { maxTeahouses: 28, maxDhabas: 44, maxShrines: 28, activeLights: 3, steamPerSite: 2 },
    high: { maxTeahouses: 42, maxDhabas: 64, maxShrines: 40, activeLights: 4, steamPerSite: 3 },
  };

  // Deterministic PRNG (Mulberry32) so every Nepal stopover spawns identically each run
  function createRng(seed) {
    let a = seed >>> 0;
    return function next() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function distSq2D(ax, az, bx, bz) {
    const dx = ax - bx;
    const dz = az - bz;
    return dx * dx + dz * dz;
  }

  function safeElevation(x, z) {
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
    const eng = WORLD.api && typeof WORLD.api.getSystem === 'function' ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (eng && typeof eng.getScaleY === 'function') return eng.getScaleY(meters);
    return (meters - 60) * 0.048;
  }

  function safeCities() {
    if (WORLD.api && typeof WORLD.api.getCities === 'function') {
      const list = WORLD.api.getCities();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function safeLandmarks() {
    if (WORLD.api && typeof WORLD.api.getLandmarks === 'function') {
      const list = WORLD.api.getLandmarks();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function safeRoads() {
    if (WORLD.api && typeof WORLD.api.getRoads === 'function') {
      const list = WORLD.api.getRoads();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function safeRivers() {
    if (WORLD.api && typeof WORLD.api.getRivers === 'function') {
      const list = WORLD.api.getRivers();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function safeVillages() {
    const mod = WORLD.api && WORLD.api.getSystem
      ? WORLD.api.getSystem('world/villages3d')
      : null;
    if (mod && typeof mod.getVillages === 'function') {
      const list = mod.getVillages();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function emitHook(name, payload) {
    if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
      try {
        WORLD.hooks.emit(name, payload);
      } catch (err) {
        // Keep world systems resilient if a listener throws
      }
    }
  }

  function onHook(name, handler) {
    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on(name, handler);
      return function unsub() {
        if (typeof WORLD.hooks.off === 'function') {
          WORLD.hooks.off(name, handler);
        }
      };
    }
    return function noop() {};
  }

  function getRegion(entity, y) {
    const raw = String((entity && (entity.region || entity.belt || entity.zone)) || '').toLowerCase();
    if (raw.indexOf('himal') >= 0 || raw.indexOf('mountain') >= 0) return 'himalaya';
    if (raw.indexOf('terai') >= 0 || raw.indexOf('plain') >= 0) return 'terai';
    if (raw.indexOf('hill') >= 0 || raw.indexOf('mid') >= 0) return 'mid-hills';
    if (y > 260) return 'himalaya';
    if (y < 42) return 'terai';
    return 'mid-hills';
  }

  function isSacredLandmark(lm) {
    const txt = [
      lm && lm.type,
      lm && lm.category,
      lm && lm.name,
      lm && lm.id,
    ].join(' ').toLowerCase();
    return (
      txt.indexOf('temple') >= 0 ||
      txt.indexOf('stupa') >= 0 ||
      txt.indexOf('mandir') >= 0 ||
      txt.indexOf('monastery') >= 0 ||
      txt.indexOf('gompa') >= 0 ||
      txt.indexOf('durbar') >= 0 ||
      txt.indexOf('shrine') >= 0 ||
      txt.indexOf('swayambhu') >= 0 ||
      txt.indexOf('boudha') >= 0 ||
      txt.indexOf('pashupati') >= 0 ||
      txt.indexOf('muktinath') >= 0 ||
      txt.indexOf('lumbini') >= 0 ||
      txt.indexOf('manakamana') >= 0 ||
      txt.indexOf('janaki') >= 0 ||
      txt.indexOf('changunarayan') >= 0
    );
  }

  function nearRiver(x, z, rivers, margin) {
    const m = margin || 16;
    const m2 = m * m;
    for (let i = 0; i < rivers.length; i++) {
      const r = rivers[i];
      const pts = r && (r.points || r.path || r.coords);
      if (!Array.isArray(pts) || pts.length < 2) continue;
      for (let j = 0; j < pts.length; j += 2) {
        const p = pts[j];
        const px = Array.isArray(p) ? p[0] : (p && p.x);
        const pz = Array.isArray(p) ? p[1] : (p && p.z);
        if (Number.isFinite(px) && Number.isFinite(pz) && distSq2D(x, z, px, pz) < m2) {
          return true;
        }
      }
    }
    return false;
  }

  function extractRoadPoints(road) {
    const raw = road && (road.points || road.path || road.coords || road.nodes);
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      const px = Array.isArray(p) ? p[0] : (p && p.x);
      const pz = Array.isArray(p) ? p[1] : (p && p.z);
      if (Number.isFinite(px) && Number.isFinite(pz)) out.push([px, pz]);
    }
    return out;
  }

  function buildSiteLabel(kind, name, idx) {
    const clean = name ? String(name).trim() : '';
    if (kind === 'teahouse') {
      return clean ? clean + ' Bhatti & Lodge' : 'Himalayan Teahouse #' + (idx + 1);
    }
    if (kind === 'dhaba') {
      return clean ? clean + ' Chiya Pasal' : 'Roadside Dhaba #' + (idx + 1);
    }
    return clean ? clean + ' Pati Shrine' : 'Heritage Shrine #' + (idx + 1);
  }

  function buildSitePrompt(kind, label) {
    if (kind === 'teahouse') return '[E] Rest & warm up at ' + label;
    if (kind === 'dhaba') return '[E] Sip masala chiya at ' + label;
    return '[E] Ring bell & rest at ' + label;
  }

  // Reusable local transform builder (avoids per-instance GC allocations)
  function createMatrixHelper(THREE) {
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const local = new THREE.Vector3();
    const mat = new THREE.Matrix4();

    return {
      composeLocal: function (ox, oy, oz, yaw, lx, ly, lz, sx, sy, sz, rx, ry, rz) {
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        local.set(lx * c + lz * s, ly, -lx * s + lz * c);
        pos.set(ox + local.x, oy + local.y, oz + local.z);
        euler.set(rx || 0, yaw + (ry || 0), rz || 0, 'YXZ');
        quat.setFromEuler(euler);
        scale.set(sx, sy, sz);
        mat.compose(pos, quat, scale);
        return mat;
      },
      worldToSite: function (ox, oy, oz, yaw, lx, ly, lz, outVec) {
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        outVec.set(ox + lx * c + lz * s, oy + ly, oz - lx * s + lz * c);
        return outVec;
      },
    };
  }

  // Dynamic instanced buffer builder: collects matrices & colors before creating meshes
  function createBucket() {
    return {
      matrices: [],
      colors: [],
      push: function (matrix, colorHex) {
        this.matrices.push(matrix.clone());
        this.colors.push(colorHex !== undefined ? colorHex : null);
      },
    };
  }

  function finalizeInstancedMesh(THREE, geometry, material, bucket, opts) {
    const count = bucket.matrices.length;
    if (count === 0) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    let hasColors = false;
    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, bucket.matrices[i]);
      if (bucket.colors[i] !== null && typeof mesh.setColorAt === 'function') {
        tmpColor.setHex(bucket.colors[i]);
        mesh.setColorAt(i, tmpColor);
        hasColors = true;
      }
    }
    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    if (hasColors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = !!(opts && opts.castShadow);
    mesh.receiveShadow = !!(opts && opts.receiveShadow);
    mesh.frustumCulled = false;
    return mesh;
  }

  function createInteriorsAndTeaShops3D(options) {
    const opts = options || {};
    const engine = opts.engine || (WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null);
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    const scene = opts.scene || (engine && engine.scene);

    if (!THREE || !scene) {
      throw new Error('interiorsAndTeaShops3d requires THREE and scene');
    }

    const root = new THREE.Group();
    root.name = 'NepalInteriorsAndTeaShops3D';
    scene.add(root);

    let quality = normalizeQuality(opts.quality || (WORLD.state && WORLD.state.quality) || 'medium');
    let visible = true;
    let timeOfDay = (WORLD.state && Number.isFinite(WORLD.state.timeOfDay)) ? WORLD.state.timeOfDay : 10.5;
    let weather = (WORLD.state && WORLD.state.weather) || 'clear';
    let clock = 0;
    let activeInteriorId = null;

    const visitedIds = new Set();
    let totalTeaCount = 0;
    let totalRestCount = 0;
    let totalBlessings = 0;

    // Runtime arrays populated in rebuild()
    let sites = [];
    let builtMeshes = [];
    let builtGeometries = [];
    let builtMaterials = [];
    let hearthGlowItems = [];
    let lanternItems = [];
    let steamParticles = [];
    let flagItems = [];
    let bellItems = [];
    let pointLights = [];
    let pointLightStates = [];
    let steamInstMesh = null;
    let hearthEmberInstMesh = null;
    let lanternGlowInstMesh = null;
    let flagInstMesh = null;
    let bellInstMesh = null;
    let dynamicAnimMeshes = [];

    const matHelper = createMatrixHelper(THREE);
    const tmpVec = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

    // Shared materials (kept modest for fast shader compile & instancing)
    function trackMat(m) {
      builtMaterials.push(m);
      return m;
    }

    function trackGeo(g) {
      builtGeometries.push(g);
      return g;
    }

    function normalizeQuality(q) {
      const s = String(q || '').toLowerCase();
      if (s === 'low' || s === 'high') return s;
      return 'medium';
    }

    function computeWarmthFactor() {
      let nightBoost = 0;
      if (timeOfDay < 5.5 || timeOfDay > 19.5) {
        nightBoost = 1.0;
      } else if (timeOfDay < 7.2) {
        nightBoost = 1.0 - (timeOfDay - 5.5) / 1.7;
      } else if (timeOfDay > 17.0) {
        nightBoost = (timeOfDay - 17.0) / 2.5;
      }
      const w = String(weather || '').toLowerCase();
      const weatherBoost = (w.indexOf('rain') >= 0 || w.indexOf('snow') >= 0 || w.indexOf('fog') >= 0 || w.indexOf('mist') >= 0)
        ? 0.35
        : (w.indexOf('cloud') >= 0 ? 0.12 : 0);
      return clamp(0.32 + nightBoost * 0.85 + weatherBoost, 0.25, 1.35);
    }

    function getSiteColorTint(kind, region, rng) {
      if (kind === 'teahouse') {
        const walls = region === 'himalaya' ? [0x8f8a82, 0x9b9286, 0x7f7c78] : [0xa6937c, 0xb09c82, 0x968572];
        const roofs = [0x355c7d, 0x7a2e2e, 0x3b6e52, 0x4b5563];
        return {
          wall: walls[Math.floor(rng() * walls.length)],
          roof: roofs[Math.floor(rng() * roofs.length)],
          trim: 0x5c3422,
          sign: roofs[Math.floor(rng() * roofs.length)],
        };
      }
      if (kind === 'dhaba') {
        const awnings = [0x2563eb, 0xd97706, 0xb91c1c, 0x0f766e, 0x7c3aed];
        const walls = [0xd6c3a5, 0xcab596, 0xdfd3be];
        return {
          wall: walls[Math.floor(rng() * walls.length)],
          roof: awnings[Math.floor(rng() * awnings.length)],
          trim: 0x6b4226,
          sign: awnings[Math.floor(rng() * awnings.length)],
        };
      }
      return {
        wall: 0xb91c1c,
        roof: 0x3f2e21,
        trim: 0xd4a017,
        sign: 0x991b1b,
      };
    }

    // Spatial placement generator combining cities, villages, roads, and sacred landmarks
    function planSites(preset) {
      const rng = createRng(5022026);
      const cities = safeCities();
      const villages = safeVillages();
      const landmarks = safeLandmarks();
      const roads = safeRoads();
      const rivers = safeRivers();

      const planned = [];
      const minSp2 = MIN_SITE_SPACING * MIN_SITE_SPACING;

      function canPlace(x, z, spacingOverride) {
        if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
        if (Math.abs(x) > 7900 || Math.abs(z) > 3900) return false;
        if (nearRiver(x, z, rivers, 15)) return false;
        const lim2 = spacingOverride ? spacingOverride * spacingOverride : minSp2;
        for (let i = 0; i < planned.length; i++) {
          if (distSq2D(x, z, planned[i].x, planned[i].z) < lim2) return false;
        }
        return true;
      }

      function addSite(kind, x, z, yaw, name, regionHint, sourceId) {
        const y = safeElevation(x, z);
        const region = regionHint || getRegion(null, y);
        const idx = planned.length;
        const label = buildSiteLabel(kind, name, idx);
        const id = kind + '_' + (sourceId ? String(sourceId).replace(/[^a-zA-Z0-9_-]/g, '') : idx);
        planned.push({
          id: id,
          kind: kind,
          region: region,
          label: label,
          prompt: buildSitePrompt(kind, label),
          name: name || label,
          x: x,
          y: y,
          z: z,
          yaw: yaw,
          restBonus: kind === 'teahouse' ? 100 : (kind === 'dhaba' ? 65 : 55),
          skipHours: kind === 'teahouse' ? 1.5 : (kind === 'dhaba' ? 0.35 : 0.25),
          soundKind: kind === 'shrine' ? 'bell' : 'ui',
          palette: getSiteColorTint(kind, region, rng),
        });
      }

      // 1. Heritage Shrines beside sacred temples/stupas/durbar landmarks
      let shrineCount = 0;
      for (let i = 0; i < landmarks.length && shrineCount < preset.maxShrines; i++) {
        const lm = landmarks[i];
        if (!isSacredLandmark(lm)) continue;
        const lx = Number.isFinite(lm.x) ? lm.x : (lm.pos && lm.pos.x);
        const lz = Number.isFinite(lm.z) ? lm.z : (lm.pos && lm.pos.z);
        if (!Number.isFinite(lx) || !Number.isFinite(lz)) continue;
        const angle = rng() * Math.PI * 2;
        const dist = 20 + rng() * 14;
        const sx = lx + Math.cos(angle) * dist;
        const sz = lz + Math.sin(angle) * dist;
        if (!canPlace(sx, sz, 22)) continue;
        addSite('shrine', sx, sz, angle + Math.PI, lm.name || lm.id, getRegion(lm, safeElevation(sx, sz)), lm.id || i);
        shrineCount++;
      }

      // 2. Himalayan Teahouses (Bhatti / Lodge) near Himalayan villages & cities
      let teaCount = 0;
      const himCandidates = [];
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        const y = safeElevation(c.x, c.z);
        if (getRegion(c, y) === 'himalaya' || y > 220) {
          himCandidates.push({ x: c.x, z: c.z, name: c.name, id: c.id, region: 'himalaya' });
        }
      }
      for (let i = 0; i < villages.length; i++) {
        const v = villages[i];
        const y = safeElevation(v.x, v.z);
        if (getRegion(v, y) === 'himalaya' || y > 200) {
          himCandidates.push({ x: v.x, z: v.z, name: v.name, id: v.id || v.name, region: 'himalaya' });
        }
      }

      for (let i = 0; i < himCandidates.length && teaCount < preset.maxTeahouses; i++) {
        const h = himCandidates[i];
        if (!Number.isFinite(h.x) || !Number.isFinite(h.z)) continue;
        const ang = rng() * Math.PI * 2;
        const r = 18 + rng() * 20;
        const sx = h.x + Math.cos(ang) * r;
        const sz = h.z + Math.sin(ang) * r;
        if (!canPlace(sx, sz, 26)) continue;
        addSite('teahouse', sx, sz, ang + Math.PI * 0.5, h.name, 'himalaya', h.id || i);
        teaCount++;
      }

      // Guarantee a few cozy Mid-Hill viewpoint teahouses if Himalayan slots remain
      for (let i = 0; i < cities.length && teaCount < preset.maxTeahouses; i++) {
        const c = cities[i];
        const y = safeElevation(c.x, c.z);
        if (getRegion(c, y) !== 'mid-hills') continue;
        if (i % 2 !== 0) continue;
        const ang = rng() * Math.PI * 2;
        const r = 24 + rng() * 22;
        const sx = c.x + Math.cos(ang) * r;
        const sz = c.z + Math.sin(ang) * r;
        if (!canPlace(sx, sz, 30)) continue;
        addSite('teahouse', sx, sz, ang + Math.PI, c.name, 'mid-hills', 'mh_' + (c.id || i));
        teaCount++;
      }

      // 3. Roadside Chiya Pasal & Dhabas along highway corridors
      let dhabaCount = 0;
      for (let i = 0; i < roads.length && dhabaCount < preset.maxDhabas; i++) {
        const pts = extractRoadPoints(roads[i]);
        if (pts.length < 3) continue;
        const steps = pts.length > 10 ? 2 : 1;
        for (let s = 1; s <= steps && dhabaCount < preset.maxDhabas; s++) {
          const idx = Math.floor((pts.length * s) / (steps + 1));
          const p0 = pts[Math.max(0, idx - 1)];
          const p1 = pts[idx];
          const p2 = pts[Math.min(pts.length - 1, idx + 1)];
          const tx = p2[0] - p0[0];
          const tz = p2[1] - p0[1];
          const tlen = Math.hypot(tx, tz) || 1;
          const nx = -tz / tlen;
          const nz = tx / tlen;
          const side = rng() < 0.5 ? 1 : -1;
          const offset = MIN_ROAD_CLEARANCE + 4.5 + rng() * 3.5;
          const sx = p1[0] + nx * side * offset;
          const sz = p1[1] + nz * side * offset;
          if (!canPlace(sx, sz, 34)) continue;
          const yaw = Math.atan2(-nx * side, -nz * side);
          const roadName = roads[i].name || ('Highway ' + (i + 1));
          addSite('dhaba', sx, sz, yaw, roadName, null, 'rd_' + i + '_' + s);
          dhabaCount++;
        }
      }

      // Fill remaining dhaba slots near Mid-Hills/Terai cities
      for (let i = 0; i < cities.length && dhabaCount < preset.maxDhabas; i++) {
        const c = cities[i];
        const y = safeElevation(c.x, c.z);
        const reg = getRegion(c, y);
        if (reg === 'himalaya') continue;
        const ang = rng() * Math.PI * 2;
        const r = 16 + rng() * 18;
        const sx = c.x + Math.cos(ang) * r;
        const sz = c.z + Math.sin(ang) * r;
        if (!canPlace(sx, sz, 26)) continue;
        addSite('dhaba', sx, sz, ang + Math.PI, c.name, reg, 'ct_' + (c.id || i));
        dhabaCount++;
      }

      // Ensure Kathmandu Valley always has a welcoming starter teahouse & shrine nearby
      if (planned.length > 0 && WORLD.state && WORLD.state.camera) {
        const cx = WORLD.state.camera.x;
        const cz = WORLD.state.camera.z;
        let hasStarter = false;
        for (let i = 0; i < planned.length; i++) {
          if (distSq2D(cx, cz, planned[i].x, planned[i].z) < 60 * 60) {
            hasStarter = true;
            break;
          }
        }
        if (!hasStarter) {
          addSite('teahouse', cx + 18, cz + 14, -Math.PI * 0.75, 'Thamel View', 'mid-hills', 'starter_thamel');
        }
      }

      return planned;
    }

    function disposeBuiltObjects() {
      for (let i = 0; i < builtMeshes.length; i++) {
        root.remove(builtMeshes[i]);
      }
      for (let i = 0; i < dynamicAnimMeshes.length; i++) {
        root.remove(dynamicAnimMeshes[i]);
      }
      for (let i = 0; i < pointLights.length; i++) {
        root.remove(pointLights[i]);
      }
      for (let i = 0; i < builtGeometries.length; i++) {
        if (builtGeometries[i] && typeof builtGeometries[i].dispose === 'function') {
          builtGeometries[i].dispose();
        }
      }
      for (let i = 0; i < builtMaterials.length; i++) {
        if (builtMaterials[i] && typeof builtMaterials[i].dispose === 'function') {
          builtMaterials[i].dispose();
        }
      }
      builtMeshes = [];
      dynamicAnimMeshes = [];
      builtGeometries = [];
      builtMaterials = [];
      pointLights = [];
      pointLightStates = [];
      hearthGlowItems = [];
      lanternItems = [];
      steamParticles = [];
      flagItems = [];
      bellItems = [];
      steamInstMesh = null;
      hearthEmberInstMesh = null;
      lanternGlowInstMesh = null;
      flagInstMesh = null;
      bellInstMesh = null;
    }

    function rebuild() {
      disposeBuiltObjects();
      const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.medium;
      sites = planSites(preset);

      // Shared geometries (unit box/cylinder/cone scaled per instance for low VRAM)
      const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      const cylGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 8));
      const coneGeo = trackGeo(new THREE.ConeGeometry(0.72, 1, 4));
      const sphereGeo = trackGeo(new THREE.SphereGeometry(0.5, 6, 5));
      const roofSlopeGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));

      // Shared PBR materials
      const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.04 }));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 }));
      const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c3621, roughness: 0.82, metalness: 0.05 }));
      const darkWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.8, metalness: 0.08 }));
      const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.28 }));
      const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.28, metalness: 0.82 }));
      const fabricMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide }));
      const floorMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f4e37, roughness: 0.88, metalness: 0.02 }));
      const emberMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xff6a1a,
        emissive: 0xff4500,
        emissiveIntensity: 1.4,
        roughness: 0.4,
      }));
      const lanternMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xffe4a0,
        emissive: 0xffb347,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }));
      const steamMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xf4f6f8,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }));

      // Buckets
      const stoneB = createBucket();
      const wallB = createBucket();
      const woodB = createBucket();
      const darkWoodB = createBucket();
      const roofB = createBucket();
      const pagodaRoofB = createBucket();
      const brassB = createBucket();
      const floorB = createBucket();
      const signB = createBucket();
      const emberStaticB = createBucket();

      const flagColors = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
      const rng = createRng(884805);

      for (let i = 0; i < sites.length; i++) {
        const s = sites[i];
        const x = s.x;
        const y = s.y;
        const z = s.z;
        const yaw = s.yaw;
        const pal = s.palette;

        if (s.kind === 'teahouse') {
          // Foundation stone plinth
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.35, 0, 7.6, 0.7, 6.2), 0x7c7872);
          // Front timber veranda deck
          floorB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.72, 2.25, 7.2, 0.14, 2.0), null);
          // Stone hearth step entrance
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.22, 3.45, 2.6, 0.44, 0.9), 0x6f6c66);

          // Main lodge walls (open-front cutaway feel so player peeks inside!)
          wallB.push(matHelper.composeLocal(x, y, z, yaw, 0, 2.15, -2.55, 6.8, 2.8, 0.42), pal.wall);
          wallB.push(matHelper.composeLocal(x, y, z, yaw, -3.22, 2.15, -0.55, 0.42, 2.8, 4.2), pal.wall);
          wallB.push(matHelper.composeLocal(x, y, z, yaw, 3.22, 2.15, -0.55, 0.42, 2.8, 4.2), pal.wall);
          // Interior floor planks
          floorB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.74, -0.55, 6.3, 0.12, 3.9), null);

          // Front timber portal columns & porch posts
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -3.2, 2.15, 1.45, 0.28, 2.9, 0.28), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 3.2, 2.15, 1.45, 0.28, 2.9, 0.28), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -1.25, 2.15, 1.45, 0.22, 2.9, 0.22), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 1.25, 2.15, 1.45, 0.22, 2.9, 0.22), null);
          // Porch corner posts & railings
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -3.35, 1.9, 3.05, 0.2, 2.4, 0.2), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 3.35, 1.9, 3.05, 0.2, 2.4, 0.2), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, -2.1, 1.38, 3.05, 2.4, 0.12, 0.14), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 2.1, 1.38, 3.05, 2.4, 0.12, 0.14), null);

          // Gable roof slopes + ridge beam
          roofB.push(matHelper.composeLocal(x, y, z, yaw, 0, 4.18, -1.35, 8.2, 0.2, 4.4, 0.34, 0, 0), pal.roof);
          roofB.push(matHelper.composeLocal(x, y, z, yaw, 0, 4.18, 1.65, 8.2, 0.2, 4.4, -0.34, 0, 0), pal.roof);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 0, 4.92, 0.15, 8.35, 0.24, 0.26), null);
          // Chimney stack
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, -1.9, 4.5, -1.8, 0.9, 2.3, 0.9), 0x5c5b59);

          // Painted Lodge Signboard above doorway
          signB.push(matHelper.composeLocal(x, y, z, yaw, 0, 3.32, 3.16, 3.1, 0.56, 0.12), pal.sign);

          // Interior Stone Hearth (Chulo) + Brass Steaming Kettle
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, -1.85, 1.12, -1.55, 1.35, 0.72, 1.1), 0x52525b);
          emberStaticB.push(matHelper.composeLocal(x, y, z, yaw, -1.85, 1.5, -1.55, 0.75, 0.14, 0.58), 0xff4500);
          brassB.push(matHelper.composeLocal(x, y, z, yaw, -1.85, 1.72, -1.55, 0.42, 0.42, 0.42), null);

          // Warm wooden tables & benches inside and on veranda
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 1.35, 1.24, -1.2, 1.9, 0.12, 1.05), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 1.35, 0.96, -0.5, 1.8, 0.12, 0.42), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 1.35, 0.96, -1.9, 1.8, 0.12, 0.42), null);
          // Outside tea bench on deck
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -2.05, 1.06, 2.35, 1.8, 0.12, 0.45), null);
          // Stacked firewood beside left wall
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -3.75, 1.02, -0.2, 0.65, 0.7, 1.8), null);

          // Dynamic anchors
          matHelper.worldToSite(x, y, z, yaw, -1.85, 1.62, -1.55, tmpVec);
          hearthGlowItems.push({ x: tmpVec.x, y: tmpVec.y, z: tmpVec.z, baseScale: 0.65, phase: rng() * 6.28, siteIndex: i });
          matHelper.worldToSite(x, y, z, yaw, 0, 2.95, 2.8, tmpVec);
          lanternItems.push({ x: tmpVec.x, y: tmpVec.y, z: tmpVec.z, baseScale: 0.28, phase: rng() * 6.28, siteIndex: i });
          s.lightPos = { x: tmpVec.x, y: tmpVec.y + 0.15, z: tmpVec.z - 2.6 };

          // Chimney & kettle steam puffs
          for (let p = 0; p < preset.steamPerSite; p++) {
            const isChimney = p % 2 === 0;
            const lx = isChimney ? -1.9 : -1.85;
            const ly = isChimney ? 5.75 : 2.05;
            const lz = isChimney ? -1.8 : -1.55;
            matHelper.worldToSite(x, y, z, yaw, lx, ly, lz, tmpVec);
            steamParticles.push({
              ox: tmpVec.x,
              oy: tmpVec.y,
              oz: tmpVec.z,
              age: rng(),
              speed: 0.28 + rng() * 0.2,
              radius: isChimney ? 0.55 : 0.28,
              rise: isChimney ? 3.2 : 1.35,
              siteIndex: i,
            });
          }

          // Prayer flag string across porch beam
          for (let f = 0; f < 5; f++) {
            const fx = -2.2 + f * 1.1;
            matHelper.worldToSite(x, y, z, yaw, fx, 2.95, 3.05, tmpVec);
            flagItems.push({
              x: tmpVec.x,
              y: tmpVec.y,
              z: tmpVec.z,
              yaw: yaw,
              color: flagColors[f % flagColors.length],
              phase: f * 0.8 + rng() * 2.0,
              siteIndex: i,
            });
          }
        } else if (s.kind === 'dhaba') {
          // Compact open-air Roadside Chiya Pasal & Dhaba
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.18, 0, 5.8, 0.36, 4.4), 0x8a857e);
          // Back low plaster wall
          wallB.push(matHelper.composeLocal(x, y, z, yaw, 0, 1.45, -1.85, 5.4, 2.2, 0.32), pal.wall);
          // Corner bamboo/timber poles
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -2.5, 1.5, 1.65, 0.18, 2.55, 0.18), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 2.5, 1.5, 1.65, 0.18, 2.55, 0.18), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -2.5, 1.65, -1.8, 0.18, 2.85, 0.18), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 2.5, 1.65, -1.8, 0.18, 2.85, 0.18), null);

          // Slanted colorful tin/tarp awning
          roofB.push(matHelper.composeLocal(x, y, z, yaw, 0, 2.9, -0.05, 6.2, 0.14, 4.6, 0.12, 0, 0), pal.roof);
          // Awning front sign strip
          signB.push(matHelper.composeLocal(x, y, z, yaw, 0, 2.58, 2.2, 3.6, 0.36, 0.1), pal.sign);

          // Brick tea stove counter + simmering brass/steel kettle
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, -1.25, 0.82, -0.75, 2.1, 0.92, 0.95), 0x9c4a3c);
          emberStaticB.push(matHelper.composeLocal(x, y, z, yaw, -1.25, 1.32, -0.75, 0.62, 0.12, 0.45), 0xff5a1f);
          brassB.push(matHelper.composeLocal(x, y, z, yaw, -1.25, 1.54, -0.75, 0.36, 0.38, 0.36), null);
          // Gagri water pot beside counter
          brassB.push(matHelper.composeLocal(x, y, z, yaw, 1.85, 0.72, -1.15, 0.42, 0.56, 0.42), null);
          // Roadside customer table & two benches
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, 1.15, 0.88, 0.65, 1.85, 0.1, 0.85), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 1.15, 0.62, 1.35, 1.8, 0.1, 0.34), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 1.15, 0.62, -0.05, 1.8, 0.1, 0.34), null);

          matHelper.worldToSite(x, y, z, yaw, -1.25, 1.44, -0.75, tmpVec);
          hearthGlowItems.push({ x: tmpVec.x, y: tmpVec.y, z: tmpVec.z, baseScale: 0.48, phase: rng() * 6.28, siteIndex: i });
          matHelper.worldToSite(x, y, z, yaw, 0, 2.52, 1.55, tmpVec);
          lanternItems.push({ x: tmpVec.x, y: tmpVec.y, z: tmpVec.z, baseScale: 0.24, phase: rng() * 6.28, siteIndex: i });
          s.lightPos = { x: tmpVec.x, y: tmpVec.y - 0.15, z: tmpVec.z - 1.2 };

          for (let p = 0; p < Math.max(1, preset.steamPerSite - 1); p++) {
            matHelper.worldToSite(x, y, z, yaw, -1.25, 1.78, -0.75, tmpVec);
            steamParticles.push({
              ox: tmpVec.x,
              oy: tmpVec.y,
              oz: tmpVec.z,
              age: rng(),
              speed: 0.36 + rng() * 0.18,
              radius: 0.26,
              rise: 1.45,
              siteIndex: i,
            });
          }
        } else {
          // Heritage Shrine Pavilion (Pati / Mandap)
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.32, 0, 5.4, 0.64, 5.4), 0x8d867e);
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.72, 0, 4.4, 0.2, 4.4), 0xa1998f);
          // Front stone steps
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 0.18, 2.95, 2.2, 0.36, 0.8), 0x7b756d);

          // Four carved Newari corner pillars
          const off = 1.68;
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, -off, 2.05, -off, 0.26, 2.55, 0.26), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, off, 2.05, -off, 0.26, 2.55, 0.26), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, -off, 2.05, off, 0.26, 2.55, 0.26), null);
          darkWoodB.push(matHelper.composeLocal(x, y, z, yaw, off, 2.05, off, 0.26, 2.55, 0.26), null);

          // Lower carved frieze beams
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 0, 3.22, off, 3.8, 0.22, 0.22), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 0, 3.22, -off, 3.8, 0.22, 0.22), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -off, 3.22, 0, 0.22, 0.22, 3.8), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, off, 3.22, 0, 0.22, 0.22, 3.8), null);

          // Two-tier pagoda roof + gilded gajur pinnacle (cone pyramid geometry)
          pagodaRoofB.push(matHelper.composeLocal(x, y, z, yaw, 0, 3.92, 0, 5.6, 1.15, 5.6, 0, Math.PI * 0.25, 0), 0x4b2e23);
          pagodaRoofB.push(matHelper.composeLocal(x, y, z, yaw, 0, 4.92, 0, 3.6, 1.05, 3.6, 0, Math.PI * 0.25, 0), 0x5c3626);
          brassB.push(matHelper.composeLocal(x, y, z, yaw, 0, 5.75, 0, 0.34, 0.9, 0.34), null);

          // Red sacred banner trim
          signB.push(matHelper.composeLocal(x, y, z, yaw, 0, 2.95, 1.82, 2.4, 0.26, 0.08), pal.sign);

          // Inner altar pedestal & stone seating ledge
          stoneB.push(matHelper.composeLocal(x, y, z, yaw, 0, 1.18, -0.35, 1.45, 0.72, 1.15), 0x9b948a);
          // Resting wooden side ledges
          woodB.push(matHelper.composeLocal(x, y, z, yaw, -1.75, 1.02, 0, 0.48, 0.14, 2.6), null);
          woodB.push(matHelper.composeLocal(x, y, z, yaw, 1.75, 1.02, 0, 0.48, 0.14, 2.6), null);

          // Sacred brass oil lamp (diyo) glow
          matHelper.worldToSite(x, y, z, yaw, 0, 1.64, -0.35, tmpVec);
          hearthGlowItems.push({ x: tmpVec.x, y: tmpVec.y, z: tmpVec.z, baseScale: 0.38, phase: rng() * 6.28, siteIndex: i });
          s.lightPos = { x: tmpVec.x, y: tmpVec.y + 0.45, z: tmpVec.z + 0.5 };

          // Hanging brass temple bell (ghanta)
          matHelper.worldToSite(x, y, z, yaw, 0, 2.65, 1.25, tmpVec);
          bellItems.push({
            x: tmpVec.x,
            y: tmpVec.y,
            z: tmpVec.z,
            yaw: yaw,
            phase: rng() * 6.28,
            swing: 0,
            siteIndex: i,
          });
        }
      }

      // Finalize static instanced meshes
      const staticDefs = [
        [boxGeo, stoneMat, stoneB, { receiveShadow: true, castShadow: true }],
        [boxGeo, wallMat, wallB, { receiveShadow: true, castShadow: true }],
        [boxGeo, woodMat, woodB, { receiveShadow: true, castShadow: true }],
        [boxGeo, darkWoodMat, darkWoodB, { receiveShadow: true, castShadow: true }],
        [coneGeo, roofMat, roofB, { receiveShadow: true, castShadow: true }],
        [cylGeo, brassMat, brassB, { receiveShadow: false, castShadow: false }],
        [boxGeo, floorMat, floorB, { receiveShadow: true, castShadow: false }],
        [boxGeo, roofMat, signB, { receiveShadow: false, castShadow: false }],
        [boxGeo, emberMat, emberStaticB, { receiveShadow: false, castShadow: false }],
      ];

      // Use roofSlopeGeo for box-shaped roofs while coneGeo stays for pagoda pyramids
      const finalMeshes = [
        finalizeInstancedMesh(THREE, boxGeo, stoneMat, stoneB, staticDefs[0][3]),
        finalizeInstancedMesh(THREE, boxGeo, wallMat, wallB, staticDefs[1][3]),
        finalizeInstancedMesh(THREE, boxGeo, woodMat, woodB, staticDefs[2][3]),
        finalizeInstancedMesh(THREE, boxGeo, darkWoodMat, darkWoodB, staticDefs[3][3]),
        finalizeInstancedMesh(THREE, roofSlopeGeo, roofMat, roofB, staticDefs[4][3]),
        finalizeInstancedMesh(THREE, coneGeo, roofMat, pagodaRoofB, staticDefs[4][3]),
        finalizeInstancedMesh(THREE, cylGeo, brassMat, brassB, staticDefs[5][3]),
        finalizeInstancedMesh(THREE, boxGeo, floorMat, floorB, staticDefs[6][3]),
        finalizeInstancedMesh(THREE, boxGeo, wallMat, signB, staticDefs[7][3]),
        finalizeInstancedMesh(THREE, boxGeo, emberMat, emberStaticB, staticDefs[8][3]),
      ];

      for (let i = 0; i < finalMeshes.length; i++) {
        if (finalMeshes[i]) {
          root.add(finalMeshes[i]);
          builtMeshes.push(finalMeshes[i]);
        }
      }

      // Dynamic animated instanced meshes
      if (hearthGlowItems.length > 0) {
        // Use a dedicated material so Three.js r128 does not share USE_INSTANCING_COLOR
        // between colored static ember boxes and uncolored dynamic hearth glow spheres.
        const hearthGlowMat = trackMat(typeof emberMat.clone === 'function'
          ? emberMat.clone()
          : new THREE.MeshBasicMaterial({ color: 0xff6b2c }));
        hearthEmberInstMesh = new THREE.InstancedMesh(sphereGeo, hearthGlowMat, hearthGlowItems.length);
        hearthEmberInstMesh.frustumCulled = false;
        root.add(hearthEmberInstMesh);
        dynamicAnimMeshes.push(hearthEmberInstMesh);
      }

      if (lanternItems.length > 0) {
        lanternGlowInstMesh = new THREE.InstancedMesh(sphereGeo, lanternMat, lanternItems.length);
        lanternGlowInstMesh.frustumCulled = false;
        root.add(lanternGlowInstMesh);
        dynamicAnimMeshes.push(lanternGlowInstMesh);
      }

      if (steamParticles.length > 0) {
        steamInstMesh = new THREE.InstancedMesh(sphereGeo, steamMat, steamParticles.length);
        steamInstMesh.frustumCulled = false;
        root.add(steamInstMesh);
        dynamicAnimMeshes.push(steamInstMesh);
      }

      if (flagItems.length > 0) {
        flagInstMesh = new THREE.InstancedMesh(boxGeo, fabricMat, flagItems.length);
        const col = new THREE.Color();
        for (let i = 0; i < flagItems.length; i++) {
          if (typeof flagInstMesh.setColorAt === 'function') {
            col.setHex(flagItems[i].color);
            flagInstMesh.setColorAt(i, col);
          }
        }
        if (flagInstMesh.instanceColor) flagInstMesh.instanceColor.needsUpdate = true;
        flagInstMesh.frustumCulled = false;
        root.add(flagInstMesh);
        dynamicAnimMeshes.push(flagInstMesh);
      }

      if (bellItems.length > 0) {
        bellInstMesh = new THREE.InstancedMesh(coneGeo, brassMat, bellItems.length);
        bellInstMesh.frustumCulled = false;
        root.add(bellInstMesh);
        dynamicAnimMeshes.push(bellInstMesh);
      }

      // Fixed pool of reusable warm PointLights (attached dynamically to closest sites)
      for (let i = 0; i < preset.activeLights; i++) {
        const pl = new THREE.PointLight(0xffa94d, 0, 26, 2);
        pl.position.set(0, -500, 0);
        root.add(pl);
        pointLights.push(pl);
        pointLightStates.push({ siteIndex: -1, baseIntensity: 1.0, phase: i * 1.37 });
      }

      updateDynamicVisuals(0.016, getFocusPosition().x, getFocusPosition().z);
      emitHook('interiors:ready', getStats());
    }

    function getFocusPosition() {
      if (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.x)) {
        return { x: WORLD.state.player.x, z: WORLD.state.player.z };
      }
      if (WORLD.state && WORLD.state.camera && Number.isFinite(WORLD.state.camera.x)) {
        return { x: WORLD.state.camera.x, z: WORLD.state.camera.z };
      }
      return { x: 1120, z: 380 };
    }

    function updateDynamicVisuals(dt, fx, fz) {
      clock += dt;
      const warmth = computeWarmthFactor();
      const animRange2 = ANIM_RANGE * ANIM_RANGE;

      // 1. Hearth & diyo ember glow pulse
      if (hearthEmberInstMesh) {
        for (let i = 0; i < hearthGlowItems.length; i++) {
          const item = hearthGlowItems[i];
          const near = distSq2D(fx, fz, item.x, item.z) < animRange2;
          const flick = near ? (0.88 + 0.18 * Math.sin(clock * 7.2 + item.phase) + 0.08 * Math.cos(clock * 13.5 + item.phase)) : 0.9;
          const sc = item.baseScale * flick * clamp(warmth, 0.5, 1.35);
          tmpVec.set(item.x, item.y, item.z);
          tmpQuat.set(0, 0, 0, 1);
          tmpScale.set(sc, sc * 0.7, sc);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          hearthEmberInstMesh.setMatrixAt(i, tmpMat);
        }
        if (hearthEmberInstMesh.instanceMatrix) hearthEmberInstMesh.instanceMatrix.needsUpdate = true;
        if (hearthEmberInstMesh.material && hearthEmberInstMesh.material.emissiveIntensity !== undefined) {
          hearthEmberInstMesh.material.emissiveIntensity = 1.15 * warmth;
        }
      }

      // 2. Hanging lanterns subtle breeze sway
      if (lanternGlowInstMesh) {
        for (let i = 0; i < lanternItems.length; i++) {
          const item = lanternItems[i];
          const near = distSq2D(fx, fz, item.x, item.z) < animRange2;
          const sway = near ? Math.sin(clock * 2.1 + item.phase) * 0.08 : 0;
          const sc = item.baseScale * (0.85 + 0.3 * warmth);
          tmpVec.set(item.x + sway, item.y, item.z);
          tmpQuat.set(0, 0, 0, 1);
          tmpScale.set(sc, sc * 1.25, sc);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          lanternGlowInstMesh.setMatrixAt(i, tmpMat);
        }
        if (lanternGlowInstMesh.instanceMatrix) lanternGlowInstMesh.instanceMatrix.needsUpdate = true;
        if (lanternGlowInstMesh.material && lanternGlowInstMesh.material.emissiveIntensity !== undefined) {
          lanternGlowInstMesh.material.emissiveIntensity = 1.25 * warmth;
        }
      }

      // 3. Rising tea-kettle & chimney steam puffs (only near camera/player)
      if (steamInstMesh) {
        for (let i = 0; i < steamParticles.length; i++) {
          const p = steamParticles[i];
          const d2 = distSq2D(fx, fz, p.ox, p.oz);
          if (d2 > animRange2) {
            tmpVec.set(p.ox, p.oy, p.oz);
            tmpQuat.set(0, 0, 0, 1);
            tmpScale.set(0.001, 0.001, 0.001);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            steamInstMesh.setMatrixAt(i, tmpMat);
            continue;
          }
          p.age = (p.age + dt * p.speed) % 1;
          const driftX = Math.sin(clock * 1.3 + i * 0.7) * 0.32 * p.age;
          const driftZ = Math.cos(clock * 1.1 + i * 0.5) * 0.25 * p.age;
          const fadeScale = Math.sin(p.age * Math.PI) * p.radius * (1 + p.age * 1.45);
          tmpVec.set(p.ox + driftX, p.oy + p.age * p.rise, p.oz + driftZ);
          tmpQuat.set(0, 0, 0, 1);
          tmpScale.set(fadeScale, fadeScale, fadeScale);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          steamInstMesh.setMatrixAt(i, tmpMat);
        }
        if (steamInstMesh.instanceMatrix) steamInstMesh.instanceMatrix.needsUpdate = true;
      }

      // 4. Prayer flags fluttering outside Himalayan teahouses
      if (flagInstMesh) {
        for (let i = 0; i < flagItems.length; i++) {
          const f = flagItems[i];
          const near = distSq2D(fx, fz, f.x, f.z) < animRange2;
          const flutter = near ? Math.sin(clock * 4.5 + f.phase) * 0.22 : 0;
          tmpVec.set(f.x, f.y, f.z);
          tmpEuler.set(flutter, f.yaw, 0, 'YXZ');
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.set(0.32, 0.36, 0.03);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          flagInstMesh.setMatrixAt(i, tmpMat);
        }
        if (flagInstMesh.instanceMatrix) flagInstMesh.instanceMatrix.needsUpdate = true;
      }

      // 5. Temple hanging bells (swing decays smoothly after being rung!)
      if (bellInstMesh) {
        for (let i = 0; i < bellItems.length; i++) {
          const b = bellItems[i];
          if (b.swing > 0.002) {
            b.swing = Math.max(0, b.swing - dt * 0.42);
          }
          const tilt = b.swing > 0.002
            ? Math.sin(clock * 9.5 + b.phase) * b.swing * 0.48
            : Math.sin(clock * 1.4 + b.phase) * 0.025;
          tmpVec.set(b.x, b.y, b.z);
          tmpEuler.set(tilt, b.yaw, 0, 'YXZ');
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.set(0.46, 0.62, 0.46);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          bellInstMesh.setMatrixAt(i, tmpMat);
        }
        if (bellInstMesh.instanceMatrix) bellInstMesh.instanceMatrix.needsUpdate = true;
      }

      // 6. Assign pooled PointLights to nearest stopover sites within LIGHT_RANGE
      if (pointLights.length > 0 && sites.length > 0) {
        const range2 = LIGHT_RANGE * LIGHT_RANGE;
        const nearest = [];
        for (let i = 0; i < sites.length; i++) {
          const s = sites[i];
          if (!s.lightPos) continue;
          const d2 = distSq2D(fx, fz, s.x, s.z);
          if (d2 <= range2) nearest.push({ index: i, d2: d2 });
        }
        nearest.sort(function (a, b) { return a.d2 - b.d2; });

        for (let l = 0; l < pointLights.length; l++) {
          const pl = pointLights[l];
          const st = pointLightStates[l];
          if (l < nearest.length) {
            const site = sites[nearest[l].index];
            st.siteIndex = nearest[l].index;
            pl.position.set(site.lightPos.x, site.lightPos.y, site.lightPos.z);
            const flicker = 0.88 + 0.16 * Math.sin(clock * 6.4 + st.phase);
            pl.intensity = (site.kind === 'shrine' ? 1.5 : 2.15) * warmth * flicker;
            pl.color.setHex(site.kind === 'shrine' ? 0xffb74d : 0xff9f43);
          } else {
            st.siteIndex = -1;
            pl.intensity = 0;
          }
        }
      }
    }

    function findSiteById(id) {
      if (!id) return null;
      for (let i = 0; i < sites.length; i++) {
        if (sites[i].id === id) return sites[i];
      }
      return null;
    }

    function findNearestInteractable(x, z, maxDist) {
      const fx = Number.isFinite(x) ? x : getFocusPosition().x;
      const fz = Number.isFinite(z) ? z : getFocusPosition().z;
      const limit = Number.isFinite(maxDist) ? maxDist : INTERACT_RANGE;
      const limit2 = limit * limit;
      let best = null;
      let bestD2 = limit2;
      for (let i = 0; i < sites.length; i++) {
        const s = sites[i];
        const d2 = distSq2D(fx, fz, s.x, s.z);
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = s;
        }
      }
      if (!best) return null;
      return Object.assign({}, best, {
        dist: Math.sqrt(bestD2),
        visited: visitedIds.has(best.id),
      });
    }

    function ringBellAtSite(siteId) {
      for (let i = 0; i < bellItems.length; i++) {
        const s = sites[bellItems[i].siteIndex];
        if (s && s.id === siteId) {
          bellItems[i].swing = 1.0;
        }
      }
    }

    function playChime(kind) {
      const audioSys = WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('audio/soundscape3d') : null;
      if (audioSys && typeof audioSys.playChime === 'function') {
        try { audioSys.playChime(kind); } catch (e) {}
      }
      emitHook('audio:chime', { type: kind });
    }

    function interact(siteOrId, interactOpts) {
      const optsIn = interactOpts || {};
      let target = null;
      if (siteOrId && typeof siteOrId === 'object' && siteOrId.id) {
        target = findSiteById(siteOrId.id) || siteOrId;
      } else if (typeof siteOrId === 'string') {
        target = findSiteById(siteOrId);
      } else {
        const fp = getFocusPosition();
        target = findNearestInteractable(fp.x, fp.z, INTERACT_RANGE);
      }
      if (!target) return { ok: false, reason: 'no_site_in_range' };

      const firstVisit = !visitedIds.has(target.id);
      visitedIds.add(target.id);

      if (target.kind === 'teahouse') totalRestCount++;
      else if (target.kind === 'dhaba') totalTeaCount++;
      else {
        totalBlessings++;
        ringBellAtSite(target.id);
      }

      // Restore player stamina hook
      emitHook('player:restoreStamina', {
        amount: target.restBonus || 75,
        source: target.id,
        kind: target.kind,
      });

      // Gentle optional cozy time-skip
      if (optsIn.advanceTime !== false && WORLD.state && Number.isFinite(WORLD.state.timeOfDay)) {
        const nextTime = (WORLD.state.timeOfDay + (target.skipHours || 0.35)) % 24;
        WORLD.state.timeOfDay = nextTime;
        emitHook('environment:timeChanged', { timeOfDay: nextTime, source: SYSTEM_NAME });
      }

      playChime(target.soundKind || 'ui');

      const message = target.kind === 'teahouse'
        ? 'Rested warmly by the hearth at ' + target.label + '. Stamina restored!'
        : target.kind === 'dhaba'
          ? 'Enjoyed hot masala chiya at ' + target.label + '. Refreshed!'
          : 'Rang the shrine bell at ' + target.label + '. Calm blessing received.';

      const result = {
        ok: true,
        site: Object.assign({}, target),
        firstVisit: firstVisit,
        message: message,
        visitedCount: visitedIds.size,
      };

      emitHook('interiors:interacted', result);
      if (firstVisit) {
        emitHook('interiors:visited', { id: target.id, kind: target.kind, label: target.label, total: visitedIds.size });
      }
      return result;
    }

    function enterInterior(siteOrId) {
      const target = typeof siteOrId === 'string'
        ? findSiteById(siteOrId)
        : (siteOrId && siteOrId.id ? findSiteById(siteOrId.id) : null);
      if (!target) return null;
      activeInteriorId = target.id;
      const out = Object.assign({}, target);
      emitHook('interiors:entered', out);
      return out;
    }

    function exitInterior() {
      const prev = activeInteriorId;
      activeInteriorId = null;
      if (prev) emitHook('interiors:exited', { id: prev });
      return prev;
    }

    function getActiveInterior() {
      return activeInteriorId ? findSiteById(activeInteriorId) : null;
    }

    function getVisitedIds() {
      return Array.from(visitedIds);
    }

    function setVisitedIds(arr) {
      visitedIds.clear();
      if (Array.isArray(arr)) {
        for (let i = 0; i < arr.length; i++) {
          if (typeof arr[i] === 'string' && arr[i].length > 0) {
            visitedIds.add(arr[i]);
          }
        }
      }
      return visitedIds.size;
    }

    function getStats() {
      let teahouses = 0;
      let dhabas = 0;
      let shrines = 0;
      for (let i = 0; i < sites.length; i++) {
        if (sites[i].kind === 'teahouse') teahouses++;
        else if (sites[i].kind === 'dhaba') dhabas++;
        else shrines++;
      }
      return {
        totalSites: sites.length,
        teahouses: teahouses,
        dhabas: dhabas,
        shrines: shrines,
        pooledLights: pointLights.length,
        steamParticles: steamParticles.length,
        drawCalls: builtMeshes.length + dynamicAnimMeshes.length,
        visitedCount: visitedIds.size,
        teaCount: totalTeaCount,
        restCount: totalRestCount,
        blessings: totalBlessings,
        quality: quality,
        visible: visible,
        warmthFactor: Number(computeWarmthFactor().toFixed(2)),
      };
    }

    function update(dt, focusX, focusZ) {
      if (!visible) return;
      const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.05);
      const fp = Number.isFinite(focusX) && Number.isFinite(focusZ)
        ? { x: focusX, z: focusZ }
        : getFocusPosition();
      updateDynamicVisuals(clampedDt, fp.x, fp.z);
    }

    function setVisible(flag) {
      visible = !!flag;
      root.visible = visible;
    }

    function setQuality(q) {
      const next = normalizeQuality(q);
      if (next === quality) return;
      quality = next;
      rebuild();
    }

    // Hook listeners for live day/night, weather, quality & village-ready sync
    const unsubs = [
      onHook('environment:timeChanged', function (e) {
        if (e && Number.isFinite(e.timeOfDay)) timeOfDay = e.timeOfDay;
      }),
      onHook('atmosphere:weatherChanged', function (e) {
        if (e && e.weather) weather = e.weather;
      }),
      onHook('environment:weatherChanged', function (e) {
        if (e && e.weather) weather = e.weather;
      }),
      onHook('engine3d:qualityChanged', function (e) {
        if (e && e.quality) setQuality(e.quality);
      }),
      onHook('villages:ready', function () {
        rebuild();
      }),
    ];

    function dispose() {
      for (let i = 0; i < unsubs.length; i++) unsubs[i]();
      disposeBuiltObjects();
      scene.remove(root);
    }

    rebuild();

    const sys = {
      root: root,
      update: update,
      setVisible: setVisible,
      setQuality: setQuality,
      rebuild: rebuild,
      getSites: function () { return sites.slice(); },
      getInteractables: function () { return sites.slice(); },
      findNearestInteractable: findNearestInteractable,
      interact: interact,
      enterInterior: enterInterior,
      exitInterior: exitInterior,
      getActiveInterior: getActiveInterior,
      getVisitedIds: getVisitedIds,
      setVisitedIds: setVisitedIds,
      getStats: getStats,
      dispose: dispose,
    };

    if (WORLD.api && typeof WORLD.api.registerSystem === 'function') {
      WORLD.api.registerSystem(SYSTEM_NAME, sys);
    }
    if (WORLD.api && typeof WORLD.api.setModuleHealth === 'function') {
      const st = getStats();
      WORLD.api.setModuleHealth(SYSTEM_NAME, 'ok', st.totalSites + ' stopovers ready');
    }
    return sys;
  }

  WORLD.interiorsAndTeaShops3dFactory = createInteriorsAndTeaShops3D;
  /* __CBP_INSERT__ */
})(window);
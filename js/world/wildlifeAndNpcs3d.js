/**
 * Nepal World 3D — Jungle Wildlife, Mountain Yaks & Walking Townsfolk NPCs
 * (js/world/wildlifeAndNpcs3d.js)
 * Phase 4 Part E1 / 200+
 *
 * Brings all 6 Nepal jungles, the high Himalaya, 56 city chowks, and all
 * 172 outer villages to life with living, moving, GPU-instanced fauna & NPCs:
 *
 *   1. JUNGLE WILDLIFE (all 6 jungles in WORLD.api.getJungles()):
 *      - Greater One-Horned Rhinoceros (armor-plated body, head, iconic horn)
 *      - Royal Bengal Tigers (sleek golden-orange prowl along core trails)
 *      - Asian Elephants (slow herd movement, massive body, head, trunk, ears)
 *      - Spotted Deer / Chital (agile tawny groups grazing jungle clearings)
 *      - Soaring Eagles (broad wings circling thermal updrafts overhead)
 *
 *   2. HIMALAYAN LIVESTOCK:
 *      - Shaggy Mountain Yaks grazing around all 23 Himalayan villages
 *        (reads Part C `villages3d.getVillages()` directly when available!)
 *
 *   3. LIVING NEPALI TOWNSFOLK NPCs:
 *      - Colorful walking locals patrolling all 56 city chowks & 172 villages
 *      - Traditional-inspired attire palette (crimson, saffron, teal, indigo, white)
 *      - Smooth procedural walk bob, stride tilt, and turning
 *      - Day/night pacing response synced to `environment:timeChanged`
 *
 * Architecture:
 *   - Pure InstancedMesh batching with zero per-frame allocations (reuses
 *     one Object3D dummy & writes matrices directly into GPU buffers).
 *   - Quality scaling (`low`, `medium`, `high`) keeps 60 FPS locked on
 *     Lenovo i5 integrated GPUs and Android phones.
 *   - Exposes `getStats()`, `setVisible()`, `setQuality()`, and `rebuild()`.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/wildlifeAndNpcs3d.js');
  }

  /* =========================================================================
   * 1. Deterministic PRNG & Math Helpers
   * ========================================================================= */

  function hashString(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function safeNum(v, fallback) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : (fallback || 0);
  }

  function pick(arr, rng) {
    return arr[Math.floor(rng() * arr.length) % arr.length];
  }

  /* =========================================================================
   * 2. Species & NPC Color Palettes
   * ========================================================================= */

  const PALETTE = {
    rhinoBody: [0x6e6c67, 0x5f5d58, 0x77736b],
    rhinoHorn: 0x3b3834,
    tigerBody: [0xd97706, 0xe08214, 0xc96c06],
    tigerStripe: 0x1f1914,
    elephantBody: [0x595b5e, 0x4f5256, 0x65676a],
    deerBody: [0xb47b44, 0xc2874d, 0xa86f3b],
    yakBody: [0x2c2623, 0x38302b, 0x241f1c],
    yakHorn: 0xd8cfc2,
    eagleWing: [0x3e2d20, 0x4d3826, 0x2e2117],
    npcTunic: [
      0x9b1c1c, // crimson gunyo/sari
      0xd97706, // saffron
      0x1d4ed8, // indigo
      0x0f766e, // teal
      0x15803d, // forest green
      0xe5e7eb, // white daura
      0x7e22ce, // plum
      0xb91c1c, // bright red
    ],
    npcPants: [0x1f2937, 0x374151, 0x4b5563, 0x3e2c20],
    npcSkin: [0xc68b59, 0xb87d4b, 0xd19868],
  };

  /* =========================================================================
   * 3. Instanced Batch Utilities
   * ========================================================================= */

  function makeInstanced(THREE, geo, mat, count, name, castShadow, receiveShadow) {
    if (!count || count <= 0) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.name = name || 'wildlife-inst';
    mesh.castShadow = !!castShadow;
    mesh.receiveShadow = !!receiveShadow;
    return mesh;
  }

  function applyColors(THREE, mesh, colorList) {
    if (!mesh || !colorList || !colorList.length) return;
    if (typeof mesh.setColorAt !== 'function') return;
    const c = new THREE.Color();
    for (let i = 0; i < colorList.length; i++) {
      c.setHex(colorList[i]);
      mesh.setColorAt(i, c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function disposeGroup(group) {
    if (!group) return;
    const list = group.children ? group.children.slice() : [];
    for (let i = 0; i < list.length; i++) {
      const child = list[i];
      if (child.geometry && typeof child.geometry.dispose === 'function') {
        child.geometry.dispose();
      }
      if (child.material && typeof child.material.dispose === 'function') {
        child.material.dispose();
      }
      group.remove(child);
    }
  }

  /* =========================================================================
   * 4. Main System Factory
   * ========================================================================= */

  function createWildlifeAndNpcs3D(options) {
    const opts = options || {};
    const engine = opts.engine || (WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null);
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    if (!THREE) {
      throw new Error('THREE.js required for js/world/wildlifeAndNpcs3d.js');
    }

    const scene = opts.scene || (engine ? engine.scene : null);
    const root = new THREE.Group();
    root.name = 'wildlife-and-npcs-3d-root';
    if (scene && typeof scene.add === 'function') {
      scene.add(root);
    }

    let currentQuality = opts.quality || 'medium';
    let visibleFlag = true;
    let animTime = 0;
    let dayFactor = 1.0;

    // Reusable transform dummy (zero GC per frame)
    const dummy = new THREE.Object3D();

    // Actor arrays & paired InstancedMesh references
    let rhinos = [];
    let rhinoMeshes = { body: null, head: null, horn: null };

    let tigers = [];
    let tigerMeshes = { body: null, head: null, stripe: null };

    let elephants = [];
    let elephantMeshes = { body: null, head: null, trunk: null, ears: null };

    let deer = [];
    let deerMeshes = { body: null, head: null };

    let yaks = [];
    let yakMeshes = { body: null, head: null, horn: null };

    let eagles = [];
    let eagleMeshes = { body: null, wingL: null, wingR: null };

    let npcs = [];
    let npcMeshes = { torso: null, legs: null, head: null };

    let stats = {
      rhinos: 0,
      tigers: 0,
      elephants: 0,
      deer: 0,
      yaks: 0,
      eagles: 0,
      npcs: 0,
      cityNpcs: 0,
      villageNpcs: 0,
    };

    function getGroundY(x, z, fallback) {
      if (WORLD.api && typeof WORLD.api.getElevationAt === 'function') {
        const m = WORLD.api.getElevationAt(x, z);
        if (Number.isFinite(m)) {
          if (engine && typeof engine.getScaleY === 'function') {
            return safeNum(engine.getScaleY(m), (m - 60) * 0.048);
          }
          return (m - 60) * 0.048;
        }
      }
      if (WORLD.api && typeof WORLD.api.getElevation === 'function') {
        const m = WORLD.api.getElevation(x, z);
        if (Number.isFinite(m)) {
          if (engine && typeof engine.getScaleY === 'function') {
            return safeNum(engine.getScaleY(m), (m - 60) * 0.048);
          }
          return (m - 60) * 0.048;
        }
      }
      return safeNum(fallback, 0);
    }

    function qualityFactor(q) {
      if (q === 'low') return { wildlife: 0.55, npcCity: 2, npcVillage: 1, yakPerVillage: 1 };
      if (q === 'high') return { wildlife: 1.35, npcCity: 6, npcVillage: 3, yakPerVillage: 3 };
      return { wildlife: 1.0, npcCity: 4, npcVillage: 2, yakPerVillage: 2 };
    }

    /* -----------------------------------------------------------------------
     * 4a. Spawning Wildlife Inside All 6 Jungles + Himalaya + Sky
     * ----------------------------------------------------------------------- */

    function populateActors() {
      rhinos = [];
      tigers = [];
      elephants = [];
      deer = [];
      yaks = [];
      eagles = [];
      npcs = [];

      const qf = qualityFactor(currentQuality);
      const jungles = (WORLD.api && WORLD.api.getJungles) ? WORLD.api.getJungles() : [];
      const cities = (WORLD.api && WORLD.api.getCities) ? WORLD.api.getCities() : [];
      const villageSys = (WORLD.api && WORLD.api.getSystem) ? WORLD.api.getSystem('world/villages3d') : null;
      const villages = (villageSys && typeof villageSys.getVillages === 'function')
        ? villageSys.getVillages()
        : [];

      // 1. All 6 Nepal Jungles
      for (let ji = 0; ji < jungles.length; ji++) {
        const j = jungles[ji];
        const rng = createRng(hashString('jungle::' + (j.id || j.name || ji)));
        const rx = safeNum(j.rx, 360) * 0.72;
        const rz = safeNum(j.rz, 240) * 0.72;
        const jName = String(j.id || j.name || '').toLowerCase();

        // One-horned rhinos (extra rich in Chitwan & Bardia)
        const baseRhinos = (jName.indexOf('chitwan') !== -1 || jName.indexOf('bardia') !== -1) ? 7 : 4;
        const rCount = Math.max(2, Math.round(baseRhinos * qf.wildlife));
        for (let i = 0; i < rCount; i++) {
          const ang = rng() * Math.PI * 2;
          const distR = 0.2 + rng() * 0.65;
          rhinos.push({
            cx: j.x + Math.cos(ang) * rx * distR,
            cz: j.z + Math.sin(ang) * rz * distR,
            orbitX: 28 + rng() * 44,
            orbitZ: 22 + rng() * 34,
            phase: rng() * Math.PI * 2,
            speed: 0.09 + rng() * 0.06,
            scale: 1.55 + rng() * 0.35,
            color: pick(PALETTE.rhinoBody, rng),
          });
        }

        // Royal Bengal tigers (prowl deeper core ellipses)
        const tCount = Math.max(1, Math.round(3 * qf.wildlife));
        for (let i = 0; i < tCount; i++) {
          const ang = rng() * Math.PI * 2;
          const distR = 0.12 + rng() * 0.48;
          tigers.push({
            cx: j.x + Math.cos(ang) * rx * distR,
            cz: j.z + Math.sin(ang) * rz * distR,
            orbitX: 36 + rng() * 52,
            orbitZ: 28 + rng() * 42,
            phase: rng() * Math.PI * 2,
            speed: 0.16 + rng() * 0.08,
            scale: 1.35 + rng() * 0.22,
            color: pick(PALETTE.tigerBody, rng),
          });
        }

        // Asian elephants (slow herds)
        const eCount = Math.max(2, Math.round(4 * qf.wildlife));
        const herdAng = rng() * Math.PI * 2;
        const herdX = j.x + Math.cos(herdAng) * rx * 0.38;
        const herdZ = j.z + Math.sin(herdAng) * rz * 0.38;
        for (let i = 0; i < eCount; i++) {
          elephants.push({
            cx: herdX + (rng() - 0.5) * 48,
            cz: herdZ + (rng() - 0.5) * 42,
            orbitX: 24 + rng() * 28,
            orbitZ: 20 + rng() * 24,
            phase: i * 0.45 + rng() * 0.3,
            speed: 0.055 + rng() * 0.03,
            scale: 1.9 + rng() * 0.35,
            color: pick(PALETTE.elephantBody, rng),
          });
        }

        // Spotted deer / chital (agile outer edge groups)
        const dCount = Math.max(4, Math.round(9 * qf.wildlife));
        for (let i = 0; i < dCount; i++) {
          const ang = rng() * Math.PI * 2;
          const distR = 0.35 + rng() * 0.62;
          deer.push({
            cx: j.x + Math.cos(ang) * rx * distR,
            cz: j.z + Math.sin(ang) * rz * distR,
            orbitX: 22 + rng() * 34,
            orbitZ: 18 + rng() * 28,
            phase: rng() * Math.PI * 2,
            speed: 0.28 + rng() * 0.14,
            scale: 1.05 + rng() * 0.22,
            color: pick(PALETTE.deerBody, rng),
          });
        }

        // Soaring eagles circling high above each jungle
        const eaCount = Math.max(2, Math.round(3 * qf.wildlife));
        for (let i = 0; i < eaCount; i++) {
          eagles.push({
            cx: j.x + (rng() - 0.5) * rx * 0.6,
            cz: j.z + (rng() - 0.5) * rz * 0.6,
            orbitX: 110 + rng() * 140,
            orbitZ: 80 + rng() * 110,
            alt: 78 + rng() * 54,
            phase: rng() * Math.PI * 2,
            speed: 0.22 + rng() * 0.14,
            flapPhase: rng() * Math.PI * 2,
            scale: 1.3 + rng() * 0.4,
          });
        }
      }

      // 2. Himalayan Yaks & High-Altitude Eagles
      for (let vi = 0; vi < villages.length; vi++) {
        const v = villages[vi];
        if (v.belt !== 'himalaya') continue;
        const rng = createRng(hashString('yak::' + v.id));
        for (let i = 0; i < qf.yakPerVillage; i++) {
          const ang = rng() * Math.PI * 2;
          const distR = 26 + rng() * 26;
          yaks.push({
            cx: v.x + Math.cos(ang) * distR,
            cz: v.z + Math.sin(ang) * distR,
            orbitX: 10 + rng() * 14,
            orbitZ: 8 + rng() * 12,
            phase: rng() * Math.PI * 2,
            speed: 0.08 + rng() * 0.05,
            scale: 1.35 + rng() * 0.24,
            color: pick(PALETTE.yakBody, rng),
          });
        }
      }

      for (let ci = 0; ci < cities.length; ci++) {
        const c = cities[ci];
        if (String(c.belt).toLowerCase().indexOf('himal') === -1) continue;
        const rng = createRng(hashString('heagle::' + c.id));
        eagles.push({
          cx: c.x + (rng() - 0.5) * 160,
          cz: c.z + (rng() - 0.5) * 160,
          orbitX: 140 + rng() * 120,
          orbitZ: 110 + rng() * 100,
          alt: 95 + rng() * 65,
          phase: rng() * Math.PI * 2,
          speed: 0.2 + rng() * 0.12,
          flapPhase: rng() * Math.PI * 2,
          scale: 1.45 + rng() * 0.35,
        });
      }

      // 3. Walking Townsfolk NPCs in all 56 City Chowks
      let cityNpcCount = 0;
      for (let ci = 0; ci < cities.length; ci++) {
        const c = cities[ci];
        const rng = createRng(hashString('cnpc::' + c.id));
        const bonus = c.tier === 1 ? 2 : (c.tier === 2 ? 1 : 0);
        const count = qf.npcCity + bonus;
        const roam = clamp((c.radius || 160) * 0.26, 26, 78);

        for (let i = 0; i < count; i++) {
          npcs.push({
            cx: c.x + (rng() - 0.5) * roam,
            cz: c.z + (rng() - 0.5) * roam,
            orbitX: 12 + rng() * 24,
            orbitZ: 10 + rng() * 20,
            phase: rng() * Math.PI * 2,
            speed: 0.35 + rng() * 0.22,
            bobPhase: rng() * Math.PI * 2,
            scale: 1.55 + rng() * 0.22,
            torsoColor: pick(PALETTE.npcTunic, rng),
            legColor: pick(PALETTE.npcPants, rng),
            skinColor: pick(PALETTE.npcSkin, rng),
          });
          cityNpcCount++;
        }
      }

      // 4. Walking Villagers in all 172 Outer Villages (reads Part C registry!)
      let villageNpcCount = 0;
      for (let vi = 0; vi < villages.length; vi++) {
        const v = villages[vi];
        const rng = createRng(hashString('vnpc::' + v.id));
        for (let i = 0; i < qf.npcVillage; i++) {
          npcs.push({
            cx: v.x + (rng() - 0.5) * 14,
            cz: v.z + (rng() - 0.5) * 14,
            orbitX: 8 + rng() * 14,
            orbitZ: 8 + rng() * 12,
            phase: rng() * Math.PI * 2,
            speed: 0.28 + rng() * 0.18,
            bobPhase: rng() * Math.PI * 2,
            scale: 1.5 + rng() * 0.2,
            torsoColor: pick(PALETTE.npcTunic, rng),
            legColor: pick(PALETTE.npcPants, rng),
            skinColor: pick(PALETTE.npcSkin, rng),
          });
          villageNpcCount++;
        }
      }

      stats = {
        rhinos: rhinos.length,
        tigers: tigers.length,
        elephants: elephants.length,
        deer: deer.length,
        yaks: yaks.length,
        eagles: eagles.length,
        npcs: npcs.length,
        cityNpcs: cityNpcCount,
        villageNpcs: villageNpcCount,
      };
    }

    /* -----------------------------------------------------------------------
     * 4b. Mesh Construction (One InstancedMesh per Anatomical Part)
     * ----------------------------------------------------------------------- */

    function buildMeshes() {
      disposeGroup(root);

      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 7);
      const coneGeo = new THREE.ConeGeometry(0.45, 1, 6);

      const matAnimal = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
      const matHorn = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.08 });
      const matDark = new THREE.MeshStandardMaterial({ color: PALETTE.tigerStripe, roughness: 0.9, metalness: 0.0 });
      const matEagle = new THREE.MeshStandardMaterial({ color: PALETTE.eagleWing[0], roughness: 0.85, metalness: 0.02 });
      const matNpc = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.04 });

      // Rhinos
      rhinoMeshes.body = makeInstanced(THREE, boxGeo, matAnimal, rhinos.length, 'wl-rhino-body', true, true);
      rhinoMeshes.head = makeInstanced(THREE, boxGeo, matAnimal, rhinos.length, 'wl-rhino-head', false, false);
      rhinoMeshes.horn = makeInstanced(THREE, coneGeo, matHorn, rhinos.length, 'wl-rhino-horn', false, false);
      if (rhinoMeshes.body) {
        applyColors(THREE, rhinoMeshes.body, rhinos.map(function (r) { return r.color; }));
        applyColors(THREE, rhinoMeshes.head, rhinos.map(function (r) { return r.color; }));
        applyColors(THREE, rhinoMeshes.horn, rhinos.map(function () { return PALETTE.rhinoHorn; }));
        root.add(rhinoMeshes.body);
        root.add(rhinoMeshes.head);
        root.add(rhinoMeshes.horn);
      }

      // Bengal Tigers
      tigerMeshes.body = makeInstanced(THREE, boxGeo, matAnimal, tigers.length, 'wl-tiger-body', true, true);
      tigerMeshes.head = makeInstanced(THREE, boxGeo, matAnimal, tigers.length, 'wl-tiger-head', false, false);
      tigerMeshes.stripe = makeInstanced(THREE, boxGeo, matDark, tigers.length, 'wl-tiger-stripe', false, false);
      if (tigerMeshes.body) {
        applyColors(THREE, tigerMeshes.body, tigers.map(function (t) { return t.color; }));
        applyColors(THREE, tigerMeshes.head, tigers.map(function (t) { return t.color; }));
        root.add(tigerMeshes.body);
        root.add(tigerMeshes.head);
        root.add(tigerMeshes.stripe);
      }

      // Asian Elephants
      elephantMeshes.body = makeInstanced(THREE, boxGeo, matAnimal, elephants.length, 'wl-elephant-body', true, true);
      elephantMeshes.head = makeInstanced(THREE, boxGeo, matAnimal, elephants.length, 'wl-elephant-head', false, false);
      elephantMeshes.trunk = makeInstanced(THREE, cylGeo, matAnimal, elephants.length, 'wl-elephant-trunk', false, false);
      elephantMeshes.ears = makeInstanced(THREE, boxGeo, matAnimal, elephants.length, 'wl-elephant-ears', false, false);
      if (elephantMeshes.body) {
        const eCols = elephants.map(function (e) { return e.color; });
        applyColors(THREE, elephantMeshes.body, eCols);
        applyColors(THREE, elephantMeshes.head, eCols);
        applyColors(THREE, elephantMeshes.trunk, eCols);
        applyColors(THREE, elephantMeshes.ears, eCols);
        root.add(elephantMeshes.body);
        root.add(elephantMeshes.head);
        root.add(elephantMeshes.trunk);
        root.add(elephantMeshes.ears);
      }

      // Spotted Deer
      deerMeshes.body = makeInstanced(THREE, boxGeo, matAnimal, deer.length, 'wl-deer-body', true, true);
      deerMeshes.head = makeInstanced(THREE, boxGeo, matAnimal, deer.length, 'wl-deer-head', false, false);
      if (deerMeshes.body) {
        const dCols = deer.map(function (d) { return d.color; });
        applyColors(THREE, deerMeshes.body, dCols);
        applyColors(THREE, deerMeshes.head, dCols);
        root.add(deerMeshes.body);
        root.add(deerMeshes.head);
      }

      // Himalayan Yaks
      yakMeshes.body = makeInstanced(THREE, boxGeo, matAnimal, yaks.length, 'wl-yak-body', true, true);
      yakMeshes.head = makeInstanced(THREE, boxGeo, matAnimal, yaks.length, 'wl-yak-head', false, false);
      yakMeshes.horn = makeInstanced(THREE, boxGeo, matHorn, yaks.length, 'wl-yak-horn', false, false);
      if (yakMeshes.body) {
        const yCols = yaks.map(function (y) { return y.color; });
        applyColors(THREE, yakMeshes.body, yCols);
        applyColors(THREE, yakMeshes.head, yCols);
        applyColors(THREE, yakMeshes.horn, yaks.map(function () { return PALETTE.yakHorn; }));
        root.add(yakMeshes.body);
        root.add(yakMeshes.head);
        root.add(yakMeshes.horn);
      }

      // Soaring Eagles
      eagleMeshes.body = makeInstanced(THREE, boxGeo, matEagle, eagles.length, 'wl-eagle-body', false, false);
      eagleMeshes.wingL = makeInstanced(THREE, boxGeo, matEagle, eagles.length, 'wl-eagle-wing-l', false, false);
      eagleMeshes.wingR = makeInstanced(THREE, boxGeo, matEagle, eagles.length, 'wl-eagle-wing-r', false, false);
      if (eagleMeshes.body) {
        root.add(eagleMeshes.body);
        root.add(eagleMeshes.wingL);
        root.add(eagleMeshes.wingR);
      }

      // Walking Townsfolk NPCs
      npcMeshes.torso = makeInstanced(THREE, boxGeo, matNpc, npcs.length, 'npc-torso', true, true);
      npcMeshes.legs = makeInstanced(THREE, boxGeo, matNpc, npcs.length, 'npc-legs', false, true);
      npcMeshes.head = makeInstanced(THREE, boxGeo, matNpc, npcs.length, 'npc-head', false, false);
      if (npcMeshes.torso) {
        applyColors(THREE, npcMeshes.torso, npcs.map(function (n) { return n.torsoColor; }));
        applyColors(THREE, npcMeshes.legs, npcs.map(function (n) { return n.legColor; }));
        applyColors(THREE, npcMeshes.head, npcs.map(function (n) { return n.skinColor; }));
        root.add(npcMeshes.torso);
        root.add(npcMeshes.legs);
        root.add(npcMeshes.head);
      }
    }

    /* -----------------------------------------------------------------------
     * 4c. Zero-GC Per-Frame Transform Updater
     * ----------------------------------------------------------------------- */

    function setInst(mesh, idx, x, y, z, rx, ry, rz, sx, sy, sz) {
      if (!mesh) return;
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    }

    function markDirty(mesh) {
      if (mesh && mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    }

    function updateTransforms(t) {
      const npcPace = dayFactor < 0.28 ? 0.38 : 1.0;

      // Rhinos
      for (let i = 0; i < rhinos.length; i++) {
        const a = rhinos[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const y = getGroundY(x, z, 0);
        const s = a.scale;

        setInst(rhinoMeshes.body, i, x, y + 1.05 * s, z, 0, yaw, 0, 1.5 * s, 1.5 * s, 3.0 * s);
        setInst(rhinoMeshes.head, i, x + sin * 1.75 * s, y + 1.15 * s, z + cos * 1.75 * s, 0, yaw, 0, 0.95 * s, 0.95 * s, 1.1 * s);
        setInst(rhinoMeshes.horn, i, x + sin * 2.25 * s, y + 1.65 * s, z + cos * 2.25 * s, 0.25, yaw, 0, 0.38 * s, 0.65 * s, 0.38 * s);
      }
      markDirty(rhinoMeshes.body);
      markDirty(rhinoMeshes.head);
      markDirty(rhinoMeshes.horn);

      // Tigers
      for (let i = 0; i < tigers.length; i++) {
        const a = tigers[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const y = getGroundY(x, z, 0);
        const s = a.scale;

        setInst(tigerMeshes.body, i, x, y + 0.72 * s, z, 0, yaw, 0, 0.72 * s, 0.72 * s, 2.2 * s);
        setInst(tigerMeshes.head, i, x + sin * 1.25 * s, y + 0.9 * s, z + cos * 1.25 * s, 0, yaw, 0, 0.62 * s, 0.56 * s, 0.62 * s);
        setInst(tigerMeshes.stripe, i, x, y + 1.12 * s, z, 0, yaw, 0, 0.76 * s, 0.16 * s, 1.35 * s);
      }
      markDirty(tigerMeshes.body);
      markDirty(tigerMeshes.head);
      markDirty(tigerMeshes.stripe);

      // Asian Elephants
      for (let i = 0; i < elephants.length; i++) {
        const a = elephants[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const y = getGroundY(x, z, 0);
        const s = a.scale;
        const sway = Math.sin(t * 1.8 + a.phase) * 0.12;

        setInst(elephantMeshes.body, i, x, y + 1.45 * s, z, 0, yaw, 0, 1.85 * s, 1.85 * s, 3.2 * s);
        setInst(elephantMeshes.head, i, x + sin * 1.75 * s, y + 1.8 * s, z + cos * 1.75 * s, 0, yaw, 0, 1.28 * s, 1.28 * s, 1.25 * s);
        setInst(elephantMeshes.trunk, i, x + sin * 2.4 * s, y + 1.15 * s, z + cos * 2.4 * s, 0.35 + sway, yaw, 0, 0.42 * s, 1.45 * s, 0.42 * s);
        setInst(elephantMeshes.ears, i, x + sin * 1.55 * s, y + 1.9 * s, z + cos * 1.55 * s, 0, yaw, 0, 2.35 * s, 1.15 * s, 0.25 * s);
      }
      markDirty(elephantMeshes.body);
      markDirty(elephantMeshes.head);
      markDirty(elephantMeshes.trunk);
      markDirty(elephantMeshes.ears);

      // Spotted Deer
      for (let i = 0; i < deer.length; i++) {
        const a = deer[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const y = getGroundY(x, z, 0);
        const hop = Math.abs(Math.sin(t * 5.2 + a.phase)) * 0.22;
        const s = a.scale;

        setInst(deerMeshes.body, i, x, y + 0.72 * s + hop, z, 0, yaw, 0, 0.56 * s, 0.58 * s, 1.45 * s);
        setInst(deerMeshes.head, i, x + sin * 0.78 * s, y + 1.2 * s + hop, z + cos * 0.78 * s, 0, yaw, 0, 0.36 * s, 0.42 * s, 0.46 * s);
      }
      markDirty(deerMeshes.body);
      markDirty(deerMeshes.head);

      // Himalayan Yaks
      for (let i = 0; i < yaks.length; i++) {
        const a = yaks[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const sin = Math.sin(yaw);
        const cos = Math.cos(yaw);
        const y = getGroundY(x, z, 0);
        const s = a.scale;

        setInst(yakMeshes.body, i, x, y + 0.95 * s, z, 0, yaw, 0, 1.15 * s, 1.25 * s, 2.25 * s);
        setInst(yakMeshes.head, i, x + sin * 1.25 * s, y + 1.15 * s, z + cos * 1.25 * s, 0, yaw, 0, 0.78 * s, 0.72 * s, 0.78 * s);
        setInst(yakMeshes.horn, i, x + sin * 1.38 * s, y + 1.56 * s, z + cos * 1.38 * s, 0, yaw, 0, 1.35 * s, 0.16 * s, 0.16 * s);
      }
      markDirty(yakMeshes.body);
      markDirty(yakMeshes.head);
      markDirty(yakMeshes.horn);

      // Soaring Eagles
      for (let i = 0; i < eagles.length; i++) {
        const a = eagles[i];
        const ang = a.phase + t * a.speed;
        const x = a.cx + Math.cos(ang) * a.orbitX;
        const z = a.cz + Math.sin(ang) * a.orbitZ;
        const dx = -Math.sin(ang) * a.orbitX;
        const dz = Math.cos(ang) * a.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const y = getGroundY(a.cx, a.cz, 0) + a.alt * (dayFactor < 0.25 ? 0.68 : 1.0);
        const flap = Math.sin(t * 4.5 + a.flapPhase) * 0.32;
        const s = a.scale;

        setInst(eagleMeshes.body, i, x, y, z, 0, yaw, 0, 0.52 * s, 0.36 * s, 1.6 * s);
        setInst(eagleMeshes.wingL, i, x - cos * 1.45 * s, y + flap * 0.6, z + sin * 1.45 * s, 0, yaw, flap, 2.4 * s, 0.14 * s, 0.85 * s);
        setInst(eagleMeshes.wingR, i, x + cos * 1.45 * s, y + flap * 0.6, z - sin * 1.45 * s, 0, yaw, -flap, 2.4 * s, 0.14 * s, 0.85 * s);
      }
      markDirty(eagleMeshes.body);
      markDirty(eagleMeshes.wingL);
      markDirty(eagleMeshes.wingR);

      // Walking Townsfolk NPCs
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        const ang = n.phase + t * n.speed * npcPace;
        const x = n.cx + Math.cos(ang) * n.orbitX;
        const z = n.cz + Math.sin(ang) * n.orbitZ;
        const dx = -Math.sin(ang) * n.orbitX;
        const dz = Math.cos(ang) * n.orbitZ;
        const yaw = Math.atan2(dx, dz);
        const y = getGroundY(x, z, 0);
        const bob = Math.abs(Math.sin(t * 6.0 * npcPace + n.bobPhase)) * 0.14;
        const s = n.scale;

        setInst(npcMeshes.legs, i, x, y + 0.48 * s, z, 0, yaw, 0, 0.42 * s, 0.92 * s, 0.32 * s);
        setInst(npcMeshes.torso, i, x, y + 1.24 * s + bob, z, 0, yaw, 0, 0.52 * s, 0.68 * s, 0.34 * s);
        setInst(npcMeshes.head, i, x, y + 1.82 * s + bob, z, 0, yaw, 0, 0.34 * s, 0.34 * s, 0.34 * s);
      }
      markDirty(npcMeshes.legs);
      markDirty(npcMeshes.torso);
      markDirty(npcMeshes.head);
    }

    /* -----------------------------------------------------------------------
     * 4d. Lifecycle Controls
     * ----------------------------------------------------------------------- */

    function rebuild() {
      populateActors();
      buildMeshes();
      updateTransforms(animTime);
      root.visible = visibleFlag;

      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('wildlife:ready', Object.assign({}, stats));
      }
      return stats;
    }

    function update(dt) {
      if (!visibleFlag) return;
      animTime += clamp(safeNum(dt, 0.016), 0.001, 0.05);
      updateTransforms(animTime);
    }

    function setQuality(q) {
      if (!q || q === currentQuality) return;
      currentQuality = q;
      rebuild();
    }

    function setVisible(show) {
      visibleFlag = !!show;
      root.visible = visibleFlag;
      return visibleFlag;
    }

    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on('engine3d:qualityChanged', function (payload) {
        if (payload && payload.quality) setQuality(payload.quality);
      });
      WORLD.hooks.on('environment:timeChanged', function (payload) {
        if (payload && typeof payload.dayFactor === 'number') {
          dayFactor = clamp(payload.dayFactor, 0, 1);
        }
      });
      WORLD.hooks.on('villages:ready', function () {
        // Re-sync yaks & village NPCs once Part C finishes placing villages
        rebuild();
      });
    }

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setQuality: setQuality,
      setVisible: setVisible,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/wildlifeAndNpcs3d', sys);
    return sys;
  }

  WORLD.wildlifeAndNpcs3dFactory = createWildlifeAndNpcs3D;
  /* __CBP_INSERT__ */
})(window);
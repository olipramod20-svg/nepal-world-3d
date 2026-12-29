/**
 * Nepal World 3D — 172+ Outer District Villages & Region-Authentic Architecture
 * (js/world/villages3d.js)
 * Phase 4 Part C / 200+
 *
 * Populates every named outer village listed in `city.villages` across all
 * 56 cities (172 total named villages: 23 Himalaya, 86 Mid-Hills, 63 Terai)
 * with terrain-aware, river/jungle-avoiding spatial placement and three
 * culturally authentic Nepali vernacular building systems:
 *
 *   1. HIMALAYA (Sherpa / Tibetan Stone Villages):
 *      - Thick dry-stone flat-roof homes with dark timber parapet trim
 *      - Rooftop stacked firewood & stone chimney flues
 *      - Carved Mani prayer walls & livestock stone corrals (yak pens)
 *      - Tall vertical prayer-flag poles (dhvaja) with gentle wind sway
 *
 *   2. MID-HILLS (Rato Mato & Slate/Tin Courtyard Villages):
 *      - 2-story houses: red-ochre (rato mato) lower wall + whitewash upper
 *      - Dark timber mid-belt & covered front veranda (pali / pidi)
 *      - Dual-slope gable roofs in dark slate, weathered tin, or red/blue CGI
 *      - Earthen courtyard (angan) & woven bamboo grain storage bins (bhakari)
 *
 *   3. TERAI (Plains Courtyard & Thatch Villages):
 *      - Mud-plaster single-story homes on raised clay plinths (ota)
 *      - Broad sun-shading thatch or corrugated tin gable roofs
 *      - Hand-pump water wells (kal) on concrete aprons
 *      - Open timber ox-cart / livestock shade sheds & mango shade trees
 *
 *   4. SHARED CIVIC HEART & CONNECTING TRAILS:
 *      - Central stone chautara / community water tap + shade peepal tree
 *      - Village wooden bench & dusk-to-dawn solar lamp post
 *      - Curved, terrain-following village foot trail back to parent city
 *
 * Smart Design Choices:
 *   - Spatial clearance engine avoids rivers, core jungles, city centers,
 *     and neighboring villages via deterministic angular/radial spiraling.
 *   - Exposes `getVillages()` & `findNearestVillage(x, z)` so the Phase 4D
 *     playable traveler and Phase 4E NPC/wildlife systems share one truth.
 *   - Pure InstancedMesh batching (~35 draw calls for all 172 villages)
 *     keeping 60 FPS smooth on Lenovo i5 integrated GPUs & Android phones.
 *   - Automatic day/night window & lamp glow via WORLD.hooks.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/villages3d.js');
  }

  /* =========================================================================
   * 1. Deterministic PRNG & Spatial Math Helpers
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

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function dist2D(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function pointToSegDist2D(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) return dist2D(px, pz, ax, az);
    const t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
    return dist2D(px, pz, ax + abx * t, az + abz * t);
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function toWorldY(meters) {
    const eng = WORLD.api && typeof WORLD.api.getSystem === 'function' ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (eng && typeof eng.getScaleY === 'function') return eng.getScaleY(meters);
    return (meters - 60) * 0.048;
  }

  function safeElevation(terrain, x, z, fallback) {
    if (WORLD.api && typeof WORLD.api.getElevationAt === 'function') {
      const m = WORLD.api.getElevationAt(x, z);
      if (isFiniteNum(m)) return toWorldY(m);
    }
    if (WORLD.api && typeof WORLD.api.getElevation === 'function') {
      const m = WORLD.api.getElevation(x, z);
      if (isFiniteNum(m)) return toWorldY(m);
    }
    if (terrain && typeof terrain.getHeight === 'function') {
      const h = terrain.getHeight(x, z);
      if (isFiniteNum(h)) return h;
    }
    return isFiniteNum(fallback) ? toWorldY(fallback) : 0;
  }

  function estimateSlope(terrain, x, z, fallback) {
    const step = 10;
    const hL = safeElevation(terrain, x - step, z, fallback);
    const hR = safeElevation(terrain, x + step, z, fallback);
    const hD = safeElevation(terrain, x, z - step, fallback);
    const hU = safeElevation(terrain, x, z + step, fallback);
    const dx = (hR - hL) / (step * 2);
    const dz = (hU - hD) / (step * 2);
    return Math.sqrt(dx * dx + dz * dz);
  }

  /* =========================================================================
   * 2. Spatial Clearance & River/Jungle Avoidance
   * ========================================================================= */

  function distanceToNearestRiver(x, z, rivers) {
    let minD = Infinity;
    for (let i = 0; i < rivers.length; i++) {
      const pts = rivers[i].points;
      if (!pts || pts.length < 2) continue;
      for (let j = 0; j < pts.length - 1; j++) {
        const d = pointToSegDist2D(
          x, z,
          pts[j][0], pts[j][1],
          pts[j + 1][0], pts[j + 1][1]
        );
        if (d < minD) minD = d;
      }
    }
    return minD;
  }

  function isInsideJungle(x, z, jungles, pad) {
    const margin = pad || 45;
    for (let i = 0; i < jungles.length; i++) {
      const j = jungles[i];
      const rx = (j.rx || 300) + margin;
      const rz = (j.rz || 200) + margin;
      const nx = (x - j.x) / rx;
      const nz = (z - j.z) / rz;
      if (nx * nx + nz * nz < 0.88) return true;
    }
    return false;
  }

  function isTooCloseToCity(x, z, cities, ownerCityId) {
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const r = c.radius || 180;
      const minGap = c.id === ownerCityId ? r * 1.16 : r * 1.08;
      if (dist2D(x, z, c.x, c.z) < minGap) return true;
    }
    return false;
  }

  function isTooCloseToVillage(x, z, placedVillages, minDist) {
    for (let i = 0; i < placedVillages.length; i++) {
      if (dist2D(x, z, placedVillages[i].x, placedVillages[i].z) < minDist) {
        return true;
      }
    }
    return false;
  }

  function normalizeBelt(city) {
    const b = String(city && city.belt || '').toLowerCase();
    if (b.indexOf('himal') !== -1 || b.indexOf('mountain') !== -1) return 'himalaya';
    if (b.indexOf('terai') !== -1 || b.indexOf('plain') !== -1) return 'terai';
    return 'mid-hills';
  }

  function findValidVillageSite(city, villageName, index, count, context) {
    const rng = createRng(hashString(city.id + '::' + villageName + '::' + index));
    const halfW = (WORLD.constants && WORLD.constants.HALF_WIDTH) ? WORLD.constants.HALF_WIDTH : 8192;
    const halfH = (WORLD.constants && WORLD.constants.HALF_HEIGHT) ? WORLD.constants.HALF_HEIGHT : 4096;
    const maxW = halfW - 220;
    const maxH = halfH - 220;

    const baseR = (city.radius || 180) * (1.42 + rng() * 0.42);
    const baseAngle = ((index / Math.max(1, count)) * Math.PI * 2) + (rng() - 0.5) * 0.55;
    const riverClearance = city.belt === 'terai' ? 115 : 88;
    const minVillageGap = city.tier === 1 ? 155 : 132;

    for (let attempt = 0; attempt < 26; attempt++) {
      const ringBoost = Math.floor(attempt / 6) * 78;
      const angle = baseAngle + attempt * 0.48;
      const r = baseR + ringBoost;
      const cx = clamp(city.x + Math.cos(angle) * r, -maxW, maxW);
      const cz = clamp(city.z + Math.sin(angle) * r, -maxH, maxH);

      if (distanceToNearestRiver(cx, cz, context.rivers) < riverClearance) continue;
      if (isInsideJungle(cx, cz, context.jungles, 32)) continue;
      if (isTooCloseToCity(cx, cz, context.cities, city.id)) continue;
      if (isTooCloseToVillage(cx, cz, context.placed, minVillageGap)) continue;

      return { x: cx, z: cz, angle: angle, distFromCity: r, rng: rng };
    }

    // Guaranteed fallback outside parent city core
    const fallbackAngle = baseAngle + 0.25;
    const fallbackR = (city.radius || 180) * 1.48 + index * 24;
    return {
      x: clamp(city.x + Math.cos(fallbackAngle) * fallbackR, -maxW, maxW),
      z: clamp(city.z + Math.sin(fallbackAngle) * fallbackR, -maxH, maxH),
      angle: fallbackAngle,
      distFromCity: fallbackR,
      rng: rng,
    };
  }

  /* =========================================================================
   * 3. Transform Collector & InstancedMesh Batch Builder
   * ========================================================================= */

  function createBucket() {
    return { mats: [], cols: [] };
  }

  function pushTransform(bucket, dummy, x, y, z, rx, ry, rz, sx, sy, sz, colorHex) {
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx || 0, ry || 0, rz || 0);
    dummy.scale.set(
      sx !== undefined ? sx : 1,
      sy !== undefined ? sy : 1,
      sz !== undefined ? sz : 1
    );
    dummy.updateMatrix();
    bucket.mats.push(dummy.matrix.clone());
    if (colorHex !== undefined && colorHex !== null) {
      bucket.cols.push(colorHex);
    }
  }

  function buildInstanced(THREE, bucket, geometry, material, name, castShadow, receiveShadow) {
    const count = bucket.mats.length;
    if (!count) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name || 'village-inst';
    mesh.castShadow = !!castShadow;
    mesh.receiveShadow = !!receiveShadow;
    const hasColors = bucket.cols.length === count;
    const c = hasColors ? new THREE.Color() : null;
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, bucket.mats[i]);
      if (hasColors) {
        c.setHex(bucket.cols[i]);
        if (typeof mesh.setColorAt === 'function') {
          mesh.setColorAt(i, c);
        }
      }
    }
    if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
    if (hasColors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return mesh;
  }

  function disposeGroup(group) {
    if (!group) return;
    const toRemove = group.children ? group.children.slice() : [];
    for (let i = 0; i < toRemove.length; i++) {
      const child = toRemove[i];
      if (child.geometry && typeof child.geometry.dispose === 'function') {
        child.geometry.dispose();
      }
      if (child.material) {
        if (Array.isArray(child.material)) {
          for (let m = 0; m < child.material.length; m++) {
            if (child.material[m] && typeof child.material[m].dispose === 'function') {
              child.material[m].dispose();
            }
          }
        } else if (typeof child.material.dispose === 'function') {
          child.material.dispose();
        }
      }
      group.remove(child);
    }
  }

  /* =========================================================================
   * 4. Shared Nepali Vernacular Palettes
   * ========================================================================= */

  const PALETTE = {
    // Himalaya
    himalStone: [0x8b867f, 0x7a756f, 0x999288, 0x6f6a64],
    himalTimber: [0x4c3626, 0x5d4030, 0x3f2b1e],
    himalMani: [0xa6a19a, 0x948e86, 0xb2aca2],
    prayerFlags: [0x2b6cb0, 0xf7fafc, 0xc53030, 0x2f855a, 0xd69e2e],

    // Mid-Hills
    ratoMato: [0x9e472d, 0xa84e32, 0x8f3f28, 0xb05737],
    whiteWash: [0xede7dc, 0xe5dfd2, 0xf2eee5, 0xded6c8],
    hillRoofSlate: [0x4d545c, 0x3e444b, 0x5b6269],
    hillRoofTin: [0x2f5f8f, 0x9b3329, 0x7c858c, 0x416e54],
    bambooBin: [0xc4a46a, 0xb49154],

    // Terai
    teraiWall: [0xe6d3b3, 0xdcc49c, 0xefe3ce, 0xcfae82],
    teraiThatch: [0xb9975b, 0xa8864a, 0xc5a56a],
    teraiTin: [0x7e888f, 0x3f6e8d, 0x8e4234],

    // Shared civic & nature
    courtyard: {
      'himalaya': 0x8c877f,
      'mid-hills': 0x9c6e4b,
      'terai': 0xc6a97f,
    },
    trail: {
      'himalaya': 0x999289,
      'mid-hills': 0xa46c47,
      'terai': 0xc9ab80,
    },
    peepalLeaf: [0x2f6b33, 0x3b7d39, 0x275a2b, 0x488a3e],
    mangoLeaf: [0x2c6e2f, 0x377a32, 0x43873a],
    pineLeaf: [0x244c3c, 0x2e5b44, 0x1f3f32],
    trunk: 0x594230,
    metalDark: 0x3a4046,
    concrete: 0xa7abae,
    firewood: 0x6b4b32,
  };

  function pick(arr, rng) {
    return arr[Math.floor(rng() * arr.length) % arr.length];
  }

  /* =========================================================================
   * 5. Main System Factory
   * ========================================================================= */

  function createVillages3D(options) {
    const opts = options || {};
    const THREE = opts.THREE || global.THREE;
    if (!THREE) {
      throw new Error('THREE.js required for js/world/villages3d.js');
    }

    const scene = opts.scene || (WORLD.api.getSystem && WORLD.api.getSystem('graphics/engine3d')
      ? WORLD.api.getSystem('graphics/engine3d').scene
      : null);

    const root = new THREE.Group();
    root.name = 'villages-3d-root';
    if (scene && typeof scene.add === 'function') {
      scene.add(root);
    }

    let currentQuality = opts.quality || 'medium';
    let visibleFlag = true;
    let placedVillages = [];
    let prayerFlagMesh = null;
    let windowMat = null;
    let lampGlowMat = null;
    let animTime = 0;

    let stats = {
      villages: 0,
      himalayaVillages: 0,
      midHillsVillages: 0,
      teraiVillages: 0,
      houses: 0,
      verandas: 0,
      courtyards: 0,
      maniWalls: 0,
      yakPens: 0,
      firewoodStacks: 0,
      grainBins: 0,
      waterPumps: 0,
      oxSheds: 0,
      chautaras: 0,
      lampPosts: 0,
      prayerFlags: 0,
      shadeTrees: 0,
      trailSegments: 0,
    };

    function getTerrainSystem() {
      return WORLD.api.getSystem ? WORLD.api.getSystem('world/terrain3d') : null;
    }

    function densityForQuality(q) {
      if (q === 'low') return { houseScale: 0.55, props: false, trailStep: 28 };
      if (q === 'high') return { houseScale: 1.25, props: true, trailStep: 15 };
      return { houseScale: 1.0, props: true, trailStep: 20 };
    }

    function createBuckets() {
      return {
        // Structural walls & roofs
        himalWall: createBucket(),
        himalTrim: createBucket(),
        chimney: createBucket(),
        maniWall: createBucket(),
        yakFence: createBucket(),
        firewood: createBucket(),
        prayerPole: createBucket(),
        prayerBanner: createBucket(),

        hillBase: createBucket(),
        hillUpper: createBucket(),
        hillBelt: createBucket(),
        hillRoof: createBucket(),
        verandaPost: createBucket(),
        verandaRoof: createBucket(),
        grainBin: createBucket(),

        teraiWall: createBucket(),
        teraiPlinth: createBucket(),
        teraiRoof: createBucket(),
        pumpBase: createBucket(),
        pumpBody: createBucket(),
        oxRoof: createBucket(),
        oxPost: createBucket(),

        // Shared civic, lights, windows, trees & trails
        courtyard: createBucket(),
        windowPane: createBucket(),
        door: createBucket(),
        chautara: createBucket(),
        bench: createBucket(),
        lampPole: createBucket(),
        lampGlow: createBucket(),
        trunk: createBucket(),
        canopy: createBucket(),
        pine: createBucket(),
        trail: createBucket(),
        signPost: createBucket(),
        signBoard: createBucket(),
      };
    }

    /* -----------------------------------------------------------------------
     * 5a. Architecture Builders per Belt
     * ----------------------------------------------------------------------- */

    function addHimalayaHouse(b, dummy, x, y, z, yaw, scale, rng) {
      const w = (7.2 + rng() * 3.0) * scale;
      const d = (5.4 + rng() * 2.1) * scale;
      const h = (4.6 + rng() * 1.4) * scale;
      const wallCol = pick(PALETTE.himalStone, rng);
      const trimCol = pick(PALETTE.himalTimber, rng);

      // Thick stone body sunk slightly to seal against mountain slopes
      pushTransform(b.himalWall, dummy, x, y + h * 0.5 - 1.2, z, 0, yaw, 0, w, h + 2.4, d, wallCol);
      // Dark timber roof parapet trim
      pushTransform(b.himalTrim, dummy, x, y + h + 0.25, z, 0, yaw, 0, w + 0.55, 0.55, d + 0.55, trimCol);
      // Small stone chimney flue
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const chX = x + cos * (w * 0.26) - sin * (d * 0.22);
      const chZ = z + sin * (w * 0.26) + cos * (d * 0.22);
      pushTransform(b.chimney, dummy, chX, y + h + 1.15, chZ, 0, yaw, 0, 0.85, 2.0, 0.85, 0x625d57);

      // Wooden front door
      const dX = x - sin * (d * 0.5 + 0.06);
      const dZ = z + cos * (d * 0.5 + 0.06);
      pushTransform(b.door, dummy, dX, y + 1.05, dZ, 0, yaw, 0, 1.1, 2.1, 0.16, 0x452d1d);

      // Twin glowing wooden-framed windows (front facade)
      for (let side = -1; side <= 1; side += 2) {
        const wx = x + cos * (side * w * 0.24) - sin * (d * 0.5 + 0.08);
        const wz = z + sin * (side * w * 0.24) + cos * (d * 0.5 + 0.08);
        pushTransform(b.windowPane, dummy, wx, y + h * 0.62, wz, 0, yaw, 0, 0.9, 0.95, 0.14, 0xffd27d);
      }

      // Rooftop stacked firewood pile (authentic Sherpa winter prep)
      if (rng() > 0.32) {
        const fx = x - cos * (w * 0.22) + sin * (d * 0.18);
        const fz = z - sin * (w * 0.22) - cos * (d * 0.18);
        pushTransform(b.firewood, dummy, fx, y + h + 0.72, fz, 0, yaw, 0, 1.8, 0.62, 1.1, PALETTE.firewood);
        stats.firewoodStacks++;
      }
      stats.houses++;
    }

    function addMidHillsHouse(b, dummy, x, y, z, yaw, scale, rng) {
      const w = (7.4 + rng() * 2.8) * scale;
      const d = (5.0 + rng() * 1.9) * scale;
      const h1 = (2.7 + rng() * 0.4) * scale;
      const h2 = (2.3 + rng() * 0.45) * scale;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      const baseCol = pick(PALETTE.ratoMato, rng);
      const upperCol = pick(PALETTE.whiteWash, rng);
      const roofCol = rng() > 0.42 ? pick(PALETTE.hillRoofSlate, rng) : pick(PALETTE.hillRoofTin, rng);

      // Earthen courtyard (angan)
      pushTransform(b.courtyard, dummy, x - sin * (d * 0.9), y - 0.12, z + cos * (d * 0.9), 0, yaw, 0, w * 1.18, 0.32, d * 1.05, PALETTE.courtyard['mid-hills']);
      stats.courtyards++;

      // Story 1: Red-ochre rato mato base sunk for slope stability
      pushTransform(b.hillBase, dummy, x, y + h1 * 0.5 - 1.35, z, 0, yaw, 0, w, h1 + 2.7, d, baseCol);
      // Dark timber floor divider belt
      pushTransform(b.hillBelt, dummy, x, y + h1 + 0.08, z, 0, yaw, 0, w + 0.35, 0.24, d + 0.35, 0x4b3322);
      // Story 2: Lime-whitewashed upper story
      pushTransform(b.hillUpper, dummy, x, y + h1 + h2 * 0.5, z, 0, yaw, 0, w * 0.98, h2, d * 0.98, upperCol);

      // Dual-slope gable roof (two tilted panels for clean silhouette & low polys)
      const totalH = h1 + h2;
      const pitch = 0.42;
      const slopeW = (d * 0.62) / Math.cos(pitch);
      for (let side = -1; side <= 1; side += 2) {
        const off = side * d * 0.28;
        const rx = x - sin * off;
        const rz = z + cos * off;
        pushTransform(
          b.hillRoof,
          dummy,
          rx, y + totalH + 0.68, rz,
          side * pitch, yaw, 0,
          w + 1.05, 0.24, slopeW,
          roofCol
        );
      }

      // Covered front veranda (pali / pidi) with support posts
      const verOff = d * 0.5 + 0.95;
      const vx = x - sin * verOff;
      const vz = z + cos * verOff;
      pushTransform(b.verandaRoof, dummy, vx, y + h1 + 0.06, vz, 0.16, yaw, 0, w * 0.95, 0.16, 1.85, roofCol);
      for (let p = -1; p <= 1; p++) {
        const px = vx + cos * (p * w * 0.38) - sin * 0.72;
        const pz = vz + sin * (p * w * 0.38) + cos * 0.72;
        pushTransform(b.verandaPost, dummy, px, y + h1 * 0.5, pz, 0, yaw, 0, 0.2, h1, 0.2, 0x4b3322);
      }
      stats.verandas++;

      // Front doorway & upper-story carved windows
      const dx = x - sin * (d * 0.5 + 0.06);
      const dz = z + cos * (d * 0.5 + 0.06);
      pushTransform(b.door, dummy, dx, y + 1.05, dz, 0, yaw, 0, 1.12, 2.08, 0.14, 0x3e271a);
      for (let side = -1; side <= 1; side += 2) {
        const wx = x + cos * (side * w * 0.25) - sin * (d * 0.49 + 0.06);
        const wz = z + sin * (side * w * 0.25) + cos * (d * 0.49 + 0.06);
        pushTransform(b.windowPane, dummy, wx, y + h1 + h2 * 0.52, wz, 0, yaw, 0, 0.92, 0.88, 0.14, 0xffcc70);
      }

      // Woven bamboo grain storage bin (bhakari) beside house
      if (rng() > 0.48) {
        const bx = x + cos * (w * 0.62) + sin * (d * 0.15);
        const bz = z + sin * (w * 0.62) - cos * (d * 0.15);
        pushTransform(b.grainBin, dummy, bx, y + 1.0, bz, 0, rng() * Math.PI, 0, 1.05, 1.9, 1.05, pick(PALETTE.bambooBin, rng));
        stats.grainBins++;
      }

      stats.houses++;
    }

    function addTeraiHouse(b, dummy, x, y, z, yaw, scale, rng) {
      const w = (7.8 + rng() * 3.0) * scale;
      const d = (5.0 + rng() * 1.9) * scale;
      const h = (2.85 + rng() * 0.55) * scale;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);

      const wallCol = pick(PALETTE.teraiWall, rng);
      const roofCol = rng() > 0.32 ? pick(PALETTE.teraiThatch, rng) : pick(PALETTE.teraiTin, rng);

      // Raised clay plinth (ota) keeping house dry in monsoon
      pushTransform(b.teraiPlinth, dummy, x, y - 0.15, z, 0, yaw, 0, w + 1.4, 0.95, d + 2.2, 0xb8966b);
      // Courtyard apron
      pushTransform(b.courtyard, dummy, x - sin * (d * 0.95), y - 0.12, z + cos * (d * 0.95), 0, yaw, 0, w * 1.15, 0.25, d * 1.0, PALETTE.courtyard['terai']);
      stats.courtyards++;

      // Mud-plaster main walls
      pushTransform(b.teraiWall, dummy, x, y + h * 0.5 + 0.2, z, 0, yaw, 0, w, h, d, wallCol);

      // Broad sun-shading dual-slope thatch/tin roof
      const pitch = 0.48;
      const slopeW = (d * 0.72) / Math.cos(pitch);
      for (let side = -1; side <= 1; side += 2) {
        const off = side * d * 0.31;
        const rx = x - sin * off;
        const rz = z + cos * off;
        pushTransform(
          b.teraiRoof,
          dummy,
          rx, y + h + 0.95, rz,
          side * pitch, yaw, 0,
          w + 1.9, 0.28, slopeW,
          roofCol
        );
      }

      // Veranda wooden shade posts
      for (let p = -1; p <= 1; p += 2) {
        const px = x + cos * (p * w * 0.44) - sin * (d * 0.5 + 0.9);
        const pz = z + sin * (p * w * 0.44) + cos * (d * 0.5 + 0.9);
        pushTransform(b.verandaPost, dummy, px, y + h * 0.5 + 0.15, pz, 0, yaw, 0, 0.22, h, 0.22, 0x5c422c);
      }
      stats.verandas++;

      // Front door & glowing window
      const dx = x - sin * (d * 0.5 + 0.06);
      const dz = z + cos * (d * 0.5 + 0.06);
      pushTransform(b.door, dummy, dx, y + 1.25, dz, 0, yaw, 0, 1.15, 2.1, 0.14, 0x4c3422);
      const wx = x + cos * (w * 0.27) - sin * (d * 0.5 + 0.08);
      const wz = z + sin * (w * 0.27) + cos * (d * 0.5 + 0.08);
      pushTransform(b.windowPane, dummy, wx, y + 1.75, wz, 0, yaw, 0, 0.95, 0.85, 0.14, 0xffd27d);

      stats.houses++;
    }

    /* -----------------------------------------------------------------------
     * 5b. Belt-Specific Cultural Props & Village Heart
     * ----------------------------------------------------------------------- */

    function addHimalayaExtras(b, dummy, terrain, vx, vz, belt, rng) {
      // Mani prayer wall
      const ma = rng() * Math.PI * 2;
      const md = 13 + rng() * 11;
      const mx = vx + Math.cos(ma) * md;
      const mz = vz + Math.sin(ma) * md;
      const my = safeElevation(terrain, mx, mz, 0);
      pushTransform(b.maniWall, dummy, mx, my + 0.85, mz, 0, ma + Math.PI * 0.5, 0, 6.2, 1.75, 1.2, pick(PALETTE.himalMani, rng));
      stats.maniWalls++;

      // Yak / livestock stone corral
      const ya = ma + 2.1;
      const yd = 22 + rng() * 12;
      const yx = vx + Math.cos(ya) * yd;
      const yz = vz + Math.sin(ya) * yd;
      const yy = safeElevation(terrain, yx, yz, 0);
      const half = 4.6;
      for (let side = 0; side < 4; side++) {
        const sYaw = side * (Math.PI * 0.5);
        const ox = Math.sin(sYaw) * half;
        const oz = Math.cos(sYaw) * half;
        pushTransform(b.yakFence, dummy, yx + ox, yy + 0.65, yz + oz, 0, sYaw, 0, half * 2, 1.35, 0.45, 0x79746c);
      }
      stats.yakPens++;

      // Tall fluttering prayer-flag poles (dhvaja)
      const count = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < count; i++) {
        const pa = rng() * Math.PI * 2;
        const pd = 6 + rng() * 16;
        const px = vx + Math.cos(pa) * pd;
        const pz = vz + Math.sin(pa) * pd;
        const py = safeElevation(terrain, px, pz, 0);
        pushTransform(b.prayerPole, dummy, px, py + 4.2, pz, 0, 0, 0, 0.16, 8.6, 0.16, 0x5c4632);
        pushTransform(b.prayerBanner, dummy, px + 0.58, py + 5.8, pz, 0, rng() * Math.PI, 0, 1.05, 4.1, 0.08, pick(PALETTE.prayerFlags, rng));
        stats.prayerFlags++;
      }
      void belt;
    }

    function addTeraiExtras(b, dummy, terrain, vx, vz, rng) {
      // Hand-pump water well (kal) near the village heart
      const ha = rng() * Math.PI * 2;
      const hx = vx + Math.cos(ha) * 7.8;
      const hz = vz + Math.sin(ha) * 7.8;
      const hy = safeElevation(terrain, hx, hz, 0);
      pushTransform(b.pumpBase, dummy, hx, hy + 0.18, hz, 0, ha, 0, 2.2, 0.36, 2.2, PALETTE.concrete);
      pushTransform(b.pumpBody, dummy, hx, hy + 0.92, hz, 0, ha, 0, 0.28, 1.35, 0.28, 0x2c6b8e);
      stats.waterPumps++;

      // Open timber ox-cart / livestock shade shed
      const sa = ha + 2.3;
      const sd = 19 + rng() * 11;
      const sx = vx + Math.cos(sa) * sd;
      const sz = vz + Math.sin(sa) * sd;
      const sy = safeElevation(terrain, sx, sz, 0);
      const sYaw = rng() * Math.PI;
      pushTransform(b.oxRoof, dummy, sx, sy + 2.65, sz, 0.12, sYaw, 0, 5.4, 0.22, 3.8, pick(PALETTE.teraiThatch, rng));
      const cos = Math.cos(sYaw);
      const sin = Math.sin(sYaw);
      for (let ix = -1; ix <= 1; ix += 2) {
        for (let iz = -1; iz <= 1; iz += 2) {
          const px = sx + cos * (ix * 2.2) - sin * (iz * 1.45);
          const pz = sz + sin * (ix * 2.2) + cos * (iz * 1.45);
          pushTransform(b.oxPost, dummy, px, sy + 1.3, pz, 0, sYaw, 0, 0.22, 2.65, 0.22, 0x5d432e);
        }
      }
      stats.oxSheds++;
    }

    function addShadeTree(b, dummy, terrain, x, z, belt, scale, rng) {
      const y = safeElevation(terrain, x, z, 0);
      if (belt === 'himalaya') {
        const h = (7.5 + rng() * 4.5) * scale;
        pushTransform(b.trunk, dummy, x, y + h * 0.22, z, 0, rng() * Math.PI, 0, 0.55 * scale, h * 0.45, 0.55 * scale, PALETTE.trunk);
        pushTransform(b.pine, dummy, x, y + h * 0.62, z, 0, rng() * Math.PI, 0, 2.6 * scale, h * 0.78, 2.6 * scale, pick(PALETTE.pineLeaf, rng));
      } else {
        const th = (4.2 + rng() * 1.8) * scale;
        const cr = (3.4 + rng() * 1.5) * scale;
        pushTransform(b.trunk, dummy, x, y + th * 0.5, z, 0, rng() * Math.PI, 0, 0.65 * scale, th, 0.65 * scale, PALETTE.trunk);
        const col = belt === 'terai' ? pick(PALETTE.mangoLeaf, rng) : pick(PALETTE.peepalLeaf, rng);
        pushTransform(b.canopy, dummy, x, y + th + cr * 0.35, z, 0, rng() * Math.PI, 0, cr, cr * 0.78, cr, col);
      }
      stats.shadeTrees++;
    }

    function addVillageHeart(b, dummy, terrain, vx, vz, belt, cityAngle, rng) {
      const vy = safeElevation(terrain, vx, vz, 0);
      // Central stone Chautara resting platform
      pushTransform(b.chautara, dummy, vx, vy + 0.45, vz, 0, rng() * Math.PI, 0, 5.2, 0.9, 5.2, belt === 'himalaya' ? 0x87827b : 0x9b9286);
      stats.chautaras++;

      // Wooden rest bench beside chautara
      pushTransform(b.bench, dummy, vx + 3.4, vy + 0.48, vz, 0, Math.PI * 0.5, 0, 2.2, 0.55, 0.62, 0x5c3e26);

      // Shade peepal/pine tree emerging from chautara center
      addShadeTree(b, dummy, terrain, vx, vz, belt, 1.15, rng);

      // Solar / electric village lamp post synced to day/night cycle
      const lx = vx - 3.6;
      const lz = vz + 2.4;
      const ly = safeElevation(terrain, lx, lz, vy);
      pushTransform(b.lampPole, dummy, lx, ly + 2.8, lz, 0, 0, 0, 0.16, 5.6, 0.16, PALETTE.metalDark);
      pushTransform(b.lampGlow, dummy, lx, ly + 5.75, lz, 0, 0, 0, 0.52, 0.32, 0.52, 0xffe49e);
      stats.lampPosts++;

      // Village entrance signboard facing the trail back to parent city
      const inAngle = cityAngle + Math.PI;
      const sx = vx + Math.cos(inAngle) * 14;
      const sz = vz + Math.sin(inAngle) * 14;
      const sy = safeElevation(terrain, sx, sz, vy);
      pushTransform(b.signPost, dummy, sx, sy + 1.4, sz, 0, -inAngle, 0, 0.16, 2.8, 0.16, 0x4b3b2c);
      pushTransform(b.signBoard, dummy, sx, sy + 2.45, sz, 0, -inAngle + Math.PI * 0.5, 0, 2.0, 0.72, 0.12, 0x265c3b);
    }

    /* -----------------------------------------------------------------------
     * 5c. Curved Terrain-Following Village Foot Trail
     * ----------------------------------------------------------------------- */

    function addVillageTrail(b, dummy, terrain, vx, vz, city, trailStep, belt, rng) {
      const dx = city.x - vx;
      const dz = city.z - vz;
      const totalDist = Math.sqrt(dx * dx + dz * dz);
      if (totalDist < 25) return [];

      // Stop trail cleanly at city edge so it links into the road network
      const cityEdgeStop = Math.max(0, totalDist - (city.radius || 160) * 0.88);
      const segments = clamp(Math.floor(cityEdgeStop / trailStep), 3, 28);
      const nx = dx / totalDist;
      const nz = dz / totalDist;
      const perpX = -nz;
      const perpZ = nx;
      const curveAmp = (rng() > 0.5 ? 1 : -1) * Math.min(34, totalDist * 0.12);
      const col = PALETTE.trail[belt] || PALETTE.trail['mid-hills'];
      const pathPts = [];

      let prevX = vx;
      let prevZ = vz;
      let prevY = safeElevation(terrain, prevX, prevZ, 0);
      pathPts.push([prevX, prevY, prevZ]);

      for (let i = 1; i <= segments; i++) {
        const t = i / segments;
        const distAlong = cityEdgeStop * t;
        const wobble = Math.sin(t * Math.PI) * curveAmp;
        const px = vx + nx * distAlong + perpX * wobble;
        const pz = vz + nz * distAlong + perpZ * wobble;
        const py = safeElevation(terrain, px, pz, prevY);
        pathPts.push([px, py, pz]);

        const sx = px - prevX;
        const sz = pz - prevZ;
        const sy = py - prevY;
        const horiz = Math.sqrt(sx * sx + sz * sz);
        if (horiz > 1.0) {
          const midX = (prevX + px) * 0.5;
          const midY = (prevY + py) * 0.5 + 0.14;
          const midZ = (prevZ + pz) * 0.5;
          const yaw = Math.atan2(sx, sz);
          const pitch = -Math.atan2(sy, horiz);
          pushTransform(b.trail, dummy, midX, midY, midZ, pitch, yaw, 0, 3.0, 0.22, Math.sqrt(horiz * horiz + sy * sy) + 0.9, col);
          stats.trailSegments++;
        }

        prevX = px;
        prevY = py;
        prevZ = pz;
      }

      return pathPts;
    }

    /* -----------------------------------------------------------------------
     * 5d. Day/Night Lighting Response
     * ----------------------------------------------------------------------- */

    function applyTimeLighting(dayFactor) {
      const df = clamp(isFiniteNum(dayFactor) ? dayFactor : 1, 0, 1);
      const nightMix = clamp((0.68 - df) / 0.55, 0, 1);
      if (windowMat) {
        windowMat.emissiveIntensity = 0.08 + nightMix * 1.15;
      }
      if (lampGlowMat) {
        lampGlowMat.emissiveIntensity = 0.12 + nightMix * 1.85;
      }
    }

    /* -----------------------------------------------------------------------
     * 5e. Full Rebuild Pipeline
     * ----------------------------------------------------------------------- */

    function rebuild() {
      disposeGroup(root);
      prayerFlagMesh = null;
      placedVillages = [];

      stats = {
        villages: 0,
        himalayaVillages: 0,
        midHillsVillages: 0,
        teraiVillages: 0,
        houses: 0,
        verandas: 0,
        courtyards: 0,
        maniWalls: 0,
        yakPens: 0,
        firewoodStacks: 0,
        grainBins: 0,
        waterPumps: 0,
        oxSheds: 0,
        chautaras: 0,
        lampPosts: 0,
        prayerFlags: 0,
        shadeTrees: 0,
        trailSegments: 0,
      };

      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const rivers = WORLD.api.getRivers ? WORLD.api.getRivers() : [];
      const jungles = WORLD.api.getJungles ? WORLD.api.getJungles() : [];
      const terrain = getTerrainSystem();
      const density = densityForQuality(currentQuality);

      const dummy = new THREE.Object3D();
      const b = createBuckets();
      const context = { cities: cities, rivers: rivers, jungles: jungles, placed: placedVillages };

      for (let ci = 0; ci < cities.length; ci++) {
        const city = cities[ci];
        const names = Array.isArray(city.villages) ? city.villages : [];
        const belt = normalizeBelt(city);

        for (let vi = 0; vi < names.length; vi++) {
          const vName = names[vi];
          const site = findValidVillageSite(city, vName, vi, names.length, context);
          const rng = site.rng;
          const vx = site.x;
          const vz = site.z;
          const vy = safeElevation(terrain, vx, vz, city.elevation || 100);

          // Civic village heart
          addVillageHeart(b, dummy, terrain, vx, vz, belt, site.angle, rng);

          // House cluster count scales by belt & city tier
          const baseHouses = belt === 'himalaya' ? 5 : (belt === 'terai' ? 7 : 6);
          const tierBonus = city.tier === 1 ? 2 : (city.tier === 2 ? 1 : 0);
          const houseCount = Math.max(3, Math.round((baseHouses + tierBonus + rng() * 3) * density.houseScale));

          const placedLocal = [];
          for (let hi = 0; hi < houseCount; hi++) {
            let hx = vx;
            let hz = vz;
            let found = false;

            for (let att = 0; att < 14; att++) {
              const ha = (hi / houseCount) * Math.PI * 2 + (rng() - 0.5) * 0.8 + att * 0.35;
              const hr = 12 + rng() * 24 + att * 1.4;
              const tx = vx + Math.cos(ha) * hr;
              const tz = vz + Math.sin(ha) * hr;
              let overlap = false;
              for (let k = 0; k < placedLocal.length; k++) {
                if (dist2D(tx, tz, placedLocal[k].x, placedLocal[k].z) < 11.2) {
                  overlap = true;
                  break;
                }
              }
              if (overlap) continue;
              hx = tx;
              hz = tz;
              found = true;
              break;
            }
            if (!found) continue;

            placedLocal.push({ x: hx, z: hz });
            const hy = safeElevation(terrain, hx, hz, vy);
            const slope = estimateSlope(terrain, hx, hz, vy);
            const houseScale = (slope > 0.35 ? 0.86 : 0.94) + rng() * 0.2;
            // Orient houses naturally facing the village center / chautara
            const yaw = Math.atan2(vx - hx, vz - hz) + (rng() - 0.5) * 0.35;

            if (belt === 'himalaya') {
              addHimalayaHouse(b, dummy, hx, hy, hz, yaw, houseScale, rng);
            } else if (belt === 'terai') {
              addTeraiHouse(b, dummy, hx, hy, hz, yaw, houseScale, rng);
            } else {
              addMidHillsHouse(b, dummy, hx, hy, hz, yaw, houseScale, rng);
            }
          }

          // Cultural & environmental belt props
          if (density.props) {
            if (belt === 'himalaya') {
              addHimalayaExtras(b, dummy, terrain, vx, vz, belt, rng);
            } else if (belt === 'terai') {
              addTeraiExtras(b, dummy, terrain, vx, vz, rng);
            } else if (rng() > 0.35) {
              // Mid-hills outskirts shade trees
              const ta = rng() * Math.PI * 2;
              addShadeTree(b, dummy, terrain, vx + Math.cos(ta) * 26, vz + Math.sin(ta) * 26, belt, 0.9 + rng() * 0.3, rng);
            }

            // Extra outer shade trees for natural silhouette
            const extraTrees = belt === 'terai' ? 2 : 1;
            for (let ti = 0; ti < extraTrees; ti++) {
              const ta = rng() * Math.PI * 2;
              const td = 24 + rng() * 18;
              addShadeTree(b, dummy, terrain, vx + Math.cos(ta) * td, vz + Math.sin(ta) * td, belt, 0.82 + rng() * 0.35, rng);
            }
          }

          // Curved trail back to parent city edge
          const trailPts = addVillageTrail(b, dummy, terrain, vx, vz, city, density.trailStep, belt, rng);

          placedVillages.push({
            id: city.id + ':v:' + vi,
            name: vName,
            cityId: city.id,
            cityName: city.name,
            belt: belt,
            x: vx,
            y: vy,
            z: vz,
            radius: 36,
            houseCount: placedLocal.length,
            trailPoints: trailPts,
          });

          stats.villages++;
          if (belt === 'himalaya') stats.himalayaVillages++;
          else if (belt === 'terai') stats.teraiVillages++;
          else stats.midHillsVillages++;
        }
      }

      // Shared geometries & materials
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
      const coneGeo = new THREE.ConeGeometry(0.65, 1, 7);
      const sphereGeo = new THREE.DodecahedronGeometry(0.85, 0);

      const matStone = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.04 });
      const matPlaster = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 });
      const matWood = new THREE.MeshStandardMaterial({ roughness: 0.84, metalness: 0.05 });
      const matRoof = new THREE.MeshStandardMaterial({ roughness: 0.68, metalness: 0.22 });
      const matThatch = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0.0 });
      const matFoliage = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 });
      const matTrail = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0.0 });
      const matMetal = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.65 });
      const matFlag = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.0, side: THREE.DoubleSide });

      windowMat = new THREE.MeshStandardMaterial({
        color: 0xffd27d,
        emissive: 0xffb347,
        emissiveIntensity: 0.14,
        roughness: 0.25,
        metalness: 0.1,
      });

      lampGlowMat = new THREE.MeshStandardMaterial({
        color: 0xfff0c2,
        emissive: 0xffcf6e,
        emissiveIntensity: 0.2,
        roughness: 0.2,
        metalness: 0.0,
      });

      const addMesh = function (bucket, geo, mat, name, cast, recv) {
        const m = buildInstanced(THREE, bucket, geo, mat, name, cast, recv);
        if (m) root.add(m);
        return m;
      };

      // Himalaya
      addMesh(b.himalWall, boxGeo, matStone, 'v-himal-wall', true, true);
      addMesh(b.himalTrim, boxGeo, matWood, 'v-himal-trim', false, true);
      addMesh(b.chimney, boxGeo, matStone, 'v-himal-chimney', false, true);
      addMesh(b.maniWall, boxGeo, matStone, 'v-himal-mani', true, true);
      addMesh(b.yakFence, boxGeo, matStone, 'v-himal-yak-fence', false, true);
      addMesh(b.firewood, boxGeo, matWood, 'v-himal-firewood', false, true);
      addMesh(b.prayerPole, cylGeo, matWood, 'v-himal-prayer-pole', false, false);
      prayerFlagMesh = addMesh(b.prayerBanner, boxGeo, matFlag, 'v-himal-prayer-flag', false, false);

      // Mid-Hills
      addMesh(b.hillBase, boxGeo, matPlaster, 'v-hill-base', true, true);
      addMesh(b.hillUpper, boxGeo, matPlaster, 'v-hill-upper', true, true);
      addMesh(b.hillBelt, boxGeo, matWood, 'v-hill-belt', false, true);
      addMesh(b.hillRoof, boxGeo, matRoof, 'v-hill-roof', true, true);
      addMesh(b.verandaPost, boxGeo, matWood, 'v-veranda-post', false, true);
      addMesh(b.verandaRoof, boxGeo, matRoof, 'v-veranda-roof', false, true);
      addMesh(b.grainBin, cylGeo, matThatch, 'v-grain-bin', false, true);

      // Terai
      addMesh(b.teraiPlinth, boxGeo, matPlaster, 'v-terai-plinth', false, true);
      addMesh(b.teraiWall, boxGeo, matPlaster, 'v-terai-wall', true, true);
      addMesh(b.teraiRoof, boxGeo, matThatch, 'v-terai-roof', true, true);
      addMesh(b.pumpBase, boxGeo, matStone, 'v-pump-base', false, true);
      addMesh(b.pumpBody, cylGeo, matMetal, 'v-pump-body', false, true);
      addMesh(b.oxRoof, boxGeo, matThatch, 'v-ox-roof', false, true);
      addMesh(b.oxPost, boxGeo, matWood, 'v-ox-post', false, true);

      // Civic, lighting, nature & trails
      addMesh(b.courtyard, boxGeo, matTrail, 'v-courtyard', false, true);
      addMesh(b.door, boxGeo, matWood, 'v-door', false, false);
      addMesh(b.windowPane, boxGeo, windowMat, 'v-windows', false, false);
      addMesh(b.chautara, boxGeo, matStone, 'v-chautara', false, true);
      addMesh(b.bench, boxGeo, matWood, 'v-bench', false, true);
      addMesh(b.lampPole, cylGeo, matMetal, 'v-lamp-pole', false, false);
      addMesh(b.lampGlow, sphereGeo, lampGlowMat, 'v-lamp-glow', false, false);
      addMesh(b.trunk, cylGeo, matWood, 'v-tree-trunk', true, true);
      addMesh(b.canopy, sphereGeo, matFoliage, 'v-tree-canopy', true, true);
      addMesh(b.pine, coneGeo, matFoliage, 'v-tree-pine', true, true);
      addMesh(b.trail, boxGeo, matTrail, 'v-foot-trail', false, true);
      addMesh(b.signPost, boxGeo, matWood, 'v-sign-post', false, false);
      addMesh(b.signBoard, boxGeo, matFoliage, 'v-sign-board', false, false);

      root.visible = visibleFlag;

      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('villages:ready', {
          stats: Object.assign({}, stats),
          count: placedVillages.length,
        });
      }

      return stats;
    }

    function update(dt) {
      if (!visibleFlag || !prayerFlagMesh) return;
      animTime += Math.min(dt || 0.016, 0.05);
      // Gentle zero-allocation breeze sway on the prayer-flag instanced batch
      prayerFlagMesh.rotation.z = Math.sin(animTime * 2.1) * 0.0025;
    }

    function findNearestVillage(x, z) {
      let best = null;
      let bestD = Infinity;
      for (let i = 0; i < placedVillages.length; i++) {
        const v = placedVillages[i];
        const d = dist2D(x, z, v.x, v.z);
        if (d < bestD) {
          bestD = d;
          best = v;
        }
      }
      return best ? { village: best, distance: bestD } : null;
    }

    function setQuality(quality) {
      if (!quality || quality === currentQuality) return;
      currentQuality = quality;
      rebuild();
    }

    function setVisible(show) {
      visibleFlag = !!show;
      root.visible = visibleFlag;
      return visibleFlag;
    }

    WORLD.hooks.on('engine3d:qualityChanged', function (payload) {
      if (payload && payload.quality) setQuality(payload.quality);
    });

    WORLD.hooks.on('environment:timeChanged', function (payload) {
      if (payload && typeof payload.dayFactor === 'number') {
        applyTimeLighting(payload.dayFactor);
      }
    });

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setQuality: setQuality,
      setVisible: setVisible,
      getVillages: function () { return placedVillages.slice(); },
      findNearestVillage: findNearestVillage,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/villages3d', sys);
    return sys;
  }

  WORLD.villages3dFactory = createVillages3D;
  /* __CBP_INSERT__ */
})(window);
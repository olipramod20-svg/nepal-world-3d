/**
 * Nepal World 3D — Himalayan Terraces, Terai Farmlands & Rural Huts (js/world/terracesAndFarms3d.js)
 * Phase 4 Part A / 200+
 *
 * Sculpts authentic Nepali agricultural landscapes across all 3 ecological belts:
 *   - Mid-Hills (belt === 'mid-hills'): Stepped terraced rice paddies (Khet) and dry-land
 *     corn/millet benches (Bari) hugging hill slopes around towns & villages, complete
 *     with dry-stone retaining walls, irrigation bunds (Āli), and bamboo drainage gates.
 *   - Terai Plains (belt === 'terai'): Lush patchwork fields — golden mustard (Tori),
 *     emerald monsoon paddy (Dhan), ripe wheat (Gahun), and tilled fallow soil — separated
 *     by mud ridges, earthen field paths, conical haystacks (Khor/Parāl), and shade trees.
 *   - Foothill / Valley Rims: Thatch-roof bamboo farmer huts (Chhapro/Goth), wooden
 *     storage sheds, scarecrows, water-buffalo wallow ponds, and stone threshing circles.
 *   - Seasonal / Weather palette tinting synced to WORLD.hooks('environment:weatherChanged')
 *     and day/night lighting synced to WORLD.hooks('environment:timeChanged').
 *
 * Performance:
 *   - All repeated elements use InstancedMesh pooling (low draw-call count).
 *   - Deterministic seeded PRNG keyed by city/sector ID (zero pop-in or randomness drift).
 *   - Zero-GC per-frame update loop (safe for Lenovo i5 iGPU & Android phones).
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/terracesAndFarms3d.js');
  }

  /* =========================================================================
   * Deterministic PRNG & Math Helpers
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
    return function next() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function dist2D(ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    return Math.sqrt(dx * dx + dz * dz);
  }

  /* =========================================================================
   * Presets & Regional Crop Palettes
   * ========================================================================= */

  const QUALITY_CONFIG = {
    low: {
      hillClusterCount: 4,
      terraceStepsMin: 3,
      terraceStepsMax: 4,
      teraiGridCount: 10,
      haystackChance: 0.25,
      hutChance: 0.16,
      scarecrowChance: 0.12,
      treeChance: 0.22,
      pondChance: 0.08,
      channelEnabled: false,
      swayEnabled: false,
    },
    medium: {
      hillClusterCount: 7,
      terraceStepsMin: 4,
      terraceStepsMax: 6,
      teraiGridCount: 18,
      haystackChance: 0.42,
      hutChance: 0.26,
      scarecrowChance: 0.2,
      treeChance: 0.36,
      pondChance: 0.14,
      channelEnabled: true,
      swayEnabled: true,
    },
    high: {
      hillClusterCount: 10,
      terraceStepsMin: 5,
      terraceStepsMax: 8,
      teraiGridCount: 28,
      haystackChance: 0.58,
      hutChance: 0.35,
      scarecrowChance: 0.28,
      treeChance: 0.48,
      pondChance: 0.2,
      channelEnabled: true,
      swayEnabled: true,
    },
  };

  // Authentic Nepali crop color palettes (Spring / Monsoon / Harvest / Winter)
  const CROP_TYPES = [
    { id: 'paddy_young',   color: 0x4d8b31, wetColor: 0x3b7a2c, height: 0.55 },
    { id: 'paddy_flooded', color: 0x5c9678, wetColor: 0x4a87a2, height: 0.42 },
    { id: 'paddy_ripe',    color: 0xc29b38, wetColor: 0xa68329, height: 0.62 },
    { id: 'mustard',       color: 0xd9a816, wetColor: 0xba8f0d, height: 0.58 },
    { id: 'millet',        color: 0x6f7e34, wetColor: 0x5a6828, height: 0.52 },
    { id: 'wheat',         color: 0xb8964e, wetColor: 0x997c3e, height: 0.54 },
    { id: 'vegetable',     color: 0x2f7d42, wetColor: 0x256534, height: 0.48 },
    { id: 'fallow',        color: 0x7a5c43, wetColor: 0x5d4430, height: 0.32 },
  ];

  // Which crops dominate each Nepali province/region
  const REGION_CROP_WEIGHTS = {
    Bagmati:       [0, 1, 2, 6, 4, 7],
    Gandaki:       [0, 1, 4, 2, 6, 7],
    Lumbini:       [0, 3, 2, 5, 6, 7],
    Koshi:         [0, 1, 2, 3, 5, 6],
    Madhesh:       [2, 3, 5, 0, 6, 7],
    Karnali:       [4, 5, 6, 7, 0, 2],
    Sudurpashchim: [0, 3, 5, 4, 2, 7],
  };

  function pickRegionalCropIndex(region, rng) {
    const weights = REGION_CROP_WEIGHTS[region] || REGION_CROP_WEIGHTS.Bagmati;
    return weights[Math.floor(rng() * weights.length)];
  }

  /* =========================================================================
   * Terrain Slope & Jungle Avoidance Helpers
   * ========================================================================= */

  function sampleSlope(x, z, step) {
    const s = step || 24;
    const eN = WORLD.api.getElevationAt(x, z - s);
    const eS = WORLD.api.getElevationAt(x, z + s);
    const eE = WORLD.api.getElevationAt(x + s, z);
    const eW = WORLD.api.getElevationAt(x - s, z);
    const gx = (eE - eW) / (2 * s);
    const gz = (eS - eN) / (2 * s);
    const mag = Math.sqrt(gx * gx + gz * gz);
    return {
      gx: gx,
      gz: gz,
      magnitude: mag,
      // Downhill yaw points from high elevation toward low elevation
      downhillYaw: Math.atan2(-gx, -gz),
    };
  }

  function isInsideAnyJungle(x, z, jungles, padding) {
    const pad = padding || 32;
    for (let i = 0; i < jungles.length; i++) {
      const j = jungles[i];
      const rx = Math.max(40, j.rx + pad);
      const rz = Math.max(40, j.rz + pad);
      const nx = (x - j.x) / rx;
      const nz = (z - j.z) / rz;
      if (nx * nx + nz * nz <= 1.0) return true;
    }
    return false;
  }

  function isInsideCityCore(x, z, cities, factor) {
    const f = factor || 0.45;
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const minR = Math.max(60, WORLD.api.safeNumber(c.radius, 140) * f);
      if (dist2D(x, z, c.x, c.z) < minR) return true;
    }
    return false;
  }

  /* =========================================================================
   * Main Module Factory
   * ========================================================================= */

  function createTerracesAndFarms3D(engine) {
    if (!engine || !engine.ready) {
      return {
        rebuild: function () {},
        update: function () {},
        setQuality: function () {},
        setVisible: function () {},
        getStats: function () {
          return {
            hillClusters: 0,
            terraceSteps: 0,
            teraiFields: 0,
            haystacks: 0,
            farmerHuts: 0,
            scarecrows: 0,
            shadeTrees: 0,
            wallowPonds: 0,
            stoneWalls: 0,
            irrigationChannels: 0,
            threshingCircles: 0,
          };
        },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'terraces-farms-3d-root';
    engine.scene.add(root);

    let qualityKey = (WORLD.state && WORLD.state.settings && WORLD.state.settings.quality) || 'medium';
    if (!QUALITY_CONFIG[qualityKey]) qualityKey = 'medium';
    let cfg = QUALITY_CONFIG[qualityKey];
    let currentWeather = 'clear';
    let visibleFlag = true;

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    /* -----------------------------------------------------------------------
     * Shared Materials (Low Draw Calls, Weather-Responsive)
     * --------------------------------------------------------------------- */

    const matCropList = CROP_TYPES.map(function (c) {
      return new THREE.MeshStandardMaterial({
        color: c.color,
        roughness: c.id === 'paddy_flooded' ? 0.28 : 0.88,
        metalness: c.id === 'paddy_flooded' ? 0.22 : 0.02,
      });
    });

    const matStoneWall = new THREE.MeshStandardMaterial({
      color: 0x78716c,
      roughness: 0.94,
      metalness: 0.04,
    });

    const matMudBund = new THREE.MeshStandardMaterial({
      color: 0x6b4f35,
      roughness: 0.95,
      metalness: 0.02,
    });

    const matHay = new THREE.MeshStandardMaterial({
      color: 0xc9a34c,
      roughness: 0.92,
      metalness: 0.02,
    });

    const matBamboo = new THREE.MeshStandardMaterial({
      color: 0x8d6e3f,
      roughness: 0.88,
      metalness: 0.03,
    });

    const matThatch = new THREE.MeshStandardMaterial({
      color: 0xa17a3c,
      roughness: 0.95,
      metalness: 0.01,
    });

    const matHutWall = new THREE.MeshStandardMaterial({
      color: 0xb08968,
      roughness: 0.92,
      metalness: 0.02,
    });

    const matRedOchre = new THREE.MeshStandardMaterial({
      color: 0x8b3a2b,
      roughness: 0.9,
      metalness: 0.02,
    });

    const matWoodDark = new THREE.MeshStandardMaterial({
      color: 0x5c3a21,
      roughness: 0.92,
      metalness: 0.02,
    });

    const matFoliageA = new THREE.MeshStandardMaterial({
      color: 0x2d6a30,
      roughness: 0.86,
      metalness: 0.02,
    });

    const matFoliageB = new THREE.MeshStandardMaterial({
      color: 0x3b7d39,
      roughness: 0.88,
      metalness: 0.02,
    });

    const matScarecrowCloth = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.82,
      metalness: 0.02,
    });

    const matChannelWater = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.18,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
    });

    const matPondWater = new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.22,
      metalness: 0.28,
      transparent: true,
      opacity: 0.82,
    });

    const matThreshFloor = new THREE.MeshStandardMaterial({
      color: 0xc2a878,
      roughness: 0.94,
      metalness: 0.02,
    });

    /* -----------------------------------------------------------------------
     * Shared Reusable Geometries
     * --------------------------------------------------------------------- */

    const geoUnitBox = new THREE.BoxGeometry(1, 1, 1);
    const geoUnitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
    const geoHayBase = new THREE.CylinderGeometry(1.75, 2.2, 2.6, 8);
    const geoHayCap = new THREE.ConeGeometry(1.9, 2.4, 8);
    const geoHayPole = new THREE.CylinderGeometry(0.14, 0.16, 6.2, 5);
    const geoTrunk = new THREE.CylinderGeometry(0.32, 0.52, 4.6, 6);
    const geoCanopy = new THREE.DodecahedronGeometry(2.8, 0);
    const geoPond = new THREE.CylinderGeometry(1, 1, 0.32, 14);
    const geoThreshDisc = new THREE.CylinderGeometry(1, 1, 0.28, 16);
    const geoScarePost = new THREE.CylinderGeometry(0.11, 0.14, 3.6, 5);
    const geoScareArm = new THREE.BoxGeometry(2.2, 0.14, 0.14);
    const geoScareCoat = new THREE.BoxGeometry(1.0, 1.15, 0.52);
    const geoScareHead = new THREE.SphereGeometry(0.32, 7, 6);

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    const stats = {
      hillClusters: 0,
      terraceSteps: 0,
      teraiFields: 0,
      haystacks: 0,
      farmerHuts: 0,
      scarecrows: 0,
      shadeTrees: 0,
      wallowPonds: 0,
      stoneWalls: 0,
      irrigationChannels: 0,
      threshingCircles: 0,
    };

    const swayTargets = [];

    function createBuckets() {
      return {
        crops: CROP_TYPES.map(function () { return []; }),
        stoneWalls: [],
        mudBunds: [],
        channels: [],
        haystacks: [],
        huts: [],
        scarecrows: [],
        trees: [],
        ponds: [],
        threshCircles: [],
      };
    }

    function clearRoot() {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      swayTargets.length = 0;
      stats.hillClusters = 0;
      stats.terraceSteps = 0;
      stats.teraiFields = 0;
      stats.haystacks = 0;
      stats.farmerHuts = 0;
      stats.scarecrows = 0;
      stats.shadeTrees = 0;
      stats.wallowPonds = 0;
      stats.stoneWalls = 0;
      stats.irrigationChannels = 0;
      stats.threshingCircles = 0;
    }

    /* -----------------------------------------------------------------------
     * 1. Mid-Hills Stepped Terraced Fields (Khet & Bari)
     * --------------------------------------------------------------------- */

    function collectHillTerraceCluster(cx, cz, region, rng, buckets) {
      const slope = sampleSlope(cx, cz, 26);
      // Orient terrace steps perpendicular to downhill direction
      const yaw = slope.magnitude > 0.01 ? slope.downhillYaw : rng() * Math.PI * 2;
      const fwdX = Math.sin(yaw);
      const fwdZ = Math.cos(yaw);
      const latX = Math.cos(yaw);
      const latZ = -Math.sin(yaw);

      const stepCount =
        cfg.terraceStepsMin +
        Math.floor(rng() * (cfg.terraceStepsMax - cfg.terraceStepsMin + 1));
      const baseWidth = 34 + rng() * 30;
      const stepDepth = 10.5 + rng() * 4.5;
      const cropIdx = pickRegionalCropIndex(region, rng);

      for (let s = 0; s < stepCount; s++) {
        // Taper upper and lower steps slightly for organic hillside contours
        const taper = 1.0 - Math.abs(s / Math.max(1, stepCount - 1) - 0.5) * 0.42;
        const w = baseWidth * taper * (0.9 + rng() * 0.18);
        const offsetFwd = (s - (stepCount - 1) * 0.5) * (stepDepth * 0.96);
        const offsetLat = (rng() - 0.5) * 6.5;

        const sx = cx + fwdX * offsetFwd + latX * offsetLat;
        const sz = cz + fwdZ * offsetFwd + latZ * offsetLat;
        const sy = getGroundY(sx, sz);

        // Occasional crop alternation across adjacent terrace benches
        const benchCrop = rng() < 0.25 ? pickRegionalCropIndex(region, rng) : cropIdx;
        const benchThick = 2.6 + rng() * 1.4;

        buckets.crops[benchCrop].push({
          x: sx,
          y: sy + 0.22,
          z: sz,
          sx: w,
          sy: benchThick,
          sz: stepDepth,
          ry: yaw,
        });
        stats.terraceSteps += 1;

        // Dry-stone retaining wall on downhill edge of each terrace step
        const wx = sx + fwdX * (stepDepth * 0.5);
        const wz = sz + fwdZ * (stepDepth * 0.5);
        buckets.stoneWalls.push({
          x: wx,
          y: sy - 0.45,
          z: wz,
          sx: w + 0.6,
          sy: benchThick + 1.1,
          sz: 1.35,
          ry: yaw,
        });
        stats.stoneWalls += 1;

        // Narrow mud lip/bund on outer terrace rim
        buckets.mudBunds.push({
          x: wx - fwdX * 0.75,
          y: sy + benchThick * 0.5 + 0.35,
          z: wz - fwdZ * 0.75,
          sx: w,
          sy: 0.45,
          sz: 0.9,
          ry: yaw,
        });
      }

      // Narrow mountain irrigation channel running alongside the terrace block
      if (cfg.channelEnabled && rng() < 0.72) {
        const chSide = rng() > 0.5 ? 1 : -1;
        const chLen = stepCount * stepDepth;
        const chX = cx + latX * (baseWidth * 0.54 * chSide);
        const chZ = cz + latZ * (baseWidth * 0.54 * chSide);
        const chY = getGroundY(chX, chZ) + 0.85;
        buckets.channels.push({
          x: chX,
          y: chY,
          z: chZ,
          sx: 1.45,
          sy: 0.32,
          sz: chLen,
          ry: yaw,
        });
        stats.irrigationChannels += 1;
      }

      // Small hillside bamboo/stone farmer hut (Chhapro/Goth) on upper terrace edge
      if (rng() < cfg.hutChance + 0.14) {
        const hx = cx - fwdX * (stepCount * stepDepth * 0.58) + latX * ((rng() - 0.5) * 18);
        const hz = cz - fwdZ * (stepCount * stepDepth * 0.58) + latZ * ((rng() - 0.5) * 18);
        buckets.huts.push({
          x: hx,
          y: getGroundY(hx, hz),
          z: hz,
          ry: yaw,
          scale: 0.9 + rng() * 0.28,
          isHillStyle: true,
        });
        stats.farmerHuts += 1;
      }

      // Conical rice/millet haystack (Parāl ko Khor) beside terrace edge
      if (rng() < cfg.haystackChance) {
        const kx = cx + latX * (baseWidth * 0.44 * (rng() > 0.5 ? 1 : -1));
        const kz = cz + latZ * (baseWidth * 0.44 * (rng() > 0.5 ? 1 : -1));
        buckets.haystacks.push({
          x: kx,
          y: getGroundY(kx, kz),
          z: kz,
          scale: 0.85 + rng() * 0.45,
        });
        stats.haystacks += 1;
      }

      // Stone threshing circle (Dāin) used after rice/wheat harvest
      if (rng() < 0.22) {
        const tx = cx + fwdX * (stepCount * stepDepth * 0.56);
        const tz = cz + fwdZ * (stepCount * stepDepth * 0.56);
        const tr = 4.2 + rng() * 2.1;
        buckets.threshCircles.push({
          x: tx,
          y: getGroundY(tx, tz) + 0.15,
          z: tz,
          r: tr,
        });
        stats.threshingCircles += 1;
      }

      stats.hillClusters += 1;
    }

    /* -----------------------------------------------------------------------
     * 2. Terai Patchwork Farmlands (Mustard, Paddy, Wheat & Mud Bunds)
     * --------------------------------------------------------------------- */

    function collectTeraiFieldPatch(cx, cz, region, rng, buckets) {
      const yaw = (rng() - 0.5) * 0.28; // Slight natural alignment variation
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cols = 2 + Math.floor(rng() * 2);
      const rows = 2 + Math.floor(rng() * 2);
      const plotW = 24 + rng() * 14;
      const plotD = 18 + rng() * 12;
      const gap = 1.65;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lx = (c - (cols - 1) * 0.5) * (plotW + gap);
          const lz = (r - (rows - 1) * 0.5) * (plotD + gap);
          const wx = cx + lx * cosY + lz * sinY;
          const wz = cz - lx * sinY + lz * cosY;
          const wy = getGroundY(wx, wz);

          const cropIdx = pickRegionalCropIndex(region, rng);
          buckets.crops[cropIdx].push({
            x: wx,
            y: wy + 0.2,
            z: wz,
            sx: plotW,
            sy: 0.65,
            sz: plotD,
            ry: yaw,
          });
          stats.teraiFields += 1;

          // Mud perimeter ridge (Āli) on front and right side of each plot
          const ridgeX = wx + Math.sin(yaw) * (plotD * 0.5);
          const ridgeZ = wz + Math.cos(yaw) * (plotD * 0.5);
          buckets.mudBunds.push({
            x: ridgeX,
            y: wy + 0.52,
            z: ridgeZ,
            sx: plotW + 1.4,
            sy: 0.48,
            sz: 1.15,
            ry: yaw,
          });

          const sideX = wx + Math.cos(yaw) * (plotW * 0.5);
          const sideZ = wz - Math.sin(yaw) * (plotW * 0.5);
          buckets.mudBunds.push({
            x: sideX,
            y: wy + 0.52,
            z: sideZ,
            sx: 1.15,
            sy: 0.48,
            sz: plotD + 1.4,
            ry: yaw,
          });

          // Occasional scarecrow standing guard in mustard or ripe paddy plots
          if (rng() < cfg.scarecrowChance && (cropIdx === 2 || cropIdx === 3 || cropIdx === 5)) {
            buckets.scarecrows.push({
              x: wx + (rng() - 0.5) * plotW * 0.45,
              y: wy + 0.5,
              z: wz + (rng() - 0.5) * plotD * 0.45,
              ry: rng() * Math.PI * 2,
              phase: rng() * Math.PI * 2,
            });
            stats.scarecrows += 1;
          }
        }
      }

      // Conical haystacks near field corners
      if (rng() < cfg.haystackChance) {
        const hsCount = 1 + (rng() < 0.4 ? 1 : 0);
        for (let h = 0; h < hsCount; h++) {
          const hx = cx + (rng() - 0.5) * cols * plotW * 0.85;
          const hz = cz + (rows * plotD * 0.54) + rng() * 6;
          buckets.haystacks.push({
            x: hx,
            y: getGroundY(hx, hz),
            z: hz,
            scale: 0.95 + rng() * 0.5,
          });
          stats.haystacks += 1;
        }
      }

      // Terai bamboo/thatch field shed (Goth)
      if (rng() < cfg.hutChance) {
        const tx = cx + (cols * plotW * 0.54);
        const tz = cz + (rng() - 0.5) * plotD;
        buckets.huts.push({
          x: tx,
          y: getGroundY(tx, tz),
          z: tz,
          ry: yaw + Math.PI * 0.5,
          scale: 0.92 + rng() * 0.25,
          isHillStyle: false,
        });
        stats.farmerHuts += 1;
      }

      // Mango / peepal shade tree on corner bund
      if (rng() < cfg.treeChance) {
        const tx = cx - (cols * plotW * 0.54);
        const tz = cz - (rows * plotD * 0.45);
        buckets.trees.push({
          x: tx,
          y: getGroundY(tx, tz),
          z: tz,
          scale: 0.85 + rng() * 0.55,
          variant: rng() > 0.5 ? 1 : 0,
        });
        stats.shadeTrees += 1;
      }

      // Shallow seasonal irrigation / buffalo wallow pond (Pokhari)
      if (rng() < cfg.pondChance) {
        const px = cx - cols * plotW * 0.35;
        const pz = cz + rows * plotD * 0.58;
        buckets.ponds.push({
          x: px,
          y: getGroundY(px, pz) + 0.16,
          z: pz,
          rx: 7.5 + rng() * 5.0,
          rz: 5.5 + rng() * 3.8,
        });
        stats.wallowPonds += 1;
      }
    }

    /* -----------------------------------------------------------------------
     * 3. InstancedMesh Flushes (Minimal Draw Calls)
     * --------------------------------------------------------------------- */

    function flushCropPlots(buckets) {
      for (let c = 0; c < buckets.crops.length; c++) {
        const list = buckets.crops[c];
        if (list.length === 0) continue;
        const mesh = new THREE.InstancedMesh(geoUnitBox, matCropList[c], list.length);
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          dummy.position.set(item.x, item.y, item.z);
          dummy.rotation.set(0, item.ry, 0);
          dummy.scale.set(item.sx, item.sy, item.sz);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        root.add(mesh);
      }
    }

    function flushBoxes(list, mat) {
      if (list.length === 0) return;
      const mesh = new THREE.InstancedMesh(geoUnitBox, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, item.ry, 0);
        dummy.scale.set(item.sx, item.sy, item.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      root.add(mesh);
    }

    function flushHaystacks(list) {
      if (list.length === 0) return;
      const bases = new THREE.InstancedMesh(geoHayBase, matHay, list.length);
      const caps = new THREE.InstancedMesh(geoHayCap, matHay, list.length);
      const poles = new THREE.InstancedMesh(geoHayPole, matBamboo, list.length);
      for (let i = 0; i < list.length; i++) {
        const h = list[i];
        const sc = h.scale;
        dummy.rotation.set(0, i * 0.4, 0);

        dummy.position.set(h.x, h.y + 1.3 * sc, h.z);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);

        dummy.position.set(h.x, h.y + 3.65 * sc, h.z);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        caps.setMatrixAt(i, dummy.matrix);

        dummy.position.set(h.x, h.y + 3.1 * sc, h.z);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);
      }
      bases.instanceMatrix.needsUpdate = true;
      caps.instanceMatrix.needsUpdate = true;
      poles.instanceMatrix.needsUpdate = true;
      root.add(bases);
      root.add(caps);
      root.add(poles);
    }

    function flushFarmerHuts(list) {
      if (list.length === 0) return;
      const geoBody = new THREE.BoxGeometry(5.6, 3.2, 4.2);
      const geoPlinth = new THREE.BoxGeometry(6.2, 0.75, 4.8);
      const geoRoof = new THREE.ConeGeometry(4.6, 2.5, 4);
      const geoDoor = new THREE.BoxGeometry(1.1, 2.0, 0.25);

      const bodies = new THREE.InstancedMesh(geoBody, matHutWall, list.length);
      const plinths = new THREE.InstancedMesh(geoPlinth, matRedOchre, list.length);
      const roofs = new THREE.InstancedMesh(geoRoof, matThatch, list.length);
      const doors = new THREE.InstancedMesh(geoDoor, matWoodDark, list.length);

      for (let i = 0; i < list.length; i++) {
        const h = list[i];
        const sc = h.scale;
        dummy.scale.set(sc, sc, sc);

        dummy.position.set(h.x, h.y + 0.38 * sc, h.z);
        dummy.rotation.set(0, h.ry, 0);
        dummy.updateMatrix();
        plinths.setMatrixAt(i, dummy.matrix);

        dummy.position.set(h.x, h.y + 2.2 * sc, h.z);
        dummy.updateMatrix();
        bodies.setMatrixAt(i, dummy.matrix);

        dummy.position.set(h.x, h.y + 4.85 * sc, h.z);
        dummy.rotation.set(0, h.ry + Math.PI * 0.25, 0);
        dummy.updateMatrix();
        roofs.setMatrixAt(i, dummy.matrix);

        const dx = Math.sin(h.ry) * 2.15 * sc;
        const dz = Math.cos(h.ry) * 2.15 * sc;
        dummy.position.set(h.x + dx, h.y + 1.55 * sc, h.z + dz);
        dummy.rotation.set(0, h.ry, 0);
        dummy.updateMatrix();
        doors.setMatrixAt(i, dummy.matrix);
      }

      bodies.instanceMatrix.needsUpdate = true;
      plinths.instanceMatrix.needsUpdate = true;
      roofs.instanceMatrix.needsUpdate = true;
      doors.instanceMatrix.needsUpdate = true;
      root.add(plinths);
      root.add(bodies);
      root.add(roofs);
      root.add(doors);
    }

    function flushScarecrows(list) {
      if (list.length === 0) return;
      const posts = new THREE.InstancedMesh(geoScarePost, matBamboo, list.length);
      const arms = new THREE.InstancedMesh(geoScareArm, matBamboo, list.length);
      const coats = new THREE.InstancedMesh(geoScareCoat, matScarecrowCloth, list.length);
      const heads = new THREE.InstancedMesh(geoScareHead, matHay, list.length);

      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, s.ry, 0);

        dummy.position.set(s.x, s.y + 1.8, s.z);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, s.y + 2.65, s.z);
        dummy.updateMatrix();
        arms.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, s.y + 2.25, s.z);
        dummy.updateMatrix();
        coats.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, s.y + 3.45, s.z);
        dummy.updateMatrix();
        heads.setMatrixAt(i, dummy.matrix);
      }

      posts.instanceMatrix.needsUpdate = true;
      arms.instanceMatrix.needsUpdate = true;
      coats.instanceMatrix.needsUpdate = true;
      heads.instanceMatrix.needsUpdate = true;
      root.add(posts);
      root.add(arms);
      root.add(coats);
      root.add(heads);

      swayTargets.push({ mesh: coats, items: list, yOff: 2.25 });
      swayTargets.push({ mesh: arms, items: list, yOff: 2.65 });
    }

    function flushShadeTrees(list) {
      if (list.length === 0) return;
      const trunks = new THREE.InstancedMesh(geoTrunk, matWoodDark, list.length);
      const canopies = new THREE.InstancedMesh(geoCanopy, matFoliageA, list.length);
      const upperCanopies = new THREE.InstancedMesh(geoCanopy, matFoliageB, list.length);

      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const sc = t.scale;
        dummy.rotation.set(0, i * 0.7, 0);

        dummy.position.set(t.x, t.y + 2.3 * sc, t.z);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x, t.y + 6.2 * sc, t.z);
        dummy.scale.set(sc * 1.15, sc * 0.92, sc * 1.15);
        dummy.updateMatrix();
        canopies.setMatrixAt(i, dummy.matrix);

        dummy.position.set(t.x + 1.1 * sc, t.y + 7.4 * sc, t.z - 0.8 * sc);
        dummy.scale.set(sc * 0.76, sc * 0.68, sc * 0.76);
        dummy.updateMatrix();
        upperCanopies.setMatrixAt(i, dummy.matrix);
      }

      trunks.instanceMatrix.needsUpdate = true;
      canopies.instanceMatrix.needsUpdate = true;
      upperCanopies.instanceMatrix.needsUpdate = true;
      root.add(trunks);
      root.add(canopies);
      root.add(upperCanopies);
    }

    function flushPonds(list) {
      if (list.length === 0) return;
      const ponds = new THREE.InstancedMesh(geoPond, matPondWater, list.length);
      const rims = new THREE.InstancedMesh(geoPond, matMudBund, list.length);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.rotation.set(0, 0, 0);

        dummy.position.set(p.x, p.y - 0.08, p.z);
        dummy.scale.set(p.rx + 1.1, 1.15, p.rz + 1.1);
        dummy.updateMatrix();
        rims.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, p.y + 0.08, p.z);
        dummy.scale.set(p.rx, 1, p.rz);
        dummy.updateMatrix();
        ponds.setMatrixAt(i, dummy.matrix);
      }
      rims.instanceMatrix.needsUpdate = true;
      ponds.instanceMatrix.needsUpdate = true;
      root.add(rims);
      root.add(ponds);
    }

    function flushThreshCircles(list) {
      if (list.length === 0) return;
      const discs = new THREE.InstancedMesh(geoThreshDisc, matThreshFloor, list.length);
      const posts = new THREE.InstancedMesh(geoHayPole, matBamboo, list.length);
      for (let i = 0; i < list.length; i++) {
        const tc = list[i];
        dummy.rotation.set(0, 0, 0);

        dummy.position.set(tc.x, tc.y, tc.z);
        dummy.scale.set(tc.r, 1, tc.r);
        dummy.updateMatrix();
        discs.setMatrixAt(i, dummy.matrix);

        dummy.position.set(tc.x, tc.y + 1.6, tc.z);
        dummy.scale.set(1, 0.55, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
      }
      discs.instanceMatrix.needsUpdate = true;
      posts.instanceMatrix.needsUpdate = true;
      root.add(discs);
      root.add(posts);
    }

    /* -----------------------------------------------------------------------
     * 4. Weather / Seasonal Palette Sync
     * --------------------------------------------------------------------- */

    function applyWeatherPalette(weather) {
      currentWeather = String(weather || 'clear').toLowerCase();
      const wet = currentWeather === 'rain' || currentWeather === 'mist';
      const snowy = currentWeather === 'snow';

      for (let i = 0; i < CROP_TYPES.length; i++) {
        const def = CROP_TYPES[i];
        const targetHex = wet ? def.wetColor : def.color;
        tmpColor.setHex(targetHex);
        if (snowy) {
          tmpColor.lerp(new THREE.Color(0xe2e8f0), 0.35);
        }
        matCropList[i].color.copy(tmpColor);
        matCropList[i].roughness = wet ? 0.32 : (def.id === 'paddy_flooded' ? 0.28 : 0.88);
      }

      if (snowy) {
        matThatch.color.setHex(0xd6d3d1);
        matHay.color.setHex(0xe2d9c5);
      } else {
        matThatch.color.setHex(0xa17a3c);
        matHay.color.setHex(0xc9a34c);
      }
    }

    /* -----------------------------------------------------------------------
     * 5. Main Rebuild Across All 56 Cities & Ecological Belts
     * --------------------------------------------------------------------- */

    function rebuild() {
      clearRoot();

      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const jungles = WORLD.api.getJungles ? WORLD.api.getJungles() : [];
      const halfW = WORLD.constants.HALF_WIDTH;
      const halfH = WORLD.constants.HALF_HEIGHT;
      const buckets = createBuckets();

      // A) Mid-Hills terraced paddies & dry-land bari clusters around hill cities
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        if (!city || city.belt === 'himalaya') continue;
        if (city.elevation >= 3400) continue;

        const rng = createRng(hashString('terrace:' + (city.id || city.name)));
        const isHill = city.belt === 'mid-hills';
        const cityRad = WORLD.api.safeNumber(city.radius, 150);

        if (isHill) {
          const clusterCount =
            cfg.hillClusterCount + (city.tier === 1 ? 2 : city.tier === 4 ? -1 : 0);
          for (let k = 0; k < Math.max(2, clusterCount); k++) {
            const ang = (k / Math.max(1, clusterCount)) * Math.PI * 2 + (rng() - 0.5) * 0.45;
            const dist = cityRad * (0.72 + rng() * 0.85) + 45;
            const tx = clamp(city.x + Math.sin(ang) * dist, -halfW + 180, halfW - 180);
            const tz = clamp(city.z + Math.cos(ang) * dist, -halfH + 180, halfH - 180);

            if (isInsideAnyJungle(tx, tz, jungles, 28)) continue;
            if (isInsideCityCore(tx, tz, cities, 0.42)) continue;
            collectHillTerraceCluster(tx, tz, city.region, rng, buckets);
          }
        } else {
          // Terai plains farmland patchwork around southern cities
          const patchCount = Math.max(3, Math.round(cfg.hillClusterCount * 0.8));
          for (let k = 0; k < patchCount; k++) {
            const ang = (k / patchCount) * Math.PI * 2 + (rng() - 0.5) * 0.5;
            const dist = cityRad * (0.78 + rng() * 1.1) + 55;
            const fx = clamp(city.x + Math.sin(ang) * dist, -halfW + 180, halfW - 180);
            const fz = clamp(city.z + Math.cos(ang) * dist, -halfH + 180, halfH - 180);

            if (isInsideAnyJungle(fx, fz, jungles, 36)) continue;
            if (isInsideCityCore(fx, fz, cities, 0.44)) continue;
            collectTeraiFieldPatch(fx, fz, city.region, rng, buckets);
          }
        }
      }

      // B) Additional broad Terai agricultural belt patches filling rural plains
      const beltRng = createRng(hashString('terai-belt-patchwork-v4'));
      for (let p = 0; p < cfg.teraiGridCount; p++) {
        const fx = (beltRng() - 0.5) * (WORLD.constants.WORLD_WIDTH - 900);
        const fz = 1150 + beltRng() * (halfH - 1450);
        if (isInsideAnyJungle(fx, fz, jungles, 48)) continue;
        if (isInsideCityCore(fx, fz, cities, 0.52)) continue;
        const nearest = WORLD.api.findNearestCity ? WORLD.api.findNearestCity(fx, fz) : null;
        const region = nearest && nearest.city ? nearest.city.region : 'Madhesh';
        collectTeraiFieldPatch(fx, fz, region, beltRng, buckets);
      }

      // Flush all InstancedMesh pools
      flushCropPlots(buckets);
      flushBoxes(buckets.stoneWalls, matStoneWall);
      flushBoxes(buckets.mudBunds, matMudBund);
      flushBoxes(buckets.channels, matChannelWater);
      flushHaystacks(buckets.haystacks);
      flushFarmerHuts(buckets.huts);
      flushScarecrows(buckets.scarecrows);
      flushShadeTrees(buckets.trees);
      flushPonds(buckets.ponds);
      flushThreshCircles(buckets.threshCircles);

      applyWeatherPalette(currentWeather);

      WORLD.api.setModuleHealth(
        'world/terracesAndFarms3d',
        'ok',
        stats.hillClusters + ' terrace blocks · ' + stats.teraiFields + ' Terai fields · ' +
        stats.haystacks + ' haystacks · ' + stats.farmerHuts + ' huts'
      );
      WORLD.hooks.emit('terraces:ready', Object.assign({}, stats));
    }

    /* -----------------------------------------------------------------------
     * 6. Lightweight Per-Frame Update (Scarecrow Wind Sway)
     * --------------------------------------------------------------------- */

    let elapsed = 0;
    function update(dt) {
      if (!visibleFlag || !cfg.swayEnabled || swayTargets.length === 0) return;
      const safeDt = Math.min(0.05, WORLD.api.safeNumber(dt, 0.016));
      elapsed += safeDt;

      for (let t = 0; t < swayTargets.length; t++) {
        const entry = swayTargets[t];
        const mesh = entry.mesh;
        const items = entry.items;
        const yOff = entry.yOff;
        for (let i = 0; i < items.length; i++) {
          const s = items[i];
          const tilt = Math.sin(elapsed * 2.2 + s.phase) * 0.065;
          dummy.position.set(s.x, s.y + yOff, s.z);
          dummy.rotation.set(tilt, s.ry, tilt * 0.6);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    }

    function setQuality(nextQuality) {
      if (!QUALITY_CONFIG[nextQuality]) return false;
      qualityKey = nextQuality;
      cfg = QUALITY_CONFIG[nextQuality];
      rebuild();
      return true;
    }

    function setVisible(show) {
      visibleFlag = !!show;
      root.visible = visibleFlag;
      return visibleFlag;
    }

    // Listen to global quality & weather hooks
    WORLD.hooks.on('engine3d:qualityChanged', function (payload) {
      if (payload && payload.quality && QUALITY_CONFIG[payload.quality]) {
        setQuality(payload.quality);
      }
    });

    WORLD.hooks.on('environment:weatherChanged', function (payload) {
      if (payload && payload.weather) {
        applyWeatherPalette(payload.weather);
      }
    });

    WORLD.hooks.on('atmosphere:weatherChanged', function (payload) {
      if (payload && payload.weather) {
        applyWeatherPalette(payload.weather);
      }
    });

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setQuality: setQuality,
      setVisible: setVisible,
      applyWeatherPalette: applyWeatherPalette,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/terracesAndFarms3d', sys);
    return sys;
  }

  WORLD.terracesAndFarms3dFactory = createTerracesAndFarms3D;
  /* __CBP_INSERT__ */
})(window);
/**
 * Nepal World 3D — Animated Rivers, Alpine Lakes, Ghats & Boat Piers (js/world/waterAnim3d.js)
 * Phase 3 Part B / 200+
 *
 * Brings Nepal's water network to life at 60 FPS:
 *   - All 5 major Nepal rivers (WORLD.api.getRivers()) rendered as smooth 3D
 *     terrain-hugging ribbons with animated flowing white-water foam chevrons
 *   - Instanced riverside granite boulders & gravel bank stones
 *   - Stepped stone river ghats placed near major cities close to riverbanks
 *   - All Atlas lakes (type === 'lake': Phewa, Begnas, Rara, Shey Phoksundo,
 *     Siddha Pokhari, Ganga Sagar, Bulbule Tal, Jakhore Tal) with shoreline
 *     stone rings, animated expanding ripple bands, wooden boat piers, and
 *     bobbing traditional Nepali wooden boats (Dunga)
 *   - Dynamic water tint & specular response synced to day/night/dusk cycle
 *
 * Zero-GC per-frame update loop safe for Lenovo i5 iGPU and Android phones.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/waterAnim3d.js');
  }

  // Visual radii & depth styling per known Nepali lake landmark
  const LAKE_PROFILES = {
    'phewa': { rx: 95, rz: 58, color: 0x0e7490, boats: 6, hasPier: true },
    'begnas': { rx: 72, rz: 46, color: 0x0f766e, boats: 4, hasPier: true },
    'rara': { rx: 112, rz: 66, color: 0x1d4ed8, boats: 3, hasPier: true },
    'phoksundo': { rx: 86, rz: 52, color: 0x0284c7, boats: 2, hasPier: false },
    'siddha': { rx: 32, rz: 22, color: 0x155e75, boats: 0, hasPier: false },
    'ganga': { rx: 36, rz: 24, color: 0x0d9488, boats: 1, hasPier: false },
    'bulbule': { rx: 40, rz: 28, color: 0x0e7490, boats: 2, hasPier: true },
    'jakhore': { rx: 52, rz: 36, color: 0x115e59, boats: 2, hasPier: true },
  };

  const DEFAULT_LAKE_PROFILE = {
    rx: 44,
    rz: 30,
    color: 0x0e7490,
    boats: 2,
    hasPier: true,
  };

  const RIVER_WIDTH_MAP = {
    koshi: 44,
    gandaki: 38,
    karnali: 42,
    bagmati: 26,
    mahakali: 34,
  };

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

  function getLakeProfile(landmark) {
    const name = String((landmark && landmark.name) || '').toLowerCase();
    const keys = Object.keys(LAKE_PROFILES);
    for (let i = 0; i < keys.length; i++) {
      if (name.indexOf(keys[i]) !== -1) {
        return LAKE_PROFILES[keys[i]];
      }
    }
    return DEFAULT_LAKE_PROFILE;
  }

  function distToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq < 1e-6) {
      const dx = px - ax;
      const dz = pz - az;
      return { dist: Math.sqrt(dx * dx + dz * dz), x: ax, z: az, t: 0 };
    }
    const t = WORLD.api.clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
    const cx = ax + abx * t;
    const cz = az + abz * t;
    const dx = px - cx;
    const dz = pz - cz;
    return { dist: Math.sqrt(dx * dx + dz * dz), x: cx, z: cz, t: t };
  }

  function createWaterAnim3D(engine) {
    if (!engine || !engine.ready) {
      return {
        rebuild: function () {},
        update: function () {},
        setFlowSpeed: function () {},
        getStats: function () {
          return {
            rivers: 0,
            riverSegments: 0,
            foamPatches: 0,
            boulders: 0,
            ghats: 0,
            lakes: 0,
            piers: 0,
            boats: 0,
            rippleRings: 0,
          };
        },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'water-anim-3d-root';
    engine.scene.add(root);

    let flowSpeed = 1.0;

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    // Shared materials (colors updated smoothly during day/night cycle)
    const matRiverDay = new THREE.Color(0x0ea5e9);
    const matRiverNight = new THREE.Color(0x0b2545);
    const matRiverDusk = new THREE.Color(0x3b82a6);

    const matRiver = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.16,
      metalness: 0.35,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });

    const matFoam = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const matBoulder = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.92,
      metalness: 0.05,
    });

    const matStoneGhat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.86,
      metalness: 0.06,
    });

    const matBrickAccent = new THREE.MeshStandardMaterial({
      color: 0x9a3412,
      roughness: 0.9,
      metalness: 0.04,
    });

    const matWoodPier = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      roughness: 0.9,
      metalness: 0.04,
    });

    const matBoatColors = [
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.65, metalness: 0.1 }),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.1 }),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, metalness: 0.1 }),
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65, metalness: 0.1 }),
    ];

    const matRipple = new THREE.MeshBasicMaterial({
      color: 0xf0f9ff,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    // Reusable geometries
    const geoBoulder = new THREE.DodecahedronGeometry(1.0, 0);
    const geoFoam = new THREE.PlaneGeometry(1.0, 1.0);
    const geoBoatHull = new THREE.BoxGeometry(2.4, 0.85, 6.2);
    const geoBoatTrim = new THREE.BoxGeometry(2.6, 0.25, 4.8);
    const geoRipple = new THREE.RingGeometry(0.84, 1.0, 24);

    // Animated registries (zero per-frame allocations)
    const foamItems = [];
    const lakeMeshes = [];
    const rippleItems = [];
    const boatItems = [];
    const tmpColor = new THREE.Color();
    const dummy = new THREE.Object3D();

    const stats = {
      rivers: 0,
      riverSegments: 0,
      foamPatches: 0,
      boulders: 0,
      ghats: 0,
      lakes: 0,
      piers: 0,
      boats: 0,
      rippleRings: 0,
    };

    function clearRoot() {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      foamItems.length = 0;
      lakeMeshes.length = 0;
      rippleItems.length = 0;
      boatItems.length = 0;
      stats.rivers = 0;
      stats.riverSegments = 0;
      stats.foamPatches = 0;
      stats.boulders = 0;
      stats.ghats = 0;
      stats.lakes = 0;
      stats.piers = 0;
      stats.boats = 0;
      stats.rippleRings = 0;
    }

    /**
     * Builds a smooth ribbon mesh for a river polyline, plus instanced bank boulders
     * and animated white-water foam patches flowing downstream.
     */
    function buildRiverRibbon(river, boulderList, foamList) {
      const pts = river.points;
      if (!pts || pts.length < 2) return;

      const width = RIVER_WIDTH_MAP[river.id] || 32;
      const halfW = width * 0.5;
      const rng = createRng(hashString(river.id || river.name));
      const positions = [];
      const indices = [];
      let vertOffset = 0;

      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0];
        const az = pts[i][1];
        const bx = pts[i + 1][0];
        const bz = pts[i + 1][1];
        const dx = bx - ax;
        const dz = bz - az;
        const segLen = Math.sqrt(dx * dx + dz * dz);
        if (segLen < 1) continue;

        const nx = -dz / segLen;
        const nz = dx / segLen;
        const steps = Math.max(4, Math.min(28, Math.round(segLen / 110)));

        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const cx = ax + dx * u;
          const cz = az + dz * u;
          const cy = getGroundY(cx, cz) + 0.65;

          const lx = cx + nx * halfW;
          const lz = cz + nz * halfW;
          const rx = cx - nx * halfW;
          const rz = cz - nz * halfW;

          positions.push(lx, cy, lz);
          positions.push(rx, cy, rz);

          if (s > 0) {
            const base = vertOffset + (s - 1) * 2;
            indices.push(base, base + 1, base + 2);
            indices.push(base + 1, base + 3, base + 2);
          }

          // Collect riverside granite boulders along left/right banks
          if (s % 2 === 0) {
            const side = rng() > 0.5 ? 1 : -1;
            const bankOff = halfW + 2.5 + rng() * 6.5;
            const bxPos = cx + nx * bankOff * side;
            const bzPos = cz + nz * bankOff * side;
            const byPos = getGroundY(bxPos, bzPos);
            boulderList.push({
              x: bxPos,
              y: byPos + 0.4,
              z: bzPos,
              sx: 1.6 + rng() * 2.8,
              sy: 0.9 + rng() * 1.4,
              sz: 1.5 + rng() * 2.6,
              ry: rng() * Math.PI * 2,
            });
            stats.boulders += 1;
          }
        }
        vertOffset += (steps + 1) * 2;

        // Animated downstream foam chevrons (denser on steeper segments)
        const elevA = WORLD.api.getElevationAt(ax, az);
        const elevB = WORLD.api.getElevationAt(bx, bz);
        const steepness = Math.abs(elevA - elevB) / Math.max(100, segLen);
        const foamCount = Math.max(2, Math.min(10, Math.round((segLen / 180) * (1 + steepness * 1.5))));
        const yaw = Math.atan2(dx, dz);

        for (let f = 0; f < foamCount; f++) {
          foamList.push({
            ax: ax,
            az: az,
            bx: bx,
            bz: bz,
            nx: nx,
            nz: nz,
            phase: f / foamCount + rng() * 0.2,
            latOffset: (rng() - 0.5) * width * 0.58,
            scaleX: 2.8 + rng() * 3.4,
            scaleZ: 9.0 + rng() * 9.0,
            speed: 0.08 + steepness * 0.06 + rng() * 0.04,
            yaw: yaw,
          });
          stats.foamPatches += 1;
        }

        stats.riverSegments += 1;
      }

      if (positions.length >= 6 && indices.length >= 3) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, matRiver);
        mesh.name = 'river:' + (river.id || 'stream');
        root.add(mesh);
        stats.rivers += 1;
      }
    }

    /**
     * Builds stepped stone riverside Ghat (stairs down into river) near major cities
     */
    function buildRiverGhat(x, z, yaw) {
      const g = new THREE.Group();
      const baseY = getGroundY(x, z);
      g.position.set(x, baseY, z);
      g.rotation.y = yaw;

      // 4 stepped stone descending tiers
      for (let s = 0; s < 4; s++) {
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(28, 1.0, 2.4),
          s % 2 === 0 ? matStoneGhat : matBrickAccent
        );
        step.position.set(0, 1.8 - s * 0.55, s * 2.1);
        g.add(step);
      }

      // Twin small corner lamps/shrine pillars flanking the ghat entrance
      const pillarGeo = new THREE.BoxGeometry(1.8, 5.2, 1.8);
      const pL = new THREE.Mesh(pillarGeo, matBrickAccent);
      pL.position.set(-12.5, 3.2, -1.2);
      g.add(pL);

      const pR = new THREE.Mesh(pillarGeo, matBrickAccent);
      pR.position.set(12.5, 3.2, -1.2);
      g.add(pR);

      const capGeo = new THREE.ConeGeometry(1.6, 2.1, 4);
      const cL = new THREE.Mesh(capGeo, matStoneGhat);
      cL.rotation.y = Math.PI * 0.25;
      cL.position.set(-12.5, 6.8, -1.2);
      g.add(cL);

      const cR = new THREE.Mesh(capGeo, matStoneGhat);
      cR.rotation.y = Math.PI * 0.25;
      cR.position.set(12.5, 6.8, -1.2);
      g.add(cR);

      stats.ghats += 1;
      return g;
    }

    /**
     * Wooden boat pier extending into a Nepali lake
     */
    function buildLakePier(x, y, z, yaw, length) {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = yaw;

      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, length), matWoodPier);
      deck.position.set(0, 0.9, length * 0.5);
      g.add(deck);

      const postGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.2, 6);
      const postCount = Math.max(2, Math.round(length / 5));
      for (let i = 0; i <= postCount; i++) {
        const pz = (i / postCount) * length;
        const pL = new THREE.Mesh(postGeo, matWoodPier);
        pL.position.set(-1.7, -0.35, pz);
        g.add(pL);

        const pR = new THREE.Mesh(postGeo, matWoodPier);
        pR.position.set(1.7, -0.35, pz);
        g.add(pR);
      }

      stats.piers += 1;
      return g;
    }

    /**
     * Traditional Nepali colorful wooden boat (Dunga)
     */
    function buildWoodenBoat(colorIdx) {
      const g = new THREE.Group();
      const matHull = matBoatColors[colorIdx % matBoatColors.length];
      const hull = new THREE.Mesh(geoBoatHull, matHull);
      hull.position.y = 0.25;
      g.add(hull);

      const trim = new THREE.Mesh(geoBoatTrim, matWoodPier);
      trim.position.y = 0.72;
      g.add(trim);

      const prowGeo = new THREE.ConeGeometry(1.15, 2.2, 4);
      const bow = new THREE.Mesh(prowGeo, matHull);
      bow.rotation.x = Math.PI * 0.5;
      bow.rotation.y = Math.PI * 0.25;
      bow.position.set(0, 0.4, 4.0);
      g.add(bow);

      const stern = new THREE.Mesh(prowGeo, matHull);
      stern.rotation.x = -Math.PI * 0.5;
      stern.rotation.y = Math.PI * 0.25;
      stern.position.set(0, 0.4, -4.0);
      g.add(stern);

      return g;
    }

    /**
     * Builds an animated alpine / valley lake with stone shoreline curb,
     * expanding water ripple rings, boat pier, and bobbing wooden boats.
     */
    function buildLake(landmark, rng) {
      const profile = getLakeProfile(landmark);
      const lx = landmark.worldX;
      const lz = landmark.worldZ;
      const ly = getGroundY(lx, lz) + 0.85;

      const g = new THREE.Group();
      g.name = 'lake:' + (landmark.id || landmark.name);
      g.position.set(lx, ly, lz);

      // Oval lake surface disc
      const lakeMat = new THREE.MeshStandardMaterial({
        color: profile.color,
        roughness: 0.12,
        metalness: 0.42,
        transparent: true,
        opacity: 0.88,
      });
      const lakeGeo = new THREE.CylinderGeometry(1, 1, 0.55, 28);
      const surface = new THREE.Mesh(lakeGeo, lakeMat);
      surface.scale.set(profile.rx, 1, profile.rz);
      surface.position.y = 0.15;
      g.add(surface);
      lakeMeshes.push({ mesh: surface, mat: lakeMat, baseColor: new THREE.Color(profile.color) });

      // Stone shoreline embankment rim
      const rimGeo = new THREE.CylinderGeometry(1.045, 1.07, 0.75, 28);
      const rim = new THREE.Mesh(rimGeo, matStoneGhat);
      rim.scale.set(profile.rx, 1, profile.rz);
      rim.position.y = -0.18;
      g.add(rim);

      // Expanding animated concentric ripple rings on the lake surface
      const ringCount = 3;
      for (let r = 0; r < ringCount; r++) {
        const ring = new THREE.Mesh(geoRipple, matRipple);
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.set(
          (rng() - 0.5) * profile.rx * 0.45,
          0.52,
          (rng() - 0.5) * profile.rz * 0.45
        );
        g.add(ring);
        rippleItems.push({
          mesh: ring,
          phase: r / ringCount + rng() * 0.3,
          baseScale: Math.min(profile.rx, profile.rz) * 0.14,
          maxScale: Math.min(profile.rx, profile.rz) * 0.62,
        });
        stats.rippleRings += 1;
      }

      // Optional wooden boat pier
      if (profile.hasPier) {
        const pierAng = rng() * Math.PI * 2;
        const px = Math.sin(pierAng) * profile.rx * 0.96;
        const pz = Math.cos(pierAng) * profile.rz * 0.96;
        g.add(buildLakePier(px, 0.15, pz, pierAng + Math.PI, Math.min(20, profile.rz * 0.45)));
      }

      // Floating traditional wooden boats bobbing & gently drifting
      for (let b = 0; b < profile.boats; b++) {
        const boat = buildWoodenBoat(b);
        const orbitAng = (b / Math.max(1, profile.boats)) * Math.PI * 2;
        const orbitRx = profile.rx * (0.28 + rng() * 0.34);
        const orbitRz = profile.rz * (0.28 + rng() * 0.34);
        boat.position.set(Math.sin(orbitAng) * orbitRx, 0.35, Math.cos(orbitAng) * orbitRz);
        g.add(boat);
        boatItems.push({
          mesh: boat,
          angle: orbitAng,
          rx: orbitRx,
          rz: orbitRz,
          speed: 0.04 + rng() * 0.04,
          bobPhase: rng() * Math.PI * 2,
        });
        stats.boats += 1;
      }

      root.add(g);
      stats.lakes += 1;
    }

    function flushInstancedBoulders(boulderList) {
      if (boulderList.length === 0) return;
      const mesh = new THREE.InstancedMesh(geoBoulder, matBoulder, boulderList.length);
      for (let i = 0; i < boulderList.length; i++) {
        const b = boulderList[i];
        dummy.position.set(b.x, b.y, b.z);
        dummy.rotation.set(0, b.ry, 0);
        dummy.scale.set(b.sx, b.sy, b.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      root.add(mesh);
    }

    let foamMesh = null;
    function flushInstancedFoam(foamList) {
      foamMesh = null;
      if (foamList.length === 0) return;
      foamMesh = new THREE.InstancedMesh(geoFoam, matFoam, foamList.length);
      for (let i = 0; i < foamList.length; i++) {
        const f = foamList[i];
        const u = f.phase % 1;
        const fx = f.ax + (f.bx - f.ax) * u + f.nx * f.latOffset;
        const fz = f.az + (f.bz - f.az) * u + f.nz * f.latOffset;
        const fy = getGroundY(fx, fz) + 0.92;
        dummy.position.set(fx, fy, fz);
        dummy.rotation.set(-Math.PI * 0.5, 0, f.yaw);
        dummy.scale.set(f.scaleX, f.scaleZ, 1);
        dummy.updateMatrix();
        foamMesh.setMatrixAt(i, dummy.matrix);
      }
      foamMesh.instanceMatrix.needsUpdate = true;
      root.add(foamMesh);
    }

    function rebuild() {
      clearRoot();

      const rivers = WORLD.api.getRivers ? WORLD.api.getRivers() : [];
      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const landmarks = WORLD.api.getLandmarks ? WORLD.api.getLandmarks() : [];

      const boulderList = [];
      for (let i = 0; i < rivers.length; i++) {
        buildRiverRibbon(rivers[i], boulderList, foamItems);
      }
      flushInstancedBoulders(boulderList);
      flushInstancedFoam(foamItems);

      // Place stepped river ghats near Tier 1 & 2 cities close to a major river
      for (let c = 0; c < cities.length; c++) {
        const city = cities[c];
        if (!city || city.tier > 2) continue;
        let best = null;
        for (let r = 0; r < rivers.length; r++) {
          const pts = rivers[r].points;
          if (!pts || pts.length < 2) continue;
          for (let k = 0; k < pts.length - 1; k++) {
            const hit = distToSegment(city.x, city.z, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]);
            if (hit.dist < 420 && (!best || hit.dist < best.dist)) {
              best = hit;
            }
          }
        }
        if (best) {
          const yaw = Math.atan2(best.x - city.x, best.z - city.z);
          root.add(buildRiverGhat(best.x, best.z, yaw));
        }
      }

      // Build animated lakes for every lake landmark in worldAtlas.js
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        if (!lm || typeof lm.worldX !== 'number' || typeof lm.worldZ !== 'number') continue;
        if (lm.type === 'lake') {
          buildLake(lm, createRng(hashString(lm.id || lm.name)));
        }
      }

      WORLD.api.setModuleHealth(
        'world/waterAnim3d',
        'ok',
        stats.rivers + ' rivers · ' + stats.lakes + ' lakes · ' +
        stats.ghats + ' ghats · ' + stats.boats + ' boats'
      );
      WORLD.hooks.emit('waterAnim:ready', Object.assign({}, stats));
    }

    let elapsed = 0;
    function update(dt) {
      const safeDt = Math.min(0.05, WORLD.api.safeNumber(dt, 0.016)) * flowSpeed;
      elapsed += safeDt;

      // 1. Scroll white-water foam chevrons smoothly downstream
      if (foamMesh && foamItems.length > 0) {
        for (let i = 0; i < foamItems.length; i++) {
          const f = foamItems[i];
          const u = (f.phase + elapsed * f.speed) % 1;
          const fx = f.ax + (f.bx - f.ax) * u + f.nx * f.latOffset;
          const fz = f.az + (f.bz - f.az) * u + f.nz * f.latOffset;
          const fy = getGroundY(fx, fz) + 0.92;
          dummy.position.set(fx, fy, fz);
          dummy.rotation.set(-Math.PI * 0.5, 0, f.yaw);
          dummy.scale.set(f.scaleX, f.scaleZ, 1);
          dummy.updateMatrix();
          foamMesh.setMatrixAt(i, dummy.matrix);
        }
        foamMesh.instanceMatrix.needsUpdate = true;
      }

      // 2. Expand concentric ripple rings on alpine/valley lakes
      for (let i = 0; i < rippleItems.length; i++) {
        const rp = rippleItems[i];
        const cycle = (rp.phase + elapsed * 0.22) % 1;
        const sc = rp.baseScale + (rp.maxScale - rp.baseScale) * cycle;
        rp.mesh.scale.set(sc, sc, 1);
      }
      matRipple.opacity = 0.22 + Math.sin(elapsed * 2.1) * 0.12;

      // 3. Gently drift & bob wooden Dunga boats
      for (let i = 0; i < boatItems.length; i++) {
        const bt = boatItems[i];
        bt.angle += bt.speed * safeDt;
        const nx = Math.sin(bt.angle) * bt.rx;
        const nz = Math.cos(bt.angle) * bt.rz;
        const heading = Math.atan2(Math.cos(bt.angle) * bt.rx, -Math.sin(bt.angle) * bt.rz);
        bt.mesh.position.set(nx, 0.35 + Math.sin(elapsed * 2.4 + bt.bobPhase) * 0.16, nz);
        bt.mesh.rotation.y = heading;
        bt.mesh.rotation.z = Math.sin(elapsed * 1.9 + bt.bobPhase) * 0.045;
      }
    }

    // Sync water colors smoothly with day / dusk / night sky cycle
    WORLD.hooks.on('environment:timeChanged', function (payload) {
      if (!payload) return;
      const dayFactor = WORLD.api.clamp(WORLD.api.safeNumber(payload.dayFactor, 1), 0, 1);
      tmpColor.copy(matRiverNight).lerp(matRiverDay, dayFactor);
      if (dayFactor > 0.2 && dayFactor < 0.55) {
        tmpColor.lerp(matRiverDusk, 0.35);
      }
      matRiver.color.copy(tmpColor);
      matFoam.opacity = 0.22 + dayFactor * 0.38;

      for (let i = 0; i < lakeMeshes.length; i++) {
        const lm = lakeMeshes[i];
        lm.mat.color.copy(matRiverNight).lerp(lm.baseColor, dayFactor);
      }
    });

    function setFlowSpeed(speed) {
      flowSpeed = WORLD.api.clamp(WORLD.api.safeNumber(speed, 1.0), 0.1, 4.0);
      return flowSpeed;
    }

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setFlowSpeed: setFlowSpeed,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/waterAnim3d', sys);
    return sys;
  }

  WORLD.waterAnim3dFactory = createWaterAnim3D;
  /* __CBP_INSERT__ */
})(window);
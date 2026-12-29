/**
 * Nepal World 3D — Electricity, Hydropower & Water Supply Infrastructure (js/world/utilities3d.js)
 * Phase 2 / 200+
 *
 * Adds real-world utility systems across Nepal's 56 cities, villages & 5 major rivers:
 *   - Hydropower concrete dams, penstocks, spillways & turbine houses on northern river gorges
 *   - Grid substations with fenced transformers & high-voltage ceramic insulators
 *   - Sagging catenary-style overhead power lines linking highway pylon corridors
 *   - City & highway streetlights with automatic dusk/night emissive glow
 *   - Hilltop gravity water reservoirs/tanks, intake pump stations & main supply pipelines
 *
 * Built with batched InstancedMesh + shared materials for 60 FPS on Lenovo i5 iGPU + Android.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/utilities3d.js');
  }

  function createUtilities3D(engine) {
    if (!engine || !engine.ready) {
      return {
        update: function () {},
        setStreetlights: function () {},
        getStats: function () { return { dams: 0, substations: 0, streetlights: 0, waterTanks: 0 }; },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'utilities-3d-root';
    engine.scene.add(root);

    const atlas = WORLD.atlas || { cities: [], rivers: [], roads: [] };
    const cityMap = new Map();
    for (let i = 0; i < atlas.cities.length; i++) {
      cityMap.set(atlas.cities[i].id, atlas.cities[i]);
    }

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    function seeded(seed) {
      let s = seed >>> 0;
      return function () {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }

    // Shared materials (kept minimal for low shader switches)
    const matConcrete = new THREE.MeshStandardMaterial({ color: 0xb7bcc4, roughness: 0.9, metalness: 0.05 });
    const matConcreteDark = new THREE.MeshStandardMaterial({ color: 0x6f7782, roughness: 0.92, metalness: 0.08 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0x8b98a8, roughness: 0.48, metalness: 0.68 });
    const matRoofBlue = new THREE.MeshStandardMaterial({ color: 0x2f6fa5, roughness: 0.52, metalness: 0.35 });
    const matWaterTank = new THREE.MeshStandardMaterial({ color: 0x3b82b6, roughness: 0.35, metalness: 0.25 });
    const matPipe = new THREE.MeshStandardMaterial({ color: 0x5f748c, roughness: 0.6, metalness: 0.42 });
    const matSpillwater = new THREE.MeshStandardMaterial({
      color: 0xbfe9ff,
      roughness: 0.2,
      metalness: 0.12,
      transparent: true,
      opacity: 0.86,
    });
    const matTransformer = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.55, metalness: 0.55 });
    const matInsulator = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.2 });
    const matFence = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.7, metalness: 0.5 });
    const matCable = new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.72 });

    // Streetlight bulb material toggles emissive strength smoothly between day & night
    const matLampBulb = new THREE.MeshStandardMaterial({
      color: 0xffe4a3,
      emissive: 0xffb347,
      emissiveIntensity: 0.05,
      roughness: 0.25,
      metalness: 0.1,
    });

    const stats = {
      dams: 0,
      substations: 0,
      cableSpans: 0,
      streetlights: 0,
      waterTanks: 0,
      pipelines: 0,
    };

    // -----------------------------------------------------------------------
    // 1. Hydropower Dams & Powerhouses on Nepal's 5 Major Rivers
    // -----------------------------------------------------------------------
    function buildHydropowerDams() {
      const group = new THREE.Group();
      group.name = 'hydropower-dams';
      const rivers = atlas.rivers || [];

      for (let i = 0; i < rivers.length; i++) {
        const river = rivers[i];
        const pts = river.points;
        if (!pts || pts.length < 3) continue;

        // Place dam in the upper gorge segment (index 1 -> 2 or 0 -> 1)
        const pA = pts[Math.min(1, pts.length - 2)];
        const pB = pts[Math.min(2, pts.length - 1)];
        const dx = pB[0] - pA[0];
        const dz = pB[1] - pA[1];
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        const yaw = Math.atan2(dx, dz);

        const damX = (pA[0] + pB[0]) * 0.5;
        const damZ = (pA[1] + pB[1]) * 0.5;
        const baseY = getGroundY(damX, damZ);

        const dam = new THREE.Group();
        dam.position.set(damX, baseY, damZ);
        dam.rotation.y = yaw;

        // Main gravity concrete wall across the river valley
        const wallWidth = Math.max(46, (river.width || 24) * 2.1);
        const wallHeight = 20;
        const wall = new THREE.Mesh(
          new THREE.BoxGeometry(wallWidth, wallHeight, 11),
          matConcrete
        );
        wall.position.y = wallHeight * 0.42;
        dam.add(wall);

        // Crest service roadway along the top of the dam
        const crest = new THREE.Mesh(
          new THREE.BoxGeometry(wallWidth + 4, 2.2, 13.5),
          matConcreteDark
        );
        crest.position.y = wallHeight * 0.92;
        dam.add(crest);

        // Spillway chutes & foaming water ribbon
        const gateCount = 3;
        const gateGeo = new THREE.BoxGeometry(wallWidth * 0.16, 4.5, 2.5);
        const chuteGeo = new THREE.PlaneGeometry(wallWidth * 0.14, wallHeight * 0.96);
        for (let g = 0; g < gateCount; g++) {
          const offsetX = (g - 1) * (wallWidth * 0.24);
          const gate = new THREE.Mesh(gateGeo, matSteel);
          gate.position.set(offsetX, wallHeight * 0.85, 5.8);
          dam.add(gate);

          const chute = new THREE.Mesh(chuteGeo, matSpillwater);
          chute.position.set(offsetX, wallHeight * 0.44, 6.2);
          chute.rotation.x = -0.22;
          dam.add(chute);
        }

        // Flanking abutment buttresses anchored into gorge walls
        const abutmentGeo = new THREE.BoxGeometry(10, wallHeight + 5, 16);
        const leftAbut = new THREE.Mesh(abutmentGeo, matConcreteDark);
        leftAbut.position.set(-wallWidth * 0.52, wallHeight * 0.48, 0);
        dam.add(leftAbut);

        const rightAbut = new THREE.Mesh(abutmentGeo, matConcreteDark);
        rightAbut.position.set(wallWidth * 0.52, wallHeight * 0.48, 0);
        dam.add(rightAbut);

        // Twin steel penstock pipes descending into the powerhouse
        const penGeo = new THREE.CylinderGeometry(1.7, 1.7, 19, 8);
        for (let p = 0; p < 2; p++) {
          const pen = new THREE.Mesh(penGeo, matSteel);
          pen.position.set(wallWidth * 0.22 + p * 4.5, 8.5, 11.5);
          pen.rotation.x = 0.78;
          dam.add(pen);
        }

        // Turbine powerhouse shed below the dam
        const house = new THREE.Mesh(
          new THREE.BoxGeometry(20, 9.5, 13),
          matConcrete
        );
        house.position.set(wallWidth * 0.25, 4.2, 22);
        dam.add(house);

        const roof = new THREE.Mesh(
          new THREE.BoxGeometry(21.5, 1.4, 14.5),
          matRoofBlue
        );
        roof.position.set(wallWidth * 0.25, 9.5, 22);
        dam.add(roof);

        // Small warning beacon on top of the dam crest
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.9, 6, 6),
          matLampBulb
        );
        beacon.position.set(0, wallHeight + 2.4, 0);
        dam.add(beacon);

        // Transmission take-off mast behind the powerhouse
        const mast = new THREE.Mesh(
          new THREE.CylinderGeometry(0.55, 1.35, 22, 6),
          matSteel
        );
        mast.position.set(wallWidth * 0.25, 14, 30);
        dam.add(mast);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(10, 0.7, 0.7), matSteel);
        arm.position.set(wallWidth * 0.25, 22, 30);
        dam.add(arm);

        group.add(dam);
        stats.dams += 1;
      }

      root.add(group);
    }

    // -----------------------------------------------------------------------
    // 2. Grid Substations around Major Cities & Regional Hubs
    // -----------------------------------------------------------------------
    function buildSubstations() {
      const group = new THREE.Group();
      group.name = 'grid-substations';
      const padGeo = new THREE.BoxGeometry(24, 1.2, 18);
      const txGeo = new THREE.BoxGeometry(4.2, 4.4, 3.2);
      const insGeo = new THREE.CylinderGeometry(0.28, 0.36, 2.2, 6);
      const controlGeo = new THREE.BoxGeometry(8, 4.6, 5.2);
      const gantryPostGeo = new THREE.BoxGeometry(0.55, 9.5, 0.55);
      const gantryBeamGeo = new THREE.BoxGeometry(19, 0.5, 0.5);

      const cities = atlas.cities || [];
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        if (city.tier !== 'metro' && city.tier !== 'city') continue;

        const r = Math.max(46, (city.radius || 90) * 0.85);
        const angle = (i * 1.9 + 0.7) % (Math.PI * 2);
        const sx = city.x + Math.cos(angle) * r;
        const sz = city.z + Math.sin(angle) * r;
        const sy = getGroundY(sx, sz);

        const sub = new THREE.Group();
        sub.position.set(sx, sy, sz);
        sub.rotation.y = angle + Math.PI * 0.5;

        const pad = new THREE.Mesh(padGeo, matConcreteDark);
        pad.position.y = 0.2;
        sub.add(pad);

        // Two main step-down transformers
        for (let t = 0; t < 2; t++) {
          const tx = new THREE.Mesh(txGeo, matTransformer);
          tx.position.set(-5.2 + t * 6.4, 2.8, -1.8);
          sub.add(tx);

          for (let k = -1; k <= 1; k += 2) {
            const ins = new THREE.Mesh(insGeo, matInsulator);
            ins.position.set(-5.2 + t * 6.4 + k * 1.0, 5.8, -1.8);
            sub.add(ins);
          }
        }

        // Control room building
        const ctrl = new THREE.Mesh(controlGeo, matConcrete);
        ctrl.position.set(6.5, 2.9, 4.2);
        sub.add(ctrl);

        const ctrlRoof = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.6, 5.8), matRoofBlue);
        ctrlRoof.position.set(6.5, 5.4, 4.2);
        sub.add(ctrlRoof);

        // Overhead steel busbar gantry frame
        const leftPost = new THREE.Mesh(gantryPostGeo, matSteel);
        leftPost.position.set(-9.2, 5.2, -5.6);
        sub.add(leftPost);

        const rightPost = new THREE.Mesh(gantryPostGeo, matSteel);
        rightPost.position.set(9.2, 5.2, -5.6);
        sub.add(rightPost);

        const beam = new THREE.Mesh(gantryBeamGeo, matSteel);
        beam.position.set(0, 9.6, -5.6);
        sub.add(beam);

        // Low perimeter rail markers
        const frontFence = new THREE.Mesh(new THREE.BoxGeometry(24, 1.3, 0.25), matFence);
        frontFence.position.set(0, 1.4, 8.9);
        sub.add(frontFence);

        const backFence = new THREE.Mesh(new THREE.BoxGeometry(24, 1.3, 0.25), matFence);
        backFence.position.set(0, 1.4, -8.9);
        sub.add(backFence);

        group.add(sub);
        stats.substations += 1;
      }

      root.add(group);
    }

    // -----------------------------------------------------------------------
    // 3. Catenary-Style Overhead Transmission Cables along Highways
    // -----------------------------------------------------------------------
    function buildTransmissionCables() {
      const positions = [];
      const roads = atlas.roads || [];
      const spanDist = 175;
      const pylonTopOffset = 15.8;
      const sideOffset = 14;
      const crossArm = 3.2;

      for (let i = 0; i < roads.length; i++) {
        const road = roads[i];
        if (road.type !== 'highway') continue;
        const a = cityMap.get(road.from);
        const b = cityMap.get(road.to);
        if (!a || !b) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const steps = Math.max(1, Math.floor(dist / spanDist));
        if (steps < 2) continue;

        const nx = (-dz / dist) * sideOffset;
        const nz = (dx / dist) * sideOffset;
        const armX = (-dz / dist) * crossArm;
        const armZ = (dx / dist) * crossArm;

        for (let s = 1; s < steps - 1; s++) {
          const t0 = s / steps;
          const t1 = (s + 1) / steps;

          const x0 = a.x + dx * t0 + nx;
          const z0 = a.z + dz * t0 + nz;
          const x1 = a.x + dx * t1 + nx;
          const z1 = a.z + dz * t1 + nz;

          const y0 = getGroundY(x0, z0) + pylonTopOffset;
          const y1 = getGroundY(x1, z1) + pylonTopOffset;

          // Left and right twin wire catenaries approximated with 4 sub-segments
          for (let side = -1; side <= 1; side += 2) {
            const ox = armX * side;
            const oz = armZ * side;
            const subSegs = 4;
            for (let k = 0; k < subSegs; k++) {
              const u0 = k / subSegs;
              const u1 = (k + 1) / subSegs;
              const sag0 = Math.sin(u0 * Math.PI) * 3.1;
              const sag1 = Math.sin(u1 * Math.PI) * 3.1;

              positions.push(
                x0 + (x1 - x0) * u0 + ox,
                y0 + (y1 - y0) * u0 - sag0,
                z0 + (z1 - z0) * u0 + oz,
                x0 + (x1 - x0) * u1 + ox,
                y0 + (y1 - y0) * u1 - sag1,
                z0 + (z1 - z0) * u1 + oz
              );
            }
          }
          stats.cableSpans += 1;
        }
      }

      if (positions.length > 0) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const lines = new THREE.LineSegments(geo, matCable);
        lines.name = 'transmission-cables';
        root.add(lines);
      }
    }

    // -----------------------------------------------------------------------
    // 4. Batched Instanced Streetlights along Cities & Highways
    // -----------------------------------------------------------------------
    function buildStreetlights() {
      const q = engine.getQuality();
      const density = q === 'low' ? 0.5 : q === 'high' ? 1.0 : 0.78;
      const poles = [];
      const cities = atlas.cities || [];
      const rand = seeded(99217);

      // Ring lights around cities and towns
      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        const baseCount = city.tier === 'metro' ? 18 : city.tier === 'city' ? 10 : 5;
        const count = Math.max(3, Math.round(baseCount * density));
        const ringR = Math.max(22, (city.radius || 50) * 0.42);

        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2 + (rand() - 0.5) * 0.14;
          const r = ringR * (0.72 + (k % 2) * 0.36);
          const lx = city.x + Math.cos(ang) * r;
          const lz = city.z + Math.sin(ang) * r;
          const ly = getGroundY(lx, lz);
          poles.push({ x: lx, y: ly, z: lz, yaw: ang });
        }
      }

      // Sparse highway streetlights near metro corridors
      const roads = atlas.roads || [];
      for (let i = 0; i < roads.length; i++) {
        const road = roads[i];
        if (road.type !== 'highway' && road.type !== 'avenue') continue;
        const a = cityMap.get(road.from);
        const b = cityMap.get(road.to);
        if (!a || !b) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const step = q === 'low' ? 220 : 140;
        const count = Math.min(12, Math.floor(dist / step));
        const nx = (-dz / dist) * 7.2;
        const nz = (dx / dist) * 7.2;
        const yaw = Math.atan2(dx, dz);

        for (let s = 1; s < count; s++) {
          const t = s / count;
          const lx = a.x + dx * t + nx;
          const lz = a.z + dz * t + nz;
          poles.push({ x: lx, y: getGroundY(lx, lz), z: lz, yaw: yaw });
        }
      }

      if (poles.length === 0) return;

      const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 7.6, 5);
      const armGeo = new THREE.BoxGeometry(0.18, 0.18, 2.0);
      const bulbGeo = new THREE.SphereGeometry(0.42, 6, 5);

      const poleInst = new THREE.InstancedMesh(poleGeo, matSteel, poles.length);
      const armInst = new THREE.InstancedMesh(armGeo, matSteel, poles.length);
      const bulbInst = new THREE.InstancedMesh(bulbGeo, matLampBulb, poles.length);

      const dummy = new THREE.Object3D();
      for (let i = 0; i < poles.length; i++) {
        const p = poles[i];
        dummy.position.set(p.x, p.y + 3.8, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);

        const ox = Math.sin(p.yaw) * 0.9;
        const oz = Math.cos(p.yaw) * 0.9;
        dummy.position.set(p.x + ox, p.y + 7.45, p.z + oz);
        dummy.updateMatrix();
        armInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x + ox * 1.9, p.y + 7.2, p.z + oz * 1.9);
        dummy.updateMatrix();
        bulbInst.setMatrixAt(i, dummy.matrix);
      }

      poleInst.instanceMatrix.needsUpdate = true;
      armInst.instanceMatrix.needsUpdate = true;
      bulbInst.instanceMatrix.needsUpdate = true;

      root.add(poleInst, armInst, bulbInst);
      stats.streetlights = poles.length;
    }

    // -----------------------------------------------------------------------
    // 5. Hilltop Water Supply Tanks, Reservoirs & Pipelines
    // -----------------------------------------------------------------------
    function buildWaterSupply() {
      const group = new THREE.Group();
      group.name = 'water-supply-network';
      const cities = atlas.cities || [];
      const rand = seeded(41177);

      const pipePositions = [];
      const tankCylGeo = new THREE.CylinderGeometry(4.2, 4.4, 5.2, 10);
      const tankCapGeo = new THREE.ConeGeometry(4.8, 1.8, 10);
      const standGeo = new THREE.CylinderGeometry(0.45, 0.55, 7.5, 5);
      const pumpGeo = new THREE.BoxGeometry(5.5, 3.6, 4.2);

      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        // Pick an elevated point uphill (northward / slightly offset) for gravity feed
        const ang = -Math.PI * 0.5 + (rand() - 0.5) * 1.25;
        const offsetR = Math.max(36, (city.radius || 55) * 0.72);
        const tx = city.x + Math.cos(ang) * offsetR;
        const tz = city.z + Math.sin(ang) * offsetR;
        const ty = getGroundY(tx, tz);

        const tankGroup = new THREE.Group();
        tankGroup.position.set(tx, ty, tz);

        const isLarge = city.tier === 'metro' || city.tier === 'city';
        const s = isLarge ? 1.35 : 0.9;
        tankGroup.scale.set(s, s, s);

        if (isLarge) {
          // Elevated concrete water tower with 4 legs
          const legOffsets = [
            [-2.2, -2.2],
            [2.2, -2.2],
            [-2.2, 2.2],
            [2.2, 2.2],
          ];
          for (let l = 0; l < legOffsets.length; l++) {
            const leg = new THREE.Mesh(standGeo, matConcrete);
            leg.position.set(legOffsets[l][0], 3.75, legOffsets[l][1]);
            tankGroup.add(leg);
          }

          const body = new THREE.Mesh(tankCylGeo, matWaterTank);
          body.position.y = 9.8;
          tankGroup.add(body);

          const cap = new THREE.Mesh(tankCapGeo, matConcrete);
          cap.position.y = 13.3;
          tankGroup.add(cap);
        } else {
          // Village hillside gravity reservoir tank
          const body = new THREE.Mesh(tankCylGeo, matConcrete);
          body.position.y = 2.6;
          tankGroup.add(body);

          const cap = new THREE.Mesh(tankCapGeo, matWaterTank);
          cap.position.y = 6.0;
          tankGroup.add(cap);
        }

        // Small intake pump house next to the tank
        const pump = new THREE.Mesh(pumpGeo, matConcreteDark);
        pump.position.set(6.5, 1.8, 0);
        tankGroup.add(pump);

        group.add(tankGroup);
        stats.waterTanks += 1;

        // Ground-hugging main pipeline from tank into city center
        const segs = 5;
        for (let k = 0; k < segs; k++) {
          const u0 = k / segs;
          const u1 = (k + 1) / segs;
          const x0 = tx + (city.x - tx) * u0;
          const z0 = tz + (city.z - tz) * u0;
          const x1 = tx + (city.x - tx) * u1;
          const z1 = tz + (city.z - tz) * u1;
          pipePositions.push(
            x0, getGroundY(x0, z0) + 0.85, z0,
            x1, getGroundY(x1, z1) + 0.85, z1
          );
        }
        stats.pipelines += 1;
      }

      if (pipePositions.length > 0) {
        const pipeGeo = new THREE.BufferGeometry();
        pipeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pipePositions, 3));
        const pipeLines = new THREE.LineSegments(pipeGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 }));
        pipeLines.name = 'water-pipelines';
        group.add(pipeLines);
      }

      root.add(group);
    }

    // Build all utility layers
    buildHydropowerDams();
    buildSubstations();
    buildTransmissionCables();
    buildStreetlights();
    buildWaterSupply();

    // Update streetlight emissive glow according to time of day
    let lastNightFactor = -1;
    function update(timeOfDay) {
      const h = typeof timeOfDay === 'number' ? timeOfDay : (WORLD.state.timeOfDay || 10.5);
      // Smooth glow ramp between dusk (17:45-19:00) and dawn (05:15-06:30)
      let night = 0;
      if (h >= 19.0 || h <= 5.25) {
        night = 1.0;
      } else if (h > 17.5 && h < 19.0) {
        night = (h - 17.5) / 1.5;
      } else if (h > 5.25 && h < 6.75) {
        night = 1.0 - (h - 5.25) / 1.5;
      }

      if (Math.abs(night - lastNightFactor) > 0.02) {
        lastNightFactor = night;
        matLampBulb.emissiveIntensity = 0.08 + night * 2.2;
        matLampBulb.color.setHex(night > 0.35 ? 0xffe9b0 : 0xd6d3d1);
      }
    }

    function setStreetlights(enabled) {
      matLampBulb.emissiveIntensity = enabled ? 2.1 : 0.05;
    }

    update(WORLD.state.timeOfDay);

    WORLD.api.setModuleHealth(
      'world/utilities3d',
      'ok',
      stats.dams + ' dams · ' + stats.substations + ' substations · ' + stats.streetlights + ' lights · ' + stats.waterTanks + ' tanks'
    );
    WORLD.hooks.emit('utilities:ready', stats);

    return {
      update: update,
      setStreetlights: setStreetlights,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };
  }

  WORLD.utilities3dFactory = createUtilities3D;
  /* __CBP_INSERT__ */
})(window);
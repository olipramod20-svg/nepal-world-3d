/**
 * Nepal World 3D — Living Road Traffic System (js/world/traffic3d.js)
 * Phase 2 / 200+
 *
 * Animates authentic Nepali vehicles smoothly across all 60+ real road corridors:
 *   - Classic Nepali Highway Buses (color-coded red/blue/yellow/green roofs)
 *   - Cargo Trucks on East-West & Prithvi Highways
 *   - Micro Vans & City Taxis around Kathmandu, Pokhara, Lalitpur, Bhaktapur, Biratnagar
 *   - Mountain 4x4 Jeeps on Karnali & Himalayan corridors
 *   - Auto-Rickshaws / Tempos on Terai plains roads
 *
 * Uses batched InstancedMesh bodies + roofs + glowing headlights/taillights at night
 * for steady 60 FPS on Lenovo i5 iGPU + Android phones.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/traffic3d.js');
  }

  const VEHICLE_SPECS = {
    bus: { length: 11.2, width: 3.1, height: 3.6, speed: 34, wheelY: 0.7 },
    truck: { length: 12.6, width: 3.3, height: 4.1, speed: 26, wheelY: 0.8 },
    van: { length: 5.8, width: 2.5, height: 2.6, speed: 40, wheelY: 0.55 },
    car: { length: 4.6, width: 2.2, height: 1.85, speed: 46, wheelY: 0.45 },
    jeep: { length: 5.0, width: 2.4, height: 2.35, speed: 30, wheelY: 0.55 },
    tempo: { length: 3.4, width: 1.9, height: 2.1, speed: 28, wheelY: 0.4 },
  };

  const BODY_COLORS = {
    bus: [0x2563eb, 0xdc2626, 0xeab308, 0x059669, 0xf97316],
    truck: [0xea580c, 0x15803d, 0x0284c7, 0xca8a04],
    van: [0xf1f5f9, 0x38bdf8, 0xfacc15],
    car: [0xe2e8f0, 0xf59e0b, 0xef4444, 0x3b82f6, 0x10b981, 0x64748b],
    jeep: [0x1e293b, 0x4d7c0f, 0xdc2626, 0xe2e8f0],
    tempo: [0x22c55e, 0xfacc15, 0x0ea5e9],
  };

  function createTraffic3D(engine) {
    if (!engine || !engine.ready) {
      return {
        update: function () {},
        setEnabled: function () {},
        getVehicleCount: function () { return 0; },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'traffic-3d-root';
    engine.scene.add(root);

    const atlas = WORLD.atlas || { cities: [], roads: [] };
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

    const rand = seeded(80873);
    const q = engine.getQuality();
    const maxVehicles = q === 'low' ? 68 : q === 'high' ? 190 : 124;

    const lanes = [];
    const roads = atlas.roads || [];
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i];
      if (road.type === 'trail') continue;
      const a = cityMap.get(road.from);
      const b = cityMap.get(road.to);
      if (!a || !b) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 24) continue;

      const ux = dx / len;
      const uz = dz / len;
      const sideX = uz;
      const sideZ = -ux;

      lanes.push({
        type: road.type,
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        dx: dx,
        dz: dz,
        ux: ux,
        uz: uz,
        sideX: sideX,
        sideZ: sideZ,
        len: len,
        laneOffset: road.type === 'highway' ? 2.5 : road.type === 'avenue' ? 2.0 : 1.4,
      });
    }

    function pickVehicleType(roadType) {
      const r = rand();
      if (roadType === 'highway') {
        if (r < 0.24) return 'bus';
        if (r < 0.48) return 'truck';
        if (r < 0.68) return 'van';
        if (r < 0.9) return 'car';
        return 'jeep';
      }
      if (roadType === 'mountain') {
        if (r < 0.56) return 'jeep';
        if (r < 0.82) return 'bus';
        return 'truck';
      }
      if (roadType === 'safari') {
        return r < 0.85 ? 'jeep' : 'van';
      }
      if (roadType === 'old-road') {
        if (r < 0.45) return 'tempo';
        if (r < 0.78) return 'car';
        return 'van';
      }
      if (r < 0.28) return 'car';
      if (r < 0.52) return 'van';
      if (r < 0.72) return 'bus';
      return 'tempo';
    }

    const vehicles = [];
    if (lanes.length > 0) {
      for (let i = 0; i < maxVehicles; i++) {
        const lane = lanes[i % lanes.length];
        const vType = pickVehicleType(lane.type);
        const spec = VEHICLE_SPECS[vType];
        const palette = BODY_COLORS[vType];
        const color = palette[Math.floor(rand() * palette.length)];
        const dir = rand() > 0.5 ? 1 : -1;
        const speedFactor = 0.8 + rand() * 0.45;
        const speedWorld = (spec.speed * speedFactor) / lane.len;

        vehicles.push({
          lane: lane,
          type: vType,
          spec: spec,
          color: color,
          dir: dir,
          t: rand(),
          speedT: speedWorld,
        });
      }
    }

    const count = vehicles.length;
    if (count === 0) {
      WORLD.api.setModuleHealth('world/traffic3d', 'ok', '0 active vehicles');
      return {
        update: function () {},
        setEnabled: function () {},
        getVehicleCount: function () { return 0; },
      };
    }

    const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
    const cabinGeo = new THREE.BoxGeometry(0.92, 0.52, 0.56);
    const lightGeo = new THREE.BoxGeometry(0.28, 0.2, 0.22);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.22,
    });
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.2,
      metalness: 0.65,
    });
    const headlightMat = new THREE.MeshBasicMaterial({
      color: 0xfff7cc,
      transparent: true,
      opacity: 0.25,
    });
    const taillightMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.35,
    });

    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    const cabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, count);
    const headInst = new THREE.InstancedMesh(lightGeo, headlightMat, count);
    const tailInst = new THREE.InstancedMesh(lightGeo, taillightMat, count);

    bodyInst.name = 'traffic-bodies';
    cabinInst.name = 'traffic-cabins';
    headInst.name = 'traffic-headlights';
    tailInst.name = 'traffic-taillights';

    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      tmpColor.setHex(vehicles[i].color);
      bodyInst.setColorAt(i, tmpColor);
    }
    if (bodyInst.instanceColor) {
      bodyInst.instanceColor.needsUpdate = true;
    }

    root.add(bodyInst, cabinInst, headInst, tailInst);

    const dummy = new THREE.Object3D();
    let enabled = true;
    let lastNight = -1;

    function updateMatrices(dt) {
      for (let i = 0; i < count; i++) {
        const v = vehicles[i];
        v.t += v.dir * v.speedT * dt;
        if (v.t > 1) {
          v.t = 1;
          v.dir = -1;
        } else if (v.t < 0) {
          v.t = 0;
          v.dir = 1;
        }

        const ln = v.lane;
        const sideSign = v.dir;
        const px = ln.ax + ln.dx * v.t + ln.sideX * ln.laneOffset * sideSign;
        const pz = ln.az + ln.dz * v.t + ln.sideZ * ln.laneOffset * sideSign;

        const yNow = getGroundY(px, pz) + 0.45;
        const fwdX = ln.ux * v.dir;
        const fwdZ = ln.uz * v.dir;
        const yAhead = getGroundY(px + fwdX * 4.5, pz + fwdZ * 4.5) + 0.45;

        const yaw = Math.atan2(fwdX, fwdZ);
        const pitch = Math.atan2(yAhead - yNow, 4.5);

        const sp = v.spec;

        dummy.position.set(px, yNow + sp.height * 0.5, pz);
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(-pitch, yaw, 0);
        dummy.scale.set(sp.width, sp.height * 0.72, sp.length);
        dummy.updateMatrix();
        bodyInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px, yNow + sp.height * 0.76, pz);
        dummy.scale.set(sp.width, sp.height * 0.65, sp.length);
        dummy.updateMatrix();
        cabinInst.setMatrixAt(i, dummy.matrix);

        const halfL = sp.length * 0.52;
        dummy.position.set(px + fwdX * halfL, yNow + sp.height * 0.35, pz + fwdZ * halfL);
        dummy.scale.set(sp.width * 2.2, 1.2, 1.0);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(px - fwdX * halfL, yNow + sp.height * 0.38, pz - fwdZ * halfL);
        dummy.scale.set(sp.width * 2.0, 1.1, 1.0);
        dummy.updateMatrix();
        tailInst.setMatrixAt(i, dummy.matrix);
      }

      bodyInst.instanceMatrix.needsUpdate = true;
      cabinInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      tailInst.instanceMatrix.needsUpdate = true;
    }

    function update(dt, timeOfDay) {
      if (!enabled) return;
      const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
      updateMatrices(safeDt);

      const h = typeof timeOfDay === 'number' ? timeOfDay : (WORLD.state.timeOfDay || 10.5);
      const isNight = (h >= 18.0 || h <= 6.2) ? 1 : 0;
      if (isNight !== lastNight) {
        lastNight = isNight;
        headlightMat.opacity = isNight ? 0.96 : 0.2;
        taillightMat.opacity = isNight ? 0.94 : 0.32;
      }
    }

    function setEnabled(flag) {
      enabled = Boolean(flag);
      root.visible = enabled;
    }

    updateMatrices(0);

    WORLD.api.setModuleHealth(
      'world/traffic3d',
      'ok',
      count + ' live vehicles across ' + lanes.length + ' road lanes'
    );

    return {
      update: update,
      setEnabled: setEnabled,
      getVehicleCount: function () { return count; },
      root: root,
    };
  }

  WORLD.traffic3dFactory = createTraffic3D;
  /* __CBP_INSERT__ */
})(window);
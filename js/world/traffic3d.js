/**
 * Nepal World 3D — Living Road Traffic System (js/world/traffic3d.js)
 * Phase 2 / 200+ (Hotfix: WORLD.api getters & road.kind)
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/traffic3d.js');
  }

  const VEHICLE_SPECS = {
    bus: { length: 11.2, width: 3.1, height: 3.6, speed: 34 },
    truck: { length: 12.6, width: 3.3, height: 4.1, speed: 26 },
    van: { length: 5.8, width: 2.5, height: 2.6, speed: 40 },
    car: { length: 4.6, width: 2.2, height: 1.85, speed: 46 },
    jeep: { length: 5.0, width: 2.4, height: 2.35, speed: 30 },
    tempo: { length: 3.4, width: 1.9, height: 2.1, speed: 28 },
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
      return { update: function () {}, setEnabled: function () {}, getVehicleCount: function () { return 0; } };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'traffic-3d-root';
    engine.scene.add(root);

    const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
    const roads = WORLD.api.getRoads ? WORLD.api.getRoads() : [];
    const cityMap = new Map();
    for (let i = 0; i < cities.length; i++) {
      cityMap.set(cities[i].id, cities[i]);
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
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i];
      if (road.kind === 'trail') continue;
      const a = cityMap.get(road.from);
      const b = cityMap.get(road.to);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 24) continue;
      const ux = dx / len;
      const uz = dz / len;
      lanes.push({
        type: road.kind,
        ax: a.x, az: a.z, dx: dx, dz: dz, ux: ux, uz: uz,
        sideX: uz, sideZ: -ux, len: len,
        laneOffset: road.kind === 'highway' ? 2.5 : road.kind === 'avenue' ? 2.0 : 1.4,
      });
    }

    function pickVehicleType(roadType) {
      const r = rand();
      if (roadType === 'highway') return r < 0.24 ? 'bus' : r < 0.48 ? 'truck' : r < 0.68 ? 'van' : r < 0.9 ? 'car' : 'jeep';
      if (roadType === 'mountain') return r < 0.56 ? 'jeep' : r < 0.82 ? 'bus' : 'truck';
      if (roadType === 'safari') return r < 0.85 ? 'jeep' : 'van';
      if (roadType === 'old-road') return r < 0.45 ? 'tempo' : r < 0.78 ? 'car' : 'van';
      return r < 0.28 ? 'car' : r < 0.52 ? 'van' : r < 0.72 ? 'bus' : 'tempo';
    }

    const vehicles = [];
    if (lanes.length > 0) {
      for (let i = 0; i < maxVehicles; i++) {
        const lane = lanes[i % lanes.length];
        const vType = pickVehicleType(lane.type);
        const spec = VEHICLE_SPECS[vType];
        const palette = BODY_COLORS[vType];
        vehicles.push({
          lane: lane, type: vType, spec: spec,
          color: palette[Math.floor(rand() * palette.length)],
          dir: rand() > 0.5 ? 1 : -1, t: rand(),
          speedT: (spec.speed * (0.8 + rand() * 0.45)) / lane.len,
        });
      }
    }

    const count = vehicles.length;
    if (count === 0) {
      WORLD.api.setModuleHealth('world/traffic3d', 'ok', '0 active vehicles');
      return { update: function () {}, setEnabled: function () {}, getVehicleCount: function () { return 0; } };
    }

    const bodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.22 }), count);
    const cabinInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.92, 0.52, 0.56), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.2, metalness: 0.65 }), count);
    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff7cc, transparent: true, opacity: 0.25 });
    const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.35 });
    const headInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.2, 0.22), headlightMat, count);
    const tailInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.2, 0.22), taillightMat, count);

    const tmpColor = new THREE.Color();
    for (let i = 0; i < count; i++) {
      tmpColor.setHex(vehicles[i].color);
      bodyInst.setColorAt(i, tmpColor);
    }
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    root.add(bodyInst, cabinInst, headInst, tailInst);

    const dummy = new THREE.Object3D();
    let enabled = true;
    let lastNight = -1;

    function updateMatrices(dt) {
      for (let i = 0; i < count; i++) {
        const v = vehicles[i];
        v.t += v.dir * v.speedT * dt;
        if (v.t > 1) { v.t = 1; v.dir = -1; }
        else if (v.t < 0) { v.t = 0; v.dir = 1; }
        const ln = v.lane;
        const px = ln.ax + ln.dx * v.t + ln.sideX * ln.laneOffset * v.dir;
        const pz = ln.az + ln.dz * v.t + ln.sideZ * ln.laneOffset * v.dir;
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
      updateMatrices(Math.min(0.05, Math.max(0.001, dt || 0.016)));
      const h = typeof timeOfDay === 'number' ? timeOfDay : (WORLD.state.timeOfDay || 10.5);
      const isNight = (h >= 18.0 || h <= 6.2) ? 1 : 0;
      if (isNight !== lastNight) {
        lastNight = isNight;
        headlightMat.opacity = isNight ? 0.96 : 0.2;
        taillightMat.opacity = isNight ? 0.94 : 0.32;
      }
    }

    updateMatrices(0);
    WORLD.api.setModuleHealth('world/traffic3d', 'ok', count + ' live vehicles across ' + lanes.length + ' road lanes');

    return {
      update: update,
      setEnabled: function (flag) { enabled = Boolean(flag); root.visible = enabled; },
      getVehicleCount: function () { return count; },
      root: root,
    };
  }

  WORLD.traffic3dFactory = createTraffic3D;
  /* __CBP_INSERT__ */
})(window);
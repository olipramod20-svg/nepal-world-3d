/**
 * Nepal World 3D — Phase 6.d: Pure 3D Driveable Nepal Vehicles & Physics
 * (js/vehicles/nepalVehicles3d.js)
 * Phase 6.d / 200+
 *
 * Authentic, physics-driven Nepal vehicle simulator engineered for 60 FPS:
 *   1. Three Switchable Pure-3D Vehicles ([O] Enter/Exit, [U] Switch):
 *        - Sajha Himalayan Bus  : Iconic green-white-gold body, roof luggage, high mass
 *        - Mustang 4x4 Jeep     : High-clearance off-road SUV, best slope traction
 *        - Royal Mountain Bike  : Nimble cruiser that leans realistically into turns
 *   2. Real-Life Vehicle Dynamics (60 Hz semi-implicit integration):
 *        - Longitudinal throttle, braking, engine drag, reverse gear & top-speed curve
 *        - Ackermann-like speed-sensitive steering (tight at low speed, stable at speed)
 *        - Terrain-normal 4-wheel pitch & roll alignment strictly via engine.getScaleY()
 *        - Real slope gravity (slows uphill, accelerates downhill, rolls back off-throttle)
 *        - Surface tire grip coupled to Phase 6.b (`physics/physicsWorld3d`):
 *          lower lateral grip on snow/ice -> realistic drift & braking distance!
 *   3. Lighting, Horn & Exhaust Dust Trail:
 *        - [H] toggles warm twin headlight beams & tail lights
 *        - [J] sounds a horn chime via audio/soundscape3d
 *        - Zero-GC instanced exhaust/dust puff trail proportional to wheel speed
 *   4. Smooth Chase Camera:
 *        - Gently trails behind the vehicle via engine.rig.targetX/Y/Z while driving
 *        - Also syncs WORLD.state.player position so nearby villages/treks/physics
 *          react seamlessly when you drive through Nepal!
 *
 * Three.js r128 Safety:
 *   - Every InstancedMesh owns its own dedicated Material instance.
 *   - Strict ground anchoring via engine.getScaleY(WORLD.api.getElevationAt(x, z)).
 *   - Uses WORLD.api.safeExecute (never safeRun).
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'vehicles/nepalVehicles3d';

  const VEHICLE_ORDER = ['jeep', 'bus', 'bike'];
  const VEHICLE_SPECS = {
    jeep: {
      id: 'jeep',
      name: 'Mustang 4x4 Jeep',
      maxSpeed: 38,        // ~95 km/h display scaled
      accel: 22,
      brake: 32,
      reverseSpeed: 13,
      turnRate: 1.95,
      wheelBase: 3.4,
      rideHeight: 1.15,
      gripMult: 1.25,
      mass: 1950,
      camDist: 28,
      maxRoll: 0.08,
    },
    bus: {
      id: 'bus',
      name: 'Sajha Himalayan Bus',
      maxSpeed: 30,
      accel: 13.5,
      brake: 24,
      reverseSpeed: 9,
      turnRate: 1.28,
      wheelBase: 6.2,
      rideHeight: 1.65,
      gripMult: 0.95,
      mass: 8400,
      camDist: 42,
      maxRoll: 0.06,
    },
    bike: {
      id: 'bike',
      name: 'Royal Mountain Bike',
      maxSpeed: 46,
      accel: 29,
      brake: 36,
      reverseSpeed: 8,
      turnRate: 2.55,
      wheelBase: 1.9,
      rideHeight: 0.72,
      gripMult: 1.08,
      mass: 210,
      camDist: 20,
      maxRoll: 0.34, // Authentic corner leaning
    },
  };

  const MAX_DUST = 48;
  const SLOPE_GRAVITY = 20.0;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function safeNum(v, fallback) {
    return Number.isFinite(v) ? v : fallback;
  }

  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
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

  function getPhysics() {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      return WORLD.api.getSystem('physics/physicsWorld3d');
    }
    return null;
  }

  function safeElevationY(x, z, engine) {
    let meters = 100;
    if (WORLD.api) {
      if (typeof WORLD.api.getElevationAt === 'function') {
        const m = WORLD.api.getElevationAt(x, z);
        if (Number.isFinite(m)) meters = m;
      } else if (typeof WORLD.api.getElevation === 'function') {
        const m = WORLD.api.getElevation(x, z);
        if (Number.isFinite(m)) meters = m;
      }
    }
    const eng = engine || getEngine();
    if (eng && typeof eng.getScaleY === 'function') {
      return eng.getScaleY(meters);
    }
    return (meters - 60) * 0.048;
  }

  function playHorn() {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      const audio = WORLD.api.getSystem('audio/soundscape3d');
      if (audio && typeof audio.playChime === 'function') {
        try { audio.playChime('trek'); } catch (e) {}
      }
    }
  }

  function getSpawnPosition(engine) {
    if (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.x)) {
      return { x: WORLD.state.player.x + 6, z: WORLD.state.player.z + 4 };
    }
    if (engine && engine.rig && Number.isFinite(engine.rig.targetX)) {
      return { x: engine.rig.targetX + 8, z: engine.rig.targetZ + 8 };
    }
    return { x: 1126, z: 386 };
  }

  function injectPhase6dStyles() {
    if (!global.document || global.document.getElementById('phase6d-style-tag')) return;
    const style = global.document.createElement('style');
    style.id = 'phase6d-style-tag';
    style.textContent = [
      '.phase6d-bar {',
      '  position: fixed;',
      '  bottom: 102px;',
      '  right: 12px;',
      '  z-index: 25;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 6px 10px;',
      '  border-radius: 12px;',
      '  background: rgba(11, 20, 36, 0.88);',
      '  border: 1px solid rgba(251, 191, 36, 0.42);',
      '  backdrop-filter: blur(8px);',
      '  -webkit-backdrop-filter: blur(8px);',
      '  font-size: 11px;',
      '  color: #f8fafc;',
      '  flex-wrap: wrap;',
      '  justify-content: flex-end;',
      '  max-width: min(92vw, 390px);',
      '}',
      '.phase6d-speed { font-size: 12px; font-weight: 800; color: #fde047; font-variant-numeric: tabular-nums; min-width: 58px; text-align: right; }',
      '.phase6d-btn {',
      '  appearance: none; border: 1px solid rgba(251, 191, 36, 0.55);',
      '  background: rgba(245, 158, 11, 0.14); color: #fef3c7;',
      '  font-size: 10.5px; font-weight: 700; padding: 3px 8px;',
      '  border-radius: 999px; cursor: pointer; white-space: nowrap;',
      '}',
      '.phase6d-btn:hover { background: rgba(245, 158, 11, 0.3); }',
      '.phase6d-btn.driving { background: rgba(34, 197, 94, 0.25); border-color: #4ade80; color: #dcfce7; }',
      '@media (max-width: 720px) {',
      '  .phase6d-bar { bottom: 152px; right: 8px; padding: 5px 8px; font-size: 10px; }',
      '}',
    ].join('\n');
    global.document.head.appendChild(style);
  }

  function createNepalVehicles3D(options) {
    const opts = options || {};
    const engine = opts.engine || getEngine();
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    const scene = opts.scene || (engine && engine.scene);

    if (!THREE || !scene) {
      throw new Error('nepalVehicles3d requires THREE and scene');
    }

    const root = new THREE.Group();
    root.name = 'NepalVehicles3D';
    scene.add(root);

    const geometries = [];
    const materials = [];
    function trackGeo(g) { geometries.push(g); return g; }
    function trackMat(m) { materials.push(m); return m; }

    // -------------------------------------------------------------------------
    // BUILD 3 AUTHENTIC PURE-3D VEHICLE MODELS
    // -------------------------------------------------------------------------
    const wheelRefs = { jeep: [], bus: [], bike: [] };
    const headLightRefs = { jeep: [], bus: [], bike: [] };
    const brakeLightRefs = { jeep: [], bus: [], bike: [] };

    function makeWheel(r, w, mat) {
      const geo = trackGeo(new THREE.CylinderGeometry(r, r, w, 12));
      geo.rotateZ(Math.PI * 0.5);
      return new THREE.Mesh(geo, mat);
    }

    const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 }));
    const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.5 }));
    const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.8 }));

    function buildJeep() {
      const g = new THREE.Group();
      const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.2 }));
      const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 }));

      const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.15, 5.1)), bodyMat);
      chassis.position.y = 0.2;
      g.add(chassis);

      const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 1.05, 3.0)), bodyMat);
      cabin.position.set(0, 1.25, -0.35);
      g.add(cabin);

      const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.45, 0.22, 3.15)), roofMat);
      roof.position.set(0, 1.85, -0.35);
      g.add(roof);

      const wind = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.72, 0.16)), glassMat);
      wind.position.set(0, 1.25, 1.15);
      g.add(wind);

      const spare = makeWheel(0.58, 0.28, tireMat);
      spare.rotation.y = Math.PI * 0.5;
      spare.position.set(0, 0.55, -2.7);
      g.add(spare);

      const wCoords = [[-1.35, -0.35, 1.6], [1.35, -0.35, 1.6], [-1.35, -0.35, -1.6], [1.35, -0.35, -1.6]];
      for (let i = 0; i < 4; i++) {
        const w = makeWheel(0.68, 0.45, tireMat);
        w.position.set(wCoords[i][0], wCoords[i][1], wCoords[i][2]);
        g.add(w);
        wheelRefs.jeep.push(w);
      }

      const hlMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.28, 0.15)), hlMat);
      hlL.position.set(-0.85, 0.28, 2.58);
      const hlR = hlL.clone();
      hlR.position.x = 0.85;
      g.add(hlL, hlR);
      headLightRefs.jeep.push(hlL, hlR);

      const blMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
      const blL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.25, 0.14)), blMat);
      blL.position.set(-0.85, 0.3, -2.58);
      const blR = blL.clone();
      blR.position.x = 0.85;
      g.add(blL, blR);
      brakeLightRefs.jeep.push(blMat);

      return g;
    }

    function buildBus() {
      const g = new THREE.Group();
      const greenMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45 }));
      const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }));
      const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));

      const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.45, 9.6)), greenMat);
      lower.position.y = 0.1;
      g.add(lower);

      const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.28, 0.28, 9.7)), goldMat);
      stripe.position.y = 0.65;
      g.add(stripe);

      const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.15, 1.55, 9.5)), whiteMat);
      upper.position.y = 1.65;
      g.add(upper);

      const windows = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.22, 0.95, 8.6)), glassMat);
      windows.position.y = 1.65;
      g.add(windows);

      const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.32, 6.4)), chromeMat);
      rack.position.set(0, 2.58, -0.4);
      g.add(rack);

      const wCoords = [[-1.65, -0.82, 2.9], [1.65, -0.82, 2.9], [-1.65, -0.82, -2.9], [1.65, -0.82, -2.9]];
      for (let i = 0; i < 4; i++) {
        const w = makeWheel(0.76, 0.52, tireMat);
        w.position.set(wCoords[i][0], wCoords[i][1], wCoords[i][2]);
        g.add(w);
        wheelRefs.bus.push(w);
      }

      const hlMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      const hlL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.32, 0.16)), hlMat);
      hlL.position.set(-1.1, 0.0, 4.82);
      const hlR = hlL.clone();
      hlR.position.x = 1.1;
      g.add(hlL, hlR);
      headLightRefs.bus.push(hlL, hlR);

      const blMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
      const blL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.32, 0.16)), blMat);
      blL.position.set(-1.1, 0.05, -4.82);
      const blR = blL.clone();
      blR.position.x = 1.1;
      g.add(blL, blR);
      brakeLightRefs.bus.push(blMat);

      return g;
    }

    function buildBike() {
      const g = new THREE.Group();
      const frameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 }));
      const tankMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.4 }));
      const jacketMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.75 }));
      const helmetMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));

      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.72, 2.15)), frameMat);
      body.position.y = 0.25;
      g.add(body);

      const tank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.65, 0.42, 0.9)), tankMat);
      tank.position.set(0, 0.68, 0.32);
      g.add(tank);

      const handle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.12, 0.12)), chromeMat);
      handle.position.set(0, 1.05, 0.85);
      g.add(handle);

      const rider = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 1.05, 0.52)), jacketMat);
      rider.position.set(0, 1.25, -0.15);
      g.add(rider);

      const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 10, 8)), helmetMat);
      head.position.set(0, 1.98, -0.1);
      g.add(head);

      const wF = makeWheel(0.5, 0.22, tireMat);
      wF.position.set(0, -0.15, 1.05);
      const wB = makeWheel(0.5, 0.24, tireMat);
      wB.position.set(0, -0.15, -1.05);
      g.add(wF, wB);
      wheelRefs.bike.push(wF, wB);

      const hl = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(0.2, 8, 8)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a }))
      );
      hl.position.set(0, 0.72, 1.15);
      g.add(hl);
      headLightRefs.bike.push(hl);

      const blMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
      const bl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.1)), blMat);
      bl.position.set(0, 0.55, -1.12);
      g.add(bl);
      brakeLightRefs.bike.push(blMat);

      return g;
    }

    const vehicleMeshes = {
      jeep: buildJeep(),
      bus: buildBus(),
      bike: buildBike(),
    };
    const vehicleRoot = new THREE.Group();
    vehicleRoot.add(vehicleMeshes.jeep, vehicleMeshes.bus, vehicleMeshes.bike);
    root.add(vehicleRoot);

    // -------------------------------------------------------------------------
    // EXHAUST / WHEEL DUST TRAIL (dedicated InstancedMesh)
    // -------------------------------------------------------------------------
    const dustData = [];
    const dustGeo = trackGeo(new THREE.SphereGeometry(0.62, 6, 6));
    const dustMat = trackMat(new THREE.MeshBasicMaterial({
      color: 0xd6d3d1,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }));
    const dustInstMesh = new THREE.InstancedMesh(dustGeo, dustMat, MAX_DUST);
    dustInstMesh.frustumCulled = false;
    root.add(dustInstMesh);

    let dustCursor = 0;
    let dustTimer = 0;
    for (let i = 0; i < MAX_DUST; i++) {
      dustData.push({ x: 0, y: -1000, z: 0, life: 0, maxLife: 1.1, size: 0.5 });
    }

    function spawnDust(x, y, z, scale) {
      const d = dustData[dustCursor % MAX_DUST];
      dustCursor++;
      d.x = x + (Math.random() - 0.5) * 1.4;
      d.y = y + 0.35;
      d.z = z + (Math.random() - 0.5) * 1.4;
      d.life = 1.05;
      d.maxLife = 1.05;
      d.size = scale;
    }

    // -------------------------------------------------------------------------
    // VEHICLE STATE & INPUT
    // -------------------------------------------------------------------------
    const spawn = getSpawnPosition(engine);
    let activeId = 'jeep';
    let driving = false;
    let headlightsOn = true;

    const state = {
      x: spawn.x,
      z: spawn.z,
      y: safeElevationY(spawn.x, spawn.z, engine) + VEHICLE_SPECS.jeep.rideHeight,
      yaw: 0,
      pitch: 0,
      roll: 0,
      speed: 0,
      wheelSpin: 0,
      steerAngle: 0,
    };

    const keys = { f: false, b: false, l: false, r: false, brake: false };

    function applyActiveModel() {
      for (let i = 0; i < VEHICLE_ORDER.length; i++) {
        const id = VEHICLE_ORDER[i];
        vehicleMeshes[id].visible = (id === activeId);
        const hls = headLightRefs[id];
        for (let k = 0; k < hls.length; k++) hls[k].visible = headlightsOn;
      }
    }
    applyActiveModel();

    function setVehicle(id) {
      if (!VEHICLE_SPECS[id]) return false;
      activeId = id;
      state.speed *= 0.4;
      applyActiveModel();
      syncHud();
      return true;
    }

    function cycleVehicle() {
      const idx = VEHICLE_ORDER.indexOf(activeId);
      const next = VEHICLE_ORDER[(idx + 1) % VEHICLE_ORDER.length];
      setVehicle(next);
      return next;
    }

    function setDriving(flag) {
      driving = !!flag;
      if (!driving) state.speed *= 0.5;
      syncHud();
      return driving;
    }

    function toggleHeadlights() {
      headlightsOn = !headlightsOn;
      applyActiveModel();
      syncHud();
      return headlightsOn;
    }

    // -------------------------------------------------------------------------
    // PHYSICS STEP
    // -------------------------------------------------------------------------
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();

    function stepVehicle(dt) {
      const spec = VEHICLE_SPECS[activeId];
      const phys = getPhysics();

      // Surface grip from Phase 6.b physicsWorld3d
      let mu = 0.65;
      if (phys && typeof phys.getSurfaceAt === 'function') {
        const surf = phys.getSurfaceAt(state.x, state.z);
        if (surf && Number.isFinite(surf.muK)) mu = surf.muK;
      }
      const grip = clamp(mu * spec.gripMult, 0.25, 1.35);

      const fwdX = Math.sin(state.yaw);
      const fwdZ = Math.cos(state.yaw);

      // Measure slope along vehicle forward axis
      const probe = 2.6;
      const hFront = safeElevationY(state.x + fwdX * probe, state.z + fwdZ * probe, engine);
      const hBack = safeElevationY(state.x - fwdX * probe, state.z - fwdZ * probe, engine);
      const targetPitch = -Math.atan2(hFront - hBack, probe * 2);

      // Slope gravity pulls backward when climbing uphill, accelerates downhill
      const slopeForce = Math.sin(targetPitch) * SLOPE_GRAVITY;

      if (driving) {
        if (keys.f) {
          state.speed += spec.accel * grip * dt;
        } else if (keys.b) {
          if (state.speed > 1.0) state.speed -= spec.brake * grip * dt;
          else state.speed -= spec.accel * 0.55 * grip * dt;
        } else {
          // Rolling resistance + engine braking
          state.speed *= Math.exp(-1.45 * dt);
        }

        if (keys.brake) {
          state.speed *= Math.exp(-6.5 * grip * dt);
        }

        // Apply slope gravity
        state.speed += slopeForce * dt;
        state.speed = clamp(state.speed, -spec.reverseSpeed, spec.maxSpeed);

        // Speed-sensitive steering
        const steerInput = (keys.l ? 1 : 0) - (keys.r ? 1 : 0);
        const speedFactor = clamp(Math.abs(state.speed) / 8.0, 0, 1);
        const dirSign = state.speed >= -0.2 ? 1 : -1;
        state.steerAngle += (steerInput - state.steerAngle) * Math.min(1, dt * 8);
        state.yaw += state.steerAngle * spec.turnRate * speedFactor * dirSign * grip * dt;
      } else {
        // Parked vehicle rolls to a gentle stop
        state.speed *= Math.exp(-3.5 * dt);
        if (Math.abs(state.speed) < 0.05) state.speed = 0;
        state.steerAngle *= 0.85;
      }

      // Move vehicle horizontally
      state.x += Math.sin(state.yaw) * state.speed * dt;
      state.z += Math.cos(state.yaw) * state.speed * dt;

      // Ground height & 4-wheel side roll alignment
      const rightX = Math.cos(state.yaw);
      const rightZ = -Math.sin(state.yaw);
      const hL = safeElevationY(state.x - rightX * 1.4, state.z - rightZ * 1.4, engine);
      const hR = safeElevationY(state.x + rightX * 1.4, state.z + rightZ * 1.4, engine);
      const groundRoll = Math.atan2(hL - hR, 2.8);
      const leanRoll = -state.steerAngle * clamp(Math.abs(state.speed) / spec.maxSpeed, 0, 1) * spec.maxRoll;

      const groundY = safeElevationY(state.x, state.z, engine);
      state.y += ((groundY + spec.rideHeight) - state.y) * Math.min(1, dt * 14);
      state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 10);
      state.roll += ((groundRoll + leanRoll) - state.roll) * Math.min(1, dt * 10);

      // Apply transform to active vehicle group
      vehicleRoot.position.set(state.x, state.y, state.z);
      vehicleRoot.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ');

      // Spin wheels proportional to road speed
      state.wheelSpin += state.speed * dt * 1.45;
      const ws = wheelRefs[activeId];
      for (let i = 0; i < ws.length; i++) {
        ws[i].rotation.x = state.wheelSpin;
      }

      // Bright red brake lights when braking or reversing
      const blColor = (keys.brake || (driving && keys.b)) ? 0xff2222 : 0x7f1d1d;
      const bls = brakeLightRefs[activeId];
      for (let i = 0; i < bls.length; i++) bls[i].color.setHex(blColor);

      // Smooth chase camera + player sync when driving
      if (driving) {
        if (engine && engine.rig) {
          engine.rig.targetX += (state.x - engine.rig.targetX) * Math.min(1, dt * 6);
          engine.rig.targetY += (state.y - engine.rig.targetY) * Math.min(1, dt * 6);
          engine.rig.targetZ += (state.z - engine.rig.targetZ) * Math.min(1, dt * 6);
          engine.rig.yaw = lerpAngle(engine.rig.yaw, state.yaw + Math.PI, Math.min(1, dt * 3.5));
          engine.rig.targetDistance += (spec.camDist - engine.rig.targetDistance) * Math.min(1, dt * 3);
        }
        if (WORLD.state && WORLD.state.player) {
          WORLD.state.player.x = state.x;
          WORLD.state.player.z = state.z;
          WORLD.state.player.yaw = state.yaw;
        }
      }

      // Spawn exhaust / wheel dust trail while moving
      if (Math.abs(state.speed) > 2.5) {
        dustTimer += dt;
        if (dustTimer >= 0.09) {
          dustTimer = 0;
          const tailDist = activeId === 'bus' ? -4.8 : (activeId === 'jeep' ? -2.7 : -1.3);
          spawnDust(
            state.x + Math.sin(state.yaw) * tailDist,
            groundY,
            state.z + Math.cos(state.yaw) * tailDist,
            activeId === 'bus' ? 1.25 : 0.75
          );
        }
      }

      // Update dust puffs
      for (let i = 0; i < dustData.length; i++) {
        const d = dustData[i];
        if (d.life <= 0) {
          tmpPos.set(0, -10000, 0);
          tmpScale.set(0.0001, 0.0001, 0.0001);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          dustInstMesh.setMatrixAt(i, tmpMat);
          continue;
        }
        d.life -= dt;
        d.y += 1.9 * dt;
        const p = 1 - d.life / d.maxLife;
        const sc = d.size * (0.45 + p * 1.45);
        tmpPos.set(d.x, d.y, d.z);
        tmpScale.set(sc, sc, sc);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        dustInstMesh.setMatrixAt(i, tmpMat);
      }
      if (dustInstMesh.instanceMatrix) dustInstMesh.instanceMatrix.needsUpdate = true;
    }

    // -------------------------------------------------------------------------
    // COMPACT HUD & HOTKEYS ([O] Drive, [U] Vehicle, [H] Lights, [J] Horn)
    // -------------------------------------------------------------------------
    let barEl = null;
    let btnDriveEl = null;
    let btnVehEl = null;
    let speedEl = null;

    function syncHud() {
      const spec = VEHICLE_SPECS[activeId];
      if (btnDriveEl) {
        btnDriveEl.textContent = driving ? 'Exit Drive (O)' : 'Drive (O)';
        btnDriveEl.classList.toggle('driving', driving);
      }
      if (btnVehEl) {
        btnVehEl.textContent = spec.id.toUpperCase() + ' (U)';
        btnVehEl.title = spec.name;
      }
      if (speedEl) {
        const kmh = Math.round(Math.abs(state.speed) * 2.5);
        speedEl.textContent = kmh + ' km/h';
      }
    }

    function mountHud() {
      if (!global.document || !global.document.body) return;
      injectPhase6dStyles();
      if (global.document.getElementById('phase6d-bar')) return;

      barEl = global.document.createElement('div');
      barEl.id = 'phase6d-bar';
      barEl.className = 'phase6d-bar';

      btnDriveEl = global.document.createElement('button');
      btnDriveEl.type = 'button';
      btnDriveEl.className = 'phase6d-btn';
      btnDriveEl.addEventListener('click', function () { setDriving(!driving); });

      btnVehEl = global.document.createElement('button');
      btnVehEl.type = 'button';
      btnVehEl.className = 'phase6d-btn';
      btnVehEl.addEventListener('click', cycleVehicle);

      const btnHorn = global.document.createElement('button');
      btnHorn.type = 'button';
      btnHorn.className = 'phase6d-btn';
      btnHorn.textContent = 'Horn (J)';
      btnHorn.addEventListener('click', playHorn);

      const btnLight = global.document.createElement('button');
      btnLight.type = 'button';
      btnLight.className = 'phase6d-btn';
      btnLight.textContent = 'Lights (H)';
      btnLight.addEventListener('click', toggleHeadlights);

      speedEl = global.document.createElement('span');
      speedEl.className = 'phase6d-speed';
      speedEl.textContent = '0 km/h';

      barEl.appendChild(btnDriveEl);
      barEl.appendChild(btnVehEl);
      barEl.appendChild(btnLight);
      barEl.appendChild(btnHorn);
      barEl.appendChild(speedEl);
      global.document.body.appendChild(barEl);
      syncHud();
    }

    function onKeyDown(e) {
      if (!e || (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA'))) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'o') setDriving(!driving);
      else if (k === 'u') cycleVehicle();
      else if (k === 'h') toggleHeadlights();
      else if (k === 'j') playHorn();
      else if (k === 'w' || k === 'arrowup') keys.f = true;
      else if (k === 's' || k === 'arrowdown') keys.b = true;
      else if (k === 'a' || k === 'arrowleft') keys.l = true;
      else if (k === 'd' || k === 'arrowright') keys.r = true;
      else if (k === ' ') keys.brake = true;
    }

    function onKeyUp(e) {
      if (!e) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'w' || k === 'arrowup') keys.f = false;
      else if (k === 's' || k === 'arrowdown') keys.b = false;
      else if (k === 'a' || k === 'arrowleft') keys.l = false;
      else if (k === 'd' || k === 'arrowright') keys.r = false;
      else if (k === ' ') keys.brake = false;
    }

    if (global.addEventListener) {
      global.addEventListener('keydown', onKeyDown);
      global.addEventListener('keyup', onKeyUp);
    }

    mountHud();

    let hudTick = 0;
    function update(dt) {
      const clamped = Math.min(Math.max(safeNum(dt, 0.016), 0), 0.05);
      safeExec('vehicles.step', function () { stepVehicle(clamped); });
      hudTick += clamped;
      if (hudTick >= 0.1) {
        hudTick = 0;
        syncHud();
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
        activeVehicle: activeId,
        driving: driving,
        speedKmh: Math.round(Math.abs(state.speed) * 2.5),
        x: Math.round(state.x),
        z: Math.round(state.z),
        headlightsOn: headlightsOn,
      };
    }

    function dispose() {
      disposed = true;
      if (rafId !== null && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(rafId);
      }
      if (global.removeEventListener) {
        global.removeEventListener('keydown', onKeyDown);
        global.removeEventListener('keyup', onKeyUp);
      }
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
      setDriving: setDriving,
      setVehicle: setVehicle,
      cycleVehicle: cycleVehicle,
      toggleHeadlights: toggleHeadlights,
      playHorn: playHorn,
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
        '3 driveable vehicles (Jeep/Bus/Bike) · suspension, slope & grip physics'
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
        createNepalVehicles3D({ engine: eng });
      });
      return;
    }
    bootAttempts++;
    if (bootAttempts < 120) global.setTimeout(tryAutoBoot, 200);
  }

  WORLD.nepalVehicles3dFactory = createNepalVehicles3D;
  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', tryAutoBoot);
  } else {
    global.setTimeout(tryAutoBoot, 250);
  }

  /* __CBP_INSERT__ */
})(window);
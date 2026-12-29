/**
 * Nepal World 3D — Playable Traveler Avatar & Camera Controller
 * (js/player/playerController3d.js)
 * Phase 4 Part D / 200+
 *
 * Adds a full playable 3D Nepali traveler character with seamless switching
 * between Explore Orbit Mode (free aerial map/zoom) and Playable Traveler Mode:
 *
 *   1. ARTICULATED NEPALI TRAVELER AVATAR:
 *      - Patterned Dhaka Topi cap with crimson/gold/obsidian crown bands
 *      - Mountain trekking jacket, belt, collar, and rolled-mat backpack
 *      - Articulated arms, legs, and trekking boots with smooth procedural
 *        idle breathing, walk/sprint swing, slope lean, and jump tuck
 *      - Dusk-to-dawn forehead headlamp synced to environment:timeChanged
 *      - Slope-hugging ground contact shadow disc
 *
 *   2. DUAL CAMERA MODES (zero-GC spring smoothing):
 *      - 3rd-Person Chase / Over-Shoulder Camera with terrain-clearance guard
 *      - 1st-Person POV Camera with subtle walk/sprint head-bob & body hide
 *      - Seamless toggle: F (Orbit <-> Playable), C (3rd <-> 1st person)
 *
 *   3. RESPONSIVE PHYSICS & WORLD INTEGRATION:
 *      - Coyote time + jump buffering for crisp platforming on steep ridges
 *      - Stamina pool for sprinting (regenerates smoothly while walking/idle)
 *      - Terrain normal estimation for uphill/downhill lean & cliff slowdown
 *      - River wading detection across all 5 rivers in WORLD.api.getRivers()
 *      - Nearest city / village proximity tracker (reads Part C villages3d!)
 *      - Safe fast-travel helpers: teleportTo(), teleportToCity(), teleportToVillage()
 *
 *   4. DESKTOP + ANDROID TOUCH HOOKS:
 *      - Keyboard: WASD / Arrows, Shift sprint, Space jump, Q/E look, C view, F mode
 *      - Pointer drag look on canvas (mouse & touch)
 *      - Virtual joystick API: setVirtualInput({ moveX, moveY, sprint, jump })
 *
 * Zero-GC per-frame update loop safe for Lenovo i5 iGPU & Android phones.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/player/playerController3d.js');
  }

  /* =========================================================================
   * 1. Math & Safety Helpers
   * ========================================================================= */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function safeNum(v, fallback) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : (fallback || 0);
  }

  function normalizeAngle(a) {
    let r = a;
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return r;
  }

  function lerpAngle(a, b, t) {
    const diff = normalizeAngle(b - a);
    return a + diff * clamp(t, 0, 1);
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

  function yawToCompass(yaw) {
    // yaw 0 faces -Z (North), PI/2 faces -X (West)
    const deg = (((-yaw * 180) / Math.PI) % 360 + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return dirs[Math.round(deg / 45) % 8];
  }

  /* =========================================================================
   * 2. Movement & Camera Tuning Constants
   * ========================================================================= */

  const TUNING = {
    walkSpeed: 16.0,
    sprintSpeed: 30.0,
    wadeMultiplier: 0.62,
    accelGround: 14.0,
    decelGround: 12.0,
    accelAir: 5.5,
    gravity: 46.0,
    jumpVelocity: 17.5,
    coyoteTime: 0.14,
    jumpBufferTime: 0.14,
    eyeHeight: 3.15,
    avatarScale: 1.85,
    maxSlopeClimb: 0.92,
    staminaDrain: 24.0,
    staminaRegen: 18.0,
    staminaMinSprint: 12.0,
    tpDistance: 14.5,
    tpDistanceMin: 7.0,
    tpDistanceMax: 32.0,
    tpHeightOffset: 4.8,
    tpPitchMin: -0.45,
    tpPitchMax: 1.15,
    fpPitchMin: -1.15,
    fpPitchMax: 1.15,
    camClearance: 2.2,
    camSmooth: 10.5,
    turnRateKey: 2.1,
    lookSensitivity: 0.0042,
    telemetryInterval: 0.12,
  };

  /* =========================================================================
   * 3. Articulated Nepali Traveler Avatar Builder
   * ========================================================================= */

  function buildTravelerAvatar(THREE) {
    const group = new THREE.Group();
    group.name = 'nepal-traveler-avatar';

    const bodyRoot = new THREE.Group();
    bodyRoot.name = 'avatar-body-root';
    group.add(bodyRoot);

    // Materials (authentic Nepali mountain traveler palette)
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.72, metalness: 0.02 });
    const matJacket = new THREE.MeshStandardMaterial({ color: 0x1e4e68, roughness: 0.68, metalness: 0.08 });
    const matJacketTrim = new THREE.MeshStandardMaterial({ color: 0xd9483b, roughness: 0.64, metalness: 0.06 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x333b42, roughness: 0.82, metalness: 0.04 });
    const matBoots = new THREE.MeshStandardMaterial({ color: 0x4b3222, roughness: 0.88, metalness: 0.05 });
    const matPack = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78, metalness: 0.05 });
    const matMat = new THREE.MeshStandardMaterial({ color: 0x2f855a, roughness: 0.85, metalness: 0.02 });
    const matSash = new THREE.MeshStandardMaterial({ color: 0xd69e2e, roughness: 0.75, metalness: 0.04 });

    // Classic Dhaka Topi colors
    const matTopiBase = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.82, metalness: 0.02 });
    const matTopiBand = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72, metalness: 0.08 });
    const matTopiTop = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.84, metalness: 0.02 });

    const matLampLens = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xffd27d,
      emissiveIntensity: 0.05,
      roughness: 0.2,
      metalness: 0.1,
    });

    // Contact shadow disc (hugs terrain directly under boots)
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05080d,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 0.04, 14),
      shadowMat
    );
    shadowDisc.position.set(0, 0.03, 0);
    group.add(shadowDisc);

    // Legs (pivoted at hip y = 0.86)
    const leftLegPivot = new THREE.Group();
    leftLegPivot.position.set(-0.15, 0.86, 0);
    const rightLegPivot = new THREE.Group();
    rightLegPivot.position.set(0.15, 0.86, 0);

    const legGeo = new THREE.BoxGeometry(0.22, 0.74, 0.22);
    const bootGeo = new THREE.BoxGeometry(0.24, 0.18, 0.34);

    const lLeg = new THREE.Mesh(legGeo, matPants);
    lLeg.position.set(0, -0.37, 0);
    lLeg.castShadow = true;
    const lBoot = new THREE.Mesh(bootGeo, matBoots);
    lBoot.position.set(0, -0.77, -0.05);
    leftLegPivot.add(lLeg);
    leftLegPivot.add(lBoot);

    const rLeg = new THREE.Mesh(legGeo, matPants);
    rLeg.position.set(0, -0.37, 0);
    rLeg.castShadow = true;
    const rBoot = new THREE.Mesh(bootGeo, matBoots);
    rBoot.position.set(0, -0.77, -0.05);
    rightLegPivot.add(rLeg);
    rightLegPivot.add(rBoot);

    bodyRoot.add(leftLegPivot);
    bodyRoot.add(rightLegPivot);

    // Torso & mountain jacket
    const torsoGroup = new THREE.Group();
    torsoGroup.position.set(0, 0.88, 0);
    bodyRoot.add(torsoGroup);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.66, 0.3), matJacket);
    chest.position.set(0, 0.33, 0);
    chest.castShadow = true;
    torsoGroup.add(chest);

    // Crimson shoulder yoke & front zipper trim
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.32), matJacketTrim);
    yoke.position.set(0, 0.56, 0);
    torsoGroup.add(yoke);

    // Golden Nepali waist sash / belt
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.11, 0.32), matSash);
    belt.position.set(0, 0.04, 0);
    torsoGroup.add(belt);

    // Trekking backpack + rolled sleeping mat on back (+Z is backward since -Z is forward)
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.24), matPack);
    pack.position.set(0, 0.36, 0.25);
    pack.castShadow = true;
    torsoGroup.add(pack);

    const matRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.52, 8), matMat);
    matRoll.rotation.z = Math.PI * 0.5;
    matRoll.position.set(0, 0.69, 0.24);
    torsoGroup.add(matRoll);

    // Articulated arms (pivoted at shoulder)
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.37, 0.58, 0);
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.37, 0.58, 0);

    const armGeo = new THREE.BoxGeometry(0.16, 0.56, 0.16);
    const handGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

    const lArm = new THREE.Mesh(armGeo, matJacket);
    lArm.position.set(0, -0.26, 0);
    lArm.castShadow = true;
    const lHand = new THREE.Mesh(handGeo, matSkin);
    lHand.position.set(0, -0.58, 0);
    leftArmPivot.add(lArm);
    leftArmPivot.add(lHand);

    const rArm = new THREE.Mesh(armGeo, matJacket);
    rArm.position.set(0, -0.26, 0);
    rArm.castShadow = true;
    const rHand = new THREE.Mesh(handGeo, matSkin);
    rHand.position.set(0, -0.58, 0);
    rightArmPivot.add(rArm);
    rightArmPivot.add(rHand);

    torsoGroup.add(leftArmPivot);
    torsoGroup.add(rightArmPivot);

    // Neck & head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.72, 0);
    torsoGroup.add(headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.12, 8), matSkin);
    neck.position.set(0, 0.04, 0);
    headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.34), matSkin);
    head.position.set(0, 0.26, 0);
    head.castShadow = true;
    headGroup.add(head);

    // Classic Nepali Dhaka Topi cap
    const topiBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.36), matTopiBase);
    topiBase.position.set(0, 0.45, 0.01);
    topiBase.rotation.x = -0.12;
    headGroup.add(topiBase);

    const topiBand = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.045, 0.37), matTopiBand);
    topiBand.position.set(0, 0.49, 0.01);
    topiBand.rotation.x = -0.12;
    headGroup.add(topiBand);

    const topiCrown = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.34), matTopiTop);
    topiCrown.position.set(0, 0.54, 0.02);
    topiCrown.rotation.x = -0.12;
    headGroup.add(topiCrown);

    // Forehead headlamp (auto-glows at dusk/night)
    const lampBody = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.06), matLampLens);
    lampBody.position.set(0, 0.42, -0.19);
    headGroup.add(lampBody);

    // Apply real-world visibility scale relative to Nepal 3D terrain
    group.scale.set(TUNING.avatarScale, TUNING.avatarScale, TUNING.avatarScale);

    return {
      root: group,
      bodyRoot: bodyRoot,
      torsoGroup: torsoGroup,
      headGroup: headGroup,
      leftLegPivot: leftLegPivot,
      rightLegPivot: rightLegPivot,
      leftArmPivot: leftArmPivot,
      rightArmPivot: rightArmPivot,
      shadowDisc: shadowDisc,
      lampMat: matLampLens,
    };
  }

  /* =========================================================================
   * 4. Main Player Controller System Factory
   * ========================================================================= */

  function createPlayerController3D(options) {
    const opts = options || {};
    const engine = opts.engine || (WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null);
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    if (!THREE) {
      throw new Error('THREE.js required for js/player/playerController3d.js');
    }

    const scene = opts.scene || (engine ? engine.scene : null);
    const camera = opts.camera || (engine ? engine.camera : null);

    // Build articulated avatar
    const avatar = buildTravelerAvatar(THREE);
    avatar.root.visible = false;
    if (scene && typeof scene.add === 'function') {
      scene.add(avatar.root);
    }

    // World bounds
    const halfW = (WORLD.constants && WORLD.constants.HALF_WIDTH) ? WORLD.constants.HALF_WIDTH : 8192;
    const halfH = (WORLD.constants && WORLD.constants.HALF_HEIGHT) ? WORLD.constants.HALF_HEIGHT : 4096;
    const maxBoundX = halfW - 140;
    const maxBoundZ = halfH - 140;

    // Optional headlamp light for medium/high quality
    let headlampLight = null;
    if (typeof THREE.PointLight === 'function') {
      headlampLight = new THREE.PointLight(0xffdfb0, 0, 28, 1.8);
      headlampLight.position.set(0, 1.25, -0.45);
      avatar.root.add(headlampLight);
    }

    // Spawn cleanly near Kathmandu chowk by default
    const startX = safeNum(opts.startX, (WORLD.state && WORLD.state.camera) ? WORLD.state.camera.x : 1120);
    const startZ = safeNum(opts.startZ, (WORLD.state && WORLD.state.camera) ? WORLD.state.camera.z : 380);

    function getGroundMeters(x, z) {
      if (WORLD.api && typeof WORLD.api.getElevationAt === 'function') {
        return safeNum(WORLD.api.getElevationAt(x, z), 100);
      }
      if (WORLD.api && typeof WORLD.api.getElevation === 'function') {
        return safeNum(WORLD.api.getElevation(x, z), 100);
      }
      return 100;
    }

    function getGroundY(x, z) {
      const m = getGroundMeters(x, z);
      if (engine && typeof engine.getScaleY === 'function') {
        return safeNum(engine.getScaleY(m), (m - 60) * 0.048);
      }
      return (m - 60) * 0.048;
    }

    function estimateNormalSlope(x, z) {
      const step = 4.5;
      const hL = getGroundY(x - step, z);
      const hR = getGroundY(x + step, z);
      const hD = getGroundY(x, z - step);
      const hU = getGroundY(x, z + step);
      const gx = (hR - hL) / (step * 2);
      const gz = (hU - hD) / (step * 2);
      const slope = Math.sqrt(gx * gx + gz * gz);
      return { gx: gx, gz: gz, slope: slope };
    }

    function isWadingInRiver(x, z) {
      const rivers = (WORLD.api && WORLD.api.getRivers) ? WORLD.api.getRivers() : [];
      for (let i = 0; i < rivers.length; i++) {
        const pts = rivers[i].points;
        if (!pts || pts.length < 2) continue;
        for (let j = 0; j < pts.length - 1; j++) {
          if (pointToSegDist2D(x, z, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]) < 24) {
            return true;
          }
        }
      }
      return false;
    }

    // Core simulation state
    const state = {
      mode: 'orbit', // 'orbit' | 'player'
      view: 'third-person', // 'third-person' | 'first-person'
      x: startX,
      y: getGroundY(startX, startZ),
      z: startZ,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      camYaw: 0,
      camPitch: 0.24,
      camDist: TUNING.tpDistance,
      grounded: true,
      sprinting: false,
      wading: false,
      stamina: 100,
      coyoteTimer: 0,
      jumpBufferTimer: 0,
      walkPhase: 0,
      idlePhase: 0,
      nightMix: 0,
      currentSpeed: 0,
      elevationMeters: getGroundMeters(startX, startZ),
      nearestCity: null,
      nearestVillage: null,
      telemetryTimer: 0,
      camPosX: startX,
      camPosY: getGroundY(startX, startZ) + 12,
      camPosZ: startZ + 18,
    };

    // Input state
    const keys = {};
    const virtualInput = { moveX: 0, moveY: 0, sprint: false, jump: false };
    let lookDragActive = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let boundCanvas = null;

    /* -----------------------------------------------------------------------
     * 4a. Nearest City & Village Context Lookup (Reads Phase 4C Registry!)
     * ----------------------------------------------------------------------- */

    function updateProximityContext() {
      const cities = (WORLD.api && WORLD.api.getCities) ? WORLD.api.getCities() : [];
      let bestCity = null;
      let bestCityDist = Infinity;
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        const d = dist2D(state.x, state.z, c.x, c.z);
        if (d < bestCityDist) {
          bestCityDist = d;
          bestCity = c;
        }
      }
      state.nearestCity = bestCity
        ? { id: bestCity.id, name: bestCity.name, belt: bestCity.belt, distance: Math.round(bestCityDist) }
        : null;

      const villageSys = (WORLD.api && WORLD.api.getSystem)
        ? WORLD.api.getSystem('world/villages3d')
        : null;
      if (villageSys && typeof villageSys.findNearestVillage === 'function') {
        const hit = villageSys.findNearestVillage(state.x, state.z);
        state.nearestVillage = (hit && hit.village)
          ? { id: hit.village.id, name: hit.village.name, cityName: hit.village.cityName, distance: Math.round(hit.distance) }
          : null;
      } else {
        state.nearestVillage = null;
      }
    }

    /* -----------------------------------------------------------------------
     * 4b. Input Binding (Keyboard + Pointer Look + Android Virtual Controls)
     * ----------------------------------------------------------------------- */

    function onKeyDown(e) {
      if (!e) return;
      const tag = e.target && e.target.tagName ? String(e.target.tagName).toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      const code = e.code || e.key || '';
      keys[code] = true;

      if (code === 'KeyF' || code === 'f' || code === 'F') {
        toggleMode();
      } else if (code === 'KeyC' || code === 'c' || code === 'C') {
        if (state.mode === 'player') toggleCameraView();
      } else if (code === 'Space' || code === ' ') {
        if (state.mode === 'player') {
          state.jumpBufferTimer = TUNING.jumpBufferTime;
          if (typeof e.preventDefault === 'function') e.preventDefault();
        }
      }
    }

    function onKeyUp(e) {
      if (!e) return;
      const code = e.code || e.key || '';
      keys[code] = false;
    }

    function onPointerDown(e) {
      if (state.mode !== 'player') return;
      lookDragActive = true;
      lastPointerX = e.clientX || 0;
      lastPointerY = e.clientY || 0;
    }

    function onPointerMove(e) {
      if (state.mode !== 'player' || !lookDragActive) return;
      const dx = (e.clientX || 0) - lastPointerX;
      const dy = (e.clientY || 0) - lastPointerY;
      lastPointerX = e.clientX || 0;
      lastPointerY = e.clientY || 0;
      applyLookDelta(dx, dy);
    }

    function onPointerUp() {
      lookDragActive = false;
    }

    function onWheel(e) {
      if (state.mode !== 'player' || state.view !== 'third-person') return;
      const delta = safeNum(e.deltaY, 0);
      state.camDist = clamp(state.camDist + delta * 0.012, TUNING.tpDistanceMin, TUNING.tpDistanceMax);
    }

    function attachCanvas(el) {
      detachCanvas();
      if (!el || typeof el.addEventListener !== 'function') return;
      boundCanvas = el;
      el.addEventListener('pointerdown', onPointerDown);
      el.addEventListener('wheel', onWheel, { passive: true });
    }

    function detachCanvas() {
      if (!boundCanvas || typeof boundCanvas.removeEventListener !== 'function') {
        boundCanvas = null;
        return;
      }
      boundCanvas.removeEventListener('pointerdown', onPointerDown);
      boundCanvas.removeEventListener('wheel', onWheel);
      boundCanvas = null;
    }

    if (global.window && typeof global.window.addEventListener === 'function') {
      global.window.addEventListener('keydown', onKeyDown);
      global.window.addEventListener('keyup', onKeyUp);
      global.window.addEventListener('pointermove', onPointerMove);
      global.window.addEventListener('pointerup', onPointerUp);
    }

    if (opts.canvas) {
      attachCanvas(opts.canvas);
    }

    function applyLookDelta(dx, dy) {
      state.camYaw = normalizeAngle(state.camYaw - safeNum(dx, 0) * TUNING.lookSensitivity);
      const minP = state.view === 'first-person' ? TUNING.fpPitchMin : TUNING.tpPitchMin;
      const maxP = state.view === 'first-person' ? TUNING.fpPitchMax : TUNING.tpPitchMax;
      state.camPitch = clamp(state.camPitch + safeNum(dy, 0) * TUNING.lookSensitivity, minP, maxP);
    }

    function setVirtualInput(input) {
      if (!input) return;
      if (isFinite(input.moveX)) virtualInput.moveX = clamp(input.moveX, -1, 1);
      if (isFinite(input.moveY)) virtualInput.moveY = clamp(input.moveY, -1, 1);
      if (typeof input.sprint === 'boolean') virtualInput.sprint = input.sprint;
      if (input.jump) {
        virtualInput.jump = true;
        state.jumpBufferTimer = TUNING.jumpBufferTime;
      } else if (input.jump === false) {
        virtualInput.jump = false;
      }
    }

    /* -----------------------------------------------------------------------
     * 4c. Mode, Camera View & Fast-Travel Transitions
     * ----------------------------------------------------------------------- */

    function setMode(nextMode) {
      const m = nextMode === 'player' ? 'player' : 'orbit';
      if (m === state.mode) return state.mode;
      state.mode = m;

      if (m === 'player') {
        // Drop traveler gently at the active orbit focus point
        if (WORLD.state && WORLD.state.camera) {
          state.x = clamp(safeNum(WORLD.state.camera.x, state.x), -maxBoundX, maxBoundX);
          state.z = clamp(safeNum(WORLD.state.camera.z, state.z), -maxBoundZ, maxBoundZ);
        }
        state.y = getGroundY(state.x, state.z);
        state.vy = 0;
        state.vx = 0;
        state.vz = 0;
        state.grounded = true;
        state.elevationMeters = getGroundMeters(state.x, state.z);
        avatar.root.visible = state.view === 'third-person';
        updateProximityContext();
        snapCameraToPlayer();
      } else {
        // Sync orbit camera focus back to traveler's location seamlessly
        avatar.root.visible = false;
        if (WORLD.state && WORLD.state.camera) {
          WORLD.state.camera.x = state.x;
          WORLD.state.camera.z = state.z;
        }
        if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
          WORLD.hooks.emit('camera:jumped', { x: state.x, z: state.z });
        }
      }

      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('player:modeChanged', { mode: state.mode, view: state.view });
      }
      return state.mode;
    }

    function toggleMode() {
      return setMode(state.mode === 'player' ? 'orbit' : 'player');
    }

    function setCameraView(nextView) {
      const v = nextView === 'first-person' ? 'first-person' : 'third-person';
      state.view = v;
      if (state.mode === 'player') {
        avatar.root.visible = v === 'third-person';
        const minP = v === 'first-person' ? TUNING.fpPitchMin : TUNING.tpPitchMin;
        const maxP = v === 'first-person' ? TUNING.fpPitchMax : TUNING.tpPitchMax;
        state.camPitch = clamp(state.camPitch, minP, maxP);
      }
      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('player:viewChanged', { view: state.view });
      }
      return state.view;
    }

    function toggleCameraView() {
      return setCameraView(state.view === 'third-person' ? 'first-person' : 'third-person');
    }

    function snapCameraToPlayer() {
      if (!camera) return;
      if (state.view === 'first-person') {
        state.camPosX = state.x;
        state.camPosY = state.y + TUNING.eyeHeight;
        state.camPosZ = state.z;
      } else {
        const horiz = Math.cos(state.camPitch) * state.camDist;
        const vert = Math.sin(state.camPitch) * state.camDist;
        state.camPosX = state.x + Math.sin(state.camYaw) * horiz;
        state.camPosZ = state.z + Math.cos(state.camYaw) * horiz;
        state.camPosY = Math.max(
          state.y + TUNING.tpHeightOffset + vert,
          getGroundY(state.camPosX, state.camPosZ) + TUNING.camClearance
        );
      }
      camera.position.set(state.camPosX, state.camPosY, state.camPosZ);
    }

    function teleportTo(x, z, optsLocal) {
      const tx = clamp(safeNum(x, state.x), -maxBoundX, maxBoundX);
      const tz = clamp(safeNum(z, state.z), -maxBoundZ, maxBoundZ);
      state.x = tx;
      state.z = tz;
      state.y = getGroundY(tx, tz);
      state.vx = 0;
      state.vy = 0;
      state.vz = 0;
      state.grounded = true;
      state.elevationMeters = getGroundMeters(tx, tz);
      if (optsLocal && isFinite(optsLocal.yaw)) {
        state.yaw = optsLocal.yaw;
        state.camYaw = optsLocal.yaw;
      }
      if (WORLD.state && WORLD.state.camera) {
        WORLD.state.camera.x = tx;
        WORLD.state.camera.z = tz;
      }
      updateProximityContext();
      if (optsLocal && optsLocal.enterPlayer && state.mode !== 'player') {
        setMode('player');
      } else if (state.mode === 'player') {
        snapCameraToPlayer();
      }
      return { x: state.x, y: state.y, z: state.z, elevationMeters: state.elevationMeters };
    }

    function teleportToCity(cityId) {
      const cities = (WORLD.api && WORLD.api.getCities) ? WORLD.api.getCities() : [];
      for (let i = 0; i < cities.length; i++) {
        if (cities[i].id === cityId || String(cities[i].name).toLowerCase() === String(cityId).toLowerCase()) {
          return teleportTo(cities[i].x, cities[i].z + 18, { enterPlayer: true });
        }
      }
      return null;
    }

    function teleportToVillage(villageId) {
      const villageSys = (WORLD.api && WORLD.api.getSystem)
        ? WORLD.api.getSystem('world/villages3d')
        : null;
      if (!villageSys || typeof villageSys.getVillages !== 'function') return null;
      const list = villageSys.getVillages();
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === villageId || String(list[i].name).toLowerCase() === String(villageId).toLowerCase()) {
          return teleportTo(list[i].x + 7, list[i].z + 7, { enterPlayer: true });
        }
      }
      return null;
    }

    /* -----------------------------------------------------------------------
     * 4d. Procedural Avatar Animation & Dusk Headlamp
     * ----------------------------------------------------------------------- */

    function updateAvatarAnimation(dt, moveMag, slopeInfo) {
      const isMoving = moveMag > 0.08;
      const speedNorm = clamp(state.currentSpeed / TUNING.sprintSpeed, 0, 1);

      if (isMoving && state.grounded) {
        const freq = state.sprinting ? 13.5 : 8.8;
        state.walkPhase += dt * freq * Math.max(0.45, speedNorm);
        const swing = (state.sprinting ? 0.78 : 0.48) * Math.max(0.4, speedNorm);

        avatar.leftLegPivot.rotation.x = Math.sin(state.walkPhase) * swing;
        avatar.rightLegPivot.rotation.x = -Math.sin(state.walkPhase) * swing;
        avatar.leftArmPivot.rotation.x = -Math.sin(state.walkPhase) * swing * 0.82;
        avatar.rightArmPivot.rotation.x = Math.sin(state.walkPhase) * swing * 0.82;

        // Subtle athletic bounce
        avatar.bodyRoot.position.y = Math.abs(Math.cos(state.walkPhase)) * (state.sprinting ? 0.12 : 0.06);
        avatar.torsoGroup.rotation.x = (state.sprinting ? -0.18 : -0.07) - clamp(slopeInfo.slope * 0.18, 0, 0.2);
      } else if (!state.grounded) {
        // Air/jump tuck posture
        avatar.leftLegPivot.rotation.x = 0.35;
        avatar.rightLegPivot.rotation.x = -0.25;
        avatar.leftArmPivot.rotation.x = -0.55;
        avatar.rightArmPivot.rotation.x = 0.4;
        avatar.torsoGroup.rotation.x = -0.1;
        avatar.bodyRoot.position.y = 0;
      } else {
        // Calm idle breathing stance
        state.idlePhase += dt * 2.2;
        const smooth = clamp(dt * 9.0, 0, 1);
        avatar.leftLegPivot.rotation.x = lerp(avatar.leftLegPivot.rotation.x, 0, smooth);
        avatar.rightLegPivot.rotation.x = lerp(avatar.rightLegPivot.rotation.x, 0, smooth);
        avatar.leftArmPivot.rotation.x = lerp(avatar.leftArmPivot.rotation.x, Math.sin(state.idlePhase) * 0.04, smooth);
        avatar.rightArmPivot.rotation.x = lerp(avatar.rightArmPivot.rotation.x, -Math.sin(state.idlePhase) * 0.04, smooth);
        avatar.bodyRoot.position.y = Math.sin(state.idlePhase) * 0.015;
        avatar.torsoGroup.rotation.x = lerp(avatar.torsoGroup.rotation.x, 0, smooth);
      }

      // Sync avatar world transform
      avatar.root.position.set(state.x, state.y, state.z);
      avatar.root.rotation.y = state.yaw;

      // Ground contact shadow clings to terrain even during jumps
      const groundY = getGroundY(state.x, state.z);
      const heightAboveGround = Math.max(0, state.y - groundY);
      avatar.shadowDisc.position.y = -heightAboveGround / TUNING.avatarScale + 0.03;
      const shScale = clamp(1.0 - heightAboveGround * 0.06, 0.42, 1.0);
      avatar.shadowDisc.scale.set(shScale, 1, shScale);
    }

    function applyTimeLighting(dayFactor) {
      const df = clamp(safeNum(dayFactor, 1), 0, 1);
      state.nightMix = clamp((0.58 - df) / 0.45, 0, 1);
      avatar.lampMat.emissiveIntensity = 0.05 + state.nightMix * 2.2;
      if (headlampLight) {
        headlampLight.intensity = state.nightMix * 1.4;
      }
    }

    /* -----------------------------------------------------------------------
     * 4e. Main Simulation Step (Called Each Frame)
     * ----------------------------------------------------------------------- */

    function update(dt) {
      const safeDt = clamp(safeNum(dt, 0.016), 0.001, 0.05);
      if (state.mode !== 'player') return;

      // 1. Optional keyboard look yaw (Q / E)
      if (keys.KeyQ || keys.q || keys.Q) {
        state.camYaw = normalizeAngle(state.camYaw + TUNING.turnRateKey * safeDt);
      }
      if (keys.KeyE || keys.e || keys.E) {
        state.camYaw = normalizeAngle(state.camYaw - TUNING.turnRateKey * safeDt);
      }

      // 2. Gather combined desktop + Android virtual movement input
      let inX = virtualInput.moveX;
      let inZ = -virtualInput.moveY; // virtual +Y means forward (-Z)
      if (keys.KeyW || keys.ArrowUp || keys.w || keys.W) inZ -= 1;
      if (keys.KeyS || keys.ArrowDown || keys.s || keys.S) inZ += 1;
      if (keys.KeyA || keys.ArrowLeft || keys.a || keys.A) inX -= 1;
      if (keys.KeyD || keys.ArrowRight || keys.d || keys.D) inX += 1;

      const rawMag = Math.sqrt(inX * inX + inZ * inZ);
      const moveMag = rawMag > 1 ? 1 : rawMag;
      if (rawMag > 1) {
        inX /= rawMag;
        inZ /= rawMag;
      }

      // Rotate input vector into camera-relative world space
      const sinY = Math.sin(state.camYaw);
      const cosY = Math.cos(state.camYaw);
      const wishX = inX * cosY + inZ * sinY;
      const wishZ = -inX * sinY + inZ * cosY;

      // 3. Stamina & Sprint logic
      const wantsSprint = !!(keys.ShiftLeft || keys.ShiftRight || keys.Shift || virtualInput.sprint);
      if (wantsSprint && moveMag > 0.1 && state.stamina > (state.sprinting ? 1 : TUNING.staminaMinSprint)) {
        state.sprinting = true;
        state.stamina = Math.max(0, state.stamina - TUNING.staminaDrain * safeDt);
      } else {
        state.sprinting = false;
        state.stamina = Math.min(100, state.stamina + TUNING.staminaRegen * safeDt);
      }

      // 4. Terrain & river wading checks
      const slopeInfo = estimateNormalSlope(state.x, state.z);
      state.wading = isWadingInRiver(state.x, state.z);
      let targetSpeed = (state.sprinting ? TUNING.sprintSpeed : TUNING.walkSpeed) * moveMag;
      if (state.wading) targetSpeed *= TUNING.wadeMultiplier;
      if (slopeInfo.slope > TUNING.maxSlopeClimb) targetSpeed *= 0.58;

      const targetVx = wishX * targetSpeed;
      const targetVz = wishZ * targetSpeed;
      const accel = state.grounded
        ? (moveMag > 0.05 ? TUNING.accelGround : TUNING.decelGround)
        : TUNING.accelAir;
      const blend = clamp(accel * safeDt, 0, 1);

      state.vx = lerp(state.vx, targetVx, blend);
      state.vz = lerp(state.vz, targetVz, blend);

      // 5. Jump buffering + coyote time + gravity
      state.jumpBufferTimer = Math.max(0, state.jumpBufferTimer - safeDt);
      state.coyoteTimer = state.grounded ? TUNING.coyoteTime : Math.max(0, state.coyoteTimer - safeDt);

      if (state.jumpBufferTimer > 0 && state.coyoteTimer > 0) {
        state.vy = TUNING.jumpVelocity;
        state.grounded = false;
        state.coyoteTimer = 0;
        state.jumpBufferTimer = 0;
      }

      state.vy -= TUNING.gravity * safeDt;

      // 6. Integrate world position & clamp to Nepal bounds
      state.x = clamp(state.x + state.vx * safeDt, -maxBoundX, maxBoundX);
      state.z = clamp(state.z + state.vz * safeDt, -maxBoundZ, maxBoundZ);
      state.y += state.vy * safeDt;

      const groundY = getGroundY(state.x, state.z);
      if (state.y <= groundY) {
        state.y = groundY;
        state.vy = 0;
        state.grounded = true;
      } else if (state.y - groundY > 0.35) {
        state.grounded = false;
      }

      state.currentSpeed = Math.sqrt(state.vx * state.vx + state.vz * state.vz);
      state.elevationMeters = getGroundMeters(state.x, state.z);

      // 7. Turn avatar smoothly toward travel heading (or camera heading in 1st-person)
      if (state.view === 'first-person') {
        state.yaw = state.camYaw;
      } else if (state.currentSpeed > 0.6) {
        const moveYaw = Math.atan2(-state.vx, -state.vz);
        state.yaw = lerpAngle(state.yaw, moveYaw, clamp(safeDt * 11.0, 0, 1));
      }

      // 8. Animate character mesh
      updateAvatarAnimation(safeDt, moveMag, slopeInfo);

      // 9. Update Camera (3rd-Person Chase vs 1st-Person POV)
      if (camera) {
        if (state.view === 'first-person') {
          const bob = (state.grounded && state.currentSpeed > 0.8)
            ? Math.sin(state.walkPhase * 1.0) * (state.sprinting ? 0.14 : 0.08)
            : 0;
          state.camPosX = state.x;
          state.camPosY = state.y + TUNING.eyeHeight + bob;
          state.camPosZ = state.z;
          camera.position.set(state.camPosX, state.camPosY, state.camPosZ);

          const lookDist = 18;
          const lookX = state.camPosX - Math.sin(state.camYaw) * Math.cos(state.camPitch) * lookDist;
          const lookY = state.camPosY - Math.sin(state.camPitch) * lookDist;
          const lookZ = state.camPosZ - Math.cos(state.camYaw) * Math.cos(state.camPitch) * lookDist;
          if (typeof camera.lookAt === 'function') {
            camera.lookAt(lookX, lookY, lookZ);
          }
        } else {
          const horiz = Math.cos(state.camPitch) * state.camDist;
          const vert = Math.sin(state.camPitch) * state.camDist;
          const desiredX = state.x + Math.sin(state.camYaw) * horiz;
          const desiredZ = state.z + Math.cos(state.camYaw) * horiz;
          const camGround = getGroundY(desiredX, desiredZ) + TUNING.camClearance;
          const desiredY = Math.max(state.y + TUNING.tpHeightOffset + vert, camGround);

          const cs = clamp(safeDt * TUNING.camSmooth, 0, 1);
          state.camPosX = lerp(state.camPosX, desiredX, cs);
          state.camPosY = lerp(state.camPosY, desiredY, cs);
          state.camPosZ = lerp(state.camPosZ, desiredZ, cs);

          camera.position.set(state.camPosX, state.camPosY, state.camPosZ);
          if (typeof camera.lookAt === 'function') {
            camera.lookAt(state.x, state.y + 2.4, state.z);
          }
        }
      }

      // Keep shared WORLD.state.camera synced so terrain streaming follows the player!
      if (WORLD.state && WORLD.state.camera) {
        WORLD.state.camera.x = state.x;
        WORLD.state.camera.z = state.z;
      }

      // 10. Throttled HUD & proximity telemetry emit
      state.telemetryTimer += safeDt;
      if (state.telemetryTimer >= TUNING.telemetryInterval) {
        state.telemetryTimer = 0;
        updateProximityContext();
        if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
          WORLD.hooks.emit('player:moved', getPlayerState());
        }
      }
    }

    function getPlayerState() {
      return {
        mode: state.mode,
        view: state.view,
        x: Math.round(state.x * 10) / 10,
        y: Math.round(state.y * 10) / 10,
        z: Math.round(state.z * 10) / 10,
        yaw: state.yaw,
        heading: yawToCompass(state.yaw),
        speed: Math.round(state.currentSpeed * 10) / 10,
        grounded: state.grounded,
        sprinting: state.sprinting,
        wading: state.wading,
        stamina: Math.round(state.stamina),
        elevationMeters: Math.round(state.elevationMeters),
        nearestCity: state.nearestCity,
        nearestVillage: state.nearestVillage,
      };
    }

    function dispose() {
      detachCanvas();
      if (global.window && typeof global.window.removeEventListener === 'function') {
        global.window.removeEventListener('keydown', onKeyDown);
        global.window.removeEventListener('keyup', onKeyUp);
        global.window.removeEventListener('pointermove', onPointerMove);
        global.window.removeEventListener('pointerup', onPointerUp);
      }
      if (scene && typeof scene.remove === 'function') {
        scene.remove(avatar.root);
      }
    }

    // Listen to world hooks
    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on('environment:timeChanged', function (payload) {
        if (payload && typeof payload.dayFactor === 'number') {
          applyTimeLighting(payload.dayFactor);
        }
      });
      WORLD.hooks.on('camera:jumped', function (payload) {
        if (state.mode === 'orbit' && payload && isFinite(payload.x) && isFinite(payload.z)) {
          state.x = payload.x;
          state.z = payload.z;
          state.y = getGroundY(state.x, state.z);
        }
      });
    }

    const sys = {
      update: update,
      setMode: setMode,
      toggleMode: toggleMode,
      setCameraView: setCameraView,
      toggleCameraView: toggleCameraView,
      setVirtualInput: setVirtualInput,
      applyLookDelta: applyLookDelta,
      attachCanvas: attachCanvas,
      detachCanvas: detachCanvas,
      teleportTo: teleportTo,
      teleportToCity: teleportToCity,
      teleportToVillage: teleportToVillage,
      getPlayerState: getPlayerState,
      isPlayerActive: function () { return state.mode === 'player'; },
      dispose: dispose,
      avatar: avatar.root,
    };

    WORLD.api.registerSystem('player/playerController3d', sys);
    return sys;
  }

  WORLD.playerController3dFactory = createPlayerController3D;
  /* __CBP_INSERT__ */
})(window);
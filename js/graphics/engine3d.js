/**
 * Nepal World 3D — Three.js 3D Engine & Sky/Lighting Rig (js/graphics/engine3d.js)
 * Phase 3 / 200+
 *
 * Sets up the WebGL renderer (capped DPR for 60 FPS on Lenovo i5 iGPU + Android),
 * atmospheric Himalayan sky dome, directional sun + hemisphere light, adaptive
 * distance-scaled fog, quality presets (low | medium | high), and an unlocked
 * orbit/fly camera controller supporting 8m street close-up to 12,000m full-Nepal
 * orbital zoom.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/graphics/engine3d.js');
  }

  const ZOOM_MIN = 8;
  const ZOOM_MAX = 12000;
  const PITCH_MIN = 0.08;
  const PITCH_MAX = 1.52;

  const QUALITY_PRESETS = {
    low: {
      pixelRatioMax: 1.0,
      chunkRadius: 3,
      chunkSegments: 10,
      fogNear: 520,
      fogFar: 2200,
      shadows: false,
      treesPerJungle: 90,
      buildingsScale: 0.45,
      antialias: false,
    },
    medium: {
      pixelRatioMax: 1.45,
      chunkRadius: 4,
      chunkSegments: 14,
      fogNear: 680,
      fogFar: 3200,
      shadows: false,
      treesPerJungle: 170,
      buildingsScale: 0.8,
      antialias: true,
    },
    high: {
      pixelRatioMax: 2.0,
      chunkRadius: 5,
      chunkSegments: 18,
      fogNear: 880,
      fogFar: 4400,
      shadows: true,
      treesPerJungle: 280,
      buildingsScale: 1.0,
      antialias: true,
    },
  };

  function getScaleY(meters) {
    // Convert Nepal elevation (60m–8848m) into comfortable playable 3D world Y meters
    return (WORLD.api.safeNumber(meters, 100) - 60) * 0.048;
  }

  function createEngine3D() {
    if (!global.THREE) {
      WORLD.api.setModuleHealth('graphics/engine3d', 'warn', 'Three.js unavailable — staying in 2D Atlas');
      return { ready: false, active: false };
    }

    const THREE = global.THREE;
    const container = document.getElementById('canvas-3d-host');
    if (!container) {
      WORLD.api.setModuleHealth('graphics/engine3d', 'warn', 'Missing #canvas-3d-host');
      return { ready: false, active: false };
    }

    let qualityKey = WORLD.state.settings.quality || 'medium';
    if (!QUALITY_PRESETS[qualityKey]) qualityKey = 'medium';
    let preset = QUALITY_PRESETS[qualityKey];

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: preset.antialias,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch (err) {
      WORLD.api.setModuleHealth('graphics/engine3d', 'warn', 'WebGL init failed: ' + err.message);
      return { ready: false, active: false };
    }

    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, preset.pixelRatioMax));
    renderer.setSize(global.innerWidth, global.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.id = 'webgl-canvas';
    renderer.domElement.setAttribute('aria-label', 'Nepal World 3D scene');
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8bbde0);
    scene.fog = new THREE.Fog(0x9bc5e3, preset.fogNear, preset.fogFar);

    const camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, global.innerWidth) / Math.max(1, global.innerHeight),
      1.2,
      36000
    );

    // Lighting rig: Hemisphere sky/ground + Directional sun + subtle rim fill
    const hemiLight = new THREE.HemisphereLight(0xcfe8ff, 0x3b4d34, 0.92);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
    sunLight.position.set(600, 950, 420);
    sunLight.castShadow = preset.shadows;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0x7fb4e8, 0.35);
    fillLight.position.set(-500, 320, -400);
    scene.add(fillLight);

    // Expanded atmospheric gradient sky dome (stays outside max 12,000m orbital zoom)
    const skyRadius = 24000;
    const skyGeo = new THREE.SphereGeometry(skyRadius, 28, 16);
    const skyColors = [];
    const skyPos = skyGeo.attributes.position;
    const colorTop = new THREE.Color(0x1f5ca8);
    const colorHorizon = new THREE.Color(0xb8dcf5);
    const colorBottom = new THREE.Color(0x3a4d3a);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < skyPos.count; i++) {
      const ny = skyPos.getY(i) / skyRadius;
      if (ny >= 0) {
        tmpColor.copy(colorHorizon).lerp(colorTop, Math.pow(Math.min(1, ny), 0.58));
      } else {
        tmpColor.copy(colorHorizon).lerp(colorBottom, Math.min(1, -ny * 2.2));
      }
      skyColors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
    skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyColors, 3));
    const skyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Glowing sun disc scaled for expanded orbital sky dome
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(280, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff5c0, fog: false })
    );
    scene.add(sunDisc);

    // Subtle starfield visible at night / dusk
    const starCount = 480;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.85 + 0.12);
      const r = 21000;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 48,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Reusable layer groups
    const groups = {
      terrain: new THREE.Group(),
      water: new THREE.Group(),
      roads: new THREE.Group(),
      cities: new THREE.Group(),
      landmarks: new THREE.Group(),
      jungles: new THREE.Group(),
      props: new THREE.Group(),
    };
    Object.keys(groups).forEach(function (k) {
      groups[k].name = 'layer:' + k;
      scene.add(groups[k]);
    });

    // Camera rig state (follows WORLD.state.camera x/z)
    const rig = {
      yaw: 0.35,
      pitch: 0.46,
      distance: 280,
      targetDistance: 280,
      heightOffset: 24,
      targetX: WORLD.state.camera.x,
      targetZ: WORLD.state.camera.z,
      targetY: getScaleY(WORLD.api.getElevationAt(WORLD.state.camera.x, WORLD.state.camera.z)),
      zoomMin: ZOOM_MIN,
      zoomMax: ZOOM_MAX,
    };

    // Update sky, fog & sun angle from timeOfDay (0..24)
    function updateDayNight(hour) {
      const h = ((WORLD.api.safeNumber(hour, 10.5) % 24) + 24) % 24;
      WORLD.state.timeOfDay = h;

      const angle = ((h - 6) / 12) * Math.PI; // 0 sunrise, PI/2 noon, PI sunset
      const elev = Math.sin(angle);
      const dayFactor = WORLD.api.clamp((elev + 0.18) / 0.85, 0, 1);
      const sunsetFactor = WORLD.api.clamp(1 - Math.abs(elev - 0.12) * 3.8, 0, 1) * (elev > -0.2 ? 1 : 0);

      // Sun orbit relative to camera target
      const sunRadius = 3200;
      const sx = rig.targetX + Math.cos(angle) * sunRadius * 0.85;
      const sy = Math.max(-350, elev * sunRadius * 0.92);
      const sz = rig.targetZ + Math.sin(angle * 0.5) * 850;
      sunLight.position.set(sx, sy + 200, sz);
      sunDisc.position.set(
        rig.targetX + Math.cos(angle) * 18000,
        Math.max(-2200, elev * 16500),
        rig.targetZ - 4200
      );

      // Interpolate sky/fog colors
      const nightSky = new THREE.Color(0x071022);
      const daySky = new THREE.Color(0x7fb9e8);
      const duskSky = new THREE.Color(0xe6955a);
      const skyCol = nightSky.clone().lerp(daySky, dayFactor).lerp(duskSky, sunsetFactor * 0.55);

      scene.background.copy(skyCol);
      scene.fog.color.copy(skyCol);
      sunLight.intensity = 0.18 + dayFactor * 1.25;
      sunLight.color.setHex(sunsetFactor > 0.35 ? 0xffb37a : 0xfff3d8);
      hemiLight.intensity = 0.25 + dayFactor * 0.72;
      fillLight.intensity = 0.14 + dayFactor * 0.28;
      starMat.opacity = WORLD.api.clamp(1 - dayFactor * 2.2, 0, 0.92);
      sunDisc.visible = elev > -0.15;

      WORLD.hooks.emit('environment:timeChanged', { hour: h, dayFactor: dayFactor });
    }

    function applyCamera() {
      rig.distance += (rig.targetDistance - rig.distance) * 0.16;
      rig.distance = WORLD.api.clamp(rig.distance, ZOOM_MIN, ZOOM_MAX);
      rig.targetDistance = WORLD.api.clamp(rig.targetDistance, ZOOM_MIN, ZOOM_MAX);
      rig.pitch = WORLD.api.clamp(rig.pitch, PITCH_MIN, PITCH_MAX);

      const groundY = getScaleY(WORLD.api.getElevationAt(WORLD.state.camera.x, WORLD.state.camera.z));
      rig.targetX = WORLD.api.clamp(
        WORLD.api.safeNumber(WORLD.state.camera.x, 1120),
        -WORLD.constants.HALF_WIDTH,
        WORLD.constants.HALF_WIDTH
      );
      rig.targetZ = WORLD.api.clamp(
        WORLD.api.safeNumber(WORLD.state.camera.z, 380),
        -WORLD.constants.HALF_HEIGHT,
        WORLD.constants.HALF_HEIGHT
      );

      // Taper target height offset smoothly when zoomed close to street level
      const dynamicHeight = Math.min(rig.heightOffset, Math.max(2.5, rig.distance * 0.22));
      rig.targetY += (groundY + dynamicHeight - rig.targetY) * 0.14;

      const cosP = Math.cos(rig.pitch);
      const cx = rig.targetX + Math.sin(rig.yaw) * cosP * rig.distance;
      const cy = rig.targetY + Math.sin(rig.pitch) * rig.distance;
      const cz = rig.targetZ + Math.cos(rig.yaw) * cosP * rig.distance;

      // Adaptive ground clearance so street close-up (8m) stays low and crisp
      const clearance = Math.max(2.5, Math.min(14, rig.distance * 0.18));
      const camGround = getScaleY(WORLD.api.getElevationAt(cx, cz)) + clearance;
      camera.position.set(cx, Math.max(cy, camGround), cz);
      camera.lookAt(rig.targetX, rig.targetY, rig.targetZ);

      // Scale fog dynamically with zoom distance so orbital full-Nepal view stays crisp
      const distFactor = Math.max(1, rig.distance / 420);
      scene.fog.near = preset.fogNear * distFactor;
      scene.fog.far = Math.max(preset.fogFar * distFactor, rig.distance * 2.6 + 1800);

      skyDome.position.set(rig.targetX, rig.targetY, rig.targetZ);
      stars.position.set(rig.targetX, 0, rig.targetZ);
    }

    function setZoomDistance(nextDist) {
      rig.targetDistance = WORLD.api.clamp(WORLD.api.safeNumber(nextDist, rig.targetDistance), ZOOM_MIN, ZOOM_MAX);
      WORLD.hooks.emit('engine3d:zoomChanged', { targetDistance: rig.targetDistance, zoomMin: ZOOM_MIN, zoomMax: ZOOM_MAX });
      return rig.targetDistance;
    }

    function zoomBy(factor) {
      const safeFactor = Math.max(0.05, Math.min(20, WORLD.api.safeNumber(factor, 1)));
      return setZoomDistance(rig.targetDistance * safeFactor);
    }

    function zoomFullNepal() {
      WORLD.state.camera.x = 0;
      WORLD.state.camera.z = 0;
      rig.yaw = 0;
      rig.pitch = 1.28;
      return setZoomDistance(9800);
    }

    function setQuality(nextQuality) {
      if (!QUALITY_PRESETS[nextQuality]) return false;
      qualityKey = nextQuality;
      preset = QUALITY_PRESETS[nextQuality];
      WORLD.state.settings.quality = nextQuality;
      renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, preset.pixelRatioMax));
      const distFactor = Math.max(1, rig.distance / 420);
      scene.fog.near = preset.fogNear * distFactor;
      scene.fog.far = Math.max(preset.fogFar * distFactor, rig.distance * 2.6 + 1800);
      sunLight.castShadow = preset.shadows;
      WORLD.hooks.emit('engine3d:qualityChanged', { quality: qualityKey, preset: preset });
      return true;
    }

    function resize() {
      const w = Math.max(1, global.innerWidth);
      const h = Math.max(1, global.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    function render() {
      applyCamera();
      renderer.render(scene, camera);
      WORLD.state.stats.drawCalls = renderer.info && renderer.info.render
        ? renderer.info.render.calls
        : 0;
    }

    global.addEventListener('resize', resize);
    updateDayNight(WORLD.state.timeOfDay);

    const engine = {
      ready: true,
      active: true,
      THREE: THREE,
      scene: scene,
      camera: camera,
      renderer: renderer,
      groups: groups,
      rig: rig,
      ZOOM_MIN: ZOOM_MIN,
      ZOOM_MAX: ZOOM_MAX,
      getPreset: function () { return preset; },
      getQuality: function () { return qualityKey; },
      setQuality: setQuality,
      updateDayNight: updateDayNight,
      getScaleY: getScaleY,
      setZoomDistance: setZoomDistance,
      zoomBy: zoomBy,
      zoomFullNepal: zoomFullNepal,
      resize: resize,
      render: render,
      resetView: function () {
        rig.yaw = 0.35;
        rig.pitch = 0.46;
        rig.targetDistance = 280;
      },
    };

    WORLD.api.registerSystem('graphics/engine3d', engine);
    WORLD.api.setModuleHealth(
      'graphics/engine3d',
      'ok',
      'WebGL ready · quality=' + qualityKey + ' · zoom=' + ZOOM_MIN + 'm–' + ZOOM_MAX + 'm'
    );
    return engine;
  }

  WORLD.engine3dFactory = createEngine3D;
  /* __CBP_INSERT__ */
})(window);
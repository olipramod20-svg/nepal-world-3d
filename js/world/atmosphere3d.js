/**
 * Nepal World 3D — Clouds, Mist, Soaring Birds & Weather System (js/world/atmosphere3d.js)
 * Phase 2 / 200+
 *
 * Brings Nepal's Himalayan sky and valleys to life at 60 FPS:
 *   - Drifting multi-puff cloud deck over mid-hills & snow peaks
 *   - Low valley mist ribbons hugging rivers & deep basins (Pokhara, Kathmandu, Surkhet)
 *   - Animated soaring V-wing birds (eagles/pigeons) circling iconic landmarks
 *   - Lightweight toggleable Weather particle system: Clear | Mist | Monsoon Rain | Himalaya Snow
 *
 * Uses InstancedMesh and pre-allocated Float32Array buffers (zero GC churn per frame).
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/atmosphere3d.js');
  }

  const WEATHER_MODES = ['clear', 'mist', 'rain', 'snow'];

  function createAtmosphere3D(engine) {
    if (!engine || !engine.ready) {
      return {
        update: function () {},
        setWeather: function () {},
        getWeather: function () { return 'clear'; },
        getWeatherModes: function () { return WEATHER_MODES.slice(); },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'atmosphere-3d-root';
    engine.scene.add(root);

    const atlas = WORLD.atlas || { cities: [], rivers: [], landmarks: [] };
    const q = engine.getQuality();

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

    const rand = seeded(55123);
    const halfW = (WORLD.constants && WORLD.constants.worldWidth ? WORLD.constants.worldWidth : 16384) * 0.48;
    const halfH = (WORLD.constants && WORLD.constants.worldHeight ? WORLD.constants.worldHeight : 8192) * 0.48;

    // -----------------------------------------------------------------------
    // 1. Drifting Himalayan Cloud Deck (Instanced low-poly puffs)
    // -----------------------------------------------------------------------
    const cloudCount = q === 'low' ? 32 : q === 'high' ? 88 : 56;
    const cloudPuffsPerCluster = 3;
    const totalPuffs = cloudCount * cloudPuffsPerCluster;

    const cloudGeo = new THREE.DodecahedronGeometry(18, 0);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.78,
      flatShading: true,
    });
    const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, totalPuffs);
    cloudInst.name = 'himalayan-clouds';

    const clouds = [];
    const puffOffsets = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < cloudCount; i++) {
      const cx = (rand() * 2 - 1) * halfW;
      const cz = (rand() * 2 - 1) * halfH;
      // Higher clouds over the northern Himalaya
      const baseAlt = 290 + rand() * 190 + (cz < -halfH * 0.35 ? 115 : 0);
      const scale = 1.0 + rand() * 1.45;
      const speed = 7 + rand() * 11;

      clouds.push({ x: cx, y: baseAlt, z: cz, scale: scale, speed: speed });
      for (let p = 0; p < cloudPuffsPerCluster; p++) {
        puffOffsets.push({
          ox: (p - 1) * 19 * scale + (rand() - 0.5) * 8,
          oy: (p === 1 ? 6 : 0) + (rand() - 0.5) * 4,
          oz: (rand() - 0.5) * 12 * scale,
          sx: (p === 1 ? 1.45 : 1.0) * scale * (0.9 + rand() * 0.35),
          sy: (p === 1 ? 0.62 : 0.46) * scale,
          sz: (0.85 + rand() * 0.35) * scale,
        });
      }
    }
    root.add(cloudInst);

    function updateClouds(dt) {
      let idx = 0;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i];
        c.x += c.speed * dt;
        if (c.x > halfW + 240) c.x = -halfW - 240;

        for (let p = 0; p < cloudPuffsPerCluster; p++) {
          const off = puffOffsets[idx];
          dummy.position.set(c.x + off.ox, c.y + off.oy, c.z + off.oz);
          dummy.rotation.set(0, (i * 0.7 + p * 1.1), 0);
          dummy.scale.set(off.sx, off.sy, off.sz);
          dummy.updateMatrix();
          cloudInst.setMatrixAt(idx, dummy.matrix);
          idx += 1;
        }
      }
      cloudInst.instanceMatrix.needsUpdate = true;
    }

    // -----------------------------------------------------------------------
    // 2. Valley Mist Ribbons along Rivers & Major Basins
    // -----------------------------------------------------------------------
    const mistBands = [];
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const mistGeo = new THREE.PlaneGeometry(180, 64);
    const rivers = atlas.rivers || [];
    const mistGroup = new THREE.Group();
    mistGroup.name = 'valley-mist-bands';

    for (let i = 0; i < rivers.length; i++) {
      const pts = rivers[i].points || [];
      for (let k = 0; k < pts.length; k += 2) {
        const p = pts[k];
        const gy = getGroundY(p[0], p[1]);
        const mesh = new THREE.Mesh(mistGeo, mistMat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.position.set(p[0], gy + 16 + rand() * 8, p[1]);
        mesh.rotation.z = rand() * Math.PI;
        mistGroup.add(mesh);
        mistBands.push({
          mesh: mesh,
          baseX: p[0],
          baseZ: p[1],
          phase: rand() * Math.PI * 2,
          drift: 12 + rand() * 14,
        });
      }
    }
    root.add(mistGroup);

    // -----------------------------------------------------------------------
    // 3. Animated Soaring Birds over Famous Landmarks & Lakes
    // -----------------------------------------------------------------------
    const birdAnchors = [];
    const targetLandmarks = [
      'swayambhunath', 'pashupatinath', 'boudhanath', 'phewa', 'peace-pagoda',
      'sarangkot', 'kakrebihar', 'bulbule', 'lumbini', 'muktinath', 'chitwan',
    ];
    const lmList = atlas.landmarks || [];
    for (let i = 0; i < lmList.length; i++) {
      const lm = lmList[i];
      const id = String(lm.id || '').toLowerCase();
      for (let t = 0; t < targetLandmarks.length; t++) {
        if (id.indexOf(targetLandmarks[t]) !== -1) {
          birdAnchors.push({ x: lm.x, z: lm.z, y: getGroundY(lm.x, lm.z) + 52 });
          break;
        }
      }
    }
    // Always add a flock around Kathmandu & Pokhara fallback
    if (birdAnchors.length < 4 && atlas.cities && atlas.cities.length > 0) {
      for (let i = 0; i < Math.min(6, atlas.cities.length); i++) {
        const c = atlas.cities[i];
        birdAnchors.push({ x: c.x, z: c.z, y: getGroundY(c.x, c.z) + 55 });
      }
    }

    const birdsPerAnchor = q === 'low' ? 3 : 5;
    const birds = [];
    const wingGeo = new THREE.BoxGeometry(1.7, 0.14, 0.45);
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    const birdInst = new THREE.InstancedMesh(wingGeo, birdMat, Math.max(1, birdAnchors.length * birdsPerAnchor * 2));
    birdInst.name = 'soaring-birds';

    for (let a = 0; a < birdAnchors.length; a++) {
      const anc = birdAnchors[a];
      for (let b = 0; b < birdsPerAnchor; b++) {
        birds.push({
          cx: anc.x,
          cy: anc.y + rand() * 24,
          cz: anc.z,
          radius: 26 + rand() * 38,
          angle: rand() * Math.PI * 2,
          speed: 0.28 + rand() * 0.26,
          flapPhase: rand() * Math.PI * 2,
          flapSpeed: 3.4 + rand() * 2.2,
          dir: rand() > 0.5 ? 1 : -1,
        });
      }
    }
    root.add(birdInst);

    function updateBirds(dt, elapsed) {
      let idx = 0;
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        b.angle += b.speed * b.dir * dt;
        const x = b.cx + Math.cos(b.angle) * b.radius;
        const z = b.cz + Math.sin(b.angle) * b.radius;
        const y = b.cy + Math.sin(elapsed * 0.7 + i) * 3.5;
        const heading = b.angle + (b.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
        const flap = Math.sin(elapsed * b.flapSpeed + b.flapPhase) * 0.45;

        // Left wing
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, -heading, flap + 0.1);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        birdInst.setMatrixAt(idx++, dummy.matrix);

        // Right wing
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, -heading, -flap - 0.1);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        birdInst.setMatrixAt(idx++, dummy.matrix);
      }
      birdInst.instanceMatrix.needsUpdate = true;
    }

    // -----------------------------------------------------------------------
    // 4. Lightweight Weather Particle System (Clear | Mist | Rain | Snow)
    // -----------------------------------------------------------------------
    const particleCount = q === 'low' ? 450 : q === 'high' ? 1400 : 850;
    const weatherPositions = new Float32Array(particleCount * 3);
    const weatherSpeeds = new Float32Array(particleCount);
    const weatherSpreadX = 420;
    const weatherSpreadZ = 420;
    const weatherHeight = 220;

    for (let i = 0; i < particleCount; i++) {
      weatherPositions[i * 3] = (rand() - 0.5) * weatherSpreadX;
      weatherPositions[i * 3 + 1] = rand() * weatherHeight;
      weatherPositions[i * 3 + 2] = (rand() - 0.5) * weatherSpreadZ;
      weatherSpeeds[i] = 0.75 + rand() * 0.65;
    }

    const weatherGeo = new THREE.BufferGeometry();
    weatherGeo.setAttribute('position', new THREE.BufferAttribute(weatherPositions, 3));

    const weatherMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: 1.8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });

    const weatherPoints = new THREE.Points(weatherGeo, weatherMat);
    weatherPoints.name = 'weather-particles';
    weatherPoints.frustumCulled = false;
    root.add(weatherPoints);

    let currentWeather = 'clear';

    function setWeather(mode) {
      const m = String(mode || 'clear').toLowerCase();
      currentWeather = WEATHER_MODES.indexOf(m) !== -1 ? m : 'clear';

      if (currentWeather === 'clear') {
        weatherMat.opacity = 0.0;
        mistMat.opacity = 0.14;
        cloudMat.color.setHex(0xffffff);
        cloudMat.opacity = 0.76;
      } else if (currentWeather === 'mist') {
        weatherMat.opacity = 0.25;
        weatherMat.color.setHex(0xe2e8f0);
        weatherMat.size = 2.6;
        mistMat.opacity = 0.34;
        cloudMat.color.setHex(0xe2e8f0);
        cloudMat.opacity = 0.85;
      } else if (currentWeather === 'rain') {
        weatherMat.opacity = 0.72;
        weatherMat.color.setHex(0x93c5fd);
        weatherMat.size = 1.9;
        mistMat.opacity = 0.28;
        cloudMat.color.setHex(0x94a3b8);
        cloudMat.opacity = 0.88;
      } else if (currentWeather === 'snow') {
        weatherMat.opacity = 0.88;
        weatherMat.color.setHex(0xffffff);
        weatherMat.size = 3.0;
        mistMat.opacity = 0.24;
        cloudMat.color.setHex(0xf1f5f9);
        cloudMat.opacity = 0.86;
      }

      if (WORLD.state) {
        WORLD.state.weather = currentWeather;
      }
      WORLD.hooks.emit('weather:changed', currentWeather);
    }

    let elapsed = 0;
    let lastTintHour = -99;

    function update(dt, timeOfDay) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
      elapsed += safeDt;

      // Update clouds & birds every frame
      updateClouds(safeDt);
      updateBirds(safeDt, elapsed);

      // Gentle mist drift
      for (let i = 0; i < mistBands.length; i++) {
        const mb = mistBands[i];
        mb.mesh.position.x = mb.baseX + Math.sin(elapsed * 0.14 + mb.phase) * mb.drift;
      }

      // Tint clouds softly for sunrise / sunset / night
      const h = typeof timeOfDay === 'number' ? timeOfDay : (WORLD.state.timeOfDay || 10.5);
      if (currentWeather === 'clear' && Math.abs(h - lastTintHour) > 0.15) {
        lastTintHour = h;
        if (h < 5.5 || h > 19.5) {
          cloudMat.color.setHex(0x334155);
        } else if ((h >= 5.5 && h <= 7.2) || (h >= 17.2 && h <= 19.5)) {
          cloudMat.color.setHex(0xffd6b0);
        } else {
          cloudMat.color.setHex(0xffffff);
        }
      }

      // Update weather particles centered around active camera
      if (currentWeather !== 'clear') {
        const camX = WORLD.state.camera.x || 0;
        const camZ = WORLD.state.camera.z || 0;
        const camBaseY = getGroundY(camX, camZ);
        const fallSpeed = currentWeather === 'rain' ? 145 : currentWeather === 'snow' ? 22 : 9;
        const windX = currentWeather === 'rain' ? 18 : currentWeather === 'snow' ? 8 : 5;

        const attr = weatherGeo.attributes.position;
        const arr = attr.array;
        for (let i = 0; i < particleCount; i++) {
          const i3 = i * 3;
          arr[i3] += windX * weatherSpeeds[i] * safeDt;
          arr[i3 + 1] -= fallSpeed * weatherSpeeds[i] * safeDt;

          if (currentWeather === 'snow') {
            arr[i3 + 2] += Math.sin(elapsed * 1.3 + i) * 6 * safeDt;
          }

          if (arr[i3 + 1] < 0) {
            arr[i3 + 1] += weatherHeight;
            arr[i3] = (Math.random() - 0.5) * weatherSpreadX;
            arr[i3 + 2] = (Math.random() - 0.5) * weatherSpreadZ;
          }
          if (arr[i3] > weatherSpreadX * 0.5) arr[i3] -= weatherSpreadX;
        }
        attr.needsUpdate = true;
        weatherPoints.position.set(camX, camBaseY - 12, camZ);
      }
    }

    // Initialize default clear Himalayan weather
    setWeather(WORLD.state.weather || 'clear');

    WORLD.api.setModuleHealth(
      'world/atmosphere3d',
      'ok',
      cloudCount + ' clouds · ' + mistBands.length + ' mist bands · ' + birds.length + ' birds'
    );

    return {
      update: update,
      setWeather: setWeather,
      getWeather: function () { return currentWeather; },
      getWeatherModes: function () { return WEATHER_MODES.slice(); },
      root: root,
    };
  }

  WORLD.atmosphere3dFactory = createAtmosphere3D;
  /* __CBP_INSERT__ */
})(window);
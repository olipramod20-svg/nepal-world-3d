/**
 * Nepal World 3D — 128m x 128m Chunked 3D Terrain Streamer (js/world/terrain3d.js)
 * Phase 2 / 200+
 *
 * Streams vertex-colored Himalayan, Mid-Hill, and Terai terrain chunks around the camera
 * using WORLD.api.getElevationAt(x, z), with automatic LRU disposal so memory stays lean
 * on Lenovo i5 integrated GPUs and Android phones.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/terrain3d.js');
  }

  function createTerrain3D(engine) {
    if (!engine || !engine.ready) {
      return { update: function () {}, rebuildAll: function () {}, getActiveCount: function () { return 0; } };
    }

    const THREE = engine.THREE;
    const chunkSize = WORLD.constants.CHUNK_SIZE;
    const activeChunks = new Map(); // key "cx,cz" -> { mesh, lastUsed, cx, cz }
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });

    // Reusable colors for biome vertex coloring
    const cTerai = new THREE.Color(0x4c7c3b);
    const cFarm = new THREE.Color(0x6e8c3d);
    const cHillLow = new THREE.Color(0x3a6d38);
    const cHillMid = new THREE.Color(0x2f5a33);
    const cForestHigh = new THREE.Color(0x3f543f);
    const cRock = new THREE.Color(0x6c6e73);
    const cSnow = new THREE.Color(0xedf4ff);
    const cValleyFlat = new THREE.Color(0x5d7a47);
    const tmp = new THREE.Color();

    let lastCenterCx = NaN;
    let lastCenterCz = NaN;
    let lastSegments = 0;

    function chunkKey(cx, cz) {
      return cx + ',' + cz;
    }

    function pickBiomeColor(wx, wz, elevMeters, slope) {
      const northFactor = WORLD.api.clamp((-wz + WORLD.constants.HALF_HEIGHT) / WORLD.constants.WORLD_HEIGHT, 0, 1);

      if (elevMeters >= 4350) {
        tmp.copy(slope > 0.75 ? cRock : cSnow);
      } else if (elevMeters >= 3400) {
        const t = (elevMeters - 3400) / 950;
        tmp.copy(cRock).lerp(cSnow, t * (slope > 0.7 ? 0.35 : 0.85));
      } else if (elevMeters >= 2450) {
        const t = (elevMeters - 2450) / 950;
        tmp.copy(cForestHigh).lerp(cRock, Math.min(1, t + slope * 0.35));
      } else if (elevMeters >= 1450) {
        const t = (elevMeters - 1450) / 1000;
        tmp.copy(cHillMid).lerp(cForestHigh, t);
        if (slope > 0.65) tmp.lerp(cRock, 0.35);
      } else if (elevMeters >= 450) {
        const t = (elevMeters - 450) / 1000;
        tmp.copy(cHillLow).lerp(cHillMid, t);
        if (slope < 0.14) tmp.lerp(cValleyFlat, 0.45);
      } else {
        // Terai plains subtle patchwork farmland variation
        const patch = Math.sin(wx * 0.013) * Math.cos(wz * 0.011);
        tmp.copy(cTerai).lerp(cFarm, patch > 0.15 ? 0.55 : 0.12);
      }

      // Slight brightness variation for terraced contour feel
      const terrace = Math.sin(elevMeters * 0.065) * 0.032;
      tmp.offsetHSL(0, 0, terrace + (northFactor - 0.5) * 0.015);
      return tmp;
    }

    function buildChunkMesh(cx, cz, segments) {
      const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, segments, segments);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const baseX = cx * chunkSize + chunkSize * 0.5;
      const baseZ = cz * chunkSize + chunkSize * 0.5;

      // Subtle flattening right around tier-1/2 city centers so buildings sit cleanly
      const cities = WORLD.api.getCities();
      const nearCities = [];
      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        if (Math.abs(c.x - baseX) < c.radius + chunkSize && Math.abs(c.z - baseZ) < c.radius + chunkSize) {
          nearCities.push(c);
        }
      }

      for (let i = 0; i < pos.count; i++) {
        const wx = baseX + pos.getX(i);
        const wz = baseZ + pos.getZ(i);
        let elev = WORLD.api.getElevationAt(wx, wz);

        // Blend gently toward nearby city plateau height
        for (let k = 0; k < nearCities.length; k++) {
          const c = nearCities[k];
          const dx = wx - c.x;
          const dz = wz - c.z;
          const dist = Math.sqrt(dx * dx + dz * dz);
          const flatR = c.radius * 0.55;
          if (dist < flatR) {
            const blend = 1 - dist / flatR;
            elev = elev + (c.elevation - elev) * (blend * blend * 0.65);
          }
        }

        const y = engine.getScaleY(elev);
        pos.setY(i, y);

        // Approximate slope using neighbor finite differences
        const ex = WORLD.api.getElevationAt(wx + 8, wz);
        const ez = WORLD.api.getElevationAt(wx, wz + 8);
        const slope = Math.sqrt((ex - elev) * (ex - elev) + (ez - elev) * (ez - elev)) / 18;

        const col = pickBiomeColor(wx, wz, elev, slope);
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(baseX, 0, baseZ);
      mesh.receiveShadow = engine.getPreset().shadows;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      return mesh;
    }

    function disposeChunk(entry) {
      engine.groups.terrain.remove(entry.mesh);
      if (entry.mesh.geometry) entry.mesh.geometry.dispose();
    }

    function update(force) {
      const preset = engine.getPreset();
      const radius = preset.chunkRadius;
      const segments = preset.chunkSegments;
      const camX = WORLD.state.camera.x;
      const camZ = WORLD.state.camera.z;
      const center = WORLD.api.worldToChunk(camX, camZ);

      if (!force && center.cx === lastCenterCx && center.cz === lastCenterCz && segments === lastSegments) {
        return;
      }
      lastCenterCx = center.cx;
      lastCenterCz = center.cz;
      lastSegments = segments;

      const now = Date.now();
      const needed = new Set();

      // Stream needed chunks within radius (cap to world bounds)
      const minCx = Math.floor(-WORLD.constants.HALF_WIDTH / chunkSize);
      const maxCx = Math.floor(WORLD.constants.HALF_WIDTH / chunkSize) - 1;
      const minCz = Math.floor(-WORLD.constants.HALF_HEIGHT / chunkSize);
      const maxCz = Math.floor(WORLD.constants.HALF_HEIGHT / chunkSize) - 1;

      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const cx = center.cx + dx;
          const cz = center.cz + dz;
          if (cx < minCx || cx > maxCx || cz < minCz || cz > maxCz) continue;
          const key = chunkKey(cx, cz);
          needed.add(key);

          const existing = activeChunks.get(key);
          if (existing) {
            existing.lastUsed = now;
          } else {
            const mesh = buildChunkMesh(cx, cz, segments);
            engine.groups.terrain.add(mesh);
            activeChunks.set(key, { mesh: mesh, lastUsed: now, cx: cx, cz: cz });
          }
        }
      }

      // Evict chunks outside active window
      activeChunks.forEach(function (entry, key) {
        if (!needed.has(key)) {
          disposeChunk(entry);
          activeChunks.delete(key);
        }
      });

      WORLD.state.stats.activeChunks = activeChunks.size;
      WORLD.hooks.emit('terrain:chunksUpdated', { count: activeChunks.size, center: center });
    }

    function rebuildAll() {
      activeChunks.forEach(function (entry) { disposeChunk(entry); });
      activeChunks.clear();
      lastCenterCx = NaN;
      lastCenterCz = NaN;
      update(true);
    }

    WORLD.hooks.on('engine3d:qualityChanged', rebuildAll, 'world/terrain3d');

    const sys = {
      update: update,
      rebuildAll: rebuildAll,
      getActiveCount: function () { return activeChunks.size; },
    };

    WORLD.api.registerSystem('world/terrain3d', sys);
    WORLD.api.setModuleHealth('world/terrain3d', 'ok', '128m chunked terrain streamer ready');
    return sys;
  }

  WORLD.terrain3dFactory = createTerrain3D;
  /* __CBP_INSERT__ */
})(window);
/**
 * Nepal World 3D — 128m x 128m Chunked 3D Terrain Streamer (js/world/terrain3d.js)
 * Phase 2 / 200+ (Grounded Elevation Hotfix)
 *
 * Streams vertex-colored Himalayan, Mid-Hill, and Terai terrain chunks around the camera
 * using exact WORLD.api.getElevationAt(x, z) -> engine.getScaleY(elev) so roads,
 * buildings, bridges, farms, villages, teahouses, and avatars sit flush on the ground.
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
    const activeChunks = new Map();
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });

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
        const patch = Math.sin(wx * 0.013) * Math.cos(wz * 0.011);
        tmp.copy(cTerai).lerp(cFarm, patch > 0.15 ? 0.55 : 0.12);
      }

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

      for (let i = 0; i < pos.count; i++) {
        const wx = baseX + pos.getX(i);
        const wz = baseZ + pos.getZ(i);
        const elev = WORLD.api.getElevationAt(wx, wz);

        // Exact match with engine.getScaleY so roads, buildings, farms & avatars sit flush
        const y = engine.getScaleY(elev);
        pos.setY(i, y);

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
      mesh.receiveShadow = true;
      mesh.name = 'terrain_chunk_' + cx + '_' + cz;
      return mesh;
    }

    function disposeChunk(entry) {
      engine.scene.remove(entry.mesh);
      entry.mesh.geometry.dispose();
    }

    function rebuildAll() {
      activeChunks.forEach(disposeChunk);
      activeChunks.clear();
      lastCenterCx = NaN;
      lastCenterCz = NaN;
      update(true);
    }

    function update(force) {
      const preset = engine.getPreset();
      const radius = preset.chunkRadius;
      const segments = preset.terrainSegments;

      const camX = WORLD.state.camera.x;
      const camZ = WORLD.state.camera.z;
      const centerCx = Math.floor(camX / chunkSize);
      const centerCz = Math.floor(camZ / chunkSize);

      if (!force && centerCx === lastCenterCx && centerCz === lastCenterCz && segments === lastSegments) {
        return;
      }

      if (segments !== lastSegments) {
        activeChunks.forEach(disposeChunk);
        activeChunks.clear();
      }

      lastCenterCx = centerCx;
      lastCenterCz = centerCz;
      lastSegments = segments;

      const now = performance.now();
      const minCx = Math.max(-WORLD.constants.HALF_WIDTH / chunkSize, centerCx - radius);
      const maxCx = Math.min(WORLD.constants.HALF_WIDTH / chunkSize - 1, centerCx + radius);
      const minCz = Math.max(-WORLD.constants.HALF_HEIGHT / chunkSize, centerCz - radius);
      const maxCz = Math.min(WORLD.constants.HALF_HEIGHT / chunkSize - 1, centerCz + radius);

      for (let cz = minCz; cz <= maxCz; cz++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = chunkKey(cx, cz);
          const existing = activeChunks.get(key);
          if (existing) {
            existing.lastUsed = now;
          } else {
            const mesh = buildChunkMesh(cx, cz, segments);
            engine.scene.add(mesh);
            activeChunks.set(key, { mesh: mesh, lastUsed: now, cx: cx, cz: cz });
          }
        }
      }

      activeChunks.forEach(function (entry, key) {
        if (entry.cx < minCx - 1 || entry.cx > maxCx + 1 || entry.cz < minCz - 1 || entry.cz > maxCz + 1) {
          disposeChunk(entry);
          activeChunks.delete(key);
        }
      });

      WORLD.api.setModuleHealth('world/terrain3d', 'ok', activeChunks.size + ' active chunks');
    }

    WORLD.hooks.on('engine3d:qualityChanged', function () {
      rebuildAll();
    });

    const api = {
      update: update,
      rebuildAll: rebuildAll,
      getActiveCount: function () { return activeChunks.size; },
    };

    WORLD.api.registerSystem('world/terrain3d', api);
    WORLD.api.setModuleHealth('world/terrain3d', 'ok', 'Chunk streamer ready (exact ground Y)');
    return api;
  }

  WORLD.terrain3dFactory = createTerrain3D;
  /* __CBP_INSERT__ */
})(window);
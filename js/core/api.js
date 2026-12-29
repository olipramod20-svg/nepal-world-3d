/**
 * Nepal World 3D — Locked Core API & Plugin Hook Contract (js/core/api.js)
 * Phase 1 / 200+
 *
 * RULE: All future modules (Phases 2–200+) communicate through WORLD.api and WORLD.hooks.
 * Never directly mutate another module's private internals.
 */
(function (global) {
  'use strict';

  const WORLD_WIDTH = 16384;   // West (-8192) to East (+8192)
  const WORLD_HEIGHT = 8192;   // North (-4096, Himalaya) to South (+4096, Terai)
  const CHUNK_SIZE = 128;      // 128m x 128m streaming grid cells

  const hookListeners = new Map();
  const registeredSystems = new Map();
  const registeredCities = new Map();
  const registeredLandmarks = new Map();
  const registeredJungles = new Map();
  const registeredRivers = [];
  const registeredRoads = [];
  const moduleHealth = new Map();

  const state = {
    phase: 1,
    version: '0.1.0-alpha',
    paused: false,
    timeOfDay: 10.5, // 0..24h
    weather: 'clear',
    camera: {
      x: 1120,   // Starts centered on Kathmandu Valley
      z: 380,
      zoom: 0.34,
      targetZoom: 0.34,
      yaw: 0,
      pitch: 0.72,
    },
    player: {
      x: 1120,
      y: 1380,
      z: 380,
      heading: 0,
      speed: 0,
    },
    stats: {
      fps: 0,
      frameMs: 0,
      activeChunks: 0,
      loadedCities: 0,
      drawCalls: 0,
      lastError: null,
    },
    settings: {
      quality: 'medium', // low | medium | high
      lodFarDist: 900,
      lodMidDist: 320,
      showLabels: true,
      showRoads: true,
      showPowerGrid: true,
      showWaterGrid: true,
      showLandmarks: true,
    },
  };

  function isFiniteNumber(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function clamp(v, min, max) {
    if (!isFiniteNumber(v)) return min;
    return v < min ? min : v > max ? max : v;
  }

  function safeNumber(v, fallback) {
    return isFiniteNumber(v) ? v : fallback;
  }

  function on(eventName, handler, owner) {
    if (typeof eventName !== 'string' || typeof handler !== 'function') {
      return function noop() {};
    }
    if (!hookListeners.has(eventName)) {
      hookListeners.set(eventName, []);
    }
    const entry = { handler, owner: owner || 'anonymous' };
    hookListeners.get(eventName).push(entry);

    return function off() {
      const list = hookListeners.get(eventName);
      if (!list) return;
      const idx = list.indexOf(entry);
      if (idx !== -1) list.splice(idx, 1);
    };
  }

  function emit(eventName, payload) {
    const list = hookListeners.get(eventName);
    if (!list || list.length === 0) return 0;
    let invoked = 0;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i];
      try {
        entry.handler(payload);
        invoked++;
      } catch (err) {
        reportModuleError(entry.owner, err, 'hook:' + eventName);
      }
    }
    return invoked;
  }

  function setModuleHealth(name, status, note) {
    moduleHealth.set(name, {
      name,
      status: status || 'ok', // ok | warn | error
      note: note || '',
      updatedAt: Date.now(),
    });
    emit('health:updated', getModuleHealthList());
  }

  function getModuleHealthList() {
    return Array.from(moduleHealth.values());
  }

  function reportModuleError(moduleName, err, context) {
    const msg = err && err.message ? err.message : String(err);
    const stack = err && err.stack ? String(err.stack) : '';
    const record = {
      module: moduleName || 'unknown',
      context: context || 'runtime',
      message: msg,
      stack,
      time: new Date().toISOString(),
    };
    state.stats.lastError = record;
    setModuleHealth(record.module, 'error', record.message);
    if (global.WORLD && global.WORLD.debug && typeof global.WORLD.debug.showError === 'function') {
      global.WORLD.debug.showError(record);
    }
    return record;
  }

  function safeExecute(moduleName, fn, fallbackValue) {
    try {
      return fn();
    } catch (err) {
      reportModuleError(moduleName, err, 'safeExecute');
      return fallbackValue;
    }
  }

  function registerSystem(name, systemObj) {
    if (!name || !systemObj) return false;
    registeredSystems.set(name, systemObj);
    setModuleHealth(name, 'ok', 'Registered');
    emit('system:registered', { name, system: systemObj });
    return true;
  }

  function getSystem(name) {
    return registeredSystems.get(name) || null;
  }

  function registerCity(city) {
    if (!city || !city.id) return false;
    const normalized = Object.assign(
      {
        tier: 3,
        region: 'Unknown',
        belt: 'mid-hills',
        elevation: 1000,
        radius: 140,
        population: 10000,
        hasOldRoads: true,
        hasNewRoads: true,
        villages: [],
        landmarks: [],
        powerSource: 'National Grid',
        waterSource: 'Hill Intake Tank',
      },
      city
    );
    normalized.x = safeNumber(normalized.x, 0);
    normalized.z = safeNumber(normalized.z, 0);
    registeredCities.set(normalized.id, normalized);

    if (Array.isArray(normalized.landmarks)) {
      for (let i = 0; i < normalized.landmarks.length; i++) {
        const lm = normalized.landmarks[i];
        registerLandmark(
          Object.assign({}, lm, {
            id: lm.id || normalized.id + ':' + i,
            cityId: normalized.id,
            cityName: normalized.name,
            worldX: normalized.x + safeNumber(lm.dx, 0),
            worldZ: normalized.z + safeNumber(lm.dz, 0),
            worldY: normalized.elevation + safeNumber(lm.dy, 0),
          })
        );
      }
    }
    return true;
  }

  function registerLandmark(landmark) {
    if (!landmark || !landmark.id) return false;
    registeredLandmarks.set(landmark.id, landmark);
    return true;
  }

  function registerJungle(jungle) {
    if (!jungle || !jungle.id) return false;
    registeredJungles.set(jungle.id, jungle);
    return true;
  }

  function registerRiver(river) {
    if (!river || !Array.isArray(river.points)) return false;
    registeredRivers.push(river);
    return true;
  }

  function registerRoad(road) {
    if (!road || !road.from || !road.to) return false;
    registeredRoads.push(road);
    return true;
  }

  // Deterministic pseudo-noise height estimation (overridden/enhanced in Phase 3 terrain engine)
  function hash2D(ix, iz) {
    const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function smoothNoise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);

    const a = hash2D(ix, iz);
    const b = hash2D(ix + 1, iz);
    const c = hash2D(ix, iz + 1);
    const d = hash2D(ix + 1, iz + 1);

    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  }

  function fbm(x, z, octaves) {
    let value = 0;
    let amp = 0.5;
    let freq = 1;
    const count = octaves || 4;
    for (let i = 0; i < count; i++) {
      value += amp * smoothNoise(x * freq, z * freq);
      freq *= 2.02;
      amp *= 0.5;
    }
    return value;
  }

  /**
   * Returns ecological belt name based on north-to-south Z coordinate.
   * North (-4096) = High Himalaya | Middle (0) = Mid-Hills | South (+4096) = Terai & Jungles
   */
  function getBeltAt(z) {
    const nz = clamp(z, -WORLD_HEIGHT * 0.5, WORLD_HEIGHT * 0.5) / (WORLD_HEIGHT * 0.5);
    if (nz < -0.34) return 'himalaya';
    if (nz < 0.34) return 'mid-hills';
    return 'terai';
  }

  /**
   * Deterministic Nepal north-to-south elevation model in meters (approx. 60m to 8848m scale).
   */
  function getElevationAt(x, z) {
    const cx = clamp(x, -WORLD_WIDTH * 0.5, WORLD_WIDTH * 0.5);
    const cz = clamp(z, -WORLD_HEIGHT * 0.5, WORLD_HEIGHT * 0.5);
    const northFactor = clamp((-cz + WORLD_HEIGHT * 0.5) / WORLD_HEIGHT, 0, 1);

    // Terai flat plains base -> mid-hills ridges -> Himalayan peaks
    let base = 70;
    if (northFactor > 0.25 && northFactor <= 0.68) {
      const t = (northFactor - 0.25) / 0.43;
      base = 120 + t * t * 1850;
    } else if (northFactor > 0.68) {
      const t = (northFactor - 0.68) / 0.32;
      base = 1970 + Math.pow(t, 1.35) * 5800;
    }

    const ridge = fbm(cx * 0.00055 + 11.4, cz * 0.00062 - 4.2, 4);
    const detail = fbm(cx * 0.0021 - 3.7, cz * 0.0023 + 8.1, 3);
    const reliefAmp = 45 + northFactor * 1450;

    return Math.round(clamp(base + (ridge - 0.45) * reliefAmp + (detail - 0.5) * (reliefAmp * 0.28), 60, 8848));
  }

  function worldToChunk(x, z) {
    return {
      cx: Math.floor(safeNumber(x, 0) / CHUNK_SIZE),
      cz: Math.floor(safeNumber(z, 0) / CHUNK_SIZE),
    };
  }

  function findNearestCity(x, z) {
    let best = null;
    let bestDistSq = Infinity;
    registeredCities.forEach(function (city) {
      const dx = city.x - x;
      const dz = city.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        best = city;
      }
    });
    return best ? { city: best, distance: Math.sqrt(bestDistSq) } : null;
  }

  function findNearbyLandmarks(x, z, maxDist) {
    const limit = safeNumber(maxDist, 600);
    const limitSq = limit * limit;
    const found = [];
    registeredLandmarks.forEach(function (lm) {
      const dx = lm.worldX - x;
      const dz = lm.worldZ - z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= limitSq) {
        found.push({ landmark: lm, distance: Math.sqrt(d2) });
      }
    });
    found.sort(function (a, b) { return a.distance - b.distance; });
    return found;
  }

  function guardCameraAndPlayer() {
    const cam = state.camera;
    const ply = state.player;
    const halfW = WORLD_WIDTH * 0.5;
    const halfH = WORLD_HEIGHT * 0.5;

    cam.x = clamp(safeNumber(cam.x, 1120), -halfW, halfW);
    cam.z = clamp(safeNumber(cam.z, 380), -halfH, halfH);
    cam.zoom = clamp(safeNumber(cam.zoom, 0.34), 0.08, 2.8);
    cam.targetZoom = clamp(safeNumber(cam.targetZoom, cam.zoom), 0.08, 2.8);
    cam.yaw = safeNumber(cam.yaw, 0);
    cam.pitch = clamp(safeNumber(cam.pitch, 0.72), 0.25, 1.45);

    ply.x = clamp(safeNumber(ply.x, cam.x), -halfW, halfW);
    ply.z = clamp(safeNumber(ply.z, cam.z), -halfH, halfH);
    ply.y = safeNumber(ply.y, getElevationAt(ply.x, ply.z));
    ply.heading = safeNumber(ply.heading, 0);
    ply.speed = clamp(safeNumber(ply.speed, 0), 0, 220);
  }

  function jumpToWorld(x, z, zoom) {
    state.camera.x = clamp(safeNumber(x, 0), -WORLD_WIDTH * 0.5, WORLD_WIDTH * 0.5);
    state.camera.z = clamp(safeNumber(z, 0), -WORLD_HEIGHT * 0.5, WORLD_HEIGHT * 0.5);
    state.player.x = state.camera.x;
    state.player.z = state.camera.z;
    state.player.y = getElevationAt(state.player.x, state.player.z);
    if (isFiniteNumber(zoom)) {
      state.camera.targetZoom = clamp(zoom, 0.08, 2.8);
    }
    emit('camera:jumped', { x: state.camera.x, z: state.camera.z, zoom: state.camera.targetZoom });
  }

  function jumpToCity(cityId, zoom) {
    const city = registeredCities.get(cityId);
    if (!city) return false;
    jumpToWorld(city.x, city.z, isFiniteNumber(zoom) ? zoom : city.tier === 1 ? 0.62 : 0.72);
    emit('city:focused', city);
    return true;
  }

  function getStatsSnapshot() {
    return {
      cities: registeredCities.size,
      landmarks: registeredLandmarks.size,
      jungles: registeredJungles.size,
      rivers: registeredRivers.length,
      roads: registeredRoads.length,
      systems: registeredSystems.size,
      fps: state.stats.fps,
      activeChunks: state.stats.activeChunks,
    };
  }

  const WORLD = {
    constants: Object.freeze({
      WORLD_WIDTH,
      WORLD_HEIGHT,
      CHUNK_SIZE,
      HALF_WIDTH: WORLD_WIDTH * 0.5,
      HALF_HEIGHT: WORLD_HEIGHT * 0.5,
    }),
    state,
    hooks: {
      on,
      emit,
    },
    api: {
      clamp,
      safeNumber,
      isFiniteNumber,
      safeExecute,
      registerSystem,
      getSystem,
      registerCity,
      registerLandmark,
      registerJungle,
      registerRiver,
      registerRoad,
      getCities: function () { return Array.from(registeredCities.values()); },
      getCityById: function (id) { return registeredCities.get(id) || null; },
      getLandmarks: function () { return Array.from(registeredLandmarks.values()); },
      getJungles: function () { return Array.from(registeredJungles.values()); },
      getRivers: function () { return registeredRivers.slice(); },
      getRoads: function () { return registeredRoads.slice(); },
      getBeltAt,
      getElevationAt,
      worldToChunk,
      findNearestCity,
      findNearbyLandmarks,
      guardCameraAndPlayer,
      jumpToWorld,
      jumpToCity,
      setModuleHealth,
      getModuleHealthList,
      reportModuleError,
      getStatsSnapshot,
    },
  };

  setModuleHealth('core/api', 'ok', 'Locked WORLD.api & WORLD.hooks ready');
  global.WORLD = WORLD;
  /* __CBP_INSERT__ */
})(window);
/**
 * Nepal World 3D — Persistent Save Engine, Multi-Slot Backups & Settings Store
 * (js/core/saveAndSettings3d.js)
 * Phase 5 Part D / 200+
 *
 * Provides rock-solid, zero-cost ($0) browser persistence across sessions:
 *   - Versioned schema (v2) with safe migration & strict sanitization
 *   - Debounced auto-save + pagehide/visibilitychange emergency flush
 *   - 3 manual save backup slots (slot_1, slot_2, slot_3) + primary autosave
 *   - Full snapshot of player/camera pose, environment (time/weather), quality,
 *     layer toggles, audio mixer, HUD preferences, visited stopovers (Phase 5B),
 *     trek progress & Stamp Passport (Phase 5C), and exploration stats
 *   - Portable JSON export/import with integrity checksum (share between PC & Android!)
 *   - Lightweight settings subscription bus for instant HUD sync
 *
 * Performance & Reliability:
 *   - Never throws if localStorage is blocked, full, or corrupted (in-memory fallback)
 *   - Zero external dependencies
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'core/saveAndSettings3d';

  const STORAGE_KEY_PRIMARY = 'nepalWorld3d_save_v2';
  const STORAGE_KEY_LEGACY = 'nepalWorld3d_save_v1';
  const STORAGE_KEY_SLOT_PREFIX = 'nepalWorld3d_slot_';
  const SCHEMA_VERSION = 2;
  const SLOT_IDS = ['slot_1', 'slot_2', 'slot_3'];
  const AUTO_SAVE_DEBOUNCE_MS = 1800;
  const AUTO_SAVE_PERIODIC_SEC = 30;
  const MAX_STRING_LIST = 600;
  const MAX_IMPORT_BYTES = 262144; // 256 KiB safety cap

  const VALID_QUALITIES = ['low', 'medium', 'high'];
  const VALID_WEATHERS = ['clear', 'cloudy', 'rain', 'mist', 'fog', 'snow', 'storm'];
  const VALID_MODES = ['orbit', 'player'];
  const VALID_VIEWS = ['third-person', 'first-person'];

  const DEFAULT_LAYERS = {
    farms: true,
    tunnels: true,
    villages: true,
    wildlife: true,
    interiors: true,
    treks: true,
    roads: true,
    traffic: true,
  };

  const DEFAULT_SETTINGS = {
    quality: 'medium',
    muted: false,
    masterVolume: 0.72,
    ambientVolume: 0.85,
    sfxVolume: 0.9,
    showTelemetry: true,
    showMinimap: true,
    showCompass: true,
    autoTimeCycle: false,
    touchControls: 'auto', // 'auto' | 'on' | 'off'
    cameraFov: 60,
    mouseSensitivity: 1.0,
    invertY: false,
    autoSave: true,
    layers: Object.assign({}, DEFAULT_LAYERS),
  };

  const SETTINGS_PRESETS = {
    battery: {
      label: 'Android Battery Saver',
      quality: 'low',
      showTelemetry: false,
      cameraFov: 58,
      layers: { farms: true, tunnels: true, villages: true, wildlife: false, interiors: true, treks: true, roads: true, traffic: false },
    },
    balanced: {
      label: 'Balanced (i5 / Phone)',
      quality: 'medium',
      showTelemetry: true,
      cameraFov: 60,
      layers: { farms: true, tunnels: true, villages: true, wildlife: true, interiors: true, treks: true, roads: true, traffic: true },
    },
    ultra: {
      label: 'Ultra Nepal Detail',
      quality: 'high',
      showTelemetry: true,
      cameraFov: 65,
      layers: { farms: true, tunnels: true, villages: true, wildlife: true, interiors: true, treks: true, roads: true, traffic: true },
    },
    cinema: {
      label: 'Cinema Photo Mode',
      quality: 'high',
      showTelemetry: false,
      showMinimap: false,
      showCompass: false,
      cameraFov: 52,
      layers: { farms: true, tunnels: true, villages: true, wildlife: true, interiors: true, treks: false, roads: true, traffic: true },
    },
  };

  function formatPlaytime(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    if (hrs > 0) return hrs + 'h ' + mins + 'm';
    if (mins > 0) return mins + 'm ' + secs + 's';
    return secs + 's';
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function isPlainObject(val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val);
  }

  function deepClone(val) {
    try {
      return JSON.parse(JSON.stringify(val));
    } catch (e) {
      return null;
    }
  }

  function safeNum(v, fallback, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    if (Number.isFinite(lo) && n < lo) return lo;
    if (Number.isFinite(hi) && n > hi) return hi;
    return n;
  }

  function safeEnum(v, allowed, fallback) {
    const s = String(v || '').toLowerCase();
    for (let i = 0; i < allowed.length; i++) {
      if (allowed[i] === s) return s;
    }
    return fallback;
  }

  function sanitizeStringArray(arr, maxLen) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    const limit = maxLen || MAX_STRING_LIST;
    for (let i = 0; i < arr.length && out.length < limit; i++) {
      const item = arr[i];
      if (typeof item === 'string' && item.length > 0 && item.length <= 120 && !seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function sanitizeLayers(raw) {
    const out = Object.assign({}, DEFAULT_LAYERS);
    if (isPlainObject(raw)) {
      for (const k in out) {
        if (Object.prototype.hasOwnProperty.call(raw, k)) {
          out[k] = !!raw[k];
        }
      }
    }
    return out;
  }

  function sanitizeSettings(raw) {
    const src = isPlainObject(raw) ? raw : {};
    return {
      quality: safeEnum(src.quality, VALID_QUALITIES, DEFAULT_SETTINGS.quality),
      muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_SETTINGS.muted,
      masterVolume: Number(safeNum(src.masterVolume, DEFAULT_SETTINGS.masterVolume, 0, 1).toFixed(3)),
      ambientVolume: Number(safeNum(src.ambientVolume, DEFAULT_SETTINGS.ambientVolume, 0, 1).toFixed(3)),
      sfxVolume: Number(safeNum(src.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0, 1).toFixed(3)),
      showTelemetry: typeof src.showTelemetry === 'boolean' ? src.showTelemetry : DEFAULT_SETTINGS.showTelemetry,
      showMinimap: typeof src.showMinimap === 'boolean' ? src.showMinimap : DEFAULT_SETTINGS.showMinimap,
      showCompass: typeof src.showCompass === 'boolean' ? src.showCompass : DEFAULT_SETTINGS.showCompass,
      autoTimeCycle: typeof src.autoTimeCycle === 'boolean' ? src.autoTimeCycle : DEFAULT_SETTINGS.autoTimeCycle,
      touchControls: safeEnum(src.touchControls, ['auto', 'on', 'off'], DEFAULT_SETTINGS.touchControls),
      cameraFov: Math.round(safeNum(src.cameraFov, DEFAULT_SETTINGS.cameraFov, 45, 95)),
      mouseSensitivity: Number(safeNum(src.mouseSensitivity, DEFAULT_SETTINGS.mouseSensitivity, 0.25, 3.0).toFixed(2)),
      invertY: !!src.invertY,
      autoSave: typeof src.autoSave === 'boolean' ? src.autoSave : DEFAULT_SETTINGS.autoSave,
      layers: sanitizeLayers(src.layers),
    };
  }

  function computeChecksum(str) {
    // Fast FNV-1a 32-bit digest for export/import corruption detection
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function createEmptySave() {
    return {
      schemaVersion: SCHEMA_VERSION,
      savedAt: Date.now(),
      app: 'nepal-world-3d',
      label: 'Autosave',
      pose: {
        x: 1120,
        y: 1380,
        z: 380,
        heading: 0,
        mode: 'orbit',
        view: 'third-person',
        zoom: 0.34,
        yaw: 0,
        pitch: 0.72,
      },
      environment: {
        timeOfDay: 10.5,
        weather: 'clear',
      },
      settings: sanitizeSettings(DEFAULT_SETTINGS),
      progress: {
        visitedInteriors: [],
        discoveredCities: [],
        discoveredVillages: [],
        trekState: null,
        playtimeSeconds: 0,
        distanceWalked: 0,
        saveCount: 0,
      },
    };
  }

  function migrateV1ToV2(oldData) {
    const base = createEmptySave();
    if (!isPlainObject(oldData)) return base;
    base.savedAt = safeNum(oldData.savedAt, Date.now(), 0);
    if (isPlainObject(oldData.player || oldData.position)) {
      const p = oldData.player || oldData.position;
      base.pose.x = safeNum(p.x, base.pose.x, -8200, 8200);
      base.pose.z = safeNum(p.z, base.pose.z, -4200, 4200);
      base.pose.heading = safeNum(p.heading, 0, -Math.PI * 4, Math.PI * 4);
    }
    if (Number.isFinite(oldData.timeOfDay)) {
      base.environment.timeOfDay = safeNum(oldData.timeOfDay, 10.5, 0, 24);
    }
    if (typeof oldData.weather === 'string') {
      base.environment.weather = safeEnum(oldData.weather, VALID_WEATHERS, 'clear');
    }
    if (typeof oldData.quality === 'string') {
      base.settings.quality = safeEnum(oldData.quality, VALID_QUALITIES, 'medium');
    }
    if (typeof oldData.muted === 'boolean') {
      base.settings.muted = oldData.muted;
    }
    if (Number.isFinite(oldData.volume)) {
      base.settings.masterVolume = clamp(oldData.volume, 0, 1);
    }
    if (Array.isArray(oldData.visitedInteriors)) {
      base.progress.visitedInteriors = sanitizeStringArray(oldData.visitedInteriors);
    }
    if (isPlainObject(oldData.trekState)) {
      base.progress.trekState = deepClone(oldData.trekState);
    }
    return base;
  }

  function sanitizeSavePayload(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.schemaVersion === 1 || raw.schemaVersion === undefined) {
      if (raw.pose || raw.settings || raw.progress) {
        // Treat modern-shaped payload with missing version as v2
      } else {
        return migrateV1ToV2(raw);
      }
    }

    const base = createEmptySave();
    base.schemaVersion = SCHEMA_VERSION;
    base.savedAt = safeNum(raw.savedAt, Date.now(), 0);
    base.label = typeof raw.label === 'string' ? raw.label.slice(0, 64) : 'Autosave';

    if (isPlainObject(raw.pose)) {
      const p = raw.pose;
      base.pose = {
        x: Number(safeNum(p.x, base.pose.x, -8200, 8200).toFixed(2)),
        y: Number(safeNum(p.y, base.pose.y, -200, 9500).toFixed(2)),
        z: Number(safeNum(p.z, base.pose.z, -4200, 4200).toFixed(2)),
        heading: Number(safeNum(p.heading, 0, -Math.PI * 8, Math.PI * 8).toFixed(4)),
        mode: safeEnum(p.mode, VALID_MODES, 'orbit'),
        view: safeEnum(p.view, VALID_VIEWS, 'third-person'),
        zoom: Number(safeNum(p.zoom, 0.34, 0.02, 18).toFixed(4)),
        yaw: Number(safeNum(p.yaw, 0, -Math.PI * 8, Math.PI * 8).toFixed(4)),
        pitch: Number(safeNum(p.pitch, 0.72, 0.05, 1.52).toFixed(4)),
      };
    }

    if (isPlainObject(raw.environment)) {
      const e = raw.environment;
      base.environment = {
        timeOfDay: Number((((safeNum(e.timeOfDay, 10.5, 0, 240) % 24) + 24) % 24).toFixed(2)),
        weather: safeEnum(e.weather, VALID_WEATHERS, 'clear'),
      };
    }

    base.settings = sanitizeSettings(raw.settings);

    if (isPlainObject(raw.progress)) {
      const pr = raw.progress;
      base.progress = {
        visitedInteriors: sanitizeStringArray(pr.visitedInteriors),
        discoveredCities: sanitizeStringArray(pr.discoveredCities),
        discoveredVillages: sanitizeStringArray(pr.discoveredVillages),
        trekState: isPlainObject(pr.trekState) ? deepClone(pr.trekState) : null,
        playtimeSeconds: Math.round(safeNum(pr.playtimeSeconds, 0, 0, 1e9)),
        distanceWalked: Number(safeNum(pr.distanceWalked, 0, 0, 1e9).toFixed(1)),
        saveCount: Math.round(safeNum(pr.saveCount, 0, 0, 1e7)),
      };
    }

    return base;
  }

  function createStorageAdapter(customStorage) {
    const memoryFallback = new Map();
    let storage = customStorage || null;
    if (!storage) {
      try {
        if (typeof global.localStorage !== 'undefined') {
          const probeKey = '__nw3d_probe__';
          global.localStorage.setItem(probeKey, '1');
          global.localStorage.removeItem(probeKey);
          storage = global.localStorage;
        }
      } catch (e) {
        storage = null;
      }
    }

    return {
      isPersistent: function () { return !!storage; },
      getItem: function (key) {
        if (storage) {
          try { return storage.getItem(key); } catch (e) {}
        }
        return memoryFallback.has(key) ? memoryFallback.get(key) : null;
      },
      setItem: function (key, val) {
        const str = String(val);
        if (storage) {
          try {
            storage.setItem(key, str);
            return true;
          } catch (e) {
            memoryFallback.set(key, str);
            return false;
          }
        }
        memoryFallback.set(key, str);
        return true;
      },
      removeItem: function (key) {
        if (storage) {
          try { storage.removeItem(key); } catch (e) {}
        }
        memoryFallback.delete(key);
      },
    };
  }

  function emitHook(name, payload) {
    if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
      try {
        WORLD.hooks.emit(name, payload);
      } catch (err) {
        // Keep persistence resilient against listener errors
      }
    }
  }

  function onHook(name, handler) {
    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on(name, handler);
      return function unsub() {
        if (typeof WORLD.hooks.off === 'function') {
          WORLD.hooks.off(name, handler);
        }
      };
    }
    return function noop() {};
  }

  function getSystem(name) {
    if (WORLD.api && typeof WORLD.api.getSystem === 'function') {
      return WORLD.api.getSystem(name);
    }
    return null;
  }

  function createSaveAndSettings3D(options) {
    const opts = options || {};
    const store = createStorageAdapter(opts.storage);
    const listeners = new Map(); // key or '*' -> Set<Function>

    let currentSave = createEmptySave();
    let settings = sanitizeSettings(DEFAULT_SETTINGS);
    let hasLoadedExisting = false;
    let dirty = false;
    let debounceTimer = null;
    let periodicAccum = 0;
    let lastPlayerPos = null;
    let lastSaveStatus = { ok: true, at: 0, reason: 'init', persistent: store.isPersistent() };

    function notifySettingListeners(key, value) {
      const exact = listeners.get(key);
      if (exact) {
        exact.forEach(function (fn) {
          try { fn(value, key, getSettings()); } catch (e) {}
        });
      }
      const wild = listeners.get('*');
      if (wild) {
        wild.forEach(function (fn) {
          try { fn(value, key, getSettings()); } catch (e) {}
        });
      }
    }

    function readKeyAsSave(key) {
      const rawStr = store.getItem(key);
      if (!rawStr || typeof rawStr !== 'string') return null;
      try {
        const parsed = JSON.parse(rawStr);
        if (isPlainObject(parsed) && isPlainObject(parsed.payload)) {
          return sanitizeSavePayload(parsed.payload);
        }
        return sanitizeSavePayload(parsed);
      } catch (e) {
        return null;
      }
    }

    function writeSaveToKey(key, data) {
      const clean = sanitizeSavePayload(data) || createEmptySave();
      clean.savedAt = Date.now();
      clean.progress.saveCount = (clean.progress.saveCount || 0) + 1;
      const payloadStr = JSON.stringify(clean);
      const envelope = JSON.stringify({
        schemaVersion: SCHEMA_VERSION,
        checksum: computeChecksum(payloadStr),
        payload: clean,
      });
      const ok = store.setItem(key, envelope);
      lastSaveStatus = {
        ok: ok,
        at: clean.savedAt,
        key: key,
        bytes: envelope.length,
        persistent: store.isPersistent(),
      };
      return { ok: ok, save: clean, bytes: envelope.length };
    }

    function captureSnapshot(label) {
      const snap = sanitizeSavePayload(currentSave) || createEmptySave();
      snap.savedAt = Date.now();
      snap.label = label || snap.label || 'Autosave';

      const playerSys = getSystem('player/playerController3d');
      if (playerSys && typeof playerSys.getPlayerState === 'function') {
        const ps = playerSys.getPlayerState();
        if (ps && isPlainObject(ps)) {
          snap.pose.x = Number(safeNum(ps.x, snap.pose.x, -8200, 8200).toFixed(2));
          snap.pose.y = Number(safeNum(ps.y, snap.pose.y, -200, 9500).toFixed(2));
          snap.pose.z = Number(safeNum(ps.z, snap.pose.z, -4200, 4200).toFixed(2));
          snap.pose.heading = Number(safeNum(ps.heading, snap.pose.heading, -Math.PI * 8, Math.PI * 8).toFixed(4));
          snap.pose.mode = safeEnum(ps.mode, VALID_MODES, snap.pose.mode);
          snap.pose.view = safeEnum(ps.view || ps.cameraView, VALID_VIEWS, snap.pose.view);
        }
      } else if (WORLD.state) {
        if (WORLD.state.player) {
          snap.pose.x = Number(safeNum(WORLD.state.player.x, snap.pose.x, -8200, 8200).toFixed(2));
          snap.pose.y = Number(safeNum(WORLD.state.player.y, snap.pose.y, -200, 9500).toFixed(2));
          snap.pose.z = Number(safeNum(WORLD.state.player.z, snap.pose.z, -4200, 4200).toFixed(2));
          snap.pose.heading = Number(safeNum(WORLD.state.player.heading, snap.pose.heading, -Math.PI * 8, Math.PI * 8).toFixed(4));
        }
        if (WORLD.state.camera) {
          snap.pose.zoom = Number(safeNum(WORLD.state.camera.zoom, snap.pose.zoom, 0.02, 18).toFixed(4));
          snap.pose.yaw = Number(safeNum(WORLD.state.camera.yaw, snap.pose.yaw, -Math.PI * 8, Math.PI * 8).toFixed(4));
          snap.pose.pitch = Number(safeNum(WORLD.state.camera.pitch, snap.pose.pitch, 0.05, 1.52).toFixed(4));
        }
      }

      if (WORLD.state) {
        if (Number.isFinite(WORLD.state.timeOfDay)) {
          snap.environment.timeOfDay = Number((((WORLD.state.timeOfDay % 24) + 24) % 24).toFixed(2));
        }
        if (typeof WORLD.state.weather === 'string') {
          snap.environment.weather = safeEnum(WORLD.state.weather, VALID_WEATHERS, snap.environment.weather);
        }
      }

      const audioSys = getSystem('audio/soundscape3d');
      if (audioSys && typeof audioSys.getState === 'function') {
        const as = audioSys.getState();
        if (as && isPlainObject(as)) {
          if (typeof as.muted === 'boolean') settings.muted = as.muted;
          if (Number.isFinite(as.masterVolume)) {
            settings.masterVolume = Number(clamp(as.masterVolume, 0, 1).toFixed(3));
          }
        }
      }
      snap.settings = sanitizeSettings(settings);

      const interiorsSys = getSystem('world/interiorsAndTeaShops3d');
      if (interiorsSys && typeof interiorsSys.getVisitedIds === 'function') {
        snap.progress.visitedInteriors = sanitizeStringArray(interiorsSys.getVisitedIds());
      }

      const trekSys = getSystem('gameplay/trekQuests3d');
      if (trekSys && typeof trekSys.exportState === 'function') {
        const ts = trekSys.exportState();
        if (isPlainObject(ts)) snap.progress.trekState = deepClone(ts);
      }

      currentSave = snap;
      return snap;
    }

    function applyToSystems(saveData) {
      const data = sanitizeSavePayload(saveData) || createEmptySave();
      currentSave = data;
      settings = sanitizeSettings(data.settings);

      if (WORLD.state) {
        WORLD.state.timeOfDay = data.environment.timeOfDay;
        WORLD.state.weather = data.environment.weather;
        WORLD.state.quality = settings.quality;
        if (WORLD.state.camera) {
          WORLD.state.camera.x = data.pose.x;
          WORLD.state.camera.z = data.pose.z;
          WORLD.state.camera.zoom = data.pose.zoom;
          WORLD.state.camera.targetZoom = data.pose.zoom;
          WORLD.state.camera.yaw = data.pose.yaw;
          WORLD.state.camera.pitch = data.pose.pitch;
        }
        if (WORLD.state.player) {
          WORLD.state.player.x = data.pose.x;
          WORLD.state.player.y = data.pose.y;
          WORLD.state.player.z = data.pose.z;
          WORLD.state.player.heading = data.pose.heading;
        }
      }

      emitHook('environment:timeChanged', { timeOfDay: data.environment.timeOfDay, source: SYSTEM_NAME });
      emitHook('atmosphere:weatherChanged', { weather: data.environment.weather, source: SYSTEM_NAME });
      emitHook('engine3d:qualityChanged', { quality: settings.quality, source: SYSTEM_NAME });

      const audioSys = getSystem('audio/soundscape3d');
      if (audioSys) {
        if (typeof audioSys.setMasterVolume === 'function') audioSys.setMasterVolume(settings.masterVolume);
        if (typeof audioSys.setMuted === 'function') audioSys.setMuted(settings.muted);
      }

      const playerSys = getSystem('player/playerController3d');
      if (playerSys) {
        if (typeof playerSys.teleportTo === 'function') {
          playerSys.teleportTo(data.pose.x, data.pose.z, { mode: data.pose.mode });
        } else if (typeof playerSys.setMode === 'function') {
          playerSys.setMode(data.pose.mode);
        }
        if (typeof playerSys.setCameraView === 'function') {
          playerSys.setCameraView(data.pose.view);
        }
      }

      const interiorsSys = getSystem('world/interiorsAndTeaShops3d');
      if (interiorsSys) {
        if (typeof interiorsSys.setVisitedIds === 'function') {
          interiorsSys.setVisitedIds(data.progress.visitedInteriors);
        }
        if (typeof interiorsSys.setVisible === 'function') {
          interiorsSys.setVisible(settings.layers.interiors);
        }
      }

      const trekSys = getSystem('gameplay/trekQuests3d');
      if (trekSys) {
        if (data.progress.trekState && typeof trekSys.importState === 'function') {
          trekSys.importState(data.progress.trekState);
        }
        if (typeof trekSys.setVisible === 'function') {
          trekSys.setVisible(settings.layers.treks);
        }
      }

      const layerMap = {
        farms: 'world/terracesAndFarms3d',
        tunnels: 'world/switchbacksAndTunnels3d',
        villages: 'world/villages3d',
        wildlife: 'world/wildlifeAndNpcs3d',
        roads: 'world/roads3d',
        traffic: 'world/traffic3d',
      };
      for (const layerKey in layerMap) {
        const mod = getSystem(layerMap[layerKey]);
        if (mod && typeof mod.setVisible === 'function') {
          mod.setVisible(!!settings.layers[layerKey]);
        }
      }

      emitHook('save:loaded', {
        savedAt: data.savedAt,
        label: data.label,
        settings: getSettings(),
      });
      return data;
    }

    function saveNow(label) {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      dirty = false;
      const snap = captureSnapshot(label || 'Autosave');
      const result = writeSaveToKey(STORAGE_KEY_PRIMARY, snap);
      currentSave = result.save;
      emitHook('save:saved', {
        ok: result.ok,
        savedAt: result.save.savedAt,
        bytes: result.bytes,
        label: result.save.label,
      });
      return result;
    }

    function scheduleAutoSave() {
      dirty = true;
      if (!settings.autoSave) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        debounceTimer = null;
        if (dirty && settings.autoSave) {
          saveNow('Autosave');
        }
      }, AUTO_SAVE_DEBOUNCE_MS);
    }

    function loadPrimary() {
      let data = readKeyAsSave(STORAGE_KEY_PRIMARY);
      if (!data) {
        data = readKeyAsSave(STORAGE_KEY_LEGACY);
      }
      if (!data) {
        hasLoadedExisting = false;
        currentSave = createEmptySave();
        settings = sanitizeSettings(currentSave.settings);
        return { found: false, save: currentSave };
      }
      hasLoadedExisting = true;
      applyToSystems(data);
      return { found: true, save: currentSave };
    }

    function saveToSlot(slotId, label) {
      if (SLOT_IDS.indexOf(slotId) < 0) return { ok: false, reason: 'invalid_slot' };
      const snap = captureSnapshot(label || ('Manual ' + slotId.replace('_', ' ')));
      const res = writeSaveToKey(STORAGE_KEY_SLOT_PREFIX + slotId, snap);
      emitHook('save:slotUpdated', { slotId: slotId, savedAt: res.save.savedAt, label: res.save.label });
      return { ok: res.ok, slotId: slotId, savedAt: res.save.savedAt, bytes: res.bytes };
    }

    function loadFromSlot(slotId) {
      if (SLOT_IDS.indexOf(slotId) < 0) return { ok: false, reason: 'invalid_slot' };
      const data = readKeyAsSave(STORAGE_KEY_SLOT_PREFIX + slotId);
      if (!data) return { ok: false, reason: 'empty_slot' };
      applyToSystems(data);
      saveNow('Loaded ' + slotId);
      return { ok: true, slotId: slotId, save: currentSave };
    }

    function listSlots() {
      return SLOT_IDS.map(function (id) {
        const data = readKeyAsSave(STORAGE_KEY_SLOT_PREFIX + id);
        if (!data) return { slotId: id, empty: true, savedAt: null, label: 'Empty Slot' };
        return {
          slotId: id,
          empty: false,
          savedAt: data.savedAt,
          label: data.label,
          quality: data.settings.quality,
          visitedCount: data.progress.visitedInteriors.length,
          playtimeSeconds: data.progress.playtimeSeconds,
          xp: data.progress.trekState && Number.isFinite(data.progress.trekState.xp)
            ? data.progress.trekState.xp
            : 0,
        };
      });
    }

    function deleteSlot(slotId) {
      if (SLOT_IDS.indexOf(slotId) < 0) return false;
      store.removeItem(STORAGE_KEY_SLOT_PREFIX + slotId);
      emitHook('save:slotUpdated', { slotId: slotId, deleted: true });
      return true;
    }

    function exportJSON() {
      const snap = captureSnapshot('Exported Backup');
      const payloadStr = JSON.stringify(snap);
      return JSON.stringify({
        app: 'nepal-world-3d',
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        checksum: computeChecksum(payloadStr),
        payload: snap,
      }, null, 2);
    }

    function importJSON(jsonString) {
      if (typeof jsonString !== 'string' || jsonString.length === 0) {
        return { ok: false, reason: 'empty_input' };
      }
      if (jsonString.length > MAX_IMPORT_BYTES) {
        return { ok: false, reason: 'file_too_large' };
      }
      let parsed = null;
      try {
        parsed = JSON.parse(jsonString);
      } catch (e) {
        return { ok: false, reason: 'invalid_json' };
      }

      let rawPayload = parsed;
      let checksumValid = null;
      if (isPlainObject(parsed) && isPlainObject(parsed.payload)) {
        rawPayload = parsed.payload;
        if (typeof parsed.checksum === 'string') {
          checksumValid = computeChecksum(JSON.stringify(rawPayload)) === parsed.checksum;
        }
      }

      const clean = sanitizeSavePayload(rawPayload);
      if (!clean) return { ok: false, reason: 'invalid_schema' };
      applyToSystems(clean);
      const written = writeSaveToKey(STORAGE_KEY_PRIMARY, clean);
      emitHook('save:imported', { ok: written.ok, checksumValid: checksumValid, savedAt: written.save.savedAt });
      return { ok: written.ok, checksumValid: checksumValid, save: written.save };
    }

    function resetAll(resetOpts) {
      const ro = resetOpts || {};
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      store.removeItem(STORAGE_KEY_PRIMARY);
      store.removeItem(STORAGE_KEY_LEGACY);
      if (ro.clearSlots) {
        for (let i = 0; i < SLOT_IDS.length; i++) {
          store.removeItem(STORAGE_KEY_SLOT_PREFIX + SLOT_IDS[i]);
        }
      }
      const fresh = createEmptySave();
      if (ro.keepSettings) {
        fresh.settings = sanitizeSettings(settings);
      }
      const trekSys = getSystem('gameplay/trekQuests3d');
      if (trekSys && typeof trekSys.resetProgress === 'function') trekSys.resetProgress();
      const interiorsSys = getSystem('world/interiorsAndTeaShops3d');
      if (interiorsSys && typeof interiorsSys.setVisitedIds === 'function') interiorsSys.setVisitedIds([]);
      applyToSystems(fresh);
      emitHook('save:reset', { keptSettings: !!ro.keepSettings, clearedSlots: !!ro.clearSlots });
      return { ok: true, save: currentSave };
    }

    function updateSettings(partial) {
      if (!isPlainObject(partial)) return getSettings();
      const merged = Object.assign({}, settings, partial);
      if (isPlainObject(partial.layers)) {
        merged.layers = Object.assign({}, settings.layers, partial.layers);
      }
      const next = sanitizeSettings(merged);
      const changedKeys = [];
      for (const k in next) {
        if (JSON.stringify(next[k]) !== JSON.stringify(settings[k])) {
          changedKeys.push(k);
        }
      }
      settings = next;
      currentSave.settings = sanitizeSettings(settings);

      if (changedKeys.indexOf('quality') >= 0) {
        if (WORLD.state) WORLD.state.quality = settings.quality;
        emitHook('engine3d:qualityChanged', { quality: settings.quality, source: SYSTEM_NAME });
      }
      if (changedKeys.indexOf('muted') >= 0 || changedKeys.indexOf('masterVolume') >= 0) {
        const audioSys = getSystem('audio/soundscape3d');
        if (audioSys) {
          if (typeof audioSys.setMasterVolume === 'function') audioSys.setMasterVolume(settings.masterVolume);
          if (typeof audioSys.setMuted === 'function') audioSys.setMuted(settings.muted);
        }
      }
      if (changedKeys.indexOf('layers') >= 0) {
        emitHook('settings:layersChanged', Object.assign({}, settings.layers));
      }

      for (let i = 0; i < changedKeys.length; i++) {
        notifySettingListeners(changedKeys[i], settings[changedKeys[i]]);
      }
      if (changedKeys.length > 0) {
        emitHook('settings:changed', { keys: changedKeys, settings: getSettings() });
        scheduleAutoSave();
      }
      return getSettings();
    }

    function onChange(keyOrFn, maybeFn) {
      const key = typeof keyOrFn === 'function' ? '*' : String(keyOrFn || '*');
      const fn = typeof keyOrFn === 'function' ? keyOrFn : maybeFn;
      if (typeof fn !== 'function') return function noop() {};
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return function unsub() {
        const s = listeners.get(key);
        if (s) s.delete(fn);
      };
    }

    function getSettings() {
      return sanitizeSettings(settings);
    }

    function recordDiscovery(kind, id) {
      if (!id || typeof id !== 'string') return;
      const list = kind === 'village'
        ? currentSave.progress.discoveredVillages
        : currentSave.progress.discoveredCities;
      if (list.indexOf(id) < 0 && list.length < MAX_STRING_LIST) {
        list.push(id);
        scheduleAutoSave();
      }
    }

    function update(dt) {
      const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.2);
      currentSave.progress.playtimeSeconds += clampedDt;

      if (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.x)) {
        const px = WORLD.state.player.x;
        const pz = WORLD.state.player.z;
        if (lastPlayerPos) {
          const step = Math.hypot(px - lastPlayerPos.x, pz - lastPlayerPos.z);
          if (step > 0.05 && step < 30) {
            currentSave.progress.distanceWalked += step;
          }
        }
        lastPlayerPos = { x: px, z: pz };
      }

      periodicAccum += clampedDt;
      if (settings.autoSave && periodicAccum >= AUTO_SAVE_PERIODIC_SEC) {
        periodicAccum = 0;
        saveNow('Autosave');
      }
    }

    function applyPreset(presetName) {
      const key = String(presetName || '').toLowerCase();
      const preset = SETTINGS_PRESETS[key];
      if (!preset) return { ok: false, reason: 'unknown_preset' };
      const patch = {};
      for (const k in preset) {
        if (k === 'label') continue;
        patch[k] = k === 'layers' ? Object.assign({}, preset.layers) : preset[k];
      }
      const next = updateSettings(patch);
      emitHook('settings:presetApplied', { preset: key, label: preset.label, settings: next });
      return { ok: true, preset: key, label: preset.label, settings: next };
    }

    function listPresets() {
      return Object.keys(SETTINGS_PRESETS).map(function (id) {
        return { id: id, label: SETTINGS_PRESETS[id].label, quality: SETTINGS_PRESETS[id].quality };
      });
    }

    function verifyEnvelope(jsonString) {
      if (typeof jsonString !== 'string' || !jsonString.length) {
        return { valid: false, reason: 'empty_input' };
      }
      if (jsonString.length > MAX_IMPORT_BYTES) {
        return { valid: false, reason: 'file_too_large' };
      }
      let parsed = null;
      try { parsed = JSON.parse(jsonString); } catch (e) {
        return { valid: false, reason: 'invalid_json' };
      }
      const rawPayload = (isPlainObject(parsed) && isPlainObject(parsed.payload)) ? parsed.payload : parsed;
      const checksumMatch = (isPlainObject(parsed) && typeof parsed.checksum === 'string')
        ? (computeChecksum(JSON.stringify(rawPayload)) === parsed.checksum)
        : null;
      const clean = sanitizeSavePayload(rawPayload);
      if (!clean) return { valid: false, reason: 'invalid_schema' };
      return {
        valid: true,
        checksumMatch: checksumMatch,
        schemaVersion: clean.schemaVersion,
        savedAt: clean.savedAt,
        visitedCount: clean.progress.visitedInteriors.length,
        playtime: formatPlaytime(clean.progress.playtimeSeconds),
        xp: clean.progress.trekState && Number.isFinite(clean.progress.trekState.xp)
          ? clean.progress.trekState.xp
          : 0,
      };
    }

    function downloadBackup(filename) {
      const json = exportJSON();
      const name = filename || ('nepal-world-3d-save-' + new Date().toISOString().slice(0, 10) + '.json');
      if (typeof global.Blob === 'function' && global.URL && typeof global.URL.createObjectURL === 'function' && global.document) {
        try {
          const blob = new global.Blob([json], { type: 'application/json' });
          const url = global.URL.createObjectURL(blob);
          const a = global.document.createElement('a');
          a.href = url;
          a.download = name;
          global.document.body.appendChild(a);
          a.click();
          global.document.body.removeChild(a);
          setTimeout(function () { global.URL.revokeObjectURL(url); }, 1000);
          return { ok: true, filename: name, bytes: json.length };
        } catch (e) {
          return { ok: false, reason: 'download_blocked', json: json };
        }
      }
      return { ok: false, reason: 'no_dom', json: json };
    }

    function getSummaryText() {
      const info = getSaveInfo();
      return (
        'Saved ' + (info.lastSavedAt ? new Date(info.lastSavedAt).toLocaleTimeString() : 'never') +
        ' · ' + formatPlaytime(info.playtimeSeconds) +
        ' · ' + info.visitedInteriors + ' stopovers' +
        ' · ' + (info.distanceWalked >= 1000 ? (info.distanceWalked / 1000).toFixed(1) + ' km' : info.distanceWalked + ' m')
      );
    }

    function getSaveInfo() {
      return {
        hasSave: hasLoadedExisting || !!store.getItem(STORAGE_KEY_PRIMARY),
        persistent: store.isPersistent(),
        schemaVersion: SCHEMA_VERSION,
        lastSavedAt: lastSaveStatus.at || currentSave.savedAt,
        lastOk: lastSaveStatus.ok,
        dirty: dirty,
        playtimeSeconds: Math.round(currentSave.progress.playtimeSeconds),
        distanceWalked: Math.round(currentSave.progress.distanceWalked),
        visitedInteriors: currentSave.progress.visitedInteriors.length,
        discoveredCities: currentSave.progress.discoveredCities.length,
        discoveredVillages: currentSave.progress.discoveredVillages.length,
        slots: listSlots(),
      };
    }

    const unsubs = [
      onHook('player:modeChanged', scheduleAutoSave),
      onHook('player:viewChanged', scheduleAutoSave),
      onHook('environment:timeChanged', function (e) {
        if (!e || e.source !== SYSTEM_NAME) scheduleAutoSave();
      }),
      onHook('atmosphere:weatherChanged', function (e) {
        if (!e || e.source !== SYSTEM_NAME) scheduleAutoSave();
      }),
      onHook('engine3d:qualityChanged', function (e) {
        if (e && e.quality && e.source !== SYSTEM_NAME) {
          settings.quality = safeEnum(e.quality, VALID_QUALITIES, settings.quality);
          scheduleAutoSave();
        }
      }),
      onHook('audio:changed', scheduleAutoSave),
      onHook('interiors:visited', scheduleAutoSave),
      onHook('treks:updated', scheduleAutoSave),
    ];

    function handlePageHide() {
      if (settings.autoSave) saveNow('Autosave');
    }

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('pagehide', handlePageHide);
      global.addEventListener('beforeunload', handlePageHide);
    }

    function dispose() {
      if (debounceTimer) clearTimeout(debounceTimer);
      for (let i = 0; i < unsubs.length; i++) unsubs[i]();
      if (typeof global.removeEventListener === 'function') {
        global.removeEventListener('pagehide', handlePageHide);
        global.removeEventListener('beforeunload', handlePageHide);
      }
      listeners.clear();
    }

    if (opts.autoLoad !== false) {
      loadPrimary();
    }

    const sys = {
      saveNow: saveNow,
      loadPrimary: loadPrimary,
      captureSnapshot: captureSnapshot,
      applyToSystems: applyToSystems,
      saveToSlot: saveToSlot,
      loadFromSlot: loadFromSlot,
      listSlots: listSlots,
      deleteSlot: deleteSlot,
      exportJSON: exportJSON,
      importJSON: importJSON,
      resetAll: resetAll,
      getSettings: getSettings,
      updateSettings: updateSettings,
      onChange: onChange,
      recordDiscovery: recordDiscovery,
      applyPreset: applyPreset,
      listPresets: listPresets,
      verifyEnvelope: verifyEnvelope,
      downloadBackup: downloadBackup,
      formatPlaytime: formatPlaytime,
      getSummaryText: getSummaryText,
      getSaveInfo: getSaveInfo,
      update: update,
      dispose: dispose,
    };

    if (WORLD.api && typeof WORLD.api.registerSystem === 'function') {
      WORLD.api.registerSystem(SYSTEM_NAME, sys);
    }
    if (WORLD.api && typeof WORLD.api.setModuleHealth === 'function') {
      WORLD.api.setModuleHealth(
        SYSTEM_NAME,
        'ok',
        store.isPersistent() ? 'localStorage ready' : 'memory fallback active'
      );
    }
    return sys;
  }

  WORLD.saveAndSettings3dFactory = createSaveAndSettings3D;
  /* __CBP_INSERT__ */
})(window);
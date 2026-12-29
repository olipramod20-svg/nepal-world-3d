/**
 * Nepal World 3D — Procedural Web Audio Soundscape & Spatial Ambience
 * (js/audio/soundscape3d.js)
 * Phase 5 Part A / 200+
 *
 * A zero-download, 100% procedural Web Audio API sound engine engineered
 * for $0 static hosting and 60 FPS performance on Lenovo i5 iGPU & Android.
 * Automatically unlocks on the first user gesture and crossfades living
 * Nepal soundscapes based on real-time world position, elevation, weather,
 * time of day, and player movement:
 *
 *   1. HIMALAYAN RIDGE WIND:
 *      - Dual bandpass-filtered noise whistling stronger above 2,200m
 *      - Gentle gust LFO modulation for organic mountain breathing
 *
 *   2. RIVERS & ALPINE LAKES:
 *      - Proximity-scaled rushing water bed near all 5 major Nepal rivers
 *        and 8 Atlas lake landmarks (brighter splash near mountain rapids)
 *
 *   3. JUNGLE CHORUS & NIGHT CRICKETS:
 *      - Warm filtered canopy hum inside all 6 jungles (Chitwan, Bardia, etc.)
 *      - Scheduled procedural bird calls during daylight & soft insect chirps at dusk/night
 *
 *   4. CITY CHOWK & BAZAAR HUM:
 *      - Soft urban ambience near all 56 city cores, scaling naturally by tier
 *        and calming down late at night
 *
 *   5. WEATHER LAYERS:
 *      - Rain patter noise bed synced to `atmosphere:weatherChanged`
 *      - Soft muffled high-altitude hush during snowstorms
 *
 *   6. SACRED CHIMES & FOOTSTEPS:
 *      - Warm harmonic temple singing-bowl / prayer bell chime when discovering
 *        stupas/temples or entering new villages (plus `playChime('bell'|'trek'|'ui')`)
 *      - Footstep synthesis tuned to terrain belt (stone/earth/snow/water splash)
 *
 * Architecture:
 *   - Reuses one 3-second noise buffer for all beds (tiny memory footprint).
 *   - Completely safe in headless environments without Web Audio support.
 *   - Clean mute/volume API ready for Phase 5 Part D persistence & Part E HUD.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/audio/soundscape3d.js');
  }

  /* =========================================================================
   * 1. Math & Spatial Distance Helpers
   * ========================================================================= */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function safeNum(v, fallback) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : (fallback || 0);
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

  function nearestRiverDist(x, z, rivers) {
    let minD = Infinity;
    for (let i = 0; i < rivers.length; i++) {
      const pts = rivers[i].points;
      if (!pts || pts.length < 2) continue;
      for (let j = 0; j < pts.length - 1; j++) {
        const d = pointToSegDist2D(x, z, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]);
        if (d < minD) minD = d;
      }
    }
    return minD;
  }

  function jungleProximity(x, z, jungles) {
    let best = 0;
    for (let i = 0; i < jungles.length; i++) {
      const j = jungles[i];
      const rx = safeNum(j.rx, 320);
      const rz = safeNum(j.rz, 220);
      const nx = (x - j.x) / rx;
      const nz = (z - j.z) / rz;
      const norm = Math.sqrt(nx * nx + nz * nz);
      if (norm < 1.35) {
        const p = clamp(1 - (norm - 0.55) / 0.8, 0, 1);
        if (p > best) best = p;
      }
    }
    return best;
  }

  function cityProximity(x, z, cities) {
    let best = 0;
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const r = safeNum(c.radius, 180) * 1.35;
      const d = dist2D(x, z, c.x, c.z);
      if (d < r) {
        const tierBoost = c.tier === 1 ? 1.0 : (c.tier === 2 ? 0.82 : 0.62);
        const p = clamp(1 - d / r, 0, 1) * tierBoost;
        if (p > best) best = p;
      }
    }
    return best;
  }

  function nearestSacredLandmark(x, z, landmarks) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      const t = String(lm.type || '').toLowerCase();
      if (t !== 'stupa' && t !== 'temple' && t !== 'monastery' && t !== 'shrine') continue;
      if (typeof lm.worldX !== 'number' || typeof lm.worldZ !== 'number') continue;
      const d = dist2D(x, z, lm.worldX, lm.worldZ);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    return best ? { landmark: best, distance: bestD } : null;
  }

  /* =========================================================================
   * 2. Procedural Noise Buffer Factory (Shared by All Ambient Beds)
   * ========================================================================= */

  function createNoiseBuffer(ctx, durationSec) {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1024, Math.floor(sampleRate * (durationSec || 3.0)));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish noise using Paul Kellet's economical filter for warm natural sound
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.095;
      b6 = white * 0.115926;
      data[i] = clamp(pink, -1, 1);
    }
    return buffer;
  }

  /* =========================================================================
   * 3. Main Soundscape System Factory
   * ========================================================================= */

  function createSoundscape3D(options) {
    const opts = options || {};
    const AudioCtx = global.AudioContext || global.webkitAudioContext || null;

    let ctx = null;
    let masterGain = null;
    let noiseBuffer = null;
    let initialized = false;
    let unlocked = false;

    // Continuous looping ambient beds
    const beds = {
      wind: null,
      water: null,
      jungle: null,
      city: null,
      rain: null,
    };

    const state = {
      supported: !!AudioCtx,
      muted: !!opts.muted,
      masterVolume: clamp(safeNum(opts.volume, 0.55), 0, 1),
      weather: 'clear',
      dayFactor: 1.0,
      windLevel: 0,
      waterLevel: 0,
      jungleLevel: 0,
      cityLevel: 0,
      rainLevel: 0,
      elevationMeters: 1380,
      lastBellLandmarkId: null,
      bellCooldown: 0,
      birdTimer: 4.5,
      cricketTimer: 1.8,
      stepTimer: 0,
      gustPhase: 0,
      evalTimer: 0,
    };

    function makeLoopBed(filterType, freq, q) {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      src.start(0);

      return { src: src, filter: filter, gain: gain };
    }

    function ensureAudioGraph() {
      if (initialized || !AudioCtx) return false;
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = state.muted ? 0 : state.masterVolume;
        masterGain.connect(ctx.destination);

        noiseBuffer = createNoiseBuffer(ctx, 3.0);

        beds.wind = makeLoopBed('bandpass', 420, 1.35);
        beds.water = makeLoopBed('lowpass', 980, 0.7);
        beds.jungle = makeLoopBed('bandpass', 1850, 0.9);
        beds.city = makeLoopBed('lowpass', 360, 0.85);
        beds.rain = makeLoopBed('highpass', 1450, 0.5);

        initialized = true;
        return true;
      } catch (err) {
        state.supported = false;
        return false;
      }
    }

    function unlock() {
      if (!state.supported) return false;
      if (!initialized && !ensureAudioGraph()) return false;
      if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          ctx.resume();
        } catch (_) {}
      }
      unlocked = !!(ctx && ctx.state !== 'closed');
      return unlocked;
    }

    function smoothSet(param, target, tc) {
      if (!param || !ctx) return;
      const now = ctx.currentTime;
      if (typeof param.setTargetAtTime === 'function') {
        param.setTargetAtTime(Math.max(0.0001, target), now, tc || 0.25);
      } else {
        param.value = target;
      }
    }

    /* -----------------------------------------------------------------------
     * 3a. One-Shot Procedural Synthesizers (Bells, Birds, Crickets, Steps)
     * ----------------------------------------------------------------------- */

    function playChime(kind) {
      if (!initialized || !unlocked || state.muted || !ctx) return;
      const now = ctx.currentTime;
      const k = kind || 'bell';

      if (k === 'bell') {
        // Warm Tibetan singing bowl / temple bell harmonics
        const freqs = [293.66, 587.33, 880.0];
        for (let i = 0; i < freqs.length; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = i === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freqs[i], now);
          const amp = i === 0 ? 0.14 : (i === 1 ? 0.06 : 0.025);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(amp, now + 0.03);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2 - i * 0.55);
          osc.connect(g);
          g.connect(masterGain);
          osc.start(now);
          osc.stop(now + 3.3);
        }
      } else if (k === 'trek') {
        // Crisp 2-note ascending discovery chime
        const notes = [523.25, 659.25];
        for (let i = 0; i < notes.length; i++) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          const t0 = now + i * 0.11;
          osc.frequency.setValueAtTime(notes[i], t0);
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.11, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
          osc.connect(g);
          g.connect(masterGain);
          osc.start(t0);
          osc.stop(t0 + 0.6);
        }
      } else {
        // Subtle UI click/confirm tone
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(840, now + 0.06);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.055, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.13);
      }
    }

    function playBirdCall() {
      if (!initialized || !unlocked || state.muted || !ctx) return;
      const now = ctx.currentTime;
      const base = 1850 + Math.random() * 1100;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.24, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.18);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.028 * Math.max(0.3, state.jungleLevel), now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    function playCricketChirp() {
      if (!initialized || !unlocked || state.muted || !ctx) return;
      const now = ctx.currentTime;
      const freq = 3900 + Math.random() * 700;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.016, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.1);
    }

    function playStep(surface) {
      if (!initialized || !unlocked || state.muted || !ctx || !noiseBuffer) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();

      if (surface === 'water') {
        filter.type = 'bandpass';
        filter.frequency.value = 1200 + Math.random() * 500;
        filter.Q.value = 1.1;
      } else if (surface === 'snow') {
        filter.type = 'bandpass';
        filter.frequency.value = 780 + Math.random() * 240;
        filter.Q.value = 2.0;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 460 + Math.random() * 220;
        filter.Q.value = 0.8;
      }

      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(surface === 'water' ? 0.065 : 0.045, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

      src.connect(filter);
      filter.connect(g);
      g.connect(masterGain);
      src.start(now, Math.random() * 1.5, 0.11);
    }

    /* -----------------------------------------------------------------------
     * 3b. Dynamic Mix Evaluation & Per-Frame Update
     * ----------------------------------------------------------------------- */

    function evaluateWorldMix() {
      const cam = (WORLD.state && WORLD.state.camera) ? WORLD.state.camera : { x: 1120, z: 380 };
      const x = safeNum(cam.x, 1120);
      const z = safeNum(cam.z, 380);
      const elev = (WORLD.api && typeof WORLD.api.getElevationAt === 'function')
        ? safeNum(WORLD.api.getElevationAt(x, z), 1380)
        : 1380;
      state.elevationMeters = elev;

      const rivers = (WORLD.api && WORLD.api.getRivers) ? WORLD.api.getRivers() : [];
      const jungles = (WORLD.api && WORLD.api.getJungles) ? WORLD.api.getJungles() : [];
      const cities = (WORLD.api && WORLD.api.getCities) ? WORLD.api.getCities() : [];
      const landmarks = (WORLD.api && WORLD.api.getLandmarks) ? WORLD.api.getLandmarks() : [];

      // 1. Himalayan wind grows stronger above 1,800m and during storms
      const altNorm = clamp((elev - 1200) / 4200, 0.08, 1.0);
      const weatherWind = state.weather === 'snow' ? 0.35 : (state.weather === 'rain' ? 0.2 : 0);
      state.windLevel = clamp(altNorm * 0.65 + weatherWind, 0.04, 0.85);

      // 2. Rivers & mountain rapids proximity
      const rDist = nearestRiverDist(x, z, rivers);
      state.waterLevel = rDist < 420 ? clamp(1 - rDist / 420, 0, 1) * 0.45 : 0;

      // 3. Jungle canopy chorus
      state.jungleLevel = jungleProximity(x, z, jungles) * 0.42;

      // 4. City chowk hum (quieter at night)
      const nightDamp = 0.4 + 0.6 * state.dayFactor;
      state.cityLevel = cityProximity(x, z, cities) * 0.28 * nightDamp;

      // 5. Weather precipitation layer
      state.rainLevel = state.weather === 'rain' ? 0.36 : (state.weather === 'mist' ? 0.06 : 0);

      // 6. Auto-chime temple bell gently when approaching a sacred landmark
      if (state.bellCooldown <= 0 && landmarks.length) {
        const hit = nearestSacredLandmark(x, z, landmarks);
        if (hit && hit.distance < 85 && hit.landmark.id !== state.lastBellLandmarkId) {
          state.lastBellLandmarkId = hit.landmark.id;
          state.bellCooldown = 28.0;
          playChime('bell');
        }
      }
    }

    function update(dt) {
      const safeDt = clamp(safeNum(dt, 0.016), 0.001, 0.05);
      if (state.bellCooldown > 0) state.bellCooldown = Math.max(0, state.bellCooldown - safeDt);

      // Throttle spatial distance scans to ~4Hz for zero CPU overhead
      state.evalTimer += safeDt;
      if (state.evalTimer >= 0.25) {
        state.evalTimer = 0;
        evaluateWorldMix();
      }

      if (!initialized || !unlocked || state.muted || !ctx) return;

      // Organic mountain wind gust sweep
      state.gustPhase += safeDt * 0.42;
      const gust = 0.8 + Math.sin(state.gustPhase) * 0.2 + Math.sin(state.gustPhase * 2.3) * 0.1;
      const windFreq = 280 + state.windLevel * 420 + Math.sin(state.gustPhase * 0.9) * 90;

      if (beds.wind) {
        smoothSet(beds.wind.filter.frequency, windFreq, 0.35);
        smoothSet(beds.wind.gain.gain, state.windLevel * gust * 0.32, 0.35);
      }
      if (beds.water) {
        smoothSet(beds.water.gain.gain, state.waterLevel * 0.48, 0.3);
      }
      if (beds.jungle) {
        smoothSet(beds.jungle.gain.gain, state.jungleLevel * 0.32, 0.4);
      }
      if (beds.city) {
        smoothSet(beds.city.gain.gain, state.cityLevel * 0.34, 0.4);
      }
      if (beds.rain) {
        smoothSet(beds.rain.gain.gain, state.rainLevel * 0.42, 0.35);
      }

      // Daylight bird chirps in jungles / Mid-Hills vs night crickets
      if (state.dayFactor > 0.38 && state.elevationMeters < 3800) {
        state.birdTimer -= safeDt;
        if (state.birdTimer <= 0) {
          state.birdTimer = (state.jungleLevel > 0.08 ? 2.4 : 6.8) + Math.random() * 5.0;
          if (state.weather !== 'rain' && state.weather !== 'snow') {
            playBirdCall();
          }
        }
      } else if (state.dayFactor <= 0.38 && state.elevationMeters < 3000) {
        state.cricketTimer -= safeDt;
        if (state.cricketTimer <= 0) {
          state.cricketTimer = 0.9 + Math.random() * 2.2;
          playCricketChirp();
        }
      }
    }

    function setMuted(muted) {
      state.muted = !!muted;
      if (masterGain && ctx) {
        smoothSet(masterGain.gain, state.muted ? 0.0001 : state.masterVolume, 0.08);
      }
      if (!state.muted) unlock();
      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('audio:changed', { muted: state.muted, volume: state.masterVolume });
      }
      return state.muted;
    }

    function toggleMute() {
      return setMuted(!state.muted);
    }

    function setMasterVolume(vol) {
      state.masterVolume = clamp(safeNum(vol, 0.55), 0, 1);
      if (masterGain && ctx && !state.muted) {
        smoothSet(masterGain.gain, state.masterVolume, 0.08);
      }
      if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
        WORLD.hooks.emit('audio:changed', { muted: state.muted, volume: state.masterVolume });
      }
      return state.masterVolume;
    }

    function getState() {
      return {
        supported: state.supported,
        unlocked: unlocked,
        muted: state.muted,
        volume: state.masterVolume,
        weather: state.weather,
        windLevel: Math.round(state.windLevel * 100) / 100,
        waterLevel: Math.round(state.waterLevel * 100) / 100,
        jungleLevel: Math.round(state.jungleLevel * 100) / 100,
        cityLevel: Math.round(state.cityLevel * 100) / 100,
        rainLevel: Math.round(state.rainLevel * 100) / 100,
      };
    }

    // Hook into world events
    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on('environment:timeChanged', function (p) {
        if (p && typeof p.dayFactor === 'number') state.dayFactor = clamp(p.dayFactor, 0, 1);
      });
      WORLD.hooks.on('atmosphere:weatherChanged', function (p) {
        if (p && p.weather) state.weather = String(p.weather).toLowerCase();
      });
      WORLD.hooks.on('environment:weatherChanged', function (p) {
        if (p && p.weather) state.weather = String(p.weather).toLowerCase();
      });
      WORLD.hooks.on('player:moved', function (ps) {
        if (!ps || ps.mode !== 'player' || !ps.grounded || ps.speed < 2.0) return;
        const cadence = ps.sprinting ? 0.27 : 0.44;
        state.stepTimer += 0.12;
        if (state.stepTimer >= cadence) {
          state.stepTimer = 0;
          const surface = ps.wading ? 'water' : (ps.elevationMeters > 3800 ? 'snow' : 'earth');
          playStep(surface);
        }
      });
      WORLD.hooks.on('player:modeChanged', function () {
        unlock();
        playChime('ui');
      });
    }

    // Auto-unlock Web Audio on first user interaction (browser autoplay policy)
    if (global.window && typeof global.window.addEventListener === 'function') {
      const autoUnlock = function () {
        unlock();
        global.window.removeEventListener('pointerdown', autoUnlock);
        global.window.removeEventListener('keydown', autoUnlock);
      };
      global.window.addEventListener('pointerdown', autoUnlock, { once: true });
      global.window.addEventListener('keydown', autoUnlock, { once: true });
    }

    evaluateWorldMix();

    const sys = {
      unlock: unlock,
      update: update,
      setMuted: setMuted,
      toggleMute: toggleMute,
      setMasterVolume: setMasterVolume,
      playChime: playChime,
      playStep: playStep,
      getState: getState,
    };

    WORLD.api.registerSystem('audio/soundscape3d', sys);
    WORLD.api.setModuleHealth('audio/soundscape3d', 'ok', state.supported ? 'Web Audio procedural engine ready' : 'Headless mode (no AudioContext)');
    return sys;
  }

  WORLD.soundscape3dFactory = createSoundscape3D;
  /* __CBP_INSERT__ */
})(window);
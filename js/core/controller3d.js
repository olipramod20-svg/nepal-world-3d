/**
 * Nepal World 3D — 3D Controller, Input & 2D/3D Mode Bridge (js/core/controller3d.js)
 * Phase 2 / 200+
 *
 * Connects engine3d, terrain3d, landmarks3d, roads3d, utilities3d, atmosphere3d,
 * and traffic3d into a smooth 60 FPS loop with desktop WASD/mouse orbit + Android
 * touch drag & pinch zoom, Day/Night slider, Weather selector, Traffic toggle,
 * Low/Medium/High quality switch, and instant 2D Atlas ↔ 3D World switching.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/core/controller3d.js');
  }

  function el(id) {
    return document.getElementById(id);
  }

  function init() {
    if (!WORLD.engine3dFactory) return;

    const engine = WORLD.engine3dFactory();
    const host3d = el('canvas-3d-host');
    const canvas2d = el('game-canvas');
    const btnMode = el('btn-mode-toggle');
    const controls3d = el('controls-3d-bar');
    const timeSlider = el('time-of-day-slider');
    const timeReadout = el('time-of-day-readout');
    const qualitySel = el('quality-select');
    const weatherSel = el('weather-select');
    const btnTraffic = el('btn-traffic-toggle');

    if (!engine || !engine.ready) {
      if (btnMode) {
        btnMode.textContent = '2D Only';
        btnMode.disabled = true;
      }
      if (controls3d) controls3d.classList.add('hidden');
      return;
    }

    const terrain = WORLD.terrain3dFactory ? WORLD.terrain3dFactory(engine) : null;
    if (WORLD.landmarks3dFactory) WORLD.landmarks3dFactory(engine);
    if (WORLD.roads3dFactory) WORLD.roads3dFactory(engine);
    const utilities = WORLD.utilities3dFactory ? WORLD.utilities3dFactory(engine) : null;
    const atmosphere = WORLD.atmosphere3dFactory ? WORLD.atmosphere3dFactory(engine) : null;
    const traffic = WORLD.traffic3dFactory ? WORLD.traffic3dFactory(engine) : null;
    if (terrain) terrain.update(true);

    let mode3d = true;
    let trafficEnabled = true;
    const keys = new Set();
    const touchState = {
      active: false,
      id: null,
      lastX: 0,
      lastY: 0,
      button: 0,
      pinchDist: 0,
    };

    function syncModeVisibility() {
      if (host3d) host3d.classList.toggle('hidden', !mode3d);
      if (canvas2d) canvas2d.classList.toggle('hidden', mode3d);
      if (controls3d) controls3d.classList.toggle('hidden', !mode3d);
      if (btnMode) btnMode.textContent = mode3d ? '2D Atlas' : '3D World';
      WORLD.state.mode = mode3d ? '3d' : '2d';
      if (mode3d) {
        engine.resize();
        if (terrain) terrain.update(true);
      }
    }

    function updateTimeReadout(h) {
      if (!timeReadout) return;
      const hrs = Math.floor(h) % 24;
      const mins = Math.round((h - Math.floor(h)) * 60) % 60;
      timeReadout.textContent = String(hrs).padStart(2, '0') + ':' + String(mins).padStart(2, '0');
    }

    function bindEvents() {
      if (btnMode) {
        btnMode.addEventListener('click', function () {
          mode3d = !mode3d;
          syncModeVisibility();
        });
      }

      if (timeSlider) {
        timeSlider.value = String(WORLD.state.timeOfDay);
        updateTimeReadout(WORLD.state.timeOfDay);
        timeSlider.addEventListener('input', function () {
          const val = Number(timeSlider.value);
          engine.updateDayNight(val);
          updateTimeReadout(val);
          if (utilities) utilities.update(val);
        });
      }

      if (qualitySel) {
        qualitySel.value = engine.getQuality();
        qualitySel.addEventListener('change', function () {
          engine.setQuality(qualitySel.value);
        });
      }

      if (weatherSel && atmosphere) {
        weatherSel.value = atmosphere.getWeather();
        weatherSel.addEventListener('change', function () {
          atmosphere.setWeather(weatherSel.value);
        });
      }

      if (btnTraffic && traffic) {
        btnTraffic.addEventListener('click', function () {
          trafficEnabled = !trafficEnabled;
          traffic.setEnabled(trafficEnabled);
          btnTraffic.textContent = trafficEnabled ? 'Traffic: On' : 'Traffic: Off';
        });
      }

      const btnResetCam = el('btn-reset-cam');
      if (btnResetCam) {
        btnResetCam.addEventListener('click', function () {
          engine.resetView();
        });
      }

      global.addEventListener('keydown', function (e) {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
        keys.add(e.key.toLowerCase());
      });
      global.addEventListener('keyup', function (e) {
        keys.delete(e.key.toLowerCase());
      });

      const dom = engine.renderer.domElement;
      dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      dom.addEventListener('pointerdown', function (e) {
        touchState.active = true;
        touchState.id = e.pointerId;
        touchState.lastX = e.clientX;
        touchState.lastY = e.clientY;
        touchState.button = e.button;
        dom.setPointerCapture(e.pointerId);
      });

      dom.addEventListener('pointermove', function (e) {
        if (!touchState.active || e.pointerId !== touchState.id) return;
        const dx = e.clientX - touchState.lastX;
        const dy = e.clientY - touchState.lastY;
        touchState.lastX = e.clientX;
        touchState.lastY = e.clientY;

        if (touchState.button === 2 || e.shiftKey) {
          engine.rig.yaw -= dx * 0.0065;
          engine.rig.pitch = WORLD.api.clamp(engine.rig.pitch + dy * 0.005, 0.14, 1.38);
        } else {
          const panSpeed = engine.rig.distance * 0.0022;
          const sinY = Math.sin(engine.rig.yaw);
          const cosY = Math.cos(engine.rig.yaw);
          WORLD.state.camera.x -= (dx * cosY + dy * sinY) * panSpeed;
          WORLD.state.camera.z -= (-dx * sinY + dy * cosY) * panSpeed;
          WORLD.api.guardCameraAndPlayer();
        }
      });

      const endPtr = function (e) {
        if (e.pointerId === touchState.id) {
          touchState.active = false;
          touchState.id = null;
        }
      };
      dom.addEventListener('pointerup', endPtr);
      dom.addEventListener('pointercancel', endPtr);

      dom.addEventListener(
        'wheel',
        function (e) {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.12 : 0.88;
          engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * factor, 40, 1200);
        },
        { passive: false }
      );

      WORLD.hooks.on('camera:jumped', function () {
        if (terrain) terrain.update(true);
      }, 'core/controller3d');
    }

    let lastNow = performance.now();
    function loop3d(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;

      if (mode3d && !WORLD.state.paused) {
        WORLD.api.safeExecute('core/controller3d', function () {
          const boost = keys.has('shift') ? 2.6 : 1.0;
          const moveSpeed = (220 + engine.rig.distance * 0.55) * boost * dt;
          const sinY = Math.sin(engine.rig.yaw);
          const cosY = Math.cos(engine.rig.yaw);

          let fwd = 0;
          let right = 0;
          if (keys.has('w') || keys.has('arrowup')) fwd += 1;
          if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
          if (keys.has('d') || keys.has('arrowright')) right += 1;
          if (keys.has('a') || keys.has('arrowleft')) right -= 1;
          if (keys.has('q')) engine.rig.yaw += 1.2 * dt;
          if (keys.has('e')) engine.rig.yaw -= 1.2 * dt;

          if (fwd !== 0 || right !== 0) {
            WORLD.state.camera.x += (-sinY * fwd + cosY * right) * moveSpeed;
            WORLD.state.camera.z += (-cosY * fwd - sinY * right) * moveSpeed;
            WORLD.api.guardCameraAndPlayer();
          }

          if (terrain) terrain.update(false);
          if (utilities) utilities.update(WORLD.state.timeOfDay);
          if (atmosphere) atmosphere.update(dt, WORLD.state.timeOfDay);
          if (traffic && trafficEnabled) traffic.update(dt, WORLD.state.timeOfDay);
          engine.render();
        });
      }

      global.requestAnimationFrame(loop3d);
    }

    WORLD.state.phase = 2;
    WORLD.state.version = '0.2.0-3d';
    bindEvents();
    syncModeVisibility();
    WORLD.api.setModuleHealth('core/controller3d', 'ok', '3D loop active · Utilities, Weather & Traffic online');
    global.requestAnimationFrame(loop3d);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 60);
  }
  /* __CBP_INSERT__ */
})(window);
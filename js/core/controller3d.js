/**
 * Nepal World 3D — 3D Controller, Input & 2D/3D Mode Bridge (js/core/controller3d.js)
 * Phase 3 / 200+
 *
 * Connects engine3d, terrain3d, landmarks3d, roads3d, utilities3d, atmosphere3d,
 * traffic3d, bridges3d, cityDetails3d, and waterAnim3d into a smooth 60 FPS loop with:
 *   - Unlimited 3D zoom: 8m close street-level ↔ 12,000m full-Nepal orbital view
 *   - Desktop mouse drag/orbit/wheel + Android 1-finger pan & 2-finger pinch zoom
 *   - Keyboard WASD/Arrows pan, Q/E rotate, + / - zoom, 0 Full Nepal overview
 *   - Live Day/Night slider, Weather selector, Traffic toggle, Low/Medium/High quality
 *   - Instant 2D Atlas ↔ 3D World mode switch with shared camera state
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
    const btnZoomIn = el('btn-zoom-in');
    const btnZoomOut = el('btn-zoom-out');
    const btnZoomFull = el('btn-zoom-full');
    const zoomReadout = el('zoom-readout');

    if (!engine || !engine.ready) {
      if (btnMode) {
        btnMode.textContent = '2D Only';
        btnMode.disabled = true;
      }
      if (controls3d) controls3d.classList.add('hidden');
      return;
    }

    const ZOOM_MIN = typeof engine.ZOOM_MIN === 'number' ? engine.ZOOM_MIN : 8;
    const ZOOM_MAX = typeof engine.ZOOM_MAX === 'number' ? engine.ZOOM_MAX : 12000;

    // Phase 2 & Phase 3 World Subsystems
    const terrain = WORLD.terrain3dFactory ? WORLD.terrain3dFactory(engine) : null;
    if (WORLD.landmarks3dFactory) WORLD.landmarks3dFactory(engine);
    if (WORLD.roads3dFactory) WORLD.roads3dFactory(engine);
    const utilities = WORLD.utilities3dFactory ? WORLD.utilities3dFactory(engine) : null;
    const atmosphere = WORLD.atmosphere3dFactory ? WORLD.atmosphere3dFactory(engine) : null;
    const traffic = WORLD.traffic3dFactory ? WORLD.traffic3dFactory(engine) : null;
    const bridges = WORLD.bridges3dFactory ? WORLD.bridges3dFactory(engine) : null;
    const cityDetails = WORLD.cityDetails3dFactory ? WORLD.cityDetails3dFactory(engine) : null;
    const waterAnim = WORLD.waterAnim3dFactory ? WORLD.waterAnim3dFactory(engine) : null;
    if (terrain) terrain.update(true);

    // Start in 3D World mode by default
    let mode3d = true;
    let trafficEnabled = true;
    const keys = new Set();
    const activePointers = new Map();
    const touchState = {
      active: false,
      id: null,
      lastX: 0,
      lastY: 0,
      button: 0,
      pinchDist: 0,
    };

    function updateZoomReadout() {
      if (!zoomReadout) return;
      if (mode3d) {
        const d = Math.round(engine.rig.targetDistance);
        zoomReadout.textContent = d >= 1000 ? (d / 1000).toFixed(1) + 'km' : d + 'm';
      } else {
        zoomReadout.textContent = WORLD.state.camera.targetZoom.toFixed(2) + '×';
      }
    }

    function zoomInStep() {
      if (mode3d) {
        if (engine.zoomBy) {
          engine.zoomBy(0.76);
        } else {
          engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * 0.76, ZOOM_MIN, ZOOM_MAX);
        }
      } else {
        WORLD.state.camera.targetZoom = WORLD.api.clamp(WORLD.state.camera.targetZoom * 1.32, 0.02, 18.0);
      }
      updateZoomReadout();
    }

    function zoomOutStep() {
      if (mode3d) {
        if (engine.zoomBy) {
          engine.zoomBy(1.32);
        } else {
          engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * 1.32, ZOOM_MIN, ZOOM_MAX);
        }
      } else {
        WORLD.state.camera.targetZoom = WORLD.api.clamp(WORLD.state.camera.targetZoom * 0.76, 0.02, 18.0);
      }
      updateZoomReadout();
    }

    function zoomFullOverview() {
      if (mode3d) {
        if (engine.zoomFullNepal) {
          engine.zoomFullNepal();
        } else {
          WORLD.state.camera.x = 0;
          WORLD.state.camera.z = 0;
          engine.rig.yaw = 0;
          engine.rig.pitch = 1.28;
          engine.rig.targetDistance = 9800;
        }
        if (terrain) terrain.update(true);
      } else {
        WORLD.state.camera.x = 0;
        WORLD.state.camera.z = 0;
        WORLD.state.camera.targetZoom = 0.075;
      }
      updateZoomReadout();
    }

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
      updateZoomReadout();
    }

    function updateTimeReadout(h) {
      if (!timeReadout) return;
      const hrs = Math.floor(h) % 24;
      const mins = Math.round((h - Math.floor(h)) * 60) % 60;
      timeReadout.textContent = String(hrs).padStart(2, '0') + ':' + String(mins).padStart(2, '0');
    }

    function getPinchDistance() {
      const pts = Array.from(activePointers.values());
      if (pts.length < 2) return 0;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function bindEvents() {
      if (btnMode) {
        btnMode.addEventListener('click', function () {
          mode3d = !mode3d;
          syncModeVisibility();
        });
      }

      if (btnZoomIn) btnZoomIn.addEventListener('click', zoomInStep);
      if (btnZoomOut) btnZoomOut.addEventListener('click', zoomOutStep);
      if (btnZoomFull) btnZoomFull.addEventListener('click', zoomFullOverview);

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
          updateZoomReadout();
        });
      }

      global.addEventListener('keydown', function (e) {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
        const k = e.key.toLowerCase();
        keys.add(k);
        if (k === '+' || k === '=') zoomInStep();
        else if (k === '-' || k === '_') zoomOutStep();
        else if (k === '0') zoomFullOverview();
      });
      global.addEventListener('keyup', function (e) {
        keys.delete(e.key.toLowerCase());
      });

      const dom = engine.renderer.domElement;
      dom.addEventListener('contextmenu', function (e) { e.preventDefault(); });

      dom.addEventListener('pointerdown', function (e) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activePointers.size === 2) {
          touchState.pinchDist = getPinchDistance();
        } else {
          touchState.active = true;
          touchState.id = e.pointerId;
          touchState.lastX = e.clientX;
          touchState.lastY = e.clientY;
          touchState.button = e.button;
        }
        try { dom.setPointerCapture(e.pointerId); } catch (_) {}
      });

      dom.addEventListener('pointermove', function (e) {
        if (activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        // Two-finger pinch zoom (Android & touch laptops)
        if (activePointers.size >= 2) {
          const dist = getPinchDistance();
          if (touchState.pinchDist > 12 && dist > 12) {
            const ratio = touchState.pinchDist / dist;
            if (engine.zoomBy) {
              engine.zoomBy(ratio);
            } else {
              engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * ratio, ZOOM_MIN, ZOOM_MAX);
            }
            updateZoomReadout();
          }
          touchState.pinchDist = dist;
          return;
        }

        if (!touchState.active || e.pointerId !== touchState.id) return;
        const dx = e.clientX - touchState.lastX;
        const dy = e.clientY - touchState.lastY;
        touchState.lastX = e.clientX;
        touchState.lastY = e.clientY;

        if (touchState.button === 2 || e.shiftKey) {
          // Orbit camera
          engine.rig.yaw -= dx * 0.0065;
          engine.rig.pitch = WORLD.api.clamp(engine.rig.pitch + dy * 0.005, 0.08, 1.52);
        } else {
          // Pan along camera forward/right ground plane (scales smoothly at orbital zoom)
          const panSpeed = engine.rig.distance * 0.0022;
          const sinY = Math.sin(engine.rig.yaw);
          const cosY = Math.cos(engine.rig.yaw);
          WORLD.state.camera.x -= (dx * cosY + dy * sinY) * panSpeed;
          WORLD.state.camera.z -= (-dx * sinY + dy * cosY) * panSpeed;
          WORLD.api.guardCameraAndPlayer();
        }
      });

      const endPtr = function (e) {
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) {
          touchState.pinchDist = 0;
        }
        if (e.pointerId === touchState.id) {
          touchState.active = false;
          touchState.id = null;
        }
      };
      dom.addEventListener('pointerup', endPtr);
      dom.addEventListener('pointercancel', endPtr);

      // Unlocked smooth wheel zoom: 8m street close-up ↔ 12,000m full-Nepal orbital view
      dom.addEventListener(
        'wheel',
        function (e) {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.15 : 0.86;
          if (engine.zoomBy) {
            engine.zoomBy(factor);
          } else {
            engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * factor, ZOOM_MIN, ZOOM_MAX);
          }
          updateZoomReadout();
        },
        { passive: false }
      );

      // Update terrain when jumping to a city via Atlas / Fast Travel
      WORLD.hooks.on('camera:jumped', function () {
        if (terrain) terrain.update(true);
        updateZoomReadout();
      }, 'core/controller3d');
    }

    let lastNow = performance.now();
    function loop3d(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;

      if (mode3d && !WORLD.state.paused) {
        WORLD.api.safeExecute('core/controller3d', function () {
          // Keyboard camera movement relative to yaw
          const boost = keys.has('shift') ? 2.8 : 1.0;
          const moveSpeed = (200 + engine.rig.distance * 0.65) * boost * dt;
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
          if (cityDetails) cityDetails.update(dt);
          if (waterAnim) waterAnim.update(dt);
          engine.render();
        });
      }

      global.requestAnimationFrame(loop3d);
    }

    WORLD.state.phase = 3;
    WORLD.state.version = '0.3.0-3d';
    bindEvents();
    syncModeVisibility();
    const bridgeCount = bridges ? (bridges.getStats().highwayBridges + bridges.getStats().suspensionBridges) : 0;
    WORLD.api.setModuleHealth(
      'core/controller3d',
      'ok',
      'Phase 3 active · ' + bridgeCount + ' bridges · Chowks, Rivers & Lakes · Zoom ' + ZOOM_MIN + 'm–' + ZOOM_MAX + 'm'
    );
    global.requestAnimationFrame(loop3d);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // Allow bootstrap.js to finish first tick before mounting 3D scene
    setTimeout(init, 60);
  }
  /* __CBP_INSERT__ */
})(window);
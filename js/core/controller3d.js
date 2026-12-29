/**
 * Nepal World 3D — 3D Controller, Input, Phase 4 Systems & 2D/3D Mode Bridge
 * (js/core/controller3d.js)
 * Phase 4 Finale / 200+
 *
 * Connects Phase 2, Phase 3, and all 5 Phase 4 systems into one smooth 60 FPS loop:
 *   - Phase 2: engine3d, terrain3d, landmarks3d, roads3d, utilities3d, atmosphere3d, traffic3d
 *   - Phase 3: bridges3d, cityDetails3d, waterAnim3d
 *   - Phase 4: terracesAndFarms3d, switchbacksAndTunnels3d, villages3d,
 *              playerController3d (Playable Traveler), wildlifeAndNpcs3d
 *
 * Features:
 *   - Unlimited 3D zoom: 8m street close-up ↔ 12,000m full-Nepal orbital view
 *   - Seamless Explore Orbit Mode ↔ Playable Traveler Mode (F) + 1st/3rd Person (C)
 *   - Live Phase 4 HUD layer toggles: Farms, Tunnels, Villages, Wildlife/NPCs
 *   - Live player telemetry bar (heading, speed, elevation, stamina, nearest city/village)
 *   - Android virtual touch D-pad + Sprint + Jump + 2-finger pinch zoom
 *   - Zero-error Crash Shield health reporting across all active modules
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
    const layerBar = el('phase4-layer-bar');
    const playerHudBar = el('player-hud-bar');
    const touchPad = el('touch-dpad-wrap');
    const timeSlider = el('time-of-day-slider');
    const timeReadout = el('time-of-day-readout');
    const qualitySel = el('quality-select');
    const weatherSel = el('weather-select');
    const btnTraffic = el('btn-traffic-toggle');
    const btnZoomIn = el('btn-zoom-in');
    const btnZoomOut = el('btn-zoom-out');
    const btnZoomFull = el('btn-zoom-full');
    const zoomReadout = el('zoom-readout');

    // Phase 4 layer & avatar buttons
    const btnTerraces = el('btn-layer-terraces');
    const btnSwitchbacks = el('btn-layer-switchbacks');
    const btnVillages = el('btn-layer-villages');
    const btnWildlife = el('btn-layer-wildlife');
    const btnPlayerMode = el('btn-player-mode');
    const btnCameraView = el('btn-camera-view');

    // Player telemetry elements
    const pHeading = el('player-heading');
    const pSpeed = el('player-speed');
    const pElev = el('player-elev');
    const pStamina = el('player-stamina-fill');
    const pNearest = el('player-nearest');

    if (!engine || !engine.ready) {
      if (btnMode) {
        btnMode.textContent = '2D Only';
        btnMode.disabled = true;
      }
      if (controls3d) controls3d.classList.add('hidden');
      if (layerBar) layerBar.classList.add('hidden');
      return;
    }

    const ZOOM_MIN = typeof engine.ZOOM_MIN === 'number' ? engine.ZOOM_MIN : 8;
    const ZOOM_MAX = typeof engine.ZOOM_MAX === 'number' ? engine.ZOOM_MAX : 12000;
    const initialQuality = engine.getQuality ? engine.getQuality() : 'medium';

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

    // Phase 4 World, Village, Wildlife & Playable Traveler Subsystems
    const terraces = WORLD.terracesAndFarms3dFactory ? WORLD.terracesAndFarms3dFactory(engine) : null;
    const switchbacks = WORLD.switchbacksAndTunnels3dFactory ? WORLD.switchbacksAndTunnels3dFactory(engine) : null;
    const villages = WORLD.villages3dFactory
      ? WORLD.villages3dFactory({ THREE: engine.THREE, scene: engine.scene, quality: initialQuality })
      : null;
    const wildlife = WORLD.wildlifeAndNpcs3dFactory
      ? WORLD.wildlifeAndNpcs3dFactory({ engine: engine, THREE: engine.THREE, scene: engine.scene, quality: initialQuality })
      : null;
    const player = WORLD.playerController3dFactory
      ? WORLD.playerController3dFactory({
          engine: engine,
          THREE: engine.THREE,
          scene: engine.scene,
          camera: engine.camera,
          canvas: host3d,
        })
      : null;

    if (terrain) terrain.update(true);

    // State flags
    let mode3d = true;
    let trafficEnabled = true;
    let terracesVisible = true;
    let switchbacksVisible = true;
    let villagesVisible = true;
    let wildlifeVisible = true;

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

    function isPlayerMode() {
      return !!(mode3d && player && player.isPlayerActive && player.isPlayerActive());
    }

    function updateZoomReadout() {
      if (!zoomReadout) return;
      if (mode3d) {
        if (isPlayerMode()) {
          const ps = player.getPlayerState();
          zoomReadout.textContent = ps.view === 'first-person' ? '1st POV' : '3rd Cam';
        } else {
          const d = Math.round(engine.rig.targetDistance);
          zoomReadout.textContent = d >= 1000 ? (d / 1000).toFixed(1) + 'km' : d + 'm';
        }
      } else {
        zoomReadout.textContent = WORLD.state.camera.targetZoom.toFixed(2) + '×';
      }
    }

    function syncPlayerUI() {
      const active = isPlayerMode();
      if (playerHudBar) playerHudBar.classList.toggle('hidden', !active);
      if (touchPad) touchPad.classList.toggle('hidden', !active);
      if (btnPlayerMode) {
        btnPlayerMode.textContent = active ? 'Orbit (F)' : 'Walk (F)';
        btnPlayerMode.classList.toggle('active', active);
      }
      if (btnCameraView) {
        btnCameraView.disabled = !active;
        if (active && player) {
          const ps = player.getPlayerState();
          btnCameraView.textContent = ps.view === 'first-person' ? '3rd (C)' : '1st (C)';
        } else {
          btnCameraView.textContent = '1st/3rd (C)';
        }
      }
      updateZoomReadout();
    }

    function updatePlayerTelemetry(ps) {
      if (!ps) return;
      if (pHeading) pHeading.textContent = ps.heading || 'N';
      if (pSpeed) pSpeed.textContent = (ps.speed || 0).toFixed(1) + 'm/s' + (ps.wading ? ' ~' : '');
      if (pElev) pElev.textContent = (ps.elevationMeters || 0) + 'm';
      if (pStamina) pStamina.style.width = Math.max(0, Math.min(100, ps.stamina || 0)) + '%';
      if (pNearest) {
        if (ps.nearestVillage && ps.nearestVillage.distance < 190) {
          pNearest.textContent = ps.nearestVillage.name + ' (' + ps.nearestVillage.distance + 'm)';
        } else if (ps.nearestCity) {
          pNearest.textContent = ps.nearestCity.name + ' (' + ps.nearestCity.distance + 'm)';
        } else {
          pNearest.textContent = 'Wilderness';
        }
      }
    }

    function zoomInStep() {
      if (isPlayerMode()) return;
      if (mode3d) {
        if (engine.zoomBy) engine.zoomBy(0.76);
        else engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * 0.76, ZOOM_MIN, ZOOM_MAX);
      } else {
        WORLD.state.camera.targetZoom = WORLD.api.clamp(WORLD.state.camera.targetZoom * 1.32, 0.02, 18.0);
      }
      updateZoomReadout();
    }

    function zoomOutStep() {
      if (isPlayerMode()) return;
      if (mode3d) {
        if (engine.zoomBy) engine.zoomBy(1.32);
        else engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * 1.32, ZOOM_MIN, ZOOM_MAX);
      } else {
        WORLD.state.camera.targetZoom = WORLD.api.clamp(WORLD.state.camera.targetZoom * 0.76, 0.02, 18.0);
      }
      updateZoomReadout();
    }

    function zoomFullOverview() {
      if (isPlayerMode() && player) {
        player.setMode('orbit');
      }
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
      syncPlayerUI();
    }

    function syncModeVisibility() {
      if (host3d) host3d.classList.toggle('hidden', !mode3d);
      if (canvas2d) canvas2d.classList.toggle('hidden', mode3d);
      if (controls3d) controls3d.classList.toggle('hidden', !mode3d);
      if (layerBar) layerBar.classList.toggle('hidden', !mode3d);
      if (btnMode) btnMode.textContent = mode3d ? '2D Atlas' : '3D World';
      WORLD.state.mode = mode3d ? '3d' : '2d';
      if (!mode3d && player && player.isPlayerActive()) {
        player.setMode('orbit');
      }
      if (mode3d) {
        engine.resize();
        if (terrain) terrain.update(true);
      }
      syncPlayerUI();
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

    function bindTouchHold(buttonEl, onPress, onRelease) {
      if (!buttonEl) return;
      const start = function (e) {
        e.preventDefault();
        e.stopPropagation();
        onPress();
      };
      const end = function (e) {
        e.preventDefault();
        e.stopPropagation();
        onRelease();
      };
      buttonEl.addEventListener('pointerdown', start);
      buttonEl.addEventListener('pointerup', end);
      buttonEl.addEventListener('pointercancel', end);
      buttonEl.addEventListener('pointerleave', end);
    }

    function bindLayerToggle(btn, label, sys, getter, setter) {
      if (!btn || !sys) return;
      btn.addEventListener('click', function () {
        const next = !getter();
        setter(next);
        if (typeof sys.setVisible === 'function') sys.setVisible(next);
        btn.textContent = label + ': ' + (next ? 'On' : 'Off');
        btn.classList.toggle('active', next);
      });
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
        qualitySel.value = initialQuality;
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

      // Phase 4 Layer Toggles
      bindLayerToggle(btnTerraces, 'Farms', terraces, function () { return terracesVisible; }, function (v) { terracesVisible = v; });
      bindLayerToggle(btnSwitchbacks, 'Tunnels', switchbacks, function () { return switchbacksVisible; }, function (v) { switchbacksVisible = v; });
      bindLayerToggle(btnVillages, 'Villages', villages, function () { return villagesVisible; }, function (v) { villagesVisible = v; });
      bindLayerToggle(btnWildlife, 'Wildlife', wildlife, function () { return wildlifeVisible; }, function (v) { wildlifeVisible = v; });

      // Phase 4 Playable Traveler Buttons
      if (btnPlayerMode && player) {
        btnPlayerMode.addEventListener('click', function () {
          if (!mode3d) {
            mode3d = true;
            syncModeVisibility();
          }
          player.toggleMode();
          syncPlayerUI();
        });
      }

      if (btnCameraView && player) {
        btnCameraView.addEventListener('click', function () {
          if (isPlayerMode()) {
            player.toggleCameraView();
            syncPlayerUI();
          }
        });
      }

      // Android Virtual Touch D-Pad + Sprint + Jump
      if (player) {
        bindTouchHold(el('btn-touch-up'), function () { player.setVirtualInput({ moveY: 1 }); }, function () { player.setVirtualInput({ moveY: 0 }); });
        bindTouchHold(el('btn-touch-down'), function () { player.setVirtualInput({ moveY: -1 }); }, function () { player.setVirtualInput({ moveY: 0 }); });
        bindTouchHold(el('btn-touch-left'), function () { player.setVirtualInput({ moveX: -1 }); }, function () { player.setVirtualInput({ moveX: 0 }); });
        bindTouchHold(el('btn-touch-right'), function () { player.setVirtualInput({ moveX: 1 }); }, function () { player.setVirtualInput({ moveX: 0 }); });
        bindTouchHold(el('btn-touch-sprint'), function () { player.setVirtualInput({ sprint: true }); }, function () { player.setVirtualInput({ sprint: false }); });
        bindTouchHold(el('btn-touch-jump'), function () { player.setVirtualInput({ jump: true }); }, function () { player.setVirtualInput({ jump: false }); });
      }

      const btnResetCam = el('btn-reset-cam');
      if (btnResetCam) {
        btnResetCam.addEventListener('click', function () {
          if (isPlayerMode() && player) {
            player.setMode('orbit');
          }
          engine.resetView();
          syncPlayerUI();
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
        if (isPlayerMode()) return;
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
        if (isPlayerMode()) return;
        if (activePointers.has(e.pointerId)) {
          activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        if (activePointers.size >= 2) {
          const dist = getPinchDistance();
          if (touchState.pinchDist > 12 && dist > 12) {
            const ratio = touchState.pinchDist / dist;
            if (engine.zoomBy) engine.zoomBy(ratio);
            else engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * ratio, ZOOM_MIN, ZOOM_MAX);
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
          engine.rig.yaw -= dx * 0.0065;
          engine.rig.pitch = WORLD.api.clamp(engine.rig.pitch + dy * 0.005, 0.08, 1.52);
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
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) touchState.pinchDist = 0;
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
          if (isPlayerMode()) return;
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.15 : 0.86;
          if (engine.zoomBy) engine.zoomBy(factor);
          else engine.rig.targetDistance = WORLD.api.clamp(engine.rig.targetDistance * factor, ZOOM_MIN, ZOOM_MAX);
          updateZoomReadout();
        },
        { passive: false }
      );

      // Sync terrain & player when jumping via Atlas / Fast Travel
      WORLD.hooks.on('camera:jumped', function (payload) {
        if (isPlayerMode() && player && payload && typeof payload.x === 'number' && typeof payload.z === 'number') {
          player.teleportTo(payload.x, payload.z);
        }
        if (terrain) terrain.update(true);
        updateZoomReadout();
      }, 'core/controller3d');

      WORLD.hooks.on('player:modeChanged', syncPlayerUI, 'core/controller3d');
      WORLD.hooks.on('player:viewChanged', syncPlayerUI, 'core/controller3d');
      WORLD.hooks.on('player:moved', updatePlayerTelemetry, 'core/controller3d');
    }

    let lastNow = performance.now();
    function loop3d(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) * 0.001));
      lastNow = now;

      if (mode3d && !WORLD.state.paused) {
        WORLD.api.safeExecute('core/controller3d', function () {
          const playerActive = isPlayerMode();

          if (!playerActive) {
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
          } else {
            player.update(dt);
          }

          if (terrain) terrain.update(false);
          if (utilities) utilities.update(WORLD.state.timeOfDay);
          if (atmosphere) atmosphere.update(dt, WORLD.state.timeOfDay);
          if (traffic && trafficEnabled) traffic.update(dt, WORLD.state.timeOfDay);
          if (cityDetails) cityDetails.update(dt);
          if (waterAnim) waterAnim.update(dt);
          if (switchbacks && typeof switchbacks.update === 'function') switchbacks.update(dt);
          if (villages && typeof villages.update === 'function') villages.update(dt);
          if (wildlife && typeof wildlife.update === 'function') wildlife.update(dt);

          if (playerActive && engine.renderer && engine.scene && engine.camera) {
            engine.renderer.render(engine.scene, engine.camera);
          } else {
            engine.render();
          }
        });
      }

      global.requestAnimationFrame(loop3d);
    }

    WORLD.state.phase = 4;
    WORLD.state.version = '0.4.0-3d';
    bindEvents();
    syncModeVisibility();

    const bridgeCount = bridges ? (bridges.getStats().highwayBridges + bridges.getStats().suspensionBridges) : 0;
    const villageCount = villages ? villages.getStats().villages : 0;
    const npcCount = wildlife ? wildlife.getStats().npcs : 0;

    WORLD.api.setModuleHealth(
      'core/controller3d',
      'ok',
      'Phase 4 active · ' + bridgeCount + ' bridges · ' + villageCount + ' villages · ' + npcCount + ' NPCs · Playable Avatar'
    );
    global.requestAnimationFrame(loop3d);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 60);
  }
  /* __CBP_INSERT__ */
})(window);
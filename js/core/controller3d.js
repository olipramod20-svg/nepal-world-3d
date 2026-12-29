/**
 * Nepal World 3D — Master 3D Controller, Phase 5 HUD & Game Loop
 * (js/core/controller3d.js)
 * Phase 5 Finale / 200+
 *
 * Connects Phases 2, 3, 4, and all 4 new Phase 5 systems into one 60 FPS loop:
 *   - Phase 2: engine3d, terrain3d, landmarks3d, roads3d, utilities3d,
 *              atmosphere3d, traffic3d
 *   - Phase 3: bridges3d, cityDetails3d, waterAnim3d
 *   - Phase 4: terracesAndFarms3d, switchbacksAndTunnels3d, villages3d,
 *              playerController3d (Playable Traveler), wildlifeAndNpcs3d
 *   - Phase 5: soundscape3d (Procedural Web Audio),
 *              interiorsAndTeaShops3d (Teahouses, Dhabas & Shrines),
 *              trekQuests3d (7 Nepal Trek Circuits & Stamp Passport),
 *              saveAndSettings3d (Autosave, Slots, Presets & JSON Backup)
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

  function formatCoord(v) {
    return Math.round(Number(v) || 0);
  }

  function formatTimeLabel(hours) {
    const h = ((Number(hours) % 24) + 24) % 24;
    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60);
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
    const btnResetCam = el('btn-reset-cam');
    const btnZoomIn = el('btn-zoom-in');
    const btnZoomOut = el('btn-zoom-out');
    const btnZoomFull = el('btn-zoom-full');
    const zoomReadout = el('zoom-readout');

    // Phase 4 HUD controls
    const btnTerraces = el('btn-layer-terraces');
    const btnSwitchbacks = el('btn-layer-switchbacks');
    const btnVillages = el('btn-layer-villages');
    const btnWildlife = el('btn-layer-wildlife');
    const btnPlayerMode = el('btn-player-mode');
    const btnCameraView = el('btn-camera-view');
    const pHeading = el('player-heading');
    const pSpeed = el('player-speed');
    const pElev = el('player-elev');
    const pStamina = el('player-stamina-fill');
    const pNearest = el('player-nearest');

    // Phase 5 HUD controls
    const btnAudioMute = el('btn-audio-mute');
    const audioVolSlider = el('audio-volume-slider');
    const btnLayerInteriors = el('btn-layer-interiors');
    const btnLayerTreks = el('btn-layer-treks');
    const btnPassport = el('btn-passport');
    const btnQuickSave = el('btn-quick-save');
    const interactPrompt = el('interact-prompt');
    const interactPromptText = el('interact-prompt-text');
    const trekTracker = el('trek-tracker-pill');
    const trekTitleEl = el('trek-tracker-title');
    const trekStopEl = el('trek-tracker-stop');
    const trekMetaEl = el('trek-tracker-meta');
    const toastWrap = el('toast-banner');

    // Phase 5 Passport & Save/Settings Drawer
    const passportModal = el('passport-modal');
    const btnClosePassport = el('btn-close-passport');
    const tabBtnTreks = el('tab-btn-treks');
    const tabBtnStamps = el('tab-btn-stamps');
    const tabBtnSave = el('tab-btn-save');
    const panelTreks = el('panel-treks');
    const panelStamps = el('panel-stamps');
    const panelSave = el('panel-save');
    const passportRankBadge = el('passport-rank-badge');
    const passportRankTitle = el('passport-rank-title');
    const passportXpText = el('passport-xp-text');
    const passportXpFill = el('passport-xp-fill');
    const trekListEl = el('trek-list-container');
    const stampListEl = el('stamp-list-container');
    const saveSummaryEl = el('save-summary-text');
    const saveSlotsEl = el('save-slots-container');
    const presetRowEl = el('preset-buttons-row');
    const btnSaveNow = el('btn-save-now');
    const btnExportSave = el('btn-export-save');
    const inputImportSave = el('input-import-save');
    const btnResetSave = el('btn-reset-save');

    // Android touch controls
    const btnTouchUp = el('btn-touch-up');
    const btnTouchDown = el('btn-touch-down');
    const btnTouchLeft = el('btn-touch-left');
    const btnTouchRight = el('btn-touch-right');
    const btnTouchSprint = el('btn-touch-sprint');
    const btnTouchJump = el('btn-touch-jump');
    const btnTouchInteract = el('btn-touch-interact');

    if (!engine || !engine.ready) {
      if (btnMode) {
        btnMode.textContent = '2D Only';
        btnMode.disabled = true;
      }
      if (controls3d) controls3d.classList.add('hidden');
      if (layerBar) layerBar.classList.add('hidden');
      if (trekTracker) trekTracker.classList.add('hidden');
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

    // Phase 4 Subsystems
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

    // Phase 5 Subsystems (Audio, Stopover Interiors, Trek Quests, Save/Settings)
    const soundscape = WORLD.soundscape3dFactory
      ? WORLD.soundscape3dFactory({ engine: engine })
      : null;
    const interiors = WORLD.interiorsAndTeaShops3dFactory
      ? WORLD.interiorsAndTeaShops3dFactory({ engine: engine, THREE: engine.THREE, scene: engine.scene, quality: initialQuality })
      : null;
    const treks = WORLD.trekQuests3dFactory
      ? WORLD.trekQuests3dFactory({ engine: engine, THREE: engine.THREE, scene: engine.scene })
      : null;
    const saveSys = WORLD.saveAndSettings3dFactory
      ? WORLD.saveAndSettings3dFactory({ autoLoad: true })
      : null;

    if (terrain) terrain.update(true);

    // Three.js r128 guard: prevent shared materials between colored and uncolored
    // InstancedMeshes (fixes "Cannot read properties of null (reading 'isInterleavedBufferAttribute')")
    // and hide any mesh with a null buffer attribute.
    function sanitizeSceneForR128(sceneObj) {
      if (!sceneObj || typeof sceneObj.traverse !== 'function') return { fixedMaterials: 0, hiddenMeshes: 0 };
      const coloredMatUuids = new Set();
      const uncoloredInstanced = [];
      let fixedMaterials = 0;
      let hiddenMeshes = 0;

      sceneObj.traverse(function (obj) {
        if (!obj || !obj.visible) return;
        const geo = obj.geometry;
        if (geo && geo.attributes) {
          const keys = Object.keys(geo.attributes);
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (geo.attributes[k] === null) {
              delete geo.attributes[k];
              hiddenMeshes++;
            }
          }
          if (!geo.attributes.position && (obj.isMesh || obj.isLine || obj.isPoints)) {
            obj.visible = false;
            hiddenMeshes++;
            return;
          }
        }
        if (obj.isInstancedMesh && obj.material && !Array.isArray(obj.material)) {
          if (obj.instanceColor) {
            coloredMatUuids.add(obj.material.uuid);
          } else {
            uncoloredInstanced.push(obj);
          }
        }
      });

      for (let i = 0; i < uncoloredInstanced.length; i++) {
        const mesh = uncoloredInstanced[i];
        if (mesh.material && coloredMatUuids.has(mesh.material.uuid) && typeof mesh.material.clone === 'function') {
          mesh.material = mesh.material.clone();
          mesh.material.needsUpdate = true;
          fixedMaterials++;
        }
      }
      return { fixedMaterials: fixedMaterials, hiddenMeshes: hiddenMeshes };
    }

    // State flags
    let mode3d = true;
    let trafficEnabled = true;
    let terracesVisible = true;
    let switchbacksVisible = true;
    let villagesVisible = true;
    let wildlifeVisible = true;
    let interiorsVisible = true;
    let treksVisible = true;
    let lastTime = performance.now();
    let hudTimer = 0;
    let toastTimer = null;
    let currentNearestInteractable = null;

    const keys = new Set();
    const touchState = { up: false, down: false, left: false, right: false, sprint: false, jump: false };

    function isPlayerMode() {
      return !!(player && typeof player.isPlayerActive === 'function' && player.isPlayerActive());
    }

    function getFocusXZ() {
      if (isPlayerMode() && player && typeof player.getPlayerState === 'function') {
        const ps = player.getPlayerState();
        if (ps && Number.isFinite(ps.x) && Number.isFinite(ps.z)) return { x: ps.x, z: ps.z };
      }
      return { x: WORLD.state.camera.x, z: WORLD.state.camera.z };
    }

    function showToast(msg, durationMs) {
      if (!toastWrap || !msg) return;
      toastWrap.textContent = msg;
      toastWrap.classList.remove('hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toastWrap.classList.add('hidden');
      }, durationMs || 3200);
    }

    function unlockAudioOnce() {
      if (soundscape && typeof soundscape.unlock === 'function') {
        soundscape.unlock();
      }
    }

    function syncAudioUI() {
      if (!soundscape || typeof soundscape.getState !== 'function') return;
      const st = soundscape.getState();
      if (btnAudioMute) {
        btnAudioMute.textContent = st.muted ? 'Audio: Off (M)' : 'Audio: On (M)';
        btnAudioMute.classList.toggle('active', !st.muted);
      }
      if (audioVolSlider && Number.isFinite(st.masterVolume)) {
        audioVolSlider.value = String(Math.round(st.masterVolume * 100));
      }
    }

    function syncLayerButton(btn, label, active) {
      if (!btn) return;
      btn.textContent = label + ': ' + (active ? 'On' : 'Off');
      btn.classList.toggle('active', !!active);
    }

    function syncAllLayerButtons() {
      syncLayerButton(btnTraffic, 'Traffic', trafficEnabled);
      syncLayerButton(btnTerraces, 'Farms', terracesVisible);
      syncLayerButton(btnSwitchbacks, 'Tunnels', switchbacksVisible);
      syncLayerButton(btnVillages, 'Villages', villagesVisible);
      syncLayerButton(btnWildlife, 'Wildlife', wildlifeVisible);
      syncLayerButton(btnLayerInteriors, 'Tea/Shrines', interiorsVisible);
      syncLayerButton(btnLayerTreks, 'Treks', treksVisible);
    }

    function syncModeVisibility() {
      const pActive = isPlayerMode();
      if (host3d) host3d.classList.toggle('hidden', !mode3d);
      if (canvas2d) canvas2d.classList.toggle('hidden', mode3d);
      if (controls3d) controls3d.classList.toggle('hidden', !mode3d);
      if (layerBar) layerBar.classList.toggle('hidden', !mode3d);
      if (playerHudBar) playerHudBar.classList.toggle('hidden', !(mode3d && pActive));
      if (touchPad) touchPad.classList.toggle('hidden', !(mode3d && pActive));
      if (trekTracker) trekTracker.classList.toggle('hidden', !(mode3d && treksVisible));
      if (btnMode) btnMode.textContent = mode3d ? '2D Atlas' : '3D World';
      if (btnPlayerMode) {
        btnPlayerMode.textContent = pActive ? 'Orbit (F)' : 'Walk (F)';
        btnPlayerMode.classList.toggle('active', pActive);
      }
      if (btnCameraView) {
        btnCameraView.disabled = !pActive;
        if (player && typeof player.getPlayerState === 'function') {
          const ps = player.getPlayerState();
          btnCameraView.textContent = ps.view === 'first-person' ? '3rd (C)' : '1st (C)';
        }
      }
      if (WORLD.state) WORLD.state.mode = mode3d ? '3d' : '2d';
    }

    function updateZoomReadout() {
      if (!zoomReadout) return;
      if (!mode3d) {
        const z = WORLD.state.camera.zoom || 0.34;
        zoomReadout.textContent = z.toFixed(2) + 'x';
      } else if (isPlayerMode() && player) {
        const ps = player.getPlayerState();
        zoomReadout.textContent = ps.view === 'first-person' ? '1st POV' : '3rd Cam';
      } else {
        const dist = engine.rig && typeof engine.rig.distance === 'number' ? engine.rig.distance : 280;
        zoomReadout.textContent = dist >= 1000 ? (dist / 1000).toFixed(1) + 'km' : Math.round(dist) + 'm';
      }
    }

    function zoomInStep() {
      if (mode3d && engine.rig && !isPlayerMode()) {
        if (typeof engine.zoomBy === 'function') engine.zoomBy(0.76);
        else engine.rig.targetDistance = Math.max(ZOOM_MIN, (engine.rig.targetDistance || 280) * 0.76);
      } else if (!mode3d) {
        WORLD.state.camera.targetZoom = Math.min(18, (WORLD.state.camera.targetZoom || 0.34) * 1.35);
      }
      updateZoomReadout();
    }

    function zoomOutStep() {
      if (mode3d && engine.rig && !isPlayerMode()) {
        if (typeof engine.zoomBy === 'function') engine.zoomBy(1.32);
        else engine.rig.targetDistance = Math.min(ZOOM_MAX, (engine.rig.targetDistance || 280) * 1.32);
      } else if (!mode3d) {
        WORLD.state.camera.targetZoom = Math.max(0.02, (WORLD.state.camera.targetZoom || 0.34) * 0.74);
      }
      updateZoomReadout();
    }

    function zoomFullOverview() {
      if (mode3d && engine.rig) {
        if (isPlayerMode() && player) player.setMode('orbit');
        WORLD.state.camera.x = 0;
        WORLD.state.camera.z = 0;
        if (typeof engine.zoomFullNepal === 'function') {
          engine.zoomFullNepal();
        } else {
          engine.rig.targetDistance = 5200;
          engine.rig.pitch = 1.05;
        }
      } else {
        WORLD.state.camera.x = 0;
        WORLD.state.camera.z = 0;
        WORLD.state.camera.targetZoom = 0.08;
      }
      syncModeVisibility();
      updateZoomReadout();
    }

    function resetCamera() {
      if (isPlayerMode() && player) player.setMode('orbit');
      WORLD.state.camera.x = 1120;
      WORLD.state.camera.z = 380;
      if (engine.rig) {
        if (typeof engine.resetCamera === 'function') {
          engine.resetCamera();
        } else {
          engine.rig.yaw = 0.35;
          engine.rig.pitch = 0.46;
          engine.rig.targetDistance = 280;
        }
      }
      syncModeVisibility();
      updateZoomReadout();
      showToast('Camera returned to Kathmandu Valley');
    }

    function triggerInteract() {
      if (!interiors || typeof interiors.interact !== 'function') return;
      unlockAudioOnce();
      const fp = getFocusXZ();
      const res = interiors.interact(null, { advanceTime: true });
      if (res && res.ok) {
        showToast(res.message, 3800);
        if (timeSlider && WORLD.state && Number.isFinite(WORLD.state.timeOfDay)) {
          timeSlider.value = String(WORLD.state.timeOfDay);
          if (timeReadout) timeReadout.textContent = formatTimeLabel(WORLD.state.timeOfDay);
        }
        renderPassportIfOpen();
      } else {
        const nearest = interiors.findNearestInteractable(fp.x, fp.z, 250);
        if (nearest) {
          showToast('Move closer to ' + nearest.label + ' (' + Math.round(nearest.dist) + 'm away)');
        }
      }
    }

    function updatePlayerAndWorldHUD() {
      const fp = getFocusXZ();
      if (isPlayerMode() && player) {
        const ps = player.getPlayerState();
        if (pHeading) {
          const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
          const deg = (((-ps.heading * 180) / Math.PI) % 360 + 360) % 360;
          pHeading.textContent = dirs[Math.round(deg / 45) % 8];
        }
        if (pSpeed) pSpeed.textContent = (ps.speed || 0).toFixed(1) + 'm/s';
        if (pElev) pElev.textContent = Math.round(ps.elevation || ps.y || 0) + 'm';
        if (pStamina) pStamina.style.width = Math.round((ps.stamina || 0) * 100) + '%';
        if (pNearest) pNearest.textContent = ps.nearestPlace || ps.nearestCity || 'Nepal';
      }

      // Phase 5B: Proximity [E] Interact prompt
      if (interiors && interactPrompt && interactPromptText) {
        currentNearestInteractable = interiors.findNearestInteractable(fp.x, fp.z, 13.5);
        if (mode3d && currentNearestInteractable && interiorsVisible) {
          interactPromptText.textContent = currentNearestInteractable.prompt;
          interactPrompt.classList.remove('hidden');
          if (btnTouchInteract) btnTouchInteract.classList.remove('hidden');
        } else {
          interactPrompt.classList.add('hidden');
          if (btnTouchInteract) btnTouchInteract.classList.add('hidden');
        }
      }

      // Phase 5C: Live Trek Tracker Pill
      if (treks && trekTracker && treksVisible && mode3d) {
        const cp = treks.getActiveCheckpoint(fp.x, fp.z);
        if (cp) {
          trekTracker.classList.remove('hidden');
          if (trekTitleEl) trekTitleEl.textContent = cp.trekTitle + ' (' + (cp.stepIndex + 1) + '/' + cp.totalSteps + ')';
          if (trekStopEl) trekStopEl.textContent = cp.label;
          if (trekMetaEl) trekMetaEl.textContent = cp.cardinal + ' ' + cp.dist + 'm · ~' + cp.etaSeconds + 's';
        } else {
          const sum = treks.getSummary();
          if (trekTitleEl) trekTitleEl.textContent = 'All Treks Complete!';
          if (trekStopEl) trekStopEl.textContent = sum.rank.title + ' · ' + sum.xp + ' XP';
          if (trekMetaEl) trekMetaEl.textContent = sum.stampCount + '/' + sum.totalPossibleStamps + ' stamps';
        }
      }

      const coordsEl = el('hud-coords');
      if (coordsEl) coordsEl.textContent = formatCoord(fp.x) + ', ' + formatCoord(fp.z);
      updateZoomReadout();
    }

    function setActivePassportTab(tab) {
      const isTreks = tab === 'treks';
      const isStamps = tab === 'stamps';
      const isSave = tab === 'save';
      if (tabBtnTreks) tabBtnTreks.classList.toggle('active', isTreks);
      if (tabBtnStamps) tabBtnStamps.classList.toggle('active', isStamps);
      if (tabBtnSave) tabBtnSave.classList.toggle('active', isSave);
      if (panelTreks) panelTreks.classList.toggle('hidden', !isTreks);
      if (panelStamps) panelStamps.classList.toggle('hidden', !isStamps);
      if (panelSave) panelSave.classList.toggle('hidden', !isSave);
      renderPassportDrawer();
    }

    function renderPassportDrawer() {
      if (!passportModal || passportModal.classList.contains('hidden')) return;

      if (treks) {
        const sum = treks.getSummary();
        if (passportRankBadge) passportRankBadge.textContent = sum.rank.badge;
        if (passportRankTitle) passportRankTitle.textContent = sum.rank.title;
        if (passportXpText) passportXpText.textContent = sum.xp + ' XP · ' + sum.completedTreks + '/' + sum.totalTreks + ' Treks';
        if (passportXpFill) passportXpFill.style.width = Math.round(sum.rank.progress * 100) + '%';

        if (trekListEl) {
          const allTreks = treks.getTreks();
          trekListEl.innerHTML = allTreks.map(function (t) {
            const status = t.completed
              ? '<span class="pill green">Completed</span>'
              : (t.active ? '<span class="pill gold">Active</span>' : '<span class="pill cyan">' + escapeHtml(t.difficulty) + '</span>');
            return (
              '<div class="trek-card">' +
                '<div class="trek-card-head">' +
                  '<strong>' + escapeHtml(t.title) + '</strong>' +
                  status +
                '</div>' +
                '<p class="trek-card-desc">' + escapeHtml(t.summary) + '</p>' +
                '<div class="trek-card-foot">' +
                  '<span>' + escapeHtml(t.region) + ' · ' + t.stepIndex + '/' + t.totalSteps + ' stops · +' + t.rewardXp + ' XP</span>' +
                  '<div class="trek-card-btns">' +
                    '<button class="hud-btn" data-trek-go="' + escapeHtml(t.id) + '" type="button">Track</button>' +
                    '<button class="hud-btn primary" data-trek-tp="' + escapeHtml(t.id) + '" type="button">Go</button>' +
                  '</div>' +
                '</div>' +
              '</div>'
            );
          }).join('');

          trekListEl.querySelectorAll('[data-trek-go]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              treks.startTrek(btn.getAttribute('data-trek-go'), { teleport: false });
              renderPassportDrawer();
              showToast('Tracking trek: ' + btn.parentNode.parentNode.parentNode.querySelector('strong').textContent);
            });
          });
          trekListEl.querySelectorAll('[data-trek-tp]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              treks.startTrek(btn.getAttribute('data-trek-tp'), { teleport: true });
              passportModal.classList.add('hidden');
              syncModeVisibility();
              showToast('Teleported to trailhead!');
            });
          });
        }

        if (stampListEl) {
          const unlocked = treks.getStamps();
          const bonus = treks.getBonusStampCatalog();
          let html = unlocked.map(function (st) {
            return (
              '<div class="stamp-card unlocked">' +
                '<strong>' + escapeHtml(st.title) + '</strong>' +
                '<span>' + escapeHtml(st.category) + ' stamp</span>' +
              '</div>'
            );
          }).join('');
          html += bonus.filter(function (b) { return !b.unlocked; }).map(function (b) {
            return (
              '<div class="stamp-card locked">' +
                '<strong>' + escapeHtml(b.title) + '</strong>' +
                '<span>' + escapeHtml(b.desc) + ' (+' + b.xp + ' XP)</span>' +
              '</div>'
            );
          }).join('');
          stampListEl.innerHTML = html || '<p class="modal-sub">Complete treks and visit teahouses to earn stamps.</p>';
        }
      }

      if (saveSys) {
        if (saveSummaryEl) saveSummaryEl.textContent = saveSys.getSummaryText();
        if (presetRowEl) {
          const presets = saveSys.listPresets();
          presetRowEl.innerHTML = presets.map(function (p) {
            return '<button class="hud-btn" data-preset="' + escapeHtml(p.id) + '" type="button">' + escapeHtml(p.label) + '</button>';
          }).join('');
          presetRowEl.querySelectorAll('[data-preset]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              const res = saveSys.applyPreset(btn.getAttribute('data-preset'));
              if (res.ok) {
                syncSettingsToUI(res.settings);
                showToast('Applied preset: ' + res.label);
              }
            });
          });
        }
        if (saveSlotsEl) {
          const slots = saveSys.listSlots();
          saveSlotsEl.innerHTML = slots.map(function (s) {
            const meta = s.empty
              ? 'Empty backup slot'
              : (new Date(s.savedAt).toLocaleTimeString() + ' · ' + s.xp + ' XP · ' + s.visitedCount + ' stops');
            return (
              '<div class="slot-row">' +
                '<div><strong>' + escapeHtml(s.slotId.replace('_', ' ').toUpperCase()) + '</strong><span class="slot-meta">' + escapeHtml(meta) + '</span></div>' +
                '<div class="trek-card-btns">' +
                  '<button class="hud-btn" data-slot-save="' + escapeHtml(s.slotId) + '" type="button">Save</button>' +
                  '<button class="hud-btn primary" data-slot-load="' + escapeHtml(s.slotId) + '" type="button"' + (s.empty ? ' disabled' : '') + '>Load</button>' +
                '</div>' +
              '</div>'
            );
          }).join('');
          saveSlotsEl.querySelectorAll('[data-slot-save]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              const id = btn.getAttribute('data-slot-save');
              saveSys.saveToSlot(id);
              renderPassportDrawer();
              showToast('Saved backup to ' + id.replace('_', ' '));
            });
          });
          saveSlotsEl.querySelectorAll('[data-slot-load]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              const id = btn.getAttribute('data-slot-load');
              const res = saveSys.loadFromSlot(id);
              if (res.ok) {
                syncSettingsToUI(res.save.settings);
                syncModeVisibility();
                showToast('Loaded backup from ' + id.replace('_', ' '));
              }
            });
          });
        }
      }
    }

    function renderPassportIfOpen() {
      if (passportModal && !passportModal.classList.contains('hidden')) {
        renderPassportDrawer();
      }
    }

    function togglePassportModal(forceTab) {
      if (!passportModal) return;
      const opening = passportModal.classList.contains('hidden');
      if (opening || forceTab) {
        passportModal.classList.remove('hidden');
        setActivePassportTab(forceTab || 'treks');
      } else {
        passportModal.classList.add('hidden');
      }
    }

    function syncSettingsToUI(s) {
      if (!s) return;
      if (qualitySel && s.quality) qualitySel.value = s.quality;
      if (timeSlider && WORLD.state && Number.isFinite(WORLD.state.timeOfDay)) {
        timeSlider.value = String(WORLD.state.timeOfDay);
        if (timeReadout) timeReadout.textContent = formatTimeLabel(WORLD.state.timeOfDay);
      }
      if (weatherSel && WORLD.state && WORLD.state.weather) weatherSel.value = WORLD.state.weather;
      if (s.layers) {
        terracesVisible = !!s.layers.farms;
        switchbacksVisible = !!s.layers.tunnels;
        villagesVisible = !!s.layers.villages;
        wildlifeVisible = !!s.layers.wildlife;
        interiorsVisible = !!s.layers.interiors;
        treksVisible = !!s.layers.treks;
        trafficEnabled = !!s.layers.traffic;
        if (terraces && terraces.setVisible) terraces.setVisible(terracesVisible);
        if (switchbacks && switchbacks.setVisible) switchbacks.setVisible(switchbacksVisible);
        if (villages && villages.setVisible) villages.setVisible(villagesVisible);
        if (wildlife && wildlife.setVisible) wildlife.setVisible(wildlifeVisible);
        if (interiors && interiors.setVisible) interiors.setVisible(interiorsVisible);
        if (treks && treks.setVisible) treks.setVisible(treksVisible);
        if (traffic && traffic.setVisible) traffic.setVisible(trafficEnabled);
      }
      syncAllLayerButtons();
      syncAudioUI();
    }

    function pushLayerSetting(key, val) {
      if (saveSys) {
        const patch = { layers: {} };
        patch.layers[key] = !!val;
        saveSys.updateSettings(patch);
      }
    }

    function bindTouchHold(btn, field) {
      if (!btn) return;
      function setOn(e) {
        e.preventDefault();
        unlockAudioOnce();
        touchState[field] = true;
        pushVirtualInput();
      }
      function setOff(e) {
        if (e) e.preventDefault();
        touchState[field] = false;
        pushVirtualInput();
      }
      btn.addEventListener('pointerdown', setOn);
      btn.addEventListener('pointerup', setOff);
      btn.addEventListener('pointercancel', setOff);
      btn.addEventListener('pointerleave', setOff);
    }

    function pushVirtualInput() {
      if (!player || typeof player.setVirtualInput !== 'function') return;
      const moveX = (touchState.right ? 1 : 0) - (touchState.left ? 1 : 0);
      const moveY = (touchState.up ? 1 : 0) - (touchState.down ? 1 : 0);
      player.setVirtualInput({
        moveX: moveX,
        moveY: moveY,
        sprint: touchState.sprint,
        jump: touchState.jump,
      });
    }

    function bindEvents() {
      // Unlock Web Audio on first click/touch/key
      global.addEventListener('pointerdown', unlockAudioOnce, { once: true, passive: true });
      global.addEventListener('keydown', unlockAudioOnce, { once: true });

      if (btnMode) {
        btnMode.addEventListener('click', function () {
          mode3d = !mode3d;
          syncModeVisibility();
          updateZoomReadout();
        });
      }

      if (timeSlider) {
        timeSlider.addEventListener('input', function () {
          const val = parseFloat(timeSlider.value);
          WORLD.state.timeOfDay = val;
          if (timeReadout) timeReadout.textContent = formatTimeLabel(val);
          WORLD.hooks.emit('environment:timeChanged', { timeOfDay: val, source: 'hud' });
        });
      }

      if (weatherSel) {
        weatherSel.addEventListener('change', function () {
          WORLD.state.weather = weatherSel.value;
          WORLD.hooks.emit('atmosphere:weatherChanged', { weather: weatherSel.value, source: 'hud' });
          WORLD.hooks.emit('environment:weatherChanged', { weather: weatherSel.value, source: 'hud' });
        });
      }

      if (qualitySel) {
        qualitySel.addEventListener('change', function () {
          const q = qualitySel.value;
          if (engine.setQuality) engine.setQuality(q);
          WORLD.state.quality = q;
          WORLD.hooks.emit('engine3d:qualityChanged', { quality: q, source: 'hud' });
        });
      }

      if (btnTraffic) {
        btnTraffic.addEventListener('click', function () {
          trafficEnabled = !trafficEnabled;
          if (traffic && traffic.setVisible) traffic.setVisible(trafficEnabled);
          syncLayerButton(btnTraffic, 'Traffic', trafficEnabled);
          pushLayerSetting('traffic', trafficEnabled);
        });
      }

      if (btnTerraces) {
        btnTerraces.addEventListener('click', function () {
          terracesVisible = !terracesVisible;
          if (terraces && terraces.setVisible) terraces.setVisible(terracesVisible);
          syncLayerButton(btnTerraces, 'Farms', terracesVisible);
          pushLayerSetting('farms', terracesVisible);
        });
      }

      if (btnSwitchbacks) {
        btnSwitchbacks.addEventListener('click', function () {
          switchbacksVisible = !switchbacksVisible;
          if (switchbacks && switchbacks.setVisible) switchbacks.setVisible(switchbacksVisible);
          syncLayerButton(btnSwitchbacks, 'Tunnels', switchbacksVisible);
          pushLayerSetting('tunnels', switchbacksVisible);
        });
      }

      if (btnVillages) {
        btnVillages.addEventListener('click', function () {
          villagesVisible = !villagesVisible;
          if (villages && villages.setVisible) villages.setVisible(villagesVisible);
          syncLayerButton(btnVillages, 'Villages', villagesVisible);
          pushLayerSetting('villages', villagesVisible);
        });
      }

      if (btnWildlife) {
        btnWildlife.addEventListener('click', function () {
          wildlifeVisible = !wildlifeVisible;
          if (wildlife && wildlife.setVisible) wildlife.setVisible(wildlifeVisible);
          syncLayerButton(btnWildlife, 'Wildlife', wildlifeVisible);
          pushLayerSetting('wildlife', wildlifeVisible);
        });
      }

      if (btnLayerInteriors) {
        btnLayerInteriors.addEventListener('click', function () {
          interiorsVisible = !interiorsVisible;
          if (interiors && interiors.setVisible) interiors.setVisible(interiorsVisible);
          syncLayerButton(btnLayerInteriors, 'Tea/Shrines', interiorsVisible);
          pushLayerSetting('interiors', interiorsVisible);
        });
      }

      if (btnLayerTreks) {
        btnLayerTreks.addEventListener('click', function () {
          treksVisible = !treksVisible;
          if (treks && treks.setVisible) treks.setVisible(treksVisible);
          syncLayerButton(btnLayerTreks, 'Treks', treksVisible);
          syncModeVisibility();
          pushLayerSetting('treks', treksVisible);
        });
      }

      if (btnAudioMute && soundscape) {
        btnAudioMute.addEventListener('click', function () {
          unlockAudioOnce();
          soundscape.toggleMute();
          syncAudioUI();
        });
      }

      if (audioVolSlider && soundscape) {
        audioVolSlider.addEventListener('input', function () {
          unlockAudioOnce();
          soundscape.setMasterVolume(parseFloat(audioVolSlider.value) / 100);
          syncAudioUI();
        });
      }

      if (btnPlayerMode && player) {
        btnPlayerMode.addEventListener('click', function () {
          player.toggleMode();
          syncModeVisibility();
          updateZoomReadout();
        });
      }

      if (btnCameraView && player) {
        btnCameraView.addEventListener('click', function () {
          if (isPlayerMode()) player.toggleCameraView();
          syncModeVisibility();
          updateZoomReadout();
        });
      }

      // Mouse wheel zoom & drag-to-orbit on 3D canvas (Explore Orbit mode)
      if (host3d) {
        let dragOrbiting = false;
        let lastDragX = 0;
        let lastDragY = 0;
        host3d.addEventListener('wheel', function (e) {
          if (!mode3d || isPlayerMode()) return;
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.16 : 0.86;
          if (typeof engine.zoomBy === 'function') engine.zoomBy(factor);
          else if (engine.rig) {
            engine.rig.targetDistance = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (engine.rig.targetDistance || 280) * factor));
          }
          updateZoomReadout();
        }, { passive: false });

        host3d.addEventListener('pointerdown', function (e) {
          if (!mode3d || isPlayerMode() || e.button !== 0) return;
          dragOrbiting = true;
          lastDragX = e.clientX;
          lastDragY = e.clientY;
        });
        global.addEventListener('pointermove', function (e) {
          if (!dragOrbiting || !mode3d || isPlayerMode() || !engine.rig) return;
          const dx = e.clientX - lastDragX;
          const dy = e.clientY - lastDragY;
          lastDragX = e.clientX;
          lastDragY = e.clientY;
          engine.rig.yaw -= dx * 0.0055;
          engine.rig.pitch = Math.max(0.14, Math.min(1.48, (engine.rig.pitch || 0.46) + dy * 0.0045));
        });
        global.addEventListener('pointerup', function () { dragOrbiting = false; });
        global.addEventListener('pointercancel', function () { dragOrbiting = false; });
      }

      if (btnResetCam) btnResetCam.addEventListener('click', resetCamera);
      if (btnZoomIn) btnZoomIn.addEventListener('click', zoomInStep);
      if (btnZoomOut) btnZoomOut.addEventListener('click', zoomOutStep);
      if (btnZoomFull) btnZoomFull.addEventListener('click', zoomFullOverview);
      if (interactPrompt) interactPrompt.addEventListener('click', triggerInteract);
      if (trekTracker) trekTracker.addEventListener('click', function () { togglePassportModal('treks'); });
      if (btnPassport) btnPassport.addEventListener('click', function () { togglePassportModal('treks'); });
      if (btnClosePassport) btnClosePassport.addEventListener('click', function () {
        if (passportModal) passportModal.classList.add('hidden');
      });
      if (tabBtnTreks) tabBtnTreks.addEventListener('click', function () { setActivePassportTab('treks'); });
      if (tabBtnStamps) tabBtnStamps.addEventListener('click', function () { setActivePassportTab('stamps'); });
      if (tabBtnSave) tabBtnSave.addEventListener('click', function () { setActivePassportTab('save'); });

      if (btnQuickSave && saveSys) {
        btnQuickSave.addEventListener('click', function () {
          saveSys.saveNow('Quick Save');
          showToast('Game saved to browser storage!');
          renderPassportIfOpen();
        });
      }
      if (btnSaveNow && saveSys) {
        btnSaveNow.addEventListener('click', function () {
          saveSys.saveNow('Manual Save');
          showToast('Progress saved!');
          renderPassportDrawer();
        });
      }
      if (btnExportSave && saveSys) {
        btnExportSave.addEventListener('click', function () {
          const res = saveSys.downloadBackup();
          showToast(res.ok ? ('Exported ' + res.filename) : 'Export unavailable in this browser');
        });
      }
      if (inputImportSave && saveSys) {
        inputImportSave.addEventListener('change', function () {
          const file = inputImportSave.files && inputImportSave.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = function () {
            const text = String(reader.result || '');
            const check = saveSys.verifyEnvelope(text);
            if (!check.valid) {
              showToast('Invalid save file: ' + check.reason, 4200);
              return;
            }
            const res = saveSys.importJSON(text);
            if (res.ok) {
              syncSettingsToUI(res.save.settings);
              syncModeVisibility();
              renderPassportDrawer();
              showToast('Save imported! (' + check.playtime + ' · ' + check.xp + ' XP)');
            }
          };
          reader.readAsText(file);
        });
      }
      if (btnResetSave && saveSys) {
        btnResetSave.addEventListener('click', function () {
          if (global.confirm && !global.confirm('Reset saved trek progress and stopovers?')) return;
          saveSys.resetAll({ keepSettings: true });
          syncSettingsToUI(saveSys.getSettings());
          renderPassportDrawer();
          showToast('Progress reset to fresh journey.');
        });
      }

      // Keyboard controls
      global.addEventListener('keydown', function (e) {
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
        const k = e.key.toLowerCase();
        keys.add(k);

        if (k === '+' || k === '=') zoomInStep();
        else if (k === '-' || k === '_') zoomOutStep();
        else if (k === '0') zoomFullOverview();
        else if (k === 'm' && soundscape) {
          soundscape.toggleMute();
          syncAudioUI();
        } else if (k === 'e' && currentNearestInteractable && interiorsVisible) {
          triggerInteract();
        } else if (k === 'p') {
          togglePassportModal();
        } else if (k === 'k' && saveSys) {
          saveSys.saveNow('Quick Save');
          showToast('Quick-saved!');
        } else if (k === 't' && treks) {
          treksVisible = !treksVisible;
          treks.setVisible(treksVisible);
          syncLayerButton(btnLayerTreks, 'Treks', treksVisible);
          syncModeVisibility();
          pushLayerSetting('treks', treksVisible);
        } else if (k === 'escape' && passportModal && !passportModal.classList.contains('hidden')) {
          passportModal.classList.add('hidden');
        }
      });

      global.addEventListener('keyup', function (e) {
        keys.delete(e.key.toLowerCase());
      });

      // Android touch bindings
      bindTouchHold(btnTouchUp, 'up');
      bindTouchHold(btnTouchDown, 'down');
      bindTouchHold(btnTouchLeft, 'left');
      bindTouchHold(btnTouchRight, 'right');
      bindTouchHold(btnTouchSprint, 'sprint');
      bindTouchHold(btnTouchJump, 'jump');
      if (btnTouchInteract) btnTouchInteract.addEventListener('click', triggerInteract);

      // Cross-system hooks
      WORLD.hooks.on('player:modeChanged', function () {
        syncModeVisibility();
        updateZoomReadout();
      });
      WORLD.hooks.on('player:viewChanged', function () {
        syncModeVisibility();
        updateZoomReadout();
      });
      WORLD.hooks.on('treks:checkpointReached', function (payload) {
        if (!payload) return;
        const msg = payload.trekCompleted
          ? 'Trek Complete: ' + payload.trekTitle + ' (+' + payload.earnedXp + ' XP)!'
          : 'Reached ' + payload.stopLabel + ' (+' + payload.earnedXp + ' XP)';
        showToast(msg, 4200);
        renderPassportIfOpen();
      });
      WORLD.hooks.on('treks:stampUnlocked', function (payload) {
        if (payload && payload.stamp) {
          showToast('Stamp Unlocked: ' + payload.stamp.title + '!', 3800);
          renderPassportIfOpen();
        }
      });
      WORLD.hooks.on('interiors:ready', function () {
        sanitizeSceneForR128(engine.scene);
      });
      WORLD.hooks.on('villages:ready', function () {
        sanitizeSceneForR128(engine.scene);
      });
      WORLD.hooks.on('camera:jumped', function (payload) {
        if (isPlayerMode() && player && payload && typeof payload.x === 'number' && typeof payload.z === 'number') {
          player.teleportTo(payload.x, payload.z, { mode: 'player' });
        }
      });
    }

    // Master 60 FPS Loop
    function loop3d(now) {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0), 0.05);
      lastTime = now;

      if (mode3d && !WORLD.state.paused) {
        WORLD.api.safeExecute('controller3d.loop', function () {
          const playerActive = isPlayerMode();

          if (!playerActive && engine.rig) {
            const distScale = Math.max(0.45, Math.min(20, (engine.rig.distance || 280) / 180));
            const boost = keys.has('shift') ? 2.8 : 1.0;
            const moveSpeed = 140 * distScale * boost * dt;
            const sinY = Math.sin(engine.rig.yaw || 0);
            const cosY = Math.cos(engine.rig.yaw || 0);

            let fwd = 0;
            let right = 0;
            if (keys.has('w') || keys.has('arrowup')) fwd += 1;
            if (keys.has('s') || keys.has('arrowdown')) fwd -= 1;
            if (keys.has('d') || keys.has('arrowright')) right += 1;
            if (keys.has('a') || keys.has('arrowleft')) right -= 1;
            if (keys.has('q')) engine.rig.yaw += 1.2 * dt;
            if (keys.has('e') && !currentNearestInteractable) engine.rig.yaw -= 1.2 * dt;

            if (fwd !== 0 || right !== 0) {
              WORLD.state.camera.x += (-sinY * fwd + cosY * right) * moveSpeed;
              WORLD.state.camera.z += (-cosY * fwd - sinY * right) * moveSpeed;
              WORLD.api.guardCameraAndPlayer();
            }
          } else if (player) {
            player.update(dt);
          }

          const fp = getFocusXZ();
          if (terrain) terrain.update(false);
          if (utilities) utilities.update(WORLD.state.timeOfDay);
          if (atmosphere) atmosphere.update(dt, WORLD.state.timeOfDay);
          if (traffic && trafficEnabled) traffic.update(dt, WORLD.state.timeOfDay);
          if (cityDetails) cityDetails.update(dt);
          if (waterAnim) waterAnim.update(dt);
          if (switchbacks && typeof switchbacks.update === 'function') switchbacks.update(dt);
          if (villages && typeof villages.update === 'function') villages.update(dt);
          if (wildlife && typeof wildlife.update === 'function') wildlife.update(dt);

          // Phase 5 updates
          if (soundscape && typeof soundscape.update === 'function') soundscape.update(dt);
          if (interiors && typeof interiors.update === 'function') interiors.update(dt, fp.x, fp.z);
          if (treks && typeof treks.update === 'function') treks.update(dt, fp.x, fp.z);
          if (saveSys && typeof saveSys.update === 'function') saveSys.update(dt);

          hudTimer += dt;
          if (hudTimer >= 0.14) {
            hudTimer = 0;
            updatePlayerAndWorldHUD();
          }

          try {
            if (playerActive && engine.renderer && engine.scene && engine.camera) {
              engine.renderer.render(engine.scene, engine.camera);
            } else {
              engine.render();
            }
          } catch (renderErr) {
            const fixInfo = sanitizeSceneForR128(engine.scene);
            if (fixInfo.fixedMaterials > 0 || fixInfo.hiddenMeshes > 0) {
              if (playerActive && engine.renderer && engine.scene && engine.camera) {
                engine.renderer.render(engine.scene, engine.camera);
              } else {
                engine.render();
              }
            } else {
              throw renderErr;
            }
          }
        });
      }

      global.requestAnimationFrame(loop3d);
    }

    sanitizeSceneForR128(engine.scene);
    WORLD.state.phase = 5;
    WORLD.state.version = '0.5.0-3d';
    bindEvents();
    if (saveSys) syncSettingsToUI(saveSys.getSettings());
    else syncAllLayerButtons();
    syncAudioUI();
    syncModeVisibility();
    updatePlayerAndWorldHUD();

    const bridgeCount = bridges ? (bridges.getStats().highwayBridges + bridges.getStats().suspensionBridges) : 0;
    const villageCount = villages ? villages.getStats().villages : 0;
    const npcCount = wildlife ? wildlife.getStats().npcs : 0;
    const stopCount = interiors ? interiors.getStats().totalSites : 0;
    const trekCount = treks ? treks.getTreks().length : 0;

    WORLD.api.setModuleHealth(
      'core/controller3d',
      'ok',
      'Phase 5 active · ' + bridgeCount + ' bridges · ' + villageCount + ' villages · ' +
        npcCount + ' NPCs · ' + stopCount + ' tea/shrines · ' + trekCount + ' treks'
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
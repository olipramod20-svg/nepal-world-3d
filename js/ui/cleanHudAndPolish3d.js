/**
 * Nepal World 3D — Clean Minimal HUD Drawer, Stupa Polish & Camera Presets
 * (js/ui/cleanHudAndPolish3d.js) — Phase 7.b
 *
 * Solves viewport clutter and fixes visual polish issues seen live:
 *   1. Clean Minimal HUD Mode (ON by default):
 *        - Eliminates overlapping floating pill bars (e.g. 6.e over minimap,
 *          6.d over Fast Travel, 4 top rows eating 30% of the sky).
 *        - Groups all controls cleanly inside a sleek frosted-glass slide-out
 *          "Controls (Tab)" drawer with 4 crisp tabs:
 *            World · Layers · Physics/Drive · Camera/Visuals
 *        - Keeps only a tiny top-left location badge + bottom-right quick chip.
 *        - Press Tab to open/close drawer, Z for pure Cinema Mode, ? for Help.
 *   2. Hero Visual Polish Pass (fixes live screenshot artifacts):
 *        - Ensures sculpted Grand Stupa dome uses smooth lime stucco instead of
 *          heavy brick lines, and ensures the painted Buddha eyes harmika keeps
 *          its crisp golden face without being overwritten by brick masonry.
 *        - Hides duplicate boxy legacy stupa/pagoda silhouettes directly
 *          underneath hero sculpted monuments so zero Z-fighting/double-rings appear.
 *        - Softens excessive ambient fog haze at street distance while keeping
 *          crisp Himalayan aerial perspective on far peaks.
 *   3. 1-Tap Cinematic Camera Presets (keys 1-4):
 *        - 1: Street Level (eye-level immersive walk feel)
 *        - 2: Hero Orbit (dramatic low-angle showcase)
 *        - 3: Ridge Panorama (golden-hour wide Himalayan vista)
 *        - 4: Nepal Overview (clean aerial map view)
 *   4. 1-Tap PNG Screenshot Capture button straight from the WebGL canvas.
 *   5. Quick Shortcut Guide Modal (?) so every keybinding across Phases 1-7 is
 *      discoverable in one place without covering the 3D scene.
 *
 * Safety:
 *   - Uses WORLD.api.safeExecute exclusively (zero safeRun).
 *   - Never destroys DOM controls wired by earlier phases; safely relocates
 *     or toggles visibility so every button keeps all event listeners intact.
 *   - Fully responsive on desktop (1366x768+) and Android phones.
 */
(function (global) {
  'use strict';

  var WORLD = global.WORLD;
  if (!WORLD || !WORLD.api) {
    return;
  }

  var MODULE_ID = 'ui/cleanHudAndPolish3d';

  // -------------------------------------------------------------------------
  // State & Configuration
  // -------------------------------------------------------------------------
  var state = {
    cleanMode: true,
    drawerOpen: false,
    activeTab: 'world',
    helpOpen: false,
    minimapVisible: false,
    polishApplied: false,
    hiddenDuplicates: 0,
    fixedMaterials: 0,
    activePreset: 2,
    toastTimer: null,
  };

  var LEGACY_BAR_IDS = [
    'controls-3d-bar',
    'phase4-layer-bar',
    'phase6-pill-bar',
    'phase6b-bar',
    'phase6c-pill',
    'phase6d-bar',
    'phase6e-pill',
    'zoom-controls',
    'minimap-wrap',
    'hud-bottom-right',
    'trek-tracker-pill',
  ];

  var CAMERA_PRESETS = {
    1: { id: 1, name: 'Street Level', dist: 26, pitch: 0.16, fov: 60 },
    2: { id: 2, name: 'Hero Orbit', dist: 56, pitch: 0.28, fov: 56 },
    3: { id: 3, name: 'Ridge Panorama', dist: 165, pitch: 0.34, fov: 54 },
    4: { id: 4, name: 'Nepal Overview', dist: 920, pitch: 0.92, fov: 52 },
  };

  var SHORTCUT_GROUPS = [
    {
      title: 'Camera & Views',
      items: [
        ['1 / 2 / 3 / 4', 'Camera presets (Street, Hero, Ridge, Overview)'],
        ['+ / - / Wheel', 'Zoom in and out smoothly'],
        ['Drag Mouse', 'Orbit camera around focus point'],
        ['0', 'Full Nepal aerial overview'],
        ['Z', 'Pure Cinema / Photo Mode (hides all UI)'],
        ['Tab', 'Open / close Clean Controls Drawer'],
        ['?', 'Toggle this shortcuts guide'],
      ],
    },
    {
      title: 'Explore & Interact',
      items: [
        ['F', 'Toggle Walk / Explore traveler mode'],
        ['C', 'Switch 1st-person / 3rd-person POV'],
        ['WASD / Arrows', 'Walk, drive, or pan camera'],
        ['Shift / Space', 'Sprint / Jump (or Handbrake in vehicle)'],
        ['E', 'Interact with teahouses & shrines'],
        ['P', 'Open Trek Passport & Save modal'],
        ['K', 'Quick Save progress'],
        ['T', 'Toggle Trek Guide path'],
      ],
    },
    {
      title: 'Live World Systems',
      items: [
        ['O / U', 'Enter/exit vehicle · Cycle Jeep / Bus / Bike'],
        ['H / J', 'Vehicle headlights · Horn'],
        ['N', 'Cycle weather (Clear / Mist / Monsoon / Storm / Blizzard)'],
        ['G / L / V', 'Cycle festival · Launch sky lanterns · Toggle aviation'],
        ['B / X', 'Drop physics boulder · Toggle collider wireframes'],
        ['M', 'Mute / unmute procedural Web Audio'],
      ],
    },
  ];

  // -------------------------------------------------------------------------
  // Crisp Smooth Stucco & Crisp Buddha Eyes Rebuild Helpers
  // -------------------------------------------------------------------------
  function createCleanLimeStuccoTexture(THREE) {
    var size = 256;
    var c = global.document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#f6f2ea';
    ctx.fillRect(0, 0, size, size);

    // Gentle organic lime-wash cloudiness (NO harsh brick lines!)
    for (var i = 0; i < 420; i++) {
      var x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      var y = (Math.sin(i * 78.233) * 19534.1234) % 1;
      x = Math.abs(x) * size;
      y = Math.abs(y) * size;
      var r = 8 + (i % 19);
      var warm = i % 2 === 0 ? 'rgba(222, 210, 192, 0.09)' : 'rgba(255, 253, 248, 0.14)';
      ctx.fillStyle = warm;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Very soft vertical rainwater streaks near top edge
    for (var s = 0; s < 16; s++) {
      var sx = (s / 16) * size + (s % 3) * 5;
      var grad = ctx.createLinearGradient(0, 0, 0, size * 0.55);
      grad.addColorStop(0, 'rgba(180, 130, 50, 0.16)'); // subtle saffron wash
      grad.addColorStop(1, 'rgba(180, 130, 50, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx, 0, 6 + (s % 5), size * 0.55);
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createCleanGoldTexture(THREE) {
    var size = 128;
    var c = global.document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(0.5, '#eab308');
    grad.addColorStop(1, '#ca8a04');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine brushed metallic sheen
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    for (var y = 0; y < size; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // -------------------------------------------------------------------------
  // Visual Polish Pass (Fixes Double-Stupa Ring & Masonry-on-Dome Artifact)
  // -------------------------------------------------------------------------
  function runHeroVisualPolish(engine) {
    if (!engine || !engine.scene || !engine.THREE) return;
    var THREE = engine.THREE;
    var scene = engine.scene;
    var heroSys = WORLD.api.getSystem ? WORLD.api.getSystem('graphics/heroModels3d') : null;
    var anchors = heroSys && heroSys.getAnchors ? heroSys.getAnchors() : [];

    var limeTex = createCleanLimeStuccoTexture(THREE);
    var goldTex = createCleanGoldTexture(THREE);

    // 1. Clean up sculpted hero stupas (smooth whitewashed dome + clean gold)
    if (heroSys && heroSys.root) {
      heroSys.root.traverse(function (obj) {
        if (!obj.isMesh || !obj.material) return;
        var parentName = obj.parent ? String(obj.parent.name || '') : '';
        if (parentName.indexOf('grand-stupa') !== -1) {
          var mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (var i = 0; i < mats.length; i++) {
            var m = mats[i];
            if (!m || !m.isMeshStandardMaterial) continue;
            // Remove wrong masonry brick overlay if realismUpgrade applied it
            if (m.color && m.color.r > 0.85 && m.color.g > 0.85 && m.color.b > 0.82 && !m.map) {
              m.map = limeTex;
              m.bumpMap = null;
              m.roughness = 0.78;
              m.needsUpdate = true;
              state.fixedMaterials += 1;
            }
            // Also swap white dome if masonry got attached
            if (obj.geometry && obj.geometry.type === 'LatheGeometry' && m.color && m.color.r > 0.85 && m.color.g > 0.8 && m.color.b > 0.75) {
              m.map = limeTex;
              m.bumpMap = null;
              m.roughness = 0.72;
              m.metalness = 0.02;
              m.needsUpdate = true;
              state.fixedMaterials += 1;
            }
            // Ensure golden spire & saffron ring shine cleanly without brick lines
            if (obj.geometry && (obj.geometry.type === 'TorusGeometry' || obj.geometry.type === 'CylinderGeometry')) {
              if (m.metalness > 0.5) {
                m.map = goldTex;
                m.bumpMap = null;
                m.roughness = 0.24;
                m.metalness = 0.86;
                m.needsUpdate = true;
                state.fixedMaterials += 1;
              }
            }
          }
        }
      });
    }

    // 2. Hide legacy boxy landmarks directly overlapping sculpted hero monuments
    var lmGroup = engine.groups && engine.groups.landmarks ? engine.groups.landmarks : null;
    if (lmGroup && anchors.length > 0) {
      lmGroup.children.forEach(function (child) {
        if (!child || !child.position) return;
        for (var a = 0; a < anchors.length; a++) {
          var anc = anchors[a];
          var dx = child.position.x - anc.x;
          var dz = child.position.z - anc.z;
          if (dx * dx + dz * dz < 16 * 16) {
            child.visible = false;
            state.hiddenDuplicates += 1;
            break;
          }
        }
      });
    }

    // 3. Soften harsh horizon fog slightly so mid-ground looks crisp & airy
    if (scene.fog && scene.fog.isFog) {
      scene.fog.near = Math.max(scene.fog.near, 420);
      scene.fog.far = Math.max(scene.fog.far, 2600);
    }

    // 4. Clean up overly aggressive brick bump on distant white/gray buildings
    if (engine.groups && engine.groups.cities) {
      engine.groups.cities.traverse(function (obj) {
        if (!obj.isMesh || !obj.material || Array.isArray(obj.material)) return;
        if (obj.material.bumpScale && obj.material.bumpScale > 0.08) {
          obj.material.bumpScale = 0.06;
          obj.material.needsUpdate = true;
        }
      });
    }

    state.polishApplied = true;
  }

  // -------------------------------------------------------------------------
  // Clean Minimal UI Stylesheet
  // -------------------------------------------------------------------------
  function injectStyles() {
    if (global.document.getElementById('phase7b-clean-hud-style')) return;
    var style = global.document.createElement('style');
    style.id = 'phase7b-clean-hud-style';
    style.textContent = [
      '/* Phase 7.b — Clean Minimal HUD & Slide-Out Drawer */',
      'body.nw-clean-hud #controls-3d-bar,',
      'body.nw-clean-hud #phase4-layer-bar,',
      'body.nw-clean-hud #phase6-pill-bar,',
      'body.nw-clean-hud #phase6b-bar,',
      'body.nw-clean-hud #phase6c-pill,',
      'body.nw-clean-hud #phase6d-bar,',
      'body.nw-clean-hud #phase6e-pill,',
      'body.nw-clean-hud #zoom-controls,',
      'body.nw-clean-hud #hud-bottom-right,',
      'body.nw-clean-hud #trek-tracker-pill {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '  transform: translateY(8px);',
      '  transition: opacity 200ms ease, transform 200ms ease;',
      '}',
      'body.nw-clean-hud:not(.nw-show-minimap) #minimap-wrap {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '  transition: opacity 200ms ease;',
      '}',
      'body.nw-clean-hud #hud-top-left {',
      '  background: rgba(9, 15, 26, 0.56) !important;',
      '  backdrop-filter: blur(12px) !important;',
      '  -webkit-backdrop-filter: blur(12px) !important;',
      '  border: 1px solid rgba(255, 255, 255, 0.12) !important;',
      '  padding: 8px 12px !important;',
      '  border-radius: 12px !important;',
      '}',
      'body.nw-clean-hud #hud-top-right {',
      '  background: rgba(9, 15, 26, 0.56) !important;',
      '  backdrop-filter: blur(12px) !important;',
      '  -webkit-backdrop-filter: blur(12px) !important;',
      '  border: 1px solid rgba(255, 255, 255, 0.12) !important;',
      '  border-radius: 12px !important;',
      '  padding: 5px 7px !important;',
      '}',
      '/* Bottom-center sleek quick dock */',
      '#p7b-dock {',
      '  position: fixed;',
      '  bottom: 14px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  z-index: 60;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 6px 10px;',
      '  border-radius: 999px;',
      '  background: rgba(9, 15, 26, 0.68);',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  backdrop-filter: blur(14px);',
      '  -webkit-backdrop-filter: blur(14px);',
      '  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.36);',
      '  color: #f8fafc;',
      '  font: 600 12px/1 system-ui, -apple-system, sans-serif;',
      '  transition: opacity 220ms ease;',
      '}',
      'body.nw-cinema-mode #p7b-dock,',
      'body.nw-cinema-mode #p7b-drawer {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '}',
      '#p7b-dock button {',
      '  appearance: none;',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  background: rgba(255, 255, 255, 0.08);',
      '  color: #f8fafc;',
      '  padding: 6px 11px;',
      '  border-radius: 999px;',
      '  font: 600 11.5px/1 system-ui, -apple-system, sans-serif;',
      '  cursor: pointer;',
      '  white-space: nowrap;',
      '  transition: background 140ms ease, border-color 140ms ease;',
      '}',
      '#p7b-dock button:hover {',
      '  background: rgba(251, 191, 36, 0.22);',
      '  border-color: rgba(251, 191, 36, 0.55);',
      '}',
      '#p7b-dock button.primary {',
      '  background: rgba(245, 158, 11, 0.28);',
      '  border-color: rgba(251, 191, 36, 0.65);',
      '  color: #fef3c7;',
      '}',
      '#p7b-dock .p7b-sep {',
      '  width: 1px;',
      '  height: 16px;',
      '  background: rgba(255, 255, 255, 0.16);',
      '  margin: 0 2px;',
      '}',
      '/* Slide-out Drawer */',
      '#p7b-drawer {',
      '  position: fixed;',
      '  top: 66px;',
      '  right: 12px;',
      '  width: 316px;',
      '  max-width: calc(100vw - 24px);',
      '  max-height: calc(100vh - 140px);',
      '  z-index: 65;',
      '  display: flex;',
      '  flex-direction: column;',
      '  border-radius: 16px;',
      '  background: rgba(9, 15, 26, 0.86);',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  backdrop-filter: blur(18px);',
      '  -webkit-backdrop-filter: blur(18px);',
      '  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.48);',
      '  color: #f1f5f9;',
      '  font: 500 12px/1.4 system-ui, -apple-system, sans-serif;',
      '  overflow: hidden;',
      '  transform: translateX(340px);',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;',
      '}',
      '#p7b-drawer.open {',
      '  transform: translateX(0);',
      '  opacity: 1;',
      '  pointer-events: auto;',
      '}',
      '.p7b-head {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  padding: 12px 14px 10px;',
      '  border-bottom: 1px solid rgba(255, 255, 255, 0.10);',
      '}',
      '.p7b-head strong {',
      '  font-size: 13px;',
      '  color: #fef3c7;',
      '  letter-spacing: 0.01em;',
      '}',
      '.p7b-close {',
      '  appearance: none;',
      '  border: 1px solid rgba(255, 255, 255, 0.18);',
      '  background: rgba(255, 255, 255, 0.08);',
      '  color: #f8fafc;',
      '  width: 26px;',
      '  height: 26px;',
      '  border-radius: 8px;',
      '  cursor: pointer;',
      '  font-size: 14px;',
      '  line-height: 1;',
      '}',
      '.p7b-tabs {',
      '  display: grid;',
      '  grid-template-columns: repeat(4, 1fr);',
      '  gap: 4px;',
      '  padding: 8px 10px;',
      '  border-bottom: 1px solid rgba(255, 255, 255, 0.08);',
      '}',
      '.p7b-tab {',
      '  appearance: none;',
      '  border: 1px solid transparent;',
      '  background: transparent;',
      '  color: #94a3b8;',
      '  padding: 6px 4px;',
      '  border-radius: 8px;',
      '  font: 600 11px/1 system-ui, sans-serif;',
      '  cursor: pointer;',
      '}',
      '.p7b-tab.active {',
      '  background: rgba(245, 158, 11, 0.20);',
      '  border-color: rgba(251, 191, 36, 0.45);',
      '  color: #fef3c7;',
      '}',
      '.p7b-body {',
      '  padding: 12px 14px;',
      '  overflow-y: auto;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '}',
      '.p7b-section-title {',
      '  font-size: 10.5px;',
      '  font-weight: 700;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.06em;',
      '  color: #94a3b8;',
      '  margin-top: 2px;',
      '}',
      '.p7b-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(2, 1fr);',
      '  gap: 6px;',
      '}',
      '.p7b-btn {',
      '  appearance: none;',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  background: rgba(255, 255, 255, 0.07);',
      '  color: #f1f5f9;',
      '  border-radius: 9px;',
      '  padding: 8px 10px;',
      '  font: 600 11.5px/1.2 system-ui, sans-serif;',
      '  cursor: pointer;',
      '  text-align: center;',
      '  transition: background 140ms ease, border-color 140ms ease;',
      '}',
      '.p7b-btn:hover {',
      '  background: rgba(255, 255, 255, 0.14);',
      '}',
      '.p7b-btn.active {',
      '  background: rgba(245, 158, 11, 0.24);',
      '  border-color: rgba(251, 191, 36, 0.6);',
      '  color: #fef3c7;',
      '}',
      '.p7b-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  font-size: 11.5px;',
      '}',
      '.p7b-row input[type="range"] {',
      '  flex: 1;',
      '  accent-color: #f59e0b;',
      '}',
      '.p7b-row select {',
      '  background: rgba(15, 23, 42, 0.9);',
      '  color: #f8fafc;',
      '  border: 1px solid rgba(255, 255, 255, 0.18);',
      '  border-radius: 8px;',
      '  padding: 5px 8px;',
      '  font-size: 11.5px;',
      '}',
      '/* Shortcuts modal */',
      '#p7b-help-modal {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 150;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '  background: rgba(2, 6, 14, 0.64);',
      '  backdrop-filter: blur(8px);',
      '  padding: 16px;',
      '}',
      '#p7b-help-modal.open { display: flex; }',
      '.p7b-help-card {',
      '  width: 680px;',
      '  max-width: 100%;',
      '  max-height: 84vh;',
      '  overflow-y: auto;',
      '  background: rgba(11, 18, 32, 0.95);',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  border-radius: 18px;',
      '  padding: 18px 20px;',
      '  color: #f1f5f9;',
      '  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6);',
      '  font: 500 12.5px/1.45 system-ui, sans-serif;',
      '}',
      '.p7b-help-grid {',
      '  display: grid;',
      '  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));',
      '  gap: 14px;',
      '  margin-top: 12px;',
      '}',
      '.p7b-help-col h4 {',
      '  margin: 0 0 8px;',
      '  font-size: 11px;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.06em;',
      '  color: #fbbf24;',
      '}',
      '.p7b-kbd-row {',
      '  display: flex;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  padding: 4px 0;',
      '  border-bottom: 1px solid rgba(255, 255, 255, 0.06);',
      '  font-size: 11.5px;',
      '}',
      '.p7b-kbd {',
      '  font-family: ui-monospace, SFMono-Regular, monospace;',
      '  background: rgba(255, 255, 255, 0.10);',
      '  border: 1px solid rgba(255, 255, 255, 0.18);',
      '  padding: 1px 6px;',
      '  border-radius: 5px;',
      '  font-size: 10.5px;',
      '  color: #fef3c7;',
      '  white-space: nowrap;',
      '}',
      '#p7b-toast {',
      '  position: fixed;',
      '  top: 72px;',
      '  left: 50%;',
      '  transform: translateX(-50%) translateY(-10px);',
      '  z-index: 160;',
      '  padding: 7px 14px;',
      '  border-radius: 999px;',
      '  background: rgba(11, 18, 32, 0.88);',
      '  border: 1px solid rgba(251, 191, 36, 0.55);',
      '  color: #fef3c7;',
      '  font: 600 12px/1 system-ui, sans-serif;',
      '  opacity: 0;',
      '  pointer-events: none;',
      '  transition: opacity 180ms ease, transform 180ms ease;',
      '}',
      '#p7b-toast.show {',
      '  opacity: 1;',
      '  transform: translateX(-50%) translateY(0);',
      '}',
      '@media (max-width: 720px) {',
      '  #p7b-dock { bottom: 10px; padding: 5px 7px; gap: 4px; max-width: calc(100vw - 16px); overflow-x: auto; }',
      '  #p7b-dock button { padding: 5px 8px; font-size: 11px; }',
      '  #p7b-drawer { top: 58px; right: 8px; width: calc(100vw - 16px); }',
      '}',
    ].join('\n');
    global.document.head.appendChild(style);
  }

  // -------------------------------------------------------------------------
  // Tiny Toast Helper
  // -------------------------------------------------------------------------
  function showToast(msg) {
    var el = global.document.getElementById('p7b-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (state.toastTimer) global.clearTimeout(state.toastTimer);
    state.toastTimer = global.setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  // -------------------------------------------------------------------------
  // Safe Proxy Click Helper (Triggers Real Legacy Controls Without Losing Listeners)
  // -------------------------------------------------------------------------
  function clickEl(id) {
    var el = global.document.getElementById(id);
    if (el && el.click) {
      el.click();
      return true;
    }
    return false;
  }

  function applyCameraPreset(id, engine) {
    var preset = CAMERA_PRESETS[id];
    if (!preset || !engine || !engine.rig) return;
    state.activePreset = id;
    engine.rig.targetDistance = preset.dist;
    engine.rig.pitch = preset.pitch;
    if (engine.camera && engine.camera.fov !== preset.fov) {
      engine.camera.fov = preset.fov;
      engine.camera.updateProjectionMatrix();
    }
    showToast('Camera: ' + preset.name);
  }

  function captureScreenshot(engine) {
    if (!engine || !engine.renderer || !engine.renderer.domElement) {
      showToast('Canvas unavailable');
      return;
    }
    try {
      engine.render();
      var url = engine.renderer.domElement.toDataURL('image/png');
      var a = global.document.createElement('a');
      a.href = url;
      a.download = 'nepal-world-3d-' + Date.now() + '.png';
      global.document.body.appendChild(a);
      a.click();
      global.document.body.removeChild(a);
      showToast('Screenshot saved (PNG)');
    } catch (err) {
      showToast('Screenshot blocked by browser');
    }
  }

  // -------------------------------------------------------------------------
  // Build Clean UI Dock, Drawer & Help Modal
  // -------------------------------------------------------------------------
  function initCleanHud(engine) {
    injectStyles();
    global.document.body.classList.toggle('nw-clean-hud', state.cleanMode);

    // Toast
    if (!global.document.getElementById('p7b-toast')) {
      var toast = global.document.createElement('div');
      toast.id = 'p7b-toast';
      global.document.body.appendChild(toast);
    }

    // Minimal Bottom-Center Quick Dock
    if (!global.document.getElementById('p7b-dock')) {
      var dock = global.document.createElement('div');
      dock.id = 'p7b-dock';
      dock.innerHTML = [
        '<button id="p7b-btn-drawer" class="primary" type="button" title="Open Controls Drawer (Tab)">Menu (Tab)</button>',
        '<span class="p7b-sep"></span>',
        '<button id="p7b-btn-walk" type="button" title="Walk Mode (F)">Walk (F)</button>',
        '<button id="p7b-btn-drive" type="button" title="Drive Vehicle (O)">Drive (O)</button>',
        '<button id="p7b-btn-golden" type="button" title="Golden Hour Lighting">Golden Hr</button>',
        '<span class="p7b-sep"></span>',
        '<button id="p7b-btn-cinema" type="button" title="Hide All UI (Z)">Cinema (Z)</button>',
        '<button id="p7b-btn-map" type="button" title="Toggle Minimap">Map</button>',
        '<button id="p7b-btn-shot" type="button" title="Save Screenshot PNG">Photo</button>',
        '<button id="p7b-btn-help" type="button" title="Shortcuts (?)">?</button>',
      ].join('');
      global.document.body.appendChild(dock);
    }

    // Slide-out Controls Drawer
    if (!global.document.getElementById('p7b-drawer')) {
      var drawer = global.document.createElement('aside');
      drawer.id = 'p7b-drawer';
      drawer.setAttribute('aria-label', 'Nepal World 3D Controls Drawer');
      drawer.innerHTML = [
        '<div class="p7b-head">',
        '  <strong>Nepal World 3D — Controls</strong>',
        '  <button id="p7b-btn-close-drawer" class="p7b-close" type="button" aria-label="Close">×</button>',
        '</div>',
        '<div class="p7b-tabs">',
        '  <button class="p7b-tab active" data-tab="world" type="button">World</button>',
        '  <button class="p7b-tab" data-tab="layers" type="button">Layers</button>',
        '  <button class="p7b-tab" data-tab="action" type="button">Drive/Phys</button>',
        '  <button class="p7b-tab" data-tab="camera" type="button">Visuals</button>',
        '</div>',
        '<div id="p7b-drawer-body" class="p7b-body"></div>',
      ].join('');
      global.document.body.appendChild(drawer);
    }

    // Help Modal
    if (!global.document.getElementById('p7b-help-modal')) {
      var helpModal = global.document.createElement('div');
      helpModal.id = 'p7b-help-modal';
      var colsHtml = SHORTCUT_GROUPS.map(function (grp) {
        var rows = grp.items.map(function (it) {
          return '<div class="p7b-kbd-row"><span class="p7b-kbd">' + it[0] + '</span><span>' + it[1] + '</span></div>';
        }).join('');
        return '<div class="p7b-help-col"><h4>' + grp.title + '</h4>' + rows + '</div>';
      }).join('');

      helpModal.innerHTML = [
        '<div class="p7b-help-card">',
        '  <div class="p7b-head" style="padding:0 0 10px;">',
        '    <strong>Keyboard Shortcuts — Nepal World 3D</strong>',
        '    <button id="p7b-btn-close-help" class="p7b-close" type="button">×</button>',
        '  </div>',
        '  <div class="p7b-help-grid">' + colsHtml + '</div>',
        '</div>',
      ].join('');
      global.document.body.appendChild(helpModal);
    }

    var drawerEl = global.document.getElementById('p7b-drawer');
    var drawerBody = global.document.getElementById('p7b-drawer-body');
    var helpEl = global.document.getElementById('p7b-help-modal');

    function renderDrawerTab(tab) {
      state.activeTab = tab;
      var tabs = drawerEl.querySelectorAll('.p7b-tab');
      for (var i = 0; i < tabs.length; i++) {
        tabs[i].classList.toggle('active', tabs[i].getAttribute('data-tab') === tab);
      }

      if (tab === 'world') {
        var curHour = WORLD.state.timeOfDay || 10.5;
        var hh = Math.floor(curHour);
        var mm = Math.round((curHour - hh) * 60);
        var timeStr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
        var cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
        var cityOpts = cities.slice(0, 56).map(function (c) {
          return '<option value="' + c.name + '">' + c.name + '</option>';
        }).join('');

        drawerBody.innerHTML = [
          '<div class="p7b-section-title">Sky &amp; Atmosphere</div>',
          '<div class="p7b-row"><span>Time <strong id="p7b-time-lbl">' + timeStr + '</strong></span>',
          '<input id="p7b-time-slider" type="range" min="0" max="24" step="0.25" value="' + curHour + '" /></div>',
          '<div class="p7b-grid">',
          '  <button class="p7b-btn" data-hour="6.3">Sunrise</button>',
          '  <button class="p7b-btn" data-hour="10.5">Clear Day</button>',
          '  <button class="p7b-btn" data-hour="17.45">Golden Hour</button>',
          '  <button class="p7b-btn" data-hour="21.0">Night Stars</button>',
          '</div>',
          '<div class="p7b-section-title">Weather &amp; Audio</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-act-weather" class="p7b-btn">Cycle Weather (N)</button>',
          '  <button id="p7b-act-audio" class="p7b-btn">Audio Mute (M)</button>',
          '</div>',
          '<div class="p7b-section-title">Fast Travel</div>',
          '<div class="p7b-row"><select id="p7b-city-select" style="width:100%;"><option value="">Jump to city...</option>' + cityOpts + '</select></div>',
          '<div class="p7b-section-title">Festivals &amp; Sky</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-act-fest" class="p7b-btn">Festival (G)</button>',
          '  <button id="p7b-act-lantern" class="p7b-btn">Sky Lanterns (L)</button>',
          '  <button id="p7b-act-aviation" class="p7b-btn">Aviation (V)</button>',
          '  <button id="p7b-act-traffic" class="p7b-btn">Traffic On/Off</button>',
          '</div>',
        ].join('');

        var slider = global.document.getElementById('p7b-time-slider');
        var lbl = global.document.getElementById('p7b-time-lbl');
        if (slider) {
          slider.addEventListener('input', function () {
            var val = parseFloat(slider.value);
            if (engine.updateDayNight) engine.updateDayNight(val);
            var h = Math.floor(val);
            var m = Math.round((val - h) * 60);
            if (lbl) lbl.textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
          });
        }

        var hrBtns = drawerBody.querySelectorAll('[data-hour]');
        for (var hb = 0; hb < hrBtns.length; hb++) {
          hrBtns[hb].addEventListener('click', function () {
            var target = parseFloat(this.getAttribute('data-hour'));
            if (engine.updateDayNight) engine.updateDayNight(target);
            if (slider) slider.value = String(target);
            renderDrawerTab('world');
          });
        }

        var citySel = global.document.getElementById('p7b-city-select');
        if (citySel) {
          citySel.addEventListener('change', function () {
            var nm = citySel.value;
            if (!nm) return;
            var found = null;
            for (var ci = 0; ci < cities.length; ci++) {
              if (cities[ci].name === nm) { found = cities[ci]; break; }
            }
            if (found) {
              WORLD.state.camera.x = found.x;
              WORLD.state.camera.z = found.z;
              if (engine.rig) engine.rig.targetDistance = 110;
              showToast('Jumped to ' + found.name);
            }
          });
        }

        bindClick('p7b-act-weather', function () { dispatchKey('n'); showToast('Cycled weather'); });
        bindClick('p7b-act-audio', function () { clickEl('btn-audio-mute'); });
        bindClick('p7b-act-fest', function () { dispatchKey('g'); });
        bindClick('p7b-act-lantern', function () { dispatchKey('l'); showToast('Lanterns launched!'); });
        bindClick('p7b-act-aviation', function () { dispatchKey('v'); });
        bindClick('p7b-act-traffic', function () { clickEl('btn-traffic-toggle'); });
      } else if (tab === 'layers') {
        drawerBody.innerHTML = [
          '<div class="p7b-section-title">World Layers</div>',
          '<div class="p7b-grid">',
          '  <button class="p7b-btn" data-click="btn-layer-terraces">Farms / Terraces</button>',
          '  <button class="p7b-btn" data-click="btn-layer-switchbacks">Tunnels &amp; Passes</button>',
          '  <button class="p7b-btn" data-click="btn-layer-villages">172 Villages</button>',
          '  <button class="p7b-btn" data-click="btn-layer-wildlife">Wildlife &amp; NPCs</button>',
          '  <button class="p7b-btn" data-click="btn-layer-interiors">Tea / Shrines</button>',
          '  <button class="p7b-btn" data-click="btn-layer-treks">Trek Guide (T)</button>',
          '  <button id="p7b-lay-hero" class="p7b-btn active">Hero Models</button>',
          '  <button id="p7b-lay-streets" class="p7b-btn active">Living Streets</button>',
          '</div>',
          '<div class="p7b-section-title">HUD Style</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-lay-clean" class="p7b-btn ' + (state.cleanMode ? 'active' : '') + '">Clean HUD: ' + (state.cleanMode ? 'On' : 'Off') + '</button>',
          '  <button id="p7b-lay-map" class="p7b-btn ' + (state.minimapVisible ? 'active' : '') + '">Minimap: ' + (state.minimapVisible ? 'On' : 'Off') + '</button>',
          '</div>',
        ].join('');

        var clickBtns = drawerBody.querySelectorAll('[data-click]');
        for (var cb = 0; cb < clickBtns.length; cb++) {
          clickBtns[cb].addEventListener('click', function () {
            clickEl(this.getAttribute('data-click'));
          });
        }
        bindClick('p7b-lay-hero', function () {
          var hs = WORLD.api.getSystem('graphics/heroModels3d');
          if (hs && hs.root) {
            hs.setVisible(!hs.root.visible);
            this.classList.toggle('active', hs.root.visible);
          }
        });
        bindClick('p7b-lay-streets', function () {
          var ls = WORLD.api.getSystem('world/livingStreets3d');
          if (ls && ls.setVisible) {
            var next = !ls.isVisible();
            ls.setVisible(next);
            this.classList.toggle('active', next);
          }
        });
        bindClick('p7b-lay-clean', function () {
          setCleanMode(!state.cleanMode);
          renderDrawerTab('layers');
        });
        bindClick('p7b-lay-map', function () {
          setMinimapVisible(!state.minimapVisible);
          renderDrawerTab('layers');
        });
      } else if (tab === 'action') {
        drawerBody.innerHTML = [
          '<div class="p7b-section-title">Traveler &amp; Vehicles</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-dr-walk" class="p7b-btn">Walk Mode (F)</button>',
          '  <button id="p7b-dr-pov" class="p7b-btn">1st / 3rd POV (C)</button>',
          '  <button id="p7b-dr-veh" class="p7b-btn">Enter/Exit Car (O)</button>',
          '  <button id="p7b-dr-cycle" class="p7b-btn">Switch Vehicle (U)</button>',
          '  <button id="p7b-dr-light" class="p7b-btn">Headlights (H)</button>',
          '  <button id="p7b-dr-horn" class="p7b-btn">Horn (J)</button>',
          '</div>',
          '<div class="p7b-section-title">Real-Life Physics</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-ph-boulder" class="p7b-btn">Drop Boulder (B)</button>',
          '  <button id="p7b-ph-col" class="p7b-btn">Colliders (X)</button>',
          '</div>',
          '<div class="p7b-section-title">Progress &amp; Saves</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-sv-pass" class="p7b-btn">Passport (P)</button>',
          '  <button id="p7b-sv-save" class="p7b-btn">Quick Save (K)</button>',
          '</div>',
        ].join('');

        bindClick('p7b-dr-walk', function () { clickEl('btn-player-mode'); });
        bindClick('p7b-dr-pov', function () { clickEl('btn-camera-view'); });
        bindClick('p7b-dr-veh', function () { dispatchKey('o'); });
        bindClick('p7b-dr-cycle', function () { dispatchKey('u'); });
        bindClick('p7b-dr-light', function () { dispatchKey('h'); });
        bindClick('p7b-dr-horn', function () { dispatchKey('j'); });
        bindClick('p7b-ph-boulder', function () { dispatchKey('b'); showToast('Boulder dropped'); });
        bindClick('p7b-ph-col', function () { dispatchKey('x'); });
        bindClick('p7b-sv-pass', function () { clickEl('btn-passport'); setDrawerOpen(false); });
        bindClick('p7b-sv-save', function () { clickEl('btn-quick-save'); });
      } else if (tab === 'camera') {
        var curQ = engine.getQuality ? engine.getQuality() : 'medium';
        drawerBody.innerHTML = [
          '<div class="p7b-section-title">Camera Presets</div>',
          '<div class="p7b-grid">',
          '  <button class="p7b-btn ' + (state.activePreset === 1 ? 'active' : '') + '" data-cam="1">1 · Street Level</button>',
          '  <button class="p7b-btn ' + (state.activePreset === 2 ? 'active' : '') + '" data-cam="2">2 · Hero Orbit</button>',
          '  <button class="p7b-btn ' + (state.activePreset === 3 ? 'active' : '') + '" data-cam="3">3 · Ridge Vista</button>',
          '  <button class="p7b-btn ' + (state.activePreset === 4 ? 'active' : '') + '" data-cam="4">4 · Nepal Aerial</button>',
          '</div>',
          '<div class="p7b-section-title">Visual Realism</div>',
          '<div class="p7b-row"><span>Quality</span><select id="p7b-qual-sel">',
          '  <option value="low"' + (curQ === 'low' ? ' selected' : '') + '>Low (Fastest)</option>',
          '  <option value="medium"' + (curQ === 'medium' ? ' selected' : '') + '>Medium (Balanced)</option>',
          '  <option value="high"' + (curQ === 'high' ? ' selected' : '') + '>High (Soft Shadows)</option>',
          '</select></div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-vs-pbr" class="p7b-btn active">PBR Textures</button>',
          '  <button id="p7b-vs-shd" class="p7b-btn active">Soft Shadows</button>',
          '  <button id="p7b-vs-cinema" class="p7b-btn">Cinema Mode (Z)</button>',
          '  <button id="p7b-vs-shot" class="p7b-btn">Save Photo PNG</button>',
          '</div>',
          '<div class="p7b-grid">',
          '  <button id="p7b-vs-jump" class="p7b-btn">Jump to Stupa</button>',
          '  <button id="p7b-vs-reset" class="p7b-btn">Reset Camera</button>',
          '</div>',
        ].join('');

        var camBtns = drawerBody.querySelectorAll('[data-cam]');
        for (var cm = 0; cm < camBtns.length; cm++) {
          camBtns[cm].addEventListener('click', function () {
            applyCameraPreset(parseInt(this.getAttribute('data-cam'), 10), engine);
            renderDrawerTab('camera');
          });
        }

        var qSel = global.document.getElementById('p7b-qual-sel');
        if (qSel) {
          qSel.addEventListener('change', function () {
            if (engine.setQuality) engine.setQuality(qSel.value);
            showToast('Quality: ' + qSel.value);
          });
        }
        bindClick('p7b-vs-pbr', function () {
          var rs = WORLD.api.getSystem('graphics/realismUpgrade3d');
          if (rs && rs.setRealismEnabled) {
            var next = !rs.getStats().enabled;
            rs.setRealismEnabled(next);
            this.classList.toggle('active', next);
          }
        });
        bindClick('p7b-vs-shd', function () {
          var rs = WORLD.api.getSystem('graphics/realismUpgrade3d');
          if (rs && rs.setShadowsEnabled) {
            var next = !rs.getStats().shadows;
            rs.setShadowsEnabled(next);
            this.classList.toggle('active', next);
          }
        });
        bindClick('p7b-vs-cinema', function () {
          setDrawerOpen(false);
          dispatchKey('z');
        });
        bindClick('p7b-vs-shot', function () { captureScreenshot(engine); });
        bindClick('p7b-vs-jump', function () {
          var hs = WORLD.api.getSystem('graphics/heroModels3d');
          var ancs = hs && hs.getAnchors ? hs.getAnchors() : [];
          if (ancs.length > 0) {
            WORLD.state.camera.x = ancs[0].x;
            WORLD.state.camera.z = ancs[0].z;
            applyCameraPreset(2, engine);
          }
        });
        bindClick('p7b-vs-reset', function () { clickEl('btn-reset-cam'); });
      }
    }

    function bindClick(id, fn) {
      var el = global.document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    }

    function dispatchKey(key) {
      var ev = new global.KeyboardEvent('keydown', { key: key, bubbles: true });
      global.dispatchEvent(ev);
    }

    function setDrawerOpen(next) {
      state.drawerOpen = !!next;
      drawerEl.classList.toggle('open', state.drawerOpen);
      if (state.drawerOpen) renderDrawerTab(state.activeTab);
    }

    function setCleanMode(next) {
      state.cleanMode = !!next;
      global.document.body.classList.toggle('nw-clean-hud', state.cleanMode);
      showToast(state.cleanMode ? 'Clean HUD: On' : 'Classic HUD: On');
    }

    function setMinimapVisible(next) {
      state.minimapVisible = !!next;
      global.document.body.classList.toggle('nw-show-minimap', state.minimapVisible);
    }

    function setHelpOpen(next) {
      state.helpOpen = !!next;
      helpEl.classList.toggle('open', state.helpOpen);
    }

    // Wire drawer tab buttons
    var tabButtons = drawerEl.querySelectorAll('.p7b-tab');
    for (var ti = 0; ti < tabButtons.length; ti++) {
      tabButtons[ti].addEventListener('click', function () {
        renderDrawerTab(this.getAttribute('data-tab'));
      });
    }

    // Wire dock & close buttons
    bindClick('p7b-btn-drawer', function () { setDrawerOpen(!state.drawerOpen); });
    bindClick('p7b-btn-close-drawer', function () { setDrawerOpen(false); });
    bindClick('p7b-btn-walk', function () { clickEl('btn-player-mode'); });
    bindClick('p7b-btn-drive', function () { dispatchKey('o'); });
    bindClick('p7b-btn-golden', function () {
      var rs = WORLD.api.getSystem('graphics/realismUpgrade3d');
      if (rs && rs.toggleGoldenHour) rs.toggleGoldenHour();
      else if (engine.updateDayNight) engine.updateDayNight(17.45);
      showToast('Golden Hour toggled');
    });
    bindClick('p7b-btn-cinema', function () { dispatchKey('z'); });
    bindClick('p7b-btn-map', function () { setMinimapVisible(!state.minimapVisible); });
    bindClick('p7b-btn-shot', function () { captureScreenshot(engine); });
    bindClick('p7b-btn-help', function () { setHelpOpen(!state.helpOpen); });
    bindClick('p7b-btn-close-help', function () { setHelpOpen(false); });
    helpEl.addEventListener('click', function (ev) {
      if (ev.target === helpEl) setHelpOpen(false);
    });

    // Global keyboard bindings
    global.addEventListener('keydown', function (ev) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

      if (ev.key === 'Tab') {
        ev.preventDefault();
        setDrawerOpen(!state.drawerOpen);
      } else if (ev.key === '?') {
        setHelpOpen(!state.helpOpen);
      } else if (ev.key === 'Escape') {
        if (state.helpOpen) setHelpOpen(false);
        else if (state.drawerOpen) setDrawerOpen(false);
      } else if (ev.key === '1' || ev.key === '2' || ev.key === '3' || ev.key === '4') {
        applyCameraPreset(parseInt(ev.key, 10), engine);
      }
    });

    // Run hero visual polish twice (once quickly, once after late-booting modules settle)
    global.setTimeout(function () {
      WORLD.api.safeExecute(MODULE_ID, function () { runHeroVisualPolish(engine); }, null);
    }, 800);
    global.setTimeout(function () {
      WORLD.api.safeExecute(MODULE_ID, function () { runHeroVisualPolish(engine); }, null);
    }, 2400);

    var sys = {
      ready: true,
      setCleanMode: setCleanMode,
      setDrawerOpen: setDrawerOpen,
      applyCameraPreset: function (n) { applyCameraPreset(n, engine); },
      captureScreenshot: function () { captureScreenshot(engine); },
      runPolishNow: function () { runHeroVisualPolish(engine); },
      getStats: function () {
        return {
          cleanMode: state.cleanMode,
          hiddenDuplicates: state.hiddenDuplicates,
          fixedMaterials: state.fixedMaterials,
        };
      },
    };

    if (WORLD.api.registerSystem) {
      WORLD.api.registerSystem(MODULE_ID, sys);
    }
    if (WORLD.api.setModuleHealth) {
      WORLD.api.setModuleHealth(MODULE_ID, 'ok', 'Clean HUD drawer · camera presets (1-4) · stupa polish');
    }
    return sys;
  }

  // Order-independent auto-boot
  var bootAttempts = 0;
  function tryAutoBoot() {
    if (WORLD.api.getSystem && WORLD.api.getSystem(MODULE_ID)) return;
    var engine = WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (engine && engine.ready) {
      WORLD.api.safeExecute(MODULE_ID, function () { initCleanHud(engine); }, null);
      return;
    }
    bootAttempts += 1;
    if (bootAttempts < 120) {
      global.setTimeout(tryAutoBoot, 150);
    }
  }

  if (global.document && global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', tryAutoBoot);
  } else {
    tryAutoBoot();
  }

  WORLD.cleanHudAndPolish3dFactory = initCleanHud;
  /* __CBP_INSERT__ */
})(window);
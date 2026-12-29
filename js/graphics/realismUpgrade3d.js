/**
 * Nepal World 3D — Visual Realism Overhaul (js/graphics/realismUpgrade3d.js)
 * Phase 6.e / 200+
 *
 * Transforms the flat low-poly scene into a richer, grounded 3D Nepal at $0 cost
 * and 60 FPS on Lenovo i5 integrated GPUs + Android phones:
 *   1. Procedural PBR Canvas Textures (zero downloads):
 *        - Terrain micro-detail (map + bumpMap + roughnessMap) with smooth normals
 *        - Weathered Himalayan asphalt roads (tire tracks + aggregate grain)
 *        - Brick / plaster / stone masonry for city, village & landmark meshes
 *        - Scrolling caustic / ripple water bump map
 *        - Soft radial contact AO shadow disc
 *   2. Real-Time Soft Directional Shadows (PCFSoftShadowMap):
 *        - Dynamic frustum following camera target so shadows stay crisp near player
 *        - Quality-aware map size (low: off, medium: 1024, high: 2048)
 *   3. Dynamic Himalayan Sky & Atmospheric Lighting:
 *        - Live vertex-colored gradient sky dome synced to time of day
 *        - Glowing additive sun halo sprite synced to sun disc
 *        - ACES Filmic exposure curve + warm golden-hour key & alpine hemisphere fill
 *   4. Grounded Contact AO Shadow Blobs:
 *        - Soft slope-aligned shadows under player avatar, vehicles & nearby props
 *   5. Cinema / Photo Mode (Z):
 *        - Hides all floating HUD pill bars across Phases 1–6.d for pure 3D immersion
 *        - Subtle photographic vignette + compact exit hint (Z or Esc)
 *
 * Strict Three.js r128 safety:
 *   - Never shares materials across InstancedMeshes
 *   - Never overwrites materials that already carry custom maps or shaders
 *   - Uses WORLD.api.safeExecute exclusively (zero safeRun)
 */
(function (global) {
  'use strict';

  var WORLD = global.WORLD;
  if (!WORLD || !WORLD.api) {
    return;
  }

  var MODULE_ID = 'graphics/realismUpgrade3d';

  // -------------------------------------------------------------------------
  // Deterministic Fast Noise Helpers (Seamless Periodic Canvas Synthesis)
  // -------------------------------------------------------------------------
  function hash2(ix, iy, seed) {
    var n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function tileValueNoise(u, v, freq, seed) {
    var x = u * freq;
    var y = v * freq;
    var x0 = Math.floor(x);
    var y0 = Math.floor(y);
    var fx = smoothstep(x - x0);
    var fy = smoothstep(y - y0);

    var wx0 = ((x0 % freq) + freq) % freq;
    var wy0 = ((y0 % freq) + freq) % freq;
    var wx1 = (wx0 + 1) % freq;
    var wy1 = (wy0 + 1) % freq;

    var a = hash2(wx0, wy0, seed);
    var b = hash2(wx1, wy0, seed);
    var c = hash2(wx0, wy1, seed);
    var d = hash2(wx1, wy1, seed);

    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  function tileFbm(u, v, baseFreq, octaves, seed) {
    var sum = 0;
    var amp = 0.5;
    var norm = 0;
    var freq = baseFreq;
    for (var o = 0; o < octaves; o++) {
      sum += tileValueNoise(u, v, freq, seed + o * 31) * amp;
      norm += amp;
      freq *= 2;
      amp *= 0.5;
    }
    return norm > 0 ? sum / norm : 0.5;
  }

  function makeCanvas(size) {
    var c = global.document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function configureRepeatingTexture(THREE, canvas, repeatX, repeatY, isColor) {
    var tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isColor && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  }

  // -------------------------------------------------------------------------
  // Procedural PBR Texture Sets (In-Memory, Zero Network Calls)
  // -------------------------------------------------------------------------
  function createTerrainTextures(THREE) {
    var size = 256;
    var mapC = makeCanvas(size);
    var bumpC = makeCanvas(size);
    var roughC = makeCanvas(size);

    var mapCtx = mapC.getContext('2d');
    var bumpCtx = bumpC.getContext('2d');
    var roughCtx = roughC.getContext('2d');

    var mapImg = mapCtx.createImageData(size, size);
    var bumpImg = bumpCtx.createImageData(size, size);
    var roughImg = roughCtx.createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var idx = (y * size + x) * 4;

        var coarse = tileFbm(u, v, 6, 4, 101);
        var fine = tileFbm(u, v, 24, 3, 223);
        var grain = hash2(x, y, 307);

        // Multiplicative albedo kept bright (0.82 - 1.0) so vertex biome colors stay vibrant
        var shade = Math.round(208 + (coarse - 0.5) * 34 + (fine - 0.5) * 24 + (grain - 0.5) * 14);
        shade = Math.max(185, Math.min(255, shade));

        // Subtle warm/cool mineral tint micro-variation
        var warmth = (coarse - 0.5) * 12;
        mapImg.data[idx] = Math.max(180, Math.min(255, Math.round(shade + warmth * 0.6)));
        mapImg.data[idx + 1] = Math.max(180, Math.min(255, Math.round(shade + warmth * 0.2)));
        mapImg.data[idx + 2] = Math.max(180, Math.min(255, Math.round(shade - warmth * 0.4)));
        mapImg.data[idx + 3] = 255;

        // Height/bump map for rocky & grassy micro-relief
        var bVal = Math.max(0, Math.min(255, Math.round((coarse * 0.55 + fine * 0.35 + grain * 0.1) * 255)));
        bumpImg.data[idx] = bVal;
        bumpImg.data[idx + 1] = bVal;
        bumpImg.data[idx + 2] = bVal;
        bumpImg.data[idx + 3] = 255;

        // Roughness: mostly matte (200-248), tiny crystalline variation on rock/snow
        var rVal = Math.max(195, Math.min(252, Math.round(226 + (fine - 0.5) * 44)));
        roughImg.data[idx] = rVal;
        roughImg.data[idx + 1] = rVal;
        roughImg.data[idx + 2] = rVal;
        roughImg.data[idx + 3] = 255;
      }
    }

    mapCtx.putImageData(mapImg, 0, 0);
    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    return {
      map: configureRepeatingTexture(THREE, mapC, 3, 3, true),
      bumpMap: configureRepeatingTexture(THREE, bumpC, 4, 4, false),
      roughnessMap: configureRepeatingTexture(THREE, roughC, 3, 3, false),
    };
  }

  function createRoadTextures(THREE) {
    var size = 256;
    var mapC = makeCanvas(size);
    var bumpC = makeCanvas(size);
    var roughC = makeCanvas(size);

    var mapCtx = mapC.getContext('2d');
    var bumpCtx = bumpC.getContext('2d');
    var roughCtx = roughC.getContext('2d');

    var mapImg = mapCtx.createImageData(size, size);
    var bumpImg = bumpCtx.createImageData(size, size);
    var roughImg = roughCtx.createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var idx = (y * size + x) * 4;

        var noise = tileFbm(u, v, 14, 3, 419);
        var grit = hash2(x, y, 509);

        // Tire tracks at u ~= 0.30 and u ~= 0.70
        var trackL = Math.exp(-Math.pow((u - 0.30) / 0.08, 2));
        var trackR = Math.exp(-Math.pow((u - 0.70) / 0.08, 2));
        var track = Math.max(trackL, trackR);

        // Gravel edge dust fade
        var edge = Math.min(1, Math.min(u, 1 - u) * 10);

        var lum = 198 + (noise - 0.5) * 32 + (grit - 0.5) * 20 - track * 26 + (1 - edge) * 26;
        lum = Math.max(145, Math.min(248, Math.round(lum)));

        mapImg.data[idx] = lum;
        mapImg.data[idx + 1] = lum;
        mapImg.data[idx + 2] = Math.max(140, lum - 3);
        mapImg.data[idx + 3] = 255;

        var bVal = Math.max(0, Math.min(255, Math.round((noise * 0.5 + grit * 0.5) * 255)));
        bumpImg.data[idx] = bVal;
        bumpImg.data[idx + 1] = bVal;
        bumpImg.data[idx + 2] = bVal;
        bumpImg.data[idx + 3] = 255;

        // Tire tracks slightly smoother (more specular sheen after rain)
        var rVal = Math.max(150, Math.min(248, Math.round(230 - track * 56 + (grit - 0.5) * 24)));
        roughImg.data[idx] = rVal;
        roughImg.data[idx + 1] = rVal;
        roughImg.data[idx + 2] = rVal;
        roughImg.data[idx + 3] = 255;
      }
    }

    mapCtx.putImageData(mapImg, 0, 0);
    bumpCtx.putImageData(bumpImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);

    return {
      map: configureRepeatingTexture(THREE, mapC, 1, 8, true),
      bumpMap: configureRepeatingTexture(THREE, bumpC, 2, 12, false),
      roughnessMap: configureRepeatingTexture(THREE, roughC, 1, 8, false),
    };
  }

  function createMasonryTextures(THREE) {
    var size = 256;
    var mapC = makeCanvas(size);
    var bumpC = makeCanvas(size);
    var roughC = makeCanvas(size);

    var mapCtx = mapC.getContext('2d');
    var bumpCtx = bumpC.getContext('2d');
    var roughCtx = roughC.getContext('2d');

    var rows = 12;
    var cols = 6;
    var rowH = size / rows;
    var colW = size / cols;

    // Neutral-light base so building vertex/material colors stay recognizable
    mapCtx.fillStyle = '#e8e2da';
    mapCtx.fillRect(0, 0, size, size);
    bumpCtx.fillStyle = '#404040';
    bumpCtx.fillRect(0, 0, size, size);
    roughCtx.fillStyle = '#eaeaea';
    roughCtx.fillRect(0, 0, size, size);

    for (var r = 0; r < rows; r++) {
      var offset = (r % 2) * (colW * 0.5);
      for (var c = -1; c <= cols; c++) {
        var bx = c * colW + offset;
        var by = r * rowH;
        var n = hash2(c + 10, r + 10, 773);

        // Soft tonal brick variation (keeps material color authentic)
        var base = Math.round(212 + (n - 0.5) * 34);
        mapCtx.fillStyle = 'rgb(' + base + ',' + (base - 2) + ',' + (base - 5) + ')';
        mapCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

        // Subtle weathering bottom shadow
        mapCtx.fillStyle = 'rgba(0,0,0,0.06)';
        mapCtx.fillRect(bx + 2, by + rowH - 5, colW - 4, 3);

        // Raised block in bump map
        var bLum = Math.round(180 + (n - 0.5) * 50);
        bumpCtx.fillStyle = 'rgb(' + bLum + ',' + bLum + ',' + bLum + ')';
        bumpCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);

        // Roughness per block
        var rLum = Math.round(210 + (n - 0.5) * 35);
        roughCtx.fillStyle = 'rgb(' + rLum + ',' + rLum + ',' + rLum + ')';
        roughCtx.fillRect(bx + 2, by + 2, colW - 4, rowH - 4);
      }
    }

    // Subtle rain-streak vertical patina
    for (var s = 0; s < 22; s++) {
      var sx = hash2(s, 3, 881) * size;
      var sw = 2 + hash2(s, 7, 887) * 6;
      var grad = mapCtx.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, 'rgba(30,28,24,0.09)');
      grad.addColorStop(0.55, 'rgba(30,28,24,0.03)');
      grad.addColorStop(1, 'rgba(30,28,24,0.0)');
      mapCtx.fillStyle = grad;
      mapCtx.fillRect(sx, 0, sw, size);
    }

    return {
      map: configureRepeatingTexture(THREE, mapC, 1, 1, true),
      bumpMap: configureRepeatingTexture(THREE, bumpC, 1, 1, false),
      roughnessMap: configureRepeatingTexture(THREE, roughC, 1, 1, false),
    };
  }

  function createWaterRippleTexture(THREE) {
    var size = 256;
    var c = makeCanvas(size);
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);

    for (var y = 0; y < size; y++) {
      var v = y / size;
      for (var x = 0; x < size; x++) {
        var u = x / size;
        var idx = (y * size + x) * 4;

        var wave1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.5 + 0.5;
        var wave2 = Math.sin((u * 3 - v * 5) * Math.PI * 2) * 0.5 + 0.5;
        var noise = tileFbm(u, v, 10, 3, 991);
        var val = Math.max(0, Math.min(255, Math.round((wave1 * 0.35 + wave2 * 0.35 + noise * 0.3) * 255)));

        img.data[idx] = val;
        img.data[idx + 1] = val;
        img.data[idx + 2] = val;
        img.data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    return configureRepeatingTexture(THREE, c, 6, 6, false);
  }

  function createSunHaloTexture(THREE) {
    var size = 256;
    var c = makeCanvas(size);
    var ctx = c.getContext('2d');
    var half = size * 0.5;

    var grad = ctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 252, 232, 0.95)');
    grad.addColorStop(0.16, 'rgba(255, 232, 178, 0.65)');
    grad.addColorStop(0.42, 'rgba(255, 196, 128, 0.22)');
    grad.addColorStop(0.72, 'rgba(255, 168, 96, 0.06)');
    grad.addColorStop(1.0, 'rgba(255, 160, 80, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createContactShadowTexture(THREE) {
    var size = 128;
    var c = makeCanvas(size);
    var ctx = c.getContext('2d');
    var half = size * 0.5;

    var grad = ctx.createRadialGradient(half, half, 2, half, half, half);
    grad.addColorStop(0.0, 'rgba(8, 12, 18, 0.62)');
    grad.addColorStop(0.42, 'rgba(8, 12, 18, 0.36)');
    grad.addColorStop(0.75, 'rgba(8, 12, 18, 0.10)');
    grad.addColorStop(1.0, 'rgba(8, 12, 18, 0.0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // -------------------------------------------------------------------------
  // Injected CSS for Cinema Mode & Compact Phase 6.e Controls
  // -------------------------------------------------------------------------
  function injectStyles() {
    if (global.document.getElementById('phase6e-style-tag')) {
      return;
    }
    var style = global.document.createElement('style');
    style.id = 'phase6e-style-tag';
    style.textContent = [
      '/* Phase 6.e — Visual Realism & Cinema Mode */',
      '#phase6e-pill {',
      '  position: fixed;',
      '  bottom: 184px;',
      '  left: 12px;',
      '  z-index: 42;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 5px 8px;',
      '  border-radius: 12px;',
      '  background: rgba(11, 20, 34, 0.72);',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  backdrop-filter: blur(10px);',
      '  -webkit-backdrop-filter: blur(10px);',
      '  color: #e2e8f0;',
      '  font: 600 11px/1 system-ui, -apple-system, sans-serif;',
      '  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);',
      '}',
      '#phase6e-pill .p6e-tag {',
      '  color: #fbbf24;',
      '  font-weight: 700;',
      '  letter-spacing: 0.02em;',
      '  margin-right: 2px;',
      '}',
      '#phase6e-pill button {',
      '  appearance: none;',
      '  border: 1px solid rgba(255, 255, 255, 0.16);',
      '  background: rgba(255, 255, 255, 0.08);',
      '  color: #f8fafc;',
      '  border-radius: 8px;',
      '  padding: 4px 8px;',
      '  font: 600 11px/1 system-ui, -apple-system, sans-serif;',
      '  cursor: pointer;',
      '  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;',
      '}',
      '#phase6e-pill button:hover {',
      '  background: rgba(251, 191, 36, 0.22);',
      '  border-color: rgba(251, 191, 36, 0.55);',
      '}',
      '#phase6e-pill button.active {',
      '  background: rgba(251, 191, 36, 0.28);',
      '  border-color: rgba(251, 191, 36, 0.72);',
      '  color: #fef3c7;',
      '}',
      '/* Cinema Mode Vignette & Exit Chip */',
      '#nw-cinema-vignette {',
      '  position: fixed;',
      '  inset: 0;',
      '  pointer-events: none;',
      '  z-index: 35;',
      '  opacity: 0;',
      '  transition: opacity 280ms ease;',
      '  background: radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 56%, rgba(4, 8, 16, 0.52) 100%);',
      '}',
      'body.nw-cinema-mode #nw-cinema-vignette {',
      '  opacity: 1;',
      '}',
      '#nw-cinema-exit {',
      '  position: fixed;',
      '  bottom: 18px;',
      '  left: 50%;',
      '  transform: translateX(-50%);',
      '  z-index: 120;',
      '  display: none;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 7px 14px;',
      '  border-radius: 999px;',
      '  background: rgba(9, 15, 26, 0.62);',
      '  border: 1px solid rgba(255, 255, 255, 0.22);',
      '  backdrop-filter: blur(8px);',
      '  -webkit-backdrop-filter: blur(8px);',
      '  color: #f8fafc;',
      '  font: 600 12px/1 system-ui, -apple-system, sans-serif;',
      '  cursor: pointer;',
      '  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);',
      '}',
      'body.nw-cinema-mode #nw-cinema-exit {',
      '  display: inline-flex;',
      '}',
      '/* Hide ALL floating HUD pill bars in Cinema Mode (keep modals & canvas) */',
      'body.nw-cinema-mode #hud-top-left,',
      'body.nw-cinema-mode #hud-top-right,',
      'body.nw-cinema-mode #controls-3d-bar,',
      'body.nw-cinema-mode #phase4-layer-bar,',
      'body.nw-cinema-mode #zoom-controls,',
      'body.nw-cinema-mode #minimap-wrap,',
      'body.nw-cinema-mode #hud-bottom-right,',
      'body.nw-cinema-mode #trek-tracker-pill,',
      'body.nw-cinema-mode #player-hud-bar,',
      'body.nw-cinema-mode #interact-prompt,',
      'body.nw-cinema-mode #touch-dpad-wrap,',
      'body.nw-cinema-mode #phase6-pill-bar,',
      'body.nw-cinema-mode #phase6b-bar,',
      'body.nw-cinema-mode #phase6c-pill,',
      'body.nw-cinema-mode #phase6d-bar,',
      'body.nw-cinema-mode #phase6e-pill {',
      '  opacity: 0 !important;',
      '  pointer-events: none !important;',
      '  transition: opacity 220ms ease;',
      '}',
      '@media (max-width: 720px) {',
      '  #phase6e-pill {',
      '    bottom: auto;',
      '    top: 108px;',
      '    left: 8px;',
      '    padding: 4px 6px;',
      '    gap: 4px;',
      '  }',
      '  #phase6e-pill .p6e-tag { display: none; }',
      '}',
    ].join('\n');
    global.document.head.appendChild(style);
  }

  // -------------------------------------------------------------------------
  // Main Visual Realism System
  // -------------------------------------------------------------------------
  function initRealismUpgrade(engine) {
    if (!engine || !engine.ready || !engine.THREE || !engine.scene || !engine.renderer) {
      return null;
    }

    var THREE = engine.THREE;
    var scene = engine.scene;
    var renderer = engine.renderer;

    var state = {
      enabled: true,
      shadowsEnabled: engine.getQuality() !== 'low',
      cinemaMode: false,
      goldenHourPreset: false,
      upgradedMaterials: 0,
      shadowMapSize: engine.getQuality() === 'high' ? 2048 : 1024,
      lastScanAt: 0,
      lastSkyHour: -999,
      elapsed: 0,
    };

    // 1. Build procedural PBR textures once
    var terrainTex = createTerrainTextures(THREE);
    var roadTex = createRoadTextures(THREE);
    var masonryTex = createMasonryTextures(THREE);
    var waterBump = createWaterRippleTexture(THREE);
    var sunHaloTex = createSunHaloTexture(THREE);
    var contactShadowTex = createContactShadowTexture(THREE);

    // 2. Locate core engine lights, sky dome & sun disc directly in scene graph
    var sunLight = null;
    var hemiLight = null;
    var fillLight = null;
    var skyDome = null;
    var sunDisc = null;

    scene.traverse(function (obj) {
      if (obj.isDirectionalLight) {
        if (!sunLight || obj.intensity > sunLight.intensity) {
          fillLight = sunLight;
          sunLight = obj;
        } else if (!fillLight) {
          fillLight = obj;
        }
      } else if (obj.isHemisphereLight && !hemiLight) {
        hemiLight = obj;
      } else if (obj.isMesh && obj.geometry && obj.geometry.type === 'SphereGeometry') {
        if (obj.material && obj.material.side === THREE.BackSide && !skyDome) {
          skyDome = obj;
        } else if (obj.material && obj.material.isMeshBasicMaterial && obj.geometry.parameters && obj.geometry.parameters.radius >= 200) {
          sunDisc = obj;
        }
      }
    });

    // Ensure sun light has a dedicated target node for moving soft shadow frustum
    var sunTarget = new THREE.Object3D();
    sunTarget.name = 'realism-sun-target';
    scene.add(sunTarget);
    if (sunLight) {
      sunLight.target = sunTarget;
    }

    // 3. Configure ACES Filmic Tone Mapping + Soft PCF Shadows
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.physicallyCorrectLights = false; // keep existing light intensities balanced

    function configureShadows() {
      var q = engine.getQuality ? engine.getQuality() : 'medium';
      var allowShadows = state.shadowsEnabled && q !== 'low';
      var mapSize = q === 'high' ? 2048 : 1024;
      state.shadowMapSize = mapSize;

      renderer.shadowMap.enabled = allowShadows;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.shadowMap.autoUpdate = true;

      if (sunLight) {
        sunLight.castShadow = allowShadows;
        if (sunLight.shadow) {
          if (sunLight.shadow.mapSize.x !== mapSize || sunLight.shadow.mapSize.y !== mapSize) {
            if (sunLight.shadow.map) {
              sunLight.shadow.map.dispose();
              sunLight.shadow.map = null;
            }
            sunLight.shadow.mapSize.set(mapSize, mapSize);
          }
          var cam = sunLight.shadow.camera;
          var span = q === 'high' ? 320 : 220;
          cam.left = -span;
          cam.right = span;
          cam.top = span;
          cam.bottom = -span;
          cam.near = 10;
          cam.far = 2600;
          cam.updateProjectionMatrix();
          sunLight.shadow.bias = -0.00055;
          sunLight.shadow.normalBias = 0.08;
        }
      }
    }

    configureShadows();

    // 4. Sun Halo Sprite (additive atmospheric glow synced to sunDisc)
    var haloMat = new THREE.SpriteMaterial({
      map: sunHaloTex,
      color: 0xffe4b2,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    var sunHalo = new THREE.Sprite(haloMat);
    sunHalo.name = 'realism-sun-halo';
    sunHalo.scale.set(2900, 2900, 1);
    scene.add(sunHalo);

    // 5. Sky Dome Dynamic Atmospheric Scattering Gradient
    var tmpColor = new THREE.Color();
    var cZenithDay = new THREE.Color(0x1b4f9c);
    var cMidDay = new THREE.Color(0x5da4dc);
    var cHorizDay = new THREE.Color(0xcce6f8);
    var cGroundHaze = new THREE.Color(0x46584b);

    var cZenithDusk = new THREE.Color(0x1e2c59);
    var cMidDusk = new THREE.Color(0x8e5d7a);
    var cHorizDusk = new THREE.Color(0xf49d62);

    var cZenithNight = new THREE.Color(0x040914);
    var cMidNight = new THREE.Color(0x0b162c);
    var cHorizNight = new THREE.Color(0x162540);

    var curZenith = new THREE.Color();
    var curMid = new THREE.Color();
    var curHoriz = new THREE.Color();

    function updateSkyGradient(hour) {
      if (!skyDome || !skyDome.geometry || !skyDome.geometry.attributes.position) {
        return;
      }
      var h = ((WORLD.api.safeNumber(hour, 10.5) % 24) + 24) % 24;
      var angle = ((h - 6) / 12) * Math.PI;
      var elev = Math.sin(angle);
      var dayFactor = WORLD.api.clamp((elev + 0.14) / 0.72, 0, 1);
      var goldenFactor = WORLD.api.clamp(1 - Math.abs(elev - 0.14) * 3.2, 0, 1) * (elev > -0.18 ? 1 : 0);

      curZenith.copy(cZenithNight).lerp(cZenithDay, dayFactor).lerp(cZenithDusk, goldenFactor * 0.65);
      curMid.copy(cMidNight).lerp(cMidDay, dayFactor).lerp(cMidDusk, goldenFactor * 0.68);
      curHoriz.copy(cHorizNight).lerp(cHorizDay, dayFactor).lerp(cHorizDusk, goldenFactor * 0.85);

      var pos = skyDome.geometry.attributes.position;
      var colAttr = skyDome.geometry.attributes.color;
      if (!colAttr || colAttr.count !== pos.count) {
        colAttr = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
        skyDome.geometry.setAttribute('color', colAttr);
      }

      var skyRadius = skyDome.geometry.parameters && skyDome.geometry.parameters.radius ? skyDome.geometry.parameters.radius : 24000;
      for (var i = 0; i < pos.count; i++) {
        var ny = pos.getY(i) / skyRadius;
        if (ny >= 0.25) {
          tmpColor.copy(curMid).lerp(curZenith, Math.pow(Math.min(1, (ny - 0.25) / 0.75), 0.75));
        } else if (ny >= 0) {
          tmpColor.copy(curHoriz).lerp(curMid, Math.pow(ny / 0.25, 0.82));
        } else {
          tmpColor.copy(curHoriz).lerp(cGroundHaze, Math.min(1, -ny * 2.5));
        }
        colAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
      }
      colAttr.needsUpdate = true;

      // Sync sun halo & ACES exposure
      if (sunDisc) {
        sunHalo.position.copy(sunDisc.position);
        sunHalo.visible = sunDisc.visible && elev > -0.14;
        haloMat.opacity = WORLD.api.clamp(0.45 + goldenFactor * 0.35 + dayFactor * 0.15, 0.1, 0.88);
        haloMat.color.setHex(goldenFactor > 0.35 ? 0xffae66 : 0xfff0c8);
      }

      if (hemiLight) {
        var skyBounce = new THREE.Color(0xc5e4ff).lerp(new THREE.Color(0xffcfa6), goldenFactor * 0.55);
        var groundBounce = new THREE.Color(0x4b563c).lerp(new THREE.Color(0x5c4332), goldenFactor * 0.45);
        hemiLight.color.copy(skyBounce);
        hemiLight.groundColor.copy(groundBounce);
        hemiLight.intensity = 0.28 + dayFactor * 0.72;
      }

      if (sunLight) {
        sunLight.color.setHex(goldenFactor > 0.3 ? 0xffb876 : 0xfff4dc);
        sunLight.intensity = 0.18 + dayFactor * 1.48 + goldenFactor * 0.18;
      }

      if (fillLight) {
        fillLight.color.setHex(goldenFactor > 0.3 ? 0x6ea8e5 : 0x8cc0f2);
        fillLight.intensity = 0.16 + dayFactor * 0.30;
      }

      renderer.toneMappingExposure = state.enabled
        ? 0.96 + dayFactor * 0.18 + goldenFactor * 0.12
        : 1.06;

      state.lastSkyHour = h;
    }

    // 6. Safe In-Place Material Upgrade (R128 InstancedMesh-safe)
    var upgradedMatUUIDs = new Set();
    var patchedMaterials = [];

    function isInGroup(obj, targetGroup) {
      if (!targetGroup) return false;
      var cur = obj;
      while (cur) {
        if (cur === targetGroup) return true;
        cur = cur.parent;
      }
      return false;
    }

    function applyMaterialUpgrade(mesh, layerKind) {
      var mat = mesh.material;
      if (!mat || Array.isArray(mat)) return;

      // Never touch sky dome, sprites, points, lines, or shaders
      if (!mat.isMeshStandardMaterial && !mat.isMeshLambertMaterial && !mat.isMeshPhongMaterial) {
        return;
      }
      // Keep transparent mist, water glow, glass, lanterns untouched for color fidelity
      if (mat.transparent && layerKind !== 'water') {
        return;
      }

      var uuid = mat.uuid;
      var alreadyDone = upgradedMatUUIDs.has(uuid);

      if (state.shadowsEnabled) {
        if (layerKind === 'terrain' || layerKind === 'roads') {
          mesh.receiveShadow = true;
        } else if (layerKind === 'cities' || layerKind === 'landmarks' || layerKind === 'props') {
          mesh.receiveShadow = true;
          // Only cast shadows on non-massive meshes to stay 60 FPS on i5 iGPU
          if (!mesh.isInstancedMesh || mesh.count <= 260) {
            mesh.castShadow = true;
          }
        }
      }

      if (alreadyDone || mat.map) return;

      // Backup original settings once so user can toggle Realism On/Off cleanly
      var backup = {
        mat: mat,
        flatShading: !!mat.flatShading,
        roughness: typeof mat.roughness === 'number' ? mat.roughness : null,
        metalness: typeof mat.metalness === 'number' ? mat.metalness : null,
      };

      if (layerKind === 'terrain') {
        mat.flatShading = false;
        mat.map = terrainTex.map;
        mat.bumpMap = terrainTex.bumpMap;
        mat.bumpScale = 0.55;
        mat.roughnessMap = terrainTex.roughnessMap;
        if (typeof mat.roughness === 'number') mat.roughness = 0.92;
        if (typeof mat.metalness === 'number') mat.metalness = 0.02;
        mat.needsUpdate = true;
        upgradedMatUUIDs.add(uuid);
        patchedMaterials.push(backup);
        state.upgradedMaterials += 1;
      } else if (layerKind === 'roads') {
        mat.map = roadTex.map;
        mat.bumpMap = roadTex.bumpMap;
        mat.bumpScale = 0.18;
        mat.roughnessMap = roadTex.roughnessMap;
        if (typeof mat.roughness === 'number') mat.roughness = 0.85;
        mat.needsUpdate = true;
        upgradedMatUUIDs.add(uuid);
        patchedMaterials.push(backup);
        state.upgradedMaterials += 1;
      } else if (layerKind === 'cities' || layerKind === 'landmarks') {
        mat.map = masonryTex.map;
        mat.bumpMap = masonryTex.bumpMap;
        mat.bumpScale = 0.14;
        mat.roughnessMap = masonryTex.roughnessMap;
        if (typeof mat.roughness === 'number') mat.roughness = Math.min(0.95, Math.max(0.68, mat.roughness));
        mat.needsUpdate = true;
        upgradedMatUUIDs.add(uuid);
        patchedMaterials.push(backup);
        state.upgradedMaterials += 1;
      } else if (layerKind === 'water') {
        mat.bumpMap = waterBump;
        mat.bumpScale = 0.18;
        if (typeof mat.roughness === 'number') mat.roughness = 0.14;
        if (typeof mat.metalness === 'number') mat.metalness = 0.28;
        mat.needsUpdate = true;
        upgradedMatUUIDs.add(uuid);
        patchedMaterials.push(backup);
        state.upgradedMaterials += 1;
      }
    }

    function upgradeSceneMaterials() {
      if (!state.enabled) return;
      var groups = engine.groups || {};

      scene.traverse(function (obj) {
        if (!obj.isMesh || obj === skyDome || obj === sunDisc) return;

        var layerKind = null;
        if (isInGroup(obj, groups.terrain)) {
          layerKind = 'terrain';
        } else if (isInGroup(obj, groups.roads)) {
          layerKind = 'roads';
        } else if (isInGroup(obj, groups.water)) {
          layerKind = 'water';
        } else if (isInGroup(obj, groups.cities)) {
          layerKind = 'cities';
        } else if (isInGroup(obj, groups.landmarks)) {
          layerKind = 'landmarks';
        } else if (isInGroup(obj, groups.props)) {
          layerKind = 'props';
        } else {
          var n = String(obj.name || '').toLowerCase();
          if (n.indexOf('road') !== -1 || n.indexOf('highway') !== -1 || n.indexOf('bridge-deck') !== -1) {
            layerKind = 'roads';
          } else if (n.indexOf('river') !== -1 || n.indexOf('lake') !== -1 || n.indexOf('water') !== -1) {
            layerKind = 'water';
          } else if (n.indexOf('building') !== -1 || n.indexOf('house') !== -1 || n.indexOf('village') !== -1 || n.indexOf('temple') !== -1 || n.indexOf('stupa') !== -1) {
            layerKind = 'cities';
          }
        }

        if (layerKind) {
          applyMaterialUpgrade(obj, layerKind);
        }
      });
    }

    function setRealismEnabled(next) {
      state.enabled = !!next;
      if (state.enabled) {
        upgradedMatUUIDs.clear();
        patchedMaterials = [];
        upgradeSceneMaterials();
      } else {
        for (var i = 0; i < patchedMaterials.length; i++) {
          var rec = patchedMaterials[i];
          var m = rec.mat;
          m.map = null;
          m.bumpMap = null;
          m.roughnessMap = null;
          m.flatShading = rec.flatShading;
          if (rec.roughness !== null) m.roughness = rec.roughness;
          if (rec.metalness !== null) m.metalness = rec.metalness;
          m.needsUpdate = true;
        }
        upgradedMatUUIDs.clear();
        patchedMaterials = [];
      }
      updateSkyGradient(WORLD.state.timeOfDay || 10.5);
      syncPillUI();
    }

    // 7. Grounded Contact AO Shadow Blobs (Player + Vehicles + Nearby Dynamic Props)
    var shadowGroup = new THREE.Group();
    shadowGroup.name = 'realism-contact-shadows';
    scene.add(shadowGroup);

    var shadowBlobGeo = new THREE.PlaneGeometry(1, 1);
    shadowBlobGeo.rotateX(-Math.PI / 2);

    function makeContactBlob(scaleX, scaleZ, baseOpacity) {
      var mat = new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      var mesh = new THREE.Mesh(shadowBlobGeo, mat);
      mesh.scale.set(scaleX, 1, scaleZ);
      mesh.visible = false;
      mesh.renderOrder = 2;
      shadowGroup.add(mesh);
      return { mesh: mesh, mat: mat, baseOpacity: baseOpacity, scaleX: scaleX, scaleZ: scaleZ };
    }

    var playerShadow = makeContactBlob(3.4, 3.4, 0.72);
    var vehicleShadow = makeContactBlob(6.8, 10.2, 0.76);
    var propShadows = [];
    for (var pIdx = 0; pIdx < 12; pIdx++) {
      propShadows.push(makeContactBlob(2.6, 2.6, 0.56));
    }

    function getGroundY(x, z) {
      if (WORLD.api.getElevationAt) {
        return engine.getScaleY(WORLD.api.getElevationAt(x, z));
      }
      return 0;
    }

    function alignBlobToTerrain(blob, x, y, z, yaw, radiusX, radiusZ) {
      var gy = getGroundY(x, z);
      var heightAbove = Math.max(0, y - gy);
      if (heightAbove > 28) {
        blob.mesh.visible = false;
        return;
      }

      // Fade & widen softly with jump/drop height
      var fade = WORLD.api.clamp(1 - heightAbove / 22, 0.12, 1);
      var spread = 1 + Math.min(0.9, heightAbove * 0.045);

      var ex = getGroundY(x + 1.5, z) - getGroundY(x - 1.5, z);
      var ez = getGroundY(x, z + 1.5) - getGroundY(x, z - 1.5);
      var slopeX = Math.atan2(ex, 3.0);
      var slopeZ = Math.atan2(ez, 3.0);

      blob.mesh.visible = true;
      blob.mesh.position.set(x, gy + 0.12, z);
      blob.mesh.rotation.set(slopeZ, yaw || 0, -slopeX);
      blob.mesh.scale.set((radiusX || blob.scaleX) * spread, 1, (radiusZ || blob.scaleZ) * spread);
      blob.mat.opacity = blob.baseOpacity * fade;
    }

    function updateContactShadows() {
      // Player avatar contact shadow
      var playerSys = WORLD.api.getSystem ? WORLD.api.getSystem('player/playerController3d') : null;
      if (playerSys && playerSys.isActive && playerSys.isActive() && playerSys.getPosition) {
        var pp = playerSys.getPosition();
        if (pp && typeof pp.x === 'number') {
          var pyaw = playerSys.getYaw ? playerSys.getYaw() : 0;
          alignBlobToTerrain(playerShadow, pp.x, pp.y || getGroundY(pp.x, pp.z), pp.z, pyaw, 3.4, 3.4);
        } else {
          playerShadow.mesh.visible = false;
        }
      } else {
        playerShadow.mesh.visible = false;
      }

      // Driveable vehicle contact shadow
      var vehSys = WORLD.api.getSystem ? WORLD.api.getSystem('vehicles/nepalVehicles3d') : null;
      if (vehSys && vehSys.getState) {
        var vs = vehSys.getState();
        if (vs && typeof vs.x === 'number' && vs.active) {
          var vType = String(vs.vehicle || 'jeep').toLowerCase();
          var rx = vType === 'bus' ? 6.2 : vType === 'bike' ? 2.2 : 4.8;
          var rz = vType === 'bus' ? 14.5 : vType === 'bike' ? 4.4 : 8.2;
          alignBlobToTerrain(vehicleShadow, vs.x, vs.y || getGroundY(vs.x, vs.z), vs.z, vs.heading || 0, rx, rz);
        } else {
          vehicleShadow.mesh.visible = false;
        }
      } else {
        vehicleShadow.mesh.visible = false;
      }

      // Dynamic physics props (closest 12 bodies around camera target)
      var physSys = WORLD.api.getSystem ? WORLD.api.getSystem('physics/physicsWorld3d') : null;
      var bodies = physSys && physSys.getBodies ? physSys.getBodies() : null;
      if (bodies && bodies.length > 0) {
        var tx = engine.rig ? engine.rig.targetX : 0;
        var tz = engine.rig ? engine.rig.targetZ : 0;
        var near = [];
        for (var i = 0; i < bodies.length; i++) {
          var b = bodies[i];
          if (!b || !b.pos) continue;
          var dx = b.pos.x - tx;
          var dz = b.pos.z - tz;
          var d2 = dx * dx + dz * dz;
          if (d2 < 320 * 320) {
            near.push({ body: b, d2: d2 });
          }
        }
        near.sort(function (a, b) { return a.d2 - b.d2; });
        for (var s = 0; s < propShadows.length; s++) {
          if (s < near.length) {
            var nb = near[s].body;
            var r = (nb.radius || 1.2) * 2.5;
            alignBlobToTerrain(propShadows[s], nb.pos.x, nb.pos.y, nb.pos.z, 0, r, r);
          } else {
            propShadows[s].mesh.visible = false;
          }
        }
      } else {
        for (var k = 0; k < propShadows.length; k++) {
          propShadows[k].mesh.visible = false;
        }
      }
    }

    // 8. Cinema / Photo Mode (Z) + Compact HUD Controls
    injectStyles();

    var vignetteEl = global.document.getElementById('nw-cinema-vignette');
    if (!vignetteEl) {
      vignetteEl = global.document.createElement('div');
      vignetteEl.id = 'nw-cinema-vignette';
      global.document.body.appendChild(vignetteEl);
    }

    var exitChipEl = global.document.getElementById('nw-cinema-exit');
    if (!exitChipEl) {
      exitChipEl = global.document.createElement('button');
      exitChipEl.id = 'nw-cinema-exit';
      exitChipEl.type = 'button';
      exitChipEl.textContent = 'Cinema Mode — press Z or Esc to show HUD';
      exitChipEl.addEventListener('click', function () {
        setCinemaMode(false);
      });
      global.document.body.appendChild(exitChipEl);
    }

    var pillEl = global.document.getElementById('phase6e-pill');
    if (!pillEl) {
      pillEl = global.document.createElement('div');
      pillEl.id = 'phase6e-pill';
      pillEl.innerHTML = [
        '<span class="p6e-tag">6.e</span>',
        '<button id="p6e-btn-cinema" type="button" title="Toggle Cinema / Photo Mode (Z)">Cinema (Z)</button>',
        '<button id="p6e-btn-shadows" type="button" title="Toggle Soft Directional Shadows">Shadows</button>',
        '<button id="p6e-btn-pbr" type="button" title="Toggle Procedural PBR Textures">PBR</button>',
        '<button id="p6e-btn-golden" type="button" title="Jump to Golden Hour Lighting">Golden Hr</button>',
      ].join('');
      global.document.body.appendChild(pillEl);
    }

    var btnCinema = global.document.getElementById('p6e-btn-cinema');
    var btnShadows = global.document.getElementById('p6e-btn-shadows');
    var btnPbr = global.document.getElementById('p6e-btn-pbr');
    var btnGolden = global.document.getElementById('p6e-btn-golden');

    function syncPillUI() {
      if (btnCinema) btnCinema.classList.toggle('active', state.cinemaMode);
      if (btnShadows) {
        btnShadows.classList.toggle('active', state.shadowsEnabled);
        btnShadows.textContent = state.shadowsEnabled ? 'Shadows: On' : 'Shadows: Off';
      }
      if (btnPbr) {
        btnPbr.classList.toggle('active', state.enabled);
        btnPbr.textContent = state.enabled ? 'PBR: On' : 'PBR: Off';
      }
      if (btnGolden) btnGolden.classList.toggle('active', state.goldenHourPreset);
    }

    function setCinemaMode(next) {
      state.cinemaMode = !!next;
      global.document.body.classList.toggle('nw-cinema-mode', state.cinemaMode);
      syncPillUI();
    }

    function toggleGoldenHour() {
      state.goldenHourPreset = !state.goldenHourPreset;
      var targetHour = state.goldenHourPreset ? 17.45 : 10.5;
      if (engine.updateDayNight) {
        engine.updateDayNight(targetHour);
      } else {
        WORLD.state.timeOfDay = targetHour;
      }
      var slider = global.document.getElementById('time-of-day-slider');
      var readout = global.document.getElementById('time-of-day-readout');
      if (slider) slider.value = String(targetHour);
      if (readout) {
        var hh = Math.floor(targetHour);
        var mm = Math.round((targetHour - hh) * 60);
        readout.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
      }
      updateSkyGradient(targetHour);
      syncPillUI();
    }

    if (btnCinema) {
      btnCinema.addEventListener('click', function () {
        setCinemaMode(!state.cinemaMode);
      });
    }
    if (btnShadows) {
      btnShadows.addEventListener('click', function () {
        state.shadowsEnabled = !state.shadowsEnabled;
        configureShadows();
        syncPillUI();
      });
    }
    if (btnPbr) {
      btnPbr.addEventListener('click', function () {
        setRealismEnabled(!state.enabled);
      });
    }
    if (btnGolden) {
      btnGolden.addEventListener('click', toggleGoldenHour);
    }

    // Keyboard shortcuts: Z toggles Cinema Mode, Esc exits Cinema Mode
    global.addEventListener('keydown', function (ev) {
      var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;

      if (ev.key === 'z' || ev.key === 'Z') {
        setCinemaMode(!state.cinemaMode);
      } else if (ev.key === 'Escape' && state.cinemaMode) {
        setCinemaMode(false);
      }
    });

    // React to quality preset & time-of-day hooks
    if (WORLD.hooks && WORLD.hooks.on) {
      WORLD.hooks.on('engine3d:qualityChanged', function () {
        WORLD.api.safeExecute(MODULE_ID, configureShadows, null);
      }, MODULE_ID);
      WORLD.hooks.on('environment:timeChanged', function (payload) {
        var hr = payload && typeof payload.hour === 'number' ? payload.hour : WORLD.state.timeOfDay;
        WORLD.api.safeExecute(MODULE_ID, function () { updateSkyGradient(hr); }, null);
      }, MODULE_ID);
      WORLD.hooks.on('terrain:chunksUpdated', function () {
        state.lastScanAt = 0; // trigger swift material upgrade for new terrain chunks
      }, MODULE_ID);
    }

    // 9. Per-Frame Realism Loop (Shadow Frustum Follow, Water Ripple Scroll, Contact AO)
    var lastFrameTs = global.performance && global.performance.now ? global.performance.now() : Date.now();
    var rafId = null;

    function tick(nowTs) {
      rafId = global.requestAnimationFrame(tick);
      var dt = Math.min(0.05, Math.max(0.001, ((nowTs || Date.now()) - lastFrameTs) / 1000));
      lastFrameTs = nowTs || Date.now();
      state.elapsed += dt;

      WORLD.api.safeExecute(MODULE_ID, function () {
        // Scroll water ripple bump smoothly
        if (state.enabled && waterBump) {
          waterBump.offset.x = (state.elapsed * 0.032) % 1;
          waterBump.offset.y = (state.elapsed * 0.021) % 1;
        }

        // Keep directional soft shadow frustum tightly centered on camera target
        if (state.shadowsEnabled && sunLight && engine.rig) {
          var tx = engine.rig.targetX || 0;
          var ty = engine.rig.targetY || 0;
          var tz = engine.rig.targetZ || 0;
          sunTarget.position.set(tx, ty, tz);

          // Shift light direction smoothly with time of day so shadows match sun angle
          var h = ((WORLD.api.safeNumber(WORLD.state.timeOfDay, 10.5) % 24) + 24) % 24;
          var angle = ((h - 6) / 12) * Math.PI;
          var elev = Math.max(0.18, Math.sin(angle));
          var dist = 560;
          sunLight.position.set(
            tx + Math.cos(angle) * dist * 0.85,
            ty + elev * dist,
            tz + Math.sin(angle * 0.5) * 260
          );
        }

        // Update dynamic sky gradient when hour shifts
        var curHour = WORLD.state.timeOfDay || 10.5;
        if (Math.abs(curHour - state.lastSkyHour) > 0.04) {
          updateSkyGradient(curHour);
        }

        // Sync sun halo with sunDisc each frame (camera follows rig target)
        if (sunDisc && sunHalo) {
          sunHalo.position.copy(sunDisc.position);
        }

        // Update grounded contact AO shadow discs
        updateContactShadows();

        // Periodically upgrade newly streamed chunks / meshes
        if (state.enabled && state.elapsed - state.lastScanAt > 1.2) {
          state.lastScanAt = state.elapsed;
          upgradeSceneMaterials();
        }
      }, null);
    }

    // Kick off initial upgrade pass right away
    updateSkyGradient(WORLD.state.timeOfDay || 10.5);
    upgradeSceneMaterials();
    syncPillUI();
    rafId = global.requestAnimationFrame(tick);

    var sys = {
      ready: true,
      setCinemaMode: setCinemaMode,
      isCinemaMode: function () { return state.cinemaMode; },
      setShadowsEnabled: function (v) {
        state.shadowsEnabled = !!v;
        configureShadows();
        syncPillUI();
      },
      setRealismEnabled: setRealismEnabled,
      toggleGoldenHour: toggleGoldenHour,
      upgradeNow: upgradeSceneMaterials,
      getStats: function () {
        return {
          enabled: state.enabled,
          shadows: state.shadowsEnabled,
          shadowMapSize: state.shadowMapSize,
          upgradedMaterials: state.upgradedMaterials,
          cinemaMode: state.cinemaMode,
        };
      },
      dispose: function () {
        if (rafId !== null && global.cancelAnimationFrame) {
          global.cancelAnimationFrame(rafId);
        }
      },
    };

    if (WORLD.api.registerSystem) {
      WORLD.api.registerSystem(MODULE_ID, sys);
    }
    if (WORLD.api.setModuleHealth) {
      WORLD.api.setModuleHealth(
        MODULE_ID,
        'ok',
        'PBR textures · soft shadows (' + state.shadowMapSize + 'px) · sky dome · Cinema (Z)'
      );
    }
    return sys;
  }

  // Auto-boot gracefully once graphics/engine3d is ready (order-independent)
  var bootAttempts = 0;
  function tryAutoBoot() {
    if (WORLD.api.getSystem && WORLD.api.getSystem(MODULE_ID)) return;
    var engine = WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (engine && engine.ready) {
      WORLD.api.safeExecute(MODULE_ID, function () {
        initRealismUpgrade(engine);
      }, null);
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

  WORLD.realismUpgrade3dFactory = initRealismUpgrade;
  /* __CBP_INSERT__ */
})(window);
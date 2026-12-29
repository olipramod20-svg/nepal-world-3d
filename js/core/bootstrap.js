/**
 * Nepal World 3D — Phase 1 Interactive Map Viewport & Bootstrap (js/core/bootstrap.js)
 * Phase 1 / 200+
 *
 * Smooth 60 FPS HTML5 Canvas world renderer showing:
 *   - 3 Nepal ecological belts (Himalaya snow ridges, lush Mid-Hills, Terai plains)
 *   - All 6 massive jungles with organic canopies & inside safari road hints
 *   - Major river networks (Saptakoshi, Bagmati, Narayani, Karnali, Mahakali)
 *   - All old heritage roads, mountain corridors, avenues, trails & East-West Highway
 *   - All 56 cities, towns & villages with directional landmarks plotted around each city
 *   - Live minimap, pan/zoom (mouse + touch), WASD/Arrow keys, Atlas search & fast travel
 *
 * Phase 2–3 will plug the Three.js 3D chunked terrain engine straight into WORLD.hooks.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD || !WORLD.atlas) {
    throw new Error('WORLD.api and worldAtlas.js must load before bootstrap.js');
  }

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const minimap = document.getElementById('minimap-canvas');
  const mctx = minimap.getContext('2d');

  let viewW = 1280;
  let viewH = 720;
  let dpr = Math.min(global.devicePixelRatio || 1, 2);

  let cityMap = new Map();
  let lastTime = performance.now();
  let fpsTimer = 0;
  let frameCounter = 0;
  let keys = new Set();

  const pointer = {
    active: false,
    id: null,
    lastX: 0,
    lastY: 0,
    pinchDist: 0,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function resize() {
    dpr = Math.min(global.devicePixelRatio || 1, 2);
    viewW = global.innerWidth;
    viewH = global.innerHeight;
    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToScreen(wx, wz) {
    const cam = WORLD.state.camera;
    return {
      x: (wx - cam.x) * cam.zoom + viewW * 0.5,
      y: (wz - cam.z) * cam.zoom + viewH * 0.5,
    };
  }

  function drawBackgroundBelts() {
    const topLeftZ = -WORLD.constants.HALF_HEIGHT;
    const h = WORLD.constants.WORLD_HEIGHT;

    const pTop = worldToScreen(0, topLeftZ).y;
    const pBot = worldToScreen(0, topLeftZ + h).y;
    const grad = ctx.createLinearGradient(0, pTop, 0, pBot);
    grad.addColorStop(0.0, '#1e2f47');   // High Himalaya slate-snow
    grad.addColorStop(0.24, '#243a4c');  // Alpine passes
    grad.addColorStop(0.36, '#1b3d38');  // Upper Mid-Hills
    grad.addColorStop(0.62, '#1f4534');  // Lush Green Hills
    grad.addColorStop(0.75, '#2b4a2f');  // Foothills
    grad.addColorStop(1.0, '#2a3e24');   // Terai Plains

    ctx.fillStyle = '#07101d';
    ctx.fillRect(0, 0, viewW, viewH);

    const wLeft = worldToScreen(-WORLD.constants.HALF_WIDTH, 0).x;
    const wRight = worldToScreen(WORLD.constants.HALF_WIDTH, 0).x;
    ctx.fillStyle = grad;
    ctx.fillRect(wLeft, pTop, wRight - wLeft, pBot - pTop);

    // Subtle chunk streaming grid (128m x 128m reference lines when zoomed in)
    const cam = WORLD.state.camera;
    if (cam.zoom >= 0.42) {
      const step = WORLD.constants.CHUNK_SIZE;
      const startX = Math.floor((cam.x - viewW / (2 * cam.zoom)) / step) * step;
      const endX = Math.ceil((cam.x + viewW / (2 * cam.zoom)) / step) * step;
      const startZ = Math.floor((cam.z - viewH / (2 * cam.zoom)) / step) * step;
      const endZ = Math.ceil((cam.z + viewH / (2 * cam.zoom)) / step) * step;

      ctx.strokeStyle = 'rgba(255,255,255,0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = startX; x <= endX; x += step) {
        const sx = worldToScreen(x, 0).x;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, viewH);
      }
      for (let z = startZ; z <= endZ; z += step) {
        const sy = worldToScreen(0, z).y;
        ctx.moveTo(0, sy);
        ctx.lineTo(viewW, sy);
      }
      ctx.stroke();
    }

    // Northern snowline accent contour
    const snowY = worldToScreen(0, -1420).y;
    ctx.strokeStyle = 'rgba(226, 240, 255, 0.22)';
    ctx.setLineDash([8, 10]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(wLeft, snowY);
    ctx.lineTo(wRight, snowY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawJungles() {
    const jungles = WORLD.api.getJungles();
    const zoom = WORLD.state.camera.zoom;
    for (let i = 0; i < jungles.length; i++) {
      const j = jungles[i];
      const p = worldToScreen(j.x, j.z);
      const rx = j.rx * zoom;
      const ry = j.rz * zoom;
      if (p.x + rx < -40 || p.x - rx > viewW + 40 || p.y + ry < -40 || p.y - ry > viewH + 40) {
        continue;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(16, 98, 64, 0.56)';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(8, rx), Math.max(6, ry), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inside safari track hint
      ctx.strokeStyle = 'rgba(246, 196, 69, 0.36)';
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(-rx * 0.65, ry * 0.15);
      ctx.quadraticCurveTo(0, -ry * 0.35, rx * 0.62, ry * 0.12);
      ctx.stroke();
      ctx.setLineDash([]);

      if (zoom >= 0.12) {
        ctx.fillStyle = '#a7f3d0';
        ctx.font = '600 ' + Math.round(Math.max(10, Math.min(14, 11 * Math.sqrt(zoom * 2.5)))) + 'px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(j.name, 0, 4);
      }
      ctx.restore();
    }
  }

  function drawRivers() {
    const rivers = WORLD.api.getRivers();
    const zoom = WORLD.state.camera.zoom;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < rivers.length; i++) {
      const pts = rivers[i].points;
      if (pts.length < 2) continue;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = Math.max(2, 16 * zoom);
      ctx.beginPath();
      for (let k = 0; k < pts.length; k++) {
        const s = worldToScreen(pts[k][0], pts[k][1]);
        if (k === 0) ctx.moveTo(s.x, s.y);
        else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRoads() {
    if (!WORLD.state.settings.showRoads) return;
    const roads = WORLD.api.getRoads();
    const zoom = WORLD.state.camera.zoom;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const a = cityMap.get(r.from);
      const b = cityMap.get(r.to);
      if (!a || !b) continue;
      const sa = worldToScreen(a.x, a.z);
      const sb = worldToScreen(b.x, b.z);

      if (r.kind === 'highway' || r.kind === 'avenue') {
        ctx.strokeStyle = 'rgba(246, 196, 69, 0.72)';
        ctx.lineWidth = Math.max(1.8, 5.2 * zoom);
        ctx.setLineDash([]);
      } else if (r.kind === 'old-road') {
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.52)';
        ctx.lineWidth = Math.max(1.2, 3.0 * zoom);
        ctx.setLineDash([5, 5]);
      } else if (r.kind === 'safari') {
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
        ctx.lineWidth = Math.max(1.2, 2.8 * zoom);
        ctx.setLineDash([4, 4]);
      } else if (r.kind === 'trail') {
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.58)';
        ctx.lineWidth = Math.max(1.0, 2.2 * zoom);
        ctx.setLineDash([3, 5]);
      } else {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.62)';
        ctx.lineWidth = Math.max(1.2, 3.2 * zoom);
        ctx.setLineDash([]);
      }

      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  function getLandmarkColor(type) {
    if (type === 'stupa' || type === 'temple') return '#f6c445';
    if (type === 'lake' || type === 'waterfall') return '#38bdf8';
    if (type === 'garden') return '#34d399';
    if (type === 'heritage' || type === 'tower') return '#fb923c';
    if (type === 'airport' || type === 'bridge') return '#e2e8f0';
    return '#c4b5fd';
  }

  function drawCitiesAndLandmarks() {
    const cities = WORLD.api.getCities();
    const zoom = WORLD.state.camera.zoom;

    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const p = worldToScreen(c.x, c.z);
      const rad = Math.max(4, c.radius * zoom * 0.45);
      if (p.x + rad < -80 || p.x - rad > viewW + 80 || p.y + rad < -80 || p.y - rad > viewH + 80) {
        continue;
      }

      // City urban footprint halo
      ctx.fillStyle =
        c.tier === 1
          ? 'rgba(246, 196, 69, 0.22)'
          : c.tier === 2
          ? 'rgba(56, 189, 248, 0.18)'
          : 'rgba(226, 232, 240, 0.12)';
      ctx.strokeStyle =
        c.tier === 1
          ? 'rgba(246, 196, 69, 0.85)'
          : c.tier === 2
          ? 'rgba(56, 189, 248, 0.78)'
          : 'rgba(226, 232, 240, 0.58)';
      ctx.lineWidth = c.tier === 1 ? 2 : 1.25;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Core node
      ctx.fillStyle = c.tier === 1 ? '#f6c445' : c.tier === 2 ? '#38bdf8' : '#e2e8f0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, c.tier === 1 ? 5.2 : 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Directional landmarks visible when zoomed in
      if (WORLD.state.settings.showLandmarks && zoom >= 0.45 && Array.isArray(c.landmarks)) {
        for (let k = 0; k < c.landmarks.length; k++) {
          const lm = c.landmarks[k];
          const lp = worldToScreen(c.x + (lm.dx || 0), c.z + (lm.dz || 0));
          ctx.fillStyle = getLandmarkColor(lm.type);
          ctx.beginPath();
          ctx.arc(lp.x, lp.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#07101d';
          ctx.lineWidth = 1;
          ctx.stroke();

          if (zoom >= 0.65) {
            ctx.fillStyle = '#e2e8f0';
            ctx.font = '500 11px system-ui, sans-serif';
            ctx.textAlign = 'left';
            ctx.fillText(lm.name, lp.x + 7, lp.y + 4);
          }
        }
      }

      // City label
      if (WORLD.state.settings.showLabels && (c.tier <= 2 || zoom >= 0.22)) {
        ctx.fillStyle = c.tier === 1 ? '#fef08a' : '#eef4ff';
        ctx.font = (c.tier === 1 ? '700 14px' : c.tier === 2 ? '600 12px' : '500 11px') + ' system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(c.name, p.x, p.y - rad - 6);
      }
    }
  }

  function drawCenterReticle() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    const cx = viewW * 0.5;
    const cy = viewH * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy);
    ctx.lineTo(cx + 10, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy + 10);
    ctx.stroke();
    ctx.restore();
  }

  function drawMinimap() {
    const mw = minimap.width;
    const mh = minimap.height;
    mctx.fillStyle = '#06101c';
    mctx.fillRect(0, 0, mw, mh);

    const mapX = function (x) { return ((x + WORLD.constants.HALF_WIDTH) / WORLD.constants.WORLD_WIDTH) * mw; };
    const mapY = function (z) { return ((z + WORLD.constants.HALF_HEIGHT) / WORLD.constants.WORLD_HEIGHT) * mh; };

    // Belt tint
    mctx.fillStyle = 'rgba(148,163,184,0.12)';
    mctx.fillRect(0, 0, mw, mh * 0.33);
    mctx.fillStyle = 'rgba(34,197,94,0.10)';
    mctx.fillRect(0, mh * 0.66, mw, mh * 0.34);

    // Jungles
    const jungles = WORLD.api.getJungles();
    mctx.fillStyle = 'rgba(52,211,153,0.45)';
    for (let i = 0; i < jungles.length; i++) {
      const j = jungles[i];
      mctx.beginPath();
      mctx.ellipse(
        mapX(j.x),
        mapY(j.z),
        (j.rx / WORLD.constants.WORLD_WIDTH) * mw,
        (j.rz / WORLD.constants.WORLD_HEIGHT) * mh,
        0,
        0,
        Math.PI * 2
      );
      mctx.fill();
    }

    // Cities
    const cities = WORLD.api.getCities();
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      mctx.fillStyle = c.tier === 1 ? '#f6c445' : c.tier === 2 ? '#38bdf8' : '#cbd5e1';
      mctx.beginPath();
      mctx.arc(mapX(c.x), mapY(c.z), c.tier === 1 ? 3.2 : 2, 0, Math.PI * 2);
      mctx.fill();
    }

    // Camera viewport box
    const cam = WORLD.state.camera;
    const vx = mapX(cam.x);
    const vy = mapY(cam.z);
    mctx.strokeStyle = '#fb7185';
    mctx.lineWidth = 1.5;
    mctx.strokeRect(vx - 5, vy - 3.5, 10, 7);
  }

  function updateHud() {
    const cam = WORLD.state.camera;
    const elev = WORLD.api.getElevationAt(cam.x, cam.z);
    const belt = WORLD.api.getBeltAt(cam.z);
    const nearest = WORLD.api.findNearestCity(cam.x, cam.z);
    const nearLms = WORLD.api.findNearbyLandmarks(cam.x, cam.z, 650);

    const locEl = el('hud-location');
    const regEl = el('hud-region');
    const fpsEl = el('hud-fps');
    const elevEl = el('hud-elev');
    const beltEl = el('hud-belt');
    const coordsEl = el('hud-coords');
    const lmEl = el('hud-landmarks');

    if (nearest && locEl && regEl) {
      locEl.textContent = nearest.city.name;
      regEl.textContent = nearest.city.region;
    }
    if (fpsEl) fpsEl.textContent = String(WORLD.state.stats.fps || '--');
    if (elevEl) elevEl.textContent = elev + 'm';
    if (beltEl) {
      beltEl.textContent =
        belt === 'himalaya' ? 'Himalaya' : belt === 'terai' ? 'Terai' : 'Mid-Hills';
    }
    if (coordsEl) coordsEl.textContent = Math.round(cam.x) + ', ' + Math.round(cam.z);
    if (lmEl) {
      if (nearLms.length > 0) {
        lmEl.textContent =
          'Near: ' +
          nearLms
            .slice(0, 3)
            .map(function (item) { return item.landmark.name; })
            .join(' · ');
      } else if (nearest && nearest.city.villages && nearest.city.villages.length > 0) {
        lmEl.textContent = 'Villages: ' + nearest.city.villages.slice(0, 3).join(', ');
      } else {
        lmEl.textContent = 'Explore Nepal Atlas — 56 cities & 6 jungles';
      }
    }
  }

  function updateControls(dt) {
    const cam = WORLD.state.camera;
    const speed = (680 / cam.zoom) * dt;
    if (keys.has('w') || keys.has('arrowup')) cam.z -= speed;
    if (keys.has('s') || keys.has('arrowdown')) cam.z += speed;
    if (keys.has('a') || keys.has('arrowleft')) cam.x -= speed;
    if (keys.has('d') || keys.has('arrowright')) cam.x += speed;

    // Smooth zoom interpolation
    cam.zoom += (cam.targetZoom - cam.zoom) * Math.min(1, dt * 10);
    WORLD.api.guardCameraAndPlayer();
  }

  function frame(now) {
    const rawDt = (now - lastTime) * 0.001;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    lastTime = now;

    if (!WORLD.state.paused) {
      WORLD.api.safeExecute('core/bootstrap', function () {
        updateControls(dt);
        WORLD.hooks.emit('frame:beforeRender', { dt });
        drawBackgroundBelts();
        drawJungles();
        drawRivers();
        drawRoads();
        drawCitiesAndLandmarks();
        drawCenterReticle();
        drawMinimap();
        WORLD.hooks.emit('frame:afterRender', { dt });
      });
    }

    frameCounter++;
    fpsTimer += rawDt;
    if (fpsTimer >= 0.4) {
      WORLD.state.stats.fps = Math.round(frameCounter / fpsTimer);
      frameCounter = 0;
      fpsTimer = 0;
      updateHud();
    }

    global.requestAnimationFrame(frame);
  }

  function populateFastTravel() {
    const sel = el('city-jump-select');
    if (!sel) return;
    sel.innerHTML = '';
    const cities = WORLD.api.getCities().slice().sort(function (a, b) {
      return a.tier - b.tier || a.name.localeCompare(b.name);
    });
    for (let i = 0; i < cities.length; i++) {
      const c = cities[i];
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name + ' (' + c.region + ')';
      if (c.id === 'kathmandu') opt.selected = true;
      sel.appendChild(opt);
    }
    sel.addEventListener('change', function () {
      WORLD.api.jumpToCity(sel.value);
      updateHud();
    });
  }

  function populateAtlasModal() {
    const regionSel = el('atlas-region-filter');
    const searchInput = el('atlas-search');
    const listEl = el('atlas-list');
    if (!regionSel || !searchInput || !listEl) return;

    const regions = WORLD.atlas.REGIONS;
    for (let i = 0; i < regions.length; i++) {
      const opt = document.createElement('option');
      opt.value = regions[i];
      opt.textContent = regions[i];
      regionSel.appendChild(opt);
    }

    function render() {
      const q = searchInput.value.trim().toLowerCase();
      const rf = regionSel.value;
      listEl.innerHTML = '';

      const cities = WORLD.api.getCities();
      const jungles = WORLD.api.getJungles();

      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        if (rf !== 'ALL' && c.region !== rf) continue;
        const lmText = (c.landmarks || []).map(function (l) { return l.name; }).join(', ');
        const haystack = (c.name + ' ' + c.region + ' ' + lmText + ' ' + (c.villages || []).join(' ')).toLowerCase();
        if (q && haystack.indexOf(q) === -1) continue;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'atlas-item';
        card.innerHTML =
          '<div class="atlas-item-top"><strong>' + c.name + '</strong>' +
          '<span class="tier-tag t' + c.tier + '">T' + c.tier + '</span></div>' +
          '<div class="atlas-item-meta">' + c.region + ' · ' + c.elevation + 'm · ' + c.belt + '</div>' +
          '<div class="atlas-item-landmarks">' +
          (lmText ? 'Landmarks: ' + lmText : 'District town & village hub') +
          '</div>';
        card.addEventListener('click', function () {
          WORLD.api.jumpToCity(c.id);
          el('atlas-modal').classList.add('hidden');
          updateHud();
        });
        listEl.appendChild(card);
      }

      for (let i = 0; i < jungles.length; i++) {
        const j = jungles[i];
        if (rf !== 'ALL' && j.region !== rf) continue;
        const haystack = (j.name + ' ' + j.region + ' jungle forest ' + j.insideRoads.join(' ')).toLowerCase();
        if (q && haystack.indexOf(q) === -1) continue;

        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'atlas-item';
        card.innerHTML =
          '<div class="atlas-item-top"><strong>' + j.name + '</strong>' +
          '<span class="tier-tag jungle">Jungle</span></div>' +
          '<div class="atlas-item-meta">' + j.region + ' · Inside tracks: ' + j.insideRoads.length + '</div>' +
          '<div class="atlas-item-landmarks">' + j.note + '</div>';
        card.addEventListener('click', function () {
          WORLD.api.jumpToWorld(j.x, j.z, 0.36);
          el('atlas-modal').classList.add('hidden');
          updateHud();
        });
        listEl.appendChild(card);
      }
    }

    searchInput.addEventListener('input', render);
    regionSel.addEventListener('change', render);
    render();
  }

  function bindInputs() {
    global.addEventListener('resize', resize);
    global.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
      keys.add(e.key.toLowerCase());
    });
    global.addEventListener('keyup', function (e) {
      keys.delete(e.key.toLowerCase());
    });

    canvas.addEventListener('pointerdown', function (e) {
      pointer.active = true;
      pointer.id = e.pointerId;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!pointer.active || e.pointerId !== pointer.id) return;
      const dx = e.clientX - pointer.lastX;
      const dy = e.clientY - pointer.lastY;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      WORLD.state.camera.x -= dx / WORLD.state.camera.zoom;
      WORLD.state.camera.z -= dy / WORLD.state.camera.zoom;
      WORLD.api.guardCameraAndPlayer();
    });
    const endPointer = function (e) {
      if (e.pointerId === pointer.id) {
        pointer.active = false;
        pointer.id = null;
      }
    };
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    const activeTouches2d = new Map();
    function get2dPinchDist() {
      const pts = Array.from(activeTouches2d.values());
      if (pts.length < 2) return 0;
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    canvas.addEventListener('pointerdown', function (e) {
      activeTouches2d.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouches2d.size === 2) pointer.pinchDist = get2dPinchDist();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (activeTouches2d.has(e.pointerId)) {
        activeTouches2d.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activeTouches2d.size >= 2) {
        const d = get2dPinchDist();
        if (pointer.pinchDist > 12 && d > 12) {
          WORLD.state.camera.targetZoom = WORLD.api.clamp(
            WORLD.state.camera.targetZoom * (d / pointer.pinchDist),
            0.02,
            18.0
          );
        }
        pointer.pinchDist = d;
      }
    });
    const end2dTouch = function (e) {
      activeTouches2d.delete(e.pointerId);
      if (activeTouches2d.size < 2) pointer.pinchDist = 0;
    };
    canvas.addEventListener('pointerup', end2dTouch);
    canvas.addEventListener('pointercancel', end2dTouch);

    canvas.addEventListener(
      'wheel',
      function (e) {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.84 : 1.19;
        WORLD.state.camera.targetZoom = WORLD.api.clamp(
          WORLD.state.camera.targetZoom * factor,
          0.02,
          18.0
        );
      },
      { passive: false }
    );

    minimap.addEventListener('click', function (e) {
      const rect = minimap.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = nx * WORLD.constants.WORLD_WIDTH - WORLD.constants.HALF_WIDTH;
      const wz = ny * WORLD.constants.WORLD_HEIGHT - WORLD.constants.HALF_HEIGHT;
      WORLD.api.jumpToWorld(wx, wz);
      updateHud();
    });

    const btnAtlas = el('btn-atlas');
    const btnCloseAtlas = el('btn-close-atlas');
    const btnPause = el('btn-pause');
    if (btnAtlas) btnAtlas.addEventListener('click', function () { el('atlas-modal').classList.remove('hidden'); });
    if (btnCloseAtlas) btnCloseAtlas.addEventListener('click', function () { el('atlas-modal').classList.add('hidden'); });
    if (btnPause) {
      btnPause.addEventListener('click', function () {
        WORLD.state.paused = !WORLD.state.paused;
        btnPause.textContent = WORLD.state.paused ? 'Resume' : 'Pause';
      });
    }
  }

  function start() {
    const statusEl = el('loading-status');
    const barEl = el('loading-bar');
    const pctEl = el('loading-pct');
    const setLoad = function (pct, text) {
      if (barEl) barEl.style.width = pct + '%';
      if (pctEl) pctEl.textContent = pct + '%';
      if (statusEl) statusEl.textContent = text;
    };

    setLoad(25, 'Indexing 56 cities & directional landmarks...');
    const cities = WORLD.api.getCities();
    for (let i = 0; i < cities.length; i++) {
      cityMap.set(cities[i].id, cities[i]);
    }

    setLoad(60, 'Preparing canvas renderer & minimap...');
    resize();
    populateFastTravel();
    populateAtlasModal();
    bindInputs();

    setLoad(85, 'Running Crash Shield self-test...');
    WORLD.debug.runSelfTest();
    WORLD.api.setModuleHealth('core/bootstrap', 'ok', 'Live viewport running');
    updateHud();

    setLoad(100, 'Ready — entering Kathmandu Valley');
    setTimeout(function () {
      const screen = el('loading-screen');
      if (screen) screen.classList.add('done');
    }, 220);

    WORLD.hooks.emit('world:ready', WORLD.api.getStatsSnapshot());
    lastTime = performance.now();
    global.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
  /* __CBP_INSERT__ */
})(window);
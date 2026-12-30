/**
 * Nepal World 3D — Sculpted Pure-Code Hero 3D Models (js/graphics/heroModels3d.js)
 * Phase 7.0 — Option A (Zero External Downloads, $0, CORS-Free, R128 Safe)
 *
 * Replaces flat boxy silhouettes at iconic Nepal viewpoints with sculpted
 * procedural geometry using LatheGeometry, ExtrudeGeometry, TubeGeometry,
 * and in-memory procedural CanvasTextures:
 *   1. Grand Stupa (Swayambhunath / Boudhanath / Peace Pagoda):
 *        - 3-tier mandala plinth, LatheGeometry dome, painted Buddha eyes
 *          harmika on all 4 faces, 13-ring golden spire, gajur finial,
 *          and 4 drooping prayer-flag festoons.
 *   2. Multi-Tier Newari Pagoda Temple (Pashupatinath / Nyatapola / Maya Devi):
 *        - Stepped stone base, carved brick sanctum, angled corner struts,
 *          sweeping pitched roofs with gilded ridge & pinnacle.
 *   3. Himalayan Stone & Timber Teahouse:
 *        - Flagstone plinth, warm glowing windows, timber veranda railings,
 *          corrugated roof with chimney, and welcome prayer-flag pole.
 *   4. Sculpted Dharahara-Style Tower:
 *        - Fluted tapering LatheGeometry column, cantilevered balcony & dome.
 *   5. Organic Pine & Lali Gurans (Rhododendron) Hero Trees:
 *        - Instanced curved trunks + layered pine tiers + crimson blossoms
 *          around Kathmandu, Pokhara, Nagarkot, Sarangkot, Lukla & Namche.
 *   6. Sacred Stone Mani Wall & Prayer Wheels at high-altitude stops.
 *
 * Three.js r128 Safety:
 *   - Every InstancedMesh uses its own dedicated Material instance.
 *   - Strictly uses WORLD.api.safeExecute (never safeRun).
 *   - Grounds every structure via engine.getScaleY(WORLD.api.getElevationAt(x, z)).
 */
(function (global) {
  'use strict';

  var WORLD = global.WORLD;
  if (!WORLD || !WORLD.api) {
    return;
  }

  var MODULE_ID = 'graphics/heroModels3d';

  // Deterministic PRNG for repeatable natural placement
  function seededRandom(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hashString(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // -------------------------------------------------------------------------
  // Procedural CanvasTextures for Hero Architectural Detail
  // -------------------------------------------------------------------------
  function createBuddhaEyesTexture(THREE) {
    var w = 256;
    var h = 160;
    var c = global.document.createElement('canvas');
    c.width = w;
    c.height = h;
    var ctx = c.getContext('2d');

    // Warm gilded gold base
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#f7d560');
    grad.addColorStop(1, '#d49a1e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle red border top & bottom
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);

    // Helper for one Buddha eye
    function drawEye(cx, cy) {
      ctx.save();
      ctx.translate(cx, cy);
      // White sclera almond
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-40, 0);
      ctx.quadraticCurveTo(0, -24, 40, 0);
      ctx.quadraticCurveTo(0, 18, -40, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Deep indigo iris
      ctx.fillStyle = '#1e3a8a';
      ctx.beginPath();
      ctx.arc(0, -2, 13, 0, Math.PI * 2);
      ctx.fill();

      // Pupil & glint
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, -2, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(4, -6, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Heavy meditative upper lid curve
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-46, -4);
      ctx.quadraticCurveTo(0, -34, 46, -4);
      ctx.stroke();
      ctx.restore();
    }

    drawEye(76, 76);
    drawEye(180, 76);

    // Third eye (Urna) crimson dot
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(128, 38, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Nepali numeral "1" (Ek) nose symbolizing unity
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(128, 92, 10, Math.PI * 0.2, Math.PI * 1.85);
    ctx.quadraticCurveTo(142, 118, 126, 132);
    ctx.stroke();

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createManiWallTexture(THREE) {
    var w = 256;
    var h = 128;
    var c = global.document.createElement('canvas');
    c.width = w;
    c.height = h;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#71717a';
    ctx.fillRect(0, 0, w, h);

    var rand = seededRandom(4242);
    var rows = 6;
    var rh = h / rows;
    for (var r = 0; r < rows; r++) {
      var x = 0;
      while (x < w) {
        var bw = 24 + Math.floor(rand() * 34);
        var lum = 98 + Math.floor(rand() * 48);
        ctx.fillStyle = 'rgb(' + lum + ',' + (lum - 2) + ',' + (lum - 6) + ')';
        ctx.fillRect(x + 2, r * rh + 2, bw - 4, rh - 4);
        // Subtle carved mantra line
        if (rand() > 0.35) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(250,204,21,0.45)' : 'rgba(220,38,38,0.35)';
          ctx.fillRect(x + 6, r * rh + rh * 0.45, Math.max(6, bw - 14), 3);
        }
        x += bw;
      }
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createWindowGlowTexture(THREE) {
    var c = global.document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    var ctx = c.getContext('2d');

    // Warm golden teahouse window glow
    var grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 72);
    grad.addColorStop(0, '#fff7d6');
    grad.addColorStop(0.55, '#f59e0b');
    grad.addColorStop(1, '#78350f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Carved wooden mullions
    ctx.fillStyle = '#3b2013';
    ctx.fillRect(0, 0, 128, 12);
    ctx.fillRect(0, 116, 128, 12);
    ctx.fillRect(0, 0, 12, 128);
    ctx.fillRect(116, 0, 12, 128);
    ctx.fillRect(60, 0, 8, 128);
    ctx.fillRect(0, 60, 128, 8);

    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // -------------------------------------------------------------------------
  // Hero Architectural Builders (Pure Code Sculpted Geometry)
  // -------------------------------------------------------------------------
  function buildGrandStupa(THREE, sharedMats, scale) {
    var s = scale || 1.0;
    var group = new THREE.Group();
    group.name = 'hero:grand-stupa';

    // 3-step terraced mandala plinth
    var plinthSizes = [
      { w: 22, h: 1.8, y: 0.9 },
      { w: 17.6, h: 1.6, y: 2.6 },
      { w: 13.8, h: 1.3, y: 4.05 },
    ];
    for (var i = 0; i < plinthSizes.length; i++) {
      var p = plinthSizes[i];
      var box = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.w), sharedMats.whiteLime);
      box.position.y = p.y;
      box.castShadow = true;
      box.receiveShadow = true;
      group.add(box);

      // Subtle dark slate coping trim
      var trim = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.35, 0.25, p.w + 0.35), sharedMats.slateTrim);
      trim.position.y = p.y + p.h * 0.5;
      group.add(trim);
    }

    // LatheGeometry sculpted hemisphere dome (Garbha)
    var domePts = [];
    for (var d = 0; d <= 14; d++) {
      var t = d / 14;
      var angle = t * Math.PI * 0.5;
      domePts.push(new THREE.Vector2(Math.cos(angle) * 6.4, Math.sin(angle) * 6.0));
    }
    var domeGeo = new THREE.LatheGeometry(domePts, 28);
    var dome = new THREE.Mesh(domeGeo, sharedMats.whiteDome);
    dome.position.y = 4.65;
    dome.castShadow = true;
    dome.receiveShadow = true;
    group.add(dome);

    // Golden saffron drip garlands ring around dome shoulder
    var ringGeo = new THREE.TorusGeometry(4.5, 0.22, 8, 28);
    var saffronRing = new THREE.Mesh(ringGeo, sharedMats.saffron);
    saffronRing.rotation.x = Math.PI * 0.5;
    saffronRing.position.y = 8.4;
    group.add(saffronRing);

    // Harmika cube with painted Buddha eyes texture on all 4 faces
    var harmikaGeo = new THREE.BoxGeometry(3.4, 2.1, 3.4);
    var harmika = new THREE.Mesh(harmikaGeo, [
      sharedMats.buddhaEyes,
      sharedMats.buddhaEyes,
      sharedMats.goldBright,
      sharedMats.goldBright,
      sharedMats.buddhaEyes,
      sharedMats.buddhaEyes,
    ]);
    harmika.position.y = 11.45;
    harmika.castShadow = true;
    group.add(harmika);

    // 13-stepped golden spire (LatheGeometry silhouette)
    var spirePts = [new THREE.Vector2(1.55, 0)];
    for (var r = 0; r < 13; r++) {
      var rt = r / 12;
      var yBase = rt * 6.2;
      var rad = 1.55 * (1 - rt * 0.78) + 0.14;
      spirePts.push(new THREE.Vector2(rad, yBase + 0.15));
      spirePts.push(new THREE.Vector2(rad * 0.78, yBase + 0.42));
    }
    spirePts.push(new THREE.Vector2(0.08, 6.7));
    var spireGeo = new THREE.LatheGeometry(spirePts, 20);
    var spire = new THREE.Mesh(spireGeo, sharedMats.goldBright);
    spire.position.y = 12.5;
    spire.castShadow = true;
    group.add(spire);

    // Golden ceremonial umbrella (Gajur)
    var gajur = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.95, 0.65, 16), sharedMats.goldBright);
    gajur.position.y = 19.35;
    group.add(gajur);

    // 4 Radiating Prayer-Flag Festoons (blue, white, red, green, yellow)
    var flagColors = [0x2563eb, 0xf8fafc, 0xdc2626, 0x16a34a, 0xfacc15];
    var corners = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ];
    for (var c = 0; c < 4; c++) {
      var sx = corners[c][0];
      var sz = corners[c][1];
      var curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(sx * 0.6, 17.5, sz * 0.6),
        new THREE.Vector3(sx * 6.5, 9.2, sz * 6.5),
        new THREE.Vector3(sx * 10.6, 2.2, sz * 10.6)
      );
      var lineGeo = new THREE.TubeGeometry(curve, 12, 0.06, 4, false);
      var lineMesh = new THREE.Mesh(lineGeo, sharedMats.rope);
      group.add(lineMesh);

      // Tiny colored flag tabs along each rope
      for (var f = 1; f <= 8; f++) {
        var ft = f / 9;
        var pt = curve.getPoint(ft);
        var fMat = sharedMats.flagMats[f % flagColors.length];
        var flag = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.55), fMat);
        flag.position.set(pt.x, pt.y - 0.3, pt.z);
        flag.rotation.y = Math.atan2(sx, sz) + Math.PI * 0.5;
        group.add(flag);
      }
    }

    group.scale.setScalar(s);
    return group;
  }

  function buildPagodaTemple(THREE, sharedMats, tiers, scale) {
    var numTiers = Math.max(2, Math.min(5, tiers || 3));
    var s = scale || 1.0;
    var group = new THREE.Group();
    group.name = 'hero:pagoda-temple';

    // Stepped stone foundation platform
    var baseW = 14 + numTiers * 1.4;
    var base1 = new THREE.Mesh(new THREE.BoxGeometry(baseW, 1.4, baseW), sharedMats.stoneCarved);
    base1.position.y = 0.7;
    base1.castShadow = true;
    base1.receiveShadow = true;
    group.add(base1);

    var base2 = new THREE.Mesh(new THREE.BoxGeometry(baseW - 2.4, 1.1, baseW - 2.4), sharedMats.stoneCarved);
    base2.position.y = 1.95;
    base2.receiveShadow = true;
    group.add(base2);

    // Front entry staircase
    var stair = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.5, 2.8), sharedMats.stoneCarved);
    stair.position.set(0, 0.75, baseW * 0.5 + 0.8);
    group.add(stair);

    var curY = 2.5;
    for (var t = 0; t < numTiers; t++) {
      var ratio = 1 - t * 0.2;
      var wallW = (baseW - 4.4) * ratio;
      var wallH = 3.4 - t * 0.35;

      // Carved Newari red brick core
      var core = new THREE.Mesh(new THREE.BoxGeometry(wallW, wallH, wallW), sharedMats.newariBrick);
      core.position.y = curY + wallH * 0.5;
      core.castShadow = true;
      core.receiveShadow = true;
      group.add(core);

      // Corner dark carved timber columns
      var colOff = wallW * 0.5 + 0.08;
      var colPts = [
        [colOff, colOff],
        [-colOff, colOff],
        [-colOff, -colOff],
        [colOff, -colOff],
      ];
      for (var cp = 0; cp < 4; cp++) {
        var col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, wallH, 6), sharedMats.carvedWood);
        col.position.set(colPts[cp][0], curY + wallH * 0.5, colPts[cp][1]);
        group.add(col);
      }

      // Glowing arched sanctuary window/door on front face (ground tier)
      if (t === 0) {
        var door = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.3), sharedMats.warmWindow);
        door.position.set(0, curY + 1.2, wallW * 0.5 + 0.06);
        group.add(door);
      }

      // Sweeping flared roof overhang (4-sided pyramid frustum)
      var roofW = wallW + 4.4 - t * 0.4;
      var roofH = 2.0 - t * 0.15;
      var roof = new THREE.Mesh(
        new THREE.ConeGeometry(roofW * 0.72, roofH, 4),
        t === numTiers - 1 ? sharedMats.goldRoof : sharedMats.terracottaRoof
      );
      roof.rotation.y = Math.PI * 0.25;
      roof.position.y = curY + wallH + roofH * 0.38;
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);

      // Golden corner upturned finials (tundal accents)
      var finOff = roofW * 0.49;
      var finCorners = [
        [finOff, finOff],
        [-finOff, finOff],
        [-finOff, -finOff],
        [finOff, -finOff],
      ];
      for (var fc = 0; fc < 4; fc++) {
        var fin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65, 6), sharedMats.goldBright);
        fin.position.set(finCorners[fc][0], curY + wallH - 0.15, finCorners[fc][1]);
        fin.rotation.z = finCorners[fc][0] > 0 ? -0.35 : 0.35;
        group.add(fin);
      }

      curY += wallH + roofH * 0.58;
    }

    // Golden Gajur pinnacle crowning top roof
    var pinnacle = new THREE.Mesh(new THREE.LatheGeometry([
      new THREE.Vector2(0.75, 0),
      new THREE.Vector2(0.5, 0.6),
      new THREE.Vector2(0.7, 1.0),
      new THREE.Vector2(0.2, 2.2),
      new THREE.Vector2(0.05, 3.0),
    ], 12), sharedMats.goldBright);
    pinnacle.position.y = curY + 0.55;
    pinnacle.castShadow = true;
    group.add(pinnacle);

    group.scale.setScalar(s);
    return group;
  }

  function buildHimalayanTeahouse(THREE, sharedMats, roofMat, scale) {
    var s = scale || 1.0;
    var group = new THREE.Group();
    group.name = 'hero:teahouse';

    // Flagstone base
    var base = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.7, 7.6), sharedMats.stoneCarved);
    base.position.y = 0.35;
    base.receiveShadow = true;
    group.add(base);

    // Lower stone wall body
    var body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.2, 6.2), sharedMats.stoneWall);
    body.position.y = 2.8;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Warm timber balcony band
    var band = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.35, 6.8), sharedMats.carvedWood);
    band.position.y = 3.1;
    group.add(band);

    // Upper whitewashed lodge gable room
    var upper = new THREE.Mesh(new THREE.BoxGeometry(9.8, 2.2, 6.4), sharedMats.whiteLime);
    upper.position.y = 4.25;
    upper.castShadow = true;
    group.add(upper);

    // Pitched corrugated mountain roof
    var roofGeo = new THREE.CylinderGeometry(0.15, 5.1, 11.4, 3);
    roofGeo.rotateZ(Math.PI * 0.5);
    roofGeo.scale(1, 0.42, 1.08);
    var roof = new THREE.Mesh(roofGeo, roofMat || sharedMats.roofBlue);
    roof.position.y = 6.15;
    roof.castShadow = true;
    group.add(roof);

    // Stone chimney
    var chimney = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.9), sharedMats.stoneCarved);
    chimney.position.set(3.2, 6.6, -1.2);
    chimney.castShadow = true;
    group.add(chimney);

    // Glowing hearth windows (front & back)
    var winOffsets = [-2.8, 0, 2.8];
    for (var w = 0; w < winOffsets.length; w++) {
      var wf = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.2), sharedMats.warmWindow);
      wf.position.set(winOffsets[w], 4.1, 3.24);
      group.add(wf);

      if (w !== 1) {
        var wlow = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.1), sharedMats.warmWindow);
        wlow.position.set(winOffsets[w], 1.85, 3.14);
        group.add(wlow);
      }
    }

    // Timber veranda posts
    var posts = [-4.6, -1.6, 1.6, 4.6];
    for (var p = 0; p < posts.length; p++) {
      var post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.4, 6), sharedMats.carvedWood);
      post.position.set(posts[p], 1.9, 3.55);
      group.add(post);
    }

    // Tall corner prayer flag pole
    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 9.2, 6), sharedMats.carvedWood);
    pole.position.set(-5.7, 4.6, 3.6);
    group.add(pole);

    var banner = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 4.2), sharedMats.flagMats[1]);
    banner.position.set(-5.25, 6.7, 3.6);
    group.add(banner);

    group.scale.setScalar(s);
    return group;
  }

  function buildDharaharaTower(THREE, sharedMats, scale) {
    var s = scale || 1.0;
    var group = new THREE.Group();
    group.name = 'hero:dharahara-tower';

    // Octagonal plinth
    var plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 6.6, 2.6, 8), sharedMats.stoneCarved);
    plinth.position.y = 1.3;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    // Fluted tapering LatheGeometry white column
    var pts = [
      new THREE.Vector2(3.8, 0),
      new THREE.Vector2(3.4, 12),
      new THREE.Vector2(3.55, 12.6),
      new THREE.Vector2(3.0, 24),
      new THREE.Vector2(3.15, 24.6),
      new THREE.Vector2(2.45, 34),
      new THREE.Vector2(0.2, 34),
    ];
    var shaft = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), sharedMats.whiteLime);
    shaft.position.y = 2.6;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    // Cantilevered observation balcony & balustrade
    var balc = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 2.9, 1.4, 16), sharedMats.whiteDome);
    balc.position.y = 30.8;
    group.add(balc);

    var rail = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.14, 6, 20), sharedMats.goldBright);
    rail.rotation.x = Math.PI * 0.5;
    rail.position.y = 31.7;
    group.add(rail);

    // Top cupola dome + golden pinnacle
    var cupola = new THREE.Mesh(new THREE.SphereGeometry(2.15, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), sharedMats.whiteDome);
    cupola.position.y = 36.2;
    group.add(cupola);

    var spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 3.8, 10), sharedMats.goldBright);
    spire.position.y = 39.8;
    group.add(spire);

    group.scale.setScalar(s);
    return group;
  }

  function buildManiWall(THREE, sharedMats, scale) {
    var s = scale || 1.0;
    var group = new THREE.Group();
    group.name = 'hero:mani-wall';

    var wall = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.1, 1.9), sharedMats.maniWall);
    wall.position.y = 1.05;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    var cap = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.35, 2.4), sharedMats.slateTrim);
    cap.position.y = 2.25;
    group.add(cap);

    // 5 Brass prayer wheels tucked along front face
    for (var i = -2; i <= 2; i++) {
      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.95, 12), sharedMats.goldBright);
      wheel.position.set(i * 1.85, 1.15, 1.12);
      group.add(wheel);
    }

    group.scale.setScalar(s);
    return group;
  }

  // -------------------------------------------------------------------------
  // Main Initializer & Auto-Placer
  // -------------------------------------------------------------------------
  function initHeroModels(engine) {
    if (!engine || !engine.ready || !engine.THREE || !engine.scene) {
      return null;
    }

    var THREE = engine.THREE;
    var root = new THREE.Group();
    root.name = 'hero-models-3d-root';
    engine.scene.add(root);

    // Procedural Textures
    var buddhaTex = createBuddhaEyesTexture(THREE);
    var maniTex = createManiWallTexture(THREE);
    var winTex = createWindowGlowTexture(THREE);

    // Shared Hero Materials (NEVER shared with InstancedMeshes!)
    var sharedMats = {
      whiteLime: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.82, metalness: 0.02 }),
      whiteDome: new THREE.MeshStandardMaterial({ color: 0xfaf7f0, roughness: 0.68, metalness: 0.04 }),
      slateTrim: new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88, metalness: 0.08 }),
      stoneCarved: new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.92, metalness: 0.03 }),
      stoneWall: new THREE.MeshStandardMaterial({ color: 0xa8a29e, roughness: 0.90, metalness: 0.02 }),
      newariBrick: new THREE.MeshStandardMaterial({ color: 0x9b3e2c, roughness: 0.86, metalness: 0.04 }),
      carvedWood: new THREE.MeshStandardMaterial({ color: 0x452518, roughness: 0.86, metalness: 0.04 }),
      terracottaRoof: new THREE.MeshStandardMaterial({ color: 0x8d3a27, roughness: 0.78, metalness: 0.06 }),
      roofBlue: new THREE.MeshStandardMaterial({ color: 0x2f5f8a, roughness: 0.62, metalness: 0.25 }),
      roofRed: new THREE.MeshStandardMaterial({ color: 0x9e342f, roughness: 0.62, metalness: 0.22 }),
      goldBright: new THREE.MeshStandardMaterial({ color: 0xf5bf34, roughness: 0.26, metalness: 0.84 }),
      goldRoof: new THREE.MeshStandardMaterial({ color: 0xdfa625, roughness: 0.30, metalness: 0.80 }),
      saffron: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.80, metalness: 0.02 }),
      rope: new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.95 }),
      buddhaEyes: new THREE.MeshStandardMaterial({ map: buddhaTex, roughness: 0.34, metalness: 0.65 }),
      maniWall: new THREE.MeshStandardMaterial({ map: maniTex, roughness: 0.92, metalness: 0.03 }),
      warmWindow: new THREE.MeshStandardMaterial({
        map: winTex,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.68,
        roughness: 0.4,
      }),
      flagMats: [
        new THREE.MeshBasicMaterial({ color: 0x2563eb, side: THREE.DoubleSide }),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }),
        new THREE.MeshBasicMaterial({ color: 0xdc2626, side: THREE.DoubleSide }),
        new THREE.MeshBasicMaterial({ color: 0x16a34a, side: THREE.DoubleSide }),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide }),
      ],
    };

    function getGroundY(x, z) {
      if (WORLD.api.getElevationAt) {
        return engine.getScaleY(WORLD.api.getElevationAt(x, z));
      }
      return 0;
    }

    // 1. Place Sculpted Architectural Landmarks at Real Atlas Coordinates
    var landmarks = WORLD.api.getLandmarks ? WORLD.api.getLandmarks() : [];
    var stats = {
      stupas: 0,
      pagodas: 0,
      towers: 0,
      teahouses: 0,
      maniWalls: 0,
      heroTrees: 0,
    };

    var heroAnchors = [];
    for (var i = 0; i < landmarks.length; i++) {
      var lm = landmarks[i];
      var nameLower = String(lm.name || lm.id || '').toLowerCase();
      var lx = typeof lm.worldX === 'number' ? lm.worldX : lm.x;
      var lz = typeof lm.worldZ === 'number' ? lm.worldZ : lm.z;
      if (typeof lx !== 'number' || typeof lz !== 'number') continue;
      var ly = getGroundY(lx, lz);

      if (
        nameLower.indexOf('swayambhu') !== -1 ||
        nameLower.indexOf('boudha') !== -1 ||
        nameLower.indexOf('peace pagoda') !== -1 ||
        nameLower.indexOf('peace-pagoda') !== -1 ||
        nameLower.indexOf('namobuddha') !== -1
      ) {
        var stupa = buildGrandStupa(THREE, sharedMats, nameLower.indexOf('boudha') !== -1 ? 1.25 : 1.0);
        stupa.position.set(lx, ly - 0.15, lz);
        root.add(stupa);
        heroAnchors.push({ x: lx, z: lz, label: lm.name });
        stats.stupas += 1;
      } else if (
        nameLower.indexOf('pashupati') !== -1 ||
        nameLower.indexOf('nyatapola') !== -1 ||
        nameLower.indexOf('maya devi') !== -1 ||
        nameLower.indexOf('muktinath') !== -1 ||
        nameLower.indexOf('janaki') !== -1 ||
        nameLower.indexOf('deuti') !== -1
      ) {
        var tiers = nameLower.indexOf('nyatapola') !== -1 ? 5 : 3;
        var pagoda = buildPagodaTemple(THREE, sharedMats, tiers, 1.05);
        pagoda.position.set(lx + 10, ly - 0.15, lz + 6);
        root.add(pagoda);
        heroAnchors.push({ x: lx, z: lz, label: lm.name });
        stats.pagodas += 1;
      } else if (nameLower.indexOf('dharahara') !== -1) {
        var tower = buildDharaharaTower(THREE, sharedMats, 0.95);
        tower.position.set(lx + 8, ly - 0.15, lz);
        root.add(tower);
        heroAnchors.push({ x: lx, z: lz, label: lm.name });
        stats.towers += 1;
      }
    }

    // 2. Place Scenic Himalayan Teahouses & Sacred Mani Walls near major cities/viewpoints
    var cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
    var rand = seededRandom(202607);
    var teahouseSpots = 0;

    for (var ci = 0; ci < cities.length && teahouseSpots < 18; ci++) {
      var city = cities[ci];
      if (!city || typeof city.x !== 'number' || typeof city.z !== 'number') continue;
      var elev = WORLD.api.getElevationAt ? WORLD.api.getElevationAt(city.x, city.z) : 1200;
      var isScenic = elev >= 1100 || String(city.tier || '').toLowerCase() === 'metro';
      if (!isScenic) continue;

      var ang = hashString(city.name || ci) * 0.01;
      var tx = city.x + Math.cos(ang) * 42;
      var tz = city.z + Math.sin(ang) * 42;
      var ty = getGroundY(tx, tz);

      var th = buildHimalayanTeahouse(THREE, sharedMats, teahouseSpots % 2 === 0 ? sharedMats.roofBlue : sharedMats.roofRed, 0.92);
      th.position.set(tx, ty - 0.1, tz);
      th.rotation.y = ang + Math.PI * 0.5;
      root.add(th);
      teahouseSpots += 1;
      stats.teahouses += 1;

      if (elev >= 2100) {
        var mw = buildManiWall(THREE, sharedMats, 0.95);
        var mx = city.x - Math.cos(ang) * 36;
        var mz = city.z - Math.sin(ang) * 36;
        mw.position.set(mx, getGroundY(mx, mz) - 0.05, mz);
        mw.rotation.y = ang;
        root.add(mw);
        stats.maniWalls += 1;
      }
    }

    // 3. Instanced Organic Himalayan Pines & Lali Gurans (Rhododendrons)
    //    DEDICATED material per InstancedMesh (strict Three.js r128 rule!)
    var q = engine.getQuality ? engine.getQuality() : 'medium';
    var treeTarget = q === 'low' ? 72 : q === 'high' ? 210 : 140;

    var treePositions = [];
    var focalCities = [];
    for (var fc = 0; fc < cities.length; fc++) {
      var cObj = cities[fc];
      if (!cObj) continue;
      var cn = String(cObj.name || '').toLowerCase();
      if (
        cn.indexOf('kathmandu') !== -1 ||
        cn.indexOf('pokhara') !== -1 ||
        cn.indexOf('lalitpur') !== -1 ||
        cn.indexOf('bhaktapur') !== -1 ||
        cn.indexOf('namche') !== -1 ||
        cn.indexOf('lukla') !== -1 ||
        cn.indexOf('nagarkot') !== -1 ||
        cn.indexOf('jomsom') !== -1 ||
        cn.indexOf('tansen') !== -1
      ) {
        focalCities.push(cObj);
      }
    }
    if (focalCities.length === 0 && cities.length > 0) {
      focalCities = cities.slice(0, Math.min(6, cities.length));
    }

    for (var ti = 0; ti < treeTarget; ti++) {
      var hub = focalCities[ti % focalCities.length];
      var tAngle = rand() * Math.PI * 2;
      var tDist = 26 + rand() * 140;
      var px = hub.x + Math.cos(tAngle) * tDist;
      var pz = hub.z + Math.sin(tAngle) * tDist;
      var py = getGroundY(px, pz);
      var pElev = WORLD.api.getElevationAt ? WORLD.api.getElevationAt(px, pz) : 1400;
      if (pElev > 4300) continue; // above treeline
      treePositions.push({
        x: px,
        y: py,
        z: pz,
        scale: 0.72 + rand() * 0.75,
        rotY: rand() * Math.PI * 2,
        isRhododendron: pElev >= 1900 && rand() > 0.62,
      });
    }

    var trunkCount = Math.max(1, treePositions.length);
    var trunkGeo = new THREE.CylinderGeometry(0.18, 0.36, 4.6, 6);
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3324, roughness: 0.94 });
    var trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trunkCount);
    trunkInst.name = 'hero:tree-trunks';

    var pineGeo1 = new THREE.ConeGeometry(2.7, 3.8, 7);
    var pineMat1 = new THREE.MeshStandardMaterial({ color: 0x1e4d32, roughness: 0.88 });
    var pineInst1 = new THREE.InstancedMesh(pineGeo1, pineMat1, trunkCount);
    pineInst1.name = 'hero:pine-lower';

    var pineGeo2 = new THREE.ConeGeometry(2.0, 3.2, 7);
    var pineMat2 = new THREE.MeshStandardMaterial({ color: 0x28633e, roughness: 0.86 });
    var pineInst2 = new THREE.InstancedMesh(pineGeo2, pineMat2, trunkCount);
    pineInst2.name = 'hero:pine-mid';

    var pineGeo3 = new THREE.ConeGeometry(1.2, 2.5, 7);
    var pineMat3 = new THREE.MeshStandardMaterial({ color: 0x33754a, roughness: 0.84 });
    var pineInst3 = new THREE.InstancedMesh(pineGeo3, pineMat3, trunkCount);
    pineInst3.name = 'hero:pine-top';

    var bloomGeo = new THREE.DodecahedronGeometry(1.65, 0);
    var bloomMat = new THREE.MeshStandardMaterial({ color: 0xc81e4a, roughness: 0.78 });
    var bloomCount = 0;
    for (var bc = 0; bc < treePositions.length; bc++) {
      if (treePositions[bc].isRhododendron) bloomCount += 1;
    }
    var bloomInst = bloomCount > 0 ? new THREE.InstancedMesh(bloomGeo, bloomMat, bloomCount) : null;
    if (bloomInst) bloomInst.name = 'hero:rhododendron-blooms';

    var dummy = new THREE.Object3D();
    var bIdx = 0;
    for (var idx = 0; idx < treePositions.length; idx++) {
      var tp = treePositions[idx];
      var ts = tp.scale;

      // Trunk
      dummy.position.set(tp.x, tp.y + 2.1 * ts, tp.z);
      dummy.rotation.set(0, tp.rotY, 0);
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      // Lower skirt
      dummy.position.set(tp.x, tp.y + 4.3 * ts, tp.z);
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      pineInst1.setMatrixAt(idx, dummy.matrix);

      // Mid skirt
      dummy.position.set(tp.x, tp.y + 6.4 * ts, tp.z);
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      pineInst2.setMatrixAt(idx, dummy.matrix);

      // Top crown
      dummy.position.set(tp.x, tp.y + 8.3 * ts, tp.z);
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      pineInst3.setMatrixAt(idx, dummy.matrix);

      if (tp.isRhododendron && bloomInst) {
        dummy.position.set(tp.x, tp.y + 5.9 * ts, tp.z);
        dummy.scale.set(ts * 1.15, ts * 0.85, ts * 1.15);
        dummy.updateMatrix();
        bloomInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }

    trunkInst.instanceMatrix.needsUpdate = true;
    pineInst1.instanceMatrix.needsUpdate = true;
    pineInst2.instanceMatrix.needsUpdate = true;
    pineInst3.instanceMatrix.needsUpdate = true;
    root.add(trunkInst, pineInst1, pineInst2, pineInst3);
    if (bloomInst) {
      bloomInst.instanceMatrix.needsUpdate = true;
      root.add(bloomInst);
    }
    stats.heroTrees = treePositions.length;

    // 4. Compact UI Toggle inside Phase 6.e pill (or standalone if missing)
    function injectToggleButton() {
      var pill = global.document.getElementById('phase6e-pill');
      if (!pill || global.document.getElementById('p7a-btn-hero')) return;
      var btn = global.document.createElement('button');
      btn.id = 'p7a-btn-hero';
      btn.type = 'button';
      btn.className = 'active';
      btn.title = 'Toggle Sculpted Pure-Code Hero Models';
      btn.textContent = 'Hero: On';
      btn.addEventListener('click', function () {
        root.visible = !root.visible;
        btn.classList.toggle('active', root.visible);
        btn.textContent = root.visible ? 'Hero: On' : 'Hero: Off';
      });
      pill.appendChild(btn);

      var jumpBtn = global.document.createElement('button');
      jumpBtn.id = 'p7a-btn-jump-hero';
      jumpBtn.type = 'button';
      jumpBtn.title = 'Focus camera on nearest sculpted Stupa / Temple';
      jumpBtn.textContent = 'View Hero';
      jumpBtn.addEventListener('click', function () {
        if (heroAnchors.length > 0 && WORLD.state && WORLD.state.camera) {
          var target = heroAnchors[0];
          WORLD.state.camera.x = target.x;
          WORLD.state.camera.z = target.z;
          if (engine.rig) {
            engine.rig.targetDistance = 58;
            engine.rig.pitch = 0.28;
          }
        }
      });
      pill.appendChild(jumpBtn);
    }
    injectToggleButton();

    var sys = {
      ready: true,
      root: root,
      setVisible: function (v) { root.visible = !!v; },
      getStats: function () { return stats; },
      getAnchors: function () { return heroAnchors.slice(); },
    };

    if (WORLD.api.registerSystem) {
      WORLD.api.registerSystem(MODULE_ID, sys);
    }
    if (WORLD.api.setModuleHealth) {
      WORLD.api.setModuleHealth(
        MODULE_ID,
        'ok',
        stats.stupas + ' stupas · ' + stats.pagodas + ' pagodas · ' + stats.teahouses + ' teahouses · ' + stats.heroTrees + ' trees'
      );
    }
    return sys;
  }

  // Order-independent auto-boot
  var bootAttempts = 0;
  function tryAutoBoot() {
    if (WORLD.api.getSystem && WORLD.api.getSystem(MODULE_ID)) return;
    var engine = WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (engine && engine.ready) {
      WORLD.api.safeExecute(MODULE_ID, function () {
        initHeroModels(engine);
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

  WORLD.heroModels3dFactory = initHeroModels;
  /* __CBP_INSERT__ */
})(window);
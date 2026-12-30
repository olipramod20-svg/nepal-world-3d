/**
 * Nepal World 3D — Lived-In Heritage Streets, Plazas, Lanterns & Ground Clutter
 * (js/world/livingStreets3d.js) — Phase 7.c
 *
 * Replaces flat empty green ground around iconic Nepal monuments and valleys
 * with authentic street-level detail at 60 FPS ($0, zero external downloads):
 *   1. Flagstone Heritage Plazas:
 *        - Procedural cobblestone/slate CanvasTexture squares laid flush
 *          underneath stupas, temples, and major city centers.
 *   2. Carved Newari Rest Pavilions (Pati / Sattal):
 *        - Stone base, timber columns, pitched terracotta tile roof, benches.
 *   3. Warm Heritage Street Lanterns & Oil-Lamp Stands (Sukunda):
 *        - Cast-iron/brass posts with glowing amber bulbs that automatically
 *          brighten during golden hour, dusk, and night.
 *   4. Sacred Prayer-Wheel Rows & Compound Low Brick Walls:
 *        - Framing monument approaches and Himalayan footpaths cleanly.
 *   5. Street Market Stalls & Colorful Umbrella Canopies:
 *        - Giving Kathmandu, Pokhara, Lalitpur, and Bhaktapur real human scale.
 *   6. Organic Ground Grass Tufts & Mountain Shrub Clumps:
 *        - Instanced low-poly botanicals breaking up flat terrain surfaces
 *          with dedicated materials per InstancedMesh (Three.js r128 safe).
 *   7. Procedural Boulders & Mossy Rocks along valley slopes and river edges.
 *
 * Strictly uses WORLD.api.safeExecute (zero safeRun).
 */
(function (global) {
  'use strict';

  var WORLD = global.WORLD;
  if (!WORLD || !WORLD.api) {
    return;
  }

  var MODULE_ID = 'world/livingStreets3d';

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
  // Procedural Street / Plaza / Tile Textures
  // -------------------------------------------------------------------------
  function createFlagstoneTexture(THREE) {
    var size = 256;
    var c = global.document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#57534e';
    ctx.fillRect(0, 0, size, size);

    var rand = seededRandom(8848);
    var rows = 8;
    var cols = 8;
    var rh = size / rows;
    var cw = size / cols;

    for (var r = 0; r < rows; r++) {
      var off = (r % 2) * (cw * 0.5);
      for (var col = -1; col <= cols; col++) {
        var bx = col * cw + off;
        var by = r * rh;
        var base = 132 + Math.floor((rand() - 0.5) * 34);
        var warm = Math.floor((rand() - 0.5) * 14);
        ctx.fillStyle = 'rgb(' + (base + warm) + ',' + base + ',' + (base - 6) + ')';
        ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);

        // Subtle stone bevel highlight
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.fillRect(bx + 2, by + 2, cw - 4, 2);
        // Subtle moss along lower mortar seam
        if (rand() > 0.72) {
          ctx.fillStyle = 'rgba(54, 102, 54, 0.28)';
          ctx.fillRect(bx + 3, by + rh - 4, cw * 0.65, 2);
        }
      }
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createBrickPlazaTexture(THREE) {
    var size = 256;
    var c = global.document.createElement('canvas');
    c.width = size;
    c.height = size;
    var ctx = c.getContext('2d');

    ctx.fillStyle = '#5c3c31';
    ctx.fillRect(0, 0, size, size);

    var rand = seededRandom(1975);
    var rows = 10;
    var cols = 5;
    var rh = size / rows;
    var cw = size / cols;

    for (var r = 0; r < rows; r++) {
      var off = (r % 2) * (cw * 0.5);
      for (var col = -1; col <= cols; col++) {
        var bx = col * cw + off;
        var by = r * rh;
        var red = 152 + Math.floor((rand() - 0.5) * 28);
        var grn = 82 + Math.floor((rand() - 0.5) * 18);
        var blu = 64 + Math.floor((rand() - 0.5) * 16);
        ctx.fillStyle = 'rgb(' + red + ',' + grn + ',' + blu + ')';
        ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      }
    }

    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function createStallCanopyTexture(THREE, primaryHex, stripeHex) {
    var c = global.document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    var ctx = c.getContext('2d');
    var stripes = 8;
    var sw = 128 / stripes;
    for (var i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? primaryHex : stripeHex;
      ctx.fillRect(i * sw, 0, sw, 128);
    }
    var tex = new THREE.CanvasTexture(c);
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // -------------------------------------------------------------------------
  // Architectural Micro-Builders
  // -------------------------------------------------------------------------
  function buildPatiPavilion(THREE, mats, scale) {
    var s = scale || 1.0;
    var g = new THREE.Group();
    g.name = 'street:pati-pavilion';

    // Raised stone platform
    var base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.85, 4.0), mats.slate);
    base.position.y = 0.42;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Low resting bench rim
    var backWall = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.3, 0.35), mats.newariBrick);
    backWall.position.set(0, 1.95, -1.7);
    backWall.castShadow = true;
    g.add(backWall);

    // 4 Carved timber front pillars
    var xs = [-2.9, -1.0, 1.0, 2.9];
    for (var i = 0; i < xs.length; i++) {
      var col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.35, 6), mats.wood);
      col.position.set(xs[i], 2.0, 1.65);
      col.castShadow = true;
      g.add(col);
    }

    // Sloped terracotta tile roof
    var roofGeo = new THREE.CylinderGeometry(0.1, 3.6, 7.8, 3);
    roofGeo.rotateZ(Math.PI * 0.5);
    roofGeo.scale(1, 0.38, 1.06);
    var roof = new THREE.Mesh(roofGeo, mats.tileRoof);
    roof.position.y = 3.75;
    roof.castShadow = true;
    g.add(roof);

    // Wooden resting bench
    var bench = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 0.9), mats.wood);
    bench.position.set(0, 1.0, -0.8);
    g.add(bench);

    g.scale.setScalar(s);
    return g;
  }

  function buildStreetLantern(THREE, mats, bulbMat) {
    var g = new THREE.Group();
    g.name = 'street:lantern';

    var plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.65, 6), mats.slate);
    plinth.position.y = 0.32;
    g.add(plinth);

    var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6), mats.iron);
    pole.position.y = 2.65;
    pole.castShadow = true;
    g.add(pole);

    var arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.1), mats.iron);
    arm.position.set(0.38, 4.65, 0);
    g.add(arm);

    var cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.32, 6), mats.brass);
    cap.position.set(0.75, 4.78, 0);
    g.add(cap);

    var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), bulbMat);
    bulb.position.set(0.75, 4.48, 0);
    g.add(bulb);

    return g;
  }

  function buildMarketStall(THREE, mats, canopyMat) {
    var g = new THREE.Group();
    g.name = 'street:market-stall';

    // Timber counter
    var table = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.95, 1.8), mats.wood);
    table.position.y = 0.48;
    table.castShadow = true;
    table.receiveShadow = true;
    g.add(table);

    // 4 Corner poles
    var corners = [
      [-1.65, -0.78],
      [1.65, -0.78],
      [-1.65, 0.78],
      [1.65, 0.78],
    ];
    for (var i = 0; i < corners.length; i++) {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.5, 5), mats.wood);
      pole.position.set(corners[i][0], 1.25, corners[i][1]);
      g.add(pole);
    }

    // Slanted striped canvas awning
    var awning = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.12, 2.4), canopyMat);
    awning.position.set(0, 2.65, 0.1);
    awning.rotation.x = 0.18;
    awning.castShadow = true;
    g.add(awning);

    // Colorful produce / textile crates on counter
    var crateColors = [0xf59e0b, 0xef4444, 0x16a34a];
    for (var c = 0; c < 3; c++) {
      var crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.42, 0.65),
        new THREE.MeshStandardMaterial({ color: crateColors[c], roughness: 0.85 })
      );
      crate.position.set((c - 1) * 0.98, 1.16, 0);
      g.add(crate);
    }

    return g;
  }

  function buildPrayerWheelRow(THREE, mats, count) {
    var n = Math.max(3, Math.min(9, count || 5));
    var g = new THREE.Group();
    g.name = 'street:prayer-wheels';

    var totalW = n * 1.15 + 0.8;
    var base = new THREE.Mesh(new THREE.BoxGeometry(totalW, 1.1, 0.95), mats.slate);
    base.position.y = 0.55;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    var roof = new THREE.Mesh(new THREE.BoxGeometry(totalW + 0.4, 0.25, 1.35), mats.tileRoof);
    roof.position.y = 2.45;
    g.add(roof);

    for (var i = 0; i < n; i++) {
      var wx = (i - (n - 1) * 0.5) * 1.15;
      var wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.82, 10), mats.brass);
      wheel.position.set(wx, 1.65, 0);
      wheel.castShadow = true;
      g.add(wheel);
    }

    return g;
  }

  function buildStoneBench(THREE, mats) {
    var g = new THREE.Group();
    g.name = 'street:bench';

    var top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.68), mats.wood);
    top.position.y = 0.62;
    top.castShadow = true;
    g.add(top);

    var legL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.55, 0.55), mats.slate);
    legL.position.set(-0.95, 0.28, 0);
    g.add(legL);

    var legR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.55, 0.55), mats.slate);
    legR.position.set(0.95, 0.28, 0);
    g.add(legR);

    return g;
  }

  // -------------------------------------------------------------------------
  // Main Initializer
  // -------------------------------------------------------------------------
  function initLivingStreets(engine) {
    if (!engine || !engine.ready || !engine.THREE || !engine.scene) {
      return null;
    }

    var THREE = engine.THREE;
    var root = new THREE.Group();
    root.name = 'living-streets-3d-root';
    engine.scene.add(root);

    var flagTex = createFlagstoneTexture(THREE);
    var brickTex = createBrickPlazaTexture(THREE);

    var mats = {
      flagstonePlaza: new THREE.MeshStandardMaterial({
        map: flagTex,
        roughness: 0.90,
        metalness: 0.04,
      }),
      brickPlaza: new THREE.MeshStandardMaterial({
        map: brickTex,
        roughness: 0.88,
        metalness: 0.03,
      }),
      slate: new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.92 }),
      newariBrick: new THREE.MeshStandardMaterial({ color: 0x9b3e2c, roughness: 0.86 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x452618, roughness: 0.88 }),
      tileRoof: new THREE.MeshStandardMaterial({ color: 0x863522, roughness: 0.78 }),
      iron: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.52, metalness: 0.72 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.28, metalness: 0.85 }),
      canopyRed: new THREE.MeshStandardMaterial({
        map: createStallCanopyTexture(THREE, '#dc2626', '#fef3c7'),
        roughness: 0.85,
      }),
      canopyBlue: new THREE.MeshStandardMaterial({
        map: createStallCanopyTexture(THREE, '#2563eb', '#f8fafc'),
        roughness: 0.85,
      }),
      canopyGold: new THREE.MeshStandardMaterial({
        map: createStallCanopyTexture(THREE, '#d97706', '#fef9c3'),
        roughness: 0.85,
      }),
    };

    // Shared lantern emissive material modulated by time of day
    var bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });

    function getGroundY(x, z) {
      if (WORLD.api.getElevationAt) {
        return engine.getScaleY(WORLD.api.getElevationAt(x, z));
      }
      return 0;
    }

    var stats = {
      plazas: 0,
      pavilions: 0,
      lanterns: 0,
      stalls: 0,
      wheelRows: 0,
      benches: 0,
      shrubs: 0,
      boulders: 0,
    };

    var heroSys = WORLD.api.getSystem ? WORLD.api.getSystem('graphics/heroModels3d') : null;
    var anchors = heroSys && heroSys.getAnchors ? heroSys.getAnchors() : [];
    var cities = WORLD.api.getCities ? WORLD.api.getCities() : [];

    // Ensure Kathmandu & Pokhara are always dressed even if heroModels3d boots later
    var hubs = [];
    for (var a = 0; a < anchors.length; a++) {
      hubs.push({ x: anchors[a].x, z: anchors[a].z, name: anchors[a].label, kind: 'hero' });
    }
    for (var ci = 0; ci < cities.length; ci++) {
      var c = cities[ci];
      if (!c) continue;
      var cn = String(c.name || '').toLowerCase();
      if (
        cn.indexOf('kathmandu') !== -1 ||
        cn.indexOf('pokhara') !== -1 ||
        cn.indexOf('lalitpur') !== -1 ||
        cn.indexOf('bhaktapur') !== -1 ||
        cn.indexOf('namche') !== -1 ||
        cn.indexOf('lukla') !== -1
      ) {
        hubs.push({ x: c.x, z: c.z, name: c.name, kind: 'city' });
      }
    }

    var canopies = [mats.canopyRed, mats.canopyBlue, mats.canopyGold];
    var rand = seededRandom(77007);

    // 1. Dress Heritage Plazas & Street Props around Each Hub
    for (var hi = 0; hi < hubs.length; hi++) {
      var hub = hubs[hi];
      var hy = getGroundY(hub.x, hub.z);
      var isHero = hub.kind === 'hero';
      var plazaSize = isHero ? 42 : 34;

      // Grounded Heritage Flagstone / Brick Courtyard Slab
      var slabGeo = new THREE.BoxGeometry(plazaSize, 0.35, plazaSize);
      var slab = new THREE.Mesh(slabGeo, hi % 2 === 0 ? mats.flagstonePlaza : mats.brickPlaza);
      slab.position.set(hub.x, hy - 0.14, hub.z);
      slab.receiveShadow = true;
      root.add(slab);
      stats.plazas += 1;

      // 4 Corner Heritage Street Lanterns framing the plaza
      var lOff = plazaSize * 0.44;
      var lPts = [
        [lOff, lOff],
        [-lOff, lOff],
        [-lOff, -lOff],
        [lOff, -lOff],
      ];
      for (var li = 0; li < 4; li++) {
        var lx = hub.x + lPts[li][0];
        var lz = hub.z + lPts[li][1];
        var lantern = buildStreetLantern(THREE, mats, bulbMat);
        lantern.position.set(lx, getGroundY(lx, lz) - 0.05, lz);
        lantern.rotation.y = Math.atan2(-lPts[li][0], -lPts[li][1]);
        root.add(lantern);
        stats.lanterns += 1;
      }

      // 1 Carved Pati Rest Pavilion on one edge of the plaza
      var patiAng = hashString(hub.name || hi) * 0.02;
      var px = hub.x + Math.cos(patiAng) * (plazaSize * 0.56);
      var pz = hub.z + Math.sin(patiAng) * (plazaSize * 0.56);
      var pati = buildPatiPavilion(THREE, mats, 0.92);
      pati.position.set(px, getGroundY(px, pz) - 0.05, pz);
      pati.rotation.y = -patiAng + Math.PI * 0.5;
      root.add(pati);
      stats.pavilions += 1;

      // 2-3 Colorful Market Stalls opposite side
      for (var si = 0; si < 2; si++) {
        var sAng = patiAng + Math.PI + (si - 0.5) * 0.45;
        var sx = hub.x + Math.cos(sAng) * (plazaSize * 0.55);
        var sz = hub.z + Math.sin(sAng) * (plazaSize * 0.55);
        var stall = buildMarketStall(THREE, mats, canopies[(hi + si) % canopies.length]);
        stall.position.set(sx, getGroundY(sx, sz) - 0.05, sz);
        stall.rotation.y = -sAng;
        root.add(stall);
        stats.stalls += 1;
      }

      // Sacred Prayer-Wheel Row near hero stupas/temples
      if (isHero) {
        var wx = hub.x + Math.cos(patiAng + Math.PI * 0.5) * (plazaSize * 0.46);
        var wz = hub.z + Math.sin(patiAng + Math.PI * 0.5) * (plazaSize * 0.46);
        var wr = buildPrayerWheelRow(THREE, mats, 6);
        wr.position.set(wx, getGroundY(wx, wz) - 0.05, wz);
        wr.rotation.y = -patiAng;
        root.add(wr);
        stats.wheelRows += 1;
      }

      // Pair of stone/timber benches
      for (var bi = 0; bi < 2; bi++) {
        var bAng = patiAng + Math.PI * 0.5 + (bi === 0 ? -0.45 : Math.PI - 0.45);
        var bx = hub.x + Math.cos(bAng) * (plazaSize * 0.36);
        var bz = hub.z + Math.sin(bAng) * (plazaSize * 0.36);
        var bench = buildStoneBench(THREE, mats);
        bench.position.set(bx, getGroundY(bx, bz) - 0.02, bz);
        bench.rotation.y = -bAng;
        root.add(bench);
        stats.benches += 1;
      }
    }

    // 2. Instanced Low Grass/Shrub Tufts & Valley Boulders
    //    DEDICATED material per InstancedMesh (strict Three.js r128 rule!)
    var q = engine.getQuality ? engine.getQuality() : 'medium';
    var shrubTarget = q === 'low' ? 120 : q === 'high' ? 420 : 260;
    var boulderTarget = q === 'low' ? 45 : q === 'high' ? 140 : 90;

    var shrubPositions = [];
    for (var sh = 0; sh < shrubTarget && hubs.length > 0; sh++) {
      var shHub = hubs[sh % hubs.length];
      var shAng = rand() * Math.PI * 2;
      var shDist = 26 + rand() * 140;
      var shX = shHub.x + Math.cos(shAng) * shDist;
      var shZ = shHub.z + Math.sin(shAng) * shDist;
      var shElev = WORLD.api.getElevationAt ? WORLD.api.getElevationAt(shX, shZ) : 1400;
      if (shElev > 4200) continue;
      shrubPositions.push({
        x: shX,
        y: getGroundY(shX, shZ),
        z: shZ,
        scale: 0.65 + rand() * 1.15,
        rotY: rand() * Math.PI * 2,
      });
    }

    if (shrubPositions.length > 0) {
      var shrubGeo = new THREE.DodecahedronGeometry(0.95, 0);
      var shrubMat = new THREE.MeshStandardMaterial({ color: 0x3b6e3c, roughness: 0.92 });
      var shrubInst = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubPositions.length);
      shrubInst.name = 'street:shrubs-instanced';

      var dummy = new THREE.Object3D();
      for (var sIdx = 0; sIdx < shrubPositions.length; sIdx++) {
        var sp = shrubPositions[sIdx];
        dummy.position.set(sp.x, sp.y + 0.35 * sp.scale, sp.z);
        dummy.rotation.set(0, sp.rotY, 0);
        dummy.scale.set(sp.scale * 1.25, sp.scale * 0.62, sp.scale * 1.1);
        dummy.updateMatrix();
        shrubInst.setMatrixAt(sIdx, dummy.matrix);
      }
      shrubInst.instanceMatrix.needsUpdate = true;
      root.add(shrubInst);
      stats.shrubs = shrubPositions.length;
    }

    var boulderPositions = [];
    for (var bo = 0; bo < boulderTarget && hubs.length > 0; bo++) {
      var boHub = hubs[bo % hubs.length];
      var boAng = rand() * Math.PI * 2;
      var boDist = 30 + rand() * 165;
      var boX = boHub.x + Math.cos(boAng) * boDist;
      var boZ = boHub.z + Math.sin(boAng) * boDist;
      boulderPositions.push({
        x: boX,
        y: getGroundY(boX, boZ),
        z: boZ,
        sx: 0.7 + rand() * 1.4,
        sy: 0.45 + rand() * 0.85,
        sz: 0.7 + rand() * 1.3,
        rotY: rand() * Math.PI * 2,
      });
    }

    if (boulderPositions.length > 0) {
      var boulderGeo = new THREE.DodecahedronGeometry(1.1, 0);
      var boulderMat = new THREE.MeshStandardMaterial({ color: 0x6f7378, roughness: 0.94, metalness: 0.04 });
      var boulderInst = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderPositions.length);
      boulderInst.name = 'street:boulders-instanced';

      var bDummy = new THREE.Object3D();
      for (var bIdx = 0; bIdx < boulderPositions.length; bIdx++) {
        var bp = boulderPositions[bIdx];
        bDummy.position.set(bp.x, bp.y + 0.25 * bp.sy, bp.z);
        bDummy.rotation.set(rand() * 0.3, bp.rotY, rand() * 0.3);
        bDummy.scale.set(bp.sx, bp.sy, bp.sz);
        bDummy.updateMatrix();
        boulderInst.setMatrixAt(bIdx, bDummy.matrix);
      }
      boulderInst.instanceMatrix.needsUpdate = true;
      root.add(boulderInst);
      stats.boulders = boulderPositions.length;
    }

    // 3. Modulate Heritage Lantern Glow Automatically by Time of Day
    function updateLanterns(hour) {
      var h = ((WORLD.api.safeNumber(hour, 10.5) % 24) + 24) % 24;
      var nightFactor = 0;
      if (h >= 17.5) {
        nightFactor = Math.min(1, (h - 17.5) / 1.5);
      } else if (h <= 6.5) {
        nightFactor = Math.min(1, (6.5 - h) / 1.5);
      } else if (h >= 16.5) {
        nightFactor = 0.32 * ((h - 16.5) / 1.0);
      }
      bulbMat.emissiveIntensity = 0.22 + nightFactor * 1.45;
    }

    updateLanterns(WORLD.state.timeOfDay || 10.5);
    if (WORLD.hooks && WORLD.hooks.on) {
      WORLD.hooks.on('environment:timeChanged', function (payload) {
        var hr = payload && typeof payload.hour === 'number' ? payload.hour : WORLD.state.timeOfDay;
        WORLD.api.safeExecute(MODULE_ID, function () { updateLanterns(hr); }, null);
      }, MODULE_ID);
    }

    var sys = {
      ready: true,
      root: root,
      isVisible: function () { return root.visible; },
      setVisible: function (v) { root.visible = !!v; },
      getStats: function () { return stats; },
    };

    if (WORLD.api.registerSystem) {
      WORLD.api.registerSystem(MODULE_ID, sys);
    }
    if (WORLD.api.setModuleHealth) {
      WORLD.api.setModuleHealth(
        MODULE_ID,
        'ok',
        stats.plazas + ' plazas · ' + stats.lanterns + ' lanterns · ' + stats.stalls + ' stalls · ' + stats.shrubs + ' shrubs'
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
      WORLD.api.safeExecute(MODULE_ID, function () { initLivingStreets(engine); }, null);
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

  WORLD.livingStreets3dFactory = initLivingStreets;
  /* __CBP_INSERT__ */
})(window);
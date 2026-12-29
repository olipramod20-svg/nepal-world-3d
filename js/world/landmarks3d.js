/**
 * Nepal World 3D — Procedural 3D Cities, Directional Landmarks & Instanced Jungles
 * (js/world/landmarks3d.js) — Phase 2 / 200+
 *
 * Places recognizable 3D architectural silhouettes at EVERY city's real directional coordinates:
 *   - Stupas (Swayambhunath, Boudhanath, World Peace Pagoda, Namobuddha)
 *   - Multi-tier Pagoda Temples (Pashupatinath, Nyatapola, Janaki Mandir, Maya Devi, Deuti Bajai)
 *   - Towers (Dharahara, Ghantaghar, Bhanu Chowk)
 *   - Heritage Palaces (Basantapur, Patan, Bhaktapur, Gorkha, Nuwakot, Rani Mahal)
 *   - Lakes & Ponds (Phewa Lake, Begnas, Rara, Bulbule, Siddha Pokhari, Ganga Sagar)
 *   - Gardens, Airports, Bridges, Industrial Complexes, Schools & Viewpoints
 *   - Instanced city building blocks + dense instanced jungle trees for 60 FPS
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/landmarks3d.js');
  }

  function seededRandom(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hashString(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createLandmarks3D(engine) {
    if (!engine || !engine.ready) {
      return { rebuild: function () {} };
    }

    const THREE = engine.THREE;

    // Shared materials (kept minimal for low draw calls)
    const mats = {
      whiteStucco: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.72 }),
      creamTower: new THREE.MeshStandardMaterial({ color: 0xf7f2e6, roughness: 0.6 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xf6c445, roughness: 0.28, metalness: 0.78 }),
      brick: new THREE.MeshStandardMaterial({ color: 0x9e4736, roughness: 0.84 }),
      darkWood: new THREE.MeshStandardMaterial({ color: 0x4b2e21, roughness: 0.88 }),
      stone: new THREE.MeshStandardMaterial({ color: 0x8b929e, roughness: 0.9 }),
      water: new THREE.MeshStandardMaterial({ color: 0x2694d4, roughness: 0.16, metalness: 0.32, transparent: true, opacity: 0.86 }),
      foliage: new THREE.MeshStandardMaterial({ color: 0x2b7a4b, roughness: 0.9 }),
      foliageDark: new THREE.MeshStandardMaterial({ color: 0x1d5d38, roughness: 0.92 }),
      asphalt: new THREE.MeshStandardMaterial({ color: 0x2d333d, roughness: 0.95 }),
      factory: new THREE.MeshStandardMaterial({ color: 0x6b7788, roughness: 0.72, metalness: 0.2 }),
      roofBlue: new THREE.MeshStandardMaterial({ color: 0x3b6e9c, roughness: 0.68 }),
      roofRed: new THREE.MeshStandardMaterial({ color: 0xa13d36, roughness: 0.75 }),
      trunk: new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.95 }),
    };

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    function buildStupa(lm) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(28, 4, 28), mats.whiteStucco);
      base.position.y = 2;
      g.add(base);

      const terrace = new THREE.Mesh(new THREE.BoxGeometry(21, 3.5, 21), mats.whiteStucco);
      terrace.position.y = 5.5;
      g.add(terrace);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(10.5, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        mats.whiteStucco
      );
      dome.position.y = 7;
      g.add(dome);

      const harmika = new THREE.Mesh(new THREE.BoxGeometry(5.8, 4.6, 5.8), mats.gold);
      harmika.position.y = 19.2;
      g.add(harmika);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.6, 13, 12), mats.gold);
      spire.position.y = 27.8;
      g.add(spire);

      // Prayer flag halo ring
      const ring = new THREE.Mesh(new THREE.TorusGeometry(15.5, 0.35, 6, 24), mats.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 7.2;
      g.add(ring);

      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildPagodaTemple(lm) {
      const g = new THREE.Group();
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(20, 4.2, 20), mats.brick);
      plinth.position.y = 2.1;
      g.add(plinth);

      let y = 4.2;
      const tiers = 3;
      for (let t = 0; t < tiers; t++) {
        const w = 13 - t * 3.1;
        const h = 5.2 - t * 0.6;
        const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mats.brick);
        body.position.y = y + h * 0.5;
        g.add(body);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.96, 3.2, 4), t === 0 ? mats.darkWood : mats.gold);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = y + h + 1.0;
        g.add(roof);
        y += h + 1.3;
      }

      const finial = new THREE.Mesh(new THREE.ConeGeometry(1.1, 4.5, 8), mats.gold);
      finial.position.y = y + 2.4;
      g.add(finial);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildTower(lm) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 10.5, 5, 16), mats.stone);
      base.position.y = 2.5;
      g.add(base);

      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 6.2, 46, 16), mats.creamTower);
      shaft.position.y = 27.5;
      g.add(shaft);

      const balcony = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.2, 2.2, 16), mats.gold);
      balcony.position.y = 44;
      g.add(balcony);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(3.9, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        mats.creamTower
      );
      dome.position.y = 50;
      g.add(dome);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.9, 8.5, 8), mats.gold);
      spire.position.y = 56.5;
      g.add(spire);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildHeritagePalace(lm) {
      const g = new THREE.Group();
      const plaza = new THREE.Mesh(new THREE.BoxGeometry(36, 1.4, 30), mats.stone);
      plaza.position.y = 0.7;
      g.add(plaza);

      const mainHall = new THREE.Mesh(new THREE.BoxGeometry(24, 11, 13), mats.brick);
      mainHall.position.set(0, 6.5, -5);
      g.add(mainHall);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(16, 4.8, 4), mats.roofRed);
      roof.scale.set(1.25, 1, 0.72);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(0, 14.2, -5);
      g.add(roof);

      const wingL = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 18), mats.brick);
      wingL.position.set(-12, 5, 3);
      g.add(wingL);

      const wingR = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 18), mats.brick);
      wingR.position.set(12, 5, 3);
      g.add(wingR);

      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildLake(lm) {
      const g = new THREE.Group();
      const r = lm.name.toLowerCase().indexOf('phewa') !== -1 || lm.name.toLowerCase().indexOf('rara') !== -1 ? 56 : 30;
      const water = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.94, 1.2, 24), mats.water);
      water.scale.set(1.35, 1, 0.82);
      water.position.y = 0.6;
      g.add(water);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 1.8, 6, 26), mats.stone);
      rim.scale.set(1.35, 0.82, 1);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.4;
      g.add(rim);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildGarden(lm) {
      const g = new THREE.Group();
      const lawn = new THREE.Mesh(new THREE.CylinderGeometry(28, 29, 0.9, 18), mats.foliage);
      lawn.position.y = 0.45;
      g.add(lawn);

      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2;
        const rad = 10 + (i % 3) * 5;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 6, 6), mats.trunk);
        trunk.position.set(Math.cos(ang) * rad, 3.2, Math.sin(ang) * rad);
        g.add(trunk);

        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(4.2, 0), mats.foliageDark);
        crown.position.set(Math.cos(ang) * rad, 7.2, Math.sin(ang) * rad);
        g.add(crown);
      }
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildAirport(lm) {
      const g = new THREE.Group();
      const runway = new THREE.Mesh(new THREE.BoxGeometry(92, 1.0, 14), mats.asphalt);
      runway.position.y = 0.5;
      g.add(runway);

      const terminal = new THREE.Mesh(new THREE.BoxGeometry(26, 8, 12), mats.whiteStucco);
      terminal.position.set(-14, 4.5, -18);
      g.add(terminal);

      const atc = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 18, 10), mats.roofBlue);
      atc.position.set(16, 9, -18);
      g.add(atc);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildBridge(lm) {
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(58, 1.6, 6.5), mats.stone);
      deck.position.y = 7.5;
      g.add(deck);

      const pL = new THREE.Mesh(new THREE.BoxGeometry(2.8, 22, 7.5), mats.gold);
      pL.position.set(-22, 11, 0);
      g.add(pL);

      const pR = new THREE.Mesh(new THREE.BoxGeometry(2.8, 22, 7.5), mats.gold);
      pR.position.set(22, 11, 0);
      g.add(pR);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildCompanyOrSchool(lm) {
      const g = new THREE.Group();
      const main = new THREE.Mesh(
        new THREE.BoxGeometry(28, 12, 16),
        lm.type === 'school' ? mats.creamTower : mats.factory
      );
      main.position.y = 6;
      g.add(main);

      const side = new THREE.Mesh(
        new THREE.BoxGeometry(14, 8, 12),
        lm.type === 'school' ? mats.roofBlue : mats.stone
      );
      side.position.set(16, 4, 2);
      g.add(side);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildViewpoint(lm) {
      const g = new THREE.Group();
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(10, 12, 2.5, 10), mats.stone);
      plat.position.y = 1.25;
      g.add(plat);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(5.5, 16, 5.5), mats.gold);
      tower.position.y = 10;
      g.add(tower);
      g.name = 'landmark:' + lm.name;
      return g;
    }

    function buildLandmarkMesh(lm) {
      switch (lm.type) {
        case 'stupa': return buildStupa(lm);
        case 'temple': return buildPagodaTemple(lm);
        case 'tower': return buildTower(lm);
        case 'heritage': return buildHeritagePalace(lm);
        case 'lake':
        case 'waterfall': return buildLake(lm);
        case 'garden': return buildGarden(lm);
        case 'airport': return buildAirport(lm);
        case 'bridge': return buildBridge(lm);
        case 'school':
        case 'company':
        case 'power': return buildCompanyOrSchool(lm);
        default: return buildViewpoint(lm);
      }
    }

    function clearGroup(group) {
      while (group.children.length > 0) {
        const obj = group.children[0];
        group.remove(obj);
      }
    }

    function buildCityBuildingsInstanced() {
      const cities = WORLD.api.getCities();
      const scaleFactor = engine.getPreset().buildingsScale;
      const placements = [];
      const dummy = new THREE.Object3D();

      for (let i = 0; i < cities.length; i++) {
        const c = cities[i];
        const rand = seededRandom(hashString(c.id));
        const baseCount = c.tier === 1 ? 75 : c.tier === 2 ? 42 : c.tier === 3 ? 22 : 12;
        const count = Math.max(4, Math.round(baseCount * scaleFactor));

        for (let b = 0; b < count; b++) {
          const ang = rand() * Math.PI * 2;
          const dist = 16 + Math.sqrt(rand()) * (c.radius * 0.72);
          const bx = c.x + Math.cos(ang) * dist;
          const bz = c.z + Math.sin(ang) * dist;
          const by = getGroundY(bx, bz);
          const w = 6 + rand() * (c.tier === 1 ? 10 : 6);
          const d = 6 + rand() * (c.tier === 1 ? 10 : 6);
          const h = c.tier === 1
            ? 8 + rand() * 26
            : c.tier === 2
            ? 6 + rand() * 14
            : 4.5 + rand() * 8;

          placements.push({
            x: bx,
            y: by + h * 0.5 - 0.8,
            z: bz,
            w: w,
            h: h,
            d: d,
            ry: rand() * Math.PI,
            tint: c.style && c.style.indexOf('brick') !== -1
              ? 0xb56552
              : c.belt === 'himalaya'
              ? 0x9aa3ad
              : c.tier === 1
              ? 0xd6dde8
              : 0xcbc2b5,
          });
        }
      }

      if (placements.length === 0) return;

      const geo = new THREE.BoxGeometry(1, 1, 1);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
      const inst = new THREE.InstancedMesh(geo, mat, placements.length);
      inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      const color = new THREE.Color();

      for (let i = 0; i < placements.length; i++) {
        const p = placements[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.set(p.w, p.h, p.d);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setHex(p.tint);
        inst.setColorAt(i, color);
      }

      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.name = 'instanced:cityBuildings';
      engine.groups.cities.add(inst);
    }

    function buildJungleTreesInstanced() {
      const jungles = WORLD.api.getJungles();
      const treesPer = engine.getPreset().treesPerJungle;
      const total = jungles.length * treesPer;
      if (total === 0) return;

      const dummy = new THREE.Object3D();
      const trunkGeo = new THREE.CylinderGeometry(0.9, 1.35, 9, 5);
      const crownGeo = new THREE.ConeGeometry(6.8, 16, 6);

      const trunks = new THREE.InstancedMesh(trunkGeo, mats.trunk, total);
      const crowns = new THREE.InstancedMesh(crownGeo, mats.foliageDark, total);
      const color = new THREE.Color();

      let idx = 0;
      for (let jIdx = 0; jIdx < jungles.length; jIdx++) {
        const j = jungles[jIdx];
        const rand = seededRandom(hashString(j.id));
        for (let t = 0; t < treesPer; t++) {
          const ang = rand() * Math.PI * 2;
          const r = Math.sqrt(rand());
          const tx = j.x + Math.cos(ang) * j.rx * r;
          const tz = j.z + Math.sin(ang) * j.rz * r;
          const ty = getGroundY(tx, tz);
          const s = 0.8 + rand() * 0.95;

          dummy.position.set(tx, ty + 4.0 * s, tz);
          dummy.rotation.set(0, rand() * Math.PI * 2, 0);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          trunks.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(tx, ty + 13.0 * s, tz);
          dummy.updateMatrix();
          crowns.setMatrixAt(idx, dummy.matrix);

          color.setHSL(0.32 + rand() * 0.08, 0.45, 0.22 + rand() * 0.1);
          crowns.setColorAt(idx, color);
          idx++;
        }
      }

      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      engine.groups.jungles.add(trunks);
      engine.groups.jungles.add(crowns);
    }

    function rebuild() {
      clearGroup(engine.groups.landmarks);
      clearGroup(engine.groups.cities);
      clearGroup(engine.groups.jungles);

      const landmarks = WORLD.api.getLandmarks();
      for (let i = 0; i < landmarks.length; i++) {
        const lm = landmarks[i];
        const mesh = buildLandmarkMesh(lm);
        const y = getGroundY(lm.worldX, lm.worldZ);
        mesh.position.set(lm.worldX, y, lm.worldZ);
        engine.groups.landmarks.add(mesh);
      }

      buildCityBuildingsInstanced();
      buildJungleTreesInstanced();

      WORLD.api.setModuleHealth(
        'world/landmarks3d',
        'ok',
        landmarks.length + ' 3D landmarks · 56 city clusters · 6 jungles'
      );
    }

    rebuild();
    WORLD.hooks.on('engine3d:qualityChanged', rebuild, 'world/landmarks3d');

    const sys = { rebuild: rebuild };
    WORLD.api.registerSystem('world/landmarks3d', sys);
    return sys;
  }

  WORLD.landmarks3dFactory = createLandmarks3D;
  /* __CBP_INSERT__ */
})(window);
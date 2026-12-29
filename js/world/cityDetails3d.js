/**
 * Nepal World 3D — City Chowks, Street Furniture & Cultural Details (js/world/cityDetails3d.js)
 * Phase 3 Part B / 200+
 *
 * Adds authentic Nepali urban & village street-level detail across all 56 cities:
 *   - Central chowks / roundabouts with curbed stone islands & central monuments
 *     (Tier 1: grand clock-tower or stupa plaza; Tier 2: heritage memorial pillar;
 *      Tier 3/4: traditional Pipal Chautara resting platform & tree)
 *   - Painted crosswalk strips radiating onto approach avenues
 *   - Pāti heritage resting pavilions & Dhunge Dhara sunken stone water spouts
 *     in Bagmati, Gandaki, and Lumbini heritage cities
 *   - Colorful local bazaar market stalls (terracotta, marigold, royal blue, emerald tarps)
 *   - Covered bus-stop shelters (Pratishyalai) & green-white directional highway signposts
 *   - Swaying prayer-flag garlands (Lung Ta) in Himalayan & valley heritage hubs
 *   - Ring-road solar/concrete bollards, street planters, park benches & trash bins
 *
 * Uses InstancedMesh pooling and deterministic seeded PRNG (no random pop-in)
 * so integrated GPUs (Lenovo i5) and Android phones stay smooth at 60 FPS.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/cityDetails3d.js');
  }

  function hashString(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createRng(seed) {
    let s = (seed >>> 0) || 1;
    return function next() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  const DENSITY_PRESETS = {
    low: {
      stallMult: 0.45,
      bollardStep: 2,
      benchMult: 0.5,
      planterMult: 0.5,
      flagSpanMaxTier: 1,
      lampCountScale: 0.5,
      crosswalkEnabled: false,
      detailRadiusScale: 0.75,
    },
    medium: {
      stallMult: 0.85,
      bollardStep: 1,
      benchMult: 0.85,
      planterMult: 0.85,
      flagSpanMaxTier: 2,
      lampCountScale: 0.85,
      crosswalkEnabled: true,
      detailRadiusScale: 1.0,
    },
    high: {
      stallMult: 1.2,
      bollardStep: 1,
      benchMult: 1.15,
      planterMult: 1.15,
      flagSpanMaxTier: 3,
      lampCountScale: 1.15,
      crosswalkEnabled: true,
      detailRadiusScale: 1.15,
    },
  };

  const TARP_COLORS = [
    0xc2410c, // Terracotta orange
    0xd97706, // Marigold amber
    0x1d4ed8, // Royal bazaar blue
    0x047857, // Emerald green
    0xbe123c, // Crimson red
    0x0f766e, // Deep teal
  ];

  const PRAYER_FLAG_COLORS = [
    0x2563eb, // Blue (sky)
    0xf8fafc, // White (air)
    0xdc2626, // Red (fire)
    0x16a34a, // Green (water)
    0xeab308, // Yellow (earth)
  ];

  const HERITAGE_REGIONS = {
    Bagmati: true,
    Gandaki: true,
    Lumbini: true,
  };

  function getChowkRadius(city) {
    const tier = WORLD.api.safeNumber(city.tier, 3);
    if (tier === 1) return 26;
    if (tier === 2) return 20;
    if (tier === 3) return 15;
    return 11;
  }

  function getPlazaOuterRadius(city) {
    const r = WORLD.api.safeNumber(city.radius, 140);
    return WORLD.api.clamp(r * 0.34, 34, 118);
  }

  function isHeritageCity(city) {
    if (city.hasOldRoads && HERITAGE_REGIONS[city.region]) return true;
    const style = String(city.style || '');
    return style.indexOf('heritage') !== -1 || style.indexOf('temple') !== -1 || style.indexOf('stupa') !== -1;
  }

  function isMountainCity(city) {
    const elev = WORLD.api.safeNumber(city.elevation, 100);
    return elev >= 1800 || city.belt === 'himalaya';
  }

  function createCityDetails3D(engine) {
    if (!engine || !engine.ready) {
      return {
        rebuild: function () {},
        update: function () {},
        setDetailDensity: function () {},
        getStats: function () {
          return {
            chowks: 0,
            stalls: 0,
            busStops: 0,
            patiPavilions: 0,
            dhungeDharas: 0,
            chautaras: 0,
            prayerFlagLines: 0,
            bollards: 0,
            benches: 0,
            planters: 0,
            signposts: 0,
            crosswalks: 0,
          };
        },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'city-details-3d-root';
    engine.scene.add(root);

    let densityKey = (WORLD.state && WORLD.state.settings && WORLD.state.settings.quality) || 'medium';
    if (!DENSITY_PRESETS[densityKey]) densityKey = 'medium';
    let density = DENSITY_PRESETS[densityKey];

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    // Shared materials (low draw-call footprint)
    const matStone = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.88,
      metalness: 0.05,
    });
    const matBrick = new THREE.MeshStandardMaterial({
      color: 0x9a3412,
      roughness: 0.92,
      metalness: 0.04,
    });
    const matDarkStone = new THREE.MeshStandardMaterial({
      color: 0x57534e,
      roughness: 0.9,
      metalness: 0.06,
    });
    const matAsphalt = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.94,
      metalness: 0.04,
    });
    const matPaintWhite = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.8,
      metalness: 0.02,
    });
    const matPaintGold = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.36,
      metalness: 0.65,
    });
    const matWood = new THREE.MeshStandardMaterial({
      color: 0x6b3f1f,
      roughness: 0.92,
      metalness: 0.02,
    });
    const matRoofTile = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.84,
      metalness: 0.06,
    });
    const matSignGreen = new THREE.MeshStandardMaterial({
      color: 0x065f46,
      roughness: 0.55,
      metalness: 0.15,
    });
    const matSteel = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.42,
      metalness: 0.68,
    });
    const matFoliage = new THREE.MeshStandardMaterial({
      color: 0x2f6b32,
      roughness: 0.88,
      metalness: 0.02,
    });
    const matFlower = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.72,
      metalness: 0.02,
    });
    const matWaterSpout = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.25,
      metalness: 0.15,
      transparent: true,
      opacity: 0.82,
    });
    const matBollardTop = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.5,
      metalness: 0.15,
    });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      roughness: 0.2,
      metalness: 0.25,
      transparent: true,
      opacity: 0.48,
    });
    const matCord = new THREE.LineBasicMaterial({ color: 0x1e293b });

    const matTarps = TARP_COLORS.map(function (hex) {
      return new THREE.MeshStandardMaterial({
        color: hex,
        roughness: 0.82,
        metalness: 0.02,
      });
    });

    const matFlagList = PRAYER_FLAG_COLORS.map(function (hex) {
      return new THREE.MeshBasicMaterial({
        color: hex,
        side: THREE.DoubleSide,
      });
    });

    // Shared reusable geometries
    const geoBollardBody = new THREE.CylinderGeometry(0.28, 0.34, 1.5, 6);
    const geoBollardCap = new THREE.CylinderGeometry(0.31, 0.31, 0.28, 6);
    const geoBenchSeat = new THREE.BoxGeometry(3.4, 0.28, 1.1);
    const geoBenchLeg = new THREE.BoxGeometry(0.28, 0.9, 1.0);
    const geoPlanterBox = new THREE.BoxGeometry(2.6, 1.1, 2.6);
    const geoPlanterBush = new THREE.DodecahedronGeometry(1.15, 0);
    const geoPlanterBloom = new THREE.SphereGeometry(0.32, 6, 5);
    const geoPole = new THREE.CylinderGeometry(0.16, 0.22, 6.2, 6);
    const geoFlagQuad = new THREE.PlaneGeometry(0.9, 1.05);
    const geoCrosswalkBar = new THREE.BoxGeometry(1.25, 0.14, 5.2);

    // Animated references (zero allocation per frame)
    const animatedFlags = [];
    const clockHands = [];

    const stats = {
      chowks: 0,
      stalls: 0,
      busStops: 0,
      patiPavilions: 0,
      dhungeDharas: 0,
      chautaras: 0,
      prayerFlagLines: 0,
      bollards: 0,
      benches: 0,
      planters: 0,
      signposts: 0,
      crosswalks: 0,
    };

    // Transform collectors for InstancedMesh batching
    function createBucket() {
      return {
        bollardPos: [],
        benchTransforms: [],
        planterPos: [],
        crosswalkTransforms: [],
        tarpTransforms: TARP_COLORS.map(function () { return []; }),
        stallWoodTransforms: [],
        flagBuckets: PRAYER_FLAG_COLORS.map(function () { return []; }),
      };
    }

    const dummy = new THREE.Object3D();

    function clearRoot() {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      animatedFlags.length = 0;
      clockHands.length = 0;
      stats.chowks = 0;
      stats.stalls = 0;
      stats.busStops = 0;
      stats.patiPavilions = 0;
      stats.dhungeDharas = 0;
      stats.chautaras = 0;
      stats.prayerFlagLines = 0;
      stats.bollards = 0;
      stats.benches = 0;
      stats.planters = 0;
      stats.signposts = 0;
      stats.crosswalks = 0;
    }

    /**
     * Tier 1 Metro Central Clock Tower / Stupa-inspired Chowk Monument
     */
    function buildClockTowerMonument(radius) {
      const g = new THREE.Group();
      const baseStep = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.42, radius * 0.48, 2.1, 12),
        matDarkStone
      );
      baseStep.position.y = 1.05;
      g.add(baseStep);

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.8, 5.2, 5.8), matBrick);
      plinth.position.y = 4.6;
      g.add(plinth);

      const shaft = new THREE.Mesh(new THREE.BoxGeometry(4.2, 11.5, 4.2), matPaintWhite);
      shaft.position.y = 12.8;
      g.add(shaft);

      const cornice = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.9, 5.2), matBrick);
      cornice.position.y = 18.8;
      g.add(cornice);

      const clockBox = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.2, 4.5), matPaintWhite);
      clockBox.position.y = 21.3;
      g.add(clockBox);

      // Four golden clock faces + rotating hour/minute hands
      const faceGeo = new THREE.CylinderGeometry(1.35, 1.35, 0.2, 12);
      const handGeo = new THREE.BoxGeometry(0.18, 1.05, 0.14);
      const dirs = [
        { x: 0, z: 2.3, ry: 0 },
        { x: 0, z: -2.3, ry: Math.PI },
        { x: 2.3, z: 0, ry: Math.PI * 0.5 },
        { x: -2.3, z: 0, ry: -Math.PI * 0.5 },
      ];
      for (let i = 0; i < dirs.length; i++) {
        const d = dirs[i];
        const face = new THREE.Mesh(faceGeo, matPaintGold);
        face.rotation.x = Math.PI * 0.5;
        face.rotation.z = d.ry;
        face.position.set(d.x, 21.3, d.z);
        g.add(face);

        const hand = new THREE.Mesh(handGeo, matDarkStone);
        hand.position.set(d.x * 1.06, 21.3, d.z * 1.06);
        hand.rotation.y = d.ry;
        g.add(hand);
        clockHands.push(hand);
      }

      // Traditional tiered Nepali pagoda cap & golden gajur spire
      const roof1 = new THREE.Mesh(new THREE.ConeGeometry(4.1, 2.8, 4), matRoofTile);
      roof1.rotation.y = Math.PI * 0.25;
      roof1.position.y = 24.8;
      g.add(roof1);

      const roof2 = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.4, 4), matRoofTile);
      roof2.rotation.y = Math.PI * 0.25;
      roof2.position.y = 27.1;
      g.add(roof2);

      const gajur = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.6, 8), matPaintGold);
      gajur.position.y = 29.4;
      g.add(gajur);

      return g;
    }

    /**
     * Tier 2 Heritage Pillar / Mini Stupa Chowk Island
     */
    function buildMemorialPillarMonument(radius) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.44, radius * 0.5, 1.6, 12),
        matStone
      );
      base.position.y = 0.8;
      g.add(base);

      const tier1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.4, 5.2), matBrick);
      tier1.position.y = 2.8;
      g.add(tier1);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(2.35, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
        matPaintWhite
      );
      dome.position.y = 4.0;
      g.add(dome);

      const harmika = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.5), matPaintGold);
      harmika.position.y = 6.7;
      g.add(harmika);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.6, 8), matPaintGold);
      spire.position.y = 9.0;
      g.add(spire);

      return g;
    }

    /**
     * Tier 3 & 4 Traditional Nepali Pipal Chautara (raised stone resting platform + shade tree)
     */
    function buildChautaraMonument(radius) {
      const g = new THREE.Group();
      const r = Math.min(radius * 0.48, 6.2);
      const stepLow = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.8, r + 1.1, 0.9, 8),
        matDarkStone
      );
      stepLow.position.y = 0.45;
      g.add(stepLow);

      const stepTop = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.72, r * 0.78, 1.0, 8),
        matStone
      );
      stepTop.position.y = 1.4;
      g.add(stepTop);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 6.8, 7), matWood);
      trunk.position.y = 5.1;
      g.add(trunk);

      const canopyA = new THREE.Mesh(new THREE.DodecahedronGeometry(3.8, 1), matFoliage);
      canopyA.position.set(0, 9.8, 0);
      g.add(canopyA);

      const canopyB = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), matFoliage);
      canopyB.position.set(2.2, 8.8, 1.3);
      g.add(canopyB);

      const canopyC = new THREE.Mesh(new THREE.DodecahedronGeometry(2.5, 0), matFoliage);
      canopyC.position.set(-2.1, 8.6, -1.2);
      g.add(canopyC);

      stats.chautaras += 1;
      return g;
    }

    /**
     * Complete city chowk roundabout with asphalt ring, painted curb & monument
     */
    function buildChowk(city) {
      const g = new THREE.Group();
      const r = getChowkRadius(city);
      const baseY = getGroundY(city.x, city.z);
      g.position.set(city.x, baseY, city.z);

      // Outer asphalt roundabout apron
      const apron = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 8.5, r + 9.5, 0.35, 20),
        matAsphalt
      );
      apron.position.y = 0.18;
      g.add(apron);

      // Painted inner curb ring
      const curb = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.62, r * 0.66, 0.72, 16),
        matPaintWhite
      );
      curb.position.y = 0.36;
      g.add(curb);

      // Gold decorative accent band on Tier 1/2 chowks
      if (city.tier <= 2) {
        const ringAccent = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.85, 16),
          matBrick
        );
        ringAccent.position.y = 0.42;
        g.add(ringAccent);
      }

      if (city.tier === 1) {
        g.add(buildClockTowerMonument(r));
      } else if (city.tier === 2) {
        g.add(buildMemorialPillarMonument(r));
      } else {
        g.add(buildChautaraMonument(r));
      }

      stats.chowks += 1;
      return g;
    }

    /**
     * Traditional Newari / Nepali Pāti resting pavilion
     */
    function buildPatiPavilion(x, z, yaw) {
      const g = new THREE.Group();
      g.position.set(x, getGroundY(x, z), z);
      g.rotation.y = yaw;

      // Raised brick plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.3, 4.6), matBrick);
      plinth.position.y = 0.65;
      g.add(plinth);

      // Timber seating deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.28, 4.2), matWood);
      deck.position.y = 1.44;
      g.add(deck);

      // Rear brick wall
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.8, 3.6, 0.55), matBrick);
      backWall.position.set(0, 3.3, -1.8);
      g.add(backWall);

      // Carved timber front pillars
      const pillarGeo = new THREE.BoxGeometry(0.4, 3.6, 0.4);
      const pxList = [-3.9, -1.3, 1.3, 3.9];
      for (let i = 0; i < pxList.length; i++) {
        const p = new THREE.Mesh(pillarGeo, matWood);
        p.position.set(pxList[i], 3.3, 1.75);
        g.add(p);
      }

      // Sloped terracotta jhingati roof
      const roofFront = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.35, 3.6), matRoofTile);
      roofFront.position.set(0, 5.55, 1.15);
      roofFront.rotation.x = 0.32;
      g.add(roofFront);

      const roofBack = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.35, 3.2), matRoofTile);
      roofBack.position.set(0, 5.55, -1.25);
      roofBack.rotation.x = -0.32;
      g.add(roofBack);

      const ridge = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 0.55), matPaintGold);
      ridge.position.set(0, 6.22, -0.05);
      g.add(ridge);

      stats.patiPavilions += 1;
      return g;
    }

    /**
     * Dhunge Dhara (traditional sunken carved stone water spout courtyard)
     */
    function buildDhungeDhara(x, z, yaw) {
      const g = new THREE.Group();
      g.position.set(x, getGroundY(x, z), z);
      g.rotation.y = yaw;

      // Perimeter retaining walls
      const wallBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 2.2, 0.7), matDarkStone);
      wallBack.position.set(0, 1.1, -2.8);
      g.add(wallBack);

      const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.6, 5.8), matDarkStone);
      wallL.position.set(-3.1, 0.8, 0);
      g.add(wallL);

      const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.6, 5.8), matDarkStone);
      wallR.position.set(3.1, 0.8, 0);
      g.add(wallR);

      // Stone basin floor + water pool
      const floor = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.4, 5.4), matStone);
      floor.position.y = 0.2;
      g.add(floor);

      const pool = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 3.1), matWaterSpout);
      pool.position.set(0, 0.42, -0.5);
      g.add(pool);

      // Three carved stone spouts & falling streams
      const spoutGeo = new THREE.BoxGeometry(0.45, 0.42, 1.25);
      const streamGeo = new THREE.CylinderGeometry(0.08, 0.12, 1.25, 6);
      for (let i = -1; i <= 1; i++) {
        const sx = i * 1.45;
        const spout = new THREE.Mesh(spoutGeo, matStone);
        spout.position.set(sx, 1.55, -2.0);
        g.add(spout);

        const stream = new THREE.Mesh(streamGeo, matWaterSpout);
        stream.position.set(sx, 0.96, -1.45);
        g.add(stream);
      }

      // Entry steps at front
      const step = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 1.2), matStone);
      step.position.set(0, 0.28, 2.7);
      g.add(step);

      stats.dhungeDharas += 1;
      return g;
    }

    /**
     * Covered highway / city bus stop shelter (Pratishyalai)
     */
    function buildBusStopShelter(x, z, yaw) {
      const g = new THREE.Group();
      g.position.set(x, getGroundY(x, z), z);
      g.rotation.y = yaw;

      const pad = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.35, 3.4), matStone);
      pad.position.y = 0.18;
      g.add(pad);

      // Steel frame posts
      const postGeo = new THREE.CylinderGeometry(0.16, 0.18, 3.6, 6);
      const postPos = [
        [-3.6, -1.2], [0, -1.2], [3.6, -1.2],
        [-3.6, 1.2], [3.6, 1.2],
      ];
      for (let i = 0; i < postPos.length; i++) {
        const post = new THREE.Mesh(postGeo, matSteel);
        post.position.set(postPos[i][0], 2.0, postPos[i][1]);
        g.add(post);
      }

      // Translucent back windshield panel
      const backPane = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.14), matGlass);
      backPane.position.set(0, 2.1, -1.2);
      g.add(backPane);

      // Curved/angled green-blue awning roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.28, 4.0), matSignGreen);
      roof.position.set(0, 3.9, 0.05);
      roof.rotation.x = 0.12;
      g.add(roof);

      // Passenger bench
      const bench = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.26, 0.85), matWood);
      bench.position.set(0, 0.95, -0.55);
      g.add(bench);

      stats.busStops += 1;
      return g;
    }

    /**
     * Green-and-white Nepali highway / city direction signpost
     */
    function buildDirectionSignpost(x, z, yaw) {
      const g = new THREE.Group();
      g.position.set(x, getGroundY(x, z), z);
      g.rotation.y = yaw;

      const poleL = new THREE.Mesh(geoPole, matSteel);
      poleL.position.set(-1.3, 3.1, 0);
      g.add(poleL);

      const poleR = new THREE.Mesh(geoPole, matSteel);
      poleR.position.set(1.3, 3.1, 0);
      g.add(poleR);

      const boardBorder = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.1, 0.22), matPaintWhite);
      boardBorder.position.set(0, 5.4, 0);
      g.add(boardBorder);

      const boardInner = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.72, 0.28), matSignGreen);
      boardInner.position.set(0, 5.4, 0);
      g.add(boardInner);

      const arrowStrip = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.24, 0.32), matPaintWhite);
      arrowStrip.position.set(0, 5.75, 0);
      g.add(arrowStrip);

      const subStrip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 0.32), matPaintWhite);
      subStrip.position.set(-0.25, 5.15, 0);
      g.add(subStrip);

      stats.signposts += 1;
      return g;
    }

    /**
     * Swaying Lung Ta prayer flag garland strung between twin timber/steel poles
     */
    function buildPrayerFlagLine(ax, az, bx, bz, bucket) {
      const ay = getGroundY(ax, az);
      const by = getGroundY(bx, bz);
      const h = 7.4;

      const poleA = new THREE.Mesh(geoPole, matWood);
      poleA.scale.set(1, 1.25, 1);
      poleA.position.set(ax, ay + h * 0.5, az);
      root.add(poleA);

      const poleB = new THREE.Mesh(geoPole, matWood);
      poleB.scale.set(1, 1.25, 1);
      poleB.position.set(bx, by + h * 0.5, bz);
      root.add(poleB);

      const segs = 10;
      const linePts = [];
      const dx = bx - ax;
      const dz = bz - az;
      const yaw = Math.atan2(dx, dz);

      for (let k = 0; k < segs; k++) {
        const u0 = k / segs;
        const u1 = (k + 1) / segs;
        const x0 = ax + dx * u0;
        const z0 = az + dz * u0;
        const y0 = ay + (by - ay) * u0 + h - Math.sin(u0 * Math.PI) * 1.65;
        const x1 = ax + dx * u1;
        const z1 = az + dz * u1;
        const y1 = ay + (by - ay) * u1 + h - Math.sin(u1 * Math.PI) * 1.65;
        linePts.push(x0, y0, z0, x1, y1, z1);

        const midX = (x0 + x1) * 0.5;
        const midY = (y0 + y1) * 0.5 - 0.58;
        const midZ = (z0 + z1) * 0.5;
        const colorIdx = k % PRAYER_FLAG_COLORS.length;
        bucket.flagBuckets[colorIdx].push({
          x: midX,
          y: midY,
          z: midZ,
          ry: yaw + Math.PI * 0.5,
          phase: u0 * Math.PI * 2 + (ax + az) * 0.01,
        });
      }

      const cordGeo = new THREE.BufferGeometry();
      cordGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      root.add(new THREE.LineSegments(cordGeo, matCord));
      stats.prayerFlagLines += 1;
    }

    function collectCityFurniture(city, rng, bucket) {
      const chowkR = getChowkRadius(city);
      const outerR = getPlazaOuterRadius(city) * density.detailRadiusScale;
      const tier = WORLD.api.safeNumber(city.tier, 3);
      const heritage = isHeritageCity(city);
      const mountain = isMountainCity(city);

      // 1. Central Chowk Roundabout + Monument
      root.add(buildChowk(city));

      // 2. Crosswalk stripes at 4 cardinal road approaches around the chowk
      if (density.crosswalkEnabled) {
        const approachR = chowkR + 11.5;
        for (let dir = 0; dir < 4; dir++) {
          const ang = dir * Math.PI * 0.5 + 0.18;
          const cx = city.x + Math.sin(ang) * approachR;
          const cz = city.z + Math.cos(ang) * approachR;
          const gy = getGroundY(cx, cz) + 0.22;
          const stripeCount = tier === 1 ? 5 : 4;
          for (let s = 0; s < stripeCount; s++) {
            const lat = (s - (stripeCount - 1) * 0.5) * 2.1;
            const sx = cx + Math.cos(ang) * lat;
            const sz = cz - Math.sin(ang) * lat;
            bucket.crosswalkTransforms.push({ x: sx, y: gy, z: sz, ry: ang });
          }
          stats.crosswalks += 1;
        }
      }

      // 3. Bollards circling the central chowk curb
      const bollardCount = Math.max(8, Math.round((chowkR * 1.15) / density.bollardStep));
      for (let i = 0; i < bollardCount; i++) {
        const ang = (i / bollardCount) * Math.PI * 2;
        const bx = city.x + Math.sin(ang) * (chowkR + 0.8);
        const bz = city.z + Math.cos(ang) * (chowkR + 0.8);
        bucket.bollardPos.push({ x: bx, y: getGroundY(bx, bz), z: bz });
        stats.bollards += 1;
      }

      // 4. Planters & park benches around the inner plaza ring
      const innerRing = chowkR + 15.5;
      const benchCount = Math.max(2, Math.round((tier === 1 ? 8 : tier === 2 ? 6 : 4) * density.benchMult));
      for (let i = 0; i < benchCount; i++) {
        const ang = (i / benchCount) * Math.PI * 2 + 0.4;
        const bx = city.x + Math.sin(ang) * innerRing;
        const bz = city.z + Math.cos(ang) * innerRing;
        bucket.benchTransforms.push({ x: bx, y: getGroundY(bx, bz), z: bz, ry: ang });
        stats.benches += 1;
      }

      const planterCount = Math.max(2, Math.round((tier === 1 ? 10 : tier === 2 ? 6 : 4) * density.planterMult));
      for (let i = 0; i < planterCount; i++) {
        const ang = (i / planterCount) * Math.PI * 2 + 0.12;
        const px = city.x + Math.sin(ang) * (innerRing - 3.2);
        const pz = city.z + Math.cos(ang) * (innerRing - 3.2);
        bucket.planterPos.push({ x: px, y: getGroundY(px, pz), z: pz });
        stats.planters += 1;
      }

      // 5. Bazaar market stalls with colorful tarps along the outer ring
      const baseStalls = tier === 1 ? 14 : tier === 2 ? 9 : tier === 3 ? 6 : 4;
      const stallCount = Math.max(2, Math.round(baseStalls * density.stallMult));
      for (let i = 0; i < stallCount; i++) {
        const ang = (i / stallCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
        const rad = outerR * (0.68 + rng() * 0.34);
        const sx = city.x + Math.sin(ang) * rad;
        const sz = city.z + Math.cos(ang) * rad;
        const sy = getGroundY(sx, sz);
        const tarpIdx = Math.floor(rng() * TARP_COLORS.length);

        bucket.stallWoodTransforms.push({ x: sx, y: sy, z: sz, ry: ang + Math.PI });
        bucket.tarpTransforms[tarpIdx].push({ x: sx, y: sy, z: sz, ry: ang + Math.PI });
        stats.stalls += 1;
      }

      // 6. Bus-stop shelters (Pratishyalai)
      const busStopCount = tier === 1 ? 3 : tier === 2 ? 2 : 1;
      for (let i = 0; i < busStopCount; i++) {
        const ang = (i / busStopCount) * Math.PI * 2 + 0.75;
        const rad = outerR + 10;
        const bx = city.x + Math.sin(ang) * rad;
        const bz = city.z + Math.cos(ang) * rad;
        root.add(buildBusStopShelter(bx, bz, ang + Math.PI));
      }

      // 7. Directional highway signposts
      const signCount = tier <= 2 ? 2 : 1;
      for (let i = 0; i < signCount; i++) {
        const ang = i * Math.PI + 0.35;
        const rad = outerR + 22;
        const sx = city.x + Math.sin(ang) * rad;
        const sz = city.z + Math.cos(ang) * rad;
        root.add(buildDirectionSignpost(sx, sz, ang));
      }

      // 8. Heritage Pāti pavilions & Dhunge Dhara spouts in cultural cities
      if (heritage) {
        const patiAng = rng() * Math.PI * 2;
        const patiR = chowkR + 22;
        root.add(
          buildPatiPavilion(
            city.x + Math.sin(patiAng) * patiR,
            city.z + Math.cos(patiAng) * patiR,
            patiAng + Math.PI
          )
        );

        if (tier <= 2) {
          const dharaAng = patiAng + Math.PI * 0.65;
          const dharaR = chowkR + 26;
          root.add(
            buildDhungeDhara(
              city.x + Math.sin(dharaAng) * dharaR,
              city.z + Math.cos(dharaAng) * dharaR,
              dharaAng + Math.PI
            )
          );
        }
      }

      // 9. Lung Ta prayer flags in Himalayan towns & heritage metros
      if ((mountain || heritage) && tier <= density.flagSpanMaxTier) {
        const spans = tier === 1 ? 3 : 2;
        const flagR = chowkR + 9;
        for (let i = 0; i < spans; i++) {
          const a0 = (i / spans) * Math.PI * 2 + 0.25;
          const a1 = a0 + 0.92;
          buildPrayerFlagLine(
            city.x + Math.sin(a0) * flagR,
            city.z + Math.cos(a0) * flagR,
            city.x + Math.sin(a1) * flagR,
            city.z + Math.cos(a1) * flagR,
            bucket
          );
        }
      }
    }

    function flushInstancedBuckets(bucket) {
      // Bollards
      if (bucket.bollardPos.length > 0) {
        const bodies = new THREE.InstancedMesh(geoBollardBody, matDarkStone, bucket.bollardPos.length);
        const caps = new THREE.InstancedMesh(geoBollardCap, matBollardTop, bucket.bollardPos.length);
        for (let i = 0; i < bucket.bollardPos.length; i++) {
          const p = bucket.bollardPos[i];
          dummy.position.set(p.x, p.y + 0.75, p.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bodies.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.x, p.y + 1.56, p.z);
          dummy.updateMatrix();
          caps.setMatrixAt(i, dummy.matrix);
        }
        bodies.instanceMatrix.needsUpdate = true;
        caps.instanceMatrix.needsUpdate = true;
        root.add(bodies);
        root.add(caps);
      }

      // Park benches
      if (bucket.benchTransforms.length > 0) {
        const seats = new THREE.InstancedMesh(geoBenchSeat, matWood, bucket.benchTransforms.length);
        const legs = new THREE.InstancedMesh(geoBenchLeg, matDarkStone, bucket.benchTransforms.length * 2);
        let legIdx = 0;
        for (let i = 0; i < bucket.benchTransforms.length; i++) {
          const t = bucket.benchTransforms[i];
          dummy.position.set(t.x, t.y + 0.92, t.z);
          dummy.rotation.set(0, t.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          seats.setMatrixAt(i, dummy.matrix);

          const offX = Math.cos(t.ry) * 1.2;
          const offZ = -Math.sin(t.ry) * 1.2;
          dummy.position.set(t.x - offX, t.y + 0.45, t.z - offZ);
          dummy.updateMatrix();
          legs.setMatrixAt(legIdx++, dummy.matrix);

          dummy.position.set(t.x + offX, t.y + 0.45, t.z + offZ);
          dummy.updateMatrix();
          legs.setMatrixAt(legIdx++, dummy.matrix);
        }
        seats.instanceMatrix.needsUpdate = true;
        legs.instanceMatrix.needsUpdate = true;
        root.add(seats);
        root.add(legs);
      }

      // Street planters with marigold blooms
      if (bucket.planterPos.length > 0) {
        const boxes = new THREE.InstancedMesh(geoPlanterBox, matBrick, bucket.planterPos.length);
        const bushes = new THREE.InstancedMesh(geoPlanterBush, matFoliage, bucket.planterPos.length);
        const blooms = new THREE.InstancedMesh(geoPlanterBloom, matFlower, bucket.planterPos.length);
        for (let i = 0; i < bucket.planterPos.length; i++) {
          const p = bucket.planterPos[i];
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);

          dummy.position.set(p.x, p.y + 0.55, p.z);
          dummy.updateMatrix();
          boxes.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.x, p.y + 1.65, p.z);
          dummy.updateMatrix();
          bushes.setMatrixAt(i, dummy.matrix);

          dummy.position.set(p.x + 0.45, p.y + 2.35, p.z - 0.35);
          dummy.updateMatrix();
          blooms.setMatrixAt(i, dummy.matrix);
        }
        boxes.instanceMatrix.needsUpdate = true;
        bushes.instanceMatrix.needsUpdate = true;
        blooms.instanceMatrix.needsUpdate = true;
        root.add(boxes);
        root.add(bushes);
        root.add(blooms);
      }

      // Crosswalk zebra stripes
      if (bucket.crosswalkTransforms.length > 0) {
        const bars = new THREE.InstancedMesh(geoCrosswalkBar, matPaintWhite, bucket.crosswalkTransforms.length);
        for (let i = 0; i < bucket.crosswalkTransforms.length; i++) {
          const t = bucket.crosswalkTransforms[i];
          dummy.position.set(t.x, t.y, t.z);
          dummy.rotation.set(0, t.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bars.setMatrixAt(i, dummy.matrix);
        }
        bars.instanceMatrix.needsUpdate = true;
        root.add(bars);
      }

      // Bazaar market stall wooden counters
      if (bucket.stallWoodTransforms.length > 0) {
        const geoCounter = new THREE.BoxGeometry(5.2, 1.35, 2.2);
        const counters = new THREE.InstancedMesh(geoCounter, matWood, bucket.stallWoodTransforms.length);
        for (let i = 0; i < bucket.stallWoodTransforms.length; i++) {
          const t = bucket.stallWoodTransforms[i];
          dummy.position.set(t.x, t.y + 0.68, t.z);
          dummy.rotation.set(0, t.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          counters.setMatrixAt(i, dummy.matrix);
        }
        counters.instanceMatrix.needsUpdate = true;
        root.add(counters);
      }

      // Bazaar market stall colorful tarp canopies
      const geoTarp = new THREE.BoxGeometry(6.0, 0.25, 3.6);
      for (let c = 0; c < bucket.tarpTransforms.length; c++) {
        const list = bucket.tarpTransforms[c];
        if (list.length === 0) continue;
        const tarps = new THREE.InstancedMesh(geoTarp, matTarps[c], list.length);
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          dummy.position.set(t.x, t.y + 3.45, t.z);
          dummy.rotation.set(0.18, t.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          tarps.setMatrixAt(i, dummy.matrix);
        }
        tarps.instanceMatrix.needsUpdate = true;
        root.add(tarps);
      }

      // Prayer flag instanced quads (stored in animatedFlags for gentle wind wave)
      for (let c = 0; c < bucket.flagBuckets.length; c++) {
        const list = bucket.flagBuckets[c];
        if (list.length === 0) continue;
        const mesh = new THREE.InstancedMesh(geoFlagQuad, matFlagList[c], list.length);
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          dummy.position.set(f.x, f.y, f.z);
          dummy.rotation.set(0, f.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        root.add(mesh);
        animatedFlags.push({ mesh: mesh, items: list });
      }
    }

    function rebuild() {
      clearRoot();
      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const bucket = createBucket();

      for (let i = 0; i < cities.length; i++) {
        const city = cities[i];
        if (!city || typeof city.x !== 'number' || typeof city.z !== 'number') continue;
        const rng = createRng(hashString(city.id || city.name));
        collectCityFurniture(city, rng, bucket);
      }

      flushInstancedBuckets(bucket);

      WORLD.api.setModuleHealth(
        'world/cityDetails3d',
        'ok',
        stats.chowks + ' chowks · ' + stats.stalls + ' stalls · ' +
        stats.patiPavilions + ' pāti · ' + stats.dhungeDharas + ' spouts'
      );
      WORLD.hooks.emit('cityDetails:ready', Object.assign({}, stats));
    }

    let elapsed = 0;
    function update(dt) {
      const safeDt = Math.min(0.05, WORLD.api.safeNumber(dt, 0.016));
      elapsed += safeDt;

      // Gently animate prayer flags in Himalayan breeze
      if (animatedFlags.length > 0 && densityKey !== 'low') {
        for (let b = 0; b < animatedFlags.length; b++) {
          const entry = animatedFlags[b];
          const mesh = entry.mesh;
          const items = entry.items;
          for (let i = 0; i < items.length; i++) {
            const f = items[i];
            const flutter = Math.sin(elapsed * 3.1 + f.phase) * 0.24;
            dummy.position.set(f.x, f.y, f.z);
            dummy.rotation.set(flutter, f.ry, flutter * 0.35);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
      }

      // Rotate Tier 1 chowk clock tower hands using WORLD.state.timeOfDay
      if (clockHands.length > 0) {
        const h = WORLD.api.safeNumber(WORLD.state.timeOfDay, 10.5);
        const angle = -((h % 12) / 12) * Math.PI * 2;
        for (let i = 0; i < clockHands.length; i++) {
          clockHands[i].rotation.z = angle;
        }
      }
    }

    function setDetailDensity(mode) {
      if (!DENSITY_PRESETS[mode]) return false;
      densityKey = mode;
      density = DENSITY_PRESETS[mode];
      rebuild();
      return true;
    }

    WORLD.hooks.on('engine3d:qualityChanged', function (payload) {
      if (payload && payload.quality && DENSITY_PRESETS[payload.quality]) {
        setDetailDensity(payload.quality);
      }
    });

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setDetailDensity: setDetailDensity,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/cityDetails3d', sys);
    return sys;
  }

  WORLD.cityDetails3dFactory = createCityDetails3D;
  /* __CBP_INSERT__ */
})(window);
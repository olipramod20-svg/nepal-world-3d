/**
 * Nepal World 3D — 3D Highway Girder Bridges & Suspension Bridges (js/world/bridges3d.js)
 * Phase 3 / 200+
 *
 * Automatically detects every road × river crossing across all 60 roads and 5 major Nepal rivers:
 *   - Major Highways & Avenues -> Concrete pier girder bridges with abutments & guardrails
 *   - Mountain, Old-Road & Trails -> Iconic Nepali steel suspension bridges (Jholunge Pul)
 *     with twin A-frame towers, sagging main cables, vertical suspenders & timber/steel deck
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/bridges3d.js');
  }

  function segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
    const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
    if (Math.abs(d) < 1e-6) return null;
    const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d;
    const v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d;
    if (u >= 0.02 && u <= 0.98 && v >= 0 && v <= 1) {
      return {
        x: ax + u * (bx - ax),
        z: az + u * (bz - az),
        t: u,
      };
    }
    return null;
  }

  function createBridges3D(engine) {
    if (!engine || !engine.ready) {
      return {
        rebuild: function () {},
        getStats: function () { return { highwayBridges: 0, suspensionBridges: 0 }; },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'bridges-3d-root';
    engine.scene.add(root);

    const matConcrete = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85, metalness: 0.08 });
    const matDeck = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, metalness: 0.05 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.65 });
    const matTowerAccent = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, metalness: 0.25 });
    const matTimber = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.92, metalness: 0.02 });
    const matCable = new THREE.LineBasicMaterial({ color: 0x1e293b });

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    const stats = {
      highwayBridges: 0,
      suspensionBridges: 0,
    };

    function buildHighwayBridge(x, z, yaw, width) {
      const g = new THREE.Group();
      const baseY = getGroundY(x, z);
      const span = 62;
      const deckY = 10.5;
      g.position.set(x, baseY, z);
      g.rotation.y = yaw;

      // Main reinforced concrete road deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(width, 1.8, span), matDeck);
      deck.position.y = deckY;
      g.add(deck);

      // Side concrete parapets / guardrails
      const railGeo = new THREE.BoxGeometry(0.9, 1.6, span);
      const leftRail = new THREE.Mesh(railGeo, matConcrete);
      leftRail.position.set(-width * 0.5 + 0.45, deckY + 1.4, 0);
      g.add(leftRail);

      const rightRail = new THREE.Mesh(railGeo, matConcrete);
      rightRail.position.set(width * 0.5 - 0.45, deckY + 1.4, 0);
      g.add(rightRail);

      // Support piers extending deep into riverbed
      const pierGeo = new THREE.CylinderGeometry(1.6, 2.0, 20, 8);
      for (let zOff = -18; zOff <= 18; zOff += 18) {
        const pL = new THREE.Mesh(pierGeo, matConcrete);
        pL.position.set(-width * 0.3, deckY - 10.2, zOff);
        g.add(pL);

        const pR = new THREE.Mesh(pierGeo, matConcrete);
        pR.position.set(width * 0.3, deckY - 10.2, zOff);
        g.add(pR);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.9, 1.5, 2.8), matConcrete);
        cap.position.set(0, deckY - 1.4, zOff);
        g.add(cap);
      }

      // Sloped approach ramps at both ends
      const rampGeo = new THREE.BoxGeometry(width, 1.4, 18);
      const rNorth = new THREE.Mesh(rampGeo, matDeck);
      rNorth.position.set(0, deckY - 3.6, -span * 0.5 - 7.5);
      rNorth.rotation.x = 0.38;
      g.add(rNorth);

      const rSouth = new THREE.Mesh(rampGeo, matDeck);
      rSouth.position.set(0, deckY - 3.6, span * 0.5 + 7.5);
      rSouth.rotation.x = -0.38;
      g.add(rSouth);

      return g;
    }

    function buildSuspensionBridge(x, z, yaw, width) {
      const g = new THREE.Group();
      const baseY = getGroundY(x, z);
      const span = 68;
      const deckY = 12.5;
      const towerH = 26;
      const halfW = Math.max(2.6, width * 0.42);
      g.position.set(x, baseY, z);
      g.rotation.y = yaw;

      // Narrow timber/steel walkway deck
      const deck = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, 0.85, span), matTimber);
      deck.position.y = deckY;
      g.add(deck);

      // Twin A-frame steel towers (North & South river banks)
      const legGeo = new THREE.BoxGeometry(1.1, towerH, 1.1);
      const beamGeo = new THREE.BoxGeometry(halfW * 2 + 2.2, 1.1, 1.1);

      const zTowers = [-span * 0.46, span * 0.46];
      for (let i = 0; i < zTowers.length; i++) {
        const tz = zTowers[i];
        const leftLeg = new THREE.Mesh(legGeo, matSteel);
        leftLeg.position.set(-halfW - 0.6, deckY + towerH * 0.25, tz);
        g.add(leftLeg);

        const rightLeg = new THREE.Mesh(legGeo, matSteel);
        rightLeg.position.set(halfW + 0.6, deckY + towerH * 0.25, tz);
        g.add(rightLeg);

        const topBeam = new THREE.Mesh(beamGeo, matTowerAccent);
        topBeam.position.set(0, deckY + towerH * 0.7, tz);
        g.add(topBeam);

        const midBeam = new THREE.Mesh(beamGeo, matSteel);
        midBeam.position.set(0, deckY + towerH * 0.45, tz);
        g.add(midBeam);
      }

      // Parabolic main suspension cables + vertical suspenders
      const pts = [];
      const segs = 12;
      const zA = zTowers[0];
      const zB = zTowers[1];
      const topY = deckY + towerH * 0.7;

      for (let side = -1; side <= 1; side += 2) {
        const sx = side * (halfW + 0.6);
        for (let k = 0; k < segs; k++) {
          const u0 = k / segs;
          const u1 = (k + 1) / segs;
          const z0 = zA + (zB - zA) * u0;
          const z1 = zA + (zB - zA) * u1;
          const sag0 = Math.sin(u0 * Math.PI) * 14.5;
          const sag1 = Math.sin(u1 * Math.PI) * 14.5;
          const y0 = topY - sag0;
          const y1 = topY - sag1;

          // Main cable segment
          pts.push(sx, y0, z0, sx, y1, z1);

          // Vertical suspender every segment
          if (k > 0) {
            pts.push(sx, y0, z0, sx, deckY + 0.3, z0);
          }
        }
      }

      const cableGeo = new THREE.BufferGeometry();
      cableGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.add(new THREE.LineSegments(cableGeo, matCable));

      return g;
    }

    function rebuild() {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      stats.highwayBridges = 0;
      stats.suspensionBridges = 0;

      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const roads = WORLD.api.getRoads ? WORLD.api.getRoads() : [];
      const rivers = WORLD.api.getRivers ? WORLD.api.getRivers() : [];
      const cityMap = new Map();
      for (let i = 0; i < cities.length; i++) {
        cityMap.set(cities[i].id, cities[i]);
      }

      const placed = [];

      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const a = cityMap.get(r.from);
        const b = cityMap.get(r.to);
        if (!a || !b) continue;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);

        for (let j = 0; j < rivers.length; j++) {
          const pts = rivers[j].points;
          if (!pts || pts.length < 2) continue;
          for (let k = 0; k < pts.length - 1; k++) {
            const hit = segmentsIntersect(
              a.x, a.z, b.x, b.z,
              pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]
            );
            if (!hit) continue;

            // Avoid stacking duplicate bridges very close together
            let tooClose = false;
            for (let p = 0; p < placed.length; p++) {
              const dx = hit.x - placed[p].x;
              const dz = hit.z - placed[p].z;
              if (dx * dx + dz * dz < 48 * 48) {
                tooClose = true;
                break;
              }
            }
            if (tooClose) continue;
            placed.push({ x: hit.x, z: hit.z });

            if (r.kind === 'highway' || r.kind === 'avenue') {
              const w = r.kind === 'highway' ? 16 : 12;
              root.add(buildHighwayBridge(hit.x, hit.z, yaw, w));
              stats.highwayBridges += 1;
            } else {
              root.add(buildSuspensionBridge(hit.x, hit.z, yaw, 7.5));
              stats.suspensionBridges += 1;
            }
          }
        }
      }

      WORLD.api.setModuleHealth(
        'world/bridges3d',
        'ok',
        stats.highwayBridges + ' highway bridges · ' + stats.suspensionBridges + ' Jholunge Pul'
      );
      WORLD.hooks.emit('bridges:ready', stats);
    }

    rebuild();

    const sys = {
      rebuild: rebuild,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };
    WORLD.api.registerSystem('world/bridges3d', sys);
    return sys;
  }

  WORLD.bridges3dFactory = createBridges3D;
  /* __CBP_INSERT__ */
})(window);
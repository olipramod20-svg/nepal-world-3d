/**
 * Nepal World 3D — 3D Roads, Rivers & Electricity Transmission Lines (js/world/roads3d.js)
 * Phase 2 / 200+
 *
 * Builds terrain-hugging 3D ribbons for:
 *   - All 60+ old heritage lanes, avenues, highways, mountain corridors, trails & safari tracks
 *   - All 5 major Nepal rivers (Saptakoshi, Bagmati, Narayani, Karnali, Mahakali)
 *   - Starter high-voltage electricity pylon towers along major highway corridors
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/roads3d.js');
  }

  function createRoads3D(engine) {
    if (!engine || !engine.ready) {
      return { rebuild: function () {} };
    }

    const THREE = engine.THREE;

    const roadMaterials = {
      highway: new THREE.MeshStandardMaterial({ color: 0x3b4250, roughness: 0.92 }),
      avenue: new THREE.MeshStandardMaterial({ color: 0x454e5e, roughness: 0.9 }),
      'old-road': new THREE.MeshStandardMaterial({ color: 0x9c7b63, roughness: 0.96 }),
      mountain: new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.95 }),
      trail: new THREE.MeshStandardMaterial({ color: 0x8f795e, roughness: 0.98 }),
      safari: new THREE.MeshStandardMaterial({ color: 0x8a6d46, roughness: 0.98 }),
    };

    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x2694d4,
      roughness: 0.16,
      metalness: 0.34,
      transparent: true,
      opacity: 0.88,
    });

    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.55,
      metalness: 0.65,
    });

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    function buildRibbon(points, width, yOffset, material) {
      if (!points || points.length < 2) return null;
      const positions = [];
      const indices = [];

      for (let i = 0; i < points.length; i++) {
        const cur = points[i];
        const prev = points[Math.max(0, i - 1)];
        const next = points[Math.min(points.length - 1, i + 1)];

        const tx = next[0] - prev[0];
        const tz = next[1] - prev[1];
        const len = Math.sqrt(tx * tx + tz * tz) || 1;
        const nx = (-tz / len) * (width * 0.5);
        const nz = (tx / len) * (width * 0.5);

        const lx = cur[0] + nx;
        const lz = cur[1] + nz;
        const rx = cur[0] - nx;
        const rz = cur[1] - nz;

        const ly = getGroundY(lx, lz) + yOffset;
        const ry = getGroundY(rx, rz) + yOffset;

        positions.push(lx, ly, lz, rx, ry, rz);

        if (i < points.length - 1) {
          const base = i * 2;
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return new THREE.Mesh(geo, material);
    }

    function sampleLine(x1, z1, x2, z2, stepMeters) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const count = Math.max(2, Math.min(44, Math.ceil(dist / stepMeters)));
      const pts = [];
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        pts.push([x1 + dx * t, z1 + dz * t]);
      }
      return pts;
    }

    function clearGroup(group) {
      while (group.children.length > 0) {
        const obj = group.children[0];
        group.remove(obj);
        if (obj.geometry) obj.geometry.dispose();
      }
    }

    function buildAllRoads() {
      const roads = WORLD.api.getRoads();
      const cityMap = new Map();
      const cities = WORLD.api.getCities();
      for (let i = 0; i < cities.length; i++) {
        cityMap.set(cities[i].id, cities[i]);
      }

      const pylonPositions = [];

      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const a = cityMap.get(r.from);
        const b = cityMap.get(r.to);
        if (!a || !b) continue;

        const width =
          r.kind === 'highway'
            ? 14
            : r.kind === 'avenue'
            ? 11
            : r.kind === 'mountain'
            ? 8.5
            : r.kind === 'old-road'
            ? 6.5
            : 5.5;

        const pts = sampleLine(a.x, a.z, b.x, b.z, 72);
        const mesh = buildRibbon(pts, width, 1.4, roadMaterials[r.kind] || roadMaterials.mountain);
        if (mesh) engine.groups.roads.add(mesh);

        // Place starter electricity pylons along major highways
        if (r.kind === 'highway') {
          for (let k = 1; k < pts.length - 1; k += 4) {
            pylonPositions.push([pts[k][0] + 18, pts[k][1] + 14]);
          }
        }
      }

      if (pylonPositions.length > 0) {
        const pylonGeo = new THREE.CylinderGeometry(0.45, 1.25, 22, 4);
        const inst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonPositions.length);
        const dummy = new THREE.Object3D();
        for (let i = 0; i < pylonPositions.length; i++) {
          const px = pylonPositions[i][0];
          const pz = pylonPositions[i][1];
          const py = getGroundY(px, pz);
          dummy.position.set(px, py + 11, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.name = 'instanced:powerPylons';
        engine.groups.props.add(inst);
      }
    }

    function buildAllRivers() {
      const rivers = WORLD.api.getRivers();
      for (let i = 0; i < rivers.length; i++) {
        const src = rivers[i].points;
        const expanded = [];
        for (let k = 0; k < src.length - 1; k++) {
          const seg = sampleLine(src[k][0], src[k][1], src[k + 1][0], src[k + 1][1], 95);
          for (let m = 0; m < seg.length - 1; m++) {
            expanded.push(seg[m]);
          }
        }
        expanded.push(src[src.length - 1]);
        const mesh = buildRibbon(expanded, 34, 0.9, riverMat);
        if (mesh) engine.groups.water.add(mesh);
      }
    }

    function rebuild() {
      clearGroup(engine.groups.roads);
      clearGroup(engine.groups.water);
      clearGroup(engine.groups.props);
      buildAllRoads();
      buildAllRivers();

      WORLD.api.setModuleHealth(
        'world/roads3d',
        'ok',
        WORLD.api.getRoads().length + ' 3D roads · ' + WORLD.api.getRivers().length + ' rivers · pylons'
      );
    }

    rebuild();
    const sys = { rebuild: rebuild };
    WORLD.api.registerSystem('world/roads3d', sys);
    return sys;
  }

  WORLD.roads3dFactory = createRoads3D;
  /* __CBP_INSERT__ */
})(window);
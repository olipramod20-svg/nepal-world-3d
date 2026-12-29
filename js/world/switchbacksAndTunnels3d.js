/**
 * Nepal World 3D — Mountain Switchbacks, Retaining Walls, Tunnels & Highway Furniture
 * (js/world/switchbacksAndTunnels3d.js)
 * Phase 4 Part B / 200+
 *
 * Analyzes every real road segment across all 60 links in WORLD.api.getRoads(),
 * samples its true elevation profile & grade (Δelev / run), and builds
 * elevation-aware Nepali mountain highway engineering:
 *
 *   1. Arched Mountain Road Tunnels (Surung Marg) on the steepest ridge crossings:
 *      - Twin sloped concrete portals with overhead name/warning lintel
 *      - Recessed vaulted tunnel tube with dark inner liner
 *      - Overhead warm LED ceiling strips synced to day/night cycle
 *      - Pulsing amber approach caution beacons (zero-GC animation)
 *   2. Downhill Gabion-Mesh Stone Retaining Walls on steep cut-and-fill slopes
 *   3. Yellow-and-Black Chevron Crash Guardrails + Reflective Delineator Posts
 *      (bright reflective tips at dusk & night)
 *   4. Nepali Yellow-Top / White-Base Kilometer Milestone Pillars along highways
 *   5. Box Drainage Culverts with wing walls across valley low-points
 *   6. Gravel Emergency Passing Bays / Turnouts on narrow mountain corridors
 *   7. Red-bordered Triangular Landslide & Steep-Grade Warning Signboards
 *   8. Roadside Convex Blind-Curve Safety Mirrors
 *
 * Architecture:
 *   - 100% deterministic placement from road topology & terrain elevation.
 *   - InstancedMesh batching keeps draw calls ultra-low for Lenovo i5 iGPU & Android.
 *   - Automatic day/night emissive lighting response via WORLD.hooks.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD;
  if (!WORLD) {
    throw new Error('WORLD.api must load before js/world/switchbacksAndTunnels3d.js');
  }

  /* =========================================================================
   * Helpers & Deterministic PRNG
   * ========================================================================= */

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

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function getRoadHalfWidth(kind) {
    if (kind === 'highway') return 9.5;
    if (kind === 'avenue') return 7.5;
    if (kind === 'old-road') return 5.5;
    if (kind === 'mountain') return 5.8;
    return 4.2;
  }

  function isVehicularRoad(kind) {
    return kind === 'highway' || kind === 'avenue' || kind === 'mountain' || kind === 'old-road';
  }

  function getQualityProfile(q) {
    if (q === 'low') {
      return {
        milestoneSpacing: 380,
        delineatorSpacing: 110,
        guardrailSpacing: 82,
        gabionSpacing: 120,
        maxTunnels: 5,
        mirrorsEnabled: false,
        culvertsEnabled: true,
        turnoutsEnabled: false,
      };
    }
    if (q === 'high') {
      return {
        milestoneSpacing: 190,
        delineatorSpacing: 52,
        guardrailSpacing: 36,
        gabionSpacing: 58,
        maxTunnels: 14,
        mirrorsEnabled: true,
        culvertsEnabled: true,
        turnoutsEnabled: true,
      };
    }
    return {
      milestoneSpacing: 260,
      delineatorSpacing: 72,
      guardrailSpacing: 48,
      gabionSpacing: 78,
      maxTunnels: 9,
      mirrorsEnabled: true,
      culvertsEnabled: true,
      turnoutsEnabled: true,
    };
  }

  /* =========================================================================
   * Elevation Profile Sampler
   * ========================================================================= */

  function analyzeRoadProfile(ax, az, bx, bz, sampleCount) {
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.sqrt(dx * dx + dz * dz);
    const samples = [];
    let maxElev = -Infinity;
    let minElev = Infinity;
    let maxGrade = 0;
    let peakIndex = 0;
    let lowIndex = 0;

    for (let i = 0; i <= sampleCount; i++) {
      const u = i / sampleCount;
      const x = ax + dx * u;
      const z = az + dz * u;
      const elev = WORLD.api.getElevationAt(x, z);
      samples.push({ u: u, x: x, z: z, elev: elev });

      if (elev > maxElev) {
        maxElev = elev;
        peakIndex = i;
      }
      if (elev < minElev) {
        minElev = elev;
        lowIndex = i;
      }
      if (i > 0) {
        const prev = samples[i - 1];
        const segRun = Math.max(1, length / sampleCount);
        const grade = Math.abs(elev - prev.elev) / segRun;
        if (grade > maxGrade) maxGrade = grade;
      }
    }

    // Check if an interior ridge peak exists (ideal for a mountain tunnel)
    const peak = samples[peakIndex];
    const startElev = samples[0].elev;
    const endElev = samples[samples.length - 1].elev;
    const ridgeProminence = peak.elev - Math.max(startElev, endElev);

    return {
      length: length,
      yaw: Math.atan2(dx, dz),
      nx: length > 0.001 ? -dz / length : 1,
      nz: length > 0.001 ? dx / length : 0,
      samples: samples,
      minElev: minElev,
      maxElev: maxElev,
      maxGrade: maxGrade,
      peak: peak,
      peakIndex: peakIndex,
      low: samples[lowIndex],
      lowIndex: lowIndex,
      ridgeProminence: ridgeProminence,
    };
  }

  /* =========================================================================
   * Main Module Factory
   * ========================================================================= */

  function createSwitchbacksAndTunnels3D(engine) {
    if (!engine || !engine.ready) {
      return {
        rebuild: function () {},
        update: function () {},
        setQuality: function () {},
        setVisible: function () {},
        getStats: function () {
          return {
            tunnels: 0,
            tunnelLights: 0,
            gabionWalls: 0,
            guardrails: 0,
            delineators: 0,
            milestones: 0,
            culverts: 0,
            warningSigns: 0,
            passingBays: 0,
            curveMirrors: 0,
          };
        },
      };
    }

    const THREE = engine.THREE;
    const root = new THREE.Group();
    root.name = 'switchbacks-tunnels-3d-root';
    engine.scene.add(root);

    let qualityKey = (WORLD.state && WORLD.state.settings && WORLD.state.settings.quality) || 'medium';
    let profile = getQualityProfile(qualityKey);
    let visibleFlag = true;

    function getGroundY(x, z) {
      return engine.getScaleY(WORLD.api.getElevationAt(x, z));
    }

    /* -----------------------------------------------------------------------
     * Shared Materials (Emissive references updated by day/night cycle)
     * --------------------------------------------------------------------- */

    const matConcrete = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.86,
      metalness: 0.06,
    });

    const matTunnelDark = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.94,
      metalness: 0.05,
    });

    const matGabion = new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.96,
      metalness: 0.14,
    });

    const matGabionFrame = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.72,
      metalness: 0.45,
    });

    const matGuardYellow = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.55,
      metalness: 0.18,
    });

    const matGuardBlack = new THREE.MeshStandardMaterial({
      color: 0x1f2937,
      roughness: 0.78,
      metalness: 0.12,
    });

    const matPostWhite = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.7,
      metalness: 0.08,
    });

    const matReflector = new THREE.MeshBasicMaterial({
      color: 0xfde047,
    });

    const matTunnelLed = new THREE.MeshBasicMaterial({
      color: 0xffedd5,
    });

    const matBeacon = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
    });

    const matMileWhite = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.82,
      metalness: 0.04,
    });

    const matMileYellow = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.62,
      metalness: 0.08,
    });

    const matGravel = new THREE.MeshStandardMaterial({
      color: 0x78716c,
      roughness: 0.96,
      metalness: 0.02,
    });

    const matSignRed = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.58,
      metalness: 0.12,
    });

    const matSignWhite = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.68,
      metalness: 0.05,
    });

    const matSteel = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.35,
      metalness: 0.72,
    });

    const matMirrorGlass = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.92,
    });

    /* -----------------------------------------------------------------------
     * Shared Reusable Geometries
     * --------------------------------------------------------------------- */

    const geoGabionBlock = new THREE.BoxGeometry(2.6, 5.2, 16.0);
    const geoGabionBand = new THREE.BoxGeometry(2.8, 0.35, 16.2);
    const geoRailBeam = new THREE.BoxGeometry(0.45, 0.95, 10.5);
    const geoRailPost = new THREE.BoxGeometry(0.32, 1.85, 0.32);
    const geoDelinPost = new THREE.CylinderGeometry(0.18, 0.22, 1.9, 6);
    const geoDelinTip = new THREE.BoxGeometry(0.28, 0.38, 0.28);
    const geoMileBase = new THREE.BoxGeometry(1.1, 1.6, 0.55);
    const geoMileTop = new THREE.CylinderGeometry(0.55, 0.55, 0.55, 8);
    const geoCulvertPipe = new THREE.CylinderGeometry(1.8, 1.8, 18.0, 10);
    const geoCulvertWall = new THREE.BoxGeometry(1.1, 4.2, 6.2);
    const geoTurnoutPad = new THREE.BoxGeometry(8.5, 0.55, 22.0);
    const geoSignPole = new THREE.CylinderGeometry(0.12, 0.14, 4.2, 6);
    const geoSignTri = new THREE.ConeGeometry(1.35, 0.22, 3);
    const geoSignInner = new THREE.ConeGeometry(0.95, 0.26, 3);
    const geoMirrorRim = new THREE.CylinderGeometry(1.05, 1.05, 0.22, 12);
    const geoMirrorFace = new THREE.CylinderGeometry(0.88, 0.88, 0.26, 12);
    const geoBeaconBulb = new THREE.SphereGeometry(0.55, 8, 6);

    const dummy = new THREE.Object3D();
    const beaconRefs = [];

    const stats = {
      tunnels: 0,
      tunnelLights: 0,
      gabionWalls: 0,
      guardrails: 0,
      delineators: 0,
      milestones: 0,
      culverts: 0,
      warningSigns: 0,
      passingBays: 0,
      curveMirrors: 0,
    };

    function createBuckets() {
      return {
        gabions: [],
        guardrails: [],
        delineators: [],
        milestones: [],
        culverts: [],
        turnouts: [],
        warningSigns: [],
        mirrors: [],
      };
    }

    function clearRoot() {
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }
      beaconRefs.length = 0;
      stats.tunnels = 0;
      stats.tunnelLights = 0;
      stats.gabionWalls = 0;
      stats.guardrails = 0;
      stats.delineators = 0;
      stats.milestones = 0;
      stats.culverts = 0;
      stats.warningSigns = 0;
      stats.passingBays = 0;
      stats.curveMirrors = 0;
    }

    /* -----------------------------------------------------------------------
     * 1. Arched Mountain Road Tunnel (Surung Marg)
     * --------------------------------------------------------------------- */

    function buildMountainTunnel(x, z, yaw, halfW) {
      const g = new THREE.Group();
      const baseY = getGroundY(x, z);
      const length = 74;
      const archR = halfW + 2.8;
      const wallH = 6.8;

      g.position.set(x, baseY, z);
      g.rotation.y = yaw;

      // Exterior rock/concrete vault shell
      const shell = new THREE.Mesh(
        new THREE.BoxGeometry(archR * 2.25, wallH + archR * 0.72, length),
        matGabion
      );
      shell.position.y = (wallH + archR * 0.72) * 0.45;
      g.add(shell);

      // Inner dark recessed roadway deck through tunnel
      const roadDeck = new THREE.Mesh(
        new THREE.BoxGeometry(archR * 1.85, 0.7, length + 8),
        matTunnelDark
      );
      roadDeck.position.y = 0.35;
      g.add(roadDeck);

      // Twin concrete portals (North & South entrances)
      const portalZ = [-length * 0.5, length * 0.5];
      for (let i = 0; i < portalZ.length; i++) {
        const pz = portalZ[i];
        const signDir = pz < 0 ? -1 : 1;

        // Heavy portal face frame
        const lintel = new THREE.Mesh(
          new THREE.BoxGeometry(archR * 2.45, 3.8, 2.8),
          matConcrete
        );
        lintel.position.set(0, wallH + archR * 0.55, pz);
        g.add(lintel);

        const cheekL = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, wallH + 2.0, 3.2),
          matConcrete
        );
        cheekL.position.set(-archR - 0.6, (wallH + 2.0) * 0.5, pz);
        g.add(cheekL);

        const cheekR = new THREE.Mesh(
          new THREE.BoxGeometry(2.8, wallH + 2.0, 3.2),
          matConcrete
        );
        cheekR.position.set(archR + 0.6, (wallH + 2.0) * 0.5, pz);
        g.add(cheekR);

        // Dark recessed portal opening
        const opening = new THREE.Mesh(
          new THREE.CylinderGeometry(archR * 0.92, archR * 0.92, 1.4, 16),
          matTunnelDark
        );
        opening.rotation.x = Math.PI * 0.5;
        opening.position.set(0, wallH * 0.72, pz + signDir * 0.95);
        g.add(opening);

        // Hazard yellow-black stripe bar across portal lintel
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(archR * 2.15, 0.9, 0.35),
          matGuardYellow
        );
        stripe.position.set(0, wallH + 1.9, pz + signDir * 1.45);
        g.add(stripe);

        // Twin pulsing amber caution beacons mounted on portal top corners
        const bL = new THREE.Mesh(geoBeaconBulb, matBeacon);
        bL.position.set(-archR * 0.88, wallH + archR * 0.78, pz + signDir * 1.55);
        g.add(bL);
        beaconRefs.push(bL);

        const bR = new THREE.Mesh(geoBeaconBulb, matBeacon);
        bR.position.set(archR * 0.88, wallH + archR * 0.78, pz + signDir * 1.55);
        g.add(bR);
        beaconRefs.push(bR);
      }

      // Warm overhead LED light strips leading into both portals
      const lightGeo = new THREE.BoxGeometry(halfW * 1.1, 0.32, 2.2);
      for (let zOff = -length * 0.48; zOff <= length * 0.48; zOff += 14) {
        const led = new THREE.Mesh(lightGeo, matTunnelLed);
        led.position.set(0, wallH + 1.1, zOff);
        g.add(led);
        stats.tunnelLights += 1;
      }

      stats.tunnels += 1;
      return g;
    }

    /* -----------------------------------------------------------------------
     * 2. Analyze Road Segment & Collect Switchback / Highway Props
     * --------------------------------------------------------------------- */

    function processRoad(road, a, b, buckets, tunnelCandidates) {
      if (!isVehicularRoad(road.kind)) return;
      const sampleCount = 14;
      const prof = analyzeRoadProfile(a.x, a.z, b.x, b.z, sampleCount);
      if (prof.length < 180) return;

      const rng = createRng(hashString(road.from + ':' + road.to + ':' + road.kind));
      const halfW = getRoadHalfWidth(road.kind);
      const isMountain = prof.maxElev >= 1350 || prof.maxGrade >= 0.32 || road.kind === 'mountain';

      // Candidate for a mountain road tunnel if it climbs over a prominent ridge
      if (isMountain && prof.length > 420 && prof.peakIndex >= 2 && prof.peakIndex <= sampleCount - 2) {
        tunnelCandidates.push({
          score: prof.ridgeProminence + prof.maxGrade * 420 + (prof.maxElev > 2000 ? 120 : 0),
          x: prof.peak.x,
          z: prof.peak.z,
          yaw: prof.yaw,
          halfW: halfW,
        });
      }

      // A) Kilometer milestone pillars (Nepali yellow-top / white-base markers)
      const mileCount = Math.max(1, Math.floor(prof.length / profile.milestoneSpacing));
      for (let i = 1; i < mileCount; i++) {
        const u = i / mileCount;
        const side = i % 2 === 0 ? 1 : -1;
        const mx = a.x + (b.x - a.x) * u + prof.nx * (halfW + 3.0) * side;
        const mz = a.z + (b.z - a.z) * u + prof.nz * (halfW + 3.0) * side;
        buckets.milestones.push({ x: mx, y: getGroundY(mx, mz), z: mz, ry: prof.yaw });
        stats.milestones += 1;
      }

      // B) Reflective delineator posts along highways & mountain corridors
      const delinCount = Math.max(2, Math.floor(prof.length / profile.delineatorSpacing));
      for (let i = 1; i < delinCount; i++) {
        const u = i / delinCount;
        const cx = a.x + (b.x - a.x) * u;
        const cz = a.z + (b.z - a.z) * u;
        for (let side = -1; side <= 1; side += 2) {
          if (side === 1 && !isMountain && road.kind !== 'highway') continue;
          const px = cx + prof.nx * (halfW + 1.45) * side;
          const pz = cz + prof.nz * (halfW + 1.45) * side;
          buckets.delineators.push({ x: px, y: getGroundY(px, pz), z: pz, ry: prof.yaw });
          stats.delineators += 1;
        }
      }

      // C) Steep-slope engineering: Guardrails, Gabion walls, Warning signs, Mirrors & Turnouts
      if (isMountain) {
        const stepCount = Math.max(2, Math.floor(prof.length / profile.guardrailSpacing));
        for (let i = 1; i < stepCount; i++) {
          const u = i / stepCount;
          const cx = a.x + (b.x - a.x) * u;
          const cz = a.z + (b.z - a.z) * u;

          // Determine which side drops downhill using elevation check
          const elevL = WORLD.api.getElevationAt(cx + prof.nx * 24, cz + prof.nz * 24);
          const elevR = WORLD.api.getElevationAt(cx - prof.nx * 24, cz - prof.nz * 24);
          const downSide = elevL < elevR ? 1 : -1;
          const upSide = -downSide;

          // Yellow-black crash guardrail on downhill edge
          const gx = cx + prof.nx * (halfW + 1.2) * downSide;
          const gz = cz + prof.nz * (halfW + 1.2) * downSide;
          buckets.guardrails.push({
            x: gx,
            y: getGroundY(gx, gz),
            z: gz,
            ry: prof.yaw,
            yellow: i % 2 === 0,
          });
          stats.guardrails += 1;

          // Heavy gabion-mesh stone retaining wall on steeper segments
          if (i % 2 === 0) {
            const wx = cx + prof.nx * (halfW + 2.8) * downSide;
            const wz = cz + prof.nz * (halfW + 2.8) * downSide;
            buckets.gabions.push({
              x: wx,
              y: getGroundY(wx, wz) - 1.6,
              z: wz,
              ry: prof.yaw,
            });
            stats.gabionWalls += 1;
          }

          // Convex blind-curve safety mirror near outer shoulder
          if (profile.mirrorsEnabled && i === Math.floor(stepCount * 0.5)) {
            const mx = cx + prof.nx * (halfW + 2.4) * upSide;
            const mz = cz + prof.nz * (halfW + 2.4) * upSide;
            buckets.mirrors.push({
              x: mx,
              y: getGroundY(mx, mz),
              z: mz,
              ry: prof.yaw + (upSide > 0 ? Math.PI * 0.5 : -Math.PI * 0.5),
            });
            stats.curveMirrors += 1;
          }
        }

        // Landslide / Steep-Grade triangular warning signs at both approaches
        const signPositions = [0.16, 0.84];
        for (let s = 0; s < signPositions.length; s++) {
          const u = signPositions[s];
          const sx = a.x + (b.x - a.x) * u + prof.nx * (halfW + 2.8) * (s === 0 ? 1 : -1);
          const sz = a.z + (b.z - a.z) * u + prof.nz * (halfW + 2.8) * (s === 0 ? 1 : -1);
          buckets.warningSigns.push({
            x: sx,
            y: getGroundY(sx, sz),
            z: sz,
            ry: prof.yaw + (s === 0 ? 0 : Math.PI),
          });
          stats.warningSigns += 1;
        }

        // Emergency passing bay / gravel turnout near mid-climb
        if (profile.turnoutsEnabled && prof.length > 520 && rng() < 0.75) {
          const u = 0.35 + rng() * 0.3;
          const cx = a.x + (b.x - a.x) * u;
          const cz = a.z + (b.z - a.z) * u;
          const tx = cx + prof.nx * (halfW + 4.4);
          const tz = cz + prof.nz * (halfW + 4.4);
          buckets.turnouts.push({
            x: tx,
            y: getGroundY(tx, tz) + 0.12,
            z: tz,
            ry: prof.yaw,
          });
          stats.passingBays += 1;
        }
      }

      // D) Box drainage culvert at interior terrain low point
      if (profile.culvertsEnabled && prof.lowIndex >= 2 && prof.lowIndex <= sampleCount - 2) {
        buckets.culverts.push({
          x: prof.low.x,
          y: getGroundY(prof.low.x, prof.low.z) - 0.55,
          z: prof.low.z,
          ry: prof.yaw,
          halfW: halfW,
        });
        stats.culverts += 1;
      }
    }

    /* -----------------------------------------------------------------------
     * 3. InstancedMesh Flushes
     * --------------------------------------------------------------------- */

    function flushGabions(list) {
      if (list.length === 0) return;
      const blocks = new THREE.InstancedMesh(geoGabionBlock, matGabion, list.length);
      const bands = new THREE.InstancedMesh(geoGabionBand, matGabionFrame, list.length * 2);
      let bIdx = 0;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        dummy.scale.set(1, 1, 1);
        dummy.rotation.set(0, g.ry, 0);

        dummy.position.set(g.x, g.y, g.z);
        dummy.updateMatrix();
        blocks.setMatrixAt(i, dummy.matrix);

        dummy.position.set(g.x, g.y + 1.4, g.z);
        dummy.updateMatrix();
        bands.setMatrixAt(bIdx++, dummy.matrix);

        dummy.position.set(g.x, g.y - 1.4, g.z);
        dummy.updateMatrix();
        bands.setMatrixAt(bIdx++, dummy.matrix);
      }
      blocks.instanceMatrix.needsUpdate = true;
      bands.instanceMatrix.needsUpdate = true;
      root.add(blocks);
      root.add(bands);
    }

    function flushGuardrails(list) {
      if (list.length === 0) return;
      const yellowItems = [];
      const blackItems = [];
      for (let i = 0; i < list.length; i++) {
        if (list[i].yellow) yellowItems.push(list[i]);
        else blackItems.push(list[i]);
      }

      if (yellowItems.length > 0) {
        const yBeams = new THREE.InstancedMesh(geoRailBeam, matGuardYellow, yellowItems.length);
        for (let i = 0; i < yellowItems.length; i++) {
          const r = yellowItems[i];
          dummy.position.set(r.x, r.y + 1.35, r.z);
          dummy.rotation.set(0, r.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          yBeams.setMatrixAt(i, dummy.matrix);
        }
        yBeams.instanceMatrix.needsUpdate = true;
        root.add(yBeams);
      }

      if (blackItems.length > 0) {
        const bBeams = new THREE.InstancedMesh(geoRailBeam, matGuardBlack, blackItems.length);
        for (let i = 0; i < blackItems.length; i++) {
          const r = blackItems[i];
          dummy.position.set(r.x, r.y + 1.35, r.z);
          dummy.rotation.set(0, r.ry, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          bBeams.setMatrixAt(i, dummy.matrix);
        }
        bBeams.instanceMatrix.needsUpdate = true;
        root.add(bBeams);
      }

      // Vertical guardrail posts
      const posts = new THREE.InstancedMesh(geoRailPost, matSteel, list.length);
      for (let i = 0; i < list.length; i++) {
        const r = list[i];
        dummy.position.set(r.x, r.y + 0.9, r.z);
        dummy.rotation.set(0, r.ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      root.add(posts);
    }

    function flushDelineators(list) {
      if (list.length === 0) return;
      const posts = new THREE.InstancedMesh(geoDelinPost, matPostWhite, list.length);
      const tips = new THREE.InstancedMesh(geoDelinTip, matReflector, list.length);
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        dummy.rotation.set(0, d.ry, 0);
        dummy.scale.set(1, 1, 1);

        dummy.position.set(d.x, d.y + 0.95, d.z);
        dummy.updateMatrix();
        posts.setMatrixAt(i, dummy.matrix);

        dummy.position.set(d.x, d.y + 1.78, d.z);
        dummy.updateMatrix();
        tips.setMatrixAt(i, dummy.matrix);
      }
      posts.instanceMatrix.needsUpdate = true;
      tips.instanceMatrix.needsUpdate = true;
      root.add(posts);
      root.add(tips);
    }

    function flushMilestones(list) {
      if (list.length === 0) return;
      const bases = new THREE.InstancedMesh(geoMileBase, matMileWhite, list.length);
      const tops = new THREE.InstancedMesh(geoMileTop, matMileYellow, list.length);
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        dummy.scale.set(1, 1, 1);

        dummy.position.set(m.x, m.y + 0.8, m.z);
        dummy.rotation.set(0, m.ry, 0);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m.x, m.y + 1.72, m.z);
        dummy.rotation.set(Math.PI * 0.5, m.ry, 0);
        dummy.updateMatrix();
        tops.setMatrixAt(i, dummy.matrix);
      }
      bases.instanceMatrix.needsUpdate = true;
      tops.instanceMatrix.needsUpdate = true;
      root.add(bases);
      root.add(tops);
    }

    function flushCulverts(list) {
      if (list.length === 0) return;
      const pipes = new THREE.InstancedMesh(geoCulvertPipe, matTunnelDark, list.length);
      const walls = new THREE.InstancedMesh(geoCulvertWall, matConcrete, list.length * 2);
      let wIdx = 0;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        dummy.scale.set(1, 1, 1);

        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(0, c.ry, Math.PI * 0.5);
        dummy.updateMatrix();
        pipes.setMatrixAt(i, dummy.matrix);

        const latX = Math.cos(c.ry) * (c.halfW + 1.5);
        const latZ = -Math.sin(c.ry) * (c.halfW + 1.5);

        dummy.rotation.set(0, c.ry, 0);
        dummy.position.set(c.x + latX, c.y + 1.1, c.z + latZ);
        dummy.updateMatrix();
        walls.setMatrixAt(wIdx++, dummy.matrix);

        dummy.position.set(c.x - latX, c.y + 1.1, c.z - latZ);
        dummy.updateMatrix();
        walls.setMatrixAt(wIdx++, dummy.matrix);
      }
      pipes.instanceMatrix.needsUpdate = true;
      walls.instanceMatrix.needsUpdate = true;
      root.add(pipes);
      root.add(walls);
    }

    function flushTurnouts(list) {
      if (list.length === 0) return;
      const pads = new THREE.InstancedMesh(geoTurnoutPad, matGravel, list.length);
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pads.setMatrixAt(i, dummy.matrix);
      }
      pads.instanceMatrix.needsUpdate = true;
      root.add(pads);
    }

    function flushWarningSigns(list) {
      if (list.length === 0) return;
      const poles = new THREE.InstancedMesh(geoSignPole, matSteel, list.length);
      const outer = new THREE.InstancedMesh(geoSignTri, matSignRed, list.length);
      const inner = new THREE.InstancedMesh(geoSignInner, matSignWhite, list.length);
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        dummy.scale.set(1, 1, 1);

        dummy.position.set(s.x, s.y + 2.1, s.z);
        dummy.rotation.set(0, s.ry, 0);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, s.y + 4.35, s.z);
        dummy.rotation.set(Math.PI * 0.5, s.ry, 0);
        dummy.updateMatrix();
        outer.setMatrixAt(i, dummy.matrix);

        dummy.position.set(s.x, s.y + 4.35, s.z);
        dummy.updateMatrix();
        inner.setMatrixAt(i, dummy.matrix);
      }
      poles.instanceMatrix.needsUpdate = true;
      outer.instanceMatrix.needsUpdate = true;
      inner.instanceMatrix.needsUpdate = true;
      root.add(poles);
      root.add(outer);
      root.add(inner);
    }

    function flushMirrors(list) {
      if (list.length === 0) return;
      const poles = new THREE.InstancedMesh(geoSignPole, matSteel, list.length);
      const rims = new THREE.InstancedMesh(geoMirrorRim, matSignRed, list.length);
      const faces = new THREE.InstancedMesh(geoMirrorFace, matMirrorGlass, list.length);
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        dummy.scale.set(1, 1, 1);

        dummy.position.set(m.x, m.y + 2.1, m.z);
        dummy.rotation.set(0, m.ry, 0);
        dummy.updateMatrix();
        poles.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m.x, m.y + 4.25, m.z);
        dummy.rotation.set(Math.PI * 0.5, m.ry, 0);
        dummy.updateMatrix();
        rims.setMatrixAt(i, dummy.matrix);

        dummy.position.set(m.x, m.y + 4.25, m.z);
        dummy.updateMatrix();
        faces.setMatrixAt(i, dummy.matrix);
      }
      poles.instanceMatrix.needsUpdate = true;
      rims.instanceMatrix.needsUpdate = true;
      faces.instanceMatrix.needsUpdate = true;
      root.add(poles);
      root.add(rims);
      root.add(faces);
    }

    /* -----------------------------------------------------------------------
     * 4. Main Rebuild & Per-Frame Beacon Pulse
     * --------------------------------------------------------------------- */

    function rebuild() {
      clearRoot();

      const cities = WORLD.api.getCities ? WORLD.api.getCities() : [];
      const roads = WORLD.api.getRoads ? WORLD.api.getRoads() : [];
      const cityMap = new Map();
      for (let i = 0; i < cities.length; i++) {
        cityMap.set(cities[i].id, cities[i]);
      }

      const buckets = createBuckets();
      const tunnelCandidates = [];

      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const a = cityMap.get(r.from);
        const b = cityMap.get(r.to);
        if (!a || !b) continue;
        processRoad(r, a, b, buckets, tunnelCandidates);
      }

      // Build top-scoring ridge tunnels without overlapping
      tunnelCandidates.sort(function (u, v) { return v.score - u.score; });
      const placedTunnels = [];
      for (let i = 0; i < tunnelCandidates.length && placedTunnels.length < profile.maxTunnels; i++) {
        const cand = tunnelCandidates[i];
        let tooClose = false;
        for (let p = 0; p < placedTunnels.length; p++) {
          const dx = cand.x - placedTunnels[p].x;
          const dz = cand.z - placedTunnels[p].z;
          if (dx * dx + dz * dz < 420 * 420) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        placedTunnels.push(cand);
        root.add(buildMountainTunnel(cand.x, cand.z, cand.yaw, cand.halfW));
      }

      flushGabions(buckets.gabions);
      flushGuardrails(buckets.guardrails);
      flushDelineators(buckets.delineators);
      flushMilestones(buckets.milestones);
      flushCulverts(buckets.culverts);
      flushTurnouts(buckets.turnouts);
      flushWarningSigns(buckets.warningSigns);
      flushMirrors(buckets.mirrors);

      WORLD.api.setModuleHealth(
        'world/switchbacksAndTunnels3d',
        'ok',
        stats.tunnels + ' tunnels · ' + stats.gabionWalls + ' gabions · ' +
        stats.guardrails + ' rails · ' + stats.milestones + ' milestones'
      );
      WORLD.hooks.emit('switchbacks:ready', Object.assign({}, stats));
    }

    let elapsed = 0;
    function update(dt) {
      if (!visibleFlag || beaconRefs.length === 0) return;
      const safeDt = Math.min(0.05, WORLD.api.safeNumber(dt, 0.016));
      elapsed += safeDt;

      // Subtle amber caution beacon pulse at tunnel portals
      const pulse = 0.55 + Math.sin(elapsed * 4.5) * 0.45;
      matBeacon.color.setRGB(0.96 * pulse + 0.15, 0.55 * pulse + 0.08, 0.08);
    }

    function applyTimeLighting(dayFactor) {
      const df = clamp(WORLD.api.safeNumber(dayFactor, 1), 0, 1);
      // Reflectors and tunnel LEDs stand out crisply at dusk and night
      const nightGlow = clamp(1 - df * 0.75, 0.35, 1.0);
      matTunnelLed.color.setRGB(1.0 * nightGlow, 0.92 * nightGlow, 0.76 * nightGlow);
      matReflector.color.setRGB(1.0, 0.88 * nightGlow + 0.12, 0.25);
    }

    function setQuality(nextQuality) {
      qualityKey = nextQuality;
      profile = getQualityProfile(nextQuality);
      rebuild();
    }

    function setVisible(show) {
      visibleFlag = !!show;
      root.visible = visibleFlag;
      return visibleFlag;
    }

    WORLD.hooks.on('engine3d:qualityChanged', function (payload) {
      if (payload && payload.quality) setQuality(payload.quality);
    });

    WORLD.hooks.on('environment:timeChanged', function (payload) {
      if (payload && typeof payload.dayFactor === 'number') {
        applyTimeLighting(payload.dayFactor);
      }
    });

    rebuild();

    const sys = {
      rebuild: rebuild,
      update: update,
      setQuality: setQuality,
      setVisible: setVisible,
      getStats: function () { return Object.assign({}, stats); },
      root: root,
    };

    WORLD.api.registerSystem('world/switchbacksAndTunnels3d', sys);
    return sys;
  }

  WORLD.switchbacksAndTunnels3dFactory = createSwitchbacksAndTunnels3D;
  /* __CBP_INSERT__ */
})(window);
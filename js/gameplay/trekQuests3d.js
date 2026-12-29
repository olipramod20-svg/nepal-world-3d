/**
 * Nepal World 3D — Trekking Circuits, Waypoint Beacons & Stamp Passport
 * (js/gameplay/trekQuests3d.js)
 * Phase 5 Part C / 200+
 *
 * Implements 7 iconic, multi-stop Nepal trek circuits with live 3D beacons,
 * compass bearing math, hiker XP ranks, bonus stopover stamps, and full
 * save/load serialization for Phase 5D (saveAndSettings3d.js):
 *
 *   1. Kathmandu Heritage Walk (Mid-Hills · Cultural)
 *   2. Pokhara Phewa Loop      (Mid-Hills · Scenic Lake)
 *   3. Chitwan Rhino Safari    (Terai     · Wildlife)
 *   4. Everest Base Camp Trail (Himalaya  · High Altitude)
 *   5. Rara Alpine Circuit     (Himalaya  · Remote Wilderness)
 *   6. Annapurna Sanctuary     (Himalaya  · Classic Amphitheater)
 *   7. Lumbini Peace Pilgrimage (Terai     · Heritage Garden)
 *
 * Smart Performance Architecture:
 *   - Resolves checkpoint coordinates dynamically against WORLD.api cities,
 *     landmarks, jungles, and Phase 4C villages (with clean fallback anchors).
 *   - Renders ONE shared beacon rig for the active checkpoint (light pillar,
 *     pulsing ground ring, floating rotating octahedron marker) plus compact
 *     instanced markers for upcoming stops (~5 draw calls total, 60 FPS safe).
 *   - Emits hooks for HUD Trek Tracker pill, Stamp Passport drawer, soundscape
 *     chimes, and localStorage auto-save.
 */
(function (global) {
  'use strict';

  const WORLD = global.WORLD || (global.WORLD = {});
  const SYSTEM_NAME = 'gameplay/trekQuests3d';

  const DISCOVERY_RADIUS = 20;
  const BEACON_HEIGHT = 48;
  const MAX_UPCOMING_MARKERS = 12;

  const RANK_TIERS = [
    { minXp: 0, title: 'Trail Visitor', badge: 'TV' },
    { minXp: 250, title: 'Valley Explorer', badge: 'VE' },
    { minXp: 650, title: 'Hill Walker', badge: 'HW' },
    { minXp: 1200, title: 'Ridge Navigator', badge: 'RN' },
    { minXp: 1900, title: 'Sherpa Guide', badge: 'SG' },
    { minXp: 2800, title: 'Himalayan Legend', badge: 'HL' },
  ];

  // Canonical trek circuit blueprints resolved against live worldAtlas data
  const TREK_BLUEPRINTS = [
    {
      id: 'ktm_heritage',
      title: 'Kathmandu Heritage Walk',
      region: 'mid-hills',
      difficulty: 'Easy',
      rewardXp: 320,
      colorHex: 0xf59e0b,
      accentCss: '#f59e0b',
      stampName: 'Valley Heritage Stamp',
      summary: 'Circle the ancient Newari stupas, shrines, and squares of Kathmandu Valley.',
      stops: [
        { key: 'ktm', label: 'Kathmandu Square', keywords: ['kathmandu', 'durbar', 'basantapur'], fallback: [1120, 380], xp: 50, tip: 'Start near the historic palace courtyard.' },
        { key: 'swayambhu', label: 'Swayambhunath Stupa', keywords: ['swayambhu', 'monkey temple'], fallback: [1060, 345], xp: 75, tip: 'Climb toward the gilded eyes overlooking the valley.' },
        { key: 'pashupati', label: 'Pashupatinath Temple', keywords: ['pashupati'], fallback: [1205, 395], xp: 75, tip: 'Follow the sacred river bank east of town.' },
        { key: 'boudha', label: 'Boudhanath Stupa', keywords: ['boudha', 'boudhanath'], fallback: [1235, 330], xp: 85, tip: 'Walk clockwise beneath the prayer flags.' },
        { key: 'patan', label: 'Patan Durbar Quarter', keywords: ['patan', 'lalitpur'], fallback: [1135, 445], xp: 85, tip: 'Complete your circuit among carved brick courtyards.' },
      ],
    },
    {
      id: 'pokhara_phewa',
      title: 'Pokhara Phewa Loop',
      region: 'mid-hills',
      difficulty: 'Easy',
      rewardXp: 340,
      colorHex: 0x06b6d4,
      accentCss: '#06b6d4',
      stampName: 'Phewa Reflection Stamp',
      summary: 'Trace shimmering lakeside trails and hill viewpoints facing the Annapurna range.',
      stops: [
        { key: 'pkr_start', label: 'Pokhara Lakeside', keywords: ['pokhara', 'lakeside'], fallback: [720, 120], xp: 60, tip: 'Begin where colorful boats line the quiet shore.' },
        { key: 'phewa', label: 'Phewa Lake Overlook', keywords: ['phewa', 'fewa', 'tal barahi'], fallback: [675, 145], xp: 80, tip: 'Catch the mountain reflection across calm water.' },
        { key: 'peace_pagoda', label: 'World Peace Pagoda', keywords: ['peace pagoda', 'shanti stupa', 'ananda'], fallback: [640, 175], xp: 90, tip: 'Look across the southern ridge above the lake.' },
        { key: 'sarangkot', label: 'Sarangkot View Ridge', keywords: ['sarangkot', 'machhapuchhre'], fallback: [690, 55], xp: 100, tip: 'A golden sunrise spot facing Fishtail Peak.' },
      ],
    },
    {
      id: 'chitwan_safari',
      title: 'Chitwan Rhino Safari',
      region: 'terai',
      difficulty: 'Moderate',
      rewardXp: 380,
      colorHex: 0x22c55e,
      accentCss: '#22c55e',
      stampName: 'Terai Jungle Stamp',
      summary: 'Venture through lush Terai grasslands and riverbanks in search of wild rhinos.',
      stops: [
        { key: 'bharatpur', label: 'Bharatpur Gate', keywords: ['bharatpur', 'narayangadh', 'sauraha'], fallback: [900, 750], xp: 65, tip: 'Enter the warm southern plains gateway.' },
        { key: 'chitwan_core', label: 'Chitwan Core Jungle', keywords: ['chitwan', 'national park'], fallback: [860, 815], xp: 95, tip: 'Listen for deer calls and rustling elephant grass.' },
        { key: 'rapti_watch', label: 'Rapti River Watch', keywords: ['rapti', 'gharial', 'narayani'], fallback: [925, 835], xp: 95, tip: 'Pause near the sandy bend for wildlife spotting.' },
        { key: 'rhino_meadow', label: 'Rhino Grazing Meadow', keywords: ['kasara', 'meghauli', 'madi'], fallback: [815, 850], xp: 110, tip: 'Finish the safari across the southern floodplain.' },
      ],
    },
    {
      id: 'ebc_high_trail',
      title: 'Everest Base Camp Trail',
      region: 'himalaya',
      difficulty: 'Challenging',
      rewardXp: 520,
      colorHex: 0x60a5fa,
      accentCss: '#60a5fa',
      stampName: 'Sagarmatha Summit Stamp',
      summary: 'Ascend through Sherpa villages, mani walls, and high glacial valleys toward Everest.',
      stops: [
        { key: 'lukla', label: 'Lukla Trailhead', keywords: ['lukla', 'phakding'], fallback: [1850, -450], xp: 80, tip: 'Lace up at the iconic mountain gateway.' },
        { key: 'namche', label: 'Namche Bazaar', keywords: ['namche'], fallback: [1920, -560], xp: 110, tip: 'Rest at a steaming Bhatti inside the amphitheater village.' },
        { key: 'tengboche', label: 'Tengboche Monastery', keywords: ['tengboche', 'khumjung'], fallback: [1975, -625], xp: 120, tip: 'Pass prayer flags beneath Ama Dablam views.' },
        { key: 'dingboche', label: 'Dingboche Alpine Stop', keywords: ['dingboche', 'pangboche', 'pheriche'], fallback: [2045, -705], xp: 130, tip: 'Steady pace through thin, crisp Himalayan air.' },
        { key: 'ebc', label: 'Everest Base Camp', keywords: ['everest', 'sagarmatha', 'base camp', 'kalapatthar'], fallback: [2120, -790], xp: 180, tip: 'Stand beside the Khumbu glacier under the roof of the world.' },
      ],
    },
    {
      id: 'rara_alpine',
      title: 'Rara Alpine Circuit',
      region: 'himalaya',
      difficulty: 'Challenging',
      rewardXp: 460,
      colorHex: 0xa855f7,
      accentCss: '#a855f7',
      stampName: 'Rara Mirror Stamp',
      summary: 'Journey west to Nepal’s serene high-altitude lake ringed by pine ridges.',
      stops: [
        { key: 'jumla', label: 'Jumla Trail Gate', keywords: ['jumla', 'talcha', 'gamgadhi'], fallback: [-1220, -340], xp: 85, tip: 'Start from the western mountain valley.' },
        { key: 'rara_shore', label: 'Rara Lake Shore', keywords: ['rara'], fallback: [-1310, -460], xp: 115, tip: 'Marvel at deep sapphire water framed by snow peaks.' },
        { key: 'murma', label: 'Murma Top Ridge', keywords: ['murma', 'mugu', 'chuchemara'], fallback: [-1365, -515], xp: 130, tip: 'Take in the panoramic sweep over Rara National Park.' },
        { key: 'rara_camp', label: 'Pine Forest Camp', keywords: ['rara camp', 'sinja'], fallback: [-1265, -505], xp: 130, tip: 'Complete the quiet loop beneath towering conifers.' },
      ],
    },
    {
      id: 'abc_sanctuary',
      title: 'Annapurna Sanctuary',
      region: 'himalaya',
      difficulty: 'Moderate',
      rewardXp: 440,
      colorHex: 0x38bdf8,
      accentCss: '#38bdf8',
      stampName: 'Annapurna Amphitheater Stamp',
      summary: 'Climb from rhododendron hills into the high glacial bowl ringed by giants.',
      stops: [
        { key: 'nayapul', label: 'Nayapul Trail Gate', keywords: ['nayapul', 'birethanti', 'ghandruk'], fallback: [620, 40], xp: 75, tip: 'Leave the road behind beside the roaring Modi Khola.' },
        { key: 'chhomrong', label: 'Chhomrong Ridge', keywords: ['chhomrong', 'ghorepani', 'poon hill'], fallback: [585, -35], xp: 100, tip: 'Stone steps climb high above terraced hillside fields.' },
        { key: 'deurali', label: 'Deurali Canyon Stop', keywords: ['deurali', 'dobhan', 'bamboo'], fallback: [555, -110], xp: 115, tip: 'Pass waterfalls echoing between steep glacier walls.' },
        { key: 'abc_camp', label: 'Annapurna Base Camp', keywords: ['annapurna', 'machapuchhre base', 'mbc'], fallback: [530, -175], xp: 160, tip: 'Enjoy a full 360° horizon of towering snowy peaks.' },
      ],
    },
    {
      id: 'lumbini_peace',
      title: 'Lumbini Peace Pilgrimage',
      region: 'terai',
      difficulty: 'Easy',
      rewardXp: 300,
      colorHex: 0xf472b6,
      accentCss: '#f472b6',
      stampName: 'Lumbini Lotus Stamp',
      summary: 'Walk serene lotus canals, monastery zones, and the sacred Maya Devi garden.',
      stops: [
        { key: 'lumbini_gate', label: 'Lumbini Main Gate', keywords: ['lumbini', 'bhairahawa', 'siddharthanagar'], fallback: [420, 825], xp: 55, tip: 'Step calmly into the peaceful western Terai plains.' },
        { key: 'maya_devi', label: 'Maya Devi Garden', keywords: ['maya devi', 'ashoka pillar', 'sacred garden'], fallback: [400, 855], xp: 85, tip: 'Pause near the sacred reflecting pond and ancient brick shrine.' },
        { key: 'world_peace', label: 'Peace Flame Canal', keywords: ['peace flame', 'eternal flame', 'canal'], fallback: [445, 880], xp: 75, tip: 'Follow the straight water axis framed by shade trees.' },
        { key: 'monastery_zone', label: 'International Monasteries', keywords: ['monastery', 'golden temple', 'kapilvastu'], fallback: [470, 845], xp: 85, tip: 'Complete your walk surrounded by serene stupas and bells.' },
      ],
    },
  ];

  // Bonus collectible stamps unlocked through exploration & Phase 5B stopovers
  const BONUS_STAMPS = [
    { id: 'bonus_first_tea', title: 'Masala Chiya Friend', xp: 40, desc: 'Visit your first roadside Dhaba or Himalayan Teahouse.' },
    { id: 'bonus_five_stops', title: 'Warm Hearth Regular', xp: 100, desc: 'Rest or sip tea at 5 different stopovers across Nepal.' },
    { id: 'bonus_shrine_bell', title: 'Sacred Bell Ringer', xp: 60, desc: 'Ring a temple bell at a heritage Pati Shrine.' },
    { id: 'bonus_all_treks', title: 'Trans-Nepal Master', xp: 400, desc: 'Complete all 7 iconic Nepal trekking circuits.' },
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function dist2D(ax, az, bx, bz) {
    return Math.hypot(ax - bx, az - bz);
  }

  function safeElevation(x, z) {
    let meters = NaN;
    if (WORLD.api) {
      if (typeof WORLD.api.getElevationAt === 'function') {
        const m = WORLD.api.getElevationAt(x, z);
        if (Number.isFinite(m)) meters = m;
      } else if (typeof WORLD.api.getElevation === 'function') {
        const m = WORLD.api.getElevation(x, z);
        if (Number.isFinite(m)) meters = m;
      }
    }
    if (!Number.isFinite(meters)) return 0;
    const eng = WORLD.api && typeof WORLD.api.getSystem === 'function' ? WORLD.api.getSystem('graphics/engine3d') : null;
    if (eng && typeof eng.getScaleY === 'function') return eng.getScaleY(meters);
    return (meters - 60) * 0.048;
  }

  function safeList(fnName) {
    if (WORLD.api && typeof WORLD.api[fnName] === 'function') {
      const list = WORLD.api[fnName]();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function safeVillages() {
    const mod = WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('world/villages3d') : null;
    if (mod && typeof mod.getVillages === 'function') {
      const list = mod.getVillages();
      if (Array.isArray(list)) return list;
    }
    return [];
  }

  function emitHook(name, payload) {
    if (WORLD.hooks && typeof WORLD.hooks.emit === 'function') {
      try {
        WORLD.hooks.emit(name, payload);
      } catch (err) {
        // Keep gameplay isolated from external listener errors
      }
    }
  }

  function onHook(name, handler) {
    if (WORLD.hooks && typeof WORLD.hooks.on === 'function') {
      WORLD.hooks.on(name, handler);
      return function unsub() {
        if (typeof WORLD.hooks.off === 'function') {
          WORLD.hooks.off(name, handler);
        }
      };
    }
    return function noop() {};
  }

  function getCardinal(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const idx = Math.round((((deg % 360) + 360) % 360) / 45) % 8;
    return dirs[idx];
  }

  // Compass bearing in degrees (0 = North/-Z, 90 = East/+X)
  function computeBearingDeg(fromX, fromZ, toX, toZ) {
    const dx = toX - fromX;
    const dz = toZ - fromZ;
    const rad = Math.atan2(dx, -dz);
    return (((rad * 180) / Math.PI) + 360) % 360;
  }

  function computeRank(xp) {
    let rank = RANK_TIERS[0];
    let next = RANK_TIERS[1] || null;
    for (let i = 0; i < RANK_TIERS.length; i++) {
      if (xp >= RANK_TIERS[i].minXp) {
        rank = RANK_TIERS[i];
        next = RANK_TIERS[i + 1] || null;
      }
    }
    const progress = next
      ? clamp((xp - rank.minXp) / Math.max(1, next.minXp - rank.minXp), 0, 1)
      : 1;
    return {
      title: rank.title,
      badge: rank.badge,
      minXp: rank.minXp,
      nextTitle: next ? next.title : 'Max Rank',
      nextXp: next ? next.minXp : rank.minXp,
      progress: Number(progress.toFixed(3)),
    };
  }

  function entityText(item) {
    return [
      item && item.id,
      item && item.name,
      item && item.label,
      item && item.type,
      item && item.region,
    ].join(' ').toLowerCase();
  }

  function entityCoords(item) {
    const x = Number.isFinite(item && item.x) ? item.x : (item && item.pos && item.pos.x);
    const z = Number.isFinite(item && item.z) ? item.z : (item && item.pos && item.pos.z);
    if (Number.isFinite(x) && Number.isFinite(z)) return [x, z];
    return null;
  }

  function findBestAnchor(keywords, pools, fallback) {
    for (let p = 0; p < pools.length; p++) {
      const list = pools[p];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const coords = entityCoords(item);
        if (!coords) continue;
        const txt = entityText(item);
        for (let k = 0; k < keywords.length; k++) {
          if (txt.indexOf(keywords[k]) >= 0) {
            return { x: coords[0], z: coords[1], sourceName: item.name || item.id || null };
          }
        }
      }
    }
    return { x: fallback[0], z: fallback[1], sourceName: null };
  }

  function playChime(kind) {
    const audioSys = WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('audio/soundscape3d') : null;
    if (audioSys && typeof audioSys.playChime === 'function') {
      try { audioSys.playChime(kind); } catch (e) {}
    }
    emitHook('audio:chime', { type: kind });
  }

  function createTrekQuests3D(options) {
    const opts = options || {};
    const engine = opts.engine || (WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('graphics/engine3d') : null);
    const THREE = opts.THREE || (engine && engine.THREE) || global.THREE;
    const scene = opts.scene || (engine && engine.scene);

    if (!THREE || !scene) {
      throw new Error('trekQuests3d requires THREE and scene');
    }

    const root = new THREE.Group();
    root.name = 'NepalTrekQuests3D';
    scene.add(root);

    let visible = true;
    let clock = 0;
    let treks = [];
    let activeTrekId = TREK_BLUEPRINTS[0].id;
    let trekProgress = {}; // { [trekId]: { stepIndex, completed, discoveredKeys[] } }
    let xp = 0;
    let stamps = [];       // [{ id, title, category, unlockedAt, trekId }]
    let stampIds = new Set();
    let lastCheckTimer = 0;
    let lastTrackedStopKey = null;

    // 3D Beacon Rig objects (created once, updated in-place for zero GC)
    const geometries = [];
    const materials = [];
    let pillarMesh = null;
    let ringMesh = null;
    let diamondMesh = null;
    let upcomingInstMesh = null;
    let guideLine = null;
    const GUIDE_SEGMENTS = 10;

    const tmpVec = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpMat = new THREE.Matrix4();
    const tmpColor = new THREE.Color();

    function trackGeo(g) { geometries.push(g); return g; }
    function trackMat(m) { materials.push(m); return m; }

    function initProgressState() {
      for (let i = 0; i < TREK_BLUEPRINTS.length; i++) {
        const bp = TREK_BLUEPRINTS[i];
        if (!trekProgress[bp.id]) {
          trekProgress[bp.id] = {
            stepIndex: 0,
            completed: false,
            discoveredKeys: [],
          };
        }
      }
    }

    function resolveTreks() {
      const landmarks = safeList('getLandmarks');
      const cities = safeList('getCities');
      const jungles = safeList('getJungles');
      const villages = safeVillages();
      const pools = [landmarks, cities, jungles, villages];

      treks = TREK_BLUEPRINTS.map(function (bp) {
        const resolvedStops = bp.stops.map(function (st, idx) {
          const anchor = findBestAnchor(st.keywords, pools, st.fallback);
          const y = safeElevation(anchor.x, anchor.z);
          return {
            index: idx,
            key: st.key,
            label: st.label,
            sourceName: anchor.sourceName,
            x: anchor.x,
            y: y,
            z: anchor.z,
            xp: st.xp,
            tip: st.tip,
          };
        });
        return {
          id: bp.id,
          title: bp.title,
          region: bp.region,
          difficulty: bp.difficulty,
          rewardXp: bp.rewardXp,
          colorHex: bp.colorHex,
          accentCss: bp.accentCss,
          stampName: bp.stampName,
          summary: bp.summary,
          stops: resolvedStops,
        };
      });
    }

    function buildBeaconRig() {
      // Clear any previous rig children
      while (root.children.length > 0) {
        root.remove(root.children[0]);
      }

      const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.65, 1.85, BEACON_HEIGHT, 10, 1, true));
      const pillarMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
      pillarMesh.name = 'TrekBeaconPillar';
      pillarMesh.visible = false;
      root.add(pillarMesh);

      const ringGeo = trackGeo(new THREE.TorusGeometry(6.2, 0.38, 6, 24));
      const ringMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.78,
      }));
      ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.name = 'TrekGroundRing';
      ringMesh.rotation.x = Math.PI * 0.5;
      ringMesh.visible = false;
      root.add(ringMesh);

      const diamondGeo = trackGeo(new THREE.OctahedronGeometry(2.15, 0));
      const diamondMat = trackMat(new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.25,
        roughness: 0.25,
        metalness: 0.55,
      }));
      diamondMesh = new THREE.Mesh(diamondGeo, diamondMat);
      diamondMesh.name = 'TrekFloatingMarker';
      diamondMesh.visible = false;
      root.add(diamondMesh);

      // Compact instanced markers for remaining checkpoints along the active trek
      const upGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.7, 16, 6, 1, true));
      const upMat = trackMat(new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      upcomingInstMesh = new THREE.InstancedMesh(upGeo, upMat, MAX_UPCOMING_MARKERS);
      upcomingInstMesh.frustumCulled = false;
      root.add(upcomingInstMesh);

      // Subtle floating waypoint guide line connecting focus position to active beacon
      if (typeof THREE.BufferGeometry === 'function' && typeof THREE.Line === 'function') {
        const lineGeo = trackGeo(new THREE.BufferGeometry());
        const positions = new Float32Array((GUIDE_SEGMENTS + 1) * 3);
        lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const lineMat = trackMat(new THREE.LineBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.48,
        }));
        guideLine = new THREE.Line(lineGeo, lineMat);
        guideLine.name = 'TrekGuideLine';
        guideLine.frustumCulled = false;
        guideLine.visible = false;
        root.add(guideLine);
      }
    }

    function getFocusPosition() {
      if (WORLD.state && WORLD.state.player && Number.isFinite(WORLD.state.player.x)) {
        return { x: WORLD.state.player.x, z: WORLD.state.player.z };
      }
      if (WORLD.state && WORLD.state.camera && Number.isFinite(WORLD.state.camera.x)) {
        return { x: WORLD.state.camera.x, z: WORLD.state.camera.z };
      }
      return { x: 1120, z: 380 };
    }

    function findTrekById(id) {
      for (let i = 0; i < treks.length; i++) {
        if (treks[i].id === id) return treks[i];
      }
      return null;
    }

    function unlockStamp(id, title, category, bonusXp, trekId) {
      if (stampIds.has(id)) return false;
      stampIds.add(id);
      const entry = {
        id: id,
        title: title,
        category: category || 'trek',
        trekId: trekId || null,
        unlockedAt: Date.now(),
      };
      stamps.push(entry);
      if (Number.isFinite(bonusXp) && bonusXp > 0) {
        xp += bonusXp;
      }
      emitHook('treks:stampUnlocked', { stamp: entry, xp: xp, rank: computeRank(xp) });
      return true;
    }

    function getActiveCheckpoint(focusX, focusZ) {
      const trek = findTrekById(activeTrekId);
      if (!trek) return null;
      const prog = trekProgress[trek.id];
      if (!prog || prog.completed || prog.stepIndex >= trek.stops.length) {
        return null;
      }
      const stop = trek.stops[prog.stepIndex];
      const fp = (Number.isFinite(focusX) && Number.isFinite(focusZ))
        ? { x: focusX, z: focusZ }
        : getFocusPosition();
      const dist = dist2D(fp.x, fp.z, stop.x, stop.z);
      const bearingDeg = computeBearingDeg(fp.x, fp.z, stop.x, stop.z);
      return {
        trekId: trek.id,
        trekTitle: trek.title,
        region: trek.region,
        accentCss: trek.accentCss,
        stepIndex: prog.stepIndex,
        totalSteps: trek.stops.length,
        key: stop.key,
        label: stop.label,
        tip: stop.tip,
        x: stop.x,
        y: stop.y,
        z: stop.z,
        dist: Math.round(dist),
        bearingDeg: Math.round(bearingDeg),
        cardinal: getCardinal(bearingDeg),
        etaSeconds: Math.max(1, Math.round(dist / 7.5)),
        altitudeDelta: Math.round(stop.y - safeElevation(fp.x, fp.z)),
        xp: stop.xp,
      };
    }

    function syncBeaconVisuals(dt, fx, fz) {
      clock += dt;
      const trek = findTrekById(activeTrekId);
      const prog = trek ? trekProgress[trek.id] : null;
      const active = (trek && prog && !prog.completed) ? trek.stops[prog.stepIndex] : null;

      if (!active || !visible) {
        if (pillarMesh) pillarMesh.visible = false;
        if (ringMesh) ringMesh.visible = false;
        if (diamondMesh) diamondMesh.visible = false;
        if (guideLine) guideLine.visible = false;
        if (upcomingInstMesh) {
          for (let i = 0; i < MAX_UPCOMING_MARKERS; i++) {
            tmpVec.set(0, -1000, 0);
            tmpQuat.set(0, 0, 0, 1);
            tmpScale.set(0.001, 0.001, 0.001);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            upcomingInstMesh.setMatrixAt(i, tmpMat);
          }
          if (upcomingInstMesh.instanceMatrix) upcomingInstMesh.instanceMatrix.needsUpdate = true;
        }
        return;
      }

      const dist = dist2D(fx, fz, active.x, active.z);
      const pulse = 1 + 0.14 * Math.sin(clock * 3.6);
      const bob = Math.sin(clock * 2.4) * 1.4;
      const distanceScale = clamp(dist / 220, 0.9, 2.2);

      if (pillarMesh) {
        pillarMesh.visible = true;
        pillarMesh.position.set(active.x, active.y + BEACON_HEIGHT * 0.5, active.z);
        pillarMesh.scale.set(distanceScale * 0.85, 1, distanceScale * 0.85);
        if (pillarMesh.material && pillarMesh.material.color) {
          pillarMesh.material.color.setHex(trek.colorHex);
          pillarMesh.material.opacity = clamp(0.18 + 0.1 * Math.sin(clock * 2.8), 0.12, 0.34);
        }
      }

      if (ringMesh) {
        ringMesh.visible = true;
        ringMesh.position.set(active.x, active.y + 0.8, active.z);
        ringMesh.scale.set(pulse, pulse, 1);
        if (ringMesh.material && ringMesh.material.color) {
          ringMesh.material.color.setHex(trek.colorHex);
        }
      }

      if (diamondMesh) {
        diamondMesh.visible = true;
        diamondMesh.position.set(active.x, active.y + 9.5 + bob, active.z);
        diamondMesh.rotation.y = clock * 1.8;
        const dScale = clamp(distanceScale * 0.95, 0.9, 1.8);
        diamondMesh.scale.set(dScale, dScale * 1.2, dScale);
        if (diamondMesh.material && diamondMesh.material.emissive) {
          diamondMesh.material.emissive.setHex(trek.colorHex);
        }
      }

      if (upcomingInstMesh) {
        let count = 0;
        for (let i = prog.stepIndex + 1; i < trek.stops.length && count < MAX_UPCOMING_MARKERS; i++) {
          const st = trek.stops[i];
          tmpVec.set(st.x, st.y + 8, st.z);
          tmpQuat.set(0, 0, 0, 1);
          tmpScale.set(1, 1, 1);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          upcomingInstMesh.setMatrixAt(count, tmpMat);
          if (typeof upcomingInstMesh.setColorAt === 'function') {
            tmpColor.setHex(trek.colorHex);
            upcomingInstMesh.setColorAt(count, tmpColor);
          }
          count++;
        }
        for (let i = count; i < MAX_UPCOMING_MARKERS; i++) {
          tmpVec.set(0, -1000, 0);
          tmpQuat.set(0, 0, 0, 1);
          tmpScale.set(0.001, 0.001, 0.001);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          upcomingInstMesh.setMatrixAt(i, tmpMat);
        }
        if (upcomingInstMesh.instanceMatrix) upcomingInstMesh.instanceMatrix.needsUpdate = true;
        if (upcomingInstMesh.instanceColor) upcomingInstMesh.instanceColor.needsUpdate = true;
      }

      // Gently arched guide ribbon line toward active checkpoint
      if (guideLine && guideLine.geometry && guideLine.geometry.attributes && guideLine.geometry.attributes.position) {
        if (dist > 14 && dist < 950) {
          guideLine.visible = true;
          const attr = guideLine.geometry.attributes.position;
          const startY = safeElevation(fx, fz) + 2.2;
          const archHeight = clamp(dist * 0.08, 2.5, 22);
          for (let i = 0; i <= GUIDE_SEGMENTS; i++) {
            const t = i / GUIDE_SEGMENTS;
            const gx = fx + (active.x - fx) * t;
            const gz = fz + (active.z - fz) * t;
            const gy = startY + (active.y + 2.6 - startY) * t + Math.sin(t * Math.PI) * archHeight;
            attr.array[i * 3] = gx;
            attr.array[i * 3 + 1] = gy;
            attr.array[i * 3 + 2] = gz;
          }
          attr.needsUpdate = true;
          if (guideLine.material && guideLine.material.color) {
            guideLine.material.color.setHex(trek.colorHex);
          }
        } else {
          guideLine.visible = false;
        }
      }
    }

    function checkAllTreksCompleted() {
      let done = 0;
      for (let i = 0; i < treks.length; i++) {
        if (trekProgress[treks[i].id] && trekProgress[treks[i].id].completed) done++;
      }
      if (done === treks.length && treks.length > 0) {
        const master = BONUS_STAMPS[3];
        unlockStamp(master.id, master.title, 'master', master.xp, null);
      }
    }

    function discoverActiveStop() {
      const trek = findTrekById(activeTrekId);
      if (!trek) return { ok: false, reason: 'no_active_trek' };
      const prog = trekProgress[trek.id];
      if (!prog || prog.completed) return { ok: false, reason: 'already_completed' };

      const stop = trek.stops[prog.stepIndex];
      if (!stop) return { ok: false, reason: 'invalid_step' };

      if (prog.discoveredKeys.indexOf(stop.key) < 0) {
        prog.discoveredKeys.push(stop.key);
      }
      xp += stop.xp;
      prog.stepIndex++;

      const finishedTrek = prog.stepIndex >= trek.stops.length;
      if (finishedTrek) {
        prog.completed = true;
        xp += trek.rewardXp;
        unlockStamp('trek_' + trek.id, trek.stampName, 'trek', 0, trek.id);
        playChime('bell');
        checkAllTreksCompleted();

        // Automatically point to next incomplete trek for seamless flow
        for (let i = 0; i < treks.length; i++) {
          const next = treks[i];
          if (!trekProgress[next.id].completed) {
            activeTrekId = next.id;
            break;
          }
        }
      } else {
        playChime('trek');
      }

      const payload = {
        ok: true,
        trekId: trek.id,
        trekTitle: trek.title,
        stopLabel: stop.label,
        stepCompleted: stop.index + 1,
        totalSteps: trek.stops.length,
        earnedXp: stop.xp + (finishedTrek ? trek.rewardXp : 0),
        totalXp: xp,
        rank: computeRank(xp),
        trekCompleted: finishedTrek,
      };
      emitHook('treks:checkpointReached', payload);
      if (finishedTrek) emitHook('treks:completed', payload);
      emitHook('treks:updated', getSummary());
      return payload;
    }

    function startTrek(trekId, startOpts) {
      const trek = findTrekById(trekId);
      if (!trek) return { ok: false, reason: 'unknown_trek' };
      const optsIn = startOpts || {};
      activeTrekId = trek.id;
      const prog = trekProgress[trek.id];
      if (optsIn.restart && prog) {
        prog.stepIndex = 0;
        prog.completed = false;
        prog.discoveredKeys = [];
      }
      const cp = getActiveCheckpoint();
      if (optsIn.teleport && cp) {
        const playerSys = WORLD.api && WORLD.api.getSystem ? WORLD.api.getSystem('player/playerController3d') : null;
        if (playerSys && typeof playerSys.teleportTo === 'function') {
          playerSys.teleportTo(cp.x - 16, cp.z + 16, { mode: 'player' });
        } else if (WORLD.state && WORLD.state.camera) {
          WORLD.state.camera.x = cp.x - 16;
          WORLD.state.camera.z = cp.z + 16;
          emitHook('camera:jumped', { x: cp.x, z: cp.z, source: SYSTEM_NAME });
        }
      }
      playChime('ui');
      emitHook('treks:started', { trekId: trek.id, title: trek.title, checkpoint: cp });
      emitHook('treks:updated', getSummary());
      return { ok: true, trekId: trek.id, checkpoint: cp };
    }

    function handleInteriorVisited(e) {
      if (!e) return;
      const total = Number.isFinite(e.total) ? e.total : 1;
      if (total >= 1) {
        const b1 = BONUS_STAMPS[0];
        unlockStamp(b1.id, b1.title, 'stopover', b1.xp, null);
      }
      if (total >= 5) {
        const b2 = BONUS_STAMPS[1];
        unlockStamp(b2.id, b2.title, 'stopover', b2.xp, null);
      }
      if (e.kind === 'shrine') {
        const b3 = BONUS_STAMPS[2];
        unlockStamp(b3.id, b3.title, 'shrine', b3.xp, null);
      }
    }

    function update(dt, focusX, focusZ) {
      const clampedDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.05);
      const fp = (Number.isFinite(focusX) && Number.isFinite(focusZ))
        ? { x: focusX, z: focusZ }
        : getFocusPosition();

      syncBeaconVisuals(clampedDt, fp.x, fp.z);

      // Proximity checkpoint check throttled to ~8 Hz
      lastCheckTimer += clampedDt;
      if (lastCheckTimer >= 0.12) {
        lastCheckTimer = 0;
        const cp = getActiveCheckpoint(fp.x, fp.z);
        if (cp) {
          if (cp.dist <= DISCOVERY_RADIUS) {
            discoverActiveStop();
          } else if (cp.key !== lastTrackedStopKey) {
            lastTrackedStopKey = cp.key;
            emitHook('treks:checkpointChanged', cp);
          }
        }
      }
    }

    function getTreks() {
      return treks.map(function (t) {
        const p = trekProgress[t.id] || { stepIndex: 0, completed: false, discoveredKeys: [] };
        return {
          id: t.id,
          title: t.title,
          region: t.region,
          difficulty: t.difficulty,
          rewardXp: t.rewardXp,
          accentCss: t.accentCss,
          summary: t.summary,
          stampName: t.stampName,
          stepIndex: p.stepIndex,
          totalSteps: t.stops.length,
          completed: !!p.completed,
          active: t.id === activeTrekId,
          stops: t.stops.slice(),
        };
      });
    }

    function getSummary() {
      let completedCount = 0;
      for (let i = 0; i < treks.length; i++) {
        if (trekProgress[treks[i].id] && trekProgress[treks[i].id].completed) completedCount++;
      }
      const fp = getFocusPosition();
      return {
        activeTrekId: activeTrekId,
        checkpoint: getActiveCheckpoint(fp.x, fp.z),
        completedTreks: completedCount,
        totalTreks: treks.length,
        xp: xp,
        rank: computeRank(xp),
        stampCount: stamps.length,
        totalPossibleStamps: treks.length + BONUS_STAMPS.length,
      };
    }

    function getStamps() {
      return stamps.slice();
    }

    function getBonusStampCatalog() {
      return BONUS_STAMPS.map(function (b) {
        return {
          id: b.id,
          title: b.title,
          xp: b.xp,
          desc: b.desc,
          unlocked: stampIds.has(b.id),
        };
      });
    }

    function getNearestUncompletedTrek(x, z) {
      const fp = (Number.isFinite(x) && Number.isFinite(z))
        ? { x: x, z: z }
        : getFocusPosition();
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < treks.length; i++) {
        const t = treks[i];
        const p = trekProgress[t.id];
        if (!p || p.completed) continue;
        const stop = t.stops[p.stepIndex];
        if (!stop) continue;
        const d = dist2D(fp.x, fp.z, stop.x, stop.z);
        if (d < bestDist) {
          bestDist = d;
          best = {
            trekId: t.id,
            title: t.title,
            region: t.region,
            nextStop: stop.label,
            dist: Math.round(d),
            cardinal: getCardinal(computeBearingDeg(fp.x, fp.z, stop.x, stop.z)),
          };
        }
      }
      return best;
    }

    function exportState() {
      return {
        activeTrekId: activeTrekId,
        xp: xp,
        trekProgress: JSON.parse(JSON.stringify(trekProgress)),
        stamps: stamps.slice(),
      };
    }

    function importState(data) {
      if (!data || typeof data !== 'object') return false;
      if (typeof data.activeTrekId === 'string' && findTrekById(data.activeTrekId)) {
        activeTrekId = data.activeTrekId;
      }
      if (Number.isFinite(data.xp) && data.xp >= 0) {
        xp = Math.floor(data.xp);
      }
      if (data.trekProgress && typeof data.trekProgress === 'object') {
        initProgressState();
        for (const id in data.trekProgress) {
          if (Object.prototype.hasOwnProperty.call(trekProgress, id)) {
            const src = data.trekProgress[id];
            if (src && typeof src === 'object') {
              trekProgress[id] = {
                stepIndex: Number.isFinite(src.stepIndex) ? Math.max(0, Math.floor(src.stepIndex)) : 0,
                completed: !!src.completed,
                discoveredKeys: Array.isArray(src.discoveredKeys) ? src.discoveredKeys.slice() : [],
              };
            }
          }
        }
      }
      if (Array.isArray(data.stamps)) {
        stamps = [];
        stampIds.clear();
        for (let i = 0; i < data.stamps.length; i++) {
          const st = data.stamps[i];
          if (st && typeof st.id === 'string' && !stampIds.has(st.id)) {
            stampIds.add(st.id);
            stamps.push({
              id: st.id,
              title: String(st.title || st.id),
              category: String(st.category || 'trek'),
              trekId: st.trekId || null,
              unlockedAt: Number.isFinite(st.unlockedAt) ? st.unlockedAt : Date.now(),
            });
          }
        }
      }
      emitHook('treks:updated', getSummary());
      return true;
    }

    function resetProgress() {
      xp = 0;
      stamps = [];
      stampIds.clear();
      trekProgress = {};
      initProgressState();
      activeTrekId = TREK_BLUEPRINTS[0].id;
      emitHook('treks:updated', getSummary());
    }

    function setVisible(flag) {
      visible = !!flag;
      root.visible = visible;
    }

    function rebuild() {
      resolveTreks();
      initProgressState();
      syncBeaconVisuals(0.016, getFocusPosition().x, getFocusPosition().z);
    }

    function dispose() {
      for (let i = 0; i < unsubs.length; i++) unsubs[i]();
      while (root.children.length > 0) root.remove(root.children[0]);
      for (let i = 0; i < geometries.length; i++) {
        if (geometries[i] && typeof geometries[i].dispose === 'function') geometries[i].dispose();
      }
      for (let i = 0; i < materials.length; i++) {
        if (materials[i] && typeof materials[i].dispose === 'function') materials[i].dispose();
      }
      scene.remove(root);
    }

    const unsubs = [
      onHook('interiors:visited', handleInteriorVisited),
      onHook('villages:ready', function () {
        resolveTreks();
      }),
    ];

    initProgressState();
    resolveTreks();
    buildBeaconRig();
    syncBeaconVisuals(0.016, getFocusPosition().x, getFocusPosition().z);

    const sys = {
      root: root,
      update: update,
      setVisible: setVisible,
      rebuild: rebuild,
      startTrek: startTrek,
      discoverActiveStop: discoverActiveStop,
      getTreks: getTreks,
      getActiveCheckpoint: getActiveCheckpoint,
      getStamps: getStamps,
      getBonusStampCatalog: getBonusStampCatalog,
      getNearestUncompletedTrek: getNearestUncompletedTrek,
      getSummary: getSummary,
      getRank: function () { return computeRank(xp); },
      getXp: function () { return xp; },
      exportState: exportState,
      importState: importState,
      resetProgress: resetProgress,
      dispose: dispose,
    };

    if (WORLD.api && typeof WORLD.api.registerSystem === 'function') {
      WORLD.api.registerSystem(SYSTEM_NAME, sys);
    }
    if (WORLD.api && typeof WORLD.api.setModuleHealth === 'function') {
      WORLD.api.setModuleHealth(SYSTEM_NAME, 'ok', treks.length + ' Nepal trek circuits ready');
    }
    return sys;
  }

  WORLD.trekQuests3dFactory = createTrekQuests3D;
  /* __CBP_INSERT__ */
})(window);
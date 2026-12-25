import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ENGINE_MODULES, FIRING_ORDER, VIEW_PRESETS } from './data.js';

// Exact 90° Cross-Plane V8 physical proportions (in scene units)
const CRANK_R = 0.42;
const ROD_L = 1.36;
const BORE_R = 0.39;
const PISTON_R = 0.372;
const PISTON_H = 0.44;
const THROW_Z = [1.56, 0.52, -0.52, -1.56]; // Throw 0 (front: cyl 1,2) -> Throw 3 (rear: cyl 7,8)
const THROW_PHASES = [0, Math.PI / 2, (3 * Math.PI) / 2, Math.PI]; // Cross-plane 0/90/270/180
const BANK_ANGLE_L = Math.PI / 4; // +45° toward +X
const BANK_ANGLE_R = -Math.PI / 4; // -45° toward -X
const ROD_PAIR_OFFSET = 0.125;
const DECK_DIST = CRANK_R + ROD_L + 0.42; // Distance along bank axis from crank center to head deck

function createStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x061016);

  const panelMat = (color, intensity = 1) =>
    new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });

  // Soft overhead cool studio panel
  const top = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), panelMat('#c8f4ff', 2.4));
  top.position.set(0, 9, 0);
  top.rotation.x = Math.PI / 2;
  envScene.add(top);

  // Cyan rim light panel (right)
  const rimR = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), panelMat('#66ebff', 2.1));
  rimR.position.set(10, 3.5, 4);
  rimR.lookAt(0, 0, 0);
  envScene.add(rimR);

  // Warm key highlight panel (left/front)
  const keyL = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), panelMat('#ffd7b0', 1.6));
  keyL.position.set(-9, 5, 7);
  keyL.lookAt(0, 0, 0);
  envScene.add(keyL);

  // Floor bounce teal strip
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), panelMat('#0f4e5a', 1.2));
  floor.position.set(0, -6, 0);
  floor.rotation.x = -Math.PI / 2;
  envScene.add(floor);

  const target = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return target.texture;
}

function createBrushedTexture(baseHex = '#8a9aa3', stripeAlpha = 0.09) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${(Math.random() * stripeAlpha).toFixed(3)})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCamLobeGeometry(baseR = 0.11, lift = 0.095, thickness = 0.065) {
  const shape = new THREE.Shape();
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const lobe = Math.max(0, Math.cos(a));
    const r = baseR + lift * Math.pow(lobe, 3.2);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createStageFloor() {
  const group = new THREE.Group();
  group.position.y = -2.05;

  // Radial disc canvas texture for crisp CAD/hologram floor rings
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');
  const cx = 512, cy = 512;

  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 500);
  grad.addColorStop(0, 'rgba(56, 214, 255, 0.22)');
  grad.addColorStop(0.45, 'rgba(18, 95, 112, 0.12)');
  grad.addColorStop(0.85, 'rgba(8, 32, 42, 0.04)');
  grad.addColorStop(1, 'rgba(2, 5, 7, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Concentric precision rings
  const radii = [145, 225, 315, 385, 455];
  radii.forEach((r, idx) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = idx === 2 ? 'rgba(108, 242, 255, 0.34)' : 'rgba(108, 242, 255, 0.16)';
    ctx.lineWidth = idx === 2 ? 2 : 1.2;
    if (idx === 1 || idx === 3) ctx.setLineDash([12, 10]);
    else ctx.setLineDash([]);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  // Degree tick marks on outer ring
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const r0 = major ? 426 : 440;
    const r1 = 454;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = major ? 'rgba(108, 242, 255, 0.45)' : 'rgba(108, 242, 255, 0.16)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.stroke();
  }

  // Axis crosshairs
  ctx.strokeStyle = 'rgba(108, 242, 255, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 480, cy); ctx.lineTo(cx + 480, cy);
  ctx.moveTo(cx, cy - 480); ctx.lineTo(cx, cy + 480);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(11.8, 11.8),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 })
  );
  plane.rotation.x = -Math.PI / 2;
  group.add(plane);

  // Subtle shadow catcher beneath engine
  const shadowFloor = new THREE.Mesh(
    new THREE.CircleGeometry(5.6, 64),
    new THREE.ShadowMaterial({ opacity: 0.42 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = 0.01;
  shadowFloor.receiveShadow = true;
  group.add(shadowFloor);

  return group;
}

export class V8EngineScene {
  constructor(container, { onSelectModule } = {}) {
    this.container = container;
    this.onSelectModule = onSelectModule || (() => {});

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x020507, 0.032);

    const w = container.clientWidth || 1280;
    const h = container.clientHeight || 720;

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 100);
    this.camera.position.set(...VIEW_PRESETS.orbit.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true, // Required for snapshot PNG download
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Environment & Lighting
    this.scene.environment = createStudioEnv(this.renderer);
    this._setupLights();

    // Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(...VIEW_PRESETS.orbit.target);
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camLerp = null; // Immediately yield camera to user drag
    });

    // Stage floor
    this.scene.add(createStageFloor());

    // Engine root
    this.engineRoot = new THREE.Group();
    this.engineRoot.position.y = 0.05;
    this.scene.add(this.engineRoot);

    // State
    this.explodeTarget = 0;
    this.explodeCurrent = 0;
    this.selectedId = 'block';
    this.cutaway = true;
    this.autoOrbit = false;
    this.slowMo = false;
    this.rpm = 1800;
    this.throttle = 0.45;
    this.crankAngle = 0; // Radians
    this.camLerp = null;
    this.fuelFlameHex = 0x45c8ff;
    this.fuelSparkHex = 0xdff8ff;
    this.exhaustGlowMul = 1.0;

    // Animated registries
    this.moduleGroups = new Map();
    this.moduleEdges = new Map();
    this.cylinderActors = [];
    this.camshafts = [];
    this.pulleys = [];
    this.crankshaftGroup = null;
    this.flywheelGroup = null;
    this.throttlePlate = null;
    this.coolingFan = null;
    this.altRotor = null;
    this.exhaustMats = [];
    this.blockOuterMats = [];
    this.oilPoolMat = null;

    this._buildMaterials();
    this._buildEngine();

    // Raycasting for clicking 3D parts directly
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.downPos = { x: 0, y: 0 };
    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this.downPos = { x: e.clientX, y: e.clientY };
    });
    this.renderer.domElement.addEventListener('pointerup', (e) => this._handleClick(e));

    // Resize handling
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    // Apply initial highlight & cutaway
    this.setCutaway(true);
    this.setSelectedModule('block');
  }

  _setupLights() {
    this.scene.add(new THREE.HemisphereLight(0x8be9ff, 0x0a1c22, 0.72));

    const key = new THREE.DirectionalLight(0xfff1dc, 2.25);
    key.position.set(6, 9, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 28;
    const d = 6.5;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    this.scene.add(key);

    const rimCyan = new THREE.DirectionalLight(0x5ae8ff, 1.55);
    rimCyan.position.set(-7, 4, -6);
    this.scene.add(rimCyan);

    const backWarm = new THREE.PointLight(0xff8e47, 1.15, 18);
    backWarm.position.set(0, 2.2, -5.5);
    this.scene.add(backWarm);

    this.coreGlowLight = new THREE.PointLight(0x38d6ff, 1.1, 10);
    this.coreGlowLight.position.set(0, 1.0, 0);
    this.scene.add(this.coreGlowLight);
  }

  _buildMaterials() {
    const aluTex = createBrushedTexture('#8ea2ad', 0.11);
    const steelTex = createBrushedTexture('#b8c7d0', 0.08);
    const darkTex = createBrushedTexture('#202b32', 0.08);

    this.mats = {
      blockGlass: new THREE.MeshPhysicalMaterial({
        color: 0x3b8e9e,
        metalness: 0.25,
        roughness: 0.18,
        transparent: true,
        opacity: 0.22,
        transmission: 0.25,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      blockSolid: new THREE.MeshStandardMaterial({
        color: 0x45535c,
        map: aluTex,
        metalness: 0.72,
        roughness: 0.36,
      }),
      linerGlass: new THREE.MeshPhysicalMaterial({
        color: 0x7ce9ff,
        metalness: 0.1,
        roughness: 0.15,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0xc2d0d8,
        map: steelTex,
        metalness: 0.92,
        roughness: 0.22,
      }),
      forgedDark: new THREE.MeshStandardMaterial({
        color: 0x34424c,
        map: steelTex,
        metalness: 0.85,
        roughness: 0.34,
      }),
      aluminum: new THREE.MeshStandardMaterial({
        color: 0x9ab0bc,
        map: aluTex,
        metalness: 0.82,
        roughness: 0.28,
      }),
      pistonRing: new THREE.MeshStandardMaterial({
        color: 0x161d22,
        metalness: 0.8,
        roughness: 0.35,
      }),
      bronze: new THREE.MeshStandardMaterial({
        color: 0xd4a45a,
        metalness: 0.88,
        roughness: 0.25,
      }),
      valveCover: new THREE.MeshStandardMaterial({
        color: 0x1b2730,
        map: darkTex,
        metalness: 0.68,
        roughness: 0.38,
      }),
      accentCyan: new THREE.MeshStandardMaterial({
        color: 0x6cf2ff,
        emissive: 0x1c7988,
        emissiveIntensity: 0.85,
        metalness: 0.6,
        roughness: 0.25,
      }),
      accentAmber: new THREE.MeshStandardMaterial({
        color: 0xffb95a,
        emissive: 0x80470b,
        emissiveIntensity: 0.55,
        metalness: 0.72,
        roughness: 0.28,
      }),
      carbon: new THREE.MeshStandardMaterial({
        color: 0x192128,
        map: darkTex,
        metalness: 0.35,
        roughness: 0.45,
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: 0x13171b,
        metalness: 0.1,
        roughness: 0.88,
      }),
      coilRed: new THREE.MeshStandardMaterial({
        color: 0xc23e32,
        metalness: 0.35,
        roughness: 0.42,
      }),
      ceramic: new THREE.MeshStandardMaterial({
        color: 0xdce6eb,
        metalness: 0.1,
        roughness: 0.25,
      }),
      oilFilter: new THREE.MeshStandardMaterial({
        color: 0x1e6b85,
        metalness: 0.55,
        roughness: 0.32,
      }),
      edgeCyan: new THREE.LineBasicMaterial({
        color: 0x6cf2ff,
        transparent: true,
        opacity: 0.48,
      }),
      edgeSoft: new THREE.LineBasicMaterial({
        color: 0x6cf2ff,
        transparent: true,
        opacity: 0.2,
      }),
    };
  }

  _registerModule(id, group, extra = {}) {
    const meta = ENGINE_MODULES.find((m) => m.id === id);
    group.userData = {
      moduleId: id,
      basePos: group.position.clone(),
      explode: new THREE.Vector3(...(extra.explode || meta.explode)),
      anchor: new THREE.Vector3(...(extra.anchor || meta.anchor)),
    };
    group.traverse((child) => {
      if (child.isMesh) {
        child.userData.moduleId = id;
      }
    });
    this.moduleGroups.set(id, group);
    this.engineRoot.add(group);
    return group;
  }

  _buildEngine() {
    this._buildCylinderBlock();
    this._buildCrankshaft();
    this._buildPistonsAndConrods();
    this._buildFlywheel();
    this._buildHeadsCamValvesCoversIgnition();
    this._buildIntakeManifold();
    this._buildExhaustHeaders();
    this._buildTimingDrive();
    this._buildOilSump();
    this._buildAccessories();
  }

  _buildCylinderBlock() {
    const g = new THREE.Group();

    // Central crankcase cradle
    const cradleGeo = new THREE.BoxGeometry(1.75, 0.92, 4.35);
    const cradle = new THREE.Mesh(cradleGeo, this.mats.blockGlass);
    cradle.position.set(0, -0.05, 0);
    g.add(cradle);
    this.blockOuterMats.push(cradle);

    const cradleEdges = new THREE.LineSegments(new THREE.EdgesGeometry(cradleGeo), this.mats.edgeCyan);
    cradleEdges.position.copy(cradle.position);
    g.add(cradleEdges);
    this.moduleEdges.set('block', [cradleEdges]);

    // 5 main bearing bulkhead ribs (machined steel skeleton so block reads powerfully even in cutaway!)
    const webZ = [2.05, 1.04, 0, -1.04, -2.05];
    for (const z of webZ) {
      const web = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.72, 0.14), this.mats.forgedDark);
      web.position.set(0, -0.02, z);
      web.castShadow = true;
      g.add(web);
    }

    // Left & Right Cylinder Bank Housings + 8 transparent sleeves
    const banks = [
      { bank: 'L', angle: BANK_ANGLE_L },
      { bank: 'R', angle: BANK_ANGLE_R },
    ];
    for (const { bank, angle } of banks) {
      const bGroup = new THREE.Group();
      bGroup.rotation.z = -angle; // +angle moves local +Y toward +X

      const outerGeo = new THREE.BoxGeometry(1.06, 1.56, 4.22);
      const outer = new THREE.Mesh(outerGeo, this.mats.blockGlass);
      outer.position.set(0, DECK_DIST - 0.78, 0);
      bGroup.add(outer);
      this.blockOuterMats.push(outer);

      const bEdges = new THREE.LineSegments(new THREE.EdgesGeometry(outerGeo), this.mats.edgeSoft);
      bEdges.position.copy(outer.position);
      bGroup.add(bEdges);
      this.moduleEdges.get('block').push(bEdges);

      // Machined deck flange plate with bore cutouts visual
      const deckPlate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 4.28), this.mats.aluminum);
      deckPlate.position.set(0, DECK_DIST - 0.02, 0);
      deckPlate.material = this.mats.aluminum.clone();
      deckPlate.material.transparent = true;
      deckPlate.material.opacity = 0.35;
      bGroup.add(deckPlate);

      // 4 cylinder liners per bank
      for (let t = 0; t < 4; t++) {
        const z = THROW_Z[t] + (bank === 'L' ? ROD_PAIR_OFFSET : -ROD_PAIR_OFFSET);
        const linerGeo = new THREE.CylinderGeometry(BORE_R, BORE_R, 1.44, 28, 1, true);
        const liner = new THREE.Mesh(linerGeo, this.mats.linerGlass);
        liner.position.set(0, DECK_DIST - 0.76, z);
        bGroup.add(liner);

        // Glowing top ring rim for each cylinder bore
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(BORE_R, 0.015, 8, 28),
          this.mats.accentCyan
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(0, DECK_DIST - 0.04, z);
        bGroup.add(rim);
      }

      g.add(bGroup);
    }

    this._registerModule('block', g);
  }

  _buildCrankshaft() {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    this.crankshaftGroup = spin;
    g.add(spin);

    // Central shaft axis through main journals
    const mainShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 4.95, 24),
      this.mats.steel
    );
    mainShaft.rotation.x = Math.PI / 2;
    mainShaft.castShadow = true;
    spin.add(mainShaft);

    // Main bearing journals
    for (const z of [2.05, 1.04, 0, -1.04, -2.05]) {
      const j = new THREE.Mesh(
        new THREE.CylinderGeometry(0.19, 0.19, 0.22, 24),
        this.mats.steel
      );
      j.rotation.x = Math.PI / 2;
      j.position.z = z;
      spin.add(j);
    }

    // 4 cross-plane crank throws + sculpted fan counterweights
    const cwShape = new THREE.Shape();
    cwShape.absarc(0, 0, 0.48, Math.PI * 0.65, Math.PI * 1.35, false);
    cwShape.lineTo(-0.14, 0.36);
    cwShape.absarc(0, 0, 0.22, Math.PI * 0.15, Math.PI * 0.85, false);
    cwShape.closePath();
    const cwGeo = new THREE.ExtrudeGeometry(cwShape, {
      depth: 0.11,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    cwGeo.center();

    for (let t = 0; t < 4; t++) {
      const z = THROW_Z[t];
      const phi = THROW_PHASES[t];
      const throwGrp = new THREE.Group();
      throwGrp.position.z = z;
      // Rotate so pin sits at (CRANK_R * sin(phi), CRANK_R * cos(phi))
      throwGrp.rotation.z = -phi;

      // Crankpin
      const pin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.135, 0.135, 0.56, 20),
        this.mats.steel
      );
      pin.rotation.x = Math.PI / 2;
      pin.position.set(0, CRANK_R, 0);
      pin.castShadow = true;
      throwGrp.add(pin);

      // Pair of counterweights flanking the rod pair
      for (const side of [-0.33, 0.33]) {
        const cw = new THREE.Mesh(cwGeo, this.mats.forgedDark);
        cw.position.set(0, -0.05, side);
        cw.rotation.z = Math.PI / 2;
        cw.castShadow = true;
        throwGrp.add(cw);

        // Bridge web connecting main axis to pin
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, CRANK_R + 0.16, 0.11), this.mats.forgedDark);
        arm.position.set(0, CRANK_R * 0.5, side);
        throwGrp.add(arm);
      }

      spin.add(throwGrp);
    }

    this._registerModule('crankshaft', g);
  }

  _buildPistonsAndConrods() {
    const g = new THREE.Group();

    const ringGeo = new THREE.TorusGeometry(PISTON_R + 0.004, 0.014, 6, 24);
    const pinGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.52, 16);
    pinGeo.rotateX(Math.PI / 2);

    const rodBeamGeo = new THREE.BoxGeometry(0.11, ROD_L - 0.14, 0.09);
    const rodWebGeo = new THREE.BoxGeometry(0.05, ROD_L - 0.24, 0.135);
    const bigEndGeo = new THREE.CylinderGeometry(0.205, 0.205, 0.175, 20);
    bigEndGeo.rotateX(Math.PI / 2);
    const smallEndGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.15, 16);
    smallEndGeo.rotateX(Math.PI / 2);

    const flameGeo = new THREE.CylinderGeometry(PISTON_R * 0.88, PISTON_R * 0.96, 0.22, 20);

    for (const spec of FIRING_ORDER) {
      const bankAngle = spec.bank === 'L' ? BANK_ANGLE_L : BANK_ANGLE_R;
      const z = THROW_Z[spec.throwIdx] + (spec.bank === 'L' ? ROD_PAIR_OFFSET : -ROD_PAIR_OFFSET);

      // Piston Assembly (oriented along bank axis!)
      const pistonGrp = new THREE.Group();
      pistonGrp.rotation.z = -bankAngle;

      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(PISTON_R, PISTON_R * 0.97, PISTON_H, 24),
        this.mats.aluminum
      );
      crown.position.y = 0.06;
      crown.castShadow = true;
      pistonGrp.add(crown);

      // Subtle glowing crown ring bevel
      const crownTrim = new THREE.Mesh(
        new THREE.TorusGeometry(PISTON_R * 0.82, 0.012, 6, 20),
        this.mats.steel
      );
      crownTrim.rotation.x = Math.PI / 2;
      crownTrim.position.y = PISTON_H * 0.5 + 0.062;
      pistonGrp.add(crownTrim);

      // 3 piston rings
      for (const ry of [0.22, 0.16, 0.09]) {
        const ring = new THREE.Mesh(ringGeo, this.mats.pistonRing);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = ry;
        pistonGrp.add(ring);
      }

      // Wrist pin
      const wristPin = new THREE.Mesh(pinGeo, this.mats.steel);
      wristPin.position.y = -0.02;
      pistonGrp.add(wristPin);

      pistonGrp.position.z = z;
      g.add(pistonGrp);

      // Connecting Rod (pivots at crank pin in XY plane, rotated toward wrist pin)
      const rodGrp = new THREE.Group();
      const beam = new THREE.Mesh(rodBeamGeo, this.mats.steel);
      beam.position.y = ROD_L * 0.5;
      beam.castShadow = true;
      rodGrp.add(beam);

      const web = new THREE.Mesh(rodWebGeo, this.mats.forgedDark);
      web.position.y = ROD_L * 0.5;
      rodGrp.add(web);

      const bigEnd = new THREE.Mesh(bigEndGeo, this.mats.forgedDark);
      rodGrp.add(bigEnd);

      const capRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.016, 6, 18),
        this.mats.bronze
      );
      rodGrp.add(capRing);

      const smallEnd = new THREE.Mesh(smallEndGeo, this.mats.steel);
      smallEnd.position.y = ROD_L;
      rodGrp.add(smallEnd);

      rodGrp.position.z = z;
      g.add(rodGrp);

      // Combustion chamber flash mesh (lives in cylinder frame near deck)
      const flameMat = new THREE.MeshBasicMaterial({
        color: this.fuelFlameHex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.rotation.z = -bankAngle;
      flame.position.z = z;
      g.add(flame);

      this.cylinderActors.push({
        ...spec,
        bankAngle,
        z,
        throwPhase: THROW_PHASES[spec.throwIdx],
        pistonGrp,
        rodGrp,
        flame,
        flameMat,
        intakeValves: [],
        exhaustValves: [],
        intakeLobes: [],
        exhaustLobes: [],
        sparkMat: null,
        sparkFlashMat: null,
      });
    }

    this._registerModule('pistons', g);
  }

  _buildFlywheel() {
    const g = new THREE.Group();
    const spin = new THREE.Group();
    spin.position.set(0, 0, -2.42);
    this.flywheelGroup = spin;
    g.add(spin);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.16, 1.16, 0.16, 40),
      this.mats.forgedDark
    );
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    spin.add(disc);

    // Machined friction face ring
    const face = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 1.04, 40),
      this.mats.steel
    );
    face.position.z = -0.085;
    face.rotation.y = Math.PI;
    spin.add(face);

    // Cyan accent hub ring & 8 bolts
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.24, 24), this.mats.steel);
    hub.rotation.x = Math.PI / 2;
    spin.add(hub);

    const hubTrim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.015, 8, 32), this.mats.accentCyan);
    hubTrim.position.z = -0.09;
    spin.add(hubTrim);

    // Starter ring gear teeth (48 stylized sharp teeth around perimeter)
    const toothGeo = new THREE.BoxGeometry(0.055, 0.11, 0.18);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const tooth = new THREE.Mesh(toothGeo, this.mats.steel);
      tooth.position.set(Math.cos(a) * 1.19, Math.sin(a) * 1.19, 0);
      tooth.rotation.z = a + Math.PI / 2;
      spin.add(tooth);
    }

    // 8 balanced cutout bolts
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.26, 6), this.mats.bronze);
      b.rotation.x = Math.PI / 2;
      b.position.set(Math.cos(a) * 0.21, Math.sin(a) * 0.21, 0);
      spin.add(b);
    }

    this._registerModule('flywheel', g);
  }

  _buildHeadsCamValvesCoversIgnition() {
    const headsGrp = new THREE.Group();
    const camsGrp = new THREE.Group();
    const valvesGrp = new THREE.Group();
    const coversGrp = new THREE.Group();
    const ignGrp = new THREE.Group();

    const headEdges = [];
    const lobeGeo = createCamLobeGeometry(0.095, 0.088, 0.06);
    const springGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.22, 10, 4, true);
    const valveHeadGeo = new THREE.CylinderGeometry(0.095, 0.065, 0.032, 14);
    const valveStemGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.36, 8);

    const banks = [
      { bank: 'L', angle: BANK_ANGLE_L, inSign: -1 },
      { bank: 'R', angle: BANK_ANGLE_R, inSign: 1 },
    ];

    for (const { bank, angle, inSign } of banks) {
      // 05: Cylinder Head
      const hBank = new THREE.Group();
      hBank.rotation.z = -angle;
      const headGeo = new THREE.BoxGeometry(1.18, 0.44, 4.32);
      const headMesh = new THREE.Mesh(headGeo, this.mats.aluminum.clone());
      headMesh.material.transparent = true;
      headMesh.material.opacity = 0.54;
      headMesh.position.set(0, DECK_DIST + 0.22, 0);
      headMesh.castShadow = true;
      hBank.add(headMesh);
      this.blockOuterMats.push(headMesh);

      const he = new THREE.LineSegments(new THREE.EdgesGeometry(headGeo), this.mats.edgeCyan);
      he.position.copy(headMesh.position);
      hBank.add(he);
      headEdges.push(he);
      headsGrp.add(hBank);

      // 06: Dual Overhead Camshafts (Intake on inner V-side, Exhaust on outer side)
      const camBank = new THREE.Group();
      camBank.rotation.z = -angle;
      const camPositions = [
        { type: 'intake', x: inSign * 0.29 },
        { type: 'exhaust', x: -inSign * 0.29 },
      ];
      for (const cp of camPositions) {
        const shaftGrp = new THREE.Group();
        shaftGrp.position.set(cp.x, DECK_DIST + 0.62, 0);

        const bar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.062, 4.36, 16),
          this.mats.steel
        );
        bar.rotation.x = Math.PI / 2;
        shaftGrp.add(bar);

        // 8 cam lobes per camshaft (2 valves per cylinder)
        const bankCyls = this.cylinderActors.filter((c) => c.bank === bank);
        for (const cyl of bankCyls) {
          for (const dz of [-0.14, 0.14]) {
            const lobe = new THREE.Mesh(lobeGeo, this.mats.bronze);
            lobe.position.z = cyl.z + dz;
            // Peak cam lift angle matches stroke center
            // Intake center: 450° after fire; Exhaust center: 270° after fire
            const peakCrankRad = ((cyl.fireDeg + (cp.type === 'intake' ? 450 : 270)) * Math.PI) / 180;
            // Since cam turns at -0.5 * crankAngle in right-handed Z, pre-rotate lobe
            lobe.rotation.z = -Math.PI / 2 + peakCrankRad * 0.5;
            shaftGrp.add(lobe);
          }
        }
        camBank.add(shaftGrp);
        this.camshafts.push({ grp: shaftGrp, bank, type: cp.type });
      }
      camsGrp.add(camBank);

      // 07: 32 Valves & Springs + 09: Spark Plugs & Coils
      const vBank = new THREE.Group();
      vBank.rotation.z = -angle;
      const iBank = new THREE.Group();
      iBank.rotation.z = -angle;

      const bankCyls = this.cylinderActors.filter((c) => c.bank === bank);
      for (const cyl of bankCyls) {
        // 2 Intake + 2 Exhaust valves per cylinder
        for (const dz of [-0.14, 0.14]) {
          for (const isIntake of [true, false]) {
            const vx = isIntake ? inSign * 0.24 : -inSign * 0.24;
            const vGrp = new THREE.Group();
            vGrp.position.set(vx, DECK_DIST + 0.08, cyl.z + dz);
            vGrp.rotation.z = isIntake ? inSign * 0.14 : -inSign * 0.14;

            const vHead = new THREE.Mesh(valveHeadGeo, isIntake ? this.mats.steel : this.mats.accentAmber);
            vHead.position.y = -0.02;
            vGrp.add(vHead);

            const vStem = new THREE.Mesh(valveStemGeo, this.mats.steel);
            vStem.position.y = 0.16;
            vGrp.add(vStem);

            const spring = new THREE.Mesh(springGeo, this.mats.forgedDark);
            spring.position.y = 0.23;
            vGrp.add(spring);

            const retainer = new THREE.Mesh(
              new THREE.CylinderGeometry(0.068, 0.068, 0.03, 12),
              isIntake ? this.mats.accentCyan : this.mats.accentAmber
            );
            retainer.position.y = 0.34;
            vGrp.add(retainer);

            vBank.add(vGrp);
            const actor = { grp: vGrp, spring, baseY: vGrp.position.y };
            if (isIntake) cyl.intakeValves.push(actor);
            else cyl.exhaustValves.push(actor);
          }
        }

        // Spark Plug & Ignition Coil-on-Plug Pack
        const plugGrp = new THREE.Group();
        plugGrp.position.set(0, DECK_DIST + 0.42, cyl.z);

        const ceramic = new THREE.Mesh(
          new THREE.CylinderGeometry(0.048, 0.056, 0.36, 12),
          this.mats.ceramic
        );
        ceramic.position.y = 0.02;
        plugGrp.add(ceramic);

        const coil = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.18), this.mats.coilRed);
        coil.position.y = 0.26;
        plugGrp.add(coil);

        const sparkMat = new THREE.MeshBasicMaterial({
          color: this.fuelSparkHex,
          transparent: true,
          opacity: 0.25,
        });
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), sparkMat);
        tip.position.y = -0.34;
        plugGrp.add(tip);

        const flashMat = new THREE.MeshBasicMaterial({
          color: this.fuelSparkHex,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const flash = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), flashMat);
        flash.position.y = -0.36;
        plugGrp.add(flash);

        cyl.sparkMat = sparkMat;
        cyl.sparkFlashMat = flashMat;
        iBank.add(plugGrp);
      }
      valvesGrp.add(vBank);
      ignGrp.add(iBank);

      // 08: Valve Covers (split left/right outward along bank axis when exploded)
      const cBank = new THREE.Group();
      cBank.rotation.z = -angle;
      const cover = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.28, 4.24), this.mats.valveCover);
      cover.position.set(0, DECK_DIST + 0.88, 0);
      cover.castShadow = true;
      cBank.add(cover);

      // Machined CNC cooling ribs on top of cover
      for (const rx of [-0.36, -0.18, 0.18, 0.36]) {
        const rib = new THREE.Mesh(
          new THREE.BoxGeometry(0.032, 0.045, 3.92),
          Math.abs(rx) > 0.3 ? this.mats.accentCyan : this.mats.steel
        );
        rib.position.set(rx, DECK_DIST + 1.03, 0);
        cBank.add(rib);
      }

      // Oil filler cap on Left bank front
      if (bank === 'L') {
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.11, 16),
          this.mats.accentAmber
        );
        cap.position.set(0, DECK_DIST + 1.06, 1.55);
        cBank.add(cap);
      }
      coversGrp.add(cBank);
    }

    this.moduleEdges.set('heads', headEdges);
    this._registerModule('heads', headsGrp);
    this._registerModule('camshafts', camsGrp);
    this._registerModule('valves', valvesGrp);
    this._registerModule('valvecovers', coversGrp);
    this._registerModule('ignition', ignGrp);
  }

  _buildIntakeManifold() {
    const g = new THREE.Group();

    // Sculpted central V-valley plenum
    const plenum = new THREE.Mesh(
      new THREE.BoxGeometry(1.24, 0.44, 3.82),
      this.mats.carbon
    );
    plenum.position.set(0, 2.55, 0);
    plenum.castShadow = true;
    g.add(plenum);

    const pEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.26, 0.46, 3.84)),
      this.mats.edgeCyan
    );
    pEdges.position.copy(plenum.position);
    g.add(pEdges);

    // Dual top brushed ribs
    for (const rx of [-0.34, 0, 0.34]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(rx === 0 ? 0.18 : 0.04, 0.04, 3.45),
        rx === 0 ? this.mats.accentCyan : this.mats.steel
      );
      strip.position.set(rx, 2.79, 0);
      g.add(strip);
    }

    // 8 curved intake runners feeding left & right cylinder heads
    for (const cyl of this.cylinderActors) {
      const sx = cyl.bank === 'L' ? 1 : -1;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.46, 2.52, cyl.z),
        new THREE.Vector3(sx * 0.86, 2.48, cyl.z),
        new THREE.Vector3(sx * 1.12, 2.02, cyl.z),
        new THREE.Vector3(sx * 1.24, 1.62, cyl.z),
      ]);
      const runner = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, 0.125, 14, false),
        this.mats.aluminum
      );
      runner.castShadow = true;
      g.add(runner);
    }

    // Front Throttle Body + Animated Brass Butterfly Valve
    const tbHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.42, 24, 1, true),
      this.mats.steel
    );
    tbHousing.rotation.x = Math.PI / 2;
    tbHousing.material = this.mats.steel.clone();
    tbHousing.material.side = THREE.DoubleSide;
    tbHousing.position.set(0, 2.55, 2.08);
    g.add(tbHousing);

    const tbFlange = new THREE.Mesh(
      new THREE.TorusGeometry(0.33, 0.032, 8, 24),
      this.mats.accentCyan
    );
    tbFlange.position.set(0, 2.55, 2.28);
    g.add(tbFlange);

    const butterfly = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.022, 24),
      this.mats.bronze
    );
    butterfly.rotation.x = Math.PI / 2;
    butterfly.position.set(0, 2.55, 2.18);
    this.throttlePlate = butterfly;
    g.add(butterfly);

    this.moduleEdges.set('intake', [pEdges]);
    this._registerModule('intake', g);
  }

  _buildExhaustHeaders() {
    const g = new THREE.Group();

    for (const bank of ['L', 'R']) {
      const sx = bank === 'L' ? 1 : -1;
      const headerMat = new THREE.MeshStandardMaterial({
        color: 0xb99a78,
        metalness: 0.9,
        roughness: 0.28,
        emissive: 0xff4512,
        emissiveIntensity: 0.04,
      });
      this.exhaustMats.push(headerMat);

      const bankCyls = this.cylinderActors.filter((c) => c.bank === bank);
      const collectorPos = new THREE.Vector3(sx * 2.55, 0.08, -2.05);

      for (const cyl of bankCyls) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 1.98, 1.32, cyl.z),
          new THREE.Vector3(sx * 2.58, 1.18, cyl.z),
          new THREE.Vector3(sx * 2.74, 0.42, cyl.z * 0.65 - 0.55),
          collectorPos,
        ]);
        const pipe = new THREE.Mesh(
          new THREE.TubeGeometry(curve, 22, 0.115, 14, false),
          headerMat
        );
        pipe.castShadow = true;
        g.add(pipe);

        // Header port flange ring
        const flange = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 0.28, 0.34),
          this.mats.forgedDark
        );
        flange.position.set(sx * 1.96, 1.32, cyl.z);
        flange.rotation.z = -sx * (Math.PI / 4);
        g.add(flange);
      }

      // Collector cone + tailpipe stub
      const coll = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.19, 0.72, 20),
        headerMat
      );
      coll.rotation.x = Math.PI / 2;
      coll.position.set(sx * 2.55, 0.08, -2.35);
      g.add(coll);

      const tipRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.2, 0.025, 8, 20),
        this.mats.accentAmber
      );
      tipRing.position.set(sx * 2.55, 0.08, -2.71);
      g.add(tipRing);
    }

    this._registerModule('exhaust', g);
  }

  _buildTimingDrive() {
    const g = new THREE.Group();
    const zFront = 2.34;

    const makeSprocket = (r, colorMat, teeth = 24, ratio = 1) => {
      const grp = new THREE.Group();
      const wheel = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, 0.14, teeth),
        colorMat
      );
      wheel.rotation.x = Math.PI / 2;
      grp.add(wheel);

      const rim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.72, 0.018, 6, 24), this.mats.accentCyan);
      rim.position.z = 0.075;
      grp.add(rim);

      // Spoke bar so rotation is clearly readable
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(r * 1.45, 0.055, 0.16), this.mats.forgedDark);
      grp.add(spoke);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, r * 1.45, 0.16), this.mats.forgedDark);
      grp.add(spoke2);

      this.pulleys.push({ grp, ratio });
      return grp;
    };

    // Crank harmonic pulley
    const crankP = makeSprocket(0.46, this.mats.forgedDark, 28, 1);
    crankP.position.set(0, 0, zFront);
    g.add(crankP);

    // 4 cam sprockets aligned with exact camshaft coordinates
    const camCoords = [];
    for (const [bankAngle, inSign] of [[BANK_ANGLE_L, -1], [BANK_ANGLE_R, 1]]) {
      for (const localX of [inSign * 0.29, -inSign * 0.29]) {
        const localY = DECK_DIST + 0.62;
        const wx = localX * Math.cos(-bankAngle) - localY * Math.sin(-bankAngle);
        const wy = localX * Math.sin(-bankAngle) + localY * Math.cos(-bankAngle);
        camCoords.push([wx, wy]);
        const sp = makeSprocket(0.28, this.mats.bronze, 20, 0.5);
        sp.position.set(wx, wy, zFront);
        g.add(sp);
      }
    }

    // 2 idler / tensioner pulleys
    for (const ix of [-0.66, 0.66]) {
      const idl = makeSprocket(0.16, this.mats.steel, 14, -1.6);
      idl.position.set(ix, 0.72, zFront);
      g.add(idl);
    }

    // Exact flat timing belt ribbon wrapping outer arcs of crank, idlers & cam sprockets
    const getOuterArcPts = (cx, cy, r, aStart, aEnd, steps = 8) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const a = aStart + ((aEnd - aStart) * i) / steps;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      return pts;
    };
    const beltThickness = 0.052;
    const beltHalfW = 0.085;
    // camCoords: [L_in(0), L_out(1), R_in(2), R_out(3)]
    const cLO = camCoords[1];
    const cLI = camCoords[0];
    const cRI = camCoords[2];
    const cRO = camCoords[3];
    const outerLoop = [
      ...getOuterArcPts(0, 0, 0.46 + beltThickness, -Math.PI * 0.86, -Math.PI * 0.14, 10),
      ...getOuterArcPts(0.66, 0.72, 0.16 + beltThickness, -Math.PI * 0.25, Math.PI * 0.15, 5),
      ...getOuterArcPts(cLO[0], cLO[1], 0.28 + beltThickness, -Math.PI * 0.18, Math.PI * 0.56, 8),
      ...getOuterArcPts(cLI[0], cLI[1], 0.28 + beltThickness, Math.PI * 0.35, Math.PI * 0.65, 6),
      ...getOuterArcPts(cRI[0], cRI[1], 0.28 + beltThickness, Math.PI * 0.35, Math.PI * 0.65, 6),
      ...getOuterArcPts(cRO[0], cRO[1], 0.28 + beltThickness, Math.PI * 0.44, Math.PI * 1.18, 8),
      ...getOuterArcPts(-0.66, 0.72, 0.16 + beltThickness, Math.PI * 0.85, Math.PI * 1.25, 5),
    ];

    const outerShape = new THREE.Shape();
    outerLoop.forEach(([x, y], i) => (i === 0 ? outerShape.moveTo(x, y) : outerShape.lineTo(x, y)));
    outerShape.closePath();

    // Inner hole offset inward by beltThickness around centroid
    const innerHole = new THREE.Path();
    const innerLoop = [
      ...getOuterArcPts(0, 0, 0.46, -Math.PI * 0.86, -Math.PI * 0.14, 10),
      ...getOuterArcPts(0.66, 0.72, 0.16, -Math.PI * 0.25, Math.PI * 0.15, 5),
      ...getOuterArcPts(cLO[0], cLO[1], 0.28, -Math.PI * 0.18, Math.PI * 0.56, 8),
      ...getOuterArcPts(cLI[0], cLI[1], 0.28, Math.PI * 0.35, Math.PI * 0.65, 6),
      ...getOuterArcPts(cRI[0], cRI[1], 0.28, Math.PI * 0.35, Math.PI * 0.65, 6),
      ...getOuterArcPts(cRO[0], cRO[1], 0.28, Math.PI * 0.44, Math.PI * 1.18, 8),
      ...getOuterArcPts(-0.66, 0.72, 0.16, Math.PI * 0.85, Math.PI * 1.25, 5),
    ];
    innerLoop.forEach(([x, y], i) => (i === 0 ? innerHole.moveTo(x, y) : innerHole.lineTo(x, y)));
    innerHole.closePath();
    outerShape.holes.push(innerHole);

    const beltGeo = new THREE.ExtrudeGeometry(outerShape, {
      depth: beltHalfW * 2,
      bevelEnabled: false,
    });
    const belt = new THREE.Mesh(beltGeo, this.mats.rubber);
    belt.position.z = zFront - beltHalfW;
    g.add(belt);

    this._registerModule('timing', g);
  }

  _buildOilSump() {
    const g = new THREE.Group();

    const panGeo = new THREE.BoxGeometry(1.86, 0.66, 4.34);
    const panMat = this.mats.valveCover.clone();
    panMat.transparent = true;
    panMat.opacity = 0.76;
    const pan = new THREE.Mesh(panGeo, panMat);
    pan.position.set(0, -0.96, 0);
    pan.castShadow = true;
    g.add(pan);

    const pEdges = new THREE.LineSegments(new THREE.EdgesGeometry(panGeo), this.mats.edgeCyan);
    pEdges.position.copy(pan.position);
    g.add(pEdges);

    // Bottom cooling ribs
    for (let i = -3; i <= 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 4.1), this.mats.aluminum);
      fin.position.set(i * 0.22, -1.32, 0);
      g.add(fin);
    }

    // Translucent golden-amber oil pool visible inside sump
    this.oilPoolMat = new THREE.MeshPhysicalMaterial({
      color: 0xe69c35,
      emissive: 0x5c3305,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.52,
      roughness: 0.14,
      metalness: 0.1,
    });
    const oil = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.34, 4.02), this.oilPoolMat);
    oil.position.set(0, -1.04, 0);
    g.add(oil);

    // Drain plug
    const plug = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 6), this.mats.bronze);
    plug.position.set(0, -1.28, 1.65);
    g.add(plug);

    this.moduleEdges.set('sump', [pEdges]);
    this._registerModule('sump', g);
  }

  _buildAccessories() {
    const g = new THREE.Group();

    // Central Front Cooling Fan (9 curved blades)
    const fan = new THREE.Group();
    fan.position.set(0, 0.05, 2.74);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 20), this.mats.accentCyan);
    hub.rotation.x = Math.PI / 2;
    fan.add(hub);

    const bladeGeo = new THREE.BoxGeometry(0.16, 0.62, 0.025);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const bWrap = new THREE.Group();
      bWrap.rotation.z = a;
      const blade = new THREE.Mesh(bladeGeo, this.mats.carbon);
      blade.position.y = 0.46;
      blade.rotation.y = 0.42; // Pitch angle
      bWrap.add(blade);
      fan.add(bWrap);
    }
    this.coolingFan = fan;
    g.add(fan);

    // Alternator assembly (left-lower front)
    const alt = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 20), this.mats.aluminum);
    alt.rotation.x = Math.PI / 2;
    alt.position.set(-1.12, 0.32, 2.38);
    g.add(alt);

    const altRotor = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.52, 8), this.mats.bronze);
    altRotor.rotation.x = Math.PI / 2;
    altRotor.position.set(-1.12, 0.32, 2.38);
    this.altRotor = altRotor;
    g.add(altRotor);

    // Oil Filter Canister (right-lower front)
    const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.54, 20), this.mats.oilFilter);
    filter.position.set(1.12, -0.18, 2.25);
    filter.rotation.z = -0.32;
    g.add(filter);

    const filterRim = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.014, 8, 20), this.mats.accentCyan);
    filterRim.rotation.x = Math.PI / 2;
    filterRim.position.set(1.04, 0.08, 2.25);
    filterRim.rotation.y = 0.32;
    g.add(filterRim);

    this._registerModule('auxiliary', g);
  }

  setExplode(value) {
    this.explodeTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  setRPM(rpm) {
    this.rpm = THREE.MathUtils.clamp(rpm, 0, 8200);
  }

  setThrottle(t) {
    this.throttle = THREE.MathUtils.clamp(t, 0, 1);
  }

  setFuelProfile(profile) {
    this.fuelFlameHex = profile.flameHex;
    this.fuelSparkHex = profile.sparkHex;
    this.exhaustGlowMul = profile.exhaustGlow;
    for (const c of this.cylinderActors) {
      c.flameMat.color.setHex(profile.flameHex);
      c.sparkMat.color.setHex(profile.sparkHex);
      c.sparkFlashMat.color.setHex(profile.sparkHex);
    }
    this.coreGlowLight.color.setHex(profile.flameHex);
  }

  setCutaway(enabled) {
    this.cutaway = Boolean(enabled);
    for (const mesh of this.blockOuterMats) {
      if (mesh.material === this.mats.blockGlass || mesh.material === this.mats.blockSolid) {
        mesh.material = this.cutaway ? this.mats.blockGlass : this.mats.blockSolid;
      } else {
        mesh.material.opacity = this.cutaway ? 0.42 : 0.94;
        mesh.material.transparent = this.cutaway;
      }
    }
  }

  setAutoOrbit(enabled) {
    this.autoOrbit = Boolean(enabled);
  }

  setSlowMo(enabled) {
    this.slowMo = Boolean(enabled);
  }

  setSelectedModule(id) {
    this.selectedId = id;
    for (const [mid, edges] of this.moduleEdges.entries()) {
      for (const e of edges) {
        e.material = mid === id ? this.mats.edgeCyan : this.mats.edgeSoft;
      }
    }
  }

  flyToPreset(key) {
    const preset = VIEW_PRESETS[key] || VIEW_PRESETS.orbit;
    this.camLerp = {
      pos: new THREE.Vector3(...preset.pos),
      target: new THREE.Vector3(...preset.target),
    };
  }

  focusModule(id) {
    const meta = ENGINE_MODULES.find((m) => m.id === id);
    if (!meta) return;
    const grp = this.moduleGroups.get(id);
    const offset = grp ? grp.userData.explode.clone().multiplyScalar(this.explodeCurrent) : new THREE.Vector3();
    this.camLerp = {
      pos: new THREE.Vector3(...meta.focusPos).add(offset),
      target: new THREE.Vector3(...meta.focusTarget).add(offset),
    };
  }

  _handleClick(e) {
    const dx = e.clientX - this.downPos.x;
    const dy = e.clientY - this.downPos.y;
    if (dx * dx + dy * dy > 36) return; // Ignore drags

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.engineRoot.children, true);
    for (const h of hits) {
      if (h.object.userData && h.object.userData.moduleId) {
        this.onSelectModule(h.object.userData.moduleId);
        return;
      }
    }
  }

  getCalloutProjections() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const out = [];
    const v = new THREE.Vector3();
    for (const meta of ENGINE_MODULES) {
      const grp = this.moduleGroups.get(meta.id);
      if (!grp) continue;
      v.copy(grp.userData.anchor).add(grp.position).add(this.engineRoot.position);
      v.project(this.camera);
      const visible = v.z > -1 && v.z < 1;
      out.push({
        id: meta.id,
        num: meta.num,
        name: meta.name,
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        visible,
      });
    }
    return out;
  }

  captureSnapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  update(dt) {
    // 1. Smoothly interpolate exploded state
    this.explodeCurrent += (this.explodeTarget - this.explodeCurrent) * Math.min(1, dt * 6.5);
    for (const [, grp] of this.moduleGroups.entries()) {
      grp.position.copy(grp.userData.basePos).addScaledVector(grp.userData.explode, this.explodeCurrent);
    }

    // 2. Smooth visual crankshaft angular speed (scaled gracefully so 4-stroke cycle is legible!)
    const timeScale = this.slowMo ? 0.14 : 1.0;
    const visualOmega = this.rpm <= 0 ? 0 : (0.9 + (this.rpm / 8200) * 10.5) * timeScale;
    this.crankAngle = (this.crankAngle + visualOmega * dt) % (Math.PI * 4);

    // Reference angle (degrees 0..720) where Cylinder 1 reaches TDC firing
    const thetaRefDeg = (((this.crankAngle + Math.PI / 4) * 180) / Math.PI) % 720;

    // Crankshaft & Flywheel
    if (this.crankshaftGroup) this.crankshaftGroup.rotation.z = -this.crankAngle;
    if (this.flywheelGroup) this.flywheelGroup.rotation.z = -this.crankAngle;

    // Camshafts (EXACT 0.5x crankshaft speed!)
    for (const c of this.camshafts) {
      c.grp.rotation.z = -this.crankAngle * 0.5;
    }

    // Pulleys & Accessories
    for (const p of this.pulleys) p.grp.rotation.z = -this.crankAngle * p.ratio;
    if (this.coolingFan) this.coolingFan.rotation.z -= visualOmega * 1.45 * dt;
    if (this.altRotor) this.altRotor.rotation.z -= visualOmega * 2.1 * dt;
    if (this.throttlePlate) {
      this.throttlePlate.rotation.x = Math.PI / 2 - this.throttle * (Math.PI * 0.46);
    }

    // Exact 90° V8 Slider-Crank Kinematics + 4-Stroke Valves + Spark/Combustion Glow
    let activeCyl = 1;
    let bestPulse = -1;
    for (const cyl of this.cylinderActors) {
      const alpha = this.crankAngle + cyl.throwPhase;
      const pinX = CRANK_R * Math.sin(alpha);
      const pinY = CRANK_R * Math.cos(alpha);

      const rel = alpha - cyl.bankAngle;
      const dPar = CRANK_R * Math.cos(rel);
      const dPerp = CRANK_R * Math.sin(rel);
      const s = dPar + Math.sqrt(Math.max(0.01, ROD_L * ROD_L - dPerp * dPerp));

      const ux = Math.sin(cyl.bankAngle);
      const uy = Math.cos(cyl.bankAngle);
      const wristX = ux * s;
      const wristY = uy * s;

      // Update piston
      cyl.pistonGrp.position.x = wristX;
      cyl.pistonGrp.position.y = wristY;

      // Update connecting rod from crankpin to wrist pin
      cyl.rodGrp.position.x = pinX;
      cyl.rodGrp.position.y = pinY;
      cyl.rodGrp.rotation.z = Math.atan2(wristY - pinY, wristX - pinX) - Math.PI / 2;

      // 4-stroke phase relative to this cylinder's firing TDC (0..720°)
      const phaseDeg = (thetaRefDeg - cyl.fireDeg + 720) % 720;

      // Combustion flash (0..95° power stroke)
      const firingNow = this.rpm > 0 && phaseDeg < 95;
      const pulse = firingNow ? Math.pow(1 - phaseDeg / 95, 1.8) : 0;
      const flameIntensity = pulse * (0.45 + this.throttle * 0.55);
      cyl.flameMat.opacity = flameIntensity * 0.92;
      cyl.flame.position.x = ux * (s + PISTON_H * 0.5 + 0.14);
      cyl.flame.position.y = uy * (s + PISTON_H * 0.5 + 0.14);
      cyl.flame.scale.y = 0.65 + pulse * 0.9;

      // Spark arc right at ignition (0..22° or 708..720°)
      const sparkNow = this.rpm > 0 && (phaseDeg < 22 || phaseDeg > 708);
      cyl.sparkMat.opacity = sparkNow ? 1.0 : 0.16;
      cyl.sparkFlashMat.opacity = sparkNow ? 0.85 : 0;

      if (pulse > bestPulse) {
        bestPulse = pulse;
        activeCyl = cyl.cyl;
      }

      // Intake Valve lift (360°..540°)
      const inLift = phaseDeg > 360 && phaseDeg < 540
        ? Math.sin(((phaseDeg - 360) / 180) * Math.PI) * 0.095
        : 0;
      for (const v of cyl.intakeValves) {
        v.grp.position.y = v.baseY - inLift;
        v.spring.scale.y = 1 - inLift * 2.2;
      }

      // Exhaust Valve lift (180°..360°)
      const exLift = phaseDeg > 180 && phaseDeg < 360
        ? Math.sin(((phaseDeg - 180) / 180) * Math.PI) * 0.095
        : 0;
      for (const v of cyl.exhaustValves) {
        v.grp.position.y = v.baseY - exLift;
        v.spring.scale.y = 1 - exLift * 2.2;
      }
    }

    // Dynamic Exhaust Header thermal glow
    const heat = this.rpm <= 0 ? 0 : Math.pow((this.rpm / 8200) * (0.45 + 0.55 * this.throttle), 1.35) * this.exhaustGlowMul;
    for (const em of this.exhaustMats) {
      em.emissiveIntensity = 0.03 + heat * 1.15;
    }

    // Dynamic core light pulsing with combustion
    this.coreGlowLight.intensity = 0.5 + bestPulse * (1.2 + this.throttle * 1.5);

    // Subtle auto-orbit
    if (this.autoOrbit && !this.camLerp) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.24);
      this.camera.position.copy(this.controls.target).add(offset);
    }

    // Smooth camera preset / focus transition
    if (this.camLerp) {
      const k = Math.min(1, dt * 5.2);
      this.camera.position.lerp(this.camLerp.pos, k);
      this.controls.target.lerp(this.camLerp.target, k);
      if (this.camera.position.distanceTo(this.camLerp.pos) < 0.03) {
        this.camLerp = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    return { thetaRefDeg, activeCyl };
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}

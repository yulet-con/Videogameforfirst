import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  EXIT_GATE_POS,
  HAZARD_WIRES,
  INITIAL_LASERS,
  OBSTACLES,
  ROOM_OBJECTIVES,
  SEARCHLIGHTS,
  ZONES,
} from './prisonMap.ts';
import { createPrisonTextures, type PrisonTextures } from './textures.ts';
import {
  createCharacterRig,
  createExitGate,
  createMasterKeyMesh,
  createWatchtower,
  type CharacterRig,
  type ExitGateRefs,
} from './models.ts';
import { GamepadController } from './gamepad.ts';
import type { ClientInput, MatchSnapshot, PlayerSnapshot, ZoneId } from './types.ts';

// Reusable module-scoped math helpers (zero GC inside render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _colorTmp = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export class PrisonScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: PrisonTextures;
  private isSoftwareGl: boolean;
  private frameId: number = 0;
  private disposed: boolean = false;
  private clock = new THREE.Clock();

  private playerRigs = new Map<string, { rig: CharacterRig; role: string; isCommander: boolean; animTime: number; displayX: number; displayY: number; displayZ: number; displayYaw: number }>();
  private coinMeshes = new Map<string, THREE.Mesh>();
  private laserMeshes = new Map<string, { beam: THREE.Mesh; glow: THREE.Mesh }>();
  private searchlightSpots = new Map<string, { ground: THREE.Mesh; cone: THREE.Mesh }>();
  private zoneBeacons = new Map<ZoneId, { ring: THREE.Mesh; beam: THREE.Mesh }>();
  private objectiveMeshes = new Map<string, { screen: THREE.Mesh; ring: THREE.Mesh; beam: THREE.Mesh }>();
  private masterKeyGroup: THREE.Group;
  private exitGate: ExitGateRefs;
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  private coinGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.12, 16);
  private coinMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
    emissiveIntensity: 0.4,
    roughness: 0.2,
    metalness: 0.92,
  });
  private particleMats = new Map<number, THREE.MeshBasicMaterial>();

  // Dynamic runtime state synced from React/WebSocket
  private snapshot: MatchSnapshot | null = null;
  private localPlayerId: string | null = null;
  private onInputCallback: (input: ClientInput) => void;
  private onQuickAction: (action: 'emp' | 'cutter' | 'stealth' | 'boost' | 'medkit' | 'shop') => void;
  private onStepSound: () => void;
  private gamepad: GamepadController;

  // Camera & Input state
  private keys = new Set<string>();
  private camYaw: number = 0; // looking North (-Z) from Celdas straight toward Patio & Exit Gate
  private camPitch: number = 0.34;
  private isPointerDown: boolean = false;
  private lastPointerX: number = 0;
  private lastPointerY: number = 0;
  private touchMoveX: number = 0;
  private touchMoveZ: number = 0;
  private touchSprint: boolean = false;
  private pendingAttack: boolean = false;
  private pendingJump: boolean = false;
  private crouchToggled: boolean = false;
  private lastInputSentAt: number = 0;
  private stepTimer: number = 0;
  private orbitAngle: number = 0.5;
  private gateOpenAnim: number = 0;

  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundContextLost: (e: Event) => void;

  constructor(
    container: HTMLElement,
    onInput: (input: ClientInput) => void,
    onQuickAction: (action: 'emp' | 'cutter' | 'stealth' | 'boost' | 'medkit' | 'shop') => void,
    onStepSound: () => void,
    onGamepadChange?: (name: string | null) => void
  ) {
    this.container = container;
    this.onInputCallback = onInput;
    this.onQuickAction = onQuickAction;
    this.onStepSound = onStepSound;
    this.gamepad = new GamepadController((name) => onGamepadChange?.(name));
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Scene & dusk penitentiary atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x162030);
    this.scene.fog = new THREE.FogExp2(0x162030, 0.0115);

    // Studio RoomEnvironment PMREM reflections for metals & brass key
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      240
    );
    this.camera.position.set(22, 26, 40);

    // Textures
    this.textures = createPrisonTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Build lighting & environment
    this.setupLighting();
    const { masterKey, exitGate } = this.buildWorld();
    this.masterKeyGroup = masterKey;
    this.exitGate = exitGate;

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.boundResize = () => this.onResize();
    this.boundKeyDown = (e) => this.onKeyDown(e);
    this.boundKeyUp = (e) => this.onKeyUp(e);
    this.boundPointerDown = (e) => this.onPointerDown(e);
    this.boundPointerMove = (e) => this.onPointerMove(e);
    this.boundPointerUp = () => this.onPointerUp();
    this.boundContextLost = (e) => e.preventDefault();

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);

    this.clock.start();
    this.tick();
  }

  private setupLighting() {
    // Cool dusk sky vs warm concrete bounce
    const hemi = new THREE.HemisphereLight(0x8bb4e8, 0x3b352c, 0.95);
    this.scene.add(hemi);

    // Warm sodium/sunset key directional light casting shadows
    const keyLight = new THREE.DirectionalLight(0xffdfb0, 1.85);
    keyLight.position.set(32, 48, 28);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 140;
    const d = 52;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.scene.add(keyLight);

    // Subtle cool rim fill from opposite side (North-West)
    const rim = new THREE.DirectionalLight(0x6fa8ff, 0.65);
    rim.position.set(-40, 26, -38);
    this.scene.add(rim);

    // Local warm practical lights for atmosphere in key wings
    const lights: [number, number, number, number, number][] = [
      [0, 11, 0, 0xffcc66, 22],     // Watchtower courtyard glow
      [0, 6.5, 29, 0xffb366, 16],   // Cell Block amber strip
      [-29, 6.5, 0, 0x93e2d5, 14],  // Comedor cool fluorescent
      [29, 6.5, 0, 0xf5b971, 14],   // Taller warm industrial
      [0, 6.5, -26, 0xf87171, 16],  // Seguridad red tension light
    ];
    for (const [lx, ly, lz, col, intensity] of lights) {
      const pl = new THREE.PointLight(col, intensity, 42, 1.5);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
    }
  }

  private buildWorld() {
    // Extended outdoor terrain reaching horizon fog
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({ color: 0x222831, roughness: 0.96, metalness: 0.02 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Distinct floor slabs per prison zone (offset >= 0.02 to prevent Z-fighting)
    const floorDefs: { x: number; z: number; w: number; d: number; tex: THREE.CanvasTexture; rough: number }[] = [
      { x: 0, z: 28, w: 50, d: 26, tex: this.textures.concreteFloor, rough: 0.85 },   // Celdas
      { x: 0, z: 0, w: 36, d: 32, tex: this.textures.yardAsphalt, rough: 0.92 },      // Patio
      { x: -29, z: 0, w: 24, d: 32, tex: this.textures.cafeteriaTile, rough: 0.65 },  // Comedor
      { x: 29, z: 0, w: 24, d: 32, tex: this.textures.concreteFloor, rough: 0.82 },   // Taller
      { x: 0, z: -26, w: 64, d: 20, tex: this.textures.securityFloor, rough: 0.55 },  // Seguridad
      { x: 0, z: -41, w: 14, d: 10, tex: this.textures.yardAsphalt, rough: 0.88 },    // Exit apron
    ];
    for (const f of floorDefs) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(f.w, f.d),
        new THREE.MeshStandardMaterial({ map: f.tex, roughness: f.rough, metalness: 0.08 })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(f.x, 0.0, f.z);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Shared PBR Materials
    const wallMat = new THREE.MeshStandardMaterial({ map: this.textures.cinderblock, roughness: 0.88, metalness: 0.05 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x525b68, roughness: 0.85, metalness: 0.08 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a4350, roughness: 0.32, metalness: 0.85 });
    const hazardMat = new THREE.MeshStandardMaterial({ map: this.textures.hazardStripe, roughness: 0.65, metalness: 0.15 });
    const crateMat = new THREE.MeshStandardMaterial({ map: this.textures.woodCrate, roughness: 0.82, metalness: 0.04 });
    const tableMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.45 });
    const consoleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.65 });
    const machineMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.72 });

    // Build all shared obstacles
    for (const ob of OBSTACLES) {
      if (ob.kind === 'bars' || ob.kind === 'fence') {
        // Composite iron bar divider
        const grp = new THREE.Group();
        grp.position.set(ob.x, 0, ob.z);
        const topRail = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.24, ob.d * 0.45), steelMat);
        topRail.position.y = ob.h - 0.12;
        const botRail = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.26, ob.d * 0.45), steelMat);
        botRail.position.y = 0.13;
        const midRail = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.16, ob.d * 0.35), steelMat);
        midRail.position.y = ob.h * 0.5;
        grp.add(topRail, botRail, midRail);

        const isAlongX = ob.w >= ob.d;
        const length = isAlongX ? ob.w : ob.d;
        const numBars = Math.max(3, Math.floor(length / 0.85));
        const barGeo = new THREE.CylinderGeometry(0.055, 0.055, ob.h, 6);
        for (let i = 0; i <= numBars; i++) {
          const t = -length / 2 + (length * i) / numBars;
          const bar = new THREE.Mesh(barGeo, steelMat);
          bar.position.set(isAlongX ? t : 0, ob.h / 2, isAlongX ? 0 : t);
          bar.castShadow = !this.isSoftwareGl;
          grp.add(bar);
        }
        this.scene.add(grp);
      } else if (ob.kind === 'bunk') {
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.15, ob.d), steelMat);
        frame.position.y = 0.65;
        const frameTop = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.15, ob.d), steelMat);
        frameTop.position.y = 1.95;
        const mattMat = new THREE.MeshStandardMaterial({ color: 0x3b4e66, roughness: 0.92 });
        const m1 = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.9, 0.2, ob.d * 0.92), mattMat);
        m1.position.y = 0.8;
        const m2 = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.9, 0.2, ob.d * 0.92), mattMat);
        m2.position.y = 2.1;
        g.add(frame, frameTop, m1, m2);
        for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, ob.h, 0.14), steelMat);
          post.position.set(px * (ob.w / 2 - 0.1), ob.h / 2, pz * (ob.d / 2 - 0.1));
          g.add(post);
        }
        this.scene.add(g);
      } else if (ob.kind === 'table') {
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const top = new THREE.Mesh(new THREE.BoxGeometry(ob.w, 0.16, ob.d * 0.68), tableMat);
        top.position.y = ob.h - 0.08;
        top.castShadow = true;
        top.receiveShadow = true;
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.92, 0.1, 0.42), steelMat);
        b1.position.set(0, 0.52, -ob.d * 0.42);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(ob.w * 0.92, 0.1, 0.42), steelMat);
        b2.position.set(0, 0.52, ob.d * 0.42);
        const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, ob.h - 0.1, ob.d * 0.85), steelMat);
        legL.position.set(-ob.w * 0.36, (ob.h - 0.1) / 2, 0);
        const legR = new THREE.Mesh(new THREE.BoxGeometry(0.24, ob.h - 0.1, ob.d * 0.85), steelMat);
        legR.position.set(ob.w * 0.36, (ob.h - 0.1) / 2, 0);
        g.add(top, b1, b2, legL, legR);
        this.scene.add(g);
      } else if (ob.kind === 'console') {
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const base = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), consoleMat);
        base.position.y = ob.h / 2;
        base.castShadow = true;
        g.add(base);
        const scrMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const scrCount = Math.max(2, Math.floor(Math.max(ob.w, ob.d) / 2.2));
        for (let i = 0; i < scrCount; i++) {
          const t = (i / (scrCount - 1) - 0.5) * (Math.max(ob.w, ob.d) * 0.72);
          const scr = new THREE.Mesh(new THREE.BoxGeometry(ob.w >= ob.d ? 1.1 : 0.25, 0.55, ob.w >= ob.d ? 0.25 : 1.1), scrMat);
          scr.position.set(ob.w >= ob.d ? t : 0, ob.h + 0.32, ob.w >= ob.d ? 0 : t);
          g.add(scr);
        }
        this.scene.add(g);
      } else if (ob.kind === 'machine') {
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const body = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), machineMat);
        body.position.y = ob.h / 2;
        body.castShadow = true;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.08, 0.26, ob.d + 0.08), hazardMat);
        stripe.position.y = 0.5;
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.22, 16), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 }));
        drum.rotation.z = Math.PI / 2;
        drum.position.set(-ob.w / 2 - 0.05, ob.h * 0.55, 0);
        g.add(body, stripe, drum);
        this.scene.add(g);
      } else if (ob.kind === 'barrier') {
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const block = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), concreteMat);
        block.position.y = ob.h / 2;
        block.castShadow = true;
        block.receiveShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.05, 0.22, ob.d + 0.05), hazardMat);
        top.position.y = ob.h - 0.1;
        g.add(block, top);
        this.scene.add(g);
      } else if (ob.kind === 'locker') {
        // Tall steel locker bank for hiding behind
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(ob.w, ob.h, ob.d),
          new THREE.MeshStandardMaterial({ color: 0x3b4958, roughness: 0.42, metalness: 0.68 })
        );
        body.position.y = ob.h / 2;
        body.castShadow = !this.isSoftwareGl;
        body.receiveShadow = true;
        g.add(body);
        // Locker door vents & trim
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.8 });
        const topCap = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.08, 0.14, ob.d + 0.08), trimMat);
        topCap.position.y = ob.h - 0.05;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.04, 0.12, ob.d + 0.04), hazardMat);
        stripe.position.y = 0.24;
        g.add(topCap, stripe);
        this.scene.add(g);
      } else if (ob.kind === 'barrel') {
        // Cluster of industrial barrels for cover
        const g = new THREE.Group();
        g.position.set(ob.x, 0, ob.z);
        const drumMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.48, metalness: 0.55 });
        const rimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.85 });
        const positions: [number, number, number][] = [[-0.42, 0.8, -0.35], [0.42, 0.8, -0.25], [0, 0.8, 0.42]];
        for (const [bx, by, bz] of positions) {
          const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, ob.h * 0.9, 12), drumMat);
          drum.position.set(bx, by, bz);
          drum.castShadow = !this.isSoftwareGl;
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.04, 6, 12), rimMat);
          rim.rotation.x = Math.PI / 2;
          rim.position.set(bx, ob.h * 0.65, bz);
          g.add(drum, rim);
        }
        this.scene.add(g);
      } else {
        const mat =
          ob.kind === 'crate'
            ? crateMat
            : ob.kind === 'tower_leg'
              ? steelMat
              : ob.kind === 'pillar' || ob.kind === 'gate_post'
                ? concreteMat
                : wallMat;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(ob.w, ob.h, ob.d), mat);
        mesh.position.set(ob.x, ob.h / 2, ob.z);
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = true;
        this.scene.add(mesh);

        // Add subtle concrete coping cap on perimeter walls
        if (ob.kind === 'wall' && ob.h >= 6) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(ob.w + 0.25, 0.28, ob.d + 0.25), concreteMat);
          cap.position.set(ob.x, ob.h + 0.14, ob.z);
          this.scene.add(cap);
        }
      }
    }

    // Central Watchtower
    this.scene.add(createWatchtower(steelMat, concreteMat, hazardMat));

    // Exit Gate at North end
    const exitGate = createExitGate(steelMat, concreteMat, hazardMat);
    this.scene.add(exitGate.group);

    // Master Key 3D pickup
    const masterKey = createMasterKeyMesh();
    masterKey.position.set(0, 1.3, -20);
    masterKey.visible = false;
    this.scene.add(masterKey);

    // Interactive Room Objectives (one glowing terminal per room)
    for (const obj of ROOM_OBJECTIVES) {
      const grp = new THREE.Group();
      grp.position.set(obj.x, 0, obj.z);
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.65), consoleMat);
      stand.position.y = 0.68;
      stand.castShadow = !this.isSoftwareGl;
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.76, 0.55, 0.72),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      screen.position.y = 1.48;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.5, 2.85, 32),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.35, 9.5, 10, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.y = 4.75;
      grp.add(stand, screen, ring, beam);
      this.scene.add(grp);
      this.objectiveMeshes.set(obj.id, { screen, ring, beam });
    }

    // Hazard barbed-wire patches
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.8 });
    for (const w of HAZARD_WIRES) {
      const grp = new THREE.Group();
      grp.position.set(w.x, 0, w.z);
      const base = new THREE.Mesh(
        new THREE.PlaneGeometry(w.w, w.d),
        new THREE.MeshBasicMaterial({ map: this.textures.hazardStripe, polygonOffset: true, polygonOffsetFactor: -1 })
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = 0.03;
      grp.add(base);
      const coils = Math.max(3, Math.floor(Math.max(w.w, w.d) / 0.85));
      for (let i = 0; i < coils; i++) {
        const t = (i / (coils - 1) - 0.5) * Math.max(w.w, w.d) * 0.82;
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.035, 6, 12), wireMat);
        coil.position.set(w.w >= w.d ? t : 0, 0.34, w.w >= w.d ? 0 : t);
        coil.rotation.y = w.w >= w.d ? Math.PI / 2 : 0;
        grp.add(coil);
      }
      this.scene.add(grp);
    }

    // Cycling Laser Gates (supports both X-axis and Z-axis doorways!)
    for (const laser of INITIAL_LASERS) {
      const grp = new THREE.Group();
      grp.position.set(laser.x, 0, laser.z);
      if (laser.axis === 'z') {
        grp.rotation.y = Math.PI / 2;
      }
      const span = laser.axis === 'x' ? laser.w : laser.d;
      // Emitter side pylons
      const pylonGeo = new THREE.BoxGeometry(0.45, 3.2, 0.65);
      const pL = new THREE.Mesh(pylonGeo, hazardMat);
      pL.position.set(-span / 2, 1.6, 0);
      const pR = new THREE.Mesh(pylonGeo, hazardMat);
      pR.position.set(span / 2, 1.6, 0);
      grp.add(pL, pR);

      // Horizontal laser beams group
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(span - 0.3, 2.2, 0.08),
        new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.42, depthWrite: false })
      );
      beam.position.y = 1.5;

      const glow = new THREE.Mesh(
        new THREE.BoxGeometry(span - 0.3, 0.14, 0.14),
        new THREE.MeshBasicMaterial({ color: 0xff8899 })
      );
      glow.position.y = 1.4;
      const glow2 = glow.clone();
      glow2.position.y = 0.7;
      const glow3 = glow.clone();
      glow3.position.y = 2.1;
      beam.add(glow2, glow3);

      grp.add(beam, glow);
      this.scene.add(grp);
      this.laserMeshes.set(laser.id, { beam, glow });
    }

    // Sweeping Watchtower Searchlights
    for (const s of SEARCHLIGHTS) {
      const ground = new THREE.Mesh(
        new THREE.CircleGeometry(s.radius, 28),
        new THREE.MeshBasicMaterial({
          color: 0xfef08a,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = 0.05;
      this.scene.add(ground);

      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, s.radius * 0.9, 10.5, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0.09,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      this.scene.add(cone);
      this.searchlightSpots.set(s.id, { ground, cone });
    }

    // Unvisited Zone navigation beacons (subtle ground rings + vertical guide light)
    for (const zone of ZONES) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 1.85, 32),
        new THREE.MeshBasicMaterial({ color: zone.color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(zone.beaconX, 0.06, zone.beaconZ);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.65, 11, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: zone.color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
      );
      beam.position.set(zone.beaconX, 5.5, zone.beaconZ);
      this.scene.add(ring, beam);
      this.zoneBeacons.set(zone.id, { ring, beam });
    }

    // Distant exterior industrial floodlight towers for environmental depth
    for (const [tx, tz] of [[-58, -55], [58, -55], [-58, 55], [58, 55]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 22, 8), steelMat);
      pole.position.set(tx, 11, tz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 1.4), new THREE.MeshBasicMaterial({ color: 0xffe4b5 }));
      head.position.set(tx, 22, tz);
      this.scene.add(pole, head);
    }

    return { masterKey, exitGate };
  }

  public updateSnapshot(snap: MatchSnapshot, localPlayerId: string | null) {
    this.snapshot = snap;
    this.localPlayerId = localPlayerId;

    // Sync coin meshes (reusing cached geometry & material)
    for (const c of snap.coins) {
      let m = this.coinMeshes.get(c.id);
      if (!m) {
        m = new THREE.Mesh(this.coinGeo, this.coinMat);
        m.rotation.z = Math.PI / 2;
        m.position.set(c.x, 1.0, c.z);
        this.scene.add(m);
        this.coinMeshes.set(c.id, m);
      }
      if (m.visible && !c.active) {
        this.spawnBurst(c.x, 1.0, c.z, 0xfbbf24, 6);
      }
      m.visible = c.active;
    }

    // Sync player/bot rigs
    const seenPlayers = new Set<string>();
    for (const p of snap.players) {
      seenPlayers.add(p.id);
      let entry = this.playerRigs.get(p.id);
      if (!entry || entry.role !== p.role || entry.isCommander !== p.isCommander) {
        if (entry) {
          this.scene.remove(entry.rig.group);
        }
        const rig = createCharacterRig(p.role, p.isCommander, this.textures.contactShadow, p.id === localPlayerId);
        rig.group.position.set(p.x, p.y, p.z);
        this.scene.add(rig.group);
        entry = {
          rig,
          role: p.role,
          isCommander: p.isCommander,
          animTime: Math.random() * 10,
          displayX: p.x,
          displayY: p.y,
          displayZ: p.z,
          displayYaw: p.yaw,
        };
        this.playerRigs.set(p.id, entry);
      }
      entry.rig.group.visible = p.alive;
    }

    for (const [id, entry] of this.playerRigs) {
      if (!seenPlayers.has(id)) {
        this.scene.remove(entry.rig.group);
        this.playerRigs.delete(id);
      }
    }

    // Laser states (active = bright lethal red, warning = amber pre-warning flicker)
    for (const l of snap.lasers) {
      const m = this.laserMeshes.get(l.id);
      if (!m) continue;
      if (l.active) {
        m.beam.visible = true;
        m.glow.visible = true;
        const beamMat = m.beam.material as THREE.MeshBasicMaterial;
        beamMat.color.setHex(0xff1e42);
        beamMat.opacity = 0.56;
        (m.glow.material as THREE.MeshBasicMaterial).color.setHex(0xff7788);
      } else if (l.warning) {
        const blink = Math.floor(Date.now() / 110) % 2 === 0;
        m.beam.visible = blink;
        m.glow.visible = true;
        const beamMat = m.beam.material as THREE.MeshBasicMaterial;
        beamMat.color.setHex(0xf59e0b);
        beamMat.opacity = 0.24;
        (m.glow.material as THREE.MeshBasicMaterial).color.setHex(0xfde047);
      } else {
        m.beam.visible = false;
        m.glow.visible = false;
      }
    }

    // Zone beacons visibility based on local prisoner's unvisited zones
    const localPlayer = snap.players.find((p) => p.id === localPlayerId);
    for (const [zId, beacon] of this.zoneBeacons) {
      const show =
        snap.phase === 'playing' &&
        localPlayer &&
        localPlayer.role === 'prisoner' &&
        !localPlayer.visitedZones.includes(zId);
      beacon.ring.visible = Boolean(show);
      beacon.beam.visible = Boolean(show);
    }

    // Room Objectives visual completion states
    for (const obj of snap.roomObjectives) {
      const pair = this.objectiveMeshes.get(obj.id);
      if (!pair) continue;
      const col = obj.completed ? 0x22c55e : obj.progress > 0 ? 0xfbbf24 : 0x38bdf8;
      (pair.screen.material as THREE.MeshBasicMaterial).color.setHex(col);
      (pair.ring.material as THREE.MeshBasicMaterial).color.setHex(col);
      pair.beam.visible = !obj.completed;
      (pair.beam.material as THREE.MeshBasicMaterial).color.setHex(col);
    }

    // Master Key visibility & placement
    if (snap.key.status === 'dropped') {
      this.masterKeyGroup.visible = true;
      this.masterKeyGroup.position.set(snap.key.x, 1.35, snap.key.z);
    } else {
      this.masterKeyGroup.visible = false;
    }
  }

  public spawnBurst(x: number, y: number, z: number, color: number, count: number = 10) {
    let mat = this.particleMats.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color });
      this.particleMats.set(color, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 4.5;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 2.5 + Math.random() * 4.0,
        vz: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  public setTouchControls(moveX: number, moveZ: number, sprint: boolean) {
    this.touchMoveX = moveX;
    this.touchMoveZ = moveZ;
    this.touchSprint = sprint;
  }

  public triggerAttack() {
    this.pendingAttack = true;
  }

  public triggerJump() {
    this.pendingJump = true;
  }

  public toggleCrouch() {
    this.crouchToggled = !this.crouchToggled;
  }

  public resetCameraBehindLocal(role?: string) {
    this.camYaw = role === 'police' ? Math.PI : 0;
    this.camPitch = 0.34;
    this.crouchToggled = false;
  }

  public rumble(strong: number = 0.45, weak: number = 0.3, duration: number = 120) {
    this.gamepad.rumble(strong, weak, duration);
  }

  private onResize() {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onKeyDown(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    this.keys.add(code);

    if (code === 'Space') {
      e.preventDefault();
      this.pendingJump = true;
    } else if (code === 'KeyF') {
      this.pendingAttack = true;
    } else if (code === 'KeyE') {
      this.onQuickAction('emp');
    } else if (code === 'Digit1') {
      this.onQuickAction('cutter');
    } else if (code === 'KeyQ') {
      this.onQuickAction('stealth');
    } else if (code === 'Digit2') {
      this.onQuickAction('boost');
    } else if (code === 'KeyR') {
      this.onQuickAction('medkit');
    } else if (code === 'KeyB') {
      this.onQuickAction('shop');
    } else if (code === 'KeyC' || code === 'ControlLeft' || code === 'ControlRight') {
      this.crouchToggled = !this.crouchToggled;
    }
  }

  private onKeyUp(e: KeyboardEvent) {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button === 0) {
      this.isPointerDown = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    }
  }

  private onPointerMove(e: PointerEvent) {
    if (!this.isPointerDown && document.pointerLockElement !== this.renderer.domElement) return;
    const dx = document.pointerLockElement === this.renderer.domElement ? e.movementX : e.clientX - this.lastPointerX;
    const dy = document.pointerLockElement === this.renderer.domElement ? e.movementY : e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.004, 0.14, 0.92);
  }

  private onPointerUp() {
    this.isPointerDown = false;
  }

  private emitInputIfNeeded(now: number, dt: number) {
    const gp = this.gamepad.poll();
    if (gp.shopPressed) this.onQuickAction('shop');

    if (!this.snapshot || this.snapshot.phase !== 'playing') return;
    const localPlayer = this.snapshot.players.find((p) => p.id === this.localPlayerId);
    if (!localPlayer || !localPlayer.alive) return;

    // Gamepad quick actions & combat triggers
    if (gp.jumpPressed) this.pendingJump = true;
    if (gp.attackPressed) this.pendingAttack = true;
    if (gp.crouchPressed) this.crouchToggled = !this.crouchToggled;
    if (gp.empPressed) this.onQuickAction('emp');
    if (gp.cutterPressed) this.onQuickAction('cutter');
    if (gp.stealthPressed) this.onQuickAction('stealth');
    if (gp.boostPressed) this.onQuickAction('boost');
    if (gp.medkitPressed) this.onQuickAction('medkit');

    let rawX = this.touchMoveX + gp.moveX;
    let rawZ = this.touchMoveZ + gp.moveZ;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) rawZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) rawZ += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rawX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rawX += 1;

    // Camera rotation via right stick or J/L
    if (this.keys.has('KeyJ')) this.camYaw += dt * 2.2;
    if (this.keys.has('KeyL')) this.camYaw -= dt * 2.2;
    if (Math.abs(gp.camX) > 0) this.camYaw -= gp.camX * dt * 2.8;
    if (Math.abs(gp.camY) > 0) {
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + gp.camY * dt * 1.9, 0.14, 0.92);
    }

    // Transform local move vector relative to camera yaw
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const fwdX = sinY;
    const fwdZ = cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const moveX = rightX * rawX + fwdX * rawZ;
    const moveZ = rightZ * rawX + fwdZ * rawZ;
    const len = Math.hypot(moveX, moveZ);
    const normX = len > 1 ? moveX / len : moveX;
    const normZ = len > 1 ? moveZ / len : moveZ;

    // Face movement direction smoothly, or camera forward when standing
    const faceYaw = len > 0.15 ? Math.atan2(normX, normZ) : Math.atan2(-sinY, -cosY);
    const isSprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint || gp.sprint) && !this.crouchToggled;
    // Standing up automatically if player sprints
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || gp.sprint) {
      this.crouchToggled = false;
    }

    if (len > 0.15 && localPlayer.y <= 0.05 && !this.crouchToggled) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.stepTimer = isSprinting ? 0.27 : 0.38;
        this.onStepSound();
      }
    }

    if (now - this.lastInputSentAt >= 42 || this.pendingAttack || this.pendingJump) {
      this.lastInputSentAt = now;
      this.onInputCallback({
        moveX: normX,
        moveZ: normZ,
        yaw: faceYaw,
        sprint: isSprinting,
        crouching: this.crouchToggled,
        jump: this.pendingJump,
        attack: this.pendingAttack,
      });
      this.pendingAttack = false;
      this.pendingJump = false;
    }
  }

  private animate(dt: number, elapsed: number, now: number) {
    // Rotate coins
    for (const coin of this.coinMeshes.values()) {
      if (!coin.visible) continue;
      coin.rotation.y += dt * 2.6;
      coin.position.y = 0.95 + Math.sin(elapsed * 3.5 + coin.position.x) * 0.15;
    }

    // Rotate master key & beacon
    if (this.masterKeyGroup.visible) {
      this.masterKeyGroup.rotation.y += dt * 1.8;
      this.masterKeyGroup.position.y = 1.45 + Math.sin(elapsed * 3.2) * 0.22;
    }

    // Animate Exit Gate doors & lock indicator lights
    const gateTarget = this.snapshot?.gateOpen ? 1 : 0;
    this.gateOpenAnim = THREE.MathUtils.damp(this.gateOpenAnim, gateTarget, 3.5, dt);
    this.exitGate.doorLeft.position.x = -2.55 - this.gateOpenAnim * 4.4;
    this.exitGate.doorRight.position.x = 2.55 + this.gateOpenAnim * 4.4;
    const lampCol = this.snapshot?.gateOpen ? 0x22c55e : 0xef4444;
    (this.exitGate.lampLeft.material as THREE.MeshBasicMaterial).color.setHex(lampCol);
    (this.exitGate.lampRight.material as THREE.MeshBasicMaterial).color.setHex(lampCol);
    (this.exitGate.beacon.material as THREE.MeshBasicMaterial).opacity = this.snapshot?.gateOpen ? 0.24 : 0.0;

    // Update Watchtower Searchlights
    if (this.snapshot) {
      for (const s of this.snapshot.searchlights) {
        const pair = this.searchlightSpots.get(s.id);
        if (!pair) continue;
        pair.ground.position.set(s.spotX, 0.05, s.spotZ);
        // Position volumetric cone between watchtower deck (0,9.5,0) and ground spot
        _vecA.set(0, 9.5, 0);
        _vecB.set(s.spotX, 0, s.spotZ);
        pair.cone.position.lerpVectors(_vecA, _vecB, 0.5);
        pair.cone.lookAt(_vecB);
        pair.cone.rotateX(Math.PI / 2);
      }
    }

    // Animate player & bot characters
    if (this.snapshot) {
      const serverNow = this.snapshot.serverTime || now;
      for (const p of this.snapshot.players) {
        const entry = this.playerRigs.get(p.id);
        if (!entry || !p.alive) continue;

        entry.displayX = THREE.MathUtils.damp(entry.displayX, p.x, 12, dt);
        entry.displayY = THREE.MathUtils.damp(entry.displayY, p.y, 16, dt);
        entry.displayZ = THREE.MathUtils.damp(entry.displayZ, p.z, 12, dt);

        // Shortest-angle yaw damping
        let diff = p.yaw - entry.displayYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        entry.displayYaw += diff * Math.min(1, dt * 14);

        const rig = entry.rig;
        rig.group.position.set(entry.displayX, entry.displayY, entry.displayZ);
        rig.group.rotation.y = entry.displayYaw;
        rig.shadowDisc.position.y = 0.03 - entry.displayY;

        // Walk/run swing cycle
        const moveRatio = Math.min(1, p.speed / 6.5);
        if (moveRatio > 0.08) {
          entry.animTime += dt * (7 + moveRatio * 6);
          const swing = Math.sin(entry.animTime) * 0.62 * moveRatio;
          rig.leftLeg.rotation.x = swing;
          rig.rightLeg.rotation.x = -swing;
          rig.leftArm.rotation.x = -swing * 0.85;
          rig.rightArm.rotation.x = swing * 0.55;
          rig.bodyGroup.position.y = Math.abs(Math.sin(entry.animTime)) * 0.09 * moveRatio;
        } else {
          rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, 0, 10, dt);
          rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, 0, 10, dt);
          rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0, 10, dt);
          rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, 0, 10, dt);
          rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, 0, 10, dt);
        }

        // Smooth crouch squat animation
        const targetScaleY = p.crouching ? 0.64 : 1.0;
        rig.bodyGroup.scale.y = THREE.MathUtils.damp(rig.bodyGroup.scale.y, targetScaleY, 12, dt);

        // Melee swing slash override
        if (p.attackAnim > 0) {
          const swingAmt = Math.sin((p.attackAnim / 0.28) * Math.PI);
          rig.rightArm.rotation.x = -1.45 * swingAmt;
        }

        // Stealth transparency, shield, stun, commander halo
        const isStealth = serverNow < p.stealthUntil;
        for (const mat of rig.hitMaterials) {
          mat.transparent = isStealth;
          mat.opacity = isStealth ? 0.35 : 1.0;
          const baseHex = rig.baseColors.get(mat);
          if (baseHex !== undefined) {
            _colorTmp.setHex(baseHex);
            if (p.detectedByLight) {
              _colorTmp.lerp(new THREE.Color(0xfef08a), 0.28);
            }
            mat.color.copy(_colorTmp);
          }
        }
        rig.shieldRing.visible = p.shield > 0;
        rig.stunHalo.visible = serverNow < p.stunnedUntil;
        if (rig.stunHalo.visible) rig.stunHalo.rotation.z += dt * 6;
        if (rig.commanderHalo) {
          rig.commanderHalo.visible = p.isCommander && p.role === 'police';
          rig.commanderHalo.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.08);
        }
        rig.keyIndicator.visible = p.hasKey;
        if (p.hasKey) {
          rig.keyIndicator.rotation.z += dt * 3;
          rig.keyIndicator.position.y = 2.9 + Math.sin(elapsed * 4) * 0.1;
        }

        // Weapon level visual size boost
        rig.weaponMesh.scale.setScalar(1 + (p.weaponLevel - 1) * 0.22);

        // World HP bar faces camera
        if (rig.hpBarGroup.visible) {
          rig.hpBarGroup.quaternion.copy(this.camera.quaternion);
          const ratio = Math.max(0.01, p.hp / Math.max(1, p.maxHp));
          rig.hpFill.scale.x = ratio;
        }
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= 12 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      pt.mesh.scale.setScalar(pt.life / pt.maxLife);
    }

    // Camera choreography: live orbiting prison flyover on lobby/title, smooth chase cam in play
    const localPlayer = this.snapshot?.players.find((p) => p.id === this.localPlayerId);
    if (this.snapshot && this.snapshot.phase === 'playing' && localPlayer && localPlayer.alive) {
      const entry = this.playerRigs.get(localPlayer.id);
      const px = entry ? entry.displayX : localPlayer.x;
      const py = entry ? entry.displayY : localPlayer.y;
      const pz = entry ? entry.displayZ : localPlayer.z;

      const dist = 10.5;
      const height = 4.2 + Math.sin(this.camPitch) * 7.2;
      const horiz = Math.cos(this.camPitch) * dist;

      _vecA.set(px + Math.sin(this.camYaw) * horiz, py + height, pz + Math.cos(this.camYaw) * horiz);
      this.camera.position.lerp(_vecA, Math.min(1, dt * 10));
      _vecB.set(px, py + 1.85, pz);
      this.camera.lookAt(_vecB);

      // Subtle FOV kick when sprinting / adrenaline active
      const targetFov = this.snapshot.serverTime < localPlayer.boostUntil ? 74 : this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? 68 : 62;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // Cinematic orbit over the illuminated prison
      this.orbitAngle += dt * 0.14;
      const radius = 44;
      this.camera.position.set(Math.cos(this.orbitAngle) * radius, 25, Math.sin(this.orbitAngle) * radius - 4);
      this.camera.lookAt(0, 2.5, -4);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const dt = Math.min(0.08, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;
    const now = Date.now();

    this.emitInputIfNeeded(now, dt);
    this.animate(dt, elapsed, now);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.boundPointerDown);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.gamepad.dispose();
    this.textures.dispose();
    this.coinGeo.dispose();
    this.coinMat.dispose();
    this.particleGeo.dispose();
    for (const m of this.particleMats.values()) m.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

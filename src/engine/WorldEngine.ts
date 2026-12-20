import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  AtmosphereMode,
  BikeClass,
  BikeTelemetry,
  BiomeId,
  CameraMode,
  CustomizationState,
  GameSettings,
  InputState,
  RemoteRiderState,
  TimeTrialState,
  TrafficDensity,
} from '../types/game';
import { BIKES } from '../data/bikes';
import { TIME_TRIAL_TRACKS } from '../data/tracks';
import {
  getCityBuildings,
  getGroundInfo,
  getTerrainRoadPaths,
  getWorldTrees,
  WORLD_HALF_SIZE,
} from './worldTerrain';
import { createWorldTextures, drawCockpitDash, type WorldTextureSet } from './textures';
import {
  buildMotorcycleRig,
  buildTrafficCar,
  createRagdollRig,
  type BikeRig,
  type RagdollRig,
  type VehicleType,
} from './bikeBuilder';
import { MotorcyclePhysicsEngine, type TrafficCollider } from './physics';
import { ProceduralMotoAudio } from './audio';

// Reusable GC-free math helpers
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _dummy = new THREE.Object3D();

interface TrafficAgent {
  mesh: THREE.Group;
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  minBound: number;
  maxBound: number;
  radius: number;
}

interface AiMotoAgent {
  rig: BikeRig;
  axis: 'x' | 'z';
  laneCoord: number;
  pos: number;
  dir: 1 | -1;
  speed: number;
  minBound: number;
  maxBound: number;
  wheelSpin: number;
}

interface RemoteRiderVisual {
  id: string;
  bikeId: BikeClass;
  bodyColor: string;
  rimColor: string;
  rig: BikeRig;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetRoll: number;
  targetPitch: number;
  targetSteer: number;
  targetWheelSpin: number;
  labelSprite: THREE.Sprite;
}

interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: THREE.Color;
}

export interface EngineCallbacks {
  onTelemetry: (t: BikeTelemetry) => void;
  onTimeTrialUpdate: (tt: TimeTrialState) => void;
  onCheckpointHit: (lapFinishedMs: number | null, trackId: string) => void;
  onRemoteEmit: (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    roll: number;
    pitch: number;
    steer: number;
    speedKmh: number;
    rpm: number;
    gear: number;
    wheelSpin: number;
    crashed: boolean;
  }) => void;
  onContextLost?: () => void;
}

export class WorldEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: WorldTextureSet;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private buildingMaterials: THREE.MeshStandardMaterial[] = [];
  private lampBulbMat: THREE.MeshBasicMaterial | null = null;

  private physics: MotorcyclePhysicsEngine;
  public audio: ProceduralMotoAudio;

  private playerRig: BikeRig;
  private ragdoll: RagdollRig;
  private ragdollOrbitAngle = 0;

  private currentBikeId: BikeClass;
  private currentCustom: CustomizationState;
  private settings: GameSettings;
  private input: InputState;
  private callbacks: EngineCallbacks;

  private isPlaying = false;
  private isPaused = false;
  private frameId = 0;
  private lastTime = performance.now();
  private emitTimer = 0;
  private hudTimer = 0;
  private dashTimer = 0;
  private orbitAngle = 0.65;

  // Camera smoothing state
  private camPos = new THREE.Vector3(0, 3, 6);
  private camLook = new THREE.Vector3(0, 1, 0);
  private shakeIntensity = 0;

  // Dynamic traffic, AI moto bots & particles
  private trafficAgents: TrafficAgent[] = [];
  private trafficColliders: TrafficCollider[] = [];
  private trafficGroup = new THREE.Group();
  private aiMotos: AiMotoAgent[] = [];
  private aiMotoGroup = new THREE.Group();

  private dustParticles: ParticleItem[] = [];
  private dustMesh: THREE.InstancedMesh;
  private rainPoints: THREE.Points | null = null;

  // Remote multiplayer riders
  private remoteRiders = new Map<string, RemoteRiderVisual>();
  private remoteGroup = new THREE.Group();

  // Time trial gates
  private activeTrackId: string | null = null;
  private currentCpIndex = 0;
  private trialStartTime = 0;
  private lastLapMs: number | null = null;
  private bestLapMs: Record<string, number> = {};
  private gateGroup = new THREE.Group();
  private gateMeshes: THREE.Group[] = [];

  constructor(
    container: HTMLElement,
    initialCustom: CustomizationState,
    initialSettings: GameSettings,
    initialInput: InputState,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.currentBikeId = initialCustom.bikeId;
    this.currentCustom = { ...initialCustom };
    this.settings = { ...initialSettings };
    this.input = initialInput;
    this.callbacks = callbacks;

    // 1. Software WebGL detection (never uses userAgent)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Modern WebGLRenderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio, this.settings.graphicsQuality === 'high' ? 2 : 1.5),
    );
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    });

    // 3. Scene & Studio RoomEnvironment IBL
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      65,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.12,
      1600,
    );

    // 4. Outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4de, 2.0);
    this.sunLight.position.set(80, 120, 60);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 5. Procedural Textures, Physics (default city) & Audio
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createWorldTextures(maxAniso);
    this.textures.skyDay.mapping = THREE.EquirectangularReflectionMapping;
    this.textures.skySunset.mapping = THREE.EquirectangularReflectionMapping;
    this.textures.skyNight.mapping = THREE.EquirectangularReflectionMapping;

    this.physics = new MotorcyclePhysicsEngine('city');
    this.audio = new ProceduralMotoAudio();
    this.audio.setEnabled(this.settings.soundEnabled, this.settings.volume);

    // 6. Build huge 4km x 4km world
    this.buildOpenWorld();
    this.scene.add(this.trafficGroup);
    this.scene.add(this.aiMotoGroup);
    this.scene.add(this.remoteGroup);
    this.scene.add(this.gateGroup);

    // 7. Build pooled dirt/tire smoke particles
    const partGeo = new THREE.SphereGeometry(0.18, 6, 6);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
    });
    const maxPart = 160;
    this.dustMesh = new THREE.InstancedMesh(partGeo, partMat, maxPart);
    this.dustMesh.frustumCulled = false;
    for (let i = 0; i < maxPart; i++) {
      this.dustParticles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0x9a7b56),
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummy.matrix);
      this.dustMesh.setColorAt(i, this.dustParticles[i].color);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.dustMesh);

    // 8. Build player motorcycle + articulated ragdoll rig
    this.playerRig = buildMotorcycleRig(this.currentBikeId, this.currentCustom, {
      isPlayer: true,
      cockpitTexture: this.textures.cockpitTexture,
      contactShadowTex: this.textures.contactShadow,
      carbonTex: this.textures.carbon,
    });
    this.scene.add(this.playerRig.root);

    this.ragdoll = createRagdollRig(this.currentCustom.bodyColor);
    this.scene.add(this.ragdoll.group);

    // 9. Apply initial atmosphere, traffic & AI moto bots
    this.applyAtmosphere(this.settings.atmosphere);
    this.rebuildTraffic(this.settings.traffic);
    this.buildRainSystem();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private buildOpenWorld() {
    // A. Vertex-colored 4km x 4km heightmap terrain
    const size = WORLD_HALF_SIZE * 2;
    const segs = 220;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cAsphalt = new THREE.Color(0x232830);
    const cDirt = new THREE.Color(0x8c5e3a);
    const cMud = new THREE.Color(0x3f2b1c);
    const cGrass = new THREE.Color(0x31542b);
    const cCurb = new THREE.Color(0x7c8591);
    const cRock = new THREE.Color(0x57534e);
    const cWood = new THREE.Color(0xb45309);

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const g = getGroundInfo(vx, vz);
      posAttr.setY(i, g.height);

      let col = cGrass;
      if (g.surface === 'asphalt') col = cAsphalt;
      else if (g.surface === 'dirt') col = cDirt;
      else if (g.surface === 'mud') col = cMud;
      else if (g.surface === 'curb') col = cCurb;
      else if (g.surface === 'wood') col = cWood;
      else if (g.height > 42) col = cRock;

      const shade = 0.9 + Math.min(0.2, g.height * 0.0022);
      colors[i * 3] = col.r * shade;
      colors[i * 3 + 1] = col.g * shade;
      colors[i * 3 + 2] = col.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.receiveShadow = true;
    this.scene.add(terrainMesh);

    // B. Crisp City Avenue Overlays, Sidewalks, Skyscrapers & Props
    this.buildCityInfrastructure();

    // C. Express Highway Straight, Overpass & Guardrails
    this.buildHighwayInfrastructure();

    // D. Mountain Switchback Asphalt Ribbon
    this.buildMountainRoadRibbon();

    // E. MX Dirt Park Track Ribbon, Banners & Stunt Ramp
    this.buildMxParkProps();

    // F. Instanced Pine & Urban Trees
    this.buildInstancedTrees();
  }

  private buildCityInfrastructure() {
    this.textures.asphalt.repeat.set(1, 52);
    this.textures.asphaltBump.repeat.set(1, 52);

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: this.textures.asphalt,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.68,
      metalness: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const intersectionMat = new THREE.MeshStandardMaterial({
      color: 0x22262d,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.035,
      roughness: 0.72,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    const avenueCoords = [-480, -320, -160, 0, 160, 320];
    const ewCoords = [-480, -320, -160, 0, 160];

    // North-South roads (V axis along Z travel direction)
    const nsRoadGeo = new THREE.PlaneGeometry(22, 980);
    nsRoadGeo.rotateX(-Math.PI / 2);

    // East-West roads (rotate geometry around Y so V axis runs along X travel direction!)
    const ewRoadGeo = new THREE.PlaneGeometry(22, 1020);
    ewRoadGeo.rotateX(-Math.PI / 2);
    ewRoadGeo.rotateY(Math.PI / 2);

    for (const c of avenueCoords) {
      const roadNS = new THREE.Mesh(nsRoadGeo, asphaltMat);
      roadNS.position.set(c, 0.025, -130);
      roadNS.receiveShadow = true;
      this.scene.add(roadNS);
    }

    for (const c of ewCoords) {
      const roadEW = new THREE.Mesh(ewRoadGeo, asphaltMat);
      roadEW.position.set(-100, 0.028, c);
      roadEW.receiveShadow = true;
      this.scene.add(roadEW);
    }

    // Intersection patches to hide overlapping double yellow lines cleanly
    const patchGeo = new THREE.PlaneGeometry(22.4, 22.4);
    patchGeo.rotateX(-Math.PI / 2);
    const interPositions: Array<[number, number]> = [];
    for (const ax of avenueCoords) {
      for (const az of ewCoords) {
        interPositions.push([ax, az]);
      }
    }
    const interMesh = new THREE.InstancedMesh(patchGeo, intersectionMat, interPositions.length);
    interMesh.receiveShadow = true;
    for (let i = 0; i < interPositions.length; i++) {
      _dummy.position.set(interPositions[i][0], 0.032, interPositions[i][1]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      interMesh.setMatrixAt(i, _dummy.matrix);
    }
    interMesh.instanceMatrix.needsUpdate = true;
    interMesh.computeBoundingSphere();
    this.scene.add(interMesh);

    // Crosswalks at major intersections (InstancedMesh)
    const stripeGeo = new THREE.BoxGeometry(0.88, 0.02, 4.1);
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const stripes: Array<[number, number, number]> = [];
    for (const ax of [-320, -160, 0, 160]) {
      for (const az of [-320, -160, 0, 160]) {
        for (let s = -4; s <= 4; s++) {
          stripes.push([ax + s * 1.9, az - 13.4, 0]);
          stripes.push([ax + s * 1.9, az + 13.4, 0]);
          stripes.push([ax - 13.4, az + s * 1.9, Math.PI / 2]);
          stripes.push([ax + 13.4, az + s * 1.9, Math.PI / 2]);
        }
      }
    }
    const cwMesh = new THREE.InstancedMesh(stripeGeo, lineMat, stripes.length);
    for (let i = 0; i < stripes.length; i++) {
      _dummy.position.set(stripes[i][0], 0.04, stripes[i][1]);
      _dummy.rotation.set(0, stripes[i][2], 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      cwMesh.setMatrixAt(i, _dummy.matrix);
    }
    cwMesh.instanceMatrix.needsUpdate = true;
    cwMesh.computeBoundingSphere();
    this.scene.add(cwMesh);

    // Concrete Sidewalk Slabs under every city block
    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalk,
      roughness: 0.85,
      metalness: 0.04,
    });
    const blockCenters: Array<[number, number]> = [];
    for (let ix = 0; ix < avenueCoords.length - 1; ix++) {
      for (let iz = 0; iz < ewCoords.length - 1; iz++) {
        blockCenters.push([
          (avenueCoords[ix] + avenueCoords[ix + 1]) * 0.5,
          (ewCoords[iz] + ewCoords[iz + 1]) * 0.5,
        ]);
      }
    }
    const blockGeo = new THREE.BoxGeometry(134, 0.22, 134);
    const blocksInst = new THREE.InstancedMesh(blockGeo, sidewalkMat, blockCenters.length);
    blocksInst.receiveShadow = true;
    for (let i = 0; i < blockCenters.length; i++) {
      _dummy.position.set(blockCenters[i][0], 0.09, blockCenters[i][1]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      blocksInst.setMatrixAt(i, _dummy.matrix);
    }
    blocksInst.instanceMatrix.needsUpdate = true;
    blocksInst.computeBoundingSphere();
    this.scene.add(blocksInst);

    // Instanced City Buildings across all 6 facade styles with night emissive window maps!
    const buildings = getCityBuildings();
    const numStyles = Math.max(1, this.textures.buildingFacades.length);
    const byStyle: (typeof buildings)[] = Array.from({ length: numStyles }, () => []);
    for (const b of buildings) {
      byStyle[b.style % numStyles].push(b);
    }

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.buildingMaterials = [];

    byStyle.forEach((group, idx) => {
      if (group.length === 0) return;
      const mat = new THREE.MeshStandardMaterial({
        map: this.textures.buildingFacades[idx],
        emissiveMap: this.textures.buildingEmissives[idx],
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.0,
        roughness: 0.42,
        metalness: 0.28,
      });
      this.buildingMaterials.push(mat);

      const inst = new THREE.InstancedMesh(unitBox, mat, group.length);
      inst.castShadow = !this.isSoftwareGl;
      inst.receiveShadow = true;
      for (let i = 0; i < group.length; i++) {
        const b = group[i];
        _dummy.position.set(b.cx, b.height * 0.5, b.cz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(b.w, b.height, b.d);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
    });

    // Rooftop AC units & parapet caps (InstancedMesh)
    const acGeo = new THREE.BoxGeometry(1, 1, 1);
    const acMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.65,
      metalness: 0.45,
    });
    const acMesh = new THREE.InstancedMesh(acGeo, acMat, buildings.length);
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      _dummy.position.set(
        b.cx + ((i % 3) - 1) * b.w * 0.16,
        b.height + 1.1,
        b.cz + (((i * 7) % 3) - 1) * b.d * 0.16,
      );
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(Math.min(5.5, b.w * 0.34), 2.2, Math.min(5.5, b.d * 0.34));
      _dummy.updateMatrix();
      acMesh.setMatrixAt(i, _dummy.matrix);
    }
    acMesh.instanceMatrix.needsUpdate = true;
    acMesh.computeBoundingSphere();
    this.scene.add(acMesh);

    // Streetlamps: vertical poles + overhang arms + glowing bulbs
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6);
    const armGeo = new THREE.BoxGeometry(2.2, 0.14, 0.14);
    const bulbGeo = new THREE.BoxGeometry(0.58, 0.12, 0.28);
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.85,
      roughness: 0.28,
    });
    this.lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

    const lampPositions: Array<[number, number, number]> = []; // x, z, sideSign
    for (const ax of [-320, -160, 0, 160]) {
      for (let z = -440; z <= 220; z += 56) {
        lampPositions.push([ax - 12.1, z, 1]);
        lampPositions.push([ax + 12.1, z, -1]);
      }
    }
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, this.lampBulbMat, lampPositions.length);

    for (let i = 0; i < lampPositions.length; i++) {
      const [lx, lz, side] = lampPositions[i];
      _dummy.position.set(lx, 3.8, lz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      poles.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(lx + side * 1.0, 7.55, lz);
      _dummy.updateMatrix();
      arms.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(lx + side * 1.85, 7.45, lz);
      _dummy.updateMatrix();
      bulbs.setMatrixAt(i, _dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    arms.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    this.scene.add(poles, arms, bulbs);

    // Traffic Lights at core downtown intersections
    const signalMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.45,
      metalness: 0.65,
    });
    const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const tlCoords: Array<[number, number]> = [
      [0, 0],
      [0, -160],
      [-160, 0],
      [160, 0],
      [-160, -160],
      [160, -160],
    ];
    for (const [ix, iz] of tlCoords) {
      const isGreen = (ix + iz) % 320 === 0;
      const g = new THREE.Group();
      g.position.set(ix + 12.2, 0, iz - 12.2);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8), signalMat);
      post.position.y = 3.1;
      g.add(post);
      const cross = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.18, 0.18), signalMat);
      cross.position.set(-3.4, 5.9, 0);
      g.add(cross);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 0.35), signalMat);
      box.position.set(-5.2, 5.7, 0);
      g.add(box);
      const lamp = new THREE.Mesh(
        new THREE.CircleGeometry(0.13, 10),
        isGreen ? greenMat : redMat,
      );
      lamp.position.set(-5.2, isGreen ? 5.45 : 5.95, 0.19);
      g.add(lamp);
      this.scene.add(g);
    }

    // Downtown Billboards for rich Unity-like skyline atmosphere
    const bbColors = [0xf59e0b, 0x06b6d4, 0xef4444, 0x8b5cf6];
    const bbSpots: Array<[number, number, number]> = [
      [-18, -88, 0],
      [18, -242, Math.PI],
      [-142, -55, Math.PI / 2],
      [142, -88, -Math.PI / 2],
    ];
    bbSpots.forEach(([bx, bz, ry], idx) => {
      const bg = new THREE.Group();
      bg.position.set(bx, 0, bz);
      bg.rotation.y = ry;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 11, 8), signalMat);
      leg.position.y = 5.5;
      bg.add(leg);
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 4.4, 0.4),
        new THREE.MeshStandardMaterial({
          color: bbColors[idx % bbColors.length],
          emissive: bbColors[idx % bbColors.length],
          emissiveIntensity: 0.25,
          roughness: 0.35,
        }),
      );
      panel.position.y = 11.4;
      bg.add(panel);
      this.scene.add(bg);
    });
  }

  private buildHighwayInfrastructure() {
    this.textures.highwayAsphalt.repeat.set(1, 1);
    const hwMat = new THREE.MeshStandardMaterial({
      map: this.textures.highwayAsphalt,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.035,
      roughness: 0.62,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.86,
      roughness: 0.28,
    });

    // North Express Highway ribbon with proper UVs (lane markings run along X)
    const segs = 120;
    const xStart = -1450;
    const xEnd = 1050;
    const step = (xEnd - xStart) / segs;
    const ribbonGeo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const halfW = 14.5;

    for (let i = 0; i <= segs; i++) {
      const x = xStart + i * step;
      const g = getGroundInfo(x, -900);
      verts.push(x, g.height + 0.045, -900 - halfW);
      verts.push(x, g.height + 0.045, -900 + halfW);
      const vCoord = (x - xStart) / 36;
      uvs.push(0, vCoord, 1, vCoord);
      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    ribbonGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    ribbonGeo.setIndex(indices);
    ribbonGeo.computeVertexNormals();
    const hwMesh = new THREE.Mesh(ribbonGeo, hwMat);
    hwMesh.receiveShadow = true;
    this.scene.add(hwMesh);

    // Metallic Highway Guardrail Posts along both shoulders
    const postGeo = new THREE.BoxGeometry(0.28, 0.95, 0.28);
    const railPosts: Array<[number, number, number]> = [];
    for (let x = -1400; x <= 1000; x += 28) {
      const g = getGroundInfo(x, -900);
      railPosts.push([x, g.height + 0.48, -900 - halfW - 0.5]);
      railPosts.push([x, g.height + 0.48, -900 + halfW + 0.5]);
    }
    const postInst = new THREE.InstancedMesh(postGeo, railMat, railPosts.length);
    for (let i = 0; i < railPosts.length; i++) {
      _dummy.position.set(railPosts[i][0], railPosts[i][1], railPosts[i][2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      postInst.setMatrixAt(i, _dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    postInst.computeBoundingSphere();
    this.scene.add(postInst);

    // Overhead Highway Sign Gantries
    const gantryPositions = [-750, -350, 220, 680];
    for (const gx of gantryPositions) {
      const g = getGroundInfo(gx, -900);
      const gantry = new THREE.Group();
      gantry.position.set(gx, g.height, -900);
      for (const sz of [-15.5, 15.5]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 8.8, 8), railMat);
        leg.position.set(0, 4.4, sz);
        gantry.add(leg);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 32), railMat);
      beam.position.set(0, 8.6, 0);
      gantry.add(beam);

      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 2.3, 12),
        new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.38 }),
      );
      sign.position.set(0, 8.3, 0);
      gantry.add(sign);
      this.scene.add(gantry);
    }
  }

  private buildMountainRoadRibbon() {
    const { mountainRoad } = getTerrainRoadPaths();
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0x262b33,
      bumpMap: this.textures.asphaltBump,
      bumpScale: 0.03,
      roughness: 0.72,
      metalness: 0.08,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const curve = new THREE.CatmullRomCurve3(
      mountainRoad.map(([x, z, y]) => new THREE.Vector3(x, y + 0.06, z)),
    );
    const pts = curve.getPoints(180);
    const verts: number[] = [];
    const indices: number[] = [];
    const halfW = 7.8;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len;
      const nz = tx / len;

      verts.push(p.x + nx * halfW, p.y, p.z + nz * halfW);
      verts.push(p.x - nx * halfW, p.y, p.z - nz * halfW);
      if (i < pts.length - 1) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, roadMat);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  private buildMxParkProps() {
    const archGroup = new THREE.Group();
    const gStart = getGroundInfo(-820, 660);
    archGroup.position.set(-820, gStart.height, 660);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.7,
      roughness: 0.35,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0x78350f,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });
    for (const sx of [-9.5, 9.5]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.2, 0.9), pillarMat);
      pillar.position.set(sx, 3.1, 0);
      pillar.castShadow = true;
      archGroup.add(pillar);
    }
    const topBanner = new THREE.Mesh(new THREE.BoxGeometry(20, 1.5, 0.8), bannerMat);
    topBanner.position.set(0, 5.8, 0);
    archGroup.add(topBanner);
    this.scene.add(archGroup);

    const { mxTrack } = getTerrainRoadPaths();
    const stakeGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6);
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const stakeList: Array<[number, number, number]> = [];

    for (let i = 0; i < mxTrack.length - 1; i++) {
      const [ax, az] = mxTrack[i];
      const [bx, bz] = mxTrack[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      for (let s = 0; s < 5; s++) {
        const t = s / 5;
        const px = ax + dx * t;
        const pz = az + dz * t;
        for (const side of [-10.8, 10.8]) {
          const sx = px + nx * side;
          const sz = pz + nz * side;
          stakeList.push([sx, getGroundInfo(sx, sz).height + 0.7, sz]);
        }
      }
    }
    const stakes = new THREE.InstancedMesh(stakeGeo, stakeMat, stakeList.length);
    for (let i = 0; i < stakeList.length; i++) {
      _dummy.position.set(stakeList[i][0], stakeList[i][1], stakeList[i][2]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      stakes.setMatrixAt(i, _dummy.matrix);
    }
    stakes.instanceMatrix.needsUpdate = true;
    stakes.computeBoundingSphere();
    this.scene.add(stakes);

    const rampWallMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
    for (const sx of [-1049.5, -1030.5]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 55), rampWallMat);
      wall.position.set(sx, 2.5, 847.5);
      wall.castShadow = !this.isSoftwareGl;
      this.scene.add(wall);
    }
  }

  private buildInstancedTrees() {
    const trees = getWorldTrees();
    if (trees.length === 0) return;

    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.92 });

    const foliageGeo = new THREE.ConeGeometry(2.4, 7.2, 7);
    foliageGeo.translate(0, 5.8, 0);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e4620, roughness: 0.86 });

    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
    const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, trees.length);
    foliageInst.castShadow = !this.isSoftwareGl;

    const col = new THREE.Color();
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      _dummy.position.set(t.x, t.y, t.z);
      _dummy.rotation.set(0, t.rotY, 0);
      _dummy.scale.setScalar(t.scale);
      _dummy.updateMatrix();
      trunkInst.setMatrixAt(i, _dummy.matrix);
      foliageInst.setMatrixAt(i, _dummy.matrix);

      col.setHSL(0.32 + ((i % 7) - 3) * 0.01, 0.42, 0.18 + (i % 5) * 0.025);
      foliageInst.setColorAt(i, col);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    foliageInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    foliageInst.computeBoundingSphere();

    this.scene.add(trunkInst);
    this.scene.add(foliageInst);
  }

  private buildRainSystem() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 45;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.22,
      transparent: true,
      opacity: 0.55,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = this.settings.atmosphere === 'night_rain';
    this.scene.add(this.rainPoints);
  }

  public applyAtmosphere(mode: AtmosphereMode) {
    this.settings.atmosphere = mode;
    let emissiveLevel = 0.0;
    if (mode === 'day') {
      this.scene.background = this.textures.skyDay;
      this.scene.fog = new THREE.FogExp2(0x9ec5e6, 0.00115);
      this.sunLight.color.setHex(0xfff3dc);
      this.sunLight.intensity = 2.0;
      this.hemiLight.color.setHex(0x93c5fd);
      this.hemiLight.groundColor.setHex(0x3f4e3a);
      this.hemiLight.intensity = 0.85;
      if (this.playerRig.headlightSpot) this.playerRig.headlightSpot.intensity = 0;
      if (this.lampBulbMat) this.lampBulbMat.color.setHex(0x94a3b8);
      emissiveLevel = 0.0;
    } else if (mode === 'sunset') {
      this.scene.background = this.textures.skySunset;
      this.scene.fog = new THREE.FogExp2(0xc2654c, 0.0015);
      this.sunLight.color.setHex(0xff9e5e);
      this.sunLight.intensity = 1.75;
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x27272a);
      this.hemiLight.intensity = 0.68;
      if (this.playerRig.headlightSpot) this.playerRig.headlightSpot.intensity = 26;
      if (this.lampBulbMat) this.lampBulbMat.color.setHex(0xfde047);
      emissiveLevel = 0.5;
    } else {
      this.scene.background = this.textures.skyNight;
      this.scene.fog = new THREE.FogExp2(0x0b1220, 0.0024);
      this.sunLight.color.setHex(0x64748b);
      this.sunLight.intensity = 0.55;
      this.hemiLight.color.setHex(0x1e293b);
      this.hemiLight.groundColor.setHex(0x090d16);
      this.hemiLight.intensity = 0.45;
      if (this.playerRig.headlightSpot) this.playerRig.headlightSpot.intensity = 115;
      if (this.lampBulbMat) this.lampBulbMat.color.setHex(0xfef08a);
      emissiveLevel = 1.25;
    }

    for (const mat of this.buildingMaterials) {
      mat.emissiveIntensity = emissiveLevel;
    }

    if (this.rainPoints) {
      this.rainPoints.visible = mode === 'night_rain';
    }
  }

  public rebuildTraffic(density: TrafficDensity) {
    this.settings.traffic = density;
    while (this.trafficGroup.children.length > 0) {
      this.trafficGroup.remove(this.trafficGroup.children[0]);
    }
    while (this.aiMotoGroup.children.length > 0) {
      this.aiMotoGroup.remove(this.aiMotoGroup.children[0]);
    }
    this.trafficAgents = [];
    this.trafficColliders = [];
    this.aiMotos = [];

    const countMap: Record<TrafficDensity, number> = {
      off: 0,
      low: 12,
      normal: 24,
      high: 40,
    };
    const count = countMap[density];
    if (count === 0) return;

    const palette = [0xef4444, 0x2563eb, 0xf8fafc, 0x1e293b, 0xf59e0b, 0x10b981, 0x6366f1];
    const vehicleTypes: VehicleType[] = ['sedan', 'suv', 'coupe', 'taxi', 'truck'];
    const cityLanes = [-320, -160, 0, 160];

    for (let i = 0; i < count; i++) {
      const vType = vehicleTypes[i % vehicleTypes.length];
      const radius = vType === 'truck' ? 2.6 : vType === 'suv' ? 2.05 : 1.85;
      const carMesh = buildTrafficCar(palette[i % palette.length], vType);
      this.trafficGroup.add(carMesh);

      const onHighway = i % 3 === 0;
      if (onHighway) {
        const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
        const laneZ = dir === 1 ? -894 : -906;
        const startX = -1200 + ((i * 190) % 2100);
        this.trafficAgents.push({
          mesh: carMesh,
          axis: 'x',
          laneCoord: laneZ,
          pos: startX,
          dir,
          speed: (vType === 'truck' ? 19 : 25) + (i % 5) * 3.5,
          minBound: -1400,
          maxBound: 1000,
          radius,
        });
      } else {
        const axis: 'x' | 'z' = i % 2 === 0 ? 'z' : 'x';
        const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
        const baseRoad = cityLanes[i % cityLanes.length];
        const laneCoord = baseRoad + (dir === 1 ? 5.1 : -5.1);
        const startPos = -500 + ((i * 95) % 760);
        this.trafficAgents.push({
          mesh: carMesh,
          axis,
          laneCoord,
          pos: startPos,
          dir,
          speed: (vType === 'truck' ? 10 : 13) + (i % 4) * 2.5,
          minBound: -580,
          maxBound: 320,
          radius,
        });
      }
      this.trafficColliders.push({ x: 0, z: 0, radius });
    }

    // Spawn 5 cruising AI motorcycle bots on city boulevards & highway for extra realism
    const botBikes: Array<{ bikeId: BikeClass; color: string; rim: string; onHw: boolean }> = [
      { bikeId: 'supersport', color: '#DC2626', rim: '#F59E0B', onHw: true },
      { bikeId: 'naked', color: '#06B6D4', rim: '#111827', onHw: false },
      { bikeId: 'supermoto', color: '#F97316', rim: '#F8FAFC', onHw: false },
      { bikeId: 'v4track', color: '#FACC15', rim: '#0F172A', onHw: true },
      { bikeId: 'adventure', color: '#10B981', rim: '#CBD5E1', onHw: false },
    ];
    botBikes.forEach((b, i) => {
      const rig = buildMotorcycleRig(b.bikeId, {
        bikeId: b.bikeId,
        bodyColor: b.color,
        rimColor: b.rim,
        exhaustStyle: 'titanium',
        suspensionStiffness: 1,
        reboundDamping: 1,
      });
      this.aiMotoGroup.add(rig.root);
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      this.aiMotos.push({
        rig,
        axis: b.onHw ? 'x' : i % 2 === 0 ? 'z' : 'x',
        laneCoord: b.onHw ? (dir === 1 ? -897 : -903) : dir === 1 ? 3.2 : -3.2,
        pos: b.onHw ? -600 + i * 280 : -260 + i * 110,
        dir,
        speed: b.onHw ? 38 + i * 3 : 20 + i * 2.5,
        minBound: b.onHw ? -1350 : -520,
        maxBound: b.onHw ? 950 : 280,
        wheelSpin: 0,
      });
    });
  }

  private resetRagdoll() {
    this.ragdoll.active = false;
    this.ragdoll.group.visible = false;
    this.playerRig.setRiderVisible(true);
  }

  private triggerRagdollLaunch() {
    const s = this.physics.state;
    this.audio.triggerCrashScrape();
    this.shakeIntensity = 0.65;

    this.playerRig.setRiderVisible(false);
    this.ragdoll.active = true;
    this.ragdoll.group.visible = true;
    this.ragdollOrbitAngle = s.yaw + Math.PI * 0.65;

    const offsets = [
      [0, 1.55, 0], // helmet
      [0, 1.15, 0], // torso
      [-0.36, 1.25, -0.05], // L arm
      [0.36, 1.25, -0.05], // R arm
      [-0.22, 0.62, 0.08], // L leg
      [0.22, 0.62, 0.08], // R leg
    ];
    const cosY = Math.cos(s.yaw);
    const sinY = Math.sin(s.yaw);

    this.ragdoll.limbs.forEach((limb, idx) => {
      const [ox, oy, oz] = offsets[idx];
      limb.x = s.x + ox * cosY - oz * sinY;
      limb.y = s.y + oy;
      limb.z = s.z + ox * sinY + oz * cosY;
      limb.vx = s.crashLaunchVx + (Math.random() - 0.5) * 4.2;
      limb.vy = s.crashLaunchVy + Math.random() * 2.8 + (idx === 0 ? 1.2 : 0);
      limb.vz = s.crashLaunchVz + (Math.random() - 0.5) * 4.2;
      limb.rx = Math.random() * 1.2;
      limb.ry = s.yaw;
      limb.rz = Math.random() * 1.2;
      limb.vrx = (Math.random() - 0.5) * 14;
      limb.vry = (Math.random() - 0.5) * 10;
      limb.vrz = (Math.random() - 0.5) * 14;
      limb.mesh.position.set(limb.x, limb.y, limb.z);
      limb.mesh.rotation.set(limb.rx, limb.ry, limb.rz);
    });
  }

  private updateRagdollPhysics(dt: number) {
    if (!this.ragdoll.active) return;

    for (let i = 0; i < this.ragdoll.limbs.length; i++) {
      const l = this.ragdoll.limbs[i];
      l.vy -= 9.81 * dt;
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.z += l.vz * dt;
      l.rx += l.vrx * dt;
      l.ry += l.vry * dt;
      l.rz += l.vrz * dt;

      const g = getGroundInfo(l.x, l.z);
      const minY = g.height + l.radius;
      if (l.y < minY) {
        const hitSpeed = Math.abs(l.vy);
        l.y = minY;
        l.vy = Math.abs(l.vy) * 0.34;
        if (l.vy < 0.7) l.vy = 0;
        const fric = Math.exp(-3.4 * dt);
        l.vx *= fric;
        l.vz *= fric;
        l.vrx *= fric;
        l.vry *= fric;
        l.vrz *= fric;

        if (hitSpeed > 3.2 && i <= 1) {
          this.spawnParticle(
            l.x,
            minY,
            l.z,
            (Math.random() - 0.5) * 2.5,
            1.4 + Math.random(),
            (Math.random() - 0.5) * 2.5,
            0x94a3b8,
          );
        }
      }

      l.mesh.position.set(l.x, l.y, l.z);
      l.mesh.rotation.set(l.rx, l.ry, l.rz);
    }
  }

  public updateBikeAndCustom(custom: CustomizationState) {
    const bikeChanged = custom.bikeId !== this.currentBikeId;
    this.currentCustom = { ...custom };
    if (bikeChanged) {
      this.currentBikeId = custom.bikeId;
      this.scene.remove(this.playerRig.root);
      this.playerRig = buildMotorcycleRig(this.currentBikeId, this.currentCustom, {
        isPlayer: true,
        cockpitTexture: this.textures.cockpitTexture,
        contactShadowTex: this.textures.contactShadow,
        carbonTex: this.textures.carbon,
      });
      this.scene.add(this.playerRig.root);
      this.applyAtmosphere(this.settings.atmosphere);
    } else {
      this.playerRig.updateColors(this.currentCustom);
    }
    this.ragdoll.setColors(this.currentCustom.bodyColor);
  }

  public updateSettings(next: GameSettings) {
    const prevAtm = this.settings.atmosphere;
    const prevTraffic = this.settings.traffic;
    const prevQuality = this.settings.graphicsQuality;
    this.settings = { ...next };

    this.audio.setEnabled(next.soundEnabled, next.volume);
    if (prevAtm !== next.atmosphere) this.applyAtmosphere(next.atmosphere);
    if (prevTraffic !== next.traffic) this.rebuildTraffic(next.traffic);
    if (prevQuality !== next.graphicsQuality && !this.isSoftwareGl) {
      this.renderer.setPixelRatio(
        Math.min(window.devicePixelRatio, next.graphicsQuality === 'high' ? 2 : 1.5),
      );
    }
  }

  public startRide(biome: BiomeId) {
    this.audio.init();
    this.resetRagdoll();
    this.physics.resetToBiome(biome);
    this.isPlaying = true;
    this.isPaused = false;
    this.snapCameraBehindBike();
  }

  public returnToGarage() {
    this.isPlaying = false;
    this.isPaused = false;
    this.resetRagdoll();
    this.stopTimeTrial();
    this.audio.update(this.currentBikeId, 0, 0, 0, 0, 'asphalt', true, false, 1);
  }

  public setPaused(paused: boolean) {
    this.isPaused = paused;
  }

  public respawnOnRoad() {
    this.resetRagdoll();
    this.physics.recoverToRoad();
    this.snapCameraBehindBike();
  }

  public restartBiome(biome: BiomeId) {
    this.resetRagdoll();
    this.physics.resetToBiome(biome);
    this.snapCameraBehindBike();
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['chase', 'cockpit', 'helmet'];
    const idx = order.indexOf(this.settings.cameraMode);
    const next = order[(idx + 1) % order.length];
    this.settings.cameraMode = next;
    return next;
  }

  public startTimeTrial(trackId: string) {
    const track = TIME_TRIAL_TRACKS.find((t) => t.id === trackId);
    if (!track) return;
    this.activeTrackId = trackId;
    this.currentCpIndex = 1;
    this.trialStartTime = performance.now();
    this.audio.init();
    this.resetRagdoll();
    const startCp = track.checkpoints[0];
    this.physics.resetToBiome(track.biome);
    this.physics.state.x = startCp.x;
    this.physics.state.z = startCp.z;
    this.physics.state.y = getGroundInfo(startCp.x, startCp.z).height;
    this.physics.state.yaw = startCp.yaw;
    this.isPlaying = true;
    this.isPaused = false;
    this.snapCameraBehindBike();
    this.rebuildCheckpointGates();
  }

  public stopTimeTrial() {
    this.activeTrackId = null;
    this.currentCpIndex = 0;
    this.rebuildCheckpointGates();
    this.callbacks.onTimeTrialUpdate({
      activeTrackId: null,
      currentCheckpoint: 0,
      totalCheckpoints: 0,
      elapsedMs: 0,
      lastLapMs: this.lastLapMs,
      bestLapMs: null,
      finished: false,
    });
  }

  private rebuildCheckpointGates() {
    while (this.gateGroup.children.length > 0) {
      this.gateGroup.remove(this.gateGroup.children[0]);
    }
    this.gateMeshes = [];
    if (!this.activeTrackId) return;
    const track = TIME_TRIAL_TRACKS.find((t) => t.id === this.activeTrackId);
    if (!track) return;

    track.checkpoints.forEach((cp, idx) => {
      const g = new THREE.Group();
      const groundH = getGroundInfo(cp.x, cp.z).height;
      g.position.set(cp.x, groundH, cp.z);
      g.rotation.y = cp.yaw;

      const isTarget = idx === this.currentCpIndex;
      const isFinish = idx === track.checkpoints.length - 1;
      const col = isTarget ? (isFinish ? 0xef4444 : 0x06b6d4) : 0x475569;
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: isTarget ? 0.72 : 0.22,
        side: THREE.DoubleSide,
      });

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(cp.radius * 0.45, 0.35, 8, 24, Math.PI),
        mat,
      );
      g.add(ring);
      this.gateGroup.add(g);
      this.gateMeshes.push(g);
    });
  }

  public syncRemoteRiders(riders: RemoteRiderState[], selfId: string | null) {
    const incomingIds = new Set<string>();
    for (const r of riders) {
      if (r.id === selfId) continue;
      incomingIds.add(r.id);
      let vis = this.remoteRiders.get(r.id);
      if (!vis || vis.bikeId !== r.bikeId) {
        if (vis) this.remoteGroup.remove(vis.rig.root);
        const rig = buildMotorcycleRig(r.bikeId, {
          bikeId: r.bikeId,
          bodyColor: r.bodyColor,
          rimColor: r.rimColor,
          exhaustStyle: 'titanium',
          suspensionStiffness: 1,
          reboundDamping: 1,
        });
        rig.root.position.set(r.x, r.y, r.z);
        const labelSprite = this.createNameplateSprite(r.name);
        labelSprite.position.set(0, 2.25, 0);
        rig.root.add(labelSprite);
        this.remoteGroup.add(rig.root);
        vis = {
          id: r.id,
          bikeId: r.bikeId,
          bodyColor: r.bodyColor,
          rimColor: r.rimColor,
          rig,
          targetX: r.x,
          targetY: r.y,
          targetZ: r.z,
          targetYaw: r.yaw,
          targetRoll: r.roll,
          targetPitch: r.pitch,
          targetSteer: r.steer,
          targetWheelSpin: r.wheelSpin,
          labelSprite,
        };
        this.remoteRiders.set(r.id, vis);
      } else {
        if (vis.bodyColor !== r.bodyColor || vis.rimColor !== r.rimColor) {
          vis.bodyColor = r.bodyColor;
          vis.rimColor = r.rimColor;
          vis.rig.updateColors({
            bikeId: r.bikeId,
            bodyColor: r.bodyColor,
            rimColor: r.rimColor,
            exhaustStyle: 'titanium',
            suspensionStiffness: 1,
            reboundDamping: 1,
          });
        }
        vis.targetX = r.x;
        vis.targetY = r.y;
        vis.targetZ = r.z;
        vis.targetYaw = r.yaw;
        vis.targetRoll = r.roll;
        vis.targetPitch = r.pitch;
        vis.targetSteer = r.steer;
        vis.targetWheelSpin = r.wheelSpin;
      }
    }

    for (const [id, vis] of this.remoteRiders.entries()) {
      if (!incomingIds.has(id)) {
        this.remoteGroup.remove(vis.rig.root);
        this.remoteRiders.delete(id);
      }
    }
  }

  private createNameplateSprite(name: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(11, 15, 23, 0.82)';
    ctx.fillRect(16, 10, 224, 44);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.strokeRect(16, 10, 224, 44);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 14), 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.4, 0.6, 1);
    return sprite;
  }

  private snapCameraBehindBike() {
    const s = this.physics.state;
    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    this.camPos.set(s.x + sinY * 4.2, s.y + 2.1, s.z + cosY * 4.2);
    this.camLook.set(s.x - sinY * 3.5, s.y + 1.0, s.z - cosY * 3.5);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
  ) {
    for (let i = 0; i < this.dustParticles.length; i++) {
      const p = this.dustParticles[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = vx;
        p.vy = vy;
        p.vz = vz;
        p.life = 0;
        p.maxLife = 0.5 + Math.random() * 0.4;
        p.color.setHex(colorHex);
        return;
      }
    }
  }

  private scheduleNextFrame() {
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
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

  private tick() {
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    // 1. Update Traffic Agents
    for (let i = 0; i < this.trafficAgents.length; i++) {
      const ag = this.trafficAgents[i];
      ag.pos += ag.dir * ag.speed * dt;
      if (ag.pos > ag.maxBound) ag.pos = ag.minBound;
      if (ag.pos < ag.minBound) ag.pos = ag.maxBound;

      const wx = ag.axis === 'x' ? ag.pos : ag.laneCoord;
      const wz = ag.axis === 'z' ? ag.pos : ag.laneCoord;
      const wy = getGroundInfo(wx, wz).height;
      ag.mesh.position.set(wx, wy, wz);
      if (ag.axis === 'x') {
        ag.mesh.rotation.y = ag.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      } else {
        ag.mesh.rotation.y = ag.dir === 1 ? Math.PI : 0;
      }
      this.trafficColliders[i].x = wx;
      this.trafficColliders[i].z = wz;
      this.trafficColliders[i].radius = ag.radius;
    }

    // 1b. Update cruising AI Moto bots
    for (let i = 0; i < this.aiMotos.length; i++) {
      const m = this.aiMotos[i];
      m.pos += m.dir * m.speed * dt;
      if (m.pos > m.maxBound) m.pos = m.minBound;
      if (m.pos < m.minBound) m.pos = m.maxBound;
      m.wheelSpin += (m.speed / 0.31) * dt;
      const wx = m.axis === 'x' ? m.pos : m.laneCoord;
      const wz = m.axis === 'z' ? m.pos : m.laneCoord;
      const wy = getGroundInfo(wx, wz).height;
      m.rig.root.position.set(wx, wy, wz);
      m.rig.root.rotation.y =
        m.axis === 'x' ? (m.dir === 1 ? -Math.PI / 2 : Math.PI / 2) : m.dir === 1 ? Math.PI : 0;
      m.rig.frontWheelSpin.rotation.x = -m.wheelSpin;
      m.rig.rearWheelSpin.rotation.x = -m.wheelSpin;
    }

    // 2. Garage Showcase vs Active Driving
    if (!this.isPlaying) {
      this.orbitAngle += dt * 0.35;
      const s = this.physics.state;
      const g = getGroundInfo(s.x, s.z);
      this.playerRig.root.position.set(s.x, g.height, s.z);
      this.playerRig.root.rotation.y = s.yaw;
      this.playerRig.leanPivot.rotation.set(0, 0, -0.09);
      this.playerRig.steeringGroup.rotation.y = -0.18;
      this.playerRig.nitroFlame.visible = false;
      this.playerRig.setRiderVisible(true);
      this.playerRig.setCockpitVisibility(false);

      const radius = 3.45;
      const cx = s.x + Math.sin(this.orbitAngle) * radius;
      const cz = s.z + Math.cos(this.orbitAngle) * radius;
      this.camera.position.set(cx, g.height + 1.42, cz);
      this.camera.lookAt(s.x, g.height + 0.85, s.z);
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();

      this.sunLight.position.set(s.x + 50, g.height + 80, s.z + 40);
      this.sunLight.target.position.set(s.x, g.height, s.z);
    } else {
      if (this.input.cameraTogglePressed) {
        this.input.cameraTogglePressed = false;
        this.cycleCamera();
      }

      let telemetry: BikeTelemetry;
      if (!this.isPaused) {
        telemetry = this.physics.step(
          dt,
          this.input,
          this.currentBikeId,
          this.currentCustom,
          this.settings.assistLevel,
          this.settings.transmission,
          this.trafficColliders,
        );
      } else {
        const s = this.physics.state;
        telemetry = {
          speedKmh: Math.hypot(s.vx, s.vz) * 3.6,
          rpm: s.rpm,
          maxRpm: BIKES[this.currentBikeId].maxRpm,
          gear: s.gear,
          leanDeg: (s.roll * 180) / Math.PI,
          pitchDeg: (s.pitch * 180) / Math.PI,
          frontCompression: s.frontComp,
          rearCompression: s.rearComp,
          slipRatio: s.slipRatio,
          throttle: this.input.throttle,
          frontBrake: this.input.frontBrake,
          rearBrake: this.input.rearBrake,
          nitroFuel: s.nitroFuel,
          isBoosting: s.isBoosting,
          isWheelie: false,
          isStoppie: false,
          isAirborne: s.isAirborne,
          airTime: s.airTime,
          biome: s.biome,
          surface: s.surface,
          posX: s.x,
          posZ: s.z,
          headingRad: s.yaw,
          crashed: s.crashed,
          crashReason: s.crashReason,
          crashImpactKmh: s.crashImpactKmh,
          stuntPoints: Math.floor(s.stuntPoints),
        };
      }

      const s = this.physics.state;

      // Launch articulated ragdoll on crash
      if (s.justCrashed) {
        s.justCrashed = false;
        this.triggerRagdollLaunch();
      }
      if (!this.isPaused && this.ragdoll.active) {
        this.updateRagdollPhysics(dt);
      }

      // Update bike visual rig transforms
      this.playerRig.root.position.set(s.x, s.y, s.z);
      this.playerRig.root.rotation.y = s.yaw;
      this.playerRig.leanPivot.rotation.set(s.pitch, 0, -s.roll);
      this.playerRig.chassisGroup.position.y = -(s.frontComp + s.rearComp) * 0.08;
      this.playerRig.steeringGroup.rotation.y = -s.steerAngle;
      this.playerRig.frontWheelSpin.rotation.x = -s.wheelSpin;
      this.playerRig.rearWheelSpin.rotation.x = -s.wheelSpin;
      this.playerRig.rearSwingarm.rotation.x = (s.rearComp - 0.25) * 0.16;

      // Animate front brake lever squeeze!
      this.playerRig.frontBrakeLever.rotation.y = -0.22 - this.input.frontBrake * 0.28;

      // Animate Nitro/Turbo exhaust jet flame
      const flameOn = s.isBoosting && !s.crashed && !this.isPaused;
      this.playerRig.nitroFlame.visible = flameOn;
      if (flameOn) {
        const flicker = 0.85 + Math.random() * 0.55;
        this.playerRig.nitroFlame.scale.set(1, flicker, 1);
        const fMat = this.playerRig.nitroFlame.material as THREE.MeshBasicMaterial;
        fMat.color.setHex(Math.random() > 0.35 ? 0x06b6d4 : 0x38bdf8);
      }

      // Articulated rider weight transfer animation
      this.playerRig.riderGroup.position.x = s.riderLeanX * 0.16 + Math.sin(s.roll) * 0.12;
      this.playerRig.riderTorso.rotation.z = -s.riderLeanX * 0.34;
      this.playerRig.riderTorso.rotation.x = s.riderLeanY * 0.28;

      // Brake light glow
      const braking = this.input.frontBrake > 0.1 || this.input.rearBrake > 0.1;
      this.playerRig.brakeLightMat.emissiveIntensity = braking ? 3.6 : 0.65;

      // Ground contact shadow projection
      const g = getGroundInfo(s.x, s.z);
      const heightAbove = Math.max(0, s.y - g.height);
      this.playerRig.contactShadow.position.y = -heightAbove + 0.03;
      const shadowOpacity = Math.max(0.08, 0.65 - heightAbove * 0.12);
      (this.playerRig.contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowOpacity;

      // Audio + landing thud + camera shake
      if (s.lastLandingThud > 0.15) {
        this.audio.triggerThud(s.lastLandingThud);
        this.shakeIntensity = Math.max(this.shakeIntensity, s.lastLandingThud * 0.26);
      }
      this.audio.update(
        this.currentBikeId,
        s.rpm,
        this.input.throttle,
        telemetry.speedKmh,
        s.slipRatio,
        s.surface,
        s.crashed || this.isPaused,
        s.isBoosting,
        s.gear,
      );

      // Update live 3D cockpit analog RPM dash at ~20Hz
      this.dashTimer += dt;
      if (this.dashTimer > 0.05) {
        this.dashTimer = 0;
        drawCockpitDash(
          this.textures.cockpitCtx,
          this.textures.cockpitTexture,
          telemetry.speedKmh,
          telemetry.rpm,
          telemetry.maxRpm,
          telemetry.gear,
          telemetry.nitroFuel,
          telemetry.isBoosting,
        );
      }

      // Roost / tire smoke particles
      if (
        !s.isAirborne &&
        !s.crashed &&
        (s.slipRatio > 0.22 ||
          ((s.surface === 'dirt' || s.surface === 'mud') && telemetry.speedKmh > 25) ||
          s.isBoosting)
      ) {
        const sinY = Math.sin(s.yaw);
        const cosY = Math.cos(s.yaw);
        const rx = s.x + sinY * 0.9;
        const rz = s.z + cosY * 0.9;
        const col = s.isBoosting
          ? 0x38bdf8
          : s.surface === 'mud'
            ? 0x3f2b1c
            : s.surface === 'dirt' || s.surface === 'grass'
              ? 0x9c7248
              : 0xd1d5db;
        this.spawnParticle(
          rx + (Math.random() - 0.5) * 0.25,
          s.y + 0.16,
          rz + (Math.random() - 0.5) * 0.25,
          sinY * 3.5 + (Math.random() - 0.5) * 1.4,
          1.2 + Math.random() * 1.6,
          cosY * 3.5 + (Math.random() - 0.5) * 1.4,
          col,
        );
      }

      // Camera Choreography (Chase, Cockpit, Helmet, or Ragdoll Orbit)
      this.updateDrivingCamera(dt, telemetry.speedKmh, s.isBoosting);

      // Move sun shadow frustum smoothly with player
      this.sunLight.position.set(s.x + 65, s.y + 95, s.z + 50);
      this.sunLight.target.position.set(s.x, s.y, s.z);

      // Move rain cloud with player
      if (this.rainPoints && this.rainPoints.visible) {
        this.rainPoints.position.set(s.x, s.y, s.z);
        const pos = this.rainPoints.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let ry = pos.getY(i) - 38 * dt;
          if (ry < -2) ry = 42;
          pos.setY(i, ry);
        }
        pos.needsUpdate = true;
      }

      // Time Trial checkpoint detection
      this.updateTimeTrialLogic(now);

      // Emit telemetry to React HUD (~20Hz) & multiplayer server (~20Hz)
      this.hudTimer += dt;
      if (this.hudTimer >= 0.05) {
        this.hudTimer = 0;
        this.callbacks.onTelemetry(telemetry);
      }

      this.emitTimer += dt;
      if (this.emitTimer >= 0.05) {
        this.emitTimer = 0;
        this.callbacks.onRemoteEmit({
          x: s.x,
          y: s.y,
          z: s.z,
          yaw: s.yaw,
          roll: s.roll,
          pitch: s.pitch,
          steer: s.steerAngle,
          speedKmh: telemetry.speedKmh,
          rpm: s.rpm,
          gear: s.gear,
          wheelSpin: s.wheelSpin,
          crashed: s.crashed,
        });
      }
    }

    // 3. Update Pooled Dust/Smoke Particles
    let anyPart = false;
    for (let i = 0; i < this.dustParticles.length; i++) {
      const p = this.dustParticles[i];
      if (!p.active) continue;
      anyPart = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= 4.5 * dt;
        const t = p.life / p.maxLife;
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.scale.setScalar(0.7 + t * 1.8);
      }
      _dummy.updateMatrix();
      this.dustMesh.setMatrixAt(i, _dummy.matrix);
      this.dustMesh.setColorAt(i, p.color);
    }
    if (anyPart) {
      this.dustMesh.instanceMatrix.needsUpdate = true;
      if (this.dustMesh.instanceColor) this.dustMesh.instanceColor.needsUpdate = true;
    }

    // 4. Interpolate Remote Multiplayer Riders smoothly
    for (const vis of this.remoteRiders.values()) {
      const alpha = 1 - Math.exp(-14 * dt);
      vis.rig.root.position.x = THREE.MathUtils.lerp(vis.rig.root.position.x, vis.targetX, alpha);
      vis.rig.root.position.y = THREE.MathUtils.lerp(vis.rig.root.position.y, vis.targetY, alpha);
      vis.rig.root.position.z = THREE.MathUtils.lerp(vis.rig.root.position.z, vis.targetZ, alpha);
      vis.rig.root.rotation.y = THREE.MathUtils.lerp(vis.rig.root.rotation.y, vis.targetYaw, alpha);
      vis.rig.leanPivot.rotation.set(vis.targetPitch, 0, -vis.targetRoll);
      vis.rig.steeringGroup.rotation.y = -vis.targetSteer;
      vis.rig.frontWheelSpin.rotation.x = -vis.targetWheelSpin;
      vis.rig.rearWheelSpin.rotation.x = -vis.targetWheelSpin;
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private updateDrivingCamera(dt: number, speedKmh: number, isBoosting: boolean) {
    const s = this.physics.state;

    // Dramatic Ragdoll Crash Camera orbiting the tumbling torso!
    if (s.crashed && this.ragdoll.active) {
      this.playerRig.setCockpitVisibility(false);
      this.playerRig.setRiderVisible(false);
      const torso = this.ragdoll.limbs[1];
      this.ragdollOrbitAngle += dt * 0.45;
      _v1.set(
        torso.x + Math.sin(this.ragdollOrbitAngle) * 4.4,
        torso.y + 2.1,
        torso.z + Math.cos(this.ragdollOrbitAngle) * 4.4,
      );
      const minY = getGroundInfo(_v1.x, _v1.z).height + 0.8;
      if (_v1.y < minY) _v1.y = minY;
      this.camPos.lerp(_v1, 1 - Math.exp(-8 * dt));
      _v2.set(torso.x, torso.y + 0.25, torso.z);
      this.camLook.lerp(_v2, 1 - Math.exp(-10 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    const mode = this.settings.cameraMode;
    const isCockpit = mode === 'cockpit';
    this.playerRig.setCockpitVisibility(isCockpit);

    // Dynamic FOV widening with speed & nitro boost
    const boostFov = isBoosting ? 9 : 0;
    const targetFov = (isCockpit ? 74 : 63) + Math.min(18, speedKmh * 0.062) + boostFov;
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
    this.camera.updateProjectionMatrix();

    if (mode === 'cockpit') {
      // Positioned cleanly behind handlebars looking over triple clamp, levers, gloves, mirrors & analog dial
      this.playerRig.cockpitAnchor.getWorldPosition(_v1);
      this.playerRig.cockpitLookAnchor.getWorldPosition(_v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
      this.camera.rotateZ(-s.roll * 0.38);
      if (this.shakeIntensity > 0.01) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 0.45;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.45;
        this.shakeIntensity *= Math.exp(-9 * dt);
      }
    } else if (mode === 'helmet') {
      this.playerRig.helmetAnchor.getWorldPosition(_v1);
      this.playerRig.cockpitLookAnchor.getWorldPosition(_v2);
      this.camera.position.copy(_v1);
      this.camera.lookAt(_v2);
      this.camera.rotateZ(-s.roll * 0.5);
    } else {
      const sinY = Math.sin(s.yaw);
      const cosY = Math.cos(s.yaw);

      const dist = 3.75 + Math.min(0.9, speedKmh * 0.003) + (isBoosting ? 0.38 : 0);
      const height = 1.85 + Math.max(0, s.pitch * 0.45);
      _v1.set(s.x + sinY * dist, s.y + height, s.z + cosY * dist);

      const camGround = getGroundInfo(_v1.x, _v1.z).height + 0.65;
      if (_v1.y < camGround) _v1.y = camGround;

      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _v1.x, 12, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _v1.y, 10, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _v1.z, 12, dt);

      _v2.set(s.x - sinY * 4.5, s.y + 1.05, s.z - cosY * 4.5);
      this.camLook.lerp(_v2, 1 - Math.exp(-15 * dt));

      this.camera.position.copy(this.camPos);
      if (this.shakeIntensity > 0.01) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
        this.shakeIntensity *= Math.exp(-9 * dt);
      }
      this.camera.lookAt(this.camLook);
      this.camera.rotateZ(-s.roll * 0.14);
    }
  }

  private updateTimeTrialLogic(now: number) {
    if (!this.activeTrackId) return;
    const track = TIME_TRIAL_TRACKS.find((t) => t.id === this.activeTrackId);
    if (!track) return;

    const s = this.physics.state;
    const cp = track.checkpoints[this.currentCpIndex];
    const dist = Math.hypot(s.x - cp.x, s.z - cp.z);
    const elapsedMs = now - this.trialStartTime;

    if (dist <= cp.radius) {
      this.audio.triggerThud(0.5);
      if (this.currentCpIndex === track.checkpoints.length - 1) {
        this.lastLapMs = elapsedMs;
        if (!this.bestLapMs[track.id] || elapsedMs < this.bestLapMs[track.id]) {
          this.bestLapMs[track.id] = elapsedMs;
        }
        this.callbacks.onCheckpointHit(elapsedMs, track.id);
        this.trialStartTime = now;
        this.currentCpIndex = 1;
        this.rebuildCheckpointGates();
      } else {
        this.currentCpIndex += 1;
        this.callbacks.onCheckpointHit(null, track.id);
        this.rebuildCheckpointGates();
      }
    }

    this.callbacks.onTimeTrialUpdate({
      activeTrackId: track.id,
      currentCheckpoint: this.currentCpIndex,
      totalCheckpoints: track.checkpoints.length,
      elapsedMs,
      lastLapMs: this.lastLapMs,
      bestLapMs: this.bestLapMs[track.id] ?? null,
      finished: false,
    });
  }

  public dispose() {
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

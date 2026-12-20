import * as THREE from 'three';
import type { BikeClass, CustomizationState } from '../types/game';
import { BIKES } from '../data/bikes';

export interface BikeRig {
  root: THREE.Group;
  leanPivot: THREE.Group;
  chassisGroup: THREE.Group;
  steeringGroup: THREE.Group;
  frontWheelSpin: THREE.Group;
  rearSwingarm: THREE.Group;
  rearWheelSpin: THREE.Group;
  riderGroup: THREE.Group;
  riderTorso: THREE.Group;
  riderArms: THREE.Group;
  frontBrakeLever: THREE.Mesh;
  nitroFlame: THREE.Mesh;
  headlightSpot: THREE.SpotLight | null;
  brakeLightMat: THREE.MeshStandardMaterial;
  paintMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  exhaustMat: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
  cockpitAnchor: THREE.Object3D;
  cockpitLookAnchor: THREE.Object3D;
  helmetAnchor: THREE.Object3D;
  chaseLookAtAnchor: THREE.Object3D;
  setCockpitVisibility: (isCockpit: boolean) => void;
  setRiderVisible: (visible: boolean) => void;
  updateColors: (custom: CustomizationState) => void;
}

export interface RagdollLimb {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  radius: number;
}

export interface RagdollRig {
  group: THREE.Group;
  limbs: RagdollLimb[];
  active: boolean;
  setColors: (accentHex: string) => void;
}

function createWheel(
  radius: number,
  width: number,
  isKnobby: boolean,
  rimMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const wheel = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x13161c,
    roughness: isKnobby ? 0.94 : 0.64,
    metalness: 0.05,
  });
  const tire = new THREE.Mesh(
    new THREE.TorusGeometry(radius - width * 0.35, width * 0.44, 16, 32),
    tireMat,
  );
  tire.rotation.y = Math.PI / 2;
  tire.castShadow = true;
  wheel.add(tire);

  if (isKnobby) {
    const lugGeo = new THREE.BoxGeometry(width * 0.72, 0.028, 0.04);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, tireMat);
      lug.position.set(0, Math.cos(a) * radius, Math.sin(a) * radius);
      lug.rotation.x = a;
      wheel.add(lug);
    }
  }

  // Alloy rim hoop
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.65, 0.026, 12, 28),
    rimMat,
  );
  rim.rotation.y = Math.PI / 2;
  wheel.add(rim);

  const spokeCount = isKnobby ? 12 : 6;
  const spokeGeo = new THREE.CylinderGeometry(0.009, 0.009, radius * 1.26, 6);
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.rotation.x = (i / spokeCount) * Math.PI;
    wheel.add(spoke);
  }

  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.88,
    roughness: 0.22,
  });
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, width * 0.86, 14),
    hubMat,
  );
  hub.rotation.z = Math.PI / 2;
  wheel.add(hub);

  // Dual wave brake rotors
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.94,
    roughness: 0.18,
  });
  for (const s of isKnobby ? [1] : [-1, 1]) {
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, 0.012, 22),
      rotorMat,
    );
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = s * width * 0.36;
    wheel.add(rotor);
  }

  return wheel;
}

export function buildMotorcycleRig(
  bikeId: BikeClass,
  custom: CustomizationState,
  options: {
    isPlayer?: boolean;
    cockpitTexture?: THREE.Texture;
    contactShadowTex?: THREE.Texture;
    carbonTex?: THREE.Texture;
  } = {},
): BikeRig {
  const spec = BIKES[bikeId];
  const isMx = spec.fairingStyle === 'mx' || spec.fairingStyle === 'supermoto';
  const isSport = spec.fairingStyle === 'sport' || spec.fairingStyle === 'hyper';
  const isAdv = spec.fairingStyle === 'adv';

  const root = new THREE.Group();
  const leanPivot = new THREE.Group();
  root.add(leanPivot);

  const chassisGroup = new THREE.Group();
  leanPivot.add(chassisGroup);

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: custom.bodyColor,
    metalness: isMx ? 0.15 : 0.55,
    roughness: isMx ? 0.26 : 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: custom.rimColor,
    metalness: 0.85,
    roughness: 0.2,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.88,
    roughness: 0.28,
  });

  const engineMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    metalness: 0.86,
    roughness: 0.34,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.9,
    metalness: 0.04,
  });

  const exhaustColor =
    custom.exhaustStyle === 'titanium'
      ? 0xb48a64
      : custom.exhaustStyle === 'chrome'
        ? 0xe2e8f0
        : 0x1f2937;
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: exhaustColor,
    metalness: custom.exhaustStyle === 'carbon' ? 0.35 : 0.92,
    roughness: custom.exhaustStyle === 'carbon' ? 0.42 : 0.16,
    map: custom.exhaustStyle === 'carbon' && options.carbonTex ? options.carbonTex : null,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.7,
    roughness: 0.18,
  });

  // Ground contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    map: options.contactShadowTex ?? null,
    color: 0x000000,
    transparent: true,
    opacity: options.contactShadowTex ? 0.7 : 0.38,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.35), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  // Engine block & radiator
  const engineBlock = new THREE.Mesh(
    new THREE.BoxGeometry(isAdv ? 0.46 : 0.33, 0.36, 0.44),
    engineMat,
  );
  engineBlock.position.set(0, 0.46, 0.02);
  engineBlock.castShadow = true;
  chassisGroup.add(engineBlock);

  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.05), frameMat);
  radiator.position.set(0, 0.56, -0.25);
  radiator.rotation.x = 0.25;
  chassisGroup.add(radiator);

  // Twin aluminum perimeter frame spars
  for (const side of [-1, 1]) {
    const spar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.095, 0.84), frameMat);
    spar.position.set(side * 0.16, 0.69, -0.04);
    spar.rotation.x = 0.22;
    chassisGroup.add(spar);
  }

  // Sculpted Fuel Tank + Filler Cap (visible in cockpit!)
  const tank = new THREE.Mesh(
    new THREE.BoxGeometry(isMx ? 0.28 : 0.4, isMx ? 0.22 : 0.25, isMx ? 0.44 : 0.56),
    paintMat,
  );
  tank.position.set(0, isMx ? 0.84 : 0.82, -0.14);
  tank.rotation.x = 0.12;
  tank.castShadow = true;
  chassisGroup.add(tank);

  const fuelCap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.052, 0.02, 14),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.92, roughness: 0.18 }),
  );
  fuelCap.position.set(0, isMx ? 0.96 : 0.96, -0.12);
  chassisGroup.add(fuelCap);

  // Fairing / Windscreen / Mirrors
  if (isSport || isAdv) {
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(isAdv ? 0.22 : 0.25, 0.58, 8),
      paintMat,
    );
    nose.rotation.x = -Math.PI * 0.42;
    nose.scale.set(1.2, 1, 0.72);
    nose.position.set(0, 0.86, -0.54);
    nose.castShadow = true;
    chassisGroup.add(nose);

    // Side fairings
    for (const side of [-1, 1]) {
      const fSide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.56), paintMat);
      fSide.position.set(side * 0.2, 0.64, -0.3);
      fSide.rotation.y = side * -0.12;
      fSide.castShadow = true;
      chassisGroup.add(fSide);
    }

    // Clear aerodynamic windscreen
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.018, isAdv ? 0.38 : 0.3),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        roughness: 0.05,
        metalness: 0.15,
        transparent: true,
        opacity: 0.58,
      }),
    );
    visor.position.set(0, isAdv ? 1.12 : 1.03, -0.46);
    visor.rotation.x = isAdv ? 0.92 : 0.62;
    chassisGroup.add(visor);

    // Mirrors mounted on front cowl (adds great realism in cockpit!)
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), frameMat);
      stalk.position.set(side * 0.24, 1.06, -0.44);
      stalk.rotation.z = side * -0.9;
      chassisGroup.add(stalk);

      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.045), frameMat);
      housing.position.set(side * 0.33, 1.11, -0.43);
      chassisGroup.add(housing);
    }
  } else {
    for (const side of [-1, 1]) {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.36), paintMat);
      shroud.position.set(side * 0.175, 0.78, -0.26);
      shroud.rotation.y = side * -0.18;
      shroud.castShadow = true;
      chassisGroup.add(shroud);
    }
  }

  // Seat & Tail
  const seat = new THREE.Mesh(
    new THREE.BoxGeometry(isMx ? 0.19 : 0.26, 0.09, 0.56),
    seatMat,
  );
  seat.position.set(0, isMx ? 0.88 : 0.79, 0.28);
  seat.rotation.x = -0.1;
  chassisGroup.add(seat);

  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.095, 0.44), paintMat);
  tailCowl.position.set(0, isMx ? 0.91 : 0.85, 0.58);
  tailCowl.rotation.x = -0.18;
  tailCowl.castShadow = true;
  chassisGroup.add(tailCowl);

  // ADV top box
  if (isAdv) {
    const topBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.32), frameMat);
    topBox.position.set(0, 1.04, 0.72);
    chassisGroup.add(topBox);
  }

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.04), brakeLightMat);
  taillight.position.set(0, isMx ? 0.91 : 0.85, 0.8);
  chassisGroup.add(taillight);

  // Exhaust Pipe & Canister
  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.026, 0.72, 10),
    exhaustMat,
  );
  pipe.rotation.x = Math.PI / 2 - 0.18;
  pipe.position.set(0.17, 0.44, 0.22);
  chassisGroup.add(pipe);

  const muffler = new THREE.Mesh(
    new THREE.CylinderGeometry(0.058, 0.048, 0.46, 12),
    exhaustMat,
  );
  muffler.rotation.x = Math.PI / 2 - 0.26;
  muffler.position.set(0.18, isMx ? 0.74 : 0.54, 0.58);
  muffler.castShadow = true;
  chassisGroup.add(muffler);

  // Nitro / Boost Exhaust Flame Cone
  const flameGeo = new THREE.ConeGeometry(0.085, 0.72, 10);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const nitroFlame = new THREE.Mesh(flameGeo, flameMat);
  nitroFlame.position.set(0.18, isMx ? 0.78 : 0.59, 1.08);
  nitroFlame.visible = false;
  chassisGroup.add(nitroFlame);

  // --- STEERING ASSEMBLY (HIGH DETAIL FOR 1ST-PERSON COCKPIT!) ---
  const steeringGroup = new THREE.Group();
  steeringGroup.position.set(0, 0.94, -0.42);
  steeringGroup.rotation.x = isMx ? -0.42 : -0.34;
  chassisGroup.add(steeringGroup);

  const forkMat = new THREE.MeshStandardMaterial({
    color: isMx ? 0xd97706 : 0xf59e0b,
    metalness: 0.92,
    roughness: 0.18,
  });

  // CNC Triple Clamp Bridge
  const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.12), frameMat);
  clamp.position.set(0, 0.05, 0.0);
  steeringGroup.add(clamp);

  // Fork top caps (clearly visible from cockpit)
  for (const side of [-1, 1]) {
    const forkTube = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.024, 0.78, 12), forkMat);
    forkTube.position.set(side * 0.11, -0.28, 0);
    forkTube.castShadow = true;
    steeringGroup.add(forkTube);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.029, 0.029, 0.024, 10),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, metalness: 0.85, roughness: 0.2 }),
    );
    cap.position.set(side * 0.11, 0.08, 0);
    steeringGroup.add(cap);
  }

  // Handlebars (Wider & higher on MX/Naked, sleek clip-ons on Sport)
  const barWidth = isMx ? 0.82 : isSport ? 0.66 : 0.74;
  const bar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, barWidth, 12),
    frameMat,
  );
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, isMx ? 0.12 : 0.085, 0.03);
  steeringGroup.add(bar);

  // Grips, Controls Switchgear & Brake Fluid Cup
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92 });
  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.145, 10), gripMat);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * (barWidth * 0.44), isMx ? 0.12 : 0.085, 0.03);
    steeringGroup.add(grip);

    // Control pod
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.06), frameMat);
    pod.position.set(side * (barWidth * 0.31), isMx ? 0.12 : 0.085, 0.03);
    steeringGroup.add(pod);
  }

  // Clutch Lever (Left) + Animated Front Brake Lever (Right)
  const clutchLever = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.014, 0.02), engineMat);
  clutchLever.position.set(-(barWidth * 0.39), isMx ? 0.115 : 0.08, -0.022);
  clutchLever.rotation.y = 0.22;
  steeringGroup.add(clutchLever);

  const frontBrakeLever = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.014, 0.02), engineMat);
  frontBrakeLever.position.set(barWidth * 0.39, isMx ? 0.115 : 0.08, -0.022);
  frontBrakeLever.rotation.y = -0.22;
  steeringGroup.add(frontBrakeLever);

  // Clear Brake Fluid Reservoir Cup on right bar
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.045, 10),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.3, transparent: true, opacity: 0.85 }),
  );
  cup.position.set(barWidth * 0.24, isMx ? 0.18 : 0.145, 0.01);
  steeringGroup.add(cup);

  // CRISP ANALOG+DIGITAL COCKPIT INSTRUMENT CLUSTER (angled toward rider!)
  const dashBezel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.035), frameMat);
  dashBezel.position.set(0, isMx ? 0.165 : 0.135, -0.085);
  dashBezel.rotation.x = -0.52;
  steeringGroup.add(dashBezel);

  const dashScreenMat = options.cockpitTexture
    ? new THREE.MeshBasicMaterial({ map: options.cockpitTexture })
    : new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x06b6d4, emissiveIntensity: 0.4 });
  const dashScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), dashScreenMat);
  dashScreen.position.set(0, isMx ? 0.168 : 0.138, -0.066);
  dashScreen.rotation.x = -0.52;
  steeringGroup.add(dashScreen);

  // Front Fender & Headlight
  const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.38), paintMat);
  frontFender.position.set(0, isMx ? -0.22 : -0.45, -0.14);
  frontFender.rotation.x = isMx ? 0.25 : 0.1;
  steeringGroup.add(frontFender);

  const headlightMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.085, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xe0f2fe),
      emissiveIntensity: 1.8,
    }),
  );
  headlightMesh.position.set(0, -0.1, -0.12);
  steeringGroup.add(headlightMesh);

  let headlightSpot: THREE.SpotLight | null = null;
  if (options.isPlayer) {
    headlightSpot = new THREE.SpotLight(0xe0f2fe, 0, 120, Math.PI / 4.8, 0.42, 1.35);
    headlightSpot.position.set(0, -0.1, -0.15);
    const target = new THREE.Object3D();
    target.position.set(0, -2.5, -34);
    steeringGroup.add(target);
    headlightSpot.target = target;
    steeringGroup.add(headlightSpot);
  }

  // Front Wheel
  const frontWheelRadius = isMx ? 0.34 : 0.31;
  const frontWheelSpin = createWheel(
    frontWheelRadius,
    isMx ? 0.11 : 0.14,
    spec.fairingStyle === 'mx',
    rimMat,
  );
  frontWheelSpin.position.set(0, -0.62, 0.01);
  steeringGroup.add(frontWheelSpin);

  // Rear Swingarm + Wheel
  const rearSwingarm = new THREE.Group();
  rearSwingarm.position.set(0, 0.42, 0.15);
  chassisGroup.add(rearSwingarm);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.064, 0.56), engineMat);
    arm.position.set(side * 0.125, -0.05, 0.28);
    rearSwingarm.add(arm);
  }
  const rearWheelRadius = isMx ? 0.33 : 0.32;
  const rearWheelSpin = createWheel(
    rearWheelRadius,
    isMx ? 0.14 : 0.19,
    spec.fairingStyle === 'mx',
    rimMat,
  );
  rearWheelSpin.position.set(0, -0.09, 0.56);
  rearSwingarm.add(rearWheelSpin);

  // Articulated 3D Rider (hides cleanly when Ragdoll launches!)
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, isMx ? 0.88 : 0.8, 0.18);
  chassisGroup.add(riderGroup);

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.14 });
  const accentMat = new THREE.MeshStandardMaterial({ color: custom.bodyColor, roughness: 0.4, metalness: 0.25 });
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.14,
    metalness: 0.32,
    clearcoat: 1.0,
  });

  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.32, 4, 8), suitMat);
    thigh.position.set(side * 0.165, -0.08, -0.14);
    thigh.rotation.x = 1.05;
    thigh.rotation.z = side * -0.15;
    riderGroup.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.34, 4, 8), suitMat);
    shin.position.set(side * 0.19, -0.32, -0.12);
    shin.rotation.x = -0.25;
    riderGroup.add(shin);
  }

  const riderTorso = new THREE.Group();
  riderGroup.add(riderTorso);

  const torsoMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.34, 6, 10), suitMat);
  torsoMesh.position.set(0, 0.24, -0.08);
  torsoMesh.rotation.x = isSport ? 0.75 : 0.38;
  torsoMesh.castShadow = true;
  riderTorso.add(torsoMesh);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.16), accentMat);
  chestPlate.position.set(0, 0.28, -0.1);
  chestPlate.rotation.x = isSport ? 0.75 : 0.38;
  riderTorso.add(chestPlate);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), helmetMat);
  helmet.position.set(0, isSport ? 0.5 : 0.56, isSport ? -0.26 : -0.16);
  helmet.castShadow = true;
  riderTorso.add(helmet);

  const helmetVisor = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.08, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x090d16, metalness: 0.9, roughness: 0.1 }),
  );
  helmetVisor.position.set(0, isSport ? 0.5 : 0.56, (isSport ? -0.26 : -0.16) - 0.1);
  riderTorso.add(helmetVisor);

  // Arms attached to handlebars (visible in Cockpit View!)
  const riderArms = new THREE.Group();
  steeringGroup.add(riderArms);
  for (const side of [-1, 1]) {
    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), accentMat);
    glove.position.set(side * (barWidth * 0.44), isMx ? 0.13 : 0.095, 0.045);
    riderArms.add(glove);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.32, 4, 8), suitMat);
    forearm.position.set(side * (barWidth * 0.44 + side * 0.03), isMx ? 0.16 : 0.125, 0.21);
    forearm.rotation.x = 1.48;
    forearm.rotation.z = side * -0.16;
    riderArms.add(forearm);
  }

  // PERFECT 1ST-PERSON COCKPIT ANCHOR: right over the fuel tank looking clearly across the turning bars & analog gauge!
  const cockpitAnchor = new THREE.Object3D();
  cockpitAnchor.position.set(0, isMx ? 1.38 : 1.28, -0.02);
  chassisGroup.add(cockpitAnchor);

  const cockpitLookAnchor = new THREE.Object3D();
  cockpitLookAnchor.position.set(0, isMx ? 1.0 : 0.92, -3.6);
  chassisGroup.add(cockpitLookAnchor);

  const helmetAnchor = new THREE.Object3D();
  helmetAnchor.position.set(0, isMx ? 1.56 : 1.44, 0.02);
  riderTorso.add(helmetAnchor);

  const chaseLookAtAnchor = new THREE.Object3D();
  chaseLookAtAnchor.position.set(0, 1.05, -0.6);
  chassisGroup.add(chaseLookAtAnchor);

  const setCockpitVisibility = (isCockpit: boolean) => {
    torsoMesh.visible = !isCockpit;
    chestPlate.visible = !isCockpit;
    helmet.visible = !isCockpit;
    helmetVisor.visible = !isCockpit;
    riderArms.visible = isCockpit; // Show crisp handlebar-mounted gloves in cockpit!
  };

  const setRiderVisible = (visible: boolean) => {
    riderGroup.visible = visible;
    if (!visible) riderArms.visible = false;
  };

  const updateColors = (next: CustomizationState) => {
    paintMat.color.set(next.bodyColor);
    rimMat.color.set(next.rimColor);
    accentMat.color.set(next.bodyColor);
    const nextExh =
      next.exhaustStyle === 'titanium'
        ? 0xb48a64
        : next.exhaustStyle === 'chrome'
          ? 0xe2e8f0
          : 0x1f2937;
    exhaustMat.color.setHex(nextExh);
    exhaustMat.metalness = next.exhaustStyle === 'carbon' ? 0.35 : 0.92;
    exhaustMat.roughness = next.exhaustStyle === 'carbon' ? 0.42 : 0.16;
    exhaustMat.needsUpdate = true;
  };

  return {
    root,
    leanPivot,
    chassisGroup,
    steeringGroup,
    frontWheelSpin,
    rearSwingarm,
    rearWheelSpin,
    riderGroup,
    riderTorso,
    riderArms,
    frontBrakeLever,
    nitroFlame,
    headlightSpot,
    brakeLightMat,
    paintMat,
    rimMat,
    exhaustMat,
    contactShadow,
    cockpitAnchor,
    cockpitLookAnchor,
    helmetAnchor,
    chaseLookAtAnchor,
    setCockpitVisibility,
    setRiderVisible,
    updateColors,
  };
}

// --- ARTICULATED RAGDOLL RIDER SYSTEM ---
export function createRagdollRig(accentHex: string): RagdollRig {
  const group = new THREE.Group();
  group.visible = false;

  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.42 });
  const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.14, clearcoat: 1.0 });

  const specs: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; radius: number }> = [
    { geo: new THREE.SphereGeometry(0.15, 14, 12), mat: helmetMat, radius: 0.16 }, // 0: Helmet/Head
    { geo: new THREE.CapsuleGeometry(0.15, 0.36, 6, 10), mat: accentMat, radius: 0.18 }, // 1: Torso
    { geo: new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), mat: suitMat, radius: 0.08 }, // 2: Left Arm
    { geo: new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), mat: suitMat, radius: 0.08 }, // 3: Right Arm
    { geo: new THREE.CapsuleGeometry(0.075, 0.48, 4, 8), mat: suitMat, radius: 0.1 }, // 4: Left Leg
    { geo: new THREE.CapsuleGeometry(0.075, 0.48, 4, 8), mat: suitMat, radius: 0.1 }, // 5: Right Leg
  ];

  const limbs: RagdollLimb[] = specs.map((sp) => {
    const mesh = new THREE.Mesh(sp.geo, sp.mat);
    mesh.castShadow = true;
    group.add(mesh);
    return {
      mesh,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      rx: 0, ry: 0, rz: 0,
      vrx: 0, vry: 0, vrz: 0,
      radius: sp.radius,
    };
  });

  return {
    group,
    limbs,
    active: false,
    setColors: (hex: string) => {
      accentMat.color.set(hex);
    },
  };
}

export type VehicleType = 'sedan' | 'suv' | 'coupe' | 'taxi' | 'truck';

export function buildTrafficCar(colorHex: number, vType: VehicleType = 'sedan'): THREE.Group {
  const car = new THREE.Group();
  const paintHex = vType === 'taxi' ? 0xfacc15 : vType === 'truck' ? 0xf8fafc : colorHex;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: vType === 'truck' ? 0.18 : 0.62,
    roughness: vType === 'truck' ? 0.45 : 0.2,
    clearcoat: vType === 'truck' ? 0.2 : 0.9,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    metalness: 0.92,
    roughness: 0.08,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.25 });

  let length = 4.4;
  let width = 1.92;
  if (vType === 'suv') {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.92, 4.75), bodyMat);
    lower.position.y = 0.72; lower.castShadow = true; car.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.68, 3.15), glassMat);
    cabin.position.set(0, 1.44, 0.22); cabin.castShadow = true; car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.1, 2.95), bodyMat);
    roof.position.set(0, 1.82, 0.24); car.add(roof);
    length = 4.75; width = 2.08;
  } else if (vType === 'truck') {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.85, 1.8), bodyMat);
    cab.position.set(0, 1.25, -2.1); cab.castShadow = true; car.add(cab);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.72, 0.12), glassMat);
    win.position.set(0, 1.65, -3.0); car.add(win);
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.35, 4.6), bodyMat);
    box.position.set(0, 1.72, 1.15); box.castShadow = true; car.add(box);
    length = 6.2; width = 2.26;
  } else {
    const isCoupe = vType === 'coupe';
    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(isCoupe ? 2.02 : 1.92, isCoupe ? 0.62 : 0.72, isCoupe ? 4.45 : 4.35),
      bodyMat,
    );
    lower.position.y = isCoupe ? 0.56 : 0.62; lower.castShadow = true; car.add(lower);
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(isCoupe ? 1.66 : 1.68, isCoupe ? 0.48 : 0.58, isCoupe ? 2.05 : 2.25),
      glassMat,
    );
    cabin.position.set(0, isCoupe ? 1.06 : 1.24, 0.15); cabin.castShadow = true; car.add(cabin);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(isCoupe ? 1.62 : 1.64, 0.08, isCoupe ? 1.5 : 1.85),
      bodyMat,
    );
    roof.position.set(0, isCoupe ? 1.32 : 1.54, 0.18); car.add(roof);

    if (vType === 'taxi') {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.2, 0.28),
        new THREE.MeshBasicMaterial({ color: 0xfef08a }),
      );
      sign.position.set(0, 1.68, 0.1);
      car.add(sign);
    }
  }

  // Detailed Wheels + Alloy Rims
  const wheelR = vType === 'suv' || vType === 'truck' ? 0.42 : 0.36;
  const wheelGeo = new THREE.CylinderGeometry(wheelR, wheelR, 0.26, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(wheelR * 0.58, wheelR * 0.58, 0.28, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const wz = length * 0.31;
  const wx = width * 0.47;
  for (const [x, z] of [[-wx, -wz], [wx, -wz], [-wx, wz], [wx, wz]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(x, wheelR, z);
    car.add(w);
    const rm = new THREE.Mesh(rimGeo, rimMat);
    rm.position.set(x, wheelR, z);
    car.add(rm);
  }

  // Headlights & Taillights
  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tlMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const fz = -length * 0.5 - 0.02;
  const bz = length * 0.5 + 0.02;
  for (const sx of [-width * 0.34, width * 0.34]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.06), hlMat);
    hl.position.set(sx, 0.66, fz);
    car.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.06), tlMat);
    tl.position.set(sx, 0.7, bz);
    car.add(tl);
  }

  return car;
}

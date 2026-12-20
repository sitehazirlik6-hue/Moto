import type {
  BikeClass,
  BikeTelemetry,
  BiomeId,
  CustomizationState,
  InputState,
  PhysicsAssistLevel,
  SurfaceType,
  TransmissionMode,
} from '../types/game';
import { BIKES } from '../data/bikes';
import { BIOME_SPAWNS } from '../data/tracks';
import {
  getCityBuildings,
  getGroundInfo,
  WORLD_HALF_SIZE,
} from './worldTerrain';

export interface TrafficCollider {
  x: number;
  z: number;
  radius: number;
}

export interface PhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  yawRate: number;
  roll: number;      // + = lean right (rad)
  rollVel: number;
  pitch: number;     // + = nose up / wheelie (rad)
  pitchVel: number;
  steerAngle: number;
  wheelSpin: number;
  frontComp: number;
  rearComp: number;
  rpm: number;
  gear: number;
  riderLeanX: number;
  riderLeanY: number;
  slipRatio: number;
  nitroFuel: number; // 0..100
  isBoosting: boolean;
  airTime: number;
  isAirborne: boolean;
  crashed: boolean;
  justCrashed: boolean;
  crashTimer: number;
  crashReason: 'impact' | 'lowside' | 'highside' | null;
  crashImpactKmh: number;
  crashLaunchVx: number;
  crashLaunchVy: number;
  crashLaunchVz: number;
  stuntPoints: number;
  lastLandingThud: number;
  surface: SurfaceType;
  biome: BiomeId;
}

const GRAVITY = 9.81;
const FIXED_DT = 1 / 120;

export function createInitialPhysicsState(biome: BiomeId = 'city'): PhysicsState {
  const spawn = BIOME_SPAWNS[biome];
  const ground = getGroundInfo(spawn.x, spawn.z);
  return {
    x: spawn.x,
    y: ground.height,
    z: spawn.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: spawn.yaw,
    yawRate: 0,
    roll: 0,
    rollVel: 0,
    pitch: 0,
    pitchVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    frontComp: 0.22,
    rearComp: 0.22,
    rpm: 1600,
    gear: 1,
    riderLeanX: 0,
    riderLeanY: 0,
    slipRatio: 0,
    nitroFuel: 100,
    isBoosting: false,
    airTime: 0,
    isAirborne: false,
    crashed: false,
    justCrashed: false,
    crashTimer: 0,
    crashReason: null,
    crashImpactKmh: 0,
    crashLaunchVx: 0,
    crashLaunchVy: 0,
    crashLaunchVz: 0,
    stuntPoints: 0,
    lastLandingThud: 0,
    surface: ground.surface,
    biome: ground.biome,
  };
}

export class MotorcyclePhysicsEngine {
  public state: PhysicsState;
  private accumulator = 0;
  private shiftCooldown = 0;

  constructor(initialBiome: BiomeId = 'city') {
    this.state = createInitialPhysicsState(initialBiome);
  }

  public resetToBiome(biome: BiomeId) {
    this.state = createInitialPhysicsState(biome);
    this.accumulator = 0;
  }

  public recoverToRoad() {
    const s = this.state;
    const g = getGroundInfo(s.x, s.z);
    s.y = g.height + 0.04;
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    s.roll = 0;
    s.rollVel = 0;
    s.pitch = 0;
    s.pitchVel = 0;
    s.yawRate = 0;
    s.steerAngle = 0;
    s.gear = 1;
    s.rpm = 1600;
    s.slipRatio = 0;
    s.isBoosting = false;
    s.crashed = false;
    s.justCrashed = false;
    s.crashTimer = 0;
    s.crashReason = null;
    s.crashImpactKmh = 0;
  }

  public step(
    rawDt: number,
    input: InputState,
    bikeId: BikeClass,
    custom: CustomizationState,
    assist: PhysicsAssistLevel,
    transmission: TransmissionMode,
    trafficColliders: TrafficCollider[],
  ): BikeTelemetry {
    const dt = Math.min(rawDt, 0.05);
    this.accumulator += dt;
    this.state.lastLandingThud = 0;
    this.state.justCrashed = false;

    if (this.shiftCooldown > 0) this.shiftCooldown -= dt;

    const spec = BIKES[bikeId];
    if (input.shiftUpPressed && this.state.gear < 6 && this.shiftCooldown <= 0) {
      this.state.gear += 1;
      this.shiftCooldown = 0.14;
    }
    if (input.shiftDownPressed && this.state.gear > 0 && this.shiftCooldown <= 0) {
      this.state.gear -= 1;
      this.shiftCooldown = 0.14;
    }
    if (input.resetPressed) {
      this.recoverToRoad();
    }

    while (this.accumulator >= FIXED_DT) {
      this.subStep(FIXED_DT, input, bikeId, custom, assist, transmission, trafficColliders);
      this.accumulator -= FIXED_DT;
    }

    const speedMs = Math.hypot(this.state.vx, this.state.vz);
    const speedKmh = speedMs * 3.6;
    const pitchDeg = (this.state.pitch * 180) / Math.PI;
    const leanDeg = (this.state.roll * 180) / Math.PI;

    return {
      speedKmh,
      rpm: this.state.rpm,
      maxRpm: spec.maxRpm,
      gear: this.state.gear,
      leanDeg,
      pitchDeg,
      frontCompression: this.state.frontComp,
      rearCompression: this.state.rearComp,
      slipRatio: this.state.slipRatio,
      throttle: input.throttle,
      frontBrake: input.frontBrake,
      rearBrake: input.rearBrake,
      nitroFuel: this.state.nitroFuel,
      isBoosting: this.state.isBoosting,
      isWheelie: !this.state.isAirborne && pitchDeg > 11 && speedKmh > 12,
      isStoppie: !this.state.isAirborne && pitchDeg < -9 && speedKmh > 10,
      isAirborne: this.state.isAirborne,
      airTime: this.state.airTime,
      biome: this.state.biome,
      surface: this.state.surface,
      posX: this.state.x,
      posZ: this.state.z,
      headingRad: this.state.yaw,
      crashed: this.state.crashed,
      crashReason: this.state.crashReason,
      crashImpactKmh: this.state.crashImpactKmh,
      stuntPoints: Math.floor(this.state.stuntPoints),
    };
  }

  private subStep(
    dt: number,
    input: InputState,
    bikeId: BikeClass,
    custom: CustomizationState,
    assist: PhysicsAssistLevel,
    transmission: TransmissionMode,
    trafficColliders: TrafficCollider[],
  ) {
    const s = this.state;
    const spec = BIKES[bikeId];

    if (s.crashed) {
      s.crashTimer += dt;
      s.isBoosting = false;
      const ground = getGroundInfo(s.x, s.z);
      s.vx *= Math.exp(-2.1 * dt);
      s.vz *= Math.exp(-2.1 * dt);
      s.vy -= GRAVITY * dt;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.y += s.vy * dt;
      if (s.y < ground.height) {
        s.y = ground.height;
        s.vy = -s.vy * 0.28;
        if (Math.abs(s.vy) < 0.6) s.vy = 0;
      }
      // Slide bike onto its side naturally
      s.roll += (Math.sign(s.roll || 1) * 1.42 - s.roll) * 5.2 * dt;
      s.pitch *= Math.exp(-3.5 * dt);
      s.yaw += s.yawRate * dt;
      s.yawRate *= Math.exp(-2.4 * dt);
      s.rpm = Math.max(0, s.rpm - 5000 * dt);
      return;
    }

    // Local basis vectors (-Z is forward)
    const sinY = Math.sin(s.yaw);
    const cosY = Math.cos(s.yaw);
    const fwdX = -sinY;
    const fwdZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    let vForward = s.vx * fwdX + s.vz * fwdZ;
    let vLateral = s.vx * rightX + s.vz * rightZ;
    const speedMs = Math.hypot(vForward, vLateral);
    const speedKmh = speedMs * 3.6;

    // Smooth Nitro Boost tank management
    const wantsBoost = input.boost > 0.1 && (input.throttle > 0.05 || speedKmh > 10);
    if (wantsBoost && s.nitroFuel > 1) {
      s.isBoosting = true;
      s.nitroFuel = Math.max(0, s.nitroFuel - 26 * dt);
    } else {
      s.isBoosting = false;
      s.nitroFuel = Math.min(100, s.nitroFuel + 8.5 * dt);
    }

    // Smooth rider weight transfer
    const targetLeanX = Math.max(-1, Math.min(1, input.leanX + input.steer * 0.65));
    const targetLeanY = Math.max(-1, Math.min(1, input.leanY));
    s.riderLeanX += (targetLeanX - s.riderLeanX) * Math.min(1, 11 * dt);
    s.riderLeanY += (targetLeanY - s.riderLeanY) * Math.min(1, 9.5 * dt);

    // Sample terrain beneath both wheels
    const halfWB = spec.wheelbase * 0.5;
    const gCenter = getGroundInfo(s.x, s.z);
    const gFront = getGroundInfo(s.x + fwdX * halfWB, s.z + fwdZ * halfWB);
    const gRear = getGroundInfo(s.x - fwdX * halfWB, s.z - fwdZ * halfWB);
    s.surface = gCenter.surface;
    s.biome = gCenter.biome;

    const isOffroad = gCenter.surface === 'dirt' || gCenter.surface === 'mud' || gCenter.surface === 'grass';
    const baseCompoundGrip = isOffroad ? spec.dirtGrip : spec.asphaltGrip;
    const tireGrip = baseCompoundGrip * gCenter.friction;

    const terrainPitch = Math.atan2(gFront.height - gRear.height, spec.wheelbase);
    const wheelClearance = s.y - gCenter.height;
    const wasAirborne = s.isAirborne;
    s.isAirborne = wheelClearance > 0.22 || (s.vy > 1.4 && wheelClearance > 0.08);

    if (!s.isAirborne) {
      if (wasAirborne && s.airTime > 0.28) {
        const impactVel = Math.max(0, -s.vy);
        const thud = Math.min(1, impactVel / 10);
        s.lastLandingThud = thud;

        const rollDiff = Math.abs(s.roll);
        const pitchErr = Math.abs(s.pitch - terrainPitch);
        if (
          (assist === 'pro' && (rollDiff > 0.92 || pitchErr > 0.98)) ||
          (assist === 'assisted' && rollDiff > 1.25)
        ) {
          this.triggerCrash('impact', speedKmh + impactVel * 3.6);
          return;
        }
        s.stuntPoints += Math.round(s.airTime * 200);
        s.frontComp = Math.min(1, s.frontComp + thud * 0.72);
        s.rearComp = Math.min(1, s.rearComp + thud * 0.78);
      }
      s.airTime = 0;

      // Grounded vertical spring-damper follow (smooth over city curbs!)
      const disp = gCenter.height - s.y;
      const suspStiff = 155 * custom.suspensionStiffness;
      const suspDamp = 26 * custom.reboundDamping;
      s.vy += (disp * suspStiff - s.vy * suspDamp) * dt;
      s.y += s.vy * dt;
      if (s.y < gCenter.height - 0.06) {
        s.y = gCenter.height - 0.06;
        if (s.vy < 0) s.vy = 0;
      }

      const pitchOffset = Math.sin(s.pitch - terrainPitch) * halfWB;
      const fTarget = Math.max(
        0,
        Math.min(1, 0.22 + (input.frontBrake * 0.48 - input.throttle * 0.28 + s.riderLeanY * 0.22 - pitchOffset * 1.3)),
      );
      const rTarget = Math.max(
        0,
        Math.min(1, 0.22 + (input.throttle * 0.44 - input.frontBrake * 0.24 - s.riderLeanY * 0.24 + pitchOffset * 1.3)),
      );
      s.frontComp += (fTarget - s.frontComp) * Math.min(1, 14 * dt);
      s.rearComp += (rTarget - s.rearComp) * Math.min(1, 14 * dt);
    } else {
      s.airTime += dt;
      s.vy -= GRAVITY * dt;
      s.y += s.vy * dt;

      // Mid-air pitch & whip control
      s.pitchVel += (-s.riderLeanY * 3.8 + input.throttle * 1.2 - input.rearBrake * 2.2 - s.pitchVel * 2.3) * dt;
      s.pitch = Math.max(-1.25, Math.min(1.25, s.pitch + s.pitchVel * dt));

      s.rollVel += (input.steer * 2.8 + s.riderLeanX * 1.4 - s.rollVel * 2.4) * dt;
      s.roll = Math.max(-1.2, Math.min(1.2, s.roll + s.rollVel * dt));

      s.frontComp += (0.04 - s.frontComp) * 6 * dt;
      s.rearComp += (0.04 - s.rearComp) * 6 * dt;

      if (s.y <= gCenter.height) s.y = gCenter.height;
    }

    // --- ENGINE, GEARBOX & ACCELERATION ---
    if (transmission === 'auto' && !s.isAirborne) {
      if (s.gear === 0) s.gear = 1;
      const upRpm = spec.redlineRpm * 0.94;
      const downRpm = spec.idleRpm + (spec.maxRpm - spec.idleRpm) * 0.36;
      if (s.rpm > upRpm && s.gear < 6 && this.shiftCooldown <= 0) {
        s.gear += 1;
        this.shiftCooldown = 0.22;
      } else if (s.rpm < downRpm && s.gear > 1 && this.shiftCooldown <= 0) {
        s.gear -= 1;
        this.shiftCooldown = 0.22;
      }
    }

    const gearRatio = s.gear === 0 ? 0 : spec.gearRatios[s.gear] * spec.finalDrive;
    const wheelRadius = spec.fairingStyle === 'mx' ? 0.33 : 0.315;
    const wheelRpm = (Math.max(0, vForward) / (2 * Math.PI * wheelRadius)) * 60;
    const coupledRpm = s.gear === 0 || input.clutch ? s.rpm : wheelRpm * gearRatio;

    const effThrottle = s.isBoosting ? Math.max(0.85, input.throttle) : input.throttle;

    if (s.gear === 0 || input.clutch || s.isAirborne) {
      const targetFreeRpm = spec.idleRpm + effThrottle * (spec.maxRpm - spec.idleRpm);
      s.rpm += (targetFreeRpm - s.rpm) * Math.min(1, (effThrottle > 0.1 ? 9 : 4.5) * dt);
    } else {
      const targetRpm = Math.max(
        spec.idleRpm,
        coupledRpm + effThrottle * (s.isBoosting ? 1350 : 880) * (1 + s.slipRatio * 0.8),
      );
      s.rpm += (targetRpm - s.rpm) * Math.min(1, 18 * dt);
    }
    if (s.rpm > spec.maxRpm) {
      s.rpm = spec.maxRpm - Math.abs(Math.sin(performance.now() * 0.045)) * 380;
    }

    const rpmNorm = Math.max(0, Math.min(1, (s.rpm - spec.idleRpm) / (spec.maxRpm - spec.idleRpm)));
    const torqueCurve = 0.65 + 0.35 * Math.sin(rpmNorm * Math.PI * 0.85);
    const revLimCut = s.rpm >= spec.maxRpm - 180 && !s.isBoosting ? 0.2 : 1.0;
    const boostMult = s.isBoosting ? spec.nitroPower : 1.0;

    let driveForce = 0;
    if (!s.isAirborne && s.gear > 0 && !input.clutch) {
      const engineTorque = spec.torquePeak * effThrottle * torqueCurve * revLimCut * boostMult;
      // Snappy responsive launch scaling
      driveForce = ((engineTorque * gearRatio) / wheelRadius) * 1.18;
    }

    const maxBrakeForce = spec.massKg * GRAVITY * tireGrip * 1.38;
    const frontBrakeForce = input.frontBrake * maxBrakeForce * 0.78;
    const rearBrakeForce = input.rearBrake * maxBrakeForce * 0.48;
    const engineBrakeForce =
      !s.isAirborne && effThrottle < 0.05 && vForward > 1.5 && s.gear > 0
        ? spec.massKg * 1.65 * (spec.gearRatios[s.gear] / 1.5)
        : 0;

    const aeroDrag = 0.24 * vForward * Math.abs(vForward);
    const rollingDrag = 12 * Math.sign(vForward) * Math.min(1, Math.abs(vForward));
    const slopeGravityForce = spec.massKg * GRAVITY * Math.sin(terrainPitch);

    const maxRearTraction =
      spec.massKg * GRAVITY * 0.85 * tireGrip * (s.isBoosting ? 1.3 : 1.0) * (1 - Math.abs(s.roll) * 0.22);
    let slip = 0;
    if (!s.isAirborne) {
      if (driveForce > maxRearTraction) {
        slip = Math.min(1, (driveForce - maxRearTraction) / (maxRearTraction + 1));
        driveForce = maxRearTraction + (driveForce - maxRearTraction) * 0.42;
      }
      if (input.rearBrake > 0.5 && speedKmh > 18) {
        slip = Math.max(slip, 0.58);
      }
    }
    s.slipRatio += (slip - s.slipRatio) * Math.min(1, 10 * dt);

    if (!s.isAirborne) {
      let netLongForce = driveForce - aeroDrag - rollingDrag - slopeGravityForce;
      if (vForward > 0.2) {
        netLongForce -= frontBrakeForce + rearBrakeForce + engineBrakeForce;
      } else if (vForward < -0.2) {
        netLongForce += frontBrakeForce + rearBrakeForce;
      } else if (input.frontBrake > 0.25 && effThrottle < 0.05) {
        netLongForce -= spec.massKg * 2.8;
      }

      vForward += (netLongForce / spec.massKg) * dt;
      if (vForward < -3.0) vForward = -3.0;
      const maxSpeedMs = (spec.topSpeedKmh * (s.isBoosting ? 1.18 : 1.0)) / 3.6;
      if (vForward > maxSpeedMs) vForward = maxSpeedMs;
    }

    // --- TUNED STEERING, LEAN & COUNTER-STEER PHYSICS ---
    const maxLeanRad = (spec.maxLeanDeg * Math.PI) / 180;
    const speedFactor = Math.min(1, speedMs / 10);

    if (!s.isAirborne) {
      const steerInput = input.steer;
      const leanAuthority = Math.min(1, speedMs / 3.2);
      const desiredLean =
        Math.max(-1, Math.min(1, steerInput * 0.9 + s.riderLeanX * 0.25)) *
        maxLeanRad *
        leanAuthority;

      const leanResp = assist === 'pro' ? 12.0 : 14.5;
      const leanDamp = assist === 'pro' ? 7.2 : 9.6;
      const leanTorque = (desiredLean - s.roll) * leanResp - s.rollVel * leanDamp;
      s.rollVel += leanTorque * dt;
      s.roll += s.rollVel * dt;

      // Lowside grip check (more forgiving than before unless really pushing!)
      const gripLeanLimit = maxLeanRad * (0.94 + 0.14 * gCenter.friction);
      if (Math.abs(s.roll) > gripLeanLimit + (assist === 'pro' ? 0.14 : 0.4)) {
        if (assist === 'pro') {
          this.triggerCrash('lowside', speedKmh);
          return;
        }
        s.roll = Math.sign(s.roll) * gripLeanLimit;
        s.rollVel *= 0.35;
      }

      // Predictable, planted turning rate matched directly to lean angle
      const lowSpeedSteer = -steerInput * (1 - speedFactor * 0.7) * 2.1 * (vForward >= -0.2 ? 1 : -1);
      const leanTurnRate =
        speedMs > 1.5
          ? (-Math.tan(s.roll) * GRAVITY * (0.92 + 0.22 * tireGrip)) /
            Math.max(speedMs, 5.5)
          : 0;
      const driftBoost = s.slipRatio > 0.32 ? -steerInput * s.slipRatio * 0.95 : 0;

      const targetYawRate = leanTurnRate + lowSpeedSteer + driftBoost;
      s.yawRate += (targetYawRate - s.yawRate) * Math.min(1, 14 * dt);
      s.yaw += s.yawRate * dt;

      // Visually realistic handlebar turn (visible in 1st-person cockpit!)
      const targetBar =
        steerInput * (1 - speedFactor * 0.58) * 0.52 -
        steerInput * speedFactor * 0.08;
      s.steerAngle += (targetBar - s.steerAngle) * Math.min(1, 15 * dt);

      // Lateral tire damping keeps bike planted around fast sweepers
      const latDamp = (10.5 * tireGrip) / (1 + s.slipRatio * 2.2);
      vLateral *= Math.exp(-latDamp * dt);

      // Wheelie & Stoppie pitch
      const wheelieDrive = driveForce / (spec.massKg * GRAVITY);
      const wheelieTorque =
        driveForce > 120 && s.gear <= 4
          ? wheelieDrive * (s.isBoosting ? 1.05 : 0.72) * Math.max(0.18, -s.riderLeanY + 0.28)
          : 0;
      const stoppieTorque =
        input.frontBrake > 0.3 && vForward > 4.5
          ? -input.frontBrake * (0.42 + Math.max(0, s.riderLeanY) * 0.45)
          : 0;

      const targetPitch = Math.max(
        -0.38,
        Math.min(
          0.92,
          terrainPitch + Math.max(0, wheelieTorque - 0.38) * 0.75 + stoppieTorque * 0.55,
        ),
      );
      s.pitchVel += ((targetPitch - s.pitch) * 19 - s.pitchVel * 7.8) * dt;
      s.pitch += s.pitchVel * dt;

      if (assist === 'pro' && s.pitch - terrainPitch > 1.08) {
        this.triggerCrash('highside', speedKmh);
        return;
      }

      const pitchRel = ((s.pitch - terrainPitch) * 180) / Math.PI;
      if (pitchRel > 11 && speedKmh > 16) s.stuntPoints += 50 * dt;
      if (s.slipRatio > 0.38 && speedKmh > 25) s.stuntPoints += 40 * dt;
    }

    s.vx = fwdX * vForward + rightX * vLateral;
    s.vz = fwdZ * vForward + rightZ * vLateral;

    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.wheelSpin += (vForward / wheelRadius) * dt;

    // World boundary clamp
    const bound = WORLD_HALF_SIZE - 45;
    if (s.x > bound) { s.x = bound; s.vx = -Math.abs(s.vx) * 0.4; }
    else if (s.x < -bound) { s.x = -bound; s.vx = Math.abs(s.vx) * 0.4; }
    if (s.z > bound) { s.z = bound; s.vz = -Math.abs(s.vz) * 0.4; }
    else if (s.z < -bound) { s.z = -bound; s.vz = Math.abs(s.vz) * 0.4; }

    // City building collisions (triggers RAGDOLL crash!)
    if (s.x > -660 && s.x < 460 && s.z > -660 && s.z < 400) {
      const buildings = getCityBuildings();
      const r = 0.65;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (s.x + r > b.minX && s.x - r < b.maxX && s.z + r > b.minZ && s.z - r < b.maxZ) {
          if (speedKmh > 20) {
            this.triggerCrash('impact', speedKmh);
            return;
          }
          const overlapL = s.x + r - b.minX;
          const overlapR = b.maxX - (s.x - r);
          const overlapT = s.z + r - b.minZ;
          const overlapB = b.maxZ - (s.z - r);
          const minOverlap = Math.min(overlapL, overlapR, overlapT, overlapB);
          if (minOverlap === overlapL) { s.x = b.minX - r; s.vx = -Math.abs(s.vx) * 0.3; }
          else if (minOverlap === overlapR) { s.x = b.maxX + r; s.vx = Math.abs(s.vx) * 0.3; }
          else if (minOverlap === overlapT) { s.z = b.minZ - r; s.vz = -Math.abs(s.vz) * 0.3; }
          else { s.z = b.maxZ + r; s.vz = Math.abs(s.vz) * 0.3; }
        }
      }
    }

    // Traffic bot vehicle collisions (triggers dramatic RAGDOLL launch!)
    for (let i = 0; i < trafficColliders.length; i++) {
      const car = trafficColliders[i];
      const dx = s.x - car.x;
      const dz = s.z - car.z;
      const distSq = dx * dx + dz * dz;
      const hitDist = car.radius + 0.72;
      if (distSq < hitDist * hitDist) {
        if (speedKmh > 18) {
          this.triggerCrash('impact', speedKmh);
          return;
        }
        const dist = Math.sqrt(distSq) || 0.1;
        const nx = dx / dist;
        const nz = dz / dist;
        s.x = car.x + nx * hitDist;
        s.z = car.z + nz * hitDist;
        s.vx = nx * 3.5;
        s.vz = nz * 3.5;
      }
    }
  }

  private triggerCrash(reason: 'impact' | 'lowside' | 'highside', impactKmh: number) {
    const s = this.state;
    s.crashed = true;
    s.justCrashed = true;
    s.crashTimer = 0;
    s.crashReason = reason;
    s.crashImpactKmh = Math.round(impactKmh);
    s.isBoosting = false;

    // Launch rider ragdoll forward/up with full crash momentum!
    const speedFactor = Math.max(0.65, Math.min(1.6, impactKmh / 65));
    s.crashLaunchVx = s.vx * 1.12 + (Math.random() - 0.5) * 4;
    s.crashLaunchVy = 4.8 + speedFactor * 4.2;
    s.crashLaunchVz = s.vz * 1.12 + (Math.random() - 0.5) * 4;

    // Knock bike violently sideways/upward
    s.vy = Math.max(s.vy, 3.6);
    s.yawRate = (Math.random() > 0.5 ? 1 : -1) * (3.5 + speedFactor * 2.5);
    s.vx *= 0.45;
    s.vz *= 0.45;
  }
}

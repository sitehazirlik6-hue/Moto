export type Language = 'tr' | 'en';

export type BiomeId = 'city' | 'highway' | 'mountain' | 'mx';

export type AtmosphereMode = 'day' | 'sunset' | 'night_rain';

export type TrafficDensity = 'off' | 'low' | 'normal' | 'high';

export type BikeClass =
  | 'supersport'
  | 'v4track'
  | 'hypertourer'
  | 'naked'
  | 'mx450'
  | 'mx250_2t'
  | 'supermoto'
  | 'adventure';

export type CameraMode = 'chase' | 'cockpit' | 'helmet' | 'orbit';

export type PhysicsAssistLevel = 'pro' | 'assisted';

export type TouchLayoutMode = 'buttons' | 'joystick' | 'tilt';

export type TransmissionMode = 'auto' | 'manual';

export interface BikeSpec {
  id: BikeClass;
  name: string;
  subtitleTr: string;
  subtitleEn: string;
  categoryTr: string;
  categoryEn: string;
  displacement: string;
  horsepower: number;
  topSpeedKmh: number;
  maxRpm: number;
  idleRpm: number;
  redlineRpm: number;
  massKg: number;
  wheelbase: number;
  frontTravel: number;
  rearTravel: number;
  springStiffness: number;
  damping: number;
  maxLeanDeg: number;
  asphaltGrip: number;
  dirtGrip: number;
  gearRatios: number[];
  finalDrive: number;
  torquePeak: number;
  nitroPower: number; // multiplier bonus when boosting
  soundProfile: 'inline4' | 'v4' | 'hyper4' | 'twin' | 'single4t' | 'twoStroke' | 'supermoto' | 'boxer';
  defaultColor: string;
  defaultRimColor: string;
  fairingStyle: 'sport' | 'naked' | 'mx' | 'supermoto' | 'adv' | 'hyper';
}

export interface CustomizationState {
  bikeId: BikeClass;
  bodyColor: string;
  rimColor: string;
  exhaustStyle: 'titanium' | 'carbon' | 'chrome';
  suspensionStiffness: number; // 0.7 to 1.3 multiplier
  reboundDamping: number; // 0.7 to 1.3 multiplier
}

export interface GameSettings {
  language: Language;
  riderName: string;
  atmosphere: AtmosphereMode;
  traffic: TrafficDensity;
  assistLevel: PhysicsAssistLevel;
  transmission: TransmissionMode;
  touchMode: TouchLayoutMode;
  showTouchControls: 'auto' | 'always' | 'off';
  cameraMode: CameraMode;
  soundEnabled: boolean;
  volume: number;
  graphicsQuality: 'high' | 'balanced';
}

export interface InputState {
  throttle: number; // 0..1
  frontBrake: number; // 0..1
  rearBrake: number; // 0..1
  boost: number; // 0..1 nitro / turbo boost
  steer: number; // -1 (left) .. +1 (right)
  leanX: number; // -1 (left) .. +1 (right) rider weight
  leanY: number; // -1 (back/wheelie) .. +1 (forward/tuck) rider weight
  clutch: boolean;
  shiftUpPressed: boolean;
  shiftDownPressed: boolean;
  cameraTogglePressed: boolean;
  resetPressed: boolean;
}

export interface BikeTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number; // 0 = N, 1..6
  leanDeg: number;
  pitchDeg: number;
  frontCompression: number; // 0..1
  rearCompression: number; // 0..1
  slipRatio: number; // 0..1
  throttle: number;
  frontBrake: number;
  rearBrake: number;
  nitroFuel: number; // 0..100
  isBoosting: boolean;
  isWheelie: boolean;
  isStoppie: boolean;
  isAirborne: boolean;
  airTime: number;
  biome: BiomeId;
  surface: SurfaceType;
  posX: number;
  posZ: number;
  headingRad: number;
  crashed: boolean;
  crashReason: 'impact' | 'lowside' | 'highside' | null;
  crashImpactKmh: number;
  stuntPoints: number;
}

export type SurfaceType = 'asphalt' | 'dirt' | 'mud' | 'grass' | 'curb' | 'wood';

export interface GroundInfo {
  height: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  surface: SurfaceType;
  biome: BiomeId;
  friction: number;
}

export interface CheckpointPoint {
  x: number;
  z: number;
  radius: number;
  yaw: number;
}

export interface TimeTrialTrack {
  id: string;
  biome: BiomeId;
  nameTr: string;
  nameEn: string;
  descTr: string;
  descEn: string;
  lengthKm: number;
  checkpoints: CheckpointPoint[];
}

export interface TimeTrialState {
  activeTrackId: string | null;
  currentCheckpoint: number;
  totalCheckpoints: number;
  elapsedMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  finished: boolean;
}

export interface LeaderboardEntry {
  id: string;
  trackId: string;
  riderName: string;
  bikeId: BikeClass;
  lapMs: number;
  createdAt: number;
}

export interface RemoteRiderState {
  id: string;
  name: string;
  bikeId: BikeClass;
  bodyColor: string;
  rimColor: string;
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
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

export interface OnlineState {
  connected: boolean;
  mode: 'offline' | 'public' | 'private';
  roomCode: string;
  selfId: string | null;
  riders: RemoteRiderState[];
  leaderboards: Record<string, LeaderboardEntry[]>;
  messages: ChatMessage[];
  error: string | null;
}

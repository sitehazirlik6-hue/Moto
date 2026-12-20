import type { BiomeId, GroundInfo, SurfaceType } from '../types/game';

export const WORLD_HALF_SIZE = 2000; // 4km x 4km (-2000 .. +2000)

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  cx: number;
  cz: number;
  w: number;
  d: number;
  style: number;
}

export interface TreeInstanceData {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

// Deterministic pseudo-random helper
function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Mountain pass spline nodes (x, z, targetElevation)
const MOUNTAIN_ROAD_PTS: Array<[number, number, number]> = [
  [380, -160, 0.5],
  [480, -260, 5],
  [650, -340, 16],
  [820, -420, 30],
  [1000, -520, 46],
  [1120, -650, 62],
  [1240, -840, 80],
  [1320, -1050, 96],
  [1260, -1260, 110],
  [1150, -1400, 118],
  [960, -1480, 110],
  [780, -1520, 92],
  [600, -1380, 62],
  [520, -1160, 32],
  [560, -960, 8],
  [420, -900, 0.5],
];

// MX track loop nodes (x, z, baseH, featureType)
// featureType: 0 = flat, 1 = tabletop, 2 = whoops, 3 = bermLeft, 4 = bermRight, 5 = mudPit, 6 = doubleJump
const MX_TRACK_PTS: Array<[number, number, number, number]> = [
  [-820, 620, 0.2, 0],
  [-820, 740, 0.2, 1],   // Tabletop 1
  [-820, 870, 0.2, 2],   // Whoops section
  [-820, 1000, 0.3, 3],  // Left banked berm
  [-950, 1120, 0.4, 6],  // Double jump
  [-1100, 1140, 0.4, 3], // Sweeping left berm
  [-1240, 1040, 0.3, 5], // Mud pit straight
  [-1300, 880, 0.3, 1],  // Mega tabletop
  [-1260, 720, 0.3, 3],  // Hairpin berm
  [-1120, 600, 0.2, 2],  // Rhythm whoops
  [-960, 560, 0.2, 6],   // Finish double
  [-820, 620, 0.2, 0],
];

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number; signedSide: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  let t = lenSq > 0.0001 ? (wx * vx + wz * vz) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * vx;
  const cz = az + t * vz;
  const dx = px - cx;
  const dz = pz - cz;
  const dist = Math.hypot(dx, dz);
  const cross = vx * wz - vz * wx;
  return { dist, t, signedSide: cross >= 0 ? 1 : -1 };
}

function getMountainNoiseHeight(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0032) * Math.cos(z * 0.0032) * 58;
  const n2 = Math.sin(x * 0.0075 + 1.4) * Math.sin(z * 0.0068 - 0.8) * 26;
  const n3 = Math.cos((x + z) * 0.014) * 9;
  const ridge = Math.max(0, n1 + n2 + n3 + 48);
  // Blend smoothly from city/highway edge
  const maskX = smoothstep(340, 750, x);
  const maskZ = 1 - smoothstep(100, 450, z);
  return ridge * maskX * maskZ;
}

function getHighwayHeight(x: number, z: number): { onRoad: boolean; height: number } {
  // Northern express straight at z = -900, x in [-1450, 1050]
  if (z > -918 && z < -882 && x > -1450 && x < 1050) {
    // Elevated viaduct bridge between x = -280 and x = 180
    let bridgeH = 0.2;
    if (x > -280 && x < 180) {
      const u = (x + 280) / 460;
      bridgeH = 0.2 + Math.sin(u * Math.PI) * 6.8;
    }
    return { onRoad: true, height: bridgeH };
  }
  // Eastern express connector x = 900, z in [-900, 320]
  if (x > 884 && x < 916 && z >= -900 && z <= 320) {
    return { onRoad: true, height: 0.2 };
  }
  // Southern express connector z = 380, x in [-840, 900]
  if (z > 365 && z < 395 && x >= -840 && x <= 900) {
    return { onRoad: true, height: 0.2 };
  }
  // Western express connector x = -820, z in [-900, 620]
  if (x > -836 && x < -804 && z >= -900 && z <= 620) {
    return { onRoad: true, height: 0.2 };
  }
  return { onRoad: false, height: 0 };
}

export function getBiomeAt(x: number, z: number): BiomeId {
  if (x >= 380 && z <= 320) return 'mountain';
  if (x <= -420 && z >= 400) return 'mx';
  if (
    Math.abs(z + 900) < 40 ||
    Math.abs(x - 900) < 40 ||
    Math.abs(z - 380) < 35 ||
    Math.abs(x + 820) < 40
  ) {
    return 'highway';
  }
  if (x >= -640 && x <= 420 && z >= -640 && z <= 360) return 'city';
  return 'highway';
}

export function getRawHeightAndSurface(x: number, z: number): {
  height: number;
  surface: SurfaceType;
  biome: BiomeId;
  friction: number;
} {
  let height = 0;
  let surface: SurfaceType = 'grass';
  const biome = getBiomeAt(x, z);

  // 1. Base terrain (Mountain + outer border hills + gentle meadow undulation)
  const mountainH = getMountainNoiseHeight(x, z);
  height = mountainH;

  // Gentle rolling hills in outer countryside
  if (Math.abs(x) > 650 || Math.abs(z) > 650) {
    const gentle = Math.sin(x * 0.005) * Math.cos(z * 0.005) * 1.4;
    const flatMask = smoothstep(650, 950, Math.max(Math.abs(x), Math.abs(z)));
    // Keep MX park base flat before sculpting jumps
    const mxMask = x < -420 && z > 400 ? 0.15 : 1.0;
    height += gentle * flatMask * mxMask;
  }

  // Natural perimeter ridge beyond 1820m
  const radial = Math.max(Math.abs(x), Math.abs(z));
  if (radial > 1800) {
    const rim = smoothstep(1800, 2000, radial);
    height += rim * 38;
    surface = 'dirt';
  }

  // 2. City grid (flat asphalt avenues + raised sidewalks inside blocks)
  if (x >= -620 && x <= 420 && z >= -620 && z <= 360) {
    height = 0;
    const modX = Math.abs(((x + 8000) % 160) - 80); // road centers at multiples of 160 -> wait:
    // Let roads be at x = ..., -480, -320, -160, 0, 160, 320
    const distRoadX = Math.abs(x - Math.round(x / 160) * 160);
    const distRoadZ = Math.abs(z - Math.round(z / 160) * 160);
    if (distRoadX < 11 || distRoadZ < 11) {
      surface = 'asphalt';
      height = 0;
    } else if (distRoadX < 15 || distRoadZ < 15) {
      surface = 'curb';
      height = 0.08;
    } else {
      surface = 'curb';
      height = 0.08;
    }
  }

  // 3. Highway network (overrides terrain smoothly)
  const hw = getHighwayHeight(x, z);
  if (hw.onRoad) {
    height = hw.height;
    surface = 'asphalt';
  }

  // 4. Mountain pass asphalt road spline carving
  if (x >= 350 && z <= 100) {
    let bestDist = 9999;
    let bestElev = 0;
    for (let i = 0; i < MOUNTAIN_ROAD_PTS.length - 1; i++) {
      const a = MOUNTAIN_ROAD_PTS[i];
      const b = MOUNTAIN_ROAD_PTS[i + 1];
      const seg = distToSegment2D(x, z, a[0], a[1], b[0], b[1]);
      if (seg.dist < bestDist) {
        bestDist = seg.dist;
        bestElev = a[2] + (b[2] - a[2]) * seg.t;
      }
    }
    if (bestDist < 22) {
      const roadBlend = 1 - smoothstep(8.5, 22, bestDist);
      height = height * (1 - roadBlend) + bestElev * roadBlend;
      if (bestDist < 8.8) {
        surface = 'asphalt';
      } else if (bestDist < 12) {
        surface = 'dirt';
      }
    }
  }

  // 5. MX Dirt & Mud Park sculpting (jumps, whoops, berms, freestyle ramps)
  if (x <= -420 && z >= 400) {
    surface = 'grass';
    let bestDist = 9999;
    let bestSegIdx = 0;
    let bestT = 0;
    let bestSide = 1;
    let baseElev = 0.2;

    for (let i = 0; i < MX_TRACK_PTS.length - 1; i++) {
      const a = MX_TRACK_PTS[i];
      const b = MX_TRACK_PTS[i + 1];
      const seg = distToSegment2D(x, z, a[0], a[1], b[0], b[1]);
      if (seg.dist < bestDist) {
        bestDist = seg.dist;
        bestSegIdx = i;
        bestT = seg.t;
        bestSide = seg.signedSide;
        baseElev = a[2] + (b[2] - a[2]) * seg.t;
      }
    }

    if (bestDist < 18) {
      const feat = MX_TRACK_PTS[bestSegIdx][3];
      const trackMask = 1 - smoothstep(9.5, 17, bestDist);
      let featureH = 0;

      if (feat === 1) {
        // Tabletop jump: smooth ramp up -> flat deck -> smooth landing
        if (bestT > 0.15 && bestT < 0.85) {
          const u = (bestT - 0.15) / 0.7;
          if (u < 0.28) featureH = smoothstep(0, 0.28, u) * 3.4;
          else if (u < 0.68) featureH = 3.4;
          else featureH = (1 - smoothstep(0.68, 1, u)) * 3.4;
        }
      } else if (feat === 2) {
        // Rhythm whoops
        if (bestT > 0.1 && bestT < 0.9) {
          const wave = Math.sin(((bestT - 0.1) / 0.8) * Math.PI * 10);
          featureH = Math.max(0, wave) * 0.95;
        }
      } else if (feat === 3 || feat === 4) {
        // Banked outer berm
        const bermDir = feat === 3 ? 1 : -1;
        const outerRatio = Math.max(0, (bestSide * bermDir * bestDist) / 10);
        featureH = Math.pow(outerRatio, 1.5) * 2.4;
      } else if (feat === 6) {
        // Double jump (two sharp kickers)
        if (bestT > 0.15 && bestT < 0.42) {
          const u = (bestT - 0.15) / 0.27;
          featureH = Math.sin(u * Math.PI) * 2.8;
        } else if (bestT > 0.58 && bestT < 0.85) {
          const u = (bestT - 0.58) / 0.27;
          featureH = Math.sin(u * Math.PI) * 2.7;
        }
      }

      height = baseElev + featureH * trackMask;
      if (bestDist < 10.5) {
        surface = feat === 5 && bestT > 0.2 && bestT < 0.8 ? 'mud' : 'dirt';
      }
    }

    // Freestyle mega stunt ramp inside MX infield around (-1040, 860)
    if (x > -1065 && x < -1015 && z > 810 && z < 910) {
      const rampDistX = Math.abs(x + 1040);
      if (rampDistX < 9) {
        const u = (z - 820) / 55;
        if (u >= 0 && u <= 1) {
          height = Math.max(height, Math.pow(u, 1.35) * 5.2);
          surface = 'wood';
        }
      }
    }
  }

  const frictionMap: Record<SurfaceType, number> = {
    asphalt: 1.0,
    curb: 0.92,
    wood: 0.95,
    dirt: 0.78,
    grass: 0.65,
    mud: 0.48,
  };

  return {
    height,
    surface,
    biome,
    friction: frictionMap[surface],
  };
}

export function getGroundInfo(x: number, z: number): GroundInfo {
  const center = getRawHeightAndSurface(x, z);
  const eps = 0.6;
  const hL = getRawHeightAndSurface(x - eps, z).height;
  const hR = getRawHeightAndSurface(x + eps, z).height;
  const hD = getRawHeightAndSurface(x, z - eps).height;
  const hU = getRawHeightAndSurface(x, z + eps).height;

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;

  return {
    height: center.height,
    normalX: nx / len,
    normalY: ny / len,
    normalZ: nz / len,
    surface: center.surface,
    biome: center.biome,
    friction: center.friction,
  };
}

// Generate deterministic city building colliders (shared by renderer & physics)
let cachedBuildings: BuildingCollider[] | null = null;
export function getCityBuildings(): BuildingCollider[] {
  if (cachedBuildings) return cachedBuildings;
  const buildings: BuildingCollider[] = [];
  // City blocks centered between avenues at -560, -400, -240, -80, 80, 240
  const blockCenters = [-560, -400, -240, -80, 80, 240];
  for (const bx of blockCenters) {
    for (const bz of blockCenters) {
      if (bz > 250) continue;
      // Leave central plaza open at (-80, 80) and (80, 80)
      if (Math.abs(bx) === 80 && bz === 80) continue;

      // Place 2x2 buildings per city block with generous sidewalks
      const offsets = [
        [-34, -34],
        [34, -34],
        [-34, 34],
        [34, 34],
      ];
      for (let i = 0; i < offsets.length; i++) {
        const cx = bx + offsets[i][0];
        const cz = bz + offsets[i][1];
        const r = hash2D(cx, cz);
        const w = 36 + r * 14;
        const d = 36 + hash2D(cz, cx) * 14;
        const distCenter = Math.hypot(cx, cz);
        const height =
          distCenter < 280
            ? 28 + Math.floor(r * 58)
            : 14 + Math.floor(r * 28);
        buildings.push({
          cx,
          cz,
          w,
          d,
          height,
          minX: cx - w / 2,
          maxX: cx + w / 2,
          minZ: cz - d / 2,
          maxZ: cz + d / 2,
          style: Math.floor(r * 4),
        });
      }
    }
  }
  cachedBuildings = buildings;
  return buildings;
}

// Generate deterministic pine/urban trees outside roads
let cachedTrees: TreeInstanceData[] | null = null;
export function getWorldTrees(): TreeInstanceData[] {
  if (cachedTrees) return cachedTrees;
  const trees: TreeInstanceData[] = [];
  for (let i = 0; i < 650; i++) {
    const rx = (hash2D(i, 17) - 0.5) * 3400;
    const rz = (hash2D(31, i) - 0.5) * 3400;
    const ground = getRawHeightAndSurface(rx, rz);
    // Only place trees on grass, never on asphalt/dirt/mud/curb
    if (ground.surface !== 'grass') continue;
    // Avoid city interior
    if (rx > -640 && rx < 440 && rz > -640 && rz < 380) continue;
    // Avoid MX infield ramps
    if (rx > -1380 && rx < -740 && rz > 500 && rz < 1200) continue;

    trees.push({
      x: rx,
      y: ground.height,
      z: rz,
      scale: 0.75 + hash2D(i, 99) * 0.85,
      rotY: hash2D(53, i) * Math.PI * 2,
    });
  }
  cachedTrees = trees;
  return trees;
}

export function getTerrainRoadPaths() {
  return {
    mountainRoad: MOUNTAIN_ROAD_PTS,
    mxTrack: MX_TRACK_PTS,
  };
}

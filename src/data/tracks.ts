import type { BiomeId, TimeTrialTrack } from '../types/game';

export const BIOME_SPAWNS: Record<BiomeId, { x: number; z: number; yaw: number }> = {
  city: { x: 0, z: 80, yaw: 0 }, // Facing -Z down main downtown avenue
  highway: { x: -450, z: -900, yaw: -Math.PI / 2 }, // Facing +X on Express Highway straight
  mountain: { x: 480, z: -260, yaw: -Math.PI * 0.65 }, // Base of Alpine switchback road
  mx: { x: -820, z: 680, yaw: 0 }, // MX Dirt Park starting gate
};

export const TIME_TRIAL_TRACKS: TimeTrialTrack[] = [
  {
    id: 'city_gp',
    biome: 'city',
    nameTr: 'Şehir Bulvar GP',
    nameEn: 'Downtown Boulevard GP',
    descTr: 'Merkez bulvarlar ve çevre bağlantı virajlarında hızlı tur.',
    descEn: 'Fast technical loop through downtown avenues and plaza.',
    lengthKm: 2.1,
    checkpoints: [
      { x: 0, z: 60, radius: 18, yaw: 0 },
      { x: 0, z: -260, radius: 18, yaw: 0 },
      { x: 240, z: -260, radius: 18, yaw: -Math.PI / 2 },
      { x: 240, z: 60, radius: 18, yaw: Math.PI },
      { x: 0, z: 60, radius: 18, yaw: -Math.PI / 2 },
    ],
  },
  {
    id: 'highway_sprint',
    biome: 'highway',
    nameTr: 'Otoban Hız Rekoru',
    nameEn: 'Highway Top-Speed Sprint',
    descTr: 'Kuzey otoban düzlüğünde tam gaz hız ve yüksek hızlı viraj.',
    descEn: 'Flat-out highway sprint along the northern expressway.',
    lengthKm: 2.4,
    checkpoints: [
      { x: -700, z: -900, radius: 22, yaw: -Math.PI / 2 },
      { x: -100, z: -900, radius: 22, yaw: -Math.PI / 2 },
      { x: 500, z: -900, radius: 22, yaw: -Math.PI / 2 },
      { x: 900, z: -500, radius: 22, yaw: Math.PI },
      { x: 900, z: 100, radius: 22, yaw: Math.PI },
    ],
  },
  {
    id: 'alpine_climb',
    biome: 'mountain',
    nameTr: 'Dağ Geçidi Tırmanışı',
    nameEn: 'Alpine Switchback Climb',
    descTr: 'Zirveye uzanan keskin virajlı tırmanış etabı.',
    descEn: 'Technical climb up the winding alpine mountain pass.',
    lengthKm: 1.9,
    checkpoints: [
      { x: 480, z: -260, radius: 20, yaw: -Math.PI * 0.65 },
      { x: 820, z: -420, radius: 22, yaw: -Math.PI / 2 },
      { x: 1120, z: -650, radius: 22, yaw: -Math.PI * 0.3 },
      { x: 1320, z: -1050, radius: 24, yaw: 0 },
      { x: 1150, z: -1400, radius: 26, yaw: Math.PI * 0.4 },
    ],
  },
  {
    id: 'mx_nationals',
    biome: 'mx',
    nameTr: 'MX Süper Kross Etabı',
    nameEn: 'MX Nationals Circuit',
    descTr: 'Rampalar, ritim tümsekleri ve toprak virajlarda tam MX turu.',
    descEn: 'Full motocross circuit with tabletops, whoops, and berms.',
    lengthKm: 1.5,
    checkpoints: [
      { x: -820, z: 660, radius: 18, yaw: 0 },
      { x: -820, z: 980, radius: 18, yaw: 0 },
      { x: -1180, z: 1120, radius: 20, yaw: Math.PI / 2 },
      { x: -1280, z: 760, radius: 20, yaw: Math.PI },
      { x: -820, z: 660, radius: 18, yaw: -Math.PI / 2 },
    ],
  },
];

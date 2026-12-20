import * as THREE from 'three';

export interface WorldTextureSet {
  asphalt: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  highwayAsphalt: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  dirt: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  mud: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  buildingEmissives: THREE.CanvasTexture[];
  skyDay: THREE.CanvasTexture;
  skySunset: THREE.CanvasTexture;
  skyNight: THREE.CanvasTexture;
  carbon: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  cockpitCanvas: HTMLCanvasElement;
  cockpitCtx: CanvasRenderingContext2D;
  cockpitTexture: THREE.CanvasTexture;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function makeSkyTexture(
  topColor: string,
  midColor: string,
  horizonColor: string,
  sunColor: string,
  sunY: number,
  cloudAlpha: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, topColor);
  grad.addColorStop(0.45, midColor);
  grad.addColorStop(0.75, horizonColor);
  grad.addColorStop(1.0, horizonColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Soft sun glow
  const sg = ctx.createRadialGradient(512, sunY, 6, 512, sunY, 150);
  sg.addColorStop(0, sunColor);
  sg.addColorStop(0.35, 'rgba(255,220,160,0.35)');
  sg.addColorStop(1, 'rgba(255,220,160,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, 1024, 512);

  // Wispy procedural clouds
  if (cloudAlpha > 0) {
    ctx.fillStyle = `rgba(255,255,255,${cloudAlpha})`;
    for (let i = 0; i < 42; i++) {
      const cx = (i * 97 + Math.sin(i * 4.3) * 60) % 1024;
      const cy = 95 + (i % 7) * 28 + Math.cos(i * 2.1) * 14;
      const rw = 55 + (i % 5) * 28;
      const rh = 10 + (i % 4) * 6;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function createWorldTextures(maxAnisotropy: number): WorldTextureSet {
  // 1. High-detail City Asphalt with dashed lanes, double yellow center & tire wear tracks
  const [aspC, aspCtx] = makeCanvas(512, 512);
  const [bumpC, bumpCtx] = makeCanvas(512, 512);

  aspCtx.fillStyle = '#21252b';
  aspCtx.fillRect(0, 0, 512, 512);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, 512, 512);

  // Tire wear dark bands in each lane
  for (const wx of [75, 130, 185, 325, 380, 435]) {
    aspCtx.fillStyle = 'rgba(12, 14, 18, 0.32)';
    aspCtx.fillRect(wx - 14, 0, 28, 512);
  }

  // Fine mineral grain aggregate + bump
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 24 + Math.floor(Math.random() * 34);
    aspCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    aspCtx.fillRect(x, y, 2, 2);

    const b = 95 + Math.floor(Math.random() * 75);
    bumpCtx.fillStyle = `rgb(${b},${b},${b})`;
    bumpCtx.fillRect(x, y, 2, 2);
  }

  // Crisp edge curb white lines
  aspCtx.fillStyle = 'rgba(235, 240, 248, 0.85)';
  aspCtx.fillRect(14, 0, 8, 512);
  aspCtx.fillRect(490, 0, 8, 512);

  // Double amber center divider
  aspCtx.fillStyle = '#f59e0b';
  aspCtx.fillRect(247, 0, 6, 512);
  aspCtx.fillRect(259, 0, 6, 512);

  // Dashed lane dividers
  aspCtx.fillStyle = 'rgba(241, 245, 249, 0.82)';
  for (let y = 20; y < 512; y += 128) {
    aspCtx.fillRect(130, y, 6, 62);
    aspCtx.fillRect(376, y, 6, 62);
  }

  const asphalt = new THREE.CanvasTexture(aspC);
  asphalt.colorSpace = THREE.SRGBColorSpace;
  asphalt.wrapS = THREE.RepeatWrapping;
  asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.anisotropy = maxAnisotropy;

  const asphaltBump = new THREE.CanvasTexture(bumpC);
  asphaltBump.wrapS = THREE.RepeatWrapping;
  asphaltBump.wrapT = THREE.RepeatWrapping;
  asphaltBump.anisotropy = maxAnisotropy;

  // Highway Asphalt (4-lane dark expressway)
  const [hwC, hwCtx] = makeCanvas(512, 512);
  hwCtx.fillStyle = '#1b1f26';
  hwCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 20000; i++) {
    const v = 20 + Math.floor(Math.random() * 28);
    hwCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    hwCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  hwCtx.fillStyle = '#e2e8f0';
  hwCtx.fillRect(10, 0, 10, 512);
  hwCtx.fillRect(492, 0, 10, 512);
  hwCtx.fillStyle = '#f59e0b';
  hwCtx.fillRect(250, 0, 12, 512);
  hwCtx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let y = 0; y < 512; y += 128) {
    hwCtx.fillRect(128, y + 18, 6, 66);
    hwCtx.fillRect(378, y + 18, 6, 66);
  }
  const highwayAsphalt = new THREE.CanvasTexture(hwC);
  highwayAsphalt.colorSpace = THREE.SRGBColorSpace;
  highwayAsphalt.wrapS = THREE.RepeatWrapping;
  highwayAsphalt.wrapT = THREE.RepeatWrapping;
  highwayAsphalt.anisotropy = maxAnisotropy;

  // 2. Concrete Paving Sidewalk Tiles
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#7c8591';
  swCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 105 + Math.floor(Math.random() * 38);
    swCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    swCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  swCtx.strokeStyle = 'rgba(40, 48, 58, 0.45)';
  swCtx.lineWidth = 3;
  for (let p = 0; p <= 256; p += 64) {
    swCtx.beginPath(); swCtx.moveTo(p, 0); swCtx.lineTo(p, 256); swCtx.stroke();
    swCtx.beginPath(); swCtx.moveTo(0, p); swCtx.lineTo(256, p); swCtx.stroke();
  }
  const sidewalk = new THREE.CanvasTexture(swC);
  sidewalk.colorSpace = THREE.SRGBColorSpace;
  sidewalk.wrapS = THREE.RepeatWrapping;
  sidewalk.wrapT = THREE.RepeatWrapping;
  sidewalk.repeat.set(4, 4);
  sidewalk.anisotropy = maxAnisotropy;

  // 3. MX Dirt
  const [dirtC, dirtCtx] = makeCanvas(512, 512);
  dirtCtx.fillStyle = '#7d5232';
  dirtCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 15000; i++) {
    dirtCtx.fillStyle = Math.random() > 0.5 ? '#966540' : '#5b3920';
    dirtCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 2);
  }
  const dirt = new THREE.CanvasTexture(dirtC);
  dirt.colorSpace = THREE.SRGBColorSpace;
  dirt.wrapS = THREE.RepeatWrapping;
  dirt.wrapT = THREE.RepeatWrapping;
  dirt.anisotropy = maxAnisotropy;

  // 4. Grass
  const [grassC, grassCtx] = makeCanvas(512, 512);
  grassCtx.fillStyle = '#2d4d2a';
  grassCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    grassCtx.fillStyle = Math.random() > 0.45 ? '#3a6235' : '#213a1e';
    grassCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 4);
  }
  const grass = new THREE.CanvasTexture(grassC);
  grass.colorSpace = THREE.SRGBColorSpace;
  grass.wrapS = THREE.RepeatWrapping;
  grass.wrapT = THREE.RepeatWrapping;
  grass.anisotropy = maxAnisotropy;

  // 5. Mud
  const [mudC, mudCtx] = makeCanvas(256, 256);
  mudCtx.fillStyle = '#3b2619';
  mudCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    mudCtx.fillStyle = Math.random() > 0.5 ? '#4c3221' : '#281910';
    mudCtx.fillRect(Math.random() * 256, Math.random() * 256, 4, 3);
  }
  const mud = new THREE.CanvasTexture(mudC);
  mud.colorSpace = THREE.SRGBColorSpace;
  mud.wrapS = THREE.RepeatWrapping;
  mud.wrapT = THREE.RepeatWrapping;

  // 6. Realistic Architectural Building Facades + Emissive Window Glow Maps (6 styles)
  const styles = [
    { wall: '#334155', band: '#1e293b', winDay: '#93c5fd', winGlow: '#fef08a', storefront: '#0f172a', awning: '#ef4444' },
    { wall: '#475569', band: '#334155', winDay: '#bae6fd', winGlow: '#fde68a', storefront: '#1e293b', awning: '#2563eb' },
    { wall: '#94a3b8', band: '#64748b', winDay: '#1e3a5f', winGlow: '#fef3c7', storefront: '#334155', awning: '#f59e0b' },
    { wall: '#6b4c3b', band: '#4a3225', winDay: '#cbd5e1', winGlow: '#fed7aa', storefront: '#292524', awning: '#059669' },
    { wall: '#1f2937', band: '#111827', winDay: '#60a5fa', winGlow: '#7dd3fc', storefront: '#030712', awning: '#06b6d4' },
    { wall: '#52525b', band: '#3f3f46', winDay: '#e0f2fe', winGlow: '#fde047', storefront: '#18181b', awning: '#f97316' },
  ];

  const buildingFacades: THREE.CanvasTexture[] = [];
  const buildingEmissives: THREE.CanvasTexture[] = [];

  for (const st of styles) {
    const [fc, fctx] = makeCanvas(512, 1024);
    const [ec, ectx] = makeCanvas(512, 1024);

    fctx.fillStyle = st.wall;
    fctx.fillRect(0, 0, 512, 1024);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 512, 1024);

    // Subtle concrete vertical weathering gradient
    const wg = fctx.createLinearGradient(0, 0, 0, 1024);
    wg.addColorStop(0, 'rgba(255,255,255,0.06)');
    wg.addColorStop(0.85, 'rgba(0,0,0,0.0)');
    wg.addColorStop(1, 'rgba(0,0,0,0.28)');
    fctx.fillStyle = wg;
    fctx.fillRect(0, 0, 512, 1024);

    const cols = 8;
    const rows = 18;
    const padX = 12;
    const padY = 12;
    const winW = (512 - padX * (cols + 1)) / cols;
    const winH = (900 - padY * (rows + 1)) / rows;

    for (let r = 0; r < rows; r++) {
      const floorY = r * (900 / rows);
      // Horizontal floor slab / balcony band
      fctx.fillStyle = st.band;
      fctx.fillRect(0, floorY, 512, 6);

      for (let col = 0; col < cols; col++) {
        const wx = padX + col * (winW + padX);
        const wy = padY + r * (winH + padY);
        const lit = Math.random() > 0.42;

        // Window glass gradient
        const gg = fctx.createLinearGradient(wx, wy, wx, wy + winH);
        if (lit) {
          gg.addColorStop(0, st.winDay);
          gg.addColorStop(1, '#334155');
        } else {
          gg.addColorStop(0, '#0f172a');
          gg.addColorStop(1, '#1e293b');
        }
        fctx.fillStyle = gg;
        fctx.fillRect(wx, wy, winW, winH);

        // Mullion frame
        fctx.strokeStyle = st.band;
        fctx.lineWidth = 2;
        fctx.strokeRect(wx, wy, winW, winH);
        fctx.beginPath();
        fctx.moveTo(wx + winW / 2, wy);
        fctx.lineTo(wx + winW / 2, wy + winH);
        fctx.stroke();

        // Emissive map for night glow
        if (lit) {
          ectx.fillStyle = st.winGlow;
          ectx.fillRect(wx + 2, wy + 2, winW - 4, winH - 4);
        }
      }
    }

    // Ground floor commercial storefront & awning
    fctx.fillStyle = st.storefront;
    fctx.fillRect(0, 912, 512, 112);
    fctx.fillStyle = st.awning;
    fctx.fillRect(0, 904, 512, 18);
    for (let sx = 18; sx < 490; sx += 120) {
      fctx.fillStyle = '#fde68a';
      fctx.fillRect(sx, 932, 92, 74);
      ectx.fillStyle = '#fde68a';
      ectx.fillRect(sx, 932, 92, 74);
    }

    const fTex = new THREE.CanvasTexture(fc);
    fTex.colorSpace = THREE.SRGBColorSpace;
    fTex.anisotropy = maxAnisotropy;
    buildingFacades.push(fTex);

    const eTex = new THREE.CanvasTexture(ec);
    eTex.colorSpace = THREE.SRGBColorSpace;
    buildingEmissives.push(eTex);
  }

  // 7. Realistic Equirectangular Sky Domes
  const skyDay = makeSkyTexture('#1e5fa8', '#60a5fa', '#dbeafe', '#fffbeb', 165, 0.55);
  const skySunset = makeSkyTexture('#1e1b4b', '#9a3412', '#fb923c', '#fef08a', 240, 0.32);
  const skyNight = makeSkyTexture('#020617', '#0f172a', '#1e293b', 'rgba(186,230,253,0.45)', 140, 0.08);

  // 8. Carbon fiber weave
  const [carbC, carbCtx] = makeCanvas(64, 64);
  carbCtx.fillStyle = '#111620';
  carbCtx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      carbCtx.fillStyle = (x + y) % 16 === 0 ? '#243041' : '#0b1017';
      carbCtx.fillRect(x, y, 7, 7);
    }
  }
  const carbon = new THREE.CanvasTexture(carbC);
  carbon.colorSpace = THREE.SRGBColorSpace;
  carbon.wrapS = THREE.RepeatWrapping;
  carbon.wrapT = THREE.RepeatWrapping;
  carbon.repeat.set(6, 6);

  // 9. Contact shadow
  const [shadC, shadCtx] = makeCanvas(128, 128);
  const grad = shadCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.78)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.36)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shadCtx.fillStyle = grad;
  shadCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadC);

  // 10. Crisp 1st-Person Analog Cockpit Instrument Cluster Canvas
  const [cockpitCanvas, cockpitCtx] = makeCanvas(512, 256);
  const cockpitTexture = new THREE.CanvasTexture(cockpitCanvas);
  cockpitTexture.colorSpace = THREE.SRGBColorSpace;
  cockpitTexture.anisotropy = maxAnisotropy;

  return {
    asphalt,
    asphaltBump,
    highwayAsphalt,
    sidewalk,
    dirt,
    grass,
    mud,
    buildingFacades,
    buildingEmissives,
    skyDay,
    skySunset,
    skyNight,
    carbon,
    contactShadow,
    cockpitCanvas,
    cockpitCtx,
    cockpitTexture,
  };
}

export function drawCockpitDash(
  ctx: CanvasRenderingContext2D,
  texture: THREE.CanvasTexture,
  speedKmh: number,
  rpm: number,
  maxRpm: number,
  gear: number,
  nitroFuel: number,
  isBoosting: boolean,
) {
  ctx.fillStyle = '#070a10';
  ctx.fillRect(0, 0, 512, 256);

  // Outer machined bezel
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 244);

  // --- LEFT: ANALOG RPM DIAL ---
  const cx = 148;
  const cy = 140;
  const r = 98;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#475569';
  ctx.stroke();

  const startA = Math.PI * 0.78;
  const endA = Math.PI * 2.22;
  const span = endA - startA;
  const redStart = startA + span * 0.82;

  // Redline arc
  ctx.beginPath();
  ctx.arc(cx, cy, r - 10, redStart, endA);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 10;
  ctx.stroke();

  // Ticks
  const maxK = Math.round(maxRpm / 1000);
  for (let i = 0; i <= maxK; i++) {
    const a = startA + (i / maxK) * span;
    const isRed = i >= maxK - 2;
    ctx.strokeStyle = isRed ? '#ef4444' : '#e2e8f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22));
    ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.stroke();

    if (i % 2 === 0) {
      ctx.fillStyle = isRed ? '#fca5a5' : '#cbd5e1';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i), cx + Math.cos(a) * (r - 36), cy + Math.sin(a) * (r - 36));
    }
  }

  // Sweeping Analog Needle
  const rpmRatio = Math.max(0, Math.min(1, rpm / maxRpm));
  const needleA = startA + rpmRatio * span;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleA) * (r - 14), cy + Math.sin(needleA) * (r - 14));
  ctx.strokeStyle = isBoosting ? '#06b6d4' : '#f97316';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RPM x1000', cx, cy + 48);

  // --- RIGHT: DIGITAL SPEED + GEAR + NITRO BAR ---
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(268, 28, 218, 198);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.strokeRect(268, 28, 218, 198);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 78px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(speedKmh)).padStart(3, '0'), 377, 106);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('KM/H', 377, 132);

  // Gear box
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`G:${gear === 0 ? 'N' : gear}`, 286, 182);

  // Nitro gauge bar
  ctx.fillStyle = isBoosting ? '#06b6d4' : '#38bdf8';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`NOS ${Math.round(nitroFuel)}%`, 470, 174);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(284, 194, 186, 16);
  ctx.fillStyle = isBoosting ? '#22d3ee' : '#f59e0b';
  ctx.fillRect(284, 194, 186 * (nitroFuel / 100), 16);

  texture.needsUpdate = true;
}

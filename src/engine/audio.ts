import type { BikeClass, SurfaceType } from '../types/game';
import { BIKES } from '../data/bikes';

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = amount;
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export class ProceduralMotoAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineSum: GainNode | null = null;

  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscUpper: OscillatorNode | null = null;
  private oscJitter: OscillatorNode | null = null;
  private jitterGain: GainNode | null = null;

  private shaper: WaveShaperNode | null = null;
  private pipeBody: BiquadFilterNode | null = null;
  private pipeBite: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;

  private intakeGain: GainNode | null = null;
  private intakeFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private turboJetGain: GainNode | null = null;

  private initialized = false;
  private enabled = true;
  private volume = 0.72;
  private prevThrottle = 0;
  private prevGear = 1;
  private popCooldown = 0;
  private currentProfile: string = '';

  public init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.12;

      const master = ctx.createGain();
      master.gain.value = this.enabled ? this.volume : 0;
      compressor.connect(master);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Engine harmonic bus -> WaveShaper exhaust saturation -> Exhaust resonance formants -> Lowpass
      const engineSum = ctx.createGain();
      engineSum.gain.value = 0.25;
      this.engineSum = engineSum;

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeDistortionCurve(28);
      shaper.oversample = '2x';
      this.shaper = shaper;

      const pipeBody = ctx.createBiquadFilter();
      pipeBody.type = 'peaking';
      pipeBody.frequency.value = 210;
      pipeBody.Q.value = 2.0;
      pipeBody.gain.value = 7;
      this.pipeBody = pipeBody;

      const pipeBite = ctx.createBiquadFilter();
      pipeBite.type = 'peaking';
      pipeBite.frequency.value = 980;
      pipeBite.Q.value = 1.6;
      pipeBite.gain.value = 5.5;
      this.pipeBite = pipeBite;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = 1800;
      lowpass.Q.value = 1.8;
      this.lowpass = lowpass;

      engineSum.connect(shaper);
      shaper.connect(pipeBody);
      pipeBody.connect(pipeBite);
      pipeBite.connect(lowpass);
      lowpass.connect(compressor);

      // Primary firing-order oscillator
      const oscMain = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.frequency.value = 52;
      const gMain = ctx.createGain();
      gMain.gain.value = 0.52;
      oscMain.connect(gMain);
      gMain.connect(engineSum);
      oscMain.start();
      this.oscMain = oscMain;

      // Crankcase sub-harmonic thump
      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 26;
      const gSub = ctx.createGain();
      gSub.gain.value = 0.65;
      oscSub.connect(gSub);
      gSub.connect(engineSum);
      oscSub.start();
      this.oscSub = oscSub;

      // Upper exhaust harmonic buzz
      const oscUpper = ctx.createOscillator();
      oscUpper.type = 'sawtooth';
      oscUpper.frequency.value = 104;
      const gUpper = ctx.createGain();
      gUpper.gain.value = 0.24;
      oscUpper.connect(gUpper);
      gUpper.connect(engineSum);
      oscUpper.start();
      this.oscUpper = oscUpper;

      // Idle combustion pulse roughness LFO
      const oscJitter = ctx.createOscillator();
      oscJitter.type = 'sine';
      oscJitter.frequency.value = 14;
      const jitterGain = ctx.createGain();
      jitterGain.gain.value = 4.5;
      oscJitter.connect(jitterGain);
      jitterGain.connect(oscMain.frequency);
      oscJitter.start();
      this.oscJitter = oscJitter;
      this.jitterGain = jitterGain;

      // Shared white/pink noise buffer
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
      }
      this.noiseBuffer = noiseBuffer;

      // Airbox intake growl (follows throttle)
      const intakeSrc = ctx.createBufferSource();
      intakeSrc.buffer = noiseBuffer;
      intakeSrc.loop = true;
      const intakeFilter = ctx.createBiquadFilter();
      intakeFilter.type = 'bandpass';
      intakeFilter.frequency.value = 650;
      intakeFilter.Q.value = 1.4;
      const intakeGain = ctx.createGain();
      intakeGain.gain.value = 0;
      intakeSrc.connect(intakeFilter);
      intakeFilter.connect(intakeGain);
      intakeGain.connect(engineSum);
      intakeSrc.start();
      this.intakeFilter = intakeFilter;
      this.intakeGain = intakeGain;

      // Tire screech / gravel roost
      const skidSrc = ctx.createBufferSource();
      skidSrc.buffer = noiseBuffer;
      skidSrc.loop = true;
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 1200;
      noiseFilter.Q.value = 2.5;
      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0;
      skidSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(compressor);
      skidSrc.start();
      this.noiseFilter = noiseFilter;
      this.noiseGain = noiseGain;

      // Wind rush
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;
      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 340;
      const windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(compressor);
      windSrc.start();
      this.windFilter = windFilter;
      this.windGain = windGain;

      // Nitro / Turbo charger spool whine + flame jet
      const turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 1400;
      const turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain);
      turboGain.connect(compressor);
      turboOsc.start();
      this.turboOsc = turboOsc;
      this.turboGain = turboGain;

      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = noiseBuffer;
      jetSrc.loop = true;
      const jetFilter = ctx.createBiquadFilter();
      jetFilter.type = 'bandpass';
      jetFilter.frequency.value = 480;
      jetFilter.Q.value = 0.7;
      const turboJetGain = ctx.createGain();
      turboJetGain.gain.value = 0;
      jetSrc.connect(jetFilter);
      jetFilter.connect(turboJetGain);
      turboJetGain.connect(compressor);
      jetSrc.start();
      this.turboJetGain = turboJetGain;

      this.initialized = true;
    } catch {
      // Blocked until user gesture
    }
  }

  public setEnabled(enabled: boolean, volume = this.volume) {
    this.enabled = enabled;
    this.volume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? volume : 0, this.ctx.currentTime, 0.04);
    }
  }

  private applyBikeWave(profile: string) {
    if (!this.ctx || !this.oscMain || !this.oscUpper || this.currentProfile === profile) return;
    this.currentProfile = profile;

    // Build authentic PeriodicWave harmonic spectrum for each engine layout
    const real = new Float32Array(12);
    const imag = new Float32Array(12);
    if (profile === 'inline4' || profile === 'hyper4') {
      // Smooth screaming 4-cylinder harmonics
      imag[1] = 0.6; imag[2] = 0.8; imag[3] = 0.45; imag[4] = 0.5; imag[5] = 0.25; imag[6] = 0.28; imag[8] = 0.14;
      this.oscMain.setPeriodicWave(this.ctx.createPeriodicWave(real, imag));
      this.oscUpper.type = 'sawtooth';
      if (this.shaper) this.shaper.curve = makeDistortionCurve(24);
    } else if (profile === 'v4') {
      // Raw MotoGP V4 asymmetric bark
      imag[1] = 0.75; imag[2] = 0.65; imag[3] = 0.6; imag[4] = 0.35; imag[5] = 0.4; imag[7] = 0.22;
      this.oscMain.setPeriodicWave(this.ctx.createPeriodicWave(real, imag));
      this.oscUpper.type = 'sawtooth';
      if (this.shaper) this.shaper.curve = makeDistortionCurve(34);
    } else if (profile === 'twoStroke') {
      // Crisp buzzing 2T MX braap!
      imag[1] = 0.45; imag[2] = 0.5; imag[3] = 0.65; imag[4] = 0.75; imag[5] = 0.5; imag[6] = 0.4; imag[7] = 0.3;
      this.oscMain.setPeriodicWave(this.ctx.createPeriodicWave(real, imag));
      this.oscUpper.type = 'square';
      if (this.shaper) this.shaper.curve = makeDistortionCurve(42);
    } else if (profile === 'single4t' || profile === 'supermoto') {
      // Punchy single-cylinder MX/Supermoto thump
      imag[1] = 0.9; imag[2] = 0.55; imag[3] = 0.4; imag[4] = 0.28; imag[5] = 0.2;
      this.oscMain.setPeriodicWave(this.ctx.createPeriodicWave(real, imag));
      this.oscUpper.type = 'triangle';
      if (this.shaper) this.shaper.curve = makeDistortionCurve(36);
    } else {
      // Deep Twin / Boxer rumble
      imag[1] = 0.95; imag[2] = 0.42; imag[3] = 0.52; imag[4] = 0.22; imag[5] = 0.18;
      this.oscMain.setPeriodicWave(this.ctx.createPeriodicWave(real, imag));
      this.oscUpper.type = 'sawtooth';
      if (this.shaper) this.shaper.curve = makeDistortionCurve(30);
    }
  }

  public update(
    bikeId: BikeClass,
    rpm: number,
    throttle: number,
    speedKmh: number,
    slipRatio: number,
    surface: SurfaceType,
    crashed: boolean,
    isBoosting = false,
    gear = 1,
  ) {
    if (!this.initialized || !this.ctx || !this.oscMain || !this.oscSub || !this.oscUpper) return;
    if (this.ctx.state === 'suspended') return;

    const now = this.ctx.currentTime;
    const spec = BIKES[bikeId];
    this.applyBikeWave(spec.soundProfile);

    // Firing frequency multiplier per cylinder layout
    let cylFactor = 1.0;
    let subRatio = 0.5;
    let upperRatio = 1.5;
    let idleRough = 5;

    switch (spec.soundProfile) {
      case 'inline4':
        cylFactor = 1.95; subRatio = 0.5; upperRatio = 2.0; idleRough = 2.5; break;
      case 'v4':
        cylFactor = 1.82; subRatio = 0.5; upperRatio = 1.5; idleRough = 5.5; break;
      case 'hyper4':
        cylFactor = 1.68; subRatio = 0.5; upperRatio = 2.0; idleRough = 2.8; break;
      case 'twin':
        cylFactor = 0.92; subRatio = 0.5; upperRatio = 1.5; idleRough = 7.5; break;
      case 'boxer':
        cylFactor = 0.86; subRatio = 0.5; upperRatio = 1.5; idleRough = 6.2; break;
      case 'single4t':
        cylFactor = 0.62; subRatio = 0.5; upperRatio = 2.0; idleRough = 9.0; break;
      case 'twoStroke':
        cylFactor = 1.25; subRatio = 0.5; upperRatio = 2.0; idleRough = 12.0; break;
      case 'supermoto':
        cylFactor = 0.72; subRatio = 0.5; upperRatio = 1.5; idleRough = 8.2; break;
    }

    const rpmNorm = Math.max(0, Math.min(1, (rpm - spec.idleRpm) / (spec.maxRpm - spec.idleRpm)));
    const baseFreq = crashed ? 16 : Math.max(26, (rpm / 60) * cylFactor);

    this.oscMain.frequency.setTargetAtTime(baseFreq, now, 0.018);
    this.oscSub.frequency.setTargetAtTime(baseFreq * subRatio, now, 0.02);
    this.oscUpper.frequency.setTargetAtTime(baseFreq * upperRatio, now, 0.018);

    if (this.oscJitter && this.jitterGain) {
      const jitterHz = crashed ? 2 : Math.max(6, (rpm / 60) * 0.25);
      const jitterAmt = crashed ? 0 : idleRough * (1 - rpmNorm * 0.75);
      this.oscJitter.frequency.setTargetAtTime(jitterHz, now, 0.05);
      this.jitterGain.gain.setTargetAtTime(jitterAmt, now, 0.04);
    }

    if (this.lowpass && this.engineSum && this.pipeBody && this.pipeBite) {
      const cutoff = crashed
        ? 110
        : 340 + rpmNorm * 2400 + throttle * 1150 + (isBoosting ? 750 : 0);
      this.lowpass.frequency.setTargetAtTime(cutoff, now, 0.03);
      this.pipeBite.frequency.setTargetAtTime(680 + rpmNorm * 1200, now, 0.04);
      this.pipeBody.frequency.setTargetAtTime(160 + rpmNorm * 180, now, 0.04);

      const vol = crashed ? 0.015 : 0.16 + throttle * 0.18 + rpmNorm * 0.07 + (isBoosting ? 0.06 : 0);
      this.engineSum.gain.setTargetAtTime(vol, now, 0.03);
    }

    if (this.intakeGain && this.intakeFilter) {
      this.intakeFilter.frequency.setTargetAtTime(420 + rpmNorm * 1800, now, 0.04);
      this.intakeGain.gain.setTargetAtTime(crashed ? 0 : throttle * (0.08 + rpmNorm * 0.22), now, 0.03);
    }

    // Exhaust pop/backfire on sudden throttle lift or quickshift upshift!
    if (this.popCooldown > 0) this.popCooldown -= 0.016;
    if (!crashed && this.popCooldown <= 0) {
      if ((this.prevThrottle > 0.65 && throttle < 0.2 && rpmNorm > 0.52) || (gear > this.prevGear && rpmNorm > 0.55)) {
        this.triggerExhaustPop(gear > this.prevGear ? 0.34 : 0.22);
        this.popCooldown = 0.28;
      }
    }
    this.prevThrottle = throttle;
    this.prevGear = gear;

    // Tire screech vs gravel roost
    if (this.noiseGain && this.noiseFilter) {
      const isDirt = surface === 'dirt' || surface === 'mud' || surface === 'grass';
      this.noiseFilter.frequency.setTargetAtTime(isDirt ? 480 : 1650, now, 0.04);
      this.noiseFilter.Q.setTargetAtTime(isDirt ? 1.1 : 3.6, now, 0.04);
      const skidVol = crashed
        ? 0
        : Math.min(0.32, slipRatio * (isDirt ? 0.22 : 0.26) + (isDirt && speedKmh > 18 ? 0.045 : 0));
      this.noiseGain.gain.setTargetAtTime(skidVol, now, 0.03);
    }

    // Wind rush
    if (this.windGain && this.windFilter) {
      const wLevel = Math.min(0.28, Math.pow(speedKmh / 240, 1.45) * 0.28);
      this.windGain.gain.setTargetAtTime(wLevel, now, 0.06);
      this.windFilter.frequency.setTargetAtTime(260 + speedKmh * 4.2, now, 0.06);
    }

    // Nitro / Turbo whine & jet flame
    if (this.turboOsc && this.turboGain && this.turboJetGain) {
      this.turboOsc.frequency.setTargetAtTime(1100 + rpmNorm * 1900 + (isBoosting ? 700 : 0), now, 0.04);
      this.turboGain.gain.setTargetAtTime(isBoosting && !crashed ? 0.085 : 0, now, 0.04);
      this.turboJetGain.gain.setTargetAtTime(isBoosting && !crashed ? 0.24 : 0, now, 0.04);
    }
  }

  public triggerExhaustPop(intensity = 0.28) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.08);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.1);
  }

  public triggerThud(intensity: number) {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.22);
    gain.gain.setValueAtTime(Math.min(0.55, intensity * 0.52), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public triggerCrashScrape() {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    this.triggerThud(1.0);
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.linearRampToValueAtTime(320, now + 0.55);
    filter.Q.value = 2.0;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.62);
  }

  public dispose() {
    try {
      this.oscMain?.stop();
      this.oscSub?.stop();
      this.oscUpper?.stop();
      this.oscJitter?.stop();
      this.turboOsc?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.initialized = false;
  }
}

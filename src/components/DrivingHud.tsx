import React, { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Flame,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  BikeTelemetry,
  CameraMode,
  GameSettings,
  OnlineState,
  TimeTrialState,
} from '../types/game';
import { TRANSLATIONS } from '../i18n/translations';
import { WORLD_HALF_SIZE } from '../engine/worldTerrain';

interface Props {
  telemetry: BikeTelemetry;
  settings: GameSettings;
  online: OnlineState;
  timeTrial: TimeTrialState;
  hasTouchOverlay: boolean;
  onCycleCamera: () => void;
  onToggleSound: () => void;
  onPause: () => void;
  onRespawn: () => void;
  onStopTimeTrial: () => void;
}

function formatMs(ms: number): string {
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const s = polarToCartesian(cx, cy, r, endDeg);
  const e = polarToCartesian(cx, cy, r, startDeg);
  const large = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 0 ${e.x} ${e.y}`;
}

export const DrivingHud: React.FC<Props> = ({
  telemetry,
  settings,
  online,
  timeTrial,
  hasTouchOverlay,
  onCycleCamera,
  onToggleSound,
  onPause,
  onRespawn,
  onStopTimeTrial,
}) => {
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const t = TRANSLATIONS[settings.language];

  const biomeName =
    telemetry.biome === 'city'
      ? t.biomeCity
      : telemetry.biome === 'highway'
        ? t.biomeHighway
        : telemetry.biome === 'mountain'
          ? t.biomeMountain
          : t.biomeMx;

  const surfaceMap = {
    asphalt: t.surfaceAsphalt,
    dirt: t.surfaceDirt,
    mud: t.surfaceMud,
    grass: t.surfaceGrass,
    curb: t.surfaceCurb,
    wood: t.surfaceWood,
  };

  const camLabelMap: Record<CameraMode, string> = {
    chase: t.cameraChase,
    cockpit: t.cameraCockpit,
    helmet: t.cameraHelmet,
    orbit: 'Orbit',
  };

  // Analog Speedometer (0..360 km/h across -130..+130 deg)
  const maxDialSpeed = 360;
  const speedRatio = Math.min(1, Math.max(0, telemetry.speedKmh / maxDialSpeed));
  const speedAngle = -130 + speedRatio * 260;

  // Analog Tachometer (0..maxRpm across -130..+130 deg)
  const maxRpm = telemetry.maxRpm || 14000;
  const rpmRatio = Math.min(1, Math.max(0, telemetry.rpm / maxRpm));
  const rpmAngle = -130 + rpmRatio * 260;
  const isRedline = rpmRatio > 0.86;
  const maxK = Math.ceil(maxRpm / 1000);

  // Map world coordinates (-2000..2000) into 100x100 SVG radar
  const toRadar = (wx: number, wz: number) => ({
    rx: ((wx + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100,
    ry: ((wz + WORLD_HALF_SIZE) / (WORLD_HALF_SIZE * 2)) * 100,
  });
  const selfDot = toRadar(telemetry.posX, telemetry.posZ);

  const nitroPct = Math.round(Math.max(0, Math.min(100, telemetry.nitroFuel)));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 md:p-4">
      {/* Subtle Nitro Speed Vignette */}
      {telemetry.isBoosting && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 90px rgba(6, 182, 212, 0.35)',
          }}
        />
      )}

      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-1.5">
          <div className="bg-[#0B0F17]/88 border border-white/10 rounded-lg px-3 py-1.5 flex items-center gap-2 text-xs text-slate-200">
            <span className="font-display font-bold text-amber-400">{biomeName}</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">{surfaceMap[telemetry.surface]}</span>
            {telemetry.stuntPoints > 0 && (
              <>
                <span className="text-slate-500">·</span>
                <span className="font-mono-telemetry text-cyan-400 font-semibold">
                  {t.stuntScore} {telemetry.stuntPoints}
                </span>
              </>
            )}
            {online.mode !== 'offline' && (
              <>
                <span className="text-slate-500">·</span>
                <span className="font-mono-telemetry text-emerald-400">
                  {online.roomCode} ({online.riders.length})
                </span>
              </>
            )}
          </div>

          {timeTrial.activeTrackId && (
            <div className="bg-[#0B0F17]/90 border border-cyan-500/40 rounded-lg px-3 py-1.5 flex items-center gap-3 text-xs pointer-events-auto">
              <div>
                <span className="text-slate-400 mr-1.5">{t.lapTime}</span>
                <span className="font-mono-telemetry font-bold text-cyan-400 text-sm">
                  {formatMs(timeTrial.elapsedMs)}
                </span>
              </div>
              <span className="text-slate-500">·</span>
              <span className="font-mono-telemetry text-slate-200">
                CP {timeTrial.currentCheckpoint}/{Math.max(1, timeTrial.totalCheckpoints - 1)}
              </span>
              {timeTrial.bestLapMs && (
                <>
                  <span className="text-slate-500">·</span>
                  <span className="font-mono-telemetry text-amber-400">
                    {t.bestLap} {formatMs(timeTrial.bestLapMs)}
                  </span>
                </>
              )}
              <button
                onClick={onStopTimeTrial}
                className="ml-1 px-2 py-0.5 rounded bg-red-500/20 text-red-300 hover:bg-red-500/35 text-[11px] cursor-pointer"
              >
                ×
              </button>
            </div>
          )}

          {(telemetry.isWheelie || telemetry.isStoppie || telemetry.isAirborne || telemetry.isBoosting) && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-display font-bold tracking-wider">
              {telemetry.isBoosting && (
                <span className="px-2.5 py-0.5 rounded bg-cyan-500 text-slate-950 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  <span>{t.nitroLabel}</span>
                </span>
              )}
              {telemetry.isWheelie && (
                <span className="px-2.5 py-0.5 rounded bg-amber-500 text-slate-950">
                  {t.wheelie}
                </span>
              )}
              {telemetry.isStoppie && (
                <span className="px-2.5 py-0.5 rounded bg-red-500 text-white">
                  {t.stoppie}
                </span>
              )}
              {telemetry.isAirborne && (
                <span className="px-2.5 py-0.5 rounded bg-sky-400 text-slate-950">
                  {t.airborne} {telemetry.airTime.toFixed(1)}s
                </span>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Quick Actions & Radar */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              onClick={onCycleCamera}
              className="min-w-[40px] h-10 px-2.5 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:border-amber-500/60 flex items-center gap-1.5 text-xs cursor-pointer"
              title={camLabelMap[settings.cameraMode]}
            >
              <Camera className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline whitespace-nowrap">
                {camLabelMap[settings.cameraMode]}
              </span>
            </button>
            <button
              onClick={onRespawn}
              className="w-10 h-10 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:border-cyan-400/60 flex items-center justify-center cursor-pointer"
              title={t.respawnRoad}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              onClick={onToggleSound}
              className="w-10 h-10 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:border-amber-500/60 flex items-center justify-center cursor-pointer"
              aria-label={t.sound}
            >
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-amber-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-500" />
              )}
            </button>
            <button
              onClick={onPause}
              className="w-10 h-10 rounded-lg bg-[#0B0F17]/88 border border-white/10 text-slate-200 hover:border-white/30 flex items-center justify-center cursor-pointer"
              aria-label={t.paused}
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {!hudCollapsed && (
            <div className="hidden sm:block w-28 h-28 md:w-32 md:h-32 rounded-lg bg-[#0B0F17]/88 border border-white/10 p-1.5 relative overflow-hidden">
              <svg viewBox="0 0 100 100" className="w-full h-full">
                <rect x="0" y="0" width="100" height="100" fill="#162218" rx="4" />
                <rect x="59" y="0" width="41" height="56" fill="#2b2d30" opacity="0.7" />
                <rect x="34" y="34" width="26" height="25" fill="#334155" />
                <rect x="0" y="60" width="38" height="40" fill="#5c3d24" opacity="0.85" />
                <line x1="14" y1="27" x2="76" y2="27" stroke="#f59e0b" strokeWidth="1.3" opacity="0.75" />
                <line x1="72" y1="27" x2="72" y2="59" stroke="#f59e0b" strokeWidth="1" opacity="0.5" />
                <line x1="29" y1="59" x2="72" y2="59" stroke="#f59e0b" strokeWidth="1" opacity="0.5" />
                <line x1="29" y1="27" x2="29" y2="66" stroke="#f59e0b" strokeWidth="1" opacity="0.5" />

                {online.riders
                  .filter((r) => r.id !== online.selfId)
                  .map((r) => {
                    const pt = toRadar(r.x, r.z);
                    return (
                      <circle
                        key={r.id}
                        cx={pt.rx}
                        cy={pt.ry}
                        r="2.4"
                        fill="#06B6D4"
                        stroke="#0B0F17"
                        strokeWidth="0.6"
                      />
                    );
                  })}

                <g
                  transform={`translate(${selfDot.rx}, ${selfDot.ry}) rotate(${
                    (-telemetry.headingRad * 180) / Math.PI
                  })`}
                >
                  <polygon points="0,-4.5 3.2,3.5 0,1.5 -3.2,3.5" fill="#F59E0B" />
                </g>
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ANALOG GAUGE CLUSTER */}
      <div
        className={`flex flex-col items-center ${
          hasTouchOverlay ? 'mb-32 sm:mb-2' : 'mb-1'
        }`}
      >
        <button
          onClick={() => setHudCollapsed((c) => !c)}
          className="pointer-events-auto mb-0.5 px-2.5 py-0.5 rounded-t-md bg-[#0B0F17]/84 border border-b-0 border-white/10 text-[10px] text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" />
              <span>{t.hudShow}</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              <span>{t.hudHide}</span>
            </>
          )}
        </button>

        {!hudCollapsed && (
          <div className="bg-[#0B0F17]/90 border border-white/15 rounded-2xl px-3 py-2 md:px-5 md:py-2.5 flex items-center gap-3 md:gap-5 shadow-2xl">
            {/* ANALOG TACHOMETER (RPM DIAL) */}
            <div className="relative w-24 h-24 md:w-32 md:h-32 hidden sm:block">
              <svg viewBox="0 0 120 120" className="w-full h-full">
                <circle cx="60" cy="60" r="56" fill="#090D14" stroke="#334155" strokeWidth="3" />
                <circle cx="60" cy="60" r="51" fill="none" stroke="#1e293b" strokeWidth="1" />
                {/* Redline Arc */}
                <path
                  d={describeArc(60, 60, 45, 78, 130)}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                {/* RPM Tick Marks & Numbers */}
                {Array.from({ length: maxK + 1 }).map((_, idx) => {
                  const deg = -130 + (idx / maxK) * 260;
                  const p1 = polarToCartesian(60, 60, 40, deg);
                  const p2 = polarToCartesian(60, 60, 49, deg);
                  const pt = polarToCartesian(60, 60, 31, deg);
                  const isRed = idx >= maxK - 2;
                  return (
                    <g key={idx}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={isRed ? '#ef4444' : '#e2e8f0'}
                        strokeWidth={idx % 2 === 0 ? '2' : '1.1'}
                      />
                      {idx % 2 === 0 && (
                        <text
                          x={pt.x}
                          y={pt.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill={isRed ? '#fca5a5' : '#94a3b8'}
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {idx}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Sweeping RPM Needle */}
                <g transform={`rotate(${rpmAngle} 60 60)`}>
                  <line
                    x1="60"
                    y1="66"
                    x2="60"
                    y2="17"
                    stroke={telemetry.isBoosting ? '#06b6d4' : isRedline ? '#ef4444' : '#f59e0b'}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </g>
                <circle cx="60" cy="60" r="6" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.5" />
                <text
                  x="60"
                  y="84"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="7"
                  fontWeight="700"
                >
                  RPM x1000
                </text>
                <text
                  x="60"
                  y="96"
                  textAnchor="middle"
                  fill={isRedline ? '#f87171' : '#e2e8f0'}
                  fontSize="9"
                  fontWeight="700"
                  fontFamily="monospace"
                >
                  {Math.round(telemetry.rpm)}
                </text>
              </svg>
            </div>

            {/* CENTER: GEAR + LEAN + NITRO + SUSPENSION */}
            <div className="flex flex-col items-center gap-1.5 min-w-[100px] md:min-w-[128px]">
              <div className="flex items-center gap-2.5">
                <div className="w-12 h-12 rounded-xl bg-[#151B26] border-2 border-amber-500/60 flex flex-col items-center justify-center">
                  <span className="text-[8px] font-bold text-slate-400 leading-none">
                    {t.gear}
                  </span>
                  <span className="font-mono-telemetry text-2xl font-bold text-amber-400 leading-tight">
                    {telemetry.gear === 0 ? 'N' : telemetry.gear}
                  </span>
                </div>
                <div className="text-center">
                  <span className="block text-[9px] text-slate-400 font-semibold">{t.lean}</span>
                  <span className="font-mono-telemetry text-base font-bold text-cyan-400">
                    {Math.round(Math.abs(telemetry.leanDeg))}°
                  </span>
                  <div className="w-12 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-0.5 relative">
                    <div
                      className="h-full w-2 bg-cyan-400 absolute top-0 transition-all duration-75"
                      style={{
                        left: `${Math.max(0, Math.min(84, 42 + (telemetry.leanDeg / 60) * 42))}%`,
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Nitro Fuel Bar */}
              <div className="w-full">
                <div className="flex items-center justify-between text-[9px] font-mono-telemetry mb-0.5">
                  <span className={telemetry.isBoosting ? 'text-cyan-300 font-bold' : 'text-sky-400'}>
                    {t.nitroLabel}
                  </span>
                  <span className="text-slate-300">{nitroPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-all duration-75 ${
                      telemetry.isBoosting ? 'bg-cyan-300' : 'bg-sky-500'
                    }`}
                    style={{ width: `${nitroPct}%` }}
                  />
                </div>
              </div>

              {/* Front & Rear Suspension Travel */}
              <div className="w-full grid grid-cols-2 gap-2 text-[9px] text-slate-400 font-mono-telemetry">
                <div className="flex items-center gap-1">
                  <span>F</span>
                  <div className="flex-1 h-1 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${Math.round(telemetry.frontCompression * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <span>R</span>
                  <div className="flex-1 h-1 bg-slate-800 rounded overflow-hidden">
                    <div
                      className="h-full bg-cyan-400"
                      style={{ width: `${Math.round(telemetry.rearCompression * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ANALOG SPEEDOMETER (KM/H DIAL) */}
            <div className="relative w-24 h-24 md:w-32 md:h-32">
              <svg viewBox="0 0 120 120" className="w-full h-full">
                <circle cx="60" cy="60" r="56" fill="#090D14" stroke="#334155" strokeWidth="3" />
                <path
                  d={describeArc(60, 60, 48, -130, 130)}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="4"
                />
                {/* Speed Sweep Arc */}
                <path
                  d={describeArc(60, 60, 48, -130, Math.max(-129.5, speedAngle))}
                  fill="none"
                  stroke={telemetry.isBoosting ? '#06b6d4' : '#f59e0b'}
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                {/* Speed Tick Marks & Labels (0, 60, 120, 180, 240, 300, 360) */}
                {Array.from({ length: 13 }).map((_, idx) => {
                  const val = idx * 30;
                  const deg = -130 + (val / maxDialSpeed) * 260;
                  const isMajor = idx % 2 === 0;
                  const p1 = polarToCartesian(60, 60, isMajor ? 39 : 43, deg);
                  const p2 = polarToCartesian(60, 60, 49, deg);
                  const pt = polarToCartesian(60, 60, 30, deg);
                  return (
                    <g key={val}>
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={val >= 270 ? '#fb7185' : '#cbd5e1'}
                        strokeWidth={isMajor ? '2' : '1'}
                      />
                      {isMajor && (
                        <text
                          x={pt.x}
                          y={pt.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#cbd5e1"
                          fontSize="7.5"
                          fontWeight="700"
                          fontFamily="monospace"
                        >
                          {val}
                        </text>
                      )}
                    </g>
                  );
                })}
                {/* Digital Speed Inset */}
                <text
                  x="60"
                  y="83"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="16"
                  fontWeight="800"
                  fontFamily="monospace"
                >
                  {Math.round(telemetry.speedKmh)}
                </text>
                <text
                  x="60"
                  y="95"
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="7"
                  fontWeight="700"
                >
                  {t.speedUnit}
                </text>
                {/* Sweeping Speed Needle */}
                <g transform={`rotate(${speedAngle} 60 60)`}>
                  <line
                    x1="60"
                    y1="66"
                    x2="60"
                    y2="16"
                    stroke={telemetry.isBoosting ? '#22d3ee' : '#f97316'}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </g>
                <circle cx="60" cy="60" r="6" fill="#e2e8f0" stroke="#0f172a" strokeWidth="1.5" />
              </svg>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

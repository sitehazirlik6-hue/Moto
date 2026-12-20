import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, RotateCcw } from 'lucide-react';
import type { GameSettings, InputState } from '../types/game';
import { TRANSLATIONS } from '../i18n/translations';

interface Props {
  settings: GameSettings;
  inputRef: React.MutableRefObject<InputState>;
}

export const TouchControls: React.FC<Props> = ({ settings, inputRef }) => {
  const t = TRANSLATIONS[settings.language];
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const [gyroEnabled, setGyroEnabled] = useState(false);

  // Visual depressed states for realistic metallic pedal animation
  const [gasPressed, setGasPressed] = useState(false);
  const [frontBrakePressed, setFrontBrakePressed] = useState(false);
  const [rearBrakePressed, setRearBrakePressed] = useState(false);
  const [boostPressed, setBoostPressed] = useState(false);
  const [leftPressed, setLeftPressed] = useState(false);
  const [rightPressed, setRightPressed] = useState(false);

  // DeviceOrientation tilt steering when touchMode === 'tilt'
  useEffect(() => {
    if (settings.touchMode !== 'tilt') return;
    const handleOrient = (ev: DeviceOrientationEvent) => {
      if (ev.gamma == null || ev.beta == null) return;
      const isLandscape = window.innerWidth > window.innerHeight;
      const rawAngle = isLandscape ? ev.beta : ev.gamma;
      const clamped = Math.max(-1, Math.min(1, rawAngle / 35));
      inputRef.current.steer = clamped;
      inputRef.current.leanX = clamped * 0.85;
      setGyroEnabled(true);
    };
    window.addEventListener('deviceorientation', handleOrient);
    return () => {
      window.removeEventListener('deviceorientation', handleOrient);
    };
  }, [settings.touchMode, inputRef]);

  const requestIosGyro = async () => {
    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<string>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res === 'granted') setGyroEnabled(true);
      } catch {
        // ignore
      }
    }
  };

  // Virtual Joystick handlers (Left Thumb)
  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoyFromPoint(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current) return;
    updateJoyFromPoint(e.clientX, e.clientY);
  };

  const onJoyUp = () => {
    joyOrigin.current = null;
    setJoyKnob({ x: 0, y: 0 });
    inputRef.current.steer = 0;
    inputRef.current.leanX = 0;
  };

  const updateJoyFromPoint = (cx: number, cy: number) => {
    if (!joyOrigin.current) return;
    const maxR = 46;
    const dx = cx - joyOrigin.current.x;
    const dy = cy - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;
    setJoyKnob({ x: kx, y: ky });

    const normX = kx / maxR;
    inputRef.current.steer = normX;
    inputRef.current.leanX = normX * 0.9;
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-20 pointer-events-none flex items-end justify-between px-3 pb-3 md:px-6 md:pb-5">
      {/* LEFT THUMB ZONE: Steering Pads / Joystick / Tilt + Weight Transfer */}
      <div className="pointer-events-auto flex items-end gap-2 touch-pad">
        {settings.touchMode === 'joystick' && (
          <div
            onPointerDown={onJoyDown}
            onPointerMove={onJoyMove}
            onPointerUp={onJoyUp}
            onPointerCancel={onJoyUp}
            className="w-32 h-32 rounded-full bg-[#0B0F17]/80 border-2 border-white/20 relative flex items-center justify-center touch-pad shadow-xl"
          >
            <div className="w-20 h-20 rounded-full border border-white/10" />
            <div
              className="w-12 h-12 rounded-full bg-amber-500 border-2 border-white shadow-lg absolute"
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            />
          </div>
        )}

        {settings.touchMode === 'buttons' && (
          <div className="flex items-center gap-2.5 touch-pad">
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                inputRef.current.steer = -1;
                inputRef.current.leanX = -0.9;
                setLeftPressed(true);
              }}
              onPointerUp={() => {
                inputRef.current.steer = 0;
                inputRef.current.leanX = 0;
                setLeftPressed(false);
              }}
              onPointerCancel={() => {
                inputRef.current.steer = 0;
                inputRef.current.leanX = 0;
                setLeftPressed(false);
              }}
              className={`w-[74px] h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 touch-pad transition-transform shadow-xl ${
                leftPressed
                  ? 'bg-amber-500 border-white text-slate-950 scale-95'
                  : 'bg-[#0B0F17]/85 border-white/25 text-white'
              }`}
            >
              <ChevronLeft className="w-8 h-8 stroke-[2.8]" />
              <span className="text-[9px] font-bold tracking-wider">{t.steerLeft}</span>
            </button>
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                inputRef.current.steer = 1;
                inputRef.current.leanX = 0.9;
                setRightPressed(true);
              }}
              onPointerUp={() => {
                inputRef.current.steer = 0;
                inputRef.current.leanX = 0;
                setRightPressed(false);
              }}
              onPointerCancel={() => {
                inputRef.current.steer = 0;
                inputRef.current.leanX = 0;
                setRightPressed(false);
              }}
              className={`w-[74px] h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 touch-pad transition-transform shadow-xl ${
                rightPressed
                  ? 'bg-amber-500 border-white text-slate-950 scale-95'
                  : 'bg-[#0B0F17]/85 border-white/25 text-white'
              }`}
            >
              <ChevronRight className="w-8 h-8 stroke-[2.8]" />
              <span className="text-[9px] font-bold tracking-wider">{t.steerRight}</span>
            </button>
          </div>
        )}

        {settings.touchMode === 'tilt' && !gyroEnabled && (
          <button
            onClick={requestIosGyro}
            className="px-3.5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs flex items-center gap-1.5 touch-pad"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.gyroPermission}</span>
          </button>
        )}

        {/* Rider Weight Transfer Rocker (Tuck / Pull Back for Wheelies) */}
        <div className="flex flex-col gap-1.5 ml-1 touch-pad">
          <button
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              inputRef.current.leanY = 1;
            }}
            onPointerUp={() => {
              inputRef.current.leanY = 0;
            }}
            onPointerCancel={() => {
              inputRef.current.leanY = 0;
            }}
            className="w-14 h-11 rounded-xl bg-[#0B0F17]/85 border border-white/20 active:bg-cyan-500 active:text-slate-950 text-[10px] font-bold text-slate-200 touch-pad shadow-lg"
          >
            {t.touchLeanFwd}
          </button>
          <button
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              inputRef.current.leanY = -1;
            }}
            onPointerUp={() => {
              inputRef.current.leanY = 0;
            }}
            onPointerCancel={() => {
              inputRef.current.leanY = 0;
            }}
            className="w-14 h-11 rounded-xl bg-[#0B0F17]/85 border border-white/20 active:bg-amber-500 active:text-slate-950 text-[10px] font-bold text-slate-200 touch-pad shadow-lg"
          >
            {t.touchLeanBack}
          </button>
        </div>
      </div>

      {/* RIGHT THUMB ZONE: Shift Paddles, Nitro Boost, Sculpted Metallic Brake & Gas Pedals */}
      <div className="pointer-events-auto flex items-end gap-2.5 touch-pad">
        {settings.transmission === 'manual' && (
          <div className="flex flex-col gap-1.5 mr-0.5 touch-pad">
            <button
              onPointerDown={() => {
                inputRef.current.shiftUpPressed = true;
              }}
              onPointerUp={() => {
                inputRef.current.shiftUpPressed = false;
              }}
              onPointerCancel={() => {
                inputRef.current.shiftUpPressed = false;
              }}
              className="w-14 h-12 rounded-xl bg-[#151B26]/90 border border-amber-500/50 active:bg-amber-500 active:text-slate-950 font-display font-bold text-xs text-amber-300 touch-pad shadow-lg"
            >
              {t.shiftUp}
            </button>
            <button
              onPointerDown={() => {
                inputRef.current.shiftDownPressed = true;
              }}
              onPointerUp={() => {
                inputRef.current.shiftDownPressed = false;
              }}
              onPointerCancel={() => {
                inputRef.current.shiftDownPressed = false;
              }}
              className="w-14 h-12 rounded-xl bg-[#151B26]/90 border border-white/25 active:bg-amber-500 active:text-slate-950 font-display font-bold text-xs text-slate-200 touch-pad shadow-lg"
            >
              {t.shiftDown}
            </button>
          </div>
        )}

        {/* Center-Right Column: TURBO/NITRO Button + Rear Brake + Front Brake Pedal */}
        <div className="flex flex-col items-center gap-2 touch-pad">
          <button
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              inputRef.current.boost = 1;
              setBoostPressed(true);
            }}
            onPointerUp={() => {
              inputRef.current.boost = 0;
              setBoostPressed(false);
            }}
            onPointerCancel={() => {
              inputRef.current.boost = 0;
              setBoostPressed(false);
            }}
            className={`w-[72px] h-12 rounded-xl border-2 font-display font-bold text-[10px] tracking-wider flex items-center justify-center gap-1 touch-pad transition-transform shadow-xl ${
              boostPressed
                ? 'bg-cyan-400 border-white text-slate-950 scale-95'
                : 'bg-[#092030]/90 border-cyan-400/70 text-cyan-300'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>{t.touchBoost}</span>
          </button>

          <div className="flex items-end gap-2 touch-pad">
            {/* Rear Brake Compact Metallic Pedal */}
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                inputRef.current.rearBrake = 1;
                setRearBrakePressed(true);
              }}
              onPointerUp={() => {
                inputRef.current.rearBrake = 0;
                setRearBrakePressed(false);
              }}
              onPointerCancel={() => {
                inputRef.current.rearBrake = 0;
                setRearBrakePressed(false);
              }}
              className={`w-12 h-[68px] rounded-lg border-2 flex flex-col items-center justify-between py-2 touch-pad transition-transform shadow-xl ${
                rearBrakePressed
                  ? 'bg-gradient-to-b from-amber-600 to-amber-800 border-amber-200 scale-95 translate-y-1'
                  : 'bg-gradient-to-b from-slate-600 via-slate-700 to-slate-900 border-slate-400/70'
              }`}
            >
              <div className="w-8 h-1 rounded-full bg-amber-400/80" />
              <div className="flex flex-col gap-1">
                <div className="w-7 h-1 bg-black/45 rounded-full" />
                <div className="w-7 h-1 bg-black/45 rounded-full" />
              </div>
              <span className="text-[8px] font-bold text-slate-100 tracking-wider">
                {t.touchRearBrake}
              </span>
            </button>

            {/* Sculpted Front Brake Metallic Pedal */}
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                inputRef.current.frontBrake = 1;
                setFrontBrakePressed(true);
              }}
              onPointerUp={() => {
                inputRef.current.frontBrake = 0;
                setFrontBrakePressed(false);
              }}
              onPointerCancel={() => {
                inputRef.current.frontBrake = 0;
                setFrontBrakePressed(false);
              }}
              className={`w-[68px] h-[84px] rounded-xl border-2 flex flex-col items-center justify-between py-2.5 touch-pad transition-transform shadow-2xl ${
                frontBrakePressed
                  ? 'bg-gradient-to-b from-red-500 via-red-600 to-red-800 border-red-200 scale-95 translate-y-1.5'
                  : 'bg-gradient-to-b from-slate-500 via-slate-700 to-slate-900 border-red-400/80'
              }`}
            >
              <div className="w-11 h-1.5 rounded-full bg-red-500" />
              <div className="flex flex-col gap-1.5">
                <div className="w-11 h-1.5 bg-black/50 rounded-full border-b border-white/15" />
                <div className="w-11 h-1.5 bg-black/50 rounded-full border-b border-white/15" />
                <div className="w-11 h-1.5 bg-black/50 rounded-full border-b border-white/15" />
              </div>
              <span className="text-[9px] font-extrabold text-white tracking-wider">
                {t.touchFrontBrake}
              </span>
            </button>
          </div>
        </div>

        {/* Sculpted Tall Metallic Gas / Throttle Pedal */}
        <button
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            inputRef.current.throttle = 1;
            setGasPressed(true);
          }}
          onPointerUp={() => {
            inputRef.current.throttle = 0;
            setGasPressed(false);
          }}
          onPointerCancel={() => {
            inputRef.current.throttle = 0;
            setGasPressed(false);
          }}
          className={`w-[72px] h-[142px] rounded-2xl border-2 flex flex-col items-center justify-between py-3 touch-pad transition-transform shadow-2xl ${
            gasPressed
              ? 'bg-gradient-to-b from-emerald-400 via-emerald-600 to-emerald-800 border-emerald-100 scale-95 translate-y-2'
              : 'bg-gradient-to-b from-slate-400 via-slate-600 to-slate-900 border-emerald-400/85'
          }`}
        >
          <div className="w-12 h-2 rounded-full bg-emerald-400 shadow-inner" />
          <div className="flex flex-col gap-2">
            <div className="w-12 h-2 bg-black/50 rounded-full border-b border-white/20" />
            <div className="w-12 h-2 bg-black/50 rounded-full border-b border-white/20" />
            <div className="w-12 h-2 bg-black/50 rounded-full border-b border-white/20" />
            <div className="w-12 h-2 bg-black/50 rounded-full border-b border-white/20" />
            <div className="w-12 h-2 bg-black/50 rounded-full border-b border-white/20" />
          </div>
          <span className="font-display font-extrabold text-xs text-white tracking-widest drop-shadow">
            {t.touchThrottle}
          </span>
        </button>
      </div>
    </div>
  );
};

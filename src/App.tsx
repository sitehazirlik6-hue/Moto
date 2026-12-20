import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  BikeTelemetry,
  BiomeId,
  CustomizationState,
  GameSettings,
  InputState,
  OnlineState,
  TimeTrialState,
} from './types/game';
import { BIKES } from './data/bikes';
import { WorldEngine } from './engine/WorldEngine';
import { MultiplayerClient } from './net/multiplayerClient';
import { TitleGarageOverlay } from './components/TitleGarageOverlay';
import { DrivingHud } from './components/DrivingHud';
import { TouchControls } from './components/TouchControls';
import { CrashAndPauseModal } from './components/CrashAndPauseModal';

const STORAGE_CUSTOM_KEY = 'apex_moto_custom_v2';
const STORAGE_SETTINGS_KEY = 'apex_moto_settings_v2';

const DEFAULT_CUSTOM: CustomizationState = {
  bikeId: 'supersport',
  bodyColor: BIKES.supersport.defaultColor,
  rimColor: BIKES.supersport.defaultRimColor,
  exhaustStyle: 'titanium',
  suspensionStiffness: 1.0,
  reboundDamping: 1.0,
};

const DEFAULT_SETTINGS: GameSettings = {
  language: 'tr',
  riderName: 'Rider-' + Math.floor(100 + Math.random() * 899),
  atmosphere: 'day',
  traffic: 'normal',
  assistLevel: 'pro',
  transmission: 'auto',
  touchMode: 'buttons',
  showTouchControls: 'auto',
  cameraMode: 'chase',
  soundEnabled: true,
  volume: 0.72,
  graphicsQuality: 'high',
};

const INITIAL_TELEMETRY: BikeTelemetry = {
  speedKmh: 0,
  rpm: 1450,
  maxRpm: 14800,
  gear: 1,
  leanDeg: 0,
  pitchDeg: 0,
  frontCompression: 0.22,
  rearCompression: 0.22,
  slipRatio: 0,
  throttle: 0,
  frontBrake: 0,
  rearBrake: 0,
  nitroFuel: 100,
  isBoosting: false,
  isWheelie: false,
  isStoppie: false,
  isAirborne: false,
  airTime: 0,
  biome: 'city',
  surface: 'asphalt',
  posX: 0,
  posZ: 0,
  headingRad: 0,
  crashed: false,
  crashReason: null,
  crashImpactKmh: 0,
  stuntPoints: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const mpClient = useMemo(() => new MultiplayerClient(), []);

  const [custom, setCustom] = useState<CustomizationState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CUSTOM_KEY);
      return saved ? { ...DEFAULT_CUSTOM, ...JSON.parse(saved) } : DEFAULT_CUSTOM;
    } catch {
      return DEFAULT_CUSTOM;
    }
  });

  const [settings, setSettings] = useState<GameSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SETTINGS_KEY);
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [selectedBiome, setSelectedBiome] = useState<BiomeId>('city');
  const [screenMode, setScreenMode] = useState<'menu' | 'playing'>('menu');
  const [paused, setPaused] = useState(false);
  const [telemetry, setTelemetry] = useState<BikeTelemetry>(INITIAL_TELEMETRY);
  const [timeTrial, setTimeTrial] = useState<TimeTrialState>({
    activeTrackId: null,
    currentCheckpoint: 0,
    totalCheckpoints: 0,
    elapsedMs: 0,
    lastLapMs: null,
    bestLapMs: null,
    finished: false,
  });
  const [online, setOnline] = useState<OnlineState>(() => mpClient.getSnapshot());
  const [contextLost, setContextLost] = useState(false);
  const [lapBannerMs, setLapBannerMs] = useState<number | null>(null);

  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  }, []);

  const showTouch =
    settings.showTouchControls === 'always' ||
    (settings.showTouchControls === 'auto' && isTouchDevice);

  // Mutable ref for zero-lag keyboard & touch inputs
  const inputRef = useRef<InputState>({
    throttle: 0,
    frontBrake: 0,
    rearBrake: 0,
    boost: 0,
    steer: 0,
    leanX: 0,
    leanY: 0,
    clutch: false,
    shiftUpPressed: false,
    shiftDownPressed: false,
    cameraTogglePressed: false,
    resetPressed: false,
  });

  const customRef = useRef(custom);
  customRef.current = custom;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const screenModeRef = useRef(screenMode);
  screenModeRef.current = screenMode;

  // Persist customization & settings
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(custom));
    } catch {
      // ignore
    }
    engineRef.current?.updateBikeAndCustom(custom);
  }, [custom]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  // Subscribe to MultiplayerClient updates
  useEffect(() => {
    return mpClient.subscribe((next) => {
      setOnline(next);
      engineRef.current?.syncRemoteRiders(next.riders, next.selfId);
    });
  }, [mpClient]);

  // Mount isolated Three.js WebGL WorldEngine once
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new WorldEngine(
      el,
      customRef.current,
      settingsRef.current,
      inputRef.current,
      {
        onTelemetry: (t) => {
          setTelemetry(t);
          const snap = mpClient.getSnapshot();
          engine.syncRemoteRiders(snap.riders, snap.selfId);
        },
        onTimeTrialUpdate: (tt) => {
          setTimeTrial(tt);
        },
        onCheckpointHit: (lapFinishedMs, trackId) => {
          if (lapFinishedMs !== null) {
            setLapBannerMs(lapFinishedMs);
            setTimeout(() => setLapBannerMs(null), 3500);
            mpClient.submitLapTime(
              trackId,
              lapFinishedMs,
              settingsRef.current.riderName,
              customRef.current.bikeId,
            );
          }
        },
        onRemoteEmit: (payload) => {
          mpClient.sendRiderUpdate({
            ...payload,
            bikeId: customRef.current.bikeId,
            bodyColor: customRef.current.bodyColor,
            rimColor: customRef.current.rimColor,
            name: settingsRef.current.riderName,
          });
        },
        onContextLost: () => setContextLost(true),
      },
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [mpClient]);

  // Keyboard bindings (separated held keys + edge-triggered actions + blur cleanup)
  useEffect(() => {
    const held = new Set<string>();

    const syncHeldToInput = () => {
      const inp = inputRef.current;
      inp.throttle = held.has('KeyW') ? 1 : 0;
      inp.frontBrake = held.has('KeyS') ? 1 : 0;
      inp.rearBrake = held.has('Space') ? 1 : 0;
      inp.boost = held.has('KeyF') || held.has('KeyN') ? 1 : 0;

      const left = held.has('KeyA') ? -1 : 0;
      const right = held.has('KeyD') ? 1 : 0;
      inp.steer = left + right;

      const leanL = held.has('ArrowLeft') ? -1 : 0;
      const leanR = held.has('ArrowRight') ? 1 : 0;
      inp.leanX = leanL + leanR;

      const leanBack = held.has('ArrowDown') ? -1 : 0;
      const leanFwd = held.has('ArrowUp') ? 1 : 0;
      inp.leanY = leanBack + leanFwd;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.code === 'Escape' && screenModeRef.current === 'playing') {
        e.preventDefault();
        setPaused((p) => {
          const next = !p;
          engineRef.current?.setPaused(next);
          return next;
        });
        return;
      }

      if (e.code === 'Enter' && screenModeRef.current === 'menu') {
        e.preventDefault();
        engineRef.current?.startRide(selectedBiome);
        setScreenMode('playing');
        setPaused(false);
        return;
      }

      if (screenModeRef.current !== 'playing') return;

      if (!held.has(e.code)) {
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
          inputRef.current.shiftUpPressed = true;
        }
        if (e.code === 'ControlLeft' || e.code === 'KeyQ') {
          inputRef.current.shiftDownPressed = true;
        }
        if (e.code === 'KeyC') {
          const nextCam = engineRef.current?.cycleCamera();
          if (nextCam) setSettings((prev) => ({ ...prev, cameraMode: nextCam }));
        }
        if (e.code === 'KeyR') {
          engineRef.current?.respawnOnRoad();
        }
      }

      held.add(e.code);
      syncHeldToInput();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      held.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') {
        inputRef.current.shiftUpPressed = false;
      }
      if (e.code === 'ControlLeft' || e.code === 'KeyQ') {
        inputRef.current.shiftDownPressed = false;
      }
      syncHeldToInput();
    };

    const onBlur = () => {
      held.clear();
      inputRef.current.throttle = 0;
      inputRef.current.frontBrake = 0;
      inputRef.current.rearBrake = 0;
      inputRef.current.boost = 0;
      inputRef.current.steer = 0;
      inputRef.current.leanX = 0;
      inputRef.current.leanY = 0;
      inputRef.current.shiftUpPressed = false;
      inputRef.current.shiftDownPressed = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [selectedBiome]);

  const handleUpdateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateCustom = useCallback((patch: Partial<CustomizationState>) => {
    setCustom((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStartRide = useCallback(() => {
    engineRef.current?.startRide(selectedBiome);
    setScreenMode('playing');
    setPaused(false);
  }, [selectedBiome]);

  const handleStartTimeTrial = useCallback((trackId: string) => {
    engineRef.current?.startTimeTrial(trackId);
    setScreenMode('playing');
    setPaused(false);
  }, []);

  const handleReturnGarage = useCallback(() => {
    engineRef.current?.returnToGarage();
    setScreenMode('menu');
    setPaused(false);
  }, []);

  const handleCycleCamera = useCallback(() => {
    const next = engineRef.current?.cycleCamera();
    if (next) setSettings((prev) => ({ ...prev, cameraMode: next }));
  }, []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0B0F17]">
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0F17] text-white p-6 text-center">
          <div>
            <h2 className="font-display text-2xl font-bold text-amber-400">
              WebGL Context Interrupted
            </h2>
            <button
              onClick={() => window.location.reload()}
              className="mt-4 px-5 py-2.5 rounded-lg bg-amber-500 text-slate-950 font-semibold"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {screenMode === 'menu' && (
        <TitleGarageOverlay
          settings={settings}
          custom={custom}
          selectedBiome={selectedBiome}
          online={online}
          onUpdateSettings={handleUpdateSettings}
          onUpdateCustom={handleUpdateCustom}
          onSelectBiome={setSelectedBiome}
          onStartRide={handleStartRide}
          onStartTimeTrial={handleStartTimeTrial}
          onJoinPublic={() =>
            mpClient.joinPublicLobby(
              settings.riderName,
              custom.bikeId,
              custom.bodyColor,
              custom.rimColor,
            )
          }
          onCreateRoom={() =>
            mpClient.createPrivateRoom(
              settings.riderName,
              custom.bikeId,
              custom.bodyColor,
              custom.rimColor,
            )
          }
          onJoinRoom={(code) =>
            mpClient.joinPrivateRoom(
              code,
              settings.riderName,
              custom.bikeId,
              custom.bodyColor,
              custom.rimColor,
            )
          }
          onLeaveRoom={() => mpClient.leaveRoom()}
          onSendChat={(text) => mpClient.sendChat(text)}
        />
      )}

      {screenMode === 'playing' && (
        <>
          <DrivingHud
            telemetry={telemetry}
            settings={settings}
            online={online}
            timeTrial={timeTrial}
            hasTouchOverlay={showTouch}
            onCycleCamera={handleCycleCamera}
            onToggleSound={() =>
              handleUpdateSettings({ soundEnabled: !settings.soundEnabled })
            }
            onPause={() => {
              setPaused(true);
              engineRef.current?.setPaused(true);
            }}
            onRespawn={() => engineRef.current?.respawnOnRoad()}
            onStopTimeTrial={() => engineRef.current?.stopTimeTrial()}
          />

          {lapBannerMs !== null && (
            <div className="fixed top-20 left-1/2 -translate-x-1/2 z-20 px-6 py-3 rounded-xl bg-[#0B0F17]/95 border border-cyan-400 text-center pointer-events-none">
              <div className="text-xs font-semibold text-cyan-400">
                {settings.language === 'tr' ? 'TUR TAMAMLANDI!' : 'LAP COMPLETE!'}
              </div>
              <div className="font-mono-telemetry text-2xl font-bold text-white">
                {(lapBannerMs / 1000).toFixed(3)}s
              </div>
            </div>
          )}

          {showTouch && !paused && !telemetry.crashed && (
            <TouchControls settings={settings} inputRef={inputRef} />
          )}

          {(telemetry.crashed || paused) && (
            <CrashAndPauseModal
              mode={telemetry.crashed ? 'crashed' : 'paused'}
              telemetry={telemetry}
              settings={settings}
              onRespawn={() => engineRef.current?.respawnOnRoad()}
              onRestartBiome={() => {
                engineRef.current?.restartBiome(selectedBiome);
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              onResume={() => {
                setPaused(false);
                engineRef.current?.setPaused(false);
              }}
              onReturnGarage={handleReturnGarage}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </>
      )}
    </div>
  );
}

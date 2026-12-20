import React from 'react';
import { Home, Play, RotateCcw } from 'lucide-react';
import type { BikeTelemetry, GameSettings } from '../types/game';
import { TRANSLATIONS } from '../i18n/translations';

interface Props {
  mode: 'crashed' | 'paused';
  telemetry: BikeTelemetry;
  settings: GameSettings;
  onRespawn: () => void;
  onRestartBiome: () => void;
  onResume: () => void;
  onReturnGarage: () => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
}

export const CrashAndPauseModal: React.FC<Props> = ({
  mode,
  telemetry,
  settings,
  onRespawn,
  onRestartBiome,
  onResume,
  onReturnGarage,
  onUpdateSettings,
}) => {
  const t = TRANSLATIONS[settings.language];

  const reasonText =
    telemetry.crashReason === 'lowside'
      ? t.crashLowside
      : telemetry.crashReason === 'highside'
        ? t.crashHighside
        : t.crashImpact;

  return (
    <div
      className={`fixed inset-0 z-30 flex justify-center p-4 ${
        mode === 'crashed'
          ? 'items-end pb-6 pointer-events-none'
          : 'items-center bg-black/65'
      }`}
    >
      <div
        className={`w-full max-w-md bg-[#0B0F17]/92 border rounded-2xl p-5 shadow-2xl pointer-events-auto ${
          mode === 'crashed' ? 'border-red-500/50 space-y-3.5' : 'border-white/15 space-y-5'
        }`}
      >
        {mode === 'crashed' ? (
          <>
            <div className="text-center">
              <div className="inline-block px-2.5 py-0.5 mb-1.5 rounded bg-red-500/20 border border-red-500/40 text-[10px] font-bold tracking-widest text-red-400 uppercase">
                {t.ragdollNotice}
              </div>
              <div className="font-display text-2xl font-bold text-red-500 tracking-wide">
                {t.crashedTitle}
              </div>
              <p className="text-xs text-slate-300 mt-1">
                {reasonText} · {t.impactSpeed}:{' '}
                <span className="font-mono-telemetry font-bold text-white">
                  {telemetry.crashImpactKmh} km/h
                </span>
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                onClick={onRespawn}
                className="w-full py-3.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.respawnRoad}</span>
              </button>
              <button
                onClick={onRestartBiome}
                className="w-full py-3 px-4 rounded-lg bg-[#151B26] border border-white/15 hover:border-white/30 text-white font-semibold text-sm cursor-pointer"
              >
                {t.restartPoint}
              </button>
              <button
                onClick={onReturnGarage}
                className="w-full py-3 px-4 rounded-lg bg-transparent border border-white/10 hover:bg-white/5 text-slate-300 text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>{t.backToGarage}</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="text-center">
              <div className="font-display text-2xl font-bold text-white tracking-wide">
                {t.paused}
              </div>
              <p className="text-xs text-slate-400 mt-2">{t.controlsHint}</p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                onClick={() =>
                  onUpdateSettings({
                    assistLevel: settings.assistLevel === 'pro' ? 'assisted' : 'pro',
                  })
                }
                className="p-2.5 rounded-lg bg-[#151B26] border border-white/10 text-slate-200 cursor-pointer"
              >
                <span className="text-slate-400 block">{t.physicsMode}</span>
                <span className="font-semibold text-amber-400">
                  {settings.assistLevel === 'pro' ? t.proSim : t.assistedPro}
                </span>
              </button>
              <button
                onClick={() =>
                  onUpdateSettings({
                    language: settings.language === 'tr' ? 'en' : 'tr',
                  })
                }
                className="p-2.5 rounded-lg bg-[#151B26] border border-white/10 text-slate-200 cursor-pointer"
              >
                <span className="text-slate-400 block">Dil / Language</span>
                <span className="font-semibold text-cyan-400">
                  {settings.language === 'tr' ? 'Türkçe' : 'English'}
                </span>
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                onClick={onResume}
                className="w-full py-3.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t.resume}</span>
              </button>
              <button
                onClick={onRestartBiome}
                className="w-full py-3 px-4 rounded-lg bg-[#151B26] border border-white/15 hover:border-white/30 text-white font-semibold text-sm cursor-pointer"
              >
                {t.restartPoint}
              </button>
              <button
                onClick={onReturnGarage}
                className="w-full py-3 px-4 rounded-lg bg-transparent border border-white/10 hover:bg-white/5 text-slate-300 text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>{t.backToGarage}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  Bike,
  Check,
  Copy,
  Flag,
  Globe,
  Pause,
  Play,
  Sliders,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type {
  AtmosphereMode,
  BikeClass,
  BiomeId,
  CustomizationState,
  GameSettings,
  OnlineState,
  TrafficDensity,
} from '../types/game';
import { BIKE_LIST, BIKES, PAINT_SWATCHES, RIM_SWATCHES } from '../data/bikes';
import { TIME_TRIAL_TRACKS } from '../data/tracks';
import { TRANSLATIONS } from '../i18n/translations';

type MenuTab = 'free' | 'timetrial' | 'online' | 'garage' | 'settings';

interface Props {
  settings: GameSettings;
  custom: CustomizationState;
  selectedBiome: BiomeId;
  online: OnlineState;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onUpdateCustom: (patch: Partial<CustomizationState>) => void;
  onSelectBiome: (b: BiomeId) => void;
  onStartRide: () => void;
  onStartTimeTrial: (trackId: string) => void;
  onJoinPublic: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSendChat: (text: string) => void;
}

function formatMs(ms: number): string {
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const millis = Math.floor(ms % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export const TitleGarageOverlay: React.FC<Props> = ({
  settings,
  custom,
  selectedBiome,
  online,
  onUpdateSettings,
  onUpdateCustom,
  onSelectBiome,
  onStartRide,
  onStartTimeTrial,
  onJoinPublic,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSendChat,
}) => {
  const [activeTab, setActiveTab] = useState<MenuTab>('free');
  const [bikeFilter, setBikeFilter] = useState<'all' | 'street' | 'offroad'>('all');
  const [selectedTrackId, setSelectedTrackId] = useState<string>(TIME_TRIAL_TRACKS[3].id);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [chatText, setChatText] = useState('');

  const t = TRANSLATIONS[settings.language];
  const activeBike = BIKES[custom.bikeId];

  const filteredBikes = BIKE_LIST.filter((b) => {
    if (bikeFilter === 'all') return true;
    const isOffroad = b.fairingStyle === 'mx' || b.fairingStyle === 'adv' || b.fairingStyle === 'supermoto';
    return bikeFilter === 'offroad' ? isOffroad : !isOffroad;
  });

  const handleCopyCode = () => {
    if (!online.roomCode) return;
    navigator.clipboard?.writeText(online.roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const biomes: Array<{ id: BiomeId; name: string; desc: string; tag: string }> = [
    { id: 'city', name: t.biomeCity, desc: t.biomeCityDesc, tag: 'URBAN · TRAFFIC' },
    { id: 'highway', name: t.biomeHighway, desc: t.biomeHighwayDesc, tag: 'TOP SPEED' },
    { id: 'mountain', name: t.biomeMountain, desc: t.biomeMountainDesc, tag: '140M PASS' },
    { id: 'mx', name: t.biomeMx, desc: t.biomeMxDesc, tag: 'DIRT · JUMPS' },
  ];

  const selectedTrack =
    TIME_TRIAL_TRACKS.find((tr) => tr.id === selectedTrackId) || TIME_TRIAL_TRACKS[0];
  const trackRecords = online.leaderboards[selectedTrack.id] || [];

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Top Bar: Bespoke SVG Brand Lockup + Language & Sound Controls */}
      <header className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 md:px-7 md:py-4 bg-[#0B0F17]/90 border-b border-white/10 pointer-events-auto">
        <div className="flex items-center gap-3 shrink-0">
          <svg
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M4 26L14 8H22L32 26H24.5L18 14L11.5 26H4Z"
              fill="#F59E0B"
            />
            <path d="M13.5 26L18 17.5L22.5 26H13.5Z" fill="#06B6D4" />
          </svg>
          <div>
            <h1 className="font-display text-lg md:text-2xl font-bold tracking-wider text-slate-50 leading-none">
              {t.brandTitle}
            </h1>
            <p className="text-[11px] text-slate-400 tracking-wide mt-0.5 whitespace-nowrap">
              {t.brandSubtitle}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
          {(
            [
              { id: 'free', label: t.tabFreeRide, icon: Play },
              { id: 'timetrial', label: t.tabTimeTrial, icon: Flag },
              { id: 'online', label: t.tabOnline, icon: Users },
              { id: 'garage', label: t.tabGarage, icon: Wrench },
              { id: 'settings', label: t.tabSettings, icon: Sliders },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick Language + Sound */}
        <div className="flex items-center gap-2 shrink-0">
          {online.mode !== 'offline' && (
            <span className="text-xs font-mono-telemetry text-cyan-400 mr-2 whitespace-nowrap">
              {online.mode === 'public' ? 'PUBLIC' : online.roomCode} · {online.riders.length}
            </span>
          )}
          <button
            onClick={() =>
              onUpdateSettings({ language: settings.language === 'tr' ? 'en' : 'tr' })
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#151B26] border border-white/10 text-xs font-semibold text-slate-200 hover:border-amber-500/60 transition-colors cursor-pointer whitespace-nowrap"
            title="Language"
          >
            <Globe className="w-3.5 h-3.5 text-amber-400" />
            <span>{settings.language.toUpperCase()}</span>
          </button>
          <button
            onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            className="p-2 rounded-lg bg-[#151B26] border border-white/10 text-slate-200 hover:border-amber-500/60 transition-colors cursor-pointer"
            aria-label={t.sound}
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-amber-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>
        </div>
      </header>

      {/* Center Spacer: Leaves 3D Rotating Motorcycle Showcase Unobstructed */}
      <div className="flex-1 flex items-end md:items-center justify-between px-4 md:px-7 py-3 pointer-events-none overflow-hidden">
        {/* Selected Bike Showroom Spec Card on Left (Desktop) */}
        <div className="hidden lg:block bg-[#0B0F17]/90 border border-white/15 rounded-xl p-4 w-76 pointer-events-auto shadow-2xl">
          <div className="flex items-center justify-between text-[10px] font-mono-telemetry text-amber-400 tracking-wider">
            <span>
              {settings.language === 'tr' ? activeBike.categoryTr : activeBike.categoryEn} ·{' '}
              {activeBike.displacement}
            </span>
            <span className="text-cyan-400 font-bold">{t.garageCount}</span>
          </div>
          <div className="font-display text-2xl font-bold text-white mt-0.5">
            {activeBike.name}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            {settings.language === 'tr' ? activeBike.subtitleTr : activeBike.subtitleEn}
          </p>

          {/* Performance Stat Bars */}
          <div className="space-y-2 mt-3.5 pt-3 border-t border-white/10 text-[11px]">
            <div>
              <div className="flex justify-between text-slate-300 mb-0.5">
                <span>{t.power}</span>
                <span className="font-mono-telemetry font-bold text-white">
                  {activeBike.horsepower} HP
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${Math.min(100, (activeBike.horsepower / 270) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-300 mb-0.5">
                <span>{t.topSpeed}</span>
                <span className="font-mono-telemetry font-bold text-white">
                  {activeBike.topSpeedKmh} km/h
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-orange-500"
                  style={{ width: `${Math.min(100, (activeBike.topSpeedKmh / 350) * 100)}%` }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-300 mb-0.5">
                <span>{t.nitroLabel}</span>
                <span className="font-mono-telemetry font-bold text-cyan-400">
                  +{Math.round((activeBike.nitroPower - 1) * 100)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-cyan-400"
                  style={{ width: `${Math.min(100, ((activeBike.nitroPower - 1) / 0.7) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-3 pt-2.5 border-t border-white/10 text-xs">
            <div>
              <span className="text-slate-400 block">{t.weight}</span>
              <span className="font-mono-telemetry text-sm font-bold text-slate-100">
                {activeBike.massKg} kg
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">{t.maxLean}</span>
              <span className="font-mono-telemetry text-sm font-bold text-slate-100">
                {activeBike.maxLeanDeg}°
              </span>
            </div>
          </div>
        </div>

        {/* Active Tab Interactive Panel */}
        <div className="w-full md:w-[460px] lg:w-[500px] ml-auto max-h-[62vh] md:max-h-[70vh] overflow-y-auto bg-[#0B0F17]/92 border border-white/10 rounded-xl p-4 md:p-5 pointer-events-auto shadow-2xl">
          {/* TAB 1: FREE RIDE */}
          {activeTab === 'free' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-base font-bold text-white tracking-wide">
                  {t.selectBiome}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2.5">
                  {biomes.map((b) => {
                    const active = selectedBiome === b.id;
                    return (
                      <button
                        key={b.id}
                        onClick={() => onSelectBiome(b.id)}
                        className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-white'
                            : 'bg-[#151B26] border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <div className="text-[10px] font-mono-telemetry text-amber-400">
                          {b.tag}
                        </div>
                        <div className="font-display font-bold text-sm mt-0.5">{b.name}</div>
                        <div className="text-xs text-slate-400 mt-1 line-clamp-2">{b.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Atmosphere & Traffic */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <div>
                  <span className="text-xs text-slate-400 block mb-1.5">{t.atmosphere}</span>
                  <div className="flex gap-1 bg-[#151B26] p-1 rounded-lg">
                    {(
                      [
                        { id: 'day', label: t.day },
                        { id: 'sunset', label: t.sunset },
                        { id: 'night_rain', label: t.nightRain },
                      ] as Array<{ id: AtmosphereMode; label: string }>
                    ).map((atm) => (
                      <button
                        key={atm.id}
                        onClick={() => onUpdateSettings({ atmosphere: atm.id })}
                        className={`flex-1 py-1.5 px-2 rounded text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          settings.atmosphere === atm.id
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {atm.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs text-slate-400 block mb-1.5">{t.traffic}</span>
                  <div className="flex gap-1 bg-[#151B26] p-1 rounded-lg">
                    {(
                      [
                        { id: 'off', label: t.trafficOff },
                        { id: 'low', label: t.trafficLow },
                        { id: 'normal', label: t.trafficNormal },
                        { id: 'high', label: t.trafficHigh },
                      ] as Array<{ id: TrafficDensity; label: string }>
                    ).map((tr) => (
                      <button
                        key={tr.id}
                        onClick={() => onUpdateSettings({ traffic: tr.id })}
                        className={`flex-1 py-1.5 px-1.5 rounded text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          settings.traffic === tr.id
                            ? 'bg-cyan-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {tr.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                onClick={onStartRide}
                className="w-full py-3.5 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>{t.startRide}</span>
              </button>
            </div>
          )}

          {/* TAB 2: TIME TRIAL */}
          {activeTab === 'timetrial' && (
            <div className="space-y-4">
              <div className="space-y-2">
                {TIME_TRIAL_TRACKS.map((track) => {
                  const active = track.id === selectedTrackId;
                  return (
                    <button
                      key={track.id}
                      onClick={() => setSelectedTrackId(track.id)}
                      className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-cyan-500/15 border-cyan-400 text-white'
                          : 'bg-[#151B26] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-sm">
                          {settings.language === 'tr' ? track.nameTr : track.nameEn}
                        </span>
                        <span className="font-mono-telemetry text-xs text-cyan-400">
                          {track.lengthKm} km
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {settings.language === 'tr' ? track.descTr : track.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="bg-[#151B26] border border-white/10 rounded-lg p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 mb-2">
                  <Trophy className="w-4 h-4" />
                  <span>{t.leaderboard}</span>
                </div>
                {trackRecords.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.noRecords}</p>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {trackRecords.slice(0, 5).map((rec, i) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-none"
                      >
                        <span className="text-slate-200">
                          {i + 1}. {rec.riderName}{' '}
                          <span className="text-slate-500">· {BIKES[rec.bikeId].name}</span>
                        </span>
                        <span className="font-mono-telemetry font-bold text-cyan-400">
                          {formatMs(rec.lapMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                onClick={() => onStartTimeTrial(selectedTrack.id)}
                className="w-full py-3.5 px-5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-display font-bold text-base tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Flag className="w-5 h-5" />
                <span>{t.trackStart}</span>
              </button>
            </div>
          )}

          {/* TAB 3: ONLINE & FRIENDS */}
          {activeTab === 'online' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 block mb-1">{t.riderNameLabel}</label>
                <input
                  type="text"
                  maxLength={16}
                  value={settings.riderName}
                  onChange={(e) => onUpdateSettings({ riderName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#151B26] border border-white/15 text-sm text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {online.error && (
                <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-300">
                  {online.error === 'ROOM_NOT_FOUND'
                    ? settings.language === 'tr'
                      ? 'Bu oda kodu bulunamadı.'
                      : 'Room code not found.'
                    : online.error}
                </div>
              )}

              {online.mode === 'offline' ? (
                <div className="space-y-3">
                  <button
                    onClick={onJoinPublic}
                    className="w-full py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Globe className="w-4 h-4" />
                    <span>{t.joinPublic}</span>
                  </button>

                  <button
                    onClick={onCreateRoom}
                    className="w-full py-3 px-4 rounded-lg bg-[#151B26] border border-cyan-500/50 hover:border-cyan-400 text-cyan-300 font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>{t.createRoom}</span>
                  </button>

                  <div className="flex gap-2 pt-2 border-t border-white/10">
                    <input
                      type="text"
                      maxLength={8}
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                      placeholder={t.roomCodePlaceholder}
                      className="flex-1 px-3 py-2 rounded-lg bg-[#151B26] border border-white/15 text-sm font-mono-telemetry uppercase text-white focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      onClick={() => roomCodeInput.trim() && onJoinRoom(roomCodeInput)}
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
                    >
                      {t.joinRoom}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-[#151B26] border border-cyan-500/40">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        {online.mode === 'public' ? t.joinPublic : t.createRoom}
                      </div>
                      <div className="font-mono-telemetry text-lg font-bold text-cyan-400">
                        {online.roomCode}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {online.mode === 'private' && (
                        <button
                          onClick={handleCopyCode}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs text-white cursor-pointer"
                        >
                          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copied ? t.copied : t.copyCode}</span>
                        </button>
                      )}
                      <button
                        onClick={onLeaveRoom}
                        className="px-3 py-1.5 rounded bg-red-500/20 hover:bg-red-500/30 text-xs text-red-300 cursor-pointer"
                      >
                        {t.leaveOnline}
                      </button>
                    </div>
                  </div>

                  {/* Active Riders */}
                  <div className="bg-[#151B26] border border-white/10 rounded-lg p-3">
                    <div className="text-xs font-semibold text-slate-300 mb-2">
                      {t.onlineRiders} ({online.riders.length})
                    </div>
                    <div className="space-y-1 max-h-24 overflow-y-auto text-xs">
                      {online.riders.map((r) => (
                        <div key={r.id} className="flex items-center justify-between text-slate-200">
                          <span>
                            {r.name} {r.id === online.selfId ? '(Sen / You)' : ''}
                          </span>
                          <span className="text-slate-400 font-mono-telemetry">
                            {BIKES[r.bikeId]?.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Quick Room Chat */}
                  <div className="bg-[#151B26] border border-white/10 rounded-lg p-2.5 space-y-2">
                    <div className="max-h-20 overflow-y-auto space-y-1 text-xs">
                      {online.messages.map((m) => (
                        <div key={m.id} className="text-slate-300">
                          <span className="font-semibold text-amber-400">{m.sender}: </span>
                          <span>{m.text}</span>
                        </div>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chatText.trim()) return;
                        onSendChat(chatText);
                        setChatText('');
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={t.chatPlaceholder}
                        className="flex-1 px-2.5 py-1.5 rounded bg-[#0B0F17] border border-white/10 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded bg-amber-500 text-slate-950 font-semibold text-xs cursor-pointer"
                      >
                        {t.send}
                      </button>
                    </form>
                  </div>

                  <button
                    onClick={onStartRide}
                    className="w-full py-3.5 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>{t.startRide}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: GARAGE & TUNING */}
          {activeTab === 'garage' && (
            <div className="space-y-4">
              {/* Bike Class Filter Tabs */}
              <div className="flex gap-1.5 bg-[#151B26] p-1 rounded-lg text-xs">
                {(
                  [
                    { id: 'all', label: t.allBikes },
                    { id: 'street', label: t.streetBikes },
                    { id: 'offroad', label: t.offroadBikes },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setBikeFilter(f.id)}
                    className={`flex-1 py-1.5 px-2 rounded font-semibold cursor-pointer transition-colors ${
                      bikeFilter === f.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Bike Selector (8 Motorcycles) */}
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                {filteredBikes.map((b) => {
                  const selected = custom.bikeId === b.id;
                  return (
                    <button
                      key={b.id}
                      onClick={() =>
                        onUpdateCustom({
                          bikeId: b.id as BikeClass,
                          bodyColor: b.defaultColor,
                          rimColor: b.defaultRimColor,
                        })
                      }
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-[#151B26] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono-telemetry text-amber-400">
                          {b.displacement} · {b.horsepower} HP
                        </span>
                        <Bike className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </div>
                      <div className="font-display font-bold text-xs md:text-sm mt-0.5 truncate">
                        {b.name}
                      </div>
                      <div className="text-[10px] text-cyan-400 font-mono-telemetry">
                        {b.topSpeedKmh} km/h
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Paint & Rim Swatches */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <div>
                  <span className="text-xs text-slate-400 block mb-1.5">{t.bodyColor}</span>
                  <div className="flex flex-wrap gap-2">
                    {PAINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        onClick={() => onUpdateCustom({ bodyColor: sw.hex })}
                        title={sw.name}
                        className={`w-7 h-7 rounded-md border-2 transition-transform cursor-pointer ${
                          custom.bodyColor.toUpperCase() === sw.hex
                            ? 'border-white scale-110'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-xs text-slate-400 block mb-1.5">{t.rimColor}</span>
                  <div className="flex flex-wrap gap-2">
                    {RIM_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        onClick={() => onUpdateCustom({ rimColor: sw.hex })}
                        title={sw.name}
                        className={`w-7 h-7 rounded-md border-2 transition-transform cursor-pointer ${
                          custom.rimColor.toUpperCase() === sw.hex
                            ? 'border-white scale-110'
                            : 'border-white/20'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Exhaust */}
                <div>
                  <span className="text-xs text-slate-400 block mb-1.5">{t.exhaust}</span>
                  <div className="flex gap-1.5 bg-[#151B26] p-1 rounded-lg">
                    {(['titanium', 'carbon', 'chrome'] as const).map((ex) => (
                      <button
                        key={ex}
                        onClick={() => onUpdateCustom({ exhaustStyle: ex })}
                        className={`flex-1 py-1.5 rounded text-xs font-medium capitalize cursor-pointer ${
                          custom.exhaustStyle === ex
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-300'
                        }`}
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Suspension Tuning */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>{t.suspension}</span>
                      <span className="font-mono-telemetry text-slate-200">
                        {Math.round(custom.suspensionStiffness * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.05}
                      value={custom.suspensionStiffness}
                      onChange={(e) =>
                        onUpdateCustom({ suspensionStiffness: Number(e.target.value) })
                      }
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-slate-400 mb-1">
                      <span>{t.rebound}</span>
                      <span className="font-mono-telemetry text-slate-200">
                        {Math.round(custom.reboundDamping * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.3}
                      step={0.05}
                      value={custom.reboundDamping}
                      onChange={(e) =>
                        onUpdateCustom({ reboundDamping: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                </div>
              </div>

              <button
                onClick={onStartRide}
                className="w-full py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{t.startRide}</span>
              </button>
            </div>
          )}

          {/* TAB 5: SETTINGS */}
          {activeTab === 'settings' && (
            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-slate-400 block mb-1.5">{t.physicsMode}</span>
                <div className="flex gap-1.5 bg-[#151B26] p-1 rounded-lg">
                  <button
                    onClick={() => onUpdateSettings({ assistLevel: 'pro' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.assistLevel === 'pro'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.proSim}
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ assistLevel: 'assisted' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.assistLevel === 'assisted'
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.assistedPro}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-slate-400 block mb-1.5">{t.transmission}</span>
                <div className="flex gap-1.5 bg-[#151B26] p-1 rounded-lg">
                  <button
                    onClick={() => onUpdateSettings({ transmission: 'auto' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.transmission === 'auto'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.auto}
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ transmission: 'manual' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.transmission === 'manual'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.manual}
                  </button>
                </div>
              </div>

              <div>
                <span className="text-slate-400 block mb-1.5">{t.touchLayout}</span>
                <div className="grid grid-cols-3 gap-1.5 bg-[#151B26] p-1 rounded-lg mb-2">
                  {(
                    [
                      { id: 'auto', label: t.touchAuto },
                      { id: 'always', label: t.touchAlways },
                      { id: 'off', label: t.touchOff },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onUpdateSettings({ showTouchControls: opt.id })}
                      className={`py-1.5 px-2 rounded font-medium cursor-pointer ${
                        settings.showTouchControls === opt.id
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1.5 bg-[#151B26] p-1 rounded-lg">
                  {(
                    [
                      { id: 'joystick', label: t.touchJoystick },
                      { id: 'buttons', label: t.touchButtons },
                      { id: 'tilt', label: t.touchTilt },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onUpdateSettings({ touchMode: opt.id })}
                      className={`py-1.5 px-2 rounded font-medium cursor-pointer ${
                        settings.touchMode === opt.id
                          ? 'bg-cyan-500 text-slate-950 font-semibold'
                          : 'text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-slate-400 block mb-1.5">{t.graphics}</span>
                <div className="flex gap-1.5 bg-[#151B26] p-1 rounded-lg">
                  <button
                    onClick={() => onUpdateSettings({ graphicsQuality: 'high' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.graphicsQuality === 'high'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.high}
                  </button>
                  <button
                    onClick={() => onUpdateSettings({ graphicsQuality: 'balanced' })}
                    className={`flex-1 py-2 rounded font-semibold cursor-pointer ${
                      settings.graphicsQuality === 'balanced'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300'
                    }`}
                  >
                    {t.balanced}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Control Hint Bar */}
      <footer className="px-4 py-2 bg-[#0B0F17]/90 border-t border-white/10 text-center text-[11px] text-slate-400 pointer-events-auto">
        {t.controlsHint}
      </footer>
    </div>
  );
};

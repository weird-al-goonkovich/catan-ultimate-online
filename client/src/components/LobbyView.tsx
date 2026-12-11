import React, { useState } from 'react';
import {
  PRIMARY_MODES,
  ADDON_METADATA,
  MAP_SUMMARIES,
  MAP_REGISTRY,
  PLAYER_COLORS,
  PLAYER_COLOR_PALETTE,
  getAddonCompatibility,
  sanitizeAddonsForMode,
  getRecommendedMapForConfig,
  getRecommendedVpTarget,
  axialToPixel,
  type GameConfig,
  type PrimaryModeId,
  type AddonId,
  type MapId,
  type LobbyRoomState,
  type SeatConfig,
} from '@catan/shared';

interface LobbyViewProps {
  /** If online room is active */
  onlineRoom: LobbyRoomState | null;
  onlinePlayerId: string | null;
  hasLocalSave: boolean;
  onResumeLocal: () => void;
  onStartSolo: (config: GameConfig) => void;
  onCreateOnline: (playerName: string, config: GameConfig) => void;
  onJoinOnline: (roomCode: string, playerName: string) => void;
  onUpdateOnlineConfig: (patch: Partial<GameConfig>) => void;
  onUpdateOnlineSeat: (seatIndex: number, patch: Partial<SeatConfig>) => void;
  onAddOnlineSeat: () => void;
  onRemoveOnlineSeat: (seatIndex: number) => void;
  onStartOnlineGame: () => void;
  onLeaveOnline: () => void;
  errorMsg?: string | null;
}

function makeInitialSoloConfig(): GameConfig {
  return {
    mode: 'classic',
    addons: [],
    mapId: 'classic_island',
    layout: 'balanced_random',
    vpTarget: 10,
    turnTimerSeconds: 0,
    botSpeed: 'fast',
    seats: [
      { seatIndex: 0, playerId: 'p1', name: 'You', kind: 'human', botDifficulty: 'standard', color: 'red', ready: true, connected: true },
      { seatIndex: 1, playerId: 'bot_1', name: 'Captain Mara (Bot)', kind: 'bot', botDifficulty: 'standard', color: 'blue', ready: true, connected: true },
      { seatIndex: 2, playerId: 'bot_2', name: 'Merchant Leo (Bot)', kind: 'bot', botDifficulty: 'standard', color: 'orange', ready: true, connected: true },
      { seatIndex: 3, playerId: 'bot_3', name: 'Baroness Ivy (Bot)', kind: 'bot', botDifficulty: 'ruthless', color: 'white', ready: true, connected: true },
    ],
  };
}

const MapThumbnail: React.FC<{ mapId: MapId }> = ({ mapId }) => {
  const def = MAP_REGISTRY[mapId];
  if (!def) return null;
  const pts = def.hexSlots.map((s) => ({ ...s, ...axialToPixel(s.q, s.r, 1) }));
  const minX = Math.min(...pts.map((p) => p.x)) - 1.2;
  const maxX = Math.max(...pts.map((p) => p.x)) + 1.2;
  const minY = Math.min(...pts.map((p) => p.y)) - 1.2;
  const maxY = Math.max(...pts.map((p) => p.y)) + 1.2;

  const zoneColor = (z: string) => {
    switch (z) {
      case 'sea': return '#164e63';
      case 'fog': return '#7aa7b5';
      case 'gold': return '#eab308';
      case 'oil': return '#57534e';
      case 'pirate_lair': return '#dc2626';
      case 'spice': return '#ea580c';
      case 'lake': return '#0ea5e9';
      default: return '#65a30d';
    }
  };

  return (
    <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} className="w-full h-16 rounded bg-[#0e3242] p-1">
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={0.72} fill={zoneColor(p.zone)} opacity={p.zone === 'sea' ? 0.55 : 0.95} />
      ))}
    </svg>
  );
};

export const LobbyView: React.FC<LobbyViewProps> = ({
  onlineRoom,
  onlinePlayerId,
  hasLocalSave,
  onResumeLocal,
  onStartSolo,
  onCreateOnline,
  onJoinOnline,
  onUpdateOnlineConfig,
  onUpdateOnlineSeat,
  onAddOnlineSeat,
  onRemoveOnlineSeat,
  onStartOnlineGame,
  onLeaveOnline,
  errorMsg,
}) => {
  const [localConfig, setLocalConfig] = useState<GameConfig>(makeInitialSoloConfig);
  const [playerName, setPlayerName] = useState('Commander');
  const [joinCode, setJoinCode] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('room') ?? '';
  });
  const [copiedLink, setCopiedLink] = useState(false);

  const isOnline = Boolean(onlineRoom);
  const isHost = !isOnline || onlineRoom?.hostPlayerId === onlinePlayerId;
  const config = onlineRoom ? onlineRoom.config : localConfig;

  const updateConfig = (patch: Partial<GameConfig>) => {
    if (!isHost) return;
    if (isOnline) {
      onUpdateOnlineConfig(patch);
    } else {
      setLocalConfig((prev) => {
        const nextMode = patch.mode ?? prev.mode;
        const nextAddons = sanitizeAddonsForMode(nextMode, patch.addons ?? prev.addons);
        const modeChanged = patch.mode !== undefined && patch.mode !== prev.mode;
        return {
          ...prev,
          ...patch,
          mode: nextMode,
          addons: nextAddons,
          mapId:
            patch.mapId ??
            (modeChanged ? getRecommendedMapForConfig(nextMode, nextAddons, prev.seats.length) : prev.mapId),
          vpTarget:
            patch.vpTarget ??
            (modeChanged ? getRecommendedVpTarget(nextMode, nextAddons) : prev.vpTarget),
        };
      });
    }
  };

  const toggleAddon = (addon: AddonId) => {
    if (!isHost) return;
    const exists = config.addons.includes(addon);
    const nextAddons = exists
      ? config.addons.filter((a) => a !== addon)
      : [...config.addons, addon];
    const nextVp = getRecommendedVpTarget(config.mode, nextAddons);
    const nextMap =
      addon === 'five_six_player' && !exists && config.mapId === 'classic_island'
        ? 'grand_island'
        : config.mapId;
    updateConfig({ addons: nextAddons, vpTarget: nextVp, mapId: nextMap });
  };

  const addSeat = () => {
    if (!isHost || config.seats.length >= 6) return;
    if (isOnline) {
      onAddOnlineSeat();
      return;
    }
    setLocalConfig((prev) => {
      const used = new Set(prev.seats.map((s) => s.color));
      const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? 'brown';
      const idx = prev.seats.length;
      const nextSeats: SeatConfig[] = [
        ...prev.seats,
        { seatIndex: idx, playerId: `bot_${idx + 1}`, name: `Bot ${idx + 1}`, kind: 'bot', botDifficulty: 'standard', color, ready: true, connected: true },
      ];
      const nextAddons =
        nextSeats.length >= 5 && !prev.addons.includes('five_six_player')
          ? sanitizeAddonsForMode(prev.mode, [...prev.addons, 'five_six_player'])
          : prev.addons;
      return {
        ...prev,
        seats: nextSeats,
        addons: nextAddons,
        mapId: nextSeats.length >= 5 && prev.mapId === 'classic_island' ? 'grand_island' : prev.mapId,
      };
    });
  };

  const removeSeat = (idx: number) => {
    if (!isHost || config.seats.length <= 2 || idx === 0) return;
    if (isOnline) {
      onRemoveOnlineSeat(idx);
      return;
    }
    setLocalConfig((prev) => {
      const seats = prev.seats.filter((_, i) => i !== idx).map((s, i) => ({ ...s, seatIndex: i }));
      return { ...prev, seats };
    });
  };

  const updateSeat = (idx: number, patch: Partial<SeatConfig>) => {
    if (!isHost) return;
    if (isOnline) {
      onUpdateOnlineSeat(idx, patch);
      return;
    }
    setLocalConfig((prev) => ({
      ...prev,
      seats: prev.seats.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const copyInviteLink = () => {
    if (!onlineRoom) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${onlineRoom.roomCode}`;
    void navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div
      className="min-h-screen text-[#f7eed6] p-4 md:p-6 overflow-y-auto"
      style={{
        backgroundImage:
          'linear-gradient(rgba(22,16,27,0.82), rgba(24,42,60,0.88)), url(/assets/table/wood_table.png)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header & Launch Bar */}
        <div className="pixel-panel flex flex-col md:flex-row md:items-center justify-between gap-4 bg-[#2a1f36]/95 p-5">
          <div>
            <h1 className="text-[36px] leading-none text-[#ffe060] pixel-shadow">
              CATAN ULTIMATE EDITION
            </h1>
            <p className="text-[18px] text-[#f7eed6]/80 mt-1">
              8 Modes • 7 Stackable Extensions • 9 Built-In Maps • Smart AI & Online Multiplayer
            </p>
          </div>

          {!isOnline ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Your Name"
                className="px-3 py-2 rounded-lg bg-[#140e09] border border-amber-700/50 text-sm text-amber-100 w-36"
              />
              {hasLocalSave && (
                <button
                  onClick={onResumeLocal}
                  className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-semibold cursor-pointer"
                >
                  Resume Solo
                </button>
              )}
              <button
                onClick={() => onStartSolo(localConfig)}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-amber-950 font-bold text-sm shadow cursor-pointer"
              >
                Play Solo vs. Bots
              </button>
              <button
                onClick={() => onCreateOnline(playerName, localConfig)}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm cursor-pointer"
              >
                Create Online Room
              </button>
              <div className="flex items-center gap-1">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="6-Char Code"
                  maxLength={6}
                  className="px-2.5 py-2 rounded-lg bg-[#140e09] border border-amber-700/50 text-sm text-amber-100 w-28 uppercase tracking-widest"
                />
                <button
                  onClick={() => joinCode.trim() && onJoinOnline(joinCode.trim(), playerName)}
                  className="px-3 py-2 rounded-lg bg-amber-800 hover:bg-amber-700 text-amber-100 text-sm font-semibold cursor-pointer"
                >
                  Join
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <div className="px-3.5 py-1.5 rounded-xl bg-amber-950/90 border border-amber-500/60 text-center">
                <div className="text-[10px] uppercase tracking-wider text-amber-300/80">Room Code</div>
                <div className="text-xl font-mono font-bold tracking-widest text-amber-200">{onlineRoom!.roomCode}</div>
              </div>
              <button
                onClick={copyInviteLink}
                className="px-3 py-2 rounded-lg bg-amber-800/80 hover:bg-amber-700 text-amber-100 text-xs font-semibold cursor-pointer"
              >
                {copiedLink ? 'Copied Link!' : 'Copy Invite Link'}
              </button>
              {isHost && (
                <button
                  onClick={onStartOnlineGame}
                  className="px-5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-emerald-950 font-bold text-sm cursor-pointer"
                >
                  Start Online Match
                </button>
              )}
              <button
                onClick={onLeaveOnline}
                className="px-3 py-2 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-rose-100 text-xs font-semibold cursor-pointer"
              >
                Leave
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="bg-rose-950/80 border border-rose-500/60 text-rose-200 px-4 py-2.5 rounded-xl text-sm">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left 7 cols: Primary Modes, Add-Ons & 9 Maps */}
          <div className="lg:col-span-7 space-y-5">
            {/* Primary Mode Selector */}
            <section className="bg-[#22170f]/85 border border-amber-700/35 rounded-2xl p-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-3">
                1. Primary Game Mode
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(Object.keys(PRIMARY_MODES) as PrimaryModeId[]).map((modeId) => {
                  const m = PRIMARY_MODES[modeId];
                  const active = config.mode === modeId;
                  return (
                    <button
                      key={modeId}
                      disabled={!isHost}
                      onClick={() => updateConfig({ mode: modeId })}
                      title={m.description}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        active
                          ? 'bg-amber-600/30 border-amber-400 text-amber-100 shadow-inner'
                          : 'bg-[#160f0a]/80 border-amber-900/50 text-amber-200/75 hover:border-amber-600/60'
                      }`}
                    >
                      <div className="text-xs font-bold leading-tight">{m.shortName}</div>
                      <div className="text-[10px] text-amber-200/60 mt-1">{m.defaultVpTarget} VP default</div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-amber-100/70 mt-2.5">{PRIMARY_MODES[config.mode].description}</p>
            </section>

            {/* Stackable Add-Ons (Compatibility Matrix) */}
            <section className="bg-[#22170f]/85 border border-amber-700/35 rounded-2xl p-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-3">
                2. Stackable Extensions & Variants
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(ADDON_METADATA) as AddonId[]).map((addonId) => {
                  const meta = ADDON_METADATA[addonId];
                  const compat = getAddonCompatibility(config.mode, config.addons, addonId);
                  const checked = config.addons.includes(addonId);
                  return (
                    <label
                      key={addonId}
                      title={compat.compatible ? meta.description : compat.reason}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition ${
                        !compat.compatible
                          ? 'opacity-45 bg-[#120c08] border-stone-800 cursor-not-allowed'
                          : checked
                            ? 'bg-emerald-950/50 border-emerald-500/60 cursor-pointer'
                            : 'bg-[#160f0a]/80 border-amber-900/50 hover:border-amber-600/50 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!isHost || !compat.compatible}
                        checked={checked}
                        onChange={() => toggleAddon(addonId)}
                        className="mt-0.5 accent-amber-500"
                      />
                      <div>
                        <div className="font-bold text-amber-100">{meta.name}</div>
                        <div className="text-[11px] text-amber-200/65 leading-snug">
                          {compat.compatible ? meta.description : compat.reason}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* 9 Built-In Maps */}
            <section className="bg-[#22170f]/85 border border-amber-700/35 rounded-2xl p-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300 mb-3">
                3. Select Map (9 Built-In Worlds)
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(Object.keys(MAP_SUMMARIES) as MapId[]).map((mapId) => {
                  const ms = MAP_SUMMARIES[mapId];
                  const selected = config.mapId === mapId;
                  return (
                    <button
                      key={mapId}
                      disabled={!isHost}
                      onClick={() => updateConfig({ mapId, vpTarget: ms.defaultVpTarget })}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'bg-amber-600/25 border-amber-400 shadow'
                          : 'bg-[#160f0a]/80 border-amber-900/50 hover:border-amber-600/60'
                      }`}
                    >
                      <MapThumbnail mapId={mapId} />
                      <div className="text-xs font-bold text-amber-100 mt-1.5 truncate">{ms.name}</div>
                      <div className="text-[10px] text-amber-200/65 truncate">{ms.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right 5 cols: Seat Roster & Match Settings */}
          <div className="lg:col-span-5 space-y-5">
            <section className="bg-[#22170f]/85 border border-amber-700/35 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
                  Seat Roster ({config.seats.length} / 6)
                </h2>
                {isHost && config.seats.length < 6 && (
                  <button
                    onClick={addSeat}
                    className="px-2.5 py-1 rounded-lg bg-amber-700 hover:bg-amber-600 text-xs font-semibold cursor-pointer"
                  >
                    + Add Seat
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {config.seats.map((seat, i) => {
                  const pal = PLAYER_COLOR_PALETTE[seat.color];
                  return (
                    <div
                      key={seat.seatIndex}
                      className="flex items-center gap-2 bg-[#160f0a]/90 border border-amber-900/50 rounded-xl p-2.5"
                    >
                      <button
                        disabled={!isHost}
                        onClick={() => {
                          const nextColor =
                            PLAYER_COLORS[(PLAYER_COLORS.indexOf(seat.color) + 1) % PLAYER_COLORS.length];
                          updateSeat(i, { color: nextColor });
                        }}
                        className="w-6 h-6 rounded-full border-2 border-amber-100/80 shrink-0 cursor-pointer"
                        style={{ backgroundColor: pal.hex }}
                        title="Click to cycle color"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-amber-100 truncate">{seat.name}</div>
                        <div className="text-[10px] text-amber-200/60">
                          {seat.kind === 'human' ? (seat.connected ? 'Human • Online' : 'Human • Disconnected') : `AI Bot • ${seat.botDifficulty}`}
                        </div>
                      </div>
                      {seat.kind === 'bot' && isHost && (
                        <select
                          value={seat.botDifficulty}
                          onChange={(e) => updateSeat(i, { botDifficulty: e.target.value as SeatConfig['botDifficulty'] })}
                          className="bg-[#23180f] border border-amber-800/60 rounded px-1.5 py-1 text-[11px] text-amber-100"
                        >
                          <option value="casual">Casual</option>
                          <option value="standard">Standard</option>
                          <option value="ruthless">Ruthless</option>
                        </select>
                      )}
                      {isHost && i > 0 && config.seats.length > 2 && (
                        <button
                          onClick={() => removeSeat(i)}
                          className="text-rose-400 hover:text-rose-300 text-xs px-1.5 cursor-pointer"
                          title="Remove Seat"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="bg-[#22170f]/85 border border-amber-700/35 rounded-2xl p-4 space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">Match Rules</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-amber-200/75 block">VP Target</span>
                  <input
                    type="number"
                    min={6}
                    max={20}
                    disabled={!isHost}
                    value={config.vpTarget}
                    onChange={(e) => updateConfig({ vpTarget: Math.max(6, Math.min(20, Number(e.target.value) || 10)) })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#140e09] border border-amber-800/60 text-amber-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-amber-200/75 block">Board Layout</span>
                  <select
                    disabled={!isHost}
                    value={config.layout}
                    onChange={(e) => updateConfig({ layout: e.target.value as GameConfig['layout'] })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#140e09] border border-amber-800/60 text-amber-100"
                  >
                    <option value="balanced_random">Balanced Random</option>
                    <option value="official_spiral">Official Spiral</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-amber-200/75 block">Turn Timer</span>
                  <select
                    disabled={!isHost}
                    value={config.turnTimerSeconds}
                    onChange={(e) => updateConfig({ turnTimerSeconds: Number(e.target.value) as GameConfig['turnTimerSeconds'] })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#140e09] border border-amber-800/60 text-amber-100"
                  >
                    <option value={0}>Off</option>
                    <option value={60}>60 seconds</option>
                    <option value={90}>90 seconds</option>
                    <option value={120}>120 seconds</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-amber-200/75 block">Bot Speed</span>
                  <select
                    disabled={!isHost}
                    value={config.botSpeed}
                    onChange={(e) => updateConfig({ botSpeed: e.target.value as GameConfig['botSpeed'] })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#140e09] border border-amber-800/60 text-amber-100"
                  >
                    <option value="normal">Normal</option>
                    <option value="fast">Fast</option>
                    <option value="instant">Instant</option>
                  </select>
                </label>
              </div>
            </section>
          </div>
        </div>

        {/* Footer Attribution */}
        <footer className="text-center text-[18px] text-[#f7eed6]/60 pt-2 pb-4 pixel-shadow">
          Whimsical Pixel-Art Tabletop Edition • Font: m6x11plus by Daniel Linssen
        </footer>
      </div>
    </div>
  );
};

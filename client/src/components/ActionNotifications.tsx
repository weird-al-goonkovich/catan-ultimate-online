import React, { useEffect, useRef, useState } from 'react';
import {
  PLAYER_COLOR_PALETTE,
  type GameNotificationEvent,
} from '@catan/shared';

export type NotificationPacing = 'normal' | 'fast' | 'important';

interface ActionNotificationsProps {
  notifications: GameNotificationEvent[];
  pacing: NotificationPacing;
  isCK: boolean;
}

export const ActionNotifications: React.FC<ActionNotificationsProps> = ({
  notifications,
  pacing,
  isCK,
}) => {
  const seenIdsRef = useRef<Set<string>>(new Set());
  const [spotlight, setSpotlight] = useState<GameNotificationEvent | null>(null);
  const [toasts, setToasts] = useState<GameNotificationEvent[]>([]);

  useEffect(() => {
    const fresh: GameNotificationEvent[] = [];
    for (const n of notifications) {
      if (!seenIdsRef.current.has(n.id)) {
        seenIdsRef.current.add(n.id);
        fresh.push(n);
      }
    }
    if (fresh.length === 0) return;

    const spotDur = pacing === 'fast' ? 1400 : 2300;
    const toastDur = pacing === 'fast' ? 1800 : 3000;

    for (const item of fresh) {
      if (item.tier === 'spotlight') {
        setSpotlight(item);
        const id = item.id;
        setTimeout(() => {
          setSpotlight((cur) => (cur?.id === id ? null : cur));
        }, spotDur);
      } else if (pacing !== 'important') {
        setToasts((prev) => [...prev.slice(-2), item]);
        const id = item.id;
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, toastDur);
      }
    }
  }, [notifications, pacing]);

  const spotColor = spotlight?.actorColor
    ? PLAYER_COLOR_PALETTE[spotlight.actorColor].hex
    : '#f4c02a';

  return (
    <>
      {/* TIER 1: Spotlight Banner (top-center, non-blocking) */}
      {spotlight && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-40 max-w-md w-[92vw]">
          <div
            key={spotlight.id}
            className="pixel-pop-in pixel-panel bg-[#2a1f36] text-[#f7eed6] px-4 py-2.5 flex items-center gap-3"
            style={{ borderLeftWidth: '8px', borderLeftColor: spotColor }}
          >
            {spotlight.dice ? (
              <div className="flex items-center gap-1 shrink-0">
                <img
                  src={`/assets/pieces/dice_${spotlight.dice.die1}.png`}
                  alt={`Die ${spotlight.dice.die1}`}
                  className="pixel-art w-8 h-8"
                />
                <img
                  src={`/assets/pieces/${isCK ? 'dice_red_' : 'dice_'}${spotlight.dice.die2}.png`}
                  alt={`Die ${spotlight.dice.die2}`}
                  className="pixel-art w-8 h-8"
                />
              </div>
            ) : spotlight.icon ? (
              <img src={spotlight.icon} alt="" className="pixel-art w-9 h-12 shrink-0 object-contain" />
            ) : null}

            <div className="min-w-0 flex-1">
              <div className="text-[18px] leading-tight text-[#ffe060] pixel-shadow truncate">
                {spotlight.title}
              </div>
              {spotlight.detail && (
                <div className="text-[18px] leading-tight text-[#f7eed6]/90 mt-0.5 truncate">
                  {spotlight.detail}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TIER 2: Compact Action Toast Stack (top-right, max 3 visible, pointer-events-none) */}
      <div className="pointer-events-none fixed top-16 right-4 z-30 flex flex-col gap-2 w-72">
        {toasts.map((t) => {
          const accent = t.actorColor ? PLAYER_COLOR_PALETTE[t.actorColor].hex : '#60bcda';
          return (
            <div
              key={t.id}
              className="pixel-pop-in pixel-panel bg-[#22192d]/95 text-[#f7eed6] px-3 py-1.5 flex items-center gap-2"
              style={{ borderLeftWidth: '6px', borderLeftColor: accent }}
            >
              {t.icon && <img src={t.icon} alt="" className="pixel-art w-6 h-8 shrink-0 object-contain" />}
              <div className="min-w-0">
                <div className="text-[18px] leading-none text-[#f7eed6] pixel-shadow truncate">
                  {t.title}
                </div>
                {t.detail && (
                  <div className="text-[18px] leading-none text-[#b0ced8] mt-0.5 truncate">
                    {t.detail}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

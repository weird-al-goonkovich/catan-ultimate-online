import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  PLAYER_COLOR_PALETTE,
  axialToPixel,
  getPipCount,
  isLandTerrain,
  type PlayerGameView,
  type HexTile,
  type Vertex,
  type Edge,
} from '@catan/shared';
import {
  TERRAIN_ASSET_PATHS,
  TERRAIN_FALLBACK_COLORS,
  loadImage,
  preloadBoardAssets,
} from './assetLoader';

export type BoardInteractionMode =
  | { kind: 'none' }
  | { kind: 'vertex'; legalIds: Set<string>; label: string; onSelect: (vertexId: string) => void }
  | { kind: 'edge'; legalIds: Set<string>; label: string; onSelect: (edgeId: string) => void }
  | { kind: 'hex'; legalIds: Set<string>; label: string; onSelect: (hexId: string) => void };

interface BoardCanvasProps {
  view: PlayerGameView;
  interaction: BoardInteractionMode;
  onCancelInteraction?: () => void;
}

const HARBOR_LABELS: Record<string, string> = {
  generic: '3:1',
  wood: '2:1 Wood',
  brick: '2:1 Brick',
  wool: '2:1 Wool',
  grain: '2:1 Grain',
  ore: '2:1 Ore',
};

const METRO_COLORS: Record<string, string> = {
  trade: '#F2C94C',
  politics: '#4A90E2',
  science: '#2ECC71',
  oil: '#D4A017',
};

export const BoardCanvas: React.FC<BoardCanvasProps> = ({
  view,
  interaction,
  onCancelInteraction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [camera, setCamera] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [assetsTick, setAssetsTick] = useState(0);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; text: string } | null>(null);
  const seenNotifsRef = useRef<Set<string>>(new Set());
  const floatersRef = useRef<Array<{ hexId: string; text: string; color: string; bornMs: number }>>([]);
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; panX: number; panY: number; moved: boolean }>({
    dragging: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  // Preload all pixel assets & explicitly load m6x11plus font before drawing
  useEffect(() => {
    preloadBoardAssets(() => setAssetsTick((t) => t + 1));
    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.load('18px m6x11plus').then(() => setAssetsTick((t) => t + 1));
    }
  }, []);

  // Spawn rising floating callouts (+1 WOOD, +2 ORE) from structured notifications
  useEffect(() => {
    const now = performance.now();
    for (const n of view.notifications ?? []) {
      if (seenNotifsRef.current.has(n.id)) continue;
      seenNotifsRef.current.add(n.id);
      if (n.floatingCallouts) {
        n.floatingCallouts.forEach((fc, idx) => {
          floatersRef.current.push({
            hexId: fc.hexId,
            text: fc.text,
            color: fc.color,
            bornMs: now + idx * 90,
          });
        });
      }
    }
  }, [view.notifications]);

  // Esc cancels active placement mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && interaction.kind !== 'none') {
        onCancelInteraction?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [interaction.kind, onCancelInteraction]);

  // Compute world bounding box of all hexes
  const computeWorldBounds = useCallback(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const h of Object.values(view.board.hexes)) {
      const p = axialToPixel(h.q, h.r, 1);
      minX = Math.min(minX, p.x - 1.15);
      maxX = Math.max(maxX, p.x + 1.15);
      minY = Math.min(minY, p.y - 1.15);
      maxY = Math.max(maxY, p.y + 1.15);
    }
    return {
      minX,
      maxX,
      minY,
      maxY,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w: Math.max(1, maxX - minX),
      h: Math.max(1, maxY - minY),
    };
  }, [view.board.hexes]);

  const getTransform = useCallback(
    (width: number, height: number) => {
      const bounds = computeWorldBounds();
      const baseScale = Math.min((width * 0.9) / bounds.w, (height * 0.88) / bounds.h);
      const scale = baseScale * camera.zoom;
      const offsetX = width / 2 - bounds.cx * scale + camera.panX;
      const offsetY = height / 2 - bounds.cy * scale + camera.panY;
      return { scale, offsetX, offsetY };
    },
    [camera, computeWorldBounds]
  );

  // Render loop (smooth gentle ocean shimmer + pulsing snap points)
  useEffect(() => {
    let rafId = 0;

    const render = (timeMs: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(240, Math.floor(rect.height));
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // 1. Warm Sunlit Wood Tabletop Background + Deep Teal Ocean Vignette
      const woodImg = loadImage('/assets/table/wood_table.png');
      if (woodImg) {
        ctx.drawImage(woodImg, 0, 0, width, height);
        ctx.fillStyle = 'rgba(18, 56, 74, 0.72)';
        ctx.fillRect(0, 0, width, height);
      } else {
        const grad = ctx.createRadialGradient(width / 2, height / 2, 40, width / 2, height / 2, Math.max(width, height) * 0.75);
        grad.addColorStop(0, '#1e6e88');
        grad.addColorStop(0.65, '#13495e');
        grad.addColorStop(1, '#1d140c');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Subtle animated ocean wave glints
      const phase = timeMs * 0.0012;
      ctx.strokeStyle = 'rgba(170, 232, 245, 0.1)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) {
        const wy = ((i * 73 + phase * 18) % (height + 40)) - 20;
        const wx = ((i * 151) % Math.max(80, width - 80)) + 20 + Math.sin(phase + i) * 14;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 24, wy - 4, wx + 48, wy);
        ctx.stroke();
      }

      const { scale, offsetX, offsetY } = getTransform(width, height);
      const toScreen = (wx: number, wy: number) => ({
        x: wx * scale + offsetX,
        y: wy * scale + offsetY,
      });

      const playerColorMap = new Map(view.players.map((p) => [p.id, PLAYER_COLOR_PALETTE[p.color]]));

      // 2. Draw Hexes (sea first, then land/special)
      const hexList = Object.values(view.board.hexes).sort((a, b) =>
        (a.terrain === 'sea' ? 0 : 1) - (b.terrain === 'sea' ? 0 : 1)
      );

      for (const hex of hexList) {
        const centerWorld = axialToPixel(hex.q, hex.r, 1);
        const c = toScreen(centerWorld.x, centerWorld.y);
        const r = scale * 1.005;

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const ang = (Math.PI / 180) * (60 * i - 30);
          const hx = c.x + Math.cos(ang) * r;
          const hy = c.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();

        if (hex.terrain === 'sea') {
          ctx.fillStyle = 'rgba(20, 82, 106, 0.55)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(130, 210, 228, 0.14)';
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          // Coastal shoreline foam glow
          ctx.save();
          ctx.shadowColor = 'rgba(220, 245, 248, 0.35)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = TERRAIN_FALLBACK_COLORS[hex.terrain] ?? '#666';
          ctx.fill();
          ctx.restore();

          // Clip painted AI texture cleanly into pointy-top hexagon with high-quality smooth scaling
          const assetPath = TERRAIN_ASSET_PATHS[hex.terrain];
          const tex = assetPath ? loadImage(assetPath) : null;
          if (tex) {
            ctx.save();
            ctx.clip();
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(tex, c.x - r, c.y - r, r * 2, r * 2);
            ctx.restore();
          }

          // Warm inner hex bevel
          ctx.strokeStyle = 'rgba(248, 232, 198, 0.48)';
          ctx.lineWidth = Math.max(1.4, scale * 0.034);
          ctx.stroke();
        }

        // Number Chit (aged parchment disc with crisp spacing between digit and pips)
        const tokenNum = hex.numberToken ?? hex.fishingNumber;
        if (tokenNum != null && !hex.flooded) {
          const chitR = Math.max(14, scale * 0.34);
          const isFishing = hex.numberToken == null && hex.fishingNumber != null;
          const isHot = tokenNum === 6 || tokenNum === 8;

          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 5;
          ctx.shadowOffsetY = 2;
          ctx.beginPath();
          ctx.arc(c.x, c.y, chitR, 0, Math.PI * 2);
          ctx.fillStyle = isFishing ? '#dff4fb' : '#f4e6c8';
          ctx.fill();
          ctx.restore();

          ctx.strokeStyle = isFishing ? '#2880a6' : '#8b6a3e';
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.fillStyle = isHot ? '#d63644' : isFishing ? '#184e70' : '#16101b';
          const numFontPx = Math.max(16, Math.round(chitR * 0.98));
          ctx.font = `${numFontPx}px m6x11plus`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(tokenNum), c.x, c.y - chitR * 0.18);

          // Pip dots cleanly separated below digit
          const pips = getPipCount(tokenNum);
          const dotSpacing = Math.max(3.5, chitR * 0.24);
          const startX = c.x - ((pips - 1) * dotSpacing) / 2;
          for (let d = 0; d < pips; d++) {
            ctx.beginPath();
            ctx.arc(startX + d * dotSpacing, c.y + chitR * 0.56, Math.max(1.5, chitR * 0.085), 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Pirate Lair captured badge
        if (hex.terrain === 'pirate_lair' && hex.pirateLairCapturedBy) {
          const pal = playerColorMap.get(hex.pirateLairCapturedBy);
          ctx.fillStyle = pal?.hex ?? '#fff';
          ctx.beginPath();
          ctx.arc(c.x, c.y - scale * 0.38, scale * 0.14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Interactive Hex highlight (Robber / Pirate placement)
        if (interaction.kind === 'hex' && interaction.legalIds.has(hex.id)) {
          const pulse = 0.55 + 0.35 * Math.sin(timeMs * 0.006);
          ctx.beginPath();
          ctx.arc(c.x, c.y, scale * 0.45, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 200, 60, ${pulse * 0.35})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(255, 224, 110, ${pulse})`;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
      }

      // 3. Draw Harbors (wooden piers + ratio badges)
      const drawnHarborEdges = new Set<string>();
      for (const e of Object.values(view.board.edges)) {
        const v1 = view.board.vertices[e.v1];
        const v2 = view.board.vertices[e.v2];
        if (!v1?.harbor || !v2?.harbor || v1.harbor !== v2.harbor || !e.isCoastal) continue;
        if (drawnHarborEdges.has(e.id)) continue;
        drawnHarborEdges.add(e.id);

        const seaHexId = e.hexIds.find((id) => view.board.hexes[id]?.terrain === 'sea');
        if (!seaHexId) continue;
        const seaHex = view.board.hexes[seaHexId];
        const seaCenter = toScreen(axialToPixel(seaHex.q, seaHex.r, 1).x, axialToPixel(seaHex.q, seaHex.r, 1).y);
        const p1 = toScreen(v1.x, v1.y);
        const p2 = toScreen(v2.x, v2.y);
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const badgeX = midX + (seaCenter.x - midX) * 0.48;
        const badgeY = midY + (seaCenter.y - midY) * 0.48;

        // Wooden piers
        ctx.strokeStyle = '#9c6a38';
        ctx.lineWidth = Math.max(2.5, scale * 0.07);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(badgeX, badgeY);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Clean Harbor Pill Badge (zero overlap between ratio and resource tag)
        const isGeneric = v1.harbor === 'generic';
        const shortTag: Record<string, string> = {
          wood: 'WOOD',
          brick: 'BRK',
          wool: 'WOOL',
          grain: 'GRN',
          ore: 'ORE',
        };
        const pillW = isGeneric ? Math.max(32, scale * 0.56) : Math.max(42, scale * 0.74);
        const pillH = isGeneric ? Math.max(22, scale * 0.38) : Math.max(32, scale * 0.58);
        const rx = badgeX - pillW / 2;
        const ry = badgeY - pillH / 2;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 4;
        ctx.beginPath();
        ctx.roundRect(rx, ry, pillW, pillH, 7);
        ctx.fillStyle = '#f8ecd4';
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = '#6f4a24';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = '#16101b';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (isGeneric) {
          ctx.font = `${Math.max(14, Math.round(pillH * 0.62))}px m6x11plus`;
          ctx.fillText('3:1', badgeX, badgeY + 1);
        } else {
          ctx.font = `${Math.max(14, Math.round(pillH * 0.44))}px m6x11plus`;
          ctx.fillText('2:1', badgeX, badgeY - pillH * 0.21);
          ctx.fillStyle = '#6b3e16';
          ctx.font = `${Math.max(13, Math.round(pillH * 0.38))}px m6x11plus`;
          ctx.fillText(shortTag[v1.harbor] ?? v1.harbor.slice(0, 3).toUpperCase(), badgeX, badgeY + pillH * 0.25);
        }
      }

      // 4. Draw Great Wall Segments (Historical Great Wall)
      for (const e of Object.values(view.board.edges)) {
        if (e.wallSectionIndex == null) continue;
        const p1 = toScreen(view.board.vertices[e.v1].x, view.board.vertices[e.v1].y);
        const p2 = toScreen(view.board.vertices[e.v2].x, view.board.vertices[e.v2].y);
        const lvl = view.expansions.wallSections[e.wallSectionIndex] ?? 0;
        ctx.save();
        ctx.strokeStyle = lvl >= 2 ? '#d6c8b0' : '#8a6e54';
        ctx.lineWidth = Math.max(5, scale * 0.16);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.strokeStyle = '#3d2f22';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Draw Roads & Ships (3D-shaded)
      for (const e of Object.values(view.board.edges)) {
        if (!e.route) continue;
        const p1 = toScreen(view.board.vertices[e.v1].x, view.board.vertices[e.v1].y);
        const p2 = toScreen(view.board.vertices[e.v2].x, view.board.vertices[e.v2].y);
        const pal = playerColorMap.get(e.route.ownerId);
        if (!pal) continue;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.5)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;

        if (e.route.kind === 'road') {
          ctx.strokeStyle = pal.stroke;
          ctx.lineWidth = Math.max(6, scale * 0.16);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();

          ctx.strokeStyle = pal.hex;
          ctx.lineWidth = Math.max(4, scale * 0.11);
          ctx.stroke();
        } else {
          // Sailing ship hull + white sail
          const mx = (p1.x + p2.x) / 2;
          const my = (p1.y + p2.y) / 2;
          const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
          ctx.translate(mx, my);
          ctx.rotate(ang);
          const L = scale * 0.34;
          const W = scale * 0.13;
          ctx.fillStyle = pal.hex;
          ctx.strokeStyle = pal.stroke;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(-L, 0);
          ctx.quadraticCurveTo(0, -W * 1.4, L, 0);
          ctx.quadraticCurveTo(0, W * 1.4, -L, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Sail
          ctx.fillStyle = '#fff9ee';
          ctx.beginPath();
          ctx.ellipse(0, -W * 0.15, L * 0.32, W * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 6. Draw Movable Explorer Ships (Explorers & Pirates) with 2 Cargo Pips
      for (const ship of Object.values(view.expansions.explorerShips)) {
        const e = view.board.edges[ship.edgeId];
        if (!e) continue;
        const p1 = toScreen(view.board.vertices[e.v1].x, view.board.vertices[e.v1].y);
        const p2 = toScreen(view.board.vertices[e.v2].x, view.board.vertices[e.v2].y);
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const pal = playerColorMap.get(ship.ownerId);
        if (!pal) continue;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 5;
        const r = Math.max(10, scale * 0.23);
        ctx.fillStyle = pal.hex;
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 2 cargo slot pips
        for (let slot = 0; slot < 2; slot++) {
          const cx = mx + (slot === 0 ? -r * 0.4 : r * 0.4);
          const cy = my + r * 0.25;
          const cargo = ship.cargo[slot];
          ctx.fillStyle =
            cargo?.kind === 'settler'
              ? '#fde047'
              : cargo?.kind === 'crew'
                ? '#f87171'
                : cargo?.kind === 'spice'
                  ? '#fb923c'
                  : cargo?.kind === 'fish'
                    ? '#38bdf8'
                    : 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(3, r * 0.28), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 7. Interactive Edge Snap Points
      if (interaction.kind === 'edge') {
        const pulse = 0.6 + 0.4 * Math.sin(timeMs * 0.007);
        for (const eId of interaction.legalIds) {
          const e = view.board.edges[eId];
          if (!e) continue;
          const p1 = toScreen(view.board.vertices[e.v1].x, view.board.vertices[e.v1].y);
          const p2 = toScreen(view.board.vertices[e.v2].x, view.board.vertices[e.v2].y);
          ctx.save();
          ctx.strokeStyle = `rgba(255, 224, 92, ${pulse})`;
          ctx.lineWidth = Math.max(6, scale * 0.16);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 8. Draw Buildings, City Walls, Metropolises, Knights & Power Plants
      for (const v of Object.values(view.board.vertices)) {
        const p = toScreen(v.x, v.y);

        if (v.building) {
          const pal = playerColorMap.get(v.building.ownerId);
          if (pal) {
            ctx.save();
            ctx.shadowColor = 'rgba(0,0,0,0.55)';
            ctx.shadowBlur = 5;
            ctx.shadowOffsetY = 2;

            const sz = Math.max(9, scale * 0.22);

            // City Wall stone rampart ring
            if (v.building.hasCityWall) {
              ctx.beginPath();
              ctx.arc(p.x, p.y, sz * 1.48, 0, Math.PI * 2);
              ctx.fillStyle = '#c8bfb0';
              ctx.fill();
              ctx.strokeStyle = '#52493f';
              ctx.lineWidth = 2;
              ctx.stroke();
            }

            if (v.building.kind === 'settlement') {
              // Sculpted house pentagon
              ctx.beginPath();
              ctx.moveTo(p.x, p.y - sz);
              ctx.lineTo(p.x + sz * 0.9, p.y - sz * 0.2);
              ctx.lineTo(p.x + sz * 0.78, p.y + sz * 0.85);
              ctx.lineTo(p.x - sz * 0.78, p.y + sz * 0.85);
              ctx.lineTo(p.x - sz * 0.9, p.y - sz * 0.2);
              ctx.closePath();
              ctx.fillStyle = pal.hex;
              ctx.fill();
              ctx.strokeStyle = pal.stroke;
              ctx.lineWidth = 2;
              ctx.stroke();
              // Roof highlight
              ctx.fillStyle = pal.light;
              ctx.beginPath();
              ctx.moveTo(p.x, p.y - sz * 0.88);
              ctx.lineTo(p.x - sz * 0.72, p.y - sz * 0.18);
              ctx.lineTo(p.x, p.y - sz * 0.18);
              ctx.closePath();
              ctx.fill();
            } else {
              // City or Harbor Settlement (larger citadel silhouette)
              ctx.beginPath();
              ctx.moveTo(p.x - sz * 1.15, p.y + sz * 0.95);
              ctx.lineTo(p.x - sz * 1.15, p.y - sz * 0.45);
              ctx.lineTo(p.x - sz * 0.45, p.y - sz * 1.25);
              ctx.lineTo(p.x + sz * 0.25, p.y - sz * 0.45);
              ctx.lineTo(p.x + sz * 0.25, p.y - sz * 0.1);
              ctx.lineTo(p.x + sz * 1.15, p.y - sz * 0.1);
              ctx.lineTo(p.x + sz * 1.15, p.y + sz * 0.95);
              ctx.closePath();
              ctx.fillStyle = pal.hex;
              ctx.fill();
              ctx.strokeStyle = v.building.kind === 'harbor_settlement' ? '#38bdf8' : pal.stroke;
              ctx.lineWidth = 2.2;
              ctx.stroke();
            }

            // Metropolis Golden Crown Arch
            if (v.building.metropolis) {
              ctx.strokeStyle = METRO_COLORS[v.building.metropolis] ?? '#ffd700';
              ctx.lineWidth = 3.5;
              ctx.beginPath();
              ctx.arc(p.x, p.y - sz * 0.2, sz * 1.32, Math.PI * 1.05, Math.PI * 1.95);
              ctx.stroke();
            }

            // New Energies Power Plant badge
            if (v.powerPlant) {
              ctx.beginPath();
              ctx.arc(p.x + sz * 0.9, p.y - sz * 0.85, sz * 0.52, 0, Math.PI * 2);
              ctx.fillStyle = v.powerPlant.kind === 'renewable' ? '#22c55e' : '#3f3f46';
              ctx.fill();
              ctx.strokeStyle = '#fff';
              ctx.lineWidth = 1.4;
              ctx.stroke();
            }

            ctx.restore();
          }
        }

        // Deployable Knight (Cities & Knights)
        if (v.knight) {
          const pal = playerColorMap.get(v.knight.ownerId);
          if (pal) {
            const kr = Math.max(9, scale * 0.21);
            ctx.save();
            if (v.knight.active) {
              ctx.shadowColor = '#facc15';
              ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.arc(p.x, p.y, kr, 0, Math.PI * 2);
            ctx.fillStyle = v.knight.active ? pal.hex : pal.dark;
            ctx.fill();
            ctx.strokeStyle = v.knight.active ? '#fde047' : '#9ca3af';
            ctx.lineWidth = v.knight.active ? 2.8 : 1.5;
            ctx.stroke();

            ctx.fillStyle = '#fff';
            ctx.font = `${Math.max(14, Math.round(kr * 1.25))}px m6x11plus`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(v.knight.level), p.x, p.y + 0.5);
            ctx.restore();
          }
        }

        // Interactive Vertex Snap Point
        if (interaction.kind === 'vertex' && interaction.legalIds.has(v.id)) {
          const pulse = 0.65 + 0.35 * Math.sin(timeMs * 0.007);
          const sr = Math.max(8, scale * 0.19) * (0.92 + 0.15 * pulse);
          ctx.beginPath();
          ctx.arc(p.x, p.y, sr, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 220, 75, ${pulse * 0.78})`;
          ctx.fill();
          ctx.strokeStyle = '#fff8dc';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // 9. Draw Robber, Pirate & Merchant pawns
      const drawPawn = (hexId: string | null, offsetXFrac: number, color: string, ring: string, label: string) => {
        if (!hexId || !view.board.hexes[hexId]) return;
        const h = view.board.hexes[hexId];
        const hc = toScreen(axialToPixel(h.q, h.r, 1).x, axialToPixel(h.q, h.r, 1).y);
        const px = hc.x + scale * offsetXFrac;
        const py = hc.y + scale * 0.12;
        const pr = Math.max(10, scale * 0.22);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = ring;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = `${Math.max(16, Math.round(pr * 1.2))}px m6x11plus`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px, py + 0.5);
        ctx.restore();
      };

      drawPawn(view.board.robberHexId, 0.38, '#1e1b24', '#f87171', 'R');
      if (view.config.mode === 'seafarers' || view.config.mode === 'seafarers_ck') {
        drawPawn(view.board.pirateHexId, 0.0, '#111827', '#fbbf24', 'P');
      }
      drawPawn(view.board.merchantHexId, -0.38, '#7e22ce', '#e9d5ff', 'M');

      // 10. Draw Floating Pixel Resource Callouts (+1 WOOD, +2 ORE)
      const nowPerf = performance.now();
      floatersRef.current = floatersRef.current.filter((f) => nowPerf - f.bornMs < 1900);
      for (const fl of floatersRef.current) {
        const age = nowPerf - fl.bornMs;
        if (age < 0) continue;
        const h = view.board.hexes[fl.hexId];
        if (!h) continue;
        const hc = toScreen(axialToPixel(h.q, h.r, 1).x, axialToPixel(h.q, h.r, 1).y);
        const progress = age / 1900;
        const fy = hc.y - 18 - progress * 44;
        const alpha = progress > 0.7 ? 1 - (progress - 0.7) / 0.3 : 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = '18px m6x11plus';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#16101b';
        ctx.fillText(fl.text, hc.x + 2, fy + 2);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, hc.x, fy);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [view, interaction, getTransform, assetsTick]);

  // Mouse handlers (pan, zoom, click, hover tooltip)
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    setCamera((c) => ({ ...c, zoom: Math.max(0.55, Math.min(2.6, c.zoom * factor)) }));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      panX: camera.panX,
      panY: camera.panY,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (dragRef.current.dragging) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
      setCamera((c) => ({ ...c, panX: dragRef.current.panX + dx, panY: dragRef.current.panY + dy }));
      setTooltip(null);
      return;
    }

    // Hover tooltip on hexes & harbors
    const { scale, offsetX, offsetY } = getTransform(rect.width, rect.height);
    const wx = (mx - offsetX) / scale;
    const wy = (my - offsetY) / scale;

    let hoveredV: Vertex | null = null;
    for (const v of Object.values(view.board.vertices)) {
      if (v.harbor && Math.hypot(v.x - wx, v.y - wy) < 0.25) {
        hoveredV = v;
        break;
      }
    }
    if (hoveredV?.harbor) {
      setTooltip({ x: mx + 12, y: my - 12, text: `Harbor: ${HARBOR_LABELS[hoveredV.harbor]}` });
      return;
    }

    let hoveredHex: HexTile | null = null;
    for (const h of Object.values(view.board.hexes)) {
      const p = axialToPixel(h.q, h.r, 1);
      if (Math.hypot(p.x - wx, p.y - wy) < 0.85) {
        hoveredHex = h;
        break;
      }
    }
    if (hoveredHex && hoveredHex.terrain !== 'sea') {
      const numStr = hoveredHex.numberToken ? ` • #${hoveredHex.numberToken} (${getPipCount(hoveredHex.numberToken)} pips)` : '';
      setTooltip({
        x: mx + 12,
        y: my - 12,
        text: `${hoveredHex.terrain.replace('_', ' ').toUpperCase()}${numStr}`,
      });
    } else {
      setTooltip(null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.dragging = false;
    if (wasMoved || interaction.kind === 'none') return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const { scale, offsetX, offsetY } = getTransform(rect.width, rect.height);
    const wx = (mx - offsetX) / scale;
    const wy = (my - offsetY) / scale;

    if (interaction.kind === 'vertex') {
      let bestId: string | null = null;
      let bestDist = 0.42;
      for (const vId of interaction.legalIds) {
        const v = view.board.vertices[vId];
        if (!v) continue;
        const d = Math.hypot(v.x - wx, v.y - wy);
        if (d < bestDist) {
          bestDist = d;
          bestId = vId;
        }
      }
      if (bestId) interaction.onSelect(bestId);
    } else if (interaction.kind === 'edge') {
      let bestId: string | null = null;
      let bestDist = 0.42;
      for (const eId of interaction.legalIds) {
        const edge: Edge | undefined = view.board.edges[eId];
        if (!edge) continue;
        const v1 = view.board.vertices[edge.v1];
        const v2 = view.board.vertices[edge.v2];
        const emx = (v1.x + v2.x) / 2;
        const emy = (v1.y + v2.y) / 2;
        const d = Math.hypot(emx - wx, emy - wy);
        if (d < bestDist) {
          bestDist = d;
          bestId = eId;
        }
      }
      if (bestId) interaction.onSelect(bestId);
    } else if (interaction.kind === 'hex') {
      let bestId: string | null = null;
      let bestDist = 0.92;
      for (const hId of interaction.legalIds) {
        const h = view.board.hexes[hId];
        if (!h) continue;
        const hp = axialToPixel(h.q, h.r, 1);
        const d = Math.hypot(hp.x - wx, hp.y - wy);
        if (d < bestDist) {
          bestDist = d;
          bestId = hId;
        }
      }
      if (bestId) interaction.onSelect(bestId);
    }
  };

  void isLandTerrain;

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden select-none rounded-xl border border-amber-800/40 shadow-2xl">
      <canvas
        ref={canvasRef}
        className="w-full h-full block cursor-grab active:cursor-grabbing"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.dragging = false;
          setTooltip(null);
        }}
      />

      {/* Phase Prompt Pill — anchored cleanly top-center, separate from zoom/cancel */}
      {interaction.kind !== 'none' && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 pixel-panel bg-[#2a1f36]/95 text-[#ffe060] px-5 py-1.5 text-[22px] leading-snug whitespace-nowrap flex items-center gap-2.5 pixel-shadow">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ffe060] animate-ping shrink-0" />
          <span>{interaction.label}</span>
        </div>
      )}

      {/* Camera & Cancel Controls — anchored separately in bottom-right corner so they never collide */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5">
        {interaction.kind !== 'none' && onCancelInteraction && (
          <button
            onClick={onCancelInteraction}
            className="pixel-btn px-3 py-1 bg-[#922e24] hover:bg-[#b53a2d] text-[#f7eed6] text-[16px] whitespace-nowrap cursor-pointer"
          >
            Esc / Cancel
          </button>
        )}
        <button
          onClick={() => setCamera((c) => ({ ...c, zoom: Math.min(2.4, c.zoom * 1.18) }))}
          className="pixel-btn px-3 py-1 bg-[#2a1f36]/95 hover:bg-[#3b2c4d] text-[#f7eed6] text-[16px] cursor-pointer"
          title="Zoom In"
        >
          +
        </button>
        <button
          onClick={() => setCamera((c) => ({ ...c, zoom: Math.max(0.6, c.zoom * 0.85) }))}
          className="pixel-btn px-3 py-1 bg-[#2a1f36]/95 hover:bg-[#3b2c4d] text-[#f7eed6] text-[16px] cursor-pointer"
          title="Zoom Out"
        >
          −
        </button>
        <button
          onClick={() => setCamera({ zoom: 1, panX: 0, panY: 0 })}
          className="pixel-btn px-3 py-1 bg-[#2a1f36]/95 hover:bg-[#3b2c4d] text-[#f7eed6] text-[16px] whitespace-nowrap cursor-pointer"
        >
          Reset View
        </button>
      </div>

      {/* Hover Tooltip */}
      {tooltip && (
        <div
          className="pointer-events-none absolute z-20 px-2.5 py-1 rounded-md bg-[#1a120b]/95 border border-amber-600/50 text-amber-100 text-xs font-medium shadow-lg whitespace-nowrap"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          {tooltip.text}
        </div>
      )}
    </div>
  );
};

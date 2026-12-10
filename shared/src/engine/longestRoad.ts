import type { GameState } from '../types/game.js';

/**
 * Exact DFS simple-trail solver for Longest Road / Longest Trade Route.
 * - Cannot reuse an edge.
 * - Cannot pass through a vertex occupied by an opponent's building or opponent's Knight.
 * - Road <-> Ship transition at a vertex is ONLY allowed if the player owns a building on that vertex.
 */
export function computePlayerLongestRoad(state: GameState, playerId: string): number {
  const { edges, vertices } = state.board;
  const ownedEdges = Object.values(edges).filter((e) => e.route?.ownerId === playerId);
  if (ownedEdges.length === 0) return 0;

  // Build adjacency map from vertex -> owned edges incident to it
  const vertexEdges = new Map<string, typeof ownedEdges>();
  for (const e of ownedEdges) {
    if (!vertexEdges.has(e.v1)) vertexEdges.set(e.v1, []);
    if (!vertexEdges.has(e.v2)) vertexEdges.set(e.v2, []);
    vertexEdges.get(e.v1)!.push(e);
    vertexEdges.get(e.v2)!.push(e);
  }

  let best = 0;
  const visited = new Set<string>();

  const isVertexBlocked = (vId: string): boolean => {
    const v = vertices[vId];
    if (!v) return false;
    if (v.building && v.building.ownerId !== playerId) return true;
    if (v.knight && v.knight.ownerId !== playerId) return true;
    return false;
  };

  const canTransition = (vId: string, prevKind: 'road' | 'ship', nextKind: 'road' | 'ship'): boolean => {
    if (prevKind === nextKind) return true;
    const v = vertices[vId];
    return Boolean(v?.building && v.building.ownerId === playerId);
  };

  const dfs = (currentVertex: string, prevKind: 'road' | 'ship', length: number): void => {
    if (length > best) best = length;
    // Cannot pass through opponent settlement/city/knight
    if (isVertexBlocked(currentVertex)) return;

    const candidates = vertexEdges.get(currentVertex);
    if (!candidates) return;

    for (const nextEdge of candidates) {
      if (visited.has(nextEdge.id)) continue;
      const nextKind = nextEdge.route!.kind;
      if (!canTransition(currentVertex, prevKind, nextKind)) continue;

      visited.add(nextEdge.id);
      const nextVertex = nextEdge.v1 === currentVertex ? nextEdge.v2 : nextEdge.v1;
      dfs(nextVertex, nextKind, length + 1);
      visited.delete(nextEdge.id);
    }
  };

  // Start DFS from every owned edge in both directions
  for (const startEdge of ownedEdges) {
    const kind = startEdge.route!.kind;
    visited.add(startEdge.id);
    dfs(startEdge.v2, kind, 1);
    dfs(startEdge.v1, kind, 1);
    visited.delete(startEdge.id);
  }

  return best;
}

/**
 * Recompute Longest Road award following official Catan FAQ rules (including split-road ties).
 */
export function updateLongestRoadAward(state: GameState): void {
  const lengths = new Map<string, number>();
  let maxLen = 0;

  for (const p of state.players) {
    const len = computePlayerLongestRoad(state, p.id);
    lengths.set(p.id, len);
    if (len > maxLen) maxLen = len;
  }

  if (maxLen < 5) {
    state.longestRoadOwnerId = null;
    state.longestRoadLength = 0;
    return;
  }

  const leaders = state.players.filter((p) => (lengths.get(p.id) ?? 0) === maxLen);

  // If current owner is still among the leaders, they retain the award
  if (state.longestRoadOwnerId && leaders.some((p) => p.id === state.longestRoadOwnerId)) {
    state.longestRoadLength = maxLen;
    return;
  }

  // If there is a unique leader (>= 5), they take the award
  if (leaders.length === 1) {
    state.longestRoadOwnerId = leaders[0].id;
    state.longestRoadLength = maxLen;
    return;
  }

  // Tie between 2+ players where previous holder is not tied for max (e.g., split road): nobody holds it
  state.longestRoadOwnerId = null;
  state.longestRoadLength = maxLen;
}

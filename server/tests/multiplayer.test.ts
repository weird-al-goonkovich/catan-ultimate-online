import { describe, it, expect, afterEach } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import type { ClientToServerEvents, ServerToClientEvents, PlayerGameView } from '@catan/shared';
import { createCatanServer } from '../src/index.js';

type TestClient = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('Phase 6: Authoritative Socket.IO Multiplayer Server', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  it('handles room create, join, anti-cheat sanitization, setup actions, chat, and disconnect/reconnect', async () => {
    const { httpServer, io, roomManager } = createCatanServer();
    await new Promise<void>((resolve) => httpServer.listen(0, resolve));
    const port = (httpServer.address() as AddressInfo).port;
    const url = `http://localhost:${port}`;

    const c1: TestClient = ioc(url, { transports: ['websocket'] });
    const c2: TestClient = ioc(url, { transports: ['websocket'] });

    cleanups.push(async () => {
      c1.disconnect();
      c2.disconnect();
      roomManager.dispose();
      await new Promise<void>((resolve) => io.close(() => resolve()));
    });

    await Promise.all([
      new Promise<void>((r) => c1.on('connect', r)),
      new Promise<void>((r) => c2.on('connect', r)),
    ]);

    // 1. Host creates room
    const created = await new Promise<any>((resolve) => {
      c1.emit('room:create', { playerName: 'Alice', config: { botSpeed: 'instant' } }, resolve);
    });
    expect(created.ok).toBe(true);
    expect(created.roomCode).toHaveLength(6);
    expect(created.reconnectToken).toBeTruthy();

    // 2. Second human joins via room code
    const joined = await new Promise<any>((resolve) => {
      c2.emit('room:join', { roomCode: created.roomCode, playerName: 'Bob' }, resolve);
    });
    expect(joined.ok).toBe(true);
    expect(joined.playerId).toBeTruthy();

    // 3. Start game & receive per-player sanitized PlayerGameViews
    const p1ViewPromise = new Promise<PlayerGameView>((resolve) => c1.once('game:state', resolve));
    const p2ViewPromise = new Promise<PlayerGameView>((resolve) => c2.once('game:state', resolve));

    const started = await new Promise<any>((resolve) => c1.emit('room:start_game', resolve));
    expect(started.ok).toBe(true);

    const [v1, v2] = await Promise.all([p1ViewPromise, p2ViewPromise]);
    expect(v1.viewerId).toBe(created.playerId);
    expect(v2.viewerId).toBe(joined.playerId);
    // Anti-cheat check: Alice sees her own resources, NOT Bob's
    expect(v1.players.find((p) => p.id === created.playerId)?.resources).toBeDefined();
    expect(v1.players.find((p) => p.id === joined.playerId)?.resources).toBeUndefined();

    // Anti-cheat check: Bob cannot spoof Alice's action
    const spoofed = await new Promise<any>((resolve) => {
      c2.emit(
        'game:action',
        { type: 'PLACE_INITIAL_SETTLEMENT', playerId: created.playerId, vertexId: Object.keys(v1.board.vertices)[0] },
        resolve
      );
    });
    expect(spoofed.ok).toBe(false);

    // 4. Chat message broadcast
    const chatReceived = new Promise<any>((resolve) => c2.once('chat:message', resolve));
    c1.emit('chat:send', { text: 'Good luck everyone!' });
    const msg = await chatReceived;
    expect(msg.text).toBe('Good luck everyone!');
    expect(msg.senderName).toBe('Alice');

    // 5. Disconnect Bob and seamlessly reconnect with reconnectToken
    c2.disconnect();
    await new Promise((r) => setTimeout(r, 80));

    const c2Reconnected: TestClient = ioc(url, { transports: ['websocket'] });
    cleanups.push(async () => {
      c2Reconnected.disconnect();
    });
    await new Promise<void>((r) => c2Reconnected.on('connect', r));

    const rejoined = await new Promise<any>((resolve) => {
      c2Reconnected.emit(
        'room:join',
        { roomCode: created.roomCode, playerName: 'Bob', reconnectToken: joined.reconnectToken },
        resolve
      );
    });
    expect(rejoined.ok).toBe(true);
    expect(rejoined.playerId).toBe(joined.playerId);
    expect(rejoined.gameView).toBeTruthy();
  });
});

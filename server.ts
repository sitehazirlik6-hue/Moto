import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type { BikeClass, LeaderboardEntry, RemoteRiderState } from './src/types/game.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

interface Room {
  code: string;
  isPublic: boolean;
  riders: Map<string, RemoteRiderState>;
  clients: Map<string, WebSocket>;
  createdAt: number;
}

const rooms = new Map<string, Room>();
const leaderboards = new Map<string, LeaderboardEntry[]>();

function getOrCreateRoom(code: string, isPublic = false): Room {
  const normalized = code.toUpperCase();
  let room = rooms.get(normalized);
  if (!room) {
    room = {
      code: normalized,
      isPublic,
      riders: new Map(),
      clients: new Map(),
      createdAt: Date.now(),
    };
    rooms.set(normalized, room);
  }
  return room;
}

// Seed the permanent public lobby
getOrCreateRoom('PUBLIC', true);

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function broadcastToRoom(room: Room, payload: unknown, excludeId?: string) {
  const msg = JSON.stringify(payload);
  for (const [cid, ws] of room.clients.entries()) {
    if (cid === excludeId) continue;
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(msg);
    }
  }
}

function getAllLeaderboardsObj(): Record<string, LeaderboardEntry[]> {
  const out: Record<string, LeaderboardEntry[]> = {};
  for (const [trackId, entries] of leaderboards.entries()) {
    out[trackId] = entries;
  }
  return out;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/leaderboards', (_req, res) => {
    res.json({ leaderboards: getAllLeaderboardsObj() });
  });

  app.get('/api/rooms/public', (_req, res) => {
    const pub = rooms.get('PUBLIC');
    res.json({
      publicRiders: pub ? pub.riders.size : 0,
      activeRooms: rooms.size,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let clientId = 'r_' + Math.random().toString(36).slice(2, 10);
    let currentRoom: Room | null = null;

    const leaveCurrentRoom = () => {
      if (!currentRoom) return;
      currentRoom.clients.delete(clientId);
      currentRoom.riders.delete(clientId);
      broadcastToRoom(currentRoom, { type: 'rider:left', id: clientId });
      if (!currentRoom.isPublic && currentRoom.clients.size === 0) {
        rooms.delete(currentRoom.code);
      }
      currentRoom = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'room:create' || type === 'room:join') {
        leaveCurrentRoom();
        const isCreate = type === 'room:create';
        const requestedCode = isCreate
          ? generateRoomCode()
          : String(msg.roomCode || 'PUBLIC').trim().toUpperCase();

        if (!isCreate && requestedCode !== 'PUBLIC' && !rooms.has(requestedCode)) {
          // Allow creating-on-join if custom 6-char friend code isn't active yet or return error?
          // Better: return clear error if private code doesn't exist, unless PUBLIC
          ws.send(JSON.stringify({ type: 'room:error', error: 'ROOM_NOT_FOUND' }));
          return;
        }

        const room = getOrCreateRoom(requestedCode, requestedCode === 'PUBLIC');
        currentRoom = room;
        room.clients.set(clientId, ws);

        const rider: RemoteRiderState = {
          id: clientId,
          name: String(msg.name || 'Rider').slice(0, 16),
          bikeId: (msg.bikeId as BikeClass) || 'mx450',
          bodyColor: String(msg.bodyColor || '#F59E0B'),
          rimColor: String(msg.rimColor || '#1E293B'),
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          yaw: Number(msg.yaw) || 0,
          roll: 0,
          pitch: 0,
          steer: 0,
          speedKmh: 0,
          rpm: 1600,
          gear: 1,
          wheelSpin: 0,
          crashed: false,
          updatedAt: Date.now(),
        };
        room.riders.set(clientId, rider);

        // Send initial room sync to joining client
        ws.send(
          JSON.stringify({
            type: 'room:joined',
            selfId: clientId,
            roomCode: room.code,
            isPublic: room.isPublic,
            riders: Array.from(room.riders.values()),
            leaderboards: getAllLeaderboardsObj(),
          }),
        );

        // Notify peers
        broadcastToRoom(room, { type: 'rider:joined', rider }, clientId);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      if (type === 'rider:update' && currentRoom) {
        const existing = currentRoom.riders.get(clientId);
        if (!existing) return;
        existing.x = Number(msg.x) || 0;
        existing.y = Number(msg.y) || 0;
        existing.z = Number(msg.z) || 0;
        existing.yaw = Number(msg.yaw) || 0;
        existing.roll = Number(msg.roll) || 0;
        existing.pitch = Number(msg.pitch) || 0;
        existing.steer = Number(msg.steer) || 0;
        existing.speedKmh = Number(msg.speedKmh) || 0;
        existing.rpm = Number(msg.rpm) || 0;
        existing.gear = Number(msg.gear) || 1;
        existing.wheelSpin = Number(msg.wheelSpin) || 0;
        existing.crashed = Boolean(msg.crashed);
        if (msg.bikeId) existing.bikeId = msg.bikeId as BikeClass;
        if (msg.bodyColor) existing.bodyColor = String(msg.bodyColor);
        if (msg.rimColor) existing.rimColor = String(msg.rimColor);
        if (msg.name) existing.name = String(msg.name).slice(0, 16);
        existing.updatedAt = Date.now();

        broadcastToRoom(currentRoom, { type: 'rider:state', rider: existing }, clientId);
        return;
      }

      if (type === 'room:chat' && currentRoom) {
        const text = String(msg.text || '').trim().slice(0, 140);
        if (!text) return;
        const sender = currentRoom.riders.get(clientId)?.name || 'Rider';
        const chatMsg = {
          id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          sender,
          text,
          timestamp: Date.now(),
        };
        broadcastToRoom(currentRoom, { type: 'room:chat', message: chatMsg });
        return;
      }

      if (type === 'timetrial:submit') {
        const trackId = String(msg.trackId || '');
        const lapMs = Number(msg.lapMs);
        const riderName = String(msg.riderName || 'Rider').slice(0, 16);
        const bikeId = (msg.bikeId as BikeClass) || 'mx450';
        if (!trackId || !Number.isFinite(lapMs) || lapMs < 4000 || lapMs > 1800000) return;

        const list = leaderboards.get(trackId) || [];
        list.push({
          id: 'lb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          trackId,
          riderName,
          bikeId,
          lapMs: Math.round(lapMs),
          createdAt: Date.now(),
        });
        list.sort((a, b) => a.lapMs - b.lapMs);
        leaderboards.set(trackId, list.slice(0, 15));

        const payload = JSON.stringify({
          type: 'timetrial:leaderboards',
          leaderboards: getAllLeaderboardsObj(),
        });
        for (const room of rooms.values()) {
          for (const client of room.clients.values()) {
            if (client.readyState === WebSocket.OPEN) {
              client.send(payload);
            }
          }
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`APEX MOTO PRO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

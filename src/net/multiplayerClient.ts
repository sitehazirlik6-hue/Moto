import type {
  BikeClass,
  ChatMessage,
  LeaderboardEntry,
  OnlineState,
  RemoteRiderState,
} from '../types/game';

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners: Set<(state: OnlineState) => void> = new Set();
  private state: OnlineState = {
    connected: false,
    mode: 'offline',
    roomCode: '',
    selfId: null,
    riders: [],
    leaderboards: {},
    messages: [],
    error: null,
  };

  private pendingAction: (() => void) | null = null;

  constructor() {
    this.fetchLeaderboards();
  }

  public subscribe(fn: (state: OnlineState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    const snapshot: OnlineState = {
      ...this.state,
      riders: [...this.state.riders],
      messages: [...this.state.messages],
    };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  public async fetchLeaderboards() {
    try {
      const res = await fetch('/api/leaderboards');
      if (res.ok) {
        const data = await res.json();
        if (data.leaderboards) {
          this.state.leaderboards = data.leaderboards;
          this.emit();
        }
      }
    } catch {
      // Offline fallback ok
    }
  }

  private ensureSocket(onOpen: () => void) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      onOpen();
      return;
    }

    this.pendingAction = onOpen;
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.state.connected = true;
      this.state.error = null;
      this.emit();
      if (this.pendingAction) {
        const act = this.pendingAction;
        this.pendingAction = null;
        act();
      }
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      if (msg.type === 'room:joined') {
        this.state.selfId = String(msg.selfId);
        this.state.roomCode = String(msg.roomCode);
        this.state.mode = msg.isPublic ? 'public' : 'private';
        this.state.riders = (msg.riders as RemoteRiderState[]) || [];
        if (msg.leaderboards) {
          this.state.leaderboards = msg.leaderboards as Record<string, LeaderboardEntry[]>;
        }
        this.state.error = null;
        this.emit();
      } else if (msg.type === 'room:error') {
        this.state.error = String(msg.error || 'ROOM_ERROR');
        this.emit();
      } else if (msg.type === 'rider:joined') {
        const rider = msg.rider as RemoteRiderState;
        if (!this.state.riders.some((r) => r.id === rider.id)) {
          this.state.riders.push(rider);
          this.emit();
        }
      } else if (msg.type === 'rider:left') {
        const id = String(msg.id);
        this.state.riders = this.state.riders.filter((r) => r.id !== id);
        this.emit();
      } else if (msg.type === 'rider:state') {
        const rider = msg.rider as RemoteRiderState;
        const idx = this.state.riders.findIndex((r) => r.id === rider.id);
        if (idx >= 0) {
          this.state.riders[idx] = rider;
        } else {
          this.state.riders.push(rider);
        }
        // Avoid spamming React state at 20Hz for position ticks; WorldEngine reads getRiders() directly
      } else if (msg.type === 'room:chat') {
        const chatMsg = msg.message as ChatMessage;
        this.state.messages = [...this.state.messages.slice(-24), chatMsg];
        this.emit();
      } else if (msg.type === 'timetrial:leaderboards') {
        this.state.leaderboards = (msg.leaderboards as Record<string, LeaderboardEntry[]>) || {};
        this.emit();
      }
    };

    ws.onclose = () => {
      this.state.connected = false;
      this.emit();
    };
  }

  public getSnapshot(): OnlineState {
    return this.state;
  }

  public joinPublicLobby(
    name: string,
    bikeId: BikeClass,
    bodyColor: string,
    rimColor: string,
  ) {
    this.ensureSocket(() => {
      this.ws?.send(
        JSON.stringify({
          type: 'room:join',
          roomCode: 'PUBLIC',
          name,
          bikeId,
          bodyColor,
          rimColor,
        }),
      );
    });
  }

  public createPrivateRoom(
    name: string,
    bikeId: BikeClass,
    bodyColor: string,
    rimColor: string,
  ) {
    this.ensureSocket(() => {
      this.ws?.send(
        JSON.stringify({
          type: 'room:create',
          name,
          bikeId,
          bodyColor,
          rimColor,
        }),
      );
    });
  }

  public joinPrivateRoom(
    roomCode: string,
    name: string,
    bikeId: BikeClass,
    bodyColor: string,
    rimColor: string,
  ) {
    this.ensureSocket(() => {
      this.ws?.send(
        JSON.stringify({
          type: 'room:join',
          roomCode: roomCode.trim().toUpperCase(),
          name,
          bikeId,
          bodyColor,
          rimColor,
        }),
      );
    });
  }

  public leaveRoom() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'room:leave' }));
    }
    this.state.mode = 'offline';
    this.state.roomCode = '';
    this.state.riders = [];
    this.state.messages = [];
    this.emit();
  }

  public sendRiderUpdate(payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    roll: number;
    pitch: number;
    steer: number;
    speedKmh: number;
    rpm: number;
    gear: number;
    wheelSpin: number;
    crashed: boolean;
    bikeId: BikeClass;
    bodyColor: string;
    rimColor: string;
    name: string;
  }) {
    if (this.state.mode === 'offline') return;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'rider:update', ...payload }));
  }

  public sendChat(text: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'room:chat', text }));
  }

  public submitLapTime(trackId: string, lapMs: number, riderName: string, bikeId: BikeClass) {
    this.ensureSocket(() => {
      this.ws?.send(
        JSON.stringify({
          type: 'timetrial:submit',
          trackId,
          lapMs,
          riderName,
          bikeId,
        }),
      );
    });
  }
}

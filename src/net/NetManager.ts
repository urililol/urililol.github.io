import { joinRoom, MessageAction, Room } from '@trystero-p2p/mqtt';
import { HatId, MustacheId, ShipId, SimEvent } from '../game/types';
import {
  ClientActionMsg,
  HostReplyMsg,
  NetEventBatch,
  NetMode,
  NetWorldState,
  PeerProfile,
  RemotePlayerPose,
} from './NetTypes';

const APP_ID = 'sunkenship-coop-v02';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export interface NetCallbacks {
  onRosterChange: (roster: PeerProfile[]) => void;
  onWorldState: (state: NetWorldState) => void;
  onRemotePose: (peerId: string, pose: RemotePlayerPose) => void;
  onClientAction: (peerId: string, action: ClientActionMsg) => void;
  onHostReply: (reply: HostReplyMsg) => void;
  onRemoteEvents: (events: SimEvent[]) => void;
  onPeerStream: (peerId: string, stream: MediaStream) => void;
  onPeerLeave: (peerId: string) => void;
  onHostDisconnected: () => void;
  onStartMatch: (shipId: ShipId) => void;
  onShipSelect: (shipId: ShipId) => void;
  onError: (message: string) => void;
}

export class NetManager {
  public mode: NetMode = 'solo';
  public roomCode = '';
  public selfId = 'local';
  public hostId = '';
  public localProfile: PeerProfile = {
    id: 'local',
    name: 'Marinero',
    color: '#f7b731',
    hat: 'cap',
    mustache: 'none',
    isHost: false,
    micActive: false,
  };

  private room: Room | null = null;
  private cb: NetCallbacks;
  private peers = new Map<string, PeerProfile>();
  private localStream: MediaStream | null = null;

  // Typed actions bound on active room
  private helloAction: MessageAction<PeerProfile> | null = null;
  private worldAction: MessageAction<NetWorldState> | null = null;
  private poseAction: MessageAction<RemotePlayerPose> | null = null;
  private clientActAction: MessageAction<ClientActionMsg> | null = null;
  private hostReplyAction: MessageAction<HostReplyMsg> | null = null;
  private eventsAction: MessageAction<NetEventBatch> | null = null;
  private startAction: MessageAction<{ go: boolean; shipId: ShipId }> | null = null;
  private shipSelectAction: MessageAction<{ shipId: ShipId }> | null = null;
  private unsubs: (() => void)[] = [];

  constructor(cb: NetCallbacks) {
    this.cb = cb;
  }

  getRoster(): PeerProfile[] {
    return [this.localProfile, ...Array.from(this.peers.values())];
  }

  getPlayerCount(): number {
    return 1 + this.peers.size;
  }

  getShareUrl(): string {
    const url = new URL(window.location.href);
    if (this.roomCode) {
      url.searchParams.set('sala', this.roomCode);
    }
    return url.toString();
  }

  private setUrlCode(code: string | null): void {
    try {
      const url = new URL(window.location.href);
      if (code) url.searchParams.set('sala', code);
      else url.searchParams.delete('sala');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history restrictions in sandboxed iframes
    }
  }

  async createRoom(name: string, color: string, hat: HatId = 'cap', mustache: MustacheId = 'none'): Promise<string> {
    await this.leave();
    const code = generateRoomCode();
    this.mode = 'host';
    this.roomCode = code;
    this.localProfile = {
      id: 'local',
      name: name.trim() || 'Capitán',
      color,
      hat,
      mustache,
      isHost: true,
      micActive: Boolean(this.localStream),
    };
    this.setUrlCode(code);
    await this.connectRoom(code);
    return code;
  }

  async joinRoomByCode(
    rawCode: string,
    name: string,
    color: string,
    hat: HatId = 'cap',
    mustache: MustacheId = 'none',
  ): Promise<string> {
    const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length < 3) {
      throw new Error('Código de sala inválido.');
    }
    await this.leave();
    this.mode = 'client';
    this.roomCode = code;
    this.hostId = '';
    this.localProfile = {
      id: 'local',
      name: name.trim() || 'Marinero',
      color,
      hat,
      mustache,
      isHost: false,
      micActive: Boolean(this.localStream),
    };
    this.setUrlCode(code);
    await this.connectRoom(code);
    return code;
  }

  private async connectRoom(code: string): Promise<void> {
    const room = joinRoom({ appId: APP_ID }, code);
    this.room = room;

    // Set up typed channels immediately
    const hello = room.makeAction<PeerProfile>('hello');
    const world = room.makeAction<NetWorldState>('world');
    const pose = room.makeAction<RemotePlayerPose>('pose');
    const cAct = room.makeAction<ClientActionMsg>('cact');
    const hRep = room.makeAction<HostReplyMsg>('hrep');
    const evts = room.makeAction<NetEventBatch>('evts');
    const start = room.makeAction<{ go: boolean; shipId: ShipId }>('start');
    const shipSel = room.makeAction<{ shipId: ShipId }>('shipsel');

    this.helloAction = hello;
    this.worldAction = world;
    this.poseAction = pose;
    this.clientActAction = cAct;
    this.hostReplyAction = hRep;
    this.eventsAction = evts;
    this.startAction = start;
    this.shipSelectAction = shipSel;

    this.unsubs.push(
      hello.onMessage((profile, ctx) => {
        const stored: PeerProfile = {
          id: ctx.peerId,
          name: profile.name || 'Marinero',
          color: profile.color || '#1ec8c8',
          hat: profile.hat || 'cap',
          mustache: profile.mustache || 'none',
          isHost: Boolean(profile.isHost),
          micActive: Boolean(profile.micActive),
        };
        if (stored.isHost && this.mode === 'client') {
          this.hostId = ctx.peerId;
        }
        this.peers.set(ctx.peerId, stored);
        this.cb.onRosterChange(this.getRoster());
      }),
      world.onMessage((state, ctx) => {
        if (this.mode !== 'client') return;
        if (!this.hostId) this.hostId = ctx.peerId;
        this.cb.onWorldState(state);
      }),
      pose.onMessage((data, ctx) => {
        this.cb.onRemotePose(ctx.peerId, data);
      }),
      cAct.onMessage((action, ctx) => {
        if (this.mode !== 'host') return;
        this.cb.onClientAction(ctx.peerId, action);
      }),
      hRep.onMessage((reply) => {
        if (this.mode !== 'client') return;
        this.cb.onHostReply(reply);
      }),
      evts.onMessage((batch) => {
        if (this.mode !== 'client') return;
        if (Array.isArray(batch?.events) && batch.events.length > 0) {
          this.cb.onRemoteEvents(batch.events);
        }
      }),
      start.onMessage((msg) => {
        if (this.mode === 'client') {
          this.cb.onStartMatch(msg.shipId || 'mercante');
        }
      }),
      shipSel.onMessage((msg) => {
        if (this.mode === 'client' && msg?.shipId) {
          this.cb.onShipSelect(msg.shipId);
        }
      }),
      room.onPeerJoin(({ peerId }) => {
        // Limit crew softly to 4 players total (host + 3)
        if (this.peers.size >= 3 && !this.peers.has(peerId)) {
          return;
        }
        hello.send(this.localProfile as unknown as PeerProfile, { target: peerId }).catch(() => {});
        if (this.localStream) {
          room.addStream(this.localStream, { target: peerId }).catch(() => {});
        }
        this.cb.onRosterChange(this.getRoster());
      }),
      room.onPeerLeave(({ peerId }) => {
        const wasHost = peerId === this.hostId;
        this.peers.delete(peerId);
        this.cb.onPeerLeave(peerId);
        this.cb.onRosterChange(this.getRoster());
        if (this.mode === 'client' && wasHost) {
          this.cb.onHostDisconnected();
        }
      }),
      room.onPeerStream((stream, { peerId }) => {
        this.cb.onPeerStream(peerId, stream);
      }),
      room.onError((err) => {
        if (err.code === 'relay-failed') {
          this.cb.onError('No se pudo conectar al relay P2P. Reintenta en unos segundos.');
        }
      }),
    );

    // Resolve selfId async without blocking UI render
    room
      .getSelf()
      .then((info) => {
        if (this.room !== room) return;
        this.selfId = info.peerId;
        this.localProfile = { ...this.localProfile, id: info.peerId };
        if (this.mode === 'host') this.hostId = info.peerId;
        this.cb.onRosterChange(this.getRoster());
      })
      .catch(() => {});

    this.cb.onRosterChange(this.getRoster());
  }

  updateLocalMicState(active: boolean): void {
    this.localProfile = { ...this.localProfile, micActive: active };
    this.cb.onRosterChange(this.getRoster());
    if (this.room && this.helloAction) {
      this.helloAction.send(this.localProfile).catch(() => {});
    }
  }

  async setLocalAudioStream(stream: MediaStream | null): Promise<void> {
    if (this.room && this.localStream && this.localStream !== stream) {
      this.room.removeStream(this.localStream);
    }
    this.localStream = stream;
    if (this.room && stream) {
      await this.room.addStream(stream).catch(() => {});
    }
    this.updateLocalMicState(Boolean(stream));
  }

  broadcastStartMatch(shipId: ShipId): void {
    if (this.mode !== 'host' || !this.startAction) return;
    this.startAction.send({ go: true, shipId }).catch(() => {});
  }

  broadcastShipSelect(shipId: ShipId): void {
    if (this.mode !== 'host' || !this.shipSelectAction) return;
    this.shipSelectAction.send({ shipId }).catch(() => {});
  }

  broadcastWorldState(state: NetWorldState): void {
    if (this.mode !== 'host' || !this.worldAction || this.peers.size === 0) return;
    this.worldAction.send(state).catch(() => {});
  }

  broadcastEvents(events: SimEvent[]): void {
    if (this.mode !== 'host' || !this.eventsAction || this.peers.size === 0 || events.length === 0) {
      return;
    }
    const batch: NetEventBatch = { events };
    this.eventsAction.send(batch).catch(() => {});
  }

  sendPose(pose: RemotePlayerPose): void {
    if (this.mode === 'solo' || !this.poseAction || this.peers.size === 0) return;
    this.poseAction.send(pose).catch(() => {});
  }

  sendActionToHost(action: ClientActionMsg): void {
    if (this.mode !== 'client' || !this.clientActAction) return;
    const target = this.hostId || null;
    this.clientActAction.send(action, target ? { target } : undefined).catch(() => {});
  }

  sendReplyToPeer(peerId: string, reply: HostReplyMsg): void {
    if (this.mode !== 'host' || !this.hostReplyAction) return;
    this.hostReplyAction.send(reply, { target: peerId }).catch(() => {});
  }

  async leave(): Promise<void> {
    for (const u of this.unsubs) {
      try {
        u();
      } catch {
        // ignore
      }
    }
    this.unsubs = [];
    this.peers.clear();
    if (this.room) {
      try {
        await this.room.leave();
      } catch {
        // ignore
      }
      this.room = null;
    }
    this.helloAction = null;
    this.worldAction = null;
    this.poseAction = null;
    this.clientActAction = null;
    this.hostReplyAction = null;
    this.eventsAction = null;
    this.startAction = null;
    this.shipSelectAction = null;
    this.mode = 'solo';
    this.roomCode = '';
    this.hostId = '';
    this.localProfile = { ...this.localProfile, isHost: false };
    this.setUrlCode(null);
    this.cb.onRosterChange(this.getRoster());
  }
}

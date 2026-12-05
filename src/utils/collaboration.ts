import { z } from 'zod';
import type { SavedCircuit } from '../types/circuit.ts';
import {
  sanitizeJsonValue,
  SavedCircuitSchema,
  validateCircuitGraphIntegrity,
} from './security.ts';

export const MAX_COLLAB_ROOM_ID_LENGTH = 64;

const CollabMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('presence'),
    roomId: z.string().min(1).max(MAX_COLLAB_ROOM_ID_LENGTH),
    peerId: z.string().min(1).max(64),
    name: z.string().min(1).max(80),
  }),
  z.object({
    type: z.literal('snapshot'),
    roomId: z.string().min(1).max(MAX_COLLAB_ROOM_ID_LENGTH),
    peerId: z.string().min(1).max(64),
    revision: z.number().int().nonnegative(),
    circuit: SavedCircuitSchema,
  }),
]);

export type CollabMessage = z.infer<typeof CollabMessageSchema>;

export function createPeerId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `peer_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `peer_${Math.random().toString(36).slice(2, 10)}`;
}

export function sanitizeRoomId(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, MAX_COLLAB_ROOM_ID_LENGTH);
}

export class NexGateCollaboration {
  readonly roomId: string;
  readonly peerId: string;
  readonly peerName: string;
  private channel: BroadcastChannel | null = null;
  private revision = 0;
  private peers = new Map<string, string>();

  constructor(roomId: string, peerName = 'NexGate Peer') {
    const cleanRoom = sanitizeRoomId(roomId);
    if (!cleanRoom) throw new Error('Collaboration room ID is required.');
    this.roomId = cleanRoom;
    this.peerId = createPeerId();
    this.peerName = peerName.trim().slice(0, 80) || 'NexGate Peer';
  }

  join(onMessage: (message: CollabMessage) => void): boolean {
    if (typeof BroadcastChannel === 'undefined') return false;
    this.channel = new BroadcastChannel(`nexgate-collab-${this.roomId}`);
    this.channel.onmessage = (event) => {
      const parsed = CollabMessageSchema.safeParse(sanitizeJsonValue(event.data));
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.roomId !== this.roomId || message.peerId === this.peerId) return;
      if (message.type === 'presence') {
        this.peers.set(message.peerId, message.name);
      }
      if (message.type === 'snapshot') {
        const integrity = validateCircuitGraphIntegrity(message.circuit);
        if (!integrity.ok) return;
        if (message.revision < this.revision) return;
        this.revision = message.revision;
      }
      onMessage(message);
    };
    this.post({ type: 'presence', roomId: this.roomId, peerId: this.peerId, name: this.peerName });
    return true;
  }

  publish(circuit: SavedCircuit): boolean {
    if (!this.channel) return false;
    const integrity = validateCircuitGraphIntegrity(circuit);
    if (!integrity.ok) return false;
    const parsed = SavedCircuitSchema.safeParse(sanitizeJsonValue(circuit));
    if (!parsed.success) return false;
    this.revision += 1;
    this.post({
      type: 'snapshot',
      roomId: this.roomId,
      peerId: this.peerId,
      revision: this.revision,
      circuit: parsed.data as SavedCircuit,
    });
    return true;
  }

  getPeers(): ReadonlyArray<{ peerId: string; name: string }> {
    return Array.from(this.peers, ([peerId, name]) => ({ peerId, name }));
  }

  close(): void {
    this.channel?.close();
    this.channel = null;
  }

  private post(message: CollabMessage): void {
    this.channel?.postMessage(message);
  }
}

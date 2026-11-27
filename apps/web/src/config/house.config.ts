import type { AgentId } from '@vision-house/shared';

export type HouseRoomId =
  | 'writing-study'
  | 'shared-library'
  | 'newsroom'
  | 'ops-desk'
  | 'workshop'
  | 'visions-lookout';

export type DoorwaySide = 'south' | 'north' | 'open';

export interface RoomStation {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly facing: number;
}

export interface HouseRoomConfig {
  readonly id: HouseRoomId;
  readonly name: string;
  readonly position: readonly [number, number, number];
  readonly size: readonly [number, number, number];
  readonly floorColor: string;
  readonly wallColor: string;
  readonly accentColor: string;
  readonly doorwaySide: DoorwaySide;
  readonly station: RoomStation;
}

export const HOUSE_ROOMS: readonly HouseRoomConfig[] = [
  {
    id: 'writing-study',
    name: 'Writing Study',
    position: [-8, 0, -6],
    size: [7.6, 3.0, 7.6],
    floorColor: '#b88b5a',
    wallColor: '#e8dfd1',
    accentColor: '#d97757',
    doorwaySide: 'south',
    station: {
      name: 'Writing Desk',
      x: -8,
      z: -6.8,
      facing: 0,
    },
  },
  {
    id: 'shared-library',
    name: 'Shared Library',
    position: [0, 0, -6],
    size: [7.6, 3.0, 7.6],
    floorColor: '#8d6442',
    wallColor: '#dde2d5',
    accentColor: '#4c8bf5',
    doorwaySide: 'south',
    station: {
      name: 'Archive Table',
      x: 0,
      z: -6.8,
      facing: 0,
    },
  },
  {
    id: 'newsroom',
    name: 'Newsroom',
    position: [8, 0, -6],
    size: [7.6, 3.0, 7.6],
    floorColor: '#9e8770',
    wallColor: '#ebe6de',
    accentColor: '#e5a93c',
    doorwaySide: 'south',
    station: {
      name: 'Signal Desk',
      x: 8,
      z: -6.8,
      facing: 0,
    },
  },
  {
    id: 'ops-desk',
    name: 'Ops Desk',
    position: [-5.5, 0, 4.2],
    size: [9.2, 3.0, 7.6],
    floorColor: '#c29663',
    wallColor: '#ece3d4',
    accentColor: '#10a37f',
    doorwaySide: 'north',
    station: {
      name: 'Command Console',
      x: -5.5,
      z: 5.0,
      facing: Math.PI,
    },
  },
  {
    id: 'workshop',
    name: 'Workshop',
    position: [5.5, 0, 4.2],
    size: [9.2, 3.0, 7.6],
    floorColor: '#9d9589',
    wallColor: '#dfd6c7',
    accentColor: '#6366f1',
    doorwaySide: 'north',
    station: {
      name: 'Compute Bench',
      x: 5.5,
      z: 5.0,
      facing: Math.PI,
    },
  },
  {
    id: 'visions-lookout',
    name: "Vision's Lookout",
    position: [0, 1.8, 11.4],
    size: [8.4, 2.4, 5.4],
    floorColor: '#a87148',
    wallColor: '#ede4d5',
    accentColor: '#f59e0b',
    doorwaySide: 'open',
    station: {
      name: 'Lookout Post',
      x: 0,
      z: 11.6,
      facing: Math.PI,
    },
  },
] as const;

export const HOUSE_ROOM_BY_ID: Readonly<Record<string, HouseRoomConfig>> =
  Object.fromEntries(HOUSE_ROOMS.map((room) => [room.id, room]));

export const AGENT_COLORS: Readonly<Record<AgentId, string>> = {
  claude: '#d97757',
  gpt: '#10a37f',
  gemini: '#4c8bf5',
  grok: '#e5a93c',
  deepseek: '#6366f1',
};

export type WaypointKind = 'station' | 'entry' | 'door' | 'corridor';

export interface WaypointNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly roomId?: HouseRoomId;
  readonly kind: WaypointKind;
}

export interface WaypointEdge {
  readonly from: string;
  readonly to: string;
  readonly bidirectional?: boolean;
  readonly weight?: number;
}

export interface WaypointGraph {
  readonly nodes: readonly WaypointNode[];
  readonly edges: readonly WaypointEdge[];
}

export const HOUSE_WAYPOINT_GRAPH: WaypointGraph = {
  nodes: [
    // Writing Study (claude)
    {
      id: 'station:writing-study',
      x: -8,
      y: 0,
      z: -6.8,
      roomId: 'writing-study',
      kind: 'station',
    },
    {
      id: 'entry:writing-study',
      x: -6.3,
      y: 0,
      z: -5.4,
      roomId: 'writing-study',
      kind: 'entry',
    },
    {
      id: 'door:writing-study',
      x: -8,
      y: 0,
      z: -2.2,
      roomId: 'writing-study',
      kind: 'door',
    },

    // Shared Library (gemini)
    {
      id: 'station:shared-library',
      x: 0,
      y: 0,
      z: -6.8,
      roomId: 'shared-library',
      kind: 'station',
    },
    {
      id: 'entry:shared-library',
      x: 1.7,
      y: 0,
      z: -5.4,
      roomId: 'shared-library',
      kind: 'entry',
    },
    {
      id: 'door:shared-library',
      x: 0,
      y: 0,
      z: -2.2,
      roomId: 'shared-library',
      kind: 'door',
    },

    // Newsroom (grok)
    {
      id: 'station:newsroom',
      x: 8,
      y: 0,
      z: -6.8,
      roomId: 'newsroom',
      kind: 'station',
    },
    {
      id: 'entry:newsroom',
      x: 6.3,
      y: 0,
      z: -5.4,
      roomId: 'newsroom',
      kind: 'entry',
    },
    {
      id: 'door:newsroom',
      x: 8,
      y: 0,
      z: -2.2,
      roomId: 'newsroom',
      kind: 'door',
    },

    // Ops Desk (gpt)
    {
      id: 'station:ops-desk',
      x: -5.5,
      y: 0,
      z: 5.0,
      roomId: 'ops-desk',
      kind: 'station',
    },
    {
      id: 'entry:ops-desk',
      x: -3.8,
      y: 0,
      z: 3.6,
      roomId: 'ops-desk',
      kind: 'entry',
    },
    {
      id: 'door:ops-desk',
      x: -5.5,
      y: 0,
      z: 0.4,
      roomId: 'ops-desk',
      kind: 'door',
    },

    // Workshop (deepseek)
    {
      id: 'station:workshop',
      x: 5.5,
      y: 0,
      z: 5.0,
      roomId: 'workshop',
      kind: 'station',
    },
    {
      id: 'entry:workshop',
      x: 3.8,
      y: 0,
      z: 3.6,
      roomId: 'workshop',
      kind: 'entry',
    },
    {
      id: 'door:workshop',
      x: 5.5,
      y: 0,
      z: 0.4,
      roomId: 'workshop',
      kind: 'door',
    },

    // Vision's Lookout
    {
      id: 'station:visions-lookout',
      x: 0,
      y: 1.8,
      z: 11.6,
      roomId: 'visions-lookout',
      kind: 'station',
    },
    {
      id: 'entry:visions-lookout',
      x: 1.6,
      y: 1.8,
      z: 10.2,
      roomId: 'visions-lookout',
      kind: 'entry',
    },
    {
      id: 'door:visions-lookout',
      x: 0,
      y: 1.8,
      z: 8.7,
      roomId: 'visions-lookout',
      kind: 'door',
    },
    {
      id: 'stair:visions-lookout',
      x: 0,
      y: 0.9,
      z: 6.2,
      kind: 'corridor',
    },

    // Central doorway corridor spine
    { id: 'corridor-west', x: -8, y: 0, z: -0.9, kind: 'corridor' },
    { id: 'corridor-ops', x: -5.5, y: 0, z: -0.9, kind: 'corridor' },
    { id: 'corridor-center', x: 0, y: 0, z: -0.9, kind: 'corridor' },
    { id: 'corridor-center-south', x: 0, y: 0, z: 2.2, kind: 'corridor' },
    { id: 'corridor-workshop', x: 5.5, y: 0, z: -0.9, kind: 'corridor' },
    { id: 'corridor-east', x: 8, y: 0, z: -0.9, kind: 'corridor' },
  ],
  edges: [
    // Writing Study
    { from: 'station:writing-study', to: 'entry:writing-study' },
    { from: 'entry:writing-study', to: 'door:writing-study' },
    { from: 'door:writing-study', to: 'corridor-west' },

    // Shared Library
    { from: 'station:shared-library', to: 'entry:shared-library' },
    { from: 'entry:shared-library', to: 'door:shared-library' },
    { from: 'door:shared-library', to: 'corridor-center' },

    // Newsroom
    { from: 'station:newsroom', to: 'entry:newsroom' },
    { from: 'entry:newsroom', to: 'door:newsroom' },
    { from: 'door:newsroom', to: 'corridor-east' },

    // Ops Desk
    { from: 'station:ops-desk', to: 'entry:ops-desk' },
    { from: 'entry:ops-desk', to: 'door:ops-desk' },
    { from: 'door:ops-desk', to: 'corridor-ops' },

    // Workshop
    { from: 'station:workshop', to: 'entry:workshop' },
    { from: 'entry:workshop', to: 'door:workshop' },
    { from: 'door:workshop', to: 'corridor-workshop' },

    // Vision's Lookout
    { from: 'station:visions-lookout', to: 'entry:visions-lookout' },
    { from: 'entry:visions-lookout', to: 'door:visions-lookout' },
    { from: 'door:visions-lookout', to: 'stair:visions-lookout' },
    { from: 'stair:visions-lookout', to: 'corridor-center-south' },
    { from: 'corridor-center-south', to: 'corridor-center' },

    // Central spine
    { from: 'corridor-west', to: 'corridor-ops' },
    { from: 'corridor-ops', to: 'corridor-center' },
    { from: 'corridor-center', to: 'corridor-workshop' },
    { from: 'corridor-workshop', to: 'corridor-east' },
  ],
};

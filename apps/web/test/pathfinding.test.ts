import { describe, expect, it } from 'vitest';
import { HOUSE_WAYPOINT_GRAPH, type WaypointGraph } from '@/config/house.config';
import {
  computeHandoffPaths,
  findShortestPath,
  getPathLength,
} from '@/lib/pathfinding';
import { WaypointTrafficController } from '@/lib/waypointTraffic';

describe('waypoint graph and Dijkstra pathfinding', () => {
  it('connects rooms through doorways and corridor nodes without cutting across walls', () => {
    const path = findShortestPath(
      HOUSE_WAYPOINT_GRAPH,
      'station:writing-study',
      'station:shared-library',
    );

    expect(path.map((n) => n.id)).toEqual([
      'station:writing-study',
      'entry:writing-study',
      'door:writing-study',
      'corridor-west',
      'corridor-ops',
      'corridor-center',
      'door:shared-library',
      'entry:shared-library',
      'station:shared-library',
    ]);
    expect(getPathLength(path)).toBeGreaterThan(0);
  });

  it('computes symmetric outbound and return handoff paths between any two agent rooms', () => {
    const { outbound, returning } = computeHandoffPaths(
      HOUSE_WAYPOINT_GRAPH,
      'ops-desk',
      'newsroom',
    );

    expect(outbound[0]?.id).toBe('station:ops-desk');
    expect(outbound[outbound.length - 1]?.id).toBe('entry:newsroom');
    expect(outbound.some((n) => n.id === 'door:ops-desk')).toBe(true);
    expect(outbound.some((n) => n.id === 'door:newsroom')).toBe(true);

    expect(returning[0]?.id).toBe('entry:newsroom');
    expect(returning[returning.length - 1]?.id).toBe('station:ops-desk');
  });

  it('chooses the shorter weighted route when two paths exist', () => {
    const graph: WaypointGraph = {
      nodes: [
        { id: 'a', x: 0, y: 0, z: 0, kind: 'station' },
        { id: 'b', x: 2, y: 0, z: 0, kind: 'corridor' },
        { id: 'c', x: 10, y: 0, z: 10, kind: 'corridor' },
        { id: 'd', x: 4, y: 0, z: 0, kind: 'station' },
      ],
      edges: [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'd' },
        { from: 'a', to: 'c' },
        { from: 'c', to: 'd' },
      ],
    };

    const path = findShortestPath(graph, 'a', 'd');
    expect(path.map((n) => n.id)).toEqual(['a', 'b', 'd']);
  });

  it('returns single node for self-route and empty array for unknown/disconnected nodes', () => {
    const selfPath = findShortestPath(
      HOUSE_WAYPOINT_GRAPH,
      'corridor-center',
      'corridor-center',
    );
    expect(selfPath.map((n) => n.id)).toEqual(['corridor-center']);

    expect(
      findShortestPath(HOUSE_WAYPOINT_GRAPH, 'missing-a', 'corridor-center'),
    ).toEqual([]);

    const disconnected: WaypointGraph = {
      nodes: [
        { id: 'x', x: 0, y: 0, z: 0, kind: 'station' },
        { id: 'y', x: 5, y: 0, z: 0, kind: 'station' },
      ],
      edges: [],
    };
    expect(findShortestPath(disconnected, 'x', 'y')).toEqual([]);
  });
});

describe('WaypointTrafficController collision courtesy', () => {
  it('makes a later avatar wait when sharing a waypoint until the holder releases it', () => {
    const traffic = new WaypointTrafficController();

    expect(traffic.tryClaim('claude', 'door:shared-library')).toBe(true);
    expect(traffic.holderOf('door:shared-library')).toBe('claude');

    // Re-claiming own waypoint stays allowed
    expect(traffic.tryClaim('claude', 'door:shared-library')).toBe(true);

    // Later avatar must wait
    expect(traffic.tryClaim('gpt', 'door:shared-library')).toBe(false);

    // Only the holder can release
    traffic.release('gpt', 'door:shared-library');
    expect(traffic.holderOf('door:shared-library')).toBe('claude');

    traffic.release('claude', 'door:shared-library');
    expect(traffic.tryClaim('gpt', 'door:shared-library')).toBe(true);
    expect(traffic.holderOf('door:shared-library')).toBe('gpt');

    traffic.releaseAll('gpt');
    expect(traffic.holderOf('door:shared-library')).toBeUndefined();
  });
});

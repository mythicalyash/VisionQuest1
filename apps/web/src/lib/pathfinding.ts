import type { WaypointGraph, WaypointNode } from '@/config/house.config';

interface NeighborEdge {
  to: string;
  weight: number;
}

function edgeDistance(a: WaypointNode, b: WaypointNode): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function buildAdjacency(
  graph: WaypointGraph,
): {
  nodeMap: Map<string, WaypointNode>;
  adj: Map<string, NeighborEdge[]>;
} {
  const nodeMap = new Map<string, WaypointNode>();
  const adj = new Map<string, NeighborEdge[]>();

  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
    adj.set(node.id, []);
  }

  for (const edge of graph.edges) {
    const fromNode = nodeMap.get(edge.from);
    const toNode = nodeMap.get(edge.to);
    if (!fromNode || !toNode) {
      continue;
    }

    const weight = edge.weight ?? edgeDistance(fromNode, toNode);
    adj.get(edge.from)?.push({ to: edge.to, weight });

    if (edge.bidirectional !== false) {
      adj.get(edge.to)?.push({ to: edge.from, weight });
    }
  }

  return { nodeMap, adj };
}

/** Find the shortest waypoint path between two node IDs using Dijkstra's algorithm. */
export function findShortestPath(
  graph: WaypointGraph,
  startId: string,
  goalId: string,
): WaypointNode[] {
  const { nodeMap, adj } = buildAdjacency(graph);
  const startNode = nodeMap.get(startId);
  const goalNode = nodeMap.get(goalId);
  if (!startNode || !goalNode) {
    return [];
  }

  if (startId === goalId) {
    return [startNode];
  }

  const distances = new Map<string, number>();
  const previous = new Map<string, string>();
  const unvisited = new Set<string>(nodeMap.keys());

  for (const id of unvisited) {
    distances.set(id, id === startId ? 0 : Number.POSITIVE_INFINITY);
  }

  while (unvisited.size > 0) {
    let currentId: string | undefined;
    let smallest = Number.POSITIVE_INFINITY;

    for (const candidate of unvisited) {
      const dist = distances.get(candidate) ?? Number.POSITIVE_INFINITY;
      if (dist < smallest) {
        smallest = dist;
        currentId = candidate;
      }
    }

    if (currentId === undefined || smallest === Number.POSITIVE_INFINITY) {
      break;
    }

    if (currentId === goalId) {
      break;
    }

    unvisited.delete(currentId);

    for (const neighbor of adj.get(currentId) ?? []) {
      if (!unvisited.has(neighbor.to)) {
        continue;
      }
      const alt = smallest + neighbor.weight;
      if (alt < (distances.get(neighbor.to) ?? Number.POSITIVE_INFINITY)) {
        distances.set(neighbor.to, alt);
        previous.set(neighbor.to, currentId);
      }
    }
  }

  if (!previous.has(goalId)) {
    return [];
  }

  const path: WaypointNode[] = [];
  let cursor: string | undefined = goalId;
  while (cursor !== undefined) {
    const node = nodeMap.get(cursor);
    if (!node) {
      return [];
    }
    path.unshift(node);
    cursor = previous.get(cursor);
  }

  return path;
}

/** Compute outbound (from station -> to room entry) and return waypoint paths. */
export function computeHandoffPaths(
  graph: WaypointGraph,
  fromRoomId: string,
  toRoomId: string,
): { outbound: WaypointNode[]; returning: WaypointNode[] } {
  const startId = `station:${fromRoomId}`;
  const targetId = `entry:${toRoomId}`;
  const outbound = findShortestPath(graph, startId, targetId);
  if (outbound.length === 0) {
    return { outbound: [], returning: [] };
  }

  const returning = findShortestPath(graph, targetId, startId);
  return { outbound, returning };
}

/** Total Euclidean 3D distance along a sequence of waypoints. */
export function getPathLength(path: readonly WaypointNode[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    if (prev && curr) {
      total += edgeDistance(prev, curr);
    }
  }
  return total;
}

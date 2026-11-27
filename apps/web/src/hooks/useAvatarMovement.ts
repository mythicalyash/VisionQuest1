'use client';

import { useFrame } from '@react-three/fiber';
import type { AgentId } from '@vision-house/shared';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { WaypointNode } from '@/config/house.config';
import type { WaypointTrafficController } from '@/lib/waypointTraffic';
import type { ActiveHandoff } from '@/store/avatarStateMachine';

type MovementPhase = 'at_home' | 'outbound' | 'pausing' | 'returning';

export interface UseAvatarMovementOptions {
  agentId: AgentId;
  homePosition: readonly [number, number, number];
  homeFacing: number;
  handoff: ActiveHandoff | undefined;
  traffic: WaypointTrafficController;
  speed?: number;
  pauseSeconds?: number;
  onComplete?: (agentId: AgentId) => void;
}

const DEFAULT_WALK_SPEED = 3.4;
const DEFAULT_PAUSE_SECONDS = 1.2;

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, alpha);
}

/**
 * Moves an avatar along waypoint paths at constant speed, rotating to face
 * its heading, yielding on shared waypoints, pausing at destination, and returning.
 */
export function useAvatarMovement(options: UseAvatarMovementOptions) {
  const {
    agentId,
    homePosition,
    homeFacing,
    handoff,
    traffic,
    speed = DEFAULT_WALK_SPEED,
    pauseSeconds = DEFAULT_PAUSE_SECONDS,
    onComplete,
  } = options;

  const rootRef = useRef<THREE.Group | null>(null);
  const [isMoving, setIsMoving] = useState(false);

  const stateRef = useRef({
    activeHandoffId: undefined as string | undefined,
    phase: 'at_home' as MovementPhase,
    pathIndex: 0,
    claimedWaypointId: undefined as string | undefined,
    pauseElapsed: 0,
    position: new THREE.Vector3(
      homePosition[0],
      homePosition[1],
      homePosition[2],
    ),
    facing: homeFacing,
    reportedMoving: false,
  });

  useEffect(() => {
    const s = stateRef.current;
    if (!handoff) {
      return;
    }

    if (
      s.activeHandoffId !== handoff.id &&
      handoff.outboundPath.length > 0
    ) {
      traffic.releaseAll(agentId);
      s.activeHandoffId = handoff.id;
      s.phase = 'outbound';
      s.pathIndex = handoff.outboundPath.length > 1 ? 1 : 0;
      s.claimedWaypointId = undefined;
      s.pauseElapsed = 0;
    }
  }, [agentId, handoff, traffic]);

  useEffect(() => {
    return () => {
      traffic.releaseAll(agentId);
    };
  }, [agentId, traffic]);

  useFrame((_state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const s = stateRef.current;
    let movingNow = false;

    const advanceAlongPath = (
      path: readonly WaypointNode[],
      onFinished: () => void,
    ): void => {
      const target = path[s.pathIndex];
      if (!target) {
        onFinished();
        return;
      }

      // Simple collision courtesy: wait if another avatar holds this waypoint.
      if (s.claimedWaypointId !== target.id) {
        if (!traffic.tryClaim(agentId, target.id)) {
          return;
        }
        if (s.claimedWaypointId) {
          traffic.release(agentId, s.claimedWaypointId);
        }
        s.claimedWaypointId = target.id;
      }

      const dx = target.x - s.position.x;
      const dy = target.y - s.position.y;
      const dz = target.z - s.position.z;
      const dist = Math.hypot(dx, dy, dz);

      if (Math.hypot(dx, dz) > 0.001) {
        const heading = Math.atan2(dx, dz);
        s.facing = lerpAngle(s.facing, heading, 10 * delta);
      }

      const step = speed * delta;
      if (dist <= step) {
        s.position.set(target.x, target.y, target.z);
        s.pathIndex += 1;
        if (s.pathIndex >= path.length) {
          onFinished();
        } else {
          movingNow = true;
        }
      } else {
        s.position.x += (dx / dist) * step;
        s.position.y += (dy / dist) * step;
        s.position.z += (dz / dist) * step;
        movingNow = true;
      }
    };

    if (s.phase === 'outbound' && handoff) {
      advanceAlongPath(handoff.outboundPath, () => {
        s.phase = 'pausing';
        s.pauseElapsed = 0;
      });
    } else if (s.phase === 'pausing' && handoff) {
      s.facing = lerpAngle(s.facing, handoff.targetFacing, 8 * delta);
      s.pauseElapsed += delta;
      if (s.pauseElapsed >= pauseSeconds) {
        s.phase = 'returning';
        s.pathIndex = handoff.returnPath.length > 1 ? 1 : 0;
      }
    } else if (s.phase === 'returning' && handoff) {
      advanceAlongPath(handoff.returnPath, () => {
        traffic.releaseAll(agentId);
        s.claimedWaypointId = undefined;
        s.phase = 'at_home';
        s.activeHandoffId = undefined;
        s.position.set(homePosition[0], homePosition[1], homePosition[2]);
        onComplete?.(agentId);
      });
    } else {
      s.position.set(homePosition[0], homePosition[1], homePosition[2]);
      s.facing = lerpAngle(s.facing, homeFacing, 8 * delta);
    }

    const root = rootRef.current;
    if (root) {
      root.position.copy(s.position);
      root.rotation.y = s.facing;
    }

    if (s.reportedMoving !== movingNow) {
      s.reportedMoving = movingNow;
      setIsMoving(movingNow);
    }
  });

  return { rootRef, isMoving };
}

'use client';

import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import type { HouseRoomConfig } from '@/config/house.config';
import { computeEnergyMeter } from '@/lib/energyMeter';
import type { AgentRuntimeState } from '@/store/avatarStateMachine';

interface RoomEnergyBarProps {
  runtime: AgentRuntimeState;
  room: HouseRoomConfig;
}

const COLUMN_MAX_HEIGHT = 1.12;
const COLUMN_BASE_Y = 0.06;

function resolveTotemOffsetX(roomId: string): number {
  return roomId === 'newsroom' || roomId === 'workshop' ? 1.4 : -1.4;
}

/** Renders an upright in-house 3D energy bar column fed by live AgentCard token usage. */
export function RoomEnergyBar({ runtime, room }: RoomEnergyBarProps) {
  const meter = computeEnergyMeter(runtime.card.tokenUsage);
  const barRef = useRef<THREE.Mesh | null>(null);
  const barMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const smoothedRatioRef = useRef(0);

  useFrame((_state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const nextRatio = THREE.MathUtils.lerp(
      smoothedRatioRef.current,
      meter.ratio,
      1 - Math.exp(-8 * delta),
    );
    smoothedRatioRef.current = nextRatio;

    const barScale = Math.max(0.04, nextRatio);
    const barMesh = barRef.current;
    if (barMesh) {
      barMesh.scale.y = barScale;
      barMesh.position.y = COLUMN_BASE_Y + (COLUMN_MAX_HEIGHT * barScale) / 2;
    }

    const mat = barMatRef.current;
    if (mat) {
      mat.color.set(meter.color);
      mat.emissive.set(meter.color);
      mat.emissiveIntensity = nextRatio > 0.01 ? 0.85 : 0.2;
    }
  });

  const posX = room.station.x + resolveTotemOffsetX(room.id);
  const floorY = room.position[1];
  const posZ = room.station.z;

  return (
    <group position={[posX, floorY, posZ]}>
      {/* Base plinth */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.3, 0.06, 0.3]} />
        <meshStandardMaterial color="#3b3028" roughness={0.8} />
      </mesh>

      {/* Dark meter frame casing */}
      <mesh position={[0, 0.64, -0.04]} castShadow>
        <boxGeometry args={[0.24, 1.2, 0.08]} />
        <meshStandardMaterial color="#241c17" roughness={0.75} />
      </mesh>

      {/* Translucent glass sleeve */}
      <mesh position={[0, 0.64, 0.04]}>
        <boxGeometry args={[0.18, 1.14, 0.16]} />
        <meshStandardMaterial
          color="#f7efe5"
          transparent
          opacity={0.14}
          roughness={0.2}
        />
      </mesh>

      {/* Dynamic token usage energy column */}
      <mesh ref={barRef} position={[0, COLUMN_BASE_Y + 0.03, 0.04]}>
        <boxGeometry args={[0.13, COLUMN_MAX_HEIGHT, 0.11]} />
        <meshStandardMaterial
          ref={barMatRef}
          color={meter.color}
          emissive={meter.color}
          emissiveIntensity={meter.ratio > 0 ? 0.85 : 0.2}
          roughness={0.35}
        />
      </mesh>

      {/* Compact inline HUD gauge above the energy totem */}
      <Html
        position={[0, 1.48, 0]}
        center
        distanceFactor={16}
        style={{ pointerEvents: 'none' }}
      >
        <div
          data-testid={`energy-bar-${runtime.card.id}`}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '3px',
            padding: '3px 7px',
            borderRadius: '6px',
            background: 'rgba(18, 14, 12, 0.88)',
            border: `1px solid ${meter.color}`,
            color: '#f7efe5',
            fontSize: '10px',
            whiteSpace: 'nowrap',
          }}
        >
          <div style={{ fontWeight: 600 }}>{meter.label}</div>
          <div
            style={{
              width: '48px',
              height: '4px',
              borderRadius: '999px',
              background: 'rgba(255, 232, 204, 0.16)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${meter.percent}%`,
                height: '100%',
                backgroundColor: meter.color,
              }}
            />
          </div>
        </div>
      </Html>
    </group>
  );
}

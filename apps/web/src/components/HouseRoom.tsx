'use client';

import { Html } from '@react-three/drei';
import type { HouseRoomConfig } from '@/config/house.config';

interface HouseRoomProps {
  room: HouseRoomConfig;
}

const WALL_THICKNESS = 0.18;
const FLOOR_THICKNESS = 0.18;
const DOORWAY_WIDTH = 3.0;

/** Renders a low-poly room with floor, perimeter walls, desk prop, and label. */
export function HouseRoom({ room }: HouseRoomProps) {
  const [cx, baseY, cz] = room.position;
  const [width, height, depth] = room.size;
  const wallCenterY = baseY + height / 2;
  const sideSegmentWidth = Math.max(0.4, (width - DOORWAY_WIDTH) / 2);
  const sideSegmentOffset = width / 2 - sideSegmentWidth / 2;

  const deskX = room.station.x + Math.sin(room.station.facing) * 1.15;
  const deskZ = room.station.z + Math.cos(room.station.facing) * 1.15;

  return (
    <group>
      {/* Room floor slab (top surface sits at y = baseY) */}
      <mesh
        position={[cx, baseY - FLOOR_THICKNESS / 2, cz]}
        receiveShadow
      >
        <boxGeometry args={[width, FLOOR_THICKNESS, depth]} />
        <meshStandardMaterial color={room.floorColor} roughness={0.85} />
      </mesh>

      {/* Low-poly walls */}
      {room.doorwaySide === 'open' ? (
        <group>
          <mesh position={[cx, baseY + 0.45, cz - depth / 2 + 0.08]} castShadow>
            <boxGeometry args={[width, 0.9, 0.16]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.8} />
          </mesh>
          <mesh position={[cx - width / 2 + 0.08, baseY + 0.45, cz]} castShadow>
            <boxGeometry args={[0.16, 0.9, depth]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.8} />
          </mesh>
          <mesh position={[cx + width / 2 - 0.08, baseY + 0.45, cz]} castShadow>
            <boxGeometry args={[0.16, 0.9, depth]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.8} />
          </mesh>
        </group>
      ) : (
        <group>
          {/* West & East walls */}
          <mesh
            position={[cx - width / 2 + WALL_THICKNESS / 2, wallCenterY, cz]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[WALL_THICKNESS, height, depth]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.85} />
          </mesh>
          <mesh
            position={[cx + width / 2 - WALL_THICKNESS / 2, wallCenterY, cz]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[WALL_THICKNESS, height, depth]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.85} />
          </mesh>

          {/* Back wall */}
          <mesh
            position={[
              cx,
              wallCenterY,
              room.doorwaySide === 'south'
                ? cz - depth / 2 + WALL_THICKNESS / 2
                : cz + depth / 2 - WALL_THICKNESS / 2,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[width, height, WALL_THICKNESS]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.85} />
          </mesh>

          {/* Front doorway wall segments */}
          <mesh
            position={[
              cx - sideSegmentOffset,
              wallCenterY,
              room.doorwaySide === 'south'
                ? cz + depth / 2 - WALL_THICKNESS / 2
                : cz - depth / 2 + WALL_THICKNESS / 2,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[sideSegmentWidth, height, WALL_THICKNESS]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.85} />
          </mesh>
          <mesh
            position={[
              cx + sideSegmentOffset,
              wallCenterY,
              room.doorwaySide === 'south'
                ? cz + depth / 2 - WALL_THICKNESS / 2
                : cz - depth / 2 + WALL_THICKNESS / 2,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[sideSegmentWidth, height, WALL_THICKNESS]} />
            <meshStandardMaterial color={room.wallColor} roughness={0.85} />
          </mesh>
        </group>
      )}

      {/* Low-poly station desk prop */}
      <group
        position={[deskX, baseY, deskZ]}
        rotation={[0, room.station.facing, 0]}
      >
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.45, 0.1, 0.75]} />
          <meshStandardMaterial color="#6e4b32" roughness={0.75} />
        </mesh>
        <mesh position={[-0.58, 0.36, 0]} castShadow>
          <boxGeometry args={[0.1, 0.72, 0.62]} />
          <meshStandardMaterial color="#4a3323" roughness={0.8} />
        </mesh>
        <mesh position={[0.58, 0.36, 0]} castShadow>
          <boxGeometry args={[0.1, 0.72, 0.62]} />
          <meshStandardMaterial color="#4a3323" roughness={0.8} />
        </mesh>
        {/* Accent desk lamp block */}
        <mesh position={[0.45, 0.88, -0.15]} castShadow>
          <boxGeometry args={[0.18, 0.22, 0.18]} />
          <meshStandardMaterial
            color={room.accentColor}
            emissive={room.accentColor}
            emissiveIntensity={0.25}
          />
        </mesh>
      </group>

      {/* Station pad marker */}
      <mesh position={[room.station.x, baseY + 0.015, room.station.z]}>
        <cylinderGeometry args={[0.52, 0.56, 0.03, 20]} />
        <meshStandardMaterial color={room.accentColor} roughness={0.6} />
      </mesh>

      {/* Room label */}
      <Html
        position={[cx, baseY + height + 0.4, cz]}
        center
        distanceFactor={24}
        style={{ pointerEvents: 'none' }}
      >
        <div
          style={{
            padding: '2px 8px',
            borderRadius: '999px',
            background: 'rgba(30, 24, 20, 0.78)',
            color: '#f7efe5',
            fontSize: '12px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            border: '1px solid rgba(255, 232, 204, 0.22)',
          }}
        >
          {room.name}
        </div>
      </Html>
    </group>
  );
}

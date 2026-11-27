'use client';

import { OrbitControls } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useMemo } from 'react';
import { HOUSE_ROOMS, HOUSE_ROOM_BY_ID } from '@/config/house.config';
import { WaypointTrafficController } from '@/lib/waypointTraffic';
import type { AgentRuntimeState } from '@/store/avatarStateMachine';
import { AgentAvatar } from './AgentAvatar';
import { HouseRoom } from './HouseRoom';
import { LibraryBooks } from './LibraryBooks';
import { RoomEnergyBar } from './RoomEnergyBar';

interface HouseSceneProps {
  agents: AgentRuntimeState[];
}

/** Main React Three Fiber scene rendering the low-poly house and registered agents. */
export function HouseScene({ agents }: HouseSceneProps) {
  const traffic = useMemo(() => new WaypointTrafficController(), []);
  const registeredAgents = agents.filter(
    (runtime) => runtime.card.status !== 'offline',
  );

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0, 17, 25], fov: 45, near: 0.1, far: 120 }}
      style={{ width: '100%', height: '100%' }}
    >
      <color attach="background" args={['#221c18']} />

      {/* Warm lighting setup without external environment textures */}
      <ambientLight intensity={0.48} color="#ffe8cc" />
      <hemisphereLight args={['#fff0d6', '#4a382b', 0.65]} />
      <directionalLight
        position={[14, 22, 12]}
        intensity={1.35}
        color="#fff1dc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-mapSize-height={1024}
      />
      <pointLight
        position={[0, 6.5, -1]}
        intensity={18}
        distance={28}
        color="#ffd7a3"
      />

      {/* Ground base connecting all rooms */}
      <mesh position={[0, -0.24, 1.5]} receiveShadow>
        <boxGeometry args={[28, 0.3, 28]} />
        <meshStandardMaterial color="#3c3129" roughness={0.95} />
      </mesh>

      {/* Low-poly walkway ramp up to Vision's Lookout (y: 0 -> 1.8 across z: 2.7 -> 8.7) */}
      <mesh
        position={[0, 0.82, 5.7]}
        rotation={[-Math.atan2(1.8, 6.0), 0, 0]}
        receiveShadow
        castShadow
      >
        <boxGeometry args={[2.2, 0.16, Math.hypot(6.0, 1.8)]} />
        <meshStandardMaterial color="#7d5639" roughness={0.85} />
      </mesh>

      {/* Low-poly rooms */}
      {HOUSE_ROOMS.map((room) => (
        <HouseRoom key={room.id} room={room} />
      ))}

      {/* Deposited Shared Library notes as glowing books */}
      <LibraryBooks />

      {/* Registered agent avatars & in-house energy bars placed at their room stations */}
      {registeredAgents.map((runtime) => {
        const room = HOUSE_ROOM_BY_ID[runtime.card.room];
        if (!room) {
          return null;
        }
        return (
          <group key={runtime.card.id}>
            <AgentAvatar
              runtime={runtime}
              station={room.station}
              floorY={room.position[1]}
              traffic={traffic}
            />
            <RoomEnergyBar runtime={runtime} room={room} />
          </group>
        );
      })}

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.05}
        target={[0, 1.2, 0.5]}
        minDistance={8}
        maxDistance={42}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI / 2 - 0.08}
      />
    </Canvas>
  );
}

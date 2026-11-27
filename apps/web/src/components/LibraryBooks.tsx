'use client';

import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { LibraryNote } from '@vision-house/shared';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { AGENT_COLORS } from '@/config/house.config';
import { useAgentStore } from '@/store/agentStore';

function computeBookPosition(index: number): [number, number, number] {
  if (index < 6) {
    // First 6 deposits sit neatly on top of the Shared Library Archive Table (y = 0.77)
    const col = index % 3;
    const row = Math.floor(index / 3);
    return [-0.42 + col * 0.28, 0.81, -5.82 + row * 0.3];
  }
  // Additional deposits stack neatly across the adjacent Shared Library bookcase shelves
  const shelfIndex = index - 6;
  const shelf = Math.floor(shelfIndex / 4) % 3;
  const slot = shelfIndex % 4;
  return [-2.75, 0.56 + shelf * 0.45, -7.2 + slot * 0.34];
}

interface GlowingBookProps {
  note: LibraryNote;
  position: [number, number, number];
  isHighlighted: boolean;
  isSelected: boolean;
  onSelect: (noteId: string) => void;
}

function GlowingBook({
  note,
  position,
  isHighlighted,
  isSelected,
  onSelect,
}: GlowingBookProps) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef<THREE.Group | null>(null);
  const glowMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const coverColor = AGENT_COLORS[note.authorAgentId] ?? '#4c8bf5';

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const group = groupRef.current;
    if (group) {
      const floatAmplitude = isHighlighted || isSelected ? 0.045 : 0.015;
      group.position.y =
        position[1] + Math.sin(t * 2.4 + position[0] * 3) * floatAmplitude;
    }

    const mat = glowMatRef.current;
    if (mat) {
      const baseIntensity = isHighlighted || isSelected ? 1.55 : 0.75;
      mat.emissiveIntensity = baseIntensity + Math.sin(t * 3.5) * 0.25;
    }
  });

  return (
    <group
      ref={groupRef}
      position={position}
      rotation={[0, (note.authorAgentId.length % 4) * 0.14 - 0.2, 0]}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(note.id);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Glowing warm book pages core */}
      <mesh castShadow>
        <boxGeometry args={[0.17, 0.042, 0.23]} />
        <meshStandardMaterial
          ref={glowMatRef}
          color="#fef3c7"
          emissive="#fbbf24"
          emissiveIntensity={0.85}
          roughness={0.35}
        />
      </mesh>
      {/* Author-colored book cover & spine */}
      <mesh position={[0, 0.025, 0]} castShadow>
        <boxGeometry args={[0.19, 0.012, 0.25]} />
        <meshStandardMaterial
          color={coverColor}
          emissive={coverColor}
          emissiveIntensity={isSelected ? 0.6 : 0.25}
          roughness={0.5}
        />
      </mesh>
      <mesh position={[-0.09, 0, 0]} castShadow>
        <boxGeometry args={[0.014, 0.056, 0.25]} />
        <meshStandardMaterial
          color={coverColor}
          emissive={coverColor}
          emissiveIntensity={0.35}
          roughness={0.5}
        />
      </mesh>

      {(hovered || isSelected) && (
        <Html
          position={[0, 0.22, 0]}
          center
          distanceFactor={14}
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              padding: '3px 8px',
              borderRadius: '6px',
              background: 'rgba(20, 16, 14, 0.92)',
              color: '#fde68a',
              border: `1px solid ${coverColor}`,
              fontSize: '11px',
              whiteSpace: 'nowrap',
            }}
          >
            {note.authorAgentId}: {(note.title ?? note.content).slice(0, 28)}
          </div>
        </Html>
      )}
    </group>
  );
}

/** Renders the Shared Library bookcase and a small glowing 3D book for each deposited note. */
export function LibraryBooks() {
  const libraryNotes = useAgentStore((s) => s.libraryNotes);
  const selectedId = useAgentStore((s) => s.selectedLibraryNoteId);
  const lastReadNote = useAgentStore((s) => s.lastReadNote);
  const selectLibraryNote = useAgentStore((s) => s.selectLibraryNote);

  return (
    <group>
      {/* Low-poly Shared Library bookcase along the west library wall */}
      <group position={[-2.75, 0, -6.7]}>
        <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.42, 1.7, 1.8]} />
          <meshStandardMaterial color="#5c3e28" roughness={0.8} />
        </mesh>
        <mesh position={[0.14, 0.5, 0]} castShadow>
          <boxGeometry args={[0.26, 0.05, 1.65]} />
          <meshStandardMaterial color="#7a5337" roughness={0.75} />
        </mesh>
        <mesh position={[0.14, 0.95, 0]} castShadow>
          <boxGeometry args={[0.26, 0.05, 1.65]} />
          <meshStandardMaterial color="#7a5337" roughness={0.75} />
        </mesh>
        <mesh position={[0.14, 1.4, 0]} castShadow>
          <boxGeometry args={[0.26, 0.05, 1.65]} />
          <meshStandardMaterial color="#7a5337" roughness={0.75} />
        </mesh>
      </group>

      {libraryNotes.map((note, index) => (
        <GlowingBook
          key={note.id}
          note={note}
          position={computeBookPosition(index)}
          isHighlighted={lastReadNote?.noteId === note.id}
          isSelected={selectedId === note.id}
          onSelect={(id) => selectLibraryNote(id)}
        />
      ))}
    </group>
  );
}

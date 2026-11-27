'use client';

import { Html, useAnimations, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { AGENT_COLORS, type RoomStation } from '@/config/house.config';
import { useAvatarMovement } from '@/hooks/useAvatarMovement';
import type { WaypointTrafficController } from '@/lib/waypointTraffic';
import { useAgentStore } from '@/store/agentStore';
import type {
  AgentRuntimeState,
  AvatarVisualState,
} from '@/store/avatarStateMachine';

interface AgentAvatarProps {
  runtime: AgentRuntimeState;
  station: RoomStation;
  floorY: number;
  traffic: WaypointTrafficController;
}

type GlbAvailability = 'checking' | 'available' | 'missing';

const SPEECH_BUBBLE_DURATION_MS = 5000;

const STATE_BADGE_COLORS: Readonly<Record<AvatarVisualState, string>> = {
  idle: '#9ca3af',
  working: '#38bdf8',
  blocked: '#f59e0b',
  needs_review: '#f59e0b',
  celebrating: '#22c55e',
  error: '#ef4444',
};

const STATE_CLIP_NAMES: Readonly<Record<AvatarVisualState, string>> = {
  idle: 'idle',
  working: 'typing',
  needs_review: 'shrug',
  celebrating: 'wave',
  blocked: 'idle',
  error: 'idle',
};

interface AvatarErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface AvatarErrorBoundaryState {
  hasError: boolean;
}

class AvatarErrorBoundary extends Component<
  AvatarErrorBoundaryProps,
  AvatarErrorBoundaryState
> {
  override state: AvatarErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AvatarErrorBoundaryState {
    return { hasError: true };
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

interface GlbAvatarModelProps {
  url: string;
  avatarState: AvatarVisualState;
  isMoving: boolean;
  onClipActive: (active: boolean) => void;
}

function GlbAvatarModel({
  url,
  avatarState,
  isMoving,
  onClipActive,
}: GlbAvatarModelProps) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => cloneSkinned(gltf.scene), [gltf.scene]);
  const modelRef = useRef<THREE.Group | null>(null);
  const { actions, names } = useAnimations(gltf.animations, modelRef);

  useEffect(() => {
    const desired = isMoving
      ? 'walk'
      : STATE_CLIP_NAMES[avatarState].toLowerCase();
    const matchedName = names.find((name) => name.toLowerCase() === desired);
    const action = matchedName ? actions[matchedName] : undefined;

    for (const [name, candidate] of Object.entries(actions)) {
      if (candidate && name !== matchedName) {
        candidate.fadeOut(0.2);
      }
    }

    if (!action) {
      onClipActive(false);
      return;
    }

    if (!isMoving && avatarState === 'celebrating') {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = false;
    }

    action.reset().fadeIn(0.2).play();
    const drivesOwnMotion =
      isMoving ||
      avatarState === 'idle' ||
      avatarState === 'working' ||
      avatarState === 'needs_review' ||
      avatarState === 'celebrating';
    onClipActive(drivesOwnMotion);

    return () => {
      action.fadeOut(0.2);
    };
  }, [actions, avatarState, isMoving, names, onClipActive]);

  return (
    <group ref={modelRef}>
      <primitive object={scene} position={[0, 0, 0]} scale={1} />
    </group>
  );
}

function AmberFlag({ phase }: { phase: number }) {
  const flagPivotRef = useRef<THREE.Group | null>(null);

  useFrame((state) => {
    if (flagPivotRef.current) {
      flagPivotRef.current.rotation.y =
        Math.sin(state.clock.elapsedTime * 5.2 + phase) * 0.24;
    }
  });

  return (
    <group position={[0.46, 0, 0.08]}>
      {/* Flag pole */}
      <mesh position={[0, 0.96, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 1.92, 8]} />
        <meshStandardMaterial color="#5c4938" roughness={0.65} />
      </mesh>
      {/* Waving amber pennant */}
      <group ref={flagPivotRef} position={[0, 1.72, 0]}>
        <mesh position={[0.24, 0, 0]} castShadow>
          <boxGeometry args={[0.48, 0.28, 0.03]} />
          <meshStandardMaterial
            color="#f59e0b"
            emissive="#f59e0b"
            emissiveIntensity={0.65}
            roughness={0.4}
          />
        </mesh>
      </group>
    </group>
  );
}

function CapsulePlaceholder({
  color,
  isError,
  isShrugging,
  phase,
}: {
  color: string;
  isError: boolean;
  isShrugging: boolean;
  phase: number;
}) {
  const leftArmRef = useRef<THREE.Group | null>(null);
  const rightArmRef = useRef<THREE.Group | null>(null);

  useFrame((state) => {
    const shrugPulse = isShrugging
      ? Math.abs(Math.sin(state.clock.elapsedTime * 4.2 + phase))
      : 0;
    const armY = 0.8 + shrugPulse * 0.16;
    const armTilt = isShrugging ? 0.35 + shrugPulse * 0.28 : 0.08;

    if (leftArmRef.current) {
      leftArmRef.current.position.y = armY;
      leftArmRef.current.rotation.z = armTilt;
    }
    if (rightArmRef.current) {
      rightArmRef.current.position.y = armY;
      rightArmRef.current.rotation.z = -armTilt;
    }
  });

  return (
    <group>
      {/* Torso */}
      <mesh position={[0, 0.75, 0]} castShadow>
        <capsuleGeometry args={[0.26, 0.65, 8, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={isError ? '#ef4444' : '#000000'}
          emissiveIntensity={isError ? 0.5 : 0}
          roughness={0.55}
        />
      </mesh>
      {/* Left & Right shrugging arms */}
      <group ref={leftArmRef} position={[-0.34, 0.8, 0]}>
        <mesh position={[0, -0.14, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.28, 6, 10]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
      </group>
      <group ref={rightArmRef} position={[0.34, 0.8, 0]}>
        <mesh position={[0, -0.14, 0]} castShadow>
          <capsuleGeometry args={[0.075, 0.28, 6, 10]} />
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
      </group>
      {/* Head */}
      <mesh position={[0, 1.5, 0]} castShadow>
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshStandardMaterial color="#f5e6d3" roughness={0.6} />
      </mesh>
      {/* Forward visor showing heading / station facing */}
      <mesh position={[0, 1.52, 0.18]} castShadow>
        <boxGeometry args={[0.22, 0.07, 0.08]} />
        <meshStandardMaterial color="#2a221d" roughness={0.4} />
      </mesh>
    </group>
  );
}

function computePhase(id: string): number {
  let sum = 0;
  for (let i = 0; i < id.length; i++) {
    sum += id.charCodeAt(i);
  }
  return (sum % 12) * 0.5;
}

/** Renders an agent avatar driven by live Zustand store state, handoff walking, and GLB/procedural visuals. */
export function AgentAvatar({
  runtime,
  station,
  floorY,
  traffic,
}: AgentAvatarProps) {
  const { card: agent, avatarState, stateEnteredAt, activeHandoff, activeBubble } =
    runtime;
  const completeHandoff = useAgentStore((s) => s.completeHandoff);
  const dismissSpeechBubble = useAgentStore((s) => s.dismissSpeechBubble);
  const selectedAgentId = useAgentStore((s) => s.selectedAgentId);
  const selectAgent = useAgentStore((s) => s.selectAgent);
  const isSelected = selectedAgentId === agent.id;
  const handleToggleSelect = () => {
    selectAgent(isSelected ? undefined : agent.id);
  };

  const motionRef = useRef<THREE.Group | null>(null);
  const ringRef = useRef<THREE.Mesh | null>(null);
  const ringMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const entryClockRef = useRef<number | null>(null);
  const dismissedBubbleIdRef = useRef<string | null>(null);

  const glbUrl = `/avatars/${agent.id}.glb`;
  const [glbStatus, setGlbStatus] = useState<GlbAvailability>('checking');
  const [clipActive, setClipActive] = useState(false);

  const phase = useMemo(() => computePhase(agent.id), [agent.id]);
  const baseColor = AGENT_COLORS[agent.id] ?? '#d97757';

  const { rootRef, isMoving } = useAvatarMovement({
    agentId: agent.id,
    homePosition: [station.x, floorY, station.z],
    homeFacing: station.facing,
    handoff: activeHandoff,
    traffic,
    onComplete: completeHandoff,
  });

  useEffect(() => {
    entryClockRef.current = null;
  }, [avatarState, stateEnteredAt]);

  useEffect(() => {
    const controller = new AbortController();
    setGlbStatus('checking');
    setClipActive(false);

    fetch(glbUrl, { method: 'HEAD', signal: controller.signal })
      .then((res) => {
        const contentType = res.headers.get('content-type') ?? '';
        const looksLikeHtml = contentType.includes('text/html');
        setGlbStatus(res.ok && !looksLikeHtml ? 'available' : 'missing');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setGlbStatus('missing');
      });

    return () => {
      controller.abort();
    };
  }, [glbUrl]);

  useFrame((state) => {
    if (
      activeBubble &&
      dismissedBubbleIdRef.current !== activeBubble.id &&
      Date.now() - activeBubble.shownAt >= SPEECH_BUBBLE_DURATION_MS
    ) {
      dismissedBubbleIdRef.current = activeBubble.id;
      dismissSpeechBubble(agent.id, activeBubble.id);
    }

    const t = state.clock.elapsedTime;
    if (entryClockRef.current === null) {
      entryClockRef.current = t;
    }
    const sinceEntry = t - entryClockRef.current;

    const group = motionRef.current;
    if (group) {
      if (clipActive) {
        group.position.y = 0;
        group.rotation.y = 0;
        group.rotation.z = 0;
      } else if (isMoving) {
        // Procedural walking bob and stride tilt
        group.position.y = Math.abs(Math.sin(t * 10 + phase)) * 0.1;
        group.rotation.y = 0;
        group.rotation.z = Math.sin(t * 10 + phase) * 0.05;
      } else {
        group.rotation.z = 0;
        switch (avatarState) {
          case 'idle':
            group.position.y = Math.sin(t * 1.8 + phase) * 0.03;
            group.rotation.y = Math.sin(t * 0.9 + phase) * 0.04;
            break;
          case 'working':
            group.position.y = Math.abs(Math.sin(t * 5.2 + phase)) * 0.09;
            group.rotation.y = Math.sin(t * 2.2 + phase) * 0.06;
            break;
          case 'blocked':
            group.position.y = Math.sin(t * 0.8 + phase) * 0.01;
            group.rotation.y = 0;
            break;
          case 'needs_review':
            // Procedural shrug + uncertain side-to-side head/body look-around
            group.position.y = Math.abs(Math.sin(t * 4.2 + phase)) * 0.08;
            group.rotation.z = Math.sin(t * 3.6 + phase) * 0.13;
            group.rotation.y = Math.sin(t * 2.4 + phase) * 0.26;
            break;
          case 'error':
            group.position.y =
              sinceEntry < 0.6 ? Math.sin(sinceEntry * 45) * 0.025 : 0;
            group.rotation.y =
              sinceEntry < 0.6 ? Math.sin(sinceEntry * 35) * 0.08 : 0;
            break;
          case 'celebrating': {
            const jumpDuration = 1.5;
            group.position.y =
              sinceEntry < jumpDuration
                ? Math.abs(Math.sin(sinceEntry * Math.PI * 2.2)) *
                  0.55 *
                  (1 - sinceEntry / jumpDuration)
                : Math.sin(t * 1.8 + phase) * 0.03;
            group.rotation.y =
              sinceEntry < jumpDuration ? Math.sin(sinceEntry * 8) * 0.14 : 0;
            break;
          }
        }
      }
    }

    const ring = ringRef.current;
    const mat = ringMatRef.current;
    if (ring && mat) {
      if (isMoving) {
        mat.color.set('#facc15');
        mat.emissive.set('#facc15');
        mat.emissiveIntensity = 0.85;
        mat.opacity = 0.85;
        ring.scale.setScalar(1.06);
      } else {
        switch (avatarState) {
          case 'idle':
            mat.color.set(baseColor);
            mat.emissive.set(baseColor);
            mat.emissiveIntensity = 0.18;
            mat.opacity = 0.35;
            ring.scale.setScalar(1);
            break;
          case 'working': {
            const pulse = Math.sin(t * 6);
            mat.color.set('#38bdf8');
            mat.emissive.set('#38bdf8');
            mat.emissiveIntensity = 1.0 + pulse * 0.45;
            mat.opacity = 0.9;
            ring.scale.setScalar(1.06 + pulse * 0.08);
            break;
          }
          case 'blocked':
          case 'needs_review': {
            const pulse = Math.sin(t * 3.5);
            mat.color.set('#f59e0b');
            mat.emissive.set('#f59e0b');
            mat.emissiveIntensity =
              avatarState === 'needs_review' ? 1.05 + pulse * 0.4 : 0.85 + pulse * 0.35;
            mat.opacity = 0.92;
            ring.scale.setScalar(avatarState === 'needs_review' ? 1.12 : 1.08);
            break;
          }
          case 'error': {
            const flash =
              sinceEntry < 1.6
                ? Math.abs(Math.sin(sinceEntry * 14)) * 1.8
                : 0.2;
            mat.color.set('#ef4444');
            mat.emissive.set('#ef4444');
            mat.emissiveIntensity = 0.9 + flash;
            mat.opacity = 0.95;
            ring.scale.setScalar(1.1);
            break;
          }
          case 'celebrating':
            mat.color.set('#22c55e');
            mat.emissive.set('#22c55e');
            mat.emissiveIntensity = 1.25;
            mat.opacity = 0.92;
            ring.scale.setScalar(1.14);
            break;
        }
      }
    }
  });

  const showAmberFlag = !isMoving && avatarState === 'needs_review';
  const placeholder = (
    <CapsulePlaceholder
      color={baseColor}
      isError={avatarState === 'error'}
      isShrugging={showAmberFlag}
      phase={phase}
    />
  );
  const handoffLabel = activeHandoff
    ? `-> ${activeHandoff.targetLabel ?? activeHandoff.toAgentId}: ${activeHandoff.reason}`
    : undefined;
  const rawTaskText = handoffLabel ?? runtime.taskPrompt ?? runtime.detail;
  const taskSnippet =
    (activeHandoff || avatarState !== 'idle') && rawTaskText
      ? rawTaskText.slice(0, 40)
      : null;
  const displayState = isMoving
    ? 'walking'
    : avatarState === 'needs_review'
      ? 'needs review'
      : avatarState;
  const badgeColor = isMoving ? '#facc15' : STATE_BADGE_COLORS[avatarState];

  return (
    <group
      ref={rootRef}
      position={[station.x, floorY, station.z]}
      rotation={[0, station.facing, 0]}
      onClick={(event) => {
        event.stopPropagation();
        handleToggleSelect();
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Procedural status halo ring */}
      <mesh
        ref={ringRef}
        position={[0, 0.04, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.52, 0.68, 32]} />
        <meshStandardMaterial
          ref={ringMatRef}
          color={baseColor}
          emissive={baseColor}
          emissiveIntensity={0.2}
          transparent
          opacity={0.35}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group ref={motionRef}>
        {glbStatus === 'available' ? (
          <AvatarErrorBoundary fallback={placeholder}>
            <Suspense fallback={placeholder}>
              <GlbAvatarModel
                url={glbUrl}
                avatarState={avatarState}
                isMoving={isMoving}
                onClipActive={setClipActive}
              />
            </Suspense>
          </AvatarErrorBoundary>
        ) : (
          placeholder
        )}
      </group>

      {showAmberFlag && <AmberFlag phase={phase} />}

      {/* Floating speech bubble, amber flag, name, live state, and current task */}
      <Html
        position={[0, 2.2, 0]}
        center
        distanceFactor={15}
        style={{ pointerEvents: 'none' }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '4px',
          }}
        >
          {showAmberFlag && (
            <div
              data-testid={`amber-flag-${agent.id}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '2px 8px',
                borderRadius: '999px',
                background: 'rgba(120, 53, 15, 0.94)',
                color: '#fde68a',
                border: '1.5px solid #f59e0b',
                fontSize: '11px',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 10px rgba(245, 158, 11, 0.35)',
              }}
            >
              <span aria-hidden="true">⚑</span>
              <span>needs review</span>
            </div>
          )}
          {activeBubble && (
            <div
              data-testid={`agent-bubble-${agent.id}`}
              style={{
                maxWidth: '250px',
                padding: '6px 10px',
                borderRadius: '10px',
                background: 'rgba(255, 250, 242, 0.96)',
                color: '#1f1814',
                fontSize: '11px',
                lineHeight: 1.35,
                fontWeight: 500,
                whiteSpace: 'normal',
                wordBreak: 'break-word',
                border: `1.5px solid ${baseColor}`,
                boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
                textAlign: 'left',
              }}
            >
              {activeBubble.summary}
            </div>
          )}

          <button
            type="button"
            data-testid={`avatar-badge-${agent.id}`}
            onClick={handleToggleSelect}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 9px',
              borderRadius: '999px',
              background: isSelected
                ? 'rgba(42, 33, 27, 0.96)'
                : 'rgba(24, 19, 16, 0.9)',
              color: '#fdf7f0',
              fontSize: '12px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              border: isSelected
                ? `2px solid ${baseColor}`
                : `1px solid ${badgeColor}`,
              boxShadow: isSelected
                ? `0 0 12px ${baseColor}`
                : '0 2px 8px rgba(0, 0, 0, 0.35)',
              cursor: 'pointer',
              pointerEvents: 'auto',
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '999px',
                backgroundColor: badgeColor,
                display: 'inline-block',
              }}
            />
            <span>{agent.displayName}</span>
            <span style={{ color: badgeColor, fontSize: '11px' }}>
              {displayState}
            </span>
          </button>

          {taskSnippet && (
            <div
              style={{
                padding: '2px 8px',
                borderRadius: '6px',
                background: 'rgba(18, 14, 12, 0.88)',
                color: '#e7ddd1',
                fontSize: '11px',
                whiteSpace: 'nowrap',
                border: '1px solid rgba(255, 232, 204, 0.16)',
              }}
            >
              {taskSnippet}
            </div>
          )}
        </div>
      </Html>
    </group>
  );
}

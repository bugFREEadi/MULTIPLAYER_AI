"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { Suspense, useRef } from "react";
import type { Group } from "three";
import { useReducedMotion } from "framer-motion";

const WHITE = "#f5f3ee";
const GRAY = "#a8a59e";
const ACCENT = "#e85d33";

function LinkedNodes({ animate }: { animate: boolean }) {
  const g = useRef<Group>(null);
  useFrame((_, d) => {
    if (animate && g.current) g.current.rotation.y += d * 0.25;
  });
  const pts: [number, number, number][] = [
    [-0.7, 0.2, 0],
    [0.7, 0.2, 0],
    [0, -0.65, 0.2],
  ];
  return (
    <group ref={g}>
      {pts.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.2, 24, 24]} />
          <meshStandardMaterial
            color={i === 0 ? ACCENT : WHITE}
            emissive={i === 0 ? ACCENT : WHITE}
            emissiveIntensity={i === 0 ? 0.35 : 0.15}
          />
        </mesh>
      ))}
      <mesh>
        <cylinderGeometry args={[0.025, 0.025, 1.4, 8]} />
        <meshStandardMaterial color={GRAY} />
      </mesh>
    </group>
  );
}

function ForkGeom({ animate }: { animate: boolean }) {
  const g = useRef<Group>(null);
  useFrame((_, d) => {
    if (animate && g.current) g.current.rotation.y += d * 0.22;
  });
  return (
    <group ref={g} rotation={[0.3, 0.4, 0]}>
      <mesh position={[0, -0.4, 0]}>
        <boxGeometry args={[0.16, 1.1, 0.16]} />
        <meshStandardMaterial color={WHITE} metalness={0.2} roughness={0.4} />
      </mesh>
      <mesh position={[-0.45, 0.35, 0]} rotation={[0, 0, 0.7]}>
        <boxGeometry args={[0.16, 0.9, 0.16]} />
        <meshStandardMaterial color={GRAY} />
      </mesh>
      <mesh position={[0.45, 0.35, 0]} rotation={[0, 0, -0.7]}>
        <boxGeometry args={[0.16, 0.9, 0.16]} />
        <meshStandardMaterial
          color={ACCENT}
          emissive={ACCENT}
          emissiveIntensity={0.25}
        />
      </mesh>
    </group>
  );
}

function ShieldMesh({ animate }: { animate: boolean }) {
  const g = useRef<Group>(null);
  useFrame((_, d) => {
    if (animate && g.current) g.current.rotation.y += d * 0.3;
  });
  return (
    <Float speed={1.1} floatIntensity={0.25}>
      <group ref={g}>
        <mesh>
          <cylinderGeometry args={[0.75, 0.85, 0.18, 6]} />
          <meshStandardMaterial color={WHITE} metalness={0.35} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.12]}>
          <boxGeometry args={[0.22, 0.36, 0.06]} />
          <meshStandardMaterial
            color={ACCENT}
            emissive={ACCENT}
            emissiveIntensity={0.3}
          />
        </mesh>
      </group>
    </Float>
  );
}

export function PillarScene({
  kind,
}: {
  kind: "nodes" | "fork" | "shield";
}) {
  const reduce = useReducedMotion();
  return (
    <div className="h-36 w-full rounded-xl bg-[var(--surface-dark)]">
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 3.2], fov: 42 }}>
        <color attach="background" args={["#111111"]} />
        <ambientLight intensity={0.45} />
        <directionalLight position={[2, 2, 3]} intensity={0.9} />
        <Suspense fallback={null}>
          {kind === "nodes" ? <LinkedNodes animate={!reduce} /> : null}
          {kind === "fork" ? <ForkGeom animate={!reduce} /> : null}
          {kind === "shield" ? <ShieldMesh animate={!reduce} /> : null}
        </Suspense>
      </Canvas>
    </div>
  );
}

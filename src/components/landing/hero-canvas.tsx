"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { Suspense, useRef } from "react";
import type { Group } from "three";
import { useReducedMotion } from "framer-motion";

function Sculpture({
  animate,
  pointer,
}: {
  animate: boolean;
  pointer: { x: number; y: number };
}) {
  const g = useRef<Group>(null);
  useFrame((_, delta) => {
    if (!g.current) return;
    if (animate) {
      g.current.rotation.y += delta * 0.15;
    }
    g.current.rotation.x += (pointer.y * 0.35 - g.current.rotation.x) * 0.08;
    g.current.rotation.z += (pointer.x * 0.25 - g.current.rotation.z) * 0.08;
  });

  return (
    <Float speed={1.1} rotationIntensity={0.15} floatIntensity={0.5}>
      <group ref={g}>
        <mesh>
          <boxGeometry args={[1.7, 1.15, 0.18]} />
          <meshPhysicalMaterial
            color="#ff8a55"
            transparent
            opacity={0.4}
            roughness={0.12}
            metalness={0.15}
            transmission={0.55}
            thickness={0.5}
          />
        </mesh>
        <mesh position={[0, 0, 0.02]}>
          <boxGeometry args={[1.78, 1.22, 0.02]} />
          <meshBasicMaterial color="#ff5a1f" wireframe transparent opacity={0.4} />
        </mesh>
        {[
          [1.2, 0.55, 0.35],
          [-1.15, -0.2, 0.5],
          [0.15, 0.95, -0.4],
          [-0.55, 0.7, 0.9],
          [0.85, -0.7, 0.2],
        ].map((pos, i) => (
          <mesh key={i} position={pos as [number, number, number]}>
            <sphereGeometry args={[0.13 + (i % 3) * 0.02, 24, 24]} />
            <meshStandardMaterial
              color={["#ff5a1f", "#2f5bff", "#1ec8a5", "#c43bff", "#ff8a55"][i]}
              emissive={["#ff5a1f", "#2f5bff", "#1ec8a5", "#c43bff", "#ff8a55"][i]}
              emissiveIntensity={0.5}
            />
          </mesh>
        ))}
      </group>
    </Float>
  );
}

export function HeroCanvas({
  pointer = { x: 0, y: 0 },
}: {
  pointer?: { x: number; y: number };
}) {
  const reduce = useReducedMotion();
  return (
    <div className="absolute inset-0 -z-0 opacity-90">
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 5], fov: 40 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={0.5} />
        <pointLight position={[3, 2, 2]} intensity={1.4} color="#ff5a1f" />
        <pointLight position={[-2, -1, 1]} intensity={0.5} color="#2f5bff" />
        <Suspense fallback={null}>
          <Sculpture animate={!reduce} pointer={reduce ? { x: 0, y: 0 } : pointer} />
        </Suspense>
      </Canvas>
    </div>
  );
}

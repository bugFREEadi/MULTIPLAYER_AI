"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { Suspense, useRef } from "react";
import type { Mesh } from "three";
import { useReducedMotion } from "framer-motion";

function BevelCube({
  color,
  position,
  animate,
  speed,
}: {
  color: string;
  position: [number, number, number];
  animate: boolean;
  speed: number;
}) {
  const ref = useRef<Mesh>(null);
  useFrame((_, delta) => {
    if (!animate || !ref.current) return;
    ref.current.rotation.x += delta * speed;
    ref.current.rotation.y += delta * speed * 0.7;
  });
  return (
    <RoundedBox
      ref={ref}
      args={[0.85, 0.85, 0.85]}
      radius={0.08}
      smoothness={4}
      position={position}
    >
      <meshStandardMaterial color={color} metalness={0.25} roughness={0.4} />
    </RoundedBox>
  );
}

export function SecurityCubes() {
  const reduce = useReducedMotion();
  return (
    <div className="h-28 w-full overflow-hidden rounded-2xl bg-[var(--surface-dark)] md:h-36">
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 4.2], fov: 40 }}>
        <color attach="background" args={["#111111"]} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[2, 3, 4]} intensity={0.9} />
        <Suspense fallback={null}>
          <BevelCube
            color="#a8a59e"
            position={[-1.4, 0, 0]}
            animate={!reduce}
            speed={0.28}
          />
          <BevelCube
            color="#f5f3ee"
            position={[0, 0, 0]}
            animate={!reduce}
            speed={0.22}
          />
          <BevelCube
            color="#e85d33"
            position={[1.4, 0, 0]}
            animate={!reduce}
            speed={0.32}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}

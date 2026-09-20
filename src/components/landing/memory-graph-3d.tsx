"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useMemo, useRef } from "react";
import type { Group } from "three";
import { useReducedMotion } from "framer-motion";

function Lattice({ animate }: { animate: boolean }) {
  const g = useRef<Group>(null);
  useFrame((_, d) => {
    if (animate && g.current) {
      g.current.rotation.y += d * 0.15;
      g.current.rotation.x = Math.sin(Date.now() * 0.0004) * 0.12;
    }
  });

  const nodes = useMemo(() => {
    const list: [number, number, number, boolean][] = [];
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        for (let z = -1; z <= 1; z++) {
          if (Math.abs(x) + Math.abs(y) + Math.abs(z) === 0) continue;
          const highlight = x === 1 && y === 0 && z === 0;
          list.push([x * 0.55, y * 0.55, z * 0.55, highlight]);
        }
      }
    }
    return list;
  }, []);

  return (
    <group ref={g}>
      {nodes.map((n, i) => (
        <mesh key={i} position={[n[0], n[1], n[2]]}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshStandardMaterial
            color={n[3] ? "#e85d33" : "#f5f3ee"}
            emissive={n[3] ? "#e85d33" : "#f5f3ee"}
            emissiveIntensity={n[3] ? 0.4 : 0.12}
          />
        </mesh>
      ))}
      <mesh>
        <boxGeometry args={[1.8, 1.8, 1.8]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.1} />
      </mesh>
    </group>
  );
}

export function MemoryGraph3D({ className = "" }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <div className={`h-64 w-full overflow-hidden rounded-2xl md:h-80 ${className}`}>
      <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.4, 4], fov: 40 }}>
        <color attach="background" args={["#111111"]} />
        <ambientLight intensity={0.4} />
        <pointLight position={[2, 2, 2]} intensity={0.8} color="#f5f3ee" />
        <Suspense fallback={null}>
          <Lattice animate={!reduce} />
        </Suspense>
      </Canvas>
    </div>
  );
}

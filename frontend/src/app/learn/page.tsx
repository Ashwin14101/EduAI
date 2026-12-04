"use client";

import React, { Suspense, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { OneNoteTutorWorkspace } from "@/components/onenote/OneNoteTutorWorkspace";
import { useThreeD } from "@/components/3d/ThreeDProvider";
import { VectorCalculus3DScene } from "@/components/3d/VectorCalculus3DScene";
import * as THREE from "three";

// 3D Learn Scene Component
function Learn3DScene({ question }: { question: string }) {
  const { scene, audioEnergy } = useThreeD();
  const initializedRef = useRef(false);
  const formulaMeshesRef = useRef<THREE.Mesh[]>([]);
  const audioEnergyRef = useRef(audioEnergy);
  audioEnergyRef.current = audioEnergy;

  useEffect(() => {
    if (!scene || initializedRef.current) return;

    const createFormulaCard = (text: string, position: THREE.Vector3, color: number) => {
      const geometry = new THREE.PlaneGeometry(3, 1);
      const material = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.4,
        metalness: 0.2,
        roughness: 0.5,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position);
      mesh.lookAt(0, 0, 0);
      mesh.userData = { baseY: position.y, baseEmissive: 0.4 };
      scene.add(mesh);
      formulaMeshesRef.current.push(mesh);
    };

    const q = question || "mathematics";
    const formulas = [
      { text: `Learning: ${q.slice(0, 25)}`, color: 0x4ecdc4 },
      { text: "∇f = [∂f/∂x, ∂f/∂y]", color: 0xff6b6b },
      { text: "Gradient Descent min f(x)", color: 0xffe66d },
      { text: "CGPA = Σ(GP×C)/ΣC", color: 0x00ff88 },
      { text: "∫∫ ∇·F dV = ∯ F·dS", color: 0xff69b4 },
      { text: "∑_{n=1}^∞ a_n", color: 0x98d8ff },
      { text: "∇ × E = -∂B/∂t", color: 0xff8800 },
      { text: "e^(iπ) + 1 = 0", color: 0x88ff00 },
    ];

    formulas.forEach((f, i) => {
      const angle = (i / formulas.length) * Math.PI * 2;
      const radius = 9;
      const height = (Math.random() - 0.5) * 6;
      createFormulaCard(
        f.text,
        new THREE.Vector3(
          Math.cos(angle) * radius,
          height,
          Math.sin(angle) * radius
        ),
        f.color
      );
    });

    initializedRef.current = true;

    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      formulaMeshesRef.current.forEach((mesh, i) => {
        if (mesh.userData.baseY !== undefined) {
          mesh.position.y = mesh.userData.baseY + Math.sin(elapsed * 1.2 + i) * 0.4;
          mesh.rotation.y = -elapsed * 0.1;
        }
      });

      const pulse = 1 + audioEnergyRef.current * 0.4;
      formulaMeshesRef.current.forEach((mesh) => {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = (mesh.userData.baseEmissive || 0.4) * pulse;
        }
      });
    };

    animate();

    return () => {
      cancelAnimationFrame(animationId);
      formulaMeshesRef.current.forEach((mesh) => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(m => m.dispose());
        } else {
          mesh.material.dispose();
        }
      });
      formulaMeshesRef.current = [];
      initializedRef.current = false;
    };
  }, [scene, question]);

  return null;
}

function LearnContent() {
  const searchParams = useSearchParams();
  const question = searchParams.get("q") ?? "";

  return (
    <div style={{ position: "relative", zIndex: 10 }}>
      {/* Immersive 3D Vector Calculus & Gradient Descent Field Background */}
      <div style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}>
        <Learn3DScene question={question} />
        <VectorCalculus3DScene functionType="paraboloid" />
      </div>
      <OneNoteTutorWorkspace key={question} initialPrompt={question} />
    </div>
  );
}

/** Learn: the board where the AI teacher writes. A question from the home page or top bar arrives as ?q=. */
export default function LearnPage() {
  return (
    <Suspense fallback={null}>
      <LearnContent />
    </Suspense>
  );
}
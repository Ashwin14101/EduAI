"use client";

import React, { useEffect, useState, useRef } from "react";
import { OneNoteTutorWorkspace } from "@/components/onenote/OneNoteTutorWorkspace";
import { useThreeD } from "@/components/3d/ThreeDProvider";
import * as THREE from "three";

// 3D Learn Scene Component
function Learn3DScene({ question }: { question: string }) {
  const { scene, audioEnergy } = useThreeD();
  const initializedRef = useRef(false);
  const formulaMeshesRef = useRef<THREE.Mesh[]>([]);
  const centerMeshRef = useRef<THREE.Mesh | null>(null);

  useEffect(() => {
    if (!scene || initializedRef.current) return;

    // Create floating formula cards based on question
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

    // Extract key terms from question for formula display
    const q = question || "mathematics";
    const formulas = [
      { text: `Learning: ${q.slice(0, 25)}`, color: 0x4ecdc4 },
      { text: "Step-by-step derivation", color: 0xff6b6b },
      { text: "Visual intuition", color: 0xffe66d },
      { text: "CGPA = Σ(GP×C)/ΣC", color: 0x00ff88 },
      { text: "∫ f(x) dx = F(x) + C", color: 0xff69b4 },
      { text: "∑_{n=1}^∞ a_n", color: 0x98d8ff },
      { text: "∇ × E = -∂B/∂t", color: 0xff8800 },
      { text: "e^(iπ) + 1 = 0", color: 0x88ff00 },
    ];

    formulas.forEach((f, i) => {
      const angle = (i / formulas.length) * Math.PI * 2;
      const radius = 8;
      const height = (Math.random() - 0.5) * 5;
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

    // Central learning symbol
    const centerGeo = new THREE.TorusKnotGeometry(1, 0.3, 100, 16);
    const centerMat = new THREE.MeshStandardMaterial({
      color: 0x4ecdc4,
      emissive: 0x4ecdc4,
      emissiveIntensity: 0.5,
      metalness: 0.3,
      roughness: 0.4,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    });
    const center = new THREE.Mesh(centerGeo, centerMat);
    center.position.set(0, 0, -5);
    center.userData = { baseEmissive: 0.5 };
    scene.add(center);
    centerMeshRef.current = center;

    initializedRef.current = true;

    // Animation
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

      if (centerMeshRef.current) {
        centerMeshRef.current.rotation.x += 0.002;
        centerMeshRef.current.rotation.y += 0.003;
        centerMeshRef.current.scale.setScalar(1 + Math.sin(elapsed * 1.5) * 0.1);
      }

      // Audio-reactive pulse
      const pulse = 1 + audioEnergy * 0.4;
      formulaMeshesRef.current.forEach((mesh) => {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = (mesh.userData.baseEmissive || 0.4) * pulse;
        }
      });

      if (centerMeshRef.current) {
        const mat = centerMeshRef.current.material as THREE.MeshStandardMaterial;
        if (mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = (centerMeshRef.current.userData.baseEmissive || 0.5) * pulse;
        }
      }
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

      if (centerMeshRef.current) {
        scene.remove(centerMeshRef.current);
        centerMeshRef.current.geometry.dispose();
        if (Array.isArray(centerMeshRef.current.material)) {
          centerMeshRef.current.material.forEach(m => m.dispose());
        } else {
          centerMeshRef.current.material.dispose();
        }
        centerMeshRef.current = null;
      }

      initializedRef.current = false;
    };
  }, [scene, audioEnergy, question]);

  return null;
}

/** Learn: the board where the AI teacher writes. A question from the home page or top bar arrives as ?q=. */
export default function LearnPage() {
  const [question, setQuestion] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    setQuestion(q ?? "");
  }, []);

  if (question === null) return null;

  return (
    <div style={{ position: "relative", zIndex: 10 }}>
      {/* 3D Background */}
      <div style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}>
        <Learn3DScene question={question} />
      </div>
      <OneNoteTutorWorkspace key={question} initialPrompt={question} />
    </div>
  );
}
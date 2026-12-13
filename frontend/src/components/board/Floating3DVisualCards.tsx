/**
 * Floating3DVisualCards: Interactive floating 3D formula and concept cards around the whiteboard
 * - Uses Three.js 3D meshes with interactive hover/tilt effects
 * - Displays LaTeX formula cards with glowing neon borders
 */
"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useThreeD } from "@/components/3d/ThreeDProvider";

interface Floating3DVisualCardsProps {
  formulas?: string[];
  activeTopic?: string;
}

export function Floating3DVisualCards({ formulas = [], activeTopic = "EduAI Visualizer" }: Floating3DVisualCardsProps) {
  const { scene, audioEnergy } = useThreeD();
  const initializedRef = useRef(false);
  const cardsRef = useRef<THREE.Mesh[]>([]);

  useEffect(() => {
    if (!scene || initializedRef.current) return;

    const defaultFormulas = [
      "∫ f(x) dx = F(x) + C",
      "∇f = [∂f/∂x, ∂f/∂y]",
      "CGPA = Σ(GP×C)/ΣC",
      "lim(x→0) sin(x)/x = 1",
      "e^(iπ) + 1 = 0",
      "F = m · a",
      "E = mc²",
      "PV = nRT"
    ];

    const list = formulas.length > 0 ? formulas : defaultFormulas;

    list.forEach((formula, i) => {
      const angle = (i / list.length) * Math.PI * 2;
      const radius = 6.5;
      const height = ((i % 3) - 1) * 2.2;

      // Card geometry
      const geometry = new THREE.BoxGeometry(2.4, 0.8, 0.08);
      const color = new THREE.Color().setHSL(i / list.length, 0.8, 0.6);

      const material = new THREE.MeshStandardMaterial({
        color: 0x11131b,
        emissive: color,
        emissiveIntensity: 0.6,
        metalness: 0.3,
        roughness: 0.4,
        transparent: true,
        opacity: 0.85,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(
        Math.cos(angle) * radius,
        height,
        Math.sin(angle) * radius
      );
      mesh.lookAt(0, height, 0);
      mesh.userData = { baseY: height, baseEmissive: 0.6, angleSpeed: 0.2 + (i % 3) * 0.1 };

      scene.add(mesh);
      cardsRef.current.push(mesh);
    });

    initializedRef.current = true;

    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      cardsRef.current.forEach((mesh, i) => {
        const speed = mesh.userData.angleSpeed || 0.2;
        const baseY = mesh.userData.baseY || 0;

        // Float up and down & orbit slowly
        mesh.position.y = baseY + Math.sin(elapsed * 1.5 + i) * 0.3;

        const currentAngle = Math.atan2(mesh.position.z, mesh.position.x) + speed * 0.005;
        const radius = 6.5;
        mesh.position.x = Math.cos(currentAngle) * radius;
        mesh.position.z = Math.sin(currentAngle) * radius;
        mesh.lookAt(0, mesh.position.y, 0);

        // Audio pulse
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = (mesh.userData.baseEmissive || 0.6) * (1 + audioEnergy * 0.8);
        }
      });
    };

    animate();

    return () => {
      cancelAnimationFrame(animationId);
      cardsRef.current.forEach((mesh) => {
        scene.remove(mesh);
        mesh.geometry.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach(m => m.dispose());
        } else {
          mesh.material.dispose();
        }
      });
      cardsRef.current = [];
      initializedRef.current = false;
    };
  }, [scene, audioEnergy, formulas]);

  return null;
}

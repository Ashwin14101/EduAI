/**
 * VectorCalculus3DScene: Interactive 3D Vector Calculus & Gradient Descent Field Visualizer
 * - Real-time 3D surface mesh with parametric height functions
 * - Interactive gradient descent descent particles traversing the surface
 * - Vector field arrows (curl, divergence, gradient vectors)
 * - Audio-reactive pulsation
 */
"use client";

import React, { useEffect, useRef } from "react";
import { useThreeD } from "@/components/3d/ThreeDProvider";
import * as THREE from "three";

export function VectorCalculus3DScene({ functionType = "paraboloid" }: { functionType?: "paraboloid" | "sine" | "ripple" }) {
  const { scene, audioEnergy } = useThreeD();
  const initializedRef = useRef(false);
  const surfaceRef = useRef<THREE.Mesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);
  const arrowsRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    if (!scene || initializedRef.current) return;

    // === 1. 3D MATHEMATICAL SURFACE MESH ===
    const widthSegments = 40;
    const heightSegments = 40;
    const geometry = new THREE.PlaneGeometry(15, 15, widthSegments, heightSegments);
    geometry.rotateX(-Math.PI / 2);

    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      let y = 0;
      if (functionType === "paraboloid") {
        y = (x * x + z * z) * 0.1 - 3;
      } else if (functionType === "sine") {
        y = Math.sin(x * 0.5) * Math.cos(z * 0.5) * 2 - 2;
      } else {
        const dist = Math.hypot(x, z);
        y = Math.sin(dist * 0.8) * Math.exp(-dist * 0.1) * 2 - 2;
      }
      positions.setY(i, y);
    }
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: 0x00d4b8,
      emissive: 0x006655,
      emissiveIntensity: 0.3,
      metalness: 0.4,
      roughness: 0.3,
      wireframe: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.7,
    });

    const surface = new THREE.Mesh(geometry, material);
    surface.position.set(0, -1, -4);
    scene.add(surface);
    surfaceRef.current = surface;

    // === 2. GRADIENT DESCENT OPTIMIZATION PARTICLES ===
    const particleCount = 150;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(particleCount * 3);
    const pVel = new Float32Array(particleCount * 3);

    for (let i = 0; i < particleCount; i++) {
      const x = (Math.random() - 0.5) * 12;
      const z = (Math.random() - 0.5) * 12;
      const y = (x * x + z * z) * 0.1 - 0.5;
      pPos[i * 3] = x;
      pPos[i * 3 + 1] = y;
      pPos[i * 3 + 2] = z;

      // Velocity toward minimum (0,0)
      pVel[i * 3] = -x * 0.01;
      pVel[i * 3 + 1] = 0;
      pVel[i * 3 + 2] = -z * 0.01;
    }

    pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffb700,
      size: 0.25,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
    });

    const particles = new THREE.Points(pGeo, pMat);
    surface.add(particles);
    particlesRef.current = particles;

    // === 3. VECTOR FIELD ARROWS ===
    const arrowsGroup = new THREE.Group();
    const arrowDir = new THREE.Vector3(0, 1, 0);
    const origin = new THREE.Vector3(0, 0, 0);

    for (let x = -6; x <= 6; x += 2) {
      for (let z = -6; z <= 6; z += 2) {
        origin.set(x, (x * x + z * z) * 0.1 - 2, z);
        const length = Math.sqrt(x * x + z * z) * 0.1 + 0.5;
        const hex = x > 0 ? 0xff6b6b : 0x4ecdc4;
        const arrow = new THREE.ArrowHelper(arrowDir, origin, length, hex, 0.3, 0.15);
        arrowsGroup.add(arrow);
      }
    }
    surface.add(arrowsGroup);
    arrowsRef.current = arrowsGroup;

    initializedRef.current = true;

    // === ANIMATION LOOP ===
    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      if (surfaceRef.current) {
        surfaceRef.current.rotation.y = elapsed * 0.05;
      }

      // Animate particles along gradient
      if (particlesRef.current) {
        const posAttr = particlesRef.current.geometry.attributes.position;
        const arr = posAttr.array as Float32Array;
        for (let i = 0; i < particleCount; i++) {
          let x = arr[i * 3];
          let z = arr[i * 3 + 2];

          // Move toward center (gradient descent)
          x -= x * 0.015;
          z -= z * 0.015;

          // Reset if too close to center
          if (Math.hypot(x, z) < 0.5) {
            x = (Math.random() - 0.5) * 12;
            z = (Math.random() - 0.5) * 12;
          }

          const y = (x * x + z * z) * 0.1 + Math.sin(elapsed * 3 + i) * 0.1;
          arr[i * 3] = x;
          arr[i * 3 + 1] = y;
          arr[i * 3 + 2] = z;
        }
        posAttr.needsUpdate = true;
      }

      // Audio-reactive material pulse
      if (surfaceRef.current) {
        const mat = surfaceRef.current.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.3 + audioEnergy * 0.7;
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(animationId);
      if (surfaceRef.current) {
        scene.remove(surfaceRef.current);
        surfaceRef.current.geometry.dispose();
        (surfaceRef.current.material as THREE.Material).dispose();
      }
      initializedRef.current = false;
    };
  }, [scene, audioEnergy, functionType]);

  return null;
}

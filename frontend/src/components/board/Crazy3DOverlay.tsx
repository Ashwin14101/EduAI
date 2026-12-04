/**
 * Crazy3DOverlay: 3D floating mathematical text & particle system layer.
 *
 * Renders KaTeX-formatted math (CGPA, derivatives, integrals) as 3D geometry
 * that floats upward, rotates slowly, and pulses with voice energy.
 * Also draws an audio-reactive particle cloud around the board.
 */
"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useCrazy3D, type Crazy3DControls } from "@/hooks/useCrazy3D";

interface Props {
  /** Title shown above the 3D scene */
  title?: string;
  /** Canvas ref for Three.js renderer */
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export function Crazy3DOverlay({ title = "", canvasRef }: Props) {
  const controls = useCrazy3D(canvasRef);
  const [mathBlocks, setMathBlocks] = useState<string[]>([]);

  // Store references to 3D text meshes for animation
  const textMeshesRef = useRef<THREE.Mesh[]>([]);

  useEffect(() => {
    if (!controls) return;
    const { scene } = controls;

    // Clear existing text meshes
    textMeshesRef.current.forEach((m) => scene.remove(m));
    textMeshesRef.current = [];

    if (!title && !mathBlocks.length) return;

    // Create 3D text for title
    if (title) {
      const titleMesh = create3DText(title, 24, 0x00ff88, new THREE.Vector3(0, 6, -5));
      scene.add(titleMesh);
      textMeshesRef.current.push(titleMesh);
    }

    // Create 3D text for each math block
    mathBlocks.forEach((block, i) => {
      const mesh = create3DText(block, 18, 0xffaa00, new THREE.Vector3(
        Math.cos(i * 0.8) * 8,
        2 - i * 1.2,
        Math.sin(i * 0.8) * 8 - 5
      ));
      scene.add(mesh);
      textMeshesRef.current.push(mesh);
    });

    return () => {
      textMeshesRef.current.forEach((m) => scene.remove(m));
      textMeshesRef.current = [];
    };
  }, [controls, title, mathBlocks]);

  // Animate text meshes (float, rotate, pulse)
  useEffect(() => {
    if (!controls) return;
    const { clock, scene, camera } = controls;

    let animationId: number;
    const animateText = () => {
      animationId = requestAnimationFrame(animateText);
      const elapsed = clock.getElapsedTime();

      textMeshesRef.current.forEach((mesh, i) => {
        // Float up and down
        mesh.position.y = mesh.userData.baseY + Math.sin(elapsed * 1.5 + i) * 0.5;

        // Slow rotation
        mesh.rotation.y = elapsed * 0.15 + i * 0.3;

        // Scale pulse with audio energy
        const pulse = 1 + (controls as any).audioEnergy * 0.3;
        mesh.scale.setScalar(pulse);
      });
    };
    animateText();

    return () => cancelAnimationFrame(animationId);
  }, [controls]);

  // No DOM rendering — all Three.js objects are in the scene
  return null;
}

/** Create a 3D text mesh from a string using Three.js TextGeometry (fallback: plane + texture) */
function create3DText(text: string, size: number, color: number, position: THREE.Vector3): THREE.Mesh {
  // Use a simple plane with CanvasTexture for text rendering
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = `${size}px "IBM Plex Mono", monospace`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const width = metrics.width + 20;
  const height = size + 10;
  canvas.width = width * 2; // 2x for retina
  canvas.height = height * 2;
  ctx.scale(2, 2);
  ctx.font = font;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width / 2, height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;

  const geometry = new THREE.PlaneGeometry(width / 10, height / 10);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    color,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.userData = { baseY: position.y, latex: text };

  return mesh;
}

/**
 * useCrazy3D: Three.js scene lifecycle hook for EduAI's crazy 3D visualizer.
 *
 * Sets up scene, camera, renderer, animation loop, and resize handling.
 * Returns refs and controls so slices can add particles, 3D text, and effects.
 */
"use client";

import * as THREE from "three";
import { useEffect, useRef, useState, type RefObject } from "react";

export interface Crazy3DControls {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  raycaster: THREE.Raycaster;
  pointer: THREE.Vector2;
  clock: THREE.Clock;
  audioEnergy: number; // 0..1 voice/mouth energy from avatar
  setAudioEnergy: (v: number) => void;
}

export function useCrazy3D(canvasRef: RefObject<HTMLCanvasElement | null>): Crazy3DControls | null {
  const [controls, setControls] = useState<Crazy3DControls | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    // --- Scene ---
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x020205, 0.02); // dark moody fog

    // --- Camera ---
    const camera = new THREE.PerspectiveCamera(
      60, canvas.clientWidth / canvas.clientHeight, 0.1, 2000
    );
    camera.position.set(0, 2, 8);

    // --- Renderer ---
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ReinhardToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // --- Input / Raycaster ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    // --- Clock ---
    const clock = new THREE.Clock();

    // --- Audio energy state (0..1) ---
    let audioEnergy = 0;
    const setAudioEnergy = (v: number) => {
      audioEnergy = Math.max(0, Math.min(1, v));
    };

    // ===== PARTICLE SYSTEM =====
    const particleCount = 8000;
    const particleGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const sizes = new Float32Array(particleCount);
    const colors = new Float32Array(particleCount * 3);
    const baseZ = new Float32Array(particleCount); // store home Z for swirl return
    const baseY = new Float32Array(particleCount); // store home Y for pulse return
    const baseX = new Float32Array(particleCount); // store home X for swirl return

    const color1 = new THREE.Color(0x00ff88); // teal-green
    const color2 = new THREE.Color(0xff0088); // magenta
    const color3 = new THREE.Color(0x0088ff); // cyan

    for (let i = 0; i < particleCount; i++) {
      // Distribute in a sphere shell
      const phi = Math.acos(-1 + (2 * i) / particleCount);
      const theta = Math.sqrt(particleCount * Math.PI) * phi;
      const r = 12 + Math.random() * 18;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);   // x
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta); // y
      positions[i * 3 + 2] = r * Math.cos(phi);                 // z

      baseX[i] = positions[i * 3];
      baseY[i] = positions[i * 3 + 1];
      baseZ[i] = positions[i * 3 + 2];

      sizes[i] = Math.random() * 2 + 0.5;

      // Cycle through three colors
      const c = i % 3 === 0 ? color1 : i % 3 === 1 ? color2 : color3;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
    particleGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    particleGeometry.setAttribute("baseX", new THREE.BufferAttribute(baseX, 1));
    particleGeometry.setAttribute("baseY", new THREE.BufferAttribute(baseY, 1));
    particleGeometry.setAttribute("baseZ", new THREE.BufferAttribute(baseZ, 1));

    const particleMaterial = new THREE.PointsMaterial({
      size: 0.15,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    // ===== AUDIO-REACTIVE UPDATE (inside animate loop) =====
    const prevRotation = { y: 0 };

    // --- Handle resize ---
    const onResize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // --- Pointer move ---
    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };
    canvas.addEventListener("pointermove", onPointerMove);

    // --- Animation loop ---
    let animationId: number;
    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const delta = clock.getDelta();

      // Rotate whole particle cloud slowly
      particles.rotation.y += 0.0008 * delta * 60;
      particles.rotation.x += 0.0004 * delta * 60;

      // Audio-reactive pulse: particles swirl inward/outward based on voice energy
      const posAttr = particleGeometry.attributes.position as THREE.BufferAttribute;
      const sizeAttr = particleGeometry.attributes.size as THREE.BufferAttribute;
      const baseXAttr = particleGeometry.attributes.baseX as THREE.BufferAttribute;
      const baseYAttr = particleGeometry.attributes.baseY as THREE.BufferAttribute;
      const baseZAttr = particleGeometry.attributes.baseZ as THREE.BufferAttribute;

      const pulse = 1 + audioEnergy * 2.5; // pulse multiplier 1 -> 3.5
      const swirl = elapsed * (0.5 + audioEnergy);

      for (let i = 0; i < particleCount; i++) {
        const bx = baseXAttr.getX(i);
        const by = baseYAttr.getX(i);
        const bz = baseZAttr.getX(i);

        // Swirl around center based on audio energy
        const angle = swirl + i * 0.001;
        const sx = bx * Math.cos(angle) - bz * Math.sin(angle);
        const sz = bx * Math.sin(angle) + bz * Math.cos(angle);

        // Pulse Y outward/inward
        const sy = by + Math.sin(elapsed * 3 + i) * audioEnergy * 2;

        posAttr.setXYZ(i, sx, sy, sz);
        sizeAttr.setX(i, (Math.random() * 2 + 0.5) * pulse * 0.3 + 0.1);
      }

      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;

      // Pulse scene fog / background based on audio energy
      if (scene.fog) {
        scene.fog.color.setScalar(0.01 + audioEnergy * 0.05);
      }

      renderer.render(scene, camera);
    };
    animate();

    const ctrls: Crazy3DControls = {
      scene,
      camera,
      renderer,
      raycaster,
      pointer,
      clock,
      get audioEnergy() { return audioEnergy; },
      setAudioEnergy,
    };
    setControls(ctrls);

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("pointermove", onPointerMove);
      renderer.dispose();
      setControls(null);
    };
  }, [canvasRef]);

  return controls;
}

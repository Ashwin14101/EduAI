/**
 * Crazy3DChaos: Maximum chaos 3D animation layer with:
 * - Parallax scrolling 3D background
 * - Scroll-triggered animations
 * - Chromatic aberration glitch effects
 * - Bloom pulse synced with voice
 * - Floating 3D math formulas rendered via Three.js TextGeometry
 *
 * Usage: Wrap inside LiveTeacherBoard or use as overlay
 */
"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useCrazy3D } from "@/hooks/useCrazy3D";
import { createChaosComposer } from "@/lib/postprocess";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";

interface AnimationMixerRefs {
  mixer: THREE.AnimationMixer;
  actions: THREE.AnimationAction[];
}

interface Props {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  scrollY?: number; // optional scroll position for parallax
  audioEnergy?: number; // 0..1 voice energy
  mathFormulas?: string[]; // CGPA, derivatives, etc.
}
// ============================================================================
// NeonMaterialFactory: Creates emissive neon materials for cyberpunk aesthetic
// ============================================================================
// Based on threejs-materials skill: MeshStandardMaterial requires lights or
// scene.environment for emissive effects to be visible. The renderer in
// useCrazy3D.ts has ReinhardToneMapping and SRGBColorSpace configured.
// ============================================================================

/** Creates a glowing cube material with emissive properties.
 *  - emissive: self-illumination color
 *  - emissiveIntensity: brightness multiplier (pulsed with audioEnergy)
 *  - metalness: 0 for non-metallic plastic
 *  - roughness: 0.1 for slight specular highlight
 *  - transparent + opacity: fading effect
 *  - blending: AdditiveBlending for glow (Three.js r186+)
 */
export function createNeonCubeMaterial(
  color: number,
  emissiveIntensity: number = 1.5
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity,
    metalness: 0,
    roughness: 0.1,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
  });
}

/** Creates a line material for grid/grid lines with glow effect. */
export function createNeonLineMaterial(
  color: number
): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
  });
}

/** Creates a dashed grid floor material for the 3D scene. */
export function createGridMaterial(color: number = 0x4ecdc4): THREE.LineDashedMaterial {
  return new THREE.LineDashedMaterial({
    color,
    transparent: true,
    opacity: 0.4,
    dashSize: 0.5,
    gapSize: 0.5,
    blending: THREE.AdditiveBlending,
  });
}



// Minimal embedded font data for mathematical formulas
interface GlyphData {
  ha: number;
  xMin: number;
  xMax: number;
  o: string;
}

const BASE_FONT_DATA: { globalFontFamily: string; fontFamily: string; fontName: string; fontRevision: string; unitsPerEm: number; familyName: string; styleName: string; ascender: number; descender: number; resolution: number; boundingBox: { xMin: number; yMin: number; xMax: number; yMax: number }; originShift: { x: number; y: number }; underline: { thickness: number; position: number }; strikethrough: { thickness: number; position: number }; overline: { thickness: number; position: number }; glyphs: Record<string, GlyphData> } = {
  globalFontFamily: "Helvetica",
  fontFamily: "Helvetica",
  fontName: "Helvetica-regular",
  fontRevision: "0",
  unitsPerEm: 1000,
  resolution: 1000,
  familyName: "Helvetica",
  styleName: "Regular",
  ascender: 750,
  descender: -250,
  boundingBox: { xMin: -150, yMin: -200, xMax: 1400, yMax: 950 },
  originShift: { x: 0, y: 0 },
  underline: { thickness: 50, position: -100 },
  strikethrough: { thickness: 50, position: 300 },
  overline: { thickness: 50, position: 750 },
  glyphs: generateMathGlyphs(),
};

function generateMathGlyphs(): Record<string, GlyphData> {
  const glyphs: Record<string, GlyphData> = {};

  // Basic ASCII characters
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,;:!?()[]{}\" -=".split("").forEach((c) => {
    const code = c.charCodeAt(0).toString();
    glyphs[code] = { ha: 500, xMin: 0, xMax: 500, o: "m 0 -500 l 0 -150 l 480 -150 l 480 150 l 0 150 z" };
  });

  // Mathematical symbols
  const symbols: [string, string, number, string][] = [
    ["+", "m 250 0 l -250 0 l 0 -250 l 0 -500 l 250 -500 l 250 -250 l 500 -250 l 500 0 z", 500, ""],
    ["-", "m 0 0 l 350 0", 350, ""],
    ["=", "m 0 0 l 350 0 l 0 150 l 350 150 l 0 150 z", 350, ""],
    ["×", "m 250 -50 l -250 0 l 0 50 l 250 0 z m 0 150 l -250 0 l 0 -50 l 250 0 z", 500, ""],
    ["÷", "m 0 -300 l 0 0 m 250 -300 l 250 0 m 0 250 l 0 550 m 250 250 l 250 550", 500, ""],
    ["∑", "m 50 -500 l 0 -200 l 650 0 l 0 200 l -650 0 z m 0 -200 l 650 0", 700, ""],
    ["∫", "m 0 -500 l 0 600 m 600 -500 l 600 600", 700, ""],
    ["∂", "m 100 -300 l 100 200 l 500 0 l 500 -200 z", 600, ""],
    ["∞", "m 300 -300 a 300 300 0 1 0 599.999 0 a 300 300 0 1 0 -600 0 z", 600, ""],
    ["π", "m 50 -350 l 0 50 l 50 0 l 0 -50 z m 150 -350 l 0 200 l 50 0 l 0 -200 z", 500, ""],
    ["θ", "m 250 -383 a 383 383 0 0 1 0 225 l 0 0 a 383 383 0 0 1 225 0 l 0 0 a 383 383 0 0 1 -225 0 l 0 0 z", 500, ""],
    ["α", "m 50 -350 l 0 300 l 100 0 l 0 -300 z m 150 -50 l 50 200 l 0 -50 z", 500, ""],
    ["β", "m 100 -300 l 300 -100 l 300 200 l 100 200 l 100 50 l 500 50", 600, ""],
    ["γ", "m 100 -250 l 400 0 l 0 250 l 100 0", 500, ""],
    ["δ", "m 50 -300 l 0 300 l 300 0 l 0 -300 z m 50 0 l 250 0", 500, ""],
    ["λ", "m 100 -250 l 0 500 l 0 -500 z m 150 -150 l 0 300", 500, ""],
    ["μ", "m 100 -250 l 0 500 l 100 0 l 0 -500 z", 400, ""],
    ["Σ", "m 50 -500 l 0 -200 l 500 0 l 0 200 l -500 0 z m 0 -200 l 500 0", 600, ""],
    ["Ω", "m 300 -300 a 300 300 0 1 0 0 0 a 300 300 0 1 0 0 0 z m 300 -300 l 0 300", 600, ""],
    ["√", "m 50 250 l 450 0 l 0 50 l 50 0 z m 50 -150 l 450 0 l 0 -50 l 50 0 z", 500, ""],
    ["∏", "m 100 -400 l 0 -100 l 400 0 l 0 100 z m 0 -100 l 400 0", 600, ""],
    ["∮", "m 0 -400 l 0 600 m 600 -400 l 600 600 m 500 -500 a 500 500 0 1 1 100 -499.999", 700, ""],
    ["∈", "m 400 -300 l 0 300 l 0 -50 l -250 0 l 0 -250", 450, ""],
    ["∉", "m 350 -250 l 0 300 l -150 0 l 0 -250 z m 0 -250 l -250 0 l 0 300", 600, ""],
    ["≡", "m 0 0 l 300 0 l 0 100 l 300 100 l 0 100 z m 0 300 l 300 0 l 0 500 l 300 500", 500, ""],
    ["≠", "m 50 -400 l 0 300 l 400 0 l 0 -300 z m 100 -350 l 350 150", 500, ""],
    ["≤", "m 250 -300 l 0 0 l 0 500 l 250 0 l 0 -500 z m 0 0 l 250 0", 500, ""],
    [">=", "m 0 -300 l 250 0 l 0 500 l -250 0 z m 250 0 l 0 -500", 500, ""],
    ["±", "m 0 -400 l 0 0 m 300 -400 l 300 0 m 0 100 l 300 100 m 0 350 l 300 350", 600, ""],
  ];

  symbols.forEach(s => {
    const code = s[0].charCodeAt(0).toString();
    glyphs[code] = { ha: s[2], xMin: 0, xMax: s[2], o: s[1] };
  });

  return glyphs;
}

// Load embedded font - cached for reuse
let cachedFont: unknown = null;

async function loadEmbeddedFont(): Promise<unknown> {
  if (cachedFont) return cachedFont;

  return new Promise((resolve, reject) => {
    const loader = new FontLoader();
    try {
      const font = loader.parse(BASE_FONT_DATA as any);
      cachedFont = font;
      resolve(font);
    } catch (e) {
      reject(e);
    }
  });
}

export function Crazy3DChaos({
  canvasRef,
  scrollY = 0,
  audioEnergy = 0,
  mathFormulas = [],
}: Props) {
  const controls = useCrazy3D(canvasRef);
  const [composerData, setComposerData] = useState<{
    composer: any;
    bloomPass: any;
    updateAudioEnergy: (e: number) => void;
    updateTime: (t: number) => void;
    updateGlitchIntensity: (i: number) => void;
  } | null>(null);

  // Ref to track rendered meshes for animation
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const originalPositions = useRef<THREE.Vector3[]>([]);
  const mixersRef = useRef<AnimationMixerRefs[]>([]);

  // Math formula meshes
  const formulaMeshesRef = useRef<THREE.Mesh[]>([]);
  const formulaBasePositions = useRef<THREE.Vector3[]>([]);

  useEffect(() => {
    if (!controls || !canvasRef.current) return;

    const { scene, camera, renderer, clock } = controls;

    // Clear existing
    meshesRef.current.forEach((m) => scene.remove(m));
    meshesRef.current = [];
    originalPositions.current = [];
    mixersRef.current.forEach((r) => r.mixer.stopAllAction());
    mixersRef.current = [];

    // === SETUP NEON LIGHTS (required for MeshStandardMaterial emissive) ===
    // Per threejs-materials skill: lit materials render black without lights or environment
    const ambientLight = new THREE.AmbientLight(0x404040, 0.5);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(5, 10, 5);
    scene.add(directionalLight);

    // === GRID FLOOR AT y = -5 ===
    const gridSize = 30;
    const gridDivisions = 10;
    const gridMaterial = createGridMaterial(0x4ecdc4);
    const gridHelper = new THREE.GridHelper(gridSize, gridDivisions, 0x4ecdc4, 0x4ecdc4);
    gridHelper.position.y = -5;
    // Override with neon grid material factory for consistent emissive glow
    gridHelper.material = gridMaterial as THREE.LineBasicMaterial;
    scene.add(gridHelper);

    // === PARALLOX LAYERS ===
    // Create 3 parallax layers: far (0.1s), mid (0.3s), near (0.5s) scroll response
    const layers = 3;
    const layerGroup = new THREE.Group();

    // Per-layer mixer durations (per threejs-animation skill: one mixer per animated root)
    const layerDurations = [4, 2, 1]; // seconds: far slow, mid medium, near fast

    for (let layerIdx = 0; layerIdx < layers; layerIdx++) {
      const group = new THREE.Group();
      group.userData.scrollSpeed = 0.1 + layerIdx * 0.2; // parallax factor
      scene.add(group);

      // Create AnimationMixer for this layer group (one mixer per animated root, reaches descendants)
      const mixer = new THREE.AnimationMixer(layerGroup);
      const actions: THREE.AnimationAction[] = [];

      // Per-layer animation tracks (keyframe data, no playback state — per skill)
      const duration = layerDurations[layerIdx];
      const bobTrack = new THREE.NumberKeyframeTrack(
        ".position[y]",
        [0, duration / 2, duration],
        [0, 0.4, 0]
      );
      bobTrack.setInterpolation(THREE.InterpolateSmooth);
      const spinTrack = new THREE.NumberKeyframeTrack(
        ".rotation[y]",
        [0, duration],
        [0, Math.PI * 2]
      );
      spinTrack.setInterpolation(THREE.InterpolateLinear);

      const clip = new THREE.AnimationClip(
        `layer${layerIdx}-bob-spin`,
        duration,
        [bobTrack, spinTrack]
      );
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopPingPong, 1);
      action.clampWhenFinished = true;
      action.play();
      actions.push(action);

      const mixerRefs: AnimationMixerRefs = { mixer, actions };
      mixersRef.current.push(mixerRefs);

      // Add floating cubes in this layer
      const cubeCount = 5;
      for (let i = 0; i < cubeCount; i++) {
        const geometry = new THREE.BoxGeometry(0.8, 0.8, 0.8);

        // Crazy color palette: neon cyberpunk
        const colors = [0xff6b6b, 0x4ecdc4, 0xffe66d, 0xff69b4, 0x98d8ff];
        const color = colors[(layerIdx * cubeCount + i) % colors.length];

        // Neon emissive material
        const material = new THREE.MeshStandardMaterial({
          color,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          emissive: color,
          emissiveIntensity: 1.5,
          wireframe: layerIdx === 0, // far layer is wireframe for subtle effect
        });

        const mesh = new THREE.Mesh(geometry, material);
        const angle = (i * 2.8 + layerIdx * 0.6) * Math.PI * 2;
        const radius = 3 + layerIdx * 2;
        mesh.position.set(
          Math.cos(angle) * radius + (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 2,
          Math.sin(angle) * radius + (Math.random() - 0.5) * 2
        );
        mesh.userData.basePos = mesh.position.clone();
        layerGroup.add(mesh);
        meshesRef.current.push(mesh);
        originalPositions.current.push(mesh.position.clone());
      }
    }

    // === SETUP POSTPROCESSING COMPOSER (with CA glitch) ===
    const canvas = canvasRef.current;
    const chaosData = createChaosComposer(renderer, canvas, scene, camera);
    setComposerData(chaosData);

    // === MATH FORMULAS MESHES ===
    const createFormulaMeshes = async () => {
      if (!mathFormulas || mathFormulas.length === 0) return;

      try {
        const font = await loadEmbeddedFont();

        mathFormulas.forEach((formula, i) => {
          const geometry = new TextGeometry(formula, {
            font: font as any,
            size: 1.5,
            depth: 0.15,
            curveSegments: 8,
            bevelEnabled: false,
          });

          // Center geometry using Box3.setFromObject
          const bbox = new THREE.Box3().setFromObject(geometry as any);
          const center = bbox.getCenter(new THREE.Vector3());
          geometry.translate(-center.x, -center.y, -center.z);

          // Neon emissive material
          const material = new THREE.MeshBasicMaterial({
            color: 0x00ff88,
            transparent: true,
            opacity: 0.7 + audioEnergy * 0.2,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });

          const mesh = new THREE.Mesh(geometry, material);

          // Position in spiral pattern
          const total = mathFormulas.length;
          const angle = (i / total) * Math.PI * 3;
          const radius = 4 + (i % 3) * 1.5;
          mesh.position.set(
            Math.cos(angle) * radius,
            (i % 2) * 2 - 1,
            Math.sin(angle) * radius
          );

          mesh.userData.basePos = mesh.position.clone();
          mesh.userData.formulaIndex = i;
          scene.add(mesh);
          formulaMeshesRef.current.push(mesh);
          formulaBasePositions.current.push(mesh.position.clone());
        });
      } catch (e) {
        console.error("Failed to create formula meshes:", e);
      }
    };

    createFormulaMeshes();

    // === ANIMATION LOOP ===
    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const now = performance.now();
      const elapsed = (now - startTime) * 0.001;
      const delta = clock.getDelta();

      // Parallax scroll effect
      const scrollFactor = scrollY / (window.innerHeight || 800);
      meshesRef.current.forEach((mesh, i) => {
        const group = (mesh.parent as THREE.Group) || (mesh.parent?.parent as THREE.Group);
        if (!group) return;

        // 3D parallax: objects higher up move slower
        const parallaxSpeed = group.userData.scrollSpeed || 0.1;
        const yFactor = (mesh.position.y + 5) / 10; // normalize Y
        const targetZ = originalPositions.current[i].z + scrollFactor * parallaxSpeed * yFactor * 3;
        const targetX = originalPositions.current[i].x + scrollFactor * parallaxSpeed * (Math.random() - 0.5) * 0.5;

        // Smooth lerp for buttery motion
        mesh.position.z += (targetZ - mesh.position.z) * 0.12;
        mesh.position.x += (targetX - mesh.position.x) * 0.08;

        // Opacity pulse with audio energy
        const baseOpacity = 0.6 + audioEnergy * 0.3;

        // Pulse emissive intensity with audio energy (1.5 to 3.5)
        const baseEmissiveIntensity = 1.5 + audioEnergy * 2;
        (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = baseEmissiveIntensity;

        // Opacity pulse with audio energy
        (mesh.material as THREE.MeshStandardMaterial).opacity = baseOpacity;
      });

      // Animate math formulas - floating, rotating, pulsing
      formulaMeshesRef.current.forEach((mesh, i) => {
        const basePos = formulaBasePositions.current[i];
        if (!basePos) return;

        // Floating bob with sin wave
        const bob = Math.sin(elapsed * 3 + i) * 0.3;
        mesh.position.y = basePos.y + bob;

        // Slow rotation
        mesh.rotation.x = elapsed * 0.1 + i * 0.1;
        mesh.rotation.y = elapsed * 0.15 + i * 0.05;
        mesh.rotation.z = elapsed * 0.05 + i * 0.2;

        // Scale with audio energy
        const energyScale = 1 + audioEnergy * 0.5;
        mesh.scale.setScalar(energyScale);

        // Pulse opacity with audio energy
        const material = mesh.material as THREE.MeshBasicMaterial;
        const baseOpacity = 0.6 + audioEnergy * 0.3;
        material.opacity = Math.max(0.4, Math.min(0.9, baseOpacity));
      });

      // Drive all layer mixers: audio energy modulates timeScale + effective weight
      mixersRef.current.forEach((r) => {
        r.mixer.update(delta);
        r.actions.forEach((action) => {
          // Audio energy makes animations faster (timeScale) and more intense (weight)
          action.timeScale = 1 + audioEnergy * 3;
          action.setEffectiveWeight(Math.max(0.4, 1 - audioEnergy * 0.4));
        });
      });

      // Update CA/glitch and bloom based on audio energy
      if (composerData) {
        composerData.updateAudioEnergy(audioEnergy);
        composerData.bloomPass.strength = 1.5 + audioEnergy * 2; // pulse bloom with voice
      }

      // Render with composer
      composerData?.composer.render();
    };
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      // Dispose lights and grid
      scene.remove(ambientLight);
      scene.remove(directionalLight);
      scene.remove(gridHelper);
      meshesRef.current.forEach((m) => {
        if (m.material && "dispose" in m.material) {
          m.material.dispose();
        }
      });
      formulaMeshesRef.current.forEach((m) => {
        if (m.geometry) m.geometry.dispose();
        if (m.material && "dispose" in m.material) {
          m.material.dispose();
        }
      });
    };
  }, [controls, scrollY, audioEnergy, canvasRef, composerData, mathFormulas]);

  return null; // No DOM output — all Three.js
}

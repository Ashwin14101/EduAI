/**
 * MathFormula3D: Renders mathematical formulas as 3D text using Three.js
 *
 * Features:
 * - Embedded minimal Helvetica font (no external dependencies)
 * - TextGeometry with neon emissive material
 * - Spiral positioning in 3D space
 * - Floating bob and slow rotation animations
 * - Pulse opacity synced with audio energy
 */
"use client";

import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";

/** Minimal embedded Helvetica-style font definition (typeface.json) */
const HELVETIKER_REGULAR = {
  globalFontFamily: "Helvetica",
  fontFamily: "Helvetica",
  fontName: "Helvetica-regular",
  fontRevision: "0",
  unitsPerEm: 1000,
  familyName: "Helvetica",
  styleName: "Regular",
  ascender: 750,
  descender: -250,
  boundingBox: { xMin: -166, yMin: -225, xMax: 1525, yMax: 963 },
  originShift: { x: 0, y: 0 },
  underline: { thickness: 50, position: -100 },
  strikethrough: { thickness: 50, position: 300 },
  overline: { thickness: 50, position: 750 },
  glyphs: {
    " ": { ha: 500, xMin: 0, xMax: 500, o: "m 0 -500 l 0 -150 l 250 -150 l 250 150 l 0 150 z" }, // Space character
    "?": { ha: 500, xMin: 0, xMax: 500, o: "m 0 -500 l 0 -150 l 250 -150 l 250 150 l 0 150 z" },
  },
};

// Extended font definition with basic glyphs for mathematical symbols
const MATH_FONT_DATA = {
  globalFontFamily: "Helvetica",
  fontFamily: "Helvetica",
  fontName: "Helvetica-regular",
  fontRevision: "0",
  unitsPerEm: 1000,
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

function generateMathGlyphs() {
  const glyphs: Record<string, { ha: number; xMin: number; xMax: number; o: string }> = {};

  // Basic ASCII characters
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,;:!?()[]{}\" -=".split("").forEach((c, i) => {
    const code = c.charCodeAt(0).toString();
    glyphs[code] = {
      ha: 500,
      xMin: 0,
      xMax: 500,
      o: "m 0 -500 l 0 -100 l 480 -100 l 480 100 l 0 100 z",
    };
  });

  // Mathematical symbols
  const symbols = [
    { char: "+", ha: 500, o: "m 250 0 l -250 0 l 0 -250 l 0 -500 l 250 -500 l 250 -250 l 500 -250 l 500 0 z" },
    { char: "-", ha: 350, o: "m 0 0 l 350 0" },
    { char: "=", ha: 350, o: "m 0 0 l 350 0 l 0 150 l 350 150 l 0 150 z" },
    { char: "×", ha: 500, o: "m 250 -50 l -250 0 l 0 50 l 250 0 z m 0 150 l -250 0 l 0 -50 l 250 0 z" },
    { char: "÷", ha: 500, o: "m 0 -300 l 0 0 m 250 -300 l 250 0 m 0 250 l 0 550 m 250 250 l 250 550" },
    { char: "∑", ha: 700, o: "m 50 -500 l 0 -200 l 650 0 l 0 200 l -650 0 z m 0 -200 l 650 0" },
    { char: "∫", ha: 700, o: "m 0 -500 l 0 600 m 600 -500 l 600 600" },
    { char: "∂", ha: 600, o: "m 100 -300 l 100 200 l 500 0 l 500 -200 z" },
    { char: "∞", ha: 600, o: "m 300 -300 a 300 300 0 1 0 599.999 0 a 300 300 0 1 0 -600 0 z" },
    { char: "π", ha: 500, o: "m 50 -350 l 0 50 l 50 0 l 0 -50 z m 150 -350 l 0 200 l 50 0 l 0 -200 z" },
    { char: "θ", ha: 500, o: "m 250 -383 a 383 383 0 0 1 0 225 l 0 0 a 383 383 0 0 1 225 0 l 0 0 a 383 383 0 0 1 -225 0 l 0 0 z" },
    { char: "α", ha: 500, o: "m 50 -350 l 0 300 l 100 0 l 0 -300 z m 150 -50 l 50 200 l 0 -50 z" },
    { char: "β", ha: 600, o: "m 100 -300 l 300 -100 l 300 200 l 100 200 l 100 50 l 500 50" },
    { char: "γ", ha: 500, o: "m 100 -250 l 400 0 l 0 250 l 100 0" },
    { char: "δ", ha: 500, o: "m 50 -300 l 0 300 l 300 0 l 0 -300 z m 50 0 l 250 0" },
    { char: "λ", ha: 500, o: "m 100 -250 l 0 500 l 0 -500 z m 150 -150 l 0 300" },
    { char: "μ", ha: 400, o: "m 100 -250 l 0 500 l 100 0 l 0 -500 z" },
    { char: "Σ", ha: 600, o: "m 50 -500 l 0 -200 l 500 0 l 0 200 l -500 0 z m 0 -200 l 500 0" },
    { char: "Ω", ha: 600, o: "m 300 -300 a 300 300 0 1 0 0 0 a 300 300 0 1 0 0 0 z m 300 -300 l 0 300" },
    { char: "√", ha: 500, o: "m 50 250 l 450 0 l 0 50 l 50 0 z m 50 -150 l 450 0 l 0 -50 l 50 0 z" },
    { char: "∏", ha: 600, o: "m 100 -400 l 0 -100 l 400 0 l 0 100 z m 0 -100 l 400 0" },
    { char: "∮", ha: 700, o: "m 0 -400 l 0 600 m 600 -400 l 600 600 m 500 -500 a 500 500 0 1 1 100 -499.999" },
    { char: "∈", ha: 450, o: "m 400 -300 l 0 300 l 0 -50 l -250 0 l 0 -250" },
    { char: "∉", ha: 600, o: "m 350 -250 l 0 300 l -150 0 l 0 -250 z m 0 -250 l -250 0 l 0 300" },
    { char: "≡", ha: 500, o: "m 0 0 l 300 0 l 0 100 l 300 100 l 0 100 z m 0 300 l 300 0 l 0 500 l 300 500" },
    { char: "≠", ha: 500, o: "m 50 -400 l 0 300 l 400 0 l 0 -300 z m 100 -350 l 350 150" },
    { char: "≤", ha: 500, o: "m 250 -300 l 0 0 l 0 500 l 250 0 l 0 -500 z m 0 0 l 250 0" },
    { char: "≥", ha: 500, o: "m 0 -300 l 250 0 l 0 500 l -250 0 z m 250 0 l 0 -500" },
    { char: "±", ha: 600, o: "m 0 -400 l 0 0 m 300 -400 l 300 0 m 0 100 l 300 100 m 0 350 l 300 350" },
    { char: "√", ha: 500, o: "m 50 250 l 450 0 l 0 50 l 50 0 z m 50 -150 l 450 0 l 0 -50 l 50 0 z" },
  ];

  symbols.forEach(s => {
    const code = s.char.charCodeAt(0);
    glyphs[code] = { ha: s.ha, xMin: 0, xMax: s.ha, o: s.o };
  });

  return glyphs;
}

// Create font from embedded data
let cachedFont: unknown | null = null;

export function loadEmbeddedFont(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (cachedFont) return resolve(cachedFont);

    const loader = new FontLoader();
    try {
      cachedFont = loader.parse(MATH_FONT_DATA as any);
      resolve(cachedFont);
    } catch (e) {
      reject(e);
    }
  });
}

export interface MathFormula3DProps {
  formulas: string[];
  audioEnergy?: number;
  containerRef?: RefObject<THREE.Scene>;
}

/**
 * Creates a mesh with 3D text for a formula
 */
export function createFormulaMesh(formula: string, font: any, index: number, total: number): THREE.Mesh {
  const geometry = new TextGeometry(formula, {
    font: font,
    size: 1.5,
    depth: 0.15,
    curveSegments: 8,
    bevelEnabled: false,
  });

  // Center the geometry
  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox as THREE.Box3;
  const center = new THREE.Vector3();
  bbox.getCenter(center);
  geometry.translate(-center.x, -center.y, -center.z);

  // Neon emissive material
  const material = new THREE.MeshBasicMaterial({
    color: 0x00ff88,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }) as THREE.MeshBasicMaterial & { userData?: Record<string, unknown> };

  material.userData = { isFormulaMaterial: true };

  const mesh = new THREE.Mesh(geometry, material);

  // Position in a spiral pattern
  const angle = (index / total) * Math.PI * 3;
  const radius = 3 + (index % 4) * 1.5;
  const height = (index % 2) * 2.5 - 2.5;

  mesh.position.set(
    Math.cos(angle) * radius + Math.sin(index * 0.7) * 0.5,
    height + Math.sin(index * 0.5) * 0.5,
    Math.sin(angle) * radius
  );

  // Store base position for animation
  mesh.userData.basePos = mesh.position.clone();
  mesh.userData.baseAngle = angle;
  mesh.userData.index = index;

  return mesh;
}

/**
 * Hook to create and manage math formula 3D meshes
 */
export function useMathFormulas(
  formulas: string[],
  audioEnergy: number,
  scene: THREE.Scene | null,
  enabled: boolean = true
) {
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const clockRef = useRef(new THREE.Clock());
  const fontRef = useRef<unknown | null>(null);
  const loadedRef = useRef(false);

  useEffect(() => {
    if (!enabled || !scene || formulas.length === 0) return;

    const loadAndCreate = async () => {
      if (!loadedRef.current) {
        try {
          fontRef.current = await loadEmbeddedFont();
          loadedRef.current = true;
        } catch (e) {
          console.error("Failed to load embedded font:", e);
          return;
        }
      }

      const font = fontRef.current! as any;
      if (!font) return;

      // Remove old meshes
      meshesRef.current.forEach((m) => {
        scene.remove(m);
        m.geometry.dispose();
        if (m.material && "dispose" in m.material) {
          (m.material as THREE.Material).dispose();
        }
      });
      meshesRef.current = [];

      // Create new meshes for each formula
      formulas.forEach((formula, i) => {
        if (!scene) return;
        const mesh = createFormulaMesh(formula, font, i, formulas.length);
        scene.add(mesh);
        meshesRef.current.push(mesh);
      });
    };

    loadAndCreate();

    return () => {
      // Cleanup on unmount
      meshesRef.current.forEach((m) => {
        scene.remove(m);
        m.geometry.dispose();
        if (m.material && "dispose" in m.material) {
          (m.material as THREE.Material).dispose();
        }
      });
      meshesRef.current = [];
    };
  }, [scene, formulas, enabled]);

  // Animation update function (call this from your animation loop)
  function updateFormulas(elapsed: number, audioEnergy: number, delta: number) {
    meshesRef.current.forEach((mesh) => {
      const i = mesh.userData.index as number;
      const basePos = mesh.userData.basePos as THREE.Vector3;

      // Floating bob with sin wave
      const bob = Math.sin(elapsed * 3 + i) * 0.3;
      mesh.position.y = basePos.y + bob;

      // Slow rotation
      mesh.rotation.x = elapsed * 0.1 + i * 0.1;
      mesh.rotation.y = elapsed * 0.15 + i * 0.05;
      mesh.rotation.z = elapsed * 0.05 + i * 0.2;

      // Pulse with audio energy
      const energyScale = 1 + audioEnergy * 0.5;
      mesh.scale.setScalar(energyScale);

      // Update opacity based on audio energy
      const material = mesh.material as THREE.MeshBasicMaterial;
      if (material) {
        const baseOpacity = 0.6 + audioEnergy * 0.4;
        material.opacity = Math.max(0.3, Math.min(0.9, baseOpacity));
      }
    });
  }

  return { meshesRef, updateFormulas };
}

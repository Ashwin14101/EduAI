/**
 * Advanced3DVisuals: Next-level 3D visualizations for EduAI
 * - Volumetric light scattering (god rays)
 * - Dynamic particle fields with math-driven motion
 * - Shader-based math formula rendering
 * - Reactive audio-visual synchronization
 * - Holographic grid with scanlines
 * - Floating geometric primitives with physics
 */
"use client";

import React, { useEffect, useRef, useState, Suspense, lazy } from "react";
import * as THREE from "three";
import { useCrazy3D } from "@/hooks/useCrazy3D";

// ============================================================================
// SHADER MATERIALS
// ============================================================================

// Holographic scanline shader for grid
const holographicGridVertexShader = `
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  uniform float time;
  uniform float scrollY;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const holographicGridFragmentShader = `
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  uniform float time;
  uniform float scrollY;
  uniform float audioEnergy;
  uniform vec3 gridColor;

  #define PI 3.14159265359

  float grid(vec2 uv, float thickness) {
    uv *= 10.0;
    vec2 grid = abs(fract(uv - 0.5) - 0.5) / fwidth(uv);
    float line = min(grid.x, grid.y);
    return 1.0 - smoothstep(0.0, thickness, line);
  }

  void main() {
    // Scroll-based movement
    vec2 movedUv = vUv + vec2(0.0, scrollY * 0.001);

    // Base grid
    float g = grid(movedUv, 0.02);

    // Scanlines
    float scanline = sin(vWorldPosition.y * 20.0 + time * 5.0) * 0.5 + 0.5;
    scanline = pow(scanline, 3.0);

    // Audio-reactive pulsing
    float pulse = 1.0 + audioEnergy * 0.5 * sin(time * 3.0);

    // Combine
    float intensity = g * scanline * pulse * (0.3 + audioEnergy * 0.7);

    // Color with fresnel effect
    float fresnel = 1.0 - dot(normalize(vWorldPosition), vec3(0.0, 1.0, 0.0));
    fresnel = pow(fresnel, 2.0);

    vec3 color = gridColor * (0.5 + fresnel * 0.5) * intensity;

    gl_FragColor = vec4(color, intensity * 0.5);
  }
`;

// Math formula shader for GPU-rendered text
const mathFormulaVertexShader = `
  attribute float formulaIndex;
  attribute vec3 basePosition;
  varying vec2 vUv;
  varying float vFormulaIndex;
  varying vec3 vBasePosition;
  uniform float time;
  uniform float audioEnergy;

  void main() {
    vUv = uv;
    vFormulaIndex = formulaIndex;
    vBasePosition = basePosition;

    vec3 pos = position;

    // Floating animation
    pos.y += sin(time * 2.0 + formulaIndex * 1.5) * 0.3;
    pos.x += sin(time * 1.5 + formulaIndex * 2.0) * 0.2;
    pos.z += cos(time * 1.0 + formulaIndex * 1.0) * 0.15;

    // Audio-reactive scaling
    float scale = 1.0 + audioEnergy * 0.4;
    pos *= scale;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const mathFormulaFragmentShader = `
  varying vec2 vUv;
  varying float vFormulaIndex;
  varying vec3 vBasePosition;
  uniform float time;
  uniform float audioEnergy;
  uniform vec3 formulaColor;

  float sdText(vec2 p, float index) {
    // Simplified signed distance for formula-like shapes
    float f = 0.0;
    p *= 5.0;

    // Create formula-like patterns based on index
    if (mod(index, 5.0) < 1.0) {
      // Integral-like
      f = length(p - vec2(0.0, sin(p.x * 3.0) * 0.5)) - 0.1;
    } else if (mod(index, 5.0) < 2.0) {
      // Summation-like
      f = abs(p.y) - 0.05 + abs(sin(p.x * 4.0)) * 0.1;
    } else if (mod(index, 5.0) < 3.0) {
      // Fraction-like
      f = abs(p.y - 0.3) - 0.05;
      f = min(f, abs(p.y + 0.3) - 0.05);
    } else if (mod(index, 5.0) < 4.0) {
      // Derivative-like
      f = abs(p.y - sin(p.x * 2.0) * 0.2) - 0.03;
    } else {
      // Greek letter-like
      f = length(p) - 0.3;
      f = min(f, abs(p.x) - 0.05 + abs(p.y) * 2.0);
    }

    return f;
  }

  void main() {
    // Signed distance field for formula shape
    float dist = sdText(vUv - 0.5, vFormulaIndex);

    // Glow effect
    float glow = 1.0 - smoothstep(0.0, 0.05, abs(dist));

    // Audio-reactive pulsing
    float pulse = 1.0 + audioEnergy * 0.3 * sin(time * 4.0 + vFormulaIndex);

    // Fresnel-like edge highlight
    float edge = pow(1.0 - abs(vUv.x - 0.5) * 2.0, 2.0) * pow(1.0 - abs(vUv.y - 0.5) * 2.0, 2.0);

    vec3 color = formulaColor * (0.7 + edge * 0.3) * glow * pulse;
    float alpha = glow * (0.5 + audioEnergy * 0.5) * pulse;

    gl_FragColor = vec4(color, alpha);
  }
`;

// Volumetric light scattering (god rays) shader
const godRaysVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const godRaysFragmentShader = `
  varying vec2 vUv;
  uniform float time;
  uniform float audioEnergy;
  uniform vec3 lightColor;
  uniform vec3 lightPosition;
  uniform sampler2D depthMap;
  uniform vec2 resolution;

  #define NUM_SAMPLES 32
  #define PI 3.14159265359

  void main() {
    vec2 uv = vUv;
    vec2 center = vec2(0.5, 0.5); // Light position in screen space

    vec2 delta = (center - uv) / float(NUM_SAMPLES) * 0.5;
    float density = 0.0;
    float decay = 0.95;
    float weight = 1.0;

    for (int i = 0; i < NUM_SAMPLES; i++) {
      uv += delta;
      float depth = texture2D(depthMap, uv).r;
      density += depth * weight;
      weight *= decay;
    }

    density *= 0.1;
    density *= 1.0 + audioEnergy * 0.5;

    // Color with radial falloff
    float dist = length(vUv - center);
    float falloff = 1.0 - smoothstep(0.0, 0.8, dist);

    vec3 color = lightColor * density * falloff * (0.5 + audioEnergy * 0.5);

    gl_FragColor = vec4(color, density * falloff);
  }
`;

// ============================================================================
// MATERIAL FACTORIES
// ============================================================================

export function createHolographicGridMaterial(
  color: number = 0x4ecdc4,
  time: number = 0,
  scrollY: number = 0,
  audioEnergy: number = 0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: holographicGridVertexShader,
    fragmentShader: holographicGridFragmentShader,
    uniforms: {
      time: { value: time },
      scrollY: { value: scrollY },
      audioEnergy: { value: audioEnergy },
      gridColor: { value: new THREE.Color(color) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createMathFormulaMaterial(
  time: number = 0,
  audioEnergy: number = 0,
  color: number = 0x00ff88
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: mathFormulaVertexShader,
    fragmentShader: mathFormulaFragmentShader,
    uniforms: {
      time: { value: time },
      audioEnergy: { value: audioEnergy },
      formulaColor: { value: new THREE.Color(color) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function createGodRaysMaterial(
  time: number = 0,
  audioEnergy: number = 0,
  lightColor: number = 0xff6b6b,
  lightPosition: THREE.Vector3 = new THREE.Vector3(0, 5, 0)
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: godRaysVertexShader,
    fragmentShader: godRaysFragmentShader,
    uniforms: {
      time: { value: time },
      audioEnergy: { value: audioEnergy },
      lightColor: { value: new THREE.Color(lightColor) },
      lightPosition: { value: lightPosition },
      resolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

// ============================================================================
// PARTICLE FIELD SYSTEM
// ============================================================================

export function createMathParticleField(
  count: number = 5000,
  color: number = 0x4ecdc4
): THREE.Points {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const velocities = new Float32Array(count * 3);
  const formulaTypes = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // Spherical distribution with density variation
    const radius = 5 + Math.random() * 15;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i3 + 2] = radius * Math.cos(phi);

    sizes[i] = 0.5 + Math.random() * 2;
    velocities[i3] = (Math.random() - 0.5) * 0.01;
    velocities[i3 + 1] = (Math.random() - 0.5) * 0.01;
    velocities[i3 + 2] = (Math.random() - 0.5) * 0.01;
    formulaTypes[i] = Math.floor(Math.random() * 5);
    phases[i] = Math.random() * Math.PI * 2;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("velocity", new THREE.BufferAttribute(velocities, 3));
  geometry.setAttribute("formulaType", new THREE.BufferAttribute(formulaTypes, 1));
  geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));

  const material = new THREE.PointsMaterial({
    color,
    size: 1,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexColors: false,
  });

  return new THREE.Points(geometry, material);
}

// Particle vertex shader for GPU animation
const particleVertexShader = `
  attribute float size;
  attribute vec3 velocity;
  attribute float formulaType;
  attribute float phase;

  varying float vFormulaType;
  varying float vPhase;
  varying float vSize;

  uniform float time;
  uniform float audioEnergy;
  uniform float scrollY;

  void main() {
    vFormulaType = formulaType;
    vPhase = phase;
    vSize = size;

    vec3 pos = position;

    // Velocity-based movement
    pos += velocity * time * 10.0;

    // Orbital motion around center
    float orbitalSpeed = 0.1 + formulaType * 0.05;
    float orbitalRadius = length(pos.xz);
    float angle = atan(pos.z, pos.x) + time * orbitalSpeed;
    pos.x = cos(angle) * orbitalRadius;
    pos.z = sin(angle) * orbitalRadius;

    // Vertical bobbing
    pos.y += sin(time * 2.0 + phase) * 0.5;

    // Audio-reactive expansion
    float expansion = 1.0 + audioEnergy * 0.3;
    pos *= expansion;

    // Scroll parallax
    pos.z += scrollY * 0.001;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = size * (300.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const particleFragmentShader = `
  varying float vFormulaType;
  varying float vPhase;
  varying float vSize;

  uniform float time;
  uniform float audioEnergy;
  uniform vec3 particleColor;

  void main() {
    // Circular particle with soft edge
    vec2 center = gl_PointCoord - 0.5;
    float dist = length(center);

    // Soft circle with formula-type variation
    float alpha = 1.0 - smoothstep(0.0, 0.5, dist);

    // Formula-type color variation
    vec3 color = particleColor;
    if (mod(vFormulaType, 5.0) < 1.0) color = mix(color, vec3(1.0, 0.4, 0.4), 0.5);
    else if (mod(vFormulaType, 5.0) < 2.0) color = mix(color, vec3(0.4, 1.0, 0.4), 0.5);
    else if (mod(vFormulaType, 5.0) < 3.0) color = mix(color, vec3(0.4, 0.4, 1.0), 0.5);
    else if (mod(vFormulaType, 5.0) < 4.0) color = mix(color, vec3(1.0, 1.0, 0.4), 0.5);
    else color = mix(color, vec3(1.0, 0.4, 1.0), 0.5);

    // Pulsing
    float pulse = 1.0 + audioEnergy * 0.3 * sin(time * 3.0 + vPhase);
    alpha *= pulse;

    // Audio-reactive brightness
    float brightness = 0.5 + audioEnergy * 0.5;

    gl_FragColor = vec4(color * brightness, alpha * 0.6);
  }
`;

export function createAdvancedParticleField(
  count: number = 8000,
  color: number = 0x4ecdc4
): THREE.Points {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const velocities = new Float32Array(count * 3);
  const formulaTypes = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;

    // Torus distribution for more interesting shape
    const R = 8 + Math.random() * 6; // Major radius
    const r = 1 + Math.random() * 2; // Minor radius
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 2;

    positions[i3] = (R + r * Math.cos(phi)) * Math.cos(theta);
    positions[i3 + 1] = r * Math.sin(phi) + (Math.random() - 0.5) * 2;
    positions[i3 + 2] = (R + r * Math.cos(phi)) * Math.sin(theta);

    sizes[i] = 0.8 + Math.random() * 1.5;
    velocities[i3] = (Math.random() - 0.5) * 0.005;
    velocities[i3 + 1] = (Math.random() - 0.5) * 0.005;
    velocities[i3 + 2] = (Math.random() - 0.5) * 0.005;
    formulaTypes[i] = Math.floor(Math.random() * 5);
    phases[i] = Math.random() * Math.PI * 2;
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("velocity", new THREE.BufferAttribute(velocities, 3));
  geometry.setAttribute("formulaType", new THREE.BufferAttribute(formulaTypes, 1));
  geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: particleVertexShader,
    fragmentShader: particleFragmentShader,
    uniforms: {
      time: { value: 0 },
      audioEnergy: { value: 0 },
      scrollY: { value: 0 },
      particleColor: { value: new THREE.Color(color) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexColors: false,
  });

  return new THREE.Points(geometry, material);
}

// ============================================================================
// GEOMETRIC PRIMITIVES WITH PHYSICS
// ============================================================================

interface PhysicsObject {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  mass: number;
}

export function createPhysicsPrimitives(
  scene: THREE.Scene,
  count: number = 20
): PhysicsObject[] {
  const objects: PhysicsObject[] = [];
  const geometries = [
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.SphereGeometry(0.3, 16, 16),
    new THREE.OctahedronGeometry(0.4, 0),
    new THREE.TetrahedronGeometry(0.4, 0),
    new THREE.IcosahedronGeometry(0.35, 0),
  ];

  const colors = [0xff6b6b, 0x4ecdc4, 0xffe66d, 0xff69b4, 0x98d8ff, 0x00ff88, 0xff8800];

  for (let i = 0; i < count; i++) {
    const geometry = geometries[Math.floor(Math.random() * geometries.length)];
    const color = colors[Math.floor(Math.random() * colors.length)];

    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.5,
      metalness: 0.3,
      roughness: 0.4,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
    });

    const mesh = new THREE.Mesh(geometry, material);

    // Random initial position in a sphere
    const radius = 3 + Math.random() * 5;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);

    mesh.position.set(
      radius * Math.sin(phi) * Math.cos(theta),
      (Math.random() - 0.5) * 4,
      radius * Math.sin(phi) * Math.sin(theta)
    );

    mesh.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );

    const obj: PhysicsObject = {
      mesh,
      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.02
      ),
      angularVelocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.01,
        (Math.random() - 0.5) * 0.01,
        (Math.random() - 0.5) * 0.01
      ),
      mass: 0.5 + Math.random() * 1.5,
    };

    scene.add(mesh);
    objects.push(obj);
  }

  return objects;
}

export function updatePhysicsObjects(
  objects: PhysicsObject[],
  delta: number,
  audioEnergy: number,
  bounds: number = 15
) {
  objects.forEach(obj => {
    const { mesh, velocity, angularVelocity, mass } = obj;

    // Apply velocity
    mesh.position.addScaledVector(velocity, delta * 60);

    // Apply rotation
    mesh.rotation.x += angularVelocity.x * delta * 60;
    mesh.rotation.y += angularVelocity.y * delta * 60;
    mesh.rotation.z += angularVelocity.z * delta * 60;

    // Gravity-like pull to center
    const toCenter = new THREE.Vector3().subVectors(new THREE.Vector3(0, 0, 0), mesh.position);
    const dist = toCenter.length();
    if (dist > 0.1) {
      const force = toCenter.normalize().multiplyScalar(0.001 / mass);
      velocity.add(force);
    }

    // Audio-reactive velocity boost
    velocity.multiplyScalar(1 + audioEnergy * 0.1);

    // Boundary collision (soft)
    if (dist > bounds) {
      const bounce = toCenter.normalize().multiplyScalar(-0.02);
      velocity.add(bounce);
      velocity.multiplyScalar(0.8);
    }

    // Damping
    velocity.multiplyScalar(0.995);

    // Emissive pulse with audio
    const mat = mesh.material as THREE.MeshStandardMaterial;
    mat.emissiveIntensity = 0.5 + audioEnergy * 1.5;
  });
}

// ============================================================================
// MAIN ADVANCED 3D VISUALS COMPONENT
// ============================================================================

interface Advanced3DVisualsProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  scrollY?: number;
  audioEnergy?: number;
  mathFormulas?: string[];
  intensity?: "low" | "medium" | "high" | "insane";
}

export function Advanced3DVisuals({
  canvasRef,
  scrollY = 0,
  audioEnergy = 0,
  mathFormulas = [],
  intensity = "high",
}: Advanced3DVisualsProps) {
  const controls = useCrazy3D(canvasRef);
  const [initialized, setInitialized] = useState(false);

  const particleFieldRef = useRef<THREE.Points | null>(null);
  const holographicGridRef = useRef<THREE.Mesh | null>(null);
  const physicsObjectsRef = useRef<PhysicsObject[]>([]);
  const godRaysMeshRef = useRef<THREE.Mesh | null>(null);
  const formulaMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const particleMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const holographicMaterialRef = useRef<THREE.ShaderMaterial | null>(null);
  const godRaysMaterialRef = useRef<THREE.ShaderMaterial | null>(null);

  useEffect(() => {
    if (!controls || !canvasRef.current || initialized) return;

    const { scene, camera, renderer, clock } = controls;

    // === LIGHTING SETUP ===
    const ambientLight = new THREE.AmbientLight(0x222233, 0.3);
    scene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.5);
    mainLight.position.set(10, 15, 10);
    mainLight.castShadow = true;
    scene.add(mainLight);

    const rimLight1 = new THREE.DirectionalLight(0xff6b6b, 0.5);
    rimLight1.position.set(-10, 5, -10);
    scene.add(rimLight1);

    const rimLight2 = new THREE.DirectionalLight(0x4ecdc4, 0.5);
    rimLight2.position.set(10, 5, -10);
    scene.add(rimLight2);

    const pointLight = new THREE.PointLight(0x00ff88, 1, 30);
    pointLight.position.set(0, 5, 0);
    scene.add(pointLight);

    // === HOLOGRAPHIC GRID FLOOR ===
    const gridGeometry = new THREE.PlaneGeometry(60, 60, 60, 60);
    const holographicMaterial = createHolographicGridMaterial(0x4ecdc4, 0, scrollY, audioEnergy);
    holographicMaterialRef.current = holographicMaterial;

    const gridMesh = new THREE.Mesh(gridGeometry, holographicMaterial);
    gridMesh.rotation.x = -Math.PI / 2;
    gridMesh.position.y = -5;
    scene.add(gridMesh);
    holographicGridRef.current = gridMesh;

    // === ADVANCED PARTICLE FIELD ===
    const particleField = createAdvancedParticleField(
      intensity === "insane" ? 15000 : intensity === "high" ? 8000 : 4000,
      0x4ecdc4
    );
    particleMaterialRef.current = particleField.material as THREE.ShaderMaterial;
    scene.add(particleField);
    particleFieldRef.current = particleField;

    // === PHYSICS PRIMITIVES ===
    const physicsObjects = createPhysicsPrimitives(scene, intensity === "insane" ? 30 : 15);
    physicsObjectsRef.current = physicsObjects;

    // === GOD RAYS (volumetric light) ===
    const godRaysGeometry = new THREE.PlaneGeometry(80, 80);
    const godRaysMaterial = createGodRaysMaterial(0, audioEnergy, 0xff6b6b, new THREE.Vector3(0, 10, 0));
    godRaysMaterialRef.current = godRaysMaterial;

    const godRaysMesh = new THREE.Mesh(godRaysGeometry, godRaysMaterial);
    godRaysMesh.position.set(0, 15, 0);
    godRaysMesh.rotation.x = -Math.PI / 2;
    scene.add(godRaysMesh);
    godRaysMeshRef.current = godRaysMesh;

    // === FORMULA MATERIAL (for future GPU text) ===
    const formulaMaterial = createMathFormulaMaterial(0, audioEnergy, 0x00ff88);
    formulaMaterialRef.current = formulaMaterial;

    // === FOG ===
    scene.fog = new THREE.FogExp2(0x020205, 0.015);

    setInitialized(true);

    // === ANIMATION LOOP ===
    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const now = performance.now();
      const elapsed = (now - startTime) * 0.001;
      const delta = clock.getDelta();

      // Update uniforms
      const time = elapsed;

      // Holographic grid
      if (holographicMaterialRef.current) {
        holographicMaterialRef.current.uniforms.time.value = time;
        holographicMaterialRef.current.uniforms.scrollY.value = scrollY;
        holographicMaterialRef.current.uniforms.audioEnergy.value = audioEnergy;
      }

      // Particle field
      if (particleMaterialRef.current) {
        particleMaterialRef.current.uniforms.time.value = time;
        particleMaterialRef.current.uniforms.audioEnergy.value = audioEnergy;
        particleMaterialRef.current.uniforms.scrollY.value = scrollY;
      }

      // Formula material
      if (formulaMaterialRef.current) {
        formulaMaterialRef.current.uniforms.time.value = time;
        formulaMaterialRef.current.uniforms.audioEnergy.value = audioEnergy;
      }

      // God rays
      if (godRaysMaterialRef.current) {
        godRaysMaterialRef.current.uniforms.time.value = time;
        godRaysMaterialRef.current.uniforms.audioEnergy.value = audioEnergy;
        // Update light position for god rays
        const lightPos = new THREE.Vector3(
          Math.sin(time * 0.5) * 5,
          10 + Math.sin(time * 0.3) * 2,
          Math.cos(time * 0.5) * 5
        );
        godRaysMaterialRef.current.uniforms.lightPosition.value = lightPos;
        // Move god rays mesh
        if (godRaysMeshRef.current) {
          godRaysMeshRef.current.position.copy(lightPos);
          godRaysMeshRef.current.position.y += 5;
        }
      }

      // Physics objects
      updatePhysicsObjects(physicsObjectsRef.current, delta, audioEnergy);

      // Point light animation
      pointLight.position.set(
        Math.sin(time * 0.7) * 8,
        5 + Math.sin(time * 0.5) * 3,
        Math.cos(time * 0.7) * 8
      );
      pointLight.intensity = 1 + audioEnergy * 2;

      // Rim lights pulse
      rimLight1.intensity = 0.5 + audioEnergy * 0.5;
      rimLight2.intensity = 0.5 + audioEnergy * 0.5;

      // Camera subtle movement
      camera.position.x = Math.sin(time * 0.1) * 0.5;
      camera.position.y = 2 + Math.sin(time * 0.15) * 0.3;
      camera.position.z = 8 + Math.cos(time * 0.1) * 0.5;
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationId);

      // Cleanup
      scene.remove(ambientLight);
      scene.remove(mainLight);
      scene.remove(rimLight1);
      scene.remove(rimLight2);
      scene.remove(pointLight);

      if (holographicGridRef.current) {
        scene.remove(holographicGridRef.current);
        holographicGridRef.current.geometry.dispose();
        (holographicGridRef.current.material as THREE.Material).dispose();
      }

      if (particleFieldRef.current) {
        scene.remove(particleFieldRef.current);
        particleFieldRef.current.geometry.dispose();
        (particleFieldRef.current.material as THREE.Material).dispose();
      }

      physicsObjectsRef.current.forEach(obj => {
        scene.remove(obj.mesh);
        obj.mesh.geometry.dispose();
        (obj.mesh.material as THREE.Material).dispose();
      });

      if (godRaysMeshRef.current) {
        scene.remove(godRaysMeshRef.current);
        godRaysMeshRef.current.geometry.dispose();
        (godRaysMeshRef.current.material as THREE.Material).dispose();
      }
    };
  }, [controls, canvasRef, scrollY, audioEnergy, intensity]);

  return null; // All Three.js rendering
}

// ============================================================================
// LAZY LOADER FOR PERFORMANCE
// ============================================================================

const LazyAdvanced3DVisuals = lazy(() =>
  import("./Advanced3DVisuals").then(mod => ({ default: mod.Advanced3DVisuals }))
);

export function Advanced3DVisualsWrapper(props: Advanced3DVisualsProps) {
  return (
    <Suspense fallback={null}>
      <LazyAdvanced3DVisuals {...props} />
    </Suspense>
  );
}
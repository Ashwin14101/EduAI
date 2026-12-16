/**
 * TutorCharacter3D: animated stylized 3D tutor (swept dark hair, dark-framed glasses,
 * light-blue shirt, dark tie, arms crossed).
 *
 * Built from Three.js primitives, so it needs no model file. Motion:
 * - idle: breathing, a slow head sway, and blinking
 * - speaking: the mouth opens with the audio energy (mouthEnergyRef), brows lift, head nods
 * - listening: the head tilts toward the student
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { GlbAvatar, loadGlbAvatar } from "./glbAvatar";
import * as THREE from "three";

export interface TutorCharacter3DProps {
  mouthEnergyRef: React.MutableRefObject<number>;
  isSpeaking: boolean;
  isListening: boolean;
  /** Optional designed avatar (.glb). Defaults to NEXT_PUBLIC_AVATAR_URL; the built-in figure is used if unset or if loading fails. */
  avatarUrl?: string;
  /** Kept for call-site compatibility; the character's look is fixed. */
  seed?: string;
  /** Optional persona-driven avatar config (from backend EducatorPersona.avatar_config) */
  avatarConfig?: {
    skin_tone?: string;
    hair_color?: string;
    hair_style?: string;
    attire?: string;
    glasses?: boolean;
    glasses_style?: string;
  };
}

const COLORS = {
  skin: 0xf0b48f,
  skinShade: 0xd9967a,
  hair: 0x2b1d16,
  frame: 0x1f2a3d,
  iris: 0x6e4a2c,
  shirt: 0xc4d1e2,
  shirtShade: 0xa7b6cc,
  tie: 0x2e4068,
  pants: 0x3e4757,
  belt: 0x5b3a24,
  lip: 0xb3574a,
  mouthInside: 0x4a1b1b,
  teeth: 0xfaf7f2,
  blush: 0xf28b8b,
  buckle: 0xc9ced6,
  background: 0x0b0d14,
};

const BLINK_INTERVAL_S = [2.6, 4.8] as const;
const BLINK_DURATION_S = 0.14;

function roundedRectPath(w: number, h: number, r: number): THREE.Path {
  const p = new THREE.Path();
  const x = -w / 2;
  const y = -h / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.quadraticCurveTo(x + w, y, x + w, y + r);
  p.lineTo(x + w, y + h - r);
  p.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  p.lineTo(x + r, y + h);
  p.quadraticCurveTo(x, y + h, x, y + h - r);
  p.lineTo(x, y + r);
  p.quadraticCurveTo(x, y, x + r, y);
  return p;
}

/** Glasses frame: a rounded rectangle with a rounded hole, extruded to a thin rim. */
function glassesFrameGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape(roundedRectPath(0.105, 0.075, 0.035).getPoints(12));
  const hole = roundedRectPath(0.083, 0.053, 0.02);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: 12 });
}

/** A capsule that spans from point a to point b (used for arms). */
function limb(a: THREE.Vector3, b: THREE.Vector3, radius: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = Math.max(0.01, dir.length() - 2 * radius);
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

interface CharacterRefs {
  root: THREE.Group;
  head: THREE.Group;
  torso: THREE.Mesh;
  eyes: THREE.Group[];
  brows: THREE.Mesh[];
  irises: THREE.Mesh[];
  innerMouth: THREE.Mesh;
  teeth: THREE.Mesh;
  lowerLip: THREE.Mesh;
  arms: THREE.Group;
}

function buildCharacter(): CharacterRefs {
  const root = new THREE.Group();

  const skin = new THREE.MeshStandardMaterial({ color: COLORS.skin, roughness: 0.55, metalness: 0 });
  const skinShade = new THREE.MeshStandardMaterial({ color: COLORS.skinShade, roughness: 0.6 });
  const hair = new THREE.MeshStandardMaterial({ color: COLORS.hair, roughness: 0.42 });
  const frame = new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.3, metalness: 0.2 });
  const shirt = new THREE.MeshStandardMaterial({ color: COLORS.shirt, roughness: 0.7 });
  const shirtShade = new THREE.MeshStandardMaterial({ color: COLORS.shirtShade, roughness: 0.7 });
  const tie = new THREE.MeshStandardMaterial({ color: COLORS.tie, roughness: 0.5 });
  const pants = new THREE.MeshStandardMaterial({ color: COLORS.pants, roughness: 0.8 });
  const belt = new THREE.MeshStandardMaterial({ color: COLORS.belt, roughness: 0.5 });
  const lip = new THREE.MeshStandardMaterial({ color: COLORS.lip, roughness: 0.4 });
  const mouthInside = new THREE.MeshStandardMaterial({ color: COLORS.mouthInside, roughness: 0.9 });
  const teethMat = new THREE.MeshStandardMaterial({ color: COLORS.teeth, roughness: 0.25 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 });
  const iris = new THREE.MeshStandardMaterial({ color: COLORS.iris, roughness: 0.25 });
  const pupil = new THREE.MeshStandardMaterial({ color: 0x0b0b0f, roughness: 0.2 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xbfd6ee, transparent: true, opacity: 0.14, roughness: 0.05 });
  const blush = new THREE.MeshStandardMaterial({ color: COLORS.blush, transparent: true, opacity: 0.32, depthWrite: false });
  const buckle = new THREE.MeshStandardMaterial({ color: COLORS.buckle, metalness: 0.7, roughness: 0.3 });

  // ---- Head
  const head = new THREE.Group();
  head.position.set(0, 1.28, 0);
  root.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.42, 48, 36), skin);
  cranium.scale.set(0.93, 1.03, 0.92);
  head.add(cranium);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 16), skin);
    ear.scale.set(0.55, 1.05, 0.45);
    ear.position.set(side * 0.4, -0.02, 0.0);
    head.add(ear);
  }

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.068, 22, 16), skinShade);
  nose.scale.set(0.9, 1.1, 1.15);
  nose.position.set(0, -0.07, 0.41);
  head.add(nose);

  // Hair: a cap with a swept fringe that rises above the forehead on the viewer's left.
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.45, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.4), hair);
  cap.scale.set(0.99, 0.98, 1.0);
  cap.position.set(0, 0.05, -0.02);
  head.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 18), hair);
  fringe.scale.set(1.55, 0.42, 0.9);
  fringe.position.set(0.05, 0.36, 0.2);
  fringe.rotation.x = -0.45;
  head.add(fringe);
  const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.13, 22, 16), hair);
  tuft.scale.set(1.2, 0.8, 0.9);
  tuft.position.set(-0.06, 0.41, 0.23);
  head.add(tuft);

  // Eyebrows (raised when speaking)
  const brows: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.04), hair);
    brow.position.set(side * 0.15, 0.2, 0.4);
    brow.rotation.z = side * -0.08;
    head.add(brow);
    brows.push(brow);
  }

  // Eyes: each eye is a group so blinking can squash it vertically
  const eyes: THREE.Group[] = [];
  const irises: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.15, 0.06, 0.37);
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 18), white);
    sclera.scale.set(1.08, 1.0, 0.5);
    eye.add(sclera);
    const irisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.046, 20, 14), iris);
    irisMesh.position.set(0, 0, 0.03);
    eye.add(irisMesh);
    irises.push(irisMesh);
    const pupilMesh = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), pupil);
    pupilMesh.position.set(0, 0, 0.06);
    eye.add(pupilMesh);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), white);
    glint.position.set(0.02, 0.02, 0.075);
    eye.add(glint);
    head.add(eye);
    eyes.push(eye);
  }

  // Glasses: rounded frames, lenses, bridge and temples
  for (const side of [-1, 1]) {
    const rim = new THREE.Mesh(glassesFrameGeometry(), frame);
    rim.position.set(side * 0.15, 0.06, 0.4);
    head.add(rim);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.07), lens);
    pane.position.set(side * 0.15, 0.06, 0.41);
    head.add(pane);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.24), frame);
    temple.position.set(side * 0.34, 0.06, 0.27);
    head.add(temple);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 0.02), frame);
  bridge.position.set(0, 0.075, 0.415);
  head.add(bridge);

  // Cheeks
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), blush);
    cheek.scale.set(1, 0.6, 0.3);
    cheek.position.set(side * 0.25, -0.1, 0.36);
    head.add(cheek);
  }

  // Mouth: a smile arc for the lips, an inner mouth and teeth that show when speaking
  const mouth = new THREE.Group();
  mouth.position.set(0, -0.2, 0.39);
  head.add(mouth);
  const upperLip = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 10, 28, Math.PI), lip);
  upperLip.rotation.z = Math.PI; // U-shape: a smile
  mouth.add(upperLip);
  const innerMouth = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 14), mouthInside);
  innerMouth.position.set(0, -0.05, -0.01);
  innerMouth.scale.set(1.0, 0.05, 0.4);
  mouth.add(innerMouth);
  const teeth = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.02), teethMat);
  teeth.position.set(0, -0.02, 0.02);
  teeth.visible = false;
  mouth.add(teeth);
  const lowerLip = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.018, 10, 28, Math.PI), lip);
  lowerLip.rotation.z = 0; // lower lip hangs below the opening
  lowerLip.position.set(0, -0.09, 0);
  lowerLip.visible = false; // shown only while speaking
  mouth.add(lowerLip);

  // ---- Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.36, 24), skin);
  neck.position.set(0, 0.73, 0);
  root.add(neck);

  // ---- Torso: light-blue shirt, collar, pocket, dark tie
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.5, 10, 28), shirt);
  torso.scale.set(1.15, 0.95, 0.78);
  torso.position.set(0, -0.02, 0);
  root.add(torso);

  for (const side of [-1, 1]) {
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), shirt);
    collar.position.set(side * 0.12, 0.6, 0.3);
    collar.rotation.z = side * 0.5;
    root.add(collar);
  }
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 0.02), shirtShade);
  pocket.position.set(0.22, 0.2, 0.355);
  root.add(pocket);

  const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, 0.05), tie);
  tieKnot.position.set(0, 0.5, 0.4);
  root.add(tieKnot);
  const tieBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.026), tie);
  tieBody.position.set(0, 0.15, 0.41);
  root.add(tieBody);
  const tieTip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.026), tie);
  tieTip.position.set(0, -0.14, 0.41);
  tieTip.rotation.z = Math.PI / 4;
  root.add(tieTip);

  // Belt and trousers (below the bust framing, kept for a complete figure)
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.5), belt);
  beltMesh.position.set(0, -0.66, 0);
  root.add(beltMesh);
  const buckleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.03), buckle);
  buckleMesh.position.set(0, -0.66, 0.27);
  root.add(buckleMesh);
  const trousers = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.46, 1.1, 28), pants);
  trousers.scale.set(1.05, 1, 0.78);
  trousers.position.set(0, -1.2, 0);
  root.add(trousers);

  // ---- Crossed arms: upper arms hang at the sides, forearms cross the chest
  const arms = new THREE.Group();
  root.add(arms);
  const sleeve = shirt;
  const shoulderY = 0.3;
  const armPairs: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [
    // [shoulder, elbow, hand] for the viewer's left arm
    [new THREE.Vector3(-0.42, shoulderY, 0), new THREE.Vector3(-0.5, -0.14, 0.08), new THREE.Vector3(0.22, -0.1, 0.36)],
    // and the viewer's right arm
    [new THREE.Vector3(0.42, shoulderY, 0), new THREE.Vector3(0.5, -0.14, 0.08), new THREE.Vector3(-0.22, -0.1, 0.37)],
  ];
  for (const [shoulder, elbow, hand] of armPairs) {
    arms.add(limb(shoulder, elbow, 0.13, sleeve));
    arms.add(limb(elbow, hand, 0.12, sleeve));
    const handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), skin);
    handMesh.scale.set(1.15, 0.9, 0.9);
    handMesh.position.copy(hand);
    arms.add(handMesh);
    const cuff = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), shirtShade);
    cuff.position.copy(elbow);
    arms.add(cuff);
  }

  // Mouth parts are returned through refs so the animation loop can drive them.
  return {
    root,
    head,
    torso,
    eyes,
    brows,
    irises,
    innerMouth,
    teeth,
    lowerLip,
    arms,
  };
}

export function TutorCharacter3D({ mouthEnergyRef, isSpeaking, isListening, avatarUrl = process.env.NEXT_PUBLIC_AVATAR_URL }: TutorCharacter3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const speakingRef = useRef(isSpeaking);
  const listeningRef = useRef(isListening);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    speakingRef.current = isSpeaking;
    listeningRef.current = isListening;
  }, [isSpeaking, isListening]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(COLORS.background);

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 300;
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 50);
    // Head-and-shoulders framing: the head sits in the upper third, with room for the name plate below.
    camera.position.set(0, 1.25, 4.9);
    camera.lookAt(0, 1.12, 0);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setWebglFailed(true);
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xdfe8ff, 0.7));
    const key = new THREE.DirectionalLight(0xfff3e6, 2.1);
    key.position.set(2.4, 3.0, 4.0);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fd8ff, 0.7);
    fill.position.set(-3.0, 1.2, 3.0);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0x00d4b8, 0.8);
    rim.position.set(-1.8, 2.0, -3.0);
    scene.add(rim);

    const character = buildCharacter();
    scene.add(character.root);

    // A designed avatar replaces the built-in figure once it has loaded; any failure keeps the built-in one.
    let glb: GlbAvatar | null = null;
    let disposed = false;
    if (avatarUrl) {
      loadGlbAvatar(avatarUrl)
        .then((loaded) => {
          if (disposed) return;
          scene.remove(character.root);
          scene.add(loaded.root);
          camera.position.set(0, loaded.headY + 0.02, 2.35);
          camera.lookAt(0, loaded.headY - 0.08, 0);
          glb = loaded;
        })
        .catch(() => {
          // Keep the built-in figure.
        });
    }

    const handleResize = () => {
      const w = container.clientWidth || width;
      const h = container.clientHeight || height;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Render only while the tile is on screen.
    let onScreen = true;
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
    });
    visibilityObserver.observe(container);

    let rafId = 0;
    let elapsed = 0;
    let smoothedMouth = 0;
    let smoothedSpeak = 0;
    let blinkTimer = 1.5;
    let blinkLeft = 0;
    let lastTime = performance.now();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const speakTarget = speakingRef.current ? 1 : 0;
      smoothedSpeak += (speakTarget - smoothedSpeak) * Math.min(1, dt * 6);
      const cadence = speakingRef.current
        ? 0.24 + 0.52 * Math.abs(Math.sin(elapsed * 11.5)) * (0.62 + 0.38 * Math.sin(elapsed * 5.1))
        : 0;
      const mouthTarget = Math.max(cadence, Math.min(1, mouthEnergyRef.current || 0));
      smoothedMouth += (mouthTarget - smoothedMouth) * Math.min(1, dt * 18);

      if (glb) {
        if (blinkLeft > 0) {
          blinkLeft -= dt;
        } else {
          blinkTimer -= dt;
          if (blinkTimer <= 0) {
            blinkLeft = BLINK_DURATION_S;
            blinkTimer = BLINK_INTERVAL_S[0] + Math.random() * (BLINK_INTERVAL_S[1] - BLINK_INTERVAL_S[0]);
          }
        }
        glb.update({ dt, elapsed, mouth: smoothedMouth, speaking: smoothedSpeak, listening: listeningRef.current, blink: blinkLeft > 0 ? 1 : 0 });
        if (onScreen) renderer.render(scene, camera);
        return;
      }

      // Breathing and a slow idle sway
      character.torso.scale.y = 0.95 * (1 + Math.sin(elapsed * 1.6) * 0.006);
      character.arms.position.y = Math.sin(elapsed * 1.6) * 0.004;

      // Head: sway while idle, nod while speaking, tilt toward the student while listening
      const listenTilt = listeningRef.current ? 0.08 : 0;
      character.head.rotation.z = listenTilt + Math.sin(elapsed * 0.5) * 0.02;
      character.head.rotation.y = Math.sin(elapsed * 0.6) * 0.05;
      character.head.rotation.x = Math.sin(elapsed * 3.2) * 0.02 * smoothedSpeak;

      // Blink every few seconds
      if (blinkLeft > 0) {
        blinkLeft -= dt;
      } else {
        blinkTimer -= dt;
        if (blinkTimer <= 0) {
          blinkLeft = BLINK_DURATION_S;
          blinkTimer = BLINK_INTERVAL_S[0] + Math.random() * (BLINK_INTERVAL_S[1] - BLINK_INTERVAL_S[0]);
        }
      }
      const squash = blinkLeft > 0 ? 0.12 : 1;
      for (const eye of character.eyes) eye.scale.y = squash;

      // Eyebrows lift with speech energy; irises drift slightly
      for (const brow of character.brows) {
        brow.position.y = 0.2 + smoothedMouth * 0.02 + smoothedSpeak * 0.008;
      }
      for (const iris of character.irises) {
        iris.position.x = Math.sin(elapsed * 0.4) * 0.01;
      }

      // Mouth: the inner mouth and teeth open with speech energy
      const open = smoothedMouth;
      character.innerMouth.scale.y = 0.05 + open * 0.9;
      character.teeth.visible = open > 0.18;
      character.lowerLip.position.y = -0.09 - open * 0.05;
      character.lowerLip.visible = open > 0.08;

      // Skip the GPU work while the tile is scrolled away or hidden, so the board keeps its frame budget.
      if (onScreen) renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      visibilityObserver.disconnect();
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else if (material) material.dispose();
      });
    };
    // mouthEnergyRef is a ref, so it is intentionally not a dependency.
  }, [avatarUrl]);

  if (webglFailed) {
    return (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#94a3b8", fontSize: "0.8rem" }}>
        3D view unavailable on this device
      </div>
    );
  }
  return <div ref={mountRef} style={{ width: "100%", height: "100%", background: `#${COLORS.background.toString(16).padStart(6, "0")}` }} />;
}

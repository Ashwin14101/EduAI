"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays, FileText, MessageCircle, PenTool, Play, Search, Target } from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { useThreeD } from "@/components/3d/ThreeDProvider";
import * as THREE from "three";
import { HeroBoard } from "@/components/brand/HeroBoard";

// Showcase prompts: each one shows a different part of the board (algebra with a graph, a visual
// diagram, a derivation, a systems algorithm).
const STARTERS = [
  "Solve x² − 5x + 6 = 0 step by step with graph",
  "Explain scaled dot-product attention QKᵀ/√dₖ visually",
  "Derive gradient descent θ_{t+1} = θ_t − η∇J(θ) with intuition",
  "Explain Raft leader election & split-vote recovery",
];

// One-click live lecture when the student has not typed a topic.
const LECTURE_DEMO_TOPIC = "Gradient descent: from intuition to the update rule";

const ACTIONS = [
  {
    href: "/learn",
    title: "Learn a topic",
    text: "Ask anything. The teacher writes each step on the board and explains it.",
    icon: PenTool,
  },
  {
    href: "/materials",
    title: "Use my notes",
    text: "Upload a PDF or slides. Get a lesson from your own material, with page references.",
    icon: FileText,
  },
  {
    href: "/planner",
    title: "Plan for an exam",
    text: "Pick a subject and a date. You get a daily plan that adapts to what you know.",
    icon: CalendarDays,
  },
  {
    href: "/doubts",
    title: "Ask a doubt",
    text: "Stuck on one thing? Ask it and get a short, clear answer.",
    icon: MessageCircle,
  },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

// 3D Home Scene Component
function Home3DScene() {
  const { scene, audioEnergy } = useThreeD();
  const initializedRef = useRef(false);
  const formulaMeshesRef = useRef<THREE.Mesh[]>([]);
  const texturesRef = useRef<THREE.Texture[]>([]);
  const centerMeshRef = useRef<THREE.Mesh | null>(null);
  const particlesRef = useRef<THREE.Points | null>(null);
  const audioEnergyRef = useRef(audioEnergy);
  audioEnergyRef.current = audioEnergy;

  useEffect(() => {
    if (!scene || initializedRef.current) return;

    // Create floating math formula cards with real CanvasTexture glyphs
    const createFormulaMesh = (formula: string, position: THREE.Vector3, color: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 144;
      const ctx = canvas.getContext("2d");
      const hex = `#${color.toString(16).padStart(6, "0")}`;
      if (ctx) {
        ctx.fillStyle = "rgba(11, 14, 23, 0.72)";
        ctx.strokeStyle = hex;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(6, 6, 500, 132, 20);
        ctx.fill();
        ctx.stroke();
        ctx.font = "600 38px 'JetBrains Mono', monospace";
        ctx.fillStyle = "#f8fafc";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(formula, 256, 74);
      }
      const tex = new THREE.CanvasTexture(canvas);
      texturesRef.current.push(tex);
      const geometry = new THREE.PlaneGeometry(2.3, 0.65);
      const material = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position);
      mesh.userData = { formula, baseY: position.y, baseEmissive: 0.34 };
      scene.add(mesh);
      formulaMeshesRef.current.push(mesh);
      return mesh;
    };

    // Create formula cards around the center
    const formulas = [
      { text: "∫ f(x) dx", color: 0xff6b6b },
      { text: "∑ a_n", color: 0x4ecdc4 },
      { text: "∂f/∂x", color: 0xffe66d },
      { text: "∇·F", color: 0xff69b4 },
      { text: "e^(ix)", color: 0x98d8ff },
      { text: "CGPA = Σ(GP×C)/ΣC", color: 0x00ff88 },
      { text: "lim(x→0) sin(x)/x", color: 0xff8800 },
      { text: "d/dx sin(x) = cos(x)", color: 0x88ff00 },
    ];

    formulas.forEach((f, i) => {
      const angle = (i / formulas.length) * Math.PI * 2;
      const radius = 6;
      createFormulaMesh(
        f.text,
        new THREE.Vector3(
          Math.cos(angle) * radius,
          (Math.random() - 0.5) * 3,
          Math.sin(angle) * radius
        ),
        f.color
      );
    });

    // Central geometric shape
    const centerGeometry = new THREE.IcosahedronGeometry(1.5, 1);
    const centerMaterial = new THREE.MeshStandardMaterial({
      color: 0x4ecdc4,
      emissive: 0x4ecdc4,
      emissiveIntensity: 0.3,
      metalness: 0.2,
      roughness: 0.5,
      transparent: true,
      opacity: 0.6,
      wireframe: true,
    });
    const centerMesh = new THREE.Mesh(centerGeometry, centerMaterial);
    centerMesh.position.set(0, 0, -3);
    centerMesh.userData = { baseEmissive: 0.3 };
    scene.add(centerMesh);
    centerMeshRef.current = centerMesh;

    // Particle ring
    const particleCount = 500;
    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(particleCount * 3);
    const particleColors = new Float32Array(particleCount * 3);
    const particleSizes = new Float32Array(particleCount);
    const particlePhases = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * Math.PI * 2 * 3; // 3 rings
      const radius = 4 + (i % 3) * 1.5;
      const height = (Math.random() - 0.5) * 4;

      particlePositions[i * 3] = Math.cos(angle) * radius;
      particlePositions[i * 3 + 1] = height;
      particlePositions[i * 3 + 2] = Math.sin(angle) * radius;

      const color = new THREE.Color().setHSL((i / particleCount) * 0.3 + 0.5, 1, 0.6);
      particleColors[i * 3] = color.r;
      particleColors[i * 3 + 1] = color.g;
      particleColors[i * 3 + 2] = color.b;

      particleSizes[i] = 0.3 + Math.random() * 0.5;
      particlePhases[i] = Math.random() * Math.PI * 2;
    }

    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    particleGeometry.setAttribute("color", new THREE.BufferAttribute(particleColors, 3));
    particleGeometry.setAttribute("size", new THREE.BufferAttribute(particleSizes, 1));
    particleGeometry.setAttribute("phase", new THREE.BufferAttribute(particlePhases, 1));

    const particleCanvas = document.createElement("canvas");
    particleCanvas.width = 64;
    particleCanvas.height = 64;
    const pCtx = particleCanvas.getContext("2d");
    if (pCtx) {
      const grad = pCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.35, "rgba(255, 255, 255, 0.55)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, 64, 64);
    }
    const particleTexture = new THREE.CanvasTexture(particleCanvas);

    const particleMaterial = new THREE.PointsMaterial({
      size: 0.18,
      map: particleTexture,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);
    particlesRef.current = particles;

    initializedRef.current = true;

    // Animation
    let animationId: number;
    const startTime = performance.now();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const elapsed = (performance.now() - startTime) * 0.001;

      // Animate formula cards
      formulaMeshesRef.current.forEach((mesh, i) => {
        mesh.position.y = mesh.userData.baseY + Math.sin(elapsed * 1.5 + i) * 0.3;
        mesh.rotation.y += 0.002;
        mesh.rotation.x = Math.sin(elapsed * 0.5 + i) * 0.1;
      });

      // Animate center mesh
      if (centerMeshRef.current) {
        centerMeshRef.current.rotation.y += 0.003;
        centerMeshRef.current.rotation.x += 0.002;
        centerMeshRef.current.scale.setScalar(1 + Math.sin(elapsed * 2) * 0.1);
      }

      // Animate particles
      if (particlesRef.current) {
        particlesRef.current.rotation.y += 0.001;
        const positions = particlesRef.current.geometry.attributes.position.array as Float32Array;
        const phases = particlesRef.current.geometry.attributes.phase.array as Float32Array;
        for (let j = 0; j < particleCount; j++) {
          positions[j * 3 + 1] += Math.sin(elapsed * 2 + phases[j]) * 0.002;
        }
        particlesRef.current.geometry.attributes.position.needsUpdate = true;
      }

      // Audio-reactive pulse
      const pulse = 1 + audioEnergyRef.current * 0.3;

      formulaMeshesRef.current.forEach((mesh) => {
        mesh.lookAt(0, 1.5, 8);
      });

      if (centerMeshRef.current) {
        const mat = centerMeshRef.current.material as THREE.MeshStandardMaterial;
        if (mat.emissiveIntensity !== undefined) {
          mat.emissiveIntensity = (centerMeshRef.current.userData.baseEmissive || 0.3) * pulse;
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

      if (particlesRef.current) {
        scene.remove(particlesRef.current);
        particlesRef.current.geometry.dispose();
        (particlesRef.current.material as THREE.Material).dispose();
        particlesRef.current = null;
      }

      texturesRef.current.forEach((t) => t.dispose());
      texturesRef.current = [];
      initializedRef.current = false;
    };
  }, [scene]);

  return null;
}

export default function HomePage() {
  const router = useRouter();
  const { user } = useAuth();
  const [question, setQuestion] = useState("");
  const firstName = user ? (user.display_name || user.email.split("@")[0]).split(" ")[0] : "";

  const ask = (text: string) => {
    const clean = text.trim();
    if (clean.length < 2) return;
    router.push(`/learn?q=${encodeURIComponent(clean)}`);
  };

  // Opens the board and starts a hands-free lecture straight away.
  const startLecture = () => {
    const topic = question.trim().length >= 2 ? question.trim() : LECTURE_DEMO_TOPIC;
    router.push(`/learn?q=${encodeURIComponent(topic)}&mode=lecture`);
  };

  return (
    <div className="home" style={{ position: "relative", zIndex: 10 }}>

      <section className="home-hero home-hero-grid" style={{ position: "relative", zIndex: 10 }}>
        <div className="home-hero-copy">
        <p className="home-eyebrow">{greeting()}{firstName ? `, ${firstName}` : ""}</p>
        <h1>What do you want to learn today?</h1>
        <p className="home-lead">Ask a topic or a problem. Your AI teacher writes it out on the board, one step at a time.</p>

        <form
          className="home-ask"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <Search size={18} aria-hidden="true" />
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. photosynthesis, or solve 2x + 3 = 11"
            aria-label="What do you want to learn today?"
            maxLength={300}
          />
          <button type="submit" disabled={question.trim().length < 2}>
            Start <ArrowRight size={16} />
          </button>
        </form>

        <div className="home-cta-row">
          <button type="button" className="home-lecture-btn" onClick={startLecture}>
            <Play size={15} aria-hidden="true" /> Live lecture demo
          </button>
          <span className="home-cta-hint">One click. The teacher writes a full lesson on the board, hands-free.</span>
        </div>

        <div className="home-starters" aria-label="Ideas to start with">
          {STARTERS.map((s) => (
            <button key={s} type="button" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
        </div>
        <div className="home-hero-art" style={{ opacity: 0.8 }}>
          <HeroBoard />
        </div>
      </section>

      <section className="home-section" aria-labelledby="home-actions" style={{ position: "relative", zIndex: 10 }}>
        <h2 id="home-actions">Where to start</h2>
        <ul className="home-list">
          {ACTIONS.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.href}>
                <Link href={a.href} className="home-row">
                  <span className="home-row-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="home-row-body">
                    <span className="home-row-title">{a.title}</span>
                    <span className="home-row-text">{a.text}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="home-section home-how" aria-labelledby="home-how" style={{ position: "relative", zIndex: 10 }}>
        <h2 id="home-how">How a lesson works</h2>
        <p>
          Type a topic or a problem. The teacher writes each step on the board and says what it means. You can pause,
          or skip ahead at any time. Then write the working yourself, and ask a doubt if a step is unclear.
        </p>
        <Link href="/goals" className="home-goal-link">
          Set a goal for this week
        </Link>
      </section>
    </div>
  );
}

// Export for lazy loading
export { Home3DScene };

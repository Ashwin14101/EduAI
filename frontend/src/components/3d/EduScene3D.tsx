"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import katex from "katex";
import confetti from "canvas-confetti";
import { Play, Pause, RotateCcw, Box, Sparkles, Compass, Info } from "lucide-react";
import "katex/dist/katex.min.css";
import { compileScene3DApi, Scene3DSpec } from "@/lib/api";

export interface EduScene3DProps {
  sceneSpec?: Scene3DSpec | null;
  initialSurface?: "elliptical" | "saddle" | "multimodal";
  initialLr?: number;
}

/**
 * Pure TypeScript RCE-safe mathematical expression evaluator (NO eval / NO Function).
 * Supports arithmetic, power (^), parens, constants (pi, e), and functions (sin, cos, tan, sqrt, exp, abs).
 */
function safeEvalMathExpr(expr: string, vars: Record<string, number>): number {
  const tokens = expr.match(/[a-zA-Z_][a-zA-Z0-9_]*|\d*\.?\d+|[+\-*/^(),]/g) || [];
  let pos = 0;

  const peek = () => tokens[pos] ?? "";
  const consume = () => tokens[pos++] ?? "";

  const parsePrimary = (): number => {
    const t = peek();
    if (t === "(") {
      consume();
      const val = parseExpr();
      if (peek() === ")") consume();
      return val;
    }
    if (t === "-") {
      consume();
      return -parsePrimary();
    }
    if (/^\d*\.?\d+$/.test(t)) {
      consume();
      return parseFloat(t);
    }
    if (/^[a-zA-Z_]/.test(t)) {
      const ident = consume();
      if (peek() === "(") {
        consume();
        const arg = parseExpr();
        if (peek() === ")") consume();
        switch (ident.toLowerCase()) {
          case "sin":
            return Math.sin(arg);
          case "cos":
            return Math.cos(arg);
          case "tan":
            return Math.tan(arg);
          case "sqrt":
            return Math.sqrt(Math.max(0, arg));
          case "exp":
            return Math.exp(Math.min(12, arg));
          case "abs":
            return Math.abs(arg);
          case "tanh":
            return Math.tanh(arg);
          case "log":
            return Math.log(Math.max(1e-6, arg));
          default:
            return arg;
        }
      }
      if (ident.toLowerCase() === "pi") return Math.PI;
      if (ident.toLowerCase() === "e") return Math.E;
      return vars[ident] ?? 1.0;
    }
    return 0;
  };

  const parsePower = (): number => {
    const base = parsePrimary();
    if (peek() === "^") {
      consume();
      return Math.pow(base, parsePower());
    }
    return base;
  };

  const parseTerm = (): number => {
    let left = parsePower();
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parsePower();
      left = op === "*" ? left * right : right === 0 ? 0 : left / right;
    }
    return left;
  };

  const parseExpr = (): number => {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  };

  const result = parseExpr();
  return Number.isFinite(result) ? Math.max(-6, Math.min(6, result)) : 0;
}

const DEFAULT_FALLBACK_SPEC: Scene3DSpec = {
  kind: "parametric_surface",
  title: "Dynamic 3D Wave & Manifold Studio",
  formula_latex: "z(x,y,t) = A\\sin(k\\sqrt{x^2+y^2}-t)e^{-0.12(x^2+y^2)}",
  expression: "amp * sin(freq * sqrt(x*x + y*y) - t) * exp(-0.12*(x*x + y*y))",
  description: "Type any 3D visualization request above (DNA helix, neural network, planetary orbits, or math function).",
  sliders: [
    { key: "amp", label: "Amplitude (A)", min: 0.2, max: 2.0, step: 0.1, default: 1.0 },
    { key: "freq", label: "Frequency (k)", min: 0.8, max: 4.5, step: 0.2, default: 2.2 },
  ],
  legend: [
    { term: "Z Height & Color", meaning: "Mapped from teal (troughs) to amber/red (crests)" },
    { term: "Parameter Sliders", meaning: "Live variables fed safely into AST evaluator" },
  ],
};

export function EduScene3D({ sceneSpec, initialSurface = "elliptical", initialLr = 0.25 }: EduScene3DProps) {
  const [activeSpec, setActiveSpec] = useState<Scene3DSpec>(() => {
    if (sceneSpec) return sceneSpec;
    if (initialSurface) {
      return {
        kind: "gradient_flow",
        title: "Gradient Descent Loss Surface",
        formula_latex: "\\theta_{t+1} = \\theta_t - \\eta \\nabla J(\\theta_t)",
        surface: initialSurface,
        sliders: [{ key: "lr", label: "Learning Rate (η)", min: 0.05, max: 1.15, step: 0.05, default: initialLr }],
        legend: [
          { term: "θ Sphere", meaning: "Current weight state navigating the loss bowl" },
          { term: "η Slider", meaning: "Step size along steepest downhill gradient" },
        ],
      };
    }
    return DEFAULT_FALLBACK_SPEC;
  });

  const [promptInput, setPromptInput] = useState("");
  const [isCompiling, setIsCompiling] = useState(false);
  const [sliderValues, setSliderValues] = useState<Record<string, number>>({});
  const [isAnimating, setIsAnimating] = useState(true);
  const [webGlError, setWebGlError] = useState<string | null>(null);
  const [converged, setConverged] = useState(false);
  const [selectedNodeInfo, setSelectedNodeInfo] = useState<{ label: string; role: string } | null>(null);

  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const sphericalRef = useRef({ radius: 11.5, theta: Math.PI / 4, phi: Math.PI / 3 });
  const isDraggingRef = useRef(false);
  const prevMouseRef = useRef({ x: 0, y: 0 });
  const sliderRef = useRef<Record<string, number>>({});
  const animRef = useRef<boolean>(true);

  useEffect(() => {
    if (sceneSpec) setActiveSpec(sceneSpec);
  }, [sceneSpec]);

  useEffect(() => {
    const initVals: Record<string, number> = {};
    (activeSpec.sliders || []).forEach((s) => {
      initVals[s.key] = s.default;
    });
    setSliderValues(initVals);
    sliderRef.current = initVals;
    setConverged(false);
    setSelectedNodeInfo(null);
  }, [activeSpec]);

  useEffect(() => {
    sliderRef.current = sliderValues;
  }, [sliderValues]);

  useEffect(() => {
    animRef.current = isAnimating;
  }, [isAnimating]);

  const handleCompilePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim() || isCompiling) return;
    setIsCompiling(true);
    try {
      const next = await compileScene3DApi(promptInput.trim());
      setActiveSpec(next);
      setPromptInput("");
    } catch {
      // Keep active scene on network failure
    } finally {
      setIsCompiling(false);
    }
  };

  useEffect(() => {
    const container = canvasHostRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b0c10");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    cameraRef.current = camera;

    const updateCam = () => {
      const { radius, theta, phi } = sphericalRef.current;
      camera.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta)
      );
      camera.lookAt(0, 0, 0);
    };
    updateCam();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err: unknown) {
      setWebGlError(err instanceof Error ? err.message : "WebGL unavailable");
      return;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(8, 12, 8);
    scene.add(dir);
    const grid = new THREE.GridHelper(9, 18, 0xffb700, 0x1e293b);
    grid.position.y = -2.2;
    scene.add(grid);

    // Shared pointer orbit, zoom & responsive ResizeObserver for ALL 3D scene kinds
    const dom = renderer.domElement;
    const onDown = (ev: MouseEvent) => {
      isDraggingRef.current = true;
      prevMouseRef.current = { x: ev.clientX, y: ev.clientY };
    };
    const onMove = (ev: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const dx = ev.clientX - prevMouseRef.current.x;
      const dy = ev.clientY - prevMouseRef.current.y;
      prevMouseRef.current = { x: ev.clientX, y: ev.clientY };
      sphericalRef.current.theta -= dx * 0.008;
      sphericalRef.current.phi = Math.max(0.25, Math.min(Math.PI * 0.48, sphericalRef.current.phi - dy * 0.008));
      updateCam();
    };
    const onUp = () => {
      isDraggingRef.current = false;
    };
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      sphericalRef.current.radius = Math.max(5, Math.min(22, sphericalRef.current.radius + ev.deltaY * 0.01));
      updateCam();
    };

    dom.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });

    const ro = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 4 || h < 4) return;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    });
    ro.observe(container);

    let frameId = 0;
    const cleanupScene = () => {
      cancelAnimationFrame(frameId);
      ro.disconnect();
      dom.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      dom.removeEventListener("wheel", onWheel);
      renderer.dispose();
    };

    // Dynamic Scene Builder by AI Kind
    let dynamicMesh: THREE.Mesh | null = null;
    const orbitingMeshes: Array<{ mesh: THREE.Mesh; radius: number; speed: number; offset: number }> = [];
    let gradBall: THREE.Mesh | null = null;
    const thetaState = { x: 2.6, y: 2.0, step: 0 };

    if (activeSpec.kind === "nodes_links_3d") {
      const group = new THREE.Group();
      const posMap: Record<string, THREE.Vector3> = {};
      (activeSpec.nodes || []).forEach((n) => {
        const p = new THREE.Vector3(n.pos[0], n.pos[1], n.pos[2]);
        posMap[n.id] = p;
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(n.radius || 0.24, 24, 24),
          new THREE.MeshStandardMaterial({
            color: n.color || "#00d4b8",
            emissive: n.color || "#00d4b8",
            emissiveIntensity: 0.35,
            roughness: 0.2,
          })
        );
        sphere.position.copy(p);
        group.add(sphere);
      });
      (activeSpec.edges || []).forEach((edge) => {
        const a = posMap[edge.from];
        const b = posMap[edge.to];
        if (!a || !b) return;
        const lineGeom = new THREE.BufferGeometry().setFromPoints([a, b]);
        const line = new THREE.Line(
          lineGeom,
          new THREE.LineBasicMaterial({ color: edge.color || "#64748b", transparent: true, opacity: 0.72 })
        );
        group.add(line);
      });
      scene.add(group);

      const animateNodes = () => {
        frameId = requestAnimationFrame(animateNodes);
        if (animRef.current) {
          const speed = sliderRef.current.speed ?? sliderRef.current.pulse ?? 0.6;
          group.rotation.y += 0.003 * speed;
        }
        renderer.render(scene, camera);
      };
      animateNodes();
      return cleanupScene;
    }

    if (activeSpec.kind === "orbital_system") {
      const cSpec = activeSpec.center || { label: "Center", color: "#ffb700", radius: 0.75 };
      const centerMesh = new THREE.Mesh(
        new THREE.SphereGeometry(cSpec.radius || 0.75, 32, 32),
        new THREE.MeshStandardMaterial({ color: cSpec.color, emissive: cSpec.color, emissiveIntensity: 0.5 })
      );
      scene.add(centerMesh);

      (activeSpec.bodies || []).forEach((b, idx) => {
        const ringGeom = new THREE.RingGeometry(b.orbit_radius - 0.02, b.orbit_radius + 0.02, 64);
        ringGeom.rotateX(-Math.PI / 2);
        scene.add(
          new THREE.Mesh(
            ringGeom,
            new THREE.MeshBasicMaterial({ color: "#334155", side: THREE.DoubleSide })
          )
        );
        const body = new THREE.Mesh(
          new THREE.SphereGeometry(b.radius || 0.24, 24, 24),
          new THREE.MeshStandardMaterial({ color: b.color || "#38bdf8", emissive: b.color || "#38bdf8", emissiveIntensity: 0.25 })
        );
        scene.add(body);
        orbitingMeshes.push({ mesh: body, radius: b.orbit_radius, speed: b.speed || 1.0, offset: idx * 1.4 });
      });

      let t = 0;
      const animateOrbits = () => {
        frameId = requestAnimationFrame(animateOrbits);
        if (animRef.current) {
          const mul = sliderRef.current.speed ?? 1.0;
          t += 0.015 * mul;
          orbitingMeshes.forEach((item) => {
            const ang = t * item.speed + item.offset;
            item.mesh.position.set(Math.cos(ang) * item.radius, 0, Math.sin(ang) * item.radius);
          });
        }
        renderer.render(scene, camera);
      };
      animateOrbits();
      return cleanupScene;
    }

    // Parametric surface OR Gradient Flow surface
    const geom = new THREE.PlaneGeometry(7.5, 7.5, 48, 48);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    dynamicMesh = new THREE.Mesh(geom, mat);
    scene.add(dynamicMesh);

    if (activeSpec.kind === "gradient_flow") {
      gradBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 24, 24),
        new THREE.MeshStandardMaterial({ color: "#ffdd00", emissive: "#ffa500", emissiveIntensity: 0.7 })
      );
      scene.add(gradBall);
    }

    const updateSurfaceVertices = (t: number) => {
      if (!dynamicMesh) return;
      const pos = dynamicMesh.geometry.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const expr = activeSpec.expression || "0.25 * (x*x + 2.0*y*y) - 1.2";
      const lowC = new THREE.Color("#00d4b8");
      const midC = new THREE.Color("#ffb700");
      const highC = new THREE.Color("#ef4444");
      const vars: Record<string, number> = { ...sliderRef.current, t, amp: sliderRef.current.amp ?? 1.0, freq: sliderRef.current.freq ?? 2.0 };

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getZ(i);
        let z = 0;
        if (activeSpec.kind === "gradient_flow") {
          z = activeSpec.surface === "saddle" ? 0.35 * (x * x - y * y) : 0.28 * (x * x + 2.2 * y * y) - 1.0;
        } else {
          vars.x = x;
          vars.y = y;
          vars.r = Math.sqrt(x * x + y * y);
          z = safeEvalMathExpr(expr, vars);
        }
        pos.setY(i, z);
        const norm = Math.max(0, Math.min(1, (z + 2.0) / 4.2));
        const c = new THREE.Color();
        if (norm < 0.5) c.lerpColors(lowC, midC, norm * 2);
        else c.lerpColors(midC, highC, (norm - 0.5) * 2);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      pos.needsUpdate = true;
      dynamicMesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      dynamicMesh.geometry.computeVertexNormals();
    };

    let timeVal = 0;
    let tick = 0;
    const animateSurface = () => {
      frameId = requestAnimationFrame(animateSurface);
      if (animRef.current) {
        timeVal += 0.035;
        tick++;
      }
      updateSurfaceVertices(timeVal);

      if (gradBall && activeSpec.kind === "gradient_flow") {
        if (animRef.current && tick % 24 === 0 && thetaState.step < 25) {
          const lr = sliderRef.current.lr ?? 0.25;
          const gx = 0.56 * thetaState.x;
          const gy = 1.23 * thetaState.y;
          thetaState.x -= lr * gx;
          thetaState.y -= lr * gy;
          thetaState.step += 1;
          const gnorm = Math.hypot(gx, gy);
          if (gnorm < 0.08 && !converged) {
            setConverged(true);
            try {
              confetti({ particleCount: 55, spread: 60, origin: { y: 0.65 } });
            } catch {
              // ignore confetti
            }
          }
        }
        const zBall = 0.28 * (thetaState.x ** 2 + 2.2 * thetaState.y ** 2) - 1.0;
        gradBall.position.set(thetaState.x, zBall + 0.22, thetaState.y);
      }
      renderer.render(scene, camera);
    };
    animateSurface();
    return cleanupScene;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSpec]);

  const renderedFormula = useMemo(() => {
    if (!activeSpec.formula_latex) return "";
    return katex.renderToString(activeSpec.formula_latex, { throwOnError: false });
  }, [activeSpec.formula_latex]);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", borderRadius: "16px", overflow: "hidden", border: "1px solid var(--border)", background: "#0b0c10" }}>
      {/* AI Dynamic 3D Compiler Prompt Bar */}
      <form
        onSubmit={handleCompilePrompt}
        style={{
          display: "flex",
          gap: "8px",
          padding: "10px 14px",
          borderBottom: "1px solid var(--border)",
          background: "rgba(15, 17, 24, 0.96)",
          alignItems: "center",
        }}
      >
        <Sparkles size={15} color="#ffb700" />
        <input
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder="Ask AI to build ANY 3D model (e.g., DNA double helix, neural network, wave interference, Bohr atom)…"
          style={{
            flex: 1,
            background: "#090a0e",
            border: "1px solid var(--border-strong)",
            borderRadius: "9px",
            padding: "7px 12px",
            color: "var(--fg)",
            fontSize: "0.82rem",
            outline: "none",
          }}
        />
        <button type="submit" disabled={isCompiling || !promptInput.trim()} className="btn btn-primary" style={{ padding: "7px 14px", fontSize: "0.8rem", borderRadius: "9px" }}>
          {isCompiling ? "Compiling 3D…" : "Generate 3D"}
        </button>
      </form>

      {/* Top HUD */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 14px", borderBottom: "1px solid var(--border)", gap: "12px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
          <span className="badge badge-amber">{activeSpec.kind.replace(/_/g, " ").toUpperCase()}</span>
          <span style={{ fontSize: "0.88rem", fontWeight: 600 }}>{activeSpec.title}</span>
        </div>
        {renderedFormula && <span dangerouslySetInnerHTML={{ __html: renderedFormula }} style={{ fontSize: "0.9rem" }} />}
      </div>

      {/* Main Viewport + Inspector Sidebar */}
      <div style={{ flex: 1, minHeight: 0, display: "flex", position: "relative" }}>
        <div style={{ flex: 1, position: "relative", minHeight: "320px" }}>
          <div ref={canvasHostRef} style={{ position: "absolute", inset: 0 }} />
          <div
            style={{
              position: "absolute",
              bottom: "10px",
              left: "12px",
              fontSize: "0.72rem",
              color: "var(--fg-dim)",
              pointerEvents: "none",
            }}
          >
            <Compass size={12} style={{ verticalAlign: "middle", marginRight: "4px" }} />
            Drag to orbit · Scroll to zoom
          </div>
          {webGlError && (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0b0c10", padding: "1.5rem", textAlign: "center" }}>
              <Box size={32} color="#ffb700" style={{ marginBottom: "0.75rem" }} />
              <div style={{ fontWeight: 600, marginBottom: "0.4rem" }}>{activeSpec.title}</div>
              <p style={{ fontSize: "0.84rem", color: "var(--fg-muted)", maxWidth: "360px" }}>
                Hardware WebGL acceleration is inactive here. Inspect the interactive “What is What” component breakdown on the right.
              </p>
            </div>
          )}
        </div>

        {/* Dynamic "What is What" Legend & Node Inspector */}
        {((activeSpec.legend && activeSpec.legend.length > 0) || (activeSpec.nodes && activeSpec.nodes.length > 0)) && (
          <aside
            style={{
              width: "260px",
              borderLeft: "1px solid var(--border)",
              background: "rgba(12, 14, 20, 0.94)",
              padding: "12px",
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.76rem", fontWeight: 600, color: "#00d4b8" }}>
              <Info size={13} /> Key Components
            </div>
            {activeSpec.description && (
              <p style={{ fontSize: "0.78rem", color: "var(--fg-muted)", lineHeight: 1.5 }}>{activeSpec.description}</p>
            )}
            {(activeSpec.legend || []).map((item, idx) => (
              <div key={idx} style={{ padding: "8px 10px", borderRadius: "8px", background: "rgba(255,255,255,0.03)", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "#ffb700" }}>{item.term}</div>
                <div style={{ fontSize: "0.75rem", color: "#e2e8f0", marginTop: "2px", lineHeight: 1.4 }}>{item.meaning}</div>
              </div>
            ))}
            {activeSpec.nodes && activeSpec.nodes.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <div style={{ fontSize: "0.72rem", color: "var(--fg-dim)", marginTop: "4px" }}>Click node to inspect:</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                  {activeSpec.nodes.slice(0, 12).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedNodeInfo({ label: n.label, role: n.role || "Active node in 3D graph" })}
                      style={{
                        padding: "3px 8px",
                        borderRadius: "999px",
                        border: `1px solid ${n.color || "#00d4b8"}55`,
                        background: "rgba(255,255,255,0.03)",
                        color: "var(--fg)",
                        fontSize: "0.72rem",
                        cursor: "pointer",
                      }}
                    >
                      {n.label}
                    </button>
                  ))}
                </div>
                {selectedNodeInfo && (
                  <div style={{ padding: "8px", borderRadius: "8px", background: "rgba(0,212,184,0.08)", border: "1px solid rgba(0,212,184,0.3)", fontSize: "0.76rem" }}>
                    <strong>{selectedNodeInfo.label}:</strong> {selectedNodeInfo.role}
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Interactive Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderTop: "1px solid var(--border)", gap: "12px", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: "8px" }}>
          <button type="button" onClick={() => setIsAnimating((p) => !p)} className="btn btn-primary" style={{ padding: "6px 14px", fontSize: "0.8rem" }}>
            {isAnimating ? <Pause size={14} /> : <Play size={14} />}
            {isAnimating ? "Pause Motion" : "Animate"}
          </button>
          <button
            type="button"
            onClick={() => setActiveSpec({ ...activeSpec })}
            className="btn"
            style={{ padding: "6px 12px", fontSize: "0.8rem" }}
          >
            <RotateCcw size={13} /> Reset
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
          {(activeSpec.sliders || []).map((s) => (
            <label key={s.key} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.78rem", color: "var(--fg-muted)" }}>
              <span>{s.label}:</span>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={sliderValues[s.key] ?? s.default}
                onChange={(e) => setSliderValues((prev) => ({ ...prev, [s.key]: parseFloat(e.target.value) }))}
                style={{ accentColor: "#ffb700", width: "105px" }}
              />
              <span style={{ fontFamily: "var(--font-mono)", color: "#ffb700", minWidth: "34px" }}>
                {(sliderValues[s.key] ?? s.default).toFixed(2)}
              </span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

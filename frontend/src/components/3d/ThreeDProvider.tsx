/**
 * ThreeDProvider: Global Three.js scene context for full 3D immersion across the entire app
 * Provides shared scene, camera, renderer, and animation loop for all 3D components
 */
"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import * as THREE from "three";

interface ThreeDContextValue {
  scene: THREE.Scene | null;
  camera: THREE.PerspectiveCamera | null;
  renderer: THREE.WebGLRenderer | null;
  clock: THREE.Clock | null;
  audioEnergy: number;
  setAudioEnergy: (v: number) => void;
  scrollY: number;
  setScrollY: (v: number) => void;
  registerScene: (name: string, setupFn: (scene: THREE.Scene) => () => void) => void;
  unregisterScene: (name: string) => void;
}

const ThreeDContext = createContext<ThreeDContextValue | null>(null);

export function useThreeD() {
  const context = useContext(ThreeDContext);
  if (!context) {
    throw new Error("useThreeD must be used within ThreeDProvider");
  }
  return context;
}

interface SceneRegistration {
  name: string;
  cleanup: () => void;
}

export function ThreeDProvider({ children }: { children: ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [scene, setScene] = useState<THREE.Scene | null>(null);
  const [camera, setCamera] = useState<THREE.PerspectiveCamera | null>(null);
  const [renderer, setRenderer] = useState<THREE.WebGLRenderer | null>(null);
  const [clock] = useState(() => new THREE.Clock());
  const [audioEnergy, setAudioEnergy] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const registrationsRef = useRef<Map<string, SceneRegistration>>(new Map());
  const animationIdRef = useRef<number>(0);
  const initializedRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || initializedRef.current) return;

    // Create scene
    const newScene = new THREE.Scene();
    newScene.fog = new THREE.FogExp2(0x020205, 0.015);
    setScene(newScene);

    // Create camera
    const newCamera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      2000
    );
    newCamera.position.set(0, 2, 8);
    setCamera(newCamera);

    // Create renderer
    const newRenderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    newRenderer.setSize(window.innerWidth, window.innerHeight);
    newRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    newRenderer.toneMapping = THREE.ReinhardToneMapping;
    newRenderer.toneMappingExposure = 1.2;
    newRenderer.outputColorSpace = THREE.SRGBColorSpace;
    newRenderer.shadowMap.enabled = true;
    newRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    setRenderer(newRenderer);

    // Base lighting
    const ambientLight = new THREE.AmbientLight(0x222233, 0.3);
    newScene.add(ambientLight);

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.5);
    mainLight.position.set(10, 15, 10);
    mainLight.castShadow = true;
    mainLight.shadow.mapSize.width = 2048;
    mainLight.shadow.mapSize.height = 2048;
    mainLight.shadow.camera.near = 0.5;
    mainLight.shadow.camera.far = 50;
    mainLight.shadow.camera.left = -20;
    mainLight.shadow.camera.right = 20;
    mainLight.shadow.camera.top = 20;
    mainLight.shadow.camera.bottom = -20;
    newScene.add(mainLight);

    // Rim lights for cyberpunk aesthetic
    const rimLight1 = new THREE.DirectionalLight(0xff6b6b, 0.4);
    rimLight1.position.set(-10, 5, -10);
    newScene.add(rimLight1);

    const rimLight2 = new THREE.DirectionalLight(0x4ecdc4, 0.4);
    rimLight2.position.set(10, 5, -10);
    newScene.add(rimLight2);

    const pointLight = new THREE.PointLight(0x00ff88, 1, 30);
    pointLight.position.set(0, 5, 0);
    newScene.add(pointLight);

    initializedRef.current = true;

    // Animation loop
    let lastTime = performance.now();
    const animate = () => {
      animationIdRef.current = requestAnimationFrame(animate);
      const now = performance.now();
      const delta = (now - lastTime) * 0.001;
      lastTime = now;
      const elapsed = clock.getElapsedTime();

      // Camera subtle movement
      if (camera) {
        camera.position.x = Math.sin(elapsed * 0.1) * 0.5;
        camera.position.y = 2 + Math.sin(elapsed * 0.15) * 0.3;
        camera.position.z = 8 + Math.cos(elapsed * 0.1) * 0.5;
        camera.lookAt(0, 0, 0);
      }

      // Animate registered scenes
      registrationsRef.current.forEach(({ cleanup }) => {
        // Each registration handles its own animation
      });

      // Animate point light
      pointLight.position.set(
        Math.sin(elapsed * 0.7) * 8,
        5 + Math.sin(elapsed * 0.5) * 3,
        Math.cos(elapsed * 0.7) * 8
      );
      pointLight.intensity = 1 + audioEnergy * 2;

      // Rim lights pulse
      rimLight1.intensity = 0.4 + audioEnergy * 0.4;
      rimLight2.intensity = 0.4 + audioEnergy * 0.4;

      if (renderer && scene && camera && renderer) {
        renderer.render(scene, camera);
      }
    };

    animate();

    // Resize handler
    const handleResize = () => {
      if (camera && renderer) {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      }
    };
    window.addEventListener("resize", handleResize);

    // Scroll handler
    const handleScroll = () => {
      setScrollY(window.scrollY);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });

    // Mouse move for parallax
    let mouseX = 0, mouseY = 0;
    const handleMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      mouseY = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("mousemove", handleMouseMove);

    return () => {
      cancelAnimationFrame(animationIdRef.current);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("mousemove", handleMouseMove);

      // Cleanup all registrations
      registrationsRef.current.forEach(({ cleanup }) => cleanup());
      registrationsRef.current.clear();

      // Dispose three.js objects
      newScene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach(m => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer?.dispose();
      initializedRef.current = false;
    };
  }, [audioEnergy]);

  const registerScene = (name: string, setupFn: (scene: THREE.Scene) => () => void) => {
    if (scene) {
      const cleanup = setupFn(scene);
      registrationsRef.current.set(name, { name, cleanup });
    }
  };

  const unregisterScene = (name: string) => {
    const reg = registrationsRef.current.get(name);
    if (reg) {
      reg.cleanup();
      registrationsRef.current.delete(name);
    }
  };

  const value: ThreeDContextValue = {
    scene,
    camera,
    renderer,
    clock,
    audioEnergy,
    setAudioEnergy,
    scrollY,
    setScrollY,
    registerScene,
    unregisterScene,
  };

  return (
    <ThreeDContext.Provider value={value}>
      <canvas
        ref={canvasRef}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: -1,
          pointerEvents: "none",
        }}
        aria-hidden="true"
      />
      {children}
    </ThreeDContext.Provider>
  );
}
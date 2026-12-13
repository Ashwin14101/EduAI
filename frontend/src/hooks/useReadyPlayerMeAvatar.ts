/**
 * useReadyPlayerMeAvatar: Load & animate Ready Player Me GLB avatar with lip-sync.
 *
 * Flow:
 * 1. Load GLB from Ready Player Me CDN / custom URL
 * 2. Extract facial bones (jawOpen, tongueTwist, etc.)
 * 3. Drive animations via viseme events from Web Speech API
 * 4. Cache loaded models for performance
 */

import { useEffect, useRef, useState, useCallback } from "react";
import * as THREE from "three";

export interface AvatarViseme {
  viseme: string;
  duration: number;
}

export interface ReadyPlayerMeAvatarOptions {
  glbUrl: string;
  containerSelector: string;
  width?: number;
  height?: number;
  onReady?: () => void;
  onError?: (error: Error) => void;
}

const VISEME_TO_MORPH_TARGET: Record<string, string[]> = {
  aa: ["jawOpen", "mouthOpen"],
  E: ["mouthSmile", "jawOpen"],
  I: ["mouthSmile", "mouthClose"],
  O: ["mouthOpen", "lipRoundO"],
  U: ["mouthOpen", "lipRoundU"],
  M: ["mouthClose", "lipPress"],
  P: ["mouthClose", "lipPress"],
  F: ["mouthClose", "lipUpperRaised"],
  T: ["tonguePosition"],
  S: ["tonguePosition", "mouthSmile"],
};

const MODEL_CACHE = new Map<string, THREE.Group>();

export function useReadyPlayerMeAvatar(options: ReadyPlayerMeAvatarOptions) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const avatarRef = useRef<THREE.Group | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const visemeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [isLoaded, setIsLoaded] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const initScene = useCallback(() => {
    const container = document.querySelector(options.containerSelector) as HTMLDivElement;
    if (!container) {
      options.onError?.(new Error(`Container not found: ${options.containerSelector}`));
      return;
    }

    containerRef.current = container;
    const width = options.width || container.clientWidth;
    const height = options.height || container.clientHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf5f5f5);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    scene.add(new THREE.DirectionalLight(0xffffff, 0.6));
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
    camera.position.set(0, 1.6, 2.5);
    camera.lookAt(0, 1.6, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const animate = () => {
      requestAnimationFrame(animate);
      if (mixerRef.current) {
        mixerRef.current.update(0.016);
      }
      renderer.render(scene, camera);
    };
    animate();
  }, [options]);

  const loadAvatar = useCallback(async () => {
    if (!sceneRef.current) return;

    try {
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");

      let model = MODEL_CACHE.get(options.glbUrl);

      if (!model) {
        const loader = new GLTFLoader();
        const gltf: any = await new Promise((resolve, reject) => {
          loader.load(
            options.glbUrl,
            (data: any) => resolve(data),
            undefined,
            (error: unknown) => reject(error)
          );
        });

        model = gltf.scene as THREE.Group;
        MODEL_CACHE.set(options.glbUrl, model);
      }

      const avatarClone = model.clone();
      sceneRef.current.add(avatarClone);
      avatarRef.current = avatarClone;

      const mixer = new THREE.AnimationMixer(avatarClone);
      mixerRef.current = mixer;

      setIsLoaded(true);
      options.onReady?.();
    } catch (error) {
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.glbUrl]);

  const playViseme = useCallback((viseme: AvatarViseme) => {
    if (!avatarRef.current || !isLoaded) return;

    if (visemeTimeoutRef.current) {
      clearTimeout(visemeTimeoutRef.current);
    }

    setIsSpeaking(true);
    const targetMorphs = VISEME_TO_MORPH_TARGET[viseme.viseme] || [];

    avatarRef.current.traverse((node) => {
      if ((node as THREE.Mesh).morphTargetInfluences) {
        const mesh = node as THREE.Mesh;
        if (mesh.morphTargetDictionary) {
          targetMorphs.forEach((morphName) => {
            const idx = mesh.morphTargetDictionary![morphName];
            if (idx !== undefined && mesh.morphTargetInfluences) {
              mesh.morphTargetInfluences[idx] = 1.0;
            }
          });
        }
      }
    });

    visemeTimeoutRef.current = setTimeout(() => {
      avatarRef.current?.traverse((node) => {
        if ((node as THREE.Mesh).morphTargetInfluences) {
          const mesh = node as THREE.Mesh;
          if (mesh.morphTargetDictionary) {
            targetMorphs.forEach((morphName) => {
              const idx = mesh.morphTargetDictionary![morphName];
              if (idx !== undefined && mesh.morphTargetInfluences) {
                mesh.morphTargetInfluences[idx] = 0;
              }
            });
          }
        }
      });
      setIsSpeaking(false);
    }, viseme.duration);
  }, [isLoaded]);

  const playVisemeSequence = useCallback((visemes: AvatarViseme[]) => {
    let delay = 0;
    visemes.forEach((v) => {
      setTimeout(() => playViseme(v), delay);
      delay += v.duration;
    });
  }, [playViseme]);

  const playIdleAnimation = useCallback(() => {
    if (!avatarRef.current) return;
    setIsSpeaking(false);
  }, []);

  useEffect(() => {
    initScene();
  }, [initScene]);

  useEffect(() => {
    if (sceneRef.current && !isLoaded) {
      loadAvatar();
    }
  }, [isLoaded, loadAvatar]);

  useEffect(() => {
    return () => {
      if (rendererRef.current && containerRef.current) {
        containerRef.current.removeChild(rendererRef.current.domElement);
      }
      if (visemeTimeoutRef.current) {
        clearTimeout(visemeTimeoutRef.current);
      }
    };
  }, []);

  return {
    isLoaded,
    isSpeaking,
    playViseme,
    playVisemeSequence,
    playIdleAnimation,
  };
}

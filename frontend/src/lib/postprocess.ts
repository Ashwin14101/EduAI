/**
 * Postprocessing utilities for Three.js r187.
 * Wraps three-postprocessing packages.
 */
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

export { UnrealBloomPass, EffectComposer, RenderPass, OutputPass, ShaderPass };

/** Creates a composer with bloom for the given renderer, canvas, and scene/camera. */
export function createBloomComposer(
  renderer: THREE.WebGLRenderer,
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): {
  composer: EffectComposer;
  render: () => void;
  resize: () => void;
} {
  const composer = new EffectComposer(renderer);

  // Render pass
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Bloom pass – tuned for educational board brightness
  const rendererSize = new THREE.Vector2(canvas.clientWidth, canvas.clientHeight);
  const bloomPass = new UnrealBloomPass(
    rendererSize,   // resolution
    1.5,            // strength
    0.4,            // radius
    0.85,           // threshold
  );
  composer.addPass(bloomPass);

  // Output pass
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // Resize handler
  const resize = () => {
    rendererSize.set(canvas.clientWidth, canvas.clientHeight);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    composer.setSize(canvas.clientWidth, canvas.clientHeight);
  };
  window.addEventListener("resize", resize);

  // Render function – call once per frame
  const render = () => {
    composer.render();
  };

  return { composer, render, resize };
}

/** Creates a chaos composer: RenderPass → UnrealBloomPass → ChromaticAberration ShaderPass → OutputPass.
 * The chromatic aberration + glitch shader uniforms are driven by audioEnergy (0..1 voice energy).
 * Returns an `updateAudioEnergy(e)` function to drive the CA/glitch intensity each frame. */
export function createChaosComposer(
  renderer: THREE.WebGLRenderer,
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera
): {
  composer: EffectComposer;
  render: () => void;
  resize: () => void;
  bloomPass: UnrealBloomPass;
  updateAudioEnergy: (e: number) => void;
  updateTime: (t: number) => void;
  updateGlitchIntensity: (i: number) => void;
} {
  const composer = new EffectComposer(renderer);

  // Render pass – draws the scene to the composer's render target
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  // Bloom pass – strength pulsed by caller via bloomPass.strength
  const rendererSize = new THREE.Vector2(canvas.clientWidth, canvas.clientHeight);
  const bloomPass = new UnrealBloomPass(
    rendererSize,   // resolution
    1.5,            // base strength (pulsed by caller)
    0.4,            // radius
    0.85,           // threshold
  );
  composer.addPass(bloomPass);

  // Chromatic aberration + glitch ShaderPass
  const caShader = {
    uniforms: {
      tDiffuse: { value: null },
      time: { value: 0 },
      audioEnergy: { value: 0 },
      glitchIntensity: { value: 0.5 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float time;
      uniform float audioEnergy;
      uniform float glitchIntensity;
      varying vec2 vUv;

      // Hash function for noise
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
      }

      // Noise function
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
      }

      void main() {
        // Glitch flash: color inversion on high audio energy
        if (audioEnergy > 0.8 && mod(time * 40.0, 1.0) < 0.02) {
          vec4 color = texture(tDiffuse, vUv);
          gl_FragColor = vec4(1.0 - color.rgb, color.a);
          return;
        }

        // Noise distortion scaled by audio energy
        float noiseScale = 0.02 * audioEnergy * glitchIntensity;
        float distortionX = noise(vUv * 80.0 + time * 5.0) * noiseScale;
        float distortionY = noise(vUv * 80.0 + time * 5.0 + 100.0) * noiseScale;
        vec2 distortedUv = vUv + vec2(distortionX, distortionY);

        // Chromatic aberration: RGB channel split with audio-scaled offsets
        float caOffset = 0.008 * audioEnergy * glitchIntensity;
        vec2 redUv   = distortedUv + vec2(-caOffset, 0.0);
        vec2 greenUv = distortedUv;
        vec2 blueUv  = distortedUv + vec2(caOffset, 0.0);

        // Horizontal sine-wave tear effect
        float tearFreq = 15.0 + audioEnergy * 10.0;
        float tearAmp = 0.02 * audioEnergy * glitchIntensity;
        float horizontalTear = sin(time * 10.0 + vUv.y * tearFreq) * tearAmp;
        redUv.x += horizontalTear;
        blueUv.x += horizontalTear;

        float r = texture(tDiffuse, redUv).r;
        float g = texture(tDiffuse, greenUv).g;
        float b = texture(tDiffuse, blueUv).b;

        gl_FragColor = vec4(r, g, b, 1.0);
      `
  };

  const caPass = new ShaderPass(caShader);
  composer.addPass(caPass);

  // Output pass – final tone mapping + sRGB conversion
  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  // Resize handler
  const resize = () => {
    rendererSize.set(canvas.clientWidth, canvas.clientHeight);
    renderer.setSize(canvas.clientWidth, canvas.clientHeight);
    composer.setSize(canvas.clientWidth, canvas.clientHeight);
  };
  window.addEventListener("resize", resize);

  // Render function – call once per frame
  const render = () => {
    composer.render();
  };

  // Update CA/glitch audio energy uniform each frame
  const updateAudioEnergy = (e: number) => {
    const energy = Math.max(0, Math.min(1, e));
    caShader.uniforms.audioEnergy.value = energy;
  };

  // Update glitch intensity (0..1)
  const updateGlitchIntensity = (intensity: number) => {
    const t = Math.max(0, Math.min(1, intensity));
    caShader.uniforms.glitchIntensity.value = t;
  };

  // Update shader time uniform for glitch animations
  const updateTime = (t: number) => {
    caShader.uniforms.time.value = t;
  };

  return {
    composer,
    render,
    resize,
    bloomPass,
    updateAudioEnergy,
    updateGlitchIntensity,
    updateTime,
  };
}

/**
 * Load a designed 3D teacher (.glb) and animate it from the voice.
 *
 * Works with any glTF avatar that has blendshapes (morph targets): Ready Player Me and Avaturn exports
 * (ARKit names such as `jawOpen`, `eyeBlinkLeft`, or Oculus visemes such as `viseme_aa`), VRoid/VRM files
 * converted to .glb (`A`, `Blink`), and Blender characters with any of the names listed below.
 * If the file has no mouth blendshape, the head still moves and blinks where possible.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const MOUTH_KEYS = ["jawOpen", "viseme_aa", "viseme_AA", "mouthOpen", "MouthOpen", "Mouth_Open", "Fcl_MTH_A", "A", "aa", "vrc.v_aa"];
const BLINK_KEYS = ["eyeBlinkLeft", "eyeBlinkRight", "eyesClosed", "Fcl_EYE_Close", "Blink", "blink", "EyeBlink_L", "EyeBlink_R", "vrc.blink"];
const SMILE_KEYS = ["mouthSmile", "mouthSmileLeft", "mouthSmileRight", "Joy", "happy"];

interface MorphHandle {
  influences: number[];
  index: number;
}

export interface GlbAvatar {
  root: THREE.Object3D;
  /** Where the camera should aim: the head, in world units. */
  headY: number;
  hasMouth: boolean;
  update: (state: { dt: number; elapsed: number; mouth: number; speaking: number; listening: boolean; blink: number }) => void;
}

function collectMorphs(root: THREE.Object3D, keys: string[]): MorphHandle[] {
  const found: MorphHandle[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const dict = mesh.morphTargetDictionary;
    const influences = mesh.morphTargetInfluences;
    if (!dict || !influences) return;
    for (const key of keys) {
      const index = dict[key];
      if (typeof index === "number") found.push({ influences, index });
    }
  });
  return found;
}

function firstMatch(root: THREE.Object3D, keys: string[]): MorphHandle[] {
  // Use only the first key that exists anywhere, so e.g. `jawOpen` and `viseme_aa` are not both driven.
  for (const key of keys) {
    const handles = collectMorphs(root, [key]);
    if (handles.length > 0) return handles;
  }
  return [];
}

function findHeadBone(root: THREE.Object3D): THREE.Object3D | null {
  let head: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!head && /(^|[^a-z])head($|[^a-z])/i.test(obj.name) && !/top|end|neck/i.test(obj.name)) head = obj;
  });
  return head;
}

/** Load and frame an avatar so its head sits at y = 1.3 and it stands about 1.75 units tall. */
export async function loadGlbAvatar(url: string): Promise<GlbAvatar> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = gltf.scene;

  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = size.y > 0 ? 1.75 / size.y : 1;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);

  const head = findHeadBone(root);
  const headWorld = new THREE.Vector3();
  if (head) {
    head.getWorldPosition(headWorld);
  } else {
    const scaledBox = new THREE.Box3().setFromObject(root);
    headWorld.set(0, scaledBox.max.y - 0.12, 0);
  }
  root.position.set(-headWorld.x, 1.3 - headWorld.y, -headWorld.z);

  const mouth = firstMatch(root, MOUTH_KEYS);
  const blink = collectMorphs(root, BLINK_KEYS);
  const smile = collectMorphs(root, SMILE_KEYS);
  const baseHeadRotation = head ? head.rotation.clone() : null;

  return {
    root,
    headY: 1.3,
    hasMouth: mouth.length > 0,
    update: ({ elapsed, mouth: open, speaking, listening, blink: blinkAmount }) => {
      for (const m of mouth) m.influences[m.index] = Math.min(1, open * 0.85);
      for (const b of blink) b.influences[b.index] = blinkAmount;
      for (const s of smile) s.influences[s.index] = 0.12 + 0.18 * speaking;
      if (head && baseHeadRotation) {
        head.rotation.x = baseHeadRotation.x + Math.sin(elapsed * 3.2) * 0.035 * speaking;
        head.rotation.y = baseHeadRotation.y + Math.sin(elapsed * 0.6) * 0.06;
        head.rotation.z = baseHeadRotation.z + (listening ? 0.07 : 0) + Math.sin(elapsed * 0.5) * 0.02;
      } else {
        root.rotation.y = Math.sin(elapsed * 0.6) * 0.04;
      }
    },
  };
}

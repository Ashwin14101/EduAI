"use client";

import * as THREE from "three";
import { useEffect, useRef } from "react";

export interface AnimationMixerState {
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
}

/**
 * useAnimationMixer: Creates an AnimationMixer per animated mesh root and
 * returns the mixer plus named actions for bobbing, spinning, and pulsing.
 *
 * The caller drives mixer.update(delta) each frame and can modulate
 * action.timeScale or action.setEffectiveWeight from audio energy.
 *
 * Cleans up all actions and uncache the root on unmount or when root changes.
 */
export function useAnimationMixer(
  root: THREE.Object3D | null,
  options?: { duration?: number; bobAmplitude?: number; spinSpeed?: number }
): AnimationMixerState | null {
  const state = useRef<AnimationMixerState | null>(null);

  const duration = options?.duration ?? 2;
  const bobAmplitude = options?.bobAmplitude ?? 0.3;
  const spinSpeed = options?.spinSpeed ?? 1;

  useEffect(() => {
    // --- Cleanup previous mixer if root changed ---
    if (state.current) {
      state.current.mixer.stopAllAction();
      state.current.actions.forEach((action) => action.stop());
      state.current.actions.clear();
      state.current.mixer.uncacheRoot(state.current.mixer.getRoot());
      state.current = null;
    }

    if (!root) return undefined;

    // --- Create mixer for this root ---
    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();

    // --- Bobbing track: .position[y] oscillates up and down ---
    const bobTimes = [0, 0.5, 1];
    const bobValues = [0, bobAmplitude, 0];
    const bobTrack = new THREE.NumberKeyframeTrack(
      ".position[y]",
      bobTimes,
      bobValues
    );
    bobTrack.setInterpolation(THREE.InterpolateSmooth);

    const bobClip = new THREE.AnimationClip("bob", duration, [bobTrack]);
    const bobAction = mixer.clipAction(bobClip);
    bobAction.setLoop(THREE.LoopPingPong, Infinity);
    bobAction.play();
    actions.set("bob", bobAction);

    // --- Spinning track: .rotation[y] rotates full circle ---
    const spinTimes = [0, 1];
    const spinValues = [0, Math.PI * 2 * spinSpeed];
    const spinTrack = new THREE.NumberKeyframeTrack(
      ".rotation[y]",
      spinTimes,
      spinValues
    );
    spinTrack.setInterpolation(THREE.InterpolateLinear);

    const spinClip = new THREE.AnimationClip("spin", duration, [spinTrack]);
    const spinAction = mixer.clipAction(spinClip);
    spinAction.setLoop(THREE.LoopRepeat, Infinity);
    spinAction.play();
    actions.set("spin", spinAction);

    // --- Pulsing track: .material.opacity pulses (requires transparent material) ---
    const pulseTimes = [0, 0.5, 1];
    const pulseValues = [0.6, 1, 0.6];
    const pulseTrack = new THREE.NumberKeyframeTrack(
      ".material.opacity",
      pulseTimes,
      pulseValues
    );
    pulseTrack.setInterpolation(THREE.InterpolateSmooth);

    const pulseClip = new THREE.AnimationClip("pulse", duration, [pulseTrack]);
    const pulseAction = mixer.clipAction(pulseClip);
    pulseAction.setLoop(THREE.LoopPingPong, Infinity);
    pulseAction.play();
    actions.set("pulse", pulseAction);

    state.current = { mixer, actions };

    return () => {
      mixer.stopAllAction();
      actions.forEach((action) => action.stop());
      actions.clear();
      mixer.uncacheRoot(root);
    };
  }, [root, duration, bobAmplitude, spinSpeed]);

  return state.current;
}

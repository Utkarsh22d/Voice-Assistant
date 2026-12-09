// TOOLS SHARED BY BOTH AVATARS: loading the 3D library, sizing the picture, following the mouse, blinking, and smooth movement.
import { S } from './state.js';

/** Moves a number part of the way toward a target: lerp(0, 10, 0.1) is 1. Used to make motion smooth instead of jumpy. */
export const lerp = (a, b, t) => a + (b - a) * t;
/** Keeps a number between a minimum and a maximum. */
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Loads three.js and puts a transparent WebGL canvas (class `className`) inside the avatar box.
 * Returns { THREE, renderer, addons } or null when 3D is unavailable, in which case the CSS fallback face shows.
 */
export async function createRenderer(box, className, extraAddons = []) {
  try {
    const THREE = await import('three');
    const addons = await Promise.all(extraAddons.map(name => import(`three/addons/${name}`)));
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.domElement.className = className;
    box.appendChild(renderer.domElement);
    return { THREE, renderer, addons };
  } catch (e) {
    console.warn('3D avatar unavailable:', e);
    box.classList.add('fallback');
    return null;
  }
}

/** Returns fit(): call it every frame to keep the renderer and camera matched to the avatar box's size. */
export function createFitter(box, renderer, camera) {
  let width = 0,
    height = 0;
  return () => {
    const w = box.clientWidth,
      h = box.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
}

/** Where the mouse is relative to the avatar, from -1 to 1 on each axis (so the head can follow it). */
export function trackPointer(box) {
  const pointer = { x: 0, y: 0 };
  addEventListener('pointermove', e => {
    const r = box.getBoundingClientRect();
    pointer.x = clamp((e.clientX - (r.left + r.width / 2)) / 420, -1, 1);
    pointer.y = clamp((e.clientY - (r.top + r.height / 2)) / 420, -1, 1);
  });
  return pointer;
}

/** Returns blink(t): 0 when the eyes are open, up to 1 in the middle of a blink (one every 2.5 to 5.5 seconds). */
export function createBlinker() {
  let progress = 0,
    nextAt = 2;
  return t => {
    if (t > nextAt) {
      progress = 1;
      nextAt = t + 2.5 + Math.random() * 3;
    }
    progress = Math.max(0, progress - 0.16);
    return progress > 0 ? Math.abs(Math.sin(progress * Math.PI)) : 0;
  };
}

/** Runs frame() on every animation frame, but only while the page is in the given mode. */
export function animateWhile(mode, frame) {
  const tick = () => {
    requestAnimationFrame(tick);
    if (S.mode === mode) frame();
  };
  tick();
}

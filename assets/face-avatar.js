// The 3D portrait shown in RAG mode: a hand-painted, cartoon-style character with a body, hair and expressive eyes.
// It reacts to the conversation: it listens, thinks (with orbiting dots) and talks (mouth moves with the voice).
import { S, $ } from './state.js';
import { lerp, clamp, createRenderer, createFitter, trackPointer, createBlinker, animateWhile } from './avatar-kit.js';

// Colours of the soft light behind the head for each mood.
const MOOD_COLOR = { idle: 0x8fe3d8, listening: 0x1fbfae, thinking: 0xffc83d, speaking: 0xff9a6b };

const SKIN = 0xedb78f,
  SKIN_SHADE = 0xd9966f,
  NECK = 0xe0a982;
const HAIR = 0x2a1a16,
  SHIRT = 0x2a2830,
  OUTLINE = 0x2b1b17;

// Each tuft of hair: [x, y, z,  width, height, depth,  tilt]. Together they make a swept-up hairstyle.
const HAIR_TUFTS = [
  [-0.55, 1.02, 0.2, 0.4, 0.27, 0.34, 0.5],
  [-0.12, 1.14, 0.25, 0.44, 0.3, 0.36, 0.15],
  [0.32, 1.12, 0.2, 0.44, 0.3, 0.36, -0.3],
  [0.72, 0.92, 0.1, 0.36, 0.26, 0.32, -0.8],
  [-0.86, 0.8, 0.08, 0.32, 0.25, 0.3, 0.95],
  [0.02, 1.2, -0.2, 0.5, 0.3, 0.4, 0],
  [-0.4, 1.12, -0.12, 0.42, 0.28, 0.36, 0.3],
  [0.5, 1.08, -0.12, 0.42, 0.28, 0.36, -0.3],
  [0.92, 0.6, -0.1, 0.26, 0.3, 0.3, -0.2],
  [-0.98, 0.52, -0.05, 0.24, 0.3, 0.28, 0.2],
  [0.56, 0.78, 0.74, 0.34, 0.2, 0.2, -0.5],
  [-0.1, 0.86, 0.84, 0.38, 0.19, 0.2, 0.12],
  [-0.62, 0.76, 0.66, 0.3, 0.19, 0.2, 0.55],
];

export async function initFaceAvatar() {
  const box = $('#avatar');
  const setup = await createRenderer(box, 'av-face');
  if (!setup) return; // 3D is not available here, so the plain CSS face stays visible
  const { THREE, renderer } = setup;

  // ---- the stage: camera and soft, painted-looking lighting ----
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, -0.3, 8.6);
  camera.lookAt(0, -0.4, 0);

  scene.add(new THREE.AmbientLight(0xfff1e0, 1.5));
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.6);
  keyLight.position.set(2.5, 3.5, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x8fe3d8, 1.4);
  rimLight.position.set(-4, 2, -3);
  scene.add(rimLight);

  // ---- materials ----
  // "Toon" shading uses just four flat shades of each colour, like a painted animation cel.
  const shades = new THREE.DataTexture(new Uint8Array([120, 185, 235, 255]), 4, 1, THREE.RedFormat);
  shades.minFilter = shades.magFilter = THREE.NearestFilter;
  shades.needsUpdate = true;
  const toon = color => new THREE.MeshToonMaterial({ color, gradientMap: shades });
  const flat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, ...extra }); // one flat colour, ignores lights
  const outlineMaterial = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
  const skin = toon(SKIN),
    hair = toon(HAIR);

  /**
   * Adds a shape to `parent`. Options: p = position, s = scale (stretch), r = rotation,
   * o = outline thickness (draws a slightly bigger dark copy behind it, like an ink line).
   */
  function add(parent, geometry, material, { p = [0, 0, 0], s = [1, 1, 1], r = [0, 0, 0], o = 0 } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...p);
    mesh.scale.set(...s);
    mesh.rotation.set(...r);
    if (o) {
      const line = new THREE.Mesh(geometry, outlineMaterial);
      line.scale.setScalar(1 + o);
      mesh.add(line);
    }
    parent.add(mesh);
    return mesh;
  }
  const ball = (radius, widthSegments = 48, heightSegments = 36) =>
    new THREE.SphereGeometry(radius, widthSegments, heightSegments);

  // ---- body: neck, shoulders, and a dark collared shirt ----
  const body = new THREE.Group();
  scene.add(body);
  add(body, new THREE.CylinderGeometry(0.27, 0.31, 0.7, 32), toon(NECK), { p: [0, -1.2, 0] });
  add(body, ball(1, 48, 32), toon(SHIRT), { p: [0, -2.25, -0.05], s: [1.5, 0.95, 0.8], o: 0.03 });
  for (const side of [-1, 1]) {
    // the two collar flaps
    add(body, new THREE.BoxGeometry(0.44, 0.12, 0.3), toon(0x34313a), {
      p: [side * 0.3, -1.48, 0.5],
      r: [0.35, 0, side * -0.62],
      o: 0.06,
    });
  }
  add(body, new THREE.ConeGeometry(0.3, 0.5, 3), toon(NECK), {
    p: [0, -1.62, 0.55],
    r: [Math.PI + 0.25, 0, 0],
    s: [1, 1, 0.15],
  }); // the V of skin at the collar
  for (let i = 0; i < 3; i++)
    add(body, ball(0.045, 12, 10), toon(0x15141a), { p: [0, -1.85 - i * 0.32, 0.88 - i * 0.02] }); // shirt buttons

  // ---- head: skull, jaw and ears ----
  const head = new THREE.Group(); // head and face move together, so they share one group
  scene.add(head);
  add(head, ball(1, 96, 72), skin, { s: [1.0, 1.04, 0.96], o: 0.028 });
  add(head, ball(0.62, 48, 36), skin, { p: [0, -0.5, 0.28], s: [1, 0.78, 0.9] });
  for (const side of [-1, 1]) {
    add(head, ball(0.2, 24, 18), skin, { p: [side * 0.99, -0.02, -0.02], s: [0.5, 1.1, 0.8], o: 0.05 });
    add(head, ball(0.1, 16, 12), toon(SKIN_SHADE), { p: [side * 1.0, -0.02, 0.06], s: [0.35, 0.7, 0.5] });
  }

  // ---- hair: a cap over the skull plus a cluster of tufts and two sideburns ----
  add(head, new THREE.SphereGeometry(1.07, 64, 40, 0, Math.PI * 2, 0, Math.PI * 0.56), hair, {
    p: [0, 0.03, -0.06],
    r: [-0.62, 0, 0],
    o: 0.02,
  });
  for (const [x, y, z, w, h, d, tilt] of HAIR_TUFTS)
    add(head, ball(1, 24, 18), hair, { p: [x, y, z], s: [w, h, d], r: [0, 0, tilt], o: 0.06 });
  for (const side of [-1, 1])
    add(head, new THREE.CapsuleGeometry(0.07, 0.28, 6, 12), hair, {
      p: [side * 0.96, 0.12, 0.3],
      r: [0, 0, side * 0.12],
      o: 0.05,
    });

  // ---- eyes: big, glossy, painted eyes (white, iris, pupil and two sparkles) ----
  const eyes = [],
    pupils = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.37, 0.08, 0.86);
    add(eye, ball(0.21, 40, 30), flat(0xfffaf2), { s: [1.05, 0.86, 0.5] });
    const pupil = new THREE.Group(); // iris + pupil + sparkles slide together when the eyes look around
    pupil.position.z = 0.07;
    eye.add(pupil);
    add(pupil, ball(0.145, 32, 24), toon(0x6a3c24), { s: [1, 1.08, 0.5] });
    add(pupil, ball(0.082, 24, 18), flat(0x120c0a), { p: [0, 0, 0.035], s: [1, 1.05, 0.5] });
    add(pupil, ball(0.038, 16, 12), flat(0xffffff), { p: [0.05, 0.06, 0.06], s: [1, 1, 0.5] });
    add(pupil, ball(0.02, 12, 10), flat(0xffffff), { p: [-0.05, -0.05, 0.06], s: [1, 1, 0.5] });
    const lashes = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 28, Math.PI), flat(OUTLINE));
    lashes.position.set(0, 0.02, 0.05);
    lashes.scale.set(1.05, 0.9, 1);
    eye.add(lashes);
    head.add(eye);
    eyes.push(eye);
    pupils.push(pupil);
  }

  // ---- eyebrows ----
  const brows = [];
  for (const side of [-1, 1]) {
    const brow = add(head, new THREE.CapsuleGeometry(0.05, 0.28, 8, 16), hair, { p: [side * 0.38, 0.43, 0.9] });
    brow.rotation.z = Math.PI / 2;
    brow.userData.side = side;
    brows.push(brow);
  }

  // ---- nose, rosy cheeks and a hint of stubble ----
  add(head, ball(0.1, 20, 16), toon(SKIN_SHADE), { p: [0, -0.14, 0.97], s: [1, 0.8, 0.6] });
  add(head, new THREE.TorusGeometry(0.055, 0.012, 6, 16, Math.PI), flat(0x9a5a3e), {
    p: [0, -0.19, 1.0],
    r: [0, 0, Math.PI],
  });
  const cheekMaterial = flat(0xff7a7a, { transparent: true, opacity: 0.32 });
  for (const side of [-1, 1]) {
    const cheek = add(head, ball(0.16, 24, 16), cheekMaterial, { p: [side * 0.6, -0.17, 0.76], s: [1.1, 0.65, 0.2] });
    cheek.lookAt(side * 2, -0.17, 2);
  }
  add(head, ball(0.5, 32, 20), flat(OUTLINE, { transparent: true, opacity: 0.05 }), {
    p: [0, -0.52, 0.74],
    s: [0.9, 0.42, 0.3],
  });
  add(head, ball(0.3, 24, 16), flat(OUTLINE, { transparent: true, opacity: 0.07 }), {
    p: [0, -0.31, 0.94],
    s: [1.1, 0.22, 0.2],
  });

  // ---- mouth: a smile line that turns into an open mouth (dark inside, teeth, tongue) while talking ----
  const smile = add(head, new THREE.TorusGeometry(0.25, 0.03, 12, 40, Math.PI), flat(0x6e2f29), {
    p: [0, -0.28, 0.93],
    r: [0, 0, Math.PI],
  });
  const mouthInside = add(head, ball(0.5, 40, 30), flat(0x4a1713), { p: [0, -0.4, 0.86] });
  const teeth = add(head, ball(0.5, 24, 16), flat(0xfffaf2));
  const tongue = add(head, ball(0.5, 24, 18), flat(0xe8737c));

  // ---- extras: three dots that orbit the head while thinking, and two ripples while listening ----
  const orbitGroup = new THREE.Group();
  scene.add(orbitGroup);
  const orbiters = [0xffc83d, 0x14b8a6, 0xff6b4a].map(color => add(orbitGroup, ball(0.09, 20, 14), toon(color)));
  const ripples = [0, 1].map(() => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.014, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0 }),
    );
    scene.add(ring);
    return ring;
  });

  // ---- the animation, run once per frame while RAG mode is showing ----
  const fit = createFitter(box, renderer, camera);
  const pointer = trackPointer(box);
  const blinkAmount = createBlinker();
  const clock = new THREE.Clock();
  const moodGlow = new THREE.Color();

  let tiltX = 0,
    tiltY = 0,
    tiltZ = 0; // how far the head is turned
  let mouthOpen = 0;
  let orbitStrength = 0; // fades the orbiting dots in and out

  animateWhile('rag', () => {
    const t = clock.getElapsedTime();
    fit();
    const mood = S.mood;
    const speaking = mood === 'speaking' && S.talking;

    // Head: float gently, follow the mouse, or look around when thinking.
    head.position.y = Math.sin(t * 1.7) * 0.04;
    body.position.y = Math.sin(t * 1.7 + 0.4) * 0.02;
    let aimX = pointer.x,
      aimY = pointer.y;
    if (mood === 'thinking') {
      aimX = Math.cos(t * 1.6) * 0.6;
      aimY = -0.45 + Math.sin(t * 1.6) * 0.2;
    }
    tiltY = lerp(tiltY, aimX * 0.42, 0.08);
    tiltX = lerp(tiltX, aimY * 0.22, 0.08);
    tiltZ = lerp(tiltZ, mood === 'thinking' ? 0.1 : mood === 'listening' ? -0.05 : 0, 0.06);
    head.rotation.set(tiltX, tiltY, tiltZ);
    body.rotation.y = tiltY * 0.25;
    const swell = mood === 'listening' ? 1 + S.level * 0.04 : speaking ? 1 + S.pulse * 0.02 : 1; // tiny pulse with sound
    head.scale.setScalar(lerp(head.scale.x, swell, 0.25));
    moodGlow.setHex(MOOD_COLOR[mood]);
    rimLight.color.lerp(moodGlow, 0.07);

    // Eyes: blink now and then, open wider when listening, and glance toward where the head is aimed.
    const blink = blinkAmount(t);
    const eyeSize = mood === 'listening' ? 1.08 : 1;
    eyes.forEach(eye => eye.scale.set(eyeSize, eyeSize * (1 - blink * 0.92), 1));
    const glanceX = aimX * 0.06,
      glanceY = -aimY * 0.05 + (mood === 'thinking' ? 0.02 : 0);
    pupils.forEach(p => p.position.set(lerp(p.position.x, glanceX, 0.2), lerp(p.position.y, glanceY, 0.2), 0.07));

    // Brows: raised and tilted when thinking, lifted when listening, lively while speaking.
    brows.forEach(brow => {
      const side = brow.userData.side;
      let y = 0.43,
        tilt = 0;
      if (mood === 'thinking') {
        y = side > 0 ? 0.52 : 0.44;
        tilt = side > 0 ? 0.25 : 0;
      } else if (mood === 'listening') y = 0.5;
      else if (mood === 'speaking') y = 0.46 + Math.sin(t * 6) * 0.01;
      brow.position.y = lerp(brow.position.y, y, 0.12);
      brow.rotation.set(0, 0, Math.PI / 2 + (side > 0 ? -tilt : 0) + side * 0.06);
    });

    // Mouth: how far open it is follows the voice (speaking) or the microphone (listening).
    S.pulse *= 0.9;
    let wanted = 0; // 0 = closed, 1 = wide open
    if (speaking)
      wanted = clamp(0.28 + 0.3 * Math.abs(Math.sin(t * 13)) + 0.5 * S.pulse, 0, 1); // flaps with the voice
    else if (mood === 'listening')
      wanted = 0.08 + S.level * 0.5; // opens with the microphone
    else if (mood === 'thinking') wanted = 0.04; // slightly parted lips
    mouthOpen = lerp(mouthOpen, wanted, 0.3);
    const height = Math.max(0.001, mouthOpen * 0.2),
      width = 0.22 - mouthOpen * 0.03,
      centreY = -0.34 - height * 0.4;
    mouthInside.scale.set(width * 1.6, height * 1.9, 0.2);
    mouthInside.position.set(0, centreY, 0.875);
    mouthInside.visible = mouthOpen > 0.03;
    teeth.visible = mouthOpen > 0.12;
    teeth.scale.set(width * 1.45, Math.min(height * 0.55, 0.05), 0.12);
    teeth.position.set(0, centreY + height * 0.62, 0.9);
    tongue.visible = mouthOpen > 0.25;
    tongue.scale.set(width, height * 0.8, 0.12);
    tongue.position.set(0, centreY - height * 0.55, 0.87);
    smile.visible = mouthOpen < 0.12;
    smile.scale.setScalar(Math.max(0.01, 1 - clamp(mouthOpen * 8, 0, 1)));
    smile.position.y = lerp(smile.position.y, mood === 'thinking' ? -0.33 : -0.28, 0.1);

    // Thinking dots circle the head; listening ripples spread outward.
    orbitStrength = lerp(orbitStrength, mood === 'thinking' ? 1 : 0, 0.1);
    orbitGroup.visible = orbitStrength > 0.02;
    orbiters.forEach((dot, i) => {
      const angle = t * 2.2 + i * 2.094; // the three dots are spaced a third of a circle apart
      dot.position.set(Math.cos(angle) * 1.7, Math.sin(angle * 0.9) * 0.5 + 0.3, Math.sin(angle) * 1.7);
      dot.scale.setScalar(orbitStrength);
    });
    ripples.forEach((ring, i) => {
      const progress = (t * 0.6 + i * 0.5) % 1,
        on = mood === 'listening';
      ring.visible = on;
      ring.material.opacity = on ? (1 - progress) * 0.5 : 0;
      ring.scale.setScalar(0.9 + progress * 0.6);
      ring.rotation.x = Math.PI / 2 - 0.35;
      ring.position.y = 0.2;
    });

    renderer.render(scene, camera);
  });
}

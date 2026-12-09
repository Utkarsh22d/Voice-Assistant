// The 3D emoji avatar shown in Chat mode: a glossy yellow head wearing headphones.
// Its face changes with the conversation (happy, thinking, laughing...) and little emoji float out of it.
import { S, $ } from './state.js';
import { EXPR } from './expressions.js';
import { createFacePainter } from './face-painter.js';
import { lerp, clamp, createRenderer, createFitter, trackPointer, createBlinker, animateWhile } from './avatar-kit.js';

// The rim light and headphone caps glow a different colour for each mood.
const MOOD_COLOR = { idle: 0x6fe8ff, listening: 0x1fbfae, thinking: 0xffc83d, speaking: 0xff9a6b };
const HEAD_COLOR = 0xffc21a;

export async function initEmojiAvatar() {
  const box = $('#avatar');
  const setup = await createRenderer(box, 'av-emoji', ['environments/RoomEnvironment.js']);
  if (!setup) return; // 3D is not available here, so the plain CSS face stays visible
  const {
    THREE,
    renderer,
    addons: [{ RoomEnvironment }],
  } = setup;

  // ---- the stage: camera, lights, and reflections that make the head look glossy ----
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.15, 6.8);
  camera.lookAt(0, 0.08, 0);

  const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
  keyLight.position.set(3, 4, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x6fe8ff, 1.6);
  rimLight.position.set(-4, 2, -3);
  scene.add(rimLight);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xffd6b0, 0.5));

  /** A shiny, plastic-looking material. */
  const glossy = (color, extra = {}) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
      envMapIntensity: 0.8,
      ...extra,
    });

  // ---- the head: a slightly squashed yellow ball ----
  const rig = new THREE.Group(); // everything that moves together (head + headphones) lives in this group
  scene.add(rig);
  const headMaterial = glossy(HEAD_COLOR, {
    envMapIntensity: 0.45,
    sheen: 0.15,
    sheenColor: new THREE.Color(0xffe07a),
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 72), headMaterial);
  head.scale.set(1.04, 0.99, 1);
  rig.add(head);

  // The face is painted on a flat canvas, then wrapped around the front of the head like a curved sticker.
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 512;
  const paintFace = createFacePainter(faceCanvas);
  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.anisotropy = 4;
  const sticker = new THREE.Mesh(
    new THREE.SphereGeometry(1.014, 64, 48, Math.PI / 2 - 0.96, 1.92, Math.PI / 2 - 0.96, 1.92),
    new THREE.MeshBasicMaterial({
      map: faceTexture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  sticker.scale.copy(head.scale);
  rig.add(sticker);

  // ---- headphones: a band over the top and a cup on each ear ----
  const dark = glossy(0x24211d, { roughness: 0.35 });
  const glow = new THREE.MeshPhysicalMaterial({
    color: 0xffc83d,
    emissive: 0xffc83d,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    clearcoat: 1,
  });
  const band = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.07, 24, 96, Math.PI), dark);
  band.position.z = -0.04;
  rig.add(band);
  for (const side of [-1, 1]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.26, 48), dark);
    cup.rotation.z = Math.PI / 2;
    cup.position.set(side * 1.08, 0.02, -0.02);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.04, 40), glow);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(side * 1.225, 0.02, -0.02);
    rig.add(cup, cap);
  }

  // ---- floating emoji (hearts, stars, question marks...) that drift away from the head ----
  const emojiTextures = {};
  /** Turns an emoji character into a small image that 3D sprites can display (made once, then reused). */
  const emojiTexture = char =>
    (emojiTextures[char] ||= (() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const c = canvas.getContext('2d');
      c.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(char, 64, 70);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    })());

  const floaters = []; // the emoji currently floating around
  function spawnFloater(char) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: emojiTexture(char), transparent: true, depthWrite: false }),
    );
    const side = Math.random() < 0.5 ? -1 : 1; // appears on the left or the right of the head
    sprite.position.set(side * (1.1 + Math.random() * 0.5), 0.5 + Math.random() * 0.9, 0.3 + Math.random() * 0.4);
    sprite.userData = {
      driftX: side * (0.05 + Math.random() * 0.15), // slow sideways drift
      riseY: 0.35 + Math.random() * 0.35, // upward speed
      age: 0,
      lifetime: 1.8 + Math.random() * 0.8, // seconds it lives before disappearing
      size: 0.32 + Math.random() * 0.2,
      spin: (Math.random() - 0.5) * 0.8,
    };
    sprite.scale.setScalar(0.01);
    scene.add(sprite);
    floaters.push(sprite);
  }

  /** Moves every floating emoji a little, fades the old ones out, and removes the ones that have finished. */
  function updateFloaters(dt) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const sprite = floaters[i],
        f = sprite.userData;
      f.age += dt;
      const life = f.age / f.lifetime; // 0 when born, 1 when it should vanish
      sprite.position.x += f.driftX * dt;
      sprite.position.y += f.riseY * dt;
      sprite.material.rotation += f.spin * dt;
      const grow = Math.min(1, life * 6),
        shrink = life > 0.75 ? 1 - (life - 0.75) * 2 : 1;
      sprite.scale.setScalar(f.size * grow * shrink + 0.001);
      sprite.material.opacity = life > 0.7 ? 1 - (life - 0.7) / 0.3 : 1;
      if (life >= 1) {
        scene.remove(sprite);
        sprite.material.dispose();
        floaters.splice(i, 1);
      }
    }
  }

  // ---- the animation, run once per frame while Chat mode is showing ----
  const fit = createFitter(box, renderer, camera);
  const pointer = trackPointer(box);
  const blinkAmount = createBlinker();
  const clock = new THREE.Clock();
  const moodGlow = new THREE.Color(),
    headTint = new THREE.Color();

  let previousTime = 0;
  let pop = 0; // a quick bounce that plays each time the face changes
  let currentFace = '';
  let emojiTimer = 0; // counts up to the next floating emoji
  let tiltX = 0,
    tiltY = 0,
    tiltZ = 0; // how far the head is turned
  let lookX = 0,
    lookY = 0; // where the eyes glance
  let mouthOpen = 0;
  let lastPaint = 0;

  animateWhile('chat', () => {
    const t = clock.getElapsedTime();
    const dt = Math.min(0.05, t - previousTime);
    previousTime = t;
    fit();

    const mood = S.mood;
    const faceName = EXPR[S.expr] ? S.expr : 'idle';
    const face = EXPR[faceName];

    // A new face: bounce the head and puff out a few matching emoji.
    if (faceName !== currentFace) {
      currentFace = faceName;
      pop = 1;
      emojiTimer = 0;
      if (face.parts)
        for (let i = 0; i < 3; i++) setTimeout(() => spawnFloater(face.parts[i % face.parts.length]), i * 140);
    }
    // While the face lasts, keep sending out emoji at its own pace (but not while listening).
    if (face.parts && mood !== 'listening') {
      emojiTimer += dt * (face.rate || 1);
      if (emojiTimer > 1) {
        emojiTimer = 0;
        spawnFloater(face.parts[Math.floor(Math.random() * face.parts.length)]);
      }
    }

    // Head movement: gently float up and down, squash and pop, and follow the mouse (or look around when thinking).
    pop = Math.max(0, pop - dt * 2.2);
    const speaking = mood === 'speaking' && S.talking;
    const squash =
      1 +
      (pop > 0 ? Math.sin(pop * Math.PI) * 0.12 * Math.sin(pop * 14 + 1) : 0) +
      (speaking ? S.pulse * 0.03 : 0) +
      (mood === 'listening' ? S.level * 0.05 : 0);
    rig.position.y = Math.sin(t * 1.7) * 0.05 + (pop > 0 ? Math.sin(pop * Math.PI) * 0.12 : 0);

    let aimX = pointer.x,
      aimY = pointer.y;
    if (mood === 'thinking') {
      aimX = Math.cos(t * 1.4) * 0.5;
      aimY = -0.35 + Math.sin(t * 1.4) * 0.15;
    }
    tiltY = lerp(tiltY, aimX * 0.4, 0.08);
    tiltX = lerp(tiltX, aimY * 0.2, 0.08);
    tiltZ =
      lerp(tiltZ, mood === 'thinking' ? 0.12 : mood === 'listening' ? -0.05 : 0, 0.06) +
      (faceName === 'laugh' ? Math.sin(t * 22) * 0.03 : 0); // laughing makes the head shake a little
    rig.rotation.set(tiltX, tiltY, tiltZ);
    rig.scale.set(lerp(rig.scale.x, squash, 0.3), lerp(rig.scale.y, 2 - squash, 0.3), lerp(rig.scale.z, squash, 0.3));
    lookX = lerp(lookX, aimX, 0.15);
    lookY = lerp(lookY, aimY, 0.15);

    // Colours: the head tints with the face (e.g. orange for love) and the lights glow with the mood.
    headTint.setHex(face.tint || HEAD_COLOR);
    headMaterial.color.lerp(headTint, 0.1);
    moodGlow.setHex(MOOD_COLOR[mood]);
    rimLight.color.lerp(moodGlow, 0.07);
    glow.emissive.lerp(moodGlow, 0.07);

    // The mouth follows the voice (or the microphone), and the eyes blink now and then.
    S.pulse *= 0.9;
    let wanted = 0; // 0 = closed, 1 = wide open
    if (speaking)
      wanted = clamp(0.25 + 0.3 * Math.abs(Math.sin(t * 13)) + 0.5 * S.pulse, 0, 1); // flaps with the voice
    else if (mood === 'listening') wanted = S.level * 0.6; // opens with the microphone
    mouthOpen = lerp(mouthOpen, wanted, 0.3);
    if (t - lastPaint > 0.033) {
      // repaint the face about 30 times a second
      lastPaint = t;
      paintFace(faceName, mouthOpen, speaking, blinkAmount(t), lookX, lookY, t);
      faceTexture.needsUpdate = true;
    }

    updateFloaters(dt);
    renderer.render(scene, camera);
  });
}

// Paints the emoji avatar's face (eyes, brows, mouth, blush, tears) onto a flat 2D canvas.
// The 3D avatar then wraps that canvas around its yellow head like a sticker, so changing
// the face is just a matter of repainting this canvas many times a second.
import { EXPR } from './expressions.js';
import { clamp } from './avatar-kit.js';

const INK = '#3b2a14'; // the dark brown used for every line of the face
const SIZE = 512; // the canvas is 512 x 512 pixels
const MIDDLE = SIZE / 2; // x position of the nose line
const EYE_Y = 225; // how far down the eyes sit
const LEFT_EYE_X = 160,
  RIGHT_EYE_X = 352;
const TWO_PI = Math.PI * 2; // a full circle, used when drawing ellipses

/** Creates the painter. Call the returned function as: paint(faceName, mouthOpen, speaking, blink, lookX, lookY, time). */
export function createFacePainter(canvas) {
  const g = canvas.getContext('2d');

  // ---- tiny drawing helpers ------------------------------------------------------------

  /** A thick rounded line along part of a circle (used for smiles and happy closed eyes). */
  function arc(x, y, radius, from, to, width = 15) {
    g.strokeStyle = INK;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(x, y, radius, from, to);
    g.stroke();
  }

  /** A filled oval. */
  function oval(x, y, radiusX, radiusY, color) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, radiusX, radiusY, 0, 0, TWO_PI);
    g.fill();
  }

  /** A rounded rectangle path (the caller then fills or strokes it). */
  function roundedRect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /** A thick dark line through the given points. */
  function line(points, width = 15) {
    g.strokeStyle = INK;
    g.lineWidth = width;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  }

  function heart(x, y, size, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + size * 0.9);
    g.bezierCurveTo(x - size * 1.6, y - size * 0.1, x - size * 0.7, y - size * 1.3, x, y - size * 0.45);
    g.bezierCurveTo(x + size * 0.7, y - size * 1.3, x + size * 1.6, y - size * 0.1, x, y + size * 0.9);
    g.fill();
  }

  function star(x, y, radius, rotation) {
    g.fillStyle = '#FFE14D';
    g.strokeStyle = '#E8960C';
    g.lineWidth = 6;
    g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = rotation + (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 ? radius * 0.45 : radius; // alternate between the star's tips and its inner corners
      g.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }

  // ---- eyes ----------------------------------------------------------------------------

  /**
   * One eye. `side` is -1 for the left eye and +1 for the right one, `open` is how open the lid is (0 to 1),
   * and lookX / lookY say where the eye is glancing (-1 to 1).
   */
  function eye(type, side, x, open, lookX, lookY, time) {
    const y = EYE_Y;
    if (type === 'dot' || type === 'look') {
      // A plain dark eye with a small white sparkle. "look" glances up and away, as if thinking.
      const dx = type === 'look' ? -side * 4 - 8 : lookX * 7;
      const dy = type === 'look' ? -14 : lookY * 6;
      oval(x + dx, y + dy, 17, Math.max(3, 25 * open), INK);
      if (open > 0.5) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(x + dx - 5, y + dy - 8, 5.5, 0, TWO_PI);
        g.fill();
      }
    } else if (type === 'wide') {
      // A big surprised eye: white with a dark outline and a pupil that follows the mouse.
      g.fillStyle = '#fff';
      g.strokeStyle = INK;
      g.lineWidth = 8;
      g.beginPath();
      g.ellipse(x, y, 31, Math.max(4, 38 * open), 0, 0, TWO_PI);
      g.fill();
      g.stroke();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x + lookX * 9, y + lookY * 8, 14, 0, TWO_PI);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x + lookX * 9 - 4, y + lookY * 8 - 5, 4.5, 0, TWO_PI);
      g.fill();
    } else if (type === 'happy') {
      arc(x, y + 14, 24, Math.PI * 1.1, Math.PI * 1.9); // a smiling "^" shape
    } else if (type === 'closed') {
      arc(x, y - 8, 24, Math.PI * 0.1, Math.PI * 0.9); // a sleepy closed eye
    } else if (type === 'laugh') {
      line([
        [x - side * 22, y - 22],
        [x + side * 16, y],
        [x - side * 22, y + 22],
      ]); // squeezed shut ">" shape
    } else if (type === 'heart') {
      heart(x, y, 22 * (1 + 0.08 * Math.sin(time * 8)), '#E5484D'); // a beating heart
    } else if (type === 'star') {
      star(x, y, 36 * (1 + 0.06 * Math.sin(time * 7)), time * 0.6); // a slowly spinning star
    }
  }

  /** Sunglasses (drawn instead of eyes for the "cool" face). */
  function sunglasses() {
    g.fillStyle = '#16120f';
    for (const side of [-1, 1]) {
      roundedRect(MIDDLE + side * 96 - 54, 190, 108, 70, 26);
      g.fill();
    }
    g.strokeStyle = '#16120f';
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(MIDDLE - 44, 208);
    g.lineTo(MIDDLE + 44, 208);
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.28)'; // a little shine on each lens
    for (const side of [-1, 1]) {
      roundedRect(MIDDLE + side * 96 - 34, 202, 28, 12, 6);
      g.fill();
    }
  }

  // ---- eyebrows ------------------------------------------------------------------------

  function brows(type) {
    if (type === 'none') return;
    g.strokeStyle = INK;
    g.lineWidth = 13;
    g.lineCap = 'round';
    for (const side of [-1, 1]) {
      const centre = MIDDLE + side * 96;
      const lift = type === 'up' ? -16 : type === 'asym' ? (side > 0 ? -22 : 4) : 0; // "asym" raises just one brow
      const worried = type === 'worried'; // inner ends higher than outer ends
      const inner = centre - side * 34,
        outer = centre + side * 34;
      g.beginPath();
      g.moveTo(inner, (worried ? 150 : 165) + lift);
      g.quadraticCurveTo(centre, 150 + lift - (type === 'up' ? 6 : 0), outer, (worried ? 172 : 165) + lift);
      g.stroke();
    }
  }

  // ---- mouth ---------------------------------------------------------------------------

  /**
   * An open, talking mouth: dark inside, a row of teeth on top and a tongue at the bottom.
   * `depth` is how far open it is (0 to 1); `curve` is positive for a smile and negative for a frown.
   */
  function openMouth(depth, curve) {
    const halfWidth = 82,
      top = 322 - curve * 18,
      drop = 16 + depth * 70,
      smileBoost = Math.max(0, curve);
    const outline = () => {
      g.beginPath();
      g.moveTo(MIDDLE - halfWidth, top);
      g.quadraticCurveTo(MIDDLE, top + curve * 40, MIDDLE + halfWidth, top);
      g.quadraticCurveTo(
        MIDDLE + halfWidth * 0.9,
        top + drop + 30 * smileBoost,
        MIDDLE,
        top + drop + 42 * smileBoost + 10,
      );
      g.quadraticCurveTo(MIDDLE - halfWidth * 0.9, top + drop + 30 * smileBoost, MIDDLE - halfWidth, top);
    };
    g.fillStyle = '#4a1a10';
    outline();
    g.fill();
    g.save();
    outline();
    g.clip(); // keep teeth and tongue inside the lips
    g.fillStyle = '#fff';
    g.fillRect(MIDDLE - halfWidth, top - 8, halfWidth * 2, 24 + depth * 8);
    oval(MIDDLE, top + drop + 18, 40, 22 + depth * 8, '#E8737C');
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 9;
    g.lineJoin = 'round';
    outline();
    g.stroke();
  }

  function mouth(type, openAmount, speaking, time) {
    if (speaking && type !== 'o') {
      // While talking, every mouth shape opens and closes with the voice (sad faces keep a downturned mouth).
      const curve = type === 'frown' || type === 'wobble' ? -0.5 : 1;
      return openMouth(clamp(0.15 + openAmount * 0.85, 0, 1), curve);
    }
    switch (type) {
      case 'smile':
        return arc(MIDDLE, 290, 78, Math.PI * 0.16, Math.PI * 0.84);
      case 'grin':
        return openMouth(0.12, 1);
      case 'frown':
        return arc(MIDDLE, 420, 70, Math.PI * 1.2, Math.PI * 1.8);
      case 'small':
        return arc(MIDDLE, 330, 30, Math.PI * 0.15, Math.PI * 0.85, 13);
      case 'flat':
        return line([
          [206, 350],
          [312, 342],
        ]);
      case 'o': // a round "oh!" mouth that widens with the voice
        g.fillStyle = '#4a1a10';
        g.strokeStyle = INK;
        g.lineWidth = 9;
        g.beginPath();
        g.ellipse(MIDDLE, 345, 26 + openAmount * 8, 36 + openAmount * 24, 0, 0, TWO_PI);
        g.fill();
        g.stroke();
        return;
      case 'smirk':
        g.strokeStyle = INK;
        g.lineWidth = 15;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(194, 336);
        g.quadraticCurveTo(262, 372, 328, 318);
        g.stroke();
        return;
      case 'wobble': {
        // a nervous wavy line
        const points = [];
        for (let i = 0; i <= 6; i++) points.push([194 + i * 21, 352 + (i % 2 ? -9 : 9) + Math.sin(time * 6) * 2]);
        return line(points);
      }
      case 'tongue': // a smile with the tongue poking out
        arc(MIDDLE, 290, 78, Math.PI * 0.16, Math.PI * 0.84);
        g.fillStyle = '#E8737C';
        g.strokeStyle = INK;
        g.lineWidth = 8;
        roundedRect(226, 352, 60, 52 + Math.sin(time * 7) * 4, 26);
        g.fill();
        g.stroke();
        g.strokeStyle = '#C8505C';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(MIDDLE, 356);
        g.lineTo(MIDDLE, 384);
        g.stroke();
    }
  }

  // ---- put it all together -------------------------------------------------------------

  return function paint(faceName, openAmount, speaking, blink, lookX, lookY, time) {
    const face = EXPR[faceName] || EXPR.idle;
    g.clearRect(0, 0, SIZE, SIZE);

    if (face.blush) {
      // pink cheeks
      g.fillStyle = 'rgba(255,92,92,.38)';
      for (const side of [-1, 1]) {
        g.beginPath();
        g.ellipse(MIDDLE + side * 150, 300, 34, 22, 0, 0, TWO_PI);
        g.fill();
      }
    }

    brows(face.brows);

    const lid = 1 - blink; // how open the eyelids are right now
    if (face.eyes === 'shades') sunglasses();
    else if (face.eyes === 'wink') {
      // left eye normal, right eye a happy squint
      eye('dot', -1, LEFT_EYE_X, lid, lookX, lookY, time);
      eye('happy', 1, RIGHT_EYE_X, 1, lookX, lookY, time);
    } else {
      eye(face.eyes, -1, LEFT_EYE_X, lid, lookX, lookY, time);
      eye(face.eyes, 1, RIGHT_EYE_X, lid, lookX, lookY, time);
    }

    mouth(face.mouth, openAmount, speaking, time);

    if (face.tear) oval(LEFT_EYE_X + 10, 262 + ((time * 0.7) % 1) * 60, 10, 16, '#5BB8FF'); // a tear sliding down
    if (face.sweat) {
      // a sweat drop on the forehead
      g.fillStyle = '#5BB8FF';
      g.strokeStyle = '#2F86CC';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(420, 120);
      g.bezierCurveTo(396, 160, 396, 190, 420, 190);
      g.bezierCurveTo(444, 190, 444, 160, 420, 120);
      g.fill();
      g.stroke();
    }
  };
}

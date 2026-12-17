import * as THREE from 'three';

/**
 * Procedural textures. Generated at runtime on canvases so Stage 1 has no
 * external image dependencies. Later stages can swap these for compressed
 * KTX2/basis textures without changing the call sites.
 */

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [canvas, ctx];
}

/** Deterministic PRNG so textures are identical between reloads. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function finalize(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Blue artificial turf with fibre speckle. Tiles seamlessly. */
export function createTurfTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seeded(42);

  ctx.fillStyle = '#1761ba';
  ctx.fillRect(0, 0, size, size);

  // Fibre strokes: short, slightly lighter and darker lines in random directions.
  for (let i = 0; i < 9900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 2 + rand() * 4;
    const angle = rand() * Math.PI * 2;
    const light = rand() > 0.5;
    ctx.strokeStyle = light ? 'rgba(90,160,255,0.30)' : 'rgba(0,25,120,0.40)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }

  // Subtle low-frequency variation so the surface is not flat.
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 30 + rand() * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rand() > 0.5 ? 'rgba(60,130,255,0.06)' : 'rgba(0,20,100,0.067)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  return finalize(new THREE.CanvasTexture(canvas), 1, 1);
}

/** Chain-link fence: diamond mesh with transparent background (use alphaTest). */
export function createFenceTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#1c1f24';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';

  // Two families of diagonals that tile into a diamond pattern.
  const draw = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  draw(0, 0, size, size);
  draw(0, size, size, 0);
  // Wrap-around segments so the tile is seamless.
  draw(-size, 0, 0, size);
  draw(size, 0, 2 * size, size);
  draw(0, -size, size, 0);
  draw(0, 2 * size, size, size);

  return finalize(new THREE.CanvasTexture(canvas), 1, 1);
}

/**
 * Net texture: dark mesh grid on a transparent background.
 * Lines are thick enough that mipmapped alpha stays visible at distance.
 */
export function createNetTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(17,19,22,1)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  // Top and left edges of each cell: tiles seamlessly when repeated.
  ctx.moveTo(0, 3.5);
  ctx.lineTo(size, 3.5);
  ctx.moveTo(3.5, 0);
  ctx.lineTo(3.5, size);
  ctx.stroke();
  return finalize(new THREE.CanvasTexture(canvas), 1, 1);
}

/** Dense fibrous texture for the padel ball. */
export function createBallFeltTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seeded(7);
  ctx.fillStyle = '#d9f52a';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 0.75 + rand() * 0.25;
    ctx.fillStyle = `rgba(${Math.floor(200 * shade)},${Math.floor(230 * shade)},${Math.floor(30 * shade)},0.6)`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
  return finalize(new THREE.CanvasTexture(canvas), 1, 1);
}

/** Neutral concrete for the surrounding slab, terraces and floor. */
export function createConcreteTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = seeded(99);
  ctx.fillStyle = '#7d7f83';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2500; i++) {
    const v = 90 + Math.floor(rand() * 60);
    ctx.fillStyle = `rgba(${v},${v},${v + 4},0.25)`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
  }
  // Expansion joints.
  ctx.strokeStyle = 'rgba(40,40,44,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);
  return finalize(new THREE.CanvasTexture(canvas), 1, 1);
}

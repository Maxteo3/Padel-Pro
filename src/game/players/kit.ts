import * as THREE from 'three';
import type { PlayerProfile } from './roster';

// UV layout: centre front at 1/4, centre back at 3/4. The print follows
// the cross sections of the shirt, including the breathing animation.
export function shirtMaterial(p: PlayerProfile) {
  if (typeof document === 'undefined') return new THREE.MeshStandardMaterial({ color: p.shirt });
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const trim = p.trim,
    text = ['tomas','alex','bruno'].includes(p.id) ? trim : '#ffffff';
  const base = new THREE.Color(p.shirt);
  const shade = (n: number) => '#' + base.clone().multiplyScalar(n).getHexString();
  const g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, shade(1.24));
  g.addColorStop(0.44, p.shirt);
  g.addColorStop(1, shade(0.34));
  c.fillStyle = g;
  c.fillRect(0, 0, 1024, 512);
  const patch = (color: string, points: number[]) => {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fill();
  };
  for (let i = -4; i < 14; i++) {
    const y = i * 57;
    patch(i % 2 ? '#ffffff0a' : '#00000009', [0, y, 512, y - 136, 512, y - 112, 0, y + 26]);
    patch('#0b275220', [0, y, 512, y - 136, 512, y - 132, 0, y + 4]);
  }
  for (const x of [256, 768]) {
    for (const side of [-1, 1]) {
      c.save();
      c.translate(x, 0);
      c.scale(side, 1);
      patch(shade(0.38), [180, 0, 256, 0, 256, 512, 182, 512, 215, 260]);
      patch(trim, [175, 512, 189, 512, 216, 227]);
      patch(shade(0.53), [63, 0, 218, 0, 244, 124, 182, 80, 105, 47]);
      patch(trim, [78, 10, 236, 55, 236, 76, 93, 23]);
      patch(text, [100, 34, 237, 83, 237, 90]);
      c.restore();
    }
  }
  c.textAlign = 'center';
  c.fillStyle = text;
  c.font = 'italic 900 187px Arial,sans-serif';
  c.fillText(p.number, 768, 322, 226);
  c.font = '900 40px Arial,sans-serif';
  c.fillText(p.name.split(' ')[1].toUpperCase(), 768, 144, 232);
  c.font = 'italic 1000 55px Arial,sans-serif';
  c.fillText('PADEL', 256, 242, 177);
  c.fillStyle = trim;
  c.font = 'italic 900 45px Arial,sans-serif';
  c.fillText('PRO', 255, 282);
  for (let i = 0; i < 3; i++) {
    const x = 154 + i * 13;
    patch(text, [x, 135, x + 13, 110, x + 22, 110, x + 10, 135]);
  }
  c.fillStyle = shade(0.25);
  c.beginPath();
  c.arc(338, 123, 23, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = text;
  c.stroke();
  c.font = 'italic 900 21px Arial,sans-serif';
  c.fillStyle = text;
  c.fillText(p.number, 338, 131);
  for (let y = 0; y < 512; y += 5) {
    c.fillStyle = '#091b3824';
    for (let x = (y % 2) * 3; x < 1024; x += 6) c.fillRect(x, y, 2, 1);
  }
  c.fillStyle = trim;
  c.fillRect(0, 485, 1024, 6);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.88 });
}

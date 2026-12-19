import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

export interface PrisonTextures {
  cinderblock: THREE.CanvasTexture;
  concreteFloor: THREE.CanvasTexture;
  yardAsphalt: THREE.CanvasTexture;
  cafeteriaTile: THREE.CanvasTexture;
  securityFloor: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createPrisonTextures(maxAniso: number): PrisonTextures {
  // 1. Prison cinderblock concrete wall
  const [wallC, wallCtx] = makeCanvas(256, 256);
  wallCtx.fillStyle = '#474f5b';
  wallCtx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const cols = 4;
  const bw = 256 / cols;
  const bh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : bw / 2;
    for (let c = -1; c <= cols; c++) {
      const shade = 64 + Math.floor(Math.random() * 24);
      wallCtx.fillStyle = `rgb(${shade}, ${shade + 6}, ${shade + 13})`;
      wallCtx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, bh - 4);
      // subtle grime along top edge
      wallCtx.fillStyle = 'rgba(15,20,28,0.18)';
      wallCtx.fillRect(c * bw + offset + 2, r * bh + 2, bw - 4, 4);
    }
  }
  const cinderblock = finalizeColorTex(wallC, 4, 2, maxAniso);

  // 2. Concrete slab floor (Cell block & Taller)
  const [floorC, floorCtx] = makeCanvas(256, 256);
  floorCtx.fillStyle = '#3c434e';
  floorCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 45 + Math.random() * 35;
    floorCtx.fillStyle = `rgba(${v},${v + 3},${v + 6},0.22)`;
    floorCtx.fillRect(x, y, 4, 4);
  }
  floorCtx.strokeStyle = 'rgba(20,24,30,0.65)';
  floorCtx.lineWidth = 3;
  floorCtx.strokeRect(2, 2, 124, 124);
  floorCtx.strokeRect(130, 2, 124, 124);
  floorCtx.strokeRect(2, 130, 124, 124);
  floorCtx.strokeRect(130, 130, 124, 124);
  const concreteFloor = finalizeColorTex(floorC, 6, 4, maxAniso);

  // 3. Courtyard Asphalt
  const [yardC, yardCtx] = makeCanvas(256, 256);
  yardCtx.fillStyle = '#2d343f';
  yardCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 30 + Math.random() * 32;
    yardCtx.fillStyle = `rgba(${s},${s + 4},${s + 10},0.35)`;
    yardCtx.fillRect(x, y, 3, 3);
  }
  yardCtx.strokeStyle = 'rgba(217,155,38,0.16)';
  yardCtx.lineWidth = 4;
  yardCtx.strokeRect(6, 6, 244, 244);
  const yardAsphalt = finalizeColorTex(yardC, 4, 4, maxAniso);

  // 4. Cafeteria checkered tiles
  const [tileC, tileCtx] = makeCanvas(256, 256);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      tileCtx.fillStyle = (r + c) % 2 === 0 ? '#506068' : '#3a464d';
      tileCtx.fillRect(c * 32, r * 32, 32, 32);
    }
  }
  const cafeteriaTile = finalizeColorTex(tileC, 3, 4, maxAniso);

  // 5. Security Wing dark metallic grating
  const [secC, secCtx] = makeCanvas(256, 256);
  secCtx.fillStyle = '#262d38';
  secCtx.fillRect(0, 0, 256, 256);
  secCtx.strokeStyle = '#3b4657';
  secCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) {
    secCtx.beginPath();
    secCtx.moveTo(i, 0);
    secCtx.lineTo(i, 256);
    secCtx.stroke();
    secCtx.beginPath();
    secCtx.moveTo(0, i);
    secCtx.lineTo(256, i);
    secCtx.stroke();
  }
  const securityFloor = finalizeColorTex(secC, 6, 2, maxAniso);

  // 6. Yellow/Black hazard stripes
  const [hazC, hazCtx] = makeCanvas(128, 128);
  hazCtx.fillStyle = '#d99a18';
  hazCtx.fillRect(0, 0, 128, 128);
  hazCtx.fillStyle = '#1b1f26';
  for (let i = -128; i < 256; i += 32) {
    hazCtx.beginPath();
    hazCtx.moveTo(i, 0);
    hazCtx.lineTo(i + 16, 0);
    hazCtx.lineTo(i + 144, 128);
    hazCtx.lineTo(i + 128, 128);
    hazCtx.closePath();
    hazCtx.fill();
  }
  const hazardStripe = finalizeColorTex(hazC, 3, 1, maxAniso);

  // 7. Industrial Wood Crate
  const [crC, crCtx] = makeCanvas(128, 128);
  crCtx.fillStyle = '#7c5c3b';
  crCtx.fillRect(0, 0, 128, 128);
  crCtx.strokeStyle = '#4e3721';
  crCtx.lineWidth = 8;
  crCtx.strokeRect(4, 4, 120, 120);
  crCtx.beginPath();
  crCtx.moveTo(8, 8);
  crCtx.lineTo(120, 120);
  crCtx.moveTo(120, 8);
  crCtx.lineTo(8, 120);
  crCtx.stroke();
  crCtx.lineWidth = 2;
  for (let y = 24; y < 120; y += 24) {
    crCtx.beginPath();
    crCtx.moveTo(8, y);
    crCtx.lineTo(120, y);
    crCtx.stroke();
  }
  const woodCrate = finalizeColorTex(crC, 1, 1, maxAniso);

  // 8. Soft contact shadow radial decal
  const [shC, shCtx] = makeCanvas(64, 64);
  const grad = shCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 64, 64);
  const contactShadow = new THREE.CanvasTexture(shC);

  const list = [cinderblock, concreteFloor, yardAsphalt, cafeteriaTile, securityFloor, hazardStripe, woodCrate, contactShadow];
  return {
    cinderblock,
    concreteFloor,
    yardAsphalt,
    cafeteriaTile,
    securityFloor,
    hazardStripe,
    woodCrate,
    contactShadow,
    dispose: () => list.forEach((t) => t.dispose()),
  };
}

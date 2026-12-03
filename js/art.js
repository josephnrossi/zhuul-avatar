// generated pixel art: enemy billboards, sigil, noise textures
import { THREE } from './core.js';

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = false; return [c, x]; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; }
// painter with mirror helpers
function painter(x, w) {
  const p = {
    r(c, a, b, ww, hh) { x.fillStyle = c; x.fillRect(a, b, ww, hh); return p; },
    m(c, a, b, ww, hh) { x.fillStyle = c; x.fillRect(a, b, ww, hh); x.fillRect(w - a - ww, b, ww, hh); return p; }, // mirrored
    px(c, a, b) { x.fillStyle = c; x.fillRect(a, b, 1, 1); return p; },
    e(c, cx, cy, rx, ry) { x.fillStyle = c; for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) if ((i * i) / (rx * rx + .01) + (j * j) / (ry * ry + .01) <= 1) x.fillRect(cx + i, cy + j, 1, 1); return p; },
    ln(c, a, b, a2, b2) { x.fillStyle = c; const n = Math.max(Math.abs(a2 - a), Math.abs(b2 - b)) || 1; for (let i = 0; i <= n; i++) x.fillRect(Math.round(a + (a2 - a) * i / n), Math.round(b + (b2 - b) * i / n), 1, 1); return p; },
  };
  return p;
}
function shade(x, w, h) { // 1px dark outline for readability
  const d = x.getImageData(0, 0, w, h), o = x.createImageData(w, h); o.data.set(d.data);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (j * w + i) * 4; if (d.data[k + 3]) continue;
    const n = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const X = i + a, Y = j + b; return X >= 0 && Y >= 0 && X < w && Y < h && d.data[(Y * w + X) * 4 + 3] > 0; });
    if (n) { o.data[k] = 8; o.data[k + 1] = 4; o.data[k + 2] = 10; o.data[k + 3] = 255; } }
  x.putImageData(o, 0, 0);
}
const DRAW = {
  samas(p, f) { // CS SAMAS power armor: black, skull face, jet wings, rail gun
    p.m('#1c1d24', 1, 6, 6, 12).m('#2a2c36', 2, 7, 4, 9); // wings/jets
    p.r('#24262f', 7, 8, 10, 12).r('#353846', 8, 9, 8, 6); // torso
    p.e('#2b2d37', 12, 5, 4, 4).r('#cfd2c8', 10, 3, 4, 5).px('#b0121a', 10, 5).px('#b0121a', 13, 5).r('#1a1a1a', 11, 7, 2, 1); // skull helm
    p.m('#24262f', 8, 20, 3, 8).m('#3c3f4d', 8, 28, 3, 3); // legs
    p.r('#4a4d5a', 17, 10, 6, 3).r('#6b6f7c', 19, 9, 4, 1); // rail gun
    p.px('#cfd2c8', 11, 12).px('#cfd2c8', 12, 12).px('#cfd2c8', 11, 13); // skull emblem
    if (f) p.r('#fff2a0', 22, 9, 2, 4).r('#ffb030', 23, 8, 1, 6); else p.m('#ff7a20', 3, 18, 2, 2);
  },
  skelebot(p, f) {
    p.e('#a9aeb6', 10, 5, 4, 4).r('#d02020', 7, 4, 7, 2); // head + visor
    p.r('#8a8f98', 9, 9, 3, 2); // neck
    for (let i = 0; i < 4; i++) p.r('#b8bdc5', 6, 11 + i * 2, 9, 1); p.r('#7a7f88', 10, 11, 1, 9); // ribcage
    p.r('#9aa0a8', 8, 20, 5, 2).m('#a9aeb6', 7, 22, 2, 9).m('#7a7f88', 6, 30, 3, 2); // pelvis legs
    p.r('#a9aeb6', 4, 11, 2, 8).r('#a9aeb6', 15, 11, 2, 6).r('#3d4048', 13, 16, 7, 2); // arms + rifle
    if (f) p.r('#ff3030', 19, 15, 1, 4);
  },
  glitterboy(p, f) { // chrome armor, huge boom gun on right shoulder
    p.r('#c9d3dc', 7, 8, 16, 16).r('#eef6ff', 9, 9, 6, 6).r('#8b98a6', 7, 20, 16, 4); // torso
    p.r('#b5c0ca', 12, 2, 7, 7).r('#29323c', 13, 4, 5, 2).px('#7ff', 14, 4).px('#7ff', 16, 4); // head
    p.r('#aab5bf', 3, 9, 4, 12).r('#aab5bf', 23, 9, 4, 10); // arms
    p.r('#7e8a96', 22, 3, 6, 6).r('#5d6874', 25, 0, 3, 24).r('#3c444d', 25, 0, 3, 2); // boom gun
    p.r('#aab5bf', 8, 24, 6, 12).r('#aab5bf', 16, 24, 6, 12).r('#6a7581', 7, 35, 8, 4).r('#6a7581', 15, 35, 8, 4); // legs
    p.px('#ffffff', 10, 10).px('#ffffff', 11, 10).px('#ffffff', 20, 12);
    if (f) p.r('#ffffff', 24, 0, 5, 3).r('#fff6a0', 23, 0, 7, 1);
  },
  cyberknight(p, f) {
    p.r('#5a1a1a', 4, 9, 13, 16); // cape
    p.r('#6f7a86', 6, 9, 9, 11).r('#8d99a5', 7, 10, 7, 4).r('#c8a64a', 9, 11, 3, 3); // chest + cross
    p.r('#7d8894', 7, 2, 7, 7).r('#1b2028', 8, 5, 5, 1); // helm
    p.m('#6f7a86', 6, 20, 3, 10).m('#3f4650', 6, 29, 4, 3);
    p.r('#6f7a86', 15, 11, 3, 6);
    if (f) p.ln('#9ff3ff', 17, 15, 20, 1).ln('#3fd3ff', 18, 15, 21, 2); else p.ln('#9ff3ff', 17, 16, 19, 28).ln('#3fd3ff', 18, 16, 20, 28);
  },
  warlock(p, f) { // Federation of Magic warlock, robe and staff
    p.r('#2f2464', 5, 8, 10, 22).r('#43358c', 6, 9, 8, 6).r('#d0a640', 9, 8, 2, 22); // robe + trim
    p.e('#2f2464', 10, 5, 4, 4).r('#140f22', 8, 4, 4, 3).px('#ffd36b', 9, 5).px('#ffd36b', 11, 5); // hood + eyes
    p.r('#7a5a33', 16, 3, 1, 27).r('#3a2a18', 4, 12, 2, 6);
    p.e(f ? '#ffffff' : '#ff9a3a', 16, 2, 2, 2); if (f) p.e('#ff6a1a', 16, 2, 3, 3).e('#fff7c0', 16, 2, 1, 1);
  },
  blindwarrior(p, f) { // Splugorth Blind Warrior Woman: eyeless, tattoos, staff
    p.r('#7d5b46', 7, 9, 7, 10).r('#3a2d4f', 6, 17, 9, 4).m('#7d5b46', 7, 21, 2, 10);
    p.e('#a07a60', 10, 5, 3, 4).r('#a07a60', 8, 3, 5, 2).r('#4a3a2a', 7, 1, 7, 2); // eyeless face
    p.px('#2a6a8a', 8, 11).px('#2a6a8a', 12, 13).px('#2a6a8a', 9, 15).px('#2a6a8a', 11, 10); // tattoos
    p.r('#7d5b46', 4, 9, 2, 8).r('#7d5b46', 15, 9, 2, 8); p.r('#b8a070', 16, 2, 1, 28).e(f ? '#bff' : '#6fd', 16, 2, 1, 2);
  },
  slaver(p, f) { // Splugorth Slaver: hulking alien on a hover platform
    p.r('#3b3f4a', 2, 30, 36, 5).r('#6a7080', 4, 30, 32, 1).r(f ? '#ff9' : '#6cf', 8, 35, 24, 2);
    p.e('#58704a', 20, 18, 12, 11).e('#6e8a5c', 20, 15, 9, 7);
    p.e('#d8e070', 16, 13, 2, 2).e('#d8e070', 24, 13, 2, 2).px('#000', 16, 13).px('#000', 24, 13);
    p.e('#3a4a30', 20, 22, 5, 2);
    for (let i = 0; i < 4; i++) p.ln('#4a6040', 12 + i * 5, 26, 10 + i * 6, 30);
    p.r('#c0a030', 30, 12, 8, 2);
  },
  dragon(p, f) { // fire dragon, front view with wings spread
    p.e('#7a1c12', 14, 14, 13, 8).e('#7a1c12', 50, 14, 13, 8); // wings
    for (let i = 0; i < 5; i++) { p.ln('#3d0c08', 30 - i * 6, 8 + i, 4 + i * 2, 20); p.ln('#3d0c08', 34 + i * 6, 8 + i, 60 - i * 2, 20); }
    p.e('#a8321e', 32, 22, 8, 10).e('#d9a050', 32, 24, 4, 7); // body/belly
    p.e('#b23a22', 32, 9, 6, 5).r('#e8d080', 27, 4, 2, 4).r('#e8d080', 35, 4, 2, 4); // head + horns
    p.px('#ffee40', 29, 8).px('#ffee40', 35, 8).r('#300', 30, 12, 5, 1);
    p.r('#a8321e', 26, 31, 4, 7).r('#a8321e', 34, 31, 4, 7);
    if (f) p.e('#ffcc30', 32, 14, 3, 3).e('#fff2a0', 32, 14, 1, 2);
  },
  elemental(p, f) { // waste elemental (ally)
    p.e('#4d4a1c', 12, 18, 10, 9).e('#6a6526', 12, 12, 8, 8).e('#7d7a2e', 10, 10, 4, 3);
    p.e('#2c2a10', 12, 24, 9, 3); p.px('#c8ff40', 9, 11).px('#c8ff40', 14, 11).e('#1a1806', 12, 16, 3, f ? 3 : 1);
    for (let i = 0; i < 6; i++) p.px('#a8a040', 4 + i * 3, 20 + (i % 2) * 3);
  },
  avatar(p, f) { // her avatar's left-behind body (seen only during Mind Switch): robed priestess, organ crown
    p.r('#2a1220', 6, 10, 9, 22).r('#4a1e33', 7, 11, 7, 8).r('#6b2a45', 9, 10, 2, 22);
    p.e('#d9c6c0', 10, 6, 3, 4).px('#200', 9, 6).px('#200', 11, 6).r('#8a2a3a', 9, 8, 3, 1);
    for (let i = 0; i < 6; i++) p.ln('#c25a72', 10, 3, 3 + i * 3, i % 2 ? 0 : 1);
    p.r('#d9c6c0', 15, 16, 2, 2).r('#1a0a14', 16, 10, 1, 7);
  },
};
export const SPRITE_SIZE = { samas: [24, 32], skelebot: [20, 32], glitterboy: [30, 40], cyberknight: [22, 32], warlock: [20, 32], blindwarrior: [20, 32], slaver: [40, 38], dragon: [64, 40], elemental: [24, 28], avatar: [20, 34] };
const cache = {};
export function preloadSprites() { for (const t in SPRITE_SIZE) { spriteTex(t, 0); spriteTex(t, 1); } }
export function spriteTex(type, frame) {
  const k = type + frame; if (cache[k]) return cache[k];
  const [w, h] = SPRITE_SIZE[type]; const [c, x] = cv(w, h); DRAW[type](painter(x, w), frame); shade(x, w, h);
  return (cache[k] = tex(c));
}
export function noiseTex(n, base, varAmt, seed = 1) {
  const [c, x] = cv(n, n); const d = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const v = base + (Math.random() - 0.5) * varAmt; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = Math.max(0, Math.min(255, v)); d.data[i * 4 + 3] = 255; }
  x.putImageData(d, 0, 0); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; return t;
}
// Her symbol: sealed lips over an open, downward vesica, ringed by stitch marks
export function drawSigil(x, cx, cy, s, col = '#d9b3ff', inverted = false) {
  x.save(); x.translate(cx, cy); x.strokeStyle = col; x.fillStyle = col; x.lineWidth = Math.max(1, s * 0.06); x.lineCap = 'round';
  // stitch ring
  const n = 26; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + 0.11 * (i % 3); const r1 = s * 0.92, r2 = s * (i % 4 === 1 ? 0.78 : 0.83);
    x.beginPath(); x.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); x.lineTo(Math.cos(a + 0.05) * r2, Math.sin(a + 0.05) * r2); x.stroke(); }
  // vesica (downward-open)
  x.beginPath(); x.moveTo(0, -s * 0.05); x.quadraticCurveTo(s * 0.42, s * 0.3, 0, s * 0.68); x.quadraticCurveTo(-s * 0.42, s * 0.3, 0, -s * 0.05); x.closePath();
  x.globalAlpha = 0.85; x.fillStyle = '#0a0410'; x.fill(); x.globalAlpha = 1; x.stroke();
  x.beginPath(); x.moveTo(-s * 0.08, s * 0.62); x.lineTo(0, s * 0.72); x.lineTo(s * 0.08, s * 0.62); x.stroke();
  // lips
  const ly = -s * 0.32; x.beginPath(); x.moveTo(-s * 0.42, ly); x.quadraticCurveTo(-s * 0.2, ly - s * 0.2, 0, ly - s * 0.07); x.quadraticCurveTo(s * 0.2, ly - s * 0.2, s * 0.42, ly);
  x.quadraticCurveTo(0, ly + s * 0.22, -s * 0.42, ly); x.closePath(); x.globalAlpha = 0.5; x.fill(); x.globalAlpha = 1; x.stroke();
  x.beginPath(); if (inverted) { x.ellipse(0, ly, s * 0.3, s * 0.06, 0, 0, Math.PI * 2); } else { x.moveTo(-s * 0.42, ly); x.quadraticCurveTo(0, ly + s * 0.05, s * 0.42, ly); } x.stroke();
  x.restore();
}
export function sigilTex(size = 64, col = '#b06cff') { const [c, x] = cv(size, size); x.imageSmoothingEnabled = false; drawSigil(x, size / 2, size / 2, size * 0.45, col); return tex(c); }
// name-fragment glyph
export function fragTex() { const [c, x] = cv(16, 16); const p = painter(x, 16); p.e('#3a0a50', 8, 8, 7, 7).e('#c47bff', 8, 8, 4, 6).r('#fff0ff', 7, 3, 2, 10).r('#fff0ff', 5, 6, 6, 1).px('#fff', 10, 11); return tex(c); }

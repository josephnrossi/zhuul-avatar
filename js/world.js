// world: terrain heightmap, destructible voxels, structural collapse, debris physics, props, fire/goo/desecration, raycast
import { THREE, WX, WZ, WY, TCELL, TN, GRAV, G, P, rand, randi, pick, clamp, say } from './core.js';
import { noiseTex } from './art.js';
import { Audio } from './audio.js';
import { FX } from './fx.js';
import { Actors } from './actors.js';

const TV = TN + 1;
export const W = {
  scene: null, heights: new Float32Array(TV * TV), tcol: null, tmesh: null, tdirty: false, tcolDirty: false,
  grid: new Int32Array(WX * WY * WZ), cap: 22000, n: 0,
  vx: null, vy: null, vz: null, vm: null, vb: null, vmesh: null, vdirty: false,
  buildings: [], fire: new Float32Array(TN * TN), goo: new Float32Array(TN * TN), desec: new Uint8Array(TN * TN),
  burning: [], dcap: 2600, dn: 0, D: null, dmesh: null, props: [], zonesMesh: [],
};
export const MAT = [
  { name: 'concrete', c: [0.47, 0.45, 0.43], hp: 1 }, { name: 'darkconcrete', c: [0.32, 0.31, 0.31], hp: 1 },
  { name: 'rust', c: [0.45, 0.25, 0.14], hp: 1 }, { name: 'csblack', c: [0.12, 0.12, 0.15], hp: 2 },
  { name: 'csgrey', c: [0.33, 0.35, 0.4], hp: 2 }, { name: 'wood', c: [0.38, 0.26, 0.15], hp: 1, flam: 1 },
  { name: 'glass', c: [0.2, 0.3, 0.35], hp: 1 }, { name: 'skullpaint', c: [0.85, 0.85, 0.8], hp: 2 },
  { name: 'redlight', c: [0.9, 0.1, 0.08], hp: 1 }, { name: 'rock', c: [0.4, 0.33, 0.27], hp: 2 },
  { name: 'brick', c: [0.45, 0.2, 0.15], hp: 1 },
];
const tmpM = new THREE.Matrix4(), tmpC = new THREE.Color(), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
const vidx = (x, y, z) => (y * WZ + z) * WX + x;

// ---------- noise
function hash(i, j) { let h = (i * 374761393 + j * 668265263) ^ 0x5bd1e995; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, z) { const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }
function fbm(x, z) { return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.28 + vnoise(x * 4.3, z * 4.3) * 0.17; }

// ---------- terrain
export function terrainH(x, z) {
  const fx = clamp(x / TCELL, 0, TN - 0.001), fz = clamp(z / TCELL, 0, TN - 0.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = W.heights;
  const a = H[j * TV + i], b = H[j * TV + i + 1], c = H[(j + 1) * TV + i], d = H[(j + 1) * TV + i + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
function baseTerrainColor(i, j, h) {
  const n = hash(i * 3 + 7, j * 5 + 1), road = (i % 20 < 2 || j % 20 < 2);
  if (road) return [0.2 + n * 0.04, 0.19 + n * 0.04, 0.2 + n * 0.04];
  const t = clamp(h / 6, 0, 1); return [0.42 + n * 0.08 - t * 0.05, 0.34 + n * 0.06 - t * 0.04, 0.27 + n * 0.05];
}
function buildTerrain() {
  const H = W.heights;
  for (let j = 0; j < TV; j++) for (let i = 0; i < TV; i++) {
    let h = fbm(i * 0.05, j * 0.05) * 3.2 - 0.6; const ex = Math.min(i, j, TN - i, TN - j); if (ex < 10) h += (10 - ex) * 0.7; // ridge at edges
    if (i % 20 < 2 || j % 20 < 2) h = h * 0.75; // old roads, worn down
    H[j * TV + i] = Math.max(0, h);
  }
  const g = new THREE.BufferGeometry(), pos = new Float32Array(TV * TV * 3), col = new Float32Array(TV * TV * 3), uv = new Float32Array(TV * TV * 2), idx = [];
  for (let j = 0; j < TV; j++) for (let i = 0; i < TV; i++) { const k = j * TV + i; pos[k * 3] = i * TCELL; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = j * TCELL; uv[k * 2] = i * 0.5; uv[k * 2 + 1] = j * 0.5; }
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) { const a = j * TV + i, b = a + 1, c = a + TV, d = c + 1; idx.push(a, c, b, b, c, d); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  W.tcol = col; recolorAll();
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: noiseTex(32, 200, 90) });
  W.tmesh = new THREE.Mesh(g, m); W.scene.add(W.tmesh);
}
function recolorAll() { for (let j = 0; j < TV; j++) for (let i = 0; i < TV; i++) recolorVert(i, j); W.tcolDirty = true; }
function recolorVert(i, j) {
  const k = j * TV + i; let c = baseTerrainColor(i, j, W.heights[k]); const ci = Math.min(i, TN - 1), cj = Math.min(j, TN - 1), cell = cj * TN + ci;
  if (W.scorch && W.scorch[k]) { const s = W.scorch[k] / 255; c = [c[0] * (1 - s) + 0.05 * s, c[1] * (1 - s) + 0.04 * s, c[2] * (1 - s) + 0.04 * s]; }
  if (W.goo[cell] > 0) c = [0.22, 0.24, 0.07];
  if (W.desec[cell]) { const n = hash(i * 11, j * 13); c = n > 0.8 ? [0.55, 0.12, 0.3] : [0.13 + n * 0.06, 0.04, 0.1 + n * 0.05]; }
  W.tcol[k * 3] = c[0]; W.tcol[k * 3 + 1] = c[1]; W.tcol[k * 3 + 2] = c[2];
}
export function deformTerrain(x, z, r, depth) {
  const i0 = Math.max(0, Math.floor((x - r) / TCELL)), i1 = Math.min(TN, Math.ceil((x + r) / TCELL)), j0 = Math.max(0, Math.floor((z - r) / TCELL)), j1 = Math.min(TN, Math.ceil((z + r) / TCELL));
  if (!W.scorch) W.scorch = new Uint8Array(TV * TV);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(i * TCELL - x, j * TCELL - z); if (d > r) continue; const k = j * TV + i, f = 1 - d / r;
    W.heights[k] = Math.max(-6, W.heights[k] - depth * Math.sqrt(f)); W.scorch[k] = Math.min(255, W.scorch[k] + 200 * f + 40);
    W.tmesh.geometry.attributes.position.array[k * 3 + 1] = W.heights[k]; recolorVert(i, j);
  }
  W.tdirty = true; W.tcolDirty = true;
}
function paintCells(x, z, r, fn) {
  const i0 = Math.max(0, Math.floor((x - r) / TCELL)), i1 = Math.min(TN - 1, Math.floor((x + r) / TCELL)), j0 = Math.max(0, Math.floor((z - r) / TCELL)), j1 = Math.min(TN - 1, Math.floor((z + r) / TCELL));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot((i + 0.5) * TCELL - x, (j + 0.5) * TCELL - z) <= r) fn(j * TN + i, i, j);
}
const cellAt = (x, z) => clamp(Math.floor(z / TCELL), 0, TN - 1) * TN + clamp(Math.floor(x / TCELL), 0, TN - 1);
export function desecrate(x, z, r) { let n = 0; paintCells(x, z, r, (c, i, j) => { if (!W.desec[c]) { W.desec[c] = 1; n++; recolorVert(i, j); recolorVert(i + 1, j); recolorVert(i, j + 1); recolorVert(i + 1, j + 1); } }); if (n) W.tcolDirty = true; return n; }
export const isDesecrated = (x, z) => W.desec[cellAt(x, z)] === 1;
export function spillGoo(x, z, r, t = 12) { paintCells(x, z, r, (c, i, j) => { const was = W.goo[c] > 0; W.goo[c] = Math.max(W.goo[c], t); if (!was) { recolorVert(i, j); recolorVert(i + 1, j + 1); W.tcolDirty = true; } }); }
export const gooAt = (x, z) => W.goo[cellAt(x, z)] > 0;
export function ignite(x, z, r, t = 6) { paintCells(x, z, r, c => { W.fire[c] = Math.max(W.fire[c], t * rand(0.6, 1.2)); }); igniteVoxels(x, terrainH(x, z) + 1, z, r + 1); }
export const fireAt = (x, z) => W.fire[cellAt(x, z)] > 0;

// ---------- voxels
function initVoxels() {
  const geo = new THREE.BoxGeometry(1, 1, 1); const mat = new THREE.MeshLambertMaterial({ map: noiseTex(8, 215, 70) });
  W.vmesh = new THREE.InstancedMesh(geo, mat, W.cap); W.vmesh.count = 0; W.vmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  W.vmesh.setColorAt(0, tmpC.setRGB(1, 1, 1)); W.vmesh.frustumCulled = false; W.scene.add(W.vmesh);
  W.vx = new Int16Array(W.cap); W.vy = new Int16Array(W.cap); W.vz = new Int16Array(W.cap); W.vm = new Uint8Array(W.cap); W.vb = new Int16Array(W.cap); W.vcol = new Float32Array(W.cap * 3);
}
export const solid = (x, y, z) => { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); return x >= 0 && z >= 0 && y >= 0 && x < WX && z < WZ && y < WY && W.grid[vidx(x, y, z)] > 0; };
export function voxAt(x, y, z) { if (x < 0 || z < 0 || y < 0 || x >= WX || z >= WZ || y >= WY) return -1; return W.grid[vidx(x, y, z)] - 1; }
export function addVoxel(x, y, z, m, b, shadeN = 0.12) {
  if (W.n >= W.cap || x < 0 || z < 0 || y < 0 || x >= WX || z >= WZ || y >= WY) return; const k = vidx(x, y, z); if (W.grid[k]) return;
  const i = W.n++; W.grid[k] = i + 1; W.vx[i] = x; W.vy[i] = y; W.vz[i] = z; W.vm[i] = m; W.vb[i] = b;
  const c = MAT[m].c, n = (hash(x * 7 + y, z * 3 + y * 5) - 0.5) * shadeN * 2, ao = y % 4 === 0 ? 0.9 : 1;
  W.vcol[i * 3] = clamp((c[0] + n) * ao, 0, 1); W.vcol[i * 3 + 1] = clamp((c[1] + n) * ao, 0, 1); W.vcol[i * 3 + 2] = clamp((c[2] + n) * ao, 0, 1);
  tmpM.makeTranslation(x + 0.5, y + 0.5, z + 0.5); W.vmesh.setMatrixAt(i, tmpM); W.vmesh.setColorAt(i, tmpC.setRGB(W.vcol[i * 3], W.vcol[i * 3 + 1], W.vcol[i * 3 + 2])); W.vdirty = true;
}
// remove voxel by grid coords; returns its color triple or null
export function removeVoxel(x, y, z, debris = 0, ox, oy, oz, power = 8) {
  const i = voxAt(x, y, z); if (i < 0) return null; const col = [W.vcol[i * 3], W.vcol[i * 3 + 1], W.vcol[i * 3 + 2]], b = W.vb[i], m = W.vm[i];
  W.grid[vidx(x, y, z)] = 0; const last = --W.n;
  if (i !== last) { W.vx[i] = W.vx[last]; W.vy[i] = W.vy[last]; W.vz[i] = W.vz[last]; W.vm[i] = W.vm[last]; W.vb[i] = W.vb[last];
    W.vcol[i * 3] = W.vcol[last * 3]; W.vcol[i * 3 + 1] = W.vcol[last * 3 + 1]; W.vcol[i * 3 + 2] = W.vcol[last * 3 + 2];
    W.grid[vidx(W.vx[i], W.vy[i], W.vz[i])] = i + 1; W.vmesh.getMatrixAt(last, tmpM); W.vmesh.setMatrixAt(i, tmpM); W.vmesh.setColorAt(i, tmpC.setRGB(col[0] * 0 + W.vcol[i * 3], W.vcol[i * 3 + 1], W.vcol[i * 3 + 2])); }
  W.vdirty = true; G.stats.voxels++;
  if (b > 0 && W.buildings[b]) { const B = W.buildings[b]; B.count--; B.dirty = true; if (y >= B.y0 + 1 && y <= B.y0 + 2) B.base--; }
  if (debris && Math.random() < debris) {
    let vx = rand(-2, 2), vy = rand(1, 4), vz = rand(-2, 2);
    if (ox !== undefined) { const dx = x + 0.5 - ox, dy = y + 0.5 - oy, dz = z + 0.5 - oz, d = Math.hypot(dx, dy, dz) + 0.5; vx += dx / d * power; vy += dy / d * power * 0.7 + power * 0.25; vz += dz / d * power; }
    spawnDebris(x + 0.5, y + 0.5, z + 0.5, vx, vy, vz, col, rand(0.45, 0.85));
  }
  if (MAT[m].flam) W.burning = W.burning.filter(v => !(v.x === x && v.y === y && v.z === z));
  return col;
}
// destroy voxels in a sphere; returns count
export function blastVoxels(x, y, z, r, power = 10, debrisFrac = 0.5) {
  if (!(r > 0) || !isFinite(x + y + z)) return 0; if (r > 8) { G.perf.bigBlast = (G.perf.bigBlast || 0) + 1; r = 8; }
  let n = 0; const r2 = r * r;
  for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(WY - 1, Math.floor(y + r)); yy++)
    for (let zz = Math.max(0, Math.floor(z - r)); zz <= Math.min(WZ - 1, Math.floor(z + r)); zz++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx <= Math.min(WX - 1, Math.floor(x + r)); xx++) {
        const dx = xx + 0.5 - x, dy = yy + 0.5 - y, dz = zz + 0.5 - z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > r2 || !W.grid[vidx(xx, yy, zz)]) continue;
        const i = W.grid[vidx(xx, yy, zz)] - 1; if (MAT[W.vm[i]].hp > 1 && d2 > r2 * 0.6 && Math.random() < 0.5) continue; // tougher armor plating
        removeVoxel(xx, yy, zz, debrisFrac, x, y, z, power); n++;
      }
  if (n > 3) Audio.play('crumble', { vol: Math.min(1, n / 30) });
  return n;
}
function igniteVoxels(x, y, z, r) {
  for (let yy = Math.max(0, Math.floor(y - r)); yy <= Math.min(WY - 1, y + r); yy++) for (let zz = Math.floor(z - r); zz <= z + r; zz++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
    const i = voxAt(xx, yy, zz); if (i >= 0 && MAT[W.vm[i]].flam && !W.burning.some(v => v.x === xx && v.y === yy && v.z === zz) && W.burning.length < 400) W.burning.push({ x: xx, y: yy, z: zz, t: rand(2, 5) });
  }
}

// ---------- buildings
function newB(name, x0, z0, x1, z1, y0, kind) { const B = { id: W.buildings.length, name, x0, z0, x1, z1, y0, y1: y0, count: 0, count0: 0, base: 0, base0: 0, dirty: false, kind, collapsed: false, destroyed: false }; W.buildings.push(B); return B; }
function flattenPad(x0, z0, x1, z1) {
  let h = 0, n = 0; for (let z = z0; z <= z1; z += 2) for (let x = x0; x <= x1; x += 2) { h += terrainH(x, z); n++; } h = Math.max(0, Math.round(h / n));
  const i0 = Math.floor((x0 - 2) / TCELL), i1 = Math.ceil((x1 + 2) / TCELL), j0 = Math.floor((z0 - 2) / TCELL), j1 = Math.ceil((z1 + 2) / TCELL);
  for (let j = Math.max(0, j0); j <= Math.min(TN, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(TN, i1); i++) W.heights[j * TV + i] = h;
  return h;
}
function finishB(B) { B.count0 = B.count = W.vb.slice(0, W.n).filter(b => b === B.id).length; B.base0 = B.base = 0; for (let i = 0; i < W.n; i++) if (W.vb[i] === B.id) { if (W.vy[i] >= B.y0 + 1 && W.vy[i] <= B.y0 + 2) B.base0++; B.y1 = Math.max(B.y1, W.vy[i]); } B.base = B.base0; }
function ruinTower(x0, z0, w, d, h) {
  const y0 = flattenPad(x0, z0, x0 + w, z0 + d), B = newB('Ruined tower', x0, z0, x0 + w - 1, z0 + d - 1, y0, 'tower'); const mat = Math.random() < 0.4 ? 10 : Math.random() < 0.5 ? 0 : 1;
  const tops = {}; for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) tops[x + ',' + z] = h - Math.floor(Math.pow(Math.random(), 3) * h * 0.5) - (fbm(x * 0.3 + x0, z * 0.3) > 0.62 ? 6 : 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
    if (y >= tops[x + ',' + z]) continue; const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1, floor = y % 4 === 0 && y > 0;
    if (edge) { const win = y % 4 >= 1 && y % 4 <= 2 && ((x + z) % 3 === 1) && x > 0 && z > 0 && x < w - 1 && z < d - 1; const door = y < 3 && y > 0 && ((x === Math.floor(w / 2) && (z === 0 || z === d - 1)));
      if (!(win || (edge && !(x === 0 || x === w - 1) && !(z === 0 || z === d - 1))) && !door) { /* corner/edge */ }
      if (win || door) continue; addVoxel(x0 + x, y0 + y, z0 + z, (x === 0 || x === w - 1) && (z === 0 || z === d - 1) ? 1 : (Math.random() < 0.05 ? 2 : mat), B.id); }
    else if (floor && Math.random() > 0.15) addVoxel(x0 + x, y0 + y, z0 + z, 1, B.id);
    else if (y === 0) addVoxel(x0 + x, y0, z0 + z, 1, B.id);
  }
  finishB(B); return B;
}
function bunker(x0, z0, w, d, h, name) {
  const y0 = flattenPad(x0 - 2, z0 - 2, x0 + w + 2, z0 + d + 2), B = newB(name, x0, z0, x0 + w - 1, z0 + d - 1, y0, 'cs');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
    const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1; if (!(edge || y === 0 || y === h - 1)) continue;
    const slit = y === h - 2 && edge && (x + z) % 4 === 0; if (slit) continue; let m = (y === h - 1 || y === 0) ? 3 : 4;
    if (z === 0 && y >= 1 && y <= 3 && Math.abs(x - w / 2) < 2) { if (y <= 2 && Math.abs(x - w / 2) < 1) continue; m = 7; } // skull plate by the door
    addVoxel(x0 + x, y0 + y, z0 + z, m, B.id);
  }
  for (let i = 0; i < 4; i++) addVoxel(x0 + Math.floor(w / 2), y0 + h + i, z0 + Math.floor(d / 2), i === 3 ? 8 : 3, B.id); // antenna
  finishB(B); return B;
}
function radarTower(x0, z0, h) {
  const y0 = flattenPad(x0 - 2, z0 - 2, x0 + 5, z0 + 5), B = newB('CS comm tower', x0, z0, x0 + 3, z0 + 3, y0, 'cs');
  for (let y = 0; y < h; y++) for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) { const corner = (x === 0 || x === 3) && (z === 0 || z === 3); if (corner || (y % 5 === 0 && (x === 0 || z === 0 || x === 3 || z === 3))) addVoxel(x0 + x, y0 + y, z0 + z, 3, B.id); }
  for (let x = -3; x < 7; x++) for (let z = 0; z < 2; z++) addVoxel(x0 + x, y0 + h, z0 + 1 + z, x === 2 ? 8 : 4, B.id);
  finishB(B); return B;
}
function shack(x0, z0) {
  const w = randi(5, 7), d = randi(5, 7), h = 4, y0 = flattenPad(x0, z0, x0 + w, z0 + d), B = newB('Shanty', x0, z0, x0 + w - 1, z0 + d - 1, y0, 'shack');
  for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) { const edge = x === 0 || z === 0 || x === w - 1 || z === d - 1; if ((edge && y < h && !(z === 0 && x === 2 && y < 3)) || y === h) addVoxel(x0 + x, y0 + y, z0 + z, y === h && Math.random() < 0.3 ? 2 : 5, B.id); }
  finishB(B); return B;
}
function wallRun(x0, z0, len, dir, h) { const y0 = Math.round(terrainH(x0, z0)), B = newB('Barrier', x0, z0, x0 + (dir ? 0 : len), z0 + (dir ? len : 0), y0, 'wall');
  for (let i = 0; i < len; i++) for (let y = 0; y < h; y++) { if (i % 9 === 4 && y < 3) continue; const x = x0 + (dir ? 0 : i), z = z0 + (dir ? i : 0); addVoxel(x, Math.round(terrainH(x, z)) + y, z, y === h - 1 ? 3 : 4, B.id); } finishB(B); B.y0 = 0; return B; }

export function genWorld(seedPlan) {
  W.buildings.length = 0; newB('none', 0, 0, 0, 0, 0, 'none'); // id 0 reserved
  buildTerrain();
  const placed = [];
  const free = (x, z, w, d) => !placed.some(p => x < p[0] + p[2] + 4 && x + w + 4 > p[0] && z < p[1] + p[3] + 4 && z + d + 4 > p[1]) && x > 22 && z > 22 && x + w < WX - 22 && z + d < WZ - 22;
  const take = (x, z, w, d) => placed.push([x, z, w, d]);
  // CS outpost in the north
  const out = []; [[96, 34, 14, 10, 6, 'CS bunker A'], [130, 36, 12, 12, 7, 'CS command bunker'], [112, 58, 16, 8, 5, 'CS barracks']].forEach(([x, z, w, d, h, n]) => { take(x - 2, z - 2, w + 4, d + 4); out.push(bunker(x, z, w, d, h, n)); });
  take(150, 50, 6, 6); out.push(radarTower(151, 52, 24));
  wallRun(88, 28, 70, 0, 4); take(88, 28, 70, 1);
  // ruined city blocks
  const towers = []; let tries = 0;
  while (towers.length < 14 && tries++ < 400) { const w = randi(8, 12), d = randi(8, 12), x = randi(24, WX - 40), z = randi(70, WZ - 70); if (!free(x, z, w, d) || Math.hypot(x + w / 2 - 120, z + d / 2 - 200) < 26) continue; take(x, z, w, d); towers.push(ruinTower(x, z, w, d, randi(9, 22))); }
  let s = 0; tries = 0; while (s < 6 && tries++ < 300) { const x = randi(30, WX - 40), z = randi(150, WZ - 30); if (!free(x, z, 7, 7) || Math.hypot(x - 120, z - 200) < 18) continue; take(x, z, 7, 7); shack(x, z); s++; }
  // rubble rocks
  for (let k = 0; k < 40; k++) { const x = randi(25, WX - 25), z = randi(25, WZ - 25); if (!free(x, z, 3, 3)) continue; const y = Math.round(terrainH(x, z)); const B = newB('Rubble', x, z, x + 2, z + 2, y, 'rubble');
    for (let i = 0; i < randi(4, 12); i++) addVoxel(x + randi(0, 2), y + randi(0, 1), z + randi(0, 2), pick([0, 1, 9, 2]), B.id); finishB(B); }
  // rebuild terrain mesh heights after pads
  const pos = W.tmesh.geometry.attributes.position.array; for (let k = 0; k < TV * TV; k++) pos[k * 3 + 1] = W.heights[k]; W.tdirty = true; recolorAll();
  return { outpost: out, towers };
}

// ---------- structural collapse
function checkStructure(B) {
  B.dirty = false; if (B.kind === 'none' || B.kind === 'rubble') return;
  if (B.count0 > 0 && (B.count < B.count0 * 0.4 || B.collapsed) && !B.destroyed) { B.destroyed = true; G.onBuildingDestroyed && G.onBuildingDestroyed(B); }
  const list = []; for (let i = 0; i < W.n; i++) if (W.vb[i] === B.id) list.push(i);
  if (!list.length) return;
  // total base failure: everything above ground level falls
  const baseFail = B.base0 > 8 && B.base < B.base0 * 0.62 && B.kind !== 'wall' && B.kind !== 'shack';
  if (baseFail) { const loose = []; for (const i of list) if (W.vy[i] > B.y0) loose.push([W.vx[i], W.vy[i], W.vz[i]]); if (loose.length) { collapse(B, loose); B.destroyed || (B.destroyed = true, G.onBuildingDestroyed && G.onBuildingDestroyed(B)); } return; }
  const keyOf = (x, y, z) => x + ',' + y + ',' + z; const set = new Map(); for (const i of list) set.set(keyOf(W.vx[i], W.vy[i], W.vz[i]), i);
  const seen = new Set(), q = [];
  for (const i of list) { const x = W.vx[i], y = W.vy[i], z = W.vz[i]; if (y <= B.y0 + (B.kind === 'wall' ? 99 : 0) || (y <= terrainH(x + 0.5, z + 0.5) + 0.6)) { if (baseFail && y > B.y0) continue; const k = keyOf(x, y, z); seen.add(k); q.push([x, y, z]); } }
  while (q.length) { const [x, y, z] = q.pop(); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const k = keyOf(x + a, y + b, z + c); if (!seen.has(k) && set.has(k)) { seen.add(k); q.push([x + a, y + b, z + c]); } } }
  const loose = []; for (const [k, i] of set) if (!seen.has(k)) loose.push([W.vx[i], W.vy[i], W.vz[i]]);
  if (!loose.length) return;
  collapse(B, loose);
}
function collapse(B, cells) {
  const big = cells.length > 500, lean = [rand(-1, 1), rand(-1, 1)], cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2;
  const clusters = new Map();
  for (const [x, y, z] of cells) {
    const i = voxAt(x, y, z); if (i < 0) continue; const col = [W.vcol[i * 3], W.vcol[i * 3 + 1], W.vcol[i * 3 + 2]]; removeVoxel(x, y, z, 0);
    if (big) { const k = (x >> 1) + ',' + (y >> 1) + ',' + (z >> 1); if (!clusters.has(k)) clusters.set(k, [x, y, z, col]); }
    else spawnDebris(x + 0.5, y + 0.5, z + 0.5, lean[0] * (y - B.y0) * 0.15 + rand(-0.4, 0.4), rand(-0.5, 0.5), lean[1] * (y - B.y0) * 0.15 + rand(-0.4, 0.4), col, rand(0.7, 1), { spin: 1 });
  }
  for (const [, [x, y, z, col]] of clusters) spawnDebris(x + 1, y + 1, z + 1, lean[0] * (y - B.y0) * 0.15 + rand(-0.5, 0.5), rand(-0.5, 0.5), lean[1] * (y - B.y0) * 0.15 + rand(-0.5, 0.5), col, rand(1.5, 2), { spin: 1 });
  if (cells.length > 40) { B.collapsed = true; Audio.play('collapse', { vol: Math.min(1, cells.length / 300) }); G.shake = Math.max(G.shake, Math.min(1.2, cells.length / 400));
    for (let k = 0; k < 40; k++) FX.dust(cx + rand(-6, 6), B.y0 + rand(0, 6), cz + rand(-6, 6), 2.2); say(B.name + ' collapses', '#ffcf9a', 2); }
}

// ---------- debris (physics cubes)
function initDebris() {
  const geo = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshLambertMaterial({ map: noiseTex(8, 215, 70) });
  W.dmesh = new THREE.InstancedMesh(geo, mat, W.dcap); W.dmesh.count = 0; W.dmesh.frustumCulled = false; W.dmesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); W.dmesh.setColorAt(0, tmpC.setRGB(1, 1, 1)); W.scene.add(W.dmesh);
  W.D = []; for (let i = 0; i < W.dcap; i++) W.D.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, sx: 0, sy: 0, sz: 0, s: 1, r: 0, g: 0, b: 0, rest: 0, life: 0, hurl: 0, dmg: 0, held: 0, float: 0 });
}
export function spawnDebris(x, y, z, vx, vy, vz, col, s = 0.7, o = {}) {
  if (W.dn >= W.dcap) { // recycle the oldest resting piece
    let best = -1, bl = 1e9; for (let i = 0; i < W.dn; i += 7) { const d = W.D[i]; if (!d.held && d.life < bl) { bl = d.life; best = i; } } if (best < 0) return null; removeDebris(best);
  }
  const d = W.D[W.dn++]; Object.assign(d, { x, y, z, vx, vy, vz, rx: rand(6), ry: rand(6), rz: rand(6), sx: rand(-4, 4) * (o.spin || 1), sy: rand(-4, 4), sz: rand(-4, 4) * (o.spin || 1), s, r: col[0], g: col[1], b: col[2], rest: 0, life: rand(10, 18), hurl: o.hurl || 0, dmg: o.dmg || 0, held: 0, float: 0, mass: s * s * s });
  W.dmesh.setColorAt(W.dn - 1, tmpC.setRGB(col[0], col[1], col[2])); W.dmesh.instanceColor.needsUpdate = true; return d;
}
function removeDebris(i) { const last = --W.dn; if (i !== last) { const t = W.D[i]; W.D[i] = W.D[last]; W.D[last] = t; W.dmesh.setColorAt(i, tmpC.setRGB(W.D[i].r, W.D[i].g, W.D[i].b)); W.dmesh.instanceColor.needsUpdate = true; } }
function groundUnder(x, y, z) { // top of terrain or a solid voxel beneath y
  let g = terrainH(x, z); const xi = Math.floor(x), zi = Math.floor(z); for (let yy = Math.min(WY - 1, Math.floor(y)); yy >= Math.max(0, Math.floor(g)); yy--) if (xi >= 0 && zi >= 0 && xi < WX && zi < WZ && W.grid[vidx(xi, yy, zi)]) return Math.max(g, yy + 1); return g;
}
export { groundUnder };
function updateDebris(dt) {
  const ts = G.timeStop > 0 ? 0 : 1; let i = 0;
  while (i < W.dn) {
    const d = W.D[i];
    if (ts && !d.held) {
      if (d.float > 0) { d.float -= dt; d.vy += (6 - d.vy) * dt * 2; } else d.vy -= GRAV * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.sx * dt; d.ry += d.sy * dt; d.rz += d.sz * dt;
      const g = groundUnder(d.x, d.y + 0.3, d.z) + d.s * 0.5;
      if (d.y < g) { d.y = g; if (d.vy < -3) { d.vy *= -0.3; if (d.s > 1.2 && Math.random() < 0.3) FX.dust(d.x, d.y, d.z, 1); } else d.vy = 0; d.vx *= 0.7; d.vz *= 0.7; d.sx *= 0.6; d.sy *= 0.6; d.sz *= 0.6; if (d.hurl && Math.hypot(d.vx, d.vz) < 4) d.hurl = 0; }
      else if (solid(d.x + Math.sign(d.vx) * 0.4, d.y, d.z) || solid(d.x, d.y, d.z + Math.sign(d.vz) * 0.4)) { if (d.hurl && Math.hypot(d.vx, d.vy, d.vz) > 12) { blastVoxels(d.x, d.y, d.z, 1.2 + d.s * 0.5, 6, 0.6); } d.vx *= -0.3; d.vz *= -0.3; }
      if (d.hurl) Actors.debrisHit(d);
      const sp = Math.abs(d.vx) + Math.abs(d.vy) + Math.abs(d.vz); if (sp < 0.3) d.rest += dt; d.life -= dt;
      if (d.x < -20 || d.x > WX + 20 || d.z < -20 || d.z > WZ + 20 || d.y < -20) d.life = -1;
    }
    let sc = d.s; if (d.life < 1) sc *= Math.max(0, d.life);
    if (d.life <= 0) { removeDebris(i); continue; }
    tmpE.set(d.rx, d.ry, d.rz); tmpQ.setFromEuler(tmpE); tmpS.set(sc, sc, sc); tmpP.set(d.x, d.y, d.z); tmpM.compose(tmpP, tmpQ, tmpS); W.dmesh.setMatrixAt(i, tmpM); i++;
  }
  W.dmesh.count = W.dn; W.dmesh.instanceMatrix.needsUpdate = true;
}

// ---------- props (vehicles, barrels): voxel models with rigid-body-ish physics
const PROP_DEF = {
  apc: { name: 'CS APC', hp: 1800, cells: () => box(6, 3, 10, (x, y, z) => y === 2 && z > 6 && z < 9 ? [0.8, 0.8, 0.75] : y === 0 ? [0.06, 0.06, 0.08] : x === 0 || x === 5 ? [0.13, 0.13, 0.16] : [0.3, 0.32, 0.37]), scale: 0.5, fuel: 1 },
  car: { name: 'Wrecked car', hp: 400, cells: () => box(4, 2, 8, (x, y, z) => y === 1 && (z < 2 || z > 5) ? null : [0.42 + Math.random() * 0.08, 0.22, 0.12]), scale: 0.5, fuel: 1 },
  barrel: { name: 'Toxic barrel', hp: 60, cells: () => box(2, 3, 2, (x, y) => y === 1 ? [0.75, 0.62, 0.08] : [0.2, 0.32, 0.12]), scale: 0.4, fuel: 1, explode: 1 },
  crate: { name: 'Supply crate', hp: 120, cells: () => box(3, 3, 3, () => [0.36 + Math.random() * 0.05, 0.3, 0.16]), scale: 0.45 },
};
function box(w, h, d, f) { const c = []; for (let y = 0; y < h; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) { const col = f(x, y, z); if (col) c.push([x - w / 2 + 0.5, y + 0.5, z - d / 2 + 0.5, col]); } return c; }
const propGeo = {};
function voxGeo(cells, s) {
  const bg = new THREE.BoxGeometry(s, s, s).toNonIndexed(), bp = bg.attributes.position.array, bn = bg.attributes.normal.array, n = bp.length / 3;
  const pos = new Float32Array(cells.length * n * 3), nor = new Float32Array(cells.length * n * 3), col = new Float32Array(cells.length * n * 3);
  cells.forEach(([x, y, z, c], k) => { for (let v = 0; v < n; v++) { const o = (k * n + v) * 3; pos[o] = bp[v * 3] + x * s; pos[o + 1] = bp[v * 3 + 1] + y * s; pos[o + 2] = bp[v * 3 + 2] + z * s; nor[o] = bn[v * 3]; nor[o + 1] = bn[v * 3 + 1]; nor[o + 2] = bn[v * 3 + 2]; col[o] = c[0]; col[o + 1] = c[1]; col[o + 2] = c[2]; } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); return g;
}
const propMat = new THREE.MeshLambertMaterial({ vertexColors: true });
export function addProp(type, x, z, rot = rand(6.28)) {
  const D = PROP_DEF[type]; if (!propGeo[type]) { const cells = D.cells(); propGeo[type] = { g: voxGeo(cells, D.scale), cells }; }
  const m = new THREE.Mesh(propGeo[type].g, propMat); m.rotation.y = rot; W.scene.add(m);
  const p = { type, name: D.name, mesh: m, x, y: terrainH(x, z), z, vx: 0, vy: 0, vz: 0, rot, spin: 0, tilt: 0, hp: D.hp, hpMax: D.hp, held: 0, float: 0, hurl: 0, r: type === 'apc' ? 2.6 : type === 'car' ? 2 : 0.8, dead: false };
  W.props.push(p); return p;
}
export function damageProp(p, dmg, src) {
  if (p.dead) return; p.hp -= dmg; if (p.hp > 0) return; p.dead = true; W.scene.remove(p.mesh);
  const D = PROP_DEF[p.type], c = propGeo[p.type].cells, s = D.scale * 2;
  for (let k = 0; k < c.length; k += (c.length > 60 ? 2 : 1)) { const [x, y, z, col] = c[k]; const cs = Math.cos(p.rot), sn = Math.sin(p.rot); const wx = p.x + (x * cs + z * sn) * D.scale, wz = p.z + (-x * sn + z * cs) * D.scale;
    spawnDebris(wx, p.y + y * D.scale, wz, rand(-6, 6), rand(4, 12), rand(-6, 6), col, s * rand(0.6, 1)); }
  FX.explode(p.x, p.y + 1, p.z, D.explode ? 5 : 3.5); Audio.play('smallboom');
  if (D.fuel) ignite(p.x, p.z, 3, 8);
  if (D.explode) { spillGoo(p.x, p.z, 4); Actors.areaDamage(p.x, p.y + 1, p.z, 5, 600, { src: 'barrel', knock: 10 }); }
  else if (p.type === 'apc') Actors.areaDamage(p.x, p.y + 1, p.z, 6, 900, { src: 'apc', knock: 12 });
}
function updateProps(dt) {
  if (G.timeStop > 0) return;
  for (const p of W.props) {
    if (p.dead) continue;
    if (!p.held) {
      if (p.float > 0) { p.float -= dt; p.vy += (5 - p.vy) * dt * 2; } else p.vy -= GRAV * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      const g = groundUnder(p.x, p.y + 1, p.z);
      if (p.y < g) { const imp = -p.vy; p.y = g; p.vy = imp > 6 ? imp * 0.25 : 0; if (imp > 14) { damageProp(p, imp * 25); Actors.areaDamage(p.x, p.y, p.z, p.r + 1.5, imp * 20, { src: 'crush', knock: 6 }); blastVoxels(p.x, p.y, p.z, p.r * 0.7, 6, 0.4); FX.dust(p.x, p.y, p.z, 2); Audio.play('punch', { vol: 0.6 }); }
        p.vx *= 0.85; p.vz *= 0.85; p.spin *= 0.8; p.tilt *= 0.8; if (Math.hypot(p.vx, p.vz) < 3) p.hurl = 0; }
      const sp = Math.hypot(p.vx, p.vz);
      if (sp > 8 && (solid(p.x + p.vx * 0.05, p.y + 1, p.z + p.vz * 0.05))) { blastVoxels(p.x, p.y + 1, p.z, p.r + 0.5, sp * 0.5, 0.7); p.vx *= 0.4; p.vz *= 0.4; damageProp(p, sp * 30); }
      if (p.hurl && sp > 6) Actors.propHit(p);
    }
    p.mesh.position.set(p.x, p.y, p.z); p.mesh.rotation.set(p.tilt, p.rot, p.tilt * 0.5);
  }
  W.props = W.props.filter(p => !p.dead);
}

// ---------- fire, goo, burning voxels
let fireAcc = 0;
function updateEnv(dt) {
  if (G.timeStop > 0) return;
  fireAcc += dt; const step = fireAcc > 0.15; if (step) fireAcc = 0;
  for (let c = 0; c < TN * TN; c++) {
    const f = W.fire[c]; if (f <= 0) continue; W.fire[c] = f - dt; const i = c % TN, j = (c / TN) | 0, x = (i + Math.random()) * TCELL, z = (j + Math.random()) * TCELL;
    if (Math.random() < dt * 14) FX.fire(x, terrainH(x, z) + 0.2, z);
    if (step && f > 2 && Math.random() < 0.05) { const n = c + pick([1, -1, TN, -TN]); if (n >= 0 && n < TN * TN && W.fire[n] <= 0 && !W.desec[n] && Math.random() < 0.5) W.fire[n] = f * 0.7; }
    if (step && W.scorch) { const k = j * TV + i; if (W.scorch[k] < 200) { W.scorch[k] = Math.min(255, W.scorch[k] + 6); if (Math.random() < 0.1) { recolorVert(i, j); W.tcolDirty = true; } } }
  }
  for (const v of W.burning) { v.t -= dt; if (Math.random() < dt * 10) FX.fire(v.x + Math.random(), v.y + 1, v.z + Math.random());
    if (v.t <= 0) { v.dead = 1; removeVoxel(v.x, v.y, v.z, 0.3); if (Math.random() < 0.6) igniteVoxels(v.x, v.y, v.z, 1); } }
  W.burning = W.burning.filter(v => !v.dead);
  if (step) for (let c = 0; c < TN * TN; c += 1) { if (W.goo[c] > 0) { W.goo[c] -= 0.15; if (Math.random() < 0.02) { const i = c % TN, j = (c / TN) | 0; FX.bubble((i + Math.random()) * TCELL, (j + Math.random()) * TCELL); } } }
}

// ---------- raycast (voxel DDA + terrain)
export function raycast(ox, oy, oz, dx, dy, dz, maxD = 150, noVox = false) {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz); const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(1 / dx) : 1e9, tdy = dy ? Math.abs(1 / dy) : 1e9, tdz = dz ? Math.abs(1 / dz) : 1e9;
  let tx = dx ? (dx > 0 ? x + 1 - ox : ox - x) * tdx : 1e9, ty = dy ? (dy > 0 ? y + 1 - oy : oy - y) * tdy : 1e9, tz = dz ? (dz > 0 ? z + 1 - oz : oz - z) * tdz : 1e9;
  let t = 0, nx = 0, ny = 0, nz = 0, pt = 0;
  for (let it = 0; it < 600 && t <= maxD; it++) {
    if (!noVox && x >= 0 && z >= 0 && y >= 0 && x < WX && z < WZ && y < WY && W.grid[vidx(x, y, z)]) return { hit: 'voxel', d: t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, cx: x, cy: y, cz: z, nx, ny, nz };
    const py = oy + dy * t; if (py < terrainH(ox + dx * t, oz + dz * t)) { let a = pt, b = t; for (let k = 0; k < 8; k++) { const m = (a + b) / 2; if (oy + dy * m < terrainH(ox + dx * m, oz + dz * m)) b = m; else a = m; } return { hit: 'terrain', d: b, x: ox + dx * b, y: oy + dy * b, z: oz + dz * b, nx: 0, ny: 1, nz: 0 }; }
    pt = t;
    if (tx < ty && tx < tz) { t = tx; tx += tdx; x += sx; nx = -sx; ny = nz = 0; } else if (ty < tz) { t = ty; ty += tdy; y += sy; ny = -sy; nx = nz = 0; } else { t = tz; tz += tdz; z += sz; nz = -sz; nx = ny = 0; }
  }
  return { hit: null, d: maxD, x: ox + dx * maxD, y: oy + dy * maxD, z: oz + dz * maxD };
}
export function los(a, b) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < 0.01) return true; const r = raycast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d); return !r.hit || r.d >= d - 0.6; }

// ---------- init / update
export function initWorld(scene) { W.scene = scene; W.grid.fill(0); W.n = 0; initVoxels(); initDebris(); }
let structAcc = 0;
export function updateWorld(dt) {
  updateDebris(dt); updateProps(dt); updateEnv(dt);
  structAcc += dt; if (structAcc > 0.12) { structAcc = 0; let k = 0; for (const B of W.buildings) if (B.dirty && k++ < 3) checkStructure(B); }
  if (W.vdirty) { W.vmesh.count = W.n; W.vmesh.instanceMatrix.needsUpdate = true; W.vmesh.instanceColor.needsUpdate = true; W.vdirty = false; }
  if (W.tdirty) { W.tmesh.geometry.attributes.position.needsUpdate = true; W.tmesh.geometry.computeBoundingSphere(); W.tdirty = false; }
  if (W.tcolDirty) { W.tmesh.geometry.attributes.color.needsUpdate = true; W.tcolDirty = false; }
}
export { cellAt };

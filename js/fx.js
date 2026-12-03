// fx: particle systems, beams, rings, tentacles of the Intestinal Crown, first-person dagger
import { THREE, G, P, rand, pick } from './core.js';
import { terrainH } from './world.js';

const VS = `attribute float size; attribute vec4 pcol; varying vec4 vC; uniform float uScale;
void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(size*uScale/max(0.1,-mv.z), 1.0, 26.0); vC = pcol; }`;
const FS = `varying vec4 vC; void main(){ vec2 c = gl_PointCoord - 0.5; if(vC.a < 0.02 || dot(c,c) > 0.25) discard; gl_FragColor = vC; }`;
class PSys {
  constructor(n, additive) {
    this.n = n; this.c = 0; const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    this.v = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n); this.s0 = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('pcol', new THREE.BufferAttribute(this.col, 4)); g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.u = { uScale: { value: 200 } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.g = g;
  }
  add(x, y, z, vx, vy, vz, life, size, r, gg, b, a = 1, grav = 0, drag = 0, grow = 0) {
    let i = this.c; if (i >= this.n) { i = Math.floor(Math.random() * this.n); } else this.c++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = this.max[i] = life; this.size[i] = this.s0[i] = size; this.col[i * 4] = r; this.col[i * 4 + 1] = gg; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = this.a0[i] = a; this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow;
  }
  update(dt) {
    let i = 0; const frozen = G.timeStop > 0;
    while (i < this.c) {
      if (!frozen) {
        this.life[i] -= dt; if (this.life[i] <= 0) { this.kill(i); continue; }
        const k = i * 3; this.v[k + 1] -= this.grav[i] * dt; const dr = 1 - this.drag[i] * dt; this.v[k] *= dr; this.v[k + 1] *= dr; this.v[k + 2] *= dr;
        this.pos[k] += this.v[k] * dt; this.pos[k + 1] += this.v[k + 1] * dt; this.pos[k + 2] += this.v[k + 2] * dt;
        if (this.grav[i] > 0) { const h = terrainH(this.pos[k], this.pos[k + 2]); if (this.pos[k + 1] < h + 0.05) { this.pos[k + 1] = h + 0.05; this.v[k] *= 0.3; this.v[k + 1] = 0; this.v[k + 2] *= 0.3; } }
        const f = this.life[i] / this.max[i]; this.col[i * 4 + 3] = this.a0[i] * Math.min(1, f * 2.5); this.size[i] = this.s0[i] * (1 + this.grow[i] * (1 - f));
      }
      i++;
    }
    this.g.setDrawRange(0, this.c); this.g.attributes.position.needsUpdate = true; this.g.attributes.pcol.needsUpdate = true; this.g.attributes.size.needsUpdate = true;
  }
  kill(i) { const l = --this.c; if (i === l) return; for (const [arr, s] of [[this.pos, 3], [this.v, 3], [this.col, 4]]) for (let q = 0; q < s; q++) arr[i * s + q] = arr[l * s + q];
    for (const arr of [this.life, this.max, this.size, this.s0, this.grav, this.drag, this.grow, this.a0]) arr[i] = arr[l]; }
}
const dummy = new THREE.Object3D(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), cam = { c: null };
export const FX = {
  glow: null, soft: null, beams: [], rings: [], tents: [], viewmodel: null, swing: 0, swingDir: 1,
  init(scene, camera) {
    cam.c = camera; this.glow = new PSys(3500, true); this.soft = new PSys(3000, false); scene.add(this.soft.pts); scene.add(this.glow.pts);
    // beam meshes pool
    const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0, 0.5);
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; scene.add(m); this.beams.push({ m, t: 0 }); }
    // rings pool (ground target / desecration / AoE)
    for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ color: 0xff00ff, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); this.rings.push({ m, t: 0, life: 0, persist: 0 }); }
    // Intestinal Crown: 6 tentacles x 18 segments
    this.tmesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x5a1426 }), 6 * 18); this.tmesh.frustumCulled = false; this.tmesh.count = 0; scene.add(this.tmesh);
    const tc = new THREE.Color(); for (let i = 0; i < 6 * 18; i++) { const s = i % 18; this.tmesh.setColorAt(i, tc.setRGB(0.85 - s * 0.012 + (s % 3 === 0 ? 0.1 : 0), 0.38 + (s % 2) * 0.08, 0.42 - s * 0.006)); }
    for (let k = 0; k < 6; k++) this.tents.push({ ext: 0, want: 0, tip: new THREE.Vector3(), target: null, ph: rand(6.28), anchor: new THREE.Vector3((k < 3 ? -1 : 1) * (0.7 + (k % 3) * 0.25), -0.75 + (k % 3) * 0.22, -0.7) });
    // first-person view model: Ren-Kezheth + her hand
    const vm = new THREE.Group(); const lam = c => new THREE.MeshLambertMaterial({ color: c });
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.012, 0.26), new THREE.MeshBasicMaterial({ color: 0x1a0d22 })); blade.position.z = -0.2;
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.25), new THREE.MeshBasicMaterial({ color: 0xc49cff })); edge.position.set(0.02, 0, -0.2); this.edge = edge;
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.05), new THREE.MeshBasicMaterial({ color: 0x1a0d22 })); tip.position.z = -0.34; tip.rotation.y = 0.5;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), lam(0x5a1830)); guard.position.z = -0.065;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), lam(0xe6dcc4)); handle.position.z = 0;
    const knob = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.035), lam(0xd8ccb0)); knob.position.z = 0.06;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.05, 0.07), lam(0xc8b0ae)); hand.position.set(0.0, -0.02, 0.0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.065, 0.16), lam(0x3a1428)); sleeve.position.set(0.01, -0.03, 0.12);
    vm.add(blade, edge, tip, guard, handle, knob, hand, sleeve); vm.position.set(0.3, -0.27, -0.5); vm.rotation.set(0.35, 0.45, -0.35); vm.scale.setScalar(0.85); this.viewmodel = vm; camera.add(vm);
    this.vmBase = vm.position.clone(); this.vmRot = vm.rotation.clone();
    // the Stillborn God's arms: translucent membrane with drifting shapes inside
    const ga = new THREE.Group(), memb = new THREE.MeshLambertMaterial({ color: 0xd88a9a, emissive: 0x401018, transparent: true, opacity: 0.82 }), inner = new THREE.MeshBasicMaterial({ color: 0x5a1a2a });
    for (const sd of [-1, 1]) { const arm = new THREE.Group(); const fore = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 1.1), memb); fore.position.z = -0.2; const fist = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.27, 0.3), memb); fist.position.z = -0.85; for (let f = 0; f < 4; f++) { const fg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.22), memb); fg.position.set(-0.11 + f * 0.075, 0.08, -1.08); fg.rotation.x = 0.4; arm.add(fg); }
      arm.add(fore, fist); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), inner); b.position.set(rand(-0.1, 0.1), rand(-0.08, 0.08), -0.1 - i * 0.22); arm.add(b); }
      arm.position.set(sd * 0.8, -0.72, -0.6); arm.rotation.set(0.25, -sd * 0.25, 0); arm.userData.sd = sd; ga.add(arm); }
    ga.visible = false; camera.add(ga); this.godArms = ga;
  },
  setScale(h, fov) { if (!this.glow) return; const s = h / (2 * Math.tan(fov * Math.PI / 360)); this.glow.u.uScale.value = s; this.soft.u.uScale.value = s; },
  fire(x, y, z, s = 1) { this.glow.add(x, y, z, rand(-0.4, 0.4), rand(1.5, 3.5) * s, rand(-0.4, 0.4), rand(0.4, 0.9), rand(0.25, 0.5) * s, 1, rand(0.3, 0.6), 0.08, 0.9, -1, 1, -0.6); if (Math.random() < 0.3) this.soft.add(x, y + 1, z, rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), rand(1, 2), 0.6 * s, 0.1, 0.08, 0.08, 0.5, 0, 0.5, 2); },
  dust(x, y, z, s = 1) { for (let i = 0; i < 3; i++) this.soft.add(x + rand(-s, s), y + rand(0, s), z + rand(-s, s), rand(-2, 2) * s, rand(0.5, 2), rand(-2, 2) * s, rand(1.2, 2.5), rand(0.8, 1.6) * s, 0.42, 0.37, 0.32, 0.38, 0, 1.2, 2); },
  explode(x, y, z, r = 4, kind = 'fire') {
    const n = Math.min(90, 20 + r * 10);
    for (let i = 0; i < n; i++) { const a = rand(6.28), b = rand(-1, 1), s = rand(0.3, 1) * r * 3, c = Math.sqrt(1 - b * b);
      if (kind === 'fire') this.glow.add(x, y, z, Math.cos(a) * c * s, Math.abs(b) * s + 2, Math.sin(a) * c * s, rand(0.3, 0.9), rand(0.4, 0.9), 1, rand(0.4, 0.8), rand(0.05, 0.2), 1, 6, 3, -0.5);
      else if (kind === 'waste') this.glow.add(x, y, z, Math.cos(a) * c * s, Math.abs(b) * s + 2, Math.sin(a) * c * s, rand(0.4, 1), rand(0.4, 0.9), 0.55, 0.85, 0.12, 1, 6, 3, -0.5);
      else this.glow.add(x, y, z, Math.cos(a) * c * s, b * s, Math.sin(a) * c * s, rand(0.3, 0.7), 0.4, 0.7, 0.3, 1, 1, 0, 3); }
    for (let i = 0; i < n / 3; i++) this.soft.add(x + rand(-r, r) * 0.5, y + rand(0, r * 0.5), z + rand(-r, r) * 0.5, rand(-3, 3), rand(1, 4), rand(-3, 3), rand(1.5, 3), rand(1, 2) * r * 0.4, 0.12, 0.1, 0.1, 0.45, 0, 1, 2);
    this.ring(x, terrainH(x, z) + 0.1, z, r * 1.4, kind === 'waste' ? 0x99ff22 : 0xff7722, 0.4, true);
  },
  blood(x, y, z, n = 10, c = [0.5, 0.02, 0.04], sp = 4) { for (let i = 0; i < n; i++) this.soft.add(x, y, z, rand(-sp, sp), rand(0, sp * 1.3), rand(-sp, sp), rand(1, 3), rand(0.12, 0.3), c[0] * rand(0.8, 1.2), c[1], c[2], 1, 18, 0.5); },
  goo(x, y, z, n = 8) { this.blood(x, y, z, n, [0.32, 0.38, 0.06], 3); },
  spark(x, y, z, c = [1, 0.8, 0.4], n = 6, sp = 6) { for (let i = 0; i < n; i++) this.glow.add(x, y, z, rand(-sp, sp), rand(-sp, sp), rand(-sp, sp), rand(0.1, 0.35), rand(0.08, 0.2), c[0], c[1], c[2], 1, 10, 1); },
  magic(x, y, z, c, n = 6, sp = 1.5, size = 0.25, life = 0.6) { for (let i = 0; i < n; i++) this.glow.add(x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), z + rand(-0.2, 0.2), rand(-sp, sp), rand(-sp, sp), rand(-sp, sp), rand(life * 0.5, life), size * rand(0.6, 1.2), c[0], c[1], c[2], 1, 0, 1); },
  smoke(x, y, z, c = [0.3, 0.35, 0.1], s = 1.5) { this.soft.add(x, y, z, rand(-0.5, 0.5), rand(0.2, 1), rand(-0.5, 0.5), rand(1.5, 3), s * rand(0.7, 1.3), c[0], c[1], c[2], 0.45, 0, 0.8, 1.5); },
  bubble(x, z) { this.glow.add(x, terrainH(x, z) + 0.1, z, 0, rand(0.2, 0.6), 0, rand(0.4, 1), 0.2, 0.5, 0.7, 0.1, 0.8, 0, 0); },
  beam(from, to, color, width = 0.15, life = 0.05, slot) {
    const b = slot !== undefined ? this.beams[slot] : this.beams.slice(2).find(b => b.t <= 0); if (!b) return; b.fresh = true; b.t = life; const m = b.m; m.visible = true; m.material.color.setHex(color);
    m.position.copy(from); v1.subVectors(to, from); const L = v1.length(); m.scale.set(width, width, L); m.lookAt(to);
  },
  ring(x, y, z, r, color, life = 0.6, expand = false) { const g = this.rings.find(g => g.life <= 0 && !g.persist); if (!g) return null; g.m.visible = true; g.m.position.set(x, y, z); g.m.scale.set(r, r, r); g.r = r; g.m.material.color.setHex(color); g.life = g.max = life; g.expand = expand; g.m.material.opacity = 1; return g; },
  update(dt, time) {
    this.glow.update(dt); this.soft.update(dt);
    for (const b of this.beams) { if (b.fresh) { b.fresh = false; continue; } if (b.t > 0) { b.t -= dt; if (b.t <= 0) b.m.visible = false; } }
    for (const g of this.rings) { if (g.persist) continue; if (g.life > 0) { g.life -= dt; const f = g.life / g.max; g.m.material.opacity = f; if (g.expand) { const s = g.r * (1.6 - f * 0.6); g.m.scale.set(s, s, s); } if (g.life <= 0) g.m.visible = false; } }
    this.updateTentacles(dt, time); this.updateViewModel(dt, time);
  },
  // ---- tentacles
  updateTentacles(dt, time) {
    const c = cam.c; let n = 0;
    for (let k = 0; k < 6; k++) {
      const T = this.tents[k]; T.ext += (T.want - T.ext) * Math.min(1, dt * (T.want > T.ext ? 9 : 5)); if (T.ext < 0.02) continue;
      v1.copy(T.anchor); v1.y -= 0.1; c.localToWorld(v1); // root (world)
      if (T.target) v2.copy(T.target); else { v2.set(T.anchor.x * 2.5, T.anchor.y + 0.8, -2.5); c.localToWorld(v2); }
      T.tip.lerpVectors(v1, v2, T.ext);
      const L = v1.distanceTo(T.tip), segs = 18;
      // control point: arcs up and outward
      v3.set(T.anchor.x * 2.4, 0.9 + T.anchor.y * 0.5, -Math.max(2.5, L * 0.4)); c.localToWorld(v3);
      let px = v1.x, py = v1.y, pz = v1.z;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs, it = 1 - t; const w = Math.sin(time * 6 + T.ph + t * 7) * 0.25 * t * (1 - t) * 4;
        const x = it * it * v1.x + 2 * it * t * v3.x + t * t * T.tip.x + w, y = it * it * v1.y + 2 * it * t * v3.y + t * t * T.tip.y + Math.cos(time * 5 + T.ph + t * 5) * 0.15 * t, z = it * it * v1.z + 2 * it * t * v3.z + t * t * T.tip.z + w * 0.5;
        const sl = Math.hypot(x - px, y - py, z - pz), th = (0.11 + 0.04 * Math.sin(t * 40 + T.ph)) * (0.55 + Math.sin(Math.min(1, t * 2.5) * 1.57) * 0.6) * (1 - t * 0.55) * (P.form === 'stillborn' ? 6 : 1);
        dummy.position.set((x + px) / 2, (y + py) / 2, (z + pz) / 2); dummy.lookAt(x, y, z); dummy.scale.set(th, th * 0.85, sl * 1.15); dummy.updateMatrix(); this.tmesh.setMatrixAt(n++, dummy.matrix);
        px = x; py = y; pz = z;
      }
    }
    this.tmesh.count = n; this.tmesh.instanceMatrix.needsUpdate = true; this.tmesh.instanceColor && (this.tmesh.instanceColor.needsUpdate = true);
  },
  slash(dir = 1) { this.swing = 1; this.swingDir = dir; },
  updateViewModel(dt, time) {
    const vm = this.viewmodel; vm.visible = P.form === 'avatar' && !P.possess;
    this.godArms.visible = P.form === 'stillborn' && !P.possess; if (this.godArms.visible) { const s = this.swing > 0 ? Math.sin((1 - this.swing) * Math.PI) : 0; for (const a of this.godArms.children) { const sd = a.userData.sd; a.position.set(sd * 0.8 - (sd > 0 ? s * 0.9 : 0), -0.72 + Math.sin(time * 1.3 + sd) * 0.03 + (sd > 0 ? s * 0.25 : 0), -0.6 - (sd > 0 ? s * 0.4 : 0)); a.rotation.y = -sd * 0.25 + (sd > 0 ? s * 1.1 : 0); } }
    const bob = Math.sin(time * 9) * Math.min(1, Math.hypot(P.vel.x, P.vel.z) / 8) * 0.012;
    if (this.swing > 0) { this.swing = Math.max(0, this.swing - dt * 4.5); const s = Math.sin((1 - this.swing) * Math.PI);
      vm.position.set(this.vmBase.x - s * 0.3 * this.swingDir, this.vmBase.y + s * 0.08, this.vmBase.z - s * 0.12); vm.rotation.set(this.vmRot.x - s * 0.6, this.vmRot.y + s * 1.2 * this.swingDir, this.vmRot.z - s * 0.9 * this.swingDir); }
    else { vm.position.set(this.vmBase.x, this.vmBase.y + bob, this.vmBase.z); vm.rotation.copy(this.vmRot); }
    this.edge.material.color.setHSL(0.75 + Math.sin(time * 2) * 0.06, 0.8, 0.65 + Math.sin(time * 7) * 0.1); // reflects what's behind you, not light
  },
};

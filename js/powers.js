// powers: the avatar's controller, her sheet's powers, Shapes, Mind Switch, desecration, zones
import { THREE, G, P, GRAV, ROUND, rand, randi, pick, clamp, d6, d4, fmt, say, WX, WZ, WY } from './core.js';
import { W, terrainH, groundUnder, solid, blastVoxels, raycast, los, ignite, spillGoo, damageProp, desecrate, isDesecrated, removeVoxel, voxAt, spawnDebris, deformTerrain, MAT } from './world.js';
import { Actors, DEF } from './actors.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';

export const POWERS = [
  { id: 'disintegrate', name: 'Disintegrate', ic: 'DIS', pool: 'ppe', cost: 30000, per: 's', cd: 0.2, mode: 'channel', col: '#a8ff9a', desc: 'Hold: beam deletes matter, terrain and foes. 30k P.P.E./s' },
  { id: 'fireball', name: 'Waste-fire Fireball', ic: 'FIR', pool: 'ppe', cost: 12000, cd: 0.6, mode: 'tap', col: '#c8ff40', desc: 'Explodes, craters, spreads fire. Survivors are Marked.' },
  { id: 'tkforce', name: 'Telekinetic Force', ic: 'TK', pool: 'isp', cost: 8000, cd: 0.4, mode: 'hold', col: '#c79bff', desc: 'Hold: lift and crush a foe, vehicle or a chunk of wall. Release to hurl.' },
  { id: 'tkpunch', name: 'Telekinetic Punch', ic: 'PUN', pool: 'isp', cost: 3000, cd: 0.5, mode: 'tap', col: '#d8b8ff', desc: 'Cone of force that smashes walls and throws foes.' },
  { id: 'disruptor', name: 'Disruptor Bolt', ic: 'BOL', pool: 'isp', cost: 4000, cd: 0.3, mode: 'tap', col: '#ff70e0', desc: 'Fast psionic bolt, 2D6x100 M.D. (scaled).' },
  { id: 'blight', name: 'Unholy Blight', ic: 'BLI', pool: 'ppe', cost: 20000, cd: 2, mode: 'ground', r: 7, col: '#b070ff', desc: 'Hold to aim, release: a cloud that sickens and slows.' },
  { id: 'evard', name: "Evard's Black Tentacles", ic: 'EVA', pool: 'ppe', cost: 25000, cd: 3, mode: 'ground', r: 8, col: '#6040a0', desc: 'Hold to aim, release: black tentacles root and crush.' },
  { id: 'revgrav', name: 'Reverse Gravity', ic: 'REV', pool: 'ppe', cost: 45000, cd: 6, mode: 'ground', r: 10, col: '#80d0ff', desc: 'Hold to aim: everything in the area falls upward, then drops.' },
  { id: 'doom', name: 'Creeping Doom', ic: 'DOO', pool: 'ppe', cost: 40000, cd: 8, mode: 'ground', r: 6, col: '#8a7a40', desc: 'A swarm of waste-vermin that hunts and devours.' },
  { id: 'elementals', name: 'Summon Waste Elementals', ic: 'ELE', pool: 'ppe', cost: 60000, cd: 18, mode: 'tap', col: '#9aa040', desc: 'Three waste elementals that hunt and engulf.' },
  { id: 'horror', name: 'Unveil (H.F. 26)', ic: 'H.F', pool: 'ppe', cost: 20000, cd: 10, mode: 'tap', col: '#ffd36b', desc: 'Everyone in sight rolls on the Panic Table, +10 per repeat.' },
  { id: 'mindswitch', name: 'Mind Switch / Cycling', ic: 'MND', pool: 'isp', cost: 25000, cd: 3, mode: 'tap', col: '#ff9ad0', desc: 'Possess a foe and fight as it. Use again to cycle bodies.' },
  { id: 'timestop', name: 'Time Stop', ic: 'TIM', pool: 'ppe', cost: 150000, cd: 40, mode: 'tap', col: '#e0e0ff', desc: 'Six seconds where only she moves.' },
  { id: 'meteor', name: 'Meteor Swarm', ic: 'MET', pool: 'ppe', cost: 250000, cd: 45, mode: 'ground', r: 12, col: '#ff8a3a', desc: 'Ultimate. Four meteors level the target area.' },
  { id: 'opening', name: 'The Opening (1/mission)', ic: 'OPN', pool: 'ppe', cost: 0, cd: 1, mode: 'tap', col: '#ff3a7a', desc: 'Ren-Kezheth cuts a rift to her realm through a wall or floor. It swallows.' },
  { id: 'flood', name: 'Shape: The Flood', ic: 'FLD', pool: 'ppe', cost: 12000, per: 's', cd: 1, mode: 'toggle', col: '#7a8a20', desc: 'Become a living waste tide. Contact claims. 12k P.P.E./s' },
  { id: 'stillborn', name: 'Shape: The Stillborn God', ic: 'GOD', pool: 'ppe', cost: 0, cd: 1, mode: 'tap', col: '#ff5050', desc: '60-ft combat form for 25 s. Once per mission.' },
];
export const PW = Object.fromEntries(POWERS.map(p => [p.id, p]));
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), dirV = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
const held = { crown: [], tk: [] }; // grabbed objects
let channel = null, groundAim = null, heartT = 0;

export const Powers = {
  cam: null, assistDeg: 9,
  reset() {
    P.pos = new THREE.Vector3(120, 0, 205); P.pos.y = groundUnder(120, 60, 205); P.vel = new THREE.Vector3(); P.yaw = Math.PI; P.pitch = 0.05;
    Object.assign(P, { mdc: P.mdcMax, ppe: P.ppeMax, isp: P.ispMax, form: 'avatar', formT: 0, still: 0, desecrateR: 0, possess: null, possessT: 0, cds: {}, opening: 1, stillborn: 1, hurt: 0, buffs: {}, eye: 1.75 });
    held.crown.length = 0; held.tk.length = 0; channel = null; groundAim = null; FX.tents.forEach(t => { t.want = 0; t.ext = 0; t.target = null; });
  },
  bodyPos() { return P.pos; },
  eyePos(out = v3) { if (P.possess) { const e = P.possess; return out.set(e.pos.x, e.pos.y + e.D.h * 0.85, e.pos.z); } return out.set(P.pos.x, P.pos.y + P.eye, P.pos.z); },
  aimDir(out = dirV) { return out.set(-Math.sin(P.yaw) * Math.cos(P.pitch), Math.sin(P.pitch), -Math.cos(P.yaw) * Math.cos(P.pitch)); },
  // enemy nearest the crosshair (aim assist)
  assist(range = 80, deg = this.assistDeg, filter) {
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); let best = null, ba = deg * Math.PI / 180;
    for (const e of G.enemies) { if (e.dead || e === P.possess || (filter && !filter(e))) continue; const c = Actors.center(e, v1); v2.subVectors(c, o); const dist = v2.length(); if (dist > range) continue;
      const a = Math.acos(clamp(v2.dot(d) / dist, -1, 1)) - Math.atan((e.D.h * 0.4) / dist); if (a < ba && los(o, c)) { ba = a; best = e; } }
    return best;
  },
  aimHit(range = 120) { const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, range); r.o = o; r.d3 = d; return r; },
  groundPoint(range = 90) { const r = this.aimHit(range); let x = r.x, z = r.z; return new THREE.Vector3(x, groundUnder(x, r.y + 0.5, z), z); },
  canPay(pw, amt = pw.cost) { const pool = pw.pool; if (P[pool] < amt) { say('Not enough ' + (pool === 'ppe' ? 'P.P.E.' : 'I.S.P.'), '#ff8a8a', 1.2); Audio.play('hurt', { vol: 0.3 }); return false; } return true; },
  pay(pw, amt = pw.cost) { P[pw.pool] -= amt; },
  ready(id) { return !(P.cds[id] > 0); },
  // ---------- damage taken
  hurt(dmg, src) {
    if (G.state !== 'play' || G.god) return; let m = 1; if (P.form === 'stillborn') m = 0.5; else if (P.form === 'flood') m = 0.6; if (isDesecrated(P.pos.x, P.pos.z)) m *= 0.85;
    dmg *= 6; // Rifts weapons scaled up vs. a supernatural avatar so she can be destroyed
    P.mdc -= dmg * m; P.hurt = Math.min(1, P.hurt + dmg / 20000 + 0.08); P.lastHit = G.time; Audio.play('hurt', { vol: 0.5, limit: 0.1 });
    if (P.mdc <= 0) { P.mdc = 0; G.onDeath && G.onDeath(src); }
  },
  hurtPossessed(d) { G.shake = Math.max(G.shake, 0.15); },
  // ---------- input hooks
  press(id) {
    if (G.state !== 'play') return; const pw = PW[id]; if (!pw) return;
    if (P.possess && id !== 'mindswitch') { say('Her mind is elsewhere. Return first (Mind Switch).', '#ff9ad0', 1.5); return; }
    if (!this.ready(id)) return;
    if (P.form === 'flood' && !['flood', 'timestop', 'horror', 'blight', 'evard', 'doom', 'revgrav', 'meteor', 'elementals'].includes(id)) { say('The Flood has no hands. Toggle the Flood off.', '#c8ff40', 1.5); return; }
    if (pw.mode === 'ground') { if (!this.canPay(pw)) return; groundAim = { id, pw }; return; }
    if (pw.mode === 'channel') { if (!this.canPay(pw, pw.cost * 0.1)) return; channel = { id, pw, t: 0, tick: 0 }; return; }
    if (pw.mode === 'hold') { if (!this.canPay(pw)) return; this.tkGrab(); return; }
    if (pw.cost && pw.mode !== 'toggle' && !this.canPay(pw)) return;
    const ok = this['cast_' + id] ? this['cast_' + id](pw) : false; if (ok === false) return;
    if (pw.mode !== 'toggle') this.pay(pw); P.cds[id] = pw.cd; G.stats.casts++;
  },
  release(id) {
    const pw = PW[id]; if (!pw) return;
    if (groundAim && groundAim.id === id) { const g = groundAim; groundAim = null; if (!this.canPay(pw)) return; const pt = this.groundPoint(pw.id === 'meteor' ? 140 : 90); this.pay(pw); P.cds[id] = pw.cd; G.stats.casts++; this['cast_' + id](pw, pt); }
    if (channel && channel.id === id) { channel = null; P.cds[id] = pw.cd; }
    if (id === 'tkforce') this.tkRelease();
  },
  isAiming() { return groundAim ? groundAim.pw : null; },
  isChanneling() { return channel ? channel.pw : null; },
  // ---------- Ren-Kezheth (built-in attack)
  dagger() {
    if (G.state !== 'play' || P.cds.dagger > 0) return; P.cds.dagger = 0.26;
    if (P.possess) return this.puppetFire();
    if (P.form === 'stillborn') return this.giantSwipe();
    if (P.form === 'flood') return;
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3());
    let tgt = this.assist(14, 14);
    if (tgt) { const c = Actors.center(tgt, v1); const dist = Math.hypot(c.x - P.pos.x, c.z - P.pos.z); if (dist > 3.2) { // reposition: she does not walk, she arrives
      v2.set(c.x - P.pos.x, 0, c.z - P.pos.z).normalize(); FX.magic(P.pos.x, P.pos.y + 1, P.pos.z, [0.6, 0.2, 0.8], 12, 2); P.pos.x = c.x - v2.x * 2.2; P.pos.z = c.z - v2.z * 2.2; P.pos.y = Math.max(groundUnder(P.pos.x, P.pos.y + 2, P.pos.z), P.pos.y - 4); Audio.play('blink', { vol: 0.5 }); } }
    FX.slash(Math.random() < 0.5 ? 1 : -1); Audio.play('slash');
    let hits = 0;
    for (const e of G.enemies) { if (e.dead) continue; const c = Actors.center(e, v1); v2.subVectors(c, o); const dist = v2.length() - e.D.h * 0.3; if (dist > 3.6) continue; v2.normalize(); if (v2.dot(d) < 0.45 && e !== tgt) continue;
      const dmg = d4(1) * 100 + d6(1) * 10; Actors.damage(e, dmg, { kind: 'blade', ignoreArmor: true, knock: 3 }); hits++; if (Math.random() < 0.3 && !e.dead) G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.9, z: e.pos.z, text: '-' + randi(2, 8) + ' LEVELS', color: '#e0a8ff', t: 1.1, vy: 0.8 }); }
    // H.F. 20 when drawn: first time each foe sees the blade bared
    for (const e of G.enemies) if (!e.dead && !e.daggerSeen && e.pos.distanceTo(P.pos) < 16) { e.daggerSeen = 1; Actors.horror(e, 20, 'dagger'); }
    if (!hits) { const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 3.2); if (r.hit === 'voxel') { blastVoxels(r.x + d.x * 0.5, r.y, r.z + d.z * 0.5, 1.1, 3, 0.8); FX.spark(r.x, r.y, r.z, [0.8, 0.6, 1], 8); } }
    for (const p of W.props) if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 3.5 + p.r * 0.5) damageProp(p, 400);
  },
  // ---------- Intestinal Crown
  crownPress() {
    if (G.state !== 'play' || P.possess || P.form === 'flood') return;
    const reach = P.form === 'stillborn' ? 60 : 30.5; // 100 ft
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const cands = [];
    for (const e of G.enemies) { if (e.dead || e.held || e.engulf) continue; const c = Actors.center(e, v1); v2.subVectors(c, o); const dist = v2.length(); if (dist > reach + e.D.h * 0.3) continue; const a = Math.acos(clamp(v2.dot(d) / dist, -1, 1)); if (a < 0.6 && los(o, c)) cands.push({ e, a }); }
    for (const p of W.props) { v2.set(p.x - o.x, p.y + 1 - o.y, p.z - o.z); const dist = v2.length(); if (dist > reach) continue; const a = Math.acos(clamp(v2.dot(d) / dist, -1, 1)); if (a < 0.35) cands.push({ p, a: a + 0.1 }); }
    cands.sort((a, b) => a.a - b.a); held.crown.length = 0;
    for (let k = 0; k < 6; k++) { const T = FX.tents[k]; T.want = 1; T.obj = cands[k % Math.max(1, cands.length)] || null; T.grabbed = false; T.tick = 0; if (k >= cands.length) T.obj = null; T.miss = !T.obj; }
    if (!cands.length) { const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, reach); FX.tents.forEach((T, k) => { T.missPt = new THREE.Vector3(r.x + rand(-1, 1), r.y + rand(-1, 1), r.z + rand(-1, 1)); });
      if (r.hit === 'voxel') { // tear chunks out of the wall to hold
        for (let k = 0; k < 6; k++) { const cx = r.cx + randi(-2, 2), cy = r.cy + randi(-2, 2), cz = r.cz + randi(-2, 2); const col = removeVoxel(cx, cy, cz, 0); if (col) { const db = spawnDebris(cx + 0.5, cy + 0.5, cz + 0.5, 0, 0, 0, col, 1.3); if (db) { db.held = 1; FX.tents[k].obj = { d: db }; FX.tents[k].miss = false; } } }
        blastVoxels(r.x, r.y, r.z, 1.5, 5, 0.6);
      } }
    Audio.play('tentacle'); P.crownHeld = true;
  },
  crownRelease() {
    if (!P.crownHeld) return; P.crownHeld = false; const d = this.aimDir(new THREE.Vector3()); let thrown = 0;
    const sp = P.form === 'stillborn' ? 55 : 38;
    for (const T of FX.tents) { T.want = 0; const ob = T.obj; T.obj = null; T.target = null; if (!ob || !T.grabbed) continue; thrown++;
      if (ob.e && !ob.e.dead) { const e = ob.e; e.held = 0; e.heldBy = null; e.air = true; e.vel.set(d.x * sp + rand(-2, 2), d.y * sp + 5, d.z * sp + rand(-2, 2)); }
      if (ob.p && !ob.p.dead) { const p = ob.p; p.held = 0; p.hurl = 1; p.vx = d.x * sp; p.vy = d.y * sp + 4; p.vz = d.z * sp; p.spin = rand(-4, 4); p.tilt = rand(-0.5, 0.5); }
      if (ob.d) { const db = ob.d; db.held = 0; db.hurl = 1; db.dmg = 300; db.vx = d.x * sp * 1.2; db.vy = d.y * sp + 3; db.vz = d.z * sp * 1.2; } }
    if (thrown) Audio.play('throw');
  },
  updateCrown(dt) {
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const right = v3.set(-d.z, 0, d.x).normalize();
    FX.tents.forEach((T, k) => {
      const ob = T.obj; if (!T.want) { T.target = null; return; }
      if (!ob) { T.target = T.missPt || null; if (T.ext > 0.95) T.want = P.crownHeld ? 0.3 : 0; return; }
      const giant = P.form === 'stillborn'; const holdD = giant ? 12 : 4.5, spread = (k - 2.5) * (giant ? 2 : 0.9);
      const hx = o.x + d.x * holdD + right.x * spread, hy = o.y + d.y * holdD + (k % 2) * 0.8 - 0.4, hz = o.z + d.z * holdD + right.z * spread;
      if (ob.e) { const e = ob.e; if (e.dead) { T.obj = null; T.want = 0.0; return; } const c = Actors.center(e, v1);
        if (!T.grabbed) { T.target = c.clone(); if (T.ext > 0.9) { T.grabbed = true; e.held = 1; e.heldBy = T; Actors.damage(e, d6(1) * 100, { kind: 'crown' }); Audio.play('squelch', { limit: 0.05 }); } }
        else { const big = e.D.h > 5 && !giant; if (!big) { e.pos.x += (hx - e.pos.x) * Math.min(1, dt * 5); e.pos.y += (hy - e.D.h * 0.5 - e.pos.y) * Math.min(1, dt * 5); e.pos.z += (hz - e.pos.z) * Math.min(1, dt * 5); } e.vel.set(0, 0, 0);
          T.target = Actors.center(e, new THREE.Vector3()); T.tick -= dt; if (T.tick <= 0) { T.tick = 0.25; const bp = T.target.clone(); Actors.damage(e, d6(1) * 10 * (giant ? 4 : 1), { kind: 'crown', quiet: 1 }); FX.blood(bp.x, bp.y, bp.z, 3); } } }
      else if (ob.p) { const p = ob.p; if (p.dead) { T.obj = null; return; } if (!T.grabbed) { T.target = new THREE.Vector3(p.x, p.y + 1, p.z); if (T.ext > 0.9) { T.grabbed = true; p.held = 1; Audio.play('wet'); } }
        else { p.x += (hx - p.x) * dt * 4; p.y += (hy - 1 - p.y) * dt * 4; p.z += (hz - p.z) * dt * 4; T.target = new THREE.Vector3(p.x, p.y + 1, p.z); T.tick -= dt; if (T.tick <= 0) { T.tick = 0.3; damageProp(p, 60); } } }
      else if (ob.d) { const db = ob.d; T.grabbed = true; db.x += (hx - db.x) * dt * 5; db.y += (hy - db.y) * dt * 5; db.z += (hz - db.z) * dt * 5; db.vx = db.vy = db.vz = 0; T.target = new THREE.Vector3(db.x, db.y, db.z); }
    });
  },
  // ---------- telekinesis
  tkGrab() {
    const pw = PW.tkforce; held.tk.length = 0; const e = this.assist(70, 8); const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3());
    if (e) held.tk.push({ e }); else {
      let bp = null, ba = 0.12; for (const p of W.props) { v2.set(p.x - o.x, p.y + 1 - o.y, p.z - o.z); const dist = v2.length(); if (dist > 70) continue; const a = Math.acos(clamp(v2.dot(d) / dist, -1, 1)); if (a < ba) { ba = a; bp = p; } }
      if (bp) held.tk.push({ p: bp }); else { const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 70); if (r.hit === 'voxel') { // rip a chunk out of a structure
        let n = 0; for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) { if (x * x + y * y + z * z > 5.5 || n > 28) continue; const cx = r.cx + x, cy = r.cy + y, cz = r.cz + z; const col = removeVoxel(cx, cy, cz, 0); if (col) { const db = spawnDebris(cx + 0.5, cy + 0.5, cz + 0.5, 0, 0, 0, col, 0.95); if (db) { db.held = 1; held.tk.push({ d: db, off: new THREE.Vector3(x, y, z).multiplyScalar(0.9) }); n++; } } }
        FX.dust(r.x, r.y, r.z, 1.5); }
        else if (r.hit === 'terrain') { for (let k = 0; k < 14; k++) { const db = spawnDebris(r.x + rand(-1.5, 1.5), r.y + 0.3, r.z + rand(-1.5, 1.5), 0, 0, 0, [0.4, 0.33, 0.26], rand(0.6, 1.1)); if (db) { db.held = 1; held.tk.push({ d: db, off: new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1), rand(-1.5, 1.5)) }); } } deformTerrain(r.x, r.z, 3, 1.2); }
      }
    }
    if (!held.tk.length) { say('Nothing to grip.', '#c79bff', 1); return; }
    this.pay(pw); G.stats.casts++; Audio.play('tk'); P.tkHeld = true; P.tkT = 0;
    for (const h of held.tk) { if (h.e) { h.e.held = 1; G.floaters.push({ x: h.e.pos.x, y: h.e.pos.y + h.e.D.h + 0.6, z: h.e.pos.z, text: 'GRIPPED', color: '#c79bff', t: 1, vy: 0.7 }); } if (h.p) h.p.held = 1; }
  },
  tkRelease() {
    if (!P.tkHeld) return; P.tkHeld = false; const d = this.aimDir(new THREE.Vector3()); P.cds.tkforce = PW.tkforce.cd;
    for (const h of held.tk) {
      if (h.e && !h.e.dead) { h.e.held = 0; h.e.air = true; h.e.vel.set(d.x * 45, d.y * 45 + 4, d.z * 45); }
      if (h.p && !h.p.dead) { const p = h.p; p.held = 0; p.hurl = 1; p.vx = d.x * 45; p.vy = d.y * 45 + 3; p.vz = d.z * 45; p.spin = rand(-5, 5); }
      if (h.d) { const db = h.d; db.held = 0; db.hurl = 1; db.dmg = 250; db.vx = d.x * 50 + rand(-3, 3); db.vy = d.y * 50 + rand(0, 4); db.vz = d.z * 50 + rand(-3, 3); }
    }
    held.tk.length = 0; Audio.play('throw');
  },
  updateTK(dt) {
    if (!P.tkHeld) return; P.tkT += dt; const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const hx = o.x + d.x * 9, hy = o.y + d.y * 9 + 1.5, hz = o.z + d.z * 9;
    P.isp -= 800 * dt; if (P.isp <= 0) { P.isp = 0; this.tkRelease(); return; }
    for (const h of held.tk) {
      if (h.e) { const e = h.e; if (e.dead) continue; e.pos.x += (hx - e.pos.x) * dt * 3; e.pos.y += (hy - e.D.h * 0.5 - e.pos.y) * dt * 3; e.pos.z += (hz - e.pos.z) * dt * 3; e.vel.set(0, 0, 0);
        if (Math.random() < dt * 5) { Actors.damage(e, d6(2) * 30, { kind: 'psi', quiet: 1 }); FX.spark(e.pos.x, e.pos.y + e.D.h / 2, e.pos.z, [0.8, 0.5, 1], 3, 2); if (Math.random() < 0.3) FX.blood(e.pos.x, e.pos.y + e.D.h / 2, e.pos.z, 3); } }
      if (h.p) { const p = h.p; if (p.dead) continue; p.x += (hx - p.x) * dt * 3; p.y += (hy - 1 - p.y) * dt * 3; p.z += (hz - p.z) * dt * 3; p.spin = 0; p.tilt = Math.sin(P.tkT * 3) * 0.2;
        if (P.tkT > 0.8) { damageProp(p, 900 * dt); p.mesh.scale.set(1 - Math.min(0.4, (P.tkT - 0.8) * 0.3), 1, 1 - Math.min(0.4, (P.tkT - 0.8) * 0.2)); if (Math.random() < dt * 6) FX.spark(p.x, p.y + 1, p.z, [1, 0.8, 0.5], 6); if (Math.random() < dt * 3) Audio.play('crumble', { vol: 0.5 }); } }
      if (h.d) { const db = h.d; const a = P.tkT * 2 + (h.off.x + h.off.z); const tx = hx + h.off.x * Math.cos(a) - h.off.z * Math.sin(a), tz = hz + h.off.x * Math.sin(a) + h.off.z * Math.cos(a); db.x += (tx - db.x) * dt * 5; db.y += (hy + h.off.y - db.y) * dt * 5; db.z += (tz - db.z) * dt * 5; db.vx = db.vy = db.vz = 0; db.life = Math.max(db.life, 8); }
    }
    if (Math.random() < dt * 30) FX.magic(hx + rand(-2, 2), hy + rand(-2, 2), hz + rand(-2, 2), [0.7, 0.4, 1], 1, 1, 0.2);
  },
  // ---------- tap powers
  cast_tkpunch() {
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); Audio.play('punch'); G.shake = Math.max(G.shake, 0.3);
    for (const e of G.enemies) { const c = Actors.center(e, v1); v2.subVectors(c, o); const dist = v2.length(); if (dist > 20) continue; if (v2.normalize().dot(d) < 0.75) continue; Actors.damage(e, 600 + d6(2) * 20, { kind: 'psi', knock: 26, up: 0.35 }); }
    for (const p of W.props) { v2.set(p.x - o.x, p.y + 1 - o.y, p.z - o.z); const dist = v2.length(); if (dist > 20 || v2.normalize().dot(d) < 0.75) continue; p.vx += d.x * 30; p.vy += 8; p.vz += d.z * 30; p.hurl = 1; p.spin = rand(-4, 4); damageProp(p, 300); }
    const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 20); if (r.hit === 'voxel') { blastVoxels(r.x + d.x, r.y + d.y, r.z + d.z, 2.4, 18, 0.9); }
    for (let i = 0; i < 30; i++) { const t = rand(1, 18); FX.glow.add(o.x + d.x * t + rand(-t * 0.3, t * 0.3), o.y + d.y * t + rand(-t * 0.2, t * 0.2), o.z + d.z * t + rand(-t * 0.3, t * 0.3), d.x * 20, d.y * 20, d.z * 20, 0.25, 0.3, 0.8, 0.6, 1, 0.6); }
  },
  cast_disruptor() {
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const e = this.assist(90, 6); if (e) d.subVectors(Actors.center(e, v1), o).normalize();
    const from = o.clone().addScaledVector(d, 0.8).add(v2.set(0, -0.15, 0)); Audio.play('zap');
    Actors.shoot(from, d, { k: 'disruptor', spd: 95, range: 100, dmg: d6(2) * 100, col: [1, 0.45, 0.9], kind: 'psi', knock: 5, onHit: (s, hitA) => { FX.magic(s.pos.x, s.pos.y, s.pos.z, [1, 0.4, 0.9], 14, 5, 0.3); if (!hitA) blastVoxels(s.pos.x, s.pos.y, s.pos.z, 1.3, 7, 0.7); } }, 'player');
  },
  cast_fireball() {
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const e = this.assist(90, 6); if (e) d.subVectors(Actors.center(e, v1), o).normalize();
    Audio.play('fireball');
    Actors.shoot(o.clone().addScaledVector(d, 1), d, { k: 'fireball', spd: 60, range: 110, dmg: 0, col: [0.7, 1, 0.2], onHit: (s) => {
      const p = s.pos; FX.explode(p.x, p.y, p.z, 6, 'waste'); FX.explode(p.x, p.y, p.z, 4, 'fire'); Audio.play('boom'); G.shake = Math.max(G.shake, 0.5);
      blastVoxels(p.x, p.y, p.z, 3.6, 14, 0.55); if (p.y < terrainH(p.x, p.z) + 3) deformTerrain(p.x, p.z, 5, 1.4); ignite(p.x, p.z, 4, 7); spillGoo(p.x, p.z, 2.5, 10);
      for (const e of Actors.inRadius(p.x, p.y, p.z, 7)) { const dd = Actors.center(e, v1).distanceTo(p); Actors.damage(e, 2500 * clamp(1.1 - dd / 8, 0.3, 1), { kind: 'fire', knock: 14, from: p }); if (!e.dead && !e.marked) { e.marked = 1; G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 1.1, z: e.pos.z, text: 'MARKED', color: '#c8ff40', t: 1.4, vy: 0.5 }); } }
      for (const pr of W.props) { const dd = Math.hypot(pr.x - p.x, pr.z - p.z); if (dd < 8) { damageProp(pr, 1500 * (1 - dd / 8)); pr.vx += (pr.x - p.x) / (dd + 1) * 15; pr.vy += 10; pr.vz += (pr.z - p.z) / (dd + 1) * 15; pr.spin = rand(-3, 3); } }
    }, trail: s => FX.magic(s.pos.x, s.pos.y, s.pos.z, [0.5, 1, 0.2], 1, 0.5, 0.35) }, 'player');
  },
  cast_elementals() { const pt = this.groundPoint(25); for (let i = 0; i < 3; i++) Actors.spawnAlly(pt.x + rand(-3, 3), pt.z + rand(-3, 3)); Audio.play('squelch'); say('2D6×100 answer. Three rise here.', '#c8ff40', 2); },
  cast_horror() {
    Audio.play('whisper'); G.unveil = 1; let n = 0; const o = this.eyePos(new THREE.Vector3());
    for (const e of G.enemies) { if (e.dead || e.pos.distanceTo(P.pos) > 70) continue; if (!los(o, Actors.center(e, v1))) continue; e.panic = null; Actors.horror(e, 26, 'unveil'); n++; }
    FX.ring(P.pos.x, P.pos.y + 0.2, P.pos.z, 30, 0xffd36b, 1.2, true); if (!n) say('No one is looking. Yet.', '#ffd36b', 1.5);
  },
  cast_mindswitch(pw) {
    if (P.possess) { // Cycling Switch
      const e = this.assist(80, 12, e => !e.D.robot); if (!e) { this.endPossess(); return true; } if (P.isp < 5000) { this.endPossess(); return true; }
      P.isp -= 5000; const prev = P.possess; prev.panic = { k: 'CATATONIC', t: 4, max: 4 }; this.possess(e); P.isp += pw.cost; say('Cycling Switch — she speaks with its voice now.', '#ff9ad0', 2); return true;
    }
    const e = this.assist(80, 10, e => !e.D.robot); if (!e) { const r = this.assist(80, 10); say(r ? 'Robots have no mind to take.' : 'Look at a living foe to take it.', '#ff9ad0', 1.5); return false; }
    this.possess(e); say('Mind Switch. Her body stands empty — it has stopped blinking.', '#ff9ad0', 3); return true;
  },
  possess(e) { P.possess = e; P.possessT = 14; e.panic = null; e.held = 0; Audio.play('whisper'); FX.magic(e.pos.x, e.pos.y + e.D.h / 2, e.pos.z, [1, 0.5, 0.8], 30, 3); const c = Actors.center(e, v1); P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z)) + Math.PI; },
  endPossess(died) { const e = P.possess; if (!e) return; P.possess = null; if (!died && !e.dead) e.panic = { k: 'CATATONIC', t: 5, max: 5 }; Audio.play('blink'); say(died ? 'The puppet died. She was never in danger.' : 'She returns. The avatar blinks again.', '#ff9ad0', 2); },
  puppetFire() {
    const e = P.possess, D = e.D; const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const t = this.assist(D.w ? D.w.range : 4, 8); if (t) d.subVectors(Actors.center(t, v1), o).normalize();
    if (D.melee) { P.cds.dagger = D.melee.cd * 0.6; for (const x of G.enemies) if (x !== e && !x.dead && Actors.center(x, v1).distanceTo(o) < D.melee.range + 1.5) Actors.damage(x, D.melee.dmg, { kind: 'phys', knock: 6, from: e.pos }); FX.slash(); Audio.play('slash'); return; }
    if (D.breath) { P.cds.dagger = 0.15; for (let i = 0; i < 6; i++) FX.glow.add(o.x, o.y - 1, o.z, d.x * 26 + rand(-3, 3), d.y * 26 + rand(-3, 3), d.z * 26 + rand(-3, 3), 0.9, 0.9, 1, rand(0.3, 0.6), 0.05, 1, -2, 0.5, 2); for (const x of G.enemies) if (x !== e) { v2.subVectors(Actors.center(x, v1), o); if (v2.length() < 26 && v2.normalize().dot(d) > 0.85) Actors.damage(x, 600, { kind: 'fire', quiet: 1 }); } return; }
    P.cds.dagger = Math.max(0.15, D.w.cd * 0.5); Actors.shoot(o.clone().addScaledVector(d, 1.2), d, { ...D.w, kind: 'energy', knock: 3 }, 'player', e);
    Audio.play(D.w.k === 'rail' ? 'rail' : D.w.k === 'boomgun' ? 'boomgun' : D.w.k === 'fireball' ? 'fireball' : 'laser');
    for (const x of G.enemies) if (x !== e && !x.dead && x.pos.distanceTo(e.pos) < 25 && Math.random() < 0.4) x.cd = Math.min(x.cd, 0.2); // they notice
  },
  cast_timestop() { G.timeStop = 6; Audio.play('timestop'); say('Time Stop. Only she moves.', '#e0e0ff', 2); },
  cast_opening() {
    if (P.opening <= 0) { say('The Opening is spent for this mission (1/day).', '#ff3a7a', 1.5); return false; }
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 9);
    if (!r.hit) { say('Ren-Kezheth must touch a wall or floor.', '#ff3a7a', 1.5); return false; }
    P.opening--; FX.slash(1); Audio.play('slash'); Audio.play('whisper'); Audio.play('rumble'); G.shake = 0.8;
    const pt = new THREE.Vector3(r.x, r.y, r.z);
    if (r.hit === 'voxel' && Math.abs(d.y) < 0.7) { const right = v2.set(-d.z, 0, d.x).normalize(); const fx = d.x, fz = d.z, fl = Math.hypot(fx, fz);
      for (let s = -1; s < 10; s++) for (let a = -2.2; a <= 2.2; a += 0.5) for (let b = -3.5; b <= 3.5; b += 0.5) { if ((a * a) / 4.8 + (b * b) / 12.3 > 1) continue; const x = r.x + right.x * a + fx / fl * s, y = r.y + b, z = r.z + right.z * a + fz / fl * s;
        if (removeVoxel(Math.floor(x), Math.floor(y), Math.floor(z), 0) && Math.random() < 0.25) FX.magic(x, y, z, [1, 0.2, 0.5], 1, 1, 0.3); }
      pt.set(r.x, groundUnder(r.x, r.y, r.z), r.z);
    } else { deformTerrain(r.x, r.z, 4.5, 3.5); pt.set(r.x, terrainH(r.x, r.z), r.z); blastVoxels(r.x, r.y, r.z, 3, 2, 0.1); }
    G.zones.push({ kind: 'rift', pos: pt, r: 10, t: 9, max: 9, ring: FX.ring(pt.x, pt.y + 0.3, pt.z, 3, 0xff2a6a, 9) });
    say('The Opening. A rift to her realm. It opens inward only.', '#ff3a7a', 3); return true;
  },
  // ground-targeted
  cast_blight(pw, pt) { G.zones.push({ kind: 'blight', pos: pt, r: pw.r, t: 7, max: 7 }); Audio.play('blight'); FX.ring(pt.x, pt.y + 0.2, pt.z, pw.r, 0xb070ff, 7); },
  cast_evard(pw, pt) { G.zones.push({ kind: 'evard', pos: pt, r: pw.r, t: 10, max: 10 }); Audio.play('wet'); Audio.play('rumble'); FX.ring(pt.x, pt.y + 0.2, pt.z, pw.r, 0x6040a0, 10); },
  cast_revgrav(pw, pt) { G.zones.push({ kind: 'revgrav', pos: pt, r: pw.r, t: 3.5, max: 3.5 }); Audio.play('tk'); FX.ring(pt.x, pt.y + 0.2, pt.z, pw.r, 0x80d0ff, 3.5);
    for (let k = 0; k < 40; k++) { const x = pt.x + rand(-pw.r, pw.r), z = pt.z + rand(-pw.r, pw.r); if (Math.hypot(x - pt.x, z - pt.z) > pw.r) continue; const db = spawnDebris(x, terrainH(x, z) + 0.3, z, 0, 2, 0, [0.4, 0.34, 0.27], rand(0.3, 0.8)); if (db) db.float = 3.5; }
    // tear loose the top of anything built in the area
    for (let i = 0; i < W.n && i < 30000; i++) { const x = W.vx[i] + 0.5, z = W.vz[i] + 0.5, y = W.vy[i]; if (Math.hypot(x - pt.x, z - pt.z) < pw.r * 0.7 && !solid(x, y + 1, z) && y > pt.y && Math.random() < 0.5) { const col = removeVoxel(W.vx[i], y, W.vz[i], 0); if (col) { const db = spawnDebris(x, y + 0.5, z, rand(-1, 1), 3, rand(-1, 1), col, 0.9); if (db) db.float = 3.5; } i--; } } },
  cast_doom(pw, pt) { G.zones.push({ kind: 'doom', pos: pt.clone(), r: pw.r, t: 14, max: 14 }); Audio.play('swarm'); },
  cast_meteor(pw, pt) { say('Meteor Swarm.', '#ff8a3a', 2); for (let k = 0; k < 4; k++) G.zones.push({ kind: 'meteor', pos: new THREE.Vector3(pt.x + rand(-7, 7), pt.y, pt.z + rand(-7, 7)), t: 1.2 + k * 0.55, max: 1.2 + k * 0.55, r: 7 }); Audio.play('meteor'); },
  // Shapes
  cast_flood() { if (P.form === 'flood') { this.setForm('avatar'); return true; } if (P.form !== 'avatar') return false; if (!this.canPay(PW.flood, 20000)) return false; this.setForm('flood'); return true; },
  cast_stillborn() { if (P.stillborn <= 0) { say('The Stillborn God walks once per mission.', '#ff5050', 1.5); return false; } if (P.form === 'flood') this.setForm('avatar'); P.stillborn--; this.setForm('stillborn'); return true; },
  setForm(f) {
    const was = P.form; P.form = f; P.formT = f === 'stillborn' ? 25 : 0; this.crownRelease();
    if (f === 'flood') { P.eye = 0.7; Audio.play('squelch'); say('The Flood. Contact claims.', '#c8ff40', 2); spillGoo(P.pos.x, P.pos.z, 4); }
    else if (f === 'stillborn') { P.eye = 18; Audio.play('giant'); Audio.play('rumble'); G.shake = 1.5; say('THE STILLBORN GOD — 60 ft. 25 seconds.', '#ff5050', 3); for (const e of G.enemies) if (e.pos.distanceTo(P.pos) < 90) { e.panic = null; Actors.horror(e, 30, 'shape'); } FX.explode(P.pos.x, P.pos.y + 2, P.pos.z, 6, 'waste'); deformTerrain(P.pos.x, P.pos.z, 6, 1.2); }
    else { P.eye = 1.75; if (was === 'stillborn') { FX.explode(P.pos.x, P.pos.y + 4, P.pos.z, 6, 'waste'); spillGoo(P.pos.x, P.pos.z, 6); say('The god folds back into the avatar.', '#ff9ab0', 2); } }
  },
  giantSwipe() {
    P.cds.dagger = 0.7; FX.slash(1); Audio.play('giant'); G.shake = 0.8; const d = this.aimDir(new THREE.Vector3()); const fx = d.x, fz = d.z, fl = Math.hypot(fx, fz) || 1;
    const cx = P.pos.x + fx / fl * 9, cz = P.pos.z + fz / fl * 9, cy = P.pos.y + 6;
    blastVoxels(cx, cy, cz, 7, 26, 0.5); blastVoxels(cx, cy + 6, cz, 5, 22, 0.4);
    for (const e of G.enemies) { const dd = Math.hypot(e.pos.x - cx, e.pos.z - cz); if (dd < 11) Actors.damage(e, 2200, { kind: 'phys', knock: 34, up: 0.6 }); }
    for (const p of W.props) if (Math.hypot(p.x - cx, p.z - cz) < 11) { p.vx += fx / fl * 40; p.vy += 18; p.vz += fz / fl * 40; p.hurl = 1; p.spin = rand(-6, 6); }
    FX.dust(cx, P.pos.y + 1, cz, 4);
  },
  // ---------- per-frame
  update(dt, I) {
    const real = dt; P.hurt = Math.max(0, P.hurt - dt * 1.5);
    for (const k in P.cds) P.cds[k] -= dt;
    if (G.timeStop > 0) { G.timeStop -= dt; if (G.timeStop <= 0) { Audio.play('timestop', { vol: 0.5 }); say('Time resumes.', '#e0e0ff', 1); } }
    // regeneration: 10,000 M.D.C. per melee round (scaled) and the worship draw
    const des = isDesecrated(P.pos.x, P.pos.z); let feared = 0, near = 0; for (const e of G.enemies) { if (e.panic) feared++; if (e.marked) feared += 0.5; if (e.pos.distanceTo(P.pos) < 70) near++; }
    P.mdc = Math.min(P.mdcMax, P.mdc + (10000 / ROUND) * dt * (des ? 2.5 : 1));
    if (P.form !== 'flood') P.ppe = Math.min(P.ppeMax, P.ppe + (3500 + feared * 600 + near * 120) * dt * (des ? 1.6 : 1));
    P.isp = Math.min(P.ispMax, P.isp + 1800 * dt);
    this.updateMove(dt, I);
    // Shapes
    if (P.form === 'flood') { P.ppe -= PW.flood.cost * dt; if (P.ppe <= 0) { P.ppe = 0; this.setForm('avatar'); }
      if (Math.random() < dt * 10) spillGoo(P.pos.x + rand(-2, 2), P.pos.z + rand(-2, 2), 2.5, 12); for (let i = 0; i < 3; i++) FX.goo(P.pos.x + rand(-2.5, 2.5), P.pos.y + 0.3, P.pos.z + rand(-2.5, 2.5), 1);
      for (const e of G.enemies) if (!e.D.fly && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 4.5 && e.pos.y - P.pos.y < 3) { if (Math.random() < dt * 6) Actors.damage(e, 450, { kind: 'spell', quiet: 1 }); e.slow = 0.5; if (!e.claimed && !e.D.boss) { e.claimed = 1; G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.5, z: e.pos.z, text: 'CLAIMED', color: '#c8ff40', t: 1.2, vy: 0.6 }); } } }
    if (P.form === 'stillborn') { P.formT -= dt; if (P.formT <= 0) this.setForm('avatar'); }
    // Mind Switch timer
    if (P.possess) { P.possessT -= dt; if (P.possessT <= 0 || P.possess.dead) this.endPossess(P.possess.dead); }
    // channel: Disintegrate
    if (channel) this.updateDisintegrate(dt);
    if (P.crownHeld || FX.tents.some(t => t.want)) this.updateCrown(dt);
    this.updateTK(dt);
    // ground-aim preview
    if (groundAim) { const pt = this.groundPoint(groundAim.id === 'meteor' ? 140 : 90); const r = groundAim.pw.r; if (!this._aimRing || this._aimRing.life <= 0) this._aimRing = FX.ring(pt.x, pt.y + 0.25, pt.z, r, 0xffffff, 0.08); else { this._aimRing.m.position.set(pt.x, pt.y + 0.25, pt.z); this._aimRing.life = 0.08; this._aimRing.m.material.color.set(groundAim.pw.col); } }
    // Desecration: stand still and the ground becomes hers (60 s on the sheet, 5 s here)
    const moving = Math.hypot(P.vel.x, P.vel.z) > 0.4 || P.possess || P.form !== 'avatar';
    if (!moving && P.onGround) { P.still += dt; if (P.still > 5) { const R = Math.min(11, 1 + (P.still - 5) * 1.6); P.desecrateR = R; if ((this._dsc = (this._dsc || 0) + dt) > 0.25) { this._dsc = 0; const n = desecrate(P.pos.x, P.pos.z, R); if (n && Math.random() < 0.3) Audio.play('wet', { vol: 0.3 }); }
      if (Math.random() < dt * 20) { const a = rand(6.28), rr = rand(R); FX.magic(P.pos.x + Math.cos(a) * rr, P.pos.y + 0.2, P.pos.z + Math.sin(a) * rr, [0.6, 0.1, 0.35], 1, 0.4, 0.25, 1.2); } } }
    else { P.still = 0; P.desecrateR = 0; }
    this.updateZones(dt);
    // heartbeat: faster as she is hurt or swarmed
    heartT -= real; if (heartT <= 0) { const rate = 1.1 - (1 - P.mdc / P.mdcMax) * 0.5 - Math.min(0.3, near * 0.02); heartT = Math.max(0.42, rate); Audio.play('heart', { vol: 0.75, limit: 0.3 }); G.heartPulse = 1; }
    G.heartPulse = Math.max(0, (G.heartPulse || 0) - dt * 3);
  },
  updateMove(dt, I) {
    // look
    P.yaw -= I.lookDX; P.pitch = clamp(P.pitch - I.lookDY, -1.35, 1.35); I.lookDX = I.lookDY = 0;
    const fwd = -I.moveY, str = I.moveX; const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    let wx = (-sy * fwd + cy * str), wz = (-cy * fwd - sy * str);
    if (P.possess) { const e = P.possess; const sp = e.D.speed * 1.2; e.vel.x = wx * sp; e.vel.z = wz * sp;
      const nx = e.pos.x + e.vel.x * dt, nz = e.pos.z + e.vel.z * dt; if (!solid(nx, e.pos.y + 1, e.pos.z)) e.pos.x = nx; if (!solid(e.pos.x, e.pos.y + 1, nz)) e.pos.z = nz; const g = groundUnder(e.pos.x, e.pos.y + 1.2, e.pos.z) + (e.D.fly ? 8 : e.D.hover || 0); e.pos.y += (g - e.pos.y) * Math.min(1, dt * 6); P.vel.set(0, 0, 0); return; }
    const speed = P.form === 'flood' ? 15 : P.form === 'stillborn' ? 11 : 9;
    const acc = P.onGround ? 14 : 4; P.vel.x += (wx * speed - P.vel.x) * Math.min(1, dt * acc); P.vel.z += (wz * speed - P.vel.z) * Math.min(1, dt * acc);
    if (I.jump && P.onGround && P.form === 'avatar') { P.vel.y = 9; P.onGround = false; } I.jump = false;
    P.vel.y -= GRAV * dt;
    const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt; const r = P.form === 'stillborn' ? 0 : 0.35;
    if (P.form === 'stillborn') { // a 60-ft god walks through buildings
      P.pos.x = nx; P.pos.z = nz; if ((this._stomp = (this._stomp || 0) + Math.hypot(P.vel.x, P.vel.z) * dt) > 5) { this._stomp = 0; Audio.play('giant', { vol: 0.6 }); G.shake = Math.max(G.shake, 0.5); FX.dust(P.pos.x, P.pos.y, P.pos.z, 3); for (const e of G.enemies) if (Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 6) Actors.damage(e, 900, { kind: 'phys', knock: 10 }); }
      for (let h = 0; h < 18; h += 3) blastVoxels(P.pos.x + P.vel.x * 0.2, P.pos.y + h + 1.5, P.pos.z + P.vel.z * 0.2, 2.6, 10, 0.25);
      for (const p of W.props) if (Math.hypot(p.x - P.pos.x, p.z - P.pos.z) < 3) damageProp(p, 9999);
    } else {
      const feet = P.pos.y, body = (y) => solid(nx + Math.sign(P.vel.x) * r, y, P.pos.z), bodyZ = (y) => solid(P.pos.x, y, nz + Math.sign(P.vel.z) * r);
      const hx = body(feet + 0.5) || body(feet + 1.5), hz = bodyZ(feet + 0.5) || bodyZ(feet + 1.5);
      if (!hx) P.pos.x = nx; else if (!body(feet + 1.5) && !body(feet + 2.4) && P.onGround) { P.pos.x = nx; P.pos.y = Math.floor(feet + 0.5) + 1; } else P.vel.x = 0;
      if (!hz) P.pos.z = nz; else if (!bodyZ(feet + 1.5) && !bodyZ(feet + 2.4) && P.onGround) { P.pos.z = nz; P.pos.y = Math.floor(feet + 0.5) + 1; } else P.vel.z = 0;
    }
    P.pos.x = clamp(P.pos.x, 3, WX - 3); P.pos.z = clamp(P.pos.z, 3, WZ - 3);
    P.pos.y += P.vel.y * dt; const g = P.form === 'stillborn' ? terrainH(P.pos.x, P.pos.z) : groundUnder(P.pos.x, P.pos.y + 0.6, P.pos.z);
    if (P.pos.y <= g) { P.pos.y = g; P.vel.y = 0; P.onGround = true; } else P.onGround = P.pos.y - g < 0.05;
    if (solid(P.pos.x, P.pos.y + 1.6, P.pos.z) && P.vel.y > 0) P.vel.y = 0;
  },
  blink() {
    if (G.state !== 'play' || P.possess || P.cds.blink > 0 || P.form !== 'avatar') return; if (P.isp < 1000) return; P.isp -= 1000; P.cds.blink = 0.7;
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 32);
    let tx = r.x - d.x * 0.8, tz = r.z - d.z * 0.8, ty = r.y; if (!r.hit) { tx = o.x + d.x * 32; tz = o.z + d.z * 32; ty = o.y + d.y * 32; }
    FX.magic(P.pos.x, P.pos.y + 1, P.pos.z, [0.6, 0.15, 0.4], 20, 2); FX.goo(P.pos.x, P.pos.y + 1, P.pos.z, 6);
    P.pos.x = clamp(tx, 3, WX - 3); P.pos.z = clamp(tz, 3, WZ - 3); let g = groundUnder(P.pos.x, Math.max(ty, 0) + 1, P.pos.z); while (solid(P.pos.x, g + 0.5, P.pos.z) || solid(P.pos.x, g + 1.5, P.pos.z)) g += 1; P.pos.y = g; P.vel.set(0, 0, 0);
    FX.magic(P.pos.x, P.pos.y + 1, P.pos.z, [0.8, 0.2, 0.5], 20, 2); Audio.play('blink');
  },
  updateDisintegrate(dt) {
    const pw = channel.pw; P.ppe -= pw.cost * dt; if (P.ppe <= 0) { P.ppe = 0; channel = null; return; }
    const o = this.eyePos(new THREE.Vector3()), d = this.aimDir(new THREE.Vector3()); const r = raycast(o.x, o.y, o.z, d.x, d.y, d.z, 90);
    // enemy along the beam?
    let hitE = null, hd = r.d; for (const e of G.enemies) { if (e.dead || e === P.possess) continue; const c = Actors.center(e, v1); v2.subVectors(c, o); const t = v2.dot(d); if (t < 0 || t > hd) continue; const perp = v2.addScaledVector(d, -t).length(); if (perp < e.D.h * 0.4 + 0.3) { hd = t; hitE = e; } }
    const end = o.clone().addScaledVector(d, hd); const from = o.clone().add(v3.set(Math.cos(P.yaw) * 0.25, -0.3, -Math.sin(P.yaw) * 0.25)).addScaledVector(d, 0.6);
    FX.beam(from, end, 0x7aff6a, 0.1 + Math.random() * 0.05, 0.03, 0); FX.beam(from, end, 0xf0fff0, 0.035, 0.03, 1);
    channel.tick -= dt; Audio.play('disint', { limit: 0.13, vol: 0.7 });
    for (let i = 0; i < 3; i++) FX.glow.add(end.x, end.y, end.z, rand(-3, 3), rand(0, 4), rand(-3, 3), rand(0.2, 0.5), rand(0.1, 0.3), 0.7, 1, 0.6, 1, -1, 1);
    if (channel.tick > 0) return; channel.tick = 0.08;
    if (hitE) { Actors.damage(hitE, d6(2) * 100 * 0.6, { kind: 'spell' }); if (hitE.dead) { for (let i = 0; i < 30; i++) FX.soft.add(end.x + rand(-0.5, 0.5), end.y + rand(-1, 1), end.z + rand(-0.5, 0.5), rand(-1, 1), rand(0.5, 2), rand(-1, 1), rand(1, 2.5), 0.2, 0.75, 0.75, 0.7, 0.9, -0.3, 0.5); } return; }
    if (r.hit === 'voxel') { const R = 2; for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) if (x * x + y * y + z * z <= R * R + 0.5) { if (removeVoxel(r.cx + x, r.cy + y, r.cz + z, 0)) FX.soft.add(r.cx + x + 0.5, r.cy + y + 0.5, r.cz + z + 0.5, rand(-1, 1), rand(0, 1.5), rand(-1, 1), rand(0.8, 1.8), 0.35, 0.8, 0.85, 0.75, 0.9, -0.2, 0.5, 1); } }
    else if (r.hit === 'terrain') { deformTerrain(r.x, r.z, 2.3, 0.45); }
    for (const p of W.props) if (Math.hypot(p.x - end.x, p.z - end.z) < p.r + 1) damageProp(p, 250);
  },
  updateZones(dt) {
    const stop = G.timeStop > 0;
    for (const z of G.zones) {
      if (z.kind === 'meteor') { z.t -= dt; const h = z.t * 70; const px = z.pos.x - z.t * 25, py = z.pos.y + h, pz = z.pos.z - z.t * 10;
        if (z.t > 0) { for (let i = 0; i < 4; i++) FX.glow.add(px + rand(-0.6, 0.6), py + rand(-0.6, 0.6), pz + rand(-0.6, 0.6), rand(-1, 1), rand(2, 5), rand(-1, 1), rand(0.4, 0.9), rand(0.6, 1.3), 1, rand(0.4, 0.8), 0.1, 1, 0, 1, -0.3); FX.smoke(px, py + 2, pz, [0.15, 0.1, 0.1], 2); }
        else { z.done = 1; const p = z.pos; FX.explode(p.x, p.y + 1, p.z, 8); FX.explode(p.x, p.y + 1, p.z, 5, 'waste'); Audio.play('boom'); G.shake = 1.4; deformTerrain(p.x, p.z, 7, 2.6); blastVoxels(p.x, p.y + 2, p.z, 5, 22, 0.5); ignite(p.x, p.z, 6, 9);
          Actors.areaDamage(p.x, p.y + 1, p.z, 10, 6000, { kind: 'fire', knock: 26 }); }
        continue; }
      if (stop) continue; z.t -= dt; if (z.t <= 0) { z.done = 1; continue; }
      const es = Actors.inRadius(z.pos.x, z.pos.y + 1, z.pos.z, z.r + 1);
      if (z.kind === 'blight') { for (let i = 0; i < 3; i++) FX.smoke(z.pos.x + rand(-z.r, z.r) * 0.8, z.pos.y + rand(0.3, 2.5), z.pos.z + rand(-z.r, z.r) * 0.8, [0.35, 0.18, 0.4], 2.2); if (Math.random() < dt * 20) FX.magic(z.pos.x + rand(-z.r, z.r), z.pos.y + 1, z.pos.z + rand(-z.r, z.r), [0.6, 0.9, 0.2], 1, 0.5);
        for (const e of es) { e.slow = 0.4; if (Math.random() < dt * 3) Actors.damage(e, d6(1) * 10 * 5, { kind: 'spell', quiet: Math.random() < 0.7 }); } }
      if (z.kind === 'evard') { for (let i = 0; i < 4; i++) { const a = rand(6.28), rr = rand(z.r); const x = z.pos.x + Math.cos(a) * rr, zz = z.pos.z + Math.sin(a) * rr; FX.soft.add(x, terrainH(x, zz) + 0.1, zz, Math.sin(G.time * 5 + a) * 1, rand(2, 5), Math.cos(G.time * 5 + a), rand(0.4, 0.8), rand(0.25, 0.45), 0.05, 0.02, 0.08, 1, 0, 0.5); }
        for (const e of es) { if (e.D.boss) { e.slow = 0.4; } else { e.root = 0.3; e.vel.x *= 0.5; e.vel.z *= 0.5; if (e.D.fly && e.pos.y - terrainH(e.pos.x, e.pos.z) < 12) e.vel.y -= 30 * dt; } if (Math.random() < dt * 4) { Actors.damage(e, 90, { kind: 'spell', quiet: 1 }); FX.blood(e.pos.x, e.pos.y + 1, e.pos.z, 2); } } }
      if (z.kind === 'revgrav') { for (const e of es) { e.float = Math.max(e.float, z.t); e.air = true; } for (const p of W.props) if (Math.hypot(p.x - z.pos.x, p.z - z.pos.z) < z.r) p.float = Math.max(p.float, z.t); for (const d of W.D.slice(0, W.dn)) if (!d.held && Math.hypot(d.x - z.pos.x, d.z - z.pos.z) < z.r) d.float = Math.max(d.float, z.t);
        if (Math.random() < dt * 20) FX.magic(z.pos.x + rand(-z.r, z.r), z.pos.y + rand(0, 8), z.pos.z + rand(-z.r, z.r), [0.5, 0.8, 1], 1, 0.5); }
      if (z.kind === 'doom') { // vermin swarm drifts toward the nearest foes
        let best = null, bd = 40; for (const e of G.enemies) { if (e.D.fly) continue; const dd = e.pos.distanceTo(z.pos); if (dd < bd) { bd = dd; best = e; } }
        if (best) { v1.subVectors(best.pos, z.pos); v1.y = 0; v1.normalize(); z.pos.x += v1.x * 5 * dt; z.pos.z += v1.z * 5 * dt; z.pos.y = terrainH(z.pos.x, z.pos.z); }
        for (let i = 0; i < 14; i++) { const a = rand(6.28), rr = Math.sqrt(Math.random()) * z.r; const x = z.pos.x + Math.cos(a) * rr, zz = z.pos.z + Math.sin(a) * rr; FX.soft.add(x, terrainH(x, zz) + 0.15, zz, rand(-3, 3), rand(0, 1), rand(-3, 3), rand(0.2, 0.5), 0.13, pick([0.15, 0.3, 0.25]), 0.12, 0.05, 1, 10, 1); }
        if (Math.random() < dt * 3) Audio.play('swarm', { vol: 0.4, limit: 0.4 });
        for (const e of es) { e.slow = 0.4; if (Math.random() < dt * 4) { Actors.damage(e, d6(6) * 3, { kind: 'spell', quiet: 1 }); FX.blood(e.pos.x, e.pos.y + 1, e.pos.z, 2); } if (!e.dead && !e.doomed && !e.D.robot && Math.random() < dt * 0.3) { e.doomed = 1; Actors.horror(e, 26, 'swarm'); } } }
      if (z.kind === 'rift') { // The Opening: swallows what comes near. Opens inward only.
        for (let i = 0; i < 6; i++) { const a = rand(6.28); FX.glow.add(z.pos.x + Math.cos(a) * 3, z.pos.y + rand(0, 5), z.pos.z + Math.sin(a) * 3, -Math.cos(a) * 2, rand(-0.5, 0.5), -Math.sin(a) * 2, 0.6, 0.35, 1, 0.15, 0.45, 1, 0, 0.5); }
        for (const e of es) { v1.subVectors(z.pos, e.pos); const dd = v1.length(); v1.normalize(); e.vel.x += v1.x * 30 * dt; e.vel.z += v1.z * 30 * dt; e.vel.y += v1.y * 20 * dt;
          if (dd < 2.6) { if (e.D.boss) Actors.damage(e, 8000, { kind: 'spell' }); else { G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h, z: e.pos.z, text: 'TAKEN', color: '#ff3a7a', t: 1.5, vy: 0.4 }); Actors.kill(e); } } }
        for (const d of W.D.slice(0, W.dn)) { const dd = Math.hypot(d.x - z.pos.x, d.z - z.pos.z); if (dd < z.r && !d.held) { d.vx += (z.pos.x - d.x) * dt * 3; d.vz += (z.pos.z - d.z) * dt * 3; if (dd < 1.5) d.life = Math.min(d.life, 0.3); } } }
    }
    G.zones = G.zones.filter(z => !z.done);
  },
};

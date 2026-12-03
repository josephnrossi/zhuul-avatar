// actors: Rifts enemies, waste-elemental allies, projectiles, AI, Horror Factor panic, damage
import { THREE, G, P, GRAV, rand, randi, pick, clamp, d6, fmt, say, WX, WZ } from './core.js';
import { W, terrainH, groundUnder, solid, blastVoxels, raycast, los, ignite, spillGoo, damageProp, isDesecrated, gooAt, fireAt, spawnDebris, deformTerrain } from './world.js';
import { spriteTex, SPRITE_SIZE } from './art.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { Powers } from './powers.js';

export const DEF = {
  samas: { name: 'CS SAMAS', mdc: 1500, h: 2.7, speed: 8, fly: [7, 15], hf: 2, w: { k: 'rail', range: 75, cd: 1.7, dmg: 420, burst: 3, spd: 110, col: [1, 0.85, 0.4] }, chunk: [0.13, 0.13, 0.16], pitch: 1 },
  skelebot: { name: 'CS Skelebot', mdc: 700, h: 2.5, speed: 4.5, robot: 1, w: { k: 'laser', range: 55, cd: 1.2, dmg: 280, spd: 90, col: [1, 0.15, 0.1] }, chunk: [0.66, 0.68, 0.71] },
  glitterboy: { name: 'Glitter Boy', mdc: 6000, h: 4.8, speed: 3.2, hf: 3, reflect: 1, smash: 1, w: { k: 'boomgun', range: 110, cd: 4.2, dmg: 3800, spd: 160, splash: 3, col: [1, 1, 0.8] }, chunk: [0.78, 0.83, 0.88], pitch: 0.8 },
  cyberknight: { name: 'Cyber-Knight', mdc: 3500, h: 2.5, speed: 9.5, hf: 6, psishield: 1, melee: { dmg: 2400, range: 2.8, cd: 0.9 }, chunk: [0.43, 0.48, 0.53], pitch: 1.1 },
  warlock: { name: 'Federation Warlock', mdc: 2200, h: 2.3, speed: 5, hf: 2, ff: 1200, w: { k: 'fireball', range: 65, cd: 3.2, dmg: 1700, spd: 38, splash: 3.5, col: [1, 0.5, 0.15], arc: 1 }, chunk: [0.2, 0.15, 0.4], pitch: 1.2 },
  blindwarrior: { name: 'Blind Warrior Woman', mdc: 1800, h: 2.3, speed: 10.5, hf: 4, blind: 1, melee: { dmg: 1400, range: 2.6, cd: 0.7 }, chunk: [0.5, 0.36, 0.28], pitch: 1.4 },
  slaver: { name: 'Splugorth Slaver', mdc: 15000, h: 5.2, speed: 2.6, hover: 1.5, hf: 5, w: { k: 'eyebeam', range: 60, cd: 1.3, dmg: 1100, spd: 80, col: [0.4, 1, 0.9] }, chunk: [0.35, 0.44, 0.29], pitch: 0.6 },
  dragon: { name: 'Fire Dragon', mdc: 40000, h: 9, speed: 12, fly: [12, 22], hf: 8, boss: 1, breath: { dmg: 5500, range: 26 }, w: { k: 'fireball', range: 90, cd: 2.2, dmg: 3000, spd: 45, splash: 5, col: [1, 0.5, 0.1] }, chunk: [0.55, 0.15, 0.08], pitch: 0.4 },
};
export const ALLY = { elemental: { name: 'Waste Elemental', mdc: 3000, h: 3, speed: 7 } };
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

function makeSprite(type, h) { const [w, hh] = SPRITE_SIZE[type]; const m = new THREE.SpriteMaterial({ map: spriteTex(type, 0), transparent: true, alphaTest: 0.5, fog: true }); const s = new THREE.Sprite(m); s.center.set(0.5, 0); s.scale.set(h * w / hh, h, 1); W.scene.add(s); return s; }

export const Actors = {
  bodySprite: null,
  spawn(type, x, z, o = {}) {
    const D = DEF[type]; const y = groundUnder(x, 60, z) + (D.fly ? rand(D.fly[0], D.fly[1]) : 0);
    const e = { type, D, pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), mdc: D.mdc * (o.mult || 1), mdcMax: D.mdc * (o.mult || 1), ff: D.ff || 0, sprite: makeSprite(type, D.h), cd: rand(1, 3), burst: 0, think: rand(0.4), losOK: false, panic: null, exposures: 0, root: 0, slow: 0, held: 0, float: 0, air: false, engulf: null, flash: 0, dead: false, strafe: 0, strafeDir: 1, alt: D.fly ? rand(D.fly[0], D.fly[1]) : 0, hitT: 0, mindless: false, id: Math.random() };
    G.enemies.push(e); return e;
  },
  spawnAlly(x, z) { const y = groundUnder(x, 60, z); const a = { type: 'elemental', pos: new THREE.Vector3(x, y, z), vel: new THREE.Vector3(), mdc: 3000, mdcMax: 3000, life: 45, sprite: makeSprite('elemental', 3), target: null, engulfing: null, cd: 0, dead: false };
    G.allies.push(a); FX.goo(x, y + 1, z, 20); spillGoo(x, z, 2.5); return a; },
  clear() { for (const e of [...G.enemies, ...G.allies]) W.scene.remove(e.sprite); G.enemies.length = 0; G.allies.length = 0; G.shots.length = 0; },
  alive() { return G.enemies.filter(e => !e.dead); },
  inRadius(x, y, z, r) { const r2 = r * r; return G.enemies.filter(e => !e.dead && (e.pos.x - x) ** 2 + (e.pos.y + e.D.h * 0.5 - y) ** 2 + (e.pos.z - z) ** 2 < r2 + e.D.h * e.D.h * 0.25); },
  center(e, out = v1) { return out.set(e.pos.x, e.pos.y + e.D.h * 0.55, e.pos.z); },
  // ---------- damage
  damage(e, amt, o = {}) {
    if (e.dead || amt <= 0) return 0; let a = amt; let note = '';
    if (!o.ignoreArmor) {
      if (e.D.reflect && o.kind === 'energy') { a *= 0.5; note = ' (laser-reflective)'; }
      if (e.D.psishield && (o.kind === 'spell' || o.kind === 'psi')) { a *= 0.6; note = ' (psi-shield)'; }
      if (e.ff > 0) { const ab = Math.min(e.ff, a); e.ff -= ab; a -= ab; if (e.ff <= 0) { FX.magic(e.pos.x, e.pos.y + 1, e.pos.z, [0.6, 0.6, 1], 14, 4); } }
    }
    if (isDesecrated(e.pos.x, e.pos.z)) a *= 1.15;
    a *= (P.buffs.dmg || 1);
    e.mdc -= a; e.flash = 0.12; e.hitT = 2; G.stats.damage += a;
    if (o.knock && !e.D.boss) { const k = o.knock / (e.D.h > 4 ? 3 : 1); v1.set(e.pos.x - (o.from ? o.from.x : P.pos.x), 0, e.pos.z - (o.from ? o.from.z : P.pos.z)).normalize(); e.vel.x += v1.x * k; e.vel.z += v1.z * k; e.vel.y += k * (o.up ?? 0.5); if (k > 4) e.air = true; }
    if (a >= 60 && !o.quiet && G.time - (e.numT || -1) > 0.3 && (e.numT = G.time)) G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.3, z: e.pos.z, text: fmt(a) + (o.ignoreArmor ? ' ✦' : ''), color: o.ignoreArmor ? '#e0a8ff' : o.kind === 'fire' ? '#ffb050' : '#fff', t: 0.9, vy: 1.5 });
    if (o.ignoreArmor && (e.D.reflect || e.D.psishield || e.D.ff) && !o.quiet && Math.random() < 0.5) G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 1, z: e.pos.z, text: 'IGNORES ARMOR', color: '#c88cff', t: 1, vy: 1 });
    const c = this.center(e); if (o.kind === 'blade' || o.kind === 'crown') FX.blood(c.x, c.y, c.z, 10); else FX.spark(c.x, c.y, c.z, [1, 0.6, 0.3], 4);
    if (e.mdc <= 0) this.kill(e, o);
    return a;
  },
  kill(e, o = {}) {
    if (e.dead) return; e.dead = true; W.scene.remove(e.sprite); G.stats.kills++; Audio.play('scream', { pitch: e.D.pitch || 1, limit: 0.1 });
    if (e.engulf) e.engulf.engulfing = null; if (e.heldBy) e.heldBy.target = null;
    const c = this.center(e), n = Math.min(26, 6 + Math.round(e.D.h * 3)), s = e.D.h > 4 ? 0.9 : 0.45;
    for (let i = 0; i < n; i++) spawnDebris(c.x + rand(-0.5, 0.5), c.y + rand(-e.D.h * 0.4, e.D.h * 0.4), c.z + rand(-0.5, 0.5), e.vel.x * 0.5 + rand(-4, 4), rand(2, 8), e.vel.z * 0.5 + rand(-4, 4), i % 3 ? e.D.chunk : [0.42, 0.03, 0.05], s * rand(0.6, 1.2));
    FX.blood(c.x, c.y, c.z, 30, [0.45, 0.02, 0.05], 6); if (!e.D.robot && Math.random() < 0.7) FX.goo(c.x, c.y, c.z, 10);
    if (e.D.robot || e.D.reflect || e.type === 'samas') { FX.explode(c.x, c.y, c.z, e.D.h > 4 ? 4 : 2.2); Audio.play('smallboom', { vol: 0.6 }); }
    if (e.D.boss) { FX.explode(c.x, c.y, c.z, 8); deformTerrain(c.x, c.z, 6, 2); G.shake = 1.5; Audio.play('boom'); }
    P.ppe = Math.min(P.ppeMax, P.ppe + 2000 + e.mdcMax * 0.3); // worship draw: death-terror feeds her
    if (P.possess === e) Powers.endPossess(true);
    G.onKill && G.onKill(e);
  },
  areaDamage(x, y, z, r, dmg, o = {}) {
    let n = 0; for (const e of this.inRadius(x, y, z, r)) { const c = this.center(e, v2), d = Math.hypot(c.x - x, c.y - y, c.z - z); const f = clamp(1 - d / (r + 1), 0.25, 1); this.damage(e, dmg * f, { ...o, from: { x, z } }); n++; }
    if (o.src !== 'player-safe' && o.hurtsPlayer) { const d = Math.hypot(P.pos.x - x, P.pos.y + 1 - y, P.pos.z - z); if (d < r) Powers.hurt(dmg * 0.5 * (1 - d / r), o.src); }
    for (const p of W.props) { const d = Math.hypot(p.x - x, p.y - y, p.z - z); if (d < r + p.r) { damageProp(p, dmg * 0.6); if (o.knock) { p.vx += (p.x - x) / (d + 0.5) * o.knock; p.vz += (p.z - z) / (d + 0.5) * o.knock; p.vy += o.knock * 0.6; p.spin = rand(-3, 3); } } }
    for (const a of G.allies) if (o.hurtsAllies && a.pos.distanceTo(v2.set(x, y, z)) < r) a.mdc -= dmg * 0.5;
    return n;
  },
  debrisHit(d) { const sp = Math.hypot(d.vx, d.vy, d.vz); if (sp < 7) return; for (const e of G.enemies) { if (e.dead) continue; const c = this.center(e, v2); if ((c.x - d.x) ** 2 + (c.y - d.y) ** 2 + (c.z - d.z) ** 2 < (e.D.h * 0.5 + d.s) ** 2) { this.damage(e, sp * 18 * d.mass + d.dmg, { kind: 'phys', knock: sp * 0.4, from: { x: d.x - d.vx, z: d.z - d.vz } }); d.vx *= 0.3; d.vz *= 0.3; d.hurl = 0; FX.dust(d.x, d.y, d.z, 0.6); Audio.play('punch', { vol: 0.4 }); return; } } },
  propHit(p) { const sp = Math.hypot(p.vx, p.vy, p.vz); for (const e of G.enemies) { if (e.dead || e.held) continue; const c = this.center(e, v2); if ((c.x - p.x) ** 2 + (c.y - p.y - 1) ** 2 + (c.z - p.z) ** 2 < (e.D.h * 0.5 + p.r) ** 2) { this.damage(e, sp * 60, { kind: 'phys', knock: sp * 0.6, from: { x: p.x - p.vx, z: p.z - p.vz } }); damageProp(p, sp * 15); } } },
  // ---------- Horror Factor & the Panic Table (simplified)
  horror(e, hf = 26, why = 'H.F.') {
    if (e.dead || e.panic || e.mindless) return;
    if (e.D.robot) { if (!e.toldRobot && G.time - (G._immT || -9) > 4) { G._immT = G.time; e.toldRobot = 1; G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.6, z: e.pos.z, text: 'NO MIND — IMMUNE', color: '#9ab', t: 1.4, vy: 0.6 }); } return; }
    if (e.D.blind && why === 'sight') return;
    const save = randi(1, 20) + (e.D.hf || 0); e.exposures++;
    if (save >= hf) { G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.6, z: e.pos.z, text: 'SAVED vs H.F. ' + hf, color: '#8cf', t: 1.3, vy: 0.6 }); return; }
    const roll = randi(1, 100) + (e.exposures - 1) * 10; let k, t;
    if (roll <= 15) { k = 'FREEZES'; t = rand(3, 6); } else if (roll <= 40) { k = 'FLEES'; t = rand(4, 7); } else if (roll <= 55) { k = 'SUICIDAL CHARGE'; t = 8; } else if (roll <= 75) { k = 'GROVELS'; t = rand(5, 8); } else if (roll <= 99) { k = 'CATATONIC'; t = rand(6, 10); } else { k = 'MIND TAKEN'; t = 9999; e.mindless = true; }
    e.panic = { k, t, max: t }; G.stats.panics++; P.ppe = Math.min(P.ppeMax, P.ppe + 2500); // terror is worship
    G.floaters.push({ x: e.pos.x, y: e.pos.y + e.D.h + 0.6, z: e.pos.z, text: k + ' (' + roll + ')', color: k === 'SUICIDAL CHARGE' ? '#ff6a5a' : '#ffd36b', t: 1.8, vy: 0.5 });
    if (k !== 'FREEZES' && k !== 'CATATONIC') Audio.play('scream', { pitch: e.D.pitch || 1, vol: 0.5, limit: 0.25 });
  },
  // ---------- projectiles
  shoot(from, dir, w, owner, ownerRef) { const s = { pos: from.clone(), vel: dir.clone().multiplyScalar(w.spd), w, owner, ownerRef, life: (w.range * 1.3) / w.spd + 0.3 }; if (w.arc) s.vel.y += 4; G.shots.push(s); return s; },
  updateShots(dt) {
    if (G.timeStop > 0) { for (const s of G.shots) FX.glow.add(s.pos.x, s.pos.y, s.pos.z, 0, 0, 0, 0.03, s.w.k === 'boomgun' ? 0.35 : 0.22, s.w.col[0], s.w.col[1], s.w.col[2]); return; }
    for (const s of G.shots) {
      const st = Math.max(1, Math.ceil(s.vel.length() * dt / 0.9)), h = dt / st;
      for (let k = 0; k < st && !s.done; k++) {
        if (s.w.arc) s.vel.y -= GRAV * 0.35 * h; s.pos.addScaledVector(s.vel, h); s.life -= h;
        if (s.life <= 0) { s.done = 1; break; }
        if (solid(s.pos.x, s.pos.y, s.pos.z) || s.pos.y < terrainH(s.pos.x, s.pos.z)) { this.impact(s); break; }
        if (s.owner === 'enemy') {
          const pp = Powers.bodyPos(); const R = P.form === 'stillborn' && !P.possess ? 5 : 0.9, cy = P.form === 'stillborn' && !P.possess ? 9 : 1.1;
          if ((s.pos.x - pp.x) ** 2 + (s.pos.y - pp.y - cy) ** 2 + (s.pos.z - pp.z) ** 2 < R * R * (P.form === 'stillborn' ? 4 : 1)) { Powers.hurt(s.w.dmg, s.ownerRef ? s.ownerRef.D.name : 'fire'); this.impact(s, true); break; }
          if (P.possess && s.ownerRef !== P.possess) { const e = P.possess, c = this.center(e, v2); if (c.distanceToSquared(s.pos) < (e.D.h * 0.45) ** 2) { this.damage(e, s.w.dmg * 0.5, { kind: 'energy', quiet: 1 }); Powers.hurtPossessed(s.w.dmg); this.impact(s, true); break; } }
          for (const a of G.allies) if (!a.dead && a.pos.distanceToSquared(v2.set(s.pos.x, s.pos.y - 1.5, s.pos.z)) < 2.5) { a.mdc -= s.w.dmg; this.impact(s, true); break; }
        } else {
          for (const e of G.enemies) { if (e.dead || e === s.ownerRef) continue; const c = this.center(e, v2); if (c.distanceToSquared(s.pos) < (e.D.h * 0.45 + 0.3) ** 2) { this.damage(e, s.w.dmg, { kind: s.w.kind || 'energy', knock: s.w.knock || 2, from: { x: s.pos.x - s.vel.x, z: s.pos.z - s.vel.z }, ignoreArmor: s.w.ignoreArmor }); s.hitE = e; this.impact(s, true); break; } }
        }
      }
      if (!s.done) { FX.glow.add(s.pos.x, s.pos.y, s.pos.z, 0, 0, 0, 0.05, s.w.k === 'boomgun' ? 0.4 : s.w.k === 'fireball' ? 0.7 : 0.25, s.w.col[0], s.w.col[1], s.w.col[2]); if (s.w.k === 'fireball' && Math.random() < 0.5) FX.fire(s.pos.x, s.pos.y, s.pos.z, 0.6); if (s.w.trail) s.w.trail(s); }
    }
    G.shots = G.shots.filter(s => !s.done);
  },
  impact(s, hitActor) {
    s.done = 1; const p = s.pos, w = s.w;
    if (w.onHit) return w.onHit(s, hitActor);
    if (w.splash) { const r = w.splash; FX.explode(p.x, p.y, p.z, r, w.k === 'fireball' ? 'fire' : 'spark'); Audio.play(r > 3 ? 'boom' : 'smallboom', { vol: 0.7 }); blastVoxels(p.x, p.y, p.z, r * 0.6, 9, 0.5);
      if (p.y < terrainH(p.x, p.z) + 1.5) deformTerrain(p.x, p.z, r * 0.8, 0.6);
      if (w.k === 'fireball') ignite(p.x, p.z, r * 0.5, 4);
      if (s.owner === 'enemy') { this.areaDamage(p.x, p.y, p.z, r, w.dmg * 0.3, { src: 'enemy', hurtsAllies: 1 }); const pp = Powers.bodyPos(); const d = Math.hypot(pp.x - p.x, pp.y + 1 - p.y, pp.z - p.z); if (!hitActor && d < r) Powers.hurt(w.dmg * 0.6 * (1 - d / r), s.ownerRef ? s.ownerRef.D.name : '') }
    } else { FX.spark(p.x, p.y, p.z, w.col, 5); if (!hitActor && Math.random() < 0.15) blastVoxels(p.x, p.y, p.z, 0.6, 3, 1); }
  },
  // ---------- AI
  update(dt) {
    const stop = G.timeStop > 0; const target = Powers.bodyPos(); let aura = (this._aura = (this._aura || 0) + dt) > 1.2; if (aura) this._aura = 0;
    for (const e of G.enemies) {
      if (e.dead) continue; const D = e.D, sp = e.sprite;
      sp.position.copy(e.pos); if (e.panic && e.panic.k === 'GROVELS') sp.scale.y = D.h * 0.6; else sp.scale.y = D.h;
      sp.material.color.setRGB(1, 1, 1); if (e.flash > 0) { e.flash -= dt; sp.material.color.setRGB(3, 1.4, 1.4); } else if (e.root > 0) sp.material.color.setRGB(0.6, 0.5, 0.7); else if (e.panic) sp.material.color.setRGB(1, 0.9, 0.75);
      sp.visible = P.possess !== e;
      if (stop) { sp.material.color.setRGB(0.55, 0.55, 0.6); continue; }
      e.hitT -= dt; e.cd -= dt; e.root -= dt; e.slow -= dt; if (e.panic) { e.panic.t -= dt; if (e.panic.t <= 0) e.panic = null; }
      if (e.held) continue; // positioned by the Crown / telekinesis
      if (P.possess === e) { continue; }
      // environment
      const des = isDesecrated(e.pos.x, e.pos.z), goo = gooAt(e.pos.x, e.pos.z), fire = fireAt(e.pos.x, e.pos.z);
      if (des && !D.fly) { if (Math.random() < dt * 2) this.damage(e, 120, { kind: 'spell', quiet: 1 }); if (Math.random() < dt * 0.2) this.horror(e, 26, 'desecrated ground'); }
      if (goo && !D.fly) { if (Math.random() < dt * 3) this.damage(e, 150, { kind: 'spell', quiet: 1 }); }
      if (fire && !D.fly && e.type !== 'dragon') { if (Math.random() < dt * 4) this.damage(e, 160, { kind: 'fire', quiet: 1 }); }
      if (e.engulf) { e.pos.copy(e.engulf.pos).y += 0.6; e.vel.set(0, 0, 0); continue; }
      // aura: H.F. 26 on first sight
      const dx = target.x - e.pos.x, dz = target.z - e.pos.z, dist = Math.hypot(dx, dz);
      if (aura && !e.exposures && dist < 38 && e.losOK && !P.possess) this.horror(e, P.form === 'stillborn' ? 30 : 26, 'sight');
      // think: line of sight
      e.think -= dt; if (e.think <= 0) { e.think = rand(0.3, 0.6); v1.set(e.pos.x, e.pos.y + D.h * 0.8, e.pos.z); v2.set(target.x, target.y + 1.4, target.z); e.losOK = dist < 140 && los(v1, v2); }
      // movement intent
      let mx = 0, mz = 0, want = D.speed * (e.slow > 0 ? 0.35 : 1) * (des ? 0.7 : 1) * (goo ? 0.5 : 1);
      const pk = e.panic && e.panic.k;
      if (pk === 'FREEZES' || pk === 'CATATONIC' || pk === 'MIND TAKEN' || pk === 'GROVELS' || e.root > 0) want = 0;
      else if (pk === 'FLEES') { mx = -dx / dist; mz = -dz / dist; want *= 1.3; }
      else if (pk === 'SUICIDAL CHARGE') { mx = dx / dist; mz = dz / dist; want *= 1.5; }
      else { const pref = D.melee ? 0 : (D.w.range * 0.55); if (dist > pref + 4 || !e.losOK) { mx = dx / dist; mz = dz / dist; } else if (dist < pref - 6) { mx = -dx / dist * 0.6; mz = -dz / dist * 0.6; }
        e.strafe -= dt; if (e.strafe <= 0) { e.strafe = rand(1.5, 3.5); e.strafeDir = Math.random() < 0.5 ? -1 : 1; } if (!D.melee && e.losOK) { mx += -dz / dist * 0.5 * e.strafeDir; mz += dx / dist * 0.5 * e.strafeDir; } }
      const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      // physics
      const g = groundUnder(e.pos.x, e.pos.y + 1.2, e.pos.z);
      if (e.float > 0) { e.float -= dt; e.vel.y += (7 - e.vel.y) * dt * 2.5; e.vel.x *= 0.98; e.vel.z *= 0.98; e.air = true; }
      else if (D.fly && !e.air) { const ty = Math.max(g, terrainH(e.pos.x, e.pos.z)) + e.alt + (pk === 'FLEES' ? 6 : 0); e.vel.y += ((ty - e.pos.y) * 1.5 - e.vel.y) * dt * 2; e.vel.x += (mx * want - e.vel.x) * dt * 2; e.vel.z += (mz * want - e.vel.z) * dt * 2; if (solid(e.pos.x + e.vel.x * 0.4, e.pos.y + 1, e.pos.z + e.vel.z * 0.4)) e.vel.y += 30 * dt; }
      else if (D.hover && !e.air) { e.vel.x += (mx * want - e.vel.x) * dt * 3; e.vel.z += (mz * want - e.vel.z) * dt * 3; e.vel.y = (g + D.hover - e.pos.y) * 3; }
      else { e.vel.y -= GRAV * dt; if (!e.air) { e.vel.x += (mx * want - e.vel.x) * dt * 6; e.vel.z += (mz * want - e.vel.z) * dt * 6; } }
      const vl = e.vel.length(); if (vl > 70) { G.perf.fastE = Math.max(G.perf.fastE || 0, vl); e.vel.multiplyScalar(70 / vl); } if (!isFinite(vl)) e.vel.set(0, 0, 0);
      const nx = e.pos.x + e.vel.x * dt, nz = e.pos.z + e.vel.z * dt, sp2 = Math.hypot(e.vel.x, e.vel.z);
      const body = e.pos.y + Math.min(1.6, D.h * 0.5);
      const hitX = solid(nx + Math.sign(e.vel.x) * 0.4, body, e.pos.z), hitZ = solid(e.pos.x, body, nz + Math.sign(e.vel.z) * 0.4);
      if ((hitX || hitZ) && e.air && sp2 > 9) { // slammed into a structure
        blastVoxels(nx, body, nz, 1.2 + sp2 * 0.06, sp2 * 0.6, 0.7); this.damage(e, sp2 * 90, { kind: 'phys' }); e.vel.x *= 0.3; e.vel.z *= 0.3; FX.dust(nx, body, nz, 1.2); Audio.play('punch', { vol: 0.7 }); G.shake = Math.max(G.shake, 0.3);
      } else if ((hitX || hitZ) && D.smash) { blastVoxels(nx, body, nz, 1.6, 4, 0.8); }
      else { if (hitX) { if (!solid(nx, e.pos.y + 1.4, e.pos.z) && !e.air) e.pos.y += 1.05; else e.vel.x = 0; } if (hitZ) { if (!solid(e.pos.x, e.pos.y + 1.4, nz) && !e.air) e.pos.y += 1.05; else e.vel.z = 0; } if ((hitX || hitZ) && !e.air) { e.strafe = 0; } }
      if (!e.dead) { e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt; e.pos.y += e.vel.y * dt; }
      e.pos.x = clamp(e.pos.x, 4, WX - 4); e.pos.z = clamp(e.pos.z, 4, WZ - 4);
      const g2 = groundUnder(e.pos.x, e.pos.y + 1.2, e.pos.z);
      if (e.pos.y < g2) { if (e.air && e.vel.y < -9) { const dmg = (-e.vel.y - 8) * 140; this.damage(e, dmg, { kind: 'phys' }); FX.dust(e.pos.x, g2, e.pos.z, 1.5); Audio.play('punch', { vol: 0.6 }); if (dmg > 1500) deformTerrain(e.pos.x, e.pos.z, 2.5, 0.5); }
        e.pos.y = g2; e.vel.y = 0; if (e.air) { e.vel.x *= 0.5; e.vel.z *= 0.5; } e.air = false; }
      if (e.dead) continue;
      // attacks
      if (want === 0 && pk !== undefined && pk !== null) continue; if (pk === 'FLEES' || e.root > 0) continue;
      const mult = pk === 'SUICIDAL CHARGE' ? 1.4 : 1, d3 = Math.hypot(dx, target.y - e.pos.y, dz);
      if (D.melee) { const R = D.melee.range + (P.form === 'stillborn' ? 3 : 0); if (d3 < R + 0.6 && e.cd <= 0) { e.cd = D.melee.cd; Powers.hurt(D.melee.dmg * mult, D.name); sp.material.map = spriteTex(e.type, 1); setTimeout(() => sp.material.map = spriteTex(e.type, 0), 180); Audio.play('slash', { vol: 0.4 }); FX.spark(target.x, target.y + 1.2, target.z, [0.6, 0.9, 1], 6); } }
      if (D.breath && dist < D.breath.range && e.losOK && e.cd <= 1.5) { // dragon fire breath
        v1.set(e.pos.x, e.pos.y + D.h * 0.5, e.pos.z); v2.set(target.x - v1.x, target.y + 1 - v1.y, target.z - v1.z).normalize();
        for (let i = 0; i < 5; i++) FX.glow.add(v1.x, v1.y, v1.z, v2.x * 26 + rand(-3, 3), v2.y * 26 + rand(-3, 3), v2.z * 26 + rand(-3, 3), 0.9, 0.9, 1, rand(0.3, 0.6), 0.05, 1, -2, 0.5, 2);
        if (Math.random() < dt * 4) Powers.hurt(D.breath.dmg * 0.25, D.name); if (Math.random() < dt * 2) ignite(target.x + rand(-3, 3), target.z + rand(-3, 3), 2, 5); Audio.play('fireball', { limit: 0.3, vol: 0.5 });
      }
      if (D.w && e.losOK && dist < D.w.range && e.cd <= 0) {
        if (D.w.burst && e.burst <= 0) e.burst = D.w.burst;
        e.cd = e.burst > 1 ? 0.12 : D.w.cd * rand(0.8, 1.2); if (e.burst > 0) e.burst--;
        v1.set(e.pos.x, e.pos.y + D.h * 0.72, e.pos.z); const lead = 0.7 + Math.min(1, dist / 80) * 0.3; v2.set(target.x + P.vel.x * dist / D.w.spd * lead + rand(-1, 1) * (1 + dist / 40), target.y + 1.1 + rand(-0.6, 0.6), target.z + P.vel.z * dist / D.w.spd * lead + rand(-1, 1) * (1 + dist / 40)).sub(v1).normalize();
        this.shoot(v1, v2, { ...D.w, dmg: D.w.dmg * mult }, 'enemy', e); Audio.play(D.w.k === 'rail' ? 'rail' : D.w.k === 'boomgun' ? 'boomgun' : D.w.k === 'fireball' ? 'fireball' : 'laser', { vol: Math.max(0.15, 1 - dist / 120), limit: 0.06 });
        sp.material.map = spriteTex(e.type, 1); clearTimeout(e._ft); e._ft = setTimeout(() => sp.material.map = spriteTex(e.type, 0), 120);
        if (D.w.k === 'boomgun') { e.vel.x -= v2.x * 4; e.vel.z -= v2.z * 4; FX.dust(e.pos.x, e.pos.y, e.pos.z, 2); }
      }
    }
    G.enemies = G.enemies.filter(e => !e.dead);
    this.updateAllies(dt); this.updateShots(dt); this.updateBody();
  },
  updateAllies(dt) {
    if (G.timeStop > 0) return;
    for (const a of G.allies) {
      a.life -= dt; if (a.life <= 0 || a.mdc <= 0) { a.dead = true; W.scene.remove(a.sprite); if (a.engulfing) a.engulfing.engulf = null; FX.goo(a.pos.x, a.pos.y + 1, a.pos.z, 30); spillGoo(a.pos.x, a.pos.z, 2); continue; }
      if (!a.target || a.target.dead) { let best = null, bd = 60; for (const e of G.enemies) { if (e.dead || e.D.fly || e.engulf) continue; const d = e.pos.distanceTo(a.pos); if (d < bd) { bd = d; best = e; } } a.target = best; }
      if (a.engulfing) { const e = a.engulfing; if (e.dead) a.engulfing = null; else { if (Math.random() < dt * 4) { this.damage(e, 420, { kind: 'spell', quiet: 1 }); FX.goo(a.pos.x, a.pos.y + 1.5, a.pos.z, 3); } a.vel.set(0, 0, 0); } }
      else if (a.target) { v1.subVectors(a.target.pos, a.pos); v1.y = 0; const d = v1.length(); v1.normalize(); a.vel.x = v1.x * 7; a.vel.z = v1.z * 7;
        if (d < 2.2 && !a.target.D.boss && a.target.D.h < 5.5) { a.engulfing = a.target; a.target.engulf = a; Audio.play('squelch'); G.floaters.push({ x: a.pos.x, y: a.pos.y + 3.5, z: a.pos.z, text: 'ENGULFED', color: '#c8ff40', t: 1.2, vy: 0.6 }); }
        else if (d < 3 && a.cd <= 0) { a.cd = 1; this.damage(a.target, 600, { kind: 'spell' }); } }
      else { v1.subVectors(P.pos, a.pos); v1.y = 0; const d = v1.length(); if (d > 6) { v1.normalize(); a.vel.x = v1.x * 6; a.vel.z = v1.z * 6; } else a.vel.set(0, 0, 0); }
      a.cd -= dt; a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt; a.pos.y = groundUnder(a.pos.x, a.pos.y + 1.5, a.pos.z);
      if (solid(a.pos.x, a.pos.y + 1, a.pos.z)) blastVoxels(a.pos.x, a.pos.y + 1.2, a.pos.z, 1.3, 2, 0.5);
      if (Math.random() < dt * 3) spillGoo(a.pos.x, a.pos.z, 1, 6);
      a.sprite.position.copy(a.pos); a.sprite.scale.y = 3 + Math.sin(G.time * 6 + a.pos.x) * 0.15;
      a.sprite.material.map = spriteTex('elemental', a.engulfing ? 1 : 0);
    }
    G.allies = G.allies.filter(a => !a.dead);
  },
  updateBody() { // her left-behind body during Mind Switch
    if (P.possess) { if (!this.bodySprite) this.bodySprite = makeSprite('avatar', 2.1); this.bodySprite.visible = true; this.bodySprite.position.copy(P.pos); }
    else if (this.bodySprite) this.bodySprite.visible = false;
  },
};

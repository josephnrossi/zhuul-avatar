// main: renderer, sky, missions, loop, screens
import { THREE, G, P, VERSION, TITLE, WX, WZ, rand, randi, pick, fmt, say, clamp } from './core.js';
import { W, initWorld, genWorld, updateWorld, terrainH, groundUnder, addProp, isDesecrated, cellAt, blastVoxels, raycast } from './world.js';
import { FX } from './fx.js';
import { Actors, DEF } from './actors.js';
import { Powers, POWERS, PW } from './powers.js';
import { I, initInput, pollInput, refreshSlots, releaseAll, layout } from './input.js';
import { HUD } from './hud.js';
import { Audio } from './audio.js';
import { drawSigil, fragTex, sigilTex, preloadSprites } from './art.js';

const $ = s => document.querySelector(s);
let renderer, scene, camera, sky, RH = 216;
const canvas = $('#game');

function initRender() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene(); const fogC = new THREE.Color(0x5a2c3a); scene.fog = new THREE.Fog(fogC, 35, 175); scene.background = fogC;
  camera = new THREE.PerspectiveCamera(74, 2, 0.05, 600); scene.add(camera);
  scene.add(new THREE.HemisphereLight(0xb38aa8, 0x3a2a22, 1.5));
  const sun = new THREE.DirectionalLight(0xff9a60, 2.2); sun.position.set(-80, 40, -30); scene.add(sun);
  // membrane-tinted dusk sky with veins and a drowned sun
  sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform float t;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){ float y = vP.y; vec3 hor = vec3(0.85,0.38,0.22), mid = vec3(0.45,0.14,0.22), top = vec3(0.16,0.04,0.12);
        vec3 c = mix(hor, mid, smoothstep(-0.02, 0.25, y)); c = mix(c, top, smoothstep(0.25, 0.8, y));
        vec2 uv = vec2(atan(vP.z, vP.x)*3.0, y*6.0); float v = abs(n(uv*2.0+t*0.05) - 0.5) + abs(n(uv*4.3-t*0.03)-0.5)*0.5; float vein = smoothstep(0.06, 0.0, v) * smoothstep(0.05, 0.4, y);
        c += vec3(0.35,0.05,0.12) * vein * (0.7 + 0.3*sin(t*6.2));
        vec3 sd = normalize(vec3(-0.85,0.12,-0.32)); float s = max(0.0, dot(vP, sd)); c += vec3(1.0,0.55,0.3) * pow(s, 400.0) * 1.5 + vec3(0.6,0.2,0.1)*pow(s, 8.0)*0.5;
        c = mix(c, vec3(0.35,0.17,0.23), smoothstep(0.0,-0.2,y));
        gl_FragColor = vec4(c, 1.0); }` }));
  sky.renderOrder = -1; scene.add(sky);
  // far skyline: ruined Chicago and the Chi-Town arcology on the horizon
  const sg = new THREE.BoxGeometry(1, 1, 1), sm = new THREE.MeshBasicMaterial({ color: 0x3a1828, fog: false }), sm2 = new THREE.MeshBasicMaterial({ color: 0x2c1020, fog: false });
  for (let i = 0; i < 140; i++) { const a = rand(6.28), d = rand(420, 470), hgt = rand(6, 34) * (Math.random() < 0.15 ? 1.8 : 1), w = rand(5, 16); const m = new THREE.Mesh(sg, Math.random() < 0.5 ? sm : sm2); m.position.set(120 + Math.cos(a) * d, hgt / 2 - 4, 120 + Math.sin(a) * d); m.scale.set(w, hgt, w); m.rotation.y = rand(3); scene.add(m); }
  // the Chi-Town arcology, stepped, far to the north
  for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(sg, sm2); m.position.set(150 + k * 6, (30 + k * 12) / 2, -320); m.scale.set(200 - k * 36, 30 + k * 12, 60 - k * 8); scene.add(m); }
  resize(); addEventListener('resize', resize);
}
function resize() { const w = innerWidth, h = innerHeight; const rh = RH, rw = Math.round(rh * w / h); renderer.setSize(rw, rh, false); camera.aspect = w / h; camera.updateProjectionMatrix(); FX.setScale(rh, camera.fov); }

// ---------------- missions
const MISSIONS = [
  { id: 'outpost', name: 'Burn the Outpost', place: 'CS forward base, ruins of old Chicago', brief: 'A Coalition forward base sits too close to the Penance Mosaic. Destroy its bunkers and comm tower. Expect SAMAS, Skelebots and Glitter Boys.',
    types: [['skelebot', 5], ['samas', 3], ['glitterboy', 1]], cap: 18 },
  { id: 'fragments', name: 'The Name in the Ruins', place: 'Ruined towers, Federation of Magic border', brief: 'Three fragments of her name are hidden in the ruined towers. Tear the buildings open and take them back. Cyber-Knights, Federation warlocks and Splugorth hunters want them too.',
    types: [['cyberknight', 3], ['warlock', 3], ['blindwarrior', 3], ['slaver', 0.6]], cap: 16 },
  { id: 'desecrate', name: 'Unhallow the Proving Ground', place: 'Consecrated proving ground, Chi-Town outskirts', brief: 'Three consecrated circles protect this ground. Stand in each until it is hers (Desecration). Then whatever guards it will come.',
    types: [['skelebot', 3], ['samas', 2], ['cyberknight', 2], ['warlock', 2], ['glitterboy', 0.5]], cap: 18 },
];
function makeMission(def, plan) {
  const M = { def, t: 0, spawnT: 3, wave: 0, done: false, items: [], killsAtStart: 0 };
  if (def.id === 'outpost') { M.targets = plan.outpost; M.objText = () => `<b>${def.name}</b> · CS structures destroyed ${M.targets.filter(b => b.destroyed).length}/${M.targets.length}`; M.markers = () => M.targets.filter(b => !b.destroyed).map(b => ({ x: (b.x0 + b.x1) / 2, y: b.y1 + 3, z: (b.z0 + b.z1) / 2, label: b.name })); M.check = () => M.targets.every(b => b.destroyed); }
  if (def.id === 'fragments') {
    const towers = plan.towers.slice().sort(() => Math.random() - 0.5).slice(0, 3); const tx = fragTex();
    M.items = towers.map((b, i) => { const x = (b.x0 + b.x1) / 2 + 0.5, z = (b.z0 + b.z1) / 2 + 0.5, fl = Math.min(b.y1 - 2, b.y0 + 1 + (i % 2) * 4); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, alphaTest: 0.3, fog: false })); s.scale.set(1.1, 1.1, 1); s.position.set(x, fl + 0.8, z); scene.add(s); return { x, y: fl + 0.8, z, s, got: false, b }; });
    M.objText = () => `<b>${def.name}</b> · name-fragments ${M.items.filter(f => f.got).length}/3`; M.markers = () => M.items.filter(f => !f.got).map(f => ({ x: f.x, y: f.y + 1.5, z: f.z, label: 'Name-fragment' }));
    M.check = () => M.items.every(f => f.got);
    M.tick = dt => { for (const f of M.items) { if (f.got) continue; f.s.position.y = f.y + Math.sin(G.time * 3) * 0.15; if (Math.random() < dt * 8) FX.magic(f.x, f.y, f.z, [0.8, 0.4, 1], 1, 0.6, 0.15); if (Math.hypot(P.pos.x - f.x, P.pos.y + 1 - f.y, P.pos.z - f.z) < 2.2 || (P.form === 'stillborn' && Math.hypot(P.pos.x - f.x, P.pos.z - f.z) < 6)) { f.got = true; scene.remove(f.s); Audio.play('pickup'); boon(); } } };
  }
  if (def.id === 'desecrate') {
    const spots = [[70, 120], [170, 110], [120, 160]].map(([x, z]) => { for (let k = 0; k < 30; k++) { const xx = x + randi(-20, 20), zz = z + randi(-20, 20); if (!raycast(xx, terrainH(xx, zz) + 0.5, zz, 0, 1, 0, 20).hit) return [xx, zz]; } return [x, z]; });
    M.items = spots.map(([x, z]) => ({ x, z, y: terrainH(x, z), r: 7, pct: 0, done: false, ring: null }));
    for (const c of M.items) { c.ring = FX.ring(c.x, c.y + 0.3, c.z, c.r, 0xffe08a, 1e9); c.ring.persist = 1; c.ring.m.visible = true; for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.5, 0.5), new THREE.MeshLambertMaterial({ color: 0xd8c27a, emissive: 0x403010 })); m.position.set(c.x + Math.cos(a) * c.r, c.y + 1.25, c.z + Math.sin(a) * c.r); scene.add(m); (c.posts = c.posts || []).push(m); } }
    M.phase = 'circles';
    M.objText = () => M.phase === 'circles' ? `<b>${def.name}</b> · circles unhallowed ${M.items.filter(c => c.done).length}/3 <small>(stand still inside one)</small>` : M.phase === 'dragon' ? `<b>A Fire Dragon answers the call.</b> Destroy it.` : `<b>Ground claimed.</b>`;
    M.markers = () => M.phase === 'dragon' ? G.enemies.filter(e => e.type === 'dragon').map(e => ({ x: e.pos.x, y: e.pos.y + e.D.h + 2, z: e.pos.z, label: 'Fire Dragon' })) : M.items.filter(c => !c.done).map(c => ({ x: c.x, y: c.y + 4, z: c.z, label: 'Consecrated ' + Math.round(c.pct * 100) + '%' }));
    M.tick = dt => { for (const c of M.items) { if (c.done) continue; let n = 0, d = 0; for (let k = 0; k < 40; k++) { const a = k * 2.4, rr = Math.sqrt((k + 0.5) / 40) * c.r; n++; if (isDesecrated(c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr)) d++; } c.pct = d / n;
        if (c.pct > 0.6) { c.done = true; c.ring.m.material.color.set(0xff2a6a); c.posts.forEach(m => { m.material.color.set(0x3a1020); m.material.emissive.set(0x200010); }); Audio.play('whisper'); say('A circle is hers. Consecration does not survive her.', '#ff3a7a', 3); for (const e of G.enemies) Actors.horror(e, 26, 'unhallow'); } }
      if (M.phase === 'circles' && M.items.every(c => c.done)) { M.phase = 'dragon'; Audio.play('giant'); say('Something vast is coming from the west.', '#ff8a3a', 4); const d = Actors.spawn('dragon', 25, 120); d.alt = 16; }
      if (M.phase === 'dragon' && !G.enemies.some(e => e.type === 'dragon') && M.t > 2) M.phase = 'won'; };
    M.check = () => M.phase === 'won';
  }
  return M;
}
function boon() {
  const b = pick([['P.P.E. surges — pool refilled', () => P.ppe = P.ppeMax], ['Her regeneration deepens', () => P.buffs.regen = 1.5], ['Damage +15% (the name sharpens)', () => P.buffs.dmg = (P.buffs.dmg || 1) * 1.15], ['I.S.P. refilled', () => P.isp = P.ispMax], ['M.D.C. restored', () => P.mdc = P.mdcMax]]);
  b[1](); say('Name-fragment taken. Boon: ' + b[0], '#e0a8ff', 4); for (const e of G.enemies) if (e.pos.distanceTo(P.pos) < 50) Actors.horror(e, 26, 'name');
}
function spawnWave(M) {
  const def = M.def; const alive = G.enemies.length; if (alive >= def.cap) return; M.wave++;
  const n = Math.min(def.cap - alive, 3 + Math.floor(M.wave * 0.8));
  const a = rand(6.28), dist = rand(70, 95); let cx = clamp(P.pos.x + Math.cos(a) * dist, 20, WX - 20), cz = clamp(P.pos.z + Math.sin(a) * dist, 20, WZ - 20);
  const tot = def.types.reduce((s, t) => s + t[1], 0);
  for (let i = 0; i < n; i++) { let r = rand(tot), type = def.types[0][0]; for (const [t, w] of def.types) { if ((r -= w) <= 0) { type = t; break; } } if (type === 'glitterboy' && M.wave < 2) type = 'skelebot'; if (type === 'slaver' && G.enemies.some(e => e.type === 'slaver')) type = 'blindwarrior';
    Actors.spawn(type, clamp(cx + rand(-8, 8), 8, WX - 8), clamp(cz + rand(-8, 8), 8, WZ - 8)); }
}

// ---------------- game flow
function startMission(idx) {
  Audio.unlock(); releaseAll();
  // fresh world each mission
  location.hash = ''; resetScene(); const plan = genWorld();
  Powers.reset();
  // vehicles and barrels
  for (let k = 0; k < 7; k++) addProp('apc', rand(90, 160), rand(48, 80));
  for (let k = 0; k < 14; k++) addProp('car', rand(25, WX - 25), rand(90, WZ - 30));
  for (let k = 0; k < 18; k++) addProp('barrel', rand(30, WX - 30), rand(40, WZ - 30));
  for (let k = 0; k < 8; k++) addProp('crate', rand(90, 160), rand(40, 85));
  G.mission = makeMission(MISSIONS[idx], plan); G.missionIdx = idx; G.state = 'play'; G.time = 0; G.timeStop = 0; G.stats = { kills: 0, panics: 0, voxels: 0, casts: 0, damage: 0 }; G.msg = []; G.floaters = [];
  HUD.screen(''); $('#hudroot').hidden = false; refreshSlots();
  say(MISSIONS[idx].name + ' — ' + MISSIONS[idx].place, '#e7d6ff', 4); say('Her avatar walks the prime plane. Ren-Kezheth is drawn.', '#c49cff', 4);
}
function resetScene() {
  Actors.clear(); G.zones = []; G.shots = [];
  for (const p of W.props) scene.remove(p.mesh); W.props = [];
  if (W.tmesh) { scene.remove(W.tmesh); W.tmesh.geometry.dispose(); }
  if (G.mission && G.mission.items) for (const it of G.mission.items) { if (it.s) scene.remove(it.s); if (it.posts) it.posts.forEach(m => scene.remove(m)); if (it.ring) { it.ring.persist = 0; it.ring.life = 0; it.ring.m.visible = false; } }
  W.grid.fill(0); W.n = 0; W.vmesh.count = 0; W.dn = 0; W.burning = []; W.fire.fill(0); W.goo.fill(0); W.desec.fill(0); W.scorch = null; W.buildings = [];
  FX.glow.c = 0; FX.soft.c = 0;
}
G.onBuildingDestroyed = B => { if (B.kind === 'cs') { say(B.name + ' destroyed', '#ffb050', 3); Audio.play('collapse'); } };
G.onDeath = src => { if (G.state !== 'play') return; G.state = 'dead'; releaseAll(); Audio.play('heart', { vol: 1 });
  HUD.screen(`<div class="card"><h1>The avatar is destroyed</h1><p class="q">Destroying an avatar reveals only that she was paying attention.<br>Intelligence communities treat it not as a victory but as a receipt.</p><p>Last wound: ${src || 'unknown'} · Foes slain ${G.stats.kills} · Panicked ${G.stats.panics}</p><div class="row"><button id="again">Send another avatar</button><button id="totitle">Missions</button></div></div>`);
  $('#again').onclick = () => startMission(G.missionIdx); $('#totitle').onclick = title; };
function victory() { G.state = 'won'; releaseAll(); Audio.play('whisper'); Audio.play('pickup');
  HUD.screen(`<div class="card"><canvas id="vsig" width="120" height="120"></canvas><h1>Theater claimed</h1><p class="q">${G.mission.def.name} — complete in ${Math.floor(G.time / 60)}m ${Math.floor(G.time % 60)}s</p><p>Foes slain ${G.stats.kills} · Panicked ${G.stats.panics} · Voxels unmade ${fmt(G.stats.voxels)} · Powers cast ${G.stats.casts} · M.D. dealt ${fmt(G.stats.damage)}</p><div class="row"><button id="again">Replay</button><button id="totitle">Missions</button></div></div>`);
  drawSigil($('#vsig').getContext('2d'), 60, 60, 50, '#d9b3ff'); $('#again').onclick = () => startMission(G.missionIdx); $('#totitle').onclick = title; }
function title() {
  G.state = 'title'; $('#hudroot').hidden = true; releaseAll();
  HUD.screen(`<div class="title"><canvas id="tsig" width="160" height="160"></canvas><div class="tt"><h1>Zhu'ul-Kesh</h1><h2>Limb of the Womb</h2><p class="q">She never enters the prime plane. She sends avatars.</p>
    <div class="missions">${MISSIONS.map((m, i) => `<button class="mis" data-i="${i}"><b>${i + 1}. ${m.name}</b><span>${m.place}</span></button>`).join('')}</div>
    <div class="row"><button id="sheet">Avatar sheet</button><button id="help">Controls</button><button id="snd">${Audio.muted ? 'Sound off' : 'Sound on'}</button></div><small class="v">${VERSION} · iPhone landscape · Add to Home Screen for full screen</small></div></div>`);
  drawSigil($('#tsig').getContext('2d'), 80, 80, 66, '#d9b3ff');
  document.querySelectorAll('.mis').forEach(b => b.onclick = () => brief(+b.dataset.i)); $('#sheet').onclick = sheet; $('#help').onclick = help; $('#snd').onclick = () => { Audio.unlock(); Audio.mute(!Audio.muted); title(); };
}
function brief(i) { const m = MISSIONS[i]; HUD.screen(`<div class="card"><h1>${m.name}</h1><p class="q">${m.place}</p><p>${m.brief}</p><div class="row"><button id="go">Manifest</button><button id="back">Back</button></div></div>`); $('#go').onclick = () => startMission(i); $('#back').onclick = title; }
function sheet() {
  const a = Object.entries(P.attrs).map(([k, v]) => `<span><b>${k}</b> ${v}</span>`).join('');
  HUD.screen(`<div class="card wide scroll"><h1>Avatar — a Limb of the Womb</h1><p class="attrs">${a}</p><p class="attrs"><span><b>M.D.C.</b> 900,000 · regen 10,000 per melee round (a round is 3 s here)</span><span><b>P.P.E.</b> 880,000 · worship draw: terror, hatred and Marked foes refill it</span><span><b>I.S.P.</b> 100,000</span></p>
    <p><b>Always carried: Ren-Kezheth, the First Cut.</b> 1D4×100 M.D. that ignores armor, force fields and A.R. H.F. 20 when drawn. The Opening (1/mission) cuts a rift to her realm.</p>
    <p><b>Intestinal Crown:</b> six prehensile organs, 100 ft reach. Grab, constrict, hurl foes, vehicles and torn-out wall.</p>
    <p><b>H.F. 26 aura:</b> foes who see her roll on the Panic Table (freeze, flee, suicidal charge, grovel, catatonic). Repeat exposures roll +10. Robots have no mind; Blind Warrior Women cannot see her.</p>
    <p><b>Desecration:</b> stand still 5 s (60 s on the sheet) and the ground becomes permanently hers: foes are slowed and hurt, she heals faster.</p>
    <div class="plist">${POWERS.map(p => `<div><b style="color:${p.col}">${p.name}</b> ${p.desc}</div>`).join('')}</div>
    <p class="small">Damage and enemy toughness are scaled for play. Enemy weapons hit harder than in the books, so she can be destroyed.</p><div class="row"><button id="back">Back</button></div></div>`); $('#back').onclick = title; }
function help() { HUD.screen(`<div class="card wide"><h1>Controls</h1><p><b>iPhone (landscape):</b> left thumb anywhere on the left side = floating move stick. Drag anywhere on the right side to look. Every button also looks while you hold and drag it, so you can move, look and cast at once.</p>
  <p><b>🗡 Ren-Kezheth:</b> tap or hold to slash. A foe near the crosshair within 14 m: she repositions to it. <b>CRN Crown:</b> hold to grab up to six targets, drag to aim, release to hurl. <b>Slots:</b> tap powers fire, hold-powers (Disintegrate, Telekinesis) work while held, area powers show a ring while held and cast on release. <b>◎ Powers:</b> the grimoire wheel; tap a power to put it in slot 1. <b>⤳ Reposition:</b> blink to where you look.</p>
  <p><b>Keyboard & mouse:</b> click to lock the mouse · WASD move · mouse look · left click slash · right click / E Crown · 1 2 3 slots (hold) · Q or Shift reposition · R or Tab grimoire · Space jump · Esc pause.</p><div class="row"><button id="back">Back</button></div></div>`); $('#back').onclick = title; }
function pause(on) {
  if (on && G.state === 'play') { G.state = 'pause'; releaseAll(); document.exitPointerLock?.();
    HUD.screen(`<div class="card"><h1>Paused</h1><p>${G.mission.objText()}</p><label>Look speed <input id="sens" type="range" min="0.4" max="2.2" step="0.1" value="${I.sens}"></label><label>Pixel size <select id="pix"><option value="270">Fine</option><option value="216">Classic</option><option value="170">Chunky</option></select></label><div class="row"><button id="res">Resume</button><button id="mute">${Audio.muted ? 'Sound on' : 'Mute'}</button><button id="rst">Restart</button><button id="qt">Missions</button></div></div>`);
    $('#pix').value = RH; $('#sens').oninput = e => { I.sens = +e.target.value; localStorage.setItem('zk-sens', I.sens); }; $('#pix').onchange = e => { RH = +e.target.value; localStorage.setItem('zk-pix', RH); resize(); };
    $('#res').onclick = () => pause(false); $('#mute').onclick = () => { Audio.mute(!Audio.muted); $('#mute').textContent = Audio.muted ? 'Sound on' : 'Mute'; }; $('#rst').onclick = () => startMission(G.missionIdx); $('#qt').onclick = title; }
  else if (!on && G.state === 'pause') { G.state = 'play'; HUD.screen(''); }
}

// ---------------- loop
let last = performance.now(), fpsAcc = 0, fpsN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now; G.dt = dt;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { G.perf.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  const t0 = performance.now();
  if (G.state === 'play' || G.state === 'wheel') {
    const sd = G.state === 'wheel' ? dt * 0.08 : dt; G.time += sd; pollInput();
    const q0 = performance.now(); Powers.update(sd, I); const q1 = performance.now(); Actors.update(sd); const q2 = performance.now(); updateWorld(sd); const q3 = performance.now(); FX.update(sd, G.time); const q4 = performance.now(); const pp = G.perf.parts || (G.perf.parts = { pw: 0, ac: 0, wo: 0, fx: 0, max: {} }); const ad = (k, v) => { pp[k] = pp[k] * 0.9 + v * 0.1; pp.max[k] = Math.max(pp.max[k] || 0, v); }; ad('pw', q1 - q0); ad('ac', q2 - q1); ad('wo', q3 - q2); ad('fx', q4 - q3);
    const M = G.mission; if (M) { M.t += sd; M.tick && M.tick(sd); if (!M.done) { M.spawnT -= sd; if (M.spawnT <= 0) { M.spawnT = Math.max(7, 16 - M.wave * 0.6); spawnWave(M); } if (M.check()) { M.done = true; setTimeout(victory, 1800); say('Objective complete.', '#ff9ad0', 3); } } }
    G.shake = Math.max(0, G.shake - dt * 2);
  } else if (G.state === 'title') { // slow orbit behind the title
    P.yaw += dt * 0.05; if (!P.pos) Powers.reset(); FX.update(dt, (G.time += dt)); updateWorld(dt);
  }
  // camera
  if (P.pos) { const e = Powers.eyePos(new THREE.Vector3()); camera.position.copy(e); if (G.shake > 0) camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(G.shake * 0.12 * (P.form === 'stillborn' ? 3 : 1)));
    camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = P.yaw; camera.rotation.x = P.pitch; sky.position.copy(camera.position); }
  sky.material.uniforms.t.value = G.time;
  const tu = performance.now(); renderer.render(scene, camera); const tr = performance.now();
  if (G.state !== 'title') HUD.update(dt);
  G.perf.updMs = G.perf.updMs * 0.9 + (tu - t0) * 0.1; G.perf.rndMs = (G.perf.rndMs || 0) * 0.9 + (tr - tu) * 0.1; G.perf.frames++;
}

// ---------------- boot
function boot() {
  RH = +(localStorage.getItem('zk-pix') || 216); I.sens = +(localStorage.getItem('zk-sens') || 1);
  preloadSprites(); initRender(); initWorld(scene); FX.init(scene, camera); resize(); HUD.init(camera);
  initInput({ onWheel: () => HUD.openWheel(), onPause: pause });
  $('#pauseBtn').onpointerdown = e => { e.stopPropagation(); pause(true); };
  genWorld(); Powers.reset(); P.pos.set(120, groundUnder(120, 60, 230) + 0, 230); P.pitch = 0.12;
  title(); renderer.compile(scene, camera); requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  const ready = () => { window.__ready = true; };
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    import('./debug.js').then(m => {
      m.install({ THREE, G, P, W, startMission, scene, camera, renderer, HUD, Powers, Actors, PW, FX, pause, groundUnder });
      ready();
    }).catch(err => { console.warn(err); ready(); });
  } else ready();
}
boot();

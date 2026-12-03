// HUD: bars, crosshair sigil, floaters, enemy bars, minimap, wheel, screens
import { THREE, G, P, VERSION, TITLE, fmt, clamp, WX, WZ } from './core.js';
import { POWERS, PW, Powers } from './powers.js';
import { I, BTN, refreshSlots, releaseAll } from './input.js';
import { drawSigil } from './art.js';
import { Audio } from './audio.js';
import { W } from './world.js';

const $ = s => document.querySelector(s);
let cv, cx, dpr = 1, camera, sigilImg;
const v = new THREE.Vector3();
export const HUD = {
  init(cam) {
    camera = cam; cv = $('#hud'); cx = cv.getContext('2d'); this.resize(); addEventListener('resize', () => this.resize());
    $('#ver').textContent = VERSION; sigilImg = document.createElement('canvas'); sigilImg.width = sigilImg.height = 64; drawSigil(sigilImg.getContext('2d'), 32, 32, 26, 'rgba(230,200,255,0.85)');
  },
  resize() { dpr = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; },
  proj(x, y, z) { v.set(x, y, z).project(camera); if (v.z > 1 || v.z < -1) return null; return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; },
  update(dt) {
    const w = innerWidth, h = innerHeight; const rects = []; const place = (x, y, tw) => { for (let k = 0; k < 8; k++) { if (!rects.some(r => Math.abs(r[0] - x) < (r[2] + tw) / 2 && Math.abs(r[1] - y) < 11)) break; y -= 11; } rects.push([x, y, tw]); return y; }; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    // bars
    const bar = (id, val, max) => { $(id + ' i').style.width = clamp(val / max * 100, 0, 100) + '%'; $(id + ' span').textContent = fmt(val); };
    bar('#mdc', P.mdc, P.mdcMax); bar('#ppe', P.ppe, P.ppeMax); bar('#isp', P.isp, P.ispMax);
    const form = P.possess ? 'POSSESSING: ' + P.possess.D.name + ' ' + Math.ceil(P.possessT) + 's' : P.form === 'flood' ? 'SHAPE: THE FLOOD' : P.form === 'stillborn' ? 'SHAPE: THE STILLBORN GOD ' + Math.ceil(P.formT) + 's' : P.desecrateR > 0 ? 'DESECRATING ' + P.desecrateR.toFixed(0) + 'm' : P.still > 1.5 ? 'STILL… ' + Math.max(0, 5 - P.still).toFixed(1) : '';
    $('#form').textContent = form;
    // objective
    if (G.mission) { $('#obj').innerHTML = G.mission.objText(); }
    // messages
    const m = G.msg.filter(q => (q.t -= dt) > 0); G.msg = m; $('#msgs').innerHTML = m.map(q => `<div style="color:${q.color};opacity:${Math.min(1, q.t * 2)}">${q.text}</div>`).join('');
    // enemy bars + aim target
    const tgt = Powers.assist(90, Powers.assistDeg);
    for (const e of G.enemies) {
      if (e === P.possess) continue; const show = e.hitT > 0 || e === tgt || e.held || e.panic; if (!show) continue;
      const p = this.proj(e.pos.x, e.pos.y + e.D.h + 0.25, e.pos.z); if (!p) continue; const bw = clamp(900 / Math.max(5, e.pos.distanceTo(P.pos)), 18, 60);
      cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(p[0] - bw / 2 - 1, p[1] - 4, bw + 2, 5); cx.fillStyle = e.D.boss ? '#ff6030' : '#d23a4a'; cx.fillRect(p[0] - bw / 2, p[1] - 3, bw * clamp(e.mdc / e.mdcMax, 0, 1), 3);
      if (e === tgt || e.D.boss) { cx.font = '600 10px ui-monospace,monospace'; cx.textAlign = 'center'; cx.fillStyle = '#f2e6ff'; const tx = e.D.name + (e.panic ? ' — ' + e.panic.k : ''); cx.fillText(tx, p[0], place(p[0], p[1] - 7, tx.length * 6)); }
      if (e === tgt) { const q = this.proj(e.pos.x, e.pos.y + e.D.h * 0.5, e.pos.z); if (q) { const s = clamp(240 / e.pos.distanceTo(P.pos) * e.D.h * 0.3, 10, 60); cx.strokeStyle = 'rgba(255,120,200,.85)'; cx.lineWidth = 1.5; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { cx.beginPath(); cx.moveTo(q[0] + a * s, q[1] + b * s * 0.6); cx.lineTo(q[0] + a * s, q[1] + b * s); cx.lineTo(q[0] + a * s * 0.6, q[1] + b * s); cx.stroke(); } } }
    }
    // floaters
    cx.textAlign = 'center';
    G.floaters = G.floaters.filter(f => (f.t -= dt) > 0); for (const f of G.floaters) { f.y += f.vy * dt; const p = this.proj(f.x, f.y, f.z); if (!p) continue; cx.font = '700 ' + (f.text.length > 8 ? 10 : 12) + 'px ui-monospace,monospace'; cx.globalAlpha = Math.min(1, f.t * 2); const fy = place(p[0], p[1], f.text.length * 6.5); cx.fillStyle = '#000'; cx.fillText(f.text, p[0] + 1, fy + 1); cx.fillStyle = f.color; cx.fillText(f.text, p[0], fy); } cx.globalAlpha = 1;
    // objective markers
    if (G.mission) { const mk = G.mission.markers().map(o => ({ ...o, d: Math.hypot(o.x - P.pos.x, o.z - P.pos.z) })).sort((a, b) => a.d - b.d);
      mk.forEach((o, i) => { const p = this.proj(o.x, o.y, o.z); if (!p) return; cx.globalAlpha = i ? 0.55 : 0.9; const s = i ? 12 : 16; cx.drawImage(sigilImg, p[0] - s / 2, p[1] - s / 2, s, s); if (!i) { cx.font = '600 9px ui-monospace,monospace'; cx.fillStyle = '#e8c8ff'; cx.fillText(o.label + ' ' + Math.round(o.d) + 'm', p[0], p[1] + 16); } cx.globalAlpha = 1; }); }
    // crosshair: her sigil
    const pulse = 1 + (G.heartPulse || 0) * 0.12, cs = 22 * pulse; cx.globalAlpha = tgt ? 1 : 0.7; cx.drawImage(sigilImg, w / 2 - cs / 2, h / 2 - cs / 2, cs, cs); cx.globalAlpha = 1;
    const ch = Powers.isChanneling() || Powers.isAiming(); if (ch) { cx.font = '700 11px ui-monospace,monospace'; cx.fillStyle = ch.col; cx.fillText(ch.name.toUpperCase() + (Powers.isAiming() ? ' — release to cast' : ''), w / 2, h / 2 + 30); }
    if (P.crownHeld) { cx.font = '700 11px ui-monospace,monospace'; cx.fillStyle = '#ff9ab0'; cx.fillText('INTESTINAL CROWN — release to hurl', w / 2, h / 2 + 30); }
    if (P.tkHeld) { cx.font = '700 11px ui-monospace,monospace'; cx.fillStyle = '#c79bff'; cx.fillText('TELEKINESIS — crushing · release to hurl', w / 2, h / 2 + 30); }
    // stick
    if (I.stick) { const s = I.stick; cx.strokeStyle = 'rgba(220,180,255,.35)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(s.x0, s.y0, 55, 0, 7); cx.stroke(); cx.fillStyle = 'rgba(200,120,220,.45)'; cx.beginPath(); const dx = s.x - s.x0, dy = s.y - s.y0, d = Math.hypot(dx, dy), k = d > 55 ? 55 / d : 1; cx.arc(s.x0 + dx * k, s.y0 + dy * k, 22, 0, 7); cx.fill(); }
    else if (G.state === 'play' && !I.mouseLocked && G.time < 25) { cx.fillStyle = 'rgba(220,180,255,.35)'; cx.font = '600 11px ui-monospace,monospace'; cx.fillText('drag here to move', w * 0.18, h - 40); cx.fillText('drag right side to look', w * 0.6, h - 24); }
    // vignettes
    const hurt = P.hurt; if (hurt > 0.02 || P.mdc < P.mdcMax * 0.35) { const a = Math.max(hurt * 0.6, P.mdc < P.mdcMax * 0.35 ? 0.25 + (G.heartPulse || 0) * 0.2 : 0); const g = cx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.65); g.addColorStop(0, 'rgba(120,0,30,0)'); g.addColorStop(1, `rgba(140,0,40,${a})`); cx.fillStyle = g; cx.fillRect(0, 0, w, h); }
    if (P.possess) { const g = cx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.6); g.addColorStop(0, 'rgba(255,100,200,0)'); g.addColorStop(1, 'rgba(255,100,200,.28)'); cx.fillStyle = g; cx.fillRect(0, 0, w, h); }
    if (P.form === 'flood') { const g = cx.createLinearGradient(0, h * 0.6, 0, h); g.addColorStop(0, 'rgba(60,70,10,0)'); g.addColorStop(1, 'rgba(60,70,10,.55)'); cx.fillStyle = g; cx.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { const x = (i * 97 + G.time * 40) % w; cx.fillStyle = 'rgba(150,170,40,.35)'; cx.fillRect(x, h - 18 - Math.sin(G.time * 3 + i) * 8, 6, 4); } }
    document.body.classList.toggle('tstop', G.timeStop > 0);
    // minimap
    this.minimap();
    // cooldowns on buttons
    for (const b of BTN) { let id = b.id, cd = 0, max = 1, dis = false;
      if (id[0] === 's') { const pw = PW[P.slots[+id[1]]]; cd = P.cds[pw.id] || 0; max = pw.cd; dis = P[pw.pool] < (pw.mode === 'channel' ? pw.cost * 0.1 : pw.cost) || (pw.id === 'opening' && P.opening <= 0) || (pw.id === 'stillborn' && P.stillborn <= 0 && P.form !== 'stillborn'); b.el.classList.toggle('act', (pw.id === 'flood' && P.form === 'flood') || (pw.id === 'mindswitch' && !!P.possess)); }
      if (id === 'dagger') { b.el.querySelector('b').textContent = P.possess ? '✦' : P.form === 'stillborn' ? '✋' : '🗡'; b.el.querySelector('s').textContent = P.possess ? 'Fire' : P.form === 'stillborn' ? 'Swipe' : 'Ren-Kezheth'; }
      b.el.querySelector('.cd').style.height = clamp(cd / max, 0, 1) * 100 + '%'; b.el.classList.toggle('dis', dis); }
  },
  minimap() {
    const s = 84, x0 = innerWidth - s - Math.max(8, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sar')) || 0) - 44, y0 = 6, k = s / WX;
    cx.fillStyle = 'rgba(20,6,18,.55)'; cx.fillRect(x0, y0, s, s); cx.strokeStyle = 'rgba(200,140,220,.4)'; cx.strokeRect(x0 + 0.5, y0 + 0.5, s - 1, s - 1);
    cx.fillStyle = 'rgba(160,140,130,.45)'; for (const B of W.buildings) if (B.id && B.kind !== 'rubble' && !B.destroyed) cx.fillRect(x0 + B.x0 * k, y0 + B.z0 * k, Math.max(1, (B.x1 - B.x0) * k), Math.max(1, (B.z1 - B.z0) * k));
    if (G.mission) { cx.fillStyle = '#d58cff'; for (const o of G.mission.markers()) cx.fillRect(x0 + o.x * k - 2, y0 + o.z * k - 2, 4, 4); }
    for (const e of G.enemies) { cx.fillStyle = e.D.boss ? '#ff8030' : e.panic ? '#ffd36b' : '#ff3a4a'; cx.fillRect(x0 + e.pos.x * k - 1, y0 + e.pos.z * k - 1, e.D.boss ? 4 : 2, e.D.boss ? 4 : 2); }
    for (const a of G.allies) { cx.fillStyle = '#c8ff40'; cx.fillRect(x0 + a.pos.x * k - 1, y0 + a.pos.z * k - 1, 2, 2); }
    const px = x0 + P.pos.x * k, py = y0 + P.pos.z * k; cx.fillStyle = '#fff'; cx.save(); cx.translate(px, py); cx.rotate(-P.yaw); cx.beginPath(); cx.moveTo(0, -4); cx.lineTo(3, 3); cx.lineTo(-3, 3); cx.fill(); cx.restore();
  },
  // power wheel (radial)
  openWheel() {
    if (G.state !== 'play') return; G.state = 'wheel'; releaseAll(); Audio.play('ui');
    const el = $('#wheel'); el.hidden = false; const W = innerWidth, H = innerHeight, cxp = W / 2, cyp = H / 2 + 6, R1 = Math.min(H * 0.36, 150), R2 = R1 * 0.52;
    el.innerHTML = `<div class="wtitle">Grimoire of the Womb — tap a power to put it in your first slot</div><div class="wdesc" id="wdesc">Slots: ${P.slots.map(s => PW[s].name).join(' · ')}</div><button class="wx">✕</button>`;
    const outer = POWERS.slice(0, 11), inner = POWERS.slice(11);
    const place = (list, R, off) => list.forEach((pw, i) => { const a = -Math.PI / 2 + (i / list.length) * Math.PI * 2 + off; const b = document.createElement('button'); b.className = 'wp' + (P.slots.includes(pw.id) ? ' sel' : ''); b.style.left = (cxp + Math.cos(a) * R * 1.55 - 30) + 'px'; b.style.top = (cyp + Math.sin(a) * R - 24) + 'px'; b.style.setProperty('--c', pw.col);
      const cost = pw.cost ? fmt(pw.cost) + (pw.per ? '/s' : '') + ' ' + (pw.pool === 'ppe' ? 'P.P.E.' : 'I.S.P.') : pw.id === 'opening' ? P.opening + ' left' : pw.id === 'stillborn' ? P.stillborn + ' left' : '';
      b.innerHTML = `<b>${pw.ic}</b><span>${pw.name.replace(/\s*\(.*\)/, '').replace('Shape: ', '')}</span><em>${cost}</em>`;
      b.onpointerdown = ev => { ev.stopPropagation(); const s = P.slots.filter(x => x !== pw.id); P.slots = [pw.id, ...s].slice(0, 3); refreshSlots(); Audio.play('ui'); this.closeWheel(); say2(pw); };
      b.onpointerenter = () => { $('#wdesc').textContent = pw.name + ' — ' + pw.desc; }; el.appendChild(b); });
    place(outer, R1, 0); place(inner, R2, 0.3);
    const c = document.createElement('div'); c.className = 'wcenter'; const cc = document.createElement('canvas'); cc.width = cc.height = 120; drawSigil(cc.getContext('2d'), 60, 60, 46, '#c89aff'); c.appendChild(cc); el.appendChild(c); c.style.left = (cxp - 40) + 'px'; c.style.top = (cyp - 40) + 'px';
    el.querySelector('.wx').onpointerdown = ev => { ev.stopPropagation(); this.closeWheel(); };
  },
  closeWheel() { $('#wheel').hidden = true; if (G.state === 'wheel') G.state = 'play'; },
  screen(html) { const s = $('#screen'); s.innerHTML = html; s.hidden = !html; },
};
function say2(pw) { G.msg.push({ text: pw.name + ' → slot 1', color: pw.col, t: 1.5 }); }

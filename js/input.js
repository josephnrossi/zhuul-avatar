// input: floating left stick, right-side drag-to-look, multi-touch buttons; keyboard + mouse backup
import { G, P, clamp } from './core.js';
import { Powers, PW } from './powers.js';
import { Audio } from './audio.js';

export const I = { moveX: 0, moveY: 0, lookDX: 0, lookDY: 0, jump: false, sens: 1, keys: {}, stick: null, mouseLocked: false };
export const BTN = []; // {id, x, y, r, el, kind}
const ptrs = new Map();
let root, onWheel, onPause;
function safe() { const s = getComputedStyle(document.documentElement); return { l: parseFloat(s.getPropertyValue('--sal')) || 0, r: parseFloat(s.getPropertyValue('--sar')) || 0, b: parseFloat(s.getPropertyValue('--sab')) || 0 }; }
export function layout() {
  const W = innerWidth, H = innerHeight, sa = safe(), R = W - Math.max(sa.r, 8), B = H - Math.max(sa.b, 6);
  const sc = clamp(H / 390, 0.8, 1.6);
  const pos = {
    dagger: [R - 74 * sc, B - 70 * sc, 40 * sc], crown: [R - 168 * sc, B - 58 * sc, 31 * sc],
    s0: [R - 150 * sc, B - 136 * sc, 27 * sc], s1: [R - 88 * sc, B - 160 * sc, 27 * sc], s2: [R - 30 * sc, B - 146 * sc, 25 * sc],
    blink: [R - 238 * sc, B - 34 * sc, 23 * sc], wheel: [R - 28 * sc, B - 218 * sc, 22 * sc],
  };
  for (const b of BTN) { const p = pos[b.id]; b.x = p[0]; b.y = p[1]; b.r = p[2]; Object.assign(b.el.style, { left: (b.x - b.r) + 'px', top: (b.y - b.r) + 'px', width: b.r * 2 + 'px', height: b.r * 2 + 'px' }); }
}
function mk(id, label, cls) { const el = document.createElement('div'); el.className = 'btn ' + (cls || ''); el.innerHTML = `<i class="cd"></i><b>${label}</b><s></s>`; document.getElementById('btns').appendChild(el); const b = { id, el, x: 0, y: 0, r: 30 }; BTN.push(b); return b; }
export function slotPower(i) { return P.slots[i]; }
export function refreshSlots() {
  for (let i = 0; i < 3; i++) { const b = BTN.find(b => b.id === 's' + i), pw = PW[P.slots[i]]; b.el.querySelector('b').textContent = pw.ic; b.el.style.setProperty('--c', pw.col); b.el.querySelector('s').textContent = pw.name.replace(/\s*\(.*\)/, '').split(' ').slice(-1)[0]; }
}
function btnDown(b) {
  b.el.classList.add('on');
  if (b.id === 'dagger') { Powers.dagger(); b.auto = true; }
  else if (b.id === 'crown') Powers.crownPress();
  else if (b.id === 'blink') Powers.blink();
  else if (b.id === 'wheel') onWheel();
  else Powers.press(slotPower(+b.id[1]));
}
function btnUp(b) {
  b.el.classList.remove('on'); b.auto = false;
  if (b.id === 'crown') Powers.crownRelease();
  else if (b.id[0] === 's') Powers.release(slotPower(+b.id[1]));
}
export function initInput(opts) {
  onWheel = opts.onWheel; onPause = opts.onPause; root = document.getElementById('touch');
  mk('dagger', '🗡', 'big').el.querySelector('s').textContent = 'Ren-Kezheth'; mk('crown', 'CRN').el.querySelector('s').textContent = 'Crown';
  mk('s0', ''); mk('s1', ''); mk('s2', ''); mk('blink', '⤳').el.querySelector('s').textContent = 'Reposition'; mk('wheel', '◎').el.querySelector('s').textContent = 'Powers';
  refreshSlots(); layout(); addEventListener('resize', () => setTimeout(layout, 60));
  root.addEventListener('pointerdown', e => {
    Audio.unlock(); if (G.state !== 'play') return;
    if (e.pointerType === 'mouse') return mouseDown(e);
    e.preventDefault(); root.setPointerCapture?.(e.pointerId);
    const x = e.clientX, y = e.clientY; const b = BTN.find(b => Math.hypot(b.x - x, b.y - y) < b.r + 10);
    const p = { id: e.pointerId, x0: x, y0: y, lx: x, ly: y, kind: b ? 'btn' : x < innerWidth * 0.42 ? 'stick' : 'look', b };
    if (p.kind === 'stick') { if ([...ptrs.values()].some(q => q.kind === 'stick')) p.kind = 'look'; else I.stick = { x0: x, y0: y, x, y }; }
    ptrs.set(e.pointerId, p); if (b) btnDown(b);
  }, { passive: false });
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') return mouseMove(e);
    const p = ptrs.get(e.pointerId); if (!p) return; e.preventDefault(); const x = e.clientX, y = e.clientY;
    if (p.kind === 'stick') { const dx = x - p.x0, dy = y - p.y0, d = Math.hypot(dx, dy), R = 55; if (d > R * 1.6) { p.x0 = x - dx / d * R * 1.6; p.y0 = y - dy / d * R * 1.6; I.stick.x0 = p.x0; I.stick.y0 = p.y0; }
      const m = Math.min(1, d / R), a = Math.atan2(dy, dx); const dz = Math.max(0, (m - 0.12) / 0.88); I.moveX = Math.cos(a) * dz; I.moveY = Math.sin(a) * dz; I.stick.x = x; I.stick.y = y; }
    else { const k = 0.0058 * I.sens * (p.kind === 'btn' ? 0.9 : 1); I.lookDX += (x - p.lx) * k; I.lookDY += (y - p.ly) * k * 0.85; }
    p.lx = x; p.ly = y;
  }, { passive: false });
  const end = e => { if (e.pointerType === 'mouse') return mouseUp(e); const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId);
    if (p.kind === 'stick') { I.moveX = I.moveY = 0; I.stick = null; } if (p.b) btnUp(p.b); };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end); root.addEventListener('lostpointercapture', end);
  root.addEventListener('contextmenu', e => e.preventDefault());
  // keyboard
  addEventListener('keydown', e => { Audio.unlock(); if (e.repeat) return; I.keys[e.code] = true; const k = e.code;
    if (G.state !== 'play') { if (k === 'Escape' && G.state === 'pause') onPause(false); return; }
    if (k === 'Space') I.jump = true; if (k === 'KeyQ' || k === 'ShiftLeft') Powers.blink(); if (k === 'KeyR' || k === 'Tab') { e.preventDefault(); onWheel(); } if (k === 'Escape') onPause(true);
    if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') Powers.press(slotPower(+k.slice(-1) - 1)); if (k === 'KeyE') Powers.crownPress(); if (k === 'KeyF') Powers.dagger(); });
  addEventListener('keyup', e => { I.keys[e.code] = false; const k = e.code; if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') Powers.release(slotPower(+k.slice(-1) - 1)); if (k === 'KeyE') Powers.crownRelease(); });
  document.addEventListener('pointerlockchange', () => { I.mouseLocked = document.pointerLockElement === root; });
}
let mouseHeld = {};
function mouseDown(e) { if (!I.mouseLocked) { root.requestPointerLock?.(); return; } if (e.button === 0) { Powers.dagger(); mouseHeld.l = true; } if (e.button === 2) Powers.crownPress(); }
function mouseUp(e) { if (e.button === 0) mouseHeld.l = false; if (e.button === 2) Powers.crownRelease(); }
function mouseMove(e) { if (!I.mouseLocked) return; I.lookDX += e.movementX * 0.0025 * I.sens; I.lookDY += e.movementY * 0.0025 * I.sens; }
export function pollInput() {
  if (!I.stick) { const k = I.keys; let x = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), y = (k.KeyS ? 1 : 0) - (k.KeyW ? 1 : 0); const l = Math.hypot(x, y) || 1; I.moveX = x / l; I.moveY = y / l; }
  if (I.keys.ArrowLeft) I.lookDX -= 0.035; if (I.keys.ArrowRight) I.lookDX += 0.035; if (I.keys.ArrowUp) I.lookDY -= 0.03; if (I.keys.ArrowDown) I.lookDY += 0.03;
  const d = BTN.find(b => b.id === 'dagger'); if ((d && d.auto) || mouseHeld.l) Powers.dagger();
}
export function releaseAll() { for (const p of ptrs.values()) if (p.b) btnUp(p.b); ptrs.clear(); I.stick = null; I.moveX = I.moveY = 0; }

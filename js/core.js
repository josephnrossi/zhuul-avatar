// core: shared state, constants, helpers
import * as THREE from '../lib/three.module.js';
export { THREE };
export const VERSION = 'v0.1';
export const TITLE = "Zhu'ul-Kesh: Limb of the Womb";
// world dims (metres). voxel = 1 m
export const WX = 240, WZ = 240, WY = 48;
export const TCELL = 2, TN = WX / TCELL; // terrain cells
export const GRAV = 24;
export const ROUND = 3; // one Rifts melee round, scaled to 3 s of play

export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const d6 = n => { let s = 0; for (let i = 0; i < n; i++) s += randi(1, 6); return s; };
export const d4 = n => { let s = 0; for (let i = 0; i < n; i++) s += randi(1, 4); return s; };
export const fmt = n => Math.max(0, Math.round(n)).toLocaleString('en-US');
export const dist2 = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; };

// global game state
export const G = {
  t: 0, dt: 0, time: 0, state: 'title', mission: null, paused: false,
  timeStop: 0, slowmo: 1, shake: 0, stats: { kills: 0, panics: 0, voxels: 0, casts: 0, damage: 0 },
  perf: { fps: 60, frameMs: 16, updMs: 0, frames: 0 },
  enemies: [], allies: [], shots: [], props: [], pickups: [], zones: [],
  msg: [], floaters: [],
};
// the avatar
export const P = {
  pos: null, vel: null, yaw: 0, pitch: 0, onGround: true, eye: 1.75,
  mdc: 900000, mdcMax: 900000, ppe: 880000, ppeMax: 880000, isp: 100000, ispMax: 100000,
  form: 'avatar', formT: 0, still: 0, desecrateR: 0, possess: null, possessT: 0,
  cds: {}, opening: 1, stillborn: 1, hurt: 0, blink: 0, buffs: {}, lastHit: 0, slots: ['disintegrate', 'fireball', 'tkforce'],
  attrs: { 'I.Q.': 70, 'M.E.': 70, 'M.A.': 60, 'P.S.': '160 Supernatural', 'P.P.': 40, 'P.E.': 55, 'P.B.': 45, 'Spd': 'repositions', 'H.F.': 26, 'Casting lvl': 16 },
};
export function say(text, color = '#e7d6ff', time = 3) { G.msg.push({ text, color, t: time }); if (G.msg.length > 4) G.msg.shift(); }

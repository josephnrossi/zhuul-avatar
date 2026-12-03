// procedural Web Audio SFX + heartbeat. iOS unlock on first touch.
let ac = null, master = null, noiseBuf = null, muted = false;
const last = {};
export const Audio = {
  vol: 0.8,
  unlock() {
    if (!ac) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      ac = new C(); master = ac.createGain(); master.gain.value = this.vol; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 1.5, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0);
    }
    if (ac.state !== 'running') ac.resume();
  },
  get ready() { return !!ac && ac.state === 'running' && !muted; },
  mute(m) { muted = m; if (master) master.gain.value = m ? 0 : this.vol; },
  get muted() { return muted; },
  play(name, opt = {}) {
    if (!ac || muted) return; const now = ac.currentTime;
    const lim = opt.limit ?? 0.04; if (last[name] && now - last[name] < lim) return; last[name] = now;
    const f = SFX[name]; if (f) try { f(now, opt.vol ?? 1, opt); } catch (e) { }
  },
};
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function osc(type, f0, f1, t, dur, peak, dest = master) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  env(g, t, 0.005, peak, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o;
}
function noise(t, dur, peak, ftype = 'lowpass', f0 = 1000, f1 = f0, q = 1, dest = master) {
  const s = ac.createBufferSource(); s.buffer = noiseBuf; const fl = ac.createBiquadFilter(); fl.type = ftype; fl.Q.value = q;
  fl.frequency.setValueAtTime(f0, t); if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ac.createGain(); env(g, t, 0.004, peak, dur); s.connect(fl); fl.connect(g); g.connect(dest);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
const SFX = {
  heart(t, v) { osc('sine', 62, 38, t, 0.16, 0.7 * v); osc('sine', 58, 34, t + 0.22, 0.2, 0.5 * v); noise(t, 0.08, 0.08 * v, 'lowpass', 180); },
  slash(t, v) { noise(t, 0.16, 0.5 * v, 'bandpass', 3200, 700, 2); osc('triangle', 1400, 2600, t, 0.05, 0.05 * v); /* click of her name */ osc('square', 2200, 2200, t + 0.09, 0.015, 0.06 * v); },
  squelch(t, v) { noise(t, 0.25, 0.45 * v, 'lowpass', 900, 160, 4); osc('sine', 120, 50, t, 0.2, 0.25 * v); },
  wet(t, v) { noise(t, 0.35, 0.3 * v, 'bandpass', 500, 220, 6); osc('sawtooth', 90, 60, t, 0.3, 0.06 * v); },
  boom(t, v) { noise(t, 1.1, 0.9 * v, 'lowpass', 1800, 60, 0.7); osc('sine', 80, 28, t, 0.8, 0.8 * v); },
  smallboom(t, v) { noise(t, 0.45, 0.5 * v, 'lowpass', 2400, 120, 0.7); osc('sine', 110, 40, t, 0.35, 0.4 * v); },
  laser(t, v) { osc('square', 1800, 300, t, 0.12, 0.08 * v); },
  rail(t, v) { for (let i = 0; i < 3; i++) { noise(t + i * 0.05, 0.05, 0.25 * v, 'highpass', 2500); osc('sawtooth', 600, 200, t + i * 0.05, 0.05, 0.05 * v); } },
  boomgun(t, v) { noise(t, 0.9, 1 * v, 'lowpass', 5000, 80, 0.5); osc('square', 60, 25, t, 0.5, 0.4 * v); },
  zap(t, v) { osc('sawtooth', 300, 1600, t, 0.18, 0.12 * v); noise(t, 0.15, 0.15 * v, 'bandpass', 2600, 4000, 3); },
  disint(t, v) { osc('sawtooth', 70, 72, t, 0.14, 0.12 * v); osc('square', 1100, 900, t, 0.14, 0.03 * v); noise(t, 0.14, 0.12 * v, 'highpass', 3000); },
  fireball(t, v) { noise(t, 0.5, 0.35 * v, 'bandpass', 400, 1600, 1.5); },
  crumble(t, v) { for (let i = 0; i < 5; i++) noise(t + i * 0.06 + Math.random() * 0.04, 0.2, 0.25 * v, 'lowpass', 700 + Math.random() * 600, 120); },
  collapse(t, v) { noise(t, 2.2, 0.8 * v, 'lowpass', 900, 50, 0.6); for (let i = 0; i < 10; i++) noise(t + i * 0.15, 0.25, 0.3 * v, 'lowpass', 500, 100); },
  scream(t, v, o) { const f = (o.pitch || 1) * (300 + Math.random() * 200); osc('sawtooth', f, f * 0.55, t, 0.6, 0.06 * v); osc('sawtooth', f * 1.5, f * 0.8, t, 0.6, 0.03 * v); },
  tentacle(t, v) { noise(t, 0.3, 0.35 * v, 'bandpass', 300, 900, 5); osc('sine', 200, 90, t, 0.25, 0.15 * v); },
  throw(t, v) { noise(t, 0.35, 0.4 * v, 'bandpass', 600, 2000, 1); },
  tk(t, v) { osc('sine', 50, 140, t, 0.6, 0.35 * v); osc('sine', 75, 210, t, 0.6, 0.15 * v); },
  punch(t, v) { osc('sine', 140, 30, t, 0.35, 0.8 * v); noise(t, 0.3, 0.4 * v, 'lowpass', 1200, 100); },
  blight(t, v) { noise(t, 1.2, 0.3 * v, 'bandpass', 200, 600, 3); osc('sawtooth', 55, 50, t, 1.2, 0.08 * v); },
  rumble(t, v) { noise(t, 1.5, 0.5 * v, 'lowpass', 150, 60, 1); },
  swarm(t, v) { for (let i = 0; i < 6; i++) noise(t + i * 0.1, 0.12, 0.12 * v, 'bandpass', 3000 + Math.random() * 3000, 4000, 8); },
  timestop(t, v) { osc('sine', 1200, 40, t, 1.2, 0.3 * v); noise(t, 1, 0.2 * v, 'highpass', 6000, 200); },
  meteor(t, v) { osc('sine', 1800, 200, t, 1.4, 0.12 * v); },
  ui(t, v) { osc('triangle', 660, 880, t, 0.06, 0.08 * v); },
  pickup(t, v) { [523, 659, 784, 1046].forEach((f, i) => osc('triangle', f, f, t + i * 0.07, 0.25, 0.1 * v)); },
  hurt(t, v) { osc('square', 160, 70, t, 0.15, 0.1 * v); },
  whisper(t, v) { noise(t, 1.4, 0.18 * v, 'bandpass', 1800, 900, 8); noise(t + 0.3, 1.2, 0.12 * v, 'bandpass', 2400, 1300, 8); },
  blink(t, v) { osc('sine', 900, 120, t, 0.25, 0.15 * v); noise(t, 0.2, 0.2 * v, 'bandpass', 500, 200, 3); },
  giant(t, v) { osc('sine', 40, 22, t, 1.2, 0.9 * v); noise(t, 0.8, 0.6 * v, 'lowpass', 300, 40); },
};

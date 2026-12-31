// 음원 파일 없이 WebAudio로 효과음을 만든다.
let ctx;

export function unlockAudio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume();
}

function noise(duration, volume, cutoff, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  src.buffer = buf;
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  gain.gain.value = volume;
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

function beep(freq, duration, volume = 0.2, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + duration);
}

export const sfx = {
  shot: () => { noise(0.25, 0.9, 3500); beep(90, 0.12, 0.4); },
  empty: () => beep(1400, 0.03, 0.15),
  reload: () => { noise(0.06, 0.5, 6000); noise(0.06, 0.5, 5000, 0.7); noise(0.09, 0.7, 7000, 1.3); },
  hit: () => beep(880, 0.09, 0.2),
  hurt: () => { noise(0.2, 0.7, 700); beep(70, 0.25, 0.4); },
  win: () => [523, 659, 784].forEach((f, i) => beep(f, 0.18, 0.2, i * 0.16)),
  lose: () => [392, 311, 233].forEach((f, i) => beep(f, 0.25, 0.2, i * 0.22)),
};

// 음원 파일 없이 WebAudio로 효과음을 만든다.
let ctx;

let output;

export function unlockAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    output = master(ctx);
  }
  // 아이폰 무음 스위치가 켜져 있어도 소리가 나게 (지원하는 기기만)
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  ctx.resume();
}

// 큰 소리가 겹쳐도 찢어지지 않게 눌러준다
export function master(ac) {
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.attack.value = 0.002;
  comp.release.value = 0.2;
  const level = ac.createGain();
  level.gain.value = 1.6;
  comp.connect(level).connect(ac.destination);
  return comp;
}

// 걸러낸 잡음 한 덩어리. decay가 작을수록 짧고 날카롭다.
function noise(duration, volume, cutoff, delay = 0, type = 'lowpass', decay = duration / 5, ac = ctx, out = output) {
  if (!ac) return;
  const t = ac.currentTime + delay;
  const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * duration), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  const filter = ac.createBiquadFilter();
  const gain = ac.createGain();
  src.buffer = buf;
  filter.type = type;
  filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.setTargetAtTime(0, t + 0.002, decay);
  src.connect(filter).connect(gain).connect(out);
  src.start(t);
}

// 총성 = 날카로운 파열음 + 묵직한 폭발음 + 낮은 충격 + 메아리
export function gunshot(ac = ctx, out = output) {
  if (!ac) return;
  noise(0.05, 1.6, 2500, 0, 'highpass', 0.006, ac, out);
  noise(0.4, 1.5, 1800, 0, 'lowpass', 0.05, ac, out);
  noise(0.6, 0.6, 500, 0.01, 'lowpass', 0.14, ac, out);
  noise(0.35, 0.3, 1200, 0.11, 'lowpass', 0.07, ac, out); // 가까운 벽 메아리
  noise(0.5, 0.15, 800, 0.24, 'lowpass', 0.12, ac, out);  // 먼 메아리

  const t = ac.currentTime;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.frequency.setValueAtTime(160, t);
  osc.frequency.exponentialRampToValueAtTime(40, t + 0.14);
  gain.gain.setValueAtTime(1.2, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + 0.2);
}

// 금속이 부딪히는 짧은 소리
function clack(delay, volume = 1) {
  noise(0.05, volume, 3500, delay, 'bandpass', 0.008);
  noise(0.08, volume * 0.6, 1200, delay + 0.012, 'bandpass', 0.015);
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
  osc.connect(gain).connect(output);
  osc.start(t);
  osc.stop(t + duration);
}

export const sfx = {
  shot: () => gunshot(),
  empty: () => clack(0, 0.6),
  reload: () => { clack(0); clack(0.25, 0.6); clack(0.8); clack(1.25, 1.2); clack(1.38, 1.4); }, // 탄창 빼고, 끼우고, 슬라이드
  hit: () => beep(880, 0.09, 0.2),
  hurt: () => { noise(0.2, 0.9, 700); beep(70, 0.25, 0.4); },
  win: () => [523, 659, 784].forEach((f, i) => beep(f, 0.18, 0.2, i * 0.16)),
  lose: () => [392, 311, 233].forEach((f, i) => beep(f, 0.25, 0.2, i * 0.22)),
};

// 조준점이 사람의 어느 부위에 있는지 판정한다.
// landmarks: MediaPipe Pose 33개 점 (0~1 좌표), aim/width/height: 영상 픽셀 기준
const L = {
  nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lElbow: 13, rElbow: 14,
  lWrist: 15, rWrist: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28,
};
const LIMBS = [
  ['lSh', 'lElbow'], ['lElbow', 'lWrist'], ['rSh', 'rElbow'], ['rElbow', 'rWrist'],
  ['lHip', 'lKnee'], ['lKnee', 'lAnkle'], ['rHip', 'rKnee'], ['rKnee', 'rAnkle'],
];
const MIN_VISIBILITY = 0.5;

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function insidePolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

// 'head' | 'body' | 'limb' | null
export function hitPart(landmarks, aim, width, height) {
  const pt = {};
  for (const [name, i] of Object.entries(L)) {
    const m = landmarks[i];
    pt[name] = { x: m.x * width, y: m.y * height, v: m.visibility ?? 1 };
  }
  const seen = (...names) => names.every((n) => pt[n].v >= MIN_VISIBILITY);

  // 몸통 크기 기준값: 어깨 너비와 몸통 길이 중 큰 쪽 (옆으로 선 경우 대비)
  const shoulders = dist(pt.lSh, pt.rSh);
  const torso = dist(mid(pt.lSh, pt.rSh), mid(pt.lHip, pt.rHip));
  const scale = Math.max(shoulders, torso * 0.6);

  if (seen('nose')) {
    const center = seen('lEar', 'rEar') ? mid(pt.lEar, pt.rEar) : pt.nose;
    const radius = Math.max(dist(pt.lEar, pt.rEar) * 0.7, scale * 0.3);
    if (dist(aim, center) <= radius) return 'head';
  }

  if (seen('lSh', 'rSh')) {
    const quad = [pt.lSh, pt.rSh, pt.rHip, pt.lHip];
    const pad = scale * 0.12;
    if (insidePolygon(aim, quad) ||
        quad.some((a, i) => segmentDistance(aim, a, quad[(i + 1) % 4]) <= pad)) return 'body';
  }

  for (const [a, b] of LIMBS) {
    if (seen(a, b) && segmentDistance(aim, pt[a], pt[b]) <= scale * 0.18) return 'limb';
  }
  return null;
}

const ORDER = { head: 3, body: 2, limb: 1 };
export function bestHit(poses, aim, width, height) {
  let best = null;
  for (const lm of poses) {
    const part = hitPart(lm, aim, width, height);
    if (part && (!best || ORDER[part] > ORDER[best])) best = part;
  }
  return best;
}

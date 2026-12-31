// 게임 규칙 (화면·카메라와 무관한 순수 로직)
export const RULES = {
  magazine: 6,        // 권총 장탄수
  reloadMs: 1500,     // 재장전 시간
  cooldownMs: 350,    // 연사 간격
  maxHp: 100,
  damage: { head: 50, body: 25, limb: 15 },
};

export class Pistol {
  constructor(rules = RULES) {
    this.rules = rules;
    this.reset();
  }
  reset() {
    this.ammo = this.rules.magazine;
    this.reloadUntil = 0;
    this.nextShotAt = 0;
  }
  isReloading(now) {
    return now < this.reloadUntil;
  }
  // 'fired' | 'empty' | 'busy'
  trigger(now) {
    if (this.isReloading(now) || now < this.nextShotAt) return 'busy';
    if (this.ammo === 0) return 'empty';
    this.ammo -= 1;
    this.nextShotAt = now + this.rules.cooldownMs;
    return 'fired';
  }
  // 재장전을 시작했으면 true. 탄창은 finishReload 때 채워진다.
  reload(now) {
    if (this.isReloading(now) || this.ammo === this.rules.magazine) return false;
    this.reloadUntil = now + this.rules.reloadMs;
    return true;
  }
  finishReload() {
    this.ammo = this.rules.magazine;
    this.reloadUntil = 0;
  }
}

export function applyHit(hp, part, rules = RULES) {
  return Math.max(0, hp - (rules.damage[part] ?? 0));
}

// 부위별 명중 수와 합산 점수 (점수 = 부위별 피해량)
export function newTally() {
  return { head: 0, body: 0, limb: 0 };
}

export function score(tally, rules = RULES) {
  return Object.entries(tally).reduce((sum, [part, n]) => sum + n * rules.damage[part], 0);
}

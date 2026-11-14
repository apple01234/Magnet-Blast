import {
  TRAUMA_DECAY, SHAKE_MAX_OFFSET, SHAKE_NOISE_FREQ, SHAKE_SEED_X, SHAKE_SEED_Y,
} from './config.js';

function hash(i, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(seed, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h & 0xffff) / 0x8000 - 1;
}

// 1D 값 노이즈 (-1..1), smoothstep 보간
function noise1(x, seed) {
  const i = Math.floor(x), f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u;
}

// 트라우마 카메라 셰이크 + 실시간 히트스톱.
// 시뮬레이션 중의 요청은 모아 두었다가 프레임 끝에 한 번만 시작한다(프레임당 최대 1회).
export class Feel {
  constructor() {
    this.trauma = 0;
    this.reqTrauma = 0;
    this.reqHitstop = 0;
    this.hitstopUntil = 0;
    this.offX = 0;
    this.offY = 0;
    this.camX = 0;
    this.camY = 0;
    this.t = 0;
    this.reduced = false;
  }

  addTrauma(amount) {
    if (amount > this.reqTrauma) this.reqTrauma = amount;
  }

  hitstop(ms) {
    if (ms > this.reqHitstop) this.reqHitstop = ms;
  }

  inHitstop(now) {
    return now < this.hitstopUntil;
  }

  endFrame(now, realDt) {
    if (!this.reduced) {
      if (this.reqTrauma > 0) this.trauma = Math.min(1, this.trauma + this.reqTrauma);
      if (this.reqHitstop > 0 && now >= this.hitstopUntil) this.hitstopUntil = now + this.reqHitstop;
    } else {
      this.trauma = 0;
    }
    this.reqTrauma = 0;
    this.reqHitstop = 0;
    this.trauma = Math.max(0, this.trauma - TRAUMA_DECAY * realDt);
    this.t += realDt;

    const shake = this.trauma * this.trauma;
    const nx = SHAKE_MAX_OFFSET * shake * noise1(this.t * SHAKE_NOISE_FREQ, SHAKE_SEED_X);
    const ny = SHAKE_MAX_OFFSET * shake * noise1(this.t * SHAKE_NOISE_FREQ, SHAKE_SEED_Y);
    // Apply the Difference: 이전 오프셋과의 차분만 카메라에 더한다
    this.camX += nx - this.offX;
    this.camY += ny - this.offY;
    this.offX = nx;
    this.offY = ny;
  }
}

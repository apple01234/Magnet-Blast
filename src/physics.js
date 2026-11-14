import { K_MAG, EPS, R_MAX } from './config.js';

const R2_MAX = R_MAX * R_MAX;
const EPS2 = EPS * EPS;

// 자기력 크기 (양수 = 인력, 음수 = 척력).
// F(r) = s * (p_i * p_j) * K / (r² + eps²) * (1 - (r/R_max)²)²   (r < R_max)
// 정통 물리 규칙은 s = -1 (반대 극성 인력), 직관형 컬러 매칭은 s = +1 (동색 인력).
export function magneticForce(r2, pi, pj, ruleSign) {
  if (r2 >= R2_MAX) return 0;
  const fall = 1 - r2 / R2_MAX;
  return ruleSign * pi * pj * K_MAG / (r2 + EPS2) * fall * fall;
}

// 원 b와 두께 있는 선분 s의 충돌. 위치를 밀어내고 법선 방향 속도를 반사한다.
export function collideSegment(b, s, e) {
  const abx = s.bx - s.ax, aby = s.by - s.ay;
  let t = ((b.x - s.ax) * abx + (b.y - s.ay) * aby) / (abx * abx + aby * aby);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const cx = s.ax + abx * t, cy = s.ay + aby * t;
  return pushOut(b, cx, cy, b.r + s.t / 2, e);
}

// 원 b와 고정 원 s의 충돌.
export function collideStaticCircle(b, s, e) {
  return pushOut(b, s.x, s.y, b.r + s.r, e);
}

function pushOut(b, cx, cy, R, e) {
  const dx = b.x - cx, dy = b.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= R * R) return false;
  const d = Math.sqrt(d2) || 1e-6;
  const nx = dx / d, ny = dy / d;
  b.x = cx + nx * R;
  b.y = cy + ny * R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx;
    b.vy -= (1 + e) * vn * ny;
  }
  return true;
}

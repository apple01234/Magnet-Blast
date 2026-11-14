import * as C from './config.js';
import { SpatialHash } from './spatialHash.js';
import { Pool } from './pool.js';
import { LEVELS, ARCADE, mulberry32 } from './levels.js';
import { magneticForce, collideSegment, collideStaticCircle } from './physics.js';

// 게임 상태 + 고정 스텝 시뮬레이션. 렌더링·입력·오디오 출력과 분리되어 있다.
export class Game {
  constructor(sound, feel) {
    this.sound = sound;
    this.feel = feel;
    this.mode = 'puzzle'; // 퍼즐이 기본, 아케이드는 보너스 모드
    this.rule = 'physical'; // 'color' = 동색 인력(직관형), 'physical' = 반대 극성 인력(정통)
    this.levelIndex = 0;
    this.screen = 'select'; // 퍼즐: 'select'(레벨 선택) | 'play'
    this.tool = 'fire';  // 'fire' | 'pulse'
    this.progress = { stars: [] }; // 레벨별 최고 별점. 저장은 main.js 가 onProgress 로 맡는다
    this.onProgress = null;

    this.grid = new SpatialHash(C.CELL_SIZE);
    this.near = [];
    this.contacts = [];
    this.uf = new Int32Array(64);
    this.ufSize = new Int32Array(64);
    this.ufFree = new Uint8Array(64);

    this.particles = new Pool(C.MAX_PARTICLES, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 3, color: '#fff' }));
    this.waves = new Pool(C.MAX_WAVES, () => ({ x: 0, y: 0, r: 0, maxR: 0, speed: 0, impulse: 0, color: '#fff', hit: new Set() }));
    this.popups = new Pool(C.MAX_POPUPS, () => ({ x: 0, y: 0, text: '', life: 0, max: 1, color: '#fff', size: 20 }));
    this.links = Array.from({ length: C.MAX_LINKS }, () => ({ a: null, b: null, att: true }));
    this.linkCount = 0;

    this.aim = { active: false, x: 0, y: 0 };
    this.dir = { x: 0, y: -1 };
    this.probe = { x: 0, y: 0, vx: 0, vy: 0, r: C.ORB_R };
    this.preview = Array.from({ length: 6 }, () => ({ x: 0, y: 0 }));
    this.previewCount = 0;
    this.previewHit = null;

    this.reset();
  }

  // ---------- 설정 ----------
  setMode(mode) {
    this.mode = mode;
    this.rule = mode === 'arcade' ? 'color' : 'physical';
    this.screen = mode === 'puzzle' ? 'select' : 'play';
    this.levelIndex = 0;
    this.reset();
  }

  setLevel(index) {
    this.levelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.screen = 'play';
    this.reset();
  }

  // 레벨 n 은 앞 레벨을 한 번이라도 깨면 열린다.
  unlocked(i) {
    return i === 0 || (this.progress.stars[i - 1] || 0) > 0;
  }

  openSelect() {
    if (this.mode !== 'puzzle') return;
    this.aim.active = false;
    this.screen = 'select';
  }

  // 별점: 기준 발수(par) 이하 ★★★, par+1 ★★, 그 외 클리어 ★
  starsFor(used, par) {
    return used <= par ? 3 : used <= par + 1 ? 2 : 1;
  }

  reset() {
    this.cores = [];
    this.steel = [];
    this.switches = [];
    this.orbs = [];
    this.particles.clear();
    this.waves.clear();
    this.popups.clear();
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.explosions = 0;
    this.chainIdle = 0;
    this.chainBusy = false;
    this.status = 'playing';
    this.lastStars = 0;
    this.time = 0;
    this.frame = 0;
    this.settle = 0;
    this.volleyActive = false;
    this.volleyFired = 0;
    this.volleyReturned = 0;
    this.fireQueue = 0;
    this.fireTimer = 0;
    this.volleyDmg = 1;
    this.fullVolley = false;
    this.pulse = { active: false, x: 0, y: 0, t: 0 };
    this.pulseTimer = 0;
    this.aim.active = false;
    this.nextId = 1;
    this.linkCount = 0;
    this.rng = mulberry32(C.ARCADE_SEED);

    if (this.mode === 'arcade') {
      this.level = null;
      this.lives = 3;
      this.pulses = 1;
      this.volleySize = ARCADE.volley;
      this.shotsLeft = Infinity;
      this.spawnAcc = 0;
      for (let k = ARCADE.startRows - 1; k >= 0; k--) this.spawnRow(ARCADE.topY + k * ARCADE.rowSpacing);
    } else {
      const L = LEVELS[this.levelIndex];
      this.level = L;
      this.lives = 0;
      this.pulses = L.pulses;
      this.volleySize = L.volley;
      this.shotsLeft = L.shots;
      for (const s of L.cores) this.addCore(s.t, s.x, s.y, s.p ?? 1, { linked: s.linked, anchored: !s.free });
      for (const s of L.steel || []) this.steel.push({ ax: s[0], ay: s[1], bx: s[2], by: s[3], t: C.STEEL_THICK });
      for (const s of L.switches || []) this.switches.push({ x: s[0], y: s[1], r: C.SWITCH_R, cd: 0, flash: 0 });
    }
  }

  addCore(type, x, y, pol, opts = {}) {
    const T = C.CORE_TYPES[type];
    const c = {
      id: this.nextId++, type, pol: type === 'gem' ? 0 : pol,
      x, y, px: x, py: y, vx: 0, vy: 0, mx: 0, my: 0,
      r: T.r, m: T.m, hp: T.hp, maxHp: T.hp, blastR: T.blastR, pts: T.pts,
      anchored: opts.anchored ?? true, hx: x, hy: y,
      state: 'alive', fuse: 0, flash: 0, contact: false, linked: !!opts.linked,
    };
    this.cores.push(c);
    return c;
  }

  spawnRow(y) {
    const slots = ARCADE.slots;
    const skip = Math.floor(this.rng() * slots.length);
    const skip2 = this.rng() < 0.4 ? Math.floor(this.rng() * slots.length) : -1;
    for (let i = 0; i < slots.length; i++) {
      if (i === skip || i === skip2) continue;
      let roll = this.rng(), type = 'pole';
      for (const [t, w] of ARCADE.weights) {
        if (roll < w) { type = t; break; }
        roll -= w;
      }
      const pol = this.rng() < 0.5 ? 1 : -1;
      this.addCore(type, slots[i], y, pol);
    }
  }

  // ---------- 입력 API ----------
  canFire() {
    return this.status === 'playing' && !this.volleyActive && this.shotsLeft > 0;
  }

  aimDir(x, y) {
    const dx = x - C.BASE_X, dy = y - C.ORB_SPAWN_Y;
    if (dx * dx + dy * dy < 30 * 30) return null;
    let a = Math.atan2(dy, dx);
    if (a > Math.PI / 2) a = -Math.PI; // 본체 아래쪽 왼편은 수평 왼쪽으로
    else if (a > 0) a = 0;
    a = Math.max(-Math.PI + C.AIM_MIN_ANGLE, Math.min(-C.AIM_MIN_ANGLE, a));
    this.dir.x = Math.cos(a);
    this.dir.y = Math.sin(a);
    return this.dir;
  }

  startAim(x, y) {
    if (!this.canFire()) return;
    this.aim.active = true;
    this.moveAim(x, y);
  }

  moveAim(x, y) {
    if (!this.aim.active) return;
    this.aim.x = x;
    this.aim.y = y;
    const d = this.aimDir(x, y);
    if (d) this.computePreview(d);
    else this.previewCount = 0;
  }

  releaseAim(x, y) {
    if (!this.aim.active) return false;
    this.aim.active = false;
    const d = this.aimDir(x, y);
    return d ? this.fire(d.x, d.y) : false;
  }

  cancelAim() {
    this.aim.active = false;
  }

  fire(dx, dy) {
    if (!this.canFire()) return false;
    this.volleyActive = true;
    this.volleyFired = this.volleySize;
    this.volleyReturned = 0;
    this.fireQueue = this.volleySize;
    this.fireTimer = 0;
    this.fireDX = dx;
    this.fireDY = dy;
    this.volleyDmg = this.fullVolley ? 2 : 1;
    this.fullVolley = false;
    this.shotsLeft--;
    return true;
  }

  pulseAt(x, y) {
    if (this.status !== 'playing' || this.pulses <= 0 || this.pulse.active) return false;
    this.pulses--;
    this.pulse.active = true;
    this.pulse.x = x;
    this.pulse.y = Math.min(y, C.CORE_FLOOR);
    this.pulse.t = 0;
    this.sound.pulse();
    return true;
  }

  // 클리어/실패 화면에서 탭
  advance() {
    if (this.status === 'clear') {
      if (this.levelIndex === LEVELS.length - 1) this.openSelect();
      else this.setLevel(this.levelIndex + 1);
    } else if (this.status !== 'playing') {
      this.reset();
    }
  }

  // ---------- 고정 스텝 ----------
  step(dt) {
    this.frame++;
    if (this.mode === 'puzzle' && this.screen === 'select') return;
    this.time += dt;
    for (const c of this.cores) {
      c.px = c.x; c.py = c.y;
      if (c.flash > 0) c.flash -= dt;
    }
    for (const o of this.orbs) { o.px = o.x; o.py = o.y; }
    for (const s of this.switches) {
      if (s.cd > 0) s.cd -= dt;
      if (s.flash > 0) s.flash -= dt;
    }
    if (this.pulse.active) this.pulse.t += dt;
    if (this.mode === 'arcade' && this.status === 'playing') this.updateArcade(dt);

    this.updateFiring(dt);
    this.integrateCores(dt);
    this.updateOrbs(dt);
    if (this.pulse.active && this.pulse.t >= C.PULSE_PULL_TIME) this.detonatePulse();
    this.updateWaves(dt);
    this.updateFuses(dt);
    this.removeDead();
    this.updateFx(dt);
    this.updateChain(dt);
    this.checkEnd(dt);
  }

  integrateCores(dt) {
    const cs = this.cores, n = cs.length, grid = this.grid, near = this.near;
    grid.clear();
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      grid.insert(i, c.x, c.y);
      c.mx = 0; c.my = 0;
    }

    // 자기력 (쌍마다 1회, 작용·반작용)
    this.linkCount = 0;
    const sign = this.rule === 'physical' ? -1 : 1;
    const R2 = C.R_MAX * C.R_MAX;
    for (let i = 0; i < n; i++) {
      const a = cs[i];
      if (a.pol === 0) continue;
      grid.query(a.x, a.y, C.R_MAX, near);
      for (let q = 0; q < near.length; q++) {
        const j = near[q];
        if (j <= i) continue;
        const b = cs[j];
        if (b.pol === 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y, r2 = dx * dx + dy * dy;
        if (r2 >= R2 || r2 < 1e-4) continue;
        const F = magneticForce(r2, a.pol, b.pol, sign);
        const r = Math.sqrt(r2), ux = dx / r, uy = dy / r;
        a.mx += F * ux / a.m; a.my += F * uy / a.m;
        b.mx -= F * ux / b.m; b.my -= F * uy / b.m;
        if (Math.abs(F) > C.LINK_MIN_FORCE && this.linkCount < this.links.length) {
          const L = this.links[this.linkCount++];
          L.a = a; L.b = b; L.att = F > 0;
        }
      }
    }

    // Symplectic Euler: 가속 → 속도 → 위치
    const p = this.pulse, pulling = p.active && p.t < C.PULSE_PULL_TIME;
    const arcade = this.mode === 'arcade';
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      let ax = c.mx, ay = c.my;
      if (c.anchored) {
        ax -= C.ANCHOR_K * (c.x - c.hx);
        ay -= C.ANCHOR_K * (c.y - c.hy);
      } else if (arcade) {
        ay += C.ARCADE_FREE_DRIFT;
      }
      if (pulling) {
        const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy);
        if (d < C.PULSE_RADIUS && d > 1) {
          const s = C.PULSE_PULL_ACCEL * (1 - d / C.PULSE_RADIUS) / d;
          ax += dx * s; ay += dy * s;
          c.anchored = false;
        }
      }
      c.vx += ax * dt;
      c.vy += ay * dt;
      const damp = c.anchored || c.contact ? C.DAMP_CONTACT : C.DAMP_FREE;
      c.vx *= damp;
      c.vy *= damp;
      const sp2 = c.vx * c.vx + c.vy * c.vy;
      if (sp2 > C.V_MAX * C.V_MAX) {
        const s = C.V_MAX / Math.sqrt(sp2);
        c.vx *= s; c.vy *= s;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.contact = false;
    }

    this.resolveCoreCollisions();
    if (arcade && this.frame % 6 === 0) this.checkFusion();
  }

  resolveCoreCollisions() {
    const cs = this.cores, n = cs.length, near = this.near, e = C.RESTITUTION;
    const contacts = this.contacts;
    contacts.length = 0;
    for (let i = 0; i < n; i++) {
      const a = cs[i];
      this.grid.query(a.x, a.y, a.r + C.MAX_CORE_R + 24, near);
      for (let q = 0; q < near.length; q++) {
        const j = near[q];
        if (j <= i) continue;
        const b = cs[j];
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
        const d2 = dx * dx + dy * dy, lim = rr + C.CONTACT_SLOP;
        if (d2 >= lim * lim) continue;
        contacts.push(i, j);
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 1e-4, nx = dx / d, ny = dy / d;
        const ia = 1 / a.m, ib = 1 / b.m, wa = ia / (ia + ib), pen = rr - d;
        // 원형 중첩 위치 보정
        a.x -= nx * pen * wa; a.y -= ny * pen * wa;
        b.x += nx * pen * (1 - wa); b.y += ny * pen * (1 - wa);
        const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rvn < 0) {
          const jimp = -(1 + e) * rvn / (ia + ib);
          a.vx -= jimp * nx * ia; a.vy -= jimp * ny * ia;
          b.vx += jimp * nx * ib; b.vy += jimp * ny * ib;
          if (-rvn > C.CLICK_SPEED) this.sound.click();
        }
        a.contact = true;
        b.contact = true;
      }
    }
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      if (c.x < c.r) { c.x = c.r; c.vx = Math.abs(c.vx) * e; }
      else if (c.x > C.WORLD_W - c.r) { c.x = C.WORLD_W - c.r; c.vx = -Math.abs(c.vx) * e; }
      if (c.y < c.r) { c.y = c.r; c.vy = Math.abs(c.vy) * e; }
      else if (c.y > C.CORE_FLOOR - c.r) { c.y = C.CORE_FLOOR - c.r; c.vy = -Math.abs(c.vy) * e; }
      for (const s of this.steel) if (collideSegment(c, s, e)) c.contact = true;
      for (const s of this.switches) if (collideStaticCircle(c, s, e)) c.contact = true;
    }
  }

  // 아케이드: 동극성 코어 3개 이상이 맞닿고 그중 하나라도 앵커가 풀려 있으면 융합 폭발
  checkFusion() {
    const cs = this.cores, n = cs.length;
    if (this.uf.length < n) {
      this.uf = new Int32Array(n * 2);
      this.ufSize = new Int32Array(n * 2);
      this.ufFree = new Uint8Array(n * 2);
    }
    const uf = this.uf, size = this.ufSize, free = this.ufFree;
    for (let i = 0; i < n; i++) { uf[i] = i; size[i] = 0; free[i] = 0; }
    const find = (i) => {
      while (uf[i] !== i) { uf[i] = uf[uf[i]]; i = uf[i]; }
      return i;
    };
    const ct = this.contacts;
    for (let k = 0; k < ct.length; k += 2) {
      const a = cs[ct[k]], b = cs[ct[k + 1]];
      if (a.pol === 0 || a.pol !== b.pol || a.state !== 'alive' || b.state !== 'alive') continue;
      if (a.type === 'boss' || b.type === 'boss') continue;
      uf[find(ct[k])] = find(ct[k + 1]);
    }
    for (let i = 0; i < n; i++) {
      const r = find(i);
      size[r]++;
      if (!cs[i].anchored) free[r] = 1;
    }
    let fused = 0;
    for (let i = 0; i < n; i++) {
      const r = find(i), c = cs[i];
      if (size[r] >= 3 && free[r] && c.state === 'alive') {
        this.ignite(c, fused * 0.04);
        fused++;
      }
    }
    if (fused) this.addPopup(C.WORLD_W / 2, 470, 'FUSION!', '#ffe066', 30);
  }

  updateFiring(dt) {
    if (this.fireQueue <= 0) return;
    this.fireTimer -= dt;
    if (this.fireTimer > 0) return;
    this.orbs.push({
      x: C.BASE_X, y: C.ORB_SPAWN_Y, px: C.BASE_X, py: C.ORB_SPAWN_Y,
      vx: this.fireDX * C.ORB_SPEED, vy: this.fireDY * C.ORB_SPEED,
      r: C.ORB_R, age: 0, bounces: 0, recall: false, dmg: this.volleyDmg,
    });
    this.fireQueue--;
    this.fireTimer = C.VOLLEY_INTERVAL;
    this.sound.fire();
  }

  updateOrbs(dt) {
    const bx = C.BASE_X, by = C.BASE_Y, near = this.near, cs = this.cores;
    for (let k = this.orbs.length - 1; k >= 0; k--) {
      const o = this.orbs[k];
      o.age += dt;
      const dx = bx - o.x, dy = by - o.y, d = Math.hypot(dx, dy) || 1;

      if (o.recall) {
        if (d < C.CATCH_DIST) { this.catchOrb(k); continue; }
        o.vx = dx / d * C.RECALL_SPEED;
        o.vy = dy / d * C.RECALL_SPEED;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        continue;
      }
      if (o.age > 0.25 && d < C.CATCH_DIST) { this.catchOrb(k); continue; }
      if (o.vy > 0 && d < C.CATCH_RADIUS) {
        const s = C.CATCH_ACCEL / d;
        o.vx += dx * s * dt;
        o.vy += dy * s * dt;
      }
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      let hits = 0;
      if (o.x < o.r) { o.x = o.r; o.vx = Math.abs(o.vx); hits++; }
      else if (o.x > C.WORLD_W - o.r) { o.x = C.WORLD_W - o.r; o.vx = -Math.abs(o.vx); hits++; }
      if (o.y < o.r) { o.y = o.r; o.vy = Math.abs(o.vy); hits++; }
      for (const s of this.steel) if (collideSegment(o, s, 1)) hits++;
      for (const s of this.switches) if (collideStaticCircle(o, s, 1)) { hits++; this.hitSwitch(s); }

      this.grid.query(o.x, o.y, o.r + C.MAX_CORE_R + 16, near);
      for (let q = 0; q < near.length; q++) {
        const c = cs[near[q]];
        if (c.state !== 'alive') continue;
        const ex = o.x - c.x, ey = o.y - c.y, rr = o.r + c.r, e2 = ex * ex + ey * ey;
        if (e2 >= rr * rr) continue;
        const ed = Math.sqrt(e2) || 1e-4, nx = ex / ed, ny = ey / ed;
        o.x = c.x + nx * rr;
        o.y = c.y + ny * rr;
        const vn = o.vx * nx + o.vy * ny;
        if (vn < 0) { o.vx -= 2 * vn * nx; o.vy -= 2 * vn * ny; }
        hits++;
        this.damageCore(c, o.dmg, -nx, -ny, C.ORB_IMPULSE);
      }

      const sp = Math.hypot(o.vx, o.vy) || 1;
      if (hits > 0) {
        o.bounces += hits;
        o.vx *= C.ORB_SPEED / sp;
        o.vy *= C.ORB_SPEED / sp;
      } else if (sp > C.ORB_SPEED * 1.2) {
        o.vx *= C.ORB_SPEED * 1.2 / sp;
        o.vy *= C.ORB_SPEED * 1.2 / sp;
      }
      if (o.bounces >= C.ORB_MAX_BOUNCES || o.age > C.ORB_LIFETIME) o.recall = true;
      if (o.y > C.WORLD_H + 30) this.orbs.splice(k, 1); // 유실
    }
    if (this.volleyActive && this.fireQueue === 0 && this.orbs.length === 0) this.resolveVolley();
  }

  catchOrb(k) {
    this.orbs.splice(k, 1);
    this.volleyReturned++;
  }

  resolveVolley() {
    this.volleyActive = false;
    this.fullVolley = this.volleyReturned === this.volleyFired;
    if (this.fullVolley && this.status === 'playing') {
      this.addPopup(C.BASE_X, C.BASE_Y - 70, 'FULL VOLLEY ×2', '#ffd23f', 22);
      this.sound.full();
    }
  }

  hitSwitch(s) {
    if (s.cd > 0) return;
    s.cd = 0.4;
    s.flash = 0.3;
    for (const c of this.cores) {
      if (!c.linked || c.pol === 0) continue;
      c.pol = -c.pol;
      c.anchored = false;
      c.flash = 0.2;
    }
    this.addPopup(s.x, s.y - 34, '극성 전환!', '#ffe066', 20);
    this.sound.click();
  }

  damageCore(c, dmg, nx, ny, impulse) {
    if (c.state !== 'alive') return;
    c.hp -= dmg;
    c.flash = 0.12;
    c.anchored = false;
    c.vx += nx * impulse / c.m;
    c.vy += ny * impulse / c.m;
    if (c.hp <= 0) this.ignite(c, 0);
    else this.sound.click();
  }

  ignite(c, delay) {
    if (c.state !== 'alive') return;
    c.state = 'fuse';
    c.fuse = C.FUSE_TIME + delay;
  }

  updateFuses(dt) {
    const cs = this.cores, n = cs.length;
    let busy = false;
    for (let i = 0; i < n; i++) {
      const c = cs[i];
      if (c.state !== 'fuse') continue;
      busy = true;
      c.fuse -= dt;
      if (c.fuse <= 0) {
        c.state = 'dead';
        this.explode(c);
      }
    }
    this.fuseBusy = busy;
  }

  explode(c) {
    this.combo++;
    this.explosions++;
    this.chainIdle = 0;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    const pts = c.pts * this.combo;
    this.score += pts;
    const color = c.pol > 0 ? C.COLOR_N : c.pol < 0 ? C.COLOR_S : '#5ff2d6';
    this.addPopup(c.x, c.y - c.r, '+' + pts, color, c.type === 'gem' ? 24 : 18);
    const w = this.spawnWave(c.x, c.y, c.blastR, color, C.WAVE_IMPULSE);
    this.burst(c.x, c.y, color, c.type === 'boss' ? 40 : 18);

    const big = c.type === 'blast' || c.type === 'boss' || this.combo >= 6;
    this.sound.explode(this.combo - 1, big);
    this.feel.addTrauma(big ? 0.5 : 0.25);
    if (big) this.feel.hitstop(C.HITSTOP_MS);

    if (c.type === 'split') {
      for (const s of [1, -1]) {
        const k = this.addCore('shard', c.x + s * 16, c.y, s * (c.pol || 1), { anchored: false });
        k.vx = s * 240;
        k.vy = -60;
        w.hit.add(k.id); // 부모 충격파에 즉시 휘말리지 않도록
      }
    }
  }

  detonatePulse() {
    const p = this.pulse;
    p.active = false;
    this.spawnWave(p.x, p.y, C.PULSE_BLAST_R, '#c38bff', C.PULSE_IMPULSE);
    this.burst(p.x, p.y, '#c38bff', 24);
    this.feel.addTrauma(0.45);
    this.feel.hitstop(C.HITSTOP_MS);
  }

  spawnWave(x, y, maxR, color, impulse) {
    const w = this.waves.spawn();
    w.x = x; w.y = y; w.r = 0; w.maxR = maxR;
    w.speed = maxR / 0.28;
    w.impulse = impulse;
    w.color = color;
    w.hit.clear();
    return w;
  }

  updateWaves(dt) {
    const cs = this.cores, near = this.near;
    let busy = false;
    for (const w of this.waves.items) {
      if (!w.active) continue;
      busy = true;
      w.r = Math.min(w.maxR, w.r + w.speed * dt);
      this.grid.query(w.x, w.y, w.r + C.MAX_CORE_R, near);
      for (let q = 0; q < near.length; q++) {
        const c = cs[near[q]];
        if (!c || c.state !== 'alive' || w.hit.has(c.id)) continue;
        const dx = c.x - w.x, dy = c.y - w.y, d = Math.hypot(dx, dy) || 1;
        if (d >= w.r + c.r) continue;
        w.hit.add(c.id);
        this.damageCore(c, 1, dx / d, dy / d, w.impulse);
      }
      if (w.r >= w.maxR) w.active = false;
    }
    this.waveBusy = busy;
  }

  removeDead() {
    const cs = this.cores;
    let w = 0;
    for (let i = 0; i < cs.length; i++) if (cs[i].state !== 'dead') cs[w++] = cs[i];
    cs.length = w;
  }

  updateArcade(dt) {
    const speed = Math.min(ARCADE.maxSpeed, ARCADE.baseSpeed + this.time * ARCADE.accel);
    for (const c of this.cores) if (c.anchored) c.hy += speed * dt;
    this.spawnAcc += speed * dt;
    if (this.spawnAcc >= ARCADE.rowSpacing) {
      this.spawnAcc -= ARCADE.rowSpacing;
      this.spawnRow(ARCADE.topY);
    }
    for (const c of this.cores) {
      if (c.state === 'alive' && c.y > C.DANGER_Y) {
        c.state = 'dead';
        this.lives--;
        this.burst(c.x, c.y, '#ff3355', 12);
        this.addPopup(c.x, c.y - 30, 'DANGER!', '#ff3355', 22);
        this.feel.addTrauma(0.6);
        this.sound.fail();
      }
    }
    if (this.pulses < ARCADE.maxPulses) {
      this.pulseTimer += dt;
      if (this.pulseTimer >= ARCADE.pulseRegen) { this.pulseTimer = 0; this.pulses++; }
    }
  }

  updateChain(dt) {
    this.chainBusy = this.fuseBusy || this.waveBusy || this.pulse.active;
    if (this.chainBusy) return;
    this.chainIdle += dt;
    if (this.combo > 0 && this.chainIdle > C.CHAIN_RESET) {
      if (this.combo >= 3) this.addPopup(C.WORLD_W / 2, 520, 'CHAIN ×' + this.combo, '#ffffff', 34);
      this.combo = 0;
    }
  }

  checkEnd(dt) {
    if (this.status !== 'playing') return;
    if (this.mode === 'arcade') {
      if (this.lives <= 0) { this.status = 'gameover'; this.sound.fail(); }
      return;
    }
    let targets = 0;
    for (const c of this.cores) if (c.type !== 'gem') targets++;
    if (targets === 0) {
      this.score += this.shotsLeft * 500;
      this.status = 'clear';
      this.lastStars = this.starsFor(this.level.shots - this.shotsLeft, this.level.par);
      const prev = this.progress.stars[this.levelIndex] || 0;
      if (this.lastStars > prev) {
        this.progress.stars[this.levelIndex] = this.lastStars;
        if (this.onProgress) this.onProgress(this.progress);
      }
      this.sound.clear();
      return;
    }
    const busy = this.volleyActive || this.chainBusy || this.pulse.active;
    if (this.shotsLeft <= 0 && this.pulses <= 0 && !busy) {
      this.settle += dt;
      if (this.settle > 1.2) { this.status = 'fail'; this.sound.fail(); }
    } else {
      this.settle = 0;
    }
  }

  // ---------- 이펙트 (풀 재사용) ----------
  burst(x, y, color, count) {
    if (this.feel.reduced) count = Math.ceil(count / 2);
    for (let i = 0; i < count; i++) {
      const p = this.particles.spawn();
      const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 320;
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s;
      p.life = p.max = 0.35 + Math.random() * 0.4;
      p.size = 2 + Math.random() * 4;
      p.color = color;
    }
  }

  addPopup(x, y, text, color, size) {
    const p = this.popups.spawn();
    p.x = x; p.y = y; p.text = text; p.color = color; p.size = size;
    p.life = p.max = 0.9;
  }

  updateFx(dt) {
    for (const p of this.particles.items) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.vx *= 0.94; p.vy *= 0.94;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (const p of this.popups.items) {
      if (!p.active) continue;
      p.life -= dt;
      p.y -= 40 * dt;
      if (p.life <= 0) p.active = false;
    }
  }

  // ---------- 조준 미리보기 (반사 2회까지) ----------
  computePreview(dir) {
    const pts = this.preview, b = this.probe, step = 6;
    let n = 0, bounces = 0;
    b.x = C.BASE_X; b.y = C.ORB_SPAWN_Y; b.vx = dir.x; b.vy = dir.y;
    this.previewHit = null;
    pts[n].x = b.x; pts[n++].y = b.y;
    outer:
    for (let it = 0; it < 260; it++) {
      b.x += b.vx * step;
      b.y += b.vy * step;
      let hit = false;
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); hit = true; }
      else if (b.x > C.WORLD_W - b.r) { b.x = C.WORLD_W - b.r; b.vx = -Math.abs(b.vx); hit = true; }
      if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy); hit = true; }
      for (const s of this.steel) if (collideSegment(b, s, 1)) hit = true;
      for (const s of this.switches) if (collideStaticCircle(b, s, 1)) { hit = true; this.previewHit = s; }
      for (const c of this.cores) {
        const dx = b.x - c.x, dy = b.y - c.y, rr = b.r + c.r;
        if (dx * dx + dy * dy < rr * rr) { this.previewHit = c; break outer; }
      }
      if (b.y > C.WORLD_H) break;
      if (hit) {
        const l = Math.hypot(b.vx, b.vy);
        b.vx /= l; b.vy /= l;
        pts[n].x = b.x; pts[n++].y = b.y;
        if (++bounces >= 2 || this.previewHit || n >= pts.length - 1) break;
      }
    }
    pts[n].x = b.x; pts[n++].y = b.y;
    this.previewCount = n;
  }

  // E2E 테스트·디버깅용 스냅샷
  state() {
    return {
      mode: this.mode, rule: this.rule, level: this.levelIndex, status: this.status, screen: this.screen,
      stars: this.lastStars, progress: this.progress.stars.slice(),
      score: this.score, combo: this.combo, maxCombo: this.maxCombo, explosions: this.explosions,
      shotsLeft: this.shotsLeft === Infinity ? -1 : this.shotsLeft,
      pulses: this.pulses, lives: this.lives, cores: this.cores.length, orbs: this.orbs.length,
      volleyActive: this.volleyActive, volleyFired: this.volleyFired, fullVolley: this.fullVolley,
      frame: this.frame, tool: this.tool, reduced: this.feel.reduced,
      particles: this.particles.countActive(), waves: this.waves.countActive(),
    };
  }
}

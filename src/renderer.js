import * as C from './config.js';
import { LEVELS } from './levels.js';
import { tileRect, arcadeRect } from './levelSelect.js';

const BG = '#0b0f1a';
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const SPRITE_FILL = 1.02;   // 스프라이트는 지름 2.04 프레임에 지름 2 로 구워져 있다
const BOSS_SPRITE = 1.9;    // 토성은 고리 때문에 본체가 이미지의 약 53% → 본체가 충돌 반지름과 맞도록 확대

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.kx = 1;
    this.ky = 1;
    this.sprites = {}; // EmacEArt 모델을 구운 PNG (없으면 도형으로 그림)
  }

  spriteKey(c) {
    return c.type === 'pole' ? (c.pol > 0 ? 'poleN' : 'poleS') : c.type;
  }

  // CSS 표시 크기는 비율 유지로 맞추고, 내부 버퍼에는 devicePixelRatio를 반영한다.
  resize(availW, availH) {
    const scale = Math.min(availW / C.WORLD_W, availH / C.WORLD_H);
    const cssW = Math.max(1, Math.floor(C.WORLD_W * scale));
    const cssH = Math.max(1, Math.round(cssW * C.WORLD_H / C.WORLD_W));
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.kx = this.canvas.width / C.WORLD_W;
    this.ky = this.canvas.height / C.WORLD_H;
  }

  draw(g, alpha, feel) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (g.mode === 'puzzle' && g.screen === 'select') {
      ctx.setTransform(this.kx, 0, 0, this.ky, 0, 0);
      this.drawSelect(g);
      return;
    }
    ctx.setTransform(this.kx, 0, 0, this.ky, feel.camX * this.kx, feel.camY * this.ky);

    this.drawBackground(g);
    this.drawSteel(g);
    this.drawSwitches(g);
    this.drawLinks(g, alpha);
    this.drawWaves(g);
    this.drawPulse(g);
    for (const c of g.cores) this.drawCore(c, alpha);
    this.drawAim(g);
    this.drawOrbs(g, alpha);
    this.drawBase(g);
    this.drawParticles(g);
    this.drawPopups(g);

    ctx.setTransform(this.kx, 0, 0, this.ky, 0, 0);
    this.drawHud(g);
    if (g.status !== 'playing') this.drawOverlay(g);
  }

  drawBackground(g) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(120,140,200,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= C.WORLD_W; x += 44) { ctx.moveTo(x, 0); ctx.lineTo(x, C.WORLD_H); }
    for (let y = 0; y <= C.WORLD_H; y += 44) { ctx.moveTo(0, y); ctx.lineTo(C.WORLD_W, y); }
    ctx.stroke();
    if (g.mode === 'arcade') {
      ctx.strokeStyle = 'rgba(255,60,90,0.6)';
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, C.DANGER_Y);
      ctx.lineTo(C.WORLD_W, C.DANGER_Y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,60,90,0.7)';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('DANGER', 8, C.DANGER_Y - 8);
    }
  }

  drawSteel(g) {
    const ctx = this.ctx;
    const rocks = [this.sprites.rock0, this.sprites.rock1, this.sprites.rock2].filter(Boolean);
    if (rocks.length) {
      // 바위 스프라이트를 선분을 따라 촘촘히 배치 (충돌은 그대로 선분)
      let k = 0;
      for (const s of g.steel) {
        const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
        const n = Math.max(2, Math.ceil(len / 13) + 1);
        const d = s.t + 12;
        for (let i = 0; i < n; i++, k++) {
          const t = i / (n - 1);
          ctx.drawImage(rocks[k % rocks.length], lerp(s.ax, s.bx, t) - d / 2, lerp(s.ay, s.by, t) - d / 2, d, d);
        }
      }
      return;
    }
    ctx.lineCap = 'round';
    for (const s of g.steel) {
      ctx.strokeStyle = '#8b97ad';
      ctx.lineWidth = s.t;
      ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
      ctx.strokeStyle = '#d7deea';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s.ax, s.ay - 2); ctx.lineTo(s.bx, s.by - 2); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  drawSwitches(g) {
    const ctx = this.ctx;
    for (const s of g.switches) {
      ctx.fillStyle = s.flash > 0 ? '#fff6b0' : '#3a3420';
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.rect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = s.flash > 0 ? '#000' : '#ffe066';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⇄', s.x, s.y + 1);
    }
  }

  // 활성 자력선: 인력 = 실선, 척력 = 점선
  drawLinks(g, alpha) {
    const ctx = this.ctx;
    ctx.lineWidth = 2;
    for (let i = 0; i < g.linkCount; i++) {
      const L = g.links[i], a = L.a, b = L.b;
      if (a.state === 'dead' || b.state === 'dead') continue;
      ctx.strokeStyle = L.att ? 'rgba(125,255,176,0.45)' : 'rgba(255,166,77,0.45)';
      ctx.setLineDash(L.att ? [] : [4, 6]);
      ctx.beginPath();
      ctx.moveTo(lerp(a.px, a.x, alpha), lerp(a.py, a.y, alpha));
      ctx.lineTo(lerp(b.px, b.x, alpha), lerp(b.py, b.y, alpha));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  drawCore(c, alpha) {
    const ctx = this.ctx;
    const x = lerp(c.px, c.x, alpha), y = lerp(c.py, c.y, alpha), r = c.r;
    const col = c.pol > 0 ? C.COLOR_N : c.pol < 0 ? C.COLOR_S : '#5ff2d6';
    const sprite = this.sprites[this.spriteKey(c)];
    if (sprite) { this.drawSpriteCore(c, x, y, sprite, col); return; }

    if (c.type === 'gem') {
      ctx.fillStyle = 'rgba(95,242,214,0.25)';
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y - r - 4); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r + 4); ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      this.label('G', x, y, 14, '#e9fffb');
      if (c.flash > 0) this.flash(x, y, r + 4, c.flash);
      return;
    }

    if (c.type === 'blast' || c.type === 'boss') {
      ctx.fillStyle = '#ffb020';
      const spikes = c.type === 'boss' ? 12 : 8;
      ctx.beginPath();
      for (let k = 0; k < spikes; k++) {
        const a = (k / spikes) * TAU, a1 = a - 0.18, a2 = a + 0.18;
        ctx.moveTo(x + Math.cos(a1) * (r + 1), y + Math.sin(a1) * (r + 1));
        ctx.lineTo(x + Math.cos(a) * (r + 9), y + Math.sin(a) * (r + 9));
        ctx.lineTo(x + Math.cos(a2) * (r + 1), y + Math.sin(a2) * (r + 1));
      }
      ctx.fill();
    }

    // 본체 + 고대비 극성 링 (N = 실선, S = 점선)
    ctx.fillStyle = '#141a2b';
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = c.pol > 0 ? 'rgba(255,79,106,0.28)' : 'rgba(63,169,255,0.28)';
    ctx.beginPath(); ctx.arc(x, y, r - 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.setLineDash(c.pol > 0 ? [] : [7, 5]);
    ctx.beginPath(); ctx.arc(x, y, r - 2, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);

    if (c.type === 'armor' || c.type === 'boss') {
      ctx.strokeStyle = '#c9d1e0';
      ctx.lineWidth = 3;
      const seg = TAU / c.maxHp;
      for (let k = 0; k < c.hp; k++) {
        ctx.beginPath();
        ctx.arc(x, y, r + 4, -Math.PI / 2 + k * seg + 0.08, -Math.PI / 2 + (k + 1) * seg - 0.08);
        ctx.stroke();
      }
    }
    if (c.type === 'split') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - r + 4); ctx.lineTo(x, y - 9);
      ctx.moveTo(x, y + 9); ctx.lineTo(x, y + r - 4);
      ctx.stroke();
    }

    this.label(c.pol > 0 ? 'N' : 'S', x, y, c.type === 'boss' ? 28 : c.type === 'shard' ? 13 : 18, '#ffffff');
    if (c.linked) this.label('⇄', x + r * 0.8, y - r * 0.8, 14, '#ffe066');
    this.drawForceArrow(c, x, y, r + 3);
    if (c.state === 'fuse') this.flash(x, y, r + 6, 0.12);
    else if (c.flash > 0) this.flash(x, y, r, c.flash);
  }

  // 행성 스프라이트 코어: 그림만 바뀌고 극성 링·N/S 글자·HP·화살표 등 이중 부호화는 그대로 둔다.
  drawSpriteCore(c, x, y, sprite, col) {
    const ctx = this.ctx, r = c.r;
    const d = 2 * r * SPRITE_FILL * (c.type === 'boss' ? BOSS_SPRITE : 1);
    if (c.type === 'blast') {
      ctx.fillStyle = '#ffb020';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU, a1 = a - 0.18, a2 = a + 0.18;
        ctx.moveTo(x + Math.cos(a1) * (r + 1), y + Math.sin(a1) * (r + 1));
        ctx.lineTo(x + Math.cos(a) * (r + 11), y + Math.sin(a) * (r + 11));
        ctx.lineTo(x + Math.cos(a2) * (r + 1), y + Math.sin(a2) * (r + 1));
      }
      ctx.fill();
    }
    ctx.drawImage(sprite, x - d / 2, y - d / 2, d, d);

    if (c.pol !== 0) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.setLineDash(c.pol > 0 ? [] : [7, 5]);
      ctx.beginPath(); ctx.arc(x, y, r + 2, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (c.type === 'armor' || c.type === 'boss') {
      ctx.strokeStyle = '#e3e8f2';
      ctx.lineWidth = 3;
      const seg = TAU / c.maxHp;
      for (let k = 0; k < c.hp; k++) {
        ctx.beginPath();
        ctx.arc(x, y, r + 7, -Math.PI / 2 + k * seg + 0.08, -Math.PI / 2 + (k + 1) * seg - 0.08);
        ctx.stroke();
      }
    }
    if (c.type === 'split') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y - r + 3); ctx.lineTo(x, y - 10);
      ctx.moveTo(x, y + 10); ctx.lineTo(x, y + r - 3);
      ctx.stroke();
    }

    const text = c.type === 'gem' ? 'G' : c.pol > 0 ? 'N' : 'S';
    const size = c.type === 'boss' ? 28 : c.type === 'shard' || c.type === 'gem' ? 13 : 18;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(text, x, y + 1);
    this.label(text, x, y, size, '#ffffff');
    if (c.linked) this.label('⇄', x + r * 0.85, y - r * 0.85, 14, '#ffe066');
    this.drawForceArrow(c, x, y, r + 6);
    if (c.state === 'fuse') this.flash(x, y, r + 6, 0.12);
    else if (c.flash > 0) this.flash(x, y, r, c.flash);
  }

  // 순 자기력 방향 화살표
  drawForceArrow(c, x, y, start) {
    const ctx = this.ctx;
    const m = Math.hypot(c.mx, c.my);
    if (m > 60) {
      const ux = c.mx / m, uy = c.my / m, len = 8 + Math.min(16, m / 60);
      const sx = x + ux * start, sy = y + uy * start, ex = sx + ux * len, ey = sy + uy * len;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ex + ux * 5, ey + uy * 5);
      ctx.lineTo(ex - uy * 4, ey + ux * 4);
      ctx.lineTo(ex + uy * 4, ey - ux * 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  label(text, x, y, size, color) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
  }

  flash(x, y, r, t) {
    const ctx = this.ctx;
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.8, t * 6)})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }

  drawWaves(g) {
    const ctx = this.ctx;
    for (const w of g.waves.items) {
      if (!w.active) continue;
      const t = w.r / w.maxR;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2 + 6 * (1 - t);
      ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawPulse(g) {
    const p = g.pulse;
    if (!p.active) return;
    const ctx = this.ctx, k = Math.min(1, p.t / C.PULSE_PULL_TIME);
    ctx.strokeStyle = '#c38bff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const r = C.PULSE_RADIUS * (1 - ((k + i / 3) % 1));
      ctx.globalAlpha = 0.25 + 0.5 * (1 - r / C.PULSE_RADIUS);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.label('✳', p.x, p.y, 26, '#e3ccff');
  }

  drawAim(g) {
    if (!g.aim.active || g.previewCount < 2) return;
    const ctx = this.ctx, pts = g.preview;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < g.previewCount; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.setLineDash([]);
    const h = g.previewHit;
    if (h) {
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(h.x, h.y, h.r + 8, 0, TAU); ctx.stroke();
    }
  }

  drawOrbs(g, alpha) {
    const ctx = this.ctx;
    for (const o of g.orbs) {
      const x = lerp(o.px, o.x, alpha), y = lerp(o.py, o.y, alpha);
      ctx.strokeStyle = o.recall ? 'rgba(195,139,255,0.5)' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = o.r;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - o.vx * 0.03, y - o.vy * 0.03); ctx.lineTo(x, y); ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = o.recall ? '#c38bff' : o.dmg > 1 ? '#ffd23f' : '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, o.r, 0, TAU); ctx.fill();
    }
  }

  // 말굽 자석 본체
  drawBase(g) {
    const ctx = this.ctx, x = C.BASE_X, y = C.BASE_Y, R = 26;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.setLineDash([4, 8]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, C.CATCH_RADIUS, Math.PI, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#9aa4b8';
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI); ctx.stroke();
    ctx.fillStyle = C.COLOR_N;
    ctx.fillRect(x - R - 7, y - 22, 14, 22);
    ctx.fillStyle = C.COLOR_S;
    ctx.fillRect(x + R - 7, y - 22, 14, 22);
    this.label('N', x - R, y - 11, 11, '#fff');
    this.label('S', x + R, y - 11, 11, '#fff');

    if (g.canFire()) {
      for (let i = 0; i < g.volleySize; i++) {
        ctx.fillStyle = g.fullVolley ? '#ffd23f' : '#ffffff';
        ctx.beginPath(); ctx.arc(x - (g.volleySize - 1) * 8 + i * 16, y + 40, 5, 0, TAU); ctx.fill();
      }
    }
    if (g.fullVolley && !g.volleyActive) this.label('FULL VOLLEY ×2', x, y - 44, 13, '#ffd23f');
  }

  drawParticles(g) {
    const ctx = this.ctx;
    for (const p of g.particles.items) {
      if (!p.active) continue;
      ctx.globalAlpha = p.life / p.max;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawPopups(g) {
    const ctx = this.ctx;
    for (const p of g.popups.items) {
      if (!p.active) continue;
      ctx.globalAlpha = Math.min(1, p.life / p.max * 2);
      this.label(p.text, p.x, p.y, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  drawHud(g) {
    const ctx = this.ctx;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e8ecf5';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(g.score), 16, 34);
    ctx.textAlign = 'right';
    ctx.font = 'bold 16px system-ui, sans-serif';
    const right = g.mode === 'arcade'
      ? `${'♥'.repeat(Math.max(0, g.lives))}  펄스 ${g.pulses}`
      : `발사 ${g.shotsLeft}  펄스 ${g.pulses}`;
    ctx.fillText(right, C.WORLD_W - 16, 32);

    ctx.textAlign = 'left';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#9aa4b8';
    const ruleText = g.rule === 'color' ? '규칙: 동색 인력 · 이색 척력' : '규칙: 반대 극성 인력 · 같은 극성 척력';
    if (g.level) {
      ctx.fillText(`${g.level.name}   ★★★ 기준 ${g.level.par}발`, 16, 56);
      ctx.fillText(g.level.hint, 16, 74);
      ctx.fillText(ruleText, 16, 92);
    } else {
      ctx.fillText(ruleText, 16, 56);
    }

    if (g.combo >= 2) this.label(`COMBO ×${g.combo}`, C.WORLD_W / 2, 140, 30, '#ffffff');
    if (g.tool === 'pulse') this.label('펄스 모드 — 탭한 위치에 자성 펄스', C.WORLD_W / 2, C.WORLD_H - 14, 13, '#c38bff');
  }

  drawOverlay(g) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5,8,16,0.72)';
    ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
    let title = '', sub = '', subY = C.WORLD_H / 2 + 50;
    if (g.status === 'clear') {
      const last = g.levelIndex === LEVELS.length - 1;
      title = last ? '모든 퍼즐 클리어!' : 'STAGE CLEAR';
      sub = last ? '탭하여 레벨 선택' : '탭하여 다음 레벨';
      subY = C.WORLD_H / 2 + 88;
      this.drawStars(C.WORLD_W / 2, C.WORLD_H / 2 - 100, g.lastStars, 46);
      const used = g.level.shots - g.shotsLeft;
      this.label(`사용 ${used}발 · 기준 ${g.level.par}발`, C.WORLD_W / 2, C.WORLD_H / 2 + 46, 15, '#c9d1e0');
    } else if (g.status === 'fail') {
      title = '실패';
      sub = '탭하여 다시 시도';
    } else {
      title = 'GAME OVER';
      sub = '탭하여 재시작';
    }
    this.label(title, C.WORLD_W / 2, C.WORLD_H / 2 - 40, 40, '#ffffff');
    this.label(`점수 ${g.score} · 최대 콤보 ${g.maxCombo}`, C.WORLD_W / 2, C.WORLD_H / 2 + 10, 18, '#ffd23f');
    this.label(sub, C.WORLD_W / 2, subY, 16, '#9aa4b8');
  }

  // ★ n개 (획득 = 금색, 미획득 = 회색)
  drawStars(cx, cy, n, size) {
    for (let k = 0; k < 3; k++) {
      this.label('★', cx + (k - 1) * size * 1.05, cy, size, k < n ? '#ffd23f' : '#3a4256');
    }
  }

  drawSelect(g) {
    const ctx = this.ctx;
    const total = g.progress.stars.reduce((a, s) => a + (s || 0), 0);
    this.label('마그넷 블라스트', C.WORLD_W / 2, 84, 34, '#ffffff');
    this.label('도미노 퍼즐 — 레벨 선택', C.WORLD_W / 2, 124, 16, '#9aa4b8');
    this.label(`★ ${total} / ${LEVELS.length * 3}`, C.WORLD_W / 2, 156, 18, '#ffd23f');

    LEVELS.forEach((L, i) => {
      const r = tileRect(i), open = g.unlocked(i), stars = g.progress.stars[i] || 0;
      ctx.fillStyle = open ? '#1c2438' : '#121829';
      ctx.strokeStyle = open ? (stars ? '#ffd23f' : '#4a5a85') : '#222b42';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y, r.w, r.h, 10);
      ctx.fill();
      ctx.stroke();
      const cx = r.x + r.w / 2;
      if (!open) {
        this.label('🔒', cx, r.y + r.h / 2 - 8, 26, '#5a6378');
        this.label(String(i + 1), cx, r.y + r.h - 18, 14, '#5a6378');
        return;
      }
      this.label(String(i + 1), cx, r.y + 30, 28, '#ffffff');
      this.label(L.name.replace(/^\d+\.\s*/, ''), cx, r.y + 60, 12, '#c9d1e0');
      this.drawStars(cx, r.y + 84, stars, 18);
    });

    const a = arcadeRect();
    ctx.fillStyle = '#2a1f3d';
    ctx.strokeStyle = '#c38bff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(a.x, a.y, a.w, a.h, 10);
    ctx.fill();
    ctx.stroke();
    this.label('아케이드 블라스트 (보너스 모드)', a.x + a.w / 2, a.y + a.h / 2, 17, '#e3ccff');
  }
}

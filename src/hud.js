import * as C from './config.js';
import { LEVELS } from './levels.js';

const TAU = Math.PI * 2;

// 3D 캔버스 위에 겹치는 2D 오버레이: 점수·상태 텍스트와 코어의 N/S 글자, HP, 점수 팝업.
// 글자는 항상 맨 위에 그려 3D 모델에 가려지지 않게 한다(극성 이중 부호화).
export class Hud {
  constructor(canvas, renderer3d) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.r3 = renderer3d;
    this.p = { x: 0, y: 0, s: 1 };
    this.kx = 1;
    this.ky = 1;
  }

  resize(cssW, cssH) {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.kx = this.canvas.width / C.WORLD_W;
    this.ky = this.canvas.height / C.WORLD_H;
  }

  draw(g, alpha) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.kx, 0, 0, this.ky, 0, 0);
    this.drawWorldLabels(g, alpha);
    this.drawPopups(g);
    this.drawHud(g);
    if (g.status !== 'playing') this.drawOverlay(g);
  }

  label(text, x, y, size, color, outline = true) {
    const ctx = this.ctx;
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (outline) {
      ctx.lineWidth = Math.max(2, size / 5);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(text, x, y + 1);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y + 1);
  }

  drawWorldLabels(g, alpha) {
    const ctx = this.ctx, p = this.p;
    for (const c of g.cores) {
      const x = c.px + (c.x - c.px) * alpha, y = c.py + (c.y - c.py) * alpha;
      this.r3.project(x, y, c.r * 0.1 + 0.15, p);
      const r = c.r * p.s;
      if (c.type === 'gem') { this.label('G', p.x, p.y, 13 * p.s, '#e9fffb'); continue; }
      this.label(c.pol > 0 ? 'N' : 'S', p.x, p.y, (c.type === 'boss' ? 26 : c.type === 'shard' ? 12 : 17) * p.s, '#ffffff');
      if (c.linked) this.label('⇄', p.x + r * 0.9, p.y - r * 0.9, 14 * p.s, '#ffe066');
      if (c.type === 'armor' || c.type === 'boss') {
        ctx.strokeStyle = '#e3e8f2';
        ctx.lineWidth = 3 * p.s;
        const seg = TAU / c.maxHp;
        for (let k = 0; k < c.hp; k++) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, r + 7 * p.s, -Math.PI / 2 + k * seg + 0.08, -Math.PI / 2 + (k + 1) * seg - 0.08);
          ctx.stroke();
        }
      }
    }
    for (const s of g.switches) {
      this.r3.project(s.x, s.y, 1.8, p);
      this.label('⇄', p.x, p.y, 20 * p.s, s.flash > 0 ? '#ffffff' : '#ffe066');
    }
    if (g.pulse.active) {
      this.r3.project(g.pulse.x, g.pulse.y, 0.5, p);
      this.label('✳', p.x, p.y, 26 * p.s, '#e3ccff');
    }
    if (g.fullVolley && !g.volleyActive) {
      this.r3.project(C.BASE_X, C.BASE_Y - 50, 2, p);
      this.label('FULL VOLLEY ×2', p.x, p.y, 13, '#ffd23f');
    }
    if (g.mode === 'arcade') {
      this.r3.project(8, C.DANGER_Y - 10, 0, p);
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,60,90,0.85)';
      ctx.fillText('DANGER', p.x, p.y);
    }
  }

  drawPopups(g) {
    const p = this.p;
    for (const q of g.popups.items) {
      if (!q.active) continue;
      this.r3.project(q.x, q.y, 3, p);
      this.ctx.globalAlpha = Math.min(1, q.life / q.max * 2);
      this.label(q.text, p.x, p.y, q.size, q.color);
    }
    this.ctx.globalAlpha = 1;
  }

  drawHud(g) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10,8,14,0.55)';
    ctx.fillRect(0, 0, C.WORLD_W, g.level ? 102 : 66);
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
    ctx.fillStyle = '#b8c0d0';
    const ruleText = g.rule === 'color' ? '규칙: 동색 인력 · 이색 척력' : '규칙: 반대 극성 인력 · 같은 극성 척력';
    if (g.level) {
      ctx.fillText(g.level.name, 16, 56);
      ctx.fillText(g.level.hint, 16, 74);
      ctx.fillText(ruleText, 16, 92);
    } else {
      ctx.fillText(ruleText, 16, 56);
    }

    if (g.combo >= 2) this.label(`COMBO ×${g.combo}`, C.WORLD_W / 2, 150, 30, '#ffffff');
    if (g.tool === 'pulse') this.label('펄스 모드 — 탭한 위치에 자성 펄스', C.WORLD_W / 2, C.WORLD_H - 14, 13, '#c38bff');
  }

  drawOverlay(g) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5,8,16,0.72)';
    ctx.fillRect(0, 0, C.WORLD_W, C.WORLD_H);
    let title, sub;
    if (g.status === 'clear') {
      const last = g.levelIndex === LEVELS.length - 1;
      title = last ? '모든 퍼즐 클리어!' : 'STAGE CLEAR';
      sub = last ? '탭하여 처음부터' : '탭하여 다음 레벨';
    } else if (g.status === 'fail') {
      title = '실패';
      sub = '탭하여 다시 시도';
    } else {
      title = 'GAME OVER';
      sub = '탭하여 재시작';
    }
    this.label(title, C.WORLD_W / 2, C.WORLD_H / 2 - 40, 40, '#ffffff', false);
    this.label(`점수 ${g.score} · 최대 콤보 ${g.maxCombo}`, C.WORLD_W / 2, C.WORLD_H / 2 + 10, 18, '#ffd23f', false);
    this.label(sub, C.WORLD_W / 2, C.WORLD_H / 2 + 50, 16, '#9aa4b8', false);
  }
}

// 배경: 천천히 흐르는 자기장 선 + 큰 사건마다 그 색으로 번지는 맥동
import Phaser from 'phaser';
import { reduced } from './ui';

export class Backdrop {
  private bg: Phaser.GameObjects.Image;
  private lines: Phaser.GameObjects.Graphics;
  private glow: Phaser.GameObjects.Image;
  private w = 0; private h = 0; private t = 0;
  pulseA = 0;

  constructor(scene: Phaser.Scene) {
    this.bg = scene.add.image(0, 0, 'bg-radial').setOrigin(0).setDepth(-10);
    this.lines = scene.add.graphics().setDepth(-9);
    this.glow = scene.add.image(0, 0, 'light_02').setDepth(-8).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  }

  resize(vw: number, vh: number) {
    this.w = vw; this.h = vh;
    this.bg.setDisplaySize(vw, vh);
    this.glow.setPosition(vw / 2, vh * 0.45).setDisplaySize(Math.max(vw, vh) * 1.6, Math.max(vw, vh) * 1.6);
  }

  pulse(color: number, a: number) {
    this.glow.setTint(color);
    this.pulseA = Math.max(this.pulseA, a);
  }

  update(dtMs: number) {
    this.t += reduced() ? 0 : dtMs / 1000;
    const { w, h, t } = this, g = this.lines;
    g.clear();
    const LINES = 18;
    for (let k = 0; k < LINES; k++) {
      const base = (k + 0.5) / LINES * h, amp = h * (0.03 + 0.025 * Math.sin(k * 1.7));
      g.lineStyle(2, k % 3 === 0 ? 0xef5a68 : k % 3 === 1 ? 0x5b8fe0 : 0x9678ff, k % 3 === 2 ? 0.09 : 0.13);
      g.beginPath();
      for (let x = -10; x <= w + 10; x += 16) {
        const y = base + Math.sin(x / w * 5 + t * 0.35 + k * 0.8) * amp + Math.sin(x / w * 11 - t * 0.2 + k) * amp * 0.35;
        if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokePath();
    }
    this.pulseA *= Math.pow(0.08, dtMs / 1000);
    this.glow.setAlpha(this.pulseA * 0.6);
  }
}

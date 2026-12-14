// 배경: 종이 결, 옅은 모눈, 천천히 흔들리는 자기력선 두 줄. 큰 사건 때 색이 잠깐 번진다
import Phaser from 'phaser';
import { reduced, lowSpec, C } from './ui';
import { ensurePaper, ensureGridTile } from './textures';

export class Backdrop {
  private paper: Phaser.GameObjects.TileSprite;
  private grid: Phaser.GameObjects.TileSprite; // 1.9.0: 선을 매 프레임 그리던 Graphics 대신 40px 모눈 한 칸을 깐다
  private marks: Phaser.GameObjects.Graphics; // 인쇄물 네 모서리 재단선(crop marks)
  private lines: Phaser.GameObjects.Graphics;
  private wash: Phaser.GameObjects.Rectangle;
  private w = 0; private h = 0; private t = 0; private drawnAt = -1;
  pulseA = 0;

  constructor(scene: Phaser.Scene) {
    this.paper = scene.add.tileSprite(0, 0, 16, 16, ensurePaper(scene, C.paper)).setOrigin(0).setDepth(-10);
    this.grid = scene.add.tileSprite(0, 0, 16, 16, ensureGridTile(scene, C.grid)).setOrigin(0).setAlpha(0.065).setDepth(-9);
    this.marks = scene.add.graphics().setDepth(-9);
    this.lines = scene.add.graphics().setDepth(-9);
    this.wash = scene.add.rectangle(0, 0, 16, 16, C.yellow, 0).setOrigin(0).setDepth(-8);
  }

  resize(vw: number, vh: number) {
    this.w = vw; this.h = vh;
    this.paper.setSize(vw, vh);
    this.wash.setSize(vw, vh);
    this.grid.setSize(vw, vh);
    this.drawMarks(vw, vh);
    this.drawnAt = -1;
  }

  private drawMarks(vw: number, vh: number) {
    const g = this.marks.clear();
    const m = 16, len = 18;
    g.lineStyle(2, C.grid, 0.18);
    // 4모서리 인쇄 재단선
    g.lineBetween(m, m + len, m, m).lineBetween(m, m, m + len, m);
    g.lineBetween(vw - m - len, m, vw - m, m).lineBetween(vw - m, m, vw - m, m + len);
    g.lineBetween(m, vh - m - len, m, vh - m).lineBetween(m, vh - m, m + len, vh - m);
    g.lineBetween(vw - m - len, vh - m, vw - m, vh - m).lineBetween(vw - m, vh - m - len, vw - m, vh - m);
  }

  pulse(color: number, a: number) {
    this.wash.fillColor = color;
    this.pulseA = Math.max(this.pulseA, a);
  }

  update(dtMs: number) {
    this.t += reduced() || lowSpec() ? 0 : dtMs / 1000;
    this.pulseA *= Math.pow(0.05, dtMs / 1000);
    this.wash.setAlpha(this.pulseA * 0.18);
    // 자기력선은 30fps 로만 다시 그린다 (멈춰 있으면 그리지 않음)
    if (this.drawnAt >= 0 && this.t - this.drawnAt < (this.t === this.drawnAt ? 1 : 1 / 30)) return;
    this.drawnAt = this.t;
    const { w, h, t } = this, g = this.lines;
    g.clear();
    // N(빨강)·S(파랑) 자기력선
    [[C.red, 0.3, 0], [C.blue, 0.72, 2.1]].forEach(([col, yk, ph]) => {
      g.lineStyle(3, col, 0.16);
      g.beginPath();
      for (let x = -10; x <= w + 10; x += 20) {
        const y = h * yk + Math.sin(x / w * 4 + t * 0.25 + ph) * h * 0.05;
        if (x < 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.strokePath();
    });
  }
}

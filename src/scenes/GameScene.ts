// 게임 화면: 점수 계산대 → 8x8 보드 → 트레이 → 카드 손패.
// 규칙은 MagnetGame(logic.ts)이 맡고, 이 씬은 Fx 인터페이스를 구현해 그리기·소리·입력·메뉴를 맡는다.
import Phaser from 'phaser';
import { MagnetGame, GOLD_HEX, type Fx, type Block, type Piece, type BannerKind, type SoundName, type Mode } from '../logic';
import { N, CARD_INFO, CARD_COLORS, HAND_MAX, DAILY_PIECES } from '../data';
import { skinById, hexToInt } from '../skins';
import { ensureSkin, blockKey, CELL_IN_TEX } from '../textures';
import { profile, save, addCoins, dailyToday } from '../save';
import { audio } from '../audio';
import { ads } from '../monetization';
import { ECONOMY } from '../config';
import { hashSeed, todayKey } from '../rng';
import { ACHIEVEMENTS, checkAchievements, ctxFrom } from '../achievements';
import { Backdrop } from '../backdrop';
import { openSettings } from '../settings';
import { Tutorial } from '../tutorial';
import { DW, C, FONT, BODY, text, button, modal, toast, roundRect, reduced, fmt, easeOut, setupView } from '../ui';

// 레이아웃 (설계 좌표 720x1280 안)
const BX = 50, BY = 300, BS = 620, PAD = 11, CS = (BS - PAD * 2) / N;
const TX = 50, TY = 935, TW = 620, TH = 165;
const HAND_Y = 1200, CARD_SC = 0.51;

interface Particle { img: Phaser.GameObjects.Image; vx: number; vy: number; life: number; max: number; vr: number; spark: boolean; gravity: number; fade: boolean }
interface Ring { img: Phaser.GameObjects.Image; t: number; max: number; r: number }
interface Float { obj: Phaser.GameObjects.Text; t: number; rot: number; x: number; y: number }
interface Tw { t: number; ms: number; fn: (p: number) => void; resolve: () => void }
interface Drag { id: number; slot: number; piece: Piece; x: number; y: number; lift: number; vx: number; tilt: number; grow: number; view: Phaser.GameObjects.Container }
interface BlockView { c: Phaser.GameObjects.Container; base: Phaser.GameObjects.Image; needle: Phaser.GameObjects.Image; pole: Phaser.GameObjects.Image; flash: Phaser.GameObjects.Image; key: string; seen: boolean }
interface CardView { c: Phaser.GameObjects.Container; shine: Phaser.GameObjects.Image; baseX: number; hover: boolean; i: number }

export interface GameStartData { mode?: Mode }

export class GameScene extends Phaser.Scene implements Fx {
  g!: MagnetGame;
  mode: Mode = 'normal';
  root!: Phaser.GameObjects.Container;
  private backdrop!: Backdrop;
  private boardC!: Phaser.GameObjects.Container;
  private preview!: Phaser.GameObjects.Graphics;
  private blockLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private textLayer!: Phaser.GameObjects.Container;
  private flashRect!: Phaser.GameObjects.Graphics;
  private views = new Map<Block, BlockView>();
  private trayC!: Phaser.GameObjects.Container;
  private trayViews: (Phaser.GameObjects.Container | null)[] = [null, null, null];
  private trayRefs: (Piece | null)[] = [null, null, null];
  private handC!: Phaser.GameObjects.Container;
  private handTitle!: Phaser.GameObjects.Text;
  private cards: CardView[] = [];
  private selectPanel!: Phaser.GameObjects.Container;
  private selectMsg!: Phaser.GameObjects.Text;
  private axisBtns: Phaser.GameObjects.Container[] = [];
  private dragLayer!: Phaser.GameObjects.Container;
  private drag: Drag | null = null;
  private trayHover = -1;
  // HUD
  private scoreText!: Phaser.GameObjects.Text;
  private scoreLabel!: Phaser.GameObjects.Text;
  private bestText!: Phaser.GameObjects.Text;
  private modeText!: Phaser.GameObjects.Text;
  private tBase!: Phaser.GameObjects.Container; private tBaseText!: Phaser.GameObjects.Text;
  private tMult!: Phaser.GameObjects.Container; private tMultText!: Phaser.GameObjects.Text;
  private tLabel!: Phaser.GameObjects.Text;
  private tFire!: Phaser.GameObjects.Image;
  private chips!: Phaser.GameObjects.Container;
  // 연출 상태
  private tweensQ: Tw[] = [];
  private uiAnims: Tw[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private floats: Float[] = [];
  private trauma = 0; private freezeUntil = 0; private punchA = 0; private boardFlash = 0;
  private tallyQ: { base: number; mul: number; label: string }[] = [];
  private tallyRunning = false;
  shownScore = 0;
  private clock = 0;
  paused = false;
  private skinId = 'classic';
  private committed = MagnetGameStatsZero();
  private tutorial: Tutorial | null = null;
  private overModal: ReturnType<typeof modal> | null = null;

  constructor() { super('Game'); }

  init(data: GameStartData) {
    this.mode = data.mode ?? 'normal';
  }

  create() {
    this.views.clear();
    this.cards = [];
    this.trayViews = [null, null, null];
    this.trayRefs = [null, null, null];
    this.particles = []; this.rings = []; this.floats = []; this.tweensQ = []; this.uiAnims = [];
    this.drag = null; this.paused = false; this.overModal = null; this.tallyQ = []; this.tallyRunning = false;
    this.skinId = profile.skin;
    ensureSkin(this, this.skinId);
    this.g = new MagnetGame(this);
    this.backdrop = new Backdrop(this);
    this.root = this.add.container(0, 0);
    this.buildHud();
    this.buildBoard();
    this.buildTray();
    this.buildHand();
    this.buildSelectPanel();
    this.dragLayer = this.add.container(0, 0);
    this.root.add(this.dragLayer);
    setupView(this, (ox, oy, vw, vh) => { this.root.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    this.bindInput();
    this.startRun(this.mode);
    audio.music('bgm_game');
    (window as unknown as { __mbScene?: GameScene }).__mbScene = this;
    this.events.once('shutdown', () => { this.tutorial?.destroy(); this.tutorial = null; });
  }

  startRun(mode: Mode) {
    this.mode = mode;
    this.overModal?.close();
    this.overModal = null;
    for (const v of this.views.values()) v.c.destroy();
    this.views.clear();
    const seed = mode === 'daily' ? hashSeed('magnet-blast:' + todayKey()) : undefined;
    const best = mode === 'daily' ? dailyToday().best : profile.best;
    this.g.newGame(mode, best, seed);
    this.committed = MagnetGameStatsZero();
    this.tweensQ.length = 0; // 이전 판에서 기다리던 연출은 버린다
    this.shownScore = 0;
    this.scoreText.setText('0');
    this.scoreLabel.x = this.scoreText.x + this.scoreText.width + 18;
    this.tallyQ.length = 0;
    this.setTallyIdle(true);
    this.tBaseText.setText('0'); this.tMultText.setText('×1');
    this.tLabel.setText(mode === 'daily' ? `오늘의 챌린지: 블록 ${DAILY_PIECES}개로 최고 점수` : '블록을 끌어다 놓으세요');
    this.modeText.setText(mode === 'daily' ? `데일리 챌린지 · ${todayKey()}` : mode === 'tutorial' ? '튜토리얼' : '마그넷 블라스트');
    this.tutorial?.destroy();
    this.tutorial = mode === 'tutorial' ? new Tutorial(this) : null;
    this.statsChanged();
    this.handChanged();
  }

  // =================================================================== 레이아웃 구성
  private buildHud() {
    const r = this.root;
    const pause = button(this, 56, 52, 76, 68, '', () => this.openPause(), { color: C.line, textColor: '#ffffff', icon: 'k-pause', iconOnly: true }).setName('pause');
    r.add(pause);
    this.modeText = text(this, DW / 2, 40, '', 22, C.dim);
    r.add(this.modeText);
    r.add(text(this, 684, 30, 'BEST', 16, C.dim, { origin: [1, 0.5] }));
    this.bestText = text(this, 684, 62, '0', 32, '#ffc83d', { origin: [1, 0.5] });
    r.add(this.bestText);
    this.scoreText = text(this, 36, 140, '0', 84, '#ffffff', { origin: [0, 0.5], shadow: true });
    this.scoreLabel = text(this, 60, 156, 'SCORE', 20, C.dim, { origin: [0, 0.5] });
    r.add([this.scoreText, this.scoreLabel]);
    // 점수 계산대: [기본 점수] × [배율]
    const box = (x: number, w: number, color: number) => {
      const c = this.add.container(x + w / 2, 222);
      const g = this.add.graphics();
      roundRect(g, -w / 2, -31 + 6, w, 62, 14, 0x000000, 0.45);
      roundRect(g, -w / 2, -31, w, 62, 14, color);
      g.fillStyle(0xffffff, 0.22).fillRoundedRect(-w / 2 + 6, -27, w - 12, 12, 6);
      const t = text(this, w / 2 - 16, 0, '0', 44, '#ffffff', { origin: [1, 0.5] });
      c.add([g, t]);
      return [c, t] as const;
    };
    this.tFire = this.add.image(250, 196, 'flare_01').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff8a1a).setAlpha(0).setDisplaySize(460, 120);
    r.add(this.tFire);
    [this.tBase, this.tBaseText] = box(36, 200, C.chip);
    [this.tMult, this.tMultText] = box(278, 130, C.mult);
    r.add([this.tBase, text(this, 257, 222, '×', 40, '#ff3d55'), this.tMult]);
    this.tLabel = text(this, 684, 222, '', 20, C.dim, { origin: [1, 0.5], font: BODY, bold: true, wrap: 250, align: 'right' });
    r.add(this.tLabel);
    this.chips = this.add.container(36, 274);
    r.add(this.chips);
  }

  private buildBoard() {
    this.boardC = this.add.container(BX + BS / 2, BY + BS / 2);
    this.root.add(this.boardC);
    const bg = this.add.graphics();
    roundRect(bg, -BS / 2, -BS / 2 + 8, BS, BS, 24, 0x000000, 0.35);
    roundRect(bg, -BS / 2, -BS / 2, BS, BS, 24, 0x0e1026, 0.94);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      bg.fillStyle((x + y) % 2 ? 0x1a1f42 : 0x1d2349);
      bg.fillRoundedRect(this.cellX(x) + 2, this.cellY(y) + 2, CS - 4, CS - 4, CS * 0.14);
    }
    this.preview = this.add.graphics();
    this.blockLayer = this.add.container(0, 0);
    this.flashRect = this.add.graphics();
    this.flashRect.fillStyle(0xffffff).fillRoundedRect(-BS / 2, -BS / 2, BS, BS, 24).setAlpha(0);
    this.fxLayer = this.add.container(0, 0);
    this.textLayer = this.add.container(0, 0);
    this.boardC.add([bg, this.preview, this.blockLayer, this.flashRect, this.fxLayer, this.textLayer]);
  }

  private buildTray() {
    this.trayC = this.add.container(TX, TY);
    const g = this.add.graphics();
    roundRect(g, 0, 0, TW, TH, 22, 0x141833, 0.92);
    g.lineStyle(2, C.line, 0.8).strokeRoundedRect(0, 0, TW, TH, 22);
    this.trayC.add(g);
    this.root.add(this.trayC);
  }

  private buildHand() {
    this.handTitle = text(this, 52, 1118, '', 18, C.dim, { origin: [0, 0.5], font: BODY, bold: true });
    this.handC = this.add.container(0, 0);
    this.root.add([this.handTitle, this.handC]);
  }

  private buildSelectPanel() {
    const c = this.add.container(TX + TW / 2, TY + TH / 2).setVisible(false);
    const g = this.add.graphics();
    roundRect(g, -TW / 2, -TH / 2, TW, TH, 22, 0x151935, 0.97);
    g.lineStyle(3, C.gold).strokeRoundedRect(-TW / 2, -TH / 2, TW, TH, 22);
    // 패널 뒤 트레이를 누르지 못하게 막는다
    const blocker = this.add.zone(0, 0, TW, TH).setInteractive();
    this.selectMsg = text(this, 0, -38, '', 24, '#ffffff', { font: BODY, bold: true, wrap: TW - 40 });
    const row = button(this, -200, 34, 170, 62, '가로줄', () => this.g.setSelectAxis('row'), { color: C.gold, size: 24 }).setName('axisRow');
    const col = button(this, -10, 34, 170, 62, '세로줄', () => this.g.setSelectAxis('col'), { color: C.gold, size: 24 }).setName('axisCol');
    const cancel = button(this, 190, 34, 150, 62, '취소', () => this.g.cancelSelect(), { color: C.line, textColor: '#ffffff', size: 24, sound: 'back' }).setName('selectCancel');
    this.axisBtns = [row, col];
    c.add([blocker, g, this.selectMsg, row, col, cancel]);
    this.selectPanel = c;
    this.root.add(c);
  }

  // rows: 8개 문자열. '.' 빈칸, '#' 일반(0번 색), 'B' 일반(4번 색), 'G' 황금, '0'~'7' 회전 자석(N극 방향), 'n'/'s' 고정 극
  setBoardRows(rows: string[]) {
    const g = this.g;
    const make = (ch: string) => (ch === '.' ? null : ch === 'G' ? g.newBlock(-1, true, null)
      : ch === '#' ? g.newBlock(0, false, null) : ch === 'B' ? g.newBlock(4, false, null)
        : ch === 'n' || ch === 's' ? g.newBlock(2, false, null, ch.toUpperCase() as 'N' | 'S') : g.newBlock(4, false, Number(ch)));
    g.board = rows.map((r) => [...r].map(make));
  }
  // specs[i]: i번 블록의 칸별 { d, fixed } (생략하면 일반 블록)
  setTrayKeys(keys: (string | null)[], specs: Partial<Piece['cells'][number]>[][] = []) {
    const g = this.g;
    g.tray = keys.map((k, i) => {
      if (!k) return null;
      const p = g.makePiece(k, { magnets: false });
      (specs[i] || []).forEach((sp, j) => Object.assign(p.cells[j], sp));
      return p;
    });
  }
  // 설계 좌표 → 페이지(CSS 픽셀) 좌표 (테스트용)
  toPage(x: number, y: number) {
    const r = this.game.canvas.getBoundingClientRect(), k = r.width / this.scale.width * this.cameras.main.zoom;
    return { x: r.left + (this.root.x + x) * k, y: r.top + (this.root.y + y) * k };
  }
  cellCenter(x: number, y: number) { return this.toPage(BX + PAD + (x + 0.5) * CS, BY + PAD + (y + 0.5) * CS); }
  slotCenter(i: number) { return this.toPage(TX + (TW / 3) * (i + 0.5), TY + TH / 2); }
  dropPoint(i: number, gx: number, gy: number, touch = false) {
    const p = this.g.tray[i]!;
    return this.toPage(BX + PAD + (gx + p.w / 2) * CS, BY + PAD + (gy + p.h / 2) * CS + (touch ? CS * 1.6 : 0));
  }
  cardCenter(i: number) { const cv = this.cards[i]; return cv ? this.toPage(cv.baseX, HAND_Y) : null; }
  get animating() { return this.tweensQ.length; }
  get tallyText() { return this.tLabel.text; }
  get boardRect() { return { x: BX, y: BY, s: BS, pad: PAD, cs: CS }; }

  cellX(x: number) { return -BS / 2 + PAD + x * CS; }
  cellY(y: number) { return -BS / 2 + PAD + y * CS; }
  // 칸 좌표(실수) → 보드 컨테이너 안 좌표
  private bx(cx: number) { return -BS / 2 + PAD + cx * CS; }
  private by(cy: number) { return -BS / 2 + PAD + cy * CS; }

  // =================================================================== 입력
  private local(p: Phaser.Input.Pointer) { return { x: p.worldX - this.root.x, y: p.worldY - this.root.y }; }
  private inTray(x: number, y: number) { return x >= TX && x <= TX + TW && y >= TY && y <= TY + TH; }
  private traySlotAt(x: number) { return Phaser.Math.Clamp(Math.floor((x - TX) / (TW / 3)), 0, 2); }

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.paused || this.overModal) return;
      const { x, y } = this.local(p);
      const g = this.g;
      if (g.selectMode) {
        const cx = Math.floor((x - BX - PAD) / CS), cy = Math.floor((y - BY - PAD) / CS);
        if (cx >= 0 && cy >= 0 && cx < N && cy < N) g.selectAt(cx, cy);
        return;
      }
      // 턴 처리 중에도 블록은 집어 들 수 있다 (놓는 건 canPlaceNow 일 때만)
      if (g.over || this.drag || !this.inTray(x, y)) return;
      const slot = this.traySlotAt(x);
      const piece = g.tray[slot];
      if (!piece || (this.tutorial && !this.tutorial.allowSlot(slot))) return;
      this.drag = { id: p.id, slot, piece, x, y, lift: p.wasTouch ? CS * 1.6 : 0, vx: 0, tilt: 0, grow: 0, view: this.pieceView(piece, CS, true) };
      this.dragLayer.add(this.drag.view);
      audio.play('pick');
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const { x, y } = this.local(p);
      if (this.drag && p.id === this.drag.id) {
        this.drag.vx = this.drag.vx * 0.6 + (x - this.drag.x) * 0.4;
        this.drag.x = x; this.drag.y = y;
      } else if (!this.drag && !p.wasTouch) {
        this.trayHover = this.inTray(x, y) ? this.traySlotAt(x) : -1;
      }
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (!this.drag || p.id !== this.drag.id) return;
      const d = this.drag;
      this.drag = null;
      d.view.destroy();
      const { gx, gy } = this.dropCell(d);
      if (!this.paused && this.g.canPlaceNow() && this.g.fits(d.piece, gx, gy) && (!this.tutorial || this.tutorial.allowDrop(d.slot, gx, gy))) this.g.placePiece(d.slot, gx, gy);
      else audio.play('back');
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    this.input.keyboard?.on('keydown-ESC', () => { if (!this.overModal) this.openPause(); });
    this.game.events.on('blur', this.autoPause, this);
    this.events.once('shutdown', () => this.game.events.off('blur', this.autoPause, this));
  }

  private autoPause() { if (!this.paused && !this.overModal && this.mode !== 'tutorial') this.openPause(); }

  // 드래그 중 블록 좌상단 → 보드 칸 좌표
  private dropCell(d: Drag) {
    const left = d.x - (d.piece.w * CS) / 2, top = d.y - (d.piece.h * CS) / 2 - d.lift;
    return { gx: Math.round((left - BX - PAD) / CS), gy: Math.round((top - BY - PAD) / CS) };
  }

  // =================================================================== Fx 구현 (logic.ts → 화면)
  tween(ms: number, fn: (p: number) => void) { return new Promise<void>((resolve) => this.tweensQ.push({ t: 0, ms, fn, resolve })); }
  private uiAnim(ms: number, fn: (p: number) => void) { return new Promise<void>((resolve) => this.uiAnims.push({ t: 0, ms, fn, resolve })); }
  play(name: SoundName, a?: number, b?: number) { audio.play(name, a, b); }
  blockColor(color: number, gold: boolean) { return gold ? GOLD_HEX : hexToInt(skinById(this.skinId).colors[color] ?? '#ffffff'); }

  // 파편: 회전하는 사각 조각 + 짧은 불티(spark). 600개 상한
  burst(cx: number, cy: number, colors: number[], count: number, speed = 1) {
    if (reduced()) count = Math.ceil(count / 3);
    const px = this.bx(cx), py = this.by(cy);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = (120 + Math.random() * 450) * speed;
      const spark = i % 4 === 0;
      const img = this.add.image(px, py, spark ? 'trace_01' : 'shard').setTint(colors[i % colors.length]);
      if (spark) img.setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(26, 6);
      else { const s = 5 + Math.random() * 9; img.setDisplaySize(s, s); }
      this.fxLayer.add(img);
      this.particles.push({ img, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0, max: spark ? 0.3 + Math.random() * 0.25 : 0.5 + Math.random() * 0.6, vr: (Math.random() - 0.5) * 18, spark, gravity: 930, fade: true });
    }
    while (this.particles.length > 600) this.particles.shift()!.img.destroy();
  }
  ring(cx: number, cy: number, r: number, color: number) {
    const img = this.add.image(this.bx(cx), this.by(cy), 'circle_05').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0);
    this.fxLayer.add(img);
    this.rings.push({ img, t: 0, max: 0.45, r: (r * CS * 2.4) / 128 });
  }
  explosion(cx: number, cy: number) {
    const px = this.bx(cx), py = this.by(cy);
    const flare = this.add.image(px, py, 'light_02').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd27a).setDisplaySize(CS * 6, CS * 6);
    this.fxLayer.add(flare);
    this.tweens.add({ targets: flare, alpha: 0, scale: flare.scale * 1.4, duration: 380, ease: 'Cubic.Out', onComplete: () => flare.destroy() });
    const star = this.add.image(px, py, 'star_06').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffffff).setDisplaySize(CS * 3.5, CS * 3.5);
    this.fxLayer.add(star);
    this.tweens.add({ targets: star, alpha: 0, angle: 45, duration: 300, onComplete: () => star.destroy() });
    const puffs = reduced() ? 2 : 6;
    for (let i = 0; i < puffs; i++) {
      const a = Math.random() * Math.PI * 2;
      const img = this.add.image(px, py, 'smoke_04').setTint(0x6a6f99).setAlpha(0.55).setDisplaySize(CS * 1.6, CS * 1.6).setAngle(Math.random() * 360);
      this.fxLayer.addAt(img, 0);
      this.particles.push({ img, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 - 40, life: 0, max: 0.9, vr: (Math.random() - 0.5) * 2, spark: false, gravity: -40, fade: true });
    }
  }
  floatText(cx: number, cy: number, str: string, color: number, size: number) {
    const t = text(this, this.bx(cx), this.by(cy), str, size, '#' + color.toString(16).padStart(6, '0'), { stroke: '#0a081e', strokeW: Math.max(4, size * 0.16) });
    this.textLayer.add(t);
    this.floats.push({ obj: t, t: 0, rot: (Math.random() - 0.5) * 0.3, x: t.x, y: t.y });
  }
  // 배너: 글자마다 튀어 들어와 출렁인 뒤 떠오르며 사라진다
  banner(str: string, kind: BannerKind = '') {
    const c = this.add.container(0, -BS / 2 + BS * 0.42);
    this.textLayer.add(c);
    if (kind === 'info') {
      const t = text(this, 0, 0, str, 28, '#ffffff', { font: BODY, bold: true });
      const g = this.add.graphics();
      roundRect(g, -t.width / 2 - 20, -t.height / 2 - 8, t.width + 40, t.height + 16, 14, 0x0a0c1e, 0.9);
      c.add([g, t]);
    } else {
      const size = kind === 'overload' ? 64 : 56;
      const color = kind === 'overload' ? '#ffc83d' : kind === 'combo' ? '#d9c8ff' : kind === 'red' ? '#ff8c9b' : '#ffffff';
      const letters = [...str].map((ch) => text(this, 0, 0, ch, size, color, { stroke: '#0a081e', strokeW: 8, shadow: true }));
      const total = letters.reduce((s, l) => s + l.width - 4, 0);
      let x = -total / 2;
      letters.forEach((l, i) => {
        l.x = x + (l.width - 4) / 2;
        x += l.width - 4;
        c.add(l);
        if (!reduced()) {
          l.setScale(0.2).setAngle(-25).setAlpha(0).y = 18;
          this.tweens.add({ targets: l, scale: 1, angle: 0, alpha: 1, y: 0, delay: i * 35, duration: 420, ease: 'Back.Out' });
          this.tweens.add({ targets: l, y: -5, delay: i * 35 + 420, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
        }
      });
      const maxW = BS + 60;
      if (total > maxW) c.setScale(maxW / total);
    }
    const s0 = c.scale;
    const done = () => { this.tweens.killTweensOf(c.list); c.destroy(); };
    if (reduced()) {
      this.tweens.add({ targets: c, alpha: 0, delay: 1000, duration: 350, onComplete: done });
    } else {
      c.setScale(s0 * 0.5).setAlpha(0);
      this.tweens.chain({ targets: c, tweens: [
        { scale: s0 * 1.1, alpha: 1, angle: -2, duration: 190, ease: 'Cubic.Out' },
        { scale: s0, angle: 0, duration: 160 },
        { y: c.y - 16, duration: 730 },
        { y: c.y - 60, alpha: 0, scale: s0 * 0.92, duration: 270 },
      ], onComplete: done });
    }
  }
  // 트라우마: 사건이 쌓일수록 흔들림이 제곱으로 커진다 (회전 포함)
  shake(a: number) { if (!reduced()) this.trauma = Math.min(1, this.trauma + a / 18); }
  // 히트스톱: 큰 타격 순간 애니메이션을 아주 잠깐 멈춰 '쾅' 하는 무게를 만든다
  hitstop(ms: number) { if (!reduced()) this.freezeUntil = Math.max(this.freezeUntil, performance.now() + ms); }
  flash(a: number) { this.boardFlash = Math.max(this.boardFlash, reduced() ? a * 0.3 : a); }
  punch(a: number) { if (!reduced()) this.punchA = Math.max(this.punchA, a); }
  pulse(color: number, a: number) { this.backdrop.pulse(color, a); }
  buzz(heavy = false) { audio.buzz(heavy); }

  // ---- 점수 계산대 (게임 진행과 별개로 순서대로 재생) ----
  tally(base: number, mul: number, label: string) {
    this.tallyQ.push({ base, mul, label });
    if (!this.tallyRunning) this.runTally();
  }
  private setTallyIdle(idle: boolean) {
    const a = idle ? 0.45 : 1;
    this.tBase.setAlpha(a); this.tMult.setAlpha(a);
  }
  private slam(target: Phaser.GameObjects.Container, big: boolean) {
    if (reduced()) return;
    this.tweens.killTweensOf(target);
    target.setScale(big ? 1.55 : 1.25).setAngle(big ? -6 : 3);
    this.tweens.add({ targets: target, scale: 1, angle: 0, duration: 320, ease: 'Back.Out' });
  }
  private async runTally() {
    this.tallyRunning = true;
    while (this.tallyQ.length) {
      const t = this.tallyQ.shift()!;
      const fast = this.tallyQ.length > 1 ? 0.45 : 1; // 연쇄가 밀리면 빠르게 넘긴다
      this.setTallyIdle(false);
      this.tLabel.setText(t.label);
      this.tMultText.setText('×' + Math.round(t.mul * 10) / 10);
      this.slam(this.tMult, true);
      audio.slam(t.mul);
      let lastTick = -1;
      await this.uiAnim(320 * fast, (p) => {
        this.tBaseText.setText(fmt(t.base * easeOut(p)));
        const step = Math.floor(p * 8);
        if (step !== lastTick) { lastTick = step; audio.count(step); }
      });
      this.tBaseText.setText(fmt(t.base));
      const total = t.base * t.mul;
      this.tFire.setAlpha(total >= 1000 ? 1 : 0);
      if (total >= 300) { this.slam(this.tBase, false); this.slam(this.tMult, false); }
      await this.uiAnim(260 * fast, () => {});
    }
    await this.uiAnim(500, () => {});
    if (!this.tallyQ.length) {
      this.setTallyIdle(true);
      this.tFire.setAlpha(0);
      this.tallyRunning = false;
    } else this.runTally();
  }

  statsChanged() {
    const g = this.g;
    this.bestText.setText(fmt(g.best));
    this.chips.removeAll(true);
    const chips: [string, number, string][] = [[`자석 확률 ${Math.round(g.magnetChance() * 100)}%`, 0x151935, C.dim]];
    if (g.mode === 'daily') chips.push([`남은 블록 ${Math.max(0, g.piecesLeft)}`, C.chip, '#ffffff']);
    if (g.mult > 1) chips.push([`×${g.mult} 점수 · ${g.multTurns}턴`, C.gold, '#1a1300']);
    if (g.combo >= 2) chips.push([`${g.combo}x COMBO`, C.purple, '#ffffff']);
    let x = 0;
    for (const [label, bg, fg] of chips) {
      const t = text(this, x + 14, 0, label, 18, fg, { origin: [0, 0.5], font: BODY, bold: true });
      const w = t.width + 28;
      const gr = this.add.graphics();
      roundRect(gr, x, -16, w, 32, 16, bg, 0.9);
      if (bg === 0x151935) gr.lineStyle(2, C.line).strokeRoundedRect(x, -16, w, 32, 16);
      this.chips.add([gr, t]);
      x += w + 10;
    }
  }

  // ---- 손패 ----
  handChanged(newIndex = -1) {
    const g = this.g;
    this.handTitle.setText(`파워 카드 ${g.hand.length}/${HAND_MAX}`);
    // 칸·줄 선택 패널
    const s = g.selectMode;
    this.selectPanel.setVisible(!!s);
    if (s) {
      const msgs: Record<string, string> = {
        bomb: `지울 줄 2개를 보드에서 탭하세요 (${s.lines.length}/2)`,
        cross: '십자 폭탄: 가로·세로줄을 함께 지울 칸을 탭하세요',
        hammer: '망치: 부술 블록을 탭하세요',
        color: '컬러 폭탄: 지울 색의 블록을 탭하세요',
      };
      this.selectMsg.setText(msgs[s.type] ?? '');
      const lines = s.kind === 'lines';
      this.axisBtns.forEach((b, i) => {
        b.setVisible(lines);
        b.setAlpha((i === 0) === (s.axis === 'row') ? 1 : 0.5);
      });
    }
    // 같은 손패면 활성 상태만 갱신
    const sig = g.hand.join(',');
    const disabled = g.busy || g.over || !!g.selectMode || this.paused;
    if (this.handC.getData('sig') === sig && newIndex < 0) {
      for (const cv of this.cards) cv.c.setAlpha(disabled ? 0.5 : 1);
      return;
    }
    this.handC.setData('sig', sig);
    this.handC.removeAll(true);
    this.cards = [];
    if (!g.hand.length) {
      this.handC.add(text(this, DW / 2, HAND_Y, '줄을 지우거나 콤보를 이어 카드를 모으세요', 20, C.dim, { font: BODY, bold: true }));
      return;
    }
    const n = g.hand.length, gap = 112;
    g.hand.forEach((type, i) => {
      const info = CARD_INFO[type];
      const x = DW / 2 + (i - (n - 1) / 2) * gap;
      const c = this.add.container(x, HAND_Y);
      const face = this.add.image(0, 0, `card-${info.color}`).setScale(CARD_SC);
      const ink = info.color === 'black' ? 0x16161c : CARD_COLORS[info.color];
      const icon = this.add.image(0, -8, info.icon).setDisplaySize(50, 50).setTint(ink);
      const corner = text(this, -28, -46, info.corner, 22, '#ffffff', { stroke: '#00000055', strokeW: 3 });
      const name = text(this, 0, 44, info.short, 15, '#ffffff', { font: BODY, bold: true, stroke: '#00000088', strokeW: 3 });
      const shine = this.add.image(0, 0, 'card-shine').setScale(CARD_SC).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
      c.add([face, icon, corner, name, shine]);
      c.setSize(92, 130).setInteractive({ useHandCursor: true });
      c.setData('type', type);
      const cv: CardView = { c, shine, baseX: x, hover: false, i };
      c.on('pointerover', () => { cv.hover = true; });
      c.on('pointerout', () => { cv.hover = false; });
      c.on('pointermove', (p: Phaser.Input.Pointer) => { cv.c.setData('u', Phaser.Math.Clamp((p.worldX - this.root.x - cv.c.x) / 92, -0.5, 0.5)); });
      c.on('pointerup', () => {
        if (this.paused || this.overModal || g.busy || g.over || g.selectMode) return;
        if (this.tutorial && !this.tutorial.allowCard()) return;
        g.useCard(cv.i);
      });
      c.setAlpha(disabled ? 0.5 : 1);
      this.handC.add(c);
      this.cards.push(cv);
      if (i === newIndex && !reduced()) {
        c.y = HAND_Y + 90; c.setAngle(25).setScale(0.4).setAlpha(0);
        this.tweens.add({ targets: c, y: HAND_Y, angle: 0, scale: 1, alpha: 1, duration: 500, ease: 'Back.Out' });
      }
    });
  }

  // 사용한 카드가 보드 쪽으로 날아오르며 회전하고 사라진다
  flyCard(i: number) {
    audio.play('whoosh');
    const cv = this.cards[i];
    if (!cv) return;
    const ghost = this.add.container(cv.c.x, cv.c.y);
    for (const ch of cv.c.list as Phaser.GameObjects.GameObject[]) {
      if (ch instanceof Phaser.GameObjects.Image) ghost.add(this.add.image(ch.x, ch.y, ch.texture.key).setScale(ch.scaleX, ch.scaleY).setTint(ch.tintTopLeft));
    }
    this.root.add(ghost);
    this.tweens.add({ targets: ghost, x: BX + BS / 2, y: BY + BS / 2, angle: Math.random() < 0.5 ? -200 : 200, scale: 1.6, alpha: 0, duration: 500, ease: 'Cubic.Out', onComplete: () => ghost.destroy() });
  }

  turnEnded() {
    this.tutorial?.onTurnEnded();
    if (this.mode === 'tutorial' || this.g.over) return;
    // 이어하기 전에 이미 프로필에 반영한 몫은 빼고 센다
    const r = this.g.runStats, c = this.committed;
    const live = { ...r, lines: r.lines - c.lines, bombs: r.bombs - c.bombs, shatter: r.shatter - c.shatter, cards: r.cards - c.cards, overloads: r.overloads - c.overloads };
    this.announce(checkAchievements(ctxFrom(live, this.g.score)));
  }

  private announce(list: typeof ACHIEVEMENTS) {
    list.forEach((a, k) => this.time.delayedCall(k * 2600, () => {
      toast(this, `업적 달성: ${a.name}`, `${a.desc} · +${a.reward} 코인`);
      audio.sample('jingle_achieve', 0.7);
    }));
  }

  // =================================================================== 게임 오버 / 이어하기
  gameOver() {
    if (this.mode === 'tutorial') return;
    const g = this.g;
    const daily = this.mode === 'daily';
    // 이번 판 기록을 프로필에 반영 (이어하기 후 다시 끝나면 늘어난 만큼만)
    const run = g.runStats, prev = this.committed;
    const t = profile.totals;
    if (!prev.counted) t.games++;
    t.lines += run.lines - prev.lines; t.bombs += run.bombs - prev.bombs; t.shatter += run.shatter - prev.shatter;
    t.cards += run.cards - prev.cards; t.overloads += run.overloads - prev.overloads;
    const coinTarget = Math.floor(g.score * ECONOMY.coinsPerScore);
    const earned = coinTarget - prev.coins;
    let bonus = 0;
    let newBest = false;
    if (daily) {
      const d = dailyToday();
      if (g.score > d.best) { d.best = g.score; newBest = g.score > 0; }
      if (!prev.counted) d.plays++;
      if (!d.rewarded) { d.rewarded = true; bonus = ECONOMY.dailyReward; this.bumpStreak(); }
    } else if (g.score > profile.best) { profile.best = g.score; newBest = true; }
    this.committed = { ...run, coins: coinTarget, counted: true };
    addCoins(earned + bonus);
    save();
    const got = checkAchievements(ctxFrom(MagnetGameStatsZero(), g.score, daily));
    this.time.delayedCall(900, () => this.announce(got));
    if (newBest) this.time.delayedCall(700, () => audio.sample('jingle_best', 0.8));
    this.showGameOver(earned + bonus, bonus, newBest);
  }

  private bumpStreak() {
    const today = todayKey();
    const y = new Date(); y.setDate(y.getDate() - 1);
    profile.streak = { last: today, count: profile.streak.last === todayKey(y) ? profile.streak.count + 1 : profile.streak.last === today ? profile.streak.count : 1 };
  }

  private showGameOver(coins: number, bonus: number, newBest: boolean) {
    const g = this.g, daily = this.mode === 'daily';
    // 광고·이어하기 버튼 수에 맞춰 창 높이를 정한다
    const showDouble = ads.rewardedAvailable() && coins > 0;
    const H = 800 + ((showDouble ? 1 : 0) + (g.revived ? 0 : 1)) * 92, T = -H / 2;
    const m = modal(this, 600, H);
    this.overModal = m;
    const b = m.box;
    const finished = daily && g.piecesLeft <= 0;
    b.add(text(this, 0, T + 70, finished ? '챌린지 완료!' : 'GAME OVER', 64, finished ? '#ffc83d' : '#ff3d55', { stroke: '#2a0710', strokeW: 8, shadow: true }));
    const big = text(this, 0, T + 160, '0', 88, '#ffffff', { shadow: true });
    b.add(big);
    b.add(text(this, 0, T + 232, newBest ? '새 최고 기록!' : `${daily ? '오늘의 최고' : '최고 기록'} ${fmt(daily ? dailyToday().best : profile.best)}`, 26, newBest ? '#ffc83d' : C.dim, { font: newBest ? FONT : BODY, bold: !newBest }).setFontSize(newBest ? 32 : 24));
    const rows: [string, number][] = [['지운 줄', g.runStats.lines], ['슈퍼 자석 폭탄', g.runStats.bombs], ['판 밖 파괴', g.runStats.shatter], ['최고 콤보', g.runStats.maxCombo], ['사용한 카드', g.runStats.cards]];
    const vals = rows.map(([label], i) => {
      const y = T + 300 + i * 44;
      b.add(text(this, -230, y, label, 24, C.dim, { origin: [0, 0.5], font: BODY, bold: true }));
      const v = text(this, 230, y, '0', 30, '#ffffff', { origin: [1, 0.5] });
      b.add(v);
      return v;
    });
    // 코인 보상
    const coinRow = this.add.container(0, T + 540);
    coinRow.add(this.add.image(-90, 0, 'gi-two-coins').setDisplaySize(44, 44).setTint(C.gold));
    const coinText = text(this, -50, 0, `+${coins}`, 40, '#ffd76a', { origin: [0, 0.5] });
    coinRow.add(coinText);
    if (bonus) coinRow.add(text(this, 0, 36, `데일리 보상 +${bonus} 포함`, 18, C.dim, { font: BODY, bold: true }));
    b.add(coinRow);
    let y = T + 630;
    // 코인 2배 (보상형 광고)
    if (showDouble) {
      const dbl = button(this, 0, y, 460, 72, '광고 보고 코인 2배', async () => {
        dbl.setEnabled(false);
        if (await ads.showRewarded('코인 2배')) {
          addCoins(coins);
          coinText.setText(`+${coins * 2}`);
          audio.sample('jingle_reward', 0.8);
          dbl.destroy();
        } else dbl.setEnabled(true);
      }, { color: C.purple, textColor: '#ffffff', icon: 'k-video', size: 26 });
      b.add(dbl);
      y += 92;
    }
    // 이어하기: 한 판에 한 번 (광고 또는 코인)
    if (!g.revived) {
      const useAd = ads.rewardedAvailable();
      const label = useAd ? '광고 보고 이어하기' : `${ECONOMY.reviveCost} 코인으로 이어하기`;
      const rv = button(this, 0, y, 460, 72, label, async () => {
        if (!useAd && profile.coins < ECONOMY.reviveCost) { audio.ui('error'); rv.setLabel('코인이 부족해요'); return; }
        rv.setEnabled(false);
        const ok = useAd ? await ads.showRewarded('이어하기') : (addCoins(-ECONOMY.reviveCost), true);
        if (!ok) { rv.setEnabled(true); return; }
        m.close();
        this.overModal = null;
        this.g.revive();
      }, { color: C.green, textColor: '#ffffff', icon: useAd ? 'k-video' : 'gi-two-coins', size: 26 });
      rv.setName('revive');
      b.add(rv);
      y += 92;
    }
    const restart = button(this, -120, H / 2 - 70, 220, 80, '다시 시작', () => { ads.afterGame(); this.startRun(this.mode); }, { size: 30 });
    restart.setName('restart');
    b.add(restart);
    b.add(button(this, 125, H / 2 - 70, 200, 80, '홈', () => { ads.afterGame(); this.scene.start('Title'); }, { color: C.line, textColor: '#ffffff', icon: 'k-home', size: 30, sound: 'back' }));
    // 점수·통계가 차례로 세어 올라간다
    (async () => {
      // 창이 먼저 닫히면(다시 시작·이어하기) 멈춘다
      await this.uiAnim(600, (p) => { if (big.scene) big.setText(fmt(g.score * easeOut(p))); });
      for (let i = 0; i < rows.length && big.scene; i++) {
        const v = rows[i][1];
        await this.uiAnim(220, (p) => { if (vals[i].scene) vals[i].setText(fmt(v * p)); });
        audio.count(3);
      }
    })();
  }

  openPause() {
    if (this.paused || this.overModal) return;
    this.paused = true;
    this.handChanged();
    const m = modal(this, 520, 640);
    m.layer.setName('pause');
    const b = m.box;
    b.add(text(this, 0, -240, '일시정지', 56, '#ffffff', { shadow: true }));
    const resume = () => { m.close(); this.paused = false; this.handChanged(); };
    b.add(button(this, 0, -120, 380, 80, '계속하기', resume, { size: 32 }).setName('resume'));
    b.add(button(this, 0, -15, 380, 76, '다시 시작', () => { m.close(); this.paused = false; this.startRun(this.mode === 'tutorial' ? 'normal' : this.mode); }, { color: C.chip, textColor: '#ffffff', size: 28 }));
    b.add(button(this, 0, 85, 380, 76, '설정', () => openSettings(this), { color: C.line, textColor: '#ffffff', icon: 'k-gear', size: 28 }));
    b.add(button(this, 0, 185, 380, 76, '홈으로', () => { this.scene.start('Title'); }, { color: C.line, textColor: '#ffffff', icon: 'k-home', size: 28, sound: 'back' }));
  }

  // =================================================================== 그리기
  // 블록 한 칸 뷰 (기본 이미지 + 자석 바늘 + 고정 극 + 섬광)
  private makeBlockView(): BlockView {
    const base = this.add.image(0, 0, 'flash');
    const needle = this.add.image(0, 0, 'needle');
    const pole = this.add.image(0, 0, 'pole-N');
    const flash = this.add.image(0, 0, 'flash').setAlpha(0);
    const c = this.add.container(0, 0, [base, needle, pole, flash]);
    return { c, base, needle, pole, flash, key: '', seen: true };
  }

  private syncBlock(v: BlockView, b: { color: number; gold: boolean; mag: { angle: number } | null; fixed: string | null; flash?: number }) {
    const key = blockKey(this.skinId, b.color, b.gold);
    if (v.key !== key) { v.base.setTexture(key); v.key = key; }
    v.needle.setVisible(!!b.mag);
    if (b.mag) v.needle.setRotation(b.mag.angle);
    v.pole.setVisible(!!b.fixed);
    if (b.fixed && v.pole.texture.key !== `pole-${b.fixed}`) v.pole.setTexture(`pole-${b.fixed}`);
    v.flash.setAlpha(Math.min(0.85, b.flash ?? 0));
  }

  // 트레이·드래그용 블록 모양 (중심 기준)
  private pieceView(p: Piece, s: number, shadow: boolean) {
    const c = this.add.container(0, 0);
    const k = s / CELL_IN_TEX;
    if (shadow) for (const cell of p.cells) {
      c.add(this.add.image((cell.x - p.w / 2 + 0.5) * s + s * 0.12, (cell.y - p.h / 2 + 0.5) * s + s * 0.28, 'shadow').setScale(k * 0.95));
    }
    for (const cell of p.cells) {
      const v = this.makeBlockView();
      this.syncBlock(v, { color: p.color, gold: p.gold, mag: cell.d == null ? null : { angle: cell.d * Math.PI / 4 }, fixed: cell.fixed });
      v.c.setPosition((cell.x - p.w / 2 + 0.5) * s, (cell.y - p.h / 2 + 0.5) * s).setScale(k);
      c.add(v.c);
    }
    return c;
  }

  private pieceCellSize(p: Piece) {
    return Math.min((TW / 3) * 0.82 / Math.max(p.w, 2.5), TH * 0.82 / Math.max(p.h, 2.5), CS * 0.72);
  }

  private lastNow = 0;
  update() {
    // Phaser 의 delta 는 프레임이 많이 느려지면 16ms 로 바뀌므로 실제 경과 시간을 직접 잰다 (한 프레임 최대 100ms)
    const now = performance.now();
    const real = this.lastNow ? Math.min(100, now - this.lastNow) : 16;
    this.lastNow = now;
    // 히트스톱·일시정지 중에는 게임 시간이 멈춘다 (화면·UI 숫자는 계속 움직인다)
    const dt = this.paused || now < this.freezeUntil ? 0 : real;
    this.clock += dt;
    for (let i = this.tweensQ.length - 1; i >= 0; i--) {
      const tw = this.tweensQ[i];
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.ms);
      tw.fn(p);
      if (p >= 1) { this.tweensQ.splice(i, 1); tw.resolve(); }
    }
    for (let i = this.uiAnims.length - 1; i >= 0; i--) {
      const a = this.uiAnims[i];
      a.t += real;
      const k = Math.min(1, a.t / a.ms);
      a.fn(k);
      if (k >= 1) { this.uiAnims.splice(i, 1); a.resolve(); }
    }
    const s = dt / 1000;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += s;
      if (p.life >= p.max) { p.img.destroy(); this.particles.splice(i, 1); continue; }
      p.vy += p.gravity * s;
      p.vx *= 0.985;
      p.img.x += p.vx * s;
      p.img.y += p.vy * s;
      if (p.spark) p.img.setRotation(Math.atan2(p.vy, p.vx));
      else p.img.rotation += p.vr * s;
      if (p.fade) p.img.setAlpha((1 - p.life / p.max) * (p.gravity < 0 ? 0.55 : 1));
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += s;
      const k = r.t / r.max;
      if (k >= 1) { r.img.destroy(); this.rings.splice(i, 1); continue; }
      r.img.setScale(r.r * easeOut(k)).setAlpha(1 - k);
    }
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.t += s / 1.1;
      if (f.t >= 1) { f.obj.destroy(); this.floats.splice(i, 1); continue; }
      // 튀어나왔다가(오버슈트) 살짝 기운 채 떠오른다
      const pop = f.t < 0.12 ? 0.4 + (f.t / 0.12) * 0.85 : 1.25 - Math.min(0.25, (f.t - 0.12) * 1.2);
      f.obj.setAlpha(Math.min(1, 2.2 * (1 - f.t))).setScale(pop).setRotation(f.rot * (1 - f.t));
      f.obj.y = f.y - easeOut(f.t) * 54;
    }
    const rs = real / 1000;
    this.trauma = Math.max(0, this.trauma - rs * 1.6);
    this.punchA *= Math.pow(0.0004, rs);
    this.boardFlash *= Math.pow(0.0005, rs);
    this.backdrop.update(real);
    this.updateScore();
    this.drawBoard();
    this.drawTray();
    this.drawDrag();
    this.drawHand(real);
  }

  // 큰 점수를 굴러가듯 따라잡는 숫자 (바뀔 때마다 통통 튄다)
  private updateScore() {
    const score = this.g.score;
    if (this.shownScore === score) return;
    const gap = score - this.shownScore;
    this.shownScore += gap > 0 ? Math.max(1, Math.ceil(gap * 0.12)) : gap;
    if (this.shownScore > score) this.shownScore = score;
    this.scoreText.setText(this.shownScore.toLocaleString());
    this.scoreLabel.x = this.scoreText.x + this.scoreText.width + 18;
    if (!reduced() && gap > 3 && !this.tweens.isTweening(this.scoreText)) {
      this.scoreText.setScale(1.12).setAngle(-1.5);
      this.tweens.add({ targets: this.scoreText, scale: 1, angle: 0, duration: 220, ease: 'Back.Out' });
    }
  }

  private drawBoard() {
    const g = this.g;
    const sh = this.trauma * this.trauma;
    this.boardC.setPosition(BX + BS / 2 + (Math.random() - 0.5) * 32 * sh, BY + BS / 2 + (Math.random() - 0.5) * 32 * sh);
    this.boardC.setRotation((Math.random() - 0.5) * 0.05 * sh);
    this.boardC.setScale(1 + this.punchA);
    this.flashRect.setAlpha(this.boardFlash > 0.01 ? this.boardFlash : 0);

    // 드래그 미리보기: 놓일 칸 + 완성될 줄 / 카드 선택 중인 줄
    const pv = this.preview;
    pv.clear();
    if (this.drag) {
      const { gx, gy } = this.dropCell(this.drag);
      const ok = g.canPlaceNow() && g.fits(this.drag.piece, gx, gy);
      if (ok) {
        const filled = g.board.map((r) => r.map(Boolean));
        for (const c of this.drag.piece.cells) filled[gy + c.y][gx + c.x] = true;
        pv.fillStyle(0xffc83d, 0.18);
        for (let y = 0; y < N; y++) if (filled[y].every(Boolean)) pv.fillRect(this.cellX(0), this.cellY(y), CS * N, CS);
        for (let x = 0; x < N; x++) if (filled.every((r) => r[x])) pv.fillRect(this.cellX(x), this.cellY(0), CS, CS * N);
      }
      for (const c of this.drag.piece.cells) {
        const x = gx + c.x, y = gy + c.y;
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        pv.fillStyle(ok ? 0x69db7c : 0xff4d5e, ok ? 0.38 : 0.3);
        pv.fillRoundedRect(this.cellX(x) + 3, this.cellY(y) + 3, CS - 6, CS - 6, CS * 0.14);
      }
    }
    if (g.selectMode) {
      pv.fillStyle(0xffc83d, 0.3);
      for (const l of g.selectMode.lines) {
        if (l.axis === 'row') pv.fillRect(this.cellX(0), this.cellY(l.idx), CS * N, CS);
        else pv.fillRect(this.cellX(l.idx), this.cellY(0), CS, CS * N);
      }
      pv.lineStyle(4, 0xffc83d, 0.6 + 0.3 * Math.sin(this.clock / 150)).strokeRoundedRect(-BS / 2 + 2, -BS / 2 + 2, BS - 4, BS - 4, 24);
    }
    this.tutorial?.drawHint(pv, this.clock);

    // 블록 동기화
    for (const v of this.views.values()) v.seen = false;
    const k = CS / CELL_IN_TEX;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const b = g.board[y][x];
      if (!b) continue;
      let v = this.views.get(b);
      if (!v) { v = this.makeBlockView(); this.views.set(b, v); this.blockLayer.add(v.c); }
      v.seen = true;
      this.syncBlock(v, b);
      const sc = b.scale;
      v.c.setVisible(sc > 0.01);
      // 스쿼시는 바닥 기준: 납작해질 때 아래가 고정되도록 중심을 내린다
      v.c.setPosition(this.cellX(x + b.ox) + CS / 2, this.cellY(y + b.oy) + CS / 2 + (1 - b.sy) * CS * 0.45);
      v.c.setScale(k * sc * b.sx, k * sc * b.sy).setRotation(b.rot);
    }
    for (const [b, v] of this.views) if (!v.seen) { v.c.destroy(); this.views.delete(b); }
  }

  private drawTray() {
    const g = this.g;
    for (let i = 0; i < 3; i++) {
      const p = g.tray[i];
      if (p !== this.trayRefs[i]) {
        this.trayViews[i]?.destroy();
        this.trayViews[i] = p ? this.pieceView(p, this.pieceCellSize(p), false) : null;
        if (this.trayViews[i]) this.trayC.add(this.trayViews[i]!);
        this.trayRefs[i] = p;
      }
      const v = this.trayViews[i];
      if (!v || !p) continue;
      v.setVisible(!(this.drag && this.drag.slot === i));
      const bob = reduced() ? 0 : Math.sin(this.clock / 520 + i * 2.1) * 4;
      v.setPosition((TW / 3) * (i + 0.5), TH / 2 + bob);
      const target = this.trayHover === i ? 1.12 : 1;
      v.setScale(v.scale + (target - v.scale) * 0.3);
      v.setAlpha(g.canPlaceAnywhere(p) ? 1 : 0.32);
    }
  }

  private drawDrag() {
    const d = this.drag;
    if (!d) return;
    d.tilt += (Phaser.Math.Clamp(d.vx * 0.02, -0.35, 0.35) - d.tilt) * 0.25;
    d.vx *= 0.85;
    d.grow += (1 - d.grow) * 0.25;
    d.view.setPosition(d.x, d.y - d.lift).setRotation(reduced() ? 0 : d.tilt).setScale(1 + 0.08 * d.grow).setAlpha(0.96);
  }

  private drawHand(real: number) {
    const t = this.time.now / 1000;
    for (const cv of this.cards) {
      if (this.tweens.isTweening(cv.c)) continue;
      const i = cv.i;
      const float = reduced() ? 0 : Math.sin(t * 1.96 + i * 1.2) * 4;
      const u = (cv.c.getData('u') as number) ?? 0;
      const lift = cv.hover ? -12 : 0;
      cv.c.y += (HAND_Y + float + lift - cv.c.y) * Math.min(1, real / 60);
      const targetAngle = reduced() ? 0 : cv.hover ? u * 14 : Math.sin(t * 1.96 + i * 1.2) * 1.5;
      cv.c.angle += (targetAngle - cv.c.angle) * 0.2;
      const sc = cv.hover ? 1.08 : 1;
      cv.c.setScale(cv.c.scale + (sc - cv.c.scale) * 0.25);
      cv.shine.setAlpha(cv.hover && !reduced() ? 0.9 : 0).setX(u * 40);
    }
  }
}

function MagnetGameStatsZero() {
  return { lines: 0, bombs: 0, shatter: 0, maxCombo: 0, cards: 0, overloads: 0, turns: 0, coins: 0, counted: false };
}

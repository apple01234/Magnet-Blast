// 게임 화면. 위에서부터 점수판, 8x8 보드, 블록 트레이, 카드.
// 규칙은 logic.ts 가 갖고 있고, 여기서는 Fx 를 구현해서 그리기·소리·입력만 한다.
import Phaser from 'phaser';
import { MagnetGame, GOLD_HEX, HOLD, type Fx, type Block, type Piece, type BannerKind, type SoundName, type Mode, type Move, type CardPreview, type BoardCell } from '../logic';
import { N, CARD_INFO, DAILY_PIECES, FEVER, HINT_COST, TIME_ATTACK } from '../data';
import { skinById, hexToInt } from '../skins';
import { ensureCellAtlas, cellFrame, CELL_IN_TEX } from '../textures';
import { profile, save, addCoins, dailyToday, saveRunState, clearSavedRun, type PendingScore, type SavedRun } from '../save';
import { audio } from '../audio';
import { ads } from '../monetization';
import { ECONOMY, SITE_URL } from '../config';
import { hashSeed, todayKey } from '../rng';
import { ACHIEVEMENTS, checkAchievements, ctxFrom, achName, addRun } from '../achievements';
import { Backdrop } from '../backdrop';
import { openSettings } from '../settings';
import { openHelp } from '../help';
import { Tutorial } from '../tutorial';
import { DW, C, FONT, BODY, text, button, modal, toast, inkBox, inkOn, hex, reduced, lowSpec, fmt, easeOut, setupView, bakeGraphics, type Button } from '../ui';
import { t, lang, type Key } from '../i18n';
import { submitScore, type ScoreSubmission } from '../ranking';
import { levelOf, gainCardXp } from '../cards';
import { cardCellCenter, drawCardScope, drawCardSlot, drawCardPixels } from '../cardVisuals';
import { recordRun, missionText, MISSION_BONUS } from '../missions';
import type { CardType } from '../data';
import type { RunStats } from '../logic';
import { STAGES, stageById, stageGoalText, starRuleText, starsFor, STAGE_REWARD, chapterOf, chapterDone, CHAPTER_REWARD, type StageDef, type BossAct } from '../stages';
import { thisWeek, WEEKLY_REWARD } from '../weekly';

// 레이아웃 (설계 좌표 720x1280 안)
const BX = 50, BY = 248, BS = 620, PAD = 11, CS = (BS - PAD * 2) / N;
const TOUCH_DRAG_LIFT = CS * 0.65;
const TX = 50, TY = BY + BS + 16, TW = 620, TH = 184, HOLD_W = 132;
const HAND_Y = 1189, CARD_SC = 0.49, TOOLS_Y = 1229, TOOLS_EDGE = 60, TOOL_SIZE = 78, TOP_TOOL_Y = 56, TOP_TOOL_GAP = 92, TOP_TOOL_X = DW - 56;

interface Particle { img: Phaser.GameObjects.Image; vx: number; vy: number; life: number; max: number; vr: number; spark: boolean; gravity: number; fade: boolean }
interface Ring { img: Phaser.GameObjects.Image; t: number; max: number; r: number }
interface Float { obj: Phaser.GameObjects.Text; t: number; rot: number; x: number; y: number }
interface Tw { t: number; ms: number; fn: (p: number) => void; resolve: () => void }
interface Drag { id: number; slot: number; piece: Piece; x: number; y: number; x0: number; y0: number; lift: number; vx: number; tilt: number; grow: number; view: Phaser.GameObjects.Container }
interface BlockView {
  c: Phaser.GameObjects.Container; base: Phaser.GameObjects.Image; needle: Phaser.GameObjects.Image; pole: Phaser.GameObjects.Image; special: Phaser.GameObjects.Image;
  flash: Phaser.GameObjects.Image; key: string; seen: boolean;
  pat?: Phaser.GameObjects.Image; ice?: Phaser.GameObjects.Image; chain?: Phaser.GameObjects.Image; fuse?: Phaser.GameObjects.Container; fuseN?: number; coil?: Phaser.GameObjects.Image;
}
type BlockLook = { color: number; gold: boolean; mag: { angle: number } | null; fixed: string | null; special?: string | null; flash?: number; ice?: number | boolean; stone?: boolean; chain?: boolean; fuse?: number; strong?: boolean };
const BOSS_ICON: Record<string, string> = { witch: 'gi-frozen-orb', golem: 'gi-stone-pile', warden: 'gi-crossed-chains', tyrant: 'gi-evil-minion' };
const SPECIAL_ICON: Record<string, string> = { chest: 'gi-locked-chest', prism: 'gi-crystal-growth', paint: 'gi-splash', bolt: 'gi-thunder-struck' };
interface CardDrag {
  id: number; card: CardView; type: CardType; x: number; y: number; x0: number; y0: number; lift: number;
  ghost: Phaser.GameObjects.Container | null;
}
interface CardView { c: Phaser.GameObjects.Container; shine: Phaser.GameObjects.Image; baseX: number; hover: boolean; i: number; type: CardType }
interface CardCast { type: CardType; preview: CardPreview; began: number; applied: boolean; label?: string }

export interface GameStartData { mode?: Mode; stage?: number; fullTutorial?: boolean; resume?: SavedRun }

export class GameScene extends Phaser.Scene implements Fx {
  g!: MagnetGame;
  mode: Mode = 'normal';
  root!: Phaser.GameObjects.Container;
  private backdrop!: Backdrop;
  private boardC!: Phaser.GameObjects.Container;
  private preview!: Phaser.GameObjects.Graphics;
  private compassFx!: Phaser.GameObjects.Graphics;
  private blockLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private textLayer!: Phaser.GameObjects.Container;
  private bannerLayer!: Phaser.GameObjects.Container;
  private flashRect!: Phaser.GameObjects.Graphics;
  private views = new Map<Block, BlockView>();
  private trayC!: Phaser.GameObjects.Container;
  private trayViews: (Phaser.GameObjects.Container | null)[] = [null, null, null];
  private trayRefs: (Piece | null)[] = [null, null, null];
  private handC!: Phaser.GameObjects.Container;
  private cards: CardView[] = [];
  private selectPanel!: Phaser.GameObjects.Container;
  private selectMsg!: Phaser.GameObjects.Text;
  private axisBtns: Phaser.GameObjects.Container[] = [];
  private dragLayer!: Phaser.GameObjects.Container;
  private drag: Drag | null = null;
  private tapPiece: { slot: number; piece: Piece } | null = null;
  private fullTutorial = false;
  private tapOutline!: Phaser.GameObjects.Graphics;
  private cardDrag: CardDrag | null = null;
  private cardPress: { id: number; card: CardView } | null = null;
  private cardPointer: { x: number; y: number } | null = null;
  private cardAimId: number | null = null;
  private cardCast: CardCast | null = null;
  private cardBoardFx!: Phaser.GameObjects.Graphics;
  private cardTrayFx!: Phaser.GameObjects.Graphics;
  private cardCue!: Phaser.GameObjects.Container;
  private cardCueIcon!: Phaser.GameObjects.Image;
  private cardCueLabel!: Phaser.GameObjects.Text;
  private currentCardPreview: CardPreview | null = null;
  get cardPreview() { return this.currentCardPreview; }
  get activeCardEffect() { return this.cardCast?.applied ? this.cardCast.type : null; }
  private hud!: Phaser.GameObjects.Container;
  private pauseBtn!: Button;
  private trayHover = -1;
  // HUD
  private scoreText!: Phaser.GameObjects.Text;
  private bestText!: Phaser.GameObjects.Text;
  private modeText!: Phaser.GameObjects.Text;
  private modePill!: Phaser.GameObjects.Graphics;
  private chips!: Phaser.GameObjects.Container;
  private feverBar!: Phaser.GameObjects.Graphics;
  private feverIcon!: Phaser.GameObjects.Image;
  private feverShown = -1;
  private feverPulse = 0;
  private activeBanners: { c: Phaser.GameObjects.Container; slot: number }[] = [];
  private beat = 0; private beatN = 0; // 위기 때 배경 심장 박동
  private timerText!: Phaser.GameObjects.Text;
  private timerIcon!: Phaser.GameObjects.Image;
  private timerShown = -1;
  // 연출 상태
  private tweensQ: Tw[] = [];
  private uiAnims: Tw[] = [];
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private floats: Float[] = [];
  private trauma = 0; private freezeUntil = 0; private punchA = 0; private boardFlash = 0;
  shownScore = 0;
  private clock = 0;
  paused = false;
  private quitting = false; // 일시정지 창에서 '나가기'로 끝낸 판 (이어하기 버튼을 띄우지 않는다)
  private skinId = 'classic';
  private cells = 'cells-classic'; // 판·트레이 블록 아틀라스 (textures.ts ensureCellAtlas)
  private committed = MagnetGameStatsZero();
  private runStart = 0; // 순위표 제출용: 판 시작 시각과 일일 도전 날짜
  private runDay = '';
  private tutorial: Tutorial | null = null;
  private overModal: ReturnType<typeof modal> | null = null;
  // 보관 칸·되돌리기·힌트·보스
  private trayBg!: Phaser.GameObjects.Graphics;
  private hasHold = false;
  private slotX0 = 0; private slotW = TW / 3; private holdX = 0;
  private holdView: Phaser.GameObjects.Container | null = null;
  private holdRef: Piece | null = null;
  private holdLabel!: Phaser.GameObjects.Text;
  private undoBtn!: Button;
  private hintBtn!: Button;
  private hint: Move | null = null;
  private hintPending = false;
  private freeHintUsed = false;
  private markLayer!: Phaser.GameObjects.Container;
  private marks: Phaser.GameObjects.Image[] = [];
  private bossC!: Phaser.GameObjects.Container;
  private bossBar!: Phaser.GameObjects.Graphics;
  private bossTurns!: Phaser.GameObjects.Text;
  private bossFace!: Phaser.GameObjects.Image;
  private bossShown = '';
  private resumeData: SavedRun | null = null;

  constructor() { super('Game'); }

  init(data: GameStartData) {
    this.mode = data.mode ?? 'normal';
    this.fullTutorial = data.fullTutorial ?? false;
    this.resumeData = data.resume ?? null;
    if (data.stage) this.stageId = data.stage;
  }
  stageId = 1; // 스테이지 모드에서 지금 스테이지
  private bestLabel!: Phaser.GameObjects.Text;
  stageDef() { return stageById(this.stageId) ?? STAGES[0]; }

  create() {
    this.views.clear();
    this.cards = [];
    this.trayViews = [null, null, null];
    this.trayRefs = [null, null, null];
    this.particles = []; this.rings = []; this.floats = []; this.tweensQ = []; this.uiAnims = [];
    this.drag = null; this.cardDrag = null; this.paused = false; this.overModal = null;
    this.activeBanners = [];
    this.holdView = null; this.holdRef = null; this.hint = null; this.marks = []; this.bossShown = '';
    this.skinId = profile.skin;
    this.cells = ensureCellAtlas(this, this.skinId);
    this.g = new MagnetGame(this);
    this.g.cardLevel = (type) => (this.mode === 'tutorial' || this.mode === 'daily' || this.mode === 'time') ? 1 : levelOf(type);
    this.backdrop = new Backdrop(this);
    this.root = this.add.container(0, 0);
    this.buildHud();
    this.buildBoard();
    this.buildTray();
    this.buildHand();
    this.buildTools();
    this.buildSelectPanel();
    this.buildCardCue();
    this.dragLayer = this.add.container(0, 0);
    this.root.add(this.dragLayer);
    setupView(this, (ox, oy, vw, vh) => {
      this.root.setPosition(ox, oy);
      this.pauseBtn.setY(TOP_TOOL_Y - oy);
      this.hintBtn.setY(TOP_TOOL_Y - oy);
      this.undoBtn.setY(TOP_TOOL_Y - oy);
      this.backdrop.resize(vw, vh);
    });
    this.bindInput();
    if (this.resumeData) {
      const saved = this.resumeData;
      this.resumeData = null;
      if (!this.restoreRun(saved)) {
        clearSavedRun();
        this.scene.start('Title');
        return;
      }
    } else {
      this.startRun(this.mode);
    }
    audio.music('game');
    (window as unknown as { __mbScene?: GameScene }).__mbScene = this;
    this.events.once('shutdown', () => { this.tutorial?.destroy(); this.tutorial = null; clearSavedRun(); });
  }

  startRun(mode: Mode) {
    clearSavedRun();
    this.mode = mode;
    this.drag?.view.destroy();
    this.drag = null;
    this.tapPiece = null;
    this.clearCardDrag();
    this.cardPress = this.cardPointer = this.cardCast = this.currentCardPreview = null;
    this.cardAimId = null;
    this.cardCue.setVisible(false);
    this.activeBanners.forEach((b) => b.c.destroy());
    this.activeBanners = [];
    this.overModal?.close();
    this.overModal = null;
    for (const v of this.views.values()) v.c.destroy();
    this.views.clear();
    this.runStart = performance.now();
    this.runDay = todayKey();
    this.quitting = false;
    const week = thisWeek();
    const seed = mode === 'daily' ? hashSeed('magnet-blast:' + this.runDay) : mode === 'stage' ? this.stageDef().seed : mode === 'weekly' ? week.seed : undefined;
    const best = mode === 'daily' ? dailyToday().best : mode === 'time' ? profile.timeBest : mode === 'stage' ? 0 : mode === 'zen' ? profile.zenBest
      : mode === 'weekly' ? (profile.weekly.week === week.key ? profile.weekly.best : 0) : profile.best;
    this.g.newGame(mode, best, seed, mode === 'stage' ? this.stageDef() : null, week.rule);
    this.committed = MagnetGameStatsZero();
    this.tweensQ.length = 0; // 이전 판에서 기다리던 연출은 버린다
    this.shownScore = 0;
    this.scoreText.setText('0');
    const modeLabel = mode === 'daily' ? t('hud.modeDaily', { date: todayKey().slice(5).replace('-', '/') }) : mode === 'time' ? t('hud.modeTime')
      : mode === 'stage' ? t('stage.hud', { n: this.stageId }) : mode === 'zen' ? t('hud.modeZen') : mode === 'weekly' ? t('hud.modeWeekly') : '';
    this.setModePill(modeLabel);
    this.bestLabel.setVisible(mode === 'stage').setText(mode === 'stage' ? t(`stage.k.${this.stageDef().goal.kind}` as Key) : '');
    this.bestText.setVisible(mode === 'stage');
    this.timerText.setVisible(mode === 'time'); this.timerIcon.setVisible(mode === 'time');
    this.timerShown = -1; this.feverShown = -1;
    this.hud.setVisible(mode !== 'tutorial');
    this.trayC.setVisible(true);
    this.tutorial?.destroy();
    this.tutorial = mode === 'tutorial' ? new Tutorial(this, this.fullTutorial) : null;
    this.hint = null;
    this.hintPending = this.freeHintUsed = false;
    this.layoutTools();
    this.statsChanged();
    this.handChanged();
  }

  // 앱·탭을 날렸다가 다시 켰을 때 중간 저장해 둔 판을 그대로 되살린다
  private restoreRun(saved: SavedRun): boolean {
    const mode = saved.mode;
    if (mode === 'stage') {
      const st = stageById(saved.stageId);
      if (!st) return false;
      this.stageId = st.id;
    }
    const week = thisWeek();
    const best = mode === 'daily' ? dailyToday().best : mode === 'time' ? profile.timeBest : mode === 'stage' ? 0 : mode === 'zen' ? profile.zenBest
      : mode === 'weekly' ? (profile.weekly.week === week.key ? profile.weekly.best : 0) : profile.best;
    if (!this.g.restoreState(saved.logic, best, mode === 'stage' ? this.stageDef() : null, mode === 'weekly' ? week.rule : null)) return false;

    this.mode = mode;
    this.drag?.view.destroy();
    this.drag = null;
    this.tapPiece = null;
    this.clearCardDrag();
    this.cardPress = this.cardPointer = this.cardCast = this.currentCardPreview = null;
    this.cardAimId = null;
    this.cardCue.setVisible(false);
    this.activeBanners.forEach((b) => b.c.destroy());
    this.activeBanners = [];
    this.overModal?.close();
    this.overModal = null;
    for (const v of this.views.values()) v.c.destroy();
    this.views.clear();
    this.runStart = performance.now() - Math.max(0, saved.elapsedMs || 0);
    this.runDay = saved.runDay || todayKey();
    this.quitting = false;
    this.committed = { ...MagnetGameStatsZero(), ...saved.committed };
    this.tweensQ.length = 0;
    this.shownScore = this.g.score;
    this.scoreText.setText(fmt(this.g.score));
    const modeLabel = mode === 'daily' ? t('hud.modeDaily', { date: this.runDay.slice(5).replace('-', '/') }) : mode === 'time' ? t('hud.modeTime')
      : mode === 'stage' ? t('stage.hud', { n: this.stageId }) : mode === 'zen' ? t('hud.modeZen') : mode === 'weekly' ? t('hud.modeWeekly') : '';
    this.setModePill(modeLabel);
    this.bestLabel.setVisible(mode === 'stage').setText(mode === 'stage' ? t(`stage.k.${this.stageDef().goal.kind}` as Key) : '');
    this.bestText.setVisible(mode === 'stage');
    this.timerText.setVisible(mode === 'time'); this.timerIcon.setVisible(mode === 'time');
    this.timerShown = -1; this.feverShown = -1;
    this.hud.setVisible(true);
    this.trayC.setVisible(true);
    this.tutorial?.destroy();
    this.tutorial = null;
    this.hint = null;
    this.hintPending = false;
    this.freeHintUsed = !!saved.freeHintUsed;
    this.layoutTools();
    this.statsChanged();
    this.handChanged();
    this.saveRun();
    // 시계가 흐르는 판(타임어택·피버)은 바로 시간이 줄지 않게 일시정지로 연다
    if (mode === 'time' || this.g.feverMs > 0) this.openPause();
    else this.banner(t('g.resumed'), 'info');
    return true;
  }

  saveRun() {
    if (this.mode === 'tutorial' || !this.g || this.g.over || this.g.busy || this.overModal) return;
    const g = this.g;
    const progressed = g.runStats.turns > 0 || g.score > 0 || g.runStats.cards > 0 || g.revived || !!g.hold
      || (this.mode === 'time' && g.timeLeft < TIME_ATTACK.ms - 1000);
    if (!progressed) return;
    saveRunState({
      v: 1,
      savedAt: Date.now(),
      mode: this.mode,
      stageId: this.stageId,
      runDay: this.runDay || todayKey(),
      weekKey: thisWeek().key,
      elapsedMs: Math.max(0, Math.round(performance.now() - this.runStart)),
      freeHintUsed: this.freeHintUsed,
      committed: { ...this.committed },
      logic: g.exportState(),
    });
  }

  // 점수판이 쉬고 있을 때 오른쪽에 보이는 안내
  private idleLabel() {
    const m = this.mode;
    if (m === 'daily') return t('hud.dailyTally', { n: DAILY_PIECES });
    if (m === 'stage') return stageGoalText(this.stageDef());
    if (m === 'weekly' && this.g.rule) return t(`weekly.r.${this.g.rule.id}` as Key);
    if (m === 'zen') return t('hud.zenTally');
    return '';
  }

  // 보관 칸, 되돌리기·힌트 버튼, 보스 게이지
  private buildTools() {
    this.trayBg = this.add.graphics();
    this.trayC.addAt(this.trayBg, 0);
    this.holdLabel = text(this, 0, 22, t('hud.hold'), 17, C.dim, { font: BODY, bold: true, maxW: HOLD_W - 16 });
    this.trayC.add(this.holdLabel);
    this.undoBtn = button(this, 0, TOOLS_Y, TOOL_SIZE, 74, '', () => { if (this.g.undo()) { this.hint = null; this.saveRun(); } }, { color: C.card, icon: 'gi-backward-time', iconOnly: true, sound: null }).setName('undo') as Button;
    this.hintBtn = button(this, 0, TOOLS_Y, TOOL_SIZE, 74, '', () => this.useHint(), { color: C.yellow, icon: 'gi-light-bulb', iconOnly: true }).setName('hint') as Button;
    this.root.add([this.undoBtn, this.hintBtn]);
    // 보스: 얼굴 + 체력 막대 + 다음 행동까지 남은 턴
    this.bossC = this.add.container(0, 222).setVisible(false);
    this.bossBar = this.add.graphics();
    this.bossFace = this.add.image(0, 0, 'gi-evil-minion').setDisplaySize(40, 40).setTint(C.ink);
    this.bossTurns = text(this, 0, 0, '', 17, C.text, { origin: [1, 0.5], font: BODY, bold: true });
    this.bossC.add([this.bossBar, this.bossFace, this.bossTurns]);
    this.root.add(this.bossC);
    this.markLayer = this.add.container(0, 0);
    this.boardC.addAt(this.markLayer, 2);
  }

  private layoutTools() {
    const lefty = profile.settings.lefty, m = this.mode;
    this.hasHold = false; // 보관 칸은 1.4.2 에서 뺐다 (사용자 요청: 어렵고 헷갈림)
    const slots = this.hasHold ? TW - HOLD_W - 12 : TW;
    this.slotW = slots / 3;
    this.slotX0 = this.hasHold && lefty ? HOLD_W + 12 : 0;
    this.holdX = lefty ? 0 : TW - HOLD_W;
    const g = this.trayBg.clear();
    inkBox(g, this.slotX0, 0, slots, TH, C.paper2, { r: 14, shadow: 6, line: 4 });
    // 트레이 3칸을 은은한 세로 점선으로 구획
    g.lineStyle(2, C.ink, 0.16);
    for (let s = 1; s < 3; s++) {
      const sx = this.slotX0 + this.slotW * s;
      for (let y = 22; y < TH - 22; y += 14) g.lineBetween(sx, y, sx, y + 6);
    }
    if (this.hasHold) {
      inkBox(g, this.holdX, 0, HOLD_W, TH, C.card, { r: 12, shadow: 4 });
      g.lineStyle(3, C.ink, 0.35);
      for (let x = this.holdX + 14; x < this.holdX + HOLD_W - 10; x += 16) g.lineBetween(x, TH - 18, x + 8, TH - 18);
    }
    this.holdLabel.setVisible(this.hasHold).setPosition(this.holdX + HOLD_W / 2, 20);
    for (const view of this.trayViews) view?.destroy();
    this.trayViews = [null, null, null];
    this.trayRefs = [null, null, null]; // 칸 너비가 바뀌었을 수 있으니 다시 그린다
    this.holdRef = null;
    const undo = this.g.undoLeft > 0, hint = m === 'normal' || m === 'stage' || m === 'zen' || m === 'weekly';
    this.undoBtn.setVisible(undo).setX(TOOLS_EDGE);
    this.hintBtn.setVisible(hint).setX(TOP_TOOL_X - TOP_TOOL_GAP);
    this.bossC.setVisible(!!this.g.stage?.boss);
    this.scoreText.setY(this.g.stage?.boss ? 142 : 153);
    this.bossShown = '';
  }

  private useHint() {
    const g = this.g;
    if (g.busy || g.over || g.selectMode || this.paused || this.hintPending || this.hint || this.drag || this.cardDrag) return;
    const move = g.hintMove();
    if (!move) { this.banner(t('g.noHint'), 'info'); return; }
    const casual = this.mode === 'normal' || this.mode === 'zen';
    if (casual && !this.freeHintUsed) {
      this.freeHintUsed = true;
      this.saveRun();
      this.revealHint(move);
      return;
    }
    this.hintPending = true;
    const m = modal(this, 550, 410);
    const close = () => { this.hintPending = false; m.close(); };
    m.onBack(close);
    m.box.add(text(this, 0, -148, t('hint.title'), 38, C.text, { maxW: 490 }));
    const coins = button(this, 0, 44, 440, 68, t('hint.coins', { n: HINT_COST }), () => {
      if (profile.coins < HINT_COST) return;
      addCoins(-HINT_COST);
      close();
      this.revealHint(move);
    }, { color: C.card, icon: 'gi-two-coins', size: 24 }).setName('hintCoins').setEnabled(profile.coins >= HINT_COST);
    m.box.add([coins, button(this, 0, 136, 254, 60, t('common.close'), close, { color: C.paper2, size: 24 }).setName('hintClose')]);
    if (!casual || profile.removeAds || !ads.rewardedAvailable()) return;
    const started = this.runStart;
    const reward = button(this, 0, -40, 440, 68, t('hint.reward'), async () => {
      reward.setEnabled(false);
      m.close();
      const earned = await ads.showRewarded(t('hint.title'));
      if (!this.sys.isActive() || this.runStart !== started) return;
      this.hintPending = false;
      if (earned) this.revealHint(move);
      else this.adFailToast();
    }, { color: C.yellow, icon: 'k-video', size: 24 }).setName('hintReward');
    m.box.add(reward);
  }

  private revealHint(move: Move) {
    this.tapPiece = null;
    this.hint = move;
    audio.play('chime', 2, 4);
  }

  private setModePill(label: string) {
    this.modeText.setText(label);
    const g = this.modePill.clear();
    if (!label) return;
    const w = Math.min(360, this.modeText.width + 32);
    inkBox(g, DW / 2 - w / 2, 78, w, 34, C.card, { r: 17, shadow: 3, line: 3 });
  }

  private buildHud() {
    const r = this.hud = this.add.container();
    this.root.add(r);
    this.pauseBtn = button(this, TOP_TOOL_X, TOP_TOOL_Y, TOOL_SIZE, 74, '', () => this.openPause(), { color: C.card, icon: 'k-pause', iconOnly: true }).setName('pause');
    this.modePill = this.add.graphics();
    this.modeText = text(this, DW / 2, 95, '', 20, C.text, { maxW: 320 });
    this.bestLabel = text(this, 670, 132, '', 18, C.dim, { origin: [1, 0.5], font: BODY, bold: true, maxW: 180 });
    this.bestText = text(this, 670, 168, '', 33, C.text, { origin: [1, 0.5], maxW: 180 });
    this.scoreText = text(this, DW / 2, 153, '0', 78, C.text, { maxW: 330, shadow: 4 });
    this.chips = this.add.container(50, 222);
    this.feverBar = this.add.graphics();
    this.feverIcon = this.add.image(DW / 2 - 120, 211, 'gi-fire').setDisplaySize(24, 24).setTint(0xff7a1a);
    this.timerIcon = this.add.image(560, 155, 'gi-stopwatch').setDisplaySize(35, 35).setTint(hexInt(C.text));
    this.timerText = text(this, 670, 155, '60', 49, C.text, { origin: [1, 0.5] }).setName('timer');
    r.add([this.pauseBtn, this.modePill, this.modeText, this.bestLabel, this.bestText, this.scoreText, this.chips, this.feverBar, this.feverIcon, this.timerIcon, this.timerText]);
  }

  // 피버 게이지·타이머 그리기 (값이 바뀔 때만)
  private drawFever() {
    const g = this.g, on = g.feverMs > 0;
    const v = on ? g.feverMs / FEVER.ms : g.fever / FEVER.max;
    const hasChips = g.piecesLeft !== Infinity || g.frozenMs > 0;
    const layout = g.stage?.boss ? 2 : hasChips ? 1 : 0;
    const key = Math.round(v * 200) + (on ? 1000 : 0) + layout * 10000;
    if (key === this.feverShown) return;
    this.feverShown = key;
    const b = this.feverBar;
    b.clear();
    this.feverIcon.setVisible(v > 0);
    if (!v) return;
    const w = layout === 2 ? 172 : layout === 1 ? 184 : 192;
    const h = layout === 2 ? 14 : 16;
    const x = layout === 1 ? DW - 50 - w : DW / 2 - w / 2;
    const y = layout === 2 ? 188 : layout === 1 ? 214 : 203;
    this.feverIcon.setPosition(x - (layout ? 20 : 24), y + h / 2);
    inkBox(b, x, y, w, h, C.paper2, { r: 8, shadow: 0, line: 2 });
    b.fillStyle(on ? 0xffc83d : 0xff7a1a).fillRoundedRect(x + 3, y + 3, Math.max(10, (w - 6) * v), h - 6, 5);
  }
  private drawTimer() {
    if (this.mode !== 'time') return;
    const sec = Math.ceil(this.g.timeLeft / 1000);
    if (sec === this.timerShown) return;
    const tick = this.timerShown > 0 && sec < this.timerShown;
    this.timerShown = sec;
    this.timerText.setText(String(sec)).setColor(sec <= 10 ? C.redS : C.text);
    this.timerIcon.x = this.timerText.x - this.timerText.width - 34;
    if (tick && sec <= 10 && sec > 0) {
      audio.count(5);
      if (!reduced()) { this.timerText.setScale(1.3); this.tweens.add({ targets: this.timerText, scale: 1, duration: 300, ease: 'Back.Out' }); }
    }
  }

  private buildBoard() {
    this.boardC = this.add.container(BX + BS / 2, BY + BS / 2);
    this.root.add(this.boardC);
    // 어두운 철판 + 음각 격자 + 모서리 나사 리벳
    const bg = inkBox(this.add.graphics(), -BS / 2, -BS / 2, BS, BS, C.plate, { r: 16, shadow: 9, line: 5 });
    bg.lineStyle(2, 0xffffff, 0.1).strokeRoundedRect(-BS / 2 + 5, -BS / 2 + 5, BS - 10, BS - 10, 12);
    bg.lineStyle(2, C.ink, 0.5).strokeRoundedRect(-BS / 2 + PAD - 1, -BS / 2 + PAD - 1, BS - PAD * 2 + 2, BS - PAD * 2 + 2, 8);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const cx = this.cellX(x) + 3, cy = this.cellY(y) + 3, cw = CS - 6;
      bg.fillStyle((x + y) % 2 ? C.cellA : C.cellB);
      bg.fillRoundedRect(cx, cy, cw, cw, 6);
      bg.lineStyle(1, 0x000000, 0.16).strokeRoundedRect(cx, cy, cw, cw, 6);
    }
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const rx = sx * (BS / 2 - 7), ry = sy * (BS / 2 - 7);
      bg.fillStyle(C.ink, 0.85).fillCircle(rx, ry, 4.5);
      bg.fillStyle(C.rivet).fillCircle(rx, ry, 3.2);
      bg.fillStyle(0xffffff, 0.45).fillCircle(rx - 1, ry - 1, 1.1);
    }
    // 칸 64개짜리 판은 판마다 바뀌지 않으니 한 번 구워 둔다 (테두리 선 반 굵기·그림자까지 넉넉히)
    const plate = bakeGraphics(this, bg, -BS / 2 - 4, -BS / 2 - 4, BS + 9 + 8, BS + 9 + 8);
    this.preview = this.add.graphics();
    this.compassFx = this.add.graphics();
    this.blockLayer = this.add.container(0, 0);
    this.flashRect = this.add.graphics();
    this.flashRect.fillStyle(C.card).fillRoundedRect(-BS / 2, -BS / 2, BS, BS, 14).setAlpha(0);
    this.fxLayer = this.add.container(0, 0);
    this.textLayer = this.add.container(0, 0);
    this.bannerLayer = this.add.container(0, 0);
    this.cardBoardFx = this.add.graphics();
    this.boardC.add([plate, this.preview, this.blockLayer, this.compassFx, this.flashRect, this.fxLayer, this.textLayer, this.bannerLayer, this.cardBoardFx]);
  }

  private buildTray() {
    this.trayC = this.add.container(TX, TY);
    this.tapOutline = this.add.graphics();
    this.trayC.add(this.tapOutline);
    // 칸 배경(trayBg)은 layoutTools 에서 보관 칸과 나눠 그린다
    this.root.add(this.trayC);
  }

  private buildHand() {
    this.handC = this.add.container(0, 0);
    this.root.add(this.handC);
  }

  private buildSelectPanel() {
    const c = this.add.container(TX + TW / 2, TY + TH / 2).setVisible(false);
    const g = inkBox(this.add.graphics(), -TW / 2, -TH / 2, TW, TH, C.yellow, { r: 12 });
    // 패널 뒤 트레이를 누르지 못하게 막는다
    const blocker = this.add.zone(0, 0, TW, TH).setInteractive();
    this.selectMsg = text(this, 0, -38, '', 26, inkOn(C.yellow), { wrap: TW - 40 });
    const row = button(this, -200, 34, 170, 62, t('sel.row'), () => this.g.setSelectAxis('row'), { color: C.card, size: 24 }).setName('axisRow');
    const col = button(this, -10, 34, 170, 62, t('sel.col'), () => this.g.setSelectAxis('col'), { color: C.card, size: 24 }).setName('axisCol');
    const cancel = button(this, 190, 34, 150, 62, t('sel.cancel'), () => this.g.cancelSelect(), { color: C.strong, size: 24, sound: 'back' }).setName('selectCancel');
    this.axisBtns = [row, col];
    c.add([blocker, g, this.selectMsg, row, col, cancel]);
    this.selectPanel = c;
    this.root.add(c);
  }

  private buildCardCue() {
    this.cardTrayFx = this.add.graphics();
    const cue = this.add.container(DW / 2, TY + TH + 21).setVisible(false);
    const plate = inkBox(this.add.graphics(), -226, -17, 452, 34, C.card, { r: 8, shadow: 3, line: 3 });
    this.cardCueIcon = this.add.image(-199, 0, CARD_INFO.hammer.icon).setDisplaySize(26, 26).setTint(C.ink);
    this.cardCueLabel = text(this, 15, 0, '', 20, C.text, { font: BODY, bold: true, maxW: 376 });
    cue.add([plate, this.cardCueIcon, this.cardCueLabel]);
    this.root.add([this.cardTrayFx, cue]);
    this.cardCue = cue;
  }

  // rows: 8개 문자열. '.' 빈칸, '#' 일반(0번 색), 'B' 일반(4번 색), 'G' 황금, '0'~'7' 회전 자석(N극 방향), 'n'/'s' 고정 극,
  // 'C' 보물상자, 'P' 프리즘 (둘 다 1번 색)
  // 광고를 못 불러왔을 때 (버튼이 반응 없는 것처럼 보이지 않게)
  private adFailToast() { if (ads.lastFailed) toast(this, t('ad.fail'), `${t('ad.failSub')} (${ads.lastFailed})`, 'k-video'); }
  setBoardRows(rows: string[]) {
    const g = this.g;
    const make = (ch: string) => (ch === '.' ? null : ch === 'G' ? g.newBlock(-1, true, null)
      : ch === 'C' || ch === 'P' ? g.newBlock(1, false, null, null, ch === 'C' ? 'chest' : 'prism')
      : ch === '#' ? g.newBlock(0, false, null) : ch === 'B' ? g.newBlock(4, false, null)
        : ch === 'n' || ch === 's' ? g.newBlock(2, false, null, ch.toUpperCase() as 'N' | 'S') : g.newBlock(4, false, Number(ch)));
    g.board = rows.map((r) => [...r].map(make));
  }
  // specs[i]: i번 블록의 칸별 { d, fixed } (생략하면 일반 블록)
  setTrayKeys(keys: (string | null)[], specs: Partial<Piece['cells'][number]>[][] = []) {
    const g = this.g;
    if (this.mode === 'tutorial') this.trayC.setVisible(!!keys[0]);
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
  slotPosition(i: number) { return { x: TX + (i === HOLD ? this.holdX + HOLD_W / 2 : this.slotX0 + this.slotW * (i + 0.5)), y: TY + TH / 2 }; }
  slotCenter(i: number) { const { x, y } = this.slotPosition(i); return this.toPage(x, y); }
  cardPosition() { return { x: DW / 2, y: HAND_Y }; }
  dropPoint(i: number, gx: number, gy: number, touch = false) {
    const p = (i === HOLD ? this.g.hold : this.g.tray[i])!;
    return this.toPage(BX + PAD + (gx + p.w / 2) * CS, BY + PAD + (gy + p.h / 2) * CS + (touch ? TOUCH_DRAG_LIFT : 0));
  }
  cardCenter(i: number) { const cv = this.cards[i]; return cv ? this.toPage(cv.baseX, HAND_Y) : null; }
  get animating() { return this.tweensQ.length; }
  get boardRect() { return { x: BX, y: BY, s: BS, pad: PAD, cs: CS }; }

  cellX(x: number) { return -BS / 2 + PAD + x * CS; }
  cellY(y: number) { return -BS / 2 + PAD + y * CS; }
  // 칸 좌표(실수) → 보드 컨테이너 안 좌표
  private bx(cx: number) { return -BS / 2 + PAD + cx * CS; }
  private by(cy: number) { return -BS / 2 + PAD + cy * CS; }

  // 입력
  private local(p: Phaser.Input.Pointer) { return { x: p.worldX - this.root.x, y: p.worldY - this.root.y }; }
  private inTray(x: number, y: number) { return x >= TX + this.slotX0 && x <= TX + this.slotX0 + this.slotW * 3 && y >= TY && y <= TY + TH; }
  private inHold(x: number, y: number) { return this.hasHold && x >= TX + this.holdX - 6 && x <= TX + this.holdX + HOLD_W + 6 && y >= TY - 10 && y <= TY + TH + 10; }
  private traySlotAt(x: number) { return Phaser.Math.Clamp(Math.floor((x - TX - this.slotX0) / this.slotW), 0, 2); }

  private boardCell(x: number, y: number) {
    const gx = Math.floor((x - BX - PAD) / CS), gy = Math.floor((y - BY - PAD) / CS);
    return gx >= 0 && gy >= 0 && gx < N && gy < N ? { gx, gy } : null;
  }

  private cardTarget(cell: { gx: number; gy: number } | null) {
    return cell && this.tutorial ? this.tutorial.cardTarget(cell.gx, cell.gy) : cell;
  }

  private selectedPiece() {
    const pick = this.tapPiece;
    return pick && !this.g.selectMode && !this.g.over && this.g.tray[pick.slot] === pick.piece ? pick : null;
  }

  private tapDrop(piece: Piece, { gx, gy }: { gx: number; gy: number }) {
    const first = piece.cells[0];
    return { gx: gx - first.x, gy: gy - first.y };
  }

  private canUseCard(i: number) {
    const g = this.g;
    return !!g.hand[i] && !this.paused && !this.overModal && !this.hintPending && !this.drag && !this.cardDrag
      && !g.busy && !g.over && !g.timeUp && !g.selectMode && (!this.tutorial || this.tutorial.allowCard());
  }

  private clearCardDrag() {
    this.cardDrag?.ghost?.destroy();
    this.cardDrag = null;
  }

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.paused || this.overModal || this.cardDrag || this.hintPending) return;
      const { x, y } = this.local(p);
      const g = this.g;
      if (g.selectMode) {
        this.cardPointer = { x, y };
        const canAim = g.selectMode.kind === 'piece' ? this.inTray(x, y) : this.boardCell(x, y);
        if (canAim && this.cardAimId === null) this.cardAimId = p.id;
        return;
      }
      // 턴 처리 중에도 블록은 집어 들 수 있다 (놓는 건 canPlaceNow 일 때만)
      if (g.over || this.drag) return;
      const cell = this.boardCell(x, y);
      if (cell && this.tutorial && g.canPlaceNow()) {
        const target = this.tutorial.tapTarget(cell.gx, cell.gy);
        const piece = g.tray[0];
        if (target && piece && g.fits(piece, target.gx, target.gy)) {
          g.placePiece(0, target.gx, target.gy);
        } else {
          const hammer = this.tutorial.cardTarget(cell.gx, cell.gy);
          if (hammer && g.hand[0] === 'hammer') {
            g.useCard(0);
            g.selectAt(hammer.gx, hammer.gy);
          } else {
            this.tutorial.retry();
            audio.play('back');
          }
        }
        return;
      }
      const hint = this.hint;
      if (cell && hint && (this.mode === 'normal' || this.mode === 'zen') && g.canPlaceNow()) {
        const suggested = g.tray[hint.slot];
        if (suggested && g.fits(suggested, hint.gx, hint.gy)
            && suggested.cells.some((c) => c.x + hint.gx === cell.gx && c.y + hint.gy === cell.gy)) {
          this.tapPiece = this.hint = null;
          g.placePiece(hint.slot, hint.gx, hint.gy);
          return;
        }
      }
      const pick = this.selectedPiece();
      if (cell && pick) {
        const { gx, gy } = this.tapDrop(pick.piece, cell);
        if (g.canPlaceNow() && g.fits(pick.piece, gx, gy)) {
          this.tapPiece = this.hint = null;
          g.placePiece(pick.slot, gx, gy);
        } else audio.play('back');
        return;
      }
      const fromHold = this.inHold(x, y);
      if (!fromHold && !this.inTray(x, y)) return;
      const slot = fromHold ? HOLD : this.traySlotAt(x);
      const piece = fromHold ? g.hold : g.tray[slot];
      if (!piece || (this.tutorial && !this.tutorial.allowSlot(slot))) return;
      this.drag = { id: p.id, slot, piece, x, y, x0: x, y0: y, lift: p.wasTouch ? TOUCH_DRAG_LIFT : 0, vx: 0, tilt: 0, grow: 0, view: this.pieceView(piece, CS, true) };
      this.dragLayer.add(this.drag.view);
      audio.play('pick');
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const { x, y } = this.local(p);
      this.cardPointer = { x, y };
      const card = this.cardDrag;
      if (card && p.id === card.id) {
        card.x = x; card.y = y;
        if (!card.ghost && Math.hypot(x - card.x0, y - card.y0) >= 14) {
          card.ghost = this.cardGhost(card.card).setAlpha(0.85);
          this.dragLayer.add(card.ghost);
        }
        card.ghost?.setPosition(x, y - (card.lift || 74));
        return;
      }
      if (this.drag && p.id === this.drag.id) {
        this.drag.vx = this.drag.vx * 0.6 + (x - this.drag.x) * 0.4;
        this.drag.x = x; this.drag.y = y;
      } else if (!this.drag && !p.wasTouch) {
        this.trayHover = this.inTray(x, y) ? this.traySlotAt(x) : -1;
      }
    });
    const up = (p: Phaser.Input.Pointer) => {
      if (this.cardPress?.id === p.id) this.cardPress = null;
      if (this.cardAimId === p.id) {
        this.cardAimId = null;
        if (this.paused || this.overModal || p.event?.type === 'touchcancel') return;
        const { x, y } = this.local(p), g = this.g;
        this.cardPointer = { x, y };
        if (g.selectMode?.kind === 'piece') {
          if (this.inTray(x, y)) g.selectPiece(this.traySlotAt(x));
        } else {
          const target = this.cardTarget(this.boardCell(x, y));
          if (target) g.selectAt(target.gx, target.gy);
        }
        return;
      }
      const card = this.cardDrag;
      if (card?.id === p.id) {
        this.clearCardDrag();
        if (this.g.hand[card.card.i] !== card.type || !this.canUseCard(card.card.i)) return;
        const { x, y } = this.local(p);
        if (p.event?.type === 'touchcancel') return;
        if (!card.ghost && Math.hypot(x - card.x0, y - card.y0) < 14) {
          this.g.useCard(card.card.i);
          return;
        }
        const target = this.cardTarget(this.boardCell(x, y - card.lift));
        if (target) {
          this.g.useCard(card.card.i);
          this.g.selectAt(target.gx, target.gy);
          if (this.g.selectMode) this.g.cancelSelect();
        }
        return;
      }
      if (!this.drag || p.id !== this.drag.id) return;
      const d = this.drag;
      this.drag = null;
      d.view.destroy();
      if (this.paused || p.event?.type === 'touchcancel') return;
      const { x, y } = this.local(p);
      d.x = x; d.y = y;
      const { gx, gy } = this.dropCell(d);
      // 회전 카드로 돌릴 수 있게 된 블록은 집었다가 그 자리에서 놓으면(탭) 90° 돈다
      const tap = d.slot !== HOLD && Math.hypot(x - d.x0, y - d.y0) < 16;
      if (tap && d.piece.spin) {
        this.tapPiece = null;
        if (this.g.turnPiece(d.slot)) this.saveRun();
        return;
      }
      if (tap && (this.mode === 'normal' || this.mode === 'zen') && this.inTray(x, y) && this.traySlotAt(x) === d.slot
          && this.g.tray[d.slot] === d.piece && this.g.canPlaceSomehow(d.piece)) {
        this.tapPiece = this.selectedPiece()?.slot === d.slot ? null : { slot: d.slot, piece: d.piece };
        this.cardPointer = null;
        return;
      }
      this.tapPiece = null;
      if (d.slot !== HOLD && this.inHold(x, y - d.lift * 0.5) && !this.paused) {
        if (this.g.stash(d.slot)) this.saveRun();
        else audio.play('back');
        return;
      }
      if (!this.paused && this.g.canPlaceNow() && this.g.fits(d.piece, gx, gy) && (!this.tutorial || this.tutorial.allowDrop(gx, gy))) {
        this.hint = null;
        this.g.placePiece(d.slot, gx, gy);
      } else {
        this.tutorial?.retry();
        audio.play('back');
      }
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', (p: Phaser.Input.Pointer) => {
      this.cardPointer = null;
      if (this.cardPress?.id === p.id) this.cardPress = null;
      if (this.cardAimId === p.id) this.cardAimId = null;
      else if (this.cardDrag?.id === p.id) this.clearCardDrag();
      else up(p);
    });
    this.input.on('gameout', () => { this.cardPointer = null; });
    // Esc 는 main.ts 가 뒤로 가기와 같이 처리한다.
    // 창 포커스를 잃거나(blur) 휴대폰 웹에서 탭을 바꾸거나 화면이 꺼지면(hidden) 저절로 멈춘다
    this.game.events.on('blur', this.autoPause, this);
    this.game.events.on('hidden', this.autoPause, this);
    this.events.once('shutdown', () => { this.game.events.off('blur', this.autoPause, this); this.game.events.off('hidden', this.autoPause, this); });
  }

  autoPause() {
    this.saveRun();
    if (!this.paused && !this.overModal && this.mode !== 'tutorial') this.openPause();
  }

  // 드래그 중 블록 좌상단 → 보드 칸 좌표
  private dropCell(d: Drag) {
    const left = d.x - (d.piece.w * CS) / 2, top = d.y - (d.piece.h * CS) / 2 - d.lift;
    const x = (left - BX - PAD) / CS, y = (top - BY - PAD) / CS;
    return this.tutorial?.snapDrop(x, y) ?? { gx: Math.round(x), gy: Math.round(y) };
  }

  // Fx 구현 (logic.ts → 화면)
  tween(ms: number, fn: (p: number) => void) { return new Promise<void>((resolve) => this.tweensQ.push({ t: 0, ms, fn, resolve })); }
  private uiAnim(ms: number, fn: (p: number) => void) { return new Promise<void>((resolve) => this.uiAnims.push({ t: 0, ms, fn, resolve })); }
  play(name: SoundName, a?: number, b?: number) { audio.play(name, a, b); }
  blockColor(color: number, gold: boolean) { return gold ? GOLD_HEX : hexToInt(skinById(this.skinId).colors[color] ?? '#ffffff'); }

  // 파편 (최대 600개)
  burst(cx: number, cy: number, colors: number[], count: number, speed = 1) {
    if (reduced()) count = Math.ceil(count / 3);
    const px = this.bx(cx), py = this.by(cy);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, sp = (120 + Math.random() * 450) * speed;
      const spark = i % 4 === 0;
      const img = this.add.image(px, py, spark ? 'trace_01' : 'shard').setTint(colors[i % colors.length]);
      if (spark) img.setDisplaySize(26, 6);
      else { const s = 5 + Math.random() * 9; img.setDisplaySize(s, s); }
      this.fxLayer.add(img);
      this.particles.push({ img, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120, life: 0, max: spark ? 0.3 + Math.random() * 0.25 : 0.5 + Math.random() * 0.6, vr: (Math.random() - 0.5) * 18, spark, gravity: 930, fade: true });
    }
    while (this.particles.length > 600) this.particles.shift()!.img.destroy();
  }
  ring(cx: number, cy: number, r: number, color: number) {
    const img = this.add.image(this.bx(cx), this.by(cy), 'ring').setTint(color).setScale(0);
    this.fxLayer.add(img);
    this.rings.push({ img, t: 0, max: 0.45, r: (r * CS * 2.4) / 128 });
  }
  explosion(cx: number, cy: number) {
    const px = this.bx(cx), py = this.by(cy);
    // 만화 폭발 딱지가 튀어나왔다 사라진다
    const pow = this.add.image(px, py, 'burst').setAngle(Math.random() * 40 - 20).setDisplaySize(CS * 1.2, CS * 1.2);
    this.fxLayer.add(pow);
    const s1 = pow.scale;
    this.tweens.chain({ targets: pow, tweens: [
      { scale: s1 * 3.2, duration: 110, ease: 'Back.Out' },
      { scale: s1 * 3.6, alpha: 0, duration: 260, delay: 90 },
    ], onComplete: () => pow.destroy() });
    const puffs = reduced() ? 2 : 6;
    for (let i = 0; i < puffs; i++) {
      const a = Math.random() * Math.PI * 2;
      const img = this.add.image(px, py, 'smoke_04').setTint(0x8d8478).setAlpha(0.55).setDisplaySize(CS * 1.6, CS * 1.6).setAngle(Math.random() * 360);
      this.fxLayer.addAt(img, 0);
      this.particles.push({ img, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90 - 40, life: 0, max: 0.9, vr: (Math.random() - 0.5) * 2, spark: false, gravity: -40, fade: true });
    }
  }
  floatText(cx: number, cy: number, str: string, color: number, size: number) {
    if (this.mode === 'tutorial') return;
    const t = text(this, this.bx(cx), this.by(cy), str, size, hex(color), { stroke: C.inkS, strokeW: Math.max(5, size * 0.18) });
    this.textLayer.add(t);
    this.floats.push({ obj: t, t: 0, rot: (Math.random() - 0.5) * 0.3, x: t.x, y: t.y });
  }
  // 가운데 배너. 글자가 하나씩 튀어나온다 (동시에 여러 배너가 뜨면 세로로 쌓아 겹치지 않게 한다)
  banner(str: string, kind: BannerKind = '') {
    if (this.mode === 'tutorial') return;
    const slots = [0, -72, 72, -144];
    const used = new Set(this.activeBanners.map((b) => b.slot));
    const slot = slots.find((s) => !used.has(s)) ?? 0;
    const c = this.add.container(0, -BS / 2 + BS * 0.42 + slot);
    const entry = { c, slot };
    this.activeBanners.push(entry);
    const release = () => {
      const idx = this.activeBanners.indexOf(entry);
      if (idx >= 0) this.activeBanners.splice(idx, 1);
    };
    c.once('destroy', release);
    this.bannerLayer.add(c);
    if (kind === 'info') {
      const t = text(this, 0, 0, str, 28, inkOn(C.yellow), { maxW: BS - 40 });
      const g = inkBox(this.add.graphics(), -t.width / 2 - 20, -t.height / 2 - 8, t.width + 40, t.height + 16, C.yellow, { shadow: 5 });
      c.add([g, t]);
    } else if (!lang().splitLetters) {
      // 글자가 이어지는 문자(아랍·데바나가리·벵골)는 통째로 한 덩어리로 튀게 한다
      const color = kind === 'overload' ? C.yellowS : kind === 'red' ? C.redS : C.light;
      c.add(text(this, 0, 0, str, kind === 'overload' ? 60 : 52, color, { stroke: C.inkS, strokeW: 9, shadow: 5, maxW: BS + 40 }));
    } else {
      const size = kind === 'overload' ? 64 : 56;
      const color = kind === 'overload' ? C.yellowS : kind === 'red' ? C.redS : C.light;
      const letters = graphemes(str).map((ch) => text(this, 0, 0, ch, size, color, { stroke: C.inkS, strokeW: 9, shadow: 5 }));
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
  // 흔들림은 trauma 제곱에 비례
  shake(a: number) { if (!reduced()) this.trauma = Math.min(1, this.trauma + a / 18); }
  // 히트스톱: 큰 타격 때 잠깐 멈춤
  hitstop(ms: number) { if (!reduced()) this.freezeUntil = Math.max(this.freezeUntil, performance.now() + ms); }
  flash(a: number) { this.boardFlash = Math.max(this.boardFlash, reduced() ? a * 0.3 : a); }
  punch(a: number) { if (!reduced()) this.punchA = Math.max(this.punchA, a); }
  pulse(color: number, a: number) { this.backdrop.pulse(color, a); }
  buzz(heavy = false) { audio.buzz(heavy); }
  feverChanged(on: boolean) {
    this.feverShown = -1;
    if (!on) return;
    audio.sample('jingle_reward', 0.7, 1.15);
    this.backdrop.pulse(0xff7a1a, 0.9);
    this.feverPulse = 0;
  }
  jokerClear() {
    const face = this.add.image(DW / 2, BY + BS / 2, 'joker-face')
      .setDisplaySize(184, 184).setName('jokerFace');
    this.root.add(face);
    this.root.bringToTop(this.dragLayer);
    if (!reduced()) this.tweens.add({ targets: face, angle: { from: -12, to: 0 }, duration: 260, ease: 'Back.Out' });
    this.time.delayedCall(620, () => face.destroy());
  }

  // 올 클리어: 판 전체에 금빛 폭죽, 큰 섬광, 축하 징글
  allClear() {
    audio.sample('jingle_best', 0.9);
    audio.play('chime', 4, 6);
    this.flash(0.8);
    this.shake(10);
    this.punch(0.06);
    this.backdrop.pulse(GOLD_HEX, 1);
    this.ring(N / 2, N / 2, 4.5, GOLD_HEX);
    this.ring(N / 2, N / 2, 3, 0xffffff);
    const colors = [GOLD_HEX, 0xffffff, 0xff4d5e, 0x3d8bff, 0x3ccf6e];
    for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) this.burst(x + 1, y + 1, colors, 14, 1.2);
  }
  chestOpened(coins: number) {
    addCoins(coins);
    audio.sample('coin', 0.9);
  }

  tally(_base: number, mul: number, _label: string) {
    if (this.mode !== 'tutorial') audio.slam(mul);
  }

  statsChanged() {
    const g = this.g;
    if (g.mode === 'stage' && g.stage) {
      const n = g.stage.goal.n, v = Math.min(n, g.stageProgress());
      this.bestText.setText(`${fmt(v)}/${fmt(n)}`).setColor(v >= n ? hex(C.green) : C.text);
    }
    this.chips.removeAll(true);
    const chips: [string, number][] = [];
    if (g.piecesLeft !== Infinity) chips.push([t('hud.blocksLeft', { n: Math.max(0, g.piecesLeft) }), C.blue]);
    if (g.frozenMs > 0) chips.push([t('hud.frozen'), C.blue]);
    let x = 0;
    for (const [label, bg] of chips) {
      const t = text(this, x + 14, 0, label, 20, inkOn(bg), { origin: [0, 0.5] });
      const w = t.width + 28;
      this.chips.add([inkBox(this.add.graphics(), x, -16, w, 32, bg, { r: 12, shadow: 3, line: 3, bevel: true }), t]);
      x += w + 14;
    }
  }

  // 카드
  handChanged(newIndex = -1) {
    const g = this.g;
    const teaching = this.mode === 'tutorial';
    this.handC.setVisible(!teaching || !!g.hand.length);
    // 칸·줄 선택 패널
    const s = g.selectMode;
    this.selectPanel.setVisible(!!s && !teaching);
    if (s && !teaching) {
      // 블록을 고르는 회전 카드는 아래 블록이 보여야 하므로 안내를 판 위에 띄운다
      this.selectPanel.setPosition(TX + TW / 2, s.kind === 'piece' ? BY + BS / 2 : TY + TH / 2);
      this.selectMsg.setText(this.cardHint(s.type));
      const lines = s.kind === 'lines';
      this.axisBtns.forEach((b, i) => {
        b.setVisible(lines);
        b.setAlpha((i === 0) === (s.axis === 'row') ? 1 : 0.5);
      });
    }
    // 같은 손패면 활성 상태만 갱신
    const sig = `${teaching}:${g.hand.join(',')}`;
    const disabled = g.busy || g.over || g.timeUp || !!g.selectMode || this.paused;
    if (this.handC.getData('sig') === sig && newIndex < 0) {
      for (const cv of this.cards) cv.c.setAlpha(disabled ? 0.5 : 1);
      return;
    }
    this.handC.setData('sig', sig);
    this.handC.removeAll(true);
    this.cards = [];
    if (!g.hand.length) return;
    const n = g.hand.length, gap = 112;
    g.hand.forEach((type, i) => {
      const info = CARD_INFO[type];
      const x = DW / 2 + (i - (n - 1) / 2) * gap;
      const c = this.add.container(x, HAND_Y);
      const face = this.add.image(0, 0, `card-${info.color}`).setScale(CARD_SC);
      const icon = this.add.image(-3, -8, info.icon).setDisplaySize(44, 44).setTint(C.ink);
      const corner = text(this, -27, -45, info.corner, 20, '#faf4e6', { stroke: '#1f1d1a', strokeW: 5 });
      const name = text(this, -3, 43, t(`card.${type}` as Key), 16, '#faf4e6', { stroke: '#1f1d1a', strokeW: 5, maxW: 82 });
      const shine = this.add.image(0, 0, 'card-shine').setScale(CARD_SC).setAlpha(0);
      c.add([face, icon, corner, name, shine]);
      name.setVisible(!teaching);
      // 카드 레벨 (Lv2 부터)
      const lv = g.cardLevel(type);
      if (lv > 1) c.add(text(this, 26, -45, String(lv), 18, C.yellowS, { stroke: '#1f1d1a', strokeW: 5 }).setName('cardLv'));
      c.setSize(100, 130).setInteractive({ useHandCursor: true });
      c.setData('type', type);
      const cv: CardView = { c, shine, baseX: x, hover: false, i, type };
      c.on('pointerover', () => { cv.hover = true; });
      c.on('pointerout', () => { cv.hover = false; });
      c.on('pointermove', (p: Phaser.Input.Pointer) => { cv.c.setData('u', Phaser.Math.Clamp((p.worldX - this.root.x - cv.c.x) / 92, -0.5, 0.5)); });
      if (info.pick === 'cell') {
        c.on('pointerdown', (p: Phaser.Input.Pointer) => {
          if (teaching && g.selectMode?.cardIndex === i) g.cancelSelect();
          if (!this.canUseCard(i)) return;
          this.tapPiece = null;
          const { x, y } = this.local(p);
          this.cardDrag = { id: p.id, card: cv, type, x, y, x0: x, y0: y, lift: p.wasTouch ? TOUCH_DRAG_LIFT : 0, ghost: null };
        });
      } else {
        c.on('pointerdown', (p: Phaser.Input.Pointer) => {
          if (!this.cardPress && this.canUseCard(i)) this.cardPress = { id: p.id, card: cv };
        });
        c.on('pointerup', (p: Phaser.Input.Pointer) => {
          if (this.cardPress?.id === p.id && this.cardPress.card === cv && p.event?.type !== 'touchcancel' && this.canUseCard(i)) {
            this.tapPiece = null;
            g.useCard(i);
          }
        });
      }
      c.setAlpha(disabled ? 0.5 : 1);
      this.handC.add(c);
      this.cards.push(cv);
      if (i === newIndex && !reduced()) {
        c.y = HAND_Y + 90; c.setAngle(25).setScale(0.4).setAlpha(0);
        this.tweens.add({ targets: c, y: HAND_Y, angle: 0, scale: 1, alpha: 1, duration: 500, ease: 'Back.Out' });
      }
    });
  }

  private cardHint(type: CardType) {
    switch (type) {
      case 'bomb': return t('sel.bomb', { n: this.g.selectMode?.lines.length ?? 0, m: this.g.bombLines() });
      case 'cross': case 'hammer': case 'color': case 'rotate': case 'vortex': case 'laser': case 'copy':
      case 'magnetize': case 'electro': case 'fission': case 'tunnel': return t(`sel.${type}`);
      default: return t(`cardHint.${type}`);
    }
  }

  showCard(type: CardType, preview: CardPreview, applied: boolean) {
    this.cardCast = { type, preview, began: performance.now(), applied };
  }

  cardOutcome(label: string) {
    if (this.cardCast) {
      this.cardCast.label = label;
      this.cardCast.began = performance.now();
    }
  }

  private aimedCard() {
    const g = this.g, s = g.selectMode, drag = this.cardDrag;
    const held = this.cardPress?.card ?? this.cards.find((c) => c.hover);
    const type = s?.type ?? drag?.type ?? (held && this.canUseCard(held.i) ? held.type : undefined);
    if (!type) return null;
    const point = drag ?? this.cardPointer;
    const cell = point && this.boardCell(point.x, point.y - (drag?.lift ?? 0));
    const anchor: BoardCell | undefined = cell ? [cell.gx, cell.gy] : undefined;
    const target = this.cardTarget(cell);
    // 드래그와 탭 모두 손을 떼기 전 같은 범위를 확인한다.
    if (s?.kind === 'lines') {
      const lines = [...s.lines];
      if (!anchor && !lines.length) lines.push({ axis: s.axis, idx: 3 });
      if (anchor) {
        const idx = s.axis === 'row' ? anchor[1] : anchor[0];
        if (!lines.some((l) => l.axis === s.axis && l.idx === idx)) lines.push({ axis: s.axis, idx });
      }
      return { type, preview: g.previewCard(type, anchor, lines) };
    }
    if (s?.kind === 'piece') {
      const slot = point && this.inTray(point.x, point.y) ? this.traySlotAt(point.x) : undefined;
      return { type, preview: g.previewCard(type, undefined, undefined, slot !== undefined && g.tray[slot] ? slot : undefined) };
    }
    if ((s?.kind === 'cell' || drag) && anchor && !target) return { type, preview: { cells: [], anchor, valid: false } };
    if ((s?.kind === 'cell' || drag) && target) return { type, preview: g.previewCard(type, [target.gx, target.gy]) };
    if (CARD_INFO[type].pick === 'cell') {
      // 터치에서도 대표 범위가 먼저 보여야 한다. 실제 계산은 놓을 칸에 맞게 바뀐다.
      const example: BoardCell | undefined = type === 'hammer' || type === 'color' || type === 'copy'
        ? g.board.flatMap((row, y) => row.flatMap((b, x) => b ? [[x, y] as BoardCell] : []))
          .sort(([ax, ay], [bx, by]) => Math.abs(ax - 3) + Math.abs(ay - 3) - Math.abs(bx - 3) - Math.abs(by - 3))
          .find((pos) => g.previewCard(type, pos).valid)
        : [3, 3];
      return { type, preview: g.previewCard(type, example) };
    }
    const lines = type === 'bomb' ? [{ axis: 'row' as const, idx: 3 }] : undefined;
    return { type, preview: g.previewCard(type, undefined, lines) };
  }

  private drawCardFeedback(now: number) {
    const layer = this.cardBoardFx.clear(), tray = this.cardTrayFx.clear();
    const cast = this.cardCast;
    const elapsed = cast ? now - cast.began : 0;
    if (cast?.applied && elapsed >= 1190) this.cardCast = null;
    const aimed = this.aimedCard();
    const displayedCast = this.cardCast && (!this.cardCast.applied || !aimed) ? this.cardCast : null;
    const active = displayedCast ?? aimed;
    this.bannerLayer.setVisible(!this.g.selectMode && !this.cardDrag && !displayedCast);
    this.currentCardPreview = active?.preview ?? null;
    this.cardCue.setVisible(!!active && !this.tutorial && !this.g.selectMode && !this.paused && !this.overModal);
    if (!active || this.paused || this.overModal) return;
    const { type, preview } = active;
    const grid = { x: this.cellX(0), y: this.cellY(0), size: CS };
    const applied = displayedCast?.applied;
    const appear = applied ? Math.max(0, 1 - elapsed / 980) : 1;
    if (preview.cells.length || preview.anchor) drawCardScope(layer, type, preview, grid, appear);
    else if (this.g.selectMode?.kind === 'cell' && !this.tutorial) {
      layer.lineStyle(5, 0xffde85, 0.8).strokeRect(grid.x + 2, grid.y + 2, N * CS - 4, N * CS - 4);
    }
    const slots = preview.slots?.map((slot) => this.slotPosition(slot)) ?? [];
    for (const at of slots) drawCardSlot(tray, type, at, this.slotW - 22, TH - 28, appear);
    if (preview.timer && !this.tutorial) {
      const clock = this.mode === 'time' ? { x: 617, y: 155, w: 153 } : { x: profile.settings.lefty ? 185 : 535, y: 222, w: 322 };
      drawCardSlot(tray, type, clock, clock.w, 58, appear);
    }
    if (this.cardCue.visible) {
      const none = type !== 'joker' && !preview.cells.length && !preview.slots?.length && !preview.timer;
      const outcome = none ? t('cardHint.none') : CARD_INFO[type].pick ? t(`card.${type}`) : this.cardHint(type);
      const label = applied ? displayedCast?.label ?? outcome : this.cardHint(type);
      this.cardCueIcon.setTexture(CARD_INFO[type].icon).setDisplaySize(26, 26);
      if (this.cardCueLabel.text !== label) this.cardCueLabel.setText(label).setFontSize(20).setScale(Math.min(1, 376 / Math.max(1, this.cardCueLabel.width)));
      this.cardCue.setAlpha(applied ? Math.min(1, (1190 - elapsed) / 190) : 1);
    }
    if (!applied) return;
    const calm = reduced() || lowSpec();
    if (slots.length) {
      const center = slots[Math.floor(slots.length / 2)];
      drawCardPixels(tray, type, center, slots, elapsed, calm, lowSpec());
    } else {
      const spot = preview.anchor ?? preview.cells[Math.floor(preview.cells.length / 2)] ?? [3.5, 3.5];
      const focus = cardCellCenter(grid, spot);
      const points = preview.cells.map((c) => cardCellCenter(grid, c));
      drawCardPixels(layer, type, focus, points, elapsed, calm, lowSpec());
    }
  }

  private cardGhost(cv: CardView) {
    const ghost = this.add.container(cv.c.x, cv.c.y);
    for (const ch of cv.c.list) {
      if (ch instanceof Phaser.GameObjects.Image && ch !== cv.shine) {
        ghost.add(this.add.image(ch.x, ch.y, ch.texture.key).setScale(ch.scaleX, ch.scaleY).setTint(ch.tintTopLeft));
      }
    }
    return ghost;
  }

  // 쓴 카드가 보드로 날아가는 연출
  flyCard(i: number) {
    audio.play('whoosh');
    if (reduced() || lowSpec()) return;
    const cv = this.cards[i];
    if (!cv) return;
    const ghost = this.cardGhost(cv);
    this.root.add(ghost);
    this.tweens.add({ targets: ghost, x: BX + BS / 2, y: BY + BS / 2, angle: Math.random() < 0.5 ? -200 : 200, scale: 1.6, alpha: 0, duration: 500, ease: 'Cubic.Out', onComplete: () => ghost.destroy() });
  }

  turnEnded() {
    if (this.tutorial) { this.tutorial.onTurnEnded(); return; }
    if (this.g.over) return;
    this.saveRun();
    // 이어하기 전에 이미 프로필에 반영한 몫은 빼고 센다
    this.announce(checkAchievements(ctxFrom(sinceCommit(this.g.runStats, this.committed), this.g.score, false, this.mode)));
  }

  private announce(list: typeof ACHIEVEMENTS) {
    list.forEach((a, k) => this.time.delayedCall(k * 2600, () => {
      toast(this, achName(a), t('toast.achievement', { n: a.reward }));
      audio.sample('jingle_achieve', 0.7);
    }));
  }

  // 카드를 쓸 때마다 경험치 +1. 횟수를 다 채우면 카드 화면에서 코인으로 올릴 수 있다고 알림
  // (튜토리얼은 정해진 판이라 세지 않는다)
  cardUsed(type: CardType) {
    if (this.mode === 'tutorial') return;
    if (!gainCardXp(type)) return;
    this.time.delayedCall(600, () => {
      toast(this, t('toast.cardReady', { card: t(`card.${type}` as Key), n: levelOf(type) + 1 }), t('toast.cardReadySub'), CARD_INFO[type].icon);
      audio.sample('jingle_achieve', 0.6);
    });
  }

  // 게임 오버 / 이어하기
  gameOver() {
    if (this.mode === 'tutorial') return;
    clearSavedRun();
    const g = this.g;
    const daily = this.mode === 'daily', timed = this.mode === 'time', zen = this.mode === 'zen', weekly = this.mode === 'weekly';
    const stageRes = this.mode === 'stage' ? this.commitStage() : null; // 별·보상을 먼저 저장 (업적이 읽도록)
    // 이번 판 기록을 프로필에 반영 (이어하기 후 다시 끝나면 늘어난 만큼만)
    const run = g.runStats, prev = this.committed;
    const delta = sinceCommit(run, prev);
    const missions = recordRun({ mode: this.mode, score: g.score, run, delta, first: !prev.counted, won: g.stageWon });
    const tot = profile.totals;
    const records = { combo: run.maxCombo > tot.maxCombo && run.maxCombo >= 3, chain: run.maxChain > tot.maxChain && run.maxChain >= 3, hit: run.bestHit > tot.bestHit && tot.games > 0 };
    const endedAt = performance.now();
    const elapsedMs = Math.round(endedAt - this.runStart);
    const playMs = prev.playMs + elapsedMs;
    profile.totals = { ...addRun(tot, delta), games: tot.games + (prev.counted ? 0 : 1), playMs: tot.playMs + elapsedMs };
    this.runStart = endedAt;
    const coinTarget = Math.floor(g.score * ECONOMY.coinsPerScore * (zen ? 0.5 : 1));
    const earned = stageRes ? 0 : coinTarget - prev.coins; // 스테이지는 점수 코인 대신 별 보상
    let bonus = 0;
    let newBest = false;
    if (zen) {
      if (g.score > profile.zenBest) { profile.zenBest = g.score; newBest = g.score > 0; }
    } else if (weekly) {
      const w = profile.weekly, key = thisWeek().key;
      if (w.week < key) Object.assign(w, { week: key, best: 0, rewarded: false }); // 기록 주가 이번 주보다 뒤면(날짜 되돌림) 그대로: 주간 보상을 두 번 받지 못하게
      if (g.score > w.best) { w.best = g.score; newBest = g.score > 0; }
      if (!prev.counted) w.plays++;
      if (!w.rewarded) { w.rewarded = true; bonus = WEEKLY_REWARD; }
    } else if (daily) {
      const d = dailyToday();
      if (g.score > d.best) { d.best = g.score; newBest = g.score > 0; }
      if (!prev.counted) d.plays++;
      if (!d.rewarded) { d.rewarded = true; bonus = ECONOMY.dailyReward; this.bumpStreak(); }
    } else if (timed) {
      if (g.score > profile.timeBest) { profile.timeBest = g.score; newBest = true; }
    } else if (!stageRes && g.score > profile.best) { profile.best = g.score; newBest = true; }
    this.committed = { ...run, coins: coinTarget, counted: true, playMs };
    addCoins(earned + bonus);
    save();
    const got = checkAchievements(ctxFrom(MagnetGameStatsZero(), g.score, daily, this.mode));
    this.time.delayedCall(900, () => this.announce(got));
    // 오늘의 미션 (업적 알림 다음에)
    const misToasts: [string, string][] = missions.done.map((m) => [t('toast.mission', { n: m.reward }), missionText(m)]);
    if (missions.bonus) misToasts.push([t('toast.missionBonus'), t('toast.missionBonusSub', { n: MISSION_BONUS })]);
    misToasts.forEach(([title, sub], k) => this.time.delayedCall(900 + (got.length + k) * 2600, () => {
      toast(this, title, sub, 'gi-checklist');
      audio.sample('jingle_achieve', 0.7);
    }));
    if (newBest) this.time.delayedCall(700, () => audio.sample('jingle_best', 0.8));
    if (stageRes) { this.showStageResult(stageRes); return; } // 스테이지는 순위표에 보내지 않는다
    if (zen || weekly || g.revived) { this.showGameOver(earned + bonus, bonus, newBest, null, records); return; }
    // 순위표에 보낸다 (결과는 게임 오버 창에 나중에 채운다)
    const pending: PendingScore = { mode: daily ? 'daily' : timed ? 'time' : 'normal', score: g.score, turns: Math.max(1, run.turns), seconds: Math.round(playMs / 1000), day: daily ? this.runDay : undefined };
    this.showGameOver(earned + bonus, bonus, newBest, pending, records);
  }

  // 스테이지 결과: 별 기록과 보상(새로 딴 별마다 + 10·20·30 스테이지 첫 성공 보너스)을 저장
  private commitStage() {
    const st = this.stageDef(), g = this.g;
    const stars = g.stageWon ? starsFor(st, Math.max(0, g.piecesLeft)) : 0;
    const key = String(st.id);
    if (!profile.stages) profile.stages = {};
    const prevStars = profile.stages[key] ?? 0;
    const first = stars > 0 && prevStars === 0;
    const milestone = first ? (st.boss ? STAGE_REWARD.boss : st.id % 10 === 0 ? STAGE_REWARD.milestone : 0) : 0;
    if (first && st.boss) profile.totals.bosses++;
    if (stars > prevStars) profile.stages[key] = stars;
    // 챕터를 모두 3별로 깨면 한 번 보상
    const ch = chapterOf(st.id);
    const chapter = stars === 3 && chapterDone(ch.n) && !profile.chapters.includes(ch.n) ? CHAPTER_REWARD : 0;
    if (chapter) profile.chapters = [...profile.chapters, ch.n];
    const coins = Math.max(0, stars - prevStars) * STAGE_REWARD.perStar + milestone + chapter;
    if (coins) addCoins(coins); else save();
    return { st, stars, prevStars, coins, milestone, chapter, fuse: g.fuseBlown };
  }

  private showStageResult(r: { st: StageDef; stars: number; prevStars: number; coins: number; milestone: number; chapter: number; fuse: boolean }) {
    const g = this.g, won = r.stars > 0, next = won ? stageById(r.st.id + 1) : null;
    const H = won ? (next ? 860 : 770) : 700, T = -H / 2;
    if (r.chapter) this.time.delayedCall(1400, () => { toast(this, t('toast.chapter', { n: r.chapter }), t(`chapter.${chapterOf(r.st.id).n}` as Key), 'gi-stairs-goal'); audio.sample('jingle_reward', 0.8); });
    const m = modal(this, 600, H);
    this.overModal = m;
    m.layer.setName('stageResult');
    const b = m.box;
    if (won) this.time.delayedCall(250, () => audio.sample('jingle_best', 0.8));
    b.add(text(this, 0, T + 70, won ? t(r.st.boss ? 'stage.bossClear' : 'stage.clear') : t(r.fuse ? 'stage.failFuse' : 'stage.fail'), 60, won ? C.yellowS : C.redS, { stroke: C.inkS, strokeW: 9, shadow: 5, maxW: 540 }));
    b.add(text(this, 0, T + 140, `${t('stage.hud', { n: r.st.id })} · ${stageGoalText(r.st)}`, 22, C.dim, { font: BODY, bold: true, maxW: 540 }));
    // 별 3개: 딴 별이 하나씩 튀어나온다
    const stars = [-1, 0, 1].map((k, i) => {
      const x = k * 150, y = T + 250 + (k ? 14 : 0), s = k ? 104 : 124;
      b.add(this.add.image(x + 6, y + 6, 'k-star').setDisplaySize(s, s).setTint(C.ink));
      const img = this.add.image(x, y, 'k-star').setDisplaySize(s, s).setTint(i < r.stars ? GOLD_HEX : C.paper2);
      img.setName(`stageStar${i}`);
      b.add(img);
      return img;
    });
    stars.forEach((img, i) => {
      if (i >= r.stars || reduced()) return;
      const sc = img.scale;
      img.setScale(0).setAngle(-40);
      this.tweens.add({ targets: img, scale: sc, angle: 0, delay: 350 + i * 260, duration: 380, ease: 'Back.Out', onStart: () => audio.play('chime', i + 1, i + 2) });
    });
    b.add(text(this, 0, T + 340, starRuleText(r.st), 18, C.dim, { font: BODY, bold: true, maxW: 540 }));
    const rows: [string, string][] = [
      [t(`stage.k.${r.st.goal.kind}` as Key), `${fmt(Math.min(r.st.goal.n, g.stageProgress()))}/${fmt(r.st.goal.n)}`],
      [t('stage.leftLabel'), fmt(Math.max(0, g.piecesLeft))],
      [t('stage.scoreLabel'), fmt(g.score)],
    ];
    rows.forEach(([label, v], i) => {
      const y = T + 400 + i * 44;
      b.add(text(this, -230, y, label, 24, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: 300 }));
      b.add(text(this, 230, y, v, 30, C.text, { origin: [1, 0.5] }));
    });
    if (won) {
      const coinRow = this.add.container(0, T + 560);
      coinRow.add(this.add.circle(-80, 0, 20, C.yellow).setStrokeStyle(4, C.ink));
      coinRow.add(text(this, -80, 0, 'C', 20, inkOn(C.yellow)));
      coinRow.add(text(this, -46, 0, `+${r.coins}`, 40, C.text, { origin: [0, 0.5] }));
      const note = r.chapter ? t('stage.chapterBonus', { n: r.chapter }) : r.milestone ? t('stage.milestone', { n: r.milestone }) : !r.coins ? t('stage.noReward') : r.stars > r.prevStars && r.prevStars ? t('stage.newStars') : '';
      if (note) coinRow.add(text(this, 0, 40, note, 18, C.dim, { font: BODY, bold: true, maxW: 520 }));
      b.add(coinRow);
    }
    ads.preload(true);
    let leaving = false;
    const leave = async (fn: () => void) => {
      if (leaving) return;
      leaving = true;
      await ads.afterGame(true);
      if (this.sys.isActive()) fn();
    };
    const list = () => void leave(() => this.scene.start('Stage'));
    const again = () => void leave(() => this.startRun('stage'));
    if (next) {
      b.add(button(this, 0, H / 2 - 170, 460, 84, t('stage.next'), () => void leave(() => { this.stageId = next.id; this.startRun('stage'); }), { color: C.red, icon: 'k-right', size: 32 }).setName('stageNext'));
    }
    b.add(button(this, -120, H / 2 - 70, 220, 80, t('over.again'), again, { color: next ? C.blue : C.red, size: 30 }).setName('stageAgain'));
    b.add(button(this, 125, H / 2 - 70, 200, 80, t('stage.list'), list, { color: C.card, icon: 'k-star', size: 26, sound: 'back' }).setName('stageList'));
    m.onBack(list);
  }

  private bumpStreak() {
    const today = todayKey();
    const y = new Date(); y.setDate(y.getDate() - 1);
    profile.streak = { last: today, count: profile.streak.last === todayKey(y) ? profile.streak.count + 1 : profile.streak.last === today ? profile.streak.count : 1 };
  }

  private showGameOver(coins: number, bonus: number, newBest: boolean, pending: PendingScore | null, records: { combo: boolean; chain: boolean; hit: boolean }) {
    const g = this.g, daily = this.mode === 'daily', timed = this.mode === 'time', zen = this.mode === 'zen', weekly = this.mode === 'weekly';
    // 광고·이어하기 버튼 수에 맞춰 창 높이를 정한다 (타임어택·무한·주간은 이어하기 없음)
    const showDouble = ads.rewardedAvailable() && coins > 0;
    const showRevive = !g.revived && !daily && !timed && !zen && !weekly && !this.quitting && ads.rewardedAvailable();
    const H = 830 + ((showDouble ? 1 : 0) + (showRevive ? 1 : 0)) * 92, T = -H / 2;
    const m = modal(this, 600, H);
    this.overModal = m;
    const b = m.box;
    const finished = daily && g.piecesLeft <= 0;
    const title = finished ? t('over.dailyDone') : g.timeUp ? t('over.timeUp') : zen ? t('over.zenDone') : weekly && g.piecesLeft <= 0 ? t('over.weeklyDone') : t('over.title');
    b.add(text(this, 0, T + 70, title, 64, finished || zen ? C.blueS : C.redS, { stroke: C.inkS, strokeW: 9, shadow: 5, maxW: 540 }));
    const big = text(this, 0, T + 160, '0', 88, C.text);
    b.add(big);
    const bestNow = daily ? dailyToday().best : timed ? profile.timeBest : zen ? profile.zenBest : weekly ? profile.weekly.best : profile.best;
    const bestKey = daily ? 'over.dailyBest' : timed ? 'over.timeBest' : zen ? 'over.zenBest' : weekly ? 'over.weeklyBest' : 'over.best';
    b.add(text(this, 0, T + 232, newBest ? t('over.newBest') : t(bestKey, { n: fmt(bestNow) }), newBest ? 32 : 24, newBest ? C.redS : C.dim, { font: newBest ? FONT : BODY, bold: !newBest }));
    // 하이라이트 딱지: 이번 판에 개인 기록을 깬 것 하나 (없으면 가장 센 한 방)
    const rs = g.runStats;
    const hl = records.chain ? t('over.hlChain', { n: rs.maxChain }) : records.combo ? t('over.hlCombo', { n: rs.maxCombo }) : records.hit ? t('over.hlHit', { n: fmt(rs.bestHit) })
      : rs.bestHit >= 300 ? t('over.hlBest', { n: fmt(rs.bestHit) }) : '';
    if (hl) {
      const tag = this.add.container(196, T + 132).setAngle(8).setName('highlight');
      const tt = text(this, 0, 0, hl, 20, inkOn(C.yellow), { maxW: 190 });
      tag.add([inkBox(this.add.graphics(), -tt.width / 2 - 14, -22, tt.width + 28, 44, C.yellow, { r: 6, shadow: 4, line: 3 }), tt]);
      if (records.chain || records.combo || records.hit) tag.add(text(this, tt.width / 2 + 6, -26, 'NEW', 16, C.light, { stroke: C.inkS, strokeW: 5 }).setAngle(14));
      b.add(tag);
      if (!reduced()) { tag.setScale(0); this.tweens.add({ targets: tag, scale: 1, delay: 700, duration: 360, ease: 'Back.Out' }); }
    }
    const rows: [string, number][] = [[t('over.lines'), g.runStats.lines], [t('over.bombs'), g.runStats.bombs], [t('over.out'), g.runStats.shatter], [t('over.combo'), g.runStats.maxCombo], [t('over.chain'), g.runStats.maxChain], [t('over.cards'), g.runStats.cards]];
    const vals = rows.map(([label], i) => {
      const y = T + 292 + i * 40;
      b.add(text(this, -230, y, label, 24, C.dim, { origin: [0, 0.5], font: BODY, bold: true }));
      const v = text(this, 230, y, '0', 30, C.text, { origin: [1, 0.5] });
      b.add(v);
      return v;
    });
    // 코인 보상
    const coinRow = this.add.container(0, T + 548);
    coinRow.add(this.add.circle(-80, 0, 20, C.yellow).setStrokeStyle(4, C.ink));
    coinRow.add(text(this, -80, 0, 'C', 20, inkOn(C.yellow)));
    const coinText = text(this, -46, 0, `+${coins}`, 40, C.text, { origin: [0, 0.5] });
    coinRow.add(coinText);
    if (bonus) coinRow.add(text(this, 0, 38, t(weekly ? 'over.weeklyBonus' : 'over.dailyBonus', { n: bonus }), 18, C.dim, { font: BODY, bold: true }));
    b.add(coinRow);
    if (!pending) {
      const note = g.revived ? t('over.rankRevived') : weekly ? t('over.weeklyNote', { n: profile.weekly.plays }) : t('over.zenNote', { n: g.runStats.turns });
      b.add(text(this, 0, T + 650, note, 20, C.dim, { font: BODY, bold: true, maxW: 500 }));
    }
    let leaving = false;
    const leave = async (fn: () => void) => {
      if (leaving) return;
      leaving = true;
      await ads.afterGame();
      if (this.sys.isActive()) fn();
    };
    // 순위: 보내는 중 → 결과. 누르면 순위표로
    if (pending) {
      let status: ScoreSubmission['status'] | 'sending' = 'sending';
      const rankBtn = button(this, 0, T + 650, 460, 64, t('over.rankSending'), () => {
        if (status === 'sending') return;
        if (status === 'queued') { retry(); return; }
        void leave(() => this.scene.start('Rank', { tab: daily ? 'daily' : timed ? 'time' : 'weekly' }));
      }, { color: C.card, icon: 'k-trophy', size: 22 });
      rankBtn.setName('overRank');
      b.add(rankBtn);
      const update = (submission: ScoreSubmission) => {
        if (!rankBtn.scene) return;
        status = submission.status;
        if (submission.status !== 'sent') {
          rankBtn.setLabel(t(submission.status === 'rejected' ? 'over.rankRejected' : submission.status === 'queued' ? 'over.rankSaved' : 'title.rank'));
          return;
        }
        const r = submission.result;
        const info = daily ? r.daily : timed ? r.time : r.weekly;
        rankBtn.setLabel(timed && info ? t('over.rankTime', { r: fmt(info.rank), n: fmt(info.total) })
          : daily && info ? t('over.rankDaily', { r: fmt(info.rank), n: fmt(info.total) })
          : info && r.all ? t('over.rankNormal', { r: fmt(info.rank), a: fmt(r.all.rank) }) : t('title.rank'));
      };
      const retry = () => {
        status = 'sending';
        rankBtn.setLabel(t('over.rankSending'));
        void submitScore(pending).then(update);
      };
      const reconnect = () => { if (status === 'queued' && !document.hidden) retry(); };
      window.addEventListener('online', reconnect);
      window.addEventListener('magnet-rank-resume', reconnect);
      rankBtn.once('destroy', () => {
        window.removeEventListener('online', reconnect);
        window.removeEventListener('magnet-rank-resume', reconnect);
      });
      retry();
    }
    let y = T + 720;
    ads.preload(false);
    // 코인 2배 (보상형 광고)
    if (showDouble) {
      const dbl = button(this, 0, y, 460, 72, t('over.adDouble'), async () => {
        dbl.setEnabled(false);
        if (await ads.showRewarded(t('ad.double'))) {
          addCoins(coins);
          coinText.setText(`+${coins * 2}`);
          audio.sample('jingle_reward', 0.8);
          dbl.destroy();
        } else { dbl.setEnabled(true); this.adFailToast(); }
      }, { color: C.strong, icon: 'k-video', size: 26 });
      b.add(dbl);
      y += 92;
    }
    // 이어하기: 한 판에 한 번, 보상형 광고를 끝까지 보면 (보상형 광고가 없는 웹에서는 버튼 없음)
    if (showRevive) {
      const rv = button(this, 0, y, 460, 72, t('over.reviveAd'), async () => {
        rv.setEnabled(false);
        if (!(await ads.showRewarded(t('ad.revive')))) { rv.setEnabled(true); this.adFailToast(); return; }
        m.close();
        this.overModal = null;
        this.runStart = performance.now();
        this.g.revive();
      }, { color: C.green, icon: 'k-video', size: 26 });
      rv.setName('revive');
      b.add(rv);
      y += 92;
    }
    // 점수 공유: 공유 창(Web Share)을 지원하는 브라우저(주로 휴대폰)에서만 아래 줄에 세 번째 버튼으로
    const canShare = g.score > 0 && typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const restart = button(this, canShare ? -150 : -120, H / 2 - 70, canShare ? 200 : 220, 80, t('over.again'), () => void leave(() => this.startRun(this.mode)), { color: C.red, size: 30 });
    restart.setName('restart');
    b.add(restart);
    const goHome = () => void leave(() => this.scene.start('Title', { checkRate: newBest }));
    b.add(button(this, canShare ? 45 : 125, H / 2 - 70, canShare ? 170 : 200, 80, t('over.home'), goHome, { color: C.card, icon: 'k-home', size: 30, sound: 'back' }).setName('overHome'));
    if (canShare) {
      const share = () => {
        navigator.share({ title: 'Magnet Blast', text: t('share.text', { n: fmt(g.score) }), url: SITE_URL }).catch(() => { /* 사용자가 닫음 */ });
      };
      b.add(button(this, 213, H / 2 - 70, 136, 80, t('over.share'), share, { color: C.yellow, size: 26 }).setName('overShare'));
    }
    m.onBack(goHome);
    // 점수와 기록을 하나씩 세어 올린다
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

  // 튜토리얼 도중 ? 버튼: 도움말을 보는 동안 판을 멈춘다
  openTutorialHelp() {
    if (this.paused || this.overModal || this.hintPending || this.drag) return;
    this.clearCardDrag();
    this.paused = true;
    openHelp(this, { onClose: () => { this.paused = false; this.handChanged(); } });
  }

  openPause() {
    if (this.paused || this.overModal || this.mode === 'tutorial' || this.hintPending) return;
    this.clearCardDrag();
    this.paused = true;
    this.saveRun();
    this.handChanged();
    const zen = this.mode === 'zen' && this.g.runStats.turns > 0;
    const H = zen ? 840 : 740, T = -H / 2;
    const m = modal(this, 520, H);
    m.layer.setName('pause');
    const b = m.box;
    b.add(text(this, 0, T + 80, t('pause.title'), 56, C.text, { maxW: 460 }));
    // 스테이지: 목표를 한 줄로 다시 보여 준다
    const sub = this.mode === 'stage' ? `${t('stage.hud', { n: this.stageId })} · ${stageGoalText(this.stageDef())}` : this.mode === 'weekly' ? this.idleLabel() : '';
    if (sub) b.add(text(this, 0, T + 132, sub, 19, C.dim, { font: BODY, bold: true, maxW: 460 }));
    const resume = () => { m.close(); this.paused = false; this.handChanged(); };
    m.onBack(resume);
    m.onOutside(resume);
    let y = T + 200;
    const add = (btn: Button, h: number) => { btn.y = y; b.add(btn); y += h; };
    add(button(this, 0, 0, 380, 80, t('pause.resume'), resume, { color: C.red, size: 32 }).setName('resume'), 104);
    add(button(this, 0, 0, 380, 76, t('pause.restart'), () => { m.close(); this.paused = false; this.startRun(this.mode); }, { color: C.blue, size: 28 }).setName('pauseRestart'), 100);
    if (zen) add(button(this, 0, 0, 380, 76, t('pause.zenEnd'), () => { m.close(); this.paused = false; this.g.endGame(); }, { color: C.green, size: 28 }).setName('zenEnd'), 100);
    add(button(this, 0, 0, 380, 76, t('help.title'), () => openHelp(this), { color: C.card, icon: 'k-question', size: 28 }).setName('pauseHelp'), 100);
    add(button(this, 0, 0, 380, 76, t('pause.settings'), () => openSettings(this, { onLayout: () => this.layoutTools() }), { color: C.card, icon: 'k-gear', size: 28 }), 100);
    // 점수가 있는 판을 나가면 그냥 버리지 않고 끝낸 판으로 기록한다 (코인·최고 기록·미션·순위 제출이 남고, 결과 창에서 홈으로)
    const quit = () => {
      const g = this.g;
      if (this.mode !== 'stage' && g.score > 0 && !g.over && !g.busy) { m.close(); this.paused = false; this.quitting = true; g.endGame(); return; }
      this.scene.start(this.mode === 'stage' ? 'Stage' : 'Title');
    };
    add(button(this, 0, 0, 380, 76, t('pause.quit'), quit, { color: C.card, icon: 'k-home', size: 28, sound: 'back' }).setName('pauseQuit'), 100);
  }

  // 그리기
  // 블록 한 칸 뷰 (기본 이미지 + 자석 바늘 + 고정 극 + 섬광)
  private makeBlockView(): BlockView {
    const base = this.add.image(0, 0, this.cells, 'flash');
    const needle = this.add.image(0, 0, this.cells, 'needle');
    const pole = this.add.image(0, 0, this.cells, 'pole-N');
    const special = this.add.image(0, -4, 'gi-locked-chest').setDisplaySize(CELL_IN_TEX * 0.6, CELL_IN_TEX * 0.6).setTint(0x1f1d1a).setVisible(false);
    const flash = this.add.image(0, 0, this.cells, 'flash').setAlpha(0);
    const c = this.add.container(0, 0, [base, needle, pole, special, flash]);
    return { c, base, needle, pole, special, flash, key: '', seen: true };
  }

  private syncBlock(v: BlockView, b: BlockLook) {
    const key = cellFrame(b);
    if (v.key !== key) { v.base.setFrame(key); v.key = key; }
    v.needle.setVisible(!!b.mag);
    if (b.mag) v.needle.setRotation(b.mag.angle);
    v.pole.setVisible(!!b.fixed);
    if (b.fixed && v.pole.frame.name !== `pole-${b.fixed}`) v.pole.setFrame(`pole-${b.fixed}`);
    v.special.setVisible(!!b.special);
    let glow = 0;
    if (b.special) {
      const key = SPECIAL_ICON[b.special];
      if (v.special.texture.key !== key) v.special.setTexture(key).setDisplaySize(CELL_IN_TEX * 0.6, CELL_IN_TEX * 0.6);
      glow = reduced() || lowSpec() ? 0.15 : 0.12 + 0.14 * Math.sin(this.clock / 260);
    }
    // 색약 무늬: 무늬만 봐도 같은 색인지 알 수 있게 오른쪽 위 구석에
    const pat = profile.settings.colorblind && !b.gold && !b.stone && !b.special;
    if (pat && !v.pat) { v.pat = this.add.image(CELL_IN_TEX * 0.26, -CELL_IN_TEX * 0.26, this.cells, 'pat-0').setDisplaySize(CELL_IN_TEX * 0.34, CELL_IN_TEX * 0.34); v.c.addAt(v.pat, 1); }
    if (v.pat) { v.pat.setVisible(pat); if (pat && v.pat.frame.name !== `pat-${b.color}`) v.pat.setFrame(`pat-${b.color}`); }
    if (b.chain && !v.chain) { v.chain = this.add.image(0, 0, this.cells, 'ov-chain'); v.c.addAt(v.chain, v.c.length - 1); }
    v.chain?.setVisible(!!b.chain);
    if (b.ice && !v.ice) { v.ice = this.add.image(0, 0, this.cells, 'ov-ice'); v.c.addAt(v.ice, v.c.length - 1); }
    v.ice?.setVisible(!!b.ice);
    // 전자석: 오른쪽 아래 코일 표시 + 은은하게 빛남
    if (b.strong && !v.coil) { v.coil = this.add.image(CELL_IN_TEX * 0.27, CELL_IN_TEX * 0.27, 'gi-tesla-coil').setDisplaySize(CELL_IN_TEX * 0.36, CELL_IN_TEX * 0.36).setTint(0xffe066); v.c.addAt(v.coil, v.c.length - 1); }
    v.coil?.setVisible(!!b.strong);
    if (b.strong) glow = Math.max(glow, reduced() || lowSpec() ? 0.18 : 0.14 + 0.12 * Math.sin(this.clock / 180));
    const fuse = b.fuse ?? 0;
    if (fuse && !v.fuse) {
      v.fuse = this.add.container(-CELL_IN_TEX * 0.22, CELL_IN_TEX * 0.2, [this.add.image(0, 0, this.cells, 'ov-fuse').setScale(0.62), text(this, 0, 3, '', 30, '#faf4e6', { stroke: '#1f1d1a', strokeW: 6 })]);
      v.c.addAt(v.fuse, v.c.length - 1);
    }
    if (v.fuse) {
      v.fuse.setVisible(fuse > 0);
      if (fuse && v.fuseN !== fuse) { (v.fuse.list[1] as Phaser.GameObjects.Text).setText(String(fuse)); v.fuseN = fuse; }
      // 1턴 남으면 덜덜 떨린다
      if (fuse === 1 && !reduced()) v.fuse.setAngle(Math.sin(this.clock / 40) * 12).setScale(1 + 0.08 * Math.sin(this.clock / 90));
      else v.fuse.setAngle(0).setScale(1);
    }
    v.flash.setAlpha(Math.min(0.85, Math.max(glow, b.flash ?? 0)));
  }

  // 트레이·드래그용 블록 모양 (중심 기준)
  private pieceView(p: Piece, s: number, shadow: boolean) {
    const c = this.add.container(0, 0);
    const k = s / CELL_IN_TEX;
    if (shadow) for (const cell of p.cells) {
      c.add(this.add.image((cell.x - p.w / 2 + 0.5) * s + s * 0.12, (cell.y - p.h / 2 + 0.5) * s + s * 0.28, this.cells, 'shadow').setScale(k * 0.95));
    }
    for (const cell of p.cells) {
      const v = this.makeBlockView();
      this.syncBlock(v, { color: p.color, gold: p.gold, mag: cell.d == null ? null : { angle: cell.d * Math.PI / 4 }, fixed: cell.fixed, special: cell.special, ice: cell.ice });
      v.c.setPosition((cell.x - p.w / 2 + 0.5) * s, (cell.y - p.h / 2 + 0.5) * s).setScale(k);
      c.add(v.c);
    }
    // 회전 카드로 돌릴 수 있게 된 블록: 오른쪽 위에 회전 표시 (탭하면 돈다)
    if (p.spin) {
      const bx = (p.w / 2) * s, by = (-p.h / 2) * s, r = 20;
      const badge = this.add.graphics().fillStyle(C.ink).fillCircle(bx + 2, by + 3, r).fillStyle(C.yellow).fillCircle(bx, by, r).lineStyle(3, C.ink).strokeCircle(bx, by, r);
      c.add([badge, this.add.image(bx, by, 'gi-clockwise-rotation').setDisplaySize(r * 1.4, r * 1.4).setTint(C.ink)]);
    }
    return c;
  }

  pieceCellSize(p: Piece, w = this.slotW) {
    return Math.floor(Math.min((w - 28) / p.w, (TH - 34) / p.h, CS * 0.70));
  }

  private lastNow = 0;
  private perf = { ms: 0, frames: 0, done: false }; // 버벅임 안내용: 실제로 플레이하는 동안의 평균 프레임
  // 판을 10초 넘게 하는 동안 평균 40fps 아래면 '효과 줄이기'를 한 번 권한다 (설치당 한 번)
  private checkPerf(real: number) {
    const p = this.perf;
    if (p.done || profile.perfTipShown || lowSpec() || this.paused || this.overModal || this.mode === 'tutorial' || this.g.over) return;
    p.ms += real; p.frames++;
    if (p.ms < 10_000) return;
    p.done = true;
    if (p.frames * 1000 / p.ms >= 40) return;
    profile.perfTipShown = true;
    save();
    toast(this, t('toast.perfTip'), t('toast.perfTipSub', { s: t('set.lowSpec') }), 'k-gear');
  }
  update() {
    // Phaser 의 delta 는 프레임이 많이 느려지면 16ms 로 바뀌므로 실제 경과 시간을 직접 잰다 (한 프레임 최대 100ms)
    const now = performance.now();
    const real = this.lastNow ? Math.min(100, now - this.lastNow) : 16;
    this.lastNow = now;
    this.checkPerf(real);
    // 히트스톱·일시정지 중에는 게임 시간이 멈춘다 (화면·UI 숫자는 계속 움직인다)
    const dt = this.paused || now < this.freezeUntil ? 0 : real;
    this.clock += dt;
    if (!this.overModal) this.g.tick(dt);
    // 피버 중에는 배경이 박자에 맞춰 달아오른다
    if (this.g.feverMs > 0 && !this.g.over) {
      this.feverPulse -= dt;
      if (this.feverPulse <= 0) { this.feverPulse = 600; this.backdrop.pulse(0xff7a1a, 0.35); }
    } else if (this.g.danger() && !this.g.over) {
      // 위기: 글자나 표시 없이 배경만 심장처럼 두 번씩 어둡게 뛴다 (쿵쿵 … 쿵쿵)
      this.beat -= dt;
      if (this.beat <= 0) { this.beat = this.beatN++ % 2 ? 1000 : 200; this.backdrop.pulse(0x5a0f1c, 0.3); }
    } else this.beat = 0;
    this.drawFever();
    this.drawTimer();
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
      // 커졌다 줄면서 위로
      const pop = f.t < 0.12 ? 0.4 + (f.t / 0.12) * 0.85 : 1.25 - Math.min(0.25, (f.t - 0.12) * 1.2);
      f.obj.setAlpha(Math.min(1, 2.2 * (1 - f.t))).setScale(pop).setRotation(f.rot * (1 - f.t));
      f.obj.y = f.y - easeOut(f.t) * 54;
    }
    const rs = real / 1000;
    this.trauma = Math.max(0, this.trauma - rs * 1.6);
    this.punchA *= Math.pow(0.0004, rs);
    this.boardFlash *= Math.pow(0.0005, rs);
    this.backdrop.update(real);
    this.updateScore(real);
    this.drawBoard();
    this.drawTray();
    this.drawCardFeedback(now);
    this.drawDrag();
    this.drawHand(real);
    this.tutorial?.drawHint(this.clock, !!this.drag || !!this.cardDrag?.ghost);
  }

  // 표시 점수가 실제 점수를 따라 올라간다
  private updateScore(ms: number) {
    const score = this.g.score;
    if (this.shownScore === score) return;
    const gap = score - this.shownScore;
    const fraction = 1 - Math.pow(0.88, ms / (1000 / 60));
    this.shownScore += gap > 0 ? Math.max(1, Math.ceil(gap * fraction)) : gap;
    if (this.shownScore > score) this.shownScore = score;
    this.scoreText.setText(this.shownScore.toLocaleString());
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
    this.compassFx.clear();
    this.lit.clear();
    const selection = this.selectedPiece();
    const point = this.cardPointer;
    const cell = point && this.boardCell(point.x, point.y);
    const piece = this.drag?.piece ?? selection?.piece;
    const target = this.drag ? this.dropCell(this.drag) : cell && piece && this.tapDrop(piece, cell);
    if (target && piece) {
      const { gx, gy } = target;
      const ok = g.canPlaceNow() && g.fits(piece, gx, gy) && (!this.tutorial || this.tutorial.allowDrop(gx, gy));
      if (ok) {
        // 지워질 줄: 바닥을 칠하고, 그 줄 블록이 박자에 맞춰 반짝인다
        const filled = g.board.map((r) => r.map(Boolean));
        for (const c of piece.cells) filled[gy + c.y][gx + c.x] = true;
        const beat = 0.22 + 0.12 * Math.sin(this.clock / 110);
        pv.fillStyle(C.yellow, beat);
        const stoneOnly = (cells: (Block | null)[]) => cells.every((b) => !b || b.stone) && cells.some(Boolean) && cells.filter(Boolean).length === N;
        for (let y = 0; y < N; y++) if (filled[y].every(Boolean) && !stoneOnly(g.board[y])) {
          pv.fillRect(this.cellX(0), this.cellY(y), CS * N, CS);
          for (const b of g.board[y]) if (b) this.lit.add(b);
        }
        for (let x = 0; x < N; x++) if (filled.every((r) => r[x]) && !stoneOnly(g.board.map((r) => r[x]))) {
          pv.fillRect(this.cellX(x), this.cellY(0), CS, CS * N);
          for (const r of g.board) if (r[x]) this.lit.add(r[x]!);
        }
      }
      for (const c of piece.cells) {
        const x = gx + c.x, y = gy + c.y;
        if (x < 0 || y < 0 || x >= N || y >= N) continue;
        pv.fillStyle(ok ? C.green : C.red, ok ? 0.45 : 0.35);
        pv.fillRoundedRect(this.cellX(x) + 3, this.cellY(y) + 3, CS - 6, CS - 6, CS * 0.14);
      }
      if (ok) this.drawCompass(this.compassFx, piece, gx, gy);
    }
    if (g.feverMs > 0) pv.lineStyle(8, 0xff7a1a, 0.55 + 0.35 * Math.sin(this.clock / 120)).strokeRoundedRect(-BS / 2 + 2, -BS / 2 + 2, BS - 4, BS - 4, 16);
    this.drawHint(pv);
    this.drawMarks();
    this.drawBoss();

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
      if (this.lit.has(b)) v.flash.setAlpha(Math.max(v.flash.alpha, 0.25 + 0.2 * Math.sin(this.clock / 110)));
      const sc = b.scale;
      v.c.setVisible(sc > 0.01);
      // 스쿼시는 바닥 기준: 납작해질 때 아래가 고정되도록 중심을 내린다
      v.c.setPosition(this.cellX(x + b.ox) + CS / 2, this.cellY(y + b.oy) + CS / 2 + (1 - b.sy) * CS * 0.45);
      v.c.setScale(k * sc * b.sx, k * sc * b.sy).setRotation(b.rot);
    }
    for (const [b, v] of this.views) if (!v.seen) { v.c.destroy(); this.views.delete(b); }
  }

  private lit = new Set<Block>();
  private compassKey = '';
  private compassMemo: ReturnType<MagnetGame['compassPreview']> | null = null;

  // 나침반 미리 보기: 바늘이 놓일 방향(화살표), 따라갈 자석까지 점선, 맞닿아 터질 두 칸(빛나는 테두리)
  private drawCompass(pv: Phaser.GameObjects.Graphics, piece: Piece, gx: number, gy: number) {
    const g = this.g;
    if (!piece.cells.some((c) => c.d != null || c.fixed) && !g.board.some((r) => r.some((b) => b?.mag))) return;
    const key = `${piece.key}:${piece.cells.map((c) => `${c.d}${c.fixed}`).join('')}:${gx},${gy}:${g.board.map((r) => r.map((b) => (b ? `${b.id}${b.fixed ?? ''}${b.mag?.d ?? ''}${b.chain ? 'k' : ''}` : '.')).join(',')).join('/')}`;
    if (key !== this.compassKey) { this.compassKey = key; this.compassMemo = g.compassPreview(piece, gx, gy); }
    const { needles, bombs, pushes } = this.compassMemo!;
    const mid = (x: number, y: number) => ({ x: this.cellX(x) + CS / 2, y: this.cellY(y) + CS / 2 });
    const beat = 0.6 + 0.4 * Math.sin(this.clock / 140);
    for (const nd of needles) {
      const at = mid(nd.x, nd.y);
      if (nd.src) {
        const to = mid(nd.src[0], nd.src[1]);
        const len = Math.hypot(to.x - at.x, to.y - at.y), ux = (to.x - at.x) / len, uy = (to.y - at.y) / len;
        const color = nd.pole === 'N' ? C.red : C.blue;
        const shift = (this.clock / 30) % 16;
        for (let t0 = CS * 0.32 + shift; t0 < len - CS * 0.32; t0 += 16) {
          const t1 = Math.min(t0 + 8, len - CS * 0.32);
          pv.lineStyle(7, C.ink, 0.55).lineBetween(at.x + ux * t0, at.y + uy * t0, at.x + ux * t1, at.y + uy * t1);
          pv.lineStyle(3.5, color, 0.95).lineBetween(at.x + ux * t0, at.y + uy * t0, at.x + ux * t1, at.y + uy * t1);
        }
      }
      // 바늘이 멈출 방향: 칸 가장자리에 노란 삼각형
      const ang = nd.d * Math.PI / 4 - Math.PI / 2, r = CS * 0.5;
      const tip = { x: at.x + Math.cos(ang) * r, y: at.y + Math.sin(ang) * r };
      const side = (s: number) => ({ x: at.x + Math.cos(ang) * r * 0.62 + Math.cos(ang + s * Math.PI / 2) * CS * 0.16, y: at.y + Math.sin(ang) * r * 0.62 + Math.sin(ang + s * Math.PI / 2) * CS * 0.16 });
      const l = side(-1), rr = side(1);
      pv.fillStyle(C.yellow, 1).fillTriangle(tip.x, tip.y, l.x, l.y, rr.x, rr.y);
      pv.lineStyle(3, C.ink, 1).strokeTriangle(tip.x, tip.y, l.x, l.y, rr.x, rr.y);
    }
    for (const pair of bombs) for (const [x, y] of pair) {
      pv.lineStyle(6, 0xffc83d, beat).strokeRoundedRect(this.cellX(x) + 2, this.cellY(y) + 2, CS - 4, CS - 4, CS * 0.16);
      pv.fillStyle(0xffc83d, 0.18 * beat).fillRoundedRect(this.cellX(x) + 2, this.cellY(y) + 2, CS - 4, CS - 4, CS * 0.16);
    }
    // 같은 극 척력: 밀릴 블록들의 이동 방향 화살표와 판 밖 파괴 예고
    for (const push of pushes) {
      const color = push.oob ? 0xff7a1a : push.pole === 'N' ? C.red : C.blue;
      const arrowColor = push.oob ? C.yellow : color;
      const len = Math.hypot(push.dx, push.dy);
      const ux = push.dx / len, uy = push.dy / len;
      const ang = Math.atan2(uy, ux);
      const shift = reduced() ? 0 : (beat - 0.5) * 6;
      const head = CS * 0.19;
      for (const [x, y] of push.cells) {
        pv.lineStyle(4, color, 0.45 + 0.35 * beat).strokeRoundedRect(this.cellX(x) + 3, this.cellY(y) + 3, CS - 6, CS - 6, CS * 0.14);
        const c = mid(x, y);
        const sx = c.x - ux * CS * 0.18 + ux * shift, sy = c.y - uy * CS * 0.18 + uy * shift;
        const ex = c.x + ux * CS * 0.28 + ux * shift, ey = c.y + uy * CS * 0.28 + uy * shift;
        const tip = { x: ex + ux * 5, y: ey + uy * 5 };
        const p1 = { x: ex - Math.cos(ang - 0.72) * head, y: ey - Math.sin(ang - 0.72) * head };
        const p2 = { x: ex - Math.cos(ang + 0.72) * head, y: ey - Math.sin(ang + 0.72) * head };
        pv.lineStyle(8, C.ink, 0.9).lineBetween(sx, sy, ex, ey);
        pv.lineStyle(4, arrowColor, 1).lineBetween(sx, sy, ex, ey);
        pv.fillStyle(arrowColor, 1).fillTriangle(tip.x, tip.y, p1.x, p1.y, p2.x, p2.y);
        pv.lineStyle(3, C.ink, 1).strokeTriangle(tip.x, tip.y, p1.x, p1.y, p2.x, p2.y);
      }
      if (push.oob) {
        const [lx, ly] = push.cells[push.cells.length - 1];
        const last = mid(lx, ly);
        const ox = last.x + push.dx * CS * 0.5, oy = last.y + push.dy * CS * 0.5;
        const r = CS * 0.15 * (0.9 + 0.15 * beat);
        pv.fillStyle(0xff5268, 0.95).fillCircle(ox, oy, r + 3);
        pv.lineStyle(3, C.ink, 1).strokeCircle(ox, oy, r + 3);
        pv.lineStyle(3.5, C.yellow, 1).lineBetween(ox - r * 0.55, oy - r * 0.55, ox + r * 0.55, oy + r * 0.55);
        pv.lineStyle(3.5, C.yellow, 1).lineBetween(ox + r * 0.55, oy - r * 0.55, ox - r * 0.55, oy + r * 0.55);
      }
    }
  }

  // 힌트: 추천 블록이 차지할 칸을 보여 준다.
  private drawHint(pv: Phaser.GameObjects.Graphics) {
    const h = this.hint, g = this.g;
    if (!h) return;
    const p = h.slot === HOLD ? g.hold : g.tray[h.slot];
    if (!p || !g.fits(p, h.gx, h.gy)) { this.hint = null; return; }
    const a = reduced() ? 0.95 : 0.8 + 0.15 * Math.sin(this.clock / 160);
    for (const c of p.cells) {
      const x = this.cellX(h.gx + c.x), y = this.cellY(h.gy + c.y);
      pv.fillStyle(C.yellow, a * 0.33).fillRoundedRect(x + 4, y + 4, CS - 8, CS - 8, 8);
      pv.lineStyle(4, C.yellow, a).strokeRoundedRect(x + 4, y + 4, CS - 8, CS - 8, 8);
    }
  }

  // 바닥 표시 칸 (지우면 사라진다)
  private drawMarks() {
    const m = this.g.marks;
    if (!this.g.marksTotal && !this.marks.length) return;
    if (!this.marks.length) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const img = this.add.image(this.cellX(x) + CS / 2, this.cellY(y) + CS / 2, this.cells, 'mark').setDisplaySize(CS, CS).setVisible(false);
        this.marks.push(img);
        this.markLayer.add(img);
      }
    }
    const pulse = reduced() ? 1 : 0.75 + 0.25 * Math.sin(this.clock / 300);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) this.marks[y * N + x].setVisible(!!m[y]?.[x]).setAlpha(pulse);
  }

  private drawBoss() {
    const g = this.g, boss = g.stage?.boss;
    if (!boss) return;
    const hp = g.stage!.goal.n, dmg = Math.min(hp, g.stageProgress());
    const key = `${dmg}/${g.bossIn}/${profile.settings.lefty}`;
    if (key === this.bossShown) return;
    const first = !this.bossShown;
    this.bossShown = key;
    const lefty = profile.settings.lefty, w = 300, x0 = lefty ? 36 : DW - 36 - w;
    const b = this.bossBar.clear();
    inkBox(b, x0, -14, w, 28, C.paper2, { r: 14, shadow: 3, line: 3 });
    const left = 1 - dmg / hp;
    if (left > 0) b.fillStyle(0xd8323f).fillRoundedRect(x0 + 4, -10, Math.max(20, (w - 8) * left), 20, 10);
    this.bossFace.setPosition(x0 - 4, 0).setTexture(BOSS_ICON[boss.id]).setDisplaySize(46, 46);
    this.bossTurns.setPosition(x0 + w - 14, 0).setText(g.stageGoalMet() ? '' : t('hud.bossIn', { n: g.bossIn })).setColor(g.bossIn <= 1 ? C.light : C.text);
    if (!first && !reduced()) { this.bossFace.setScale(this.bossFace.scale * 1.3); this.tweens.add({ targets: this.bossFace, scale: this.bossFace.scale / 1.3, duration: 260, ease: 'Back.Out' }); }
  }

  // 보스가 움직일 때: 얼굴이 판 쪽으로 튀어나왔다 돌아온다
  bossActed(act: BossAct) {
    this.backdrop.pulse(act === 'ice' ? 0x7cc7f2 : act === 'flip' ? 0x8a55c4 : 0xd8323f, 0.7);
    audio.sample('crush', 0.8, 0.7);
    if (reduced()) return;
    const f = this.bossFace;
    this.tweens.add({ targets: f, y: 30, angle: -12, duration: 140, yoyo: true, ease: 'Quad.Out' });
  }

  private drawTray() {
    const g = this.g, calm = reduced() || lowSpec();
    const hinted = this.hint?.slot;
    const chosen = this.selectedPiece();
    this.tapOutline.clear();
    if (chosen && !this.drag) {
      const x = this.slotX0 + this.slotW * chosen.slot + 8;
      const w = this.slotW - 16;
      this.tapOutline.lineStyle(7, C.ink).strokeRoundedRect(x, 8, w, TH - 16, 10);
      this.tapOutline.lineStyle(4, C.yellow).strokeRoundedRect(x, 8, w, TH - 16, 10);
    }
    // 큰 조각만 슬롯에 맞춰 줄인다.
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
      const bob = calm ? 0 : Math.sin(this.clock / 520 + i * 2.1) * 4;
      v.setPosition(Math.round(this.slotX0 + this.slotW * (i + 0.5)), Math.round(TH / 2 + bob));
      const target = this.trayHover === i ? 1.12 : hinted === i ? 1.08 + 0.06 * Math.sin(this.clock / 140) : 1;
      v.setScale(v.scale + (target - v.scale) * 0.3);
      v.setAlpha(g.canPlaceSomehow(p) ? 1 : 0.32);
    }
    if (g.hold !== this.holdRef) {
      this.holdView?.destroy();
      this.holdView = g.hold ? this.pieceView(g.hold, this.pieceCellSize(g.hold, HOLD_W), false) : null;
      if (this.holdView) this.trayC.add(this.holdView);
      this.holdRef = g.hold;
      this.holdLabel.setAlpha(g.hold ? 0.5 : 1);
    }
    if (this.holdView && g.hold) {
      this.holdView.setVisible(!(this.drag && this.drag.slot === HOLD)).setPosition(this.holdX + HOLD_W / 2, TH / 2 + 12);
      const target = hinted === HOLD ? 1.08 + 0.06 * Math.sin(this.clock / 140) : 1;
      this.holdView.setScale(this.holdView.scale + (target - this.holdView.scale) * 0.3).setAlpha(g.canPlaceAnywhere(g.hold) ? 1 : 0.32);
    }
    this.undoBtn.setEnabled(g.canUndo());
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

// 사용자가 보는 글자 단위로 자른다 (결합 문자·이모지가 깨지지 않게)
function graphemes(s: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter;
  return Seg ? Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment) : [...s];
}

// 이어하기 전에 이미 프로필에 반영한 몫을 뺀 기록. 최고값(콤보·연쇄·한 방)은 빼지 않는다
const MAX_KEYS = new Set(['maxCombo', 'maxChain', 'bestHit']);
function sinceCommit(r: RunStats, c: RunStats): RunStats {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, MAX_KEYS.has(k) ? v : v - (c[k as keyof RunStats] ?? 0)])) as unknown as RunStats;
}

function MagnetGameStatsZero() {
  return { ...MagnetGame.emptyStats(), coins: 0, counted: false, playMs: 0 };
}

const hexInt = (css: string) => parseInt(css.slice(1), 16);

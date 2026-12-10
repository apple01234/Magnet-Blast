import type Phaser from 'phaser';
import { audio } from './audio';
import { levelOf, perksAt } from './cards';
import { CARD_INFO, CARD_TYPES, CARD_PERK_LV, N, type CardType, type JokerOutcome } from './data';
import { t, type Key } from './i18n';
import { MagnetGame, type Fx, type BoardCell, type CardPreview } from './logic';
import { skinById, hexToInt } from './skins';
import { profile } from './save';
import { drawCardPixels, drawCardScope, drawCardSlot } from './cardVisuals';
import { button, C, inkBox, modal, reduced, roundRect, text } from './ui';

const GRID = { x: -216, y: -313, size: 54 };
const BOARD = ['..a...b.', '.aa...b.', '...c..b.', '.a.#a...', '.a.aa...', 'd..c..d.', '.d.a.b..', 'd..b.bd.'];
const ROWS = [3, 4, 5, 6, 7];
const JOKER_LABELS = ['gi-magnet', 'gi-unlit-bomb', 'k-star', 'gi-lightning-dissipation', 'joker-face'];
const TRAY_Y = 175;
const SCIENCE: CardType[] = ['magnetize', 'electro', 'fission', 'tunnel'];
const slotX = (i: number) => (i - 1) * 116;

export function openCardPractice(scene: Phaser.Scene, initial: CardType, onClose: () => void) {
  const m = modal(scene, 620, 1068, 160);
  m.layer.setName('cardPractice');
  let type = initial, level = levelOf(initial), outcome: JokerOutcome = 0;
  let closed = false, aim: BoardCell | undefined, dragId: number | undefined;
  let cast: CardPreview | undefined, castAt = 0, spent = false;
  const colors = skinById(profile.skin).colors.map(hexToInt);
  const board = scene.add.graphics();
  const scope = scene.add.graphics();
  const pixels = scene.add.graphics();
  const tools = scene.add.container(0, 0);
  const name = text(scene, 0, -384, '', 36, C.text, { maxW: 365 });
  const cue = text(scene, 0, 245, '', 23, C.text, { maxW: 555 });
  const perk = text(scene, 0, 297, '', 19, C.dim, { maxW: 555 });
  const cameo = scene.add.image(0, -95, 'joker-face').setDisplaySize(142, 142).setVisible(false);
  const cardIcon = scene.add.image(0, 352, CARD_INFO[type].icon).setDisplaySize(33, 33).setTint(C.ink);
  const magnet = (x: number, y: number, color: number) => {
    board.fillStyle(C.ink).fillCircle(x, y, 10);
    board.fillStyle(color).fillCircle(x, y, 7);
    board.fillStyle(0xfffbf0).fillRect(x - 3, y - 1, 6, 2);
  };

  const fx: Fx = {
    tween: (ms, change) => new Promise<void>((done) => {
      if (closed || reduced()) { change(1); redraw(); done(); return; }
      const duration = Math.min(500, ms);
      scene.tweens.addCounter({
        from: 0, to: 1, duration,
        onUpdate: (tw) => { change(tw.getValue() ?? 1); redraw(); },
        onComplete: () => { change(1); redraw(); done(); },
      });
    }),
    play: (sound, a, b) => { if (!closed) audio.play(sound, a, b); },
    burst: () => {}, ring: () => {}, explosion: () => {}, floatText: () => {},
    banner: (label) => { if (!closed) cue.setText(label); },
    shake: () => {}, hitstop: () => {}, flash: () => {}, punch: () => {}, pulse: () => {}, buzz: () => {},
    tally: () => {}, blockColor: (n) => colors[n] ?? C.yellow,
    handChanged: () => redraw(),
    statsChanged: () => redraw(),
    flyCard: () => { spent = true; },
    showCard: (_type, preview, applied) => { if (applied) { cast = preview; castAt = scene.time.now; } },
    cardOutcome: (label) => { if (!closed) cue.setText(label); },
    jokerClear: () => {
      if (closed) return;
      cameo.setVisible(true);
      scene.time.delayedCall(550, () => { if (!closed) cameo.setVisible(false); });
    },
    turnEnded: () => { if (!closed) { castButton.setLabel(t('cards.tryAgain')); redraw(); } },
    gameOver: () => {}, cardUsed: () => {}, feverChanged: () => {}, chestOpened: () => {}, allClear: () => {},
  };
  const g = new MagnetGame(fx);
  g.cardLevel = () => level;
  g.keepRoll = () => 1;

  function reset() {
    g.newGame('normal', 0, 170);
    const rows = [...BOARD];
    if (type === 'copy') rows[3] = '.a.n....';
    if (type === 'magnet' || type === 'storm' || type === 'joker') rows[2] = '.a2c..s.';
    if (type === 'joker' && outcome === 4) rows[3] = '.a.Xa...';
    // 과학 카드: 자화 = 둘레 블록이 바늘이 되어 돈다 / 전자석 = 둘레 2칸 바늘이 모두 고른 칸을 본다
    if (type === 'magnetize') rows[2] = '...cs.b.';
    if (type === 'electro') { rows[2] = '.a2c..b.'; rows[5] = 'd.4c..d.'; }
    const layers = Array<string>(N).fill('........');
    if (type === 'thaw' || type === 'joker') layers[4] = '.i..i...';
    if (type === 'freeze' || type === 'joker') layers[2] = '...3....';
    g.loadRows(rows, layers);
    g.hand = [type];
    g.jokerDemo = type === 'joker' ? outcome : null;
    g.tray[0] = g.makePiece('l30', { magnets: false });
    g.tray[1] = g.makePiece('diag30', { magnets: false });
    aim = undefined;
    cast = undefined;
    spent = false;
    name.setText(t(`card.${type}`));
    cardIcon.setTexture(CARD_INFO[type].icon);
    const science = SCIENCE.includes(type) ? t(`sci.${type}` as Key) : '';
    cue.setText(science || (CARD_INFO[type].pick ? t('tut.tap') : t(`cardHint.${type}` as Key)));
    perk.setText(perksAt(type, level).join(' · '));
    castButton.setLabel(t('cards.practice'));
    rebuildOptions();
    redraw();
  }

  function redraw() {
    if (closed) return;
    board.clear();
    inkBox(board, GRID.x - 6, GRID.y - 6, GRID.size * N + 12, GRID.size * N + 12, C.plate, { r: 11, shadow: 4 });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const left = GRID.x + x * GRID.size, top = GRID.y + y * GRID.size;
      roundRect(board, left + 2, top + 2, GRID.size - 4, GRID.size - 4, 7, (x + y) % 2 ? C.cellB : C.cellA);
    }
    g.board.forEach((row, y) => row.forEach((b, x) => {
      if (!b) return;
      const left = GRID.x + (x + b.ox + 0.5) * GRID.size;
      const top = GRID.y + (y + b.oy + 0.5) * GRID.size;
      const half = 22 * Math.max(0, b.scale);
      if (half <= 3) return;
      const fill = b.stone ? 0x817a70 : b.gold ? 0xffc83d : colors[b.color];
      roundRect(board, left - half, top - half, half * 2, half * 2, 7, b.ice ? 0x154664 : C.ink);
      roundRect(board, left - half + 3, top - half + 3, half * 2 - 6, half * 2 - 6, 5, b.ice ? 0xbdeeff : fill);
      if (b.strong) board.lineStyle(4, 0xffe066).strokeCircle(left, top, 15);
      if (b.fixed) magnet(left, top, b.fixed === 'S' ? 0x477fdb : 0xdd4938);
      if (b.mag) {
        // 바늘: 빨간 끝(N)이 가리키는 방향
        const ux = Math.sin(b.mag.angle), uy = -Math.cos(b.mag.angle), r = 15;
        board.lineStyle(9, C.ink).lineBetween(left - ux * r, top - uy * r, left + ux * r, top + uy * r);
        board.lineStyle(5, 0x477fdb).lineBetween(left - ux * (r - 2), top - uy * (r - 2), left, top);
        board.lineStyle(5, 0xdd4938).lineBetween(left, top, left + ux * (r - 2), top + uy * (r - 2));
      }
      if (b.ice) board.lineStyle(4, 0x154664).lineBetween(left - 10, top + 8, left + 10, top - 8);
      if (b.fuse) {
        board.fillStyle(0xffda64).fillCircle(left, top, 13);
        board.fillStyle(C.ink).fillRect(left - 8, top - 1, Math.min(16, b.fuse * 2), 4);
      }
    }));
    g.tray.forEach((piece, i) => {
      const x = slotX(i);
      inkBox(board, x - 47, TRAY_Y - 32, 94, 64, C.paper2, { r: 8, shadow: 3, line: 3 });
      if (!piece) return;
      const size = Math.min(18, 54 / Math.max(piece.w, piece.h));
      piece.cells.forEach((cell) => roundRect(board, x + (cell.x - piece.w / 2) * size, TRAY_Y + (cell.y - piece.h / 2) * size,
        size - 2, size - 2, 3, piece.gold ? 0xffc83d : colors[piece.color]));
    });
    scope.clear();
    if (spent) return;
    const selected = g.selectMode?.lines ?? [];
    const suggested = ROWS.slice(0, g.bombLines()).map((idx) => ({ axis: 'row' as const, idx }));
    const preview = type === 'bomb'
      ? g.previewCard(type, aim, [...suggested.filter((line) => !selected.some((cell) => cell.idx === line.idx)), ...selected])
      : g.previewCard(type, CARD_INFO[type].pick === 'cell' ? aim ?? [3, 3] : undefined);
    drawCardScope(scope, type, preview, GRID);
    if (type === 'bomb') drawCardScope(scope, type, g.previewCard(type, undefined, selected), GRID);
    for (const i of preview.slots ?? []) drawCardSlot(scope, type, { x: slotX(i), y: TRAY_Y }, 94, 64, 1);
  }

  function boardTap(x: number, y: number) {
    if (spent || g.busy || !['cell', 'lines'].includes(CARD_INFO[type].pick ?? '')) return;
    if (!g.selectMode) g.useCard(0);
    aim = [x, y];
    g.selectAt(x, y);
    redraw();
  }

  function trayTap(i: number) {
    if (type !== 'rotate' || g.busy) return;
    if (spent) { g.turnPiece(i); redraw(); return; }
    if (!g.selectMode) g.useCard(0);
    g.selectPiece(i);
  }

  const previous = button(scene, -246, -384, 83, 66, '‹', () => step(-1), { color: C.paper2, size: 32 }).setName('practicePrev');
  const next = button(scene, 246, -384, 83, 66, '›', () => step(1), { color: C.paper2, size: 32 }).setName('practiceNext');
  function step(change: number) {
    if (g.busy) return;
    type = CARD_TYPES[(CARD_TYPES.indexOf(type) + change + CARD_TYPES.length) % CARD_TYPES.length];
    level = levelOf(type);
    reset();
  }

  const castButton = button(scene, 0, 352, 310, 64, t('cards.practice'), () => {
    if (g.busy) return;
    if (spent) reset();
    if (!g.selectMode) g.useCard(0);
    redraw();
  }, { color: C.yellow, size: 25 }).setName('practiceCast');
  cardIcon.setX(-121);

  function rebuildOptions() {
    tools.removeAll(true);
    if (type === 'joker') {
      JOKER_LABELS.forEach((icon, i) => tools.add(button(scene, (i - 2) * 87, 424, 69, 44, '', () => {
        if (g.busy) return;
        outcome = i as JokerOutcome;
        reset();
      }, { icon, iconOnly: true, color: i === outcome ? C.yellow : C.paper2 }).setName('practiceJoker-' + i)));
    } else {
      [1, ...CARD_PERK_LV].forEach((lv, i) => tools.add(button(scene, (i - 1.5) * 103, 424, 90, 44, String(lv), () => {
        if (g.busy) return;
        level = lv;
        reset();
      }, { color: level === lv ? C.yellow : C.paper2, size: 22 }).setName('practiceLevel-' + lv)));
    }
  }

  const boardZone = scene.add.zone(GRID.x, GRID.y, GRID.size * N, GRID.size * N).setOrigin(0).setInteractive();
  boardZone.on('pointerdown', (_p: Phaser.Input.Pointer, x: number, y: number) => {
    boardTap(Math.min(N - 1, Math.floor(x / GRID.size)), Math.min(N - 1, Math.floor(y / GRID.size)));
  });
  const trayZones = [0, 1, 2].map((i) => scene.add.zone(slotX(i), TRAY_Y, 94, 64).setInteractive()
    .on('pointerdown', () => trayTap(i)));
  castButton.on('pointerdown', (p: Phaser.Input.Pointer) => { if (!g.busy && !spent) dragId = p.id; });
  const local = (p: Phaser.Input.Pointer) => m.box.getWorldTransformMatrix().applyInverse(p.worldX, p.worldY);
  const moved = (p: Phaser.Input.Pointer) => {
    if (p.id !== dragId || CARD_INFO[type].pick !== 'cell') return;
    const at = local(p);
    const x = Math.floor((at.x - GRID.x) / GRID.size), y = Math.floor((at.y - GRID.y) / GRID.size);
    if (x < 0 || x >= N || y < 0 || y >= N) return;
    aim = [x, y];
    redraw();
  };
  const dropped = (p: Phaser.Input.Pointer) => {
    if (p.id !== dragId) return;
    dragId = undefined;
    const at = local(p);
    const x = Math.floor((at.x - GRID.x) / GRID.size), y = Math.floor((at.y - GRID.y) / GRID.size);
    if (x >= 0 && x < N && y >= 0 && y < N) boardTap(x, y);
    if (Math.abs(at.y - TRAY_Y) < 32 && Math.abs(at.x) < 163) trayTap(Math.round(at.x / 116) + 1);
  };
  const animate = () => {
    pixels.clear();
    if (!cast) return;
    const elapsed = scene.time.now - castAt;
    if (elapsed >= 720) { cast = undefined; return; }
    const focus = { x: 0, y: -120 };
    const spots = cast.cells.map(([x, y]) => ({ x: GRID.x + (x + 0.5) * GRID.size, y: GRID.y + (y + 0.5) * GRID.size }));
    drawCardPixels(pixels, type, focus, spots, elapsed, reduced(), profile.settings.lowSpec);
  };
  scene.input.on('pointermove', moved);
  scene.input.on('pointerup', dropped);
  scene.events.on('update', animate);
  m.layer.once('destroy', () => {
    closed = true;
    scene.input.off('pointermove', moved);
    scene.input.off('pointerup', dropped);
    scene.events.off('update', animate);
  });
  const close = () => { m.close(); onClose(); };
  m.onBack(close);
  const done = button(scene, 0, 492, 287, 48, t('common.close'), close, { color: C.paper2, size: 21 }).setName('practiceDone');
  m.box.add([text(scene, 0, -458, t('cards.practice'), 43, C.text, { maxW: 548 }), name, previous, next, board, scope, ...trayZones,
    boardZone, pixels, cameo, cue, perk, castButton, cardIcon, tools, done]);
  reset();
}

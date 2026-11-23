import type Phaser from 'phaser';
import { audio } from './audio';
import { perksAt } from './cards';
import { CARD_INFO, CARD_PERK_LV, CARD_XP } from './data';
import { t } from './i18n';
import { hammerArea } from './logic';
import { button, C, inkBox, modal, reduced, roundRect, text } from './ui';

// 연습용 보드만 바꾼다. 실제 카드의 사용 횟수와 코인은 그대로다.
export function openCardPractice(scene: Phaser.Scene, onClose: () => void) {
  const m = modal(scene, 630, 964, 160);
  m.layer.setName('cardPractice');
  const first = CARD_PERK_LV[0] - 1;
  let level = first, struck = false;
  const tile = 64, size = tile * 5, top = -256;
  const board = scene.add.graphics();
  const bar = scene.add.graphics();
  const hammer = scene.add.container(0, top + 2.5 * tile, [
    scene.add.circle(0, 0, 21, C.ink),
    scene.add.image(0, 0, CARD_INFO.hammer.icon).setDisplaySize(31, 31),
  ]);
  const cue = text(scene, 0, 101, t('cards.practiceHit'), 25, C.text, { maxW: 530 });
  const badge = text(scene, 0, -295, '', 35, C.redS, { maxW: 450 }).setName('practiceLevel');
  const useLabel = text(scene, 0, 155, t('cards.practiceUses'), 22, C.dim, { maxW: 530 });
  const progress = text(scene, 0, 219, '', 20, C.text, { maxW: 480 });
  const summary = text(scene, 0, 178, '', 24, C.dim, { maxW: 510 });
  const done = button(scene, 0, 360, 282, 68, t('common.close'), () => {
    m.close();
    onClose();
  }, { color: C.card, size: 29, sound: 'back' }).setName('practiceDone');
  const upgrade = button(scene, 0, 277, 420, 76, '', () => {
    const next = nextLevel();
    if (!struck || next === undefined) return;
    level = next;
    struck = false;
    audio.sample('jingle_reward', 0.55);
    draw();
  }, { color: C.yellow, icon: 'gi-two-coins', size: 30 }).setName('practiceUpgrade');
  const target = scene.add.container(0, top + size / 2).setName('practiceHammer');
  target.setSize(size, size).setInteractive({ useHandCursor: true });
  const nextLevel = () => CARD_PERK_LV.find((lv) => lv > level);
  let area = new Set<string>();

  function draw() {
    area = new Set(hammerArea(3, 3, level).map(([x, y]) => `${x},${y}`));
    inkBox(board.clear(), -size / 2 - 6, top - 6, size + 12, size + 12, C.plate, { r: 13, shadow: 4 });
    for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) {
      const left = -size / 2 + (x - 1) * tile;
      const upper = top + (y - 1) * tile;
      const affected = area.has(`${x},${y}`);
      if (affected && struck) {
        board.fillStyle(C.ink, 0.48).fillRoundedRect(left + 3, upper + 3, tile - 6, tile - 6, 6);
        continue;
      }
      inkBox(board, left + 5, upper + 5, tile - 10, tile - 10, affected ? 0xffdb53 : C.card, {
        r: 7, shadow: 2, line: 2,
      });
      if (affected) {
        board.lineStyle(3, 0xffffff).strokeRoundedRect(left + 8, upper + 8, tile - 16, tile - 16, 5);
        board.fillStyle(C.ink, 0.2).fillRect(left + 13, upper + tile - 17, tile - 26, 5);
      }
    }
    hammer.setVisible(!struck);
    badge.setText(t('cards.lv', { n: level }));
    cue.setVisible(!struck);
    const next = nextLevel();
    upgrade.setVisible(next !== undefined).setEnabled(struck);
    if (next !== undefined) upgrade.setLabel(t('cards.practiceUp', { n: next }));
    useLabel.setVisible(level === first);
    progress.setVisible(level === first);
    summary.setVisible(level !== first);
    bar.clear();
    if (level === first) {
      const goal = CARD_XP[first], min = CARD_XP[first - 1];
      const uses = struck ? goal : goal - 1;
      roundRect(bar, -215, 177, 430, 22, 11, C.paper2);
      roundRect(bar, -215, 177, 430 * (uses - min) / (goal - min), 22, 11, C.yellow);
      bar.lineStyle(3, C.ink).strokeRoundedRect(-215, 177, 430, 22, 11);
      progress.setText(t('cards.xp', { a: uses, b: goal }));
    } else {
      const perks = perksAt('hammer', level);
      summary.setText(perks[perks.length - 1]);
    }
  }

  target.on('pointerup', (_p: Phaser.Input.Pointer, x: number, y: number) => {
    if (struck || !area.has(`${Math.floor(x / tile) + 1},${Math.floor(y / tile) + 1}`)) return;
    struck = true;
    audio.play('shatter');
    draw();
    if (reduced()) return;
    const sparks = scene.add.graphics();
    area.forEach((cell) => {
      const [gx, gy] = cell.split(',').map(Number);
      const left = (gx - 3) * tile, upper = top + (gy - 0.5) * tile;
      sparks.fillStyle(0xffde57).fillRect(left - 11, upper - 18, 12, 12);
      sparks.fillStyle(0xffffff).fillRect(left + 14, upper + 5, 7, 7);
    });
    m.box.add(sparks);
    scene.tweens.add({ targets: sparks, y: -22, alpha: 0, duration: 320, onComplete: () => sparks.destroy() });
  });

  m.box.add([
    text(scene, 0, -414, t('cards.practice'), 45, C.text, { maxW: 545 }),
    text(scene, 0, -355, t('cards.practiceSpecial', { levels: CARD_PERK_LV.join(' · ') }), 23, C.dim, { maxW: 555 }),
    badge, board, hammer, target, cue, useLabel, bar, progress, summary, upgrade, done,
    text(scene, 0, 437, t('cards.practiceSafe'), 19, C.dim, { maxW: 550 }),
  ]);
  draw();
}

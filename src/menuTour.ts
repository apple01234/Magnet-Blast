import type Phaser from 'phaser';
import { profile, save } from './save';
import { button, C, DW, inkBox, reduced, text, type Button } from './ui';
import { t } from './i18n';

const STOPS = ['cards', 'stage', 'modes', 'shop', 'missions', 'rank', 'achievements', 'settings', 'play'] as const;
export type MenuTourStop = typeof STOPS[number];
export interface MenuTourTarget { button: Button; label: string; icon: string }

export function startMenuTour() {
  if (profile.menuTourStep !== null) return;
  profile.menuTourStep = 0;
  save();
}

export function menuTourStop() {
  return STOPS[profile.menuTourStep ?? -1];
}

export function finishMenuTour() {
  if (!menuTourStop()) return;
  profile.menuTourStep = -1;
  save();
}

export function visitMenuStop(stop: MenuTourStop) {
  if (menuTourStop() !== stop) return;
  if (stop === 'play') { finishMenuTour(); return; }
  profile.menuTourStep = (profile.menuTourStep ?? 0) + 1;
  save();
}

// 이 그림은 터치를 가로채지 않는다. 테두리 안의 실제 버튼을 누른다.
export function tapCue(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, target: Button) {
  const g = scene.add.graphics();
  const { x, y, width, height } = target;
  g.lineStyle(9, C.ink).strokeRoundedRect(x - width / 2 - 6, y - height / 2 - 6, width + 12, height + 12, 14);
  g.lineStyle(5, 0xffdf51).strokeRoundedRect(x - width / 2 - 6, y - height / 2 - 6, width + 12, height + 12, 14);
  const hand = scene.add.graphics({ x: x + Math.min(80, width / 4), y: y + height / 3 });
  hand.fillStyle(C.ink).fillRoundedRect(1, 15, 42, 35, 13).fillRoundedRect(-7, -4, 23, 44, 10);
  hand.fillStyle(0xffffff).fillRoundedRect(5, 19, 34, 27, 9).fillRoundedRect(-3, 0, 15, 37, 7);
  hand.lineStyle(3, C.ink).lineBetween(18, 22, 18, 29).lineBetween(27, 22, 27, 29);
  parent.add([g, hand]);
  if (!reduced()) scene.tweens.add({ targets: hand, y: hand.y - 11, duration: 380, yoyo: true, repeat: -1 });
  hand.once('destroy', () => scene.tweens.killTweensOf(hand));
}

export function drawMenuGuide(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  target: MenuTourTarget,
  skip: () => void,
) {
  const step = profile.menuTourStep ?? 0;
  const guide = scene.add.container().setName('menuGuide');
  root.add(guide);
  const y = target.button.y <= 100 ? 160 : 972;
  guide.add(inkBox(scene.add.graphics(), 50, y - 58, 614, 115, C.card, { r: 14 }));
  guide.add(inkBox(scene.add.graphics(), 77, y - 27, 58, 58, C.blue, { r: 10, shadow: 0, line: 3 }));
  guide.add(scene.add.image(106, y + 2, target.icon).setDisplaySize(39, 39));
  guide.add(text(scene, 155, y - 24, t('tut.menu'), 20, C.dim, { origin: [0, 0.5], maxW: 330 }));
  guide.add(text(scene, 155, y + 7, target.label, 31, C.text, { origin: [0, 0.5], maxW: 322 }));
  const dots = scene.add.graphics();
  STOPS.forEach((_, i) => {
    dots.fillStyle(i === step ? C.yellow : i < step ? C.green : C.paper2).fillCircle(DW / 2 - 74 + i * 18, y + 39, 5);
    dots.lineStyle(2, C.ink).strokeCircle(DW / 2 - 74 + i * 18, y + 39, 5);
  });
  guide.add(dots);
  guide.add(button(scene, 567, y, 139, 62, t('tut.skip'), skip, {
    color: C.paper2, size: 24, sound: 'back',
  }).setName('menuGuideSkip'));
  tapCue(scene, guide, target.button);
  return guide;
}

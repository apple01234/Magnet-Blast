import type Phaser from 'phaser';
import { profile, save } from './save';
import { button, C, drawTapRipple, DW, guideHand, inkBox, reduced, text, type Button } from './ui';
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
  const tipX = x + Math.min(80, width / 4), tipY = Math.min(y + height / 4, 1229);
  const ripple = scene.add.graphics();
  const hand = guideHand(scene).setPosition(tipX, tipY);
  parent.add([g, ripple, hand]);
  if (reduced()) return;
  // 손가락이 내려와 버튼을 누르고 물결이 퍼진 뒤 다시 들린다.
  const w = hand.scaleX, h = hand.scaleY;
  const tap = scene.tweens.addCounter({
    from: 0, to: 1, duration: 1100, repeat: -1,
    onUpdate: (tw) => {
      const p = tw.getValue() ?? 0;
      const down = p < 0.3 ? p / 0.3 : p < 0.45 ? 1 : Math.max(0, 1 - (p - 0.45) / 0.25);
      hand.setPosition(tipX + 6 * (1 - down), tipY - 16 * (1 - down)).setScale(w * (1 - 0.08 * down), h * (1 - 0.08 * down));
      ripple.clear();
      if (p >= 0.3 && p < 0.85) drawTapRipple(ripple, tipX, tipY, (p - 0.3) / 0.55);
    },
  });
  hand.once('destroy', () => tap.remove());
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
  const y = menuTourStop() === 'settings' ? target.button.y + 108 : 972;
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

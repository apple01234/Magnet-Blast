// 기록 창: 지금까지 쌓은 숫자들. 두 줄 표 + 가장 많이 쓴 카드
import Phaser from 'phaser';
import { profile } from './save';
import { CARD_INFO, type CardType } from './data';
import { STAGES } from './stages';
import { C, BODY, text, button, inkBox, inkOn, modal, fmt } from './ui';
import { t, type Key } from './i18n';

const playTime = (ms: number) => {
  const m = Math.floor(ms / 60000);
  return m < 60 ? t('stats.min', { m }) : t('stats.hour', { h: Math.floor(m / 60), m: m % 60 });
};

export function openStats(scene: Phaser.Scene) {
  const tot = profile.totals;
  const stars = Object.values(profile.stages ?? {}).reduce((a, n) => a + (Number(n) || 0), 0);
  const rows: [Key, string][] = [
    ['stats.games', fmt(tot.games)],
    ['stats.time', playTime(tot.playMs)],
    ['stats.best', fmt(profile.best)],
    ['stats.lines', fmt(tot.lines)],
    ['stats.combo', fmt(tot.maxCombo)],
    ['stats.chain', fmt(tot.maxChain)],
    ['stats.hit', fmt(tot.bestHit)],
    ['stats.bombs', fmt(tot.bombs)],
    ['stats.cards', fmt(tot.cards)],
    ['stats.stars', `${stars}/${STAGES.length * 3}`],
    ['stats.bosses', fmt(tot.bosses)],
    ['stats.ice', fmt(tot.ice)],
    ['stats.stones', fmt(tot.stones)],
    ['stats.defused', fmt(tot.defused)],
    ['stats.login', fmt(profile.login.total)],
    ['stats.zen', fmt(profile.zenBest)],
  ];
  const H = 1000, T = -H / 2;
  const m = modal(scene, 640, H);
  m.layer.setName('stats');
  const b = m.box;
  b.add(text(scene, 0, T + 66, t('stats.title'), 52, C.text, { maxW: 560 }));
  const colW = 280;
  rows.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = -colW - 6 + col * (colW + 12), y = T + 130 + row * 76;
    b.add(inkBox(scene.add.graphics(), x, y, colW, 64, row % 2 ? C.paper2 : C.card, { r: 8, shadow: 0, line: 3 }));
    b.add(text(scene, x + 14, y + 20, t(k), 16, C.dim, { origin: [0, 0.5], font: BODY, bold: true, maxW: colW - 24 }));
    b.add(text(scene, x + colW - 14, y + 44, v, 26, C.text, { origin: [1, 0.5], maxW: colW - 24 }));
  });
  // 가장 많이 쓴 카드: 비스듬한 띠
  const fav = (Object.entries(profile.cardXp) as [CardType, number][]).filter(([k]) => CARD_INFO[k]).sort((a, z) => z[1] - a[1])[0];
  if (fav && fav[1] > 0) {
    const y = T + 130 + 8 * 76 + 40;
    const band = scene.add.container(0, y).setAngle(-2);
    band.add(inkBox(scene.add.graphics(), -290, -34, 580, 68, C.yellow, { r: 4, shadow: 5, line: 3 }));
    band.add(scene.add.image(-246, 0, CARD_INFO[fav[0]].icon).setDisplaySize(42, 42).setTint(parseInt(inkOn(C.yellow).slice(1), 16)));
    band.add(text(scene, -212, 0, t('stats.fav', { card: t(`card.${fav[0]}` as Key), n: fmt(fav[1]) }), 22, inkOn(C.yellow), { origin: [0, 0.5], maxW: 480 }));
    b.add(band);
  }
  b.add(button(scene, 0, H / 2 - 70, 280, 80, t('common.close'), () => m.close(), { color: C.card, size: 26, sound: 'back' }).setName('statsClose'));
}

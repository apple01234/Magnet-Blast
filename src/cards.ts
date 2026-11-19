// 카드 레벨: 쓴 횟수(경험치) 저장과 화면에 보여 줄 강화 설명. 수치는 data.ts
import {
  CARD_MAX_LV, CARD_PERK_LV, CARD_PTS_PER_LV, CARD_KEEP, BOMB_LINES, HAMMER_SHAPE, JOKER_TURNS, cardLevel, perkTier, type CardType,
} from './data';
import { profile, save } from './save';
import { t, type Key } from './i18n';

export const cardXp = (type: CardType) => profile.cardXp[type] ?? 0;
export const levelOf = (type: CardType) => cardLevel(cardXp(type));

// 카드를 한 번 쓰면 경험치 +1. 레벨이 올랐으면 새 레벨을 돌려준다
export function gainCardXp(type: CardType): number | null {
  const before = levelOf(type);
  profile.cardXp = { ...profile.cardXp, [type]: cardXp(type) + 1 };
  save();
  const after = levelOf(type);
  return after > before ? after : null;
}

const pts = (lv: number) => t('perk.points', { n: Math.round(CARD_PTS_PER_LV * (lv - 1) * 100) });

// 특수 강화 단계(1~3) 설명
function perkText(type: CardType, tier: number): string {
  if (type === 'bomb') return t('perk.lines', { n: BOMB_LINES[tier] });
  if (type === 'hammer') return t(`perk.${HAMMER_SHAPE[tier]}` as Key);
  if (type === 'joker') return tier === 1 ? t('perk.jokerTurns', { n: JOKER_TURNS[1] }) : tier === 2 ? t('perk.jokerX3') : t('perk.jokerTwo');
  return t('perk.keep', { n: Math.round(CARD_KEEP[tier] * 100) });
}

// 지금 레벨에서 붙어 있는 강화: 점수 보너스 + 가장 높은 특수 강화 (조커는 앞 단계도 그대로 남는다)
export function perksAt(type: CardType, lv: number): string[] {
  if (lv <= 1) return [t('perk.none')];
  const tier = perkTier(lv);
  return tier ? [pts(lv), perkText(type, tier)] : [pts(lv)];
}

// 다음 레벨에서 새로 생기는 것 (최대 레벨이면 null)
export function nextPerk(type: CardType, lv: number): string | null {
  if (lv >= CARD_MAX_LV) return null;
  return CARD_PERK_LV.includes(lv + 1) ? perkText(type, perkTier(lv + 1)) : pts(lv + 1);
}

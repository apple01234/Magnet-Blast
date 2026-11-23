// 카드 레벨: 쓴 횟수(경험치) 저장과 화면에 보여 줄 강화 설명. 수치는 data.ts
import {
  CARD_TYPES, cardLevel, CARD_MAX_LV, CARD_PERK_LV, CARD_PTS_PER_LV, CARD_KEEP, CARD_XP, CARD_COST, BOMB_LINES, HAMMER_SHAPE, JOKER_TURNS, perkTier, type CardType,
} from './data';
import { profile, save } from './save';
import { t, type Key } from './i18n';

export const cardXp = (type: CardType) => profile.cardXp[type] ?? 0;
export const levelOf = (type: CardType) => Math.min(CARD_MAX_LV, Math.max(1, profile.cardLv[type] ?? 1));
// 다음 레벨로 올리는 데 드는 코인
export const levelCost = (lv: number) => CARD_COST[lv - 1];
// 쓴 횟수를 다 채워서 코인만 내면 올릴 수 있는지
export const canLevel = (type: CardType) => levelOf(type) < CARD_MAX_LV && cardXp(type) >= CARD_XP[levelOf(type)];

// 카드를 한 번 쓰면 경험치 +1. 이번에 처음으로 레벨 업이 가능해졌으면 true
export function gainCardXp(type: CardType): boolean {
  const before = canLevel(type);
  profile.cardXp = { ...profile.cardXp, [type]: cardXp(type) + 1 };
  save();
  return !before && canLevel(type);
}

// 코인을 내고 한 레벨 올린다. 올렸으면 새 레벨, 횟수나 코인이 모자라면 null
export function buyLevel(type: CardType): number | null {
  if (!canLevel(type)) return null;
  const lv = levelOf(type), cost = levelCost(lv);
  if (profile.coins < cost) return null;
  profile.coins -= cost;
  profile.cardLv = { ...profile.cardLv, [type]: lv + 1 };
  save();
  return lv + 1;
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

export function bulkUpgradePlan() {
  const levels: Partial<Record<CardType, number>> = {};
  let cost = 0;
  for (const type of CARD_TYPES) {
    const before = levelOf(type);
    const after = cardLevel(cardXp(type));
    if (after <= before) continue;
    levels[type] = after;
    for (let lv = before; lv < after; lv++) cost += levelCost(lv);
  }
  return { levels, cost, count: Object.keys(levels).length };
}

export function buyBulkLevels(expected: ReturnType<typeof bulkUpgradePlan>) {
  const current = bulkUpgradePlan();
  const same = current.cost === expected.cost && CARD_TYPES.every((type) => current.levels[type] === expected.levels[type]);
  if (!same || !current.count || current.cost > profile.coins) return false;
  profile.coins -= current.cost;
  profile.cardLv = { ...profile.cardLv, ...current.levels };
  save();
  return true;
}

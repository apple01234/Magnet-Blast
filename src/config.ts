// 출시 전에 바꿀 값들.
// 광고 ID는 지금 Google 테스트 ID다. AdMob 에서 받은 ID로 바꿀 것.
export const ADMOB = {
  android: {
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
  },
  ios: {
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
  },
  testing: true, // 실제 ID로 바꾼 뒤 false
};

// 스토어(Google Play Console / App Store Connect)에 같은 ID로 인앱 상품을 등록해야 한다
export const IAP_PRODUCTS = {
  removeAds: { id: 'remove_ads', type: 'non-consumable', label: '광고 제거', fallbackPrice: '₩3,900' },
  coins1000: { id: 'coins_1000', type: 'consumable', label: '코인 1,000개', fallbackPrice: '₩1,200', coins: 1000 },
} as const;

export const ECONOMY = {
  coinsPerScore: 1 / 25, // 판이 끝나면 점수의 4%를 코인으로
  reviveCost: 150, // 광고 대신 코인으로 이어하기
  dailyReward: 60, // 데일리 챌린지 하루 첫 완료 보상
  interstitialEvery: 3, // 광고 제거를 사지 않은 앱 사용자: 3판마다 전면 광고
};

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
  // 광고 수위 상한. 스토어 연령 등급(전체이용가·Everyone·4+)에 맞춰 전 연령용 광고만 받는다
  maxContentRating: 'General' as const,
};

// 개인정보 처리방침 주소. 광고를 넣었으면 스토어 등록 화면과 게임 안(설정) 둘 다에 있어야 한다.
// public/privacy.html 을 올린 주소를 넣으면 설정 창에 버튼이 생긴다 (비워 두면 버튼 없음)
export const PRIVACY_URL = '';

// 스토어(Google Play Console / App Store Connect)에 같은 ID로 인앱 상품을 등록해야 한다
export const IAP_PRODUCTS = {
  removeAds: { id: 'remove_ads', type: 'non-consumable', fallbackPrice: '$2.99' },
  coins1000: { id: 'coins_1000', type: 'consumable', fallbackPrice: '$0.99', coins: 1000 },
} as const;

export const ECONOMY = {
  coinsPerScore: 1 / 25, // 판이 끝나면 점수의 4%를 코인으로
  dailyReward: 60, // 데일리 챌린지 하루 첫 완료 보상
  interstitialEvery: 3, // 광고 제거를 사지 않은 앱 사용자: 3판마다 전면 광고
};

// 온라인 순위표 (Supabase). 공개용(publishable) 키라 코드에 있어도 된다:
// 테이블은 직접 읽고 쓸 수 없게 막혀 있고, 점수 제출·순위 보기·이름 바꾸기 함수 세 개만 부를 수 있다 (supabase/migrations)
export const RANKING = {
  url: 'https://advjjrygsqxfkmwvrhup.supabase.co',
  key: 'sb_publishable_Thno3iUWMMiRgzx96dAFLQ_3jRJrNJ-',
};

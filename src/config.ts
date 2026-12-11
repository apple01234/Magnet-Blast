// 앱 버전 (android/app/build.gradle 의 versionName 과 맞춘다)
export const APP_VERSION = '1.0.3';

// 출시 전에 바꿀 값들.
// 광고 ID: Android 는 실제 AdMob ID (앱 ID 는 AndroidManifest.xml 의 APPLICATION_ID).
// iOS 는 아직 Google 테스트 ID 다 (iOS 앱을 AdMob 에 등록하면 바꿀 것. 테스트 ID 는 항상 테스트 광고만 나온다)
export const ADMOB = {
  android: {
    rewarded: 'ca-app-pub-5675573589406258/4639600381', // 보상형: 이어하기·코인 2배
    interstitial: 'ca-app-pub-5675573589406258/7410280135', // 전면: 판이 끝날 때
    rewardedInterstitial: 'ca-app-pub-5675573589406258/1505222468', // 보상형 전면: 출석 보상 한 번 더
  },
  ios: {
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewardedInterstitial: 'ca-app-pub-3940256099942544/6978759866',
  },
  testing: false, // true 면 실제 ID 로도 테스트 광고만 받는다
  // 광고 수위 상한. 스토어 연령 등급(전체이용가·Everyone·4+)에 맞춰 전 연령용 광고만 받는다
  maxContentRating: 'General' as const,
};

// 개인정보 처리방침·이용약관·문의 주소. 광고를 넣었으면 스토어 등록 화면과 게임 안(설정) 둘 다에 있어야 한다.
export const PRIVACY_URL = 'https://magnet-blast-fp.vercel.app/privacy.html';
export const TERMS_URL = 'https://magnet-blast-fp.vercel.app/terms.html';
export const SUPPORT_EMAIL = 'copycats0324@gmail.com';
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.magnetblast.game';
export const SITE_URL = 'https://magnet-blast-fp.vercel.app/'; // 점수 공유 글에 붙이는 주소

// 스토어(Google Play Console / App Store Connect)에 같은 ID로 인앱 상품을 등록해야 한다
export const IAP_PRODUCTS = {
  removeAds: { id: 'remove_ads', type: 'non-consumable', fallbackPrice: '$2.99' },
  coins1000: { id: 'coins_1000', type: 'consumable', fallbackPrice: '$1.99', coins: 5000 }, // 상품 ID 는 Play 에 등록된 그대로 둔다 (코인 5,000개 · US$1.99)
} as const;

export const ECONOMY = {
  coinsPerScore: 1 / 25, // 판이 끝나면 점수의 4%를 코인으로
  dailyReward: 60, // 데일리 챌린지 하루 첫 완료 보상
  interstitialEvery: 2, // 광고 제거를 사지 않은 앱 사용자: 2판마다 전면 광고
  stageInterstitialEvery: 5, // 스테이지 모드는 따로 세어 5판마다
  adFreeGames: 3, // 처음 3판은 전면 광고 없음
  adGapMs: 90_000, // 전면 광고 사이는 90초 이상
};

// 온라인 순위표 서버 (Vercel Function api/rpc.ts + Neon Postgres). 웹과 앱 모두 이동 없이 대표 주소를 직접 호출한다.
// 점수 제출·순위 보기·이름 바꾸기 함수 세 개만 부를 수 있고, 규칙은 db/schema.sql 에 있다
export const RANKING = {
  url: 'https://magnet-blast-fp.vercel.app/api/rpc',
};

// Firebase 설정 (Authentication: Google 로그인 전용 + Cloud Firestore: 클라우드 저장).
// 프로젝트 magnet-blast-51b71 웹 앱 공개 클라이언트 설정 (보안은 firestore.rules 와 승인 도메인이 담당).
// 필요 시 VITE_FIREBASE_* 환경 변수로 덮어쓸 수 있다.
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
export const FIREBASE_CONFIG = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyDHppe3VJHkMVUsQwlxgKVHgn9OAnJVpg0',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'magnet-blast-51b71.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'magnet-blast-51b71',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'magnet-blast-51b71.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '190014816714',
  appId: env.VITE_FIREBASE_APP_ID || '1:190014816714:web:b5ef5a9ed1bbd668924f33',
};
export const hasFirebaseConfig = () => Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId);

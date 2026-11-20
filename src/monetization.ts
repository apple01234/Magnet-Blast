// 광고와 인앱 결제. 앱에서만 실제 SDK를 쓰고, 웹에서는 버튼을 숨긴다.
// 웹에서 시험할 때는 주소에 ?fakeads=1 (2초짜리 가짜 광고)
import { Capacitor } from '@capacitor/core';
import { ADMOB, IAP_PRODUCTS, ECONOMY } from './config';
import { profile, save, addCoins } from './save';
import { t } from './i18n';

const native = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform(); // 'android' | 'ios' | 'web'
const fakeAds = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakeads');

let adsReady: Promise<boolean> | null = null;
function initAds() {
  if (!adsReady) {
    adsReady = (async () => {
      if (!native) return false;
      try {
        const { AdMob, AdmobConsentStatus, MaxAdContentRating } = await import('@capacitor-community/admob');
        await AdMob.initialize({ initializeForTesting: ADMOB.testing, maxAdContentRating: MaxAdContentRating[ADMOB.maxContentRating] });
        // 유럽 등 동의가 필요한 지역이면 광고를 부르기 전에 Google 동의 창(UMP)을 띄운다.
        // iOS 추적 허용 창(ATT)도 AdMob 콘솔에서 켜 두면 이 흐름 안에서 같이 뜬다
        try {
          const info = await AdMob.requestConsentInfo();
          if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) await AdMob.showConsentForm();
        } catch { /* 동의 정보를 못 받으면 SDK 기본 동작(비개인화)으로 둔다 */ }
        return true;
      } catch { return false; }
    })();
  }
  return adsReady;
}

const unitIds = () => (platform === 'ios' ? ADMOB.ios : ADMOB.android);

// 웹 개발용 가짜 광고: 화면을 덮고 2초 뒤 보상
function fakeAd(label: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.id = 'fake-ad';
    el.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#000d;color:#fff;font:700 20px system-ui;text-align:center';
    el.textContent = t('ad.test', { label });
    document.body.appendChild(el);
    setTimeout(() => { el.remove(); resolve(true); }, 2000);
  });
}

export const ads = {
  init: initAds,
  // 마지막 보상형 광고가 '불러오기 실패'였는지 (중간에 닫은 건 실패가 아님). 화면에서 안내를 띄울 때 쓴다
  lastFailed: false,
  rewardedAvailable: () => native || fakeAds,
  async showRewarded(label = ''): Promise<boolean> {
    ads.lastFailed = false;
    if (!native) return fakeAds ? fakeAd(label) : false;
    if (!(await initAds())) { ads.lastFailed = true; return false; }
    try {
      const { AdMob, RewardAdPluginEvents } = await import('@capacitor-community/admob');
      let rewarded = false;
      const h1 = await AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { rewarded = true; });
      try {
        await AdMob.prepareRewardVideoAd({ adId: unitIds().rewarded, isTesting: ADMOB.testing });
        await AdMob.showRewardVideoAd();
        rewarded = true; // showRewardVideoAd 는 보상 지급 시 resolve 된다
      } finally { h1.remove(); }
      return rewarded;
    } catch (e) {
      ads.lastFailed = (e as { code?: string })?.code !== 'REWARDED_AD_CANCELLED';
      return false;
    }
  },
  // 판이 끝날 때 호출: 광고 제거를 사지 않았다면 N판마다 전면 광고
  async afterGame() {
    if (!native || profile.removeAds) return;
    profile.gamesSinceAd++;
    save();
    if (profile.gamesSinceAd < ECONOMY.interstitialEvery) return;
    if (!(await initAds())) return;
    try {
      const { AdMob } = await import('@capacitor-community/admob');
      await AdMob.prepareInterstitial({ adId: unitIds().interstitial, isTesting: ADMOB.testing });
      await AdMob.showInterstitial();
      profile.gamesSinceAd = 0;
      save();
    } catch { /* 광고 로드 실패는 조용히 넘긴다 */ }
  },
};

// 인앱 결제 (cordova-plugin-purchase v13)
/* eslint-disable @typescript-eslint/no-explicit-any */
type ProductKey = keyof typeof IAP_PRODUCTS;
const cdv = () => (window as any).CdvPurchase;
let iapReady = false;
const listeners = new Set<() => void>();

function grant(productId: string) {
  if (productId === IAP_PRODUCTS.removeAds.id) profile.removeAds = true;
  if (productId === IAP_PRODUCTS.coins1000.id) addCoins(IAP_PRODUCTS.coins1000.coins);
  save();
  listeners.forEach((fn) => fn());
}

export const iap = {
  available: () => native && !!cdv(),
  onChange(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); },
  async init() {
    if (iapReady || !iap.available()) return;
    const { store, ProductType, Platform } = cdv();
    const plat = platform === 'ios' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
    store.register([
      { id: IAP_PRODUCTS.removeAds.id, type: ProductType.NON_CONSUMABLE, platform: plat },
      { id: IAP_PRODUCTS.coins1000.id, type: ProductType.CONSUMABLE, platform: plat },
    ]);
    store.when()
      .approved((tx: any) => { for (const p of tx.products) grant(p.id); tx.finish(); })
      .productUpdated((p: any) => { if (p.id === IAP_PRODUCTS.removeAds.id && p.owned && !profile.removeAds) grant(p.id); });
    await store.initialize([plat]);
    iapReady = true;
  },
  price(key: ProductKey): string {
    const p = iapReady ? cdv().store.get(IAP_PRODUCTS[key].id) : null;
    return p?.pricing?.price || IAP_PRODUCTS[key].fallbackPrice;
  },
  async buy(key: ProductKey): Promise<boolean> {
    if (!iap.available()) return false;
    await iap.init();
    const offer = cdv().store.get(IAP_PRODUCTS[key].id)?.getOffer();
    if (!offer) return false;
    const err = await offer.order();
    return !err;
  },
  async restore() {
    if (!iap.available()) return;
    await iap.init();
    await cdv().store.restorePurchases();
  },
};

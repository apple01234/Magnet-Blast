// 광고와 인앱 결제. 앱은 AdMob, 웹은 AdSense를 쓴다.
// 웹에서 시험할 때는 주소에 ?fakeads=1 (2초짜리 가짜 광고)
import { Capacitor } from '@capacitor/core';
import { ADMOB, IAP_PRODUCTS, ECONOMY } from './config';
import { profile, save, addCoins, isMenuTourActive } from './save';
import { t } from './i18n';
import { audio } from './audio';

const native = Capacitor.isNativePlatform();
const platform = Capacitor.getPlatform(); // 'android' | 'ios' | 'web'
const fakeAds = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakeads');

const TUTORIAL_PARAM = 'tutorial';
let webAdsStarted = false;

export function webTutorialRequested() {
  return !native && new URLSearchParams(location.search).get(TUTORIAL_PARAM) === '1';
}

// 이미 자동 광고를 불러온 문서에서는 튜토리얼 전용 문서로 이동한다.
export function openWebTutorial() {
  if (!webAdsStarted) return false;
  const url = new URL(location.href);
  url.searchParams.set(TUTORIAL_PARAM, '1');
  location.assign(url);
  return true;
}

export function closeWebTutorial() {
  if (!webTutorialRequested()) return;
  const url = new URL(location.href);
  url.searchParams.delete(TUTORIAL_PARAM);
  history.replaceState(history.state, '', url);
}

// 애드센스 태그는 index.html head 에 있고 광고 요청은 멈춰 둔 채로 시작한다. 튜토리얼을 마치면 요청을 푼다
function loadWebAds() {
  const queue = (window as unknown as { adsbygoogle?: { pauseAdRequests?: number } }).adsbygoogle;
  if (native || webAdsStarted || !profile.tutorialDone || !queue) return;
  closeWebTutorial();
  webAdsStarted = true;
  queue.pauseAdRequests = 0;
}

// 유럽·영국 등 동의가 필요한 지역이면 설정 화면에 광고 개인정보 다시 고르기 버튼을 띄운다 (AdMob UMP 정책)
let privacyOptionsRequired = false;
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
          privacyOptionsRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
          if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
            await AdMob.showConsentForm();
            const after = await AdMob.requestConsentInfo();
            privacyOptionsRequired = String(after.privacyOptionsRequirementStatus) === 'REQUIRED';
          }
        } catch { /* 동의 정보를 못 받으면 SDK 기본 동작(비개인화)으로 둔다 */ }
        return true;
      } catch { return false; }
    })();
    adsReady.then((ok) => { if (!ok) adsReady = null; }); // 초기화에 실패했으면 다음에 다시 시도
  }
  return adsReady;
}

const unitIds = () => (platform === 'ios' ? ADMOB.ios : ADMOB.android);

// 보상형 광고는 받아 오는 데 몇 초 걸려서, 게임 오버 화면이 뜰 때 미리 받아 둔다.
// 실패하면 비워서 다음 번에 다시 받는다
let rewardedLoad: Promise<void> | null = null;
function loadRewarded() {
  if (!rewardedLoad) {
    rewardedLoad = import('@capacitor-community/admob')
      .then(({ AdMob }) => AdMob.prepareRewardVideoAd({ adId: unitIds().rewarded, isTesting: ADMOB.testing }))
      .then(() => {});
    rewardedLoad.catch(() => { rewardedLoad = null; });
  }
  return rewardedLoad;
}

// 전면 광고도 결과 화면이 뜰 때 미리 받아 둔다.
// 이미 준비된 광고만 화면 전환 직전에 띄워, 새 판 플레이 도중에 갑자기 튀어나오는 일을 없앤다
let interstitialReady = false;
let interstitialLoad: Promise<boolean> | null = null;
function loadInterstitial() {
  if (interstitialReady) return Promise.resolve(true);
  if (!interstitialLoad) {
    interstitialLoad = initAds()
      .then((ok) => (ok ? import('@capacitor-community/admob') : null))
      .then((m) => (m ? m.AdMob.prepareInterstitial({ adId: unitIds().interstitial, isTesting: ADMOB.testing }).then(() => true) : false))
      .then((ok) => { interstitialReady = ok; if (!ok) interstitialLoad = null; return ok; })
      .catch(() => { interstitialReady = false; interstitialLoad = null; return false; });
  }
  return interstitialLoad;
}

function interstitialDue(stage: boolean, peek = 0) {
  if (!native || profile.removeAds || isMenuTourActive()) return false;
  if (profile.totals.games <= ECONOMY.adFreeGames) return false;
  const key = stage ? 'stageGamesSinceAd' : 'gamesSinceAd';
  const need = stage ? ECONOMY.stageInterstitialEvery : ECONOMY.interstitialEvery;
  if (profile[key] + peek < need) return false;
  return Date.now() - lastFullscreenAt >= ECONOMY.adGapMs;
}

// 광고가 떠 있는 동안 게임 소리를 끈다. show() 는 광고가 닫히기 전에 끝나므로
// (보상형은 보상 순간, 전면은 띄우자마자) 닫힘·표시 실패 이벤트가 올 때까지 기다렸다가 다시 켠다
let lastFullscreenAt = 0; // 마지막 전면·보상형 광고를 띄운 시각 (전면 광고 간격용)
async function fullscreen(ev: { Dismissed: string; FailedToShow: string }, show: () => Promise<unknown>) {
  lastFullscreenAt = Date.now();
  const { AdMob } = await import('@capacitor-community/admob');
  let closed!: () => void;
  const done = new Promise<void>((r) => { closed = r; });
  const on = AdMob.addListener as (e: string, fn: () => void) => Promise<{ remove: () => void }>;
  const hs = await Promise.all([on(ev.Dismissed, closed), on(ev.FailedToShow, closed)]);
  audio.adBreak(true);
  try {
    await show();
    await done;
  } finally {
    hs.forEach((h) => h.remove());
    audio.adBreak(false);
  }
}

// 웹 개발용 가짜 광고: 화면을 덮고 2초 뒤 보상
function fakeAd(label: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.id = 'fake-ad';
    el.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#000d;color:#fff;font:700 20px system-ui;text-align:center';
    el.textContent = t('ad.test', { label });
    document.body.appendChild(el);
    audio.adBreak(true);
    setTimeout(() => { el.remove(); audio.adBreak(false); resolve(true); }, 2000);
  });
}

export const ads = {
  init() {
    if (isMenuTourActive()) return;
    if (native) return initAds();
    loadWebAds();
  },
  // 마지막 보상형 광고가 실패했으면 그 오류 코드 (중간에 닫은 건 실패가 아님, 성공이면 '').
  // 화면 안내에 같이 보여 준다. AdMob 코드: 0 내부 오류, 1 잘못된 요청, 2 네트워크, 3 보여 줄 광고 없음
  lastFailed: '',
  rewardedAvailable: () => native || fakeAds,
  rewardedInterstitialAvailable: () => (native || fakeAds) && !profile.removeAds && !isMenuTourActive(),
  privacyOptionsRequired: () => native && privacyOptionsRequired,
  async showPrivacyOptions(): Promise<boolean> {
    if (!native) return false;
    if (!(await initAds())) return false;
    try {
      const { AdMob } = await import('@capacitor-community/admob');
      await AdMob.showPrivacyOptionsForm();
      const info = await AdMob.requestConsentInfo();
      privacyOptionsRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
      return true;
    } catch { return false; }
  },
  // 결과 화면이 뜰 때 보상형 광고와(차례가 됐으면) 전면 광고를 미리 받아 둔다
  preload(stage = false) {
    if (!native || isMenuTourActive()) return;
    initAds().then((ok) => {
      if (!ok) return;
      if (!stage) void loadRewarded();
      if (interstitialDue(stage, 1)) void loadInterstitial();
    }).catch(() => {});
  },
  async showRewarded(label = ''): Promise<boolean> {
    ads.lastFailed = '';
    if (!native) return fakeAds ? fakeAd(label) : false;
    if (!(await initAds())) { ads.lastFailed = 'init'; return false; }
    try {
      const { AdMob, RewardAdPluginEvents } = await import('@capacitor-community/admob');
      try { await loadRewarded(); } catch { await loadRewarded(); } // 받기에 실패하면 한 번 더
      rewardedLoad = null; // 한 번 보여 준 광고는 다시 못 쓴다
      // showRewardVideoAd 는 보상 지급 시 resolve, 보상 전에 닫으면 REWARDED_AD_CANCELLED 로 reject 된다
      await fullscreen(RewardAdPluginEvents, () => AdMob.showRewardVideoAd());
      return true;
    } catch (e) {
      const code = String((e as { code?: string | number })?.code ?? '');
      rewardedLoad = null;
      ads.lastFailed = code === 'REWARDED_AD_CANCELLED' ? '' : code || '?';
      return false;
    }
  },
  // 보상형 전면 광고 (출석 보상 한 번 더). 보상을 받았으면 true.
  // 부르기 전에 보상과 건너뛰기를 알리는 안내 화면을 꼭 보여 줘야 한다(AdMob 정책, login.ts).
  // show 는 보상을 받을 때만 끝나므로 기다리지 않고, 닫힘·표시 실패 이벤트로 끝을 안다
  async showRewardedInterstitial(label = ''): Promise<boolean> {
    if (!native) return fakeAds ? fakeAd(label) : false;
    if (!(await initAds())) return false;
    try {
      const { AdMob, RewardInterstitialAdPluginEvents: ev } = await import('@capacitor-community/admob');
      await AdMob.prepareRewardInterstitialAd({ adId: unitIds().rewardedInterstitial, isTesting: ADMOB.testing });
      let earned = false, closed!: () => void;
      const done = new Promise<void>((r) => { closed = r; });
      const on = AdMob.addListener as (e: string, fn: () => void) => Promise<{ remove: () => void }>;
      const hs = await Promise.all([on(ev.Rewarded, () => { earned = true; }), on(ev.Dismissed, closed), on(ev.FailedToShow, closed)]);
      lastFullscreenAt = Date.now();
      audio.adBreak(true);
      try {
        AdMob.showRewardInterstitialAd().catch(closed);
        await done;
      } finally {
        hs.forEach((h) => h.remove());
        audio.adBreak(false);
      }
      return earned;
    } catch { return false; }
  },
  // 판이 끝나고 다음 화면으로 넘어가기 직전에 호출(호출 쪽에서 await 한 뒤 화면 전환).
  // 이미 받아 둔 광고가 있을 때만 바로 띄워, 새 판 플레이 도중에 광고가 뜨는 일을 막는다
  async afterGame(stage = false) {
    if (!native || profile.removeAds || isMenuTourActive()) return;
    if (profile.totals.games <= ECONOMY.adFreeGames) return;
    const key = stage ? 'stageGamesSinceAd' : 'gamesSinceAd';
    profile[key]++;
    save();
    if (!interstitialDue(stage, 0)) return;
    if (!interstitialReady) { void loadInterstitial(); return; }
    interstitialReady = false;
    interstitialLoad = null;
    try {
      const { AdMob, InterstitialAdPluginEvents } = await import('@capacitor-community/admob');
      await fullscreen(InterstitialAdPluginEvents, () => AdMob.showInterstitial());
      profile[key] = 0;
      save();
    } catch { /* 광고 표시 실패는 조용히 넘긴다 */ }
  },
};

// 인앱 결제 (cordova-plugin-purchase v13)
/* eslint-disable @typescript-eslint/no-explicit-any */
type ProductKey = keyof typeof IAP_PRODUCTS;
const cdv = () => (window as any).CdvPurchase;
let iapBound = false;
let iapReady = false;
let iapInit: Promise<boolean> | null = null;
const grantedTx = new Set<string>();
const listeners = new Set<(purchased: boolean) => void>();
const notify = (purchased: boolean) => listeners.forEach((fn) => fn(purchased));

function grant(productId: string) {
  let changed = false;
  if (productId === IAP_PRODUCTS.removeAds.id && !profile.removeAds) { profile.removeAds = true; changed = true; }
  if (productId === IAP_PRODUCTS.coins5000.id) { addCoins(IAP_PRODUCTS.coins5000.coins); changed = true; }
  if (changed) { save(); notify(true); }
}

export const iap = {
  available: () => native && !!cdv(),
  onChange(fn: (purchased: boolean) => void) { listeners.add(fn); return () => listeners.delete(fn); },
  async init(): Promise<boolean> {
    if (iapReady) return true;
    if (!iap.available()) return false;
    if (!iapInit) {
      iapInit = (async () => {
        try {
          const { store, ProductType, Platform } = cdv();
          const plat = platform === 'ios' ? Platform.APPLE_APPSTORE : Platform.GOOGLE_PLAY;
          if (!iapBound) {
            iapBound = true;
            store.register([
              { id: IAP_PRODUCTS.removeAds.id, type: ProductType.NON_CONSUMABLE, platform: plat },
              { id: IAP_PRODUCTS.coins5000.id, type: ProductType.CONSUMABLE, platform: plat },
            ]);
            store.when()
              .approved((tx: any) => {
                const txId = String(tx.transactionId || tx.purchaseId || '');
                // 지급한 거래 ID 는 기기에도 남긴다: 지급 뒤 finish 전에 앱이 꺼지면 다음 실행 때 같은 거래가 다시 승인돼 온다
                if (!txId || (!grantedTx.has(txId) && !profile.iapTx.includes(txId))) {
                  if (txId) { grantedTx.add(txId); profile.iapTx = [...profile.iapTx, txId].slice(-30); }
                  for (const p of tx.products ?? []) grant(p.id);
                  save();
                }
                tx.finish();
              })
              .productUpdated((p: any) => {
                if (p.id === IAP_PRODUCTS.removeAds.id && p.owned && !profile.removeAds) grant(p.id);
                else notify(false); // 현지 통화 가격이 로드되면 상점 버튼 라벨을 갱신한다
              });
          }
          const errs = await store.initialize([plat]);
          if (Array.isArray(errs) && errs.length) return false;
          iapReady = true;
          notify(false);
          return true;
        } catch {
          return false;
        }
      })();
      iapInit.then((ok) => { if (!ok) iapInit = null; });
    }
    return iapInit;
  },
  price(key: ProductKey): string {
    const p = iapReady ? cdv().store.get(IAP_PRODUCTS[key].id) : null;
    return p?.pricing?.price || IAP_PRODUCTS[key].fallbackPrice;
  },
  async buy(key: ProductKey): Promise<'ok' | 'cancelled' | 'error'> {
    if (!iap.available()) return 'error';
    if (!(await iap.init())) return 'error';
    try {
      const { store, ErrorCode } = cdv();
      let offer = store.get(IAP_PRODUCTS[key].id)?.getOffer();
      if (!offer) {
        await store.update?.();
        offer = store.get(IAP_PRODUCTS[key].id)?.getOffer();
      }
      if (!offer) return 'error';
      const err = await offer.order();
      if (!err) return 'ok';
      return err.code === ErrorCode?.PAYMENT_CANCELLED ? 'cancelled' : 'error';
    } catch { return 'error'; }
  },
  async restore(): Promise<'restored' | 'none' | 'error'> {
    if (!iap.available()) return 'error';
    if (!(await iap.init())) return 'error';
    const hadAds = profile.removeAds;
    try {
      const err = await cdv().store.restorePurchases();
      if (err) return 'error';
      return !hadAds && profile.removeAds ? 'restored' : profile.removeAds ? 'restored' : 'none';
    } catch { return 'error'; }
  },
};

// 구글 계정 연동 및 Firestore 클라우드 저장 (일반 로그인·회원가입 없음: 게스트 / 구글 연동 2가지만 제공)
// Firebase Authentication (Google Provider) + Cloud Firestore (`users/{uid}`)
// ?fakeauth=1 쿼리로 테스트 모드(오프라인 E2E)에서 전체 구글 연동·클라우드 저장 흐름을 검증할 수 있다.
import { Capacitor } from '@capacitor/core';
import { FIREBASE_CONFIG, hasFirebaseConfig } from './config';
import { profile, save, exportProfileData, applyProfileData, setCloudSaveHook, type Profile } from './save';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
}

export type SignInResult =
  | { ok: true; source: 'cloud' | 'created'; user: AuthUser }
  | { ok: false; reason: 'not_configured' | 'cancelled' | 'redirect' | 'error'; detail?: string };

interface CloudDoc {
  v: 1;
  profile: Profile;
  clientUpdatedAt: number;
  email: string | null;
  displayName: string | null;
}

const FAKE_CLOUD_KEY = 'magnetBlast.fakeCloud';
const FAKE_USER_KEY = 'magnetBlast.fakeAuthUser';
const FAKE_FLAG_KEY = 'magnetBlast.fakeAuthMode';
const SIGNED_OUT_KEY = 'magnetBlast.signedOut';

function isAutoSignInOptedOut(): boolean {
  try { return localStorage.getItem(SIGNED_OUT_KEY) === '1'; } catch { return false; }
}
function setAutoSignInOptOut(out: boolean) {
  try { if (out) localStorage.setItem(SIGNED_OUT_KEY, '1'); else localStorage.removeItem(SIGNED_OUT_KEY); } catch { /* 저장소 사용 불가 */ }
}

function isFakeAuth(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(location.search).get('fakeauth') === '1') {
      sessionStorage.setItem(FAKE_FLAG_KEY, '1');
      return true;
    }
    return sessionStorage.getItem(FAKE_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

function readFakeCloud(): Record<string, CloudDoc> {
  try { return JSON.parse(localStorage.getItem(FAKE_CLOUD_KEY) || '{}') as Record<string, CloudDoc>; } catch { return {}; }
}
function writeFakeCloud(map: Record<string, CloudDoc>) {
  try { localStorage.setItem(FAKE_CLOUD_KEY, JSON.stringify(map)); } catch { /* 저장소 사용 불가 */ }
}
function readFakeUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(FAKE_USER_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as AuthUser;
    return u?.uid ? u : null;
  } catch { return null; }
}
function writeFakeUser(u: AuthUser | null) {
  try {
    if (u) localStorage.setItem(FAKE_USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(FAKE_USER_KEY);
  } catch { /* 저장소 사용 불가 */ }
}

let fakeIdentity: AuthUser = { uid: 'fake-google-uid', email: 'player@gmail.com', displayName: 'MagnetPlayer' };

// 동적 로드한 Firebase 모듈 핸들 (설정이 있을 때만 로드해 초기 부팅 속도를 지킨다)
interface FirebaseHandles {
  auth: import('firebase/auth').Auth;
  db: import('firebase/firestore').Firestore;
  authMod: typeof import('firebase/auth');
  fsMod: typeof import('firebase/firestore');
}

let fbPromise: Promise<FirebaseHandles | null> | null = null;
async function loadFirebase(): Promise<FirebaseHandles | null> {
  if (!hasFirebaseConfig()) return null;
  if (!fbPromise) {
    fbPromise = (async () => {
      const [appMod, authMod, fsMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
        import('firebase/firestore'),
      ]);
      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
      let authInst: import('firebase/auth').Auth;
      if (Capacitor.isNativePlatform()) {
        try {
          authInst = authMod.initializeAuth(app, {
            persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence],
          });
        } catch {
          authInst = authMod.getAuth(app);
        }
      } else {
        authInst = authMod.getAuth(app);
      }
      let dbInst: import('firebase/firestore').Firestore;
      if (Capacitor.isNativePlatform()) {
        try {
          dbInst = fsMod.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
        } catch {
          dbInst = fsMod.getFirestore(app);
        }
      } else {
        dbInst = fsMod.getFirestore(app);
      }
      return { auth: authInst, db: dbInst, authMod, fsMod };
    })().catch((e) => {
      console.error('firebase init failed', e);
      fbPromise = null;
      return null;
    });
  }
  return fbPromise;
}

let currentUser: AuthUser | null = null;
let initialized = false;
let syncTimer: number | null = null;
let signingIn = false;
let cloudLoadedCb: (() => void) | null = null;
let lastErrorDetail = '';

function errorCodeOf(e: unknown): string {
  const obj = e as { code?: string; message?: string } | null | undefined;
  const code = typeof obj?.code === 'string' && obj.code.trim() ? obj.code.trim() : '';
  const msg = typeof obj?.message === 'string' && obj.message.trim() ? obj.message.trim().replace(/\s+/g, ' ') : '';
  if (code && msg && !msg.includes(code) && !code.includes(msg)) return `${code} (${msg})`;
  return code || msg || String(e || 'error');
}

function stageError(stage: string, e: unknown): Error & { code: string } {
  const detail = `${stage}: ${errorCodeOf(e)}`;
  const err = new Error(detail) as Error & { code: string };
  err.code = detail;
  return err;
}

function toAuthUser(u: import('firebase/auth').User): AuthUser {
  return {
    uid: u.uid,
    email: u.email ?? '',
    displayName: u.displayName ?? '',
  };
}

function isGoogleProviderUser(u: import('firebase/auth').User | null): boolean {
  if (!u) return false;
  return u.providerData.some((p) => p.providerId === 'google.com');
}

async function writeCloudDoc(user: AuthUser): Promise<boolean> {
  const now = Date.now();
  profile.cloudUpdatedAt = now;
  save({ skipCloud: true });
  const snapProfile = exportProfileData();
  if (isFakeAuth()) {
    const map = readFakeCloud();
    map[user.uid] = {
      v: 1,
      profile: snapProfile,
      clientUpdatedAt: now,
      email: user.email || null,
      displayName: user.displayName || null,
    };
    writeFakeCloud(map);
    return true;
  }
  const fb = await loadFirebase();
  if (!fb || !fb.auth.currentUser || fb.auth.currentUser.uid !== user.uid) {
    throw stageError('cloud-write', 'no-auth-user');
  }
  const ref = fb.fsMod.doc(fb.db, 'users', user.uid);
  await fb.fsMod.setDoc(ref, {
    v: 1,
    profile: snapProfile,
    updatedAt: fb.fsMod.serverTimestamp(),
    clientUpdatedAt: now,
    email: user.email ? user.email.slice(0, 320) : null,
    displayName: user.displayName ? user.displayName.slice(0, 120) : null,
  });
  return true;
}

async function readCloudDoc(user: AuthUser): Promise<CloudDoc | null> {
  if (isFakeAuth()) {
    return readFakeCloud()[user.uid] ?? null;
  }
  const fb = await loadFirebase();
  if (!fb) return null;
  const ref = fb.fsMod.doc(fb.db, 'users', user.uid);
  const snap = await fb.fsMod.getDoc(ref);
  if (!snap.exists()) return null;
  const d = snap.data();
  if (!d || typeof d !== 'object' || !d.profile) return null;
  return {
    v: 1,
    profile: d.profile as Profile,
    clientUpdatedAt: typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : 0,
    email: typeof d.email === 'string' ? d.email : null,
    displayName: typeof d.displayName === 'string' ? d.displayName : null,
  };
}

// 로그인 완료 처리: 구글 클라우드에 기존 기록이 있으면 구글 기록만 그대로 불러오고, 처음 연동이면 현재 기록을 초기 클라우드 저장으로 올린다
async function finishSignIn(user: AuthUser): Promise<{ source: 'cloud' | 'created'; user: AuthUser }> {
  let remote: CloudDoc | null = null;
  try {
    remote = await readCloudDoc(user);
  } catch (e) {
    throw stageError('cloud-read', e);
  }
  if (remote && applyProfileData(remote.profile)) {
    profile.cloudUpdatedAt = Math.max(remote.clientUpdatedAt || 0, profile.cloudUpdatedAt || 0);
    save({ skipCloud: true });
    currentUser = user;
    return { source: 'cloud', user };
  }
  profile.accountChosen = true;
  try {
    await writeCloudDoc(user);
  } catch (e) {
    throw stageError('cloud-write', e);
  }
  currentUser = user;
  return { source: 'created', user };
}

function scheduleSync() {
  if (!currentUser) return;
  if (syncTimer !== null) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void syncNow();
  }, 1500);
}

export async function syncNow(): Promise<boolean> {
  if (!currentUser) return false;
  if (syncTimer !== null) { window.clearTimeout(syncTimer); syncTimer = null; }
  try {
    const ok = await writeCloudDoc(currentUser);
    if (ok) lastErrorDetail = '';
    return ok;
  } catch (e) {
    lastErrorDetail = stageError('cloud-sync', e).code;
    console.error('cloud sync failed', e);
    return false;
  }
}

export function flushCloudSave() {
  if (currentUser && syncTimer !== null) void syncNow();
}

export function onCloudLoaded(cb: (() => void) | null) {
  cloudLoadedCb = cb;
}

export async function initAuth(): Promise<void> {
  if (initialized) return;
  initialized = true;
  setCloudSaveHook(() => scheduleSync());

  if (isFakeAuth()) {
    const saved = readFakeUser();
    if (saved) {
      currentUser = saved;
      const remote = await readCloudDoc(saved);
      if (remote && remote.clientUpdatedAt > profile.cloudUpdatedAt && applyProfileData(remote.profile)) {
        profile.cloudUpdatedAt = remote.clientUpdatedAt;
        save({ skipCloud: true });
        cloudLoadedCb?.();
      }
    }
    return;
  }

  const fb = await loadFirebase();
  if (!fb) return;

  // 웹(모바일 브라우저 팝업 차단 등) 리다이렉트 로그인 결과를 처리한다 (네이티브 앱은 Credential Manager 사용)
  if (!Capacitor.isNativePlatform()) {
    try {
      const redir = await fb.authMod.getRedirectResult(fb.auth);
      if (redir?.user && isGoogleProviderUser(redir.user)) {
        const res = await finishSignIn(toAuthUser(redir.user));
        if (res.source === 'cloud') cloudLoadedCb?.();
      }
    } catch (e) {
      console.error('google redirect result failed', e);
    }
  }

  let firstAuthResolved = false;
  fb.authMod.onAuthStateChanged(fb.auth, async (u) => {
    const isInitial = !firstAuthResolved;
    firstAuthResolved = true;
    if (signingIn) return;
    if (!isGoogleProviderUser(u)) {
      currentUser = null;
      if (isInitial) void attemptAutoSignIn(fb);
      return;
    }
    const au = toAuthUser(u!);
    currentUser = au;
    try {
      const remote = await readCloudDoc(au);
      if (remote && remote.clientUpdatedAt > profile.cloudUpdatedAt && applyProfileData(remote.profile)) {
        profile.cloudUpdatedAt = remote.clientUpdatedAt;
        save({ skipCloud: true });
        cloudLoadedCb?.();
      }
    } catch (e) {
      console.error('cloud pull failed', e);
    }
  });
}

// 앱 시작 시 비차단 자동 구글 로그인 (네이티브: Credential Manager 기반 무팝업/원탭 자동 로그인, 실패·취소 시 조용히 게스트 유지)
async function attemptAutoSignIn(fb: FirebaseHandles): Promise<void> {
  if (currentUser || signingIn || isAutoSignInOptedOut()) return;
  if (!Capacitor.isNativePlatform()) return; // 웹은 브라우저 팝업 차단을 피하기 위해 onAuthStateChanged 세션 복원만 사용
  signingIn = true;
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    const res = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: true });
    if (!res?.credential?.idToken) return;
    const cred = fb.authMod.GoogleAuthProvider.credential(res.credential.idToken);
    const signed = await fb.authMod.signInWithCredential(fb.auth, cred);
    if (!signed.user) return;
    const done = await finishSignIn(toAuthUser(signed.user));
    if (done.source === 'cloud') cloudLoadedCb?.();
  } catch {
    // 자동 로그인 실패·취소 시 팝업이나 오류 없이 게스트 모드로 자연스럽게 진행
  } finally {
    signingIn = false;
  }
}

function isNativeCancelError(e: unknown): boolean {
  const obj = e as { code?: string; message?: string } | null | undefined;
  const raw = `${obj?.code ?? ''} ${obj?.message ?? ''} ${e ?? ''}`.toLowerCase();
  return raw.includes('cancel') || raw.includes('12501') || raw.includes('user_canceled');
}

// Android/iOS 네이티브 Google 로그인(@capacitor-firebase/authentication):
// Credential Manager(기본) 실패 시 구형 기기 호환을 위해 GoogleSignInClient 로 한 번 더 시도한다
async function nativeGoogleIdToken(): Promise<{ idToken?: string; cancelled?: boolean }> {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  let cmErr = '';
  try {
    const res = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: true });
    if (res?.credential?.idToken) return { idToken: res.credential.idToken };
    cmErr = 'no-id-token';
  } catch (e) {
    if (isNativeCancelError(e)) return { cancelled: true };
    cmErr = errorCodeOf(e);
  }
  // Credential Manager 미지원/오류 시 레거시 Google Sign-In 인텐트로 폴백
  try {
    const fallback = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false });
    if (fallback?.credential?.idToken) return { idToken: fallback.credential.idToken };
    throw new Error(`cm:${cmErr} | gsi:no-id-token`);
  } catch (e2) {
    if (isNativeCancelError(e2)) return { cancelled: true };
    const gsiErr = errorCodeOf(e2);
    throw new Error(cmErr && !gsiErr.includes(cmErr) ? `cm:${cmErr} | gsi:${gsiErr}` : gsiErr);
  }
}

export async function signInWithGoogle(): Promise<SignInResult> {
  if (signingIn) return { ok: false, reason: 'cancelled' };
  setAutoSignInOptOut(false);
  signingIn = true;
  try {
    if (isFakeAuth()) {
      const u = { ...fakeIdentity };
      writeFakeUser(u);
      const res = await finishSignIn(u);
      return { ok: true, ...res };
    }

    const fb = await loadFirebase();
    if (!fb) return { ok: false, reason: 'not_configured' };

    let user: import('firebase/auth').User | null = null;
    if (Capacitor.isNativePlatform()) {
      let nat: { idToken?: string; cancelled?: boolean };
      try {
        nat = await nativeGoogleIdToken();
      } catch (e) {
        if (isNativeCancelError(e)) return { ok: false, reason: 'cancelled' };
        throw stageError('native-google', e);
      }
      if (nat.cancelled || !nat.idToken) return { ok: false, reason: 'cancelled' };
      try {
        const cred = fb.authMod.GoogleAuthProvider.credential(nat.idToken);
        const res = await fb.authMod.signInWithCredential(fb.auth, cred);
        user = res.user;
      } catch (e) {
        throw stageError('firebase-cred', e);
      }
    } else {
      const provider = new fb.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const res = await fb.authMod.signInWithPopup(fb.auth, provider);
        user = res.user;
      } catch (e) {
        const code = (e as { code?: string })?.code ?? '';
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return { ok: false, reason: 'cancelled' };
        }
        if (code === 'auth/popup-blocked') {
          await fb.authMod.signInWithRedirect(fb.auth, provider);
          return { ok: false, reason: 'redirect' };
        }
        throw stageError('web-popup', e);
      }
    }

    if (!user) return { ok: false, reason: 'error', detail: 'no_user' };
    try {
      const done = await finishSignIn(toAuthUser(user));
      lastErrorDetail = '';
      return { ok: true, ...done };
    } catch (e) {
      // 클라우드 읽기/쓰기가 실패한 경우 반쪽 연동 상태가 남지 않도록 인증을 되돌린다
      currentUser = null;
      await fb.authMod.signOut(fb.auth).catch(() => {});
      throw e;
    }
  } catch (e) {
    const code = errorCodeOf(e);
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || isNativeCancelError(e)) {
      return { ok: false, reason: 'cancelled' };
    }
    lastErrorDetail = code;
    console.error('google sign-in failed', e);
    return { ok: false, reason: 'error', detail: code };
  } finally {
    signingIn = false;
  }
}

export async function signOutGoogle(): Promise<void> {
  setAutoSignInOptOut(true);
  if (currentUser && syncTimer !== null) await syncNow();
  if (isFakeAuth()) {
    writeFakeUser(null);
    currentUser = null;
    return;
  }
  const fb = await loadFirebase();
  currentUser = null;
  if (Capacitor.isNativePlatform()) {
    await import('@capacitor-firebase/authentication').then(({ FirebaseAuthentication }) => FirebaseAuthentication.signOut()).catch(() => {});
  }
  if (fb) await fb.authMod.signOut(fb.auth).catch(() => {});
}

// Google Play 정책 대응: 인앱에서 구글 클라우드 저장 데이터 및 인증 계정 삭제
export async function deleteCloudAccount(): Promise<boolean> {
  if (!currentUser) return false;
  setAutoSignInOptOut(true);
  if (syncTimer !== null) { window.clearTimeout(syncTimer); syncTimer = null; }
  const uid = currentUser.uid;
  if (isFakeAuth()) {
    const map = readFakeCloud();
    delete map[uid];
    writeFakeCloud(map);
    writeFakeUser(null);
    currentUser = null;
    profile.cloudUpdatedAt = 0;
    save({ skipCloud: true });
    return true;
  }
  const fb = await loadFirebase();
  if (!fb || !fb.auth.currentUser) return false;
  try {
    await fb.fsMod.deleteDoc(fb.fsMod.doc(fb.db, 'users', uid));
    try {
      await fb.authMod.deleteUser(fb.auth.currentUser);
    } catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      if (code === 'auth/requires-recent-login') {
        if (Capacitor.isNativePlatform()) {
          const nat = await nativeGoogleIdToken();
          if (nat.idToken) {
            await fb.authMod.reauthenticateWithCredential(fb.auth.currentUser, fb.authMod.GoogleAuthProvider.credential(nat.idToken));
            await fb.authMod.deleteUser(fb.auth.currentUser);
          } else {
            await fb.authMod.signOut(fb.auth).catch(() => {});
          }
        } else {
          const provider = new fb.authMod.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await fb.authMod.reauthenticateWithPopup(fb.auth.currentUser, provider);
          await fb.authMod.deleteUser(fb.auth.currentUser);
        }
      } else {
        await fb.authMod.signOut(fb.auth).catch(() => {});
      }
    }
    if (Capacitor.isNativePlatform()) {
      await import('@capacitor-firebase/authentication').then(({ FirebaseAuthentication }) => FirebaseAuthentication.signOut()).catch(() => {});
    }
    currentUser = null;
    profile.cloudUpdatedAt = 0;
    save({ skipCloud: true });
    return true;
  } catch (e) {
    lastErrorDetail = stageError('cloud-delete', e).code;
    console.error('delete cloud account failed', e);
    return false;
  }
}

export const auth = {
  init: initAuth,
  user: () => currentUser,
  isSignedIn: () => !!currentUser,
  isConfigured: () => isFakeAuth() || hasFirebaseConfig(),
  lastError: () => lastErrorDetail,
  signInWithGoogle,
  signOutGoogle,
  deleteCloudAccount,
  syncNow,
  flushCloudSave,
  onCloudLoaded,
  // 테스트 전용 (?fakeauth=1)
  setFakeIdentity: (u: AuthUser) => { fakeIdentity = { ...u }; },
  getFakeCloud: () => readFakeCloud(),
  setFakeCloud: (uid: string, doc: CloudDoc | null) => {
    const map = readFakeCloud();
    if (doc) map[uid] = doc;
    else delete map[uid];
    writeFakeCloud(map);
  },
};

// 진입점: 글꼴 로드 → Phaser 게임 생성. 테스트용 window.__mb 훅도 여기서 연다
import Phaser from 'phaser';
import { Capacitor } from '@capacitor/core';
import { inject } from '@vercel/analytics';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { GameScene } from './scenes/GameScene';
import { ShopScene } from './scenes/ShopScene';
import { AchievementsScene } from './scenes/AchievementsScene';
import { RankScene } from './scenes/RankScene';
import { CardsScene } from './scenes/CardsScene';
import { MissionsScene } from './scenes/MissionsScene';
import { StageScene } from './scenes/StageScene';
import { todayMissions } from './missions';
import { audio, audioContext } from './audio';
import { profile, save, loadSavedRun } from './save';
import { auth, type AuthUser } from './auth';
import { flushPending } from './ranking';
import { DW, DH, ZOOM, C, applyTheme, popModal, toast } from './ui';
import { t, setLang } from './i18n';
import type { Mode } from './logic';
import type { CardType } from './data';

async function loadFont() {
  try {
    const face = new FontFace('Black Han Sans', `url(${import.meta.env.BASE_URL}assets/BlackHanSans.woff2)`);
    document.fonts.add(await Promise.race([face.load(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]));
  } catch { /* 글꼴이 없으면 시스템 글꼴로 */ }
}

async function start() {
  await loadFont();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#f2ead8',
    scale: { mode: Phaser.Scale.EXPAND, autoCenter: Phaser.Scale.CENTER_BOTH, width: DW * ZOOM, height: DH * ZOOM },
    // maxTextures 1: Phaser 4 의 다중 텍스처 배치에서 카드·글자가 다른 텍스처로 그려지는 문제를 피한다
    render: { antialias: true, roundPixels: false, maxTextures: 1 },
    input: { activePointers: 2 },
    audio: { disableWebAudio: false, context: audioContext() }, // 합성음과 같은 컨텍스트 하나 (audio.ts)
    scene: [BootScene, TitleScene, GameScene, ShopScene, AchievementsScene, RankScene, CardsScene, MissionsScene, StageScene],
  });
  audio.init(game);
  void auth.init();
  if (Capacitor.isNativePlatform()) handleNativeLifecycle(game);
  // 웹·데스크톱: Esc 가 안드로이드 뒤로 가기와 같다 (창 닫기 → 게임 중이면 일시정지 → 다른 화면이면 타이틀로)
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || e.defaultPrevented) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return; // 이름 입력창은 스스로 닫는다
    goBack(game, () => {});
  });
  window.addEventListener('online', () => { void flushPending(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (game.scene.isActive('Game')) (game.scene.getScene('Game') as GameScene).autoPause();
      auth.flushCloudSave();
    } else {
      void flushPending();
    }
  });
  // 모바일 브라우저에서 탭을 닫거나 날릴 때도 진행 중인 판을 즉시 저장한다
  const flushRun = () => {
    if (game.scene.isActive('Game')) (game.scene.getScene('Game') as GameScene).saveRun();
    auth.flushCloudSave();
  };
  window.addEventListener('pagehide', flushRun);
  window.addEventListener('beforeunload', flushRun);
  // Vercel 웹 분석 (쿠키 없는 방문 통계). 웹 배포에서만: 앱과 로컬 테스트 서버에는 수집 스크립트가 없다
  if (!Capacitor.isNativePlatform() && !['localhost', '127.0.0.1'].includes(location.hostname)) inject();
  exposeTestHooks(game);
}

// 뒤로 가기 한 번: 열린 창부터 닫고 → 게임 중이면 일시정지 → 다른 화면이면 타이틀로 → 타이틀에서는 onTitle
function goBack(game: Phaser.Game, onTitle: () => void) {
  const nickCancel = document.getElementById('nick-cancel');
  if (nickCancel) { nickCancel.click(); return; }
  if (popModal()) { audio.ui('back'); return; }
  const active = game.scene.getScenes(true);
  const keys = active.map((s) => s.scene.key);
  if (keys.includes('Game')) { (game.scene.getScene('Game') as GameScene).autoPause(); return; }
  if (keys.includes('Title')) { onTitle(); return; }
  for (const s of active) s.scene.start('Title');
}

// 네이티브 앱(Android·iOS) 생명주기 + 안드로이드 뒤로 가기(타이틀에서는 두 번 눌러 종료)
function handleNativeLifecycle(game: Phaser.Game) {
  let lastBackAt = 0;
  const pauseGame = () => {
    if (game.scene.isActive('Game')) (game.scene.getScene('Game') as GameScene).autoPause();
    auth.flushCloudSave();
  };
  import('@capacitor/app').then(async ({ App }) => {
    await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void flushPending();
        window.dispatchEvent(new Event('magnet-rank-resume'));
      } else {
        // 홈 버튼·최근 앱·전화 등으로 앱이 뒤로 가면 중간 저장 후 판을 멈춘다 (웹뷰는 visibilitychange 가 안 오기도 한다)
        pauseGame();
      }
    });
    // Android Activity.onPause / iOS didEnterBackground: 최근 앱 목록으로 스와이프하는 순간 즉시 저장·일시정지
    await App.addListener('pause', pauseGame);
    if (Capacitor.getPlatform() !== 'android') return;
    return App.addListener('backButton', () => goBack(game, () => {
      const now = Date.now();
      if (now - lastBackAt < 2000) { App.minimizeApp(); return; }
      lastBackAt = now;
      toast(game.scene.getScene('Title'), t('back.exit'), '', 'k-return');
    }));
  }).catch(() => {});
}

// 테스트·디버그 훅 (게임 진행에는 쓰이지 않음)
function exposeTestHooks(game: Phaser.Game) {
  const sc = () => game.scene.getScene('Game') as GameScene;
  const gm = () => sc().g;
  // 같은 씬을 멈췄다 바로 시작하면 멈춘 채로 남으므로, 이미 켜진 씬은 restart 한다
  const switchTo = (key: string, data?: object) => {
    for (const s of game.scene.getScenes(true)) if (s.scene.key !== key) s.scene.stop();
    if (game.scene.isActive(key)) game.scene.getScene(key).scene.restart(data);
    else game.scene.start(key, data);
  };
  (window as unknown as Record<string, unknown>).__mb = {
    ready: () => game.scene.isActive('Game') && !!sc().g,
    scenes: () => game.scene.getScenes(true).map((s) => s.scene.key),
    fps: () => Math.round(game.loop.actualFps),
    go: (key: string, data?: object) => switchTo(key, data),
    start: (mode: Mode = 'normal', stage?: number) => switchTo('Game', { mode, stage }),
    profile: () => JSON.parse(JSON.stringify(profile)),
    savedRun: () => loadSavedRun(),
    authUser: () => auth.user(),
    setFakeIdentity: (u: AuthUser) => auth.setFakeIdentity(u),
    fakeCloud: () => auth.getFakeCloud(),
    setFakeCloud: (uid: string, doc: unknown) => auth.setFakeCloud(uid, doc as never),
    syncNow: () => auth.syncNow(),
    // 재생 중인 배경음악 키 목록 (겹침 검사용)
    bgm: () => game.sound.getAllPlaying().map((s) => s.key).filter((k) => k.startsWith('bgm_')),
    audioStates: () => audio.states(),
    setProfile: (p: Partial<typeof profile>) => { Object.assign(profile, p); save(); },
    // 스킨(테마) 바로 바꾸기. 다음에 여는 씬부터 적용
    lang: () => document.documentElement.lang,
    theme: () => ({ id: C.themeId, paper: C.paper, plate: C.plate }),
    setSkin: (id: string) => { profile.skin = id; if (!profile.skins.includes(id)) profile.skins.push(id); save(); applyTheme(id); },
    state: () => {
      const g = gm(), s = sc();
      return {
        score: g.score, best: g.best, combo: g.combo, mult: g.mult, multTurns: g.multTurns, busy: g.busy, over: g.over,
        select: !!g.selectMode, hand: g.hand.slice(), mode: g.mode, piecesLeft: g.piecesLeft, revived: g.revived, paused: s.paused,
        tray: g.tray.map((p) => (p ? p.key : null)), traySize: g.tray.map((p) => (p ? [p.w, p.h] : null)),
        board: g.board.map((r) => r.map((b) => (!b ? '.' : b.special ? (b.special === 'chest' ? 'C' : 'P') : b.gold ? 'G' : b.fixed ? b.fixed.toLowerCase()
          : b.mag ? String(b.mag.d) : b.color === 4 ? 'B' : '#')).join('')),
        magnetChance: g.magnetChance(), anims: s.animating, log: g.evlog.slice(), shownScore: s.shownScore, runStats: { ...g.runStats },
        tutorial: s.mode === 'tutorial', canPlace: g.canPlaceNow(),
        fever: g.fever, feverMs: g.feverMs, timeLeft: g.timeLeft, timeUp: g.timeUp,
        stage: g.stage?.id ?? 0, stageWon: g.stageWon, stageProgress: g.stageProgress(),
      };
    },
    seed: (n: number) => gm().seed(n),
    hint: () => gm().hintMove(),
    advance: (ms: number) => gm().tick(ms), // 게임 시계를 앞으로 (피버·타임어택)
    setFever: (n: number) => { gm().fever = n; },
    missions: () => todayMissions().map((m) => ({ id: m.id, goal: m.goal, reward: m.reward })),
    restart: (mode?: Mode) => sc().startRun(mode ?? sc().mode),
    setBoard: (rows: string[]) => sc().setBoardRows(rows),
    // 놓인 블록 색 바꾸기 (스킨 확인용). rows 의 '0'~'7' 자리 블록이 그 색이 된다
    paintBoard: (rows: string[]) => gm().board.forEach((r, y) => r.forEach((b, x) => { const ch = rows[y]?.[x] ?? ''; if (b && ch >= '0' && ch <= '7') b.color = Number(ch); })),
    setTray: (keys: (string | null)[], specs?: object[][]) => sc().setTrayKeys(keys, specs as never),
    setScore: (n: number) => { gm().score = n; sc().statsChanged(); },
    giveCard: (t: CardType) => gm().addCard(t),
    resolve: () => gm().runBusy(() => gm().cascade()),
    cell: (x: number, y: number) => sc().cellCenter(x, y),
    slot: (i: number) => sc().slotCenter(i),
    card: (i: number) => sc().cardCenter(i),
    dropPoint: (i: number, gx: number, gy: number, touch = false) => sc().dropPoint(i, gx, gy, touch),
    // 이름 붙은 버튼(모달·메뉴) 화면 좌표
    button: (name: string) => {
      for (const s of game.scene.getScenes(true)) {
        let found: Phaser.GameObjects.Container | null = null;
        const walk = (list: Phaser.GameObjects.GameObject[]) => {
          for (const o of list) {
            if (found) return;
            if (o.name === name && o instanceof Phaser.GameObjects.Container) { found = o; return; }
            if (o instanceof Phaser.GameObjects.Container) walk(o.list);
          }
        };
        walk(s.children.list);
        if (found) {
          const m = (found as Phaser.GameObjects.Container).getWorldTransformMatrix();
          const r = game.canvas.getBoundingClientRect(), k = r.width / game.scale.width * ZOOM;
          return { x: r.left + m.tx * k, y: r.top + m.ty * k };
        }
      }
      return null;
    },
    // 지금 켜진 화면의 글자들 (순위표 확인용)
    texts: () => {
      const out: string[] = [];
      const walk = (list: Phaser.GameObjects.GameObject[]) => {
        for (const o of list) {
          if (o instanceof Phaser.GameObjects.Text) out.push(o.text);
          else if (o instanceof Phaser.GameObjects.Container) walk(o.list);
        }
      };
      for (const s of game.scene.getScenes(true)) walk(s.children.list);
      return out;
    },
  };
}

// 시작하다 실패하면(엔진·화면 초기화 오류 등) 시작 화면에 안내와 새로고침 버튼을 띄운다 (index.html 의 __bootFail).
// 그대로 두면 로딩 막대에서 멈춘 것처럼 보인다
function showBootError(e: unknown) {
  console.error('boot failed', e);
  setLang(profile.settings.lang);
  (window as unknown as { __bootFail?: (msg: string, label: string) => void }).__bootFail?.(t('boot.fail'), t('boot.reload'));
}

start().catch(showBootError);

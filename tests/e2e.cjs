// 마그넷 블라스트 E2E 검증 (Playwright 라이브러리 직접 사용)
// 실행: npm run test:e2e
const assert = require('assert');
const { chromium } = require('playwright');
const { start } = require('../scripts/serve.cjs');

const WORLD_W = 540;
const WORLD_H = 960;

// 활성 page에 예외·콘솔 에러 감시를 붙인다. 1건이라도 있으면 실패.
// 예외는 하나뿐: 선택 스프라이트 목록(sprites.json)이 없을 때의 404 리소스 로그.
// 스프라이트는 라이선스상 저장소에 없으므로, 클론 직후에는 이 404 후 도형으로 그리는 것이 정상이다.
const OPTIONAL = '/assets/emaceart/sprites/sprites.json';
function watchErrors(page, errors) {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (m.text().startsWith('Failed to load resource') && (m.location().url || '').endsWith(OPTIONAL)) return;
    errors.push('console: ' + m.text());
  });
}

const state = (page) => page.evaluate(() => window.__game.state());
const waitState = (page, fnSrc, timeout = 10000) =>
  page.waitForFunction(`(() => { const s = window.__game && window.__game.state(); return !!s && (${fnSrc})(s); })()`, null, { timeout });

// 캔버스 월드 좌표 → 페이지 좌표
async function toPage(page, wx, wy) {
  const r = await page.locator('#game').boundingBox();
  return { x: r.x + (wx / WORLD_W) * r.width, y: r.y + (wy / WORLD_H) * r.height };
}

let tileRect, arcadeRect; // src/levelSelect.js 에서 동적 import (게임과 같은 배치 사용)
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

async function tapWorld(page, p) {
  const a = await toPage(page, p.x, p.y);
  await page.mouse.click(a.x, a.y);
}

async function mouseDrag(page, from, to) {
  const a = await toPage(page, from.x, from.y);
  const b = await toPage(page, to.x, to.y);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

async function touchDrag(page, cdp, from, to) {
  const a = await toPage(page, from.x, from.y);
  const b = await toPage(page, to.x, to.y);
  const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a) });
  for (let i = 1; i <= 8; i++) {
    const p = { x: a.x + (b.x - a.x) * (i / 8), y: a.y + (b.y - a.y) * (i / 8) };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(p) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function desktop(browser, url) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(url);
  await waitState(page, 's => s.frame > 30');

  // 1) 퍼즐이 기본: 레벨 선택 화면에서 시작, 잠긴 레벨은 열리지 않음
  let s = await state(page);
  assert.deepStrictEqual([s.mode, s.screen, s.rule, s.progress.length], ['puzzle', 'select', 'physical', 0]);
  await tapWorld(page, center(tileRect(1)));
  s = await state(page);
  assert.strictEqual(s.screen, 'select', '잠긴 레벨 2는 열리지 않음');
  await tapWorld(page, center(tileRect(0)));
  await waitState(page, 's => s.screen === "play" && s.level === 0 && s.frame > 90');
  console.log('  ✓ 레벨 선택 화면·잠금');

  // 2) 퍼즐 레벨 1: 직선 발사 → 연쇄 콤보 → 클리어 → 1발(기준 이하)이면 ★★★
  s = await state(page);
  assert.strictEqual(s.shotsLeft, 2);
  assert.strictEqual(s.cores, 6);
  await mouseDrag(page, { x: 270, y: 800 }, { x: 270, y: 400 });
  await waitState(page, 's => s.maxCombo >= 3');
  await waitState(page, 's => s.status === "clear"');
  const first = await state(page);
  assert.strictEqual(first.stars, 3);
  assert.deepStrictEqual(first.progress, [3]);
  console.log(`  ✓ 퍼즐 연쇄 클리어 ★${first.stars} (score ${first.score}, maxCombo ${first.maxCombo})`);

  // 3) 리셋 간 상태 독립성
  await page.click('#reset');
  await waitState(page, 's => s.status === "playing" && s.frame > 90');
  s = await state(page);
  assert.deepStrictEqual(
    [s.score, s.combo, s.maxCombo, s.explosions, s.shotsLeft, s.cores, s.orbs, s.volleyActive, s.fullVolley],
    [0, 0, 0, 0, 2, 6, 0, false, false],
  );
  await mouseDrag(page, { x: 270, y: 800 }, { x: 270, y: 400 });
  await waitState(page, 's => s.status === "clear"');
  const second = await state(page);
  assert.strictEqual(second.score, first.score, '리셋 후 동일 입력은 동일 결과여야 함');
  assert.strictEqual(second.maxCombo, first.maxCombo);
  console.log('  ✓ 리셋 후 상태 독립·결정적 재현');

  // 4) 클리어 화면 탭 → 다음 레벨
  await tapWorld(page, { x: 270, y: 480 });
  await waitState(page, 's => s.level === 1 && s.status === "playing"');
  console.log('  ✓ 클리어 후 다음 레벨 진입');

  // 5) 새로고침 후 진행 복원: 레벨 2가 열려 있음
  await page.reload();
  await waitState(page, 's => s.screen === "select" && s.frame > 10');
  assert.deepStrictEqual((await state(page)).progress, [3], '별점이 저장되어 있어야 함');
  await tapWorld(page, center(tileRect(1)));
  await waitState(page, 's => s.screen === "play" && s.level === 1');
  console.log('  ✓ 진행 저장·복원 (localStorage)');

  // 6) 펄스 모드 + 모션 감소 토글: 레벨 2는 펄스 0개, 레벨 8은 펄스만으로 ★★★
  await page.click('#reducedMotion');
  await page.click('#tool');
  await waitState(page, 's => s.tool === "pulse" && s.reduced');
  await tapWorld(page, { x: 270, y: 420 });
  assert.strictEqual((await state(page)).pulses, 0, '레벨 2는 펄스 0개 — 사용 불가');
  await page.evaluate(() => localStorage.setItem('magnet-blast:progress', JSON.stringify({ stars: Array(7).fill(1) })));
  await page.reload();
  await waitState(page, 's => s.screen === "select" && s.frame > 10');
  await tapWorld(page, center(tileRect(7)));
  await waitState(page, 's => s.level === 7 && s.pulses === 1 && s.frame > 60');
  await page.click('#tool');
  await waitState(page, 's => s.tool === "pulse"');
  await tapWorld(page, { x: 270, y: 380 });
  await waitState(page, 's => s.status === "clear"');
  assert.strictEqual((await state(page)).stars, 3, '기준 0발: 펄스만으로 클리어하면 ★★★');
  console.log('  ✓ 자성 펄스 군집·기폭 (레벨 8 펄스만으로 ★★★), 모션 감소 토글');

  // 7) 아케이드는 선택 화면의 보너스 버튼으로 진입
  await page.click('#levels');
  await waitState(page, 's => s.screen === "select"');
  await tapWorld(page, center(arcadeRect()));
  await waitState(page, 's => s.mode === "arcade" && s.rule === "color" && s.frame > 60');
  await page.click('#tool');
  await waitState(page, 's => s.tool === "fire"');
  await mouseDrag(page, { x: 270, y: 700 }, { x: 230, y: 300 });
  await waitState(page, 's => s.volleyActive && s.volleyFired === 3');
  await waitState(page, 's => s.score > 0 && s.explosions > 0');
  console.log('  ✓ 아케이드 보너스 모드 조준·발사·득점');

  await ctx.close();
  return errors;
}

async function mobile(browser, url) {
  const errors = [];
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  // 스프라이트가 없는 클론 환경을 재현: 에셋 요청을 404로 막아 도형 대체 경로를 검증한다
  await page.route('**/assets/emaceart/**', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(url);
  await waitState(page, 's => s.frame > 30');
  assert.strictEqual(await page.evaluate(() => window.__game.sprites()), 0, '스프라이트 없이도 실행');

  // 캔버스 비율 무결성 + DPR 버퍼
  const m = await page.evaluate(() => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    return { w: r.width, h: r.height, bw: c.width, bh: c.height, dpr: devicePixelRatio, vw: innerWidth, sw: document.documentElement.scrollWidth };
  });
  assert.ok(Math.abs(m.w / m.h - WORLD_W / WORLD_H) < 0.01, `캔버스 비율 ${m.w}x${m.h}`);
  assert.strictEqual(m.bw, Math.round(m.w * m.dpr));
  assert.ok(m.sw <= m.vw, '가로 스크롤 없음');

  // 터치 드래그(위로 쓸어올림)로 조준·발사, 페이지 스크롤 0 유지
  const cdp = await ctx.newCDPSession(page);
  const t0 = center(tileRect(0));
  await touchDrag(page, cdp, t0, t0); // 레벨 선택 화면에서 레벨 1 탭
  await waitState(page, 's => s.screen === "play" && s.frame > 60');
  await touchDrag(page, cdp, { x: 270, y: 760 }, { x: 300, y: 200 });
  await waitState(page, 's => s.volleyActive || s.orbs > 0 || s.score > 0');
  await touchDrag(page, cdp, { x: 100, y: 300 }, { x: 100, y: 900 });
  const scrollY = await page.evaluate(() => window.scrollY);
  assert.strictEqual(scrollY, 0, 'window.scrollY === 0');
  console.log(`  ✓ 모바일 터치 발사·스크롤 잠금·비율 (${m.w.toFixed(0)}x${m.h.toFixed(0)} @${m.dpr}x)`);

  await ctx.close();
  return errors;
}

(async () => {
  ({ tileRect, arcadeRect } = await import('../src/levelSelect.js'));
  const server = await start(0);
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  let failed = false;
  try {
    console.log('데스크톱');
    const e1 = await desktop(browser, url);
    console.log('모바일 세로');
    const e2 = await mobile(browser, url);
    const errors = [...e1, ...e2];
    assert.deepStrictEqual(errors, [], '런타임 예외·콘솔 에러 0건');
    console.log('  ✓ 런타임 예외·콘솔 에러 0건');
    console.log('\nE2E 통과');
  } catch (err) {
    failed = true;
    console.error('\nE2E 실패:', err.message);
  } finally {
    await browser.close();
    server.close();
    process.exit(failed ? 1 : 0);
  }
})();

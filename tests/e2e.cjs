// 마그넷 블라스트 E2E 검증 (Playwright 라이브러리 직접 사용, 서버 없이 file:// 로 실행)
// 실행: npm run test:e2e
const assert = require('assert');
const path = require('path');
const { chromium } = require('playwright');

const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');

function watchErrors(page, errors) {
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
}

const state = (page) => page.evaluate(() => window.__mb.state());
const waitState = (page, fnSrc, timeout = 10000) =>
  page.waitForFunction(`(() => { const s = window.__mb && window.__mb.state(); return !!s && (${fnSrc})(s); })()`, null, { timeout });
const idle = (page) => waitState(page, 's => !s.busy && s.anims === 0');
const hook = (page, fn, ...args) => page.evaluate(([f, a]) => window.__mb[f](...a), [fn, args]);

async function mouseDrag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

async function tapCell(page, x, y) {
  const c = await hook(page, 'cell', x, y);
  await page.mouse.click(c.x, c.y);
}

const EMPTY = '........';
const plain = (row) => row.replace(/B/g, '#'); // 색과 무관한 비교용 (파란 일반 블록 'B' → '#')

async function desktop(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(URL);
  await waitState(page, 's => s.tray.length === 3');

  // 0) 첫 실행: 파트너 선택 창 → 유나 선택, 표정 이미지·대사
  assert.ok(await page.isVisible('#charModal.on'), '첫 실행에 파트너 선택 창');
  assert.strictEqual(await page.locator('.char').count(), 4);
  await page.click('.char[data-k="yuna"]');
  await waitState(page, 's => s.char === "yuna"');
  assert.ok(!(await page.isVisible('#charModal.on')));
  assert.ok((await page.getAttribute('#charImg', 'src')).includes('yuna-normal'));
  assert.ok((await page.textContent('#bubble')).length > 0, '말풍선 대사');
  const imgOk = await page.evaluate(() => new Promise((r) => { const i = document.getElementById('charImg'); if (i.complete) r(i.naturalWidth > 0); else { i.onload = () => r(true); i.onerror = () => r(false); } }));
  assert.ok(imgOk, '캐릭터 이미지 로드');
  console.log('  ✓ 파트너 선택 창·표정 이미지·대사');

  // 0-1) 시작 상태 + 자석 확률 스케일링 (30% → 최대 60%)
  let s = await state(page);
  assert.deepStrictEqual(s.board, Array(8).fill(EMPTY));
  assert.ok(s.tray.every(Boolean) && s.hand.length === 0 && s.score === 0);
  assert.ok(Math.abs(s.magnetChance - 0.3) < 1e-9);
  await hook(page, 'setScore', 2000);
  assert.ok(Math.abs((await state(page)).magnetChance - 0.3 * Math.SQRT2) < 1e-9);
  await hook(page, 'setScore', 99999);
  assert.strictEqual((await state(page)).magnetChance, 0.6);
  console.log('  ✓ 시작 상태, 자석 확률 30% → 60% 스케일링');

  // 1) 드래그 앤 드롭 배치
  await hook(page, 'restart');
  await hook(page, 'setTray', ['o20', 'i30', 'dot0']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 2, 3));
  await idle(page);
  s = await state(page);
  assert.strictEqual(plain(s.board[3]), '..##....');
  assert.strictEqual(plain(s.board[4]), '..##....');
  assert.strictEqual(s.tray[0], null);
  assert.strictEqual(s.score, 4);
  // 놓을 수 없는 자리(겹침)는 거부
  await mouseDrag(page, await hook(page, 'slot', 1), await hook(page, 'dropPoint', 1, 1, 3));
  await idle(page);
  assert.strictEqual((await state(page)).tray[1], 'i30', '겹치는 자리에는 놓이지 않음');
  console.log('  ✓ 드래그 앤 드롭 배치·겹침 거부');

  // 2) 라인 클리어
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '#######.']);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 7, 7));
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[7], EMPTY);
  assert.ok(s.score >= 101, `라인 점수 ${s.score}`);
  assert.strictEqual(s.combo, 1);
  console.log(`  ✓ 라인 클리어 (score ${s.score})`);

  // 2-1) 자석 블록으로 줄을 완성하면 자석이 돌기 전에 줄부터 지운다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '..2.....', '######..']);
  await hook(page, 'setTray', ['i20', 'dot0', 'dot0'], [[{ d: 0 }, { d: 4 }]]);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 6, 7));
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.log[0], 'clear', `처리 순서 ${s.log}`);
  assert.strictEqual(s.board[7], EMPTY);
  console.log(`  ✓ 줄 클리어가 자석 회전보다 먼저 (${s.log.join(' → ')})`);

  // 3) 인력: (3,3) N→동쪽, (4,3) N→동쪽(서쪽을 보는 쪽이 S) → N-S 마주봄 → 3x3 슈퍼 폭탄
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '...22...', '.....#..', EMPTY, EMPTY, '.......#']);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[3], EMPTY);
  assert.strictEqual(s.board[4], EMPTY, '3x3 범위 블록 파괴');
  assert.strictEqual(s.board[7], '.......#', '범위 밖 블록은 남음');
  assert.ok(s.score >= 300 + 3 * 20, `폭탄 점수 ${s.score}`);
  console.log(`  ✓ 인력 → 3x3 슈퍼 폭탄 (score ${s.score})`);

  // 4) 척력 + 도미노 밀어내기 + 보드 밖 파괴:
  //    (4,3) N→동, (5,3) N→서 → N-N 마주봄 → 서로 반대로 한 칸씩. 동쪽 줄은 끝 블록이 판 밖으로
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '....26##', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[3], '...2..6#');
  assert.ok(s.score >= 150, `판 밖 파괴 점수 ${s.score}`);
  console.log('  ✓ 척력 → 도미노 밀어내기 → 판 밖 파괴');

  // 5) 대각선 상호작용: (2,2) N→남동, (3,3) N→북서 → N-N 대각 척력
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, '..3.....', '...7....', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[1][1], '3');
  assert.strictEqual(s.board[4][4], '7');
  console.log('  ✓ 대각선(8방향) 척력');

  // 5-1) N/S 고정 극 블록: N-S 이웃 → 폭탄, N-N 이웃 → 서로 밀림, 고정 극 ↔ 회전 자석 끝
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.ns.....', EMPTY, EMPTY, '..nn....', EMPTY, '...n2...', EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[1], EMPTY, '고정 N-S 이웃은 폭발');
  assert.strictEqual(s.board[4], '.n..n...', '고정 N-N 이웃은 서로 밀림');
  assert.strictEqual(s.board[6], EMPTY, '고정 N ↔ 자석 S끝 마주봄 → 폭발');
  console.log('  ✓ N/S 고정 극 블록 (인력 폭탄·척력·자석과 반응)');

  // 6) 보드 정리 폭탄: 가로 1줄 + 세로 1줄 직접 선택
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['......#.', '......#.', '####..#.', EMPTY, EMPTY, EMPTY, '......#.', '#.....#.']);
  await hook(page, 'giveCard', 'bomb');
  await page.click('.card.bomb');
  await waitState(page, 's => s.select');
  await tapCell(page, 0, 2);
  await page.click('#axisCol');
  await tapCell(page, 6, 5);
  await idle(page);
  s = await state(page);
  assert.ok(!s.select && s.hand.length === 0);
  assert.strictEqual(s.board[2], EMPTY);
  assert.ok(s.board.every((r) => r[6] === '.'), '세로줄 6 비움');
  assert.strictEqual(s.board[7], '#.......');
  console.log('  ✓ 보드 정리 폭탄 (줄 2개 직접 선택)');

  // 7) 자력 전환 카드: 사용 후 손패에서 빠지고 자석은 유지
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['0.......', EMPTY, EMPTY, '...n....', EMPTY, EMPTY, EMPTY, '.......4']);
  await hook(page, 'giveCard', 'magnet');
  await page.click('.card.magnet');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.hand.length, 0);
  assert.ok(/[0-7]/.test(s.board[0][0]) && /[0-7]/.test(s.board[7][7]), '자석 유지');
  assert.strictEqual(s.board[3][3], 's', '고정 극 N → S 반전');
  assert.ok(s.log.includes('spin'), '전환 후 재회전');
  console.log('  ✓ 자력 전환 카드');

  // 8) 조커 카드: 시드를 바꿔 가며 4가지 버프가 모두 나오는지
  const seen = new Set();
  for (let seed = 1; seed <= 40 && seen.size < 4; seed++) {
    await hook(page, 'restart');
    await hook(page, 'setBoard', [EMPTY, '.#......', EMPTY, '...#....', '....#...', EMPTY, '......#.', EMPTY]);
    await hook(page, 'giveCard', 'joker');
    await hook(page, 'seed', seed);
    await page.click('.card.joker');
    await idle(page);
    s = await state(page);
    const blocks = s.board.join('').replace(/\./g, '').length;
    if (s.mult === 2 && s.multTurns === 5) seen.add('2배');
    else if (s.tray.every((k) => k === 'dot0')) seen.add('황금');
    else if (/[0-7]/.test(s.board.join(''))) seen.add('자석화');
    else if (blocks < 4) seen.add('폭발');
  }
  assert.strictEqual(seen.size, 4, `조커 버프 ${[...seen]}`);
  console.log(`  ✓ 조커 카드 4종 버프 (${[...seen].join(', ')})`);

  // 8-1) 신규 카드 7종
  const useCard = async (type) => { await hook(page, 'giveCard', type); await page.click(`.card.${type}`); };
  // 십자 폭탄: 고른 칸의 가로·세로줄
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['...#....', '...#....', '...#....', '########', '...#....', '...#....', '...#..#.', '...#....']);
  await useCard('cross');
  await waitState(page, 's => s.select');
  await tapCell(page, 3, 3);
  await idle(page);
  s = await state(page);
  assert.ok(s.board[3] === EMPTY && s.board.every((r) => r[3] === '.') && s.board[6][6] === '#', '십자 폭탄');
  // 망치: 블록 1개 / 빈칸은 거부
  await hook(page, 'setBoard', ['#.......', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '.......#']);
  await useCard('hammer');
  await tapCell(page, 4, 4);
  assert.ok((await state(page)).select, '빈칸은 망치 대상이 아님');
  await tapCell(page, 0, 0);
  await idle(page);
  s = await state(page);
  assert.ok(s.board[0] === EMPTY && s.board[7] === '.......#', '망치');
  // 컬러 폭탄: 같은 색만
  await hook(page, 'setBoard', ['#B......', '.B......', '..#.....', EMPTY, '....B...', EMPTY, EMPTY, '.......#']);
  await useCard('color');
  await tapCell(page, 1, 0);
  await idle(page);
  s = await state(page);
  assert.ok(!s.board.join('').includes('B') && s.board.join('').split('#').length - 1 === 3, '컬러 폭탄');
  // 중력: 모든 블록이 아래로
  await hook(page, 'setBoard', ['#.......', EMPTY, '..#.....', EMPTY, '#.......', EMPTY, EMPTY, '.......#']);
  await useCard('gravity');
  await idle(page);
  s = await state(page);
  assert.deepStrictEqual([s.board[6], s.board[7]], ['#.......', '#.#....#'], '중력');
  // 블록 교체 / 블록 회전
  await hook(page, 'setTray', ['i30', null, 'dot0']);
  await useCard('rotate');
  await idle(page);
  s = await state(page);
  assert.deepStrictEqual([s.tray[0], s.traySize[0], s.tray[1]], ['i31', [1, 3], null], '블록 회전');
  await useCard('reroll');
  await idle(page);
  assert.ok((await state(page)).tray.every(Boolean), '블록 교체');
  // 자력 해제: 회전 자석·고정 극 → 일반 블록
  await hook(page, 'setBoard', ['3.......', EMPTY, '..n.....', EMPTY, EMPTY, '.....s..', EMPTY, '.......5']);
  await useCard('demag');
  await idle(page);
  s = await state(page);
  assert.ok(!/[0-7ns]/.test(s.board.join('')) && s.board.join('').replace(/\./g, '').length === 4, '자력 해제');
  assert.strictEqual(s.hand.length, 0);
  console.log('  ✓ 신규 카드 7종 (십자 폭탄·망치·컬러 폭탄·중력·블록 회전·블록 교체·자력 해제)');

  // 8-2) 파트너 변경: 하루는 카드 1장 들고 시작, 선택은 저장됨
  await page.click('#charBtn');
  await page.click('.char[data-k="haru"]');
  await waitState(page, 's => s.char === "haru" && s.hand.length === 1');
  await page.click('#charBtn');
  await page.click('.char[data-k="yuna"]');
  await waitState(page, 's => s.char === "yuna" && s.hand.length === 0');
  console.log('  ✓ 파트너 변경 (하루: 카드 1장 들고 시작)');

  // 9) 게임 오버: 체커보드라 2x2가 들어갈 곳이 없고 카드도 없음
  await hook(page, 'restart');
  const checker = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ((x + y) % 2 ? '.' : '#')).join(''));
  await hook(page, 'setBoard', checker);
  await hook(page, 'setScore', 777);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  assert.ok(await page.isVisible('#modal.on'));
  const finalScore = (await state(page)).score;
  await page.reload();
  await waitState(page, 's => s.tray.length === 3');
  assert.strictEqual((await state(page)).best, finalScore, '최고 점수 localStorage 저장');
  assert.ok((await state(page)).char === 'yuna' && !(await page.isVisible('#charModal.on')), '파트너 선택 저장');
  console.log(`  ✓ 게임 오버 모달, 최고 점수·파트너 저장·복원 (${finalScore})`);

  // 10) 게임 오버 → 다시 시작
  await hook(page, 'setBoard', checker);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  await page.click('#restart');
  s = await state(page);
  assert.ok(!s.over && s.score === 0 && s.board.every((r) => r === EMPTY));
  console.log('  ✓ 다시 시작');

  await ctx.close();
  return errors;
}

async function mobile(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(URL);
  await waitState(page, 's => s.tray.length === 3');
  await page.tap('.char[data-k="leo"]');
  await waitState(page, 's => s.char === "leo"');
  await hook(page, 'setTray', ['o20', 'dot0', 'dot0']);

  // 터치 드래그(손가락보다 위로 들어 올려 보여주는 오프셋 포함)로 배치
  const cdp = await ctx.newCDPSession(page);
  const a = await hook(page, 'slot', 0), b = await hook(page, 'dropPoint', 0, 3, 3, true);
  const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(a) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await idle(page);
  const s = await state(page);
  assert.strictEqual(plain(s.board[3]), '...##...');
  const m = await page.evaluate(() => ({ sy: window.scrollY, sw: document.documentElement.scrollWidth, vw: innerWidth, bw: document.getElementById('board').width, cw: document.getElementById('board').getBoundingClientRect().width }));
  assert.strictEqual(m.sy, 0, 'window.scrollY === 0');
  assert.ok(m.sw <= m.vw, '가로 스크롤 없음');
  assert.strictEqual(m.bw, Math.round(m.cw * 3), 'DPR 버퍼');
  console.log(`  ✓ 모바일 터치 드래그 배치·스크롤 잠금 (보드 ${Math.round(m.cw)}px @3x)`);
  await ctx.close();
  return errors;
}

(async () => {
  const browser = await chromium.launch();
  let failed = false;
  try {
    console.log('데스크톱');
    const e1 = await desktop(browser);
    console.log('모바일 세로');
    const e2 = await mobile(browser);
    assert.deepStrictEqual([...e1, ...e2], [], '런타임 예외·콘솔 에러 0건');
    console.log('  ✓ 런타임 예외·콘솔 에러 0건\n\nE2E 통과');
  } catch (err) {
    failed = true;
    console.error('\nE2E 실패:', err.message);
  } finally {
    await browser.close();
    process.exit(failed ? 1 : 0);
  }
})();

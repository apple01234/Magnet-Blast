// 마그넷 블라스트 E2E 검증 (Playwright 라이브러리 직접 사용, dist/ 를 작은 정적 서버로 띄워 실행)
// 실행: npm run build && npm run test:e2e
const assert = require('assert');
const path = require('path');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');
const { createFake, HOST } = require('./fake-ranking.cjs');
const fake = createFake();

let URL = '';
function watchErrors(page, errors) {
  // 웹 빌드에 들어 있는 애드센스 스크립트는 빈 파일로 바꾼다 (테스트가 Google 광고 서버에 접속하지 않게)
  page.route((u) => u.hostname.endsWith('googlesyndication.com'), (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  // 가짜 순위표 서버가 일부러 끊거나 거절한 요청의 '불러오기 실패' 로그는 빼고 센다
  page.on('console', (m) => { if (m.type() === 'error' && !(m.location().url || '').startsWith(HOST)) errors.push('console: ' + m.text()); });
}

const state = (page) => page.evaluate(() => window.__mb.state());
const waitFn = (page, src, timeout = 10000) => page.waitForFunction(`(() => { try { return !!(${src})(window.__mb); } catch { return false; } })()`, null, { timeout, polling: 30 });
const waitState = async (page, fnSrc, timeout = 10000) => {
  try { return await waitFn(page, `mb => mb.ready() && (${fnSrc})(mb.state())`, timeout); } catch (e) {
    // 실패하면 그때 상태를 같이 남긴다
    const s = await page.evaluate(() => { try { const s = window.__mb.state(); return { ready: window.__mb.ready(), scenes: window.__mb.scenes(), mode: s.mode, score: s.score, shownScore: s.shownScore, busy: s.busy, anims: s.anims, over: s.over, board: s.board, tray: s.tray, hand: s.hand, log: s.log.slice(-8) }; } catch (err) { return String(err); } });
    throw new Error(`${e.message.split('\n')[0]} | 기다린 조건 ${fnSrc} | 상태 ${JSON.stringify(s)}`);
  }
};
const idle = (page) => waitState(page, 's => !s.busy && s.anims === 0');
const hook = (page, fn, ...args) => page.evaluate(([f, a]) => window.__mb[f](...a), [fn, args]);

async function mouseDrag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}
const tapCell = async (page, x, y) => { const c = await hook(page, 'cell', x, y); await page.mouse.click(c.x, c.y); };
const clickButton = async (page, name) => {
  await waitFn(page, `mb => mb.button('${name}')`);
  await page.waitForTimeout(450); // 모달이 튀어나오는 애니메이션이 끝나기를 기다린다
  const p = await hook(page, 'button', name);
  await page.mouse.click(p.x, p.y);
};
const clickCard = async (page, i) => { const p = await hook(page, 'card', i); await page.mouse.click(p.x, p.y); };

const EMPTY = '........';
const plain = (row) => row.replace(/B/g, '#'); // 색과 무관한 비교용

async function openGame(page, { tutorialDone = true } = {}) {
  await page.goto(URL);
  await waitFn(page, "mb => mb.scenes().includes('Title')", 20000);
  // 처음 켜면 언어 선택창이 뜬다. 테스트는 기본(영어) 그대로 닫고 시작
  // 출석 창도 오늘 이미 받은 것으로 해 둔다 (출석은 따로 검사)
  const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
  const today = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  // 버벅임 안내는 따로 검사한다 (헤드리스 렌더링은 느려서 다른 검사 중에 안내가 뜨지 않게)
  await hook(page, 'setProfile', { langChosen: true, accountChosen: true, perfTipShown: true, login: { last: today, day: 1, total: 1 }, ...(tutorialDone ? { tutorialDone: true } : {}) });
  await hook(page, 'go', 'Title');
  await page.waitForTimeout(300);
}

async function desktop(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  const { bgm, sfx } = (await hook(page, 'profile')).settings;
  assert.deepStrictEqual([bgm, sfx], [0.85, 0.74], '새 프로필의 기본 음악·효과음 볼륨');
  await clickButton(page, 'play');
  await waitState(page, 's => s.mode === "normal" && s.tray.length === 3');

  // 0) 시작 상태 + 자석 확률 스케일링 (25% → 최대 45%)
  let s = await state(page);
  assert.deepStrictEqual(s.board, Array(8).fill(EMPTY));
  assert.strictEqual(s.tray.filter(Boolean).length, 3);
  // 첫 블록 3개는 판마다 달라야 한다 (예전에는 늘 i30·l30·o20 으로 같았음)
  const openings = new Set();
  for (let k = 0; k < 6; k++) {
    await hook(page, 'restart');
    await page.waitForTimeout(5);
    openings.add((await state(page)).tray.join(','));
    assert.ok(await page.evaluate(() => window.__mbScene.g.tray.every((p) => p.cells.every((c) => !c.fixed && c.d == null))), '첫 손은 자석 없음');
  }
  assert.ok(openings.size >= 3, `시작 블록이 판마다 달라짐 ${[...openings].join(' / ')}`);
  await hook(page, 'restart');
  s = await state(page);
  assert.ok(await page.evaluate(() => window.__mbScene.g.tray.every((p) => p.cells.every((c) => !c.fixed && c.d == null))));
  assert.ok(s.hand.length === 0 && s.score === 0);
  assert.ok(Math.abs(s.magnetChance - 0.25) < 1e-9);
  await hook(page, 'setScore', 3000);
  assert.ok(Math.abs((await state(page)).magnetChance - 0.25 * Math.SQRT2) < 1e-9);
  await hook(page, 'setScore', 99999);
  assert.strictEqual((await state(page)).magnetChance, 0.45);
  console.log('  ✓ 타이틀 → 플레이, 시작 상태, 자석 확률 25% → 45%');

  // 0-1) 특수 칸은 고정 극이 회전 자석보다 많고, 한 블록 안의 고정 극은 같은 극이며 서로 붙지 않는다
  const mix = await page.evaluate(() => {
    const g = window.__mbScene.g;
    let fixed = 0, rot = 0, bad = 0;
    for (const score of [0, 4000]) {
      g.score = score;
      for (let i = 0; i < 3000; i++) {
        const cells = g.makePiece().cells, f = cells.filter((c) => c.fixed);
        fixed += f.length; rot += cells.filter((c) => c.d != null).length;
        if (new Set(f.map((c) => c.fixed)).size > 1) bad++;
        for (const a of f) for (const b of f) if (a !== b && Math.abs(a.x - b.x) <= 1 && Math.abs(a.y - b.y) <= 1) bad++;
      }
    }
    g.score = 0;
    return { fixed, rot, bad };
  });
  // 1.8.1: 일반 모드는 바늘 자석이 더 자주 나온다 (특수 칸의 30% → 50%, 고정 극 옆에는 바늘을 두지 않아 실제로는 비슷하거나 조금 많음)
  assert.ok(mix.rot > mix.fixed * 0.9 && mix.rot < mix.fixed * 1.8, `고정 극 ${mix.fixed} vs 바늘 자석 ${mix.rot}`);
  assert.strictEqual(mix.bad, 0, '블록 안 고정 극 규칙');
  console.log(`  ✓ 바늘 자석 비율 상향 (고정 극 ${mix.fixed} : 바늘 ${mix.rot})`);

  const cards = await page.evaluate(() => {
    const scene = window.__mbScene, g = scene.g;
    const sample = (turns) => {
      g.runStats.turns = turns;
      return Array.from({ length: 28 }, () => {
        g.awardRandomCard();
        return g.hand.pop();
      });
    };
    g.seed(17);
    for (let i = 0; i < 6; i++) g.awardRandomCard();
    const full = g.hand.length, remaining = g.cardBag.length;
    scene.startRun('normal');
    g.seed(12);
    return { early: sample(0), middle: sample(8), late: sample(18), full, remaining };
  });
  assert.strictEqual(cards.full, 5);
  assert.strictEqual(cards.remaining, 2, '손패가 차 있으면 보장된 카드 순서를 소비하지 않음');
  assert.ok(cards.early.every((c) => ['hammer', 'cross', 'reroll'].includes(c)));
  assert.ok(cards.middle.some((c) => ['bomb', 'rotate', 'color', 'gravity'].includes(c)));
  assert.ok(cards.late.some((c) => ['joker', 'magnet', 'storm', 'vortex', 'laser'].includes(c)));
  for (const draws of [cards.early, cards.middle, cards.late]) {
    for (let i = 0; i < draws.length; i += 7) {
      const bag = draws.slice(i, i + 7);
      assert.ok(bag.includes('hammer') && bag.includes('cross'), `셔플백 보장: ${bag}`);
    }
  }
  const draws = [...cards.early, ...cards.middle, ...cards.late];
  for (let i = 0; i + 7 <= draws.length; i++) {
    assert.ok(draws.slice(i, i + 7).some((card) => card === 'hammer' || card === 'cross'), '경계를 넘는 보상 7장에도 구조 카드가 나옴');
  }
  console.log('  ✓ 일반 모드 카드 단계 해금, 손패 5장, 셔플백과 연속 7장 구간 검증');

  const diagonal = await page.evaluate(() => {
    const g = window.__mbScene.g, mode = g.mode;
    const cells = ['diag30', 'diag31'].map((key) => g.makePiece(key, { magnets: false }).cells.map(({ x, y }) => [x, y]));
    const modes = ['normal', 'zen', 'daily', 'weekly', 'stage', 'time'].filter((m) => {
      g.mode = m;
      return g.shapePool().some((shape) => shape.key === 'diag30');
    });
    g.mode = mode;
    return { cells, modes };
  });
  assert.deepStrictEqual(diagonal.cells, [[[0, 0], [1, 1], [2, 2]], [[2, 0], [1, 1], [0, 2]]]);
  assert.deepStrictEqual(diagonal.modes, ['normal', 'zen']);
  console.log('  ✓ 대각선 3칸 두 방향, 순위 도전과 스테이지 모양 순서 유지');

  // 1) 드래그 앤 드롭 배치 + 겹침 거부
  await hook(page, 'restart');
  await hook(page, 'setTray', ['o20', 'i30', 'dot0']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 2, 3));
  await idle(page);
  s = await state(page);
  assert.strictEqual(plain(s.board[3]), '..##....');
  assert.strictEqual(plain(s.board[4]), '..##....');
  assert.strictEqual(s.tray[0], null);
  assert.strictEqual(s.score, 4);
  await mouseDrag(page, await hook(page, 'slot', 1), await hook(page, 'dropPoint', 1, 1, 3));
  await idle(page);
  assert.strictEqual((await state(page)).tray[1], 'i30', '겹치는 자리에는 놓이지 않음');
  console.log('  ✓ 드래그 앤 드롭 배치·겹침 거부');

  // 2) 라인 클리어 + 첫 카드 + 업적
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '#######.']);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await page.evaluate(() => { window.__mbScene.g.rewardRoll = () => 0; });
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 7, 7));
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[7], EMPTY);
  assert.ok(s.score >= 101, `라인 점수 ${s.score}`);
  assert.strictEqual(s.combo, 1);
  assert.strictEqual(s.runStats.lines, 1);
  assert.deepStrictEqual(s.hand, ['hammer'], '확률에 당첨되면 한 장만 지급');
  await page.evaluate(() => { delete window.__mbScene.g.rewardRoll; });
  await waitState(page, 's => s.shownScore === s.score');
  assert.ok((await hook(page, 'profile')).achievements.first_line, '업적: 첫 줄');
  console.log(`  ✓ 라인 클리어 + 첫 카드·점수 카운터 + 업적 (score ${s.score})`);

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

  // 2-2) 자석이 도는 동안에도 다음 블록을 놓을 수 있다 (들고 기다리다 회전 중에 놓기)
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '.......s']); // 놓은 바늘은 무작위로 돈다
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ d: 0 }]]);
  // 다음 블록을 먼저 들고 목표 칸 위에서 기다리다가, 앞 블록이 놓이면 조건이 맞는 순간 손을 뗀다
  const holdAndDrop = async (slot, gx, gy, cond, placeFirst) => {
    const from = await hook(page, 'slot', slot), to = await hook(page, 'dropPoint', slot, gx, gy);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 3 });
    await page.evaluate(placeFirst);
    await waitState(page, cond);
    await page.mouse.up();
  };
  await holdAndDrop(1, 5, 5, 's => s.busy && s.canPlace', () => { window.__mbScene.g.placePiece(0, 0, 0); });
  await idle(page);
  s = await state(page);
  assert.ok(/[0-7]/.test(s.board[0][0]), '첫 블록(자석)');
  assert.strictEqual(plain(s.board[5])[5], '#', '회전 중에 놓은 블록');
  assert.strictEqual(s.tray[1], null);
  assert.strictEqual(s.runStats.turns, 2);
  // 블록이 실제로 움직이는 중(줄 지우기)에는 놓이지 않는다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '#######.']);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await holdAndDrop(1, 0, 0, 's => s.busy && !s.canPlace && s.log.includes("clear")', () => { window.__mbScene.g.placePiece(0, 7, 7); });
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.tray[1], 'dot0', '줄 지우는 중에는 놓이지 않음');
  assert.strictEqual(s.board[0], EMPTY);
  console.log('  ✓ 자석 회전 중 블록 배치 (줄 지우기·폭발 중에는 거부)');

  // 3) 인력 → 3x3 슈퍼 폭탄
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '...22...', '.....#..', EMPTY, EMPTY, '.......#']);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[3], EMPTY);
  assert.strictEqual(s.board[4], EMPTY, '3x3 범위 블록 파괴');
  assert.strictEqual(s.board[7], '.......#', '범위 밖 블록은 남음');
  assert.ok(s.score >= 300 + 3 * 20, `폭탄 점수 ${s.score}`);
  assert.strictEqual(s.runStats.bombs, 1);
  console.log(`  ✓ 인력 → 3x3 슈퍼 폭탄 (score ${s.score})`);

  // 4) 척력 + 도미노 + 판 밖 파괴
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '....26##', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[3], '...2..6#');
  assert.ok(s.score >= 150);
  assert.ok(s.runStats.shatter >= 1);
  console.log('  ✓ 척력 → 도미노 밀어내기 → 판 밖 파괴');

  // 4-1) 자석 연쇄: 한 턴에 자력 득점이 이어지면 두 번째부터 ×1.5, ×2 …
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.22.....', EMPTY, EMPTY, EMPTY, EMPTY, '....22..', EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.runStats.maxChain, 2, `연쇄 ${s.runStats.maxChain}`);
  assert.strictEqual(s.score, 340 + 340 * 1.5, `연쇄 점수 ${s.score}`);
  console.log(`  ✓ 자석 연쇄 배율 (score ${s.score})`);

  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '....s.n.', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ fixed: 'N' }]]);
  await page.evaluate(() => { const g = window.__mbScene.g; g.rewardRoll = () => 0.40; });
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 7, 3));
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.runStats.maxChain, 2);
  assert.strictEqual(s.runStats.lines, 0);
  assert.strictEqual(s.hand.length, 1, '두 번 연쇄하면 줄 없이도 보상 % 적용');
  await page.evaluate(() => { delete window.__mbScene.g.rewardRoll; });
  console.log('  ✓ 2연쇄 보상은 줄 클리어 없이도 판정');

  // 5) 대각선 척력
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, '..3.....', '...7....', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[1][1], '3');
  assert.strictEqual(s.board[4][4], '7');
  console.log('  ✓ 대각선(8방향) 척력');

  // 5-1) N/S 고정 극 블록
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.ns.....', EMPTY, EMPTY, '..nn....', EMPTY, '...n2...', EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[1], EMPTY, '고정 N-S 이웃은 폭발');
  assert.strictEqual(s.board[4], '.n..n...', '고정 N-N 이웃은 서로 밀림');
  assert.strictEqual(s.board[6], EMPTY, '고정 N ↔ 자석 S끝 마주봄 → 폭발');
  console.log('  ✓ N/S 고정 극 블록');

  // 6) 보드 정리 폭탄: 가로 1줄 + 세로 1줄
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['......#.', '......#.', '####..#.', EMPTY, EMPTY, EMPTY, '......#.', '#.....#.']);
  await hook(page, 'giveCard', 'bomb');
  await page.waitForTimeout(550);
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  await tapCell(page, 0, 2);
  await clickButton(page, 'axisCol');
  await tapCell(page, 6, 5);
  await idle(page);
  s = await state(page);
  assert.ok(!s.select && s.hand.length === 0);
  assert.strictEqual(s.board[2], EMPTY);
  assert.ok(s.board.every((r) => r[6] === '.'));
  assert.strictEqual(s.board[7], '#.......');
  console.log('  ✓ 보드 정리 폭탄 (줄 2개 직접 선택)');

  // 7) 자력 전환 카드
  await hook(page, 'restart');
  // 1.8.5: 바늘은 2칸 안의 고정 극을 나침반처럼 따른다
  await hook(page, 'setBoard', [EMPTY, '.0......', EMPTY, '...n....', EMPTY, '.....4..', EMPTY, EMPTY]);
  await hook(page, 'giveCard', 'magnet');
  await page.waitForTimeout(550);
  await clickCard(page, 0);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.hand.length, 0);
  assert.strictEqual(s.board[3][3], 's');
  // 나침반: 뒤집혀 S 가 된 극을 두 바늘이 모두 바라본다
  assert.strictEqual(s.board[1][1], '3');
  assert.strictEqual(s.board[5][5], '7');
  assert.ok(s.log.includes('align'));
  console.log('  ✓ 자력 전환 카드');

  // 8) 조커 카드 4종 버프
  const seen = new Set();
  for (let seed = 1; seed <= 40 && seen.size < 4; seed++) {
    await hook(page, 'setProfile', { cardXp: {} }); // 여러 번 써서 레벨이 오르면 2배 턴 수가 바뀌므로 Lv1 로
    await hook(page, 'restart');
    await hook(page, 'setBoard', [EMPTY, '.#......', EMPTY, '...#....', '....#...', EMPTY, '......#.', EMPTY]);
    await hook(page, 'giveCard', 'joker');
    await hook(page, 'seed', seed);
    await page.waitForTimeout(520);
    await clickCard(page, 0);
    await idle(page);
    s = await state(page);
    const blocks = s.board.join('').replace(/\./g, '').length;
    if (s.mult === 2 && s.multTurns === 5) seen.add('2배');
    else if (s.tray.every((k) => k === 'dot0')) seen.add('황금');
    else if (/[0-7]/.test(s.board.join(''))) seen.add('자석화');
    else if (blocks < 4) seen.add('폭발');
  }
  assert.strictEqual(seen.size, 4, `조커 버프 ${[...seen]}`);
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.#......', EMPTY, '...#....', '....#...', EMPTY, '......#.', EMPTY]);
  await page.evaluate(() => {
    const g = window.__mbScene.g;
    g.board[1][1].ice = 1;
    g.board[3][3].stone = true;
    g.board[4][4].chain = true;
    g.board[6][6].fuse = 2;
    g.rewardRoll = () => 0;
  });
  await hook(page, 'giveCard', 'joker');
  await page.waitForTimeout(520);
  await clickCard(page, 0);
  await idle(page);
  s = await state(page);
  assert.ok(s.board.every((row) => row === EMPTY));
  assert.strictEqual(s.runStats.allClears, 1);
  assert.strictEqual(s.runStats.ice, 1);
  assert.strictEqual(s.runStats.stones, 1);
  assert.strictEqual(s.runStats.defused, 1);
  await page.evaluate(() => { delete window.__mbScene.g.rewardRoll; });
  console.log(`  ✓ 조커 카드 5종 효과 (${[...seen].join(', ')}, 장애물 포함 올클리어)`);

  // 8-1) 나머지 카드 7종
  const useCard = async (type) => { await hook(page, 'giveCard', type); await page.waitForTimeout(520); await clickCard(page, 0); };
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['...#....', '...#....', '...#....', '########', '...#....', '...#....', '...#..#.', '...#....']);
  await useCard('cross');
  await waitState(page, 's => s.select');
  await tapCell(page, 3, 3);
  await idle(page);
  s = await state(page);
  assert.ok(s.board[3] === EMPTY && s.board.every((r) => r[3] === '.') && s.board[6][6] === '#', '십자 폭탄');
  await hook(page, 'setBoard', ['#.......', '.#......', '..#.....', EMPTY, EMPTY, EMPTY, EMPTY, '......##']);
  await useCard('hammer');
  await waitState(page, 's => s.select');
  await tapCell(page, 4, 4);
  assert.ok((await state(page)).select, '빈칸은 망치 대상이 아님');
  await tapCell(page, 0, 0);
  await idle(page);
  s = await state(page);
  assert.ok(s.board[0] === EMPTY && s.board[1] === EMPTY && s.board[2] === '..#.....', '망치 Lv1: 고른 칸부터 2x2');
  await useCard('hammer');
  await waitState(page, 's => s.select');
  await tapCell(page, 7, 7);
  await idle(page);
  assert.strictEqual((await state(page)).board[7], EMPTY, '판 끝에서는 안쪽으로 2x2');
  await hook(page, 'setBoard', ['#B......', '.B......', '..#.....', EMPTY, '....B...', EMPTY, EMPTY, '.......#']);
  await useCard('color');
  await waitState(page, 's => s.select');
  await tapCell(page, 1, 0);
  await idle(page);
  s = await state(page);
  assert.ok(!s.board.join('').includes('B') && s.board.join('').split('#').length - 1 === 3, '컬러 폭탄');
  await hook(page, 'setBoard', ['#.......', EMPTY, '..#.....', EMPTY, '#.......', EMPTY, EMPTY, '.......#']);
  await useCard('gravity');
  await idle(page);
  s = await state(page);
  assert.deepStrictEqual([s.board[6], s.board[7]], ['#.......', '#.#....#'], '중력');
  // 회전 카드: 고른 블록 하나만 돌고, 놓기 전까지 탭할 때마다 다시 돈다
  await hook(page, 'setBoard', Array(8).fill(EMPTY));
  await hook(page, 'setTray', ['i30', 'l30', 'dot0']);
  await useCard('rotate');
  await waitState(page, 's => s.select');
  const slot0 = await hook(page, 'slot', 0);
  await page.mouse.click(slot0.x, slot0.y);
  await idle(page);
  s = await state(page);
  assert.deepStrictEqual([s.tray[0], s.traySize[0], s.tray[1], s.hand.length], ['i31', [1, 3], 'l30', 0], '고른 블록만 회전, 카드는 씀');
  await page.mouse.click(slot0.x, slot0.y);
  await waitState(page, 's => s.tray[0] === "i30"');
  await page.mouse.click(slot0.x, slot0.y);
  await waitState(page, 's => s.tray[0] === "i31"');
  const slot1 = await hook(page, 'slot', 1);
  await page.mouse.click(slot1.x, slot1.y);
  await page.waitForTimeout(150);
  assert.strictEqual((await state(page)).tray[1], 'l30', '다른 블록은 안 돎');
  await mouseDrag(page, slot0, await hook(page, 'dropPoint', 0, 0, 0));
  await idle(page);
  s = await state(page);
  assert.ok(s.tray[0] === null && s.board.slice(0, 3).every((r) => r[0] !== '.') && s.board[3][0] === '.', '돌린 블록 그대로 놓기');
  await useCard('reroll');
  await idle(page);
  assert.ok((await state(page)).tray.every(Boolean), '블록 교체');
  console.log('  ✓ 카드 6종 (십자 폭탄·망치 2x2·컬러 폭탄·중력·블록 회전·블록 교체)');

  // 9) 일시정지 → 계속하기
  await clickButton(page, 'pause');
  await waitState(page, 's => s.paused');
  await clickButton(page, 'resume');
  await waitState(page, 's => !s.paused');
  console.log('  ✓ 일시정지·계속하기');

  // 10) 게임 오버 → 코인 지급 → 최고 점수 저장 → 광고가 없으면 이어하기 버튼도 없음
  const checker = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ((x + y) % 2 ? '.' : '#')).join(''));
  await hook(page, 'restart');
  const achBefore = (await hook(page, 'profile')).achievements;
  // 오늘의 미션은 날짜마다 달라서, 이 판으로 미션 보상이 붙지 않게 이미 받은 것으로 둔다
  const today = await page.evaluate(() => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
  await hook(page, 'setProfile', { coins: 0, missions: { date: today, progress: [0, 0, 0], claimed: [true, true, true], bonus: true } });
  await hook(page, 'setBoard', checker);
  await hook(page, 'setScore', 5000);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  const finalScore = (await state(page)).score;
  let prof = await hook(page, 'profile');
  assert.strictEqual(prof.best, finalScore, '최고 점수 저장');
  assert.ok(prof.achievements.score1k && prof.achievements.score5k, '점수 업적');
  // 점수의 4% + 이번에 새로 달성한 점수 업적 보상(1000점 30, 5000점 100. 앞에서 이미 받았으면 빼고)
  const achCoins = (achBefore.score1k ? 0 : 30) + (achBefore.score5k ? 0 : 100);
  assert.strictEqual(prof.coins, Math.floor(finalScore / 25) + achCoins, `코인 지급 ${prof.coins}`);
  const coinsBefore = prof.coins;
  await page.waitForTimeout(400);
  assert.strictEqual(await hook(page, 'button', 'revive'), null, '광고 없는 웹에서는 이어하기 없음 (코인으로 이어하기 없음)');
  console.log(`  ✓ 게임 오버 → 코인 ${coinsBefore} 지급·최고 점수 저장, 코인 이어하기 없음`);

  // 11) 새로고침 후에도 기록 유지 → 다시 게임 오버 → 다시 시작
  await page.reload();
  await waitFn(page, "mb => mb.scenes().includes('Title')", 20000);
  prof = await hook(page, 'profile');
  assert.strictEqual(prof.best, finalScore, 'localStorage 복원');
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.length === 3');
  await hook(page, 'setBoard', checker);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  await clickButton(page, 'restart');
  await waitState(page, 's => !s.over && s.score === 0');
  assert.ok((await state(page)).board.every((r) => r === EMPTY));
  console.log('  ✓ 새로고침 후 기록 복원, 다시 시작');

  // 12) 데일리 챌린지: 날짜 시드라 같은 판, 블록 40개 제한, 첫 완료 보상
  await hook(page, 'start', 'daily');
  await waitState(page, 's => s.mode === "daily"');
  const t1 = (await state(page)).tray;
  await hook(page, 'restart');
  const t2 = (await state(page)).tray;
  assert.deepStrictEqual(t1, t2, '같은 날 같은 시작 블록');
  assert.strictEqual((await state(page)).piecesLeft, 40);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 0, 0));
  await idle(page);
  assert.strictEqual((await state(page)).piecesLeft, 39);
  await hook(page, 'setProfile', { coins: 0 });
  await page.evaluate(() => { const g = window.__mbScene.g; g.piecesLeft = 1; });
  await mouseDrag(page, await hook(page, 'slot', 1), await hook(page, 'dropPoint', 1, 2, 0));
  await waitState(page, 's => s.over');
  prof = await hook(page, 'profile');
  assert.ok(prof.daily.rewarded && prof.coins >= 60, `데일리 보상 ${prof.coins}`);
  assert.ok(prof.achievements.daily1, '업적: 데일리');
  console.log('  ✓ 데일리 챌린지 (같은 시드, 40블록 제한, 완료 보상)');

  // 13) 상점: 코인 부족 → 실패, 충분 → 구매·장착
  await hook(page, 'go', 'Shop');
  await waitFn(page, "mb => mb.scenes().includes('Shop')");
  await hook(page, 'setProfile', { coins: 100 });
  await clickButton(page, 'skin-pastel');
  prof = await hook(page, 'profile');
  assert.ok(!prof.skins.includes('pastel') && prof.coins === 100, '코인 부족 시 구매 안 됨');
  await hook(page, 'setProfile', { coins: 500 });
  await clickButton(page, 'skin-pastel');
  prof = await hook(page, 'profile');
  assert.ok(prof.skins.includes('pastel') && prof.skin === 'pastel' && prof.coins === 300 + 50, '스킨 구매 (200코인 차감 + 업적 50)');
  let th = await hook(page, 'theme');
  assert.strictEqual(th.id, 'pastel', '스킨을 사면 화면 테마도 바뀜');
  const pastelPaper = th.paper;
  await clickButton(page, 'skin-classic');
  assert.strictEqual((await hook(page, 'profile')).skin, 'classic', '스킨 교체');
  th = await hook(page, 'theme');
  assert.ok(th.id === 'classic' && th.paper !== pastelPaper, '테마 되돌리기');
  // 새로고침해도 고른 스킨의 테마로 시작
  await clickButton(page, 'skin-pastel');
  await page.reload();
  await waitFn(page, "mb => mb.scenes().includes('Title')", 20000);
  assert.strictEqual((await hook(page, 'theme')).id, 'pastel', '테마 저장');
  await hook(page, 'setSkin', 'classic');
  console.log('  ✓ 상점 스킨 구매·장착, 스킨에 따라 화면 테마 변경·저장');

  const beforeTidal = await hook(page, 'profile');
  await hook(page, 'setProfile', { coins: 1000 });
  await hook(page, 'go', 'Shop');
  await waitFn(page, "mb => mb.button('skin-tidal')");
  assert.equal(await hook(page, 'button', 'skin-pixel'), null);
  await clickButton(page, 'skin-tidal');
  const tidalBuyer = await hook(page, 'profile');
  assert.ok(tidalBuyer.skin === 'tidal' && tidalBuyer.skins.includes('tidal') && tidalBuyer.coins === 0);
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_tidal_title'", 15000);
  await hook(page, 'go', 'Game', { mode: 'normal' });
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_tidal_game'", 15000);
  await hook(page, 'setSkin', 'gem');
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_gem_title'", 15000);
  await hook(page, 'go', 'Game', { mode: 'normal' });
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_gem_game'", 15000);
  await hook(page, 'setProfile', { skin: 'pixel', skins: ['classic', 'pixel'], coins: 17 });
  await page.reload();
  await waitFn(page, "mb => mb.scenes().includes('Title') && mb.theme().id === 'tidal'");
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_tidal_title'", 15000);
  await hook(page, 'go', 'Shop');
  await clickButton(page, 'skin-classic');
  await clickButton(page, 'skin-tidal');
  const pixelOwner = await hook(page, 'profile');
  assert.equal(pixelOwner.skin, 'tidal');
  assert.equal(pixelOwner.coins, 17);
  assert.deepEqual(pixelOwner.skins, ['classic', 'pixel']);
  await hook(page, 'setProfile', beforeTidal);
  await hook(page, 'setSkin', 'classic');
  console.log('  ✓ 8비트 임시 숨김, 심해 유리 구매·기존 소유권, 심해 유리와 보석 전용곡 재생');

  // 14) 화면을 오가도 배경음악은 한 곡만
  for (const [k, d] of [['Title'], ['Game', { mode: 'normal' }], ['Title'], ['Shop'], ['Game', { mode: 'daily' }], ['Title']]) {
    await hook(page, 'go', k, d);
    await page.waitForTimeout(700);
  }
  const playing = await hook(page, 'bgm');
  assert.deepStrictEqual(playing, ['bgm_classic_title'], `재생 중인 배경음악 ${playing}`);
  console.log('  ✓ 화면 전환 후 배경음악 1곡만 재생');
  // 스킨을 바꾸면 그 스킨 곡으로 바뀐다 (처음 듣는 곡은 그때 내려받음)
  await hook(page, 'setSkin', 'neon');
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_neon_title'", 15000);
  await hook(page, 'go', 'Game', { mode: 'normal' });
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_neon_game'", 15000);
  await hook(page, 'setSkin', 'classic');
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_classic_title'", 15000);
  console.log('  ✓ 스킨마다 배경음악이 바뀜');
  // 퐁크 스킨(2,500코인): 타이틀·게임 모두 지금 언어의 노래, 언어를 바꾸면 노래도 바뀐다
  await hook(page, 'go', 'Shop');
  await waitFn(page, "mb => mb.scenes().includes('Shop')");
  await hook(page, 'setProfile', { coins: 2500 });
  await clickButton(page, 'skin-phonk');
  prof = await hook(page, 'profile');
  assert.ok(prof.skin === 'phonk' && prof.coins === 0, `퐁크 스킨 구매 ${prof.skin} ${prof.coins}`);
  const lang0 = await hook(page, 'lang');
  await waitFn(page, `mb => mb.bgm().join() === 'bgm_phonk_${lang0}'`, 15000);
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.scenes().includes('Title')");
  await clickButton(page, 'langOpen');
  await clickButton(page, 'lang-ja');
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_phonk_ja'", 15000);
  await hook(page, 'go', 'Game', { mode: 'normal' });
  await page.waitForTimeout(700);
  assert.deepStrictEqual(await hook(page, 'bgm'), ['bgm_phonk_ja'], '퐁크: 게임 중에도 언어 노래');
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.scenes().includes('Title')");
  await clickButton(page, 'langOpen');
  await clickButton(page, `lang-${lang0}`);
  // 언어 창: 창 안의 빈 곳을 누르면 그대로, 바깥 여백을 누르면 언어를 바꾸지 않고 닫힌다
  await clickButton(page, 'langOpen');
  await waitFn(page, "mb => mb.button('lang-ko')");
  await page.waitForTimeout(450);
  const [l0, l1] = await page.evaluate(() => [window.__mb.button('lang-en'), window.__mb.button('lang-zh')]);
  const unit = Math.abs(l1.x - l0.x) / 300, left = Math.min(l0.x, l1.x);
  await page.mouse.click(left - 155 * unit, l0.y);
  await page.waitForTimeout(200);
  assert.ok(await hook(page, 'button', 'lang-ko'), '창 안의 빈 곳을 눌러도 언어 창은 그대로');
  await page.mouse.click(left - 190 * unit, l0.y); // 창 왼쪽 테두리 바로 바깥 (게임 화면 안)
  await waitFn(page, "mb => !mb.button('lang-ko')");
  assert.strictEqual(await hook(page, 'lang'), lang0, '바깥을 눌러 닫으면 언어는 그대로');
  await hook(page, 'setSkin', 'classic');
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.bgm().join() === 'bgm_classic_title'", 15000);
  console.log('  ✓ 퐁크 스킨: 언어별 노래, 언어를 바꾸면 노래도 바뀜');
  // 탭을 가리면(앱 백그라운드) 소리가 멈추고, 돌아오면 다시 난다
  await page.mouse.click(5, 5); // 합성음 컨텍스트 만들기
  const setHidden = (h) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
    Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, h);
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'running')");
  await setHidden(true);
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'suspended')");
  await setHidden(false);
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'running')");
  console.log('  ✓ 백그라운드에서는 소리 멈춤, 돌아오면 다시 재생');
  // Alt+Tab (창 포커스만 잃음): 합성음까지 같이 멈추고, 돌아오면 같이 켜진다
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(300); // 화면이 다시 보인 직후 Phaser 가 0.1초 뒤 다시 켜는 것도 막혀야 한다
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'suspended')");
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'running')");
  console.log('  ✓ 창 포커스를 잃으면 소리 전부 멈춤, 돌아오면 다시 재생');

  // 15) 언어: 기본은 영어, 처음 켜면 선택창, 고른 언어로 바뀌고 새로고침해도 유지
  assert.strictEqual(await hook(page, 'lang'), 'en', '기본 영어');
  await hook(page, 'setProfile', { langChosen: false });
  await hook(page, 'go', 'Title');
  await clickButton(page, 'lang-ja');
  await waitFn(page, "mb => mb.lang() === 'ja' && mb.scenes().includes('Title')");
  assert.strictEqual((await hook(page, 'profile')).settings.lang, 'ja');
  await page.reload();
  await waitFn(page, "mb => mb.scenes().includes('Title')", 20000);
  assert.strictEqual(await hook(page, 'lang'), 'ja', '언어 저장');
  // 14개 언어를 차례로 고르며 게임 화면을 띄워 런타임 오류가 없는지
  const codes = ['en', 'zh', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'id', 'ur', 'ja', 'ru', 'it', 'ko'];
  for (const code of codes) {
    await hook(page, 'go', 'Title');
    await clickButton(page, 'langOpen');
    await clickButton(page, `lang-${code}`);
    await waitFn(page, `mb => mb.lang() === '${code}'`);
    await hook(page, 'start', 'normal');
    await waitState(page, 's => s.tray.length === 3');
    await hook(page, 'giveCard', 'joker');
    await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '...22...', EMPTY, EMPTY, EMPTY, '#######.']);
    await hook(page, 'resolve');
    await idle(page);
  }
  assert.strictEqual(await hook(page, 'lang'), 'ko');
  await hook(page, 'go', 'Title');
  await clickButton(page, 'langOpen');
  await clickButton(page, 'lang-en');
  await waitFn(page, "mb => mb.lang() === 'en'");
  console.log(`  ✓ 기본 영어, 언어 선택·저장, ${codes.length}개 언어 화면 오류 없음`);

  await ctx.close();
  return errors;
}

async function skinAudio(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(), errors = [];
  watchErrors(page, errors);
  await openGame(page);
  await clickButton(page, 'shop');
  await hook(page, 'setProfile', { coins: 4000 });
  // 재생 키뿐 아니라 실제 Web Audio 가 효과음 파일의 해당 구간을 시작했는지 확인한다.
  await page.evaluate(() => {
    window.skinSamples = [];
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const [, offset, duration] = args;
      if (this.buffer && offset > 0 && duration > 0) {
        const start = Math.round((offset + 0.012) * this.buffer.sampleRate);
        const signature = Array.from(this.buffer.getChannelData(0).subarray(start, start + 12));
        window.skinSamples.push({ offset, duration, signature });
      }
      return original.apply(this, args);
    };
  });
  const sample = (marker) => page.evaluate(({ start, end }) => window.skinSamples.findLast((s) =>
    Math.abs(s.offset - start) < 0.00001 && Math.abs(s.duration - (end - start)) < 0.00001), marker);
  const drag = async (slot, x) => {
    await mouseDrag(page, await hook(page, 'slot', slot), await hook(page, 'dropPoint', slot, x, 0));
    await idle(page);
  };
  const drops = [];
  for (const skin of ['sakura', 'holo']) {
    const markers = require(`../public/assets/audio/sfx_${skin}.json`).spritemap;
    await page.evaluate(() => { window.skinSamples.length = 0; });
    await clickButton(page, `skin-${skin}`);
    assert.strictEqual((await hook(page, 'profile')).skin, skin);
    await waitFn(page, `mb => mb.bgm().join() === 'bgm_${skin}_title'`, 15000);
    assert.ok(await sample(markers.ui_buy), `${skin} 구매 효과음`);
    await hook(page, 'go', 'Game', { mode: 'normal' });
    await waitFn(page, `mb => mb.ready() && mb.bgm().join() === 'bgm_${skin}_game'`, 15000);
    await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
    await drag(0, 0);
    const drop = await sample(markers.drop);
    assert.ok(drop?.signature.some((n) => n !== 0), `${skin} 블록 배치 효과음`);
    drops.push(drop.signature);
    const { settings } = await hook(page, 'profile');
    await hook(page, 'setProfile', { settings: { ...settings, sfx: 0 } });
    await page.evaluate(() => { window.skinSamples.length = 0; });
    await drag(1, 1);
    assert.strictEqual((await state(page)).runStats.turns, 2, `${skin} 음소거 상태에서 블록 배치`);
    assert.strictEqual(await sample(markers.drop), undefined, `${skin} 효과음 음소거`);
    await hook(page, 'setProfile', { settings });
    await hook(page, 'go', 'Title');
    await waitFn(page, `mb => mb.bgm().join() === 'bgm_${skin}_title'`, 15000);
    await clickButton(page, 'shop');
  }
  assert.notDeepStrictEqual(drops[0], drops[1], '두 스킨의 배치 효과음은 서로 다른 파형');
  console.log('  ✓ 벚꽃 학원·홀로그램 아이돌 전용곡, 구매·블록 배치 효과음, 효과음 음소거');
  await ctx.close();
  return errors;
}

// 튜토리얼: 언어 선택 후 글 없이 배치하고, 망치를 실제 효과 범위에 끌어 놓는다.
async function tutorial(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  // 애드센스 태그는 head 에 늘 있고, 튜토리얼을 마치기 전에는 광고 요청을 멈춰 둔다 (pauseAdRequests 1 → 0)
  const adPaused = () => page.evaluate(() => window.adsbygoogle && window.adsbygoogle.pauseAdRequests);
  await page.goto(URL);
  await clickButton(page, 'lang-en');
  await waitFn(page, "mb => mb.button('authGuest') && mb.button('authGoogle')");
  await clickButton(page, 'authGuest');
  await clickButton(page, 'play');
  await waitState(page, 's => s.tutorial && s.tray[0] === "dot0"');
  const lessonFrames = () => page.evaluate(() => window.__mbScene.tutorial.diagram.list
    .filter((item) => item.name.startsWith('lessonFrame')).map((item) => item.name));
  assert.deepStrictEqual(await lessonFrames(), ['lessonFrame0', 'lessonFrame1'], '줄 지우기 전후 그림');
  const profileBefore = await hook(page, 'profile');
  const place = async (gx, gy) => {
    await idle(page);
    await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, gx, gy));
  };
  assert.deepStrictEqual((await state(page)).tray, ['dot0', null, null]);
  assert.deepStrictEqual((await state(page)).hand, []);
  await place(0, 0);
  assert.strictEqual((await state(page)).runStats.turns, 0, '목표가 아닌 곳에 놓을 수 없음');
  const goal = await hook(page, 'dropPoint', 0, 7, 7);
  const neighbor = await hook(page, 'dropPoint', 0, 6, 7);
  await mouseDrag(page, await hook(page, 'slot', 0), { x: goal.x + (neighbor.x - goal.x) * 0.62, y: goal.y });
  await waitState(page, 's => s.tray[0] === "i21" && s.runStats.lines === 1');
  await tapCell(page, 2, 7);
  await waitState(page, 's => s.board[4][3] === "n" && s.runStats.lines === 3');
  await tapCell(page, 4, 4);
  await waitState(page, 's => s.board[3][3] === "n" && s.runStats.bombs === 1');
  await place(2, 3);
  await waitState(page, 's => s.board[3] === "....s.n." && s.runStats.shatter === 0');
  assert.deepStrictEqual(await lessonFrames(), ['lessonFrame0', 'lessonFrame1', 'lessonFrame2'], '밀기 전, 움직인 직후, 연쇄로 폭발한 뒤');
  await tapCell(page, 7, 3);
  await waitState(page, 's => s.tray[0] === "dot0" && s.board[4] === "....s..." && s.runStats.shatter === 1 && s.runStats.bombs === 2 && s.runStats.maxChain === 2');
  assert.deepStrictEqual(await lessonFrames(), ['lessonFrame0', 'lessonFrame1', 'lessonFrame2'], '바늘 자석: 놓기, 돌아서 S를 가리킴, 폭발');
  await tapCell(page, 3, 4); // 바늘 자석이 돌다가 빨간 끝(N)으로 S를 가리키고 터진다
  await waitState(page, 's => s.hand[0] === "hammer" && s.runStats.bombs === 3');
  assert.deepStrictEqual((await state(page)).tray, [null, null, null]);
  assert.deepStrictEqual((await state(page)).hand, ['hammer']);
  assert.strictEqual(await adPaused(), 1, '첫 튜토리얼에서 AdSense 광고 요청 멈춤');

  const dragHammer = async (x, y) => mouseDrag(page, await hook(page, 'card', 0), await hook(page, 'cell', x, y));
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  await dragHammer(0, 0);
  assert.ok(!(await state(page)).select, '탭한 다음이라도 카드를 다시 잡아 끌 수 있음');
  assert.deepStrictEqual((await state(page)).hand, ['hammer'], '목표 밖에서 놓은 망치는 손으로 돌아옴');
  await tapCell(page, 4, 4); // 표시된 2x2 안을 누르면 망치를 바로 쓸 수 있다
  await waitState(page, 's => s.tutorial && s.runStats.cards === 1 && s.runStats.turns === 6 && s.board.every((r) => r === "........")');
  await waitFn(page, 'mb => mb.scenes().includes("Title") && mb.button("menuGuideSkip")');
  const after = await hook(page, 'profile');
  assert.ok(after.tutorialDone);
  for (const k of ['gamesSinceAd', 'stageGamesSinceAd', 'cardXp', 'totals']) assert.deepStrictEqual(after[k], profileBefore[k]);

  // 안내가 실제 메뉴를 여는지, 강화 실습이 별도 기록에서 동작하는지 확인한다.
  await clickButton(page, 'cards');
  await waitFn(page, 'mb => mb.scenes().includes("Cards") && mb.button("cardsPractice")');
  await clickButton(page, 'cardsPractice');
  await clickButton(page, 'practiceLevel-10');
  const demoCast = await hook(page, 'button', 'practiceCast');
  const demoPrev = await hook(page, 'button', 'practicePrev');
  const demoNext = await hook(page, 'button', 'practiceNext');
  const demoScale = (demoNext.x - demoPrev.x) / 492;
  const demoCell = (x, y) => ({ x: demoCast.x + (-216 + (x + 0.5) * 54) * demoScale, y: demoCast.y + (-313 + (y + 0.5) * 54 - 359) * demoScale });
  await mouseDrag(page, demoCast, demoCell(3, 3));
  await waitFn(page, "mb => mb.texts().includes('Try again')");
  await clickButton(page, 'practiceNext'); // Paint
  const colorTarget = demoCell(3, 3);
  await page.mouse.click(colorTarget.x, colorTarget.y);
  await waitFn(page, "mb => mb.texts().includes('Try again')");
  await clickButton(page, 'practiceNext'); // Joker
  await clickButton(page, 'practiceJoker-4');
  await clickButton(page, 'practiceCast');
  await waitFn(page, "mb => mb.texts().includes('Try again')");
  await clickButton(page, 'practiceDone');
  const afterPractice = await hook(page, 'profile');
  for (const k of ['coins', 'cardXp', 'cardLv']) assert.deepStrictEqual(afterPractice[k], after[k], '실습은 실제 자산의 변경 없음');
  await clickButton(page, 'back');
  await waitFn(page, 'mb => mb.scenes().includes("Title") && mb.button("menuGuideSkip")');
  await clickButton(page, 'stage');
  await waitFn(page, 'mb => mb.scenes().includes("Stage")');
  await clickButton(page, 'back');
  await waitFn(page, 'mb => mb.scenes().includes("Title")');
  await clickButton(page, 'modes');
  await waitFn(page, 'mb => mb.button("zen")');
  await clickButton(page, 'modesClose');
  assert.strictEqual((await hook(page, 'profile')).menuTourStep, 3);
  assert.strictEqual(await adPaused(), 1, '메뉴 안내 중에도 AdSense 광고 요청 멈춤');
  await clickButton(page, 'menuGuideSkip');
  await waitFn(page, '() => window.adsbygoogle.pauseAdRequests === 0');
  assert.strictEqual((await hook(page, 'profile')).menuTourStep, -1);

  await hook(page, 'setProfile', { login: { last: new Date().toLocaleDateString('en-CA'), day: 1, total: 1 } });
  await hook(page, 'go', 'Title');
  await clickButton(page, 'settings');
  await clickButton(page, 'tutorialReplay');
  await page.waitForURL((url) => url.searchParams.get('tutorial') === '1');
  await waitState(page, 's => s.tutorial && s.runStats.turns === 0');
  assert.strictEqual(await adPaused(), 1, '설정에서 다시 연 튜토리얼도 광고 요청 멈춤');
  await tapCell(page, 7, 7);
  await waitState(page, 's => s.tutorial && s.tray[0] === "i21"');
  await tapCell(page, 2, 7);
  await waitState(page, 's => s.tutorial && s.tray[0] === "diag30" && s.runStats.lines === 3');
  await clickButton(page, 'tutSkip');
  await waitFn(page, 'mb => mb.scenes().includes("Title")');
  await waitFn(page, '() => window.adsbygoogle.pauseAdRequests === 0');
  assert.ok(!new globalThis.URL(page.url()).searchParams.has('tutorial'));
  console.log('  ✓ 첫 연습 7판(바늘 자석 포함), 목표 근처 보정과 망치 탭, 전체 연습 다시 보기, 메인 메뉴와 광고 흐름');
  await ctx.close();
  return errors;
}

// 보상형 광고 흐름: ?fakeads=1 이면 웹에서도 가짜 광고(2초)로 이어하기·코인 2배를 시험할 수 있다
async function fakeAds(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  URL += '?fakeads=1';
  try { await openGame(page); } finally { URL = URL.replace('?fakeads=1', ''); }
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.length === 3');
  const coinsBeforeHint = (await hook(page, 'profile')).coins;
  const hasHint = () => page.evaluate(() => !!window.__mbScene.hint);
  await clickButton(page, 'hint');
  assert.ok(await hasHint(), '첫 힌트 무료');
  const { slot, gx, gy } = await hook(page, 'hint');
  const [cx, cy] = await page.evaluate((i) => {
    const { x, y } = window.__mbScene.g.tray[i].cells[0];
    return [x, y];
  }, slot);
  await tapCell(page, gx + cx, gy + cy);
  await waitState(page, 's => !s.busy && s.runStats.turns === 1');
  assert.ok(!(await hasHint()));
  await clickButton(page, 'hint');
  await clickButton(page, 'hintClose');
  assert.ok(!(await hasHint()), '광고를 건너뛰면 힌트를 주지 않음');
  await clickButton(page, 'hint');
  await clickButton(page, 'hintReward');
  await page.waitForSelector('#fake-ad');
  assert.ok(!(await hasHint()), '광고 시청 전에 공개하지 않음');
  await page.waitForFunction(() => !!window.__mbScene.hint);
  assert.strictEqual((await hook(page, 'profile')).coins, coinsBeforeHint, '광고 보상은 코인을 쓰지 않음');
  console.log('  ✓ 첫 힌트 무료, 이후 보상형 광고를 완료한 뒤 배치 칸 표시');
  await hook(page, 'restart');
  const checker = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ((x + y) % 2 ? '.' : '#')).join(''));
  await hook(page, 'setBoard', checker);
  await hook(page, 'setScore', 1000);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  fake.calls.length = 0;
  await page.evaluate(() => {
    const s = window.__mbScene;
    s.g.runStats.turns = 11;
    s.runStart = performance.now() - 42000;
  });
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  const coins = (await hook(page, 'profile')).coins;
  await clickButton(page, 'revive');
  await page.waitForSelector('#fake-ad');
  await page.evaluate(() => { window.__mbScene.runStart = performance.now() - 60000; });
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'suspended')");
  console.log('  ✓ 광고가 떠 있는 동안 게임 소리 멈춤');
  await waitState(page, 's => !s.over && s.revived && !s.busy', 15000);
  await waitFn(page, "mb => mb.audioStates().every((s) => s === 'running')");
  assert.strictEqual((await hook(page, 'profile')).coins, coins, '광고 이어하기는 코인을 쓰지 않음');
  await page.evaluate(() => {
    const s = window.__mbScene;
    if (performance.now() - s.runStart >= 60000) throw new Error('이어하기 시 플레이 시계가 다시 시작돼야 함');
    s.runStart = performance.now() - 19000;
    s.g.endGame();
  });
  await waitFn(page, "mb => mb.texts().includes('Continued run · not submitted to rankings')");
  const submits = fake.calls.filter(({ fn }) => fn === 'submit_score');
  assert.strictEqual(submits.length, 1, '이어하기한 판은 순위표에 제출하지 않음');
  assert.ok(submits[0].body.p_seconds >= 42);
  console.log('  ✓ 이어하기한 판은 순위표 미제출(안내 문구 표시)');

  // 일일 도전은 광고 모드에서도 이어하기 버튼 없음
  await hook(page, 'start', 'daily');
  await waitState(page, 's => s.mode === "daily" && s.tray.length === 3');
  await hook(page, 'setBoard', checker);
  await hook(page, 'setScore', 500);
  await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
  await waitState(page, 's => s.over');
  assert.strictEqual(await hook(page, 'button', 'revive'), null, '일일 도전은 이어하기 없음');
  console.log('  ✓ 일일 도전: 광고 이어하기 비활성');

  // 출석 보상 뒤 보상형 전면 광고 안내: 자동 시작 없음(선택형), 건너뛰면 그대로, 보면 코인 한 번 더, 광고 제거 구매 시 미표시
  const checkIn = async () => {
    await hook(page, 'setProfile', { removeAds: false, login: { last: '', day: 0, total: 0 } });
    await hook(page, 'go', 'Title');
    await waitFn(page, 'mb => mb.button("loginClaim")');
    const before = (await hook(page, 'profile')).coins;
    await clickButton(page, 'loginClaim');
    await waitFn(page, 'mb => mb.button("loginAd") && mb.button("loginSkip")');
    assert.ok((await hook(page, 'texts')).includes('Watch ad: +30'), '카운트다운 없이 보상 금액만 표시');
    return before;
  };
  let before = await checkIn();
  await page.waitForTimeout(1500);
  assert.strictEqual(await page.$('#fake-ad'), null, '자동으로 광고가 시작되지 않음');
  await clickButton(page, 'loginSkip');
  await waitFn(page, 'mb => !mb.button("loginSkip")');
  assert.strictEqual(await page.$('#fake-ad'), null, '건너뛰면 광고 없음');
  assert.strictEqual((await hook(page, 'profile')).coins, before + 30);
  before = await checkIn();
  await clickButton(page, 'loginAd');
  await page.waitForSelector('#fake-ad');
  await waitFn(page, 'mb => !mb.button("loginAd")');
  assert.strictEqual((await hook(page, 'profile')).coins, before + 60, '광고를 보면 출석 코인 한 번 더');
  await hook(page, 'setProfile', { removeAds: true, login: { last: '', day: 0, total: 0 } });
  await hook(page, 'go', 'Title');
  await waitFn(page, 'mb => mb.button("loginClaim")');
  await clickButton(page, 'loginClaim');
  await waitFn(page, 'mb => !mb.button("loginClaim")', 10000);
  await page.waitForTimeout(400);
  assert.strictEqual(await hook(page, 'button', 'loginAd'), null, '광고 제거 구매자에게는 출석 광고 안내 없음');
  console.log('  ✓ 출석 보상 뒤 선택형 광고 안내(자동 시작 없음 / 건너뛰기 / 시청 / 광고 제거 시 미표시)');
  await ctx.close();
  return errors;
}

async function mobile(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  const cdp = await ctx.newCDPSession(page);
  const touchDrag = async (from, to, during) => {
    const pt = (p) => [{ x: p.x, y: p.y, id: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from) });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt({ x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10 }) });
    }
    await during?.();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await openGame(page, { tutorialDone: false });
  const titleHeader = () => page.evaluate(() => {
    const { top, left, width } = document.querySelector('canvas').getBoundingClientRect();
    const [coins, language, settings] = ['titleCoins', 'langOpen', 'settings'].map((name) => window.__mb.button(name));
    return { top, inset: settings.y - top, aligned: coins.y === language.y && language.y === settings.y,
      positions: [coins, language, settings].map(({ x }) => (x - left) / width) };
  });
  const beforeResize = await titleHeader();
  assert.ok(beforeResize.aligned && beforeResize.inset > 20 && beforeResize.inset < 40);
  const [coinX, langX, settingsX] = beforeResize.positions;
  assert.ok(coinX < 0.25 && langX > 0.7 && settingsX > langX);

  await page.setViewportSize({ width: 390, height: 950 });
  await page.evaluate(() => {
    const host = document.querySelector('#game');
    host.style.setProperty('--safe-top', '40px');
    host.style.setProperty('--safe-bottom', '22px');
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => {
    const { top, bottom } = document.querySelector('canvas').getBoundingClientRect();
    return top >= 40 && Math.abs(bottom - 928) < 1;
  });
  const afterResize = await titleHeader();
  assert.ok(afterResize.aligned && Math.abs(afterResize.inset - beforeResize.inset) < 1, '타이틀 헤더는 안전 영역 상단에 고정');
  await clickButton(page, 'settings');
  await clickButton(page, 'settingsClose');
  await clickButton(page, 'langOpen');
  await clickButton(page, 'lang-en');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const host = document.querySelector('#game');
    host.style.removeProperty('--safe-top');
    host.style.removeProperty('--safe-bottom');
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => document.querySelector('canvas').getBoundingClientRect().top === 0);
  console.log('  ✓ 타이틀 코인·언어·설정 상단 배치, 화면 크기 및 안전 영역 변경과 버튼 동작');
  await clickButton(page, 'play');
  await waitState(page, 's => s.tutorial && s.tray[0] === "dot0"');
  // Phaser 시계가 느려도 줄을 지운 뒤 다음 연습판이 열려야 한다.
  await page.evaluate(() => { window.__mbScene.time.timeScale = 0; });
  await touchDrag(await hook(page, 'slot', 0), await hook(page, 'cell', 7, 7));
  await waitState(page, 's => s.tutorial && s.tray[0] === "i21" && s.runStats.lines === 1');
  await page.evaluate(() => { window.__mbScene.time.timeScale = 1; });
  const skip = await hook(page, 'button', 'tutSkip');
  assert.ok((await hook(page, 'texts')).includes('Skip'), '첫 연습을 건너뛰고 바로 플레이할 수 있음');
  await page.touchscreen.tap(skip.x, skip.y);
  await waitState(page, 's => s.mode === "normal" && s.runStats.turns === 0');
  await hook(page, 'setTray', ['i50', 'i51', 'o20']);
  await page.waitForFunction(() => {
    const s = window.__mbScene;
    return s.g.tray.every((p, i) => p && s.trayRefs[i] === p);
  });
  const tray = await page.evaluate(() => {
    const s = window.__mbScene;
    return s.trayViews.map((view, i) => {
      const bounds = view.getBounds();
      const { x, y } = s.slotPosition(i);
      return { width: bounds.width, height: bounds.height,
        inside: Math.abs(bounds.centerX - (s.root.x + x)) + bounds.width / 2 < s.slotW / 2
          && Math.abs(bounds.centerY - (s.root.y + y)) + bounds.height / 2 < y - s.trayC.y };
    });
  });
  assert.ok(tray.every((shape) => shape.inside), '긴 조각도 개별 슬롯 안에 들어감');
  assert.ok(tray[2].width > 90, '큰 장대 때문에 작은 정사각형까지 줄어들지 않음');
  await hook(page, 'setTray', ['o20', 'dot0', 'dot0']);
  const tapAt = async (key, ...args) => {
    const pos = await hook(page, key, ...args);
    await page.touchscreen.tap(pos.x, pos.y);
  };
  await tapAt('slot', 0);
  await tapAt('cell', 7, 7); // 2x2 블록이 판을 넘어가는 경우 그대로 손패에 남는다.
  assert.strictEqual((await state(page)).tray[0], 'o20');
  await tapAt('cell', 3, 3);
  await waitState(page, 's => !s.busy && s.runStats.turns === 1');
  const s = await state(page);
  assert.strictEqual(plain(s.board[3]), '...##...');
  const m = await page.evaluate(() => ({ sy: window.scrollY, sw: document.documentElement.scrollWidth, vw: innerWidth, cw: document.querySelector('canvas').getBoundingClientRect().width }));
  assert.strictEqual(m.sy, 0);
  assert.ok(m.sw <= m.vw, '가로 스크롤 없음');
  assert.ok(Math.abs(m.cw - 390) < 1, `캔버스가 화면 폭을 채움 (${m.cw})`);
  await page.evaluate(() => {
    const host = document.querySelector('#game');
    host.style.setProperty('--safe-top', '54px');
    host.style.setProperty('--safe-bottom', '34px');
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas').getBoundingClientRect();
    return canvas.top >= 54 && Math.ceil(canvas.bottom) <= innerHeight - 34;
  });
  const pausePos = await hook(page, 'button', 'pause');
  const hintPos = await hook(page, 'button', 'hint');
  assert.ok(pausePos.x > 390 * 0.8 && pausePos.y > 75 && pausePos.y < 95, '정지는 안전 영역의 오른쪽 위');
  assert.ok(Math.abs(hintPos.y - pausePos.y) < 2 && hintPos.x < pausePos.x && pausePos.x - hintPos.x > 44, '힌트와 정지는 우상단에 나란히');
  await page.touchscreen.tap(pausePos.x, pausePos.y);
  await waitState(page, 's => s.paused');
  await clickButton(page, 'resume');
  await waitState(page, 's => !s.paused');
  await hook(page, 'giveCard', 'hammer');
  await page.waitForTimeout(550);
  const hammerTarget = await hook(page, 'cell', 3, 3);
  const nextRow = await hook(page, 'cell', 3, 4);
  await touchDrag(await hook(page, 'card', 0), { x: hammerTarget.x, y: hammerTarget.y + (nextRow.y - hammerTarget.y) * 0.65 }, () =>
    page.waitForFunction(() => {
      const s = window.__mbScene;
      const anchor = s.aimedCard()?.preview.anchor;
      return s.cardDrag?.ghost && anchor?.[0] === 3 && anchor[1] === 3;
    }));
  await waitState(page, 's => !s.busy && s.runStats.cards === 1');
  assert.deepStrictEqual((await state(page)).board, Array(8).fill(EMPTY));
  // 드래그 배치와 터치 오프셋도 일반 판에서 동작한다.
  const placement = await hook(page, 'cell', 4, 2);
  const finger = await hook(page, 'dropPoint', 1, 4, 2, true);
  assert.ok(finger.y - placement.y > 20 && finger.y - placement.y < 31, '손가락 위로 약 25px만 들어 올림');
  await touchDrag(await hook(page, 'slot', 1), finger, () =>
    page.waitForFunction((expected) => {
      const s = window.__mbScene;
      if (!s.drag) return false;
      const ghost = s.toPage(s.drag.view.x, s.drag.view.y);
      const aim = s.dropCell(s.drag);
      return Math.abs(ghost.x - expected.x) < 2 && Math.abs(ghost.y - expected.y) < 2 && aim.gx === 4 && aim.gy === 2;
    }, placement));
  await waitState(page, 's => !s.busy && s.runStats.turns === 2');
  assert.strictEqual(plain((await state(page)).board[2]), '....#...');
  // 대각선 블록은 빈 좌상단 대신 실제로 닿을 첫 칸에 배치 표시를 준다.
  await hook(page, 'setTray', ['diag31', 'dot0', 'dot0']);
  await tapAt('slot', 0);
  await tapAt('cell', 5, 5);
  await waitState(page, 's => !s.busy && s.runStats.turns === 3');
  const diagonalBoard = (await state(page)).board;
  for (const [x, y] of [[5, 5], [4, 6], [3, 7]]) assert.strictEqual(plain(diagonalBoard[y])[x], '#');
  console.log('  ✓ 모바일 탭으로 고른 뒤 배치하기, 손가락 위 드래그와 배치·망치 위치 일치, 가로 스크롤 없음');
  await ctx.close();
  return errors;
}

async function ranking(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  fake.players.clear(); fake.boards.clear(); // 앞 테스트에서 낸 점수는 지우고 시작
  const texts = () => hook(page, 'texts');
  // 1) 판이 끝나면 점수를 보내고, 게임 오버 창에 순위가 뜬다. 이름은 처음에 무작위로 정해진다
  const checker = Array.from({ length: 8 }, (_, y) => Array.from({ length: 8 }, (_, x) => ((x + y) % 2 ? '.' : '#')).join(''));
  const over = async (mode, score, { turns = 0, durationMs = 0 } = {}) => {
    await hook(page, 'start', mode);
    await waitState(page, `s => s.mode === ${JSON.stringify(mode)} && !s.over && s.tray.length === 3`);
    await hook(page, 'setBoard', checker);
    await hook(page, 'setScore', score);
    await hook(page, 'setTray', ['dot0', 'o20', 'o20']);
    await page.evaluate(({ turns, durationMs }) => {
      const s = window.__mbScene;
      s.g.runStats.turns = turns;
      s.runStart = performance.now() - durationMs;
    }, { turns, durationMs });
    await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 1, 0));
    await waitState(page, 's => s.over');
  };
  await hook(page, 'setProfile', { nick: 'bob' }); // 이미 있는 이름(봇 Bob)으로 처음 내면 서버가 번호를 붙인다
  fake.calls.length = 0;
  await over('normal', 4000, { turns: 12, durationMs: 65000 });
  await waitFn(page, "mb => mb.texts().some((t) => /This week #\\d+ +All-time #\\d+/.test(t))");
  let call = fake.calls.find((c) => c.fn === 'submit_score');
  let prof = await hook(page, 'profile');
  assert.ok(/^[0-9a-f]{32}$/.test(prof.rankId) && prof.nick.length >= 2, `플레이어 ID·이름 생성 (${prof.nick})`);
  assert.strictEqual(prof.nick, 'bob2', '겹치는 이름은 번호가 붙고 기기에도 반영');
  assert.strictEqual(call.body.p_mode, 'normal');
  assert.strictEqual(call.body.p_score, (await state(page)).score);
  assert.strictEqual(call.body.p_turns, 13);
  assert.ok(call.body.p_seconds >= 65 && call.body.p_secret === prof.rankId);
  assert.ok((await texts()).includes('This week #2   All-time #2'), '봇 9000점 아래 2위');
  console.log('  ✓ 게임 오버 → 점수 제출 → 이번 주·역대 순위 표시');

  // 2) 일일 도전은 그 날짜 순위표로
  fake.calls.length = 0;
  await over('daily', 12000);
  await waitFn(page, "mb => mb.texts().includes('Daily rank #1 of 3')");
  call = fake.calls.find((c) => c.fn === 'submit_score');
  assert.strictEqual(call.body.p_mode, 'daily');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(call.body.p_day), '일일 도전 날짜');
  const dailyScore = call.body.p_score.toLocaleString('en-US');
  console.log('  ✓ 일일 도전 점수는 날짜별 순위로');

  // 3) 게임 오버 창의 순위 버튼 → 순위표 (일일 탭), 내 줄 강조, 탭 바꾸기
  await clickButton(page, 'overRank');
  await waitFn(page, "mb => mb.scenes().includes('Rank') && mb.texts().includes('MagnetQueen')");
  let tx = await texts();
  assert.ok(tx.includes(prof.nick) && tx.includes('You: #1 of 3') && tx.includes(dailyScore), `일일 순위표에 내 기록 ${tx.join('|')}`);
  await clickButton(page, 'tab-all');
  await waitFn(page, "mb => mb.texts().includes('You: #2 of 3')");
  assert.ok((await texts()).includes('9,000'));
  console.log('  ✓ 순위표 화면: 일일·역대 탭, 내 순위');

  // 4) 이름 바꾸기: 안 되는 이름은 거절, 되는 이름은 저장되고 순위표에 반영
  await clickButton(page, 'nickChange');
  await page.waitForSelector('#nick-input');
  const nickErr = (msg) => page.waitForFunction((m) => document.getElementById('nick-error')?.textContent === m, msg);
  await page.fill('#nick-input', 'fuck you');
  await page.click('#nick-save');
  await nickErr("That name can't be used. Try another one.");
  await page.fill('#nick-input', 'magnetqueen'); // 다른 사람(봇)이 쓰는 이름: 대소문자만 달라도 거절
  await page.click('#nick-save');
  await nickErr('Someone already has that name. Try another one.');
  await page.fill('#nick-input', 'Magnet Kid');
  await page.press('#nick-input', 'Enter');
  await waitFn(page, "mb => mb.texts().includes('Name: Magnet Kid') && mb.texts().includes('Magnet Kid')");
  assert.strictEqual(await page.$('#nick-overlay'), null, '입력 화면 정리');
  assert.strictEqual((await hook(page, 'profile')).nick, 'Magnet Kid');
  console.log('  ✓ 이름 바꾸기 (금지어·중복 이름 거절, 저장)');

  // 4-2) 휴대폰 키보드: 입력은 게임 화면을 가린 별도 화면에서 하고, 창이 낮아져도 게임 화면을 다시 짜지 않으며,
  //      키보드가 내려가기 전에 저장해도 깨지지 않는다
  const vp = page.viewportSize();
  const canvasSize = () => page.evaluate(() => { const c = document.querySelector('canvas').getBoundingClientRect(); return [Math.round(c.width), Math.round(c.height)]; });
  const before = await canvasSize();
  await clickButton(page, 'nickChange');
  await page.waitForSelector('#nick-input');
  await page.setViewportSize({ width: vp.width, height: Math.round(vp.height * 0.55) }); // 키보드가 올라옴
  await page.waitForTimeout(300);
  assert.deepStrictEqual(await canvasSize(), before, '입력 중에는 게임 화면 크기 그대로');
  const box = await page.evaluate(() => { const r = document.getElementById('nick-input').getBoundingClientRect(); return [r.top, r.bottom]; });
  assert.ok(box[0] >= 0 && box[1] <= Math.round(vp.height * 0.55), `입력칸이 키보드 위에 보임 ${box}`);
  // 한글 조합 중 Enter(keyCode 229)는 저장하지 않는다
  await page.dispatchEvent('#nick-input', 'keydown', { key: 'Enter', keyCode: 229 });
  assert.ok(await page.$('#nick-overlay'), '조합 중 Enter 로 닫히지 않음');
  await page.fill('#nick-input', 'Magnet Kid2');
  await page.press('#nick-input', 'Enter'); // 키보드가 아직 올라와 있는 동안 저장
  await waitFn(page, "mb => mb.texts().includes('Name: Magnet Kid2')");
  await page.waitForTimeout(300);
  assert.deepStrictEqual(await canvasSize(), before, '키보드가 내려가기 전에는 고정을 풀지 않음');
  await page.setViewportSize(vp); // 키보드가 내려감
  await waitFn(page, "() => document.getElementById('game').style.cssText === ''");
  assert.deepStrictEqual(await canvasSize(), before);
  console.log('  ✓ 이름 입력 중 휴대폰 키보드: 화면이 깨지지 않음');

  // 5) 연결이 안 되면: 순위표는 다시 시도 버튼, 점수는 저장했다가 다음에 보낸다
  fake.offline = true;
  await clickButton(page, 'tab-weekly');
  await waitFn(page, "mb => mb.texts().includes(\"Couldn't connect. Check your internet.\")");
  await over('normal', 20000);
  await waitFn(page, "mb => mb.texts().includes('Score saved · tap to retry')");
  prof = await hook(page, 'profile');
  assert.strictEqual(prof.rankPending.length, 1, '못 보낸 점수 보관');
  fake.offline = false;
  fake.calls.length = 0;
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.profile().rankPending.length === 0");
  assert.ok(fake.calls.some((c) => c.fn === 'submit_score' && c.body.p_score === prof.rankPending[0].score), '타이틀에서 다시 보냄');
  await clickButton(page, 'rank');
  await waitFn(page, "mb => mb.scenes().includes('Rank') && mb.texts().includes('You: #1 of 3')");
  console.log('  ✓ 연결 끊김: 다시 시도 안내, 못 보낸 점수는 나중에 전송');

  fake.submitUnavailable = true;
  try {
    await over('normal', 22000);
    await waitFn(page, "mb => mb.texts().includes('Score saved · tap to retry')");
  } finally { fake.submitUnavailable = false; }
  fake.calls.length = 0;
  await clickButton(page, 'overRank');
  await waitFn(page, "mb => mb.profile().rankPending.length === 0");
  assert.ok(fake.calls.some(({ fn, body }) => fn === 'submit_score' && body.p_score >= 22000));
  await over('normal', 3600, { turns: 80 });
  await waitFn(page, "mb => mb.texts().includes('Score could not be accepted')");
  assert.deepStrictEqual((await hook(page, 'profile')).rankPending, []);
  console.log('  ✓ 서버 일시 장애는 점수를 재전송하고, 영구 거절은 결과에 따로 표시');
  await ctx.close();
  return errors;
}

async function cardFeedback(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  await hook(page, 'setProfile', { cardLv: { hammer: 10 } });
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.every(Boolean)');
  const fixture = [EMPTY, EMPTY, '..#.....', '...n....', EMPTY, '.....2..', EMPTY, '.......#'];
  await hook(page, 'setBoard', fixture);
  await hook(page, 'giveCard', 'hammer');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const corner = await hook(page, 'cell', 7, 7);
  await page.mouse.move(corner.x, corner.y);
  await waitFn(page, '() => window.__mbScene.cardPreview?.anchor?.join(",") === "7,7"');
  const footprint = await page.evaluate(() => window.__mbScene.cardPreview.cells);
  assert.strictEqual(footprint.length, 16, 'Lv10 망치로 빈칸까지 4x4 표시');
  assert.ok(footprint.every(([x, y]) => x >= 4 && y >= 4), '범위가 가장자리에서 보드 안으로 당겨짐');
  await tapCell(page, 7, 7);
  await waitState(page, 's => s.runStats.cards === 1 && !s.busy');

  await hook(page, 'giveCard', 'cross');
  // 입력은 새 카드가 처음 그려진 뒤 보내되 망치 연출이 끝나기를 기다리지는 않는다.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const next = await hook(page, 'cell', 4, 1);
  await page.mouse.move(next.x, next.y);
  await waitFn(page, '() => window.__mbScene.cardPreview?.anchor?.join(",") === "4,1"');
  const cross = await page.evaluate(() => window.__mbScene.cardPreview.cells);
  assert.strictEqual(new Set(cross.map((p) => p.join(','))).size, 15, '바로 다음 카드로 바꿔도 십자 범위 표시');

  await page.evaluate(() => {
    const scene = window.__mbScene;
    const show = scene.showCard.bind(scene);
    window.cardCues = [];
    scene.showCard = (type, preview, applied) => {
      window.cardCues.push({ type, applied });
      show(type, preview, applied);
    };
  });
  const types = ['bomb', 'cross', 'hammer', 'color', 'joker', 'gravity', 'reroll', 'rotate', 'magnet', 'storm', 'vortex', 'laser', 'thaw', 'copy', 'freeze', 'magnetize', 'electro', 'fission', 'tunnel'];
  for (const type of types) {
    await page.evaluate(([type, rows]) => {
      const scene = window.__mbScene;
      scene.startRun(type === 'freeze' ? 'time' : 'normal');
      scene.setBoardRows(rows);
      const g = scene.g;
      g.board[2][2].ice = 1;
      g.board[7][7].fuse = 4;
      g.keepRoll = () => 1;
      if (type === 'freeze') g.timeLeft = 60;
      g.addCard(type);
      g.useCard(0);
      if (g.selectMode?.kind === 'piece') g.selectPiece(0);
      else if (g.selectMode?.kind === 'lines') {
        g.selectAt(0, 2);
        g.selectAt(0, 7);
      } else if (g.selectMode?.kind === 'cell') g.selectAt(3, 3);
    }, [type, fixture]);
    await waitState(page, 's => s.runStats.cards === 1 && !s.busy');
    if (type === 'freeze') assert.ok(!(await state(page)).timeUp, '시간 정지는 마지막 순간에 사용해도 적용');
  }
  const cues = await page.evaluate(() => window.cardCues);
  assert.deepStrictEqual(cues.filter((cue) => !cue.applied).map((cue) => cue.type), types);
  assert.deepStrictEqual([...new Set(cues.filter((cue) => cue.applied).map((cue) => cue.type))], types);

  await page.evaluate(() => {
    const scene = window.__mbScene;
    scene.startRun('normal');
    scene.setBoardRows(['#.......', '........', '........', '........', '........', '........', '........', '........']);
    const g = scene.g;
    g.board[0][0].ice = 1;
    g.feverMs = 100;
    g.addCard('thaw');
    g.useCard(0);
  });
  await waitState(page, 's => s.runStats.cards === 1 && !s.busy');
  assert.strictEqual((await state(page)).score, 130, '피버 종료 직전에 사용한 카드에도 피버 점수 적용');
  console.log('  ✓ 망치 Lv10 4x4 영역, 카드 19종 전후 효과, 시간·피버 종료 직전 카드 적용');
  await ctx.close();
  return errors;
}

async function cardLevels(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.length === 3');
  const xp = () => hook(page, 'profile').then((p) => p.cardXp);
  const use = async (type) => { await hook(page, 'giveCard', type); await page.waitForTimeout(520); await clickCard(page, 0); };

  // 1) 카드를 쓰면 경험치 +1. 횟수를 채우면 '올릴 수 있음' 알림 (레벨은 코인을 내야 오른다)
  await hook(page, 'setProfile', { cardXp: { reroll: 1 }, cardLv: {} });
  await use('reroll');
  await idle(page);
  assert.strictEqual((await xp()).reroll, 2);
  await waitFn(page, "mb => mb.texts().includes('Reroll can reach Lv 2!')");
  assert.strictEqual((await hook(page, 'profile')).cardLv.reroll, undefined, '쓰기만 해서는 레벨이 오르지 않음');
  console.log('  ✓ 카드를 쓰면 경험치가 쌓이고, 다 채우면 레벨 업 가능 알림');

  // 2) 망치 Lv4: 3x3 을 부수고 점수 +30%
  await hook(page, 'setProfile', { cardXp: { hammer: 9 }, cardLv: { hammer: 4 } });
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.###....', '.###....', '.###....', EMPTY, EMPTY, EMPTY, '......#.']);
  await use('hammer');
  await waitState(page, 's => s.select');
  await tapCell(page, 2, 2);
  await idle(page);
  let s = await state(page);
  assert.deepStrictEqual(s.board.slice(0, 4).map(plain), Array(4).fill(EMPTY), '3x3 이 모두 부서짐');
  assert.strictEqual(s.board[7], '......#.', '범위 밖은 그대로');
  assert.strictEqual(s.score, Math.round(50 * 9 * 1.3), `망치 9칸 × 50 × 1.3 = ${s.score}`);
  console.log('  ✓ 망치 Lv4: 3x3 범위, 카드 점수 +30%');

  // 2-1) 일일 도전·타임어택은 순위 공정성을 위해 카드 레벨이 Lv1 로 고정된다
  await hook(page, 'start', 'daily');
  await waitState(page, 's => s.mode === "daily" && s.tray.length === 3');
  await hook(page, 'setBoard', [EMPTY, '.###....', '.###....', '.###....', EMPTY, EMPTY, EMPTY, EMPTY]);
  await use('hammer');
  await waitState(page, 's => s.select');
  await tapCell(page, 2, 2);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.score, 50 * 4, `일일 도전 망치는 Lv1(2x2, 1.0x) = ${s.score}`);
  assert.strictEqual(s.board[1][1], '#', 'Lv1 2x2 범위 밖 칸은 유지');
  await hook(page, 'start', 'time');
  await waitState(page, 's => s.mode === "time"');
  assert.strictEqual(await page.evaluate(() => window.__mbScene.g.cardLevel('hammer')), 1, '타임어택도 카드 Lv1 고정');
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.mode === "normal" && s.tray.length === 3');
  console.log('  ✓ 일일 도전·타임어택: 카드 Lv1 공정 고정');

  // 3) 줄 폭탄 Lv4: 줄 3개를 고른다
  await hook(page, 'setProfile', { cardXp: { bomb: 9 }, cardLv: { bomb: 4 } });
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['#.......', '#.......', '#.......', '#.......', EMPTY, EMPTY, EMPTY, EMPTY]);
  await use('bomb');
  await waitState(page, 's => s.select');
  await tapCell(page, 0, 0);
  await tapCell(page, 0, 1);
  s = await state(page);
  assert.ok(s.select, '2줄로는 아직');
  await tapCell(page, 0, 2);
  await idle(page);
  s = await state(page);
  assert.ok(!s.select && s.board[3] === '#.......' && s.board.slice(0, 3).every((r) => r === EMPTY), '줄 3개 지움');
  console.log('  ✓ 줄 폭탄 Lv4: 줄 3개');

  // 4) 조커 Lv7: 2배 대신 3배, 8턴
  await hook(page, 'setProfile', { cardXp: { joker: 28 }, cardLv: { joker: 7 } });
  let tripled = false;
  for (let seed = 1; seed <= 40 && !tripled; seed++) {
    await hook(page, 'restart');
    await hook(page, 'setBoard', [EMPTY, '.#......', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
    await hook(page, 'giveCard', 'joker');
    await hook(page, 'seed', seed);
    await page.waitForTimeout(520);
    await clickCard(page, 0);
    await idle(page);
    s = await state(page);
    if (s.mult === 3 && s.multTurns === 8) tripled = true;
    assert.ok(s.mult !== 2, '2배는 나오지 않음');
  }
  assert.ok(tripled, '조커 3배 8턴');
  console.log('  ✓ 조커 Lv7: 3배 8턴');

  // 5) 회전 Lv10: 운이 좋으면(50%) 카드가 다시 손으로
  await hook(page, 'setProfile', { cardXp: { rotate: 65 }, cardLv: { rotate: 10 } });
  await hook(page, 'restart');
  await hook(page, 'giveCard', 'rotate');
  await page.waitForTimeout(520);
  await page.evaluate(() => { window.__mbScene.g.keepRoll = () => 0; }); // 남는 쪽으로
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const sl = await hook(page, 'slot', 0);
  await page.mouse.click(sl.x, sl.y);
  await idle(page);
  await waitState(page, 's => s.hand.length === 1 && s.hand[0] === "rotate"');
  assert.strictEqual((await xp()).rotate, 66, '남아도 경험치는 쌓임');
  console.log('  ✓ 회전 Lv10: 카드가 남음');

  // 6) 카드 레벨 화면
  await hook(page, 'setProfile', { cardXp: { hammer: 28, rotate: 66, reroll: 2 }, cardLv: { hammer: 7, rotate: 10 }, coins: 150 });
  await hook(page, 'go', 'Cards');
  await waitFn(page, "mb => mb.scenes().includes('Cards')");
  const tx = await hook(page, 'texts');
  assert.ok(tx.includes('Lv 7') && tx.includes('MAX') && tx.includes('Card points +60%  ·  Smashes a big diamond'), tx.join('|'));
  assert.ok(tx.includes('Lv 1 → 2') && tx.includes('150'), '레벨 업 가능 표시와 코인 잔액');
  console.log('  ✓ 카드 레벨 화면');

  // 7) 코인을 내고 레벨 업. 레벨이 오를수록 비싸진다 (Lv1→2: 100, Lv2→3: 200)
  const prof = () => hook(page, 'profile');
  // 카드 목록은 한 화면보다 길어서, 블록 교체 카드가 보이게 휠로 내린다
  const toReroll = async () => { await waitFn(page, "mb => mb.scenes().includes('Cards')"); await page.waitForTimeout(400); await page.mouse.move(640, 450); await page.mouse.wheel(0, 600); await page.waitForTimeout(150); };
  await toReroll();
  await clickButton(page, 'levelUp-reroll');
  await waitFn(page, "mb => mb.texts().includes('Reroll Lv 2!')");
  let pr = await prof();
  assert.strictEqual(pr.cardLv.reroll, 2);
  assert.strictEqual(pr.coins, 50, '100 코인');
  assert.ok(!(await hook(page, 'button', 'levelUp-reroll')), '다음 레벨은 횟수를 다시 채워야 함');
  await hook(page, 'setProfile', { cardXp: { ...pr.cardXp, reroll: 5 } });
  await hook(page, 'go', 'Cards');
  await toReroll();
  await clickButton(page, 'levelUp-reroll');
  await waitFn(page, "mb => mb.texts().includes('Not enough coins')");
  pr = await prof();
  assert.ok(pr.cardLv.reroll === 2 && pr.coins === 50, '코인이 모자라면 그대로');
  await hook(page, 'setProfile', { coins: 230 });
  await hook(page, 'go', 'Cards');
  await toReroll();
  await clickButton(page, 'levelUp-reroll');
  await waitFn(page, "mb => mb.texts().includes('Reroll Lv 3!')");
  pr = await prof();
  assert.ok(pr.cardLv.reroll === 3 && pr.coins === 30, `Lv2→3 은 200 코인 (${pr.coins})`);
  console.log('  ✓ 코인으로 레벨 업 (100 → 200, 모자라면 거절)');

  // 8) 이전 버전 저장(쓴 횟수만 있음)은 그때 레벨을 그대로 이어받는다
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('magnetBlast.profile'));
    delete p.cardLv; p.cardXp = { hammer: 28, bomb: 1 };
    localStorage.setItem('magnetBlast.profile', JSON.stringify(p));
  });
  await page.reload();
  await waitFn(page, "mb => mb.scenes().includes('Title')", 20000);
  pr = await prof();
  assert.deepStrictEqual(pr.cardLv, { hammer: 7, bomb: 1 });
  console.log('  ✓ 이전 저장의 카드 레벨 이어받기');

  await hook(page, 'setProfile', { coins: 4000, cardXp: { hammer: 9, bomb: 5 }, cardLv: {} });
  await hook(page, 'go', 'Cards');
  await clickButton(page, 'bulkUpgrade');
  await waitFn(page, "mb => mb.texts().includes('2 cards • 950 coins')");
  await clickButton(page, 'bulkCancel');
  assert.strictEqual((await hook(page, 'profile')).coins, 4000);
  await clickButton(page, 'bulkUpgrade');
  await clickButton(page, 'bulkConfirm');
  await waitFn(page, "mb => mb.profile().cardLv.hammer === 4 && mb.profile().cardLv.bomb === 3");
  assert.strictEqual((await hook(page, 'profile')).coins, 3050, '열린 모든 레벨을 한 번 결제');
  await hook(page, 'setProfile', { coins: 0, cardLv: {}, cardXp: { hammer: 9 } });
  await hook(page, 'go', 'Title');
  await hook(page, 'go', 'Cards');
  await clickButton(page, 'bulkUpgrade');
  await clickButton(page, 'bulkConfirm');
  assert.deepStrictEqual((await hook(page, 'profile')).cardLv, {});
  await clickButton(page, 'bulkCancel');
  console.log('  ✓ 일괄 강화 총비용 표시, 취소, 다중 레벨과 코인 부족');
  await ctx.close();
  return errors;
}

async function funFeatures(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.length === 3');
  const drop = async (slot, x, y) => { await mouseDrag(page, await hook(page, 'slot', slot), await hook(page, 'dropPoint', slot, x, y)); await idle(page); };
  const setCombo = (n) => page.evaluate((c) => { window.__mbScene.g.combo = c; }, n);

  // 1) 피버: 줄을 지우면 게이지가 차고, 가득 차면 10초 동안 점수 2배
  await hook(page, 'setBoard', ['#######.', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await drop(0, 7, 0);
  let s = await state(page);
  assert.strictEqual(s.fever, 12, `줄 하나 = 게이지 12 (${s.fever})`);
  await hook(page, 'setFever', 95);
  await hook(page, 'setBoard', ['#######.', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
  await setCombo(0);
  await drop(1, 7, 0);
  s = await state(page);
  assert.ok(s.feverMs > 9000 && s.fever === 0 && s.runStats.fevers === 1, `피버 시작 ${s.feverMs}`);
  await hook(page, 'setBoard', ['#######.', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '#.......']); // 블록 하나를 남겨 올 클리어는 빼고 잰다
  await setCombo(0);
  const before = s.score;
  await drop(2, 7, 0);
  s = await state(page);
  assert.strictEqual(s.score - before, (1 + 100) * 2, `피버 중 점수 2배 (+${s.score - before})`);
  assert.strictEqual(s.fever, 0, '피버 중에는 게이지가 차지 않음');
  await hook(page, 'advance', 10000);
  s = await state(page);
  assert.strictEqual(s.feverMs, 0, '10초 뒤 피버 끝');
  console.log('  ✓ 피버: 게이지 충전 → 10초 점수 2배 → 끝');

  // 1-1) 올 클리어: 판을 모두 비우면 보너스 2000. 빈 판에서 카드를 쓰는 건 해당 없음
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['#######.', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await drop(0, 7, 0);
  s = await state(page);
  assert.strictEqual(s.score, 1 + 100 + 2000, `올 클리어 점수 ${s.score}`);
  assert.strictEqual(s.runStats.allClears, 1);
  await hook(page, 'giveCard', 'reroll');
  await page.waitForTimeout(520);
  await clickCard(page, 0);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.runStats.allClears, 1, '이미 빈 판에서는 다시 주지 않음');
  console.log('  ✓ 올 클리어: 보너스 2000 + 연출, 빈 판에서는 없음');

  // 2) 보물상자: 지우면 코인 + 카드 한 장
  await hook(page, 'restart');
  const coins0 = (await hook(page, 'profile')).coins;
  await hook(page, 'setBoard', ['C######.', EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await drop(0, 7, 0);
  s = await state(page);
  const gained = (await hook(page, 'profile')).coins - coins0;
  assert.ok(gained >= 10 && gained <= 25, `상자 코인 ${gained}`);
  assert.ok(s.runStats.chests === 1 && s.hand.length >= 1, '상자 열림 + 카드');
  console.log(`  ✓ 보물상자: 코인 +${gained}, 카드 한 장`);

  // 3) 프리즘: 지우면 판에 가장 많은 색 블록을 모두 부순다
  await hook(page, 'restart');
  await hook(page, 'setBoard', ['P######.', EMPTY, EMPTY, 'BBB.....', EMPTY, 'B.B.....', '##......', EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0']);
  await drop(0, 7, 0);
  s = await state(page);
  assert.ok(s.runStats.prisms === 1, '프리즘 발동');
  assert.deepStrictEqual(s.board, [EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, '##......', EMPTY], '가장 많은 색(5개)만 부서짐');
  console.log('  ✓ 프리즘: 가장 많은 색 블록을 한 번에');

  // 3-1) 새 블록 중 일부에 특수 칸이 생긴다 (튜토리얼 제외)
  const specials = await page.evaluate(() => {
    const g = window.__mbScene.g;
    let n = 0;
    for (let i = 0; i < 2000; i++) if (g.makePiece().cells.some((c) => c.special)) n++;
    return n;
  });
  assert.ok(specials > 100 && specials < 260, `특수 블록 비율 ${specials}/2000`);
  console.log(`  ✓ 특수 블록 등장 비율 ${(specials / 20).toFixed(1)}%`);

  // 3-2) 점점 어려워진다: 블록 30개마다 단계가 오르고(최대 5단계), 높은 단계에서는 큰 블록이 조금 더 자주 나온다
  const ramp = await page.evaluate(() => {
    const g = window.__mbScene.g;
    const avg = (turns) => {
      g.runStats.turns = turns;
      let cells = 0;
      for (let i = 0; i < 3000; i++) cells += g.makePiece().cells.length;
      return cells / 3000;
    };
    const res = { lv0: 0, lv1: 0, lv8: 0, size0: avg(0), size8: avg(400) };
    g.runStats.turns = 29; res.lv0 = g.level();
    g.runStats.turns = 30; res.lv1 = g.level();
    g.runStats.turns = 9999; res.lv8 = g.level();
    g.runStats.turns = 0;
    return res;
  });
  assert.ok(ramp.lv0 === 0 && ramp.lv1 === 1 && ramp.lv8 === 12, `단계 ${JSON.stringify(ramp)}`);
  assert.ok(ramp.size8 > ramp.size0 + 0.2 && ramp.size8 < ramp.size0 + 0.9, `높은 단계 평균 블록 크기 ${ramp.size0.toFixed(2)} → ${ramp.size8.toFixed(2)}`);
  console.log(`  ✓ 난이도 단계: 30개마다 상승, 평균 블록 크기 ${ramp.size0.toFixed(2)} → ${ramp.size8.toFixed(2)}칸`);

  // 3-3) 일반 모드: 새 블록 셋 중 하나는 꼭 놓을 수 있다 (빈칸 하나뿐인 판에서도)
  const fitOk = await page.evaluate(() => {
    const g = window.__mbScene.g, saved = g.board.map((r) => r.slice());
    let ok = 0;
    for (let k = 0; k < 40; k++) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) g.board[y][x] = (x === 3 && y === 4) ? null : g.newBlock(0, false, null);
      g.refillTray();
      if (g.tray.some((p) => p && g.canPlaceAnywhere(p))) ok++;
    }
    g.board = saved; g.refillTray();
    return ok;
  });
  assert.strictEqual(fitOk, 40, `놓을 수 있는 블록 ${fitOk}/40`);
  console.log('  ✓ 일반 모드: 새 블록 셋 중 하나는 늘 놓을 수 있음');

  // 3-4) 판을 보고 고르기: 셋을 모두 놓을 수 있게 다시 뽑고, 막대 하나로 지워지는 줄이 있으면 그 막대를 자주 준다
  const deal = await page.evaluate(() => {
    const g = window.__mbScene.g, saved = g.board.map((r) => r.slice());
    let all = 0, bar = 0;
    const T = 200;
    for (let k = 0; k < T; k++) {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const hole = y === 0 ? x >= 2 && x <= 4 : y <= 4 ? x === 0 || x === 7 : true;
        g.board[y][x] = hole ? null : g.newBlock(0, false, null);
      }
      g.refillTray();
      if (g.trayFitsAll()) all++;
      if (g.tray.some((p) => p && (p.key === 'i30' || p.key === 'i31'))) bar++; // 0번 가로줄(가로 3칸)·1·5·6번 세로줄(세로 3칸)
    }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) g.board[y][x] = y < 7 && x < 7 ? g.newBlock(0, false, null) : null;
    const big = (n) => { let c = 0; for (let i = 0; i < n; i++) c += g.makePiece().cells.length; return c / n; };
    const full = big(2000);
    g.board = saved.map(() => Array(8).fill(null));
    const empty = big(2000);
    g.board = saved; g.refillTray();
    return { all, bar, T, full, empty };
  });
  assert.ok(deal.all >= deal.T * 0.95, `셋 모두 놓을 수 있음 ${deal.all}/${deal.T}`);
  assert.ok(deal.bar >= deal.T * 0.35, `줄을 채우는 막대 ${deal.bar}/${deal.T}`);
  assert.ok(deal.full < deal.empty - 0.35, `꽉 찬 판에서는 작은 블록 ${deal.full.toFixed(2)} < 빈 판 ${deal.empty.toFixed(2)}`);
  console.log(`  ✓ 판을 보고 블록 고르기 (셋 다 놓임 ${deal.all}/${deal.T}, 막대 ${deal.bar}/${deal.T}, 평균 크기 빈 판 ${deal.empty.toFixed(2)} → 꽉 찬 판 ${deal.full.toFixed(2)})`);

  // 3-5) 역전: 위기(75% 찬 판)에서는 두 줄을 한 번에 지우는 2x2 '구원 블록'을 자주 주고, 그걸로 크게 비우면 '역전!' 보너스
  const crisis = [0, 1, 2, 3, 4, 5].map((y) => [...Array(8)].map((_, x) => (x === y || x === (y + 4) % 8 ? '.' : '#')).join(''))
    .concat(['###..###', '###..###']);
  const rescue = await page.evaluate((rows) => {
    const g = window.__mbScene.g, saved = g.board.map((r) => r.slice());
    const count = (setup) => {
      let n = 0;
      for (let k = 0; k < 100; k++) { setup(); g.dry = 0; g.refillTray(); if (g.tray.some((p) => p && p.key === 'o20')) n++; }
      return n;
    };
    const crisis = count(() => rows.forEach((r, y) => [...r].forEach((ch, x) => { g.board[y][x] = ch === '#' ? g.newBlock(0, false, null) : null; })));
    const calm = count(() => { for (const r of g.board) r.fill(null); });
    const stress = g.stress();
    g.board = saved; g.refillTray();
    return { crisis, calm, stress };
  }, crisis);
  assert.ok(rescue.crisis >= 70 && rescue.calm <= 45, `구원 블록 위기 ${rescue.crisis}/100, 평소 ${rescue.calm}/100`);
  await hook(page, 'setBoard', crisis);
  await hook(page, 'setTray', ['o20', null, null]);
  const score0 = (await state(page)).score;
  await drop(0, 3, 6);
  s = await state(page);
  assert.ok(s.log.includes('comeback') && s.score - score0 >= 1000 && s.board[7] === EMPTY, `역전 ${s.score - score0} ${s.log.slice(-4)}`);
  console.log(`  ✓ 역전: 위기에 구원 블록 ${rescue.crisis}/100 (평소 ${rescue.calm}/100), 크게 비우면 보너스 +${s.score - score0}`);

  // 4) 타임어택: 타이틀 → 60초, 막히면 -5초 대신 줄 정리, 시간이 다 되면 끝 → 타임어택 순위
  await hook(page, 'go', 'Title');
  await clickButton(page, 'modes'); // 타이틀 → 모드 창 → 타임어택
  await clickButton(page, 'timeAttack');
  await waitState(page, 's => s.mode === "time" && s.tray.length === 3');
  s = await state(page);
  assert.ok(s.timeLeft > 59000, '60초에서 시작');
  assert.ok((await hook(page, 'texts')).includes('Time Attack'));
  await hook(page, 'advance', 20000);
  const checker = ['#.#.#.#.', '.#.#.#.#'];
  await hook(page, 'setBoard', [0, 1, 0, 1, 0, 1, 0, 1].map((i) => checker[i]));
  await hook(page, 'setTray', ['o20', 'o20', 'o20']);
  await hook(page, 'resolve');
  await waitState(page, 's => s.timeLeft < 36000');
  await idle(page);
  s = await state(page);
  assert.ok(s.timeLeft > 30000 && s.timeLeft < 35500 && !s.over, `막힘: -5초 (${s.timeLeft})`); // 실제 시간도 흐르므로 넉넉히
  assert.ok(s.board.join('').split('#').length - 1 < 32, '줄 정리됨');
  await hook(page, 'setScore', 4321);
  await hook(page, 'advance', 40000);
  await waitState(page, 's => s.over && s.timeUp');
  assert.ok((await hook(page, 'texts')).includes("TIME'S UP!"));
  await waitFn(page, "mb => mb.texts().includes('Time Attack this week #2 of 3')");
  assert.ok(fake.calls.some((c) => c.fn === 'submit_score' && c.body.p_mode === 'time' && c.body.p_score === 4321), '타임어택으로 제출');
  assert.strictEqual((await hook(page, 'profile')).timeBest, 4321);
  assert.strictEqual(await hook(page, 'button', 'revive'), null, '타임어택은 이어하기 없음');
  await clickButton(page, 'overRank');
  await waitFn(page, "mb => mb.scenes().includes('Rank') && mb.texts().includes('You: #2 of 3')");
  console.log('  ✓ 타임어택: 60초, 막히면 -5초, 시간 끝 → 타임어택 순위');

  // 5) 오늘의 미션: 판이 끝나면 진행도 반영 → 보상, 셋 다 채우면 보너스
  const ms = await hook(page, 'missions');
  assert.strictEqual(new Set(ms.map((m) => m.id)).size, 3, '미션 3개');
  const ids = ms.map((m) => m.id);
  await hook(page, 'setProfile', { missions: { date: '', progress: [0, 0, 0], claimed: [false, false, false], bonus: false } });
  await hook(page, 'go', 'Missions');
  await waitFn(page, "mb => mb.scenes().includes('Missions')");
  const mtx = await hook(page, 'texts');
  assert.ok(mtx.includes("Today's Missions") && mtx.filter((x) => x === '0/' + ms[0].goal.toLocaleString('en-US')).length >= 1, mtx.join('|'));
  // 'games' 미션은 2판 해 둔 것으로, 'stage'(스테이지 성공) 미션은 이 판에서 채울 수 없으니 다 채운 것으로
  const p0 = await hook(page, 'profile');
  await hook(page, 'setProfile', { missions: { ...p0.missions, progress: ms.map((m) => (m.id === 'games' ? 2 : m.id === 'stage' ? m.goal : 0)) } });
  const mode = ids.includes('daily') ? 'daily' : ids.includes('time') || ids.includes('timeLines') ? 'time' : 'normal';
  await hook(page, 'start', mode);
  await waitState(page, `s => s.mode === "${mode}" && s.tray.length === 3`);
  const coinsBefore = (await hook(page, 'profile')).coins;
  await page.evaluate(() => {
    const g = window.__mbScene.g;
    Object.assign(g.runStats, { lines: 99, bombs: 99, shatter: 99, cards: 99, fevers: 99, chests: 99, maxCombo: 99, turns: 99, prisms: 99, allClears: 99, maxChain: 99, ice: 99, stones: 99 });
    g.score = 99999;
    g.endGame();
  });
  await waitState(page, 's => s.over');
  const p1 = await hook(page, 'profile');
  assert.deepStrictEqual(p1.missions.claimed, [true, true, true], '미션 3개 완료');
  assert.ok(p1.missions.bonus, '보너스');
  const rewards = ms.reduce((a, m) => a + m.reward, 0) + 100;
  assert.ok(p1.coins - coinsBefore >= rewards, `미션 보상 ${p1.coins - coinsBefore} >= ${rewards}`);
  await waitFn(page, "mb => mb.texts().some((t) => t.startsWith('Mission done!'))", 120000); // 업적 알림이 먼저 줄지어 나온다 (업적 하나에 2.6초)
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.texts().includes('Missions 3/3')");
  await clickButton(page, 'missions');
  await waitFn(page, "mb => mb.scenes().includes('Missions')");
  assert.strictEqual((await hook(page, 'texts')).filter((x) => x === 'Done').length, 3);
  console.log(`  ✓ 오늘의 미션 (${ids.join(', ')}): 판 끝 → 보상 + 보너스`);
  await ctx.close();
  return errors;
}

async function compassAndScience(browser) {
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.tray.length === 3');

  // 1) 나침반 (1.8.5): 판의 바늘은 2칸 안의 가장 가까운 고정 극을 따른다. 3칸 이상 떨어진 극은 보지 않는다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, '...0.s..', EMPTY, EMPTY, EMPTY, '0..s....', EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  let s = await state(page);
  assert.strictEqual(s.board[2][3], '2', '2칸 옆 S 를 향해 동쪽(2)');
  assert.strictEqual(s.board[6][0], '0', '3칸 떨어진 S 는 따르지 않음');
  assert.ok(s.log.includes('align'));

  // 1-1) 바늘끼리는 서로 돌리지 않는다: 멈춘 방향 그대로이고, 끝이 맞닿을 때만 끌거나(폭탄) 민다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, '..20....', EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[4], '..20....', '끝이 맞닿지 않은 바늘끼리는 그대로');
  assert.strictEqual(s.runStats.bombs, 0);
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, EMPTY, '..22....', EMPTY, EMPTY, EMPTY]);
  await hook(page, 'resolve');
  await idle(page);
  s = await state(page);
  assert.ok(s.runStats.bombs >= 1, 'N 끝이 다른 바늘의 S 꼬리와 맞닿아 폭발');
  console.log('  ✓ 나침반: 2칸 안 고정 극을 따름, 바늘끼리는 끝이 맞닿을 때만 반응');

  // 1-2) 무작위 회전: 놓은 바늘은 돈 뒤, 2칸 안에 자성체가 있으면 늘 그쪽을, 없으면 놓을 때마다 다른 방향을 본다
  const runs = [];
  for (let k = 0; k < 2; k++) {
    await hook(page, 'restart');
    await hook(page, 'seed', 77);
    await hook(page, 'setBoard', Array(8).fill(EMPTY));
    await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ d: 0 }]]);
    await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 2, 3));
    await idle(page);
    s = await state(page);
    runs.push({ board: s.board, score: s.score });
  }
  assert.deepStrictEqual(runs[0], runs[1], '같은 판 난수면 같은 결과');
  const free = new Set(), near = new Set(), far = new Set();
  for (let k = 0; k < 8; k++) {
    for (const [rows, set] of [[Array(8).fill(EMPTY), free], [[EMPTY, EMPTY, EMPTY, '....s...', EMPTY, EMPTY, EMPTY, EMPTY], near], [[EMPTY, EMPTY, EMPTY, '......s.', EMPTY, EMPTY, EMPTY, EMPTY], far]]) {
      await hook(page, 'restart');
      await hook(page, 'seed', 300 + k);
      await hook(page, 'setBoard', rows);
      await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ d: 0 }]]);
      await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 2, 3));
      await idle(page);
      s = await state(page);
      assert.ok(s.log.includes('spin'));
      set.add(s.board[3][2]);
    }
  }
  assert.ok(free.size >= 3, `자석 없는 판: 놓을 때마다 방향이 달라짐 ${[...free]}`);
  assert.deepStrictEqual([...near], ['2'], `2칸 옆 S 는 늘 따름 ${[...near]}`);
  assert.ok(far.size >= 3, `4칸 떨어진 S 는 따르지 않음 ${[...far]}`);
  console.log(`  ✓ 무작위 회전 뒤 나침반: 가까운 극은 늘 따르고, 없으면 무작위 (${free.size}가지)`);

  // 2) 미리 보기: 따라갈 자성체가 있으면 방향·폭발을 보여 주고 실제와 같다. 무작위로 멈출 바늘은 표시하지 않는다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '....s...', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ d: 0 }]]);
  let pred = await page.evaluate(() => window.__mbScene.g.compassPreview(window.__mbScene.g.tray[0], 0, 7));
  assert.strictEqual(pred.needles.length, 0, '멀리 놓은 바늘은 방향을 모름');
  pred = await page.evaluate(() => window.__mbScene.g.compassPreview(window.__mbScene.g.tray[0], 3, 3));
  assert.strictEqual(pred.needles[0].d, 2);
  assert.deepStrictEqual(pred.needles[0].src, [4, 3]);
  assert.strictEqual(pred.bombs.length, 1);
  await mouseDrag(page, await hook(page, 'slot', 0), await hook(page, 'dropPoint', 0, 3, 3));
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.runStats.bombs, 1, '미리 보기대로 S와 맞닿아 폭발');
  assert.strictEqual(await page.evaluate(() => window.__mbScene.g.spinTo), null);
  console.log('  ✓ 나침반 미리 보기 = 실제 결과, 무작위 바늘은 숨김');

  // 2-1) 척력(밀어내기) 미리 보기: 같은 극이 맞닿으면 밀림 방향·판 밖 깨짐(oob)을 보여 주고, 사슬로 막히면 제외
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '.......n', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'setTray', ['dot0', 'dot0', 'dot0'], [[{ fixed: 'N' }]]);
  const pushPred = await page.evaluate(() => window.__mbScene.g.compassPreview(window.__mbScene.g.tray[0], 6, 3));
  const oobPush = pushPred.pushes.find((u) => u.dx === 1 && u.dy === 0);
  const inPush = pushPred.pushes.find((u) => u.dx === -1 && u.dy === 0);
  assert.ok(oobPush && oobPush.oob === true, `판 끝 N→N 밀어내기 oob=true (${JSON.stringify(pushPred.pushes)})`);
  assert.ok(inPush && inPush.oob === false, `안쪽 반발 밀어내기 oob=false (${JSON.stringify(pushPred.pushes)})`);
  await page.evaluate(() => { window.__mbScene.g.board[3][7].chain = true; });
  const chainedPred = await page.evaluate(() => window.__mbScene.g.compassPreview(window.__mbScene.g.tray[0], 6, 3));
  assert.ok(!chainedPred.pushes.some((u) => u.dx === 1 && u.dy === 0), '사슬 블록은 밀림 미리 보기에서 제외');
  console.log('  ✓ 척력 미리 보기: 밀림 방향·판 밖 oob·사슬 제외');

  // 3) 자기 폭풍: 판의 바늘이 모두 무작위로 다시 돈다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.0....4.', EMPTY, EMPTY, EMPTY, EMPTY, '.2......', EMPTY]);
  await hook(page, 'giveCard', 'storm');
  await page.waitForTimeout(300);
  await clickCard(page, 0);
  await idle(page);
  s = await state(page);
  assert.ok(s.log.includes('storm') && s.log.includes('spin'), `폭풍 ${s.log}`);
  console.log('  ✓ 자기 폭풍: 바늘 무작위 회전');

  // 4) 과학 카드 4종 + 레벨 강화
  // 4-1) 자화 (magnetize): 3x3 일반 블록이 바늘이 되어 돈 뒤 2칸 안의 S 를 따라 정렬한다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, '..#s....', '..##....', EMPTY, EMPTY, EMPTY, EMPTY]);
  await hook(page, 'giveCard', 'magnetize');
  await page.waitForTimeout(300);
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const magPrev = await page.evaluate(() => window.__mbScene.g.previewCard('magnetize', [2, 3]));
  assert.strictEqual(magPrev.cells.length, 3);
  assert.ok(magPrev.moves.length >= 1, '자화 미리 보기에 S 를 따를 바늘 표시');
  await tapCell(page, 2, 3);
  await idle(page);
  s = await state(page);
  assert.ok(s.log.includes('magnetize') && s.log.includes('spin') && s.log.includes('align'), `자화 ${s.log}`);

  // 4-2) 전자석 (electro): 둘레 2칸 바늘이 더 가까운 일반 극보다 전자석(강한 S극)을 먼저 본다
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, EMPTY, '...#....', EMPTY, '...4....', '....s...', EMPTY]);
  await hook(page, 'giveCard', 'electro');
  await page.waitForTimeout(300);
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const elPrev = await page.evaluate(() => window.__mbScene.g.previewCard('electro', [3, 3]));
  assert.strictEqual(elPrev.moves.length, 1, '전자석 범위 안 바늘 화살표');
  await tapCell(page, 3, 3);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[3][3], 's');
  assert.strictEqual(s.board[5][3], '0', '더 가까운 (4,6) 일반 S 대신 2칸 위 전자석을 향해 0 방향');

  // 얼음 전자석과 바늘이 대각선으로 붙어 터져도 살아남은 전자석은 자기 칸으로 돌아간다.
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, EMPTY, '..3.....', '...##...', EMPTY, EMPTY, EMPTY, EMPTY]);
  await page.evaluate(() => {
    const row = window.__mbScene.g.board[3];
    row[3].ice = row[4].ice = 1;
  });
  await hook(page, 'giveCard', 'electro');
  await page.waitForTimeout(300);
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  await tapCell(page, 3, 3);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.runStats.bombs, 1);
  assert.strictEqual(s.board[2][2], '.');
  assert.strictEqual(s.board[3][3], 's');
  const iceCoil = await page.evaluate(() => {
    const scene = window.__mbScene;
    const [coil, neighbor] = scene.g.board[3].slice(3, 5);
    return {
      strong: coil.strong, offset: [coil.ox, coil.oy], ice: [coil.ice, neighbor.ice],
      flash: [coil.flash, neighbor.flash],
    };
  });
  assert.deepStrictEqual(iceCoil, { strong: true, offset: [0, 0], ice: [0, 0], flash: [0, 0] },
    '얼음만 깨지고 코일은 제 칸 중심에 남으며 섬광은 사라짐');

  // 4-3) 핵분열 (fission): 이어진 같은 색 덩어리만 연쇄 파괴 + 덩어리 크기·카드 레벨 점수
  for (const [lv, expected] of [[1, 200], [4, 260]]) {
    await hook(page, 'setProfile', { cardLv: { fission: lv }, cardXp: { fission: 20 } });
    await hook(page, 'restart');
    await hook(page, 'setBoard', ['#......#', '##......', '.#B.....', '.#......', EMPTY, EMPTY, EMPTY, EMPTY]);
    await page.evaluate(() => { window.__mbScene.g.keepRoll = () => 1; });
    await hook(page, 'giveCard', 'fission');
    await page.waitForTimeout(300);
    await clickCard(page, 0);
    await waitState(page, 's => s.select');
    await tapCell(page, 1, 1);
    await idle(page);
    s = await state(page);
    assert.strictEqual(s.score, expected, `핵분열 Lv${lv} 5개 덩어리 점수 ${s.score}`);
    assert.strictEqual(s.board[0][7], '#', '떨어진 같은 색 블록은 남음');
    assert.strictEqual(s.board[2][2], 'B', '다른 색 이웃 블록은 남음');
  }

  // 4-4) 양자 터널링 (tunnel): 막힌 블록을 뚫고 줄을 완성하는 빈칸으로 순간 이동 + Lv10 카드 유지
  await hook(page, 'setProfile', { cardLv: { tunnel: 10 }, cardXp: { tunnel: 65 } });
  await hook(page, 'restart');
  await hook(page, 'setBoard', [EMPTY, '.......#', EMPTY, '.......#', EMPTY, '#######.', EMPTY, EMPTY]);
  await page.evaluate(() => { window.__mbScene.g.keepRoll = () => 0; });
  await hook(page, 'giveCard', 'tunnel');
  await page.waitForTimeout(300);
  await clickCard(page, 0);
  await waitState(page, 's => s.select');
  const tunPrev = await page.evaluate(() => window.__mbScene.g.previewCard('tunnel', [7, 1]));
  assert.deepStrictEqual(tunPrev.moves, [{ from: [7, 1], to: [7, 5] }]);
  await tapCell(page, 7, 1);
  await idle(page);
  s = await state(page);
  assert.strictEqual(s.board[5], EMPTY, '터널링으로 5번 가로줄 완성·클리어');
  assert.deepStrictEqual(s.hand, ['tunnel'], 'Lv10 카드 유지 확률 발동');

  // 4-5) 카드 화면 & 체험 연습판에서 과학 원리 문구와 작동 확인
  await hook(page, 'go', 'Cards');
  await waitFn(page, "mb => mb.scenes().includes('Cards')");
  await page.waitForTimeout(300);
  await page.mouse.move(450, 450);
  await page.mouse.wheel(0, 2600);
  await page.waitForTimeout(200);
  await clickButton(page, 'try-magnetize');
  await waitFn(page, "mb => mb.texts().includes('Iron next to a magnet becomes a magnet itself.')");
  await clickButton(page, 'practiceDone');
  console.log('  ✓ 과학 카드 4종(자화·전자석·핵분열·양자 터널링) + 레벨 강화·체험 연습판');
  await ctx.close();
  return errors;
}

// 1.9.4 보완: 저장 복구·검증, 기기 언어, 백업 코드, Esc, 나가기 기록 보존, 자동 일시정지, 출석 날짜 되돌리기, 공유, 버벅임 안내, 시작 실패 안내
async function improvements(browser) {
  const errors = [];
  const KEY = 'magnetBlast.profile', BAK = 'magnetBlast.profile.bak';
  const titleReady = (page) => waitFn(page, "mb => mb.scenes().includes('Title')", 20000);

  // 1) 처음 켤 때 기기 언어를 고른다
  {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 900 }, locale: 'ko-KR' });
    const page = await ctx.newPage();
    watchErrors(page, errors);
    await page.goto(URL);
    await titleReady(page);
    assert.strictEqual((await hook(page, 'profile')).settings.lang, 'ko');
    assert.strictEqual(await hook(page, 'lang'), 'ko');
    await waitFn(page, "mb => mb.button('lang-ko')"); // 언어 선택창은 그대로 한 번 뜬다
    await ctx.close();
  }
  console.log('  ✓ 처음 켤 때 기기 언어(ko-KR → 한국어)');

  const ctx = await browser.newContext({ viewport: { width: 900, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await openGame(page);
  const reload = async () => { await page.reload(); await titleReady(page); };

  // 2) 본 저장이 깨지면 백업 사본에서 되살리고, 이상한 값은 그 칸만 기본값으로
  await page.evaluate(([k, b]) => {
    const good = JSON.parse(localStorage.getItem(k));
    good.coins = 777;
    localStorage.setItem(b, JSON.stringify(good));
    localStorage.setItem(k, '{"coins": 12, broken');
  }, [KEY, BAK]);
  await reload();
  let prof = await hook(page, 'profile');
  assert.strictEqual(prof.coins, 777, '깨진 저장 → 백업에서 복구');
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    Object.assign(d, { coins: 'lots', best: -5, skins: 'neon', skin: 'neon', totals: { ...d.totals, games: null }, settings: { ...d.settings, lang: 'xx', bgm: 7 } });
    localStorage.setItem(k, JSON.stringify(d));
  }, KEY);
  await reload();
  prof = await hook(page, 'profile');
  assert.deepStrictEqual([prof.coins, prof.best, prof.skins, prof.skin, prof.totals.games, prof.settings.lang, prof.settings.bgm], [0, 0, ['classic'], 'classic', 0, 'en', 1]);
  console.log('  ✓ 깨진 저장은 백업에서 복구, 이상한 값은 그 칸만 정리');

  // 3) 구글 계정 연동 (백업 코드 대체): 첫 실행(언어 선택 직후) 2개 버튼(게스트 / 구글 연동)만 노출,
  //    기존 구글 클라우드 기록이 있으면 구글 기록만 로드, 로그아웃(게스트 전환), 클라우드 데이터 삭제
  await hook(page, 'setProfile', { coins: 4321, skins: ['classic', 'neon'], skin: 'neon', best: 9876, nick: 'Mover' });
  await hook(page, 'go', 'Title');
  await clickButton(page, 'settings');
  assert.strictEqual(await hook(page, 'button', 'rateBtn'), null, '웹 설정에서는 앱 평점 버튼 숨김');
  assert.strictEqual(await hook(page, 'button', 'backupBtn'), null, '기존 백업 코드 버튼은 제거됨');
  await clickButton(page, 'accountBtn');
  await waitFn(page, "mb => mb.button('authGuest') && mb.button('authGoogle')");
  // Esc: 위 창부터 하나씩 닫는다
  await page.keyboard.press('Escape');
  await waitFn(page, "mb => !mb.button('accountClose') && mb.button('settingsClose')");
  await page.keyboard.press('Escape');
  await waitFn(page, "mb => !mb.button('settingsClose')");
  {
    // 기기 A (?fakeauth=1): 첫 실행에서 언어 선택 → 직후 2개 선택창(게스트 / 구글) 확인 → 게스트로 시작 후 설정에서 구글 연동
    const ctxA = await browser.newContext({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' });
    const pageA = await ctxA.newPage();
    watchErrors(pageA, errors);
    await pageA.goto(URL + '?fakeauth=1');
    await titleReady(pageA);
    await clickButton(pageA, 'lang-en');
    await waitFn(pageA, "mb => mb.button('authGuest') && mb.button('authGoogle')");
    assert.strictEqual(await pageA.$('input[type="email"], input[type="password"]'), null, '일반 이메일/비밀번호 입력창 없음');
    await clickButton(pageA, 'authGuest');
    await waitFn(pageA, "mb => !mb.button('authGuest') && mb.profile().accountChosen === true");
    assert.strictEqual(await hook(pageA, 'authUser'), null, '게스트 선택 시 미연동');

    await hook(pageA, 'setProfile', { coins: 4321, skins: ['classic', 'neon'], skin: 'neon', best: 9876, nick: 'Mover', tutorialDone: true, perfTipShown: true, login: { last: '2099-01-01', day: 1, total: 1 } });
    await hook(pageA, 'go', 'Title');
    await clickButton(pageA, 'settings');
    await clickButton(pageA, 'accountBtn');
    await clickButton(pageA, 'authGoogle');
    await waitFn(pageA, "mb => !!mb.authUser() && mb.button('authSync') && mb.button('authSignOut') && mb.button('authDelete')");
    const cloudMap = await hook(pageA, 'fakeCloud');
    const savedDoc = cloudMap['fake-google-uid'];
    assert.ok(savedDoc && savedDoc.profile.coins === 4321 && savedDoc.profile.skin === 'neon', '신규 구글 연동 시 클라우드 저장 생성');

    // 로그아웃(게스트 전환) 확인
    await clickButton(pageA, 'authSignOut');
    await waitFn(pageA, "mb => !mb.authUser() && mb.button('authGoogle')");
    await ctxA.close();

    // 기기 B: 로컬 게스트 기록(코인 77, classic)이 있는 상태에서 같은 구글 계정 연동 → 구글 클라우드 기록만 불러옴
    const ctxB = await browser.newContext({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' });
    const pageB = await ctxB.newPage();
    watchErrors(pageB, errors);
    await pageB.goto(URL + '?fakeauth=1');
    await titleReady(pageB);
    await hook(pageB, 'setFakeCloud', 'fake-google-uid', savedDoc);
    await hook(pageB, 'setProfile', { langChosen: true, accountChosen: true, tutorialDone: true, perfTipShown: true, login: { last: '2099-01-01', day: 1, total: 1 }, coins: 77, skin: 'classic', best: 50, nick: 'LocalGuest' });
    await hook(pageB, 'go', 'Title');
    await clickButton(pageB, 'settings');
    await clickButton(pageB, 'accountBtn');
    await clickButton(pageB, 'authGoogle');
    await waitFn(pageB, "mb => mb.profile().coins === 4321 && mb.profile().skin === 'neon'");
    const pB = await hook(pageB, 'profile');
    assert.deepStrictEqual([pB.coins, pB.best, pB.skin, pB.nick, pB.accountChosen], [4321, 9876, 'neon', 'Mover', true], '구글 기존 기록만 그대로 복원');
    assert.strictEqual((await hook(pageB, 'theme')).id, 'neon', '복원된 스킨 테마 즉시 반영');

    // 클라우드 데이터 삭제 (Play 정책 대응)
    await clickButton(pageB, 'settings');
    await clickButton(pageB, 'accountBtn');
    await clickButton(pageB, 'authDelete');
    await clickButton(pageB, 'authDeleteConfirm');
    await waitFn(pageB, "mb => !mb.authUser() && !mb.fakeCloud()['fake-google-uid']");
    await ctxB.close();
  }
  console.log('  ✓ 구글 계정 연동(게스트 / 구글 2종, 기존 구글 기록 로드, 로그아웃, 클라우드 삭제, Esc 창 닫기)');

  // 4) Esc: 다른 화면은 타이틀로, 게임 중에는 일시정지 ↔ 이어 하기. 탭을 바꾸면 저절로 멈춘다
  await hook(page, 'go', 'Shop');
  await waitFn(page, "mb => mb.scenes().includes('Shop')");
  await page.keyboard.press('Escape');
  await waitFn(page, "mb => mb.scenes().includes('Title') && !mb.scenes().includes('Shop')");
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.mode === "normal" && !s.over && s.tray.length === 3');
  await page.keyboard.press('Escape');
  await waitState(page, 's => s.paused');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await waitState(page, 's => !s.paused');
  await page.evaluate(() => { const g = window.__mbScene.game; g.events.emit('hidden'); g.events.emit('visible'); });
  await waitState(page, 's => s.paused');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await waitState(page, 's => !s.paused');
  console.log('  ✓ Esc = 뒤로 가기 (창 닫기 → 일시정지 ↔ 이어 하기 → 타이틀), 탭 전환 시 자동 일시정지');

  // 5) 일시정지에서 나가기: 점수가 있으면 끝낸 판으로 기록(최고 기록·코인·판 수), 점수가 없으면 그냥 타이틀로
  const before = await hook(page, 'profile');
  await hook(page, 'setScore', before.best + 5000);
  await page.keyboard.press('Escape');
  await waitState(page, 's => s.paused');
  await clickButton(page, 'pauseQuit');
  await waitState(page, 's => s.over');
  await waitFn(page, "mb => mb.button('restart')");
  prof = await hook(page, 'profile');
  assert.strictEqual(prof.best, before.best + 5000, '나가도 최고 기록');
  assert.ok(prof.coins > before.coins, '나가도 코인');
  assert.strictEqual(prof.totals.games, before.totals.games + 1);
  const hasShare = await page.evaluate(() => typeof navigator.share === 'function');
  assert.strictEqual(Boolean(await hook(page, 'button', 'overShare')), hasShare, '공유 창 지원 여부에 따라 공유 버튼 노출');
  await clickButton(page, 'restart');
  await waitState(page, 's => !s.over && s.score === 0 && s.tray.length === 3');
  await page.keyboard.press('Escape');
  await waitState(page, 's => s.paused');
  await clickButton(page, 'pauseQuit');
  await titleReady(page);
  assert.strictEqual((await hook(page, 'profile')).totals.games, before.totals.games + 1, '점수 없는 판은 기록하지 않음');
  console.log('  ✓ 일시정지 → 나가기: 점수가 있으면 결과 창(최고 기록·코인 반영), 없으면 타이틀');

  // 6) 출석: 기기 날짜를 되돌려 마지막 출석일이 미래면 다시 받지 못한다
  await hook(page, 'setProfile', { login: { last: '2099-01-01', day: 3, total: 9 } });
  await hook(page, 'go', 'Title');
  await page.waitForTimeout(1200);
  assert.strictEqual(await hook(page, 'button', 'loginClaim'), null, '미래 날짜 출석 → 오늘 다시 못 받음');
  await hook(page, 'setProfile', { login: { last: '2000-01-01', day: 3, total: 9 } });
  await hook(page, 'go', 'Title');
  await waitFn(page, "mb => mb.button('loginClaim')");
  await clickButton(page, 'loginClaim');
  await waitFn(page, "mb => !mb.button('loginClaim')", 10000);
  assert.strictEqual((await hook(page, 'profile')).login.total, 10);
  console.log('  ✓ 출석: 날짜를 되돌린 기기에서는 다시 받지 못함, 지난 날짜면 받음');

  // 6-2) 주간 도전: 기록 주가 이번 주보다 뒤면(날짜 되돌림) 그 기록을 그대로 두어 주간 보상을 다시 주지 않는다
  for (const [week, fresh] of [['2099-W01', false], ['2000-W01', true]]) {
    await hook(page, 'setProfile', { weekly: { week, best: 0, plays: 0, rewarded: true } });
    await hook(page, 'start', 'weekly');
    await waitState(page, 's => s.mode === "weekly" && !s.over && s.tray.length === 3');
    await hook(page, 'setScore', 10);
    await page.keyboard.press('Escape');
    await waitState(page, 's => s.paused');
    await clickButton(page, 'pauseQuit');
    await waitState(page, 's => s.over');
    const w = (await hook(page, 'profile')).weekly;
    if (fresh) assert.ok(w.week !== week && /^\d{4}-W\d{2}$/.test(w.week) && w.rewarded && w.plays === 1, `지난 주 기록 → 이번 주로 새로 시작 ${JSON.stringify(w)}`);
    else assert.deepStrictEqual(w, { week, best: 10, plays: 1, rewarded: true }, '미래 주 기록 → 그대로 (보상 다시 없음)');
  }
  console.log('  ✓ 주간 도전: 날짜를 되돌린 기기에서는 주간 보상을 다시 받지 못함');

  // 7) 버벅임 안내: 판을 10초 넘게 하는 동안 평균 40fps 아래면 '효과 줄이기'를 한 번 권한다
  await hook(page, 'setProfile', { perfTipShown: false });
  await hook(page, 'start', 'normal');
  await waitState(page, 's => s.mode === "normal" && !s.over && s.tray.length === 3');
  await page.evaluate(() => { window.__mbScene.perf = { ms: 9990, frames: 50, done: false }; });
  await waitFn(page, "mb => mb.texts().includes('Game running slowly?') && mb.profile().perfTipShown");
  console.log('  ✓ 버벅이면 효과 줄이기 안내 (한 번만)');
  await ctx.close();

  // 8) 점수 공유: 공유 창(Web Share)을 지원하는 브라우저에서는 결과 창에 공유 버튼
  {
    const ctx3 = await browser.newContext({ viewport: { width: 900, height: 900 } });
    await ctx3.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'share', { configurable: true, value(data) { window.__shared = data; return Promise.resolve(); } });
    });
    const page3 = await ctx3.newPage();
    watchErrors(page3, errors);
    await openGame(page3);
    await hook(page3, 'start', 'normal');
    await waitState(page3, 's => s.mode === "normal" && !s.over && s.tray.length === 3');
    await hook(page3, 'setScore', 1234);
    await page3.keyboard.press('Escape');
    await waitState(page3, 's => s.paused');
    await clickButton(page3, 'pauseQuit');
    await waitState(page3, 's => s.over');
    await clickButton(page3, 'overShare');
    await waitFn(page3, '() => !!window.__shared');
    const shared = await page3.evaluate(() => window.__shared);
    assert.ok(shared.text.includes('1,234') && /^https:\/\//.test(shared.url), JSON.stringify(shared));
    await ctx3.close();
  }
  console.log('  ✓ 결과 창 점수 공유 (공유 창 지원 브라우저)');

  // 9) 시작 실패: 게임 코드를 못 받거나 화면을 만들지 못하면 로딩 막대 대신 안내와 새로고침 버튼
  for (const [name, setup] of [
    ['엔진 조각을 못 받음', (c) => c.route(/\/assets\/js\/phaser-[^/]+\.js$/, (r) => r.abort())],
    ['화면(캔버스)을 만들지 못함', (c) => c.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; })],
  ]) {
    const ctx4 = await browser.newContext({ viewport: { width: 900, height: 900 } });
    await setup(ctx4);
    const page4 = await ctx4.newPage();
    page4.on('pageerror', () => {}); // 일부러 낸 오류
    await page4.goto(URL);
    await page4.waitForSelector('#boot-fail', { timeout: 15000 });
    assert.strictEqual(await page4.textContent('#boot-fail'), "Couldn't start the game. Please reload.", name);
    assert.ok(await page4.isVisible('#boot-reload'), name);
    await ctx4.close();
  }
  console.log('  ✓ 시작 실패 안내 + 새로고침 버튼 (엔진 파일 못 받음, 캔버스 오류)');

  // 10) 중간 저장: 게임 도중 탭을 닫았다가 새 탭으로 다시 열면 보드·점수·트레이·카드가 그대로 이어지고, 타임어택은 일시정지로 복원
  {
    const ctx5 = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    let p5 = await ctx5.newPage();
    watchErrors(p5, errors);
    await p5.goto(URL);
    await titleReady(p5);
    await hook(p5, 'setProfile', { langChosen: true, accountChosen: true, tutorialDone: true, menuTourStep: -1 });
    await hook(p5, 'start', 'normal');
    await waitState(p5, 's => s.tray.length === 3');
    await hook(p5, 'setTray', ['dot0', 'o20', 'i30']);
    await hook(p5, 'giveCard', 'hammer');
    await mouseDrag(p5, await hook(p5, 'slot', 0), await hook(p5, 'dropPoint', 0, 2, 2));
    await waitState(p5, 's => !s.busy && s.anims === 0 && s.runStats.turns === 1');
    const before = await state(p5);
    assert.ok(await hook(p5, 'savedRun'), '턴 종료 직후 중간 저장');
    await p5.close();

    p5 = await ctx5.newPage();
    watchErrors(p5, errors);
    await p5.goto(URL);
    await waitState(p5, 's => s.mode === "normal" && s.runStats.turns === 1');
    const after = await state(p5);
    assert.strictEqual(after.score, before.score, '중간 저장 점수 복원');
    assert.deepStrictEqual(after.board, before.board, '중간 저장 보드 복원');
    assert.deepStrictEqual(after.tray, before.tray, '중간 저장 트레이 복원');
    assert.deepStrictEqual(after.hand, ['hammer'], '중간 저장 카드 복원');
    assert.strictEqual(after.paused, false);

    // 타임어택: 남은 시간 저장 후 복원 시 일시정지로 열린다
    await hook(p5, 'start', 'time');
    await waitState(p5, 's => s.mode === "time"');
    await hook(p5, 'advance', 8000);
    await p5.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const tBefore = (await state(p5)).timeLeft;
    await p5.close();

    p5 = await ctx5.newPage();
    watchErrors(p5, errors);
    await p5.goto(URL);
    await waitState(p5, 's => s.mode === "time" && s.paused');
    const tAfter = (await state(p5)).timeLeft;
    assert.ok(Math.abs(tAfter - tBefore) < 500, `타임어택 남은 시간 복원 ${tAfter} vs ${tBefore}`);
    await ctx5.close();
  }
  console.log('  ✓ 게임 도중 탭 종료 → 새 탭 자동 이어하기(일반·타임어택 일시정지 복원)');
  return errors;
}

(async () => {
  const { server, url } = await serve(path.resolve(__dirname, '..', 'dist'));
  URL = url;
  // PW_CHROMIUM: 설치된 Playwright 와 버전이 다른 크로뮴을 쓸 때 (예: 클라우드 환경의 /opt/pw-browsers/chromium)
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--autoplay-policy=no-user-gesture-required'] });
  // 모든 테스트 창에서 순위표 요청을 가짜 서버로 (실제 순위표에 점수를 남기지 않게)
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => { const c = await newContext({ locale: 'en-US', ...o }); await fake.attach(c); return c; };
  let failed = false;
  try {
    const skinSounds = await skinAudio(browser);
    console.log('데스크톱');
    const e1 = await desktop(browser);
    console.log('튜토리얼');
    const e2 = await tutorial(browser);
    console.log('광고 (테스트 모드)');
    const e4 = await fakeAds(browser);
    console.log('모바일 세로');
    const e3 = await mobile(browser);
    console.log('순위표');
    const e5 = await ranking(browser);
    console.log('카드 범위와 픽셀 효과');
    const cardFx = await cardFeedback(browser);
    console.log('카드 레벨');
    const e6 = await cardLevels(browser);
    console.log('피버·특수 블록·타임어택·미션');
    const e7 = await funFeatures(browser);
    console.log('바늘 회전·나침반·과학 카드 4종');
    const e8 = await compassAndScience(browser);
    console.log('1.9.4 보완');
    const e9 = await improvements(browser);
    assert.deepStrictEqual([...skinSounds, ...e1, ...e2, ...e4, ...e3, ...e5, ...cardFx, ...e6, ...e7, ...e8, ...e9], [], '런타임 예외·콘솔 에러 0건');
    console.log('  ✓ 런타임 예외·콘솔 에러 0건\n\nE2E 통과');
  } catch (err) {
    failed = true;
    console.error('\nE2E 실패:', err.message, (err.stack || '').split('\n').filter((l) => l.includes('e2e.cjs')).slice(0, 4).join(' | '));
  } finally {
    await browser.close();
    server.close();
    process.exit(failed ? 1 : 0);
  }
})();

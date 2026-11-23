// 온라인 순위표: 일일 도전 · 이번 주 · 역대 · 타임어택(이번 주) 탭
import Phaser from 'phaser';
import { profile } from '../save';
import { todayKey } from '../rng';
import { Backdrop } from '../backdrop';
import { flushPending, getBoard, myNick, setNick, type Board, type BoardData } from '../ranking';
import { DW, C, BODY, text, button, inkBox, inkOn, fmt, hex, setupView } from '../ui';
import { audio } from '../audio';
import { t, lang } from '../i18n';
import { ACHIEVEMENTS, achName } from '../achievements';

const TABS: Board[] = ['daily', 'weekly', 'all', 'time'];
const ROWS = 15, ROW_Y = 270, ROW_H = 52;

export class RankScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private tab: Board = 'weekly';
  private list!: Phaser.GameObjects.Container;
  private req = 0;
  private fetching = false;
  private loaded = false;

  constructor() { super('Rank'); }

  init(data: { tab?: Board }) { this.tab = data?.tab ?? 'weekly'; }

  create() {
    this.backdrop = new Backdrop(this);
    const r = this.add.container(0, 0);
    setupView(this, (ox, oy, vw, vh) => { r.setPosition(ox, oy); this.backdrop.resize(vw, vh); });
    r.add(button(this, 56, 56, 76, 68, '', () => this.scene.start('Title'), { color: C.card, icon: 'k-return', iconOnly: true, sound: 'back' }).setName('back'));
    r.add(text(this, DW / 2, 56, t('rank.title'), 48, C.text, { maxW: 480 }));
    TABS.forEach((tab, i) => {
      const on = tab === this.tab;
      const b = button(this, 104 + i * 171, 150, 158, 66, t(`rank.${tab}`), () => { if (!on) this.scene.restart({ tab }); }, { color: on ? C.red : C.card, size: 22, sound: on ? null : 'click' });
      b.setName('tab-' + tab);
      r.add(b);
    });
    const sub = this.tab === 'daily' ? t('rank.dailySub', { d: todayKey() }) : t(this.tab === 'weekly' ? 'rank.weeklySub' : this.tab === 'time' ? 'rank.timeSub' : 'rank.allSub');
    r.add(text(this, DW / 2, 218, sub, 20, C.dim, { font: BODY, bold: true, maxW: 640 }));
    this.list = this.add.container(0, 0);
    r.add(this.list);
    // 내 이름
    const title = myTitle();
    const nameText = text(this, 48, 1200, t('rank.nick', { n: myNick() }) + (title ? `  [${title}]` : ''), 22, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: 440 });
    r.add(nameText);
    r.add(button(this, DW - 130, 1200, 200, 66, t('rank.change'), () => this.changeNick(nameText), { color: C.yellow, size: 24 }).setName('nickChange'));
    this.fetching = this.loaded = false;
    const refresh = () => { if (!document.hidden && this.sys.isActive()) void this.fetchBoard(true); };
    const reconnect = () => { if (!document.hidden) void flushPending().then(refresh); };
    window.addEventListener('online', reconnect);
    window.addEventListener('magnet-rank-resume', reconnect);
    document.addEventListener('visibilitychange', reconnect);
    this.time.addEvent({ delay: 30000, loop: true, callback: refresh });
    this.events.once('shutdown', () => {
      this.req++;
      window.removeEventListener('online', reconnect);
      window.removeEventListener('magnet-rank-resume', reconnect);
      document.removeEventListener('visibilitychange', reconnect);
    });
    void this.fetchBoard().then(() => {
      if (this.sys.isActive() && profile.rankPending.length) reconnect();
    });
  }

  private async fetchBoard(background = false) {
    if (this.fetching || !this.list.scene) return;
    this.fetching = true;
    const id = ++this.req;
    if (!background || !this.loaded) {
      this.list.removeAll(true);
      this.list.add(text(this, DW / 2, 600, t('rank.loading'), 28, C.dim));
    }
    let data: BoardData | null = null;
    try { data = await getBoard(this.tab, this.tab === 'daily' ? todayKey() : undefined, ROWS); } catch { /* 아래에서 연결 실패로 표시 */ }
    if (id !== this.req || !this.list.scene) return;
    this.fetching = false;
    if (!data && background && this.loaded) return;
    this.list.removeAll(true);
    if (!data) {
      this.list.add(text(this, DW / 2, 560, t('rank.offline'), 26, C.dim, { font: BODY, bold: true, maxW: 600 }));
      this.list.add(button(this, DW / 2, 650, 240, 72, t('rank.retry'), () => this.fetchBoard(), { color: C.blue, size: 28 }).setName('rankRetry'));
      return;
    }
    this.loaded = true;
    if (!data.top.length) this.list.add(text(this, DW / 2, 560, t('rank.empty'), 26, C.dim, { font: BODY, bold: true, maxW: 600 }).setName('rankEmpty'));
    const medal = [C.yellow, 0xc9c9d1, 0xd9905a];
    data.top.forEach((row, i) => {
      const y = ROW_Y + i * ROW_H, fill = row.me ? C.yellow : C.card, fg = row.me ? inkOn(C.yellow) : C.text;
      this.list.add(inkBox(this.add.graphics(), 40, y - 22, DW - 84, 46, fill, { shadow: 3, line: 3 }));
      if (row.rank <= 3) this.list.add(this.add.circle(84, y + 1, 18, medal[row.rank - 1]).setStrokeStyle(3, C.ink));
      this.list.add(text(this, 84, y + 1, String(row.rank), row.rank >= 100 ? 18 : 24, row.rank <= 3 ? inkOn(medal[row.rank - 1]) : fg));
      const nick = text(this, 124, y + 1, row.nick, 22, fg, { origin: [0, 0.5], font: BODY, bold: true, maxW: 380 });
      this.list.add(nick);
      const title = row.me ? myTitle() : '';
      if (title) this.list.add(titleTag(this, 124 + Math.min(nick.displayWidth, 260) + 12, y, title));
      this.list.add(text(this, DW - 66, y + 1, fmt(row.score), 26, fg, { origin: [1, 0.5] }));
    });
    // 내 순위 (위 목록에 없어도 보이게)
    const y = 1100;
    this.list.add(inkBox(this.add.graphics(), 40, y - 34, DW - 84, 68, C.card, { shadow: 4, line: 3 }));
    const mine = data.me
      ? t('rank.yourRank', { r: fmt(data.me.rank), n: fmt(data.me.total) })
      : t('rank.noScore');
    this.list.add(text(this, 64, y, mine, 24, C.text, { origin: [0, 0.5], maxW: data.me ? 420 : 600 }).setName('rankMine'));
    if (data.me) this.list.add(text(this, DW - 66, y, fmt(data.me.best), 30, C.redS, { origin: [1, 0.5] }));
  }

  // 이름 바꾸기 창. 휴대폰 키보드가 올라오면 기기마다 웹뷰 크기·위치가 제각각 바뀌어서 게임 화면 위에 겹친 입력칸이 깨졌다.
  // 그래서 입력하는 동안은 게임 화면을 가리는 HTML 화면을 따로 띄우고(입력칸은 위쪽, 키보드에 안 가림),
  // 게임 영역은 지금 크기로 고정해 두었다가 키보드가 다 내려간 뒤에 푼다
  private changeNick(nameText: Phaser.GameObjects.Text) {
    const gameEl = document.getElementById('game');
    const prevStyle = gameEl?.style.cssText ?? '';
    const openH = window.innerHeight; // 키보드가 올라오기 전 창 높이
    if (gameEl) {
      const gr = gameEl.getBoundingClientRect();
      Object.assign(gameEl.style, { width: `${gr.width}px`, height: `${gr.height}px`, bottom: 'auto' });
    }
    const L = lang(), display = L.display, weight = L.weight || 'normal';
    const body = 'system-ui, -apple-system, "Segoe UI", Roboto, "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans", sans-serif';
    const ink = hex(C.ink);
    const el = (tag: string, css: string, txt = '') => { const e = document.createElement(tag); e.style.cssText = css; if (txt) e.textContent = txt; return e; };
    const overlay = el('div', `position:fixed;inset:0;z-index:20;background:${hex(C.paper)};display:flex;justify-content:center;align-items:flex-start;`
      + 'padding:calc(env(safe-area-inset-top) + 28px) 16px 16px;box-sizing:border-box;overflow:auto;touch-action:auto;-webkit-user-select:text;user-select:text');
    overlay.id = 'nick-overlay';
    overlay.dir = L.rtl ? 'rtl' : 'ltr';
    const card = el('div', `width:100%;max-width:440px;background:${hex(C.card)};border:4px solid ${ink};border-radius:14px;box-shadow:7px 7px 0 ${ink};`
      + 'padding:22px 20px 20px;box-sizing:border-box;text-align:center');
    card.append(
      el('div', `font:${weight} 30px ${display};color:${C.text};margin-bottom:6px`, t('nick.title')),
      el('div', `font:700 14px ${body};color:${C.dim};margin-bottom:16px`, t('nick.hint')),
    );
    const input = document.createElement('input');
    input.id = 'nick-input';
    input.maxLength = 16;
    input.value = profile.nick;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.enterKeyHint = 'done';
    // 글자 16px 이상: 작으면 iOS 가 입력칸을 확대한다
    input.style.cssText = `width:100%;box-sizing:border-box;height:52px;padding:0 12px;border:3px solid ${ink};border-radius:10px;background:#fff;`
      + `color:#1f1d1a;font:700 20px ${body};text-align:center;outline:none;-webkit-user-select:text;user-select:text`;
    const err = el('div', `min-height:20px;margin:10px 0 6px;font:700 14px ${body};color:${C.redS}`);
    err.id = 'nick-error';
    const btn = (label: string, fill: number, id: string) => {
      const b = el('button', `flex:1;height:54px;border:3px solid ${ink};border-radius:10px;background:${hex(fill)};color:${inkOn(fill)};`
        + `box-shadow:4px 4px 0 ${ink};font:${weight} 22px ${display};cursor:pointer;touch-action:manipulation`, label);
      b.id = id;
      return b;
    };
    const cancelBtn = btn(t('nick.cancel'), C.card, 'nick-cancel');
    const saveBtn = btn(t('nick.save'), C.red, 'nick-save');
    const row = el('div', 'display:flex;gap:14px;margin-top:4px');
    row.append(cancelBtn, saveBtn);
    card.append(input, err, row);
    overlay.append(card);
    document.body.appendChild(overlay);
    setTimeout(() => { input.focus(); input.select(); }, 50);

    // 고정을 풀 때: 키보드가 아직 내려가는 중이면(창이 아직 낮으면) 그 낮은 크기로 화면을 다시 짜서 깨진다.
    // 창 높이가 원래대로 돌아온 뒤에 푼다. 화면을 돌리면 원래 높이와 비교할 수 없으므로 바로 푼다
    const release = () => {
      window.removeEventListener('resize', unfreeze);
      window.removeEventListener('orientationchange', release);
      if (gameEl) gameEl.style.cssText = prevStyle;
      window.scrollTo(0, 0); // iOS 가 입력칸을 보이려고 밀어 올린 화면을 되돌린다
    };
    const unfreeze = () => { if (window.innerHeight >= openH - 40) release(); };
    let busy = false;
    const close = () => {
      input.blur(); // 키보드를 내린다
      overlay.remove();
      window.addEventListener('resize', unfreeze);
      window.addEventListener('orientationchange', release);
      unfreeze();
    };
    const submit = async () => {
      if (busy) return;
      const v = input.value.trim();
      if (v === profile.nick) { close(); return; }
      busy = true;
      err.textContent = '';
      const res = await setNick(v);
      busy = false;
      if (!overlay.isConnected) return;
      if (res === 'ok') {
        close();
        nameText.setText(t('rank.nick', { n: profile.nick }) + (myTitle() ? `  [${myTitle()}]` : ''));
        this.fetchBoard();
      } else err.textContent = t(res === 'bad' ? 'nick.bad' : res === 'taken' ? 'nick.taken' : 'rank.offline');
    };
    // 한글 등 조합 중의 Enter 는 글자 확정이므로 무시한다
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') { audio.ui('back'); close(); }
    });
    cancelBtn.addEventListener('click', () => { audio.ui('back'); close(); });
    saveBtn.addEventListener('click', () => { audio.ui('click'); submit(); });
    this.events.once('shutdown', () => { if (overlay.isConnected) close(); });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}

// 칭호 (업적 이름). 지금은 내 줄에만 보인다
function myTitle() {
  const a = ACHIEVEMENTS.find((x) => x.id === profile.title);
  return a && profile.achievements[a.id] ? achName(a) : '';
}

function titleTag(scene: Phaser.Scene, x: number, y: number, s: string) {
  const c = scene.add.container(x, y).setAngle(-4);
  const tt = text(scene, 0, 0, s, 15, '#faf4e6', { origin: [0, 0.5], maxW: 160 });
  c.add([inkBox(scene.add.graphics(), -8, -14, tt.width + 16, 28, 0xd8323f, { r: 4, shadow: 2, line: 2 }), tt]);
  return c;
}

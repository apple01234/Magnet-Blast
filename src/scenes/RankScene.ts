// 온라인 순위표: 일일 도전 · 이번 주 · 역대 · 타임어택(이번 주) 탭
import Phaser from 'phaser';
import { profile } from '../save';
import { todayKey } from '../rng';
import { Backdrop } from '../backdrop';
import { getBoard, myNick, setNick, type Board, type BoardData } from '../ranking';
import { DW, ZOOM, C, BODY, text, button, inkBox, inkOn, fmt, setupView, modal } from '../ui';
import { t } from '../i18n';

const TABS: Board[] = ['daily', 'weekly', 'all', 'time'];
const ROWS = 15, ROW_Y = 270, ROW_H = 52;

export class RankScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private tab: Board = 'weekly';
  private list!: Phaser.GameObjects.Container;
  private req = 0;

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
    const nameText = text(this, 48, 1200, t('rank.nick', { n: myNick() }), 22, C.text, { origin: [0, 0.5], font: BODY, bold: true, maxW: 440 });
    r.add(nameText);
    r.add(button(this, DW - 130, 1200, 200, 66, t('rank.change'), () => this.changeNick(nameText), { color: C.yellow, size: 24 }).setName('nickChange'));
    this.fetchBoard();
  }

  private async fetchBoard() {
    const id = ++this.req;
    this.list.removeAll(true);
    this.list.add(text(this, DW / 2, 600, t('rank.loading'), 28, C.dim));
    let data: BoardData | null = null;
    try { data = await getBoard(this.tab, this.tab === 'daily' ? todayKey() : undefined, ROWS); } catch { /* 아래에서 연결 실패로 표시 */ }
    if (id !== this.req || !this.list.scene) return; // 그 사이 탭을 바꿨거나 화면을 나감
    this.list.removeAll(true);
    if (!data) {
      this.list.add(text(this, DW / 2, 560, t('rank.offline'), 26, C.dim, { font: BODY, bold: true, maxW: 600 }));
      this.list.add(button(this, DW / 2, 650, 240, 72, t('rank.retry'), () => this.fetchBoard(), { color: C.blue, size: 28 }).setName('rankRetry'));
      return;
    }
    if (!data.top.length) this.list.add(text(this, DW / 2, 560, t('rank.empty'), 26, C.dim, { font: BODY, bold: true, maxW: 600 }).setName('rankEmpty'));
    const medal = [C.yellow, 0xc9c9d1, 0xd9905a];
    data.top.forEach((row, i) => {
      const y = ROW_Y + i * ROW_H, fill = row.me ? C.yellow : C.card, fg = row.me ? inkOn(C.yellow) : C.text;
      this.list.add(inkBox(this.add.graphics(), 40, y - 22, DW - 84, 46, fill, { shadow: 3, line: 3 }));
      if (row.rank <= 3) this.list.add(this.add.circle(84, y + 1, 18, medal[row.rank - 1]).setStrokeStyle(3, C.ink));
      this.list.add(text(this, 84, y + 1, String(row.rank), row.rank >= 100 ? 18 : 24, row.rank <= 3 ? inkOn(medal[row.rank - 1]) : fg));
      this.list.add(text(this, 124, y + 1, row.nick, 22, fg, { origin: [0, 0.5], font: BODY, bold: true, maxW: 380 }));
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

  // 이름 바꾸기 창. 글자 입력은 Phaser 에 없어서 HTML 입력칸을 창 위에 겹쳐 놓는다
  private changeNick(nameText: Phaser.GameObjects.Text) {
    const W = 560, H = 420;
    // 키보드가 올라오면 창 높이가 줄어 게임 화면 전체가 다시 배치되며 깨진다.
    // 입력하는 동안은 게임 영역 크기를 지금 픽셀 값으로 고정하고, 창은 키보드에 가리지 않게 위쪽에 띄운다
    const gameEl = document.getElementById('game');
    const prevStyle = gameEl?.style.cssText ?? '';
    const openH = window.innerHeight; // 키보드가 올라오기 전 창 높이
    if (gameEl) {
      const gr = gameEl.getBoundingClientRect();
      Object.assign(gameEl.style, { width: `${gr.width}px`, height: `${gr.height}px`, bottom: 'auto' });
    }
    const m = modal(this, W, H, 200);
    m.layer.setName('nickModal');
    const b = m.box;
    const vh = this.scale.height / ZOOM;
    b.y = Math.min(vh / 2, Math.max(H / 2 + 24, vh * 0.3));
    b.add(text(this, 0, -H / 2 + 60, t('nick.title'), 40, C.text, { maxW: W - 60 }));
    b.add(text(this, 0, -H / 2 + 112, t('nick.hint'), 18, C.dim, { font: BODY, bold: true, maxW: W - 60 }));
    b.add(inkBox(this.add.graphics(), -220, -44, 440, 72, 0xffffff, { shadow: 0, line: 3 }));
    const err = text(this, 0, 62, '', 18, C.redS, { font: BODY, bold: true, maxW: W - 60 });
    b.add(err);

    const input = document.createElement('input');
    input.id = 'nick-input';
    input.maxLength = 16;
    input.value = profile.nick;
    input.autocomplete = 'off';
    input.spellcheck = false;
    Object.assign(input.style, {
      position: 'fixed', zIndex: '10', border: 'none', outline: 'none', background: 'transparent', textAlign: 'center',
      font: `700 20px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`, color: '#1f1d1a', userSelect: 'text', webkitUserSelect: 'text',
    });
    document.body.appendChild(input);
    // 창 안 입력칸 자리에 맞춰 놓는다
    const place = () => {
      const rect = this.game.canvas.getBoundingClientRect();
      const k = (rect.width / this.scale.width) * ZOOM;
      Object.assign(input.style, {
        left: `${rect.left + (b.x - 210) * k}px`, top: `${rect.top + (b.y - 40) * k}px`,
        width: `${420 * k}px`, height: `${64 * k}px`, fontSize: `${Math.round(28 * k)}px`,
      });
    };
    place();
    window.addEventListener('resize', place);
    setTimeout(() => { input.focus(); input.select(); }, 50);

    let busy = false;
    // 고정을 풀 때: 키보드가 아직 내려가는 중이면(창이 아직 낮으면) 그 낮은 크기로 화면을 다시 짜서 깨진다.
    // 창 높이가 원래대로 돌아온 뒤에 푼다
    const unfreeze = () => {
      if (window.innerHeight < openH - 40) return;
      window.removeEventListener('resize', unfreeze);
      window.removeEventListener('orientationchange', release);
      if (gameEl) gameEl.style.cssText = prevStyle;
      window.scrollTo(0, 0); // iOS 가 입력칸을 보이려고 밀어 올린 화면을 되돌린다
    };
    // 화면을 돌리면 원래 높이와 비교할 수 없으므로 바로 푼다
    const release = () => { window.removeEventListener('resize', unfreeze); window.removeEventListener('orientationchange', release); if (gameEl) gameEl.style.cssText = prevStyle; };
    const close = () => {
      window.removeEventListener('resize', place);
      input.blur(); // 키보드를 내린다
      input.remove();
      m.close();
      window.addEventListener('resize', unfreeze);
      window.addEventListener('orientationchange', release);
      unfreeze();
    };
    const submit = async () => {
      if (busy) return;
      const v = input.value.trim();
      if (v === profile.nick) { close(); return; }
      busy = true;
      err.setText('');
      const res = await setNick(v);
      busy = false;
      if (!m.layer.scene) return;
      if (res === 'ok') {
        close();
        nameText.setText(t('rank.nick', { n: profile.nick }));
        this.fetchBoard();
      } else err.setText(t(res === 'bad' ? 'nick.bad' : res === 'taken' ? 'nick.taken' : 'rank.offline'));
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') close(); });
    b.add(button(this, -120, H / 2 - 70, 210, 76, t('nick.cancel'), close, { color: C.card, size: 26, sound: 'back' }).setName('nickCancel'));
    b.add(button(this, 120, H / 2 - 70, 210, 76, t('nick.save'), submit, { color: C.red, size: 28 }).setName('nickSave'));
    this.events.once('shutdown', () => { if (input.isConnected) close(); });
  }

  update(_t: number, dt: number) { this.backdrop.update(dt); }
}

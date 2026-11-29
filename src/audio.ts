// 소리와 진동. 음정이 바뀌는 소리는 Web Audio 로 직접 만들고 나머지는 샘플
import Phaser from 'phaser';
import { Capacitor } from '@capacitor/core';
import { profile } from './save';
import { skinById } from './skins';
import { lang } from './i18n';
import type { SoundName } from './logic';

export const SAMPLE_KEYS = [
  'ui_click', 'ui_back', 'ui_toggle', 'ui_error', 'ui_buy', 'drop', 'crush', 'shatter', 'snap', 'card_use', 'card_get', 'coin',
  'jingle_achieve', 'jingle_best', 'jingle_over', 'jingle_reward', 'joker_laugh',
] as const;
export type SampleKey = typeof SAMPLE_KEYS[number];
// 배경음악은 스킨마다 타이틀용·게임용 두 곡. 파일 이름은 bgm_<스킨>_<title|game>.mp3
// 언어별 노래가 있는 스킨(퐁크)은 두 자리 모두 지금 언어의 노래: bgm_<스킨>_<언어>.mp3
export type BgmKind = 'title' | 'game';
export const bgmKey = (skinId: string, kind: BgmKind) => {
  const skin = skinById(skinId);
  const locale = lang();
  return `bgm_${skin.id}_${skin.langMusic ? (locale.musicCode ?? locale.code) : kind}`;
};
const bgmUrl = (key: string) => `assets/audio/${key}.mp3`;
// 스킨마다 음색이 다르다. 합성음은 파형·음 높이·음계를, 샘플은 재생 속도를 바꾼다
const voice = () => skinById(profile.skin).voice;
const MAJOR = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];
const MINOR = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
const PENTA = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5]; // 솔라도레미 (수묵 스킨)

// Web Audio 합성 (음정·리듬이 바뀌는 소리)
let appHidden = false; // 앱이 뒤로 가 있는 동안에는 소리를 되살리지 않는다
let appBlurred = false; // 창이 포커스를 잃은 동안(Alt+Tab 등)도 마찬가지
let adOn = false; // 전면·보상형 광고가 떠 있는 동안 (광고 창이 반투명이라 앱이 뒤로 간 것으로 잡히지 않는다)
const away = () => appHidden || appBlurred || adOn;

// 오디오 출력은 하나만 쓴다: Phaser(샘플·배경음악)와 합성음이 같은 컨텍스트를 쓰고, 마지막에 리미터를 거친다.
// 휴대폰에서 컨텍스트가 둘이면 출력 스트림도 둘이라, 화면이 바쁠 때 버퍼가 비어 소리가 지지직 깨졌다.
// latencyHint 'balanced' 는 기본값(interactive)보다 버퍼가 커서 이런 끊김이 줄어든다 (지연은 수십 ms 늘어남)
let shared: AudioContext | null = null;
let bus: AudioNode | null = null; // 리미터 입력
export function audioContext(): AudioContext | undefined {
  if (!shared) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return undefined;
    try { shared = new AC({ latencyHint: 'balanced' }); } catch { shared = new AC(); }
    // 여러 소리가 한꺼번에 겹쳐도 0 dBFS 를 넘어 찌그러지지 않게 막는 리미터. 평소 소리에는 걸리지 않는다
    const lim = shared.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15;
    lim.connect(shared.destination);
    bus = lim;
  }
  return shared;
}

const synth = (() => {
  let ac: AudioContext | null = null, master: GainNode | null = null, shaper: WaveShaperNode | null = null, noiseBuf: AudioBuffer | null = null, lastTick = 0;
  // 퐁크 스킨의 찌그러뜨린 소리 (tanh 클리핑)
  const DRIVE = new Float32Array(1024).map((_, i) => Math.tanh(((i / 1023) * 2 - 1) * 4));
  function ensure() {
    if (!ac) {
      const c = audioContext();
      if (!c) return null;
      ac = c;
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 5;
      master = ac.createGain();
      shaper = ac.createWaveShaper(); // 곡선이 없으면 그대로 통과한다
      master.connect(shaper);
      shaper.connect(comp);
      comp.connect(bus!);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended' && !away()) ac.resume();
    return ac;
  }
  const ready = () => {
    if (!ac || ac.state !== 'running' || !master) return false;
    const drive = !!voice().drive;
    master.gain.value = (drive ? 0.42 : 0.55) * profile.settings.sfx;
    if (shaper && !!shaper.curve !== drive) shaper.curve = drive ? DRIVE : null;
    return profile.settings.sfx > 0;
  };
  function tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const v = voice();
    f0 *= v.pitch; f1 *= v.pitch;
    // 보석 스킨: 배음이 어긋난 맑은 종소리를 살짝 겹친다
    if (v.bell && vol > 0.06) toneRaw('sine', f0 * 2.76, f1 * 2.76, dur * 1.6, vol * 0.3, delay);
    // 심해 유리: 늦게 올라오는 짧은 기포음
    if (v.underwater && vol > 0.06) toneRaw('sine', f0 * 0.65, f0 * 1.3, dur * 0.65, vol * 0.5, delay + 0.025);
    // 퐁크 스킨: 808 카우벨처럼 5도 남짓 위의 사각파를 겹친다
    if (v.cowbell && vol > 0.06) toneRaw('square', f0 * 1.48, f1 * 1.48, dur * 0.85, vol * 0.5, delay);
    if (v.overtone && vol > 0.06) {
      const { wave, ratio, durationScale, gain } = v.overtone;
      toneRaw(wave, f0 * ratio, f1 * ratio, dur * durationScale, vol * gain, delay);
    }
    toneRaw(type, f0, f1, dur, vol, delay);
  }
  function toneRaw(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay: number) {
    const t = ac!.currentTime + delay;
    const o = ac!.createOscillator(), g = ac!.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master!);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur: number, vol: number, cutoff: number, delay = 0) {
    const t = ac!.currentTime + delay;
    const src = ac!.createBufferSource(), f = ac!.createBiquadFilter(), g = ac!.createGain();
    src.buffer = noiseBuf;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(master!);
    src.start(t); src.stop(t + dur + 0.02);
  }
  const lead = () => voice().wave; // 음이 있는 소리에 쓰는 파형
  // 퐁크 스킨: 길게 꺼지는 808 저음
  const sub = (dur: number, vol: number) => { if (voice().drive) toneRaw('sine', 62, 38, dur, vol, 0); };
  return {
    unlock: ensure,
    context: () => ac,
    pick() { if (ready()) tone(lead(), 520, 780, 0.07, 0.12); },
    drop() { if (ready()) tone('sine', 330, 160, 0.1, 0.16); },
    back() { if (ready()) tone(lead(), 420, 260, 0.08, 0.1); },
    tick() {
      if (!ready()) return;
      const now = performance.now();
      if (now - lastTick < 34) return;
      lastTick = now;
      tone('square', 2100, 1900, 0.022, 0.05);
    },
    snap() { if (ready()) { tone('square', 1500, 2600, 0.05, 0.1); noise(0.04, 0.12, 6000, 0.02); } },
    boom() { if (ready()) { noise(0.6, 0.25, 2600); tone('sine', 130, 38, 0.55, 0.3); tone('sawtooth', 70, 30, 0.4, 0.09); sub(1.1, 0.28); } },
    push() { if (ready()) noise(0.14, 0.18, 1100); },
    shatter() { if (ready()) tone(lead(), 1500, 260, 0.18, 0.1); },
    chime(lines: number, comboN: number) {
      if (!ready()) return;
      const v = voice(), sc = v.pentatonic ? PENTA : v.minor ? MINOR : MAJOR;
      const k = Math.min(sc.length - 3, Math.max(0, comboN - 1));
      for (let i = 0; i < Math.min(3, lines + 1); i++) tone(lead(), sc[k + i], sc[k + i], 0.32, 0.14, i * 0.07);
    },
    pluck(i: number) { if (ready()) { const n = Math.min(i, 24), semi = voice().pentatonic ? Math.min(24, Math.floor(n / 5) * 12 + [0, 2, 4, 7, 9][n % 5]) : n, f = 392 * Math.pow(2, semi / 12); tone(lead(), f, f * 1.01, 0.09, 0.09); tone('square', f * 2, f * 2, 0.03, 0.025); } },
    count(i: number) { if (ready()) tone('square', 880 + i * 70, 880 + i * 70, 0.02, 0.03); },
    slam(m: number) { if (ready()) { tone('sawtooth', 110 + Math.min(m, 8) * 25, 55, 0.18, 0.18); noise(0.08, 0.2, 3000); } },
    land() { if (ready()) { tone('sine', 180, 70, 0.12, 0.25); noise(0.05, 0.12, 900); sub(0.35, 0.3); } },
    over() { if (ready()) { tone('sawtooth', 330, 110, 0.9, 0.12); } },
  };
})();

function fadeOutAndDestroy(snd: Phaser.Sound.WebAudioSound, ms = 400) {
  const from = snd.volume, t0 = performance.now();
  const timer = setInterval(() => {
    const k = (performance.now() - t0) / ms;
    if (k >= 1) { clearInterval(timer); snd.stop(); snd.destroy(); return; }
    snd.setVolume(from * (1 - k));
  }, 30);
}

// 공개 API
let game: Phaser.Game | null = null;
const guarded = new WeakSet<BaseAudioContext>();
let bgm: Phaser.Sound.BaseSound | null = null;
let bgmNow: string | null = null;
let kindNow: BgmKind | null = null;
const fetching = new Set<string>();
let lastBoom = 0;
const lastSample = new Map<string, number>();
let underwaterFilter: BiquadFilterNode | null = null;

// 아직 안 받은 곡은 내려받아 디코드한다. 씬 로더를 쓰지 않아서 씬이 바뀌어도 끊기지 않는다
function fetchBgm(key: string) {
  const sm = game!.sound as Phaser.Sound.WebAudioSoundManager;
  if (fetching.has(key) || typeof sm.decodeAudio !== 'function') return;
  fetching.add(key);
  const done = (k: string) => {
    if (k !== key) return;
    sm.off(Phaser.Sound.Events.DECODED, done);
    fetching.delete(key);
    if (bgmNow === key) { bgmNow = null; audio.musicKey(key); }
  };
  sm.on(Phaser.Sound.Events.DECODED, done);
  fetch(bgmUrl(key)).then((r) => r.arrayBuffer()).then((buf) => sm.decodeAudio(key, buf))
    .catch(() => { sm.off(Phaser.Sound.Events.DECODED, done); fetching.delete(key); });
}

export const audio = {
  init(g: Phaser.Game) {
    game = g;
    // Phaser 의 출력도 리미터를 거치게 다시 잇는다 (원래는 바로 스피커로 감)
    const pm = (g.sound as Phaser.Sound.WebAudioSoundManager).masterVolumeNode;
    if (pm && bus && pm.context === shared) { pm.disconnect(); pm.connect(bus); }
    // Phaser 는 창 포커스만 있으면 매 프레임 자기 컨텍스트를 다시 켠다 (onFocus). 앱이 뒤로 가 있는 동안에는 막는다
    const sm = g.sound as unknown as { onFocus?: () => void };
    const onFocus = sm.onFocus;
    if (onFocus) sm.onFocus = function (this: unknown) { if (!away()) onFocus.call(this); };
    // 화면이 다시 보이면 Phaser 는 0.1초 뒤 무조건 컨텍스트를 다시 켠다. 그때도 창이 비어 있으면 켜지 않는다
    const wsm = g.sound as Phaser.Sound.WebAudioSoundManager & { onGameVisible?: () => void };
    if (wsm.onGameVisible) {
      g.events.off(Phaser.Core.Events.VISIBLE, wsm.onGameVisible, wsm);
      g.events.on(Phaser.Core.Events.VISIBLE, () => setTimeout(() => {
        const c = wsm.context;
        if (c && !away()) { c.suspend(); c.resume(); }
      }, 100));
    }
    const unlock = () => synth.unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    // 탭을 바꾸거나 앱이 백그라운드로 가면 소리를 전부 멈춘다.
    // Phaser 는 창 포커스만 보고 자기 컨텍스트만 멈추고, 앱 웹뷰에서는 visibilitychange 가 안 오기도 해서 둘 다 직접 처리한다
    document.addEventListener('visibilitychange', () => this.background(document.hidden));
    // 창 포커스: Phaser 는 자기 컨텍스트만 멈추고 합성음은 계속 나서, 둘을 같이 멈추고 같이 켠다
    g.events.on(Phaser.Core.Events.BLUR, () => { appBlurred = true; this.sync(); });
    g.events.on(Phaser.Core.Events.FOCUS, () => { appBlurred = false; this.sync(); });
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => this.background(!isActive))).catch(() => {});
    }
  },
  background(hidden: boolean) {
    appHidden = hidden;
    this.sync();
  },
  adBreak(on: boolean) {
    adOn = on;
    this.sync();
  },
  sync() {
    const off = away();
    const ctxs = [(game?.sound as Phaser.Sound.WebAudioSoundManager | undefined)?.context, synth.context()];
    for (const c of ctxs) {
      if (!c) continue;
      // 먼저 보낸 resume() 이 suspend() 보다 늦게 끝나 다시 켜지는 경우가 있다. 비어 있는 동안 켜지면 바로 다시 멈춘다
      if (!guarded.has(c)) {
        guarded.add(c);
        c.addEventListener('statechange', () => { if (away() && c.state === 'running') c.suspend().catch(() => {}); });
      }
      // 이미 멈춰 있어도 다시 멈춘다: 진행 중이던 resume() 이 뒤늦게 켜는 것을 막으려고 (요청은 순서대로 처리된다)
      if (off) { if (c.state !== 'closed') c.suspend().catch(() => {}); }
      else if (c.state === 'suspended') c.resume().catch(() => {});
    }
  },
  // 테스트용: [Phaser 컨텍스트, 합성음 컨텍스트] 상태
  states: () => [(game?.sound as Phaser.Sound.WebAudioSoundManager | undefined)?.context?.state ?? null, synth.context()?.state ?? null],
  sample(key: SampleKey, vol = 1, rate = 1) {
    if (!game || profile.settings.sfx <= 0 || game.sound.locked) return;
    const { audioSprite, voice: v } = skinById(profile.skin);
    const spriteReady = audioSprite && game.cache.audio.exists(audioSprite) && game.cache.json.exists(audioSprite);
    if (!spriteReady && !game.cache.audio.exists(key)) return;
    // 컨텍스트가 멈춘 동안 틀면 시작 시각이 멈춘 채로 쌓였다가, 다시 켜질 때 한꺼번에 터진다
    const sm = game.sound as Phaser.Sound.WebAudioSoundManager;
    if (sm.context?.state !== 'running') return;
    // 같은 샘플이 0.04초 안에 또 오면 건너뛴다: 한 프레임에 여러 번 겹치면 소리만 커지고 깨진다
    const now = performance.now();
    if (now - (lastSample.get(key) ?? -1e9) < 40) return;
    lastSample.set(key, now);
    const config = { volume: vol * profile.settings.sfx, rate: rate * v.rate };
    if (spriteReady) { sm.playAudioSprite(audioSprite, key, config); return; }
    if (!v.underwater) { sm.play(key, config); return; }
    if (!underwaterFilter) {
      underwaterFilter = sm.context.createBiquadFilter();
      underwaterFilter.type = 'lowpass';
      underwaterFilter.frequency.value = 1150;
      underwaterFilter.connect(sm.destination);
    }
    const snd = sm.add(key) as Phaser.Sound.WebAudioSound;
    const output = snd.pannerNode ?? snd.spatialNode ?? snd.volumeNode;
    output.disconnect(sm.destination);
    output.connect(underwaterFilter);
    snd.once(Phaser.Sound.Events.COMPLETE, () => snd.destroy());
    if (!snd.play(config)) snd.destroy();
  },
  // 게임 로직이 요청하는 소리
  play(name: SoundName, a = 0, b = 0) {
    switch (name) {
      case 'pick': return synth.pick();
      case 'drop': synth.drop(); return this.sample('drop', 0.7);
      case 'back': return synth.back();
      case 'tick': return synth.tick();
      case 'snap': synth.snap(); return this.sample('snap', 0.55);
      case 'boom': {
        // 연쇄 폭발이 한꺼번에 터지면 소리가 겹쳐 커지므로, 0.12초 안에 또 오면 한 번만 낸다
        const now = performance.now();
        if (now - lastBoom < 120) return;
        lastBoom = now;
        synth.boom();
        return this.sample('crush', 0.45, 0.9 + Math.random() * 0.2);
      }
      case 'push': return synth.push();
      case 'shatter': synth.shatter(); return this.sample('shatter', 0.8, 0.95 + Math.random() * 0.15);
      case 'chime': return synth.chime(a, b);
      case 'card': return this.sample('card_get', 0.6);
      case 'pluck': return synth.pluck(a);
      case 'land': return synth.land();
      case 'whoosh': return this.sample('card_use', 0.6);
      case 'laugh': return this.sample('joker_laugh', 0.78);
      case 'over': synth.over(); return this.sample('jingle_over', 0.8);
    }
  },
  count: (i: number) => synth.count(i),
  slam: (m: number) => synth.slam(m),
  ui(kind: 'click' | 'back' | 'toggle' | 'error' | 'buy' = 'click') { this.sample(`ui_${kind}` as SampleKey, 0.8); },
  // 지금 스킨의 타이틀/게임 곡을 튼다. 스킨을 바꾼 뒤 다시 부르면 그 스킨 곡으로 넘어간다
  // 언어를 바꾼 뒤 다시 불러도 그 언어 노래로 넘어간다 (언어별 노래가 있는 스킨일 때)
  music(kind: BgmKind | null) { kindNow = kind; this.musicKey(kind && bgmKey(profile.skin, kind)); },
  musicKind(): BgmKind | null { return bgmNow ? kindNow : null; },
  musicKey(key: string | null) {
    if (!game || bgmNow === key) return;
    const prev = bgm;
    bgmNow = key;
    bgm = null;
    // 페이드는 씬과 상관없이 돌린다. 씬 트윈에 걸면 씬이 닫힐 때 같이 취소돼 이전 곡이 계속 남는다
    if (prev) fadeOutAndDestroy(prev as Phaser.Sound.WebAudioSound);
    if (!key) return;
    if (!game.cache.audio.exists(key)) { fetchBgm(key); return; }
    bgm = game.sound.add(key, { loop: true, volume: 0.45 * profile.settings.bgm });
    bgm.play();
  },
  updateVolumes() {
    if (bgm) (bgm as Phaser.Sound.WebAudioSound).setVolume(0.45 * profile.settings.bgm);
  },
  buzz(heavy = false) {
    if (!profile.settings.vibrate) return;
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/haptics').then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: heavy ? ImpactStyle.Heavy : ImpactStyle.Medium })).catch(() => {});
      return;
    }
    try { if (navigator.vibrate) navigator.vibrate(heavy ? [100, 50, 100] : 40); } catch { /* 진동 미지원 */ }
  },
};

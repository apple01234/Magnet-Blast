// ElevenLabs 로 효과음·배경음악을 만들어 public/assets/audio 에 넣는다 (빌드 전에 한 번 돌리는 도구)
// 키는 환경 변수 ELEVENLABS_API_KEY 에서 읽는다. 코드나 파일에 키를 적지 말 것
//
//   node scripts/elevenlabs-audio.mjs              없는 파일만 만든다
//   node scripts/elevenlabs-audio.mjs --only coin  이름에 coin 이 들어간 것만
//   node scripts/elevenlabs-audio.mjs --force      있어도 다시 만든다 (크레딧이 다시 든다)
//
// 원본은 assets-src/elevenlabs/ 에(용량이 커서 git 에는 안 올림), 게임용으로 다듬은 파일은 public/assets/audio/ 에 저장한다.
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { SFX, MUSIC } from './elevenlabs-prompts.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const RAW = path.join(ROOT, 'assets-src/elevenlabs');
const OUT = path.join(ROOT, 'public/assets/audio');
const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;

fs.mkdirSync(RAW, { recursive: true });
// 클라이언트는 실제로 만들 때만 연다 (원본이 이미 있으면 키 없이 다듬기만 할 수 있다)
let client = null;
function api() {
  if (!client) {
    if (!process.env.ELEVENLABS_API_KEY) {
      console.error('ELEVENLABS_API_KEY 가 없습니다. 환경 변수로 넣고 다시 실행하세요.');
      process.exit(1);
    }
    client = new ElevenLabsClient();
  }
  return client;
}

async function save(audio, file) {
  const chunks = [];
  for await (const c of Readable.from(audio)) chunks.push(Buffer.from(c));
  fs.writeFileSync(file, Buffer.concat(chunks));
}
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const credits = async () => (await api().user.subscription.get()).characterCount;

// 음량 기준: 효과음 -18 LUFS, 음악 -16 LUFS, 둘 다 실제 피크(true peak) -1 dBTP 이하
const TARGET = { sfx: -18, music: -16 };
const MAX_TP = -1;
// 리미터로 깎는 양의 상한. 짧고 날카로운 클릭은 기준까지 올리면 소리가 뭉개지므로, 이 이상은 올리지 않고 조금 작게 둔다
const MAX_LIMIT = 6;
// 통합 음량(I), 실제 피크(TP), 샘플 피크(SP) 측정. 짧은 효과음은 뒤에 무음을 붙여 재야 값이 나온다(무음은 게이트로 빠진다)
function measure(file, pre = '') {
  const log = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af',
    `${pre ? pre + ',' : ''}volumedetect,apad=pad_dur=2,ebur128=peak=true`, '-f', 'null', '-']).stderr.toString();
  const last = (re) => parseFloat([...log.matchAll(re)].pop()?.[1] ?? 'NaN');
  return { I: last(/I:\s+(-?[\d.]+) LUFS/g), TP: last(/Peak:\s+(-?[\d.]+) dBFS/g), SP: last(/max_volume: (-?[\d.]+) dB/g) };
}
const db = (x) => 10 ** (x / 20);

const jobs = [
  ...SFX.map((s) => ({ ...s, kind: 'sfx' })),
  ...MUSIC.map((m) => ({ ...m, kind: 'music' })),
].filter((j) => !only || j.key.includes(only));

let used0 = null;
for (const j of jobs) {
  const raw = path.join(RAW, `${j.key}.mp3`);
  const out = path.join(OUT, `${j.key}.mp3`);
  if (!force && !fs.existsSync(raw) && fs.existsSync(out)) {
    // 원본은 저장소에 없고(용량) 게임용 파일만 있는 경우: 다시 만들지 않는다
    console.log(`건너뜀 ${j.key} (게임용 파일 있음)`);
    continue;
  }
  if (!force && fs.existsSync(raw)) {
    console.log(`건너뜀 ${j.key} (이미 있음)`);
  } else {
    console.log(`만드는 중 ${j.key} …`);
    used0 ??= await credits();
    try {
    if (j.kind === 'sfx') {
      await save(await api().textToSoundEffects.convert({
        text: j.prompt, modelId: 'eleven_text_to_sound_v3', durationSeconds: j.seconds, promptInfluence: j.influence ?? 0.6,
        outputFormat: 'mp3_44100_128',
      }), raw);
    } else {
      await save(await api().music.compose({
        prompt: j.prompt, musicLengthMs: j.seconds * 1000, modelId: 'music_v2_5', forceInstrumental: true,
      }), raw);
    }
    } catch (e) {
      // 한 번 실패하면 멈춘다 (같은 이유로 계속 실패하며 요청만 쌓이지 않게)
      fs.rmSync(raw, { force: true });
      console.error(`실패 ${j.key}: ${e?.body?.detail?.message || e.message}`);
      process.exit(1);
    }
    const now = await credits();
    console.log(`  크레딧 ${now - used0} 사용 (누적 ${now})`);
    used0 = now;
  }
  // 게임용으로 다듬기: 모노 44.1kHz 로 바꾸고 음량을 기준에 맞춘다.
  // 효과음은 앞 무음을 자르고, 음악은 끝을 살짝 페이드해 반복 이음매를 부드럽게.
  // 측정 → 증폭 → 리미터 → mp3 → 다시 측정해서 어긋난 만큼 고친다(mp3 로 바꾸면 피크가 조금 올라간다)
  const mono = 'aresample=44100,aformat=channel_layouts=mono';
  let pre;
  if (j.kind === 'sfx') {
    pre = `${mono},silenceremove=start_periods=1:start_threshold=-50dB`;
  } else {
    const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString());
    pre = `${mono},afade=t=in:st=0:d=0.05,afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(2)}:d=1.5`;
  }
  const src = measure(raw, pre);
  if (!Number.isFinite(src.I) || src.I < -45) {
    // 거의 무음으로 나온 경우가 있다. 다듬을 수 없으니 멈추고 다시 만들게 한다
    console.error(`실패 ${j.key}: 원본이 거의 무음입니다 (${src.I} LUFS). --only ${j.key} --force 로 다시 만드세요`);
    process.exit(1);
  }
  const target = TARGET[j.kind];
  let limit = -1.5, res;
  const cap = () => limit - src.SP + MAX_LIMIT; // 리미터는 샘플 피크 기준으로 깎는다
  let gain = Math.min(target - src.I, cap());
  for (let i = 0; i < 5; i++) {
    ffmpeg('-i', raw, '-map', '0:a', '-map_metadata', '-1', '-af',
      `${pre},volume=${gain.toFixed(2)}dB,alimiter=limit=${db(limit).toFixed(4)}:level=false:attack=1:release=${j.kind === 'sfx' ? 8 : 60}`,
      '-b:a', j.kind === 'sfx' ? '96k' : '64k', out);
    res = measure(out);
    const okI = Math.abs(res.I - target) <= 0.3, okTP = res.TP <= MAX_TP;
    if (okI && okTP) break;
    if (!okTP) limit -= res.TP - MAX_TP + 0.2;
    if (!okI) gain = Math.min(gain + target - res.I, cap());
    if (!okI && gain >= cap() && okTP) break;
  }
  console.log(`  ${j.key}: ${src.I.toFixed(1)} → ${res.I.toFixed(1)} LUFS, 피크 ${res.TP.toFixed(1)} dBTP (증폭 ${gain.toFixed(1)} dB, 리미터 ${Math.max(0, src.SP + gain - limit).toFixed(1)} dB)`);
}
console.log('끝');

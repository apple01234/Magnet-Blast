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

if (!process.env.ELEVENLABS_API_KEY) {
  console.error('ELEVENLABS_API_KEY 가 없습니다. 환경 변수로 넣고 다시 실행하세요.');
  process.exit(1);
}
const client = new ElevenLabsClient();
fs.mkdirSync(RAW, { recursive: true });

async function save(audio, file) {
  const chunks = [];
  for await (const c of Readable.from(audio)) chunks.push(Buffer.from(c));
  fs.writeFileSync(file, Buffer.concat(chunks));
}
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const credits = async () => (await client.user.subscription.get()).characterCount;

const jobs = [
  ...SFX.map((s) => ({ ...s, kind: 'sfx' })),
  ...MUSIC.map((m) => ({ ...m, kind: 'music' })),
].filter((j) => !only || j.key.includes(only));

let used0 = await credits();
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
    try {
    if (j.kind === 'sfx') {
      await save(await client.textToSoundEffects.convert({
        text: j.prompt, modelId: 'eleven_text_to_sound_v3', durationSeconds: j.seconds, promptInfluence: j.influence ?? 0.6,
        outputFormat: 'mp3_44100_128',
      }), raw);
    } else {
      await save(await client.music.compose({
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
  // 게임용으로 다듬기: 효과음은 앞 무음 자르고 최고점을 -1 dB 로 (짧은 소리는 LUFS 측정이 부정확하다),
  // 음악은 -16 LUFS 모노 64kbps, 끝을 살짝 페이드해 반복 이음매를 부드럽게
  if (j.kind === 'sfx') {
    const log = spawnSync('ffmpeg', ['-hide_banner', '-i', raw, '-af', 'volumedetect', '-f', 'null', '-']).stderr.toString();
    const peak = parseFloat((/max_volume: (-?[\d.]+) dB/.exec(log) || [])[1] ?? 'NaN');
    if (peak < -40) {
      // 거의 무음으로 나온 경우가 있다. 앞 무음 자르기에서 파일이 비어 버리므로 멈추고 다시 만들게 한다
      console.error(`실패 ${j.key}: 원본이 거의 무음입니다 (최고 ${peak} dB). --only ${j.key} --force 로 다시 만드세요`);
      process.exit(1);
    }
    const gain = Number.isFinite(peak) ? -1 - peak : 0;
    ffmpeg('-i', raw, '-map_metadata', '-1', '-af',
      `silenceremove=start_periods=1:start_threshold=-50dB,volume=${gain.toFixed(2)}dB`, '-ac', '1', '-ar', '44100', '-b:a', '96k', out);
  } else {
    const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString());
    ffmpeg('-i', raw, '-map', '0:a', '-map_metadata', '-1', '-af',
      `loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.05,afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(2)}:d=1.5`,
      '-ac', '1', '-ar', '44100', '-b:a', '64k', out);
  }
}
console.log('끝');

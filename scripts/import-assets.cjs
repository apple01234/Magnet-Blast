// 사용법: node scripts/import-assets.cjs <폴더> [<폴더> ...]
// EmacEArt 팩의 Glb.zip(CosmoKit Planets, Rocks and Stone, Lava Plants)을 압축 해제한 폴더를 넘기면,
// src/three/manifest.js 에 적힌 파일만 찾아 assets/emaceart/ 로 복사하고 available.json 을 만든다.
// assets/emaceart/ 는 .gitignore 대상이다 (EmacEArt 라이선스: 단독 파일 재배포 금지).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'emaceart');

function wanted() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'three', 'manifest.js'), 'utf8');
  return [...new Set([...src.matchAll(/'([a-z]+\/[^']+\.glb)'/g)].map((m) => m[1]))];
}

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.glb')) out.set(e.name, p);
  }
  return out;
}

const dirs = process.argv.slice(2);
if (!dirs.length) {
  console.error('사용법: node scripts/import-assets.cjs <압축 푼 폴더> [...]');
  process.exit(1);
}
const found = new Map();
for (const d of dirs) walk(path.resolve(d), found);

const copied = [];
const missing = [];
for (const rel of wanted()) {
  const src = found.get(path.basename(rel));
  if (!src) { missing.push(rel); continue; }
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied.push(rel);
}
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'available.json'), JSON.stringify(copied, null, 2));
console.log(`복사 ${copied.length}개 → ${path.relative(ROOT, OUT)}`);
if (missing.length) console.log(`없음 ${missing.length}개 (절차적 도형으로 대체):\n  ` + missing.join('\n  '));

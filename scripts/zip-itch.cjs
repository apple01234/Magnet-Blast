// itch.io 업로드용 zip: dist/ 안의 파일을 index.html 이 최상위에 오도록 묶는다 → release/magnet-blast-web.zip
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const out = path.join(root, 'release', 'magnet-blast-web.zip');
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error('dist/index.html 이 없습니다. 먼저 npm run build'); process.exit(1); }
fs.mkdirSync(path.dirname(out), { recursive: true });
if (fs.existsSync(out)) fs.unlinkSync(out);
execFileSync('zip', ['-r', '-q', '-9', out, '.'], { cwd: dist, stdio: 'inherit' });
console.log(`만들었습니다: ${path.relative(root, out)} (${(fs.statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);

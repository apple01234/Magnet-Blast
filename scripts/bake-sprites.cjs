// 사용법: node scripts/bake-sprites.cjs <폴더> [<폴더> ...]
// EmacEArt 팩(CosmoKit Planets, Rocks and Stone)의 Glb.zip을 압축 해제한 폴더를 넘기면,
// 필요한 glb를 찾아 헤드리스 브라우저에서 위에서 내려다본 투명 배경 PNG 스프라이트로 굽는다.
// 결과: assets/emaceart/sprites/<key>.png + sprites.json  (게임은 실행 중 3D를 쓰지 않는다)
// assets/emaceart/ 는 .gitignore 대상이다 (EmacEArt 라이선스: 단독 파일 재배포 금지).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const SPRITES = {
  poleN: 'EA05_Planets_Mars_01a.glb',
  poleS: 'EA05_Planets_Neptune_01a.glb',
  blast: 'EA05_Planets_Sun_01a.glb',
  armor: 'EA05_Planets_Moon_01a.glb',
  gem: 'EA05_Planets_Earth_01c.glb',
  split: 'EA05_Planets_Venus_01a.glb',
  shard: 'EA05_Planets_Venus_01b.glb',
  boss: 'EA05_Planets_Saturn_01a.glb',
  rock0: 'EA03_GT_Rock_Head_01a.glb',
  rock1: 'EA03_GT_Rock_Head_01b.glb',
  rock2: 'EA03_GT_Rock_Head_01c.glb',
};
const SIZE = 256;
const OUT = path.resolve(__dirname, '..', 'assets', 'emaceart', 'sprites');

// 브라우저 쪽 렌더러: 저해상도 LOD·충돌 메시를 숨기고, 최대 축이 지름 2가 되도록 정규화한 뒤
// 위쪽 약간 앞에서(직교 투영) 왼쪽 위 조명으로 렌더링한다. 2D 게임의 음영 방향과 맞춘다.
const PAGE = `<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
"three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script></head><body>
<script type="module">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(${SIZE}, ${SIZE});
r.setClearColor(0x000000, 0);
const loader = new GLTFLoader();
window.bake = async (url) => {
  const g = await loader.loadAsync(url);
  const root = g.scene;
  const drop = [];
  root.traverse((o) => { if (/LOD[1-9]|Collision/i.test(o.name)) drop.push(o); });
  drop.forEach((o) => o.parent && o.parent.remove(o));
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  root.position.sub(box.getCenter(new THREE.Vector3()));
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.scale.setScalar(2 / Math.max(size.x, size.y, size.z));
  const scene = new THREE.Scene();
  scene.add(wrap);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404858, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-4, 8, -3);
  scene.add(sun);
  const cam = new THREE.OrthographicCamera(-1.02, 1.02, 1.02, -1.02, 0.1, 100);
  cam.position.set(0, 10, 2.5);
  cam.lookAt(0, 0, 0);
  r.render(scene, cam);
  return r.domElement.toDataURL('image/png');
};
document.title = 'ready';
</script></body></html>`;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.glb')) out.set(e.name, p);
  }
  return out;
}

(async () => {
  const dirs = process.argv.slice(2);
  if (!dirs.length) {
    console.error('사용법: node scripts/bake-sprites.cjs <압축 푼 폴더> [...]');
    process.exit(1);
  }
  const found = new Map();
  for (const d of dirs) walk(path.resolve(d), found);

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route('http://bake.local/**', (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    if (name === '') return route.fulfill({ contentType: 'text/html', body: PAGE });
    const file = found.get(name);
    return file ? route.fulfill({ contentType: 'model/gltf-binary', body: fs.readFileSync(file) }) : route.fulfill({ status: 404 });
  });
  await page.goto('http://bake.local/');
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });

  fs.mkdirSync(OUT, { recursive: true });
  const baked = [];
  const missing = [];
  for (const [key, file] of Object.entries(SPRITES)) {
    if (!found.has(file)) { missing.push(file); continue; }
    const url = await page.evaluate((f) => window.bake('http://bake.local/' + encodeURIComponent(f)), file);
    fs.writeFileSync(path.join(OUT, key + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    baked.push(key);
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'sprites.json'), JSON.stringify(baked));
  console.log(`스프라이트 ${baked.length}개 → ${path.relative(process.cwd(), OUT)}`);
  if (missing.length) console.log(`없음 ${missing.length}개 (도형으로 대체):\n  ` + missing.join('\n  '));
})();

import * as THREE from 'three';
import * as C from '../config.js';
import { mulberry32 } from '../levels.js';

// 2D 시뮬레이션 좌표(540x960 px)를 XZ 바닥 평면에 올린다. 1 유닛 = 10 px.
const S = 0.1;
const TILT = 0.46;     // 카메라 기울기 (수직 대비 rad)
const ORB_Y = 2.3;     // 오브·조준선 높이 = 기본 코어 중심 높이
const TAU = Math.PI * 2;
const toX = (x) => (x - C.WORLD_W / 2) * S;
const toZ = (y) => (y - C.WORLD_H / 2) * S;
const lerp = (a, b, t) => a + (b - a) * t;
const coreY = (c) => c.r * S + 0.15;

const FALLBACK_COLOR = {
  poleN: 0xd94a4a, poleS: 0x3f7fe0, blast: 0xf2b632, armor: 0x6b6f78,
  gem: 0x4fd18b, split: 0xe8873a, shard: 0xe8a05a, boss: 0xe2c79c,
};
const BOSS_SCALE = 1.25; // 토성 고리 때문에 경계 구가 커서 본체가 작아지는 것을 보정

export class Renderer3D {
  constructor(canvas, models) {
    this.canvas = canvas;
    this.models = models;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b0f14);
    this.scene.fog = new THREE.Fog(0x1b0f14, 220, 420);
    this.camera = new THREE.PerspectiveCamera(24, C.WORLD_W / C.WORLD_H, 1, 900);
    this.basePos = new THREE.Vector3();
    this.raycaster = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ORB_Y);
    this.v = new THREE.Vector3();
    this.v2 = new THREE.Vector3();
    this.ndc = new THREE.Vector2();
    this.color = new THREE.Color();
    this.dummy = new THREE.Object3D();
    this.cache = new Map();

    this.addLights();
    this.addEnvironment();
    this.addBase();
    this.addFx();
    this.views = new Map();
    this.steelRef = null;
    this.switchRef = null;
    this.staticGroup = new THREE.Group();
    this.scene.add(this.staticGroup);
  }

  // ---------- 크기·카메라 ----------
  resize(cssW, cssH) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    this.renderer.setSize(cssW, cssH, false);
    this.camera.aspect = cssW / cssH;
    this.camera.updateProjectionMatrix();
    this.fitCamera();
  }

  // 필드 네 모서리가 화면 안에 들어오는 가장 가까운 거리와 초점 위치를 수치로 찾는다.
  fitCamera() {
    const corners = [[0, 0], [C.WORLD_W, 0], [0, C.WORLD_H], [C.WORLD_W, C.WORLD_H]]
      .map(([x, y]) => new THREE.Vector3(toX(x), 0, toZ(y)));
    const dir = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT));
    const place = (tz, d) => {
      this.camera.position.set(0, 0, tz).addScaledVector(dir, d);
      this.camera.lookAt(0, 0, tz);
      this.camera.updateMatrixWorld();
    };
    const inside = () => corners.every((p) => {
      this.v.copy(p).project(this.camera);
      return Math.abs(this.v.x) <= 0.985 && Math.abs(this.v.y) <= 0.985;
    });
    this.camera.clearViewOffset();
    let best = null;
    for (let tz = -16; tz <= 16; tz += 0.5) {
      let lo = 20, hi = 500;
      for (let i = 0; i < 32; i++) {
        const mid = (lo + hi) / 2;
        place(tz, mid);
        if (inside()) hi = mid; else lo = mid;
      }
      if (!best || hi < best.d - 1e-3) best = { tz, d: hi };
    }
    place(best.tz, best.d);
    this.basePos.copy(this.camera.position);

    // 원근 단축으로 남는 세로 여백을 위쪽으로 보낸다: 렌즈 시프트로 필드 아래 끝(본체 쪽)을
    // 화면 하단에 붙이면, 위쪽에는 필드 너머 용암 배경이 보인다.
    const yb = this.v.set(0, 0, toZ(C.WORLD_H)).project(this.camera).y;
    const H = 1000, Wd = H * this.camera.aspect;
    this.camera.setViewOffset(Wd, H, 0, ((-0.97 - yb) * H) / 2, Wd, H);
  }

  // 화면 좌표 → 시뮬레이션 좌표 (오브 높이 평면과의 교점)
  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.plane, this.v);
    if (!hit) return { x: C.WORLD_W / 2, y: 0 };
    return { x: hit.x / S + C.WORLD_W / 2, y: hit.z / S + C.WORLD_H / 2 };
  }

  // 시뮬레이션 좌표(높이 h 유닛) → HUD 오버레이 좌표(540x960). s = 그 지점에서 1 px 의 화면 배율.
  project(x, y, h, out) {
    this.v.set(toX(x), h, toZ(y)).project(this.camera);
    this.v2.set(toX(x + 10), h, toZ(y)).project(this.camera);
    out.x = (this.v.x + 1) / 2 * C.WORLD_W;
    out.y = (1 - this.v.y) / 2 * C.WORLD_H;
    out.s = Math.abs(this.v2.x - this.v.x) / 2 * C.WORLD_W / 10;
    return out;
  }

  worldToClient(x, y) {
    const p = this.project(x, y, ORB_Y, {});
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + p.x / C.WORLD_W * rect.width, y: rect.top + p.y / C.WORLD_H * rect.height };
  }

  // ---------- 정적 장면 ----------
  addLights() {
    this.scene.add(new THREE.HemisphereLight(0xffe2c8, 0x3a1f2a, 1.15));
    const sun = new THREE.DirectionalLight(0xfff0dd, 2.3);
    sun.position.set(-30, 80, 35);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 200 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
  }

  addEnvironment() {
    const W = C.WORLD_W * S, H = C.WORLD_H * S;
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshStandardMaterial({ color: 0x24161b, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.05;
    outer.receiveShadow = true;
    this.scene.add(outer);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ color: 0x302328, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const pts = [];
    for (let x = 44; x < C.WORLD_W; x += 44) pts.push(toX(x), 0.02, toZ(0), toX(x), 0.02, toZ(C.WORLD_H));
    for (let y = 44; y < C.WORLD_H; y += 44) pts.push(toX(0), 0.02, toZ(y), toX(C.WORLD_W), 0.02, toZ(y));
    const grid = new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }),
    );
    this.scene.add(grid);

    // 오브가 반사되는 좌·우·상단 벽: 빛나는 용암 테두리
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xff6a2b, emissive: 0xff4a10, emissiveIntensity: 1.4 });
    for (const [w, d, x, z] of [[0.5, H, -W / 2 - 0.25, 0], [0.5, H, W / 2 + 0.25, 0], [W + 1, 0.5, 0, -H / 2 - 0.25]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), rimMat);
      m.position.set(x, 0.35, z);
      this.scene.add(m);
    }

    // 아케이드 DANGER 선
    const dz = toZ(C.DANGER_Y);
    this.danger = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-W / 2, 0.06, dz), new THREE.Vector3(W / 2, 0.06, dz)]),
      new THREE.LineDashedMaterial({ color: 0xff3c5a, dashSize: 1, gapSize: 0.8 }),
    );
    this.danger.computeLineDistances();
    this.scene.add(this.danger);

    this.addDecor(W, H);
  }

  // 필드 바깥의 용암 절벽·식물·웅덩이 (시드 고정 배치)
  addDecor(W, H) {
    const rng = mulberry32(7);
    const place = (list, x, z, radius, y = 0) => {
      if (!list.length) return;
      const m = list[Math.floor(rng() * list.length)].clone(true);
      m.scale.setScalar(radius / m.userData.radius);
      m.position.set(x, y + radius * 0.3, z);
      m.rotation.y = rng() * TAU;
      this.scene.add(m);
    };
    const { cliffs, plants, puddles } = this.models;
    if (!cliffs.length) {
      // 에셋이 없을 때: 낮은 현무암 기둥
      const mat = new THREE.MeshStandardMaterial({ color: 0x4a2f33, flatShading: true });
      for (let z = -H / 2 - 10; z <= H / 2; z += 14) {
        for (const side of [-1, 1]) {
          const m = new THREE.Mesh(new THREE.ConeGeometry(4 + rng() * 3, 8 + rng() * 10, 6), mat);
          m.position.set(side * (W / 2 + 8 + rng() * 6), 4, z);
          m.castShadow = true;
          this.scene.add(m);
        }
      }
      return;
    }
    for (let z = -H / 2 - 6; z <= H / 2 + 10; z += 15) {
      for (const side of [-1, 1]) place(cliffs, side * (W / 2 + 13 + rng() * 5), z, 9 + rng() * 4);
    }
    for (let x = -W / 2 - 10; x <= W / 2 + 10; x += 16) place(cliffs, x, -H / 2 - 16 - rng() * 6, 10 + rng() * 4);
    for (let z = -H / 2; z <= H / 2; z += 9) {
      for (const side of [-1, 1]) place(plants, side * (W / 2 + 3.5 + rng() * 2), z + rng() * 4, 1.4 + rng() * 1.2);
    }
    for (let x = -W / 2 + 4; x <= W / 2; x += 12) place(puddles, x + rng() * 4, -H / 2 - 6 - rng() * 3, 3 + rng() * 1.5);
  }

  // 말굽 자석 본체
  addBase() {
    const g = new THREE.Group();
    const R = 2.6;
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa4b8, metalness: 0.6, roughness: 0.35 });
    const arc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.75, 10, 24, Math.PI), metal);
    arc.rotation.x = Math.PI / 2;
    g.add(arc);
    for (const [side, col] of [[-1, C.COLOR_N], [1, C.COLOR_S]]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 2.2), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
      tip.position.set(side * R, 0, -1.1);
      g.add(tip);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(toX(C.BASE_X), 1, toZ(C.BASE_Y));
    this.scene.add(g);

    // 장전된 오브 표시
    this.dots = [];
    const dotGeo = new THREE.SphereGeometry(0.45, 12, 8);
    for (let i = 0; i < 5; i++) {
      const d = new THREE.Mesh(dotGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }));
      d.position.set(toX(C.BASE_X) + (i - 1) * 1.6, 0.5, toZ(C.BASE_Y) + 4);
      this.scene.add(d);
      this.dots.push(d);
    }

    // 회수 자장 반경
    const pts = [];
    for (let i = 0; i <= 48; i++) {
      const a = Math.PI + (i / 48) * Math.PI;
      pts.push(new THREE.Vector3(toX(C.BASE_X) + Math.cos(a) * C.CATCH_RADIUS * S, 0.05, toZ(C.BASE_Y) + Math.sin(a) * C.CATCH_RADIUS * S));
    }
    const catchLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.5, gapSize: 1, transparent: true, opacity: 0.25 }));
    catchLine.computeLineDistances();
    this.scene.add(catchLine);
  }

  addFx() {
    // 충격파 링 (게임 풀과 1:1)
    this.ringGeo = new THREE.RingGeometry(0.9, 1, 64);
    this.waveMeshes = [];

    // 파티클: 인스턴싱
    const pm = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), C.MAX_PARTICLES);
    pm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < C.MAX_PARTICLES; i++) pm.setColorAt(i, this.color.set(0xffffff));
    pm.frustumCulled = false;
    this.particles = pm;
    this.scene.add(pm);

    // 오브
    this.orbGeo = new THREE.SphereGeometry(C.ORB_R * S, 16, 12);
    this.orbViews = [];

    // 자력선: 인력 실선 / 척력 점선
    const mkLines = (mat) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(C.MAX_LINKS * 6), 3));
      const l = new THREE.LineSegments(geo, mat);
      l.frustumCulled = false;
      this.scene.add(l);
      return l;
    };
    this.attLines = mkLines(new THREE.LineBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.6 }));
    this.repLines = mkLines(new THREE.LineDashedMaterial({ color: 0xffa64d, dashSize: 0.5, gapSize: 0.6, transparent: true, opacity: 0.7 }));

    // 조준선 + 예상 명중 고리
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3));
    this.aim = new THREE.Line(ag, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.8, gapSize: 0.8 }));
    this.aim.frustumCulled = false;
    this.scene.add(this.aim);
    this.aimHit = new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.aimHit.rotation.x = Math.PI / 2;
    this.scene.add(this.aimHit);

    // 자성 펄스 수렴 고리
    this.pulseRings = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
        color: 0xc38bff, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      m.rotation.x = -Math.PI / 2;
      this.scene.add(m);
      return m;
    });

    this.flashGeo = new THREE.SphereGeometry(1, 16, 12);
    this.arrowDir = new THREE.Vector3();
  }

  // ---------- 코어 ----------
  modelKey(c) {
    return c.type === 'pole' ? (c.pol > 0 ? 'poleN' : 'poleS') : c.type;
  }

  fallback(key) {
    if (!this.cache.has(key)) {
      const mat = new THREE.MeshStandardMaterial({ color: FALLBACK_COLOR[key], flatShading: true, roughness: 0.8 });
      const g = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      ball.castShadow = true;
      g.add(ball);
      if (key === 'boss') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.12, 4, 32), mat);
        ring.rotation.x = Math.PI / 2.4;
        g.add(ring);
      }
      g.userData.radius = key === 'boss' ? 1.6 : 1;
      this.cache.set(key, g);
    }
    return this.cache.get(key);
  }

  // N = 빨강 실선 고리, S = 파랑 점선 고리 (색과 형태 이중 부호화)
  polarityRing(c) {
    const key = `ring:${c.pol}:${c.r}`;
    if (!this.cache.has(key)) {
      const R = c.r * S + 0.45;
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: c.pol > 0 ? C.COLOR_N : C.COLOR_S });
      if (c.pol > 0) {
        g.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.2, 6, 48), mat));
      } else {
        const seg = new THREE.TorusGeometry(R, 0.2, 6, 6, TAU / 16);
        for (let k = 0; k < 8; k++) {
          const m = new THREE.Mesh(seg, mat);
          m.rotation.z = (k / 8) * TAU;
          g.add(m);
        }
      }
      g.rotation.x = Math.PI / 2;
      this.cache.set(key, g);
    }
    return this.cache.get(key).clone();
  }

  makeView(c) {
    const key = this.modelKey(c);
    const tmpl = this.models[key] || this.fallback(key);
    const g = new THREE.Group();
    const body = tmpl.clone(true);
    body.scale.setScalar((c.r * S) / tmpl.userData.radius * (key === 'boss' ? BOSS_SCALE : 1));
    body.traverse((o) => { if (o.isMesh) o.receiveShadow = false; }); // 구면 자기 그림자 얼룩 방지
    g.add(body);
    if (c.pol !== 0) g.add(this.polarityRing(c));
    const flash = new THREE.Mesh(this.flashGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
    flash.scale.setScalar(c.r * S * 1.08);
    g.add(flash);
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, 0xffffff, 0.6, 0.45);
    g.add(arrow);
    this.scene.add(g);
    return { g, body, flash, arrow, pol: c.pol, spin: 0.3 + ((c.id * 37) % 10) / 20 };
  }

  removeView(v) {
    this.scene.remove(v.g);
    v.flash.material.dispose();
    v.arrow.line.material.dispose(); // ArrowHelper.dispose()는 공유 지오메트리까지 해제하므로 재질만
    v.arrow.cone.material.dispose();
  }

  syncCores(game, alpha, t) {
    const seen = this.seen || (this.seen = new Set());
    seen.clear();
    for (const c of game.cores) {
      let v = this.views.get(c);
      if (v && v.pol !== c.pol) { this.removeView(v); v = null; } // 극성 전환 스위치
      if (!v) { v = this.makeView(c); this.views.set(c, v); }
      seen.add(c);
      v.g.position.set(toX(lerp(c.px, c.x, alpha)), coreY(c), toZ(lerp(c.py, c.y, alpha)));
      v.body.rotation.y = t * v.spin;
      const op = c.state === 'fuse' ? 0.7 : c.flash > 0 ? Math.min(0.8, c.flash * 6) : 0;
      v.flash.visible = op > 0;
      v.flash.material.opacity = op;

      const m = Math.hypot(c.mx, c.my);
      v.arrow.visible = m > 60;
      if (v.arrow.visible) {
        this.arrowDir.set(c.mx / m, 0, c.my / m);
        v.arrow.position.copy(this.arrowDir).multiplyScalar(c.r * S + 0.6);
        v.arrow.setDirection(this.arrowDir);
        v.arrow.setLength(1 + Math.min(1.8, m / 500), 0.6, 0.45);
      }
    }
    for (const [c, v] of this.views) {
      if (!seen.has(c)) { this.removeView(v); this.views.delete(c); }
    }
  }

  // 스틸·스위치는 레벨이 바뀔 때(배열이 새로 만들어질 때)만 다시 짓는다.
  syncStatics(game) {
    if (game.steel === this.steelRef && game.switches === this.switchRef) return;
    this.steelRef = game.steel;
    this.switchRef = game.switches;
    for (const o of [...this.staticGroup.children]) this.staticGroup.remove(o);
    this.switchMeshes = [];

    const rocks = this.models.steel;
    const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x8b97ad, flatShading: true, metalness: 0.3 });
    let k = 0;
    for (const s of game.steel) {
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay) * S;
      const n = Math.max(2, Math.ceil(len / 1.3) + 1);
      for (let i = 0; i < n; i++, k++) {
        const t = i / (n - 1);
        const radius = (s.t / 2 + 5) * S;
        let m;
        if (rocks.length) {
          m = rocks[k % rocks.length].clone(true);
          m.scale.setScalar(radius / m.userData.radius);
        } else {
          m = new THREE.Mesh(new THREE.DodecahedronGeometry(radius, 0), fallbackMat);
          m.castShadow = true;
        }
        m.position.set(toX(lerp(s.ax, s.bx, t)), radius * 0.8, toZ(lerp(s.ay, s.by, t)));
        m.rotation.y = k * 2.4;
        this.staticGroup.add(m);
      }
    }
    for (const s of game.switches) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.r * 2 * S, 1.8, s.r * 2 * S),
        new THREE.MeshStandardMaterial({ color: 0x3a3420, emissive: 0xffe066, emissiveIntensity: 0.35 }));
      m.position.set(toX(s.x), 0.9, toZ(s.y));
      m.castShadow = true;
      this.staticGroup.add(m);
      this.switchMeshes.push([s, m]);
    }
  }

  // ---------- 동적 요소 ----------
  syncOrbs(game, alpha) {
    while (this.orbViews.length < game.orbs.length) {
      const mesh = new THREE.Mesh(this.orbGeo, new THREE.MeshStandardMaterial({ emissiveIntensity: 1.6 }));
      const trail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 }));
      trail.frustumCulled = false;
      this.scene.add(mesh, trail);
      this.orbViews.push({ mesh, trail });
    }
    this.orbViews.forEach((v, i) => {
      const o = game.orbs[i];
      v.mesh.visible = v.trail.visible = !!o;
      if (!o) return;
      const x = toX(lerp(o.px, o.x, alpha)), z = toZ(lerp(o.py, o.y, alpha));
      const col = o.recall ? 0xc38bff : o.dmg > 1 ? 0xffd23f : 0xffffff;
      v.mesh.position.set(x, ORB_Y, z);
      v.mesh.material.color.set(col);
      v.mesh.material.emissive.set(col);
      v.trail.material.color.set(col);
      const p = v.trail.geometry.attributes.position;
      p.setXYZ(0, x - o.vx * 0.03 * S, ORB_Y, z - o.vy * 0.03 * S);
      p.setXYZ(1, x, ORB_Y, z);
      p.needsUpdate = true;
    });
  }

  syncWaves(game) {
    game.waves.items.forEach((w, i) => {
      let m = this.waveMeshes[i];
      if (!m) {
        m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
          transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        m.rotation.x = -Math.PI / 2;
        this.scene.add(m);
        this.waveMeshes[i] = m;
      }
      m.visible = w.active && w.r > 0;
      if (!m.visible) return;
      m.position.set(toX(w.x), 0.3, toZ(w.y));
      m.scale.setScalar(w.r * S);
      m.material.color.set(w.color);
      m.material.opacity = (1 - w.r / w.maxR) * 0.95;
    });
  }

  syncParticles(game) {
    const pm = this.particles, d = this.dummy;
    game.particles.items.forEach((p, i) => {
      if (p.active) {
        const k = p.life / p.max;
        d.position.set(toX(p.x), 1.2 + (1 - k) * 1.5, toZ(p.y));
        d.scale.setScalar(p.size * S * 0.7 * (0.3 + k));
        d.rotation.set(k * 6, k * 4, 0);
        pm.setColorAt(i, this.color.set(p.color));
      } else {
        d.scale.setScalar(0);
      }
      d.updateMatrix();
      pm.setMatrixAt(i, d.matrix);
    });
    pm.instanceMatrix.needsUpdate = true;
    pm.instanceColor.needsUpdate = true;
  }

  syncLinks(game) {
    const att = this.attLines.geometry.attributes.position, rep = this.repLines.geometry.attributes.position;
    let na = 0, nr = 0;
    for (let i = 0; i < game.linkCount; i++) {
      const L = game.links[i];
      if (L.a.state === 'dead' || L.b.state === 'dead') continue;
      const buf = L.att ? att : rep;
      const k = L.att ? na++ : nr++;
      buf.setXYZ(k * 2, toX(L.a.x), coreY(L.a), toZ(L.a.y));
      buf.setXYZ(k * 2 + 1, toX(L.b.x), coreY(L.b), toZ(L.b.y));
    }
    att.needsUpdate = rep.needsUpdate = true;
    this.attLines.geometry.setDrawRange(0, na * 2);
    this.repLines.geometry.setDrawRange(0, nr * 2);
    if (nr) this.repLines.computeLineDistances();
  }

  syncAim(game) {
    const on = game.aim.active && game.previewCount >= 2;
    this.aim.visible = on;
    this.aimHit.visible = on && !!game.previewHit;
    if (!on) return;
    const pos = this.aim.geometry.attributes.position;
    for (let i = 0; i < game.previewCount; i++) pos.setXYZ(i, toX(game.preview[i].x), ORB_Y, toZ(game.preview[i].y));
    pos.needsUpdate = true;
    this.aim.geometry.setDrawRange(0, game.previewCount);
    this.aim.computeLineDistances();
    const h = game.previewHit;
    if (h) {
      this.aimHit.position.set(toX(h.x), h.type ? coreY(h) : 0.9, toZ(h.y));
      this.aimHit.scale.setScalar(h.r * S + 0.8);
    }
  }

  syncPulse(game) {
    const p = game.pulse;
    const k = Math.min(1, p.t / C.PULSE_PULL_TIME);
    this.pulseRings.forEach((m, i) => {
      m.visible = p.active;
      if (!p.active) return;
      const r = C.PULSE_RADIUS * (1 - ((k + i / 3) % 1));
      m.position.set(toX(p.x), 0.4, toZ(p.y));
      m.scale.setScalar(Math.max(0.01, r * S));
      m.material.opacity = 0.3 + 0.6 * (1 - r / C.PULSE_RADIUS);
    });
  }

  draw(game, alpha, feel) {
    const t = performance.now() / 1000;
    this.camera.position.set(this.basePos.x + feel.camX * S, this.basePos.y, this.basePos.z + feel.camY * S);
    this.syncStatics(game);
    for (const [s, m] of this.switchMeshes) m.material.emissiveIntensity = s.flash > 0 ? 2 : 0.35;
    this.syncCores(game, alpha, t);
    this.syncOrbs(game, alpha);
    this.syncWaves(game);
    this.syncParticles(game);
    this.syncLinks(game);
    this.syncAim(game);
    this.syncPulse(game);
    this.danger.visible = game.mode === 'arcade';
    const ready = game.canFire();
    this.dots.forEach((d, i) => {
      d.visible = ready && i < game.volleySize;
      d.position.x = toX(C.BASE_X) + (i - (game.volleySize - 1) / 2) * 1.6;
      d.material.emissive.set(game.fullVolley ? 0xffd23f : 0xffffff);
    });
    this.renderer.render(this.scene, this.camera);
  }
}

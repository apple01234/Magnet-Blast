import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ASSET_ROOT, MODELS } from './manifest.js';

const HIDDEN = /LOD[1-9]|Collision/i;

// 저해상도 LOD·충돌 메시를 떼어내고, 경계 구 중심을 원점에 맞춘 템플릿으로 감싼다.
function prepare(root) {
  const drop = [];
  root.traverse((o) => {
    if (HIDDEN.test(o.name)) drop.push(o);
    else if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  for (const o of drop) o.parent?.remove(o);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  root.position.sub(box.getCenter(new THREE.Vector3()));
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.userData.radius = Math.max(size.x, size.y, size.z) / 2; // 구형 행성은 이 값이 곧 반지름
  return wrap;
}

// available.json 에 적힌 파일만 불러온다. 에셋이 없으면 모든 항목이 null/빈 배열이다.
export async function loadModels() {
  const models = {};
  for (const [key, val] of Object.entries(MODELS)) models[key] = Array.isArray(val) ? [] : null;

  let available;
  try {
    const res = await fetch(ASSET_ROOT + 'available.json');
    if (!res.ok) return { models, count: 0 };
    available = new Set(await res.json());
  } catch {
    return { models, count: 0 };
  }

  const loader = new GLTFLoader();
  let count = 0;
  const jobs = [];
  for (const [key, val] of Object.entries(MODELS)) {
    const list = Array.isArray(val) ? val : [val];
    list.forEach((file, i) => {
      if (!available.has(file)) return;
      jobs.push(loader.loadAsync(ASSET_ROOT + file).then((g) => {
        const m = prepare(g.scene);
        if (Array.isArray(val)) models[key][i] = m;
        else models[key] = m;
        count++;
      }));
    });
  }
  await Promise.all(jobs);
  for (const [key, val] of Object.entries(models)) if (Array.isArray(val)) models[key] = val.filter(Boolean);
  return { models, count };
}

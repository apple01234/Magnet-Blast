// EmacEArt 3D 에셋 매핑. 파일은 라이선스(단독 파일 재배포 금지)상 저장소에 포함하지 않는다.
// `node scripts/import-assets.cjs <압축 푼 폴더>`가 아래 파일을 assets/emaceart/ 로 복사하고
// available.json 을 만든다. 파일이 없으면 렌더러가 절차적 로우폴리 도형으로 대체한다.

export const ASSET_ROOT = 'assets/emaceart/';

export const MODELS = {
  // CosmoKit Stylized Low Poly Planets — 코어
  poleN: 'planets/EA05_Planets_Mars_01a.glb',
  poleS: 'planets/EA05_Planets_Neptune_01a.glb',
  blast: 'planets/EA05_Planets_Sun_01a.glb',
  armor: 'planets/EA05_Planets_Moon_01a.glb',
  gem: 'planets/EA05_Planets_Earth_01c.glb',
  split: 'planets/EA05_Planets_Venus_01a.glb',
  shard: 'planets/EA05_Planets_Venus_01b.glb',
  boss: 'planets/EA05_Planets_Saturn_01a.glb',
  // Rocks and Stone — 스틸 반사벽
  steel: [
    'rocks/EA03_GT_Rock_Head_01a.glb',
    'rocks/EA03_GT_Rock_Head_01b.glb',
    'rocks/EA03_GT_Rock_Head_01c.glb',
  ],
  // Low Poly - Lava Plants — 아레나 배경
  cliffs: ['lava/EA_Cliff_01a.glb', 'lava/EA_Cliff_01b.glb', 'lava/EA_Cliff_02a.glb', 'lava/EA_Cliff_02c.glb'],
  plants: ['lava/EA_Plant_01a.glb', 'lava/EA_Fruit_01a.glb', 'lava/EA_Fruit_01c.glb', 'lava/EA_Plant_01c.glb'],
  puddles: ['lava/EA_Puddle_01a.glb', 'lava/EA_Puddle_01b.glb'],
};

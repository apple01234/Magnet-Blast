// 마그넷 블라스트 — 모든 튜닝 상수 (단위: px, 초)

// 월드 (세로형 고정 논리 해상도, 화면에는 비율 유지 스케일)
export const WORLD_W = 540;
export const WORLD_H = 960;

// 고정 타임스텝 루프
export const FIXED_DT = 1 / 60;
export const MAX_FRAME_TIME = 0.25;

// 자기력 물리 (C1 연속 감쇠 모델)
export const CORE_RADIUS = 22;
export const EPS = 32;            // 특이점 완화 반경
export const R_MAX = 280;         // 컷오프 거리
export const K_MAG = 5.0e6;       // 자기력 상수
export const V_MAX = 950;         // 최대 속도
export const RESTITUTION = 0.25;  // 코어 반발 계수
export const DAMP_CONTACT = 0.94; // 근접·접촉·앵커 상태 감쇠 (스텝당)
export const DAMP_FREE = 0.993;   // 자유 비행 감쇠 (완화값)
export const ANCHOR_K = 220;      // 도미노 앵커 스프링 강성 (1/s²). 근거리 자기력 기울기보다 커야 쌍 붕괴가 없다
export const CONTACT_SLOP = 4;    // 접촉 판정 여유
export const CELL_SIZE = 88;      // 공간 해시 셀 (지름 44의 2배)
export const MAX_CORE_R = 40;
export const CORE_FLOOR = 820;    // 코어 하단 경계

// 코어 종류
export const CORE_TYPES = {
  pole:  { r: 22, hp: 1, m: 1.0, blastR: 70,  pts: 100 },
  blast: { r: 22, hp: 1, m: 1.0, blastR: 150, pts: 150 },
  armor: { r: 22, hp: 3, m: 1.5, blastR: 70,  pts: 200 },
  gem:   { r: 16, hp: 1, m: 0.7, blastR: 60,  pts: 500 },
  split: { r: 24, hp: 1, m: 1.2, blastR: 80,  pts: 120 },
  shard: { r: 15, hp: 1, m: 0.6, blastR: 60,  pts: 60 },
  boss:  { r: 40, hp: 10, m: 4.0, blastR: 200, pts: 1000 },
};

// 플레이어 자석 본체 / 오브
export const BASE_X = 270;
export const BASE_Y = 900;
export const ORB_SPAWN_Y = 872;
export const ORB_R = 9;
export const ORB_SPEED = 900;
export const RECALL_SPEED = 1100;
export const ORB_MAX_BOUNCES = 4;
export const ORB_LIFETIME = 4.0;
export const VOLLEY_INTERVAL = 0.08;
export const CATCH_DIST = 34;
export const CATCH_RADIUS = 170;  // 하강 오브를 끌어당기는 회수 자장
export const CATCH_ACCEL = 2600;
export const AIM_MIN_ANGLE = 0.17; // 수평 대비 최소 조준각 (rad)

// 폭발 / 연쇄
export const FUSE_TIME = 0.08;
export const CHAIN_RESET = 0.5;
export const ORB_IMPULSE = 160;
export const WAVE_IMPULSE = 380;
export const PULSE_IMPULSE = 520;

// 자성 펄스 (인력 군집화 → 척력/기폭)
export const PULSE_RADIUS = 220;
export const PULSE_PULL_TIME = 0.7;
export const PULSE_PULL_ACCEL = 2600;
export const PULSE_BLAST_R = 130;

// 스틸 / 스위치
export const STEEL_THICK = 12;
export const SWITCH_R = 20;

// 아케이드
export const DANGER_Y = 760;
export const ARCADE_FREE_DRIFT = 25;
export const ARCADE_SEED = 20261114;

// 오브젝트 풀
export const MAX_PARTICLES = 400;
export const MAX_WAVES = 48;
export const MAX_POPUPS = 32;
export const MAX_LINKS = 48;
export const LINK_MIN_FORCE = 250;

// 게임 필
export const TRAUMA_DECAY = 1.6;     // 초당 감쇠
export const SHAKE_MAX_OFFSET = 14;  // 월드 px
export const SHAKE_NOISE_FREQ = 22;
export const SHAKE_SEED_X = 17;
export const SHAKE_SEED_Y = 91;
export const HITSTOP_MS = 50;        // 60Hz 기준 3프레임
export const SFX_PER_FRAME = 3;
export const CLICK_SPEED = 160;

// 사운드 (C4 기준 메이저 5음계, 인덱스 10에서 클램프 = C6)
export const BASE_FREQ = 261.63;
export const PENTATONIC = [0, 2, 4, 7, 9];
export const COMBO_MAX_INDEX = 10;

// 극성 표시 색
export const COLOR_N = '#ff4f6a';
export const COLOR_S = '#3fa9ff';

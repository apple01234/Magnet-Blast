// 다국어. 기본은 영어, 설정에서 고른 언어를 profile.settings.lang 에 저장한다
import { en, type Dict, type Key } from './en';
import { ko } from './ko';
import { ja } from './ja';
import { zh } from './zh';
import { ru } from './ru';
import { hi } from './hi';
import { es } from './es';
import { ar } from './ar';
import { fr } from './fr';
import { bn } from './bn';
import { pt } from './pt';
import { id } from './id';
import { ur } from './ur';
import { it } from './it';

export type { Key };
export interface Lang {
  code: string; name: string; dict: Dict;
  rtl?: boolean;
  musicCode?: string; // 언어별 노래가 아직 없을 때 쓸 녹음
  display: string; // 제목·숫자용 굵은 글꼴
  weight: string; // display 글꼴 굵기 ('' = 글꼴 기본)
  splitLetters: boolean; // 배너를 글자 단위로 튀게 해도 되는 문자인지 (아랍·인도 문자는 글자가 이어져서 안 됨)
}

const SYS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BHS = '"Black Han Sans", "Apple SD Gothic Neo", "Noto Sans KR"';
// Black Han Sans 에는 악센트 글자(é, ñ, ã)가 없어서 악센트가 많은 언어는 굵은 시스템 글꼴을 쓴다
const HEAVY_LATIN = '"Arial Black", "Segoe UI Black", Roboto, "Helvetica Neue", system-ui, sans-serif';

// 화면에 보이는 순서: 영어 다음 사용자 수 순
export const LANGS: Lang[] = [
  { code: 'en', name: 'English', dict: en, display: `${BHS}, ${SYS}`, weight: '', splitLetters: true },
  { code: 'zh', name: '中文', dict: zh, display: `"PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Noto Sans CJK SC", "WenQuanYi Zen Hei", ${SYS}`, weight: '900', splitLetters: true },
  { code: 'hi', name: 'हिन्दी', dict: hi, display: `"Noto Sans Devanagari", "Kohinoor Devanagari", "Mangal", "FreeSans", ${SYS}`, weight: 'bold', splitLetters: false },
  { code: 'es', name: 'Español', dict: es, display: HEAVY_LATIN, weight: '900', splitLetters: true },
  { code: 'ar', name: 'العربية', dict: ar, rtl: true, display: `"Noto Kufi Arabic", "Noto Naskh Arabic", "Geeza Pro", "Tahoma", "FreeSans", ${SYS}`, weight: 'bold', splitLetters: false },
  { code: 'fr', name: 'Français', dict: fr, display: HEAVY_LATIN, weight: '900', splitLetters: true },
  { code: 'bn', name: 'বাংলা', dict: bn, display: `"Noto Sans Bengali", "Kohinoor Bangla", "Vrinda", "FreeSans", ${SYS}`, weight: 'bold', splitLetters: false },
  { code: 'pt', name: 'Português', dict: pt, display: HEAVY_LATIN, weight: '900', splitLetters: true },
  { code: 'id', name: 'Bahasa Indonesia', dict: id, display: `${BHS}, ${SYS}`, weight: '', splitLetters: true },
  { code: 'ur', name: 'اردو', dict: ur, rtl: true, display: `"Noto Nastaliq Urdu", "Noto Naskh Arabic", "Geeza Pro", "Tahoma", "FreeSans", ${SYS}`, weight: 'bold', splitLetters: false },
  { code: 'ru', name: 'Русский', dict: ru, display: `"Arial Black", "Segoe UI Black", Roboto, ${SYS}`, weight: '900', splitLetters: true },
  { code: 'ja', name: '日本語', dict: ja, display: `"Hiragino Sans", "Yu Gothic", "Noto Sans JP", "Noto Sans CJK JP", "IPAGothic", ${SYS}`, weight: '900', splitLetters: true },
  { code: 'ko', name: '한국어', dict: ko, display: `${BHS}, ${SYS}`, weight: '', splitLetters: true },
  { code: 'it', name: 'Italiano', dict: it, musicCode: 'en', display: HEAVY_LATIN, weight: '900', splitLetters: true },
];

let cur: Lang = LANGS[0];

export function setLang(code: string) {
  cur = LANGS.find((l) => l.code === code) ?? LANGS[0];
  if (typeof document !== 'undefined') {
    document.documentElement.lang = cur.code;
    document.documentElement.dir = cur.rtl ? 'rtl' : 'ltr';
  }
}
export const lang = () => cur;

// t('hud.cards', { n: 3, m: 5 }) → "Cards 3/5"
export function t(key: Key, params: Record<string, string | number> = {}): string {
  const s = (cur.dict[key] ?? en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (k in params ? String(params[k]) : `{${k}}`));
  // 캔버스 글자는 기본 방향이 왼→오라서, 아랍 문자 줄 끝의 마침표·숫자가 반대쪽으로 가지 않게 RLM 으로 감싼다
  return cur.rtl ? s.split('\n').map((l) => `\u200F${l}\u200F`).join('\n') : s;
}

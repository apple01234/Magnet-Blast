import type { CapacitorConfig } from '@capacitor/cli';

// appId 는 스토어에 올린 뒤에는 바꿀 수 없다. 출시 전에 본인 도메인 기준으로 정할 것 (예: com.회사명.magnetblast)
const config: CapacitorConfig = {
  appId: 'com.magnetblast.game',
  appName: '마그넷 블라스트',
  webDir: 'dist',
  backgroundColor: '#0b0d1c',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never' },
};

export default config;

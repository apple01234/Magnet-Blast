import { defineConfig } from 'vite';

// base './' : itch.io(하위 경로)·Capacitor(file 스킴)·정적 호스팅 어디서든 상대 경로로 동작
// --mode app (앱 빌드): index.html 의 애드센스 태그와 사이트 안내를 지운다. 앱 WebView 에는 애드센스를 넣을 수 없다(앱은 AdMob)
export default defineConfig(({ mode }) => ({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2000,
    assetsInlineLimit: 0,
    // 게임 엔진(Phaser)은 따로 묶는다: 게임 코드만 바뀐 업데이트에서는 브라우저가 엔진 파일(약 1.2MB)을 캐시에서 그대로 쓴다
    // 이름에 내용 해시가 붙는 JS 는 assets/js/ 에 모은다. vercel.json 이 이 폴더만 '바뀌지 않는 파일'로 오래 캐시한다
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ },
            { name: 'firebase', test: /node_modules[\\/](@?firebase)[\\/]/ },
          ],
        },
        entryFileNames: 'assets/js/[name]-[hash].js',
        chunkFileNames: 'assets/js/[name]-[hash].js',
      },
    },
  },
  server: { host: true, allowedHosts: true },
  plugins: [{
    name: 'strip-adsense-in-app',
    transformIndexHtml(html: string) {
      if (mode !== 'app') return html;
      const out = html.replace(/<!-- Google AdSense[\s\S]*?-->\s*<script>[\s\S]*?<\/script>\s*<script async src="https:\/\/pagead2\.googlesyndication\.com[^>]*><\/script>\s*/, '');
      if (out === html) throw new Error('앱 빌드에서 지울 애드센스 태그를 index.html 에서 못 찾음');
      // 넓은 화면 여백의 사이트 안내(웹 전용)도 지운다
      const noSite = out.replace(/<!-- 사이트 안내 [\s\S]*?<!-- \/사이트 안내 -->\s*/, '');
      if (noSite === out) throw new Error('앱 빌드에서 지울 사이트 안내를 index.html 에서 못 찾음');
      return noSite;
    },
  }],
}));

import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// 개발 서버 포트는 FRONTEND_PORT (dev-plan 10-6, D-06). API 주소는 여기 두지 않음 (public/runtime-env.js)
const port = Number(process.env.FRONTEND_PORT ?? 3000)

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      // 등록은 보낼 목록 규칙과 함께 Phase 2에서 virtual:pwa-register로 함
      injectRegister: false,
      manifest: {
        name: 'MealRoutine',
        short_name: 'MealRoutine',
        lang: 'ko',
        start_url: '/today',
        display: 'standalone',
        background_color: '#FFFFFF',
        theme_color: '#1F4D3A',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        // 글꼴은 화면 코드 글자 묶음(core)만 미리 받음. 나머지 한글 묶음(ext)은 나올 때 받아 sw.ts가 기기에 둠 (HL 6.1.3 6번)
        globPatterns: ['**/*.{js,css,html,webp,jpg,svg}', '**/pretendard-*-core-*.woff2'],
        globIgnores: ['runtime-env.js'],
        // 미리 받기 전체 크기 상한 1.5MB(HL 6.1.3 6번, 가정)는 빌드 뒤 scripts/check-precache.mjs가 검사 (postbuild)
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port,
    strictPort: true,
  },
  preview: {
    port,
    strictPort: true,
  },
})

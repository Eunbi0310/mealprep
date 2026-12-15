import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.css'
import { restoreLogin } from '@/services/auth/login'
import { registerServiceWorker } from '@/services/device/serviceWorker'
import App from './App'

const root = document.getElementById('root')
if (!root) throw new Error('#root 없음')

// 갱신 쿠키로 접근 토큰을 먼저 받아 온 뒤 그림 (로그인 상태를 화면이 처음부터 알도록. 실패해도 그림: 01이 보임)
void restoreLogin().finally(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})

registerServiceWorker()

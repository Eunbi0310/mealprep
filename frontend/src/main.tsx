import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.css'
import { restoreLogin } from '@/services/auth/login'
import { registerServiceWorker } from '@/services/device/serviceWorker'
import App from './App'

const root = document.getElementById('root')
if (!root) throw new Error('#root 없음')

// 기기에 둔 로그인(cognito 토큰)을 먼저 이어 붙인 뒤 그림 (사용자 번호를 화면이 처음부터 알도록)
void restoreLogin().finally(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})

registerServiceWorker()

import type { RouteScreen } from '@/router/screens'

/** Phase 2에서 화면 부품으로 바꿀 자리 (화면 내용 없음) */
export default function ScreenPlaceholder({ screen }: { screen: Pick<RouteScreen, 'id' | 'title'> }) {
  return (
    <main id="main" className="page stack" data-screen={screen.id}>
      <h1 className="t-h1">{screen.title}</h1>
      <p className="t-body2 t-sub">화면 {screen.id} 자리 (Phase 2에서 만듦)</p>
    </main>
  )
}

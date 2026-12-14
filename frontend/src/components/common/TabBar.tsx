/**
 * 아래 탭 (프로토타입 <app-tabbar>). 라벨·아이콘·차례는 프로토타입 TABS 그대로
 * - 컴퓨터 폭에서는 CSS가 왼쪽 세로 메뉴로 바꿈. body.has-tabbar는 TabLayout이 붙임
 */
import { Link, matchPath, useLocation } from 'react-router'
import { Icon } from './Icon'
import { TABS } from './tabs'


export function TabBar() {
  const { pathname } = useLocation()
  return (
    <app-tabbar>
      <nav className="app-tabbar" aria-label="주 메뉴">
        <ul>
          {TABS.map((t, i) => {
            const current = !!matchPath({ path: t.to, end: true }, pathname)
            return (
              <li key={t.id}>
                <Link
                  to={t.to}
                  state={{ navDir: 'fade' }}
                  data-tab={t.id}
                  aria-current={current ? 'page' : undefined}
                  aria-label={`${t.label}${current ? ', 고름' : ''}, ${i + 1} / ${TABS.length}`}
                >
                  <Icon name={t.icon} />
                  <span aria-hidden="true">{t.label}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </app-tabbar>
  )
}

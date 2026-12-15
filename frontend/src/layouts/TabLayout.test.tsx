import { act, cleanup, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSession, resetTokenSessionForTest, setSessionFromResponse } from '@/services/auth/tokenSession'
import TabLayout from './TabLayout'

/** 몸통이 {"sub":"..."} 인 가짜 JWT */
function jwt(sub: string): string {
  const body = btoa(JSON.stringify({ sub })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `e30.${body}.sig`
}

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>01 첫 화면</p> },
      { element: <TabLayout />, children: [{ path: '/today', element: <p>10 오늘 화면</p> }] },
    ],
    { initialEntries: [path] },
  )
  render(<RouterProvider router={router} />)
  return router
}

beforeEach(() => {
  resetTokenSessionForTest()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'token', APP_VERSION: '0.1.0' }
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TabLayout: 로그인 없이 탭 화면 주소로 옴 (TC-109c, 15-2)', () => {
  it('갱신 401로 세션이 없으면 /today에서 멈추지 않고 01로 감', async () => {
    const router = renderAt('/today')
    expect(await screen.findByText('01 첫 화면')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/')
    expect(screen.queryByText('10 오늘 화면')).toBeNull()
  })

  it('로그인이 있으면 /today를 그대로 보임', async () => {
    setSessionFromResponse({ accessToken: jwt('sub-a'), tokenType: 'Bearer', expiresIn: 1800, account: { accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심' } } as never)
    renderAt('/today')
    expect(await screen.findByText('10 오늘 화면')).toBeTruthy()
  })

  it('보고 있다가 세션이 지워지면(로그아웃·갱신 401) 01로 감', async () => {
    setSessionFromResponse({ accessToken: jwt('sub-a'), tokenType: 'Bearer', expiresIn: 1800, account: { accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '밥심' } } as never)
    const router = renderAt('/today')
    expect(await screen.findByText('10 오늘 화면')).toBeTruthy()
    act(() => clearSession())
    expect(await screen.findByText('01 첫 화면')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/')
  })
})

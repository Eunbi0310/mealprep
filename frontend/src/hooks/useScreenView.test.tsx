import { act, cleanup, render } from '@testing-library/react'
import { StrictMode } from 'react'
import { createMemoryRouter, Navigate, Outlet, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { screenNameOf, useScreenView } from './useScreenView'

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)))
const names = () => (window.dataLayer ?? []).flatMap((x) => ((x as { event?: string }).event ? [(x as { event_params: { screen_name: string } }).event_params.screen_name] : []))

function start(path: string) {
  const router = createMemoryRouter(
    [{ element: <Root />, children: [{ path: '/', element: <Navigate to="/today" replace /> }, { path: '*', element: <p>화면</p> }] }],
    { initialEntries: [path] },
  )
  function Root() {
    useScreenView(() => router.state.location.pathname)
    return <Outlet />
  }
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
  return router
}

beforeEach(() => {
  window.__runtime_config__ = { GTM_ID: 'GTM-TEST1' }
  window.dataLayer = []
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
  delete window.dataLayer
})

describe('app_screen_view', () => {
  it('경로 → 화면 이름. 번호가 든 주소도 이름만, 모르는 주소는 not_found', () => {
    expect(screenNameOf('/')).toBe('start')
    expect(screenNameOf('/challenge/new')).toBe('challengeNew')
    expect(screenNameOf('/challenge/join')).toBe('challengeJoin')
    expect(screenNameOf('/challenge/31')).toBe('challengeBoard')
    expect(screenNameOf('/no/such')).toBe('not_found')
  })

  it('StrictMode에서도 이동마다 한 번, 쿼리만 바뀌면 보내지 않음', async () => {
    const router = start('/today')
    await settle()
    expect(names()).toEqual(['today'])
    await act(() => router.navigate('/review/result?planId=7'))
    await settle()
    await act(() => router.navigate('/review/result?planId=8'))
    await settle()
    await act(() => router.navigate('/today'))
    await settle()
    expect(names()).toEqual(['today', 'reviewResult', 'today'])
  })

  it('열자마자 다른 화면으로 넘기는 화면은 세지 않음', async () => {
    start('/')
    await settle()
    expect(names()).toEqual(['today'])
  })
})

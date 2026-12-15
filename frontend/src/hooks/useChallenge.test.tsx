import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { challengeService } from '@/services/api/challengeService'
import { createQueryClient } from '@/store'
import { BOARD_REFRESH_MS, useChallengeBoard } from './useChallenge'

describe('H-1 반 화면 새로 읽기', () => {
  beforeEach(() => {
    window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    delete window.__runtime_config__
  })

  it('켜 둔 동안 1분(BOARD_REFRESH_MS)마다 다시 읽음', async () => {
    expect(BOARD_REFRESH_MS).toBeLessThanOrEqual(60_000)
    const get = vi.spyOn(challengeService, 'getBoard').mockResolvedValue({} as never)
    const client = createQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'] })
    const view = renderHook(() => useChallengeBoard(31), { wrapper })
    await vi.advanceTimersByTimeAsync(50)
    expect(get).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(BOARD_REFRESH_MS + 100)
    expect(get.mock.calls.length).toBeGreaterThanOrEqual(2)
    view.unmount()
  })

  it('다시 들어올 때마다(마운트) 값이 신선해도 새로 읽음', async () => {
    const get = vi.spyOn(challengeService, 'getBoard').mockResolvedValue({} as never)
    const client = createQueryClient()
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const first = renderHook(() => useChallengeBoard(31), { wrapper })
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    first.unmount()
    const second = renderHook(() => useChallengeBoard(31), { wrapper })
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
    second.unmount()
  })
})

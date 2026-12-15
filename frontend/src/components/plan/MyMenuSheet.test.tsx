import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { FOOD_PICKS } from '@/components/common/menuImages'
import { createQueryClient } from '@/store'
import { MyMenuSheet } from './MyMenuSheet'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

const sent: Array<{ url: string; body: Record<string, unknown> }> = []

beforeEach(() => {
  sent.length = 0
  window.__runtime_config__ = {
    PREP_HOST: 'http://prep.test',
    RECIPE_HOST: 'http://recipe.test',
    AUTH_MODE: 'dev',
    DEV_USER_SUB: 'tester',
    APP_VERSION: '0.1.0',
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      sent.push({ url, body })
      return new Response(
        JSON.stringify({ myMenuId: 5, name: body.name, imageKey: body.imageKey ?? null, storageInfo: 'UNVERIFIED' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
})

function setup(props: { challengeBound?: boolean | null } = {}) {
  const onSaved = vi.fn()
  render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <MyMenuSheet open planId={9} onSaved={onSaved} onDismiss={() => undefined} {...props} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
  return onSaved
}

describe('09 내 메뉴 그림 고르기 (G-4)', () => {
  it('음식 그림 12개가 이름 붙은 단추로 있고 하나만 고를 수 있음', () => {
    setup()
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(12)
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(FOOD_PICKS.map((p) => p.label))
    fireEvent.click(screen.getByRole('radio', { name: '카레' }))
    fireEvent.click(screen.getByRole('radio', { name: '면' }))
    expect(screen.getByRole('radio', { name: '카레' }).getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole('radio', { name: '면' }).getAttribute('aria-checked')).toBe('true')
  })
  it('고른 그림 열쇠를 이름과 함께 저장함', async () => {
    const onSaved = setup()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '엄마표 카레' } })
    fireEvent.click(screen.getByRole('radio', { name: '카레' }))
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent[0].url).toContain('/api/prep/plans/9/my-menus')
    expect(sent[0].body).toEqual({ name: '엄마표 카레', imageKey: 'f-curry' })
    expect(onSaved).toHaveBeenCalledWith({ myMenuId: 5, name: '엄마표 카레', imageKey: 'f-curry' })
  })
  it('그림을 안 골라도 저장됨 (열쇠는 보내지 않음 = 첫 글자)', async () => {
    const onSaved = setup()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '엄마표 카레' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(sent[0].body).toEqual({ name: '엄마표 카레' })
  })
  it('고른 그림을 다시 누르면 풀림', () => {
    setup()
    const r = screen.getByRole('radio', { name: '밥' })
    fireEvent.click(r)
    expect(r.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(r)
    expect(r.getAttribute('aria-checked')).toBe('false')
  })
  it('안내 글: 챌린지에 묶임 · 아직 모름 = 반에도 보여요, 안 묶임 = 나만 보는 이름', () => {
    setup({ challengeBound: false })
    expect(screen.getByText('지금은 나만 봐요. 반 챌린지에 참여하면 반에도 보여요.')).toBeTruthy()
    cleanup()
    setup({ challengeBound: true })
    expect(screen.getByText('챌린지 반에도 보여요.')).toBeTruthy()
    cleanup()
    setup()
    expect(screen.getByText('챌린지 반에도 보여요.')).toBeTruthy()
  })
})

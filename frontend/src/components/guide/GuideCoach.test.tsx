import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GUIDE_STORAGE_KEY } from '@/config/guide'
import { getGuideState, resetGuideStateCache, saveGuideState } from '@/services/device/guideState'
import { resetGuide } from '@/domain/guide/guide'
import { GuideCoach } from './GuideCoach'

function renderAt(path: string, screenBody: React.ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      {screenBody}
      <GuideCoach />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  window.localStorage.clear()
  resetGuideStateCache()
  saveGuideState(resetGuide())
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const eatScreen = (
  <main>
    <button className="btn-eat" onClick={() => (window as unknown as { ate: number }).ate++}>
      먹음
    </button>
    <button>못 먹음</button>
  </main>
)

describe('따라하기 말풍선', () => {
  it('오늘 화면에 처음 들어오면 먹음 단계가 뜨고 "다음"으로 끝내면 기기에 기억해 다시 안 뜸', () => {
    renderAt('/today', eatScreen)
    expect(screen.getByText('먹으면 한 번 눌러요')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('따라하기 4 / 5')
    expect(screen.getByRole('status').textContent).toContain('다음 단계: 돌아보기에서 확인해요')
    fireEvent.click(screen.getByRole('button', { name: '다음' }))
    expect(screen.queryByText('먹으면 한 번 눌러요')).toBeNull()
    expect(JSON.parse(window.localStorage.getItem(GUIDE_STORAGE_KEY) ?? '{}').done).toEqual(['eat'])
    cleanup()
    resetGuideStateCache()
    renderAt('/today', eatScreen)
    expect(screen.queryByText('먹으면 한 번 눌러요')).toBeNull()
  })

  it('건너뛰기는 남은 안내를 모두 끔', () => {
    renderAt('/today', eatScreen)
    fireEvent.click(screen.getByRole('button', { name: '건너뛰기' }))
    expect(getGuideState().skipped).toBe(true)
    expect(screen.queryByText('먹으면 한 번 눌러요')).toBeNull()
  })

  it('안내가 떠 있어도 "먹음"은 그대로 눌리고(막지 않음) 누르면 이 단계도 끝남', () => {
    ;(window as unknown as { ate: number }).ate = 0
    renderAt('/today', eatScreen)
    expect(document.querySelector('.guide-bubble')).not.toBeNull()
    expect(document.querySelector('dialog, [aria-modal="true"]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '먹음' }))
    expect((window as unknown as { ate: number }).ate).toBe(1)
    expect(getGuideState().done).toContain('eat')
  })

  it('밝힐 곳이 아직 없으면 뜨지 않다가, 나타나면 뜸', () => {
    const { container } = renderAt('/today', <main />)
    expect(screen.queryByText('먹으면 한 번 눌러요')).toBeNull()
    act(() => {
      const b = document.createElement('button')
      b.className = 'btn-eat'
      container.appendChild(b)
      vi.advanceTimersByTime(400)
    })
    expect(screen.getByText('먹으면 한 번 눌러요')).toBeTruthy()
  })

  it('Esc로 이 단계를 닫을 수 있고, 아래 창이 열려 있으면 Esc가 안내를 닫지 않음', () => {
    renderAt('/today', eatScreen)
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.appendChild(dialog)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(getGuideState().done).toEqual([])
    dialog.remove()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(getGuideState().done).toEqual(['eat'])
  })

  it('화면 읽기: 안내 글이 role=status 안에 있고 마지막 단계는 "끝내기"', () => {
    renderAt('/history', <section className="history-cal" />)
    expect(screen.getByRole('status').textContent).toContain('돌아보기에서 확인해요')
    expect(screen.getByRole('button', { name: '끝내기' })).toBeTruthy()
  })

  it('단계 없는 화면에는 아무것도 안 뜸', () => {
    renderAt('/me', <main />)
    expect(document.querySelector('.guide-bubble')).toBeNull()
  })
})

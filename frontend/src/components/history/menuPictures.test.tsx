import { cleanup, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import type { EndedPlan } from '@/services/api/historyService'
import { DayLookSheet } from './DayLookSheet'
import { EndedPlanCard } from './EndedPlanCard'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})
afterEach(cleanup)

const base = { planId: 4, startDate: '2026-12-01', endDate: '2026-12-03', madeCount: 3, eatenCount: 2 }

describe('돌아보기 메뉴 그림 (G-4)', () => {
  it('지난 판 카드: 그림 열쇠가 있는 메뉴는 그림, 없는 메뉴는 첫 글자', () => {
    const plan = {
      ...base,
      menuNames: ['제육볶음', '엄마 카레'],
      menus: [
        { name: '제육볶음', imageKey: 'm-jeyuk' },
        { name: '엄마 카레', imageKey: null },
      ],
    } as EndedPlan
    const { container } = render(
      <MemoryRouter>
        <EndedPlanCard plan={plan} photo={null} />
      </MemoryRouter>,
    )
    expect(container.querySelectorAll('.menu-stack img')).toHaveLength(1)
    expect(container.querySelector('.menu-stack')?.textContent).toContain('엄')
    expect(container.querySelector('.ended-card__menus')?.textContent).toBe('제육볶음, 엄마 카레')
  })
  it('옛 응답(menus 없음)도 이름만으로 그려짐', () => {
    const plan = { ...base, menuNames: ['카레'] } as EndedPlan
    const { container } = render(
      <MemoryRouter>
        <EndedPlanCard plan={plan} photo={null} />
      </MemoryRouter>,
    )
    expect(container.querySelector('.menu-stack')?.textContent).toBe('카')
  })
  it('그날 기록: 통마다 메뉴 그림, 메뉴 없는 통은 그림 줄 없음', () => {
    const rows = [
      { planId: 4, containerId: 1, menuName: '닭가슴살 카레', menuImageKey: 'f-curry', status: 'EATEN' },
      { planId: 4, containerId: 2, menuName: '엄마 밥', menuImageKey: null, status: 'EATEN' },
      { planId: 4, containerId: 3, menuName: null, menuImageKey: null, status: 'UNDECIDED' },
    ] as never
    const { baseElement } = render(
      <FeedbackProvider>
        <DayLookSheet open date="2026-12-02" containers={rows} failed={false} devicePhotos={new Map()} classPhotos={[]} onClose={() => undefined} />
      </FeedbackProvider>,
    )
    const rowEls = baseElement.querySelectorAll('.day-record__row')
    expect(rowEls).toHaveLength(3)
    expect(rowEls[0].querySelector('img')).not.toBeNull()
    expect(rowEls[1].querySelector('.menu-thumb')?.textContent).toBe('엄')
    expect(rowEls[2].querySelector('.menu-thumb')).toBeNull()
  })
})

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { completeStep, currentStep, EMPTY_GUIDE_STATE } from '@/domain/guide/guide'
import { PATHS } from '@/router/screens'
import { getGuideState, resetGuideStateCache, saveGuideState } from '@/services/device/guideState'
import GuidePage from './GuidePage'

beforeEach(() => {
  window.localStorage.clear()
  resetGuideStateCache()
})
afterEach(cleanup)

const setup = () =>
  render(
    <FeedbackProvider>
      <MemoryRouter initialEntries={[PATHS.guide]}>
        <Routes>
          <Route path={PATHS.guide} element={<GuidePage />} />
          <Route path={PATHS.today} element={<p>오늘 화면</p>} />
          <Route path={PATHS.me} element={<p>내 정보 화면</p>} />
        </Routes>
      </MemoryRouter>
    </FeedbackProvider>,
  )

describe('29 사용 방법 보기', () => {
  it('단계별 설명 5개와 반 챌린지 쓰는 법이 그림과 함께 있음', () => {
    setup()
    for (const t of ['1. 먹을 날 고르기', '2. 몇 통 만들지 정하기', '3. 만든 통 기록하기', '4. 먹으면 "먹음" 누르기', '5. 돌아보기', '반 챌린지 쓰는 법']) {
      expect(screen.getByRole('heading', { name: t })).toBeTruthy()
    }
    expect(document.querySelectorAll('svg.guide-art')).toHaveLength(6)
    expect(screen.getByText(/초대 번호 넣기/)).toBeTruthy()
  })

  it('"따라하기 다시 시작"은 끝낸 단계와 건너뛰기를 지우고 오늘 화면으로 보냄', () => {
    saveGuideState({ ...completeStep(EMPTY_GUIDE_STATE, 'eat'), skipped: true })
    setup()
    fireEvent.click(screen.getByRole('button', { name: '따라하기 다시 시작' }))
    expect(getGuideState()).toEqual(EMPTY_GUIDE_STATE)
    expect(currentStep(PATHS.today, getGuideState())?.id).toBe('eat')
    expect(screen.getByText('오늘 화면')).toBeTruthy()
  })
})

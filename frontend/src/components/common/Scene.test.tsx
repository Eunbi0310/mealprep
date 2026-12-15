import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { cheerStageOf, Scene, SCENES, type SceneName } from './Scene'

describe('Scene 장면 그림', () => {
  it('꾸밈 그림이라 화면 읽기에서 건너뜀(alt 비움, aria-hidden)', () => {
    const { container } = render(<Scene name="start" />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('aria-hidden')).toBe('true')
    expect(img.className).toContain('scene--start')
  })

  it('이름마다 가로·세로 크기를 가짐', () => {
    for (const name of Object.keys(SCENES) as SceneName[]) {
      const { container } = render(<Scene name={name} />)
      const img = container.querySelector('img')!
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0)
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0)
    }
  })

  it('그림을 못 불러오면 빈 자리 없이 사라짐', () => {
    const { container } = render(<Scene name="error" />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
  })
})

describe('cheerStageOf 먹은 만큼 바뀌는 응원', () => {
  it.each([
    [0, 7, 7, 0],
    [1, 7, 6, 1],
    [3, 7, 4, 1],
    [4, 7, 3, 2],
    [5, 7, 2, 2],
    [6, 7, 1, 3],
    [0, 0, 0, 0],
    [0, 1, 1, 0],
    [1, 2, 1, 3],
    [2, 7, 1, 3], // 못 먹음이 섞여도 마지막 한 통이 남으면 3
  ])('먹음 %i · 만듦 %i · 남음 %i → 단계 %i', (eaten, made, left, stage) => {
    expect(cheerStageOf(eaten, made, left)).toBe(stage)
  })
})

/**
 * 수 맞추기 오류 글 (GAP-12, 브라우저 시험 1회차)
 * - 범위 밖 값을 넣으면 칸은 원래 값으로 돌아가고 오류 글이 나옴
 * - 그 뒤 원래 값과 같은 수를 다시 넣어도(값이 바뀌지 않아도) 맞는 값이므로 오류 글이 사라져야 함
 * - 03 · 08 · 13 · 18이 모두 이 부품을 씀
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Stepper } from './Stepper'

const RANGE_ERROR = '1통부터 28통까지 넣을 수 있어요'

function Harness({ start = 3, validate }: { start?: number; validate?: (n: number) => string | null }) {
  const [value, setValue] = useState(start)
  return (
    <Stepper
      label="만들 통 수"
      min={1}
      max={28}
      value={value}
      onChange={setValue}
      unit="통"
      errorText={RANGE_ERROR}
      validate={validate}
    />
  )
}

const box = () => screen.getByRole('textbox', { name: '만들 통 수, 단위 통' }) as HTMLInputElement
/** e2e setStepper와 같은 손놀림: 칸에 글자를 넣고 초점을 옮김 */
const typeAndLeave = (v: string) => {
  fireEvent.change(box(), { target: { value: v } })
  fireEvent.blur(box())
}
const errorText = () => screen.getByRole('alert').textContent ?? ''

afterEach(cleanup)

describe('Stepper 오류 글 (GAP-12)', () => {
  it('0을 넣으면 원래 값 3으로 돌아가고 오류 글', () => {
    render(<Harness />)
    typeAndLeave('0')
    expect(box().value).toBe('3')
    expect(errorText()).toContain(RANGE_ERROR)
    expect(box().getAttribute('aria-invalid')).toBe('true')
  })

  it('0 → 원래 값 3을 다시 넣으면 오류 글이 사라짐', () => {
    render(<Harness />)
    typeAndLeave('0')
    typeAndLeave('3')
    expect(box().value).toBe('3')
    expect(errorText()).toBe('')
    expect(box().getAttribute('aria-invalid')).toBeNull()
  })

  it('0 → 다른 맞는 값 4도 오류 글이 사라짐 (지금처럼)', () => {
    render(<Harness />)
    typeAndLeave('0')
    typeAndLeave('4')
    expect(box().value).toBe('4')
    expect(errorText()).toBe('')
  })

  it('화면별 검사(validate)에 걸린 뒤 원래 값을 다시 넣어도 오류 글이 사라짐 (13 체크한 통보다 적게)', () => {
    render(<Harness start={5} validate={(n) => (n < 4 ? '체크한 통보다 적게 줄일 수 없어요' : null)} />)
    typeAndLeave('2')
    expect(box().value).toBe('5')
    expect(errorText()).toContain('체크한 통보다 적게 줄일 수 없어요')
    typeAndLeave('5')
    expect(errorText()).toBe('')
  })

  it('오류 없이 같은 값으로 초점만 옮기면 아무 일 없음', () => {
    render(<Harness />)
    fireEvent.blur(box())
    expect(box().value).toBe('3')
    expect(errorText()).toBe('')
  })
})

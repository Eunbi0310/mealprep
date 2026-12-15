import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { SignupSheet } from './SignupSheet'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

afterEach(cleanup)

function setup(onStart = vi.fn()) {
  render(
    <MemoryRouter>
      <FeedbackProvider>
        <SignupSheet open onDismiss={() => undefined} onStart={onStart} />
      </FeedbackProvider>
    </MemoryRouter>,
  )
  return onStart
}

describe('04 체험판 시작 안내', () => {
  it('14세 확인란은 없고 처리방침 동의란만 있음', () => {
    setup()
    expect(screen.queryByText(/만 14세/)).toBeNull()
    expect(screen.getByText('개인정보 처리방침에 동의해요 (필수)')).toBeTruthy()
  })
  it('다시 들어올 수 없다는 것을 미리 알림', () => {
    setup()
    expect(screen.getByText('이 브라우저에만 기록이 남아요')).toBeTruthy()
    expect(screen.getByText('로그아웃하거나 기록을 지우면 다시 들어올 수 없어요.')).toBeTruthy()
  })
  it('동의 전에는 시작이 안 되고, 동의하면 시작함', () => {
    const onStart = setup()
    const start = screen.getByRole('button', { name: '체험판 시작하기' })
    expect(start.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(start)
    expect(onStart).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('개인정보 처리방침에 동의해요 (필수)'))
    expect(start.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(start)
    expect(onStart).toHaveBeenCalledTimes(1)
  })
})

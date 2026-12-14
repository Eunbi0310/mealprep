import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from './FeedbackProvider'
import { useFeedback } from './feedbackContext'

/** 아래 창을 연 채 "되돌리기" 알림 띠를 띄우는 화면 (13 사진 빼기와 같은 모양) */
function SheetWithToast({ onUndo }: { onUndo: () => void }) {
  const { toast } = useFeedback()
  const [open, setOpen] = useState(true)
  return (
    <>
      <dialog open={open} data-testid="sheet" className={open ? undefined : 'is-closing'}>
        <button type="button" onClick={() => toast('사진을 뺐어요', { actionText: '되돌리기', onAction: onUndo })}>
          사진 빼기
        </button>
      </dialog>
      <button type="button" onClick={() => setOpen(false)}>
        창 닫기
      </button>
    </>
  )
}

afterEach(cleanup)

describe('알림 띠와 아래 창', () => {
  it('아래 창이 열려 있으면 알림 띠를 창 안에 그려 "되돌리기"를 누를 수 있음', async () => {
    const onUndo = vi.fn()
    render(
      <FeedbackProvider>
        <SheetWithToast onUndo={onUndo} />
      </FeedbackProvider>,
    )
    fireEvent.click(screen.getByText('사진 빼기'))
    const undo = await screen.findByText('되돌리기')
    expect(screen.getByTestId('sheet').contains(undo)).toBe(true)
    fireEvent.click(undo)
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('창이 닫히면 알림 띠는 창 밖(본문)으로 돌아옴', async () => {
    render(
      <FeedbackProvider>
        <SheetWithToast onUndo={() => undefined} />
      </FeedbackProvider>,
    )
    fireEvent.click(screen.getByText('사진 빼기'))
    await screen.findByText('되돌리기')
    act(() => {
      fireEvent.click(screen.getByText('창 닫기'))
    })
    await waitFor(() => expect(screen.getByTestId('sheet').contains(screen.getByText('되돌리기'))).toBe(false))
    expect(screen.getByText('되돌리기')).toBeTruthy()
  })
})

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { InviteCodeCard } from './InviteCodeCard'

const challenge = { name: '우리 반', inviteCode: 'K7M2QX', startDate: '2026-12-16', endDate: '2026-12-22' }

function setup(opts: { touch: boolean; share?: unknown; writeText?: ReturnType<typeof vi.fn> }) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: opts.touch && q.includes('coarse'), media: q, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('navigator', { share: opts.share, clipboard: { writeText: opts.writeText ?? vi.fn().mockResolvedValue(undefined) } })
  render(
    <FeedbackProvider>
      <InviteCodeCard challenge={challenge} />
    </FeedbackProvider>,
  )
}
afterEach(cleanup)

describe('반에 공유 (창 없이 바로, H-3)', () => {
  it('휴대폰(손가락 화면 + 공유 기능)은 공유 창: 본문(text)과 링크(url)를 따로 넘김', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setup({ touch: true, share })
    fireEvent.click(screen.getByRole('button', { name: /반에 공유/ }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    const arg = share.mock.calls[0][0] as { text: string; url: string }
    expect(arg.url).toBe(`${window.location.origin}/challenge/join?code=K7M2QX`)
    expect(arg.text).toContain('초대 번호: K7M2QX')
    expect(arg.text).not.toContain('http')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('휴대폰에서 공유 창을 그냥 닫으면 아무 일 없음(복사 안 함)', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }))
    const writeText = vi.fn()
    setup({ touch: true, share, writeText })
    fireEvent.click(screen.getByRole('button', { name: /반에 공유/ }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(writeText).not.toHaveBeenCalled()
  })

  it('컴퓨터(손가락 화면 아님)는 공유 기능이 있어도 공유 글을 복사하고 안내함, 링크는 맨 끝 한 줄', async () => {
    const share = vi.fn()
    const writeText = vi.fn().mockResolvedValue(undefined)
    setup({ touch: false, share, writeText })
    fireEvent.click(screen.getByRole('button', { name: /반에 공유/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(share).not.toHaveBeenCalled()
    const lines = (writeText.mock.calls[0][0] as string).split('\n')
    expect(lines.at(-1)).toBe(`${window.location.origin}/challenge/join?code=K7M2QX`)
    expect(lines).toHaveLength(8)
    expect((await screen.findAllByText('초대 글을 복사했어요. 대화방에 붙여 넣어 주세요')).length).toBeGreaterThan(0)
  })

  it('공유 기능이 없는 휴대폰도 복사', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setup({ touch: true, share: undefined, writeText })
    fireEvent.click(screen.getByRole('button', { name: /반에 공유/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
  })
})

import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { closeDeviceDb } from '@/services/device/db'
import { createQueryClient } from '@/store'
import { EatenPhotoSheet } from './EatenPhotoSheet'

vi.mock('@/services/device/pickFile', () => ({
  pickImageFile: vi.fn(async () => new File(['raw'], 'a.jpg', { type: 'image/jpeg' })),
}))
vi.mock('@/services/device/photoResize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/device/photoResize')>()),
  shrinkPhoto: vi.fn(async () => ({ blob: new Blob(['shrunk'], { type: 'image/jpeg' }), width: 720, height: 540 })),
}))

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const target = { planId: 7, containerId: 3, menu: { kind: 'MY_MENU' as const, recipeId: null, recipeVersion: null, name: '엄마표 제육', myMenuId: 77 } }

let sent: Array<{ url: string; method: string; form: FormData | null; auth: string | null }>
let respond: () => Response | Promise<Response>
const onDone = vi.fn()
const onRejected = vi.fn(() => false)

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  await closeDeviceDb()
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  sent = []
  onDone.mockClear()
  respond = () => json(200, { container: { containerId: 3, mealDayOrder: 2, status: 'EATEN' }, progress: { madeCount: 5, eatenCount: 3, remainingCount: 2 }, lateCheck: false, alreadyApplied: false, photoId: 9001 })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, method: init.method ?? 'GET', form: init.body instanceof FormData ? init.body : null, auth: new Headers(init.headers).get('Authorization') })
      return respond()
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
})

function renderSheet() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <EatenPhotoSheet open target={target} method="AT_THE_TIME" screenOpenedAt="2027-02-02T12:30:58+09:00" onDone={onDone} onRejected={onRejected} onClose={() => {}} />
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

async function pickPhoto() {
  fireEvent.click(screen.getByRole('button', { name: '사진 고르기' }))
  await screen.findByRole('button', { name: '다른 사진 고르기' })
}

describe('28 먹음 사진 아래 창', () => {
  it('사진을 고르기 전에는 남기기 단추가 눌리지 않음 (사진 필수)', () => {
    renderSheet()
    expect((screen.getByRole('button', { name: '먹음으로 남기기' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('사진을 먼저 골라 주세요')).toBeTruthy()
    expect(sent).toHaveLength(0)
  })

  it('사진을 고르고 남기면 multipart 한 요청(PUT 사진 + 방법 + 시각)을 보내고 끝남', async () => {
    renderSheet()
    await pickPhoto()
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
    expect(sent).toHaveLength(1)
    expect(sent[0].method).toBe('PUT')
    expect(sent[0].url).toBe('http://prep.test/api/prep/plans/7/containers/3/eaten-photo')
    expect(sent[0].auth).toMatch(/^Bearer /)
    const form = sent[0].form!
    expect((form.get('photo') as File).type).toBe('image/jpeg')
    expect(form.get('method')).toBe('AT_THE_TIME')
    expect(String(form.get('pressedAt'))).toMatch(/\+09:00$/)
    expect(form.get('screenOpenedAt')).toBe('2027-02-02T12:30:58+09:00')
  })

  it('끊겼으면(onLine 거짓) 보내지 않고 "연결되면 다시 눌러 주세요", 사진은 그대로', async () => {
    renderSheet()
    await pickPhoto()
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    expect(await screen.findByText('연결되면 다시 눌러 주세요')).toBeTruthy()
    expect(sent).toHaveLength(0)
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '다른 사진 고르기' })).toBeTruthy()
  })

  it('요청이 연결 오류로 실패해도 "연결되면 다시 눌러 주세요" (보낼 목록에 넣지 않음)', async () => {
    respond = () => {
      throw new TypeError('Failed to fetch')
    }
    renderSheet()
    await pickPhoto()
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    expect(await screen.findByText('연결되면 다시 눌러 주세요')).toBeTruthy()
    expect(onDone).not.toHaveBeenCalled()
    // 연결이 돌아온 뒤 다시 누르면 남겨짐
    respond = () => json(200, { container: { containerId: 3, mealDayOrder: 2, status: 'EATEN' }, progress: { madeCount: 5, eatenCount: 3, remainingCount: 2 }, lateCheck: false, alreadyApplied: false, photoId: 9001 })
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })

  it('서버가 거절하면(413) 서버 문구를 그대로 보이고 끝나지 않음', async () => {
    respond = () => json(413, { code: 'PHOTO_TOO_LARGE', message: '사진이 너무 커요. 다시 골라 주세요', details: [], context: null })
    renderSheet()
    await pickPhoto()
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    expect(await screen.findByText('사진이 너무 커요. 다시 골라 주세요')).toBeTruthy()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('ALL_CONTAINERS_CHECKED 같은 코드는 부모가 먼저 받아 처리할 수 있음', async () => {
    respond = () => json(409, { code: 'ALL_CONTAINERS_CHECKED', message: '모두 체크됨', details: [], context: null })
    onRejected.mockReturnValueOnce(true)
    renderSheet()
    await pickPhoto()
    fireEvent.click(screen.getByRole('button', { name: '먹음으로 남기기' }))
    await waitFor(() => expect(onRejected).toHaveBeenCalledWith('ALL_CONTAINERS_CHECKED'))
    expect(screen.queryByText('모두 체크됨')).toBeNull()
  })
})

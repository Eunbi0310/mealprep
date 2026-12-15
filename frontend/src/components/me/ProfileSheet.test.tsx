import 'fake-indexeddb/auto'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FeedbackProvider } from '@/components/common/FeedbackProvider'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import type { MyAccount } from '@/hooks/useProfile'
import { createQueryClient } from '@/store'
import { ProfileSheet } from './ProfileSheet'

configure({ asyncUtilTimeout: 5000 })

vi.mock('@/services/device/pickFile', () => ({ pickImageFile: vi.fn(async () => new File(['x'], 'a.jpg', { type: 'image/jpeg' })) }))
vi.mock('@/services/device/profilePhoto', () => ({ prepareProfilePhoto: vi.fn(async () => new Blob(['small'], { type: 'image/jpeg' })) }))

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
let calls: Array<{ url: string; method: string; body: unknown }>
let responder: (url: string, method: string) => Response | null

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(() => {
  window.__runtime_config__ = { PREP_HOST: 'http://prep.test', RECIPE_HOST: 'http://recipe.test', AUTH_MODE: 'dev', DEV_USER_SUB: 'tester-b', APP_VERSION: '0.1.0' }
  calls = []
  responder = () => null
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : (init?.body ?? null) })
      return responder(url, method) ?? json(404, { code: 'PHOTO_NOT_FOUND', message: '없음', details: [], context: null })
    }),
  )
})

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
})

const member = (profile: MyAccount['profile']): MyAccount => ({ accountType: 'MEMBER', loginId: 'bab_sim01', nickname: '도시락왕', profile }) as MyAccount

function renderSheet(account: MyAccount, trial = false) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <FeedbackProvider>
        <MemoryRouter>
          <ProfileSheet open onClose={() => {}} account={account} trial={trial} />
        </MemoryRouter>
      </FeedbackProvider>
    </QueryClientProvider>,
  )
}

describe('21 프로필 창 (G-2)', () => {
  it('기본 그림 고르기: P35 PUT {avatarKey}, 사진 없으면 "사진 지우기" 단추 없음', async () => {
    responder = (url, m) => (m === 'PUT' && url.endsWith('/members/me/profile-avatar') ? json(200, { avatarKey: 'p-face3', photoId: null }) : null)
    renderSheet(member({ avatarKey: null, photoId: null }))
    expect(screen.queryByRole('button', { name: '사진 지우기' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '그림 3' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/profile-avatar'))).toBe(true))
    expect(calls.find((c) => c.url.endsWith('/profile-avatar'))?.body).toEqual({ avatarKey: 'p-face3' })
    expect(await screen.findByText('프로필 그림을 골랐어요')).toBeTruthy()
  })

  it('닉네임 첫 글자로 돌아가기는 avatarKey null을 보냄', async () => {
    responder = (_url, m) => (m === 'PUT' ? json(200, { avatarKey: null, photoId: null }) : null)
    renderSheet(member({ avatarKey: 'p-rice', photoId: null }))
    fireEvent.click(screen.getByRole('button', { name: '닉네임 첫 글자' }))
    await waitFor(() => expect(calls.find((c) => c.url.endsWith('/profile-avatar'))?.body).toEqual({ avatarKey: null }))
  })

  it('고른 그림은 눌린 표시(aria-pressed), 사진이 있으면 어느 그림도 눌린 표시 없음 + 안내', () => {
    renderSheet(member({ avatarKey: 'p-rice', photoId: null }))
    expect(screen.getByRole('button', { name: '그림 6' }).getAttribute('aria-pressed')).toBe('true')
    cleanup()
    renderSheet(member({ avatarKey: 'p-rice', photoId: 77 }))
    expect(screen.getByRole('button', { name: '그림 6' }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText(/그림을 고르면 올린 사진은 지워져요/)).toBeTruthy()
  })

  it('사진 올리기: 줄인 사진을 multipart로 P36에 보냄 (이름 photo)', async () => {
    responder = (url, m) => (m === 'PUT' && url.endsWith('/profile-photo') ? json(200, { avatarKey: null, photoId: 7002 }) : null)
    renderSheet(member({ avatarKey: null, photoId: null }))
    fireEvent.click(screen.getByRole('button', { name: '사진 올리기' }))
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/profile-photo') && c.method === 'PUT')).toBe(true))
    const sent = calls.find((c) => c.url.endsWith('/profile-photo'))?.body as FormData
    expect(sent.get('photo')).toBeInstanceOf(Blob)
    expect(await screen.findByText('프로필 사진을 바꿨어요')).toBeTruthy()
  })

  it('사진 지우기: P37 DELETE', async () => {
    responder = (_url, m) => (m === 'DELETE' ? json(200, { avatarKey: 'p-rice', photoId: null }) : null)
    renderSheet(member({ avatarKey: 'p-rice', photoId: 7001 }))
    fireEvent.click(screen.getByRole('button', { name: '사진 지우기' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/members/me/profile-photo'))).toBe(true))
    expect(await screen.findByText('프로필 사진을 지웠어요')).toBeTruthy()
  })

  it('서버 오류 문구(413 등)를 그대로 보임', async () => {
    responder = (_url, m) => (m === 'PUT' ? json(413, { code: 'PHOTO_TOO_LARGE', message: '사진이 너무 커요. 다시 골라 주세요', details: [], context: null }) : null)
    renderSheet(member({ avatarKey: null, photoId: null }))
    fireEvent.click(screen.getByRole('button', { name: '사진 올리기' }))
    expect(await screen.findByText('사진이 너무 커요. 다시 골라 주세요')).toBeTruthy()
  })

  it('체험판은 바꾸기 단추 없이 가입 안내만 (TC-144 화면 몫), 서버를 부르지 않음', () => {
    renderSheet({ accountType: 'TRIAL', loginId: null, nickname: null, profile: null } as MyAccount, true)
    expect(screen.getByText(/체험판은 프로필 그림을 바꿀 수 없어요/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '회원으로 바꾸기' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: '그림 1' })).toBeNull()
    expect(screen.queryByRole('button', { name: '사진 올리기' })).toBeNull()
    expect(calls).toHaveLength(0)
  })
})

describe('프로필 그림 보이는 차례 (사진 → 기본 그림 → 첫 글자)', () => {
  const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={createQueryClient()}>{ui}</QueryClientProvider>)

  it('사진을 받으면 사진', async () => {
    responder = (url) => (url.endsWith('/profile-photos/7001') ? new Response('x', { status: 200, headers: { 'Content-Type': 'image/jpeg' } }) : null)
    const { container } = wrap(<ProfileAvatar profile={{ avatarKey: 'p-rice', photoId: 7001 }} nickname="밥" size={40} />)
    await waitFor(() => expect(container.querySelector('[data-avatar="photo"]')).toBeTruthy())
  })

  it('사진을 못 받으면(404) 고른 그림으로, 그림도 모르면 첫 글자로', async () => {
    const { container } = wrap(<ProfileAvatar profile={{ avatarKey: 'p-rice', photoId: 7001 }} nickname="밥" size={40} />)
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/profile-photos/7001'))).toBe(true))
    expect(container.querySelector('[data-avatar="avatar"]')).toBeTruthy()
    cleanup()
    const second = wrap(<ProfileAvatar profile={{ avatarKey: 'p-never-seen', photoId: null }} nickname="밥심" size={40} />)
    expect(second.container.querySelector('[data-avatar="initial"]')?.textContent).toBe('밥')
  })

  it('사진이 없으면 프로필 사진을 부르지 않음 (TC: 불필요한 요청 0)', () => {
    wrap(<ProfileAvatar profile={{ avatarKey: null, photoId: null }} nickname="밥심" size={40} />)
    expect(calls).toHaveLength(0)
  })
})

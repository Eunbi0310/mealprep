import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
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

afterEach(() => {
  cleanup()
  delete window.__runtime_config__
})

function setup(cfg: Record<string, string>) {
  window.__runtime_config__ = { PREP_HOST: 'x', RECIPE_HOST: 'y', ...cfg }
  render(
    <MemoryRouter>
      <FeedbackProvider>
        <SignupSheet open mode="relogin" onDismiss={() => undefined} onLogin={() => undefined} />
      </FeedbackProvider>
    </MemoryRouter>,
  )
}

describe('04 가입 안내 로그인 단추', () => {
  it('cognito + 카카오 연결 빈 값: 구글 단추만', () => {
    setup({ AUTH_MODE: 'cognito', COGNITO_IDP_KAKAO: '', COGNITO_IDP_GOOGLE: 'Google' })
    expect(screen.queryByText('카카오 로그인')).toBeNull()
    expect(screen.getByText('Google 계정으로 계속하기')).toBeTruthy()
  })
  it('cognito + 두 연결 모두 있으면 둘 다', () => {
    setup({ AUTH_MODE: 'cognito', COGNITO_IDP_KAKAO: 'Kakao', COGNITO_IDP_GOOGLE: 'Google' })
    expect(screen.getByText('카카오 로그인')).toBeTruthy()
    expect(screen.getByText('Google 계정으로 계속하기')).toBeTruthy()
  })
  it('dev는 설정과 상관없이 둘 다 (동작 그대로)', () => {
    setup({ AUTH_MODE: 'dev', COGNITO_IDP_KAKAO: '', COGNITO_IDP_GOOGLE: 'Google' })
    expect(screen.getByText('카카오 로그인')).toBeTruthy()
    expect(screen.getByText('Google 계정으로 계속하기')).toBeTruthy()
  })
  it('dev + per-device: 체험 계정 단추 하나와 안내, 소셜 단추 없음', () => {
    setup({ AUTH_MODE: 'dev', DEV_USER_SUB: 'per-device' })
    expect(screen.getByText('체험 계정으로 시작하기')).toBeTruthy()
    expect(screen.queryByText('카카오 로그인')).toBeNull()
    expect(screen.queryByText('Google 계정으로 계속하기')).toBeNull()
    expect(screen.getByText('이 브라우저에만 기록이 남아요')).toBeTruthy()
    expect(screen.getByText('브라우저를 바꾸거나 기록을 지우면 처음부터 시작해요.')).toBeTruthy()
  })
  it('dev + 고정 값: 지금처럼 카카오 · 구글', () => {
    setup({ AUTH_MODE: 'dev', DEV_USER_SUB: 'local-tester-01' })
    expect(screen.queryByText('체험 계정으로 시작하기')).toBeNull()
    expect(screen.getByText('카카오 로그인')).toBeTruthy()
  })
})

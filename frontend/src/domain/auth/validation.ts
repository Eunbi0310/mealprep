/**
 * 가입·로그인 입력 검사 (23 회원가입, 서버 규칙과 같음: prep yaml SignupRequest, dev-plan D-53)
 * - 서버가 마지막 판단을 하지만, 화면에서 먼저 알려 주어 한 번에 고치게 함
 * - 문구는 탓하는 말 없이 "이렇게 적어 주세요"로
 */

export const LOGIN_ID_PATTERN = /^[A-Za-z0-9_]{4,20}$/
export const NICKNAME_PATTERN = /^[가-힣A-Za-z0-9]{2,10}$/
export const PASSWORD_MIN = 8
export const PASSWORD_MAX = 64

export const SIGNUP_TEXT = {
  loginId: '아이디는 영문·숫자·밑줄(_) 4 ~ 20자로 적어 주세요',
  password: '비밀번호는 영문과 숫자를 함께 8 ~ 64자로 적어 주세요',
  passwordSameAsId: '아이디와 다른 비밀번호를 적어 주세요',
  passwordConfirm: '비밀번호가 서로 달라요. 다시 확인해 주세요',
  nickname: '닉네임은 한글·영문·숫자 2 ~ 10자로 적어 주세요',
  agree: '개인정보 처리방침에 동의해 주세요',
} as const

export type SignupField = 'loginId' | 'password' | 'passwordConfirm' | 'nickname' | 'agree'
export type SignupErrors = Partial<Record<SignupField, string>>

export interface SignupInput {
  loginId: string
  password: string
  passwordConfirm: string
  nickname: string
  agreed: boolean
}

export function checkLoginId(loginId: string): string | null {
  return LOGIN_ID_PATTERN.test(loginId) ? null : SIGNUP_TEXT.loginId
}

export function checkPassword(password: string, loginId: string): string | null {
  const okLength = password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX
  if (!okLength || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return SIGNUP_TEXT.password
  if (password.toLowerCase() === loginId.toLowerCase()) return SIGNUP_TEXT.passwordSameAsId
  return null
}

export function checkNickname(nickname: string): string | null {
  return NICKNAME_PATTERN.test(nickname.trim()) ? null : SIGNUP_TEXT.nickname
}

/** 칸마다 오류 문구. 비어 있으면 보낼 수 있음 */
export function validateSignup(input: SignupInput): SignupErrors {
  const errors: SignupErrors = {}
  const loginId = checkLoginId(input.loginId)
  if (loginId) errors.loginId = loginId
  const password = checkPassword(input.password, input.loginId)
  if (password) errors.password = password
  else if (input.password !== input.passwordConfirm) errors.passwordConfirm = SIGNUP_TEXT.passwordConfirm
  const nickname = checkNickname(input.nickname)
  if (nickname) errors.nickname = nickname
  if (!input.agreed) errors.agree = SIGNUP_TEXT.agree
  return errors
}

/** 로그인은 칸이 비었는지만 봄 (맞고 틀림은 서버가 같은 문구로 알림) */
export function validateLogin(loginId: string, password: string): { loginId?: string; password?: string } {
  const errors: { loginId?: string; password?: string } = {}
  if (loginId.trim() === '') errors.loginId = '아이디를 적어 주세요'
  if (password === '') errors.password = '비밀번호를 적어 주세요'
  return errors
}

/** 로그인 잠금(429) 문구: 서버가 준 남은 초가 있으면 분으로 알려 줌, 없으면 서버 문구 그대로 */
export function lockedText(serverMessage: string, retryAfterSeconds: unknown): string {
  const sec = Number(retryAfterSeconds)
  if (!Number.isFinite(sec) || sec <= 0) return serverMessage
  return `여러 번 틀려서 잠깐 잠겼어요. ${Math.ceil(sec / 60)}분 뒤 다시 해 주세요`
}

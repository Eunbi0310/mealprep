/**
 * 지금 로그인한 계정 (21 내 정보 위쪽 줄, 24 · 23)
 * - 체험판(TRIAL)은 아이디·닉네임이 없음. 회원(MEMBER)은 닉네임·아이디가 있음
 */
import { getSessionAccount } from '@/services/auth/tokenSession'
import type { AccountInfo } from '@/services/api/authService'

export function isTrialAccountInfo(account: AccountInfo | null): boolean {
  return account?.accountType === 'TRIAL'
}

/** 지금 계정이 체험판인지 */
export function isTrialAccount(): boolean {
  return isTrialAccountInfo(getSessionAccount())
}

/** 21 첫 줄 글: 회원은 "닉네임 (아이디)", 체험판은 "체험판" */
export function accountLabel(account: AccountInfo | null): string {
  if (!account || account.accountType === 'TRIAL') return '체험판'
  return account.nickname && account.loginId ? `${account.nickname} (${account.loginId})` : (account.nickname ?? account.loginId ?? '회원')
}

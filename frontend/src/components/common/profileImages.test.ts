import { describe, expect, it } from 'vitest'
import { PROFILE_AVATARS, profileAvatarOf } from './profileImages'

describe('프로필 기본 그림', () => {
  it('열쇠는 서버 모양(소문자 p- 앞머리, 30자 이내)이고 겹치지 않음', () => {
    const keys = PROFILE_AVATARS.map((a) => a.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const k of keys) expect(k).toMatch(/^p-[a-z0-9-]{1,27}$/)
    expect(keys).toContain('p-rice')
  })
  it('이름은 "그림 n"으로 성별·나이를 적지 않음', () => {
    for (const a of PROFILE_AVATARS) expect(a.label).toMatch(/^그림 \d+$/)
  })
  it('모르는 열쇠 · null · 빈 값은 undefined (첫 글자로)', () => {
    expect(profileAvatarOf('p-unknown')).toBeUndefined()
    expect(profileAvatarOf(null)).toBeUndefined()
    expect(profileAvatarOf('')).toBeUndefined()
    expect(profileAvatarOf('p-rice')?.src).toBeTruthy()
  })
})

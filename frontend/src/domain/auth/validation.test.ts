import { describe, expect, it } from 'vitest'
import { checkLoginId, checkNickname, checkPassword, lockedText, SIGNUP_TEXT, validateLogin, validateSignup } from './validation'

const ok = { loginId: 'Bab_Sim01', password: 'dosirak2027', passwordConfirm: 'dosirak2027', nickname: '밥심', agreed: true }

describe('가입 입력 검사 (TC-103 화면 쪽)', () => {
  it('맞는 값은 오류 없음', () => {
    expect(validateSignup(ok)).toEqual({})
  })
  it('아이디: 3자·21자·한글·빈칸은 안 됨, 4자·20자·밑줄은 됨', () => {
    for (const bad of ['abc', 'a'.repeat(21), '밥심이네요', 'ab cd', 'ab-cd']) expect(checkLoginId(bad)).toBe(SIGNUP_TEXT.loginId)
    for (const good of ['abcd', 'a'.repeat(20), 'a_b_c_d']) expect(checkLoginId(good)).toBeNull()
  })
  it('비밀번호: 7자·숫자만·영문만·65자는 안 됨, 8자(영문+숫자)는 됨', () => {
    for (const bad of ['abc1234', '12345678', 'abcdefgh', `a1${'x'.repeat(63)}`]) expect(checkPassword(bad, 'tester')).toBe(SIGNUP_TEXT.password)
    expect(checkPassword('abcd1234', 'tester')).toBeNull()
    expect(checkPassword(`a1${'x'.repeat(62)}`, 'tester')).toBeNull()
  })
  it('비밀번호가 아이디와 같으면(대소문자 달라도) 안 됨', () => {
    expect(checkPassword('Abcd1234', 'abcd1234')).toBe(SIGNUP_TEXT.passwordSameAsId)
  })
  it('닉네임: 1자·11자·특수문자는 안 됨, 앞뒤 빈칸은 뗌', () => {
    for (const bad of ['밥', '가'.repeat(11), '밥심!', '밥 심']) expect(checkNickname(bad)).toBe(SIGNUP_TEXT.nickname)
    expect(checkNickname('  밥심  ')).toBeNull()
  })
  it('비밀번호 다시와 다르면 그 칸에 오류, 동의 안 하면 agree 오류', () => {
    const errors = validateSignup({ ...ok, passwordConfirm: 'dosirak2028', agreed: false })
    expect(errors.passwordConfirm).toBe(SIGNUP_TEXT.passwordConfirm)
    expect(errors.agree).toBe(SIGNUP_TEXT.agree)
  })
  it('로그인은 빈칸만 막음', () => {
    expect(validateLogin('', '')).toEqual({ loginId: '아이디를 적어 주세요', password: '비밀번호를 적어 주세요' })
    expect(validateLogin('a', 'b')).toEqual({})
  })
  it('잠금 문구: 남은 초를 올림한 분으로, 값이 없으면 서버 문구', () => {
    expect(lockedText('서버', 540)).toBe('여러 번 틀려서 잠깐 잠겼어요. 9분 뒤 다시 해 주세요')
    expect(lockedText('서버', 61)).toContain('2분')
    expect(lockedText('서버', undefined)).toBe('서버')
  })
})

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { wipeDeviceData } from '@/services/device/wipe'
import { getAuthorizationHeader, getSessionSub } from './authSession'
import { clearDeviceSub, DEVICE_SUB_KEY, peekDevSub, resolveDevSub } from './devSub'

const cfg = (sub: string) => {
  window.__runtime_config__ = { PREP_HOST: 'x', RECIPE_HOST: 'y', AUTH_MODE: 'dev', DEV_USER_SUB: sub }
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  clearDeviceSub()
  delete window.__runtime_config__
})

describe('per-device 사용자 번호', () => {
  it('처음 필요할 때 trial-UUID(42자)를 만들어 저장하고 다시 쓰면 같은 번호', () => {
    cfg('per-device')
    expect(peekDevSub()).toBeNull()
    const a = resolveDevSub()
    expect(a).toMatch(/^trial-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(a).toHaveLength(42)
    expect(localStorage.getItem(DEVICE_SUB_KEY)).toBe(a)
    expect(resolveDevSub()).toBe(a)
    expect(getSessionSub()).toBe(a)
  })
  it('머리글은 게이트웨이 규칙 모양', async () => {
    cfg('per-device')
    const h = await getAuthorizationHeader()
    expect(h).toMatch(/^Bearer dev-([A-Za-z0-9._@:-]{1,128})$/)
    expect(h).toBe(`Bearer dev-${resolveDevSub()}`)
  })
  it('탈퇴(기기 저장소 비우기 · 번호 지우기) 뒤에는 새 번호', async () => {
    cfg('per-device')
    const a = resolveDevSub()
    await wipeDeviceData()
    expect(peekDevSub()).toBeNull()
    expect(resolveDevSub()).not.toBe(a)
    const b = resolveDevSub()
    clearDeviceSub()
    expect(resolveDevSub()).not.toBe(b)
  })
  it('다른 값은 지금처럼 고정', async () => {
    cfg('local-tester-01')
    expect(resolveDevSub()).toBe('local-tester-01')
    expect(localStorage.getItem(DEVICE_SUB_KEY)).toBeNull()
    expect(await getAuthorizationHeader()).toBe('Bearer dev-local-tester-01')
  })
})

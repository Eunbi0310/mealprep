import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingChange } from '@/domain/plan/types'
import { ApiError } from '@/services/api/errors'
import { closeDeviceDb, deviceDb } from '@/services/device/db'
import { OUTBOX_STALE_MS } from './config'
import {
  addOutboxItem,
  getOutboxSnapshot,
  loadOutbox,
  resetOutboxMirror,
  staleCount,
} from './outboxStore'
import { flushOutbox, resetOutboxSync, retryDelayMs, setOutboxHandlers, setOutboxSender, type SentResponse } from './outboxSync'
import type { OutboxItem } from './types'

const SUB = 'tester-1'

function eat(containerId: number): PendingChange {
  return {
    kind: 'statusChange',
    planId: 7,
    containerId,
    body: { newStatus: 'EATEN', method: 'AT_THE_TIME', swapped: false, pressedAt: '2026-12-12T12:00:00+09:00' },
  }
}

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: `${code} 문구`, details: [], context: null, retryAfterSeconds: null })
}

const ok: SentResponse = {
  container: { containerId: 1, mealDayOrder: 1, status: 'EATEN' },
  progress: { madeCount: 5, eatenCount: 1, remainingCount: 4 },
  lateCheck: false,
  alreadyApplied: false,
}

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  window.__runtime_config__ = { AUTH_MODE: 'dev', DEV_USER_SUB: SUB }
  await closeDeviceDb()
  resetOutboxMirror()
  resetOutboxSync()
})

afterEach(() => {
  vi.useRealTimers()
  delete window.__runtime_config__
})

describe('보낼 목록 저장', () => {
  it('더하면 거울이 바로 바뀌고(1초 안 화면) IndexedDB에도 남음', async () => {
    const p = addOutboxItem(SUB, eat(1))
    expect(getOutboxSnapshot()).toHaveLength(0) // 처음 한 번은 기기에서 읽은 뒤 더함
    const item = await p
    expect(getOutboxSnapshot().map((x) => x.key)).toEqual([item.key])
    const db = await deviceDb()
    expect(await db?.get('outbox', item.key)).toMatchObject({ sub: SUB, containerId: 1, schemaVersion: 1 })
  })

  it('멱등 키는 건마다 다르고, 다시 열어도 누른 차례·키 그대로', async () => {
    const a = await addOutboxItem(SUB, eat(1))
    const b = await addOutboxItem(SUB, eat(2))
    expect(a.key).not.toBe(b.key)
    expect(a.key).toMatch(/^[A-Za-z0-9-]{8,64}$/)
    resetOutboxMirror()
    const loaded = await loadOutbox(SUB)
    expect(loaded.map((x) => x.key)).toEqual([a.key, b.key])
  })

  it('오래 못 보낸 건 수 (24시간 기준)', () => {
    const now = Date.parse('2026-12-12T00:00:00Z')
    const item = (createdAt: string) => ({ createdAt }) as OutboxItem
    expect(staleCount([item(new Date(now - OUTBOX_STALE_MS).toISOString()), item(new Date(now - 1000).toISOString())], now)).toBe(1)
  })
})

describe('보낼 목록 보내기 (HL 6.6)', () => {
  it('2xx: 누른 차례대로 처음 키로 보내고 서버 값으로 맞춘 뒤 지움', async () => {
    const sent: string[] = []
    const applied: number[] = []
    setOutboxSender(async (item) => {
      sent.push(item.key)
      return ok
    })
    setOutboxHandlers({ onApplied: (item) => applied.push(item.kind === 'statusChange' ? item.containerId : 0), onRejected: () => {} })
    const a = await addOutboxItem(SUB, eat(1))
    const b = await addOutboxItem(SUB, eat(2))
    await flushOutbox()
    expect(sent).toEqual([a.key, b.key])
    expect(applied).toEqual([1, 2])
    expect(getOutboxSnapshot()).toHaveLength(0)
    expect(await (await deviceDb())?.count('outbox')).toBe(0)
  })

  it('409: 그 건만 지우고 안내한 뒤 다음 건을 보냄', async () => {
    const rejected: string[] = []
    let calls = 0
    setOutboxSender(async () => {
      calls += 1
      if (calls === 1) throw apiError(409, 'ALL_CONTAINERS_CHECKED')
      return ok
    })
    setOutboxHandlers({ onApplied: () => {}, onRejected: (_, e) => rejected.push(e.code) })
    await addOutboxItem(SUB, eat(1))
    await addOutboxItem(SUB, eat(2))
    await flushOutbox()
    expect(rejected).toEqual(['ALL_CONTAINERS_CHECKED'])
    expect(calls).toBe(2)
    expect(getOutboxSnapshot()).toHaveLength(0)
  })

  it('끊김·5xx: 줄 전체를 멈추고 남겨 두었다가 1초 뒤 다시 보냄', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let fail = true
    const sent: number[] = []
    setOutboxSender(async (item) => {
      if (fail) throw apiError(0, 'NETWORK_ERROR')
      sent.push(item.kind === 'statusChange' ? item.containerId : 0)
      return ok
    })
    setOutboxHandlers({ onApplied: () => {}, onRejected: () => {} })
    await addOutboxItem(SUB, eat(1))
    await addOutboxItem(SUB, eat(2))
    await flushOutbox()
    expect(getOutboxSnapshot()).toHaveLength(2)
    expect(sent).toEqual([])
    fail = false
    await vi.advanceTimersByTimeAsync(retryDelayMs(0))
    await flushOutbox()
    expect(sent).toEqual([1, 2])
    expect(getOutboxSnapshot()).toHaveLength(0)
  })

  it('401: 멈추고 보관 (다시 로그인까지)', async () => {
    const held: string[] = []
    setOutboxSender(async () => {
      throw apiError(401, 'UNAUTHORIZED')
    })
    setOutboxHandlers({ onApplied: () => {}, onRejected: () => {}, onHeld: (e) => held.push(e.code) })
    await addOutboxItem(SUB, eat(1))
    await flushOutbox()
    expect(held).toEqual(['UNAUTHORIZED'])
    expect(getOutboxSnapshot()).toHaveLength(1)
  })

  it('다른 사람이 만든 건은 보내지 않음', async () => {
    const sent: string[] = []
    setOutboxSender(async (item) => {
      sent.push(item.sub)
      return ok
    })
    await addOutboxItem('someone-else', eat(1))
    resetOutboxMirror()
    await flushOutbox()
    expect(sent).toEqual([])
  })

  it('다시 보내기 대기는 1 · 2 · 4 ··· 최대 60초', () => {
    expect([0, 1, 2, 5, 6, 10].map(retryDelayMs)).toEqual([1000, 2000, 4000, 32000, 60000, 60000])
  })
})

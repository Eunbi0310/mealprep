import { afterEach, describe, expect, it } from 'vitest'
import { getServiceHost, RuntimeConfigError } from './runtime'

afterEach(() => {
  delete window.__runtime_config__
})

describe('getServiceHost', () => {
  it('runtime-env.js 값에서 서비스 주소를 읽고 끝 / 를 뗌', () => {
    window.__runtime_config__ = { PREP_HOST: 'http://localhost:4010/', RECIPE_HOST: 'http://localhost:4011' }
    expect(getServiceHost('prep')).toBe('http://localhost:4010')
    expect(getServiceHost('recipe')).toBe('http://localhost:4011')
  })

  it('설정이 없으면 기본 주소로 넘기지 않고 RuntimeConfigError', () => {
    expect(() => getServiceHost('prep')).toThrow(RuntimeConfigError)
    window.__runtime_config__ = { PREP_HOST: '' }
    expect(() => getServiceHost('prep')).toThrow(RuntimeConfigError)
  })
})

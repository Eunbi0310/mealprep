import { describe, expect, it, vi } from 'vitest'
import { PROFILE_PHOTO } from '@/config/profile'
import type { DecodedImage, PhotoCodec } from './photoResize'
import { PhotoError } from './photoResize'
import { centerSquare, prepareProfilePhoto, type SquareCropper } from './profilePhoto'

function fakeCodec(width: number, height: number, sizes: number[]) {
  const closed = vi.fn()
  const encode = vi.fn(async (_i: DecodedImage, _s: { width: number; height: number }, mime: string, _q?: number) => new Blob([new Uint8Array(sizes.shift() ?? 1)], { type: mime }))
  const codec: PhotoCodec = { decode: async () => ({ width, height, source: {} as CanvasImageSource, close: closed }), encode }
  return { codec, encode, closed }
}
const cropper: SquareCropper = (_img, rect) => ({ width: rect.side, height: rect.side, source: {} as CanvasImageSource })
const img = new Blob(['x'], { type: 'image/jpeg' })

describe('가운데 맞춤 정사각', () => {
  it('가로로 긴 사진은 좌우를, 세로로 긴 사진은 위아래를 같게 자름', () => {
    expect(centerSquare(1600, 1200)).toEqual({ x: 200, y: 0, side: 1200 })
    expect(centerSquare(900, 1600)).toEqual({ x: 0, y: 350, side: 900 })
    expect(centerSquare(300, 300)).toEqual({ x: 0, y: 0, side: 300 })
  })
})

describe('프로필 사진 줄이기 (TC-145 화면 몫)', () => {
  it('긴 쪽 512px 안 정사각으로 줄여 JPEG로 굽고 원본은 닫음', async () => {
    const { codec, encode, closed } = fakeCodec(4000, 3000, [1000])
    const blob = await prepareProfilePhoto(img, { codec, cropper })
    expect(blob.type).toBe('image/jpeg')
    expect(encode.mock.calls[0][1]).toEqual({ width: PROFILE_PHOTO.maxEdgePx, height: PROFILE_PHOTO.maxEdgePx })
    expect(closed).toHaveBeenCalled()
  })
  it('작은 사진은 키우지 않음', async () => {
    const { codec, encode } = fakeCodec(200, 300, [1000])
    await prepareProfilePhoto(img, { codec, cropper })
    expect(encode.mock.calls[0][1]).toEqual({ width: 200, height: 200 })
  })
  it('512KB를 넘으면 품질을 낮춰 다시 굽고 상한 안에 들면 멈춤', async () => {
    const { codec, encode } = fakeCodec(2000, 2000, [PROFILE_PHOTO.maxBytes + 1, PROFILE_PHOTO.maxBytes])
    const blob = await prepareProfilePhoto(img, { codec, cropper })
    expect(blob.size).toBe(PROFILE_PHOTO.maxBytes)
    expect(encode.mock.calls.map((c) => c[3])).toEqual([PROFILE_PHOTO.qualities[0], PROFILE_PHOTO.qualities[1]])
  })
  it('끝까지 크면 PhotoError', async () => {
    const { codec } = fakeCodec(2000, 2000, PROFILE_PHOTO.qualities.map(() => PROFILE_PHOTO.maxBytes + 1))
    await expect(prepareProfilePhoto(img, { codec, cropper })).rejects.toBeInstanceOf(PhotoError)
  })
  it('사진이 아닌 파일 · 못 여는 파일은 PhotoError', async () => {
    const { codec } = fakeCodec(10, 10, [1])
    await expect(prepareProfilePhoto(new Blob(['x'], { type: 'text/plain' }), { codec, cropper })).rejects.toThrow('사진 파일만')
    const bad: PhotoCodec = { decode: async () => Promise.reject(new Error('no')), encode: codec.encode }
    await expect(prepareProfilePhoto(img, { codec: bad, cropper })).rejects.toThrow('사진을 열지 못했어요')
  })
})

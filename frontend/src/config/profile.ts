/**
 * 프로필 사진 값 (G-2, dev-plan 15-11). 서버 설정 값과 같은 기본값 (PROFILE_PHOTO_MAX_BYTES · PROFILE_PHOTO_MAX_EDGE_PX)
 * - 서버가 다르게 정하면 400·413 문구를 화면이 그대로 보임
 */
export const PROFILE_PHOTO = {
  /** 올릴 사진의 긴 쪽 최대 픽셀 (가운데 정사각으로 자른 뒤 이 크기 안으로 줄임) */
  maxEdgePx: 512,
  /** 올릴 사진 최대 바이트 (512KB) */
  maxBytes: 524_288,
  /** JPEG 품질을 낮춰 가며 다시 굽는 순서 (첫 값부터 시도해 상한 안에 들면 멈춤) */
  qualities: [0.85, 0.72, 0.6, 0.48],
} as const

/** 프로필 사진 올리기 시간 제한(ms) */
export const PROFILE_UPLOAD_TIMEOUT_MS = 30_000

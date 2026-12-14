/** 먹음 사진 한 장 (기기 안에만, UFR-PREP-185 · HL 6.1.3 3번) */
export interface PhotoRecord {
  /** `${sub}:${planId}:${containerId}` (통 하나에 사진 1장) */
  key: string
  sub: string
  planId: number
  containerId: number
  /** 크기 줄인 JPEG (찍은 곳·기기 정보는 다시 그려 떼어 냄) */
  blob: Blob
  width: number
  height: number
  /** 남긴 시각 (ISO). 저장 공간이 모자라면 오래된 것부터 지움 */
  savedAt: string
}

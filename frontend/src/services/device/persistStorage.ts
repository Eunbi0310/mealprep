/**
 * 기기 저장소 오래 두기 요청 (HL 6.1.3 3번: 첫 체크 · 첫 사진 때 navigator.storage.persist())
 * - 홈 화면에 추가하지 않은 사파리는 오래 안 쓰면 저장소를 지울 수 있음 (확인 필요(PoC))
 * - 한 번 앱을 열 동안 한 번만 물음. 거절돼도 기능은 그대로
 */
let asked: Promise<boolean> | null = null

export function requestPersistentStorage(): Promise<boolean> {
  if (!asked) {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined
    asked =
      storage && typeof storage.persist === 'function'
        ? storage
            .persisted()
            .then((already) => already || storage.persist())
            .catch(() => false)
        : Promise.resolve(false)
  }
  return asked
}

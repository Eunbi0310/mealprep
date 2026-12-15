/**
 * 돌아옴 카드 "나중에" (UFR-PREP-240): 누른 날은 다시 보이지 않음 (기기 저장, 열쇠 앞 'mealprep.' → 로그아웃 때 함께 지워짐)
 * - 사용자마다 따로 (같은 기기 다른 계정)
 */
const KEY_PREFIX = 'mealprep.catchUpLater.'

export function isCatchUpDismissed(sub: string | null, todayIso: string): boolean {
  if (!sub) return false
  try {
    return window.localStorage.getItem(KEY_PREFIX + sub) === todayIso
  } catch {
    return false
  }
}

export function dismissCatchUp(sub: string | null, todayIso: string): void {
  if (!sub) return
  try {
    window.localStorage.setItem(KEY_PREFIX + sub, todayIso)
  } catch {
    // 저장소를 못 쓰는 기기: 이 화면을 떠나기 전까지만 닫힘
  }
}

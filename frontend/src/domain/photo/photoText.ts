/** 사진 대체 글 (uiux 7-1: "4번째 통, 제육볶음, 내가 남긴 사진, 12월 12일") */
export function photoAltText(containerId: number, menuName: string, dateText: string | null): string {
  return [`${containerId}번째 통`, menuName, '내가 남긴 사진', dateText].filter(Boolean).join(', ')
}

/** 크게 보기 아래 글 ("n번째 통 · 메뉴 · 날짜") */
export function photoCaption(containerId: number, menuName: string, dateText: string | null): string {
  return [`${containerId}번째 통`, menuName, dateText].filter(Boolean).join(' · ')
}

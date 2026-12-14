/**
 * 휴대폰 기본 사진 고르개 열기 (사진 찍기 / 앨범에서 고르기 / 닫기, uiux 5-2 예외 1개)
 * - 앱이 저절로 사진기를 켜지 않음 (capture 속성 없음). 고르지 않고 닫으면 null
 */
export function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.hidden = true
    let done = false
    const finish = (file: File | null) => {
      if (done) return
      done = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => finish(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => finish(null))
    document.body.appendChild(input)
    input.click()
  })
}

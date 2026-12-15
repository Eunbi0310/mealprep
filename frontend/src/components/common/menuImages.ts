/**
 * 메뉴 그림 (G-4, uiux 10장 · dev-plan 15-11 "그림 열쇠")
 * - 열쇠 = svg 파일 이름. 서버는 열쇠 모양만 검사하고 그대로 돌려줌. 한 번 내보낸 열쇠는 지우거나 뜻을 바꾸지 않음
 * - 그림 메뉴 6개(m-): 프로토타입 레시피 6개. 이름 + 열쇠를 P07로 보냄 (보관 방법은 "확인 안 됨")
 * - 직접 적는 메뉴에 고르는 음식 그림 12개(f-): frontend/scripts/make-menu-art.py 로 만듦
 * - 화면이 모르는 열쇠 · null은 첫 글자로 보임 (D-83)
 */
import broccoli from '@/assets/images/menu/m-broccoli.svg'
import cabbage from '@/assets/images/menu/m-cabbage.svg'
import dubu from '@/assets/images/menu/m-dubu.svg'
import gamja from '@/assets/images/menu/m-gamja.svg'
import jeyuk from '@/assets/images/menu/m-jeyuk.svg'
import teriyaki from '@/assets/images/menu/m-teriyaki.svg'
import fBap from '@/assets/images/menu/f-bap.svg'
import fBokkeum from '@/assets/images/menu/f-bokkeum.svg'
import fCurry from '@/assets/images/menu/f-curry.svg'
import fEgg from '@/assets/images/menu/f-egg.svg'
import fFish from '@/assets/images/menu/f-fish.svg'
import fGuk from '@/assets/images/menu/f-guk.svg'
import fMeat from '@/assets/images/menu/f-meat.svg'
import fNamul from '@/assets/images/menu/f-namul.svg'
import fNoodle from '@/assets/images/menu/f-noodle.svg'
import fPasta from '@/assets/images/menu/f-pasta.svg'
import fSalad from '@/assets/images/menu/f-salad.svg'
import fSandwich from '@/assets/images/menu/f-sandwich.svg'

export interface PictureChoice {
  key: string
  /** 그림 단추의 이름 (화면 읽기용) */
  label: string
}

/** 그림 메뉴 6개: 이름이 곧 메뉴 이름 */
export const PICTURE_MENUS: readonly PictureChoice[] = [
  { key: 'm-jeyuk', label: '제육볶음' },
  { key: 'm-teriyaki', label: '데리야끼 닭다리살' },
  { key: 'm-dubu', label: '두부조림' },
  { key: 'm-broccoli', label: '닭가슴살 브로콜리볶음' },
  { key: 'm-gamja', label: '감자조림' },
  { key: 'm-cabbage', label: '양배추 달걀볶음' },
]

/** 직접 적는 메뉴에 고르는 음식 그림 12개 */
export const FOOD_PICKS: readonly PictureChoice[] = [
  { key: 'f-bap', label: '밥' },
  { key: 'f-guk', label: '국·찌개' },
  { key: 'f-curry', label: '카레' },
  { key: 'f-bokkeum', label: '볶음밥' },
  { key: 'f-pasta', label: '파스타' },
  { key: 'f-salad', label: '샐러드' },
  { key: 'f-fish', label: '생선' },
  { key: 'f-egg', label: '달걀' },
  { key: 'f-meat', label: '고기구이' },
  { key: 'f-namul', label: '나물' },
  { key: 'f-sandwich', label: '샌드위치' },
  { key: 'f-noodle', label: '면' },
]

/** 열쇠 → 그림 */
export const MENU_IMAGE_BY_KEY: Readonly<Record<string, string>> = {
  'm-jeyuk': jeyuk,
  'm-teriyaki': teriyaki,
  'm-dubu': dubu,
  'm-broccoli': broccoli,
  'm-gamja': gamja,
  'm-cabbage': cabbage,
  'f-bap': fBap,
  'f-guk': fGuk,
  'f-curry': fCurry,
  'f-bokkeum': fBokkeum,
  'f-pasta': fPasta,
  'f-salad': fSalad,
  'f-fish': fFish,
  'f-egg': fEgg,
  'f-meat': fMeat,
  'f-namul': fNamul,
  'f-sandwich': fSandwich,
  'f-noodle': fNoodle,
}

/** 레시피 메뉴(kind RECIPE)는 열쇠가 없어도 이름으로 그림을 찾음 (지금처럼) */
export const MENU_IMAGES: Readonly<Record<string, string>> = Object.fromEntries(
  PICTURE_MENUS.map((p) => [p.label, MENU_IMAGE_BY_KEY[p.key]]),
)

/** 열쇠로 그림 주소를 찾음 (모르는 열쇠 · null = undefined) */
export function imageOfKey(key: string | null | undefined): string | undefined {
  return key ? MENU_IMAGE_BY_KEY[key] : undefined
}

/** 그림 이름 (모르는 열쇠 = null) */
export function imageLabelOfKey(key: string | null | undefined): string | null {
  if (!key) return null
  return [...PICTURE_MENUS, ...FOOD_PICKS].find((p) => p.key === key)?.label ?? null
}

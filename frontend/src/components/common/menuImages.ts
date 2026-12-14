/**
 * 메뉴 작은 그림 M1 ~ M6 (uiux 10장, 프로토타입 MENU_IMAGES). 레시피 이름 그대로를 열쇠로 씀
 * - 레시피에서 고른 메뉴(kind RECIPE)에만 붙임. 내 메뉴는 이름이 같아도 그림 없이 첫 글자 (uiux 12장 31번)
 * - v1.0은 RECIPE 메뉴를 받지 않아(D-29) 지금은 쓰이지 않고, 레시피 고르기(조건부·v1.1)가 열리면 쓰임
 */
import broccoli from '@/assets/images/menu/m-broccoli.webp'
import cabbage from '@/assets/images/menu/m-cabbage.webp'
import dubu from '@/assets/images/menu/m-dubu.webp'
import gamja from '@/assets/images/menu/m-gamja.webp'
import jeyuk from '@/assets/images/menu/m-jeyuk.webp'
import teriyaki from '@/assets/images/menu/m-teriyaki.webp'

export const MENU_IMAGES: Readonly<Record<string, string>> = {
  제육볶음: jeyuk,
  '데리야끼 닭다리살': teriyaki,
  두부조림: dubu,
  '닭가슴살 브로콜리볶음': broccoli,
  감자조림: gamja,
  '양배추 달걀볶음': cabbage,
}

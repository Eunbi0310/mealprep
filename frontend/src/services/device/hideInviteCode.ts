/**
 * main.tsx의 첫 import. 부르는 것만으로 초대 번호를 주소에서 지움
 * - ES 모듈은 import한 차례로 실행되므로, 라우터(router/index.tsx)가 주소를 읽기 전에 끝남. 차례를 바꾸지 않음
 */
import { hideInviteCodeFromUrl } from './inviteCode'

hideInviteCodeFromUrl()

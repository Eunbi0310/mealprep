/**
 * 05 개인정보 처리방침 (UFR-PREP-020 시나리오 3, NFR-S2 · S3, uiux 4-5)
 * - 들어오는 곳: 01 첫 화면 아래 · 04 체험판 안내 · 23 회원가입 · 21 내 정보. 모두 같은 내용, 서버 호출 없음 (화면 파일)
 * - 표 먼저(PRD 8.3 받는 정보와 두는 기간), 본문은 법률 검토 뒤 확정되는 글 자리
 * - v1.1 (dev-plan 15-8): 아이디·닉네임·비밀번호·반 챌린지 먹음 사진이 받는 정보에 들어옴. 이메일은 안 받음.
 * - G-2·G-3: 프로필 사진·고른 기본 그림 줄, 같은 반에 보이는 것에 프로필 사진·날짜별 메뉴 이름·그림을 더함
 *   반 챌린지 사진만 서버에 두고 챌린지 밖 사진은 휴대폰 안에만. 만 14세 미만 보호자 안내 한 줄 (개인정보 보호법 제22조의2)
 * - 이용 기록(구글 애널리틱스 · 앰플리튜드) 줄과 나라 밖 처리 안내를 더함 (2026-12-15). 보내는 값은 services/analytics/events.ts
 */
import { AppHeader } from '@/components/common/AppHeader'
import { getRuntimeConfig } from '@/config/runtime'
import { PATHS } from '@/router/screens'
import './PrivacyPage.css'

const ROWS: ReadonlyArray<readonly [string, string, string]> = [
  ['아이디·닉네임 (이름·이메일·전화번호는 받지 않음)', '같은 사람인지 알아봄, 반 화면에 보이는 이름', '탈퇴할 때까지'],
  ['비밀번호 (되돌릴 수 없게 바꿔 저장해서 운영자도 볼 수 없음)', '로그인 확인', '탈퇴할 때까지'],
  ['판·통·끼니 기록, 까닭·양 답, 나만의 기준, 통 수 안내 기록', '소비 완료율, 통 수 안내', '탈퇴할 때까지'],
  ['체크한 시각·화면을 연 시각', '하루 체크 걸린 시간', '탈퇴할 때까지'],
  ['내 메뉴 이름', '통 이름, 메뉴 짝', '탈퇴할 때까지'],
  ['프로필 사진·고른 기본 그림 (내 정보·반 화면에 보임)', '같은 반 참여자에게 내 얼굴로 보여 줌', '바꾸거나 지울 때 또는 탈퇴할 때까지'],
  ['챌린지 먹음 사진 (반 챌린지 판에서 "먹음"을 누를 때마다)', '같은 반 참여자에게 보여 줌', '탈퇴할 때까지'],
  ['반 소속 (챌린지 번호)', '반 진행 숫자, 반 참여율', '탈퇴할 때까지'],
  ['알림 받을 기기 정보, 알림 동의', '예정일·저녁·3일 쉼 알림', '알림을 끄거나 탈퇴할 때까지'],
  [
    '이용 기록: 본 화면과 누른 단추, 기기·브라우저 종류, 대략의 지역, 방문을 구분하는 임의 번호(쿠키)',
    '어디서 막히는지 보고 서비스를 고침',
    '구글 애널리틱스 14개월 이내, 앰플리튜드는 서비스를 마치거나 목적을 이룰 때까지 (법률 검토 때 확정)',
  ],
  ['복사본', '사고 때 되살리기', '14일'],
  ['운영자 열람 기록', '열람 기록 남기기', '법률 검토 때 정함'],
]

export default function PrivacyPage() {
  const version = getRuntimeConfig().PRIVACY_POLICY_VERSION?.trim()
  return (
    <>
      <AppHeader title="개인정보 처리방침" back="history" historyFallback={PATHS.start} />
      <main id="main" className="page stack-xxl policy">
        <section aria-labelledby="tbl-title">
          <h2 id="tbl-title">받는 정보와 두는 기간</h2>
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">받는 정보</th>
                  <th scope="col">어디에 씀</th>
                  <th scope="col">두는 기간</th>
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([what, why, keep]) => (
                  <tr key={what}>
                    <th scope="row">{what}</th>
                    <td>{why}</td>
                    <td>{keep}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="not-taken">
            <b>받지 않는 것:</b> 건강 정보, 정확한 위치(GPS), 연락처, 이메일 (챌린지에 묶이지 않은 판의 먹음 사진은 이 휴대폰 안에만 있어요)
          </p>
          <p className="t-body2 t-sub">반 챌린지에 묶인 판의 먹은 통 사진만 서버에 두고, 찍은 곳·기기 정보는 떼어 내요. 챌린지를 만들거나 참여할 때 하고 있던 판이 챌린지 기간과 겹치면 그 판도 묶여, 이미 먹은 통과 이 휴대폰에 찍어 둔 사진이 반에 올라가요.</p>
          <p className="t-body2 t-sub" data-testid="storage-place-note">계정·기록·사진은 나라 밖(싱가포르)에 있는 서버와 저장소에 보관돼요. 서버는 Render, 저장소는 Neon을 써요.</p>
          <p className="t-body2 t-sub">반 챌린지에 참여하면 같은 반 참여자에게 닉네임·프로필 사진·먹은 통 수·완료율·순위·사진, 챌린지에 묶인 판의 날짜별 메뉴 이름·그림이 보여요. 기간이 겹치지 않아 묶이지 않은 판은 나만 봐요.</p>
          <p className="t-body2 t-sub" data-testid="usage-note">
            이용 기록은 Google(구글 애널리틱스)과 Amplitude(앰플리튜드)로 보내져 나라 밖 서버에서 처리돼요. 소개 페이지에서는 Microsoft Clarity로 화면 움직임도 기록해요. 아이디·닉네임·메뉴 이름·사진·초대 번호는
            보내지 않고, 광고에 쓰지 않아요. 브라우저에서 쿠키를 막거나 지우면 거부할 수 있어요.
          </p>
          <p className="t-body2 t-sub">
            탈퇴하면 계정·기록·사진을 지워요. 체험판은 로그아웃하거나 기기를 바꾸면 다시 들어올 수 없어요.
          </p>
          <p className="t-body2 t-sub" data-testid="under14-note">만 14세 미만은 보호자와 함께 써 주세요</p>
        </section>
        <section aria-label="처리방침 본문">
          <p className="placeholder">[처리방침 본문: 법률 검토 뒤 확정되는 글]</p>
          {version && <p className="t-caption t-sub">처리방침 판 {version}</p>}
        </section>
      </main>
    </>
  )
}

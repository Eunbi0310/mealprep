/**
 * 05 개인정보 처리방침 (UFR-PREP-020 시나리오 3, NFR-S2 · S3, uiux 4-5)
 * - 들어오는 곳: 01 첫 화면 아래 · 04 가입 안내 · 21 내 정보. 셋 다 같은 내용, 서버 호출 없음 (화면 파일)
 * - 표 먼저(PRD 8.3 받는 정보와 두는 기간), 본문은 법률 검토 뒤 확정되는 글 자리
 * - 먹음 사진은 휴대폰 안에만 둠 (2026-12-12 결정) → 표에 줄을 더하지 않고 아래 한 줄
 */
import { AppHeader } from '@/components/common/AppHeader'
import { getRuntimeConfig } from '@/config/runtime'
import { PATHS } from '@/router/screens'
import './PrivacyPage.css'

const ROWS: ReadonlyArray<readonly [string, string, string]> = [
  ['소셜 계정 고유 번호 (이름·이메일·사진·전화번호는 받지 않음)', '같은 사람인지 알아봄', '탈퇴할 때까지'],
  ['판·통·끼니 기록, 까닭·양 답, 나만의 기준, 통 수 안내 기록', '소비 완료율, 통 수 안내', '탈퇴할 때까지'],
  ['체크한 시각·화면을 연 시각', '하루 체크 걸린 시간', '탈퇴할 때까지'],
  ['내 메뉴 이름', '통 이름, 메뉴 짝', '탈퇴할 때까지'],
  ['반 소속 (챌린지 번호)', '반 진행 숫자, 반 참여율', '탈퇴할 때까지'],
  ['알림 받을 기기 정보, 알림 동의', '예정일·저녁·3일 쉼 알림', '알림을 끄거나 탈퇴할 때까지'],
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
            <b>받지 않는 것:</b> 건강 정보, 위치, 연락처, 사진
          </p>
          <p className="t-body2 t-sub">먹음 사진은 이 휴대폰 안에만 있어요.</p>
        </section>
        <section aria-label="처리방침 본문">
          <p className="placeholder">[처리방침 본문: 법률 검토 뒤 확정되는 글]</p>
          {version && <p className="t-caption t-sub">처리방침 판 {version}</p>}
        </section>
      </main>
    </>
  )
}

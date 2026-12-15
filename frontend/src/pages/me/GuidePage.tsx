/**
 * 29 사용 방법 보기 (G-6, 내 정보 21에서 들어옴, 언제든 다시)
 * - 그림이 있는 단계별 설명: 판 짜기 → 만든 통 기록 → 먹음 누르기 → 돌아보기, 그리고 반 챌린지 쓰는 법
 * - "따라하기 다시 시작": 끝낸 단계 기록을 지우고 오늘 화면으로 보냄. 각 화면에 들어올 때마다 말풍선이 다시 뜸
 */
import { useNavigate } from 'react-router'
import { AppHeader } from '@/components/common/AppHeader'
import { BottomCta } from '@/components/common/BottomCta'
import { useFeedback } from '@/components/common/feedbackContext'
import { GuideArt, type GuideArtName } from '@/components/guide/GuideArt'
import { resetGuide } from '@/domain/guide/guide'
import { PATHS } from '@/router/screens'
import { saveGuideState } from '@/services/device/guideState'
import './GuidePage.css'

interface Section {
  art: GuideArtName
  title: string
  steps: readonly string[]
}

const SECTIONS: readonly Section[] = [
  {
    art: 'days',
    title: '1. 먹을 날 고르기',
    steps: ['이번 판에 실제로 도시락을 먹을 날을 달력에서 눌러요.', '약속 있는 날은 다시 눌러 빼요. 기본은 내일부터 7일이에요.'],
  },
  {
    art: 'count',
    title: '2. 몇 통 만들지 정하기',
    steps: ['먹을 날에 맞춰 몇 통 만들면 좋을지 알려 드려요.', '다르게 만들 거라면 숫자를 눌러 바꾸고 "판 시작"을 눌러요.'],
  },
  {
    art: 'containers',
    title: '3. 만든 통 기록하기',
    steps: ['도시락을 다 담았으면 실제로 만든 통 수를 적어요.', '통마다 메뉴 붙이기와 내 메뉴 이름 적기는 안 해도 돼요.'],
  },
  {
    art: 'eat',
    title: '4. 먹으면 "먹음" 누르기',
    steps: ['오늘 탭에서 끼니마다 "먹음"을 한 번 눌러요. 하루 10초면 끝나요.', '못 먹었다면 "못 먹음"을 누르고 까닭을 골라요.'],
  },
  {
    art: 'review',
    title: '5. 돌아보기',
    steps: ['판이 끝나면 먹은 끼니와 남은 통을 돌아봐요.', '돌아보기 탭에서 지난 판도 달력으로 볼 수 있어요.'],
  },
  {
    art: 'class',
    title: '반 챌린지 쓰는 법',
    steps: [
      '반 챌린지는 회원만 만들거나 들어올 수 있어요. 체험판이면 내 정보에서 "회원으로 바꾸기"를, 이미 계정이 있으면 "로그인"을 먼저 눌러요.',
      '오늘 탭의 "우리 반 챌린지"에서 "챌린지 만들기"를 누르고 시작일과 일수를 정해요.',
      '만들면 초대 번호가 생겨요. "반에 공유"로 초대 카드와 링크를 반 대화방에 보내요.',
      '친구는 링크를 열거나 "초대 번호 넣기"에 번호를 넣으면 같은 반이 돼요.',
      '챌린지 판에서는 "먹음"을 누를 때 사진을 한 장 남겨요. 반 화면에서 순위와 사진을 볼 수 있어요.',
    ],
  },
]

export default function GuidePage() {
  const navigate = useNavigate()
  const { toast, announce } = useFeedback()

  const restart = () => {
    saveGuideState(resetGuide())
    const message = '따라하기를 처음부터 다시 시작해요'
    toast(message)
    announce(message)
    navigate(PATHS.today, { state: { navDir: 'forward' } })
  }

  return (
    <>
      <AppHeader title="사용 방법" back={PATHS.me} />
      <main id="main" className="page stack-xxl">
        <p className="t-body1 t-sub">먹을 날을 고르고, 먹을 때마다 한 번 누르면 돼요.</p>
        {SECTIONS.map((s) => (
          <section className="card stack-s guide-section" key={s.title} aria-labelledby={`guide-${s.art}`}>
            <GuideArt name={s.art} />
            <h2 className="t-h3" id={`guide-${s.art}`}>
              {s.title}
            </h2>
            <ol className="guide-list">
              {s.steps.map((t) => (
                <li className="t-body1" key={t}>
                  {t}
                </li>
              ))}
            </ol>
          </section>
        ))}
      </main>
      <BottomCta>
        <button type="button" className="btn btn-primary" onClick={restart}>
          따라하기 다시 시작
        </button>
      </BottomCta>
    </>
  )
}

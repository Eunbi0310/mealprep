import { createBrowserRouter, Outlet, RouterProvider, type RouteObject } from 'react-router'
import { GuideCoach } from '@/components/guide/GuideCoach'
import { useScreenView } from '@/hooks/useScreenView'
import StepLayout from '@/layouts/StepLayout'
import TabLayout from '@/layouts/TabLayout'
import type { ReactElement } from 'react'
import LoginPage from '@/pages/auth/LoginPage'
import SignupPage from '@/pages/auth/SignupPage'
import CatchUpPage from '@/pages/today/CatchUpPage'
import ChallengeBoardPage from '@/pages/challenge/ChallengeBoardPage'
import ChallengeJoinPage from '@/pages/challenge/ChallengeJoinPage'
import ChallengeNewPage from '@/pages/challenge/ChallengeNewPage'
import ContainersPage from '@/pages/containers/ContainersPage'
import HistoryPage from '@/pages/history/HistoryPage'
import GuidePage from '@/pages/me/GuidePage'
import MePage from '@/pages/me/MePage'
import WithdrawPage from '@/pages/me/WithdrawPage'
import NotFound from '@/pages/NotFound'
import PlanPage from '@/pages/plan/PlanPage'
import PlanCountPage from '@/pages/planNew/PlanCountPage'
import PlanDaysPage from '@/pages/planNew/PlanDaysPage'
import PrivacyPage from '@/pages/privacy/PrivacyPage'
import ReviewBlanksPage from '@/pages/review/ReviewBlanksPage'
import ReviewReasonsPage from '@/pages/review/ReviewReasonsPage'
import ReviewResultPage from '@/pages/review/ReviewResultPage'
import ScreenPlaceholder from '@/pages/ScreenPlaceholder'
import StartPage from '@/pages/start/StartPage'
import StorageGuidePage from '@/pages/storage/StorageGuidePage'
import TodayPage from '@/pages/today/TodayPage'
import { ROUTE_SCREENS, type RouteScreenName, type ScreenLayout } from './screens'

/** 만든 화면 (화면 이름 → 부품). 없는 화면은 자리표시 화면 */
const SCREEN_ELEMENTS: Partial<Record<RouteScreenName, () => ReactElement>> = {
  today: () => <TodayPage />,
  plan: () => <PlanPage />,
  start: () => <StartPage />,
  signup: () => <SignupPage />,
  login: () => <LoginPage />,
  planDays: () => <PlanDaysPage />,
  planCount: () => <PlanCountPage />,
  privacy: () => <PrivacyPage />,
  containers: () => <ContainersPage />,
  storageGuide: () => <StorageGuidePage />,
  reviewBlanks: () => <ReviewBlanksPage />,
  reviewReasons: () => <ReviewReasonsPage />,
  reviewResult: () => <ReviewResultPage />,
  history: () => <HistoryPage />,
  me: () => <MePage />,
  withdraw: () => <WithdrawPage />,
  guide: () => <GuidePage />,
  challengeNew: () => <ChallengeNewPage />,
  challengeJoin: () => <ChallengeJoinPage />,
  challengeBoard: () => <ChallengeBoardPage />,
  catchUp: () => <CatchUpPage />,
}

function screenRoutes(layout: ScreenLayout): RouteObject[] {
  return ROUTE_SCREENS.filter((screen) => screen.layout === layout).map((screen) => ({
    path: screen.path,
    element: SCREEN_ELEMENTS[screen.name]?.() ?? <ScreenPlaceholder screen={screen} />,
  }))
}

/** 모든 화면 위에 따라하기 말풍선(G-6)을 얹는 뿌리 틀 */
function RootLayout() {
  useScreenView(() => router.state.location.pathname)
  return (
    <>
      <Outlet />
      <GuideCoach />
    </>
  )
}

const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { element: <TabLayout />, children: screenRoutes('tab') },
      {
        element: <StepLayout />,
        children: screenRoutes('step'),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]

const router = createBrowserRouter(routes)

export default function AppRouter() {
  return <RouterProvider router={router} />
}

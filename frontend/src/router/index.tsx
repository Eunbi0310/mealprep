import { createBrowserRouter, RouterProvider, type RouteObject } from 'react-router'
import StepLayout from '@/layouts/StepLayout'
import TabLayout from '@/layouts/TabLayout'
import type { ReactElement } from 'react'
import AuthCallbackPage from '@/pages/auth/AuthCallbackPage'
import ContainersPage from '@/pages/containers/ContainersPage'
import HistoryPage from '@/pages/history/HistoryPage'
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
import { AUTH_CALLBACK_PATH, ROUTE_SCREENS, type RouteScreenName, type ScreenLayout } from './screens'

/** 만든 화면 (화면 이름 → 부품). 없는 화면은 자리표시 화면 */
const SCREEN_ELEMENTS: Partial<Record<RouteScreenName, () => ReactElement>> = {
  today: () => <TodayPage />,
  plan: () => <PlanPage />,
  start: () => <StartPage />,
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
}

function screenRoutes(layout: ScreenLayout): RouteObject[] {
  return ROUTE_SCREENS.filter((screen) => screen.layout === layout).map((screen) => ({
    path: screen.path,
    element: SCREEN_ELEMENTS[screen.name]?.() ?? <ScreenPlaceholder screen={screen} />,
  }))
}

const routes: RouteObject[] = [
  { element: <TabLayout />, children: screenRoutes('tab') },
  {
    element: <StepLayout />,
    children: [
      ...screenRoutes('step'),
      { path: AUTH_CALLBACK_PATH, element: <AuthCallbackPage /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]

const router = createBrowserRouter(routes)

export default function AppRouter() {
  return <RouterProvider router={router} />
}

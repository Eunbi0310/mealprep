/**
 * 20 돌아보기 (탭 3, UFR-PREP-320 · 340, uiux 4-20)
 * - 가장 최근에 마친 판(P01 lastPlanId)의 결과(P20) · 나만의 기준 · 다음 판 예정일
 * - 요약 카드를 누르면 17 (보기만). 판이 끝난 상태면 맨 위 "판 돌아보기" 띠
 * - 마친 판 없음: G3 그림 + "첫 판을 마치면 여기에서 돌아볼 수 있어요" (+ 진행 중이면 "이번 판 n통 중 m통 먹음")
 * - "지금까지" 카드(이어 간 날 수 알약)는 v1.1이라 놓지 않음 (D-21). [v1.1] 지난 판 목록도 없음
 */
import { Link } from "react-router";
import { AppHeader } from "@/components/common/AppHeader";
import { Icon, IconMark } from "@/components/common/Icon";
import { MenuStack } from "@/components/common/MenuThumb";
import { ProgressRing } from "@/components/common/ProgressRing";
import { ReviewEntry } from "@/components/common/ReviewEntry";
import { SummaryCard } from "@/components/common/SummaryCard";
import { speakStats } from "@/domain/plan/planView";
import {
  cellsFromNumbers,
  resultStatsOf,
  sameCounts,
} from "@/domain/review/review";
import { usePlanResult } from "@/hooks/useReview";
import { reviewEntryText, useStartReview } from "@/hooks/useStartReview";
import { useTodayView } from "@/hooks/useToday";
import { PATHS } from "@/router/screens";
import { formatDate, rangeText } from "@/utils/kstDate";
import { useAppear } from "@/utils/motion";
import emptyImage from "@/assets/images/g3-empty.jpg";
import "./HistoryPage.css";

export default function HistoryPage() {
  const view = useTodayView();
  const { today, review, stats: nowStats } = view;
  const startReview = useStartReview();
  const appearing = useAppear() ? "" : undefined;
  const lastPlanId = today?.lastPlanId ?? null;
  const result = usePlanResult(lastPlanId);
  const data = result.data;
  // 마친 판이 아직 사본에 있으면(판 끝 · 다음 판 전) 기간 · 메뉴 · 칸 차례를 사본에서 씀
  const copy =
    today?.plan && today.plan.planId === lastPlanId ? today.plan : null;
  const stats = data ? resultStatsOf(data.numbers) : null;
  const cells = data
    ? copy && sameCounts(copy.containers, data.numbers)
      ? copy.containers.map((c) => ({ key: c.containerId, status: c.status }))
      : cellsFromNumbers(data.numbers)
    : [];
  // 판 기간 · 메뉴 그림 줄은 서버 값(P20 mealDates · menus, D-41)이 기준. 서버 값이 없을 때만 기기 판 사본에서 씀
  const periodDays = data?.mealDates?.length ? data.mealDates : (copy?.mealDates ?? []);
  const heading = periodDays.length
    ? `지난 판 · ${rangeText(periodDays)}`
    : "지난 판";
  const menus = data?.menus ?? copy?.containers.map((c) => c.menu) ?? [];
  const nextDate =
    today?.nextPlanDate ?? data?.nextSchedule.scheduledDate ?? null;
  const showNow =
    !!nowStats &&
    nowStats.made > 0 &&
    (view.phase === "active" || view.phase === "review");

  return (
    <>
      <AppHeader title="돌아보기" big />
      <main id="main" className="page stack-xxl">
        {review && (
          <ReviewEntry
            {...reviewEntryText(review)}
            onStart={() => startReview(review)}
          />
        )}

        {(view.isLoading || (lastPlanId !== null && result.isPending)) && (
          <div className="stack" aria-busy="true">
            <div
              className="skeleton history-skeleton--summary"
              aria-hidden="true"
            >
              <span className="skeleton-ring" />
            </div>
            <div
              className="skeleton history-skeleton--std"
              aria-hidden="true"
            />
            <p className="sr-only" role="status">
              지난 판을 불러오는 중이에요
            </p>
          </div>
        )}

        {lastPlanId !== null && result.isError && (
          <div className="card-info" role="alert">
            <p className="t-body1">잠시 뒤 다시 볼 수 있어요</p>
            <button
              type="button"
              className="btn btn-text"
              onClick={() => void result.refetch()}
            >
              다시 불러오기
            </button>
          </div>
        )}

        {data && stats && (
          <div className="stack" data-appear={appearing}>
            <Link
              className="result-link card-press"
              to={`${PATHS.reviewResult}?planId=${data.planId}`}
              state={{ navDir: "forward" }}
            >
              <span className="sr-only">{`${heading}, ${data.noContainerRecord ? "만든 통 수를 적지 않은 판" : speakStats({ ...stats, undecided: 0 })}, 판 결과 보기`}</span>
              <div aria-hidden="true">
                {data.noContainerRecord ? (
                  <div className="card-dark on-dark">
                    <p className="summary__title">{heading}</p>
                    <p className="t-body1">만든 통 수를 적지 않은 판이에요</p>
                  </div>
                ) : (
                  <SummaryCard
                    stats={stats}
                    cells={cells}
                    mode="result"
                    size="m"
                    unit="total"
                    ring={64}
                    heading={heading}
                  >
                    {menus.some((m) => m?.name) && (
                      <div className="menu-row history-menus">
                        <MenuStack menus={menus} />
                      </div>
                    )}
                    <p className="more">
                      결과 보기
                      <Icon name="chevronRight" />
                    </p>
                  </SummaryCard>
                )}
              </div>
            </Link>
            {data.personalStandard && (
              <section className="card-lime" aria-label="나만의 기준">
                <p className="t-h3 with-icon std-line">
                  <IconMark name="target" size={20} />
                  <span>
                    나만의 기준 · 다음 판{" "}
                    {data.personalStandard.nextContainerCount}통
                  </span>
                </p>
              </section>
            )}
            {nextDate && (
              <div className="card-guide is-good next-card">
                <IconMark name="calendarClock" size={20} />
                <p className="t-body1 card-guide__body">
                  다음 판 예정일 {formatDate(nextDate)}
                </p>
              </div>
            )}
          </div>
        )}

        {!view.isLoading && lastPlanId === null && (
          <div className="empty-state">
            <img
              className="illust illust--small"
              src={emptyImage}
              alt=""
              width={200}
              height={160}
            />
            <p className="t-body1">첫 판을 마치면 여기에서 돌아볼 수 있어요</p>
            {showNow && nowStats && (
              <p className="t-body2 t-sub now-line">
                <ProgressRing
                  eaten={nowStats.eaten}
                  total={nowStats.made}
                  size={40}
                  tone="light"
                  silent
                />
                <span>
                  이번 판 {nowStats.made}통 중 {nowStats.eaten}통 먹음
                </span>
              </p>
            )}
          </div>
        )}
      </main>
    </>
  );
}

/**
 * 공통 보관 안내 카드 (08 만든 통 기록 · 14 보관 안내 다시 보기, UFR-PREP-155 · UFR-RCP-030)
 * - R04 문구를 한 글자도 바꾸지 않고 보임. 출처 · 자료 발행일 · 확인한 날짜가 모두 있는 줄만
 * - 빠진 줄은 숨기고 "보관 방법 확인 안 됨" 한 줄. 줄마다 출처가 다르면 출처 줄을 줄 번호와 함께 나눠 보임
 * - 레시피안내가 멈춤 · 시간 초과: "지금은 볼 수 없어요" (다른 일은 그대로, NFR-RCP-020)
 * - 날짜 경고("만든 지 3일") 없음
 */
import { useId } from 'react'
import { IconMark } from '@/components/common/Icon'
import { storageLinesView } from '@/domain/plan/planDraft'
import { useCommonStorageGuide } from '@/hooks/usePlanCreation'

export function CommonStorageCard({ title }: { title: string }) {
  const titleId = useId()
  const q = useCommonStorageGuide()
  const view = q.data ? storageLinesView(q.data) : null
  const many = (view?.sources.length ?? 0) > 1

  return (
    <section className="card-storage" aria-labelledby={titleId} aria-busy={q.isPending || undefined}>
      <h2 className="t-h3 st-title" id={titleId}>
        <IconMark name="refrigerator" badge={32} />
        <span>{title}</span>
      </h2>
      {q.isError && <p className="paused-note st-body">지금은 볼 수 없어요</p>}
      {view && (
        <>
          <ul className="t-body2 stack-s st-body">
            {view.lines.map((l) => (
              <li key={l.lineNo}>{l.text}</li>
            ))}
            {view.hasUnverified && <li>보관 방법 확인 안 됨</li>}
          </ul>
          {view.sources.map(({ source, lineNos }) => (
            <p className="source-line" key={`${source.name}|${lineNos.join(',')}`}>
              {many && `${lineNos.join(' · ')}번째 줄 `}출처{' '}
              {source.url ? (
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.name}
                </a>
              ) : (
                source.name
              )}{' '}
              · <span className="nowrap">자료 발행일 {source.publishedOn}</span> ·{' '}
              <span className="nowrap">확인한 날짜 {source.checkedOn}</span>
            </p>
          ))}
        </>
      )}
    </section>
  )
}

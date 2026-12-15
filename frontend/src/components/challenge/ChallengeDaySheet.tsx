/**
 * 27 달력 날 아래 창 (G-3): 그날 먹은 사람별로 메뉴 이름·그림·사진. 보기만 함
 * - 사진은 P34를 fetch로 받아 그림 (반 사진 칸과 같은 열쇠를 써서 한 번 받으면 다시 받지 않음), 누르면 크게 (기존 PhotoViewer)
 * - 메뉴 이름이 없는 통(메뉴를 안 붙임)은 "메뉴 이름 없이 먹음"
 */
import { useId, useState } from 'react'
import { MenuThumb } from '@/components/common/MenuThumb'
import { ProfileAvatar } from '@/components/common/ProfileAvatar'
import { Sheet } from '@/components/common/Sheet'
import { PhotoImage } from '@/components/photo/PhotoImage'
import { PhotoViewer } from '@/components/photo/PhotoViewer'
import { participantMap } from '@/domain/challenge/calendar'
import type { ChallengeCalendar, ChallengeCalendarDay, ChallengeCalendarMeal } from '@/domain/challenge/types'
import { useChallengePhotoBlob } from '@/hooks/useChallenge'
import { formatDate } from '@/utils/kstDate'
import './challengeCalendar.css'

interface ChallengeDaySheetProps {
  open: boolean
  challengeId: number
  date: string | null
  calendar: ChallengeCalendar | null
  day: ChallengeCalendarDay | null
  onClose: () => void
}

export function ChallengeDaySheet({ open, challengeId, date, calendar, day, onClose }: ChallengeDaySheetProps) {
  const titleId = useId()
  const [viewing, setViewing] = useState<{ blob: Blob; alt: string } | null>(null)
  const people = calendar ? participantMap(calendar) : new Map()
  return (
    <>
      <Sheet open={open} onDismiss={onClose} labelledBy={titleId} className="day-record ccal-sheet">
        <h2 className="sheet__title" id={titleId}>
          {date ? `${formatDate(date)} 먹은 기록` : ''}
        </h2>
        {day && (
          <>
            <p className="t-body2 t-sub">{`${day.people.length}명이 ${day.eatenCount}통 먹었어요`}</p>
            <ul className="ccal-sheet__people" aria-label="먹은 사람">
              {day.people.map((entry) => {
                const person = people.get(entry.participationId)
                const name = person?.nickname ?? '참여자'
                return (
                  <li className="ccal-person" key={entry.participationId}>
                    <p className="ccal-person__who">
                      <ProfileAvatar profile={person?.profile} nickname={name} size={32} />
                      <span>{name}</span>
                      {person?.isMe && <span className="ccal-person__me">나</span>}
                    </p>
                    <ul className="ccal-meals" aria-label={`${name}님이 먹은 통`}>
                      {entry.meals.map((meal, i) => (
                        <MealRow key={`${meal.photoId ?? 'x'}-${i}`} challengeId={challengeId} nickname={name} meal={meal} onOpen={(blob, alt) => setViewing({ blob, alt })} />
                      ))}
                    </ul>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        <div className="sheet__actions">
          <button type="button" className="btn btn-text" data-sheet-close>
            닫기
          </button>
        </div>
      </Sheet>
      <PhotoViewer photo={viewing ? { blob: viewing.blob } : null} alt={viewing?.alt ?? ''} caption={viewing?.alt ?? ''} onClose={() => setViewing(null)} />
    </>
  )
}

function MealRow({ challengeId, nickname, meal, onOpen }: { challengeId: number; nickname: string; meal: ChallengeCalendarMeal; onOpen: (blob: Blob, alt: string) => void }) {
  const name = meal.menuName?.trim() || null
  const alt = `${nickname}님이 먹은 ${name ?? '통'}, 남긴 사진`
  return (
    <li className="ccal-meal">
      <MenuThumb menu={name ? { kind: 'MY_MENU', name, imageKey: meal.menuImageKey } : null} size={40} />
      <span className={`ccal-meal__name${name ? '' : ' is-none'}`}>{name ?? '메뉴 이름 없이 먹음'}</span>
      {meal.photoId !== null && meal.photoId !== undefined && <MealPhoto challengeId={challengeId} photoId={meal.photoId} alt={alt} onOpen={onOpen} />}
    </li>
  )
}

function MealPhoto({ challengeId, photoId, alt, onOpen }: { challengeId: number; photoId: number; alt: string; onOpen: (blob: Blob, alt: string) => void }) {
  const query = useChallengePhotoBlob(challengeId, photoId)
  if (query.data) {
    const blob = query.data
    return (
      <button type="button" className="ccal-meal__photo" aria-label={`${alt}, 크게 보기`} onClick={() => onOpen(blob, alt)}>
        <PhotoImage blob={blob} alt="" className="photo-cell__img" width={56} height={56} />
      </button>
    )
  }
  return (
    <span className="ccal-meal__photo is-empty" aria-busy={query.isPending || undefined}>
      {query.isError ? '못 불러옴' : '…'}
    </span>
  )
}

/**
 * 직접 적는 메뉴에 음식 그림 고르기 (G-4, 09 내 메뉴 이름 적기)
 * - 12개 중 하나, 안 골라도 저장됨 (첫 글자). 고른 것을 다시 누르면 풀림
 * - 그림 단추마다 이름(대체 글)이 있음: "밥", "국·찌개" ... 하나만 고르는 묶음(radiogroup)
 * - 한 번 누르면 끝나는 단추라 하루 10초 체크 흐름에는 끼지 않음 (09는 메뉴를 더할 때만 열림)
 */
import { useId } from 'react'
import { FOOD_PICKS, imageOfKey } from '@/components/common/menuImages'

interface PicturePickerProps {
  value: string | null
  onChange: (key: string | null) => void
}

export function PicturePicker({ value, onChange }: PicturePickerProps) {
  const labelId = useId()
  return (
    <div className="pic-pick">
      <p className="pic-pick__title t-body2 t-sub" id={labelId}>
        그림 고르기 <small>(안 골라도 돼요)</small>
      </p>
      <div className="pic-pick__grid" role="radiogroup" aria-labelledby={labelId}>
        {FOOD_PICKS.map((p) => {
          const on = value === p.key
          return (
            <button
              type="button"
              key={p.key}
              role="radio"
              aria-checked={on}
              aria-label={p.label}
              title={p.label}
              className={`pic-pick__btn press-92${on ? ' is-on' : ''}`}
              onClick={() => onChange(on ? null : p.key)}
            >
              <img src={imageOfKey(p.key)} alt="" width={44} height={44} decoding="async" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

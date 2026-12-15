/**
 * 사용 방법 그림 (G-6): 평면 단색 칸 그림. 꾸밈이라 화면 읽기는 건너뛰고, 설명은 글이 맡음
 * - 색: 숲 초록 · 라임(작은 포인트) · 연한 초록 · 흰색 (styles/variables.css)
 */
export type GuideArtName = 'days' | 'count' | 'containers' | 'eat' | 'review' | 'class'

const F = 'var(--c-dark)'
const L = 'var(--c-lime)'
const P = '#DCE8DF'
const W = 'var(--c-white)'

function Check({ x, y, color = W }: { x: number; y: number; color?: string }) {
  return <path d={`M${x - 7} ${y} l5 5 l9 -10`} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
}

function Boxes({ colors, y = 30 }: { colors: string[]; y?: number }) {
  return (
    <>
      {colors.map((c, i) => {
        const x = 30 + (i % 4) * 36
        const yy = y + Math.floor(i / 4) * 36
        return (
          <g key={i}>
            <rect x={x} y={yy} width="28" height="28" rx="9" fill={c} />
            {c !== P && <Check x={x + 14} y={yy + 14} color={c === L ? F : W} />}
          </g>
        )
      })}
    </>
  )
}

export function GuideArt({ name }: { name: GuideArtName }) {
  return (
    <svg className="guide-art" viewBox="0 0 200 110" aria-hidden="true" focusable="false">
      {name === 'days' && (
        <>
          {[F, F, P, F, F, F, P].map((c, i) => (
            <rect key={i} x={10 + i * 26} y="36" width="22" height="38" rx="8" fill={c} />
          ))}
          <path d="M120 90 l8 -8 l8 8" fill="none" stroke={F} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {name === 'count' && (
        <>
          <rect x="22" y="30" width="44" height="50" rx="14" fill={P} />
          <rect x="78" y="30" width="44" height="50" rx="14" fill={W} stroke={F} strokeWidth="3" />
          <rect x="134" y="30" width="44" height="50" rx="14" fill={F} />
          <path d="M34 55 h20" stroke={F} strokeWidth="4" strokeLinecap="round" />
          <path d="M146 55 h20 M156 45 v20" stroke={W} strokeWidth="4" strokeLinecap="round" />
          <text x="100" y="64" textAnchor="middle" fontSize="26" fontWeight="800" fill={F}>
            7
          </text>
        </>
      )}
      {name === 'containers' && <Boxes colors={[F, F, F, F, F, F, F, F]} y={18} />}
      {name === 'eat' && (
        <>
          <rect x="22" y="30" width="96" height="50" rx="25" fill={L} />
          <Check x={50} y={55} color={F} />
          <text x="86" y="63" textAnchor="middle" fontSize="22" fontWeight="800" fill={F}>
            먹음
          </text>
          <rect x="128" y="30" width="50" height="50" rx="25" fill={P} />
          <path d="M143 45 l20 20 M163 45 l-20 20" stroke={F} strokeWidth="3.5" strokeLinecap="round" />
        </>
      )}
      {name === 'review' && <Boxes colors={[F, F, F, F, F, F, L, P]} y={18} />}
      {name === 'class' && (
        <>
          {[40, 100, 160].map((cx, i) => (
            <g key={cx}>
              <circle cx={cx} cy="34" r="14" fill={i === 1 ? L : F} />
              <rect x={cx - 20} y="54" width="40" height="22" rx="11" fill={i === 1 ? L : F} />
            </g>
          ))}
          <rect x="50" y="84" width="100" height="20" rx="10" fill={W} stroke={F} strokeWidth="3" />
          <text x="100" y="99" textAnchor="middle" fontSize="14" fontWeight="800" fill={F}>
            K7M 2QX
          </text>
        </>
      )}
    </svg>
  )
}

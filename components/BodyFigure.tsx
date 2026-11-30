import type { MuscleGroup } from '@/lib/muscles'

// A stylised front and back figure built from capsules, so it matches the
// app's rounded, instrument-like look. Pure SVG: works in server and client components.

type Shape =
  | { k: 'rect'; x: number; y: number; w: number; h: number; r: number }
  | { k: 'ellipse'; cx: number; cy: number; rx: number; ry: number }

const cap = (x: number, y: number, w: number, h: number, r = w / 2): Shape => ({ k: 'rect', x, y, w, h, r })
const ell = (cx: number, cy: number, rx: number, ry: number): Shape => ({ k: 'ellipse', cx, cy, rx, ry })
const mirror = (s: Shape): Shape => (s.k === 'rect' ? { ...s, x: 120 - s.x - s.w } : { ...s, cx: 120 - s.cx })
const pair = (s: Shape) => [s, mirror(s)]

// Parts that are never a tracked muscle.
const FRAME_FRONT: Shape[] = [
  ell(60, 15, 10, 12), cap(55, 25, 10, 9, 3),
  ...pair(cap(19, 84, 11, 31)), ...pair(ell(24.5, 120, 5.5, 6.5)),
  cap(43, 97, 34, 16, 8),
  ...pair(cap(45, 173, 12, 44)), ...pair(cap(42, 219, 17, 7, 3.5)),
]
const FRAME_BACK: Shape[] = [
  ell(60, 15, 10, 12), cap(55, 25, 10, 9, 3),
  ...pair(cap(19, 84, 11, 31)), ...pair(ell(24.5, 120, 5.5, 6.5)),
  cap(45, 86, 30, 13, 6.5),
  ...pair(cap(42, 219, 17, 7, 3.5)),
]

const FRONT: Partial<Record<MuscleGroup, Shape[]>> = {
  shoulders: pair(ell(36, 44, 11, 9.5)),
  chest: pair(cap(41, 35, 18.5, 23, 8)),
  biceps: pair(cap(22, 52, 12, 31)),
  core: [cap(45, 59, 30, 37, 9)],
  quads: pair(cap(43, 113, 16, 58, 8)),
}
const BACK: Partial<Record<MuscleGroup, Shape[]>> = {
  shoulders: pair(ell(36, 44, 11, 9.5)),
  back: [cap(39, 34, 42, 51, 12)],
  triceps: pair(cap(22, 52, 12, 31)),
  glutes: pair(ell(51, 109, 10, 11.5)),
  hamstrings: pair(cap(43, 121, 16, 50, 8)),
  calves: pair(cap(45, 173, 12, 44)),
}

function draw(s: Shape, key: string, className?: string, style?: React.CSSProperties, onClick?: () => void) {
  const common = { className, style, onClick }
  return s.k === 'rect'
    ? <rect key={key} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} {...common} />
    : <ellipse key={key} cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...common} />
}

export type BodyFigureProps = {
  /** CSS class per muscle, e.g. "m-fresh". Muscles without one use the frame colour. */
  classFor: (g: MuscleGroup) => string | undefined
  onSelect?: (g: MuscleGroup) => void
  selected?: MuscleGroup | null
  /** Stagger index offset per muscle for the load animation. */
  animate?: boolean
  height?: number
  label: string
}

export function BodyFigure({ classFor, onSelect, selected, animate, height = 220, label }: BodyFigureProps) {
  let i = 0
  const side = (frame: Shape[], muscles: Partial<Record<MuscleGroup, Shape[]>>, offset: number, name: string) => (
    <g transform={`translate(${offset} 0)`}>
      {frame.map((s, n) => draw(s, `${name}f${n}`, 'm-frame'))}
      {(Object.entries(muscles) as [MuscleGroup, Shape[]][]).map(([g, shapes]) => {
        const idx = i++
        const cls = ['m', classFor(g) ?? 'm-none', selected === g ? 'm-selected' : '', onSelect ? 'm-tap' : ''].join(' ')
        const style = animate ? ({ animationDelay: `${idx * 45}ms` } as React.CSSProperties) : undefined
        return <g key={name + g} className={cls} style={style} onClick={onSelect ? () => onSelect(g) : undefined}>{shapes.map((s, n) => draw(s, `${name}${g}${n}`))}</g>
      })}
    </g>
  )
  return (
    <svg viewBox="0 0 252 236" height={height} className={`body-figure${animate ? ' animate' : ''}`} role="img" aria-label={label}>
      {side(FRAME_FRONT, FRONT, 0, 'f')}
      {side(FRAME_BACK, BACK, 132, 'b')}
    </svg>
  )
}

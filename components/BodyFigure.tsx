import type { MuscleGroup } from '@/lib/muscles'

// Front and back anatomical figure. One silhouette, with muscle groups drawn
// as the left half and mirrored, so the body stays symmetric.
// Pure SVG: works in server and client components.

const SILHOUETTE =
  'M46 22 C46 25 45 27 44 28 C42 31 39 33 35 34 C29 35 25 39 24 45 C22 52 21 60 20 68 C19 76 17 86 16 96 C15 104 14 110 14 114 C13 119 14 124 17 125 C20 126 21 121 21 116 C22 108 24 98 26 88 C27 80 28 70 30 62 C30.5 59 31 57 32 56 C32 66 33 76 33 86 C33 92 31 98 31 104 C30 118 31 140 33 158 C34 166 33 172 33 178 C32 190 33 202 35 210 C35 214 33 217 34 220 C38 221 43 221 46 220 C46 215 45 212 45 208 C46 196 47 184 46 174 C46 168 47 162 47 156 C48 140 49 124 50 116 C51 124 52 140 53 156 C53 162 54 168 54 174 C53 184 54 196 55 208 C55 212 54 215 54 220 C57 221 62 221 66 220 C67 217 65 214 65 210 C67 202 68 190 67 178 C67 172 66 166 67 158 C69 140 70 118 69 104 C69 98 67 92 67 86 C67 76 68 66 68 56 C69 57 69.5 59 70 62 C72 70 73 80 74 88 C76 98 78 108 79 116 C79 121 80 126 83 125 C86 124 87 119 86 114 C86 110 85 104 84 96 C83 86 81 76 80 68 C79 60 78 52 76 45 C75 39 71 35 65 34 C61 33 58 31 56 28 C55 27 54 25 54 22 Z'

// Left half of each muscle (viewer's left), mirrored for the right.
const DELT = 'M35.5 35.5 C30 36.5 26.5 40 25.8 46 C25.4 51 26.8 54.5 29.5 55 C31.5 50 34 45 38.5 40.5 C40 38 38.5 35.5 35.5 35.5 Z'
const ARM = 'M27.6 57.5 C25.8 63 24.6 70 24.3 76 C24.6 80 27.6 80.4 28.6 76.5 C29.8 70 30.6 63.5 30.9 58.5 C30.2 56.6 28.4 56.4 27.6 57.5 Z'

const FRONT: Partial<Record<MuscleGroup, string>> = {
  shoulders: DELT,
  chest: 'M49 37.5 L49 52.5 C45 55.5 38 55.5 33.5 51.5 C34.5 45.5 37.5 40.5 41.5 37.8 C44.5 36.6 47 36.8 49 37.5 Z',
  biceps: ARM,
  core: 'M49 57 L49 93 C45 94 40.5 93 37.5 90 C36.4 81 36.4 67 37.4 58.5 C41 56.2 45 56 49 57 Z',
  quads: 'M33.4 107 C32.4 121 33.4 139 36.2 152.5 C38 156.6 42 157.4 44.2 154.2 C46.2 140 47.8 125 48.2 117.5 C44.6 109 38.6 104.6 33.4 107 Z',
}
const BACK: Partial<Record<MuscleGroup, string>> = {
  back: 'M49 29.5 C46 31.5 43 34 40.2 37.2 C37.8 41 36.2 46.5 35.4 52.5 C35.4 61 37.4 70.5 41.2 78.5 C44 82.4 46.8 84.6 49 85.5 Z',
  shoulders: DELT,
  triceps: ARM,
  glutes: 'M49 92.5 C44 90.8 37.4 92.4 33.6 98.4 C31.6 106 33.2 113.6 38 116.8 C43 118.2 46.8 117.2 49 115 Z',
  hamstrings: 'M34.2 120.5 C33.2 132 35 146 37.8 153.8 C39.8 157 43 157 44.8 153.8 C46.8 142 47.8 128.5 48 120.5 C44 119.2 38.4 119.2 34.2 120.5 Z',
  calves: 'M34.4 168 C32.6 176 33.2 188 35.8 196 C37.8 199.4 40.8 198.6 41.8 194.4 C43.6 186 44.8 176 44.8 168 C41.8 164 37 164 34.4 168 Z',
}

export type BodyFigureProps = {
  /** CSS class per muscle, e.g. "m-fresh". Muscles without one use the base colour. */
  classFor: (g: MuscleGroup) => string | undefined
  onSelect?: (g: MuscleGroup) => void
  selected?: MuscleGroup | null
  animate?: boolean
  height?: number
  captions?: boolean
  label: string
}

export function BodyFigure({ classFor, onSelect, selected, animate, height = 220, captions, label }: BodyFigureProps) {
  let i = 0
  const side = (muscles: Partial<Record<MuscleGroup, string>>, offset: number, name: string, caption: string) => (
    <g transform={`translate(${offset} 0)`}>
      <path d={SILHOUETTE} className="body-base" />
      <ellipse cx="50" cy="12.5" rx="8.6" ry="10.4" className="body-base" />
      {(Object.entries(muscles) as [MuscleGroup, string][]).map(([g, d]) => {
        const idx = i++
        const cls = ['m', classFor(g) ?? 'm-none', selected === g ? 'm-selected' : '', onSelect ? 'm-tap' : ''].join(' ')
        const style = animate ? ({ animationDelay: `${idx * 45}ms` } as React.CSSProperties) : undefined
        return (
          <g key={name + g} className={cls} style={style} onClick={onSelect ? () => onSelect(g) : undefined}>
            <path d={d} />
            <path d={d} transform="matrix(-1 0 0 1 100 0)" />
          </g>
        )
      })}
      {captions ? <text x="50" y="236" textAnchor="middle" className="body-caption">{caption}</text> : null}
    </g>
  )
  return (
    <svg viewBox={`0 0 224 ${captions ? 240 : 224}`} height={height} className={`body-figure${animate ? ' animate' : ''}`} role="img" aria-label={label}>
      {side(FRONT, 0, 'f', 'Front')}
      {side(BACK, 124, 'b', 'Back')}
    </svg>
  )
}

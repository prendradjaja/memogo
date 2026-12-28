import type { CSSProperties, ReactNode, Ref } from 'react'
import type { SignMap } from '@sabaki/go-board'

export type ColorScheme = 'kifu' | 'board'

// Degrees clockwise
export type Rotation = 0 | 90 | 180 | 270

const lineWidth = 7
const outerLineWidth = 1.5 * lineWidth

const COLOR_SCHEMES: Record<ColorScheme, {
  board: string
  line: string
  blackFill: string
  blackStroke: string
  whiteFill: string
  whiteStroke: string
}> = {
  kifu: {
    board: 'white',
    line: 'black',
    blackFill: '#000',
    blackStroke: '#000',
    whiteFill: '#fff',
    whiteStroke: '#000',
  },
  board: {
    board: '#DEB887',
    line: '#8B4513',
    blackFill: '#111',
    blackStroke: '#000',
    whiteFill: '#fff',
    whiteStroke: '#8B4513',
  },
}

const COORD_LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ' // skips 'I'

function xToLetter(x: number): string {
  return COORD_LETTERS[x] ?? '?'
}

function getStarPoints(size: number): [number, number][] {
  if (size === 19) {
    const pts = [3, 9, 15]
    return pts.flatMap((x) => pts.map((y) => [x, y] as [number, number]))
  }
  if (size === 13) {
    const pts = [3, 6, 9]
    return pts.flatMap((x) => pts.map((y) => [x, y] as [number, number]))
  }
  if (size === 9) {
    return [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]]
  }
  return []
}

// This is an inline style because the global `* { font-size }` rule would
// override an SVG fontSize attribute.
function textStyle(fontSize: number): CSSProperties {
  return {
    fontFamily: 'sans-serif',
    fontSize,
    textAnchor: 'middle',
    dominantBaseline: 'central',
    userSelect: 'none',
  }
}

// Upward-pointing equilateral triangle with circumradius r
function trianglePoints(cx: number, cy: number, r: number): string {
  return [0, 1, 2]
    .map((i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 3
      return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`
    })
    .join(' ')
}

interface SimpleGobanProps {
  ref?: Ref<SVGSVGElement>
  signMap: SignMap
  cellSize?: number
  moveNumbers?: (number | null)[][]
  symbols?: ('t' | 's' | null)[][]
  colorScheme?: ColorScheme
  rotation?: Rotation
  showCoordinates?: boolean
}

export default function SimpleGoban({ ref, signMap, cellSize = 150, moveNumbers, symbols, colorScheme = 'kifu', rotation = 0, showCoordinates = false }: SimpleGobanProps) {
  const colors = COLOR_SCHEMES[colorScheme]
  const rows = signMap.length
  const cols = signMap[0].length
  const sideways = rotation === 90 || rotation === 270
  const screenCols = sideways ? rows : cols
  const screenRows = sideways ? cols : rows
  const padding = cellSize * 0.6
  const coordPadding = showCoordinates ? cellSize * 0.7 : 0
  const outerPadding = showCoordinates ? cellSize * 0.2 : 0
  const paddingX = padding + coordPadding + outerPadding
  const paddingY = padding + coordPadding + outerPadding
  const width = (screenCols - 1) * cellSize + padding * 2 + coordPadding * 2 + outerPadding * 2
  const height = (screenRows - 1) * cellSize + padding * 2 + coordPadding * 2 + outerPadding * 2

  // Pixel positions of grid lines, in screen order (i.e. ignoring rotation)
  const gridX = (col: number) => Math.floor(paddingX + col * cellSize) + 0.5
  const gridY = (row: number) => Math.floor(paddingY + row * cellSize) + 0.5
  const left = gridX(0)
  const top = gridY(0)
  const right = gridX(screenCols - 1)
  const bottom = gridY(screenRows - 1)

  // Pixel position of a board vertex, accounting for rotation
  const toPixel = (x: number, y: number): [number, number] => {
    switch (rotation) {
      case 0: return [gridX(x), gridY(y)]
      case 90: return [gridX(rows - 1 - y), gridY(x)]
      case 180: return [gridX(cols - 1 - x), gridY(rows - 1 - y)]
      case 270: return [gridX(y), gridY(cols - 1 - x)]
    }
  }

  const innerLines: ReactNode[] = []
  for (let x = 1; x < screenCols - 1; x++) {
    innerLines.push(<line key={`x${x}`} x1={gridX(x)} y1={top} x2={gridX(x)} y2={bottom} />)
  }
  for (let y = 1; y < screenRows - 1; y++) {
    innerLines.push(<line key={`y${y}`} x1={left} y1={gridY(y)} x2={right} y2={gridY(y)} />)
  }

  const stones: ReactNode[] = []
  const markers: ReactNode[] = []
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const key = `${x},${y}`
      const [cx, cy] = toPixel(x, y)
      const sign = signMap[y][x]

      if (sign !== 0) {
        stones.push(
          <circle
            key={key}
            cx={cx}
            cy={cy}
            r={cellSize * 0.45}
            fill={sign === 1 ? colors.blackFill : colors.whiteFill}
            stroke={sign === 1 ? colors.blackStroke : colors.whiteStroke}
          />
        )
      }

      const symbol = symbols?.[y]?.[x]
      const label = moveNumbers?.[y]?.[x]
      const color = sign === 1 ? '#fff' : '#111'
      if (symbol === 't') {
        markers.push(
          <polygon key={key} points={trianglePoints(cx, cy, cellSize * 0.28)} fill="none" stroke={color} strokeWidth={1.5} />
        )
      } else if (symbol === 's') {
        const s = cellSize * 0.22
        markers.push(
          <rect key={key} x={cx - s} y={cy - s} width={s * 2} height={s * 2} fill="none" stroke={color} strokeWidth={1.5} />
        )
      } else if (label != null) {
        markers.push(
          <text key={key} x={cx} y={cy} fill={color} style={textStyle(24)}>{label}</text>
        )
      }
    }
  }

  const coordinates: ReactNode[] = []
  if (showCoordinates) {
    const style = textStyle(cellSize * 0.35)
    const inset = outerPadding + coordPadding / 2
    const addLabel = (key: string, label: string | number, [px, py]: [number, number], alongTopAndBottom: boolean) => {
      const positions = alongTopAndBottom
        ? [[px, inset], [px, height - inset]]
        : [[inset, py], [width - inset, py]]
      positions.forEach(([x, y], i) => {
        coordinates.push(<text key={`${key}-${i}`} x={x} y={y} style={style}>{label}</text>)
      })
    }
    for (let x = 0; x < cols; x++) {
      addLabel(`x${x}`, xToLetter(x), toPixel(x, 0), !sideways)
    }
    for (let y = 0; y < rows; y++) {
      addLabel(`y${y}`, rows - y, toPixel(0, y), sideways)
    }
  }

  return (
    <svg ref={ref} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <rect width={width} height={height} fill={colors.board} />
      <g stroke={colors.line} strokeWidth={lineWidth}>{innerLines}</g>
      {/* Outermost grid lines (drawn as a rect so the corners are square) */}
      <rect
        x={left}
        y={top}
        width={right - left}
        height={bottom - top}
        fill="none"
        stroke={colors.line}
        strokeWidth={outerLineWidth}
      />
      <g fill={colors.line}>
        {getStarPoints(Math.min(rows, cols)).map(([x, y]) => {
          const [cx, cy] = toPixel(x, y)
          return <circle key={`${x},${y}`} cx={cx} cy={cy} r={cellSize * 0.13} />
        })}
      </g>
      <g strokeWidth={lineWidth}>{stones}</g>
      <g>{markers}</g>
      <g fill={colors.line}>{coordinates}</g>
    </svg>
  )
}

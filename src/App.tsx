import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import SimpleGoban from './SimpleGoban'
import type { ColorScheme, Rotation } from './SimpleGoban'
import Board from '@sabaki/go-board'
import * as sgf from '@sabaki/sgf'

type Move = { sign: 1 | -1; vertex: [number, number] }

const DEFAULT_MOVE_STEP = 25
const MOVE_STEP_OPTIONS = [1, 5, 12.5, 25, 50, 100, 999]

interface SgfNode {
  id: number
  data: Record<string, string[]>
  parentId: number | null
  children: SgfNode[]
}

function extractMoves(rootNode: SgfNode): Move[] {
  const moves: Move[] = []
  let node = rootNode

  while (node.children.length > 0) {
    node = node.children[0]
    if (node.data.B) {
      const vertex = sgf.parseVertex(node.data.B[0]) as [number, number]
      if (vertex[0] >= 0 && vertex[1] >= 0) {
        moves.push({ sign: 1, vertex })
      }
    } else if (node.data.W) {
      const vertex = sgf.parseVertex(node.data.W[0]) as [number, number]
      if (vertex[0] >= 0 && vertex[1] >= 0) {
        moves.push({ sign: -1, vertex })
      }
    }
  }

  return moves
}

function extractSetupStones(rootNode: SgfNode): Move[] {
  const stones: Move[] = []

  for (const s of rootNode.data.AB || []) {
    const vertex = sgf.parseVertex(s) as [number, number]
    if (vertex[0] >= 0 && vertex[1] >= 0) stones.push({ sign: 1, vertex })
  }
  for (const s of rootNode.data.AW || []) {
    const vertex = sgf.parseVertex(s) as [number, number]
    if (vertex[0] >= 0 && vertex[1] >= 0) stones.push({ sign: -1, vertex })
  }

  return stones
}

function replayUpTo(setupStones: Move[], moves: Move[], n: number): Board {
  let board = Board.fromDimensions(19)
  for (const stone of setupStones) {
    board = board.set(stone.vertex, stone.sign)
  }
  for (let i = 0; i < n; i++) {
    board = board.makeMove(moves[i].sign, moves[i].vertex)
  }
  return board
}

function encodeHash(text: string): string {
  try {
    return encodeURIComponent(btoa(text))
  } catch {
    // e.g. if the SGF contains characters btoa() can't handle
    return ''
  }
}

function decodeHash(hash: string): string {
  return atob(decodeURIComponent(hash))
}

function getInitialSgfText(): string | null {
  const hash = location.hash.slice(1)
  if (hash) {
    return decodeHash(hash)
  }
  return null
}

function downloadFile(content: string, mimeType: string, filename: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function App() {
  const svgRef = useRef<SVGSVGElement>(null)
  const [sgfText, setSgfText] = useState<string | null>(getInitialSgfText)
  const [moveIndex, setMoveIndex] = useState(0)
  const [moveStep, setMoveStep] = useState(() => Number(localStorage.getItem('moveStep')) || DEFAULT_MOVE_STEP)
  const [customPageEnd, setCustomPageEnd] = useState<number | null>(null)
  const [colorScheme, setColorScheme] = useState<ColorScheme>(
    () => (localStorage.getItem('colorScheme') === 'kifu' ? 'kifu' : 'board')
  )
  const [rotation, setRotation] = useState<Rotation>(0)
  const [showCoordinates, setShowCoordinates] = useState(
    () => localStorage.getItem('showCoordinates') === 'true'
  )

  const loadFile = (file: File) => {
    file.text().then((text) => {
      location.hash = encodeHash(text)
      setSgfText(text)
      setMoveIndex(0)
    })
  }

  const handleClearFile = () => {
    location.hash = ''
    location.reload()
  }

  const handleDownloadSgf = () => {
    downloadFile(sgfText!, 'application/x-go-sgf', 'game.sgf')
  }

  const handleDownloadSvg = () => {
    const svgText = new XMLSerializer().serializeToString(svgRef.current!)
    downloadFile(svgText, 'image/svg+xml', 'diagram.svg')
  }

  const handleToggleColorScheme = () => {
    setColorScheme((current) => {
      const next = current === 'kifu' ? 'board' : 'kifu'
      localStorage.setItem('colorScheme', next)
      return next
    })
  }

  const rotateBy = (degrees: Rotation) => {
    setRotation((current) => ((current + degrees) % 360) as Rotation)
  }

  const handleFlip = () => rotateBy(180)

  const handleToggleShowCoordinates = () => {
    setShowCoordinates((current) => {
      const next = !current
      localStorage.setItem('showCoordinates', String(next))
      return next
    })
  }

  useEffect(() => {
    const handleDragOver = (e: DragEvent) => e.preventDefault()
    const handleDrop = (e: DragEvent) => {
      e.preventDefault()
      const file = e.dataTransfer?.files[0]
      if (file) loadFile(file)
    }
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [])

  const { moves, setupStones, playerBlack, playerWhite } = useMemo(() => {
    if (!sgfText) return { moves: [] as Move[], setupStones: [] as Move[], playerBlack: 'Unknown', playerWhite: 'Unknown' }
    const rootNodes = sgf.parse(sgfText) as SgfNode[]
    const root = rootNodes[0]
    const moves = extractMoves(root)
    const setupStones = extractSetupStones(root)
    const playerBlack = root.data.PB?.[0] || 'Unknown'
    const playerWhite = root.data.PW?.[0] || 'Unknown'
    return { moves, setupStones, playerBlack, playerWhite }
  }, [sgfText])

  const maxMoveIndex = moves.length > 0 ? Math.floor((moves.length - 1) / moveStep) * moveStep : 0
  const displayMoveIndex = Math.round(moveIndex)
  const pageEnd = customPageEnd !== null
    ? Math.min(customPageEnd, moves.length)
    : Math.min(Math.round(moveIndex + moveStep), moves.length)

  const changeMovesPerPage = useCallback((n: number) => {
    localStorage.setItem('moveStep', String(n))
    setMoveStep(n)
    setMoveIndex((currentIndex) => {
      const newMaxMoveIndex = moves.length > 0 ? Math.floor((moves.length - 1) / n) * n : 0
      const firstMoveOnPage = Math.round(currentIndex) + 1
      return Math.max(0, Math.min(newMaxMoveIndex, Math.floor((firstMoveOnPage - 1) / n) * n))
    })
  }, [moves.length])

  const handleMovesPerPage = () => {
    const input = prompt(`Moves per page (default: ${DEFAULT_MOVE_STEP}):`)
    if (input == null || input === '') return
    const n = Number(input)
    if (isNaN(n) || n <= 0) return
    changeMovesPerPage(n)
  }

  const handleCustomRange = useCallback(() => {
    const input = prompt('Move number range (e.g. 12-20):')
    if (input == null) return
    const match = input.trim().match(/^(\d+)-(\d+)$/)
    if (!match) {
      alert('Invalid format. Expected a range like 12-20.')
      return
    }
    const start = Number(match[1])
    const end = Number(match[2])
    if (start < 1 || end < start || end > moves.length) {
      alert('Invalid range.')
      return
    }
    setMoveIndex(start - 1)
    setCustomPageEnd(end)
  }, [moves.length])

  const goToMoveNumber = useCallback((n: number) => {
    setMoveIndex(Math.max(0, Math.min(maxMoveIndex, Math.floor((n - 1) / moveStep) * moveStep)))
  }, [maxMoveIndex, moveStep])

  const { displaySignMap, moveNumbers, footerMoves } = useMemo(() => {
    const baseBoard = replayUpTo(setupStones, moves, displayMoveIndex)
    const displaySignMap = baseBoard.signMap.map(row => [...row]) as (0 | 1 | -1)[][]
    const grid: (number | null)[][] = Array.from({ length: 19 }, () => Array(19).fill(null))
    // Moves that can't be shown on the board (stone already present), listed in the footer instead
    const footerMoves: { text: string; vertex: [number, number] }[] = []
    for (let i = displayMoveIndex; i < pageEnd; i++) {
      const [x, y] = moves[i].vertex
      const label = i + 1
      if (grid[y][x] !== null) {
        footerMoves.push({ text: `${label} at ${grid[y][x]}`, vertex: [x, y] })
      } else if (baseBoard.signMap[y][x] !== 0) {
        footerMoves.push({ text: `${label} at ${x + 1}-${y + 1}`, vertex: [x, y] })
      } else {
        displaySignMap[y][x] = moves[i].sign
        grid[y][x] = label
      }
    }
    return { displaySignMap, moveNumbers: {}, footerMoves }
  }, [setupStones, moves, displayMoveIndex, pageEnd])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'g') {
        const input = prompt('Go to move number:')
        if (input == null) return
        const n = Number(input)
        if (isNaN(n)) return
        goToMoveNumber(n)
        return
      }

      if (e.key === 'c') {
        handleCustomRange()
        return
      }

      if (e.key === 'f') {
        handleFlip()
        return
      }

      if (e.key === ' ' && !e.altKey) {
        e.preventDefault()
        setCustomPageEnd(null)
        setMoveIndex((i) => Math.min(maxMoveIndex, i + moveStep))
        return
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        if (e.key === 'ArrowUp') {
          const next = MOVE_STEP_OPTIONS.find(o => o > moveStep) ?? moveStep
          changeMovesPerPage(next)
        } else {
          const prev = [...MOVE_STEP_OPTIONS].reverse().find(o => o < moveStep) ?? moveStep
          changeMovesPerPage(prev)
        }
        return
      }

      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      e.preventDefault()
      setCustomPageEnd(null)
      if (e.altKey) {
        setMoveIndex(e.key === 'ArrowLeft' ? 0 : maxMoveIndex)
      } else if (e.key === 'ArrowRight') {
        setMoveIndex((i) => Math.min(maxMoveIndex, i + moveStep))
      } else {
        setMoveIndex((i) => Math.max(0, i - moveStep))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [maxMoveIndex, moveStep, goToMoveNumber, changeMovesPerPage, handleCustomRange, handleFlip])

  const [hoveredRepeatVertex, setHoveredRepeatVertex] = useState<[number, number] | null>(null)

  const handleRepeatEnter = useCallback((vertex: [number, number]) => setHoveredRepeatVertex(vertex), [])
  const handleRepeatLeave = useCallback(() => setHoveredRepeatVertex(null), [])

  const symbols = useMemo((): ('t' | 's' | null)[][] | undefined => {
    if (!hoveredRepeatVertex) return undefined
    const [x, y] = hoveredRepeatVertex
    const grid: ('t' | 's' | null)[][] = Array.from({ length: 19 }, () => Array(19).fill(null))
    grid[y][x] = 't'
    return grid
  }, [hoveredRepeatVertex])

  if (!sgfText) return (
    <div>
      <input type="file" accept=".sgf" onChange={(e) => { const f = e.target.files?.[0]; if (f) loadFile(f) }} />
      <p>Or drag and drop an SGF file anywhere</p>
    </div>
  )

  const movesWord = moveStep !== 1 ? 'moves' : 'move'
  let movesPerPageButtonText = `${moveStep} ${movesWord} per page`
  if (moveStep !== 1) {
    movesPerPageButtonText += ` (${displayMoveIndex + 1} to ${pageEnd})`
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ marginBottom: '10px' }}>
        <button onClick={handleClearFile} style={{ marginRight: '10px' }}>-</button>
        {playerBlack} (B) vs {playerWhite} (W)
        <button onClick={handleDownloadSgf} style={{ marginLeft: '50px' }}>SGF</button>
        <button onClick={handleDownloadSvg} style={{ marginLeft: '10px' }}>SVG</button>
        <button onClick={handleToggleColorScheme} style={{ marginLeft: '50px' }}>
          Colors
        </button>
        <button onClick={handleToggleShowCoordinates} style={{ marginLeft: '10px' }}>
          Coords
        </button>
        <button onClick={handleFlip} style={{ marginLeft: '10px' }}>
          Flip
        </button>
        <button onClick={() => rotateBy(270)} title="Rotate 90° counterclockwise" style={{ marginLeft: '10px' }}>↺</button>
        <button onClick={() => rotateBy(90)} title="Rotate 90° clockwise">↻</button>
        <button onClick={handleMovesPerPage} style={{ marginLeft: '50px' }}>{movesPerPageButtonText}</button>
        <button onClick={handleCustomRange} style={{ marginLeft: '10px' }}>C</button>
        <button onClick={() => { setCustomPageEnd(null); setMoveIndex((i) => Math.max(0, i - moveStep)); }} style={{ marginLeft: '10px' }}>{'<'}</button>
        <button onClick={() => { setCustomPageEnd(null); setMoveIndex((i) => Math.min(maxMoveIndex, i + moveStep)); }}>{'>'}</button>
      </div>
      <SimpleGoban
        ref={svgRef}
        signMap={displaySignMap}
        moveNumbers={moveNumbers}
        symbols={symbols}
        colorScheme={colorScheme}
        rotation={rotation}
        showCoordinates={showCoordinates}
      />
      <div style={{ marginTop: 10 }}>
        {footerMoves.length > 0
          ? footerMoves.map((r, i) => (
              <span
                key={i}
                onMouseEnter={() => handleRepeatEnter(r.vertex)}
                onMouseLeave={handleRepeatLeave}
                style={{ fontSize: '1.3rem' }}
              >
                {i > 0 ? ' \u2014 ' : ''}{r.text}
              </span>
            ))
          : <span style={{ fontSize: '1.3rem' }}>{'\u00a0'}</span>}
      </div>
    </div>
  )
}

export default App

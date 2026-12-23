import { Box } from '@mantine/core'
import { useLocalStorage } from '@mantine/hooks'
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import classes from './SplitPane.module.css'

const MIN = 0.25 // narrowest an open pane gets
const SNAP = 0.12 // drag closer than this to an edge and that pane closes
const clamp = (x: number) => Math.min(1 - MIN, Math.max(MIN, x))
/** Where a drag to fraction `x` lands: a pane closes near either edge, otherwise at least MIN wide. */
const settle = (x: number) => (x < SNAP ? 0 : x > 1 - SNAP ? 1 : clamp(x))

/**
 * Two panes side by side, each scrolling on its own, with a divider you can drag. Drag it to
 * either edge and that pane snaps closed, leaving a slim strip: tap or drag the strip to bring it
 * back. Arrow keys move the divider too; double-click resets it. Remembered per browser.
 */
export function SplitPane({ left, right, leftLabel, rightLabel, storageKey, defaultSplit = 0.45 }: {
  left: ReactNode
  right: ReactNode
  leftLabel: string
  rightLabel: string
  storageKey: string
  defaultSplit?: number
}) {
  const [split, setSplit] = useLocalStorage({ key: storageKey, defaultValue: defaultSplit, getInitialValueInEffect: false })
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const closed = split <= 0 ? 'left' : split >= 1 ? 'right' : null

  const fraction = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    return (clientX - r.left) / r.width
  }
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, moved: false }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !box.current) return
    if (Math.abs(e.clientX - drag.current.x) > 4) drag.current.moved = true
    if (drag.current.moved) setSplit(settle(fraction(e.clientX)))
  }
  const up = () => {
    // A tap on a closed pane's strip opens it again.
    if (drag.current && !drag.current.moved && closed) setSplit(defaultSplit)
    drag.current = null
  }
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : 0
    // From closed, a step opens to the narrowest width; past the narrowest width, it closes.
    const next = split <= 0 && step > 0 ? MIN : split >= 1 && step < 0 ? 1 - MIN : split + step
    if (step) setSplit(next < MIN - 1e-6 ? (split <= MIN + 1e-6 ? 0 : MIN) : next > 1 - MIN + 1e-6 ? (split >= 1 - MIN - 1e-6 ? 1 : 1 - MIN) : next)
    else if (e.key === 'Enter' && closed) setSplit(defaultSplit)
    else return
    e.preventDefault()
  }

  const columns = closed === 'left' ? '0 36px 1fr' : closed === 'right' ? '1fr 36px 0' : `${split}fr 12px ${1 - split}fr`
  return (
    <Box ref={box} className={classes.split} style={{ gridTemplateColumns: columns }}>
      <Box className={classes.pane} data-closed={closed === 'left' || undefined} aria-hidden={closed === 'left' || undefined}>{left}</Box>
      <div
        className={classes.handle}
        data-closed={closed ?? undefined}
        role="separator"
        aria-orientation="vertical"
        aria-label={closed ? `Show the ${closed === 'left' ? leftLabel : rightLabel} (drag or press Enter)` : `Resize the ${leftLabel} and ${rightLabel}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => setSplit(defaultSplit)}
        onKeyDown={key}
      >
        {closed && (
          <span className={classes.strip}>
            {closed === 'left' ? <IconChevronRight size={16} /> : <IconChevronLeft size={16} />}
            <span className={classes.stripLabel}>{closed === 'left' ? leftLabel : rightLabel}</span>
          </span>
        )}
      </div>
      <Box className={classes.pane} data-closed={closed === 'right' || undefined} aria-hidden={closed === 'right' || undefined}>{right}</Box>
    </Box>
  )
}

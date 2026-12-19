import * as React from "react"

import { cn } from "@/lib/utils"

/** Narrowest width at which the panel's labels, buttons and fields still fit. */
const MIN_WIDTH = 248
const MAX_WIDTH = 480
const DEFAULT_WIDTH = 320
const STORAGE_KEY = "pinpoint.sidebar-width.v1"

const clampWidth = (width: number) =>
  Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)))

function loadWidth(): number {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY))
    return saved > 0 ? clampWidth(saved) : DEFAULT_WIDTH
  } catch {
    return DEFAULT_WIDTH
  }
}

function saveWidth(width: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(width))
  } catch {
    // Not remembered; resizing still works for this session
  }
}

export function useSidebarWidth() {
  return React.useState(loadWidth)
}

/** Drag handle on the left edge of a right-hand panel. */
export function SidebarResizer({
  width,
  onWidthChange,
}: {
  width: number
  onWidthChange: (width: number) => void
}) {
  const dragRef = React.useRef<{ startX: number; startWidth: number } | null>(
    null
  )
  const [dragging, setDragging] = React.useState(false)

  const commit = (next: number) => {
    const clamped = clampWidth(next)
    onWidthChange(clamped)
    saveWidth(clamped)
  }

  const endDrag = () => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
    saveWidth(width)
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize feedback panel"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        dragRef.current = { startX: e.clientX, startWidth: width }
        setDragging(true)
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current
        if (!drag) return
        onWidthChange(clampWidth(drag.startWidth + drag.startX - e.clientX))
      }}
      onPointerUp={endDrag}
      onLostPointerCapture={endDrag}
      onDoubleClick={() => commit(DEFAULT_WIDTH)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
        e.preventDefault()
        e.stopPropagation()
        commit(width + (e.key === "ArrowLeft" ? 16 : -16))
      }}
      className="group absolute inset-y-0 -left-1 z-20 w-2 cursor-col-resize touch-none outline-none"
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/35 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100",
          dragging && "bg-foreground/60 opacity-100"
        )}
      />
    </div>
  )
}

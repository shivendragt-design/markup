import * as React from "react"

import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import type { NormalizedRect } from "@/lib/screenCapture"
import { cn } from "@/lib/utils"

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"

const HANDLES: { id: Handle; className: string; cursor: string }[] = [
  { id: "nw", className: "-top-1.5 -left-1.5", cursor: "cursor-nwse-resize" },
  { id: "n", className: "-top-1.5 left-1/2 -translate-x-1/2", cursor: "cursor-ns-resize" },
  { id: "ne", className: "-top-1.5 -right-1.5", cursor: "cursor-nesw-resize" },
  { id: "e", className: "top-1/2 -right-1.5 -translate-y-1/2", cursor: "cursor-ew-resize" },
  { id: "se", className: "-right-1.5 -bottom-1.5", cursor: "cursor-nwse-resize" },
  { id: "s", className: "-bottom-1.5 left-1/2 -translate-x-1/2", cursor: "cursor-ns-resize" },
  { id: "sw", className: "-bottom-1.5 -left-1.5", cursor: "cursor-nesw-resize" },
  { id: "w", className: "top-1/2 -left-1.5 -translate-y-1/2", cursor: "cursor-ew-resize" },
]

const MIN_PX = 8

interface RegionSelectorProps {
  frame: HTMLCanvasElement
  initialSelection: NormalizedRect | null
  onConfirm: (selection: NormalizedRect | null) => void
  onCancel: () => void
}

type DragState =
  | { kind: "create"; ox: number; oy: number }
  | { kind: "move"; ox: number; oy: number; start: NormalizedRect }
  | { kind: "resize"; handle: Handle; start: NormalizedRect }

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export function RegionSelector({
  frame,
  initialSelection,
  onConfirm,
  onCancel,
}: RegionSelectorProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const [box, setBox] = React.useState({ left: 0, top: 0, width: 0, height: 0 })
  const [selection, setSelection] = React.useState<NormalizedRect | null>(
    initialSelection
  )
  const dragRef = React.useRef<DragState | null>(null)
  const [dragging, setDragging] = React.useState(false)

  const src = React.useMemo(() => frame.toDataURL("image/png"), [frame])

  // Fit the frozen frame inside the viewport (object-contain) and track its box.
  React.useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const cw = el.clientWidth
      const ch = el.clientHeight
      const scale = Math.min(cw / frame.width, ch / frame.height)
      const width = frame.width * scale
      const height = frame.height * scale
      setBox({ left: (cw - width) / 2, top: (ch - height) / 2, width, height })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [frame])

  const toNorm = (clientX: number, clientY: number) => {
    const rect = containerRef.current!.getBoundingClientRect()
    return {
      x: clamp01((clientX - rect.left - box.left) / box.width),
      y: clamp01((clientY - rect.top - box.top) / box.height),
    }
  }

  const minW = MIN_PX / Math.max(1, box.width)
  const minH = MIN_PX / Math.max(1, box.height)

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    const target = e.target as HTMLElement
    const p = toNorm(e.clientX, e.clientY)
    const handle = target.dataset.handle as Handle | undefined
    if (handle && selection) {
      dragRef.current = { kind: "resize", handle, start: selection }
    } else if (target.dataset.selection && selection) {
      dragRef.current = { kind: "move", ox: p.x, oy: p.y, start: selection }
    } else {
      dragRef.current = { kind: "create", ox: p.x, oy: p.y }
      setSelection({ x: p.x, y: p.y, width: 0, height: 0 })
    }
    setDragging(true)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const p = toNorm(e.clientX, e.clientY)
    if (drag.kind === "create") {
      setSelection({
        x: Math.min(drag.ox, p.x),
        y: Math.min(drag.oy, p.y),
        width: Math.abs(p.x - drag.ox),
        height: Math.abs(p.y - drag.oy),
      })
    } else if (drag.kind === "move") {
      const s = drag.start
      setSelection({
        ...s,
        x: Math.min(1 - s.width, Math.max(0, s.x + p.x - drag.ox)),
        y: Math.min(1 - s.height, Math.max(0, s.y + p.y - drag.oy)),
      })
    } else {
      const s = drag.start
      let left = s.x
      let top = s.y
      let right = s.x + s.width
      let bottom = s.y + s.height
      if (drag.handle.includes("w")) left = Math.min(p.x, right - minW)
      if (drag.handle.includes("e")) right = Math.max(p.x, left + minW)
      if (drag.handle.includes("n")) top = Math.min(p.y, bottom - minH)
      if (drag.handle.includes("s")) bottom = Math.max(p.y, top + minH)
      setSelection({ x: left, y: top, width: right - left, height: bottom - top })
    }
  }

  const onPointerUp = () => {
    dragRef.current = null
    setDragging(false)
    // A click without a drag clears the selection rather than leaving a dot.
    setSelection((s) => (s && (s.width < minW || s.height < minH) ? null : s))
  }

  const hasSelection = Boolean(selection && selection.width > 0 && selection.height > 0)

  const confirm = React.useCallback(() => {
    onConfirm(hasSelection ? selection : null)
  }, [hasSelection, selection, onConfirm])

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopImmediatePropagation()
        onCancel()
      } else if (e.key === "Enter") {
        e.preventDefault()
        e.stopImmediatePropagation()
        confirm()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [confirm, onCancel])

  const pxW = selection ? Math.round(selection.width * frame.width) : 0
  const pxH = selection ? Math.round(selection.height * frame.height) : 0

  return (
    <div
      role="dialog"
      aria-label="Select a portion of the screen"
      className="fixed inset-0 z-[60] flex flex-col bg-canvas animate-in fade-in-0 duration-150 ease-out select-none"
    >
      <div ref={containerRef} className="relative min-h-0 flex-1">
        {/* Frozen frame */}
        <img
          src={src}
          alt="Captured screen"
          draggable={false}
          className="pointer-events-none absolute"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
        />

        {/* Interaction layer clipped to the image */}
        <div
          className="absolute cursor-crosshair overflow-hidden touch-none"
          style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {!hasSelection && (
            <div className="pointer-events-none absolute inset-0 bg-[oklch(0_0_0/0.35)]" />
          )}

          {selection && hasSelection && (
            <div
              data-selection="true"
              className={cn(
                "absolute cursor-move shadow-[0_0_0_9999px_oklch(0_0_0/0.5)] outline outline-1 outline-white/80",
                dragging && "cursor-grabbing"
              )}
              style={{
                left: `${selection.x * 100}%`,
                top: `${selection.y * 100}%`,
                width: `${selection.width * 100}%`,
                height: `${selection.height * 100}%`,
              }}
            >
              {HANDLES.map((h) => (
                <span
                  key={h.id}
                  data-handle={h.id}
                  className={cn(
                    "absolute size-3 rounded-full bg-white shadow-[0_0_0_1px_oklch(0_0_0/0.35),0_1px_3px_oklch(0_0_0/0.4)]",
                    h.className,
                    h.cursor
                  )}
                />
              ))}
              <span className="pointer-events-none absolute top-full left-1/2 mt-2 -translate-x-1/2 rounded-md bg-popover px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-foreground shadow-float">
                {pxW} × {pxH}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom bar — same surface language as the capture toolbar */}
      <div className="pointer-events-none flex shrink-0 justify-center pt-3 pb-6">
        <div className="pointer-events-auto flex items-center gap-1 rounded-2xl bg-popover p-1.5 shadow-overlay animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-out">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel <Kbd>Esc</Kbd>
          </Button>
          <span className="px-2 text-xs text-subtle-foreground">
            {hasSelection ? "Drag to adjust" : "Drag to select an area"}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onConfirm(null)}
          >
            Use Entire Screen
          </Button>
          <Button size="sm" onClick={confirm} className="ml-1 px-3">
            {hasSelection ? "Capture Selection" : "Capture Screen"}
            <Kbd className="bg-black/10 text-primary-foreground/70 shadow-none">↵</Kbd>
          </Button>
        </div>
      </div>
    </div>
  )
}

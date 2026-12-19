import * as React from "react"
import {
  Maximize2Icon,
  MinusIcon,
  PlusIcon,
  RotateCcwIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  clamp,
  distance,
  getAnnotationBounds,
  getArrowHeadPoints,
  getBadgePosition,
  hitTestAnnotation,
  measureTextBox,
  moveAnnotation,
  pointsToSvgPath,
  resizeArrowAnnotation,
  resizeBoxAnnotation,
  simplifyPoints,
  type ResizeHandle,
} from "@/lib/geometry"
import { isDesktopApp } from "@/lib/desktop"
import { cn } from "@/lib/utils"
import {
  formatAnnotationNumber,
  getDefaultAnnotationLabel,
  type Annotation,
  type AnnotationStyle,
  type ArrowAnnotation,
  type CircleAnnotation,
  type HighlighterAnnotation,
  type Point,
  type RectAnnotation,
  type ScreenshotAsset,
  type TextAnnotation,
  type ToolType,
} from "@/types/annotation"

interface AnnotationCanvasProps {
  asset: ScreenshotAsset
  annotations: Annotation[]
  selectedId: string | null
  activeTool: ToolType
  style: AnnotationStyle
  isDragFileOver: boolean
  focusRequest: { id: string; nonce: number } | null
  onSelectAnnotation: (id: string | null) => void
  onCreateAnnotation: (annotation: Annotation) => void
  onBeginTransaction: () => void
  onLiveUpdateAnnotation: (annotation: Annotation) => void
  onCommitTransaction: () => void
  onCommitAnnotations: (
    nextAnnotations: Annotation[],
    selectId?: string | null
  ) => void
  onDeleteAnnotation: (id: string) => void
}

type DragInteraction =
  | {
      kind: "pan"
      startClientX: number
      startClientY: number
      startPanX: number
      startPanY: number
    }
  | {
      kind: "draw-box"
      shape: "rect" | "circle"
      startPoint: Point
      currentPoint: Point
      shiftKey: boolean
    }
  | {
      kind: "draw-arrow"
      startPoint: Point
      currentPoint: Point
      shiftKey: boolean
    }
  | {
      kind: "draw-highlighter"
      points: Point[]
    }
  | {
      kind: "move"
      annotationId: string
      initialAnnotation: Annotation
      startPoint: Point
      hasMoved: boolean
    }
  | {
      kind: "resize-box"
      annotationId: string
      initialAnnotation: RectAnnotation | CircleAnnotation
      handle: ResizeHandle
      hasMoved: boolean
    }
  | {
      kind: "resize-arrow"
      annotationId: string
      initialAnnotation: ArrowAnnotation
      endpoint: "start" | "end"
      hasMoved: boolean
    }

const MIN_ZOOM = 0.15
const MAX_ZOOM = 4

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: "nwse-resize",
  n: "ns-resize",
  ne: "nesw-resize",
  e: "ew-resize",
  se: "nwse-resize",
  s: "ns-resize",
  sw: "nesw-resize",
  w: "ew-resize",
}

export function AnnotationCanvas({
  asset,
  annotations,
  selectedId,
  activeTool,
  style,
  isDragFileOver,
  focusRequest,
  onSelectAnnotation,
  onCreateAnnotation,
  onBeginTransaction,
  onLiveUpdateAnnotation,
  onCommitTransaction,
  onCommitAnnotations,
  onDeleteAnnotation,
}: AnnotationCanvasProps) {
  const viewportRef = React.useRef<HTMLDivElement | null>(null)
  const textInputRef = React.useRef<HTMLTextAreaElement | null>(null)

  const [zoom, setZoom] = React.useState(1)
  const [pan, setPan] = React.useState({ x: 32, y: 32 })
  const [spacePressed, setSpacePressed] = React.useState(false)
  const [hoveredId, setHoveredId] = React.useState<string | null>(null)
  const [dragState, setDragState] = React.useState<DragInteraction | null>(null)
  const [editingTextId, setEditingTextId] = React.useState<string | null>(null)
  const [editingTextValue, setEditingTextValue] = React.useState("")
  const [editingInitialText, setEditingInitialText] = React.useState("")

  // Keep latest zoom/pan in refs for non-passive wheel listener
  const zoomRef = React.useRef(zoom)
  const panRef = React.useRef(pan)

  React.useEffect(() => {
    zoomRef.current = zoom
  }, [zoom])

  React.useEffect(() => {
    panRef.current = pan
  }, [pan])

  const fitToScreen = React.useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    const padding = 56
    const availW = Math.max(100, rect.width - padding)
    const availH = Math.max(100, rect.height - padding)
    const nextZoom = clamp(
      Math.min(availW / asset.width, availH / asset.height, 1),
      MIN_ZOOM,
      MAX_ZOOM
    )
    const nextPanX = (rect.width - asset.width * nextZoom) / 2
    const nextPanY = (rect.height - asset.height * nextZoom) / 2
    setZoom(nextZoom)
    setPan({ x: nextPanX, y: nextPanY })
  }, [asset.width, asset.height])

  const resetZoom = React.useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const nextZoom = 1
    const nextPanX = (rect.width - asset.width * nextZoom) / 2
    const nextPanY = (rect.height - asset.height * nextZoom) / 2
    setZoom(nextZoom)
    setPan({ x: nextPanX, y: nextPanY })
  }, [asset.width, asset.height])

  const zoomBy = React.useCallback((factor: number) => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cx = rect.width / 2
    const cy = rect.height / 2
    const oldZoom = zoomRef.current
    const oldPan = panRef.current
    const nextZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM)
    const ratio = nextZoom / oldZoom
    setZoom(nextZoom)
    setPan({
      x: cx - (cx - oldPan.x) * ratio,
      y: cy - (cy - oldPan.y) * ratio,
    })
  }, [])

  // Fit automatically when a new screenshot loads
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      fitToScreen()
    })
    return () => cancelAnimationFrame(frame)
  }, [asset.dataUrl, fitToScreen])

  // Gently pan to bring focused annotation into view when clicked in sidebar
  React.useEffect(() => {
    if (!focusRequest) return
    const ann = annotations.find((a) => a.id === focusRequest.id)
    const el = viewportRef.current
    if (!ann || !el) return

    const rect = el.getBoundingClientRect()
    const bounds = getAnnotationBounds(ann)
    const cx = bounds.x + bounds.width / 2
    const cy = bounds.y + bounds.height / 2
    const screenX = panRef.current.x + cx * zoomRef.current
    const screenY = panRef.current.y + cy * zoomRef.current

    const margin = 80
    if (
      screenX < margin ||
      screenX > rect.width - margin ||
      screenY < margin ||
      screenY > rect.height - margin
    ) {
      setPan({
        x: rect.width / 2 - cx * zoomRef.current,
        y: rect.height / 2 - cy * zoomRef.current,
      })
    }
  }, [focusRequest, annotations])

  // Non-passive wheel handler for smooth trackpad pan & pinch/ctrl zoom
  React.useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()

      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const pointerX = e.clientX - rect.left
        const pointerY = e.clientY - rect.top
        const oldZoom = zoomRef.current
        const oldPan = panRef.current
        const scaleFactor = Math.exp(-e.deltaY * 0.008)
        const nextZoom = clamp(oldZoom * scaleFactor, MIN_ZOOM, MAX_ZOOM)
        const ratio = nextZoom / oldZoom

        setZoom(nextZoom)
        setPan({
          x: pointerX - (pointerX - oldPan.x) * ratio,
          y: pointerY - (pointerY - oldPan.y) * ratio,
        })
      } else {
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }))
      }
    }

    el.addEventListener("wheel", handleWheel, { passive: false })
    return () => el.removeEventListener("wheel", handleWheel)
  }, [])

  // Spacebar panning & canvas zoom shortcuts
  React.useEffect(() => {
    const isEditable = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      Boolean(
        target.closest("input, textarea, select, [contenteditable='true']")
      )

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault()
        setSpacePressed(true)
      } else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "0") {
          e.preventDefault()
          resetZoom()
        } else if (e.key.toLowerCase() === "f") {
          e.preventDefault()
          fitToScreen()
        } else if (e.key === "=" || e.key === "+") {
          e.preventDefault()
          zoomBy(1.2)
        } else if (e.key === "-") {
          e.preventDefault()
          zoomBy(1 / 1.2)
        }
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
    }
  }, [fitToScreen, resetZoom, zoomBy])

  // Auto-focus inline text input when editing a text annotation
  React.useEffect(() => {
    if (editingTextId) {
      requestAnimationFrame(() => {
        textInputRef.current?.focus()
        textInputRef.current?.select()
      })
    }
  }, [editingTextId])

  const clientToImagePoint = React.useCallback(
    (clientX: number, clientY: number): Point => {
      const el = viewportRef.current
      if (!el) return { x: 0, y: 0 }
      const rect = el.getBoundingClientRect()
      const rawX = (clientX - rect.left - panRef.current.x) / zoomRef.current
      const rawY = (clientY - rect.top - panRef.current.y) / zoomRef.current
      return {
        x: clamp(rawX, 0, asset.width),
        y: clamp(rawY, 0, asset.height),
      }
    },
    [asset.width, asset.height]
  )

  const commitInlineTextEdit = React.useCallback(() => {
    if (!editingTextId) return
    const target = annotations.find((a) => a.id === editingTextId)
    const trimmed = editingTextValue.trim()

    setEditingTextId(null)

    if (!target || target.type !== "text") return

    if (!trimmed) {
      if (!editingInitialText.trim()) {
        // User opened a brand-new note and left it empty -> remove cleanly
        onDeleteAnnotation(target.id)
      }
      return
    }

    if (trimmed !== editingInitialText) {
      const next = annotations.map((a) =>
        a.id === target.id && a.type === "text"
          ? {
              ...a,
              text: trimmed,
              description: a.description || trimmed,
            }
          : a
      )
      onCommitAnnotations(next, target.id)
    }
  }, [
    editingTextId,
    editingTextValue,
    editingInitialText,
    annotations,
    onCommitAnnotations,
    onDeleteAnnotation,
  ])

  const startTextEditing = React.useCallback((ann: TextAnnotation) => {
    setEditingTextId(ann.id)
    setEditingTextValue(ann.text)
    setEditingInitialText(ann.text)
  }, [])

  const computeConstrainedBox = (
    start: Point,
    current: Point,
    shiftKey: boolean
  ) => {
    let dx = current.x - start.x
    let dy = current.y - start.y
    if (shiftKey) {
      const size = Math.max(Math.abs(dx), Math.abs(dy))
      dx = dx >= 0 ? size : -size
      dy = dy >= 0 ? size : -size
    }
    const x1 = clamp(start.x, 0, asset.width)
    const y1 = clamp(start.y, 0, asset.height)
    const x2 = clamp(start.x + dx, 0, asset.width)
    const y2 = clamp(start.y + dy, 0, asset.height)
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    }
  }

  const computeConstrainedArrowEnd = (
    start: Point,
    current: Point,
    shiftKey: boolean
  ): Point => {
    if (!shiftKey) return current
    const dx = current.x - start.x
    const dy = current.y - start.y
    const len = Math.hypot(dx, dy)
    const angle = Math.atan2(dy, dx)
    const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4)
    return {
      x: clamp(start.x + Math.cos(snapped) * len, 0, asset.width),
      y: clamp(start.y + Math.sin(snapped) * len, 0, asset.height),
    }
  }

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // If currently editing inline text and clicked elsewhere, commit it first
    if (editingTextId) {
      const target = e.target as HTMLElement
      if (!target.closest("[data-inline-text-editor]")) {
        commitInlineTextEdit()
      } else {
        return
      }
    }

    // Middle mouse button or Space+click initiates panning
    if (e.button === 1 || (e.button === 0 && spacePressed)) {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragState({
        kind: "pan",
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      })
      return
    }

    if (e.button !== 0) return

    const pt = clientToImagePoint(e.clientX, e.clientY)

    if (activeTool === "select") {
      // Hit-test topmost annotation first
      const tolerance = 8 / zoom
      let hit: Annotation | null = null
      for (let i = annotations.length - 1; i >= 0; i--) {
        if (
          hitTestAnnotation(
            annotations[i],
            pt.x,
            pt.y,
            asset.width,
            asset.height,
            tolerance
          )
        ) {
          hit = annotations[i]
          break
        }
      }

      if (hit) {
        onSelectAnnotation(hit.id)
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragState({
          kind: "move",
          annotationId: hit.id,
          initialAnnotation: hit,
          startPoint: pt,
          hasMoved: false,
        })
      } else {
        onSelectAnnotation(null)
      }
      return
    }

    if (activeTool === "text") {
      const nextNum = annotations.length + 1
      const fontSize = Math.max(14, Math.round(Math.min(20, asset.width / 75)))
      const newAnn: TextAnnotation = {
        id: crypto.randomUUID(),
        number: nextNum,
        type: "text",
        label: getDefaultAnnotationLabel("text", nextNum),
        description: "",
        color: style.color,
        strokeWidth: style.strokeWidth,
        fillOpacity: style.fillOpacity,
        createdAt: Date.now(),
        x: clamp(pt.x, 8, Math.max(8, asset.width - 140)),
        y: clamp(pt.y, 8, Math.max(8, asset.height - 44)),
        text: "",
        fontSize,
      }
      onCreateAnnotation(newAnn)
      setEditingTextId(newAnn.id)
      setEditingTextValue("")
      setEditingInitialText("")
      return
    }

    e.currentTarget.setPointerCapture(e.pointerId)

    if (activeTool === "rect" || activeTool === "circle") {
      setDragState({
        kind: "draw-box",
        shape: activeTool,
        startPoint: pt,
        currentPoint: pt,
        shiftKey: e.shiftKey,
      })
    } else if (activeTool === "arrow") {
      setDragState({
        kind: "draw-arrow",
        startPoint: pt,
        currentPoint: pt,
        shiftKey: e.shiftKey,
      })
    } else if (activeTool === "highlighter") {
      setDragState({
        kind: "draw-highlighter",
        points: [pt],
      })
    }
  }

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = clientToImagePoint(e.clientX, e.clientY)

    if (!dragState) {
      if (activeTool === "select" && !spacePressed) {
        const tolerance = 8 / zoom
        let found: string | null = null
        for (let i = annotations.length - 1; i >= 0; i--) {
          if (
            hitTestAnnotation(
              annotations[i],
              pt.x,
              pt.y,
              asset.width,
              asset.height,
              tolerance
            )
          ) {
            found = annotations[i].id
            break
          }
        }
        setHoveredId(found)
      } else if (hoveredId !== null) {
        setHoveredId(null)
      }
      return
    }

    switch (dragState.kind) {
      case "pan": {
        setPan({
          x: dragState.startPanX + (e.clientX - dragState.startClientX),
          y: dragState.startPanY + (e.clientY - dragState.startClientY),
        })
        break
      }
      case "draw-box": {
        setDragState({
          ...dragState,
          currentPoint: pt,
          shiftKey: e.shiftKey,
        })
        break
      }
      case "draw-arrow": {
        setDragState({
          ...dragState,
          currentPoint: pt,
          shiftKey: e.shiftKey,
        })
        break
      }
      case "draw-highlighter": {
        const last = dragState.points[dragState.points.length - 1]
        if (!last || distance(last, pt) >= 2.5) {
          setDragState({
            ...dragState,
            points: [...dragState.points, pt],
          })
        }
        break
      }
      case "move": {
        const dx = pt.x - dragState.startPoint.x
        const dy = pt.y - dragState.startPoint.y
        if (!dragState.hasMoved && Math.hypot(dx, dy) < 1.5) break
        if (!dragState.hasMoved) {
          onBeginTransaction()
          setDragState({ ...dragState, hasMoved: true })
        }
        const moved = moveAnnotation(
          dragState.initialAnnotation,
          dx,
          dy,
          asset.width,
          asset.height
        )
        onLiveUpdateAnnotation(moved)
        break
      }
      case "resize-box": {
        if (!dragState.hasMoved) {
          onBeginTransaction()
          setDragState({ ...dragState, hasMoved: true })
        }
        const resized = resizeBoxAnnotation(
          dragState.initialAnnotation,
          dragState.handle,
          pt.x,
          pt.y,
          asset.width,
          asset.height
        )
        onLiveUpdateAnnotation(resized)
        break
      }
      case "resize-arrow": {
        if (!dragState.hasMoved) {
          onBeginTransaction()
          setDragState({ ...dragState, hasMoved: true })
        }
        const resized = resizeArrowAnnotation(
          dragState.initialAnnotation,
          dragState.endpoint,
          pt.x,
          pt.y,
          asset.width,
          asset.height
        )
        onLiveUpdateAnnotation(resized)
        break
      }
    }
  }

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    const currentDrag = dragState
    setDragState(null)

    switch (currentDrag.kind) {
      case "pan":
        break

      case "draw-box": {
        const box = computeConstrainedBox(
          currentDrag.startPoint,
          currentDrag.currentPoint,
          currentDrag.shiftKey
        )
        if (box.width < 10 || box.height < 10) {
          // If user simply clicked a numbered marker while in a shape tool, select it
          const clickDist = distance(
            currentDrag.startPoint,
            currentDrag.currentPoint
          )
          if (clickDist < 6) {
            for (let i = annotations.length - 1; i >= 0; i--) {
              const badgePos = getBadgePosition(
                annotations[i],
                asset.width,
                asset.height
              )
              if (distance(currentDrag.startPoint, badgePos) <= 18 / zoom) {
                onSelectAnnotation(annotations[i].id)
                break
              }
            }
          }
          return
        }

        const nextNum = annotations.length + 1
        const base = {
          id: crypto.randomUUID(),
          number: nextNum,
          label: getDefaultAnnotationLabel(currentDrag.shape, nextNum),
          description: "",
          color: style.color,
          strokeWidth: style.strokeWidth,
          fillOpacity: style.fillOpacity,
          createdAt: Date.now(),
          ...box,
        }
        const created: RectAnnotation | CircleAnnotation =
          currentDrag.shape === "rect"
            ? { ...base, type: "rect" }
            : { ...base, type: "circle" }
        onCreateAnnotation(created)
        break
      }

      case "draw-arrow": {
        const end = computeConstrainedArrowEnd(
          currentDrag.startPoint,
          currentDrag.currentPoint,
          currentDrag.shiftKey
        )
        if (distance(currentDrag.startPoint, end) < 12) {
          if (distance(currentDrag.startPoint, currentDrag.currentPoint) < 6) {
            for (let i = annotations.length - 1; i >= 0; i--) {
              const badgePos = getBadgePosition(
                annotations[i],
                asset.width,
                asset.height
              )
              if (distance(currentDrag.startPoint, badgePos) <= 18 / zoom) {
                onSelectAnnotation(annotations[i].id)
                break
              }
            }
          }
          return
        }

        const nextNum = annotations.length + 1
        const created: ArrowAnnotation = {
          id: crypto.randomUUID(),
          number: nextNum,
          type: "arrow",
          label: getDefaultAnnotationLabel("arrow", nextNum),
          description: "",
          color: style.color,
          strokeWidth: style.strokeWidth,
          fillOpacity: style.fillOpacity,
          createdAt: Date.now(),
          x1: currentDrag.startPoint.x,
          y1: currentDrag.startPoint.y,
          x2: end.x,
          y2: end.y,
        }
        onCreateAnnotation(created)
        break
      }

      case "draw-highlighter": {
        const simplified = simplifyPoints(currentDrag.points, 3)
        if (simplified.length < 2) return

        const nextNum = annotations.length + 1
        const created: HighlighterAnnotation = {
          id: crypto.randomUUID(),
          number: nextNum,
          type: "highlighter",
          label: getDefaultAnnotationLabel("highlighter", nextNum),
          description: "",
          color: style.color,
          strokeWidth: style.highlighterWidth,
          fillOpacity: style.fillOpacity,
          createdAt: Date.now(),
          points: simplified,
        }
        onCreateAnnotation(created)
        break
      }

      case "move":
      case "resize-box":
      case "resize-arrow": {
        if (currentDrag.hasMoved) {
          onCommitTransaction()
        }
        break
      }
    }
  }

  const startResizeBox = React.useCallback(
    (
      e: React.PointerEvent,
      ann: RectAnnotation | CircleAnnotation,
      handle: ResizeHandle
    ) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragState({
        kind: "resize-box",
        annotationId: ann.id,
        initialAnnotation: ann,
        handle,
        hasMoved: false,
      })
    },
    []
  )

  const startResizeArrow = React.useCallback(
    (
      e: React.PointerEvent,
      ann: ArrowAnnotation,
      endpoint: "start" | "end"
    ) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setDragState({
        kind: "resize-arrow",
        annotationId: ann.id,
        initialAnnotation: ann,
        endpoint,
        hasMoved: false,
      })
    },
    []
  )

  const selectedAnnotation =
    annotations.find((a) => a.id === selectedId) ?? null

  // Scale handle & badge sizes gently so they remain clear at any zoom
  const imageBadgeScale = Math.max(
    1,
    Math.min(1.6, Math.max(asset.width, asset.height) / 1400)
  )
  // Mac app: never let markers shrink below ~10px on screen (5K screenshots
  // fitted to the window). Exported images use their own sizing.
  const badgeScale = isDesktopApp
    ? Math.max(imageBadgeScale, 10 / 13 / zoom)
    : imageBadgeScale
  const handleRadius = 5.5 / zoom
  const handleStroke = 1.75 / zoom

  const cursorClass = spacePressed
    ? dragState?.kind === "pan"
      ? "cursor-grabbing"
      : "cursor-grab"
    : activeTool === "select"
      ? hoveredId
        ? "cursor-move"
        : "cursor-default"
      : activeTool === "text"
        ? "cursor-text"
        : "cursor-crosshair"

  // Live preview geometry while drawing
  const previewBox =
    dragState?.kind === "draw-box"
      ? computeConstrainedBox(
          dragState.startPoint,
          dragState.currentPoint,
          dragState.shiftKey
        )
      : null

  const previewArrowEnd =
    dragState?.kind === "draw-arrow"
      ? computeConstrainedArrowEnd(
          dragState.startPoint,
          dragState.currentPoint,
          dragState.shiftKey
        )
      : null

  const previewArrowHead =
    dragState?.kind === "draw-arrow" && previewArrowEnd
      ? getArrowHeadPoints(
          dragState.startPoint.x,
          dragState.startPoint.y,
          previewArrowEnd.x,
          previewArrowEnd.y,
          style.strokeWidth
        )
      : null

  const boxResizeHandles: { id: ResizeHandle; x: number; y: number }[] =
    activeTool === "select" &&
    selectedAnnotation &&
    (selectedAnnotation.type === "rect" || selectedAnnotation.type === "circle")
      ? [
          { id: "nw", x: selectedAnnotation.x, y: selectedAnnotation.y },
          {
            id: "n",
            x: selectedAnnotation.x + selectedAnnotation.width / 2,
            y: selectedAnnotation.y,
          },
          {
            id: "ne",
            x: selectedAnnotation.x + selectedAnnotation.width,
            y: selectedAnnotation.y,
          },
          {
            id: "e",
            x: selectedAnnotation.x + selectedAnnotation.width,
            y: selectedAnnotation.y + selectedAnnotation.height / 2,
          },
          {
            id: "se",
            x: selectedAnnotation.x + selectedAnnotation.width,
            y: selectedAnnotation.y + selectedAnnotation.height,
          },
          {
            id: "s",
            x: selectedAnnotation.x + selectedAnnotation.width / 2,
            y: selectedAnnotation.y + selectedAnnotation.height,
          },
          {
            id: "sw",
            x: selectedAnnotation.x,
            y: selectedAnnotation.y + selectedAnnotation.height,
          },
          {
            id: "w",
            x: selectedAnnotation.x,
            y: selectedAnnotation.y + selectedAnnotation.height / 2,
          },
        ]
      : []

  return (
    <div
      ref={viewportRef}
      onPointerDown={handleViewportPointerDown}
      onPointerMove={handleViewportPointerMove}
      onPointerUp={handleViewportPointerUp}
      className={cn(
        "@container relative flex-1 overflow-hidden bg-canvas select-none touch-none",
        // Quiet canvas: one very soft tonal lift toward the centre, no texture
        "bg-[radial-gradient(ellipse_at_50%_40%,oklch(1_0_0/0.018),transparent_70%)] light:bg-[radial-gradient(ellipse_at_50%_40%,oklch(1_0_0/0.35),transparent_70%)]",
        cursorClass
      )}
      style={isDesktopApp ? dotGridStyle(pan, zoom) : undefined}
    >
      {/* Transformed stage: exact native pixel coordinates */}
      <div
        className="absolute top-0 left-0 origin-top-left shadow-stage"
        style={{
          width: asset.width,
          height: asset.height,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <img
          src={asset.dataUrl}
          alt={asset.name}
          width={asset.width}
          height={asset.height}
          draggable={false}
          className="pointer-events-none block h-full w-full select-none"
        />

        {/* Synchronized SVG Annotation Layer */}
        <svg
          width={asset.width}
          height={asset.height}
          viewBox={`0 0 ${asset.width} ${asset.height}`}
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          <defs>
            <filter
              id="badge-shadow"
              x="-40%"
              y="-40%"
              width="180%"
              height="180%"
            >
              <feDropShadow
                dx="0"
                dy="2"
                stdDeviation="2.5"
                floodColor="#000000"
                floodOpacity="0.28"
              />
            </filter>
            <filter
              id="note-shadow"
              x="-20%"
              y="-20%"
              width="140%"
              height="140%"
            >
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="4"
                floodColor="#000000"
                floodOpacity="0.16"
              />
            </filter>
          </defs>

          {/* Existing annotations */}
          {annotations.map((ann) => {
            const isSelected = ann.id === selectedId
            const isHovered = ann.id === hoveredId && !isSelected

            switch (ann.type) {
              case "rect":
                return (
                  <g key={ann.id}>
                    {(isSelected || isHovered) && (
                      <rect
                        x={ann.x - 3 / zoom}
                        y={ann.y - 3 / zoom}
                        width={ann.width + 6 / zoom}
                        height={ann.height + 6 / zoom}
                        rx={8}
                        fill="none"
                        stroke={isSelected ? "#2563EB" : ann.color}
                        strokeOpacity={isSelected ? 0.9 : 0.45}
                        strokeWidth={2 / zoom}
                        strokeDasharray={
                          isSelected ? `${5 / zoom} ${3 / zoom}` : undefined
                        }
                      />
                    )}
                    <rect
                      x={ann.x}
                      y={ann.y}
                      width={ann.width}
                      height={ann.height}
                      rx={6}
                      fill={ann.color}
                      fillOpacity={ann.fillOpacity}
                      stroke={ann.color}
                      strokeWidth={ann.strokeWidth}
                    />
                  </g>
                )

              case "circle": {
                const cx = ann.x + ann.width / 2
                const cy = ann.y + ann.height / 2
                const rx = Math.max(1, ann.width / 2)
                const ry = Math.max(1, ann.height / 2)
                return (
                  <g key={ann.id}>
                    {(isSelected || isHovered) && (
                      <rect
                        x={ann.x - 2 / zoom}
                        y={ann.y - 2 / zoom}
                        width={ann.width + 4 / zoom}
                        height={ann.height + 4 / zoom}
                        fill="none"
                        stroke={isSelected ? "#2563EB" : ann.color}
                        strokeOpacity={isSelected ? 0.85 : 0.4}
                        strokeWidth={1.5 / zoom}
                        strokeDasharray={`${5 / zoom} ${3 / zoom}`}
                      />
                    )}
                    <ellipse
                      cx={cx}
                      cy={cy}
                      rx={rx}
                      ry={ry}
                      fill={ann.color}
                      fillOpacity={ann.fillOpacity}
                      stroke={ann.color}
                      strokeWidth={ann.strokeWidth}
                    />
                  </g>
                )
              }

              case "arrow": {
                const { left, right } = getArrowHeadPoints(
                  ann.x1,
                  ann.y1,
                  ann.x2,
                  ann.y2,
                  ann.strokeWidth
                )
                return (
                  <g key={ann.id}>
                    {(isSelected || isHovered) && (
                      <line
                        x1={ann.x1}
                        y1={ann.y1}
                        x2={ann.x2}
                        y2={ann.y2}
                        stroke={isSelected ? "#2563EB" : ann.color}
                        strokeOpacity={0.35}
                        strokeWidth={ann.strokeWidth + 8 / zoom}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={ann.x1}
                      y1={ann.y1}
                      x2={ann.x2}
                      y2={ann.y2}
                      stroke={ann.color}
                      strokeWidth={ann.strokeWidth}
                      strokeLinecap="round"
                    />
                    <polygon
                      points={`${ann.x2},${ann.y2} ${left.x},${left.y} ${right.x},${right.y}`}
                      fill={ann.color}
                    />
                  </g>
                )
              }

              case "highlighter": {
                const d = pointsToSvgPath(ann.points)
                const bounds = getAnnotationBounds(ann)
                return (
                  <g key={ann.id}>
                    {(isSelected || isHovered) && (
                      <rect
                        x={bounds.x}
                        y={bounds.y}
                        width={bounds.width}
                        height={bounds.height}
                        rx={4}
                        fill="none"
                        stroke={isSelected ? "#2563EB" : ann.color}
                        strokeOpacity={0.65}
                        strokeWidth={1.5 / zoom}
                        strokeDasharray={`${5 / zoom} ${3 / zoom}`}
                      />
                    )}
                    <path
                      d={d}
                      fill="none"
                      stroke={ann.color}
                      strokeOpacity={0.36}
                      strokeWidth={ann.strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )
              }

              case "text": {
                if (editingTextId === ann.id) return null
                const box = measureTextBox(ann)
                const lines = (ann.text || "Add note...").split("\n")
                const lineHeight = ann.fontSize * 1.35
                return (
                  <g
                    key={ann.id}
                    className="pointer-events-auto cursor-move"
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      startTextEditing(ann)
                    }}
                  >
                    <rect
                      x={ann.x}
                      y={ann.y}
                      width={box.width}
                      height={box.height}
                      rx={8}
                      fill="rgba(255,255,255,0.96)"
                      stroke={isSelected ? "#2563EB" : ann.color}
                      strokeWidth={
                        isSelected
                          ? Math.max(2, ann.strokeWidth * 0.75)
                          : Math.max(1.5, ann.strokeWidth * 0.6)
                      }
                      filter="url(#note-shadow)"
                    />
                    {lines.map((line, idx) => (
                      <text
                        key={idx}
                        x={ann.x + 10}
                        y={ann.y + 7 + idx * lineHeight}
                        fill="#18181B"
                        fontSize={ann.fontSize}
                        fontWeight={500}
                        dominantBaseline="hanging"
                        style={{
                          fontFamily:
                            '"Geist Variable", -apple-system, BlinkMacSystemFont, sans-serif',
                        }}
                      >
                        {line || " "}
                      </text>
                    ))}
                  </g>
                )
              }
            }
          })}

          {/* Live drawing preview */}
          {dragState?.kind === "draw-box" &&
            previewBox &&
            dragState.shape === "rect" && (
              <rect
                x={previewBox.x}
                y={previewBox.y}
                width={previewBox.width}
                height={previewBox.height}
                rx={6}
                fill={style.color}
                fillOpacity={style.fillOpacity}
                stroke={style.color}
                strokeWidth={style.strokeWidth}
              />
            )}

          {dragState?.kind === "draw-box" &&
            previewBox &&
            dragState.shape === "circle" && (
              <ellipse
                cx={previewBox.x + previewBox.width / 2}
                cy={previewBox.y + previewBox.height / 2}
                rx={Math.max(1, previewBox.width / 2)}
                ry={Math.max(1, previewBox.height / 2)}
                fill={style.color}
                fillOpacity={style.fillOpacity}
                stroke={style.color}
                strokeWidth={style.strokeWidth}
              />
            )}

          {dragState?.kind === "draw-arrow" &&
            previewArrowEnd &&
            previewArrowHead && (
              <g>
                <line
                  x1={dragState.startPoint.x}
                  y1={dragState.startPoint.y}
                  x2={previewArrowEnd.x}
                  y2={previewArrowEnd.y}
                  stroke={style.color}
                  strokeWidth={style.strokeWidth}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${previewArrowEnd.x},${previewArrowEnd.y} ${previewArrowHead.left.x},${previewArrowHead.left.y} ${previewArrowHead.right.x},${previewArrowHead.right.y}`}
                  fill={style.color}
                />
              </g>
            )}

          {dragState?.kind === "draw-highlighter" && (
            <path
              d={pointsToSvgPath(dragState.points)}
              fill="none"
              stroke={style.color}
              strokeOpacity={0.36}
              strokeWidth={style.highlighterWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Pass 2: Numbered badges always on top */}
          {annotations.map((ann) => {
            const pos = getBadgePosition(ann, asset.width, asset.height)
            const isSelected = ann.id === selectedId
            const radius = 13 * badgeScale
            const numLabel = formatAnnotationNumber(ann.number)

            return (
              <g key={`badge-${ann.id}`} filter="url(#badge-shadow)">
                {isSelected && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={radius + 4}
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth={2}
                  />
                )}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={radius}
                  fill={ann.color}
                  stroke="#FFFFFF"
                  strokeWidth={2 * badgeScale}
                />
                <text
                  x={pos.x}
                  y={pos.y + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontSize={Math.round(11 * badgeScale)}
                  fontWeight={700}
                  style={{
                    fontFamily:
                      '"Geist Variable", -apple-system, BlinkMacSystemFont, sans-serif',
                  }}
                >
                  {numLabel}
                </text>
              </g>
            )
          })}

          {/* Selection resize handles (Select mode) */}
          {boxResizeHandles.length > 0 &&
            selectedAnnotation &&
            (selectedAnnotation.type === "rect" ||
              selectedAnnotation.type === "circle") &&
            boxResizeHandles.map((h) => (
              <circle
                key={h.id}
                cx={h.x}
                cy={h.y}
                r={handleRadius}
                fill="#FFFFFF"
                stroke="#2563EB"
                strokeWidth={handleStroke}
                className="pointer-events-auto"
                style={{ cursor: HANDLE_CURSORS[h.id] }}
                onPointerDown={(e) => startResizeBox(e, selectedAnnotation, h.id)}
              />
            ))}

          {activeTool === "select" &&
            selectedAnnotation &&
            selectedAnnotation.type === "arrow" && (
              <>
                <circle
                  cx={selectedAnnotation.x1}
                  cy={selectedAnnotation.y1}
                  r={handleRadius * 1.15}
                  fill="#FFFFFF"
                  stroke="#2563EB"
                  strokeWidth={handleStroke}
                  className="pointer-events-auto cursor-grab"
                  onPointerDown={(e) =>
                    startResizeArrow(e, selectedAnnotation, "start")
                  }
                />
                <circle
                  cx={selectedAnnotation.x2}
                  cy={selectedAnnotation.y2}
                  r={handleRadius * 1.15}
                  fill="#FFFFFF"
                  stroke="#2563EB"
                  strokeWidth={handleStroke}
                  className="pointer-events-auto cursor-grab"
                  onPointerDown={(e) =>
                    startResizeArrow(e, selectedAnnotation, "end")
                  }
                />
              </>
            )}
        </svg>

        {/* Inline text editor overlay on the canvas */}
        {editingTextId &&
          (() => {
            const ann = annotations.find((a) => a.id === editingTextId)
            if (!ann || ann.type !== "text") return null
            return (
              <div
                data-inline-text-editor
                className="absolute"
                style={{ left: ann.x, top: ann.y }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <textarea
                  ref={textInputRef}
                  value={editingTextValue}
                  placeholder="Write note..."
                  rows={2}
                  onChange={(e) => setEditingTextValue(e.target.value)}
                  onBlur={commitInlineTextEdit}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault()
                      commitInlineTextEdit()
                    } else if (e.key === "Escape") {
                      e.preventDefault()
                      commitInlineTextEdit()
                    }
                  }}
                  className="min-w-[180px] resize rounded-lg border-2 bg-white/95 px-2.5 py-1.5 font-annotation font-medium text-zinc-900 shadow-md outline-none"
                  style={{
                    borderColor: ann.color,
                    fontSize: `${ann.fontSize}px`,
                    lineHeight: 1.35,
                  }}
                />
              </div>
            )
          })()}
      </div>

      {/* Drag & drop overlay when adding images */}
      {isDragFileOver && (
        <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl bg-[oklch(0.135_0.003_60/0.82)] shadow-[inset_0_0_0_1.5px_oklch(1_0_0/0.22)] light:bg-[oklch(0.96_0.003_80/0.86)] light:shadow-[inset_0_0_0_1.5px_oklch(0.2_0.01_60/0.2)] animate-in fade-in-0 duration-150 ease-out">
          <p className="text-sm font-medium text-foreground">
            Drop screenshots to add them to your workspace
          </p>
        </div>
      )}

      {/* Bottom floating zoom controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-1/2 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-xl bg-surface-raised p-1 shadow-float"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => zoomBy(1 / 1.2)}
              aria-label="Zoom out"
            >
              <MinusIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom out (-)</TooltipContent>
        </Tooltip>

        <span className="min-w-11 text-center font-mono text-xs font-medium text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => zoomBy(1.2)}
              aria-label="Zoom in"
            >
              <PlusIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom in (+)</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="mx-1 my-auto h-3.5" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              onClick={fitToScreen}
              aria-label="Fit to screen"
            >
              <Maximize2Icon data-icon="inline-start" />
              <span className="hidden @[320px]:inline">Fit</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Fit to screen (F)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="xs"
              onClick={resetZoom}
              aria-label="Reset zoom to 100%"
            >
              <RotateCcwIcon data-icon="inline-start" />
              <span className="hidden @[320px]:inline">100%</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reset zoom (0)</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}

/** Mac app only: a dot grid that pans and zooms with the stage. */
function dotGridStyle(pan: { x: number; y: number }, zoom: number): React.CSSProperties {
  let gap = 28 * zoom
  while (gap < 18) gap *= 2 // keep dots from crowding when zoomed out
  while (gap > 56) gap /= 2
  return {
    backgroundImage:
      "radial-gradient(circle, var(--canvas-dot) 1px, transparent 1.4px)",
    backgroundSize: `${gap}px ${gap}px`,
    backgroundPosition: `${pan.x - gap / 2}px ${pan.y - gap / 2}px`,
  }
}

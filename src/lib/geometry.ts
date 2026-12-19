import {
  formatAnnotationNumber,
  type Annotation,
  type ArrowAnnotation,
  type CircleAnnotation,
  type Point,
  type RectAnnotation,
  type TextAnnotation,
} from "@/types/annotation"

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export type ResizeHandle =
  | "nw"
  | "n"
  | "ne"
  | "e"
  | "se"
  | "s"
  | "sw"
  | "w"

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return distance(p, a)
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1)
  return distance(p, { x: a.x + t * dx, y: a.y + t * dy })
}

export function measureTextBox(ann: TextAnnotation): {
  width: number
  height: number
} {
  const lines = (ann.text || "Add note...").split("\n")
  const maxChars = Math.max(...lines.map((l) => l.length), 6)
  const charWidth = ann.fontSize * 0.58
  const lineHeight = ann.fontSize * 1.35
  const padX = 20
  const padY = 12
  return {
    width: Math.max(88, Math.round(maxChars * charWidth + padX)),
    height: Math.max(34, Math.round(lines.length * lineHeight + padY)),
  }
}

export function getAnnotationBounds(ann: Annotation): Bounds {
  switch (ann.type) {
    case "rect":
    case "circle":
      return {
        x: ann.x,
        y: ann.y,
        width: ann.width,
        height: ann.height,
      }
    case "arrow": {
      const minX = Math.min(ann.x1, ann.x2)
      const minY = Math.min(ann.y1, ann.y2)
      return {
        x: minX,
        y: minY,
        width: Math.max(1, Math.abs(ann.x2 - ann.x1)),
        height: Math.max(1, Math.abs(ann.y2 - ann.y1)),
      }
    }
    case "highlighter": {
      if (ann.points.length === 0) {
        return { x: 0, y: 0, width: 0, height: 0 }
      }
      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      for (const pt of ann.points) {
        if (pt.x < minX) minX = pt.x
        if (pt.y < minY) minY = pt.y
        if (pt.x > maxX) maxX = pt.x
        if (pt.y > maxY) maxY = pt.y
      }
      const pad = ann.strokeWidth / 2
      return {
        x: minX - pad,
        y: minY - pad,
        width: Math.max(1, maxX - minX + ann.strokeWidth),
        height: Math.max(1, maxY - minY + ann.strokeWidth),
      }
    }
    case "text": {
      const box = measureTextBox(ann)
      return {
        x: ann.x,
        y: ann.y,
        width: box.width,
        height: box.height,
      }
    }
  }
}

export function getAnnotationCenter(ann: Annotation): Point {
  const b = getAnnotationBounds(ann)
  return {
    x: b.x + b.width / 2,
    y: b.y + b.height / 2,
  }
}

export function getBadgePosition(
  ann: Annotation,
  imageWidth: number,
  imageHeight: number
): Point {
  const badgeRadius = 15
  let rawX = 0
  let rawY = 0

  switch (ann.type) {
    case "rect":
      rawX = ann.x
      rawY = ann.y
      break
    case "circle":
      rawX = ann.x + ann.width * 0.15
      rawY = ann.y + ann.height * 0.15
      break
    case "arrow":
      rawX = ann.x1
      rawY = ann.y1
      break
    case "highlighter": {
      const first = ann.points[0] ?? { x: 20, y: 20 }
      rawX = first.x
      rawY = first.y - ann.strokeWidth * 0.4
      break
    }
    case "text":
      rawX = ann.x
      rawY = ann.y
      break
  }

  return {
    x: clamp(rawX, badgeRadius + 4, Math.max(badgeRadius + 4, imageWidth - badgeRadius - 4)),
    y: clamp(rawY, badgeRadius + 4, Math.max(badgeRadius + 4, imageHeight - badgeRadius - 4)),
  }
}

export function hitTestAnnotation(
  ann: Annotation,
  px: number,
  py: number,
  imageWidth: number,
  imageHeight: number,
  tolerance = 8
): boolean {
  // Badge is always clickable
  const badgePos = getBadgePosition(ann, imageWidth, imageHeight)
  if (distance({ x: px, y: py }, badgePos) <= 16 + tolerance) {
    return true
  }

  switch (ann.type) {
    case "rect": {
      return (
        px >= ann.x - tolerance &&
        px <= ann.x + ann.width + tolerance &&
        py >= ann.y - tolerance &&
        py <= ann.y + ann.height + tolerance
      )
    }
    case "circle": {
      const cx = ann.x + ann.width / 2
      const cy = ann.y + ann.height / 2
      const rx = Math.max(1, ann.width / 2 + tolerance)
      const ry = Math.max(1, ann.height / 2 + tolerance)
      const norm = ((px - cx) * (px - cx)) / (rx * rx) + ((py - cy) * (py - cy)) / (ry * ry)
      return norm <= 1
    }
    case "arrow": {
      return (
        distanceToSegment(
          { x: px, y: py },
          { x: ann.x1, y: ann.y1 },
          { x: ann.x2, y: ann.y2 }
        ) <=
        Math.max(10, ann.strokeWidth + tolerance)
      )
    }
    case "highlighter": {
      const hitDist = ann.strokeWidth / 2 + tolerance
      for (let i = 0; i < ann.points.length - 1; i++) {
        if (
          distanceToSegment(
            { x: px, y: py },
            ann.points[i],
            ann.points[i + 1]
          ) <= hitDist
        ) {
          return true
        }
      }
      if (ann.points.length === 1) {
        return distance({ x: px, y: py }, ann.points[0]) <= hitDist
      }
      return false
    }
    case "text": {
      const box = measureTextBox(ann)
      return (
        px >= ann.x - tolerance &&
        px <= ann.x + box.width + tolerance &&
        py >= ann.y - tolerance &&
        py <= ann.y + box.height + tolerance
      )
    }
  }
}

export function moveAnnotation(
  ann: Annotation,
  dx: number,
  dy: number,
  imageWidth: number,
  imageHeight: number
): Annotation {
  switch (ann.type) {
    case "rect":
    case "circle": {
      const nextX = clamp(ann.x + dx, 0, Math.max(0, imageWidth - ann.width))
      const nextY = clamp(ann.y + dy, 0, Math.max(0, imageHeight - ann.height))
      return { ...ann, x: nextX, y: nextY }
    }
    case "arrow": {
      const minX = Math.min(ann.x1, ann.x2)
      const maxX = Math.max(ann.x1, ann.x2)
      const minY = Math.min(ann.y1, ann.y2)
      const maxY = Math.max(ann.y1, ann.y2)
      const clampedDx = clamp(dx, -minX, imageWidth - maxX)
      const clampedDy = clamp(dy, -minY, imageHeight - maxY)
      return {
        ...ann,
        x1: ann.x1 + clampedDx,
        y1: ann.y1 + clampedDy,
        x2: ann.x2 + clampedDx,
        y2: ann.y2 + clampedDy,
      }
    }
    case "highlighter": {
      const bounds = getAnnotationBounds(ann)
      const clampedDx = clamp(dx, -bounds.x, imageWidth - (bounds.x + bounds.width))
      const clampedDy = clamp(dy, -bounds.y, imageHeight - (bounds.y + bounds.height))
      return {
        ...ann,
        points: ann.points.map((pt) => ({
          x: pt.x + clampedDx,
          y: pt.y + clampedDy,
        })),
      }
    }
    case "text": {
      const box = measureTextBox(ann)
      const nextX = clamp(ann.x + dx, 0, Math.max(0, imageWidth - box.width))
      const nextY = clamp(ann.y + dy, 0, Math.max(0, imageHeight - box.height))
      return { ...ann, x: nextX, y: nextY }
    }
  }
}

export function resizeBoxAnnotation(
  ann: RectAnnotation | CircleAnnotation,
  handle: ResizeHandle,
  px: number,
  py: number,
  imageWidth: number,
  imageHeight: number,
  minSize = 14
): RectAnnotation | CircleAnnotation {
  const clampedX = clamp(px, 0, imageWidth)
  const clampedY = clamp(py, 0, imageHeight)

  let left = ann.x
  let top = ann.y
  let right = ann.x + ann.width
  let bottom = ann.y + ann.height

  if (handle.includes("w")) {
    left = Math.min(clampedX, right - minSize)
  }
  if (handle.includes("e")) {
    right = Math.max(clampedX, left + minSize)
  }
  if (handle.includes("n")) {
    top = Math.min(clampedY, bottom - minSize)
  }
  if (handle.includes("s")) {
    bottom = Math.max(clampedY, top + minSize)
  }

  return {
    ...ann,
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
  }
}

export function resizeArrowAnnotation(
  ann: ArrowAnnotation,
  endpoint: "start" | "end",
  px: number,
  py: number,
  imageWidth: number,
  imageHeight: number
): ArrowAnnotation {
  const clampedX = clamp(px, 0, imageWidth)
  const clampedY = clamp(py, 0, imageHeight)
  if (endpoint === "start") {
    return { ...ann, x1: clampedX, y1: clampedY }
  }
  return { ...ann, x2: clampedX, y2: clampedY }
}

export function duplicateAnnotation(
  ann: Annotation,
  newNumber: number,
  imageWidth: number,
  imageHeight: number
): Annotation {
  const offset = 24
  const moved = moveAnnotation(ann, offset, offset, imageWidth, imageHeight)
  // If clamped at bottom-right edge, offset up-left instead
  const prevBounds = getAnnotationBounds(ann)
  const nextBounds = getAnnotationBounds(moved)
  const finalMoved =
    Math.abs(nextBounds.x - prevBounds.x) < 4 &&
    Math.abs(nextBounds.y - prevBounds.y) < 4
      ? moveAnnotation(ann, -offset, -offset, imageWidth, imageHeight)
      : moved

  const oldNumStr = formatAnnotationNumber(ann.number)
  const newNumStr = formatAnnotationNumber(newNumber)
  const updatedLabel = ann.label.endsWith(` ${oldNumStr}`)
    ? ann.label.slice(0, -oldNumStr.length) + newNumStr
    : ann.label

  return {
    ...finalMoved,
    id: crypto.randomUUID(),
    number: newNumber,
    label: updatedLabel,
    createdAt: Date.now(),
  }
}

export function renumberAnnotations(annotations: Annotation[]): Annotation[] {
  return annotations.map((ann, idx) => {
    const nextNumber = idx + 1
    if (ann.number === nextNumber) return ann
    const oldNumStr = formatAnnotationNumber(ann.number)
    const nextNumStr = formatAnnotationNumber(nextNumber)
    const updatedLabel = ann.label.endsWith(` ${oldNumStr}`)
      ? ann.label.slice(0, -oldNumStr.length) + nextNumStr
      : ann.label
    return {
      ...ann,
      number: nextNumber,
      label: updatedLabel,
    }
  })
}

export function pointsToSvgPath(points: Point[]): string {
  if (points.length === 0) return ""
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.01} ${points[0].y + 0.01}`
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2
    const midY = (points[i].y + points[i + 1].y) / 2
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`
  }
  const last = points[points.length - 1]
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`
  return d
}

export function simplifyPoints(points: Point[], minDistance = 3): Point[] {
  if (points.length <= 2) return points
  const result: Point[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    if (distance(result[result.length - 1], points[i]) >= minDistance) {
      result.push(points[i])
    }
  }
  result.push(points[points.length - 1])
  return result
}

export function getArrowHeadPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number
): { left: Point; right: Point } {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const headLength = Math.max(14, strokeWidth * 4.5)
  const spread = Math.PI / 6.5
  return {
    left: {
      x: x2 - headLength * Math.cos(angle - spread),
      y: y2 - headLength * Math.sin(angle - spread),
    },
    right: {
      x: x2 - headLength * Math.cos(angle + spread),
      y: y2 - headLength * Math.sin(angle + spread),
    },
  }
}

export function normalizeCoordinates(
  ann: Annotation,
  imageWidth: number,
  imageHeight: number
) {
  const round4 = (n: number) => Math.round(n * 10000) / 10000
  const bounds = getAnnotationBounds(ann)

  const normalizedBox = {
    x: round4(bounds.x / imageWidth),
    y: round4(bounds.y / imageHeight),
    width: round4(bounds.width / imageWidth),
    height: round4(bounds.height / imageHeight),
  }

  switch (ann.type) {
    case "rect":
    case "circle":
      return {
        boundingBox: normalizedBox,
      }
    case "arrow":
      return {
        boundingBox: normalizedBox,
        start: {
          x: round4(ann.x1 / imageWidth),
          y: round4(ann.y1 / imageHeight),
        },
        end: {
          x: round4(ann.x2 / imageWidth),
          y: round4(ann.y2 / imageHeight),
        },
      }
    case "highlighter":
      return {
        boundingBox: normalizedBox,
        points: ann.points.map((pt) => ({
          x: round4(pt.x / imageWidth),
          y: round4(pt.y / imageHeight),
        })),
      }
    case "text":
      return {
        boundingBox: normalizedBox,
        anchor: {
          x: round4(ann.x / imageWidth),
          y: round4(ann.y / imageHeight),
        },
      }
  }
}

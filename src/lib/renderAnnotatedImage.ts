import {
  getArrowHeadPoints,
  getBadgePosition,
  measureTextBox,
} from "@/lib/geometry"
import { loadImageElement } from "@/lib/imageLoader"
import {
  formatAnnotationNumber,
  type Annotation,
  type ScreenshotAsset,
} from "@/types/annotation"

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "")
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean
  const num = Number.parseInt(full, 16)
  if (Number.isNaN(num)) return `rgba(239, 68, 68, ${alpha})`
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

export async function renderAnnotatedPngBlob(
  asset: ScreenshotAsset,
  annotations: Annotation[]
): Promise<Blob> {
  const img = await loadImageElement(asset.dataUrl)
  const canvas = document.createElement("canvas")
  canvas.width = asset.width
  canvas.height = asset.height

  const ctx = canvas.getContext("2d")
  if (!ctx) {
    throw new Error("Unable to initialize image export canvas.")
  }

  // Draw original screenshot at full native resolution
  ctx.drawImage(img, 0, 0, asset.width, asset.height)

  // Scale factor for badges/labels on high-DPI screenshots so markers remain crisp
  const scale = Math.max(1, Math.min(1.6, Math.max(asset.width, asset.height) / 1400))

  // Pass 1: Draw all annotation shapes
  for (const ann of annotations) {
    ctx.save()

    switch (ann.type) {
      case "rect": {
        if (ann.fillOpacity > 0) {
          ctx.fillStyle = hexToRgba(ann.color, ann.fillOpacity)
          drawRoundedRect(ctx, ann.x, ann.y, ann.width, ann.height, 6)
          ctx.fill()
        }
        ctx.strokeStyle = ann.color
        ctx.lineWidth = ann.strokeWidth
        ctx.lineJoin = "round"
        drawRoundedRect(ctx, ann.x, ann.y, ann.width, ann.height, 6)
        ctx.stroke()
        break
      }

      case "circle": {
        const cx = ann.x + ann.width / 2
        const cy = ann.y + ann.height / 2
        const rx = Math.max(1, ann.width / 2)
        const ry = Math.max(1, ann.height / 2)
        ctx.beginPath()
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
        if (ann.fillOpacity > 0) {
          ctx.fillStyle = hexToRgba(ann.color, ann.fillOpacity)
          ctx.fill()
        }
        ctx.strokeStyle = ann.color
        ctx.lineWidth = ann.strokeWidth
        ctx.stroke()
        break
      }

      case "arrow": {
        const { left, right } = getArrowHeadPoints(
          ann.x1,
          ann.y1,
          ann.x2,
          ann.y2,
          ann.strokeWidth
        )
        ctx.strokeStyle = ann.color
        ctx.fillStyle = ann.color
        ctx.lineWidth = ann.strokeWidth
        ctx.lineCap = "round"
        ctx.lineJoin = "round"

        ctx.beginPath()
        ctx.moveTo(ann.x1, ann.y1)
        ctx.lineTo(ann.x2, ann.y2)
        ctx.stroke()

        ctx.beginPath()
        ctx.moveTo(ann.x2, ann.y2)
        ctx.lineTo(left.x, left.y)
        ctx.lineTo(right.x, right.y)
        ctx.closePath()
        ctx.fill()
        break
      }

      case "highlighter": {
        if (ann.points.length > 0) {
          ctx.strokeStyle = hexToRgba(ann.color, 0.36)
          ctx.lineWidth = ann.strokeWidth
          ctx.lineCap = "round"
          ctx.lineJoin = "round"
          ctx.beginPath()
          ctx.moveTo(ann.points[0].x, ann.points[0].y)
          if (ann.points.length === 1) {
            ctx.lineTo(ann.points[0].x + 0.1, ann.points[0].y + 0.1)
          } else {
            for (let i = 1; i < ann.points.length - 1; i++) {
              const midX = (ann.points[i].x + ann.points[i + 1].x) / 2
              const midY = (ann.points[i].y + ann.points[i + 1].y) / 2
              ctx.quadraticCurveTo(ann.points[i].x, ann.points[i].y, midX, midY)
            }
            const last = ann.points[ann.points.length - 1]
            ctx.lineTo(last.x, last.y)
          }
          ctx.stroke()
        }
        break
      }

      case "text": {
        const box = measureTextBox(ann)
        ctx.shadowColor = "rgba(0, 0, 0, 0.14)"
        ctx.shadowBlur = 10
        ctx.shadowOffsetY = 3
        ctx.fillStyle = "rgba(255, 255, 255, 0.96)"
        drawRoundedRect(ctx, ann.x, ann.y, box.width, box.height, 8)
        ctx.fill()

        ctx.shadowColor = "transparent"
        ctx.strokeStyle = ann.color
        ctx.lineWidth = Math.max(1.5, ann.strokeWidth * 0.6)
        drawRoundedRect(ctx, ann.x, ann.y, box.width, box.height, 8)
        ctx.stroke()

        ctx.fillStyle = "#18181B"
        ctx.font = `500 ${ann.fontSize}px "Geist Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
        ctx.textBaseline = "top"
        const lines = (ann.text || "Note").split("\n")
        const lineHeight = ann.fontSize * 1.35
        lines.forEach((line, idx) => {
          ctx.fillText(line, ann.x + 10, ann.y + 7 + idx * lineHeight)
        })
        break
      }
    }

    ctx.restore()
  }

  // Pass 2: Draw numbered badges on top so they are never covered by strokes
  for (const ann of annotations) {
    ctx.save()
    const pos = getBadgePosition(ann, asset.width, asset.height)
    const radius = 13 * scale
    const label = formatAnnotationNumber(ann.number)

    ctx.shadowColor = "rgba(0, 0, 0, 0.25)"
    ctx.shadowBlur = 6 * scale
    ctx.shadowOffsetY = 2 * scale

    ctx.fillStyle = ann.color
    ctx.beginPath()
    ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2)
    ctx.fill()

    ctx.shadowColor = "transparent"
    ctx.strokeStyle = "#FFFFFF"
    ctx.lineWidth = 2 * scale
    ctx.stroke()

    ctx.fillStyle = "#FFFFFF"
    ctx.font = `700 ${Math.round(11 * scale)}px "Geist Variable", -apple-system, BlinkMacSystemFont, sans-serif`
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(label, pos.x, pos.y + 0.5)

    ctx.restore()
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error("Failed to render annotated PNG."))
      }
    }, "image/png")
  })
}

import JSZip from "jszip"

import { getAnnotationBounds, normalizeCoordinates } from "@/lib/geometry"
import { isDesktopApp } from "@/lib/desktop"
import { convertAssetToPngBlob } from "@/lib/imageLoader"
import { renderAnnotatedPngBlob } from "@/lib/renderAnnotatedImage"
import {
  formatAnnotationNumber,
  type Annotation,
  type ScreenEntry,
} from "@/types/annotation"

/**
 * The desktop app exports only the annotated screenshots. The website also
 * includes the clean originals.
 */
const INCLUDE_ORIGINALS = !isDesktopApp

function describeType(type: Annotation["type"]): string {
  switch (type) {
    case "rect":
      return "Rectangle highlight"
    case "circle":
      return "Circle highlight"
    case "arrow":
      return "Arrow pointer"
    case "highlighter":
      return "Freehand highlight"
    case "text":
      return "Text note"
  }
}

function appendAnnotationsMarkdown(
  lines: string[],
  annotations: Annotation[],
  width: number,
  height: number,
  annotatedRef: string
) {
  if (annotations.length === 0) {
    lines.push("_No numbered annotations added for this screenshot._")
    lines.push("")
    return
  }

  for (const ann of annotations) {
    const numStr = formatAnnotationNumber(ann.number)
    const label = ann.label.trim() || `Item ${numStr}`
    const desc = ann.description.trim()
    const bounds = getAnnotationBounds(ann)
    const norm = normalizeCoordinates(ann, width, height)
    const b = norm.boundingBox

    lines.push(`### ${numStr} — ${label}`)
    lines.push(
      `- **Target Area:** ${describeType(ann.type)} at (${Math.round(bounds.x)}px, ${Math.round(bounds.y)}px), size ${Math.round(bounds.width)}×${Math.round(bounds.height)}px · normalized (${b.x}, ${b.y}, ${b.width}×${b.height})`
    )

    if (ann.type === "text" && ann.text.trim()) {
      lines.push(`- **On-screen Note:** "${ann.text.trim()}"`)
    }

    if (desc) {
      lines.push(`- **Requested Change:** ${desc}`)
    } else {
      lines.push(
        `- **Requested Change:** Inspect the highlighted region (${numStr}) in \`${annotatedRef}\`.`
      )
    }
    lines.push("")
  }
}

export function buildFeedbackMarkdown(
  title: string,
  objective: string,
  screens: ScreenEntry[],
  mode: "clipboard" | "package" | "files" = "clipboard"
): string {
  const cleanTitle = title.trim() || "UI Feedback"
  const cleanObjective = objective.trim()
  const totalAnnotations = screens.reduce(
    (sum, s) => sum + s.annotations.length,
    0
  )
  const isMulti = screens.length > 1
  const lines: string[] = []

  lines.push(`# ${cleanTitle}`)
  lines.push("")

  if (mode === "files") {
    lines.push(
      "> **Reference File:** `annotated.png` is attached with these instructions. Its numbered markers match the numbered list below."
    )
  } else if (!INCLUDE_ORIGINALS) {
    if (mode === "clipboard") {
      lines.push(
        `> **Important:** Please attach or include the exported **annotated screenshot${isMulti ? "s" : ""}** alongside these instructions so the AI coding agent can visually inspect every numbered marker.`
      )
    } else {
      lines.push(
        `> **Reference Files:** Review ${isMulti ? "the screenshots under `screenshots/` (`*-annotated.png`)" : "`annotated.png`"} (numbered markers) and \`metadata.json\` (normalized coordinates) in this package.`
      )
    }
  } else if (mode === "clipboard") {
    lines.push(
      isMulti
        ? "> **Important:** Please attach or include the exported **annotated and original screenshots** alongside these instructions so the AI coding agent can visually inspect every numbered marker on each screen."
        : "> **Important:** Please attach or include the exported **annotated screenshot** (`annotated.png`) and **original screenshot** (`original.png`) alongside these instructions so the AI coding agent can visually inspect every numbered marker."
    )
  } else {
    lines.push(
      isMulti
        ? "> **Reference Files:** Review the screenshots under `screenshots/` (`*-annotated.png` and `*-original.png`) along with `metadata.json` (normalized coordinates) in this package."
        : "> **Reference Files:** Review `annotated.png` (numbered markers), `original.png` (clean UI), and `metadata.json` (normalized coordinates) in this package."
    )
  }
  lines.push("")

  lines.push("## Overall Objective")
  lines.push(
    cleanObjective ||
      "Review the attached annotated screenshot(s) and implement the numbered visual changes below."
  )
  lines.push("")

  lines.push(`- **Total Screenshots:** ${screens.length}`)
  lines.push(`- **Total Annotations:** ${totalAnnotations}`)
  lines.push("")

  if (!isMulti && screens[0]) {
    const screen = screens[0]
    lines.push(
      `- **Screenshot Resolution:** ${screen.asset.width} × ${screen.asset.height}px`
    )
    lines.push("")
    lines.push("## Requested Changes")
    lines.push("")
    appendAnnotationsMarkdown(
      lines,
      screen.annotations,
      screen.asset.width,
      screen.asset.height,
      "annotated.png"
    )
  } else {
    screens.forEach((screen, idx) => {
      const screenNum = formatAnnotationNumber(idx + 1)
      const annotatedFile = `screenshots/${screenNum}-annotated.png`
      const originalFile = `screenshots/${screenNum}-original.png`
      lines.push(`## Screen ${screenNum} — ${screen.name}`)
      lines.push(
        `- **Resolution:** ${screen.asset.width} × ${screen.asset.height}px`
      )
      lines.push(
        INCLUDE_ORIGINALS
          ? `- **Reference Files:** \`${annotatedFile}\` (annotated) · \`${originalFile}\` (original)`
          : `- **Reference File:** \`${annotatedFile}\``
      )
      lines.push("")
      appendAnnotationsMarkdown(
        lines,
        screen.annotations,
        screen.asset.width,
        screen.asset.height,
        annotatedFile
      )
    })
  }

  lines.push("## Implementation Guidelines")
  lines.push(
    INCLUDE_ORIGINALS
      ? "- Use the annotated screenshots as the visual reference for each numbered marker (`01`, `02`, ...) and the original screenshots to inspect clean styling details."
      : "- Use the annotated screenshots as the visual reference for each numbered marker (`01`, `02`, ...). The markers and outlines are feedback, not part of the interface."
  )
  lines.push(
    "- Preserve existing functionality unless a requested change explicitly requires modifying it."
  )
  lines.push(
    "- Do not unnecessarily redesign unrelated parts of the interface."
  )

  return lines.join("\n")
}

function serializeAnnotationsMetadata(
  annotations: Annotation[],
  width: number,
  height: number
) {
  return annotations.map((ann) => {
    const bounds = getAnnotationBounds(ann)
    const normalized = normalizeCoordinates(ann, width, height)
    return {
      id: ann.id,
      number: formatAnnotationNumber(ann.number),
      type: ann.type,
      label: ann.label.trim() || `Item ${formatAnnotationNumber(ann.number)}`,
      description: ann.description.trim(),
      ...(ann.type === "text" ? { onScreenText: ann.text } : {}),
      style: {
        color: ann.color,
        strokeWidth: ann.strokeWidth,
        fillOpacity: ann.fillOpacity,
      },
      pixels: {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
        ...(ann.type === "arrow"
          ? {
              start: { x: Math.round(ann.x1), y: Math.round(ann.y1) },
              end: { x: Math.round(ann.x2), y: Math.round(ann.y2) },
            }
          : {}),
      },
      normalized,
    }
  })
}

export function buildMetadataJson(
  title: string,
  objective: string,
  screens: ScreenEntry[]
) {
  const isMulti = screens.length > 1

  return {
    schemaVersion: "2.0",
    title: title.trim() || "UI Feedback",
    objective: objective.trim() || null,
    exportedAt: new Date().toISOString(),
    coordinateSystem: {
      origin: "top-left",
      pixelUnits: "native screenshot pixels",
      normalizedRange: "0.0 to 1.0 relative to screenshot width and height",
    },
    screens: screens.map((screen, idx) => {
      const screenNum = formatAnnotationNumber(idx + 1)
      const originalPath = isMulti
        ? `screenshots/${screenNum}-original.png`
        : "original.png"
      const annotatedPath = isMulti
        ? `screenshots/${screenNum}-annotated.png`
        : "annotated.png"

      return {
        index: screenNum,
        id: screen.id,
        name: screen.name,
        screenshot: {
          width: screen.asset.width,
          height: screen.asset.height,
          aspectRatio:
            Math.round((screen.asset.width / screen.asset.height) * 10000) /
            10000,
          captureMethod: screen.asset.captureMethod,
          files: {
            ...(INCLUDE_ORIGINALS ? { original: originalPath } : {}),
            annotated: annotatedPath,
          },
        },
        annotations: serializeAnnotationsMetadata(
          screen.annotations,
          screen.asset.width,
          screen.asset.height
        ),
      }
    }),
  }
}

export function slugifyFilename(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  return slug || "ui-feedback"
}

export async function downloadFeedbackZip(
  title: string,
  objective: string,
  screens: ScreenEntry[]
): Promise<string> {
  const zip = new JSZip()
  const isMulti = screens.length > 1

  await Promise.all(
    screens.map(async (screen, idx) => {
      const screenNum = formatAnnotationNumber(idx + 1)
      const [originalPng, annotatedPng] = await Promise.all([
        INCLUDE_ORIGINALS ? convertAssetToPngBlob(screen.asset) : null,
        renderAnnotatedPngBlob(screen.asset, screen.annotations),
      ])

      if (isMulti) {
        if (originalPng) {
          zip.file(`screenshots/${screenNum}-original.png`, originalPng)
        }
        zip.file(`screenshots/${screenNum}-annotated.png`, annotatedPng)
      } else {
        if (originalPng) zip.file("original.png", originalPng)
        zip.file("annotated.png", annotatedPng)
      }
    })
  )

  const markdown = buildFeedbackMarkdown(title, objective, screens, "package")
  const metadata = buildMetadataJson(title, objective, screens)

  zip.file("feedback.md", markdown)
  zip.file("metadata.json", JSON.stringify(metadata, null, 2))

  const zipBlob = await zip.generateAsync({ type: "blob" })
  const dateStr = new Date().toISOString().slice(0, 10)
  const filename = `${slugifyFilename(title)}-${dateStr}.zip`

  const url = URL.createObjectURL(zipBlob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)

  return filename
}

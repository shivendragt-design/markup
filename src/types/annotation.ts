export type ToolType =
  | "select"
  | "rect"
  | "circle"
  | "arrow"
  | "highlighter"
  | "text"

export type AnnotationType = Exclude<ToolType, "select">

export type CaptureMethod = "screen" | "upload" | "drop" | "paste"

export interface Point {
  x: number
  y: number
}

export interface AnnotationStyle {
  color: string
  strokeWidth: number
  fillOpacity: number
  highlighterWidth: number
}

export interface AnnotationBase {
  id: string
  number: number
  type: AnnotationType
  label: string
  description: string
  color: string
  strokeWidth: number
  fillOpacity: number
  createdAt: number
}

export interface RectAnnotation extends AnnotationBase {
  type: "rect"
  x: number
  y: number
  width: number
  height: number
}

export interface CircleAnnotation extends AnnotationBase {
  type: "circle"
  x: number
  y: number
  width: number
  height: number
}

export interface ArrowAnnotation extends AnnotationBase {
  type: "arrow"
  x1: number
  y1: number
  x2: number
  y2: number
}

export interface HighlighterAnnotation extends AnnotationBase {
  type: "highlighter"
  points: Point[]
}

export interface TextAnnotation extends AnnotationBase {
  type: "text"
  x: number
  y: number
  text: string
  fontSize: number
}

export type Annotation =
  | RectAnnotation
  | CircleAnnotation
  | ArrowAnnotation
  | HighlighterAnnotation
  | TextAnnotation

export interface ScreenshotAsset {
  blob: Blob
  dataUrl: string
  width: number
  height: number
  name: string
  captureMethod: CaptureMethod
}

export interface ScreenSnapshot {
  id: string
  name: string
  annotations: Annotation[]
}

export interface ScreenEntry extends ScreenSnapshot {
  asset: ScreenshotAsset
}

export interface WorkspaceSnapshot {
  title: string
  objective: string
  activeScreenId: string | null
  screens: ScreenSnapshot[]
}

export interface StoredScreenRecord {
  id: string
  name: string
  annotations: Annotation[]
  imageBlob: Blob
  imageWidth: number
  imageHeight: number
  imageName: string
  captureMethod: CaptureMethod
}

export interface StoredDraft {
  id: "current"
  title: string
  objective: string
  activeScreenId: string | null
  screens?: StoredScreenRecord[]
  updatedAt: number
  // Legacy v1 fields for seamless migration
  annotations?: Annotation[]
  imageBlob?: Blob
  imageWidth?: number
  imageHeight?: number
  imageName?: string
  captureMethod?: CaptureMethod
}

export interface ColorSwatch {
  name: string
  value: string
}

export const ANNOTATION_COLORS: ColorSwatch[] = [
  { name: "Signal Red", value: "#EF4444" },
  { name: "Electric Blue", value: "#2563EB" },
  { name: "Amber", value: "#D97706" },
  { name: "Emerald", value: "#059669" },
  { name: "Violet", value: "#7C3AED" },
  { name: "Ink", value: "#18181B" },
]

export const DEFAULT_ANNOTATION_STYLE: AnnotationStyle = {
  color: "#EF4444",
  strokeWidth: 3,
  fillOpacity: 0.12,
  highlighterWidth: 24,
}

export function formatAnnotationNumber(num: number): string {
  return String(num).padStart(2, "0")
}

export function getDefaultAnnotationLabel(
  type: AnnotationType,
  number: number
): string {
  const numStr = formatAnnotationNumber(number)
  switch (type) {
    case "rect":
      return `Area ${numStr}`
    case "circle":
      return `Focus ${numStr}`
    case "arrow":
      return `Pointer ${numStr}`
    case "highlighter":
      return `Highlight ${numStr}`
    case "text":
      return `Note ${numStr}`
  }
}

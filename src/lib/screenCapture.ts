/**
 * Screen capture engine for the macOS-style capture toolbar.
 *
 * Browsers only allow screen capture through getDisplayMedia (the share
 * picker). This module owns the stream, grabs still frames, and keeps a
 * "last frame while you were away" sample so a capture of the entire screen
 * doesn't just photograph Pinpoint itself.
 */

export type CaptureMode = "screen" | "window" | "portion"

export interface CaptureAvailability {
  supported: boolean
  reason?: string
}

export interface NormalizedRect {
  x: number
  y: number
  width: number
  height: number
}

export function getScreenCaptureAvailability(): CaptureAvailability {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { supported: false, reason: "Browser environment unavailable." }
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason:
        "Screen capture requires a secure page (localhost or HTTPS). Use Upload Image or Paste instead.",
    }
  }
  if (
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getDisplayMedia !== "function"
  ) {
    return {
      supported: false,
      reason:
        "This browser does not expose screen sharing here. You can still upload, drop, or paste any screenshot.",
    }
  }
  return { supported: true }
}

/** Whether the browser honours the `cursor` constraint (show/hide pointer). */
export function supportsCursorConstraint(): boolean {
  try {
    const supported = navigator.mediaDevices?.getSupportedConstraints?.() as
      | (MediaTrackSupportedConstraints & { cursor?: boolean })
      | undefined
    return Boolean(supported?.cursor)
  } catch {
    return false
  }
}

export function describeCaptureError(err: unknown): string {
  if (err instanceof DOMException) {
    switch (err.name) {
      case "NotAllowedError":
        return "Screen capture was cancelled or permission was denied. On macOS, check System Settings → Privacy & Security → Screen Recording and make sure your browser is allowed, then try again."
      case "NotFoundError":
        return "No screen, window, or browser tab was available to capture."
      case "AbortError":
        return "Screen selection was cancelled before starting."
      case "NotSupportedError":
        return "Your browser blocked screen capture in this context. Try uploading or pasting an image instead."
      default:
        return err.message || "Could not start screen sharing in this browser."
    }
  }
  return err instanceof Error
    ? err.message
    : "Something went wrong while accessing your screen."
}

export interface CaptureSession {
  stream: MediaStream
  video: HTMLVideoElement
  surface: "monitor" | "window" | "browser" | undefined
  stop: () => void
  isLive: () => boolean
}

/**
 * Opens the browser share picker, pre-pointed at the right source type, and
 * resolves once the first frame is playing. Must be called from a user gesture.
 */
export async function startCaptureSession(options: {
  mode: CaptureMode
  showCursor: boolean
  onEnded?: () => void
}): Promise<CaptureSession> {
  const wantWindow = options.mode === "window"
  const video: MediaTrackConstraints & Record<string, unknown> = {
    frameRate: { ideal: 30, max: 30 },
    displaySurface: wantWindow ? "window" : "monitor",
  }
  if (supportsCursorConstraint()) {
    video.cursor = options.showCursor ? "always" : "never"
  }

  // Chromium-only hints; other browsers ignore unknown keys.
  const request = {
    video,
    audio: false,
    selfBrowserSurface: "exclude",
    surfaceSwitching: "exclude",
    monitorTypeSurfaces: "include",
  } as DisplayMediaStreamOptions

  const stream = await navigator.mediaDevices.getDisplayMedia(request)
  const [track] = stream.getVideoTracks()
  if (!track) {
    for (const t of stream.getTracks()) t.stop()
    throw new Error("No video source was returned.")
  }

  const el = document.createElement("video")
  el.muted = true
  el.playsInline = true
  el.srcObject = stream

  let live = true
  const stop = () => {
    if (!live) return
    live = false
    for (const t of stream.getTracks()) {
      t.onended = null
      t.stop()
    }
    el.srcObject = null
  }
  track.onended = () => {
    live = false
    el.srcObject = null
    options.onEnded?.()
  }

  try {
    await new Promise<void>((resolve, reject) => {
      if (el.readyState >= 2) return resolve()
      el.onloadeddata = () => resolve()
      el.onerror = () => reject(new Error("Could not read the shared screen."))
    })
    await el.play()
  } catch (err) {
    stop()
    throw err
  }

  const surface = (
    track.getSettings() as MediaTrackSettings & { displaySurface?: string }
  ).displaySurface as CaptureSession["surface"]

  return { stream, video: el, surface, stop, isLive: () => live }
}

/** Draws the current video frame (optionally cropped) to a new canvas. */
export function grabFrame(
  video: HTMLVideoElement,
  crop?: NormalizedRect
): HTMLCanvasElement {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) throw new Error("The shared screen isn't ready yet.")
  return cropCanvasSource(video, vw, vh, crop)
}

export function cropCanvasSource(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  crop?: NormalizedRect
): HTMLCanvasElement {
  const sx = crop ? Math.round(crop.x * srcWidth) : 0
  const sy = crop ? Math.round(crop.y * srcHeight) : 0
  const sw = crop ? Math.max(1, Math.round(crop.width * srcWidth)) : srcWidth
  const sh = crop ? Math.max(1, Math.round(crop.height * srcHeight)) : srcHeight
  const canvas = document.createElement("canvas")
  canvas.width = sw
  canvas.height = sh
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("Could not create image capture canvas.")
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh)
  return canvas
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error("Failed to save still screenshot."))
    }, "image/png")
  })
}

/**
 * Samples frames while Pinpoint is in the background and returns the last
 * one taken before the user came back — i.e. what they were looking at.
 */
export function watchForReturn(
  session: CaptureSession,
  onReturn: (frame: HTMLCanvasElement | null) => void
): () => void {
  let away = !document.hasFocus()
  // Small ring of recent samples so we can skip any taken mid-switch-back.
  let samples: { frame: HTMLCanvasElement; at: number }[] = []
  let timer: number | null = null

  const sample = () => {
    if (!away || !session.isLive()) return
    try {
      samples = [...samples.slice(-3), {
        frame: grabFrame(session.video),
        at: performance.now(),
      }]
    } catch {
      /* frame not ready yet */
    }
  }

  const startSampling = () => {
    away = true
    if (timer === null) timer = window.setInterval(sample, 200)
  }

  const onBlur = () => startSampling()
  const onFocus = () => {
    if (!away) return
    away = false
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
    // Prefer the newest sample taken ≥250ms before Pinpoint came back, so
    // the app-switch animation itself isn't what gets captured.
    const now = performance.now()
    const settled = [...samples].reverse().find((s) => now - s.at >= 250)
    const chosen = settled ?? samples[samples.length - 1] ?? null
    cleanup()
    onReturn(chosen ? chosen.frame : null)
  }
  const onVisibility = () => {
    if (document.visibilityState === "hidden") startSampling()
    else if (document.hasFocus()) onFocus()
  }

  window.addEventListener("blur", onBlur)
  window.addEventListener("focus", onFocus)
  document.addEventListener("visibilitychange", onVisibility)
  if (away) startSampling()

  function cleanup() {
    window.removeEventListener("blur", onBlur)
    window.removeEventListener("focus", onFocus)
    document.removeEventListener("visibilitychange", onVisibility)
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  }
  return cleanup
}

/* ---------- Preferences (remembered like macOS) ---------- */

export interface CapturePrefs {
  mode: CaptureMode
  timer: 0 | 5 | 10
  showCursor: boolean
  keepSharing: boolean
  lastSelection: NormalizedRect | null
}

const PREFS_KEY = "pinpoint.capture.v1"

export const DEFAULT_CAPTURE_PREFS: CapturePrefs = {
  mode: "portion",
  timer: 0,
  showCursor: false,
  keepSharing: false,
  lastSelection: null,
}

export function loadCapturePrefs(): CapturePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return DEFAULT_CAPTURE_PREFS
    return { ...DEFAULT_CAPTURE_PREFS, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_CAPTURE_PREFS
  }
}

export function saveCapturePrefs(prefs: CapturePrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    /* storage unavailable */
  }
}

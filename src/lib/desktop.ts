/**
 * Bridge to the Pinpoint desktop app (Tauri). In the browser every function
 * here is inert, and the Tauri packages are only loaded inside the app.
 */

export const isDesktopApp =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window

/** Opens the macOS screenshot toolbar. The result arrives via `onNativeCapture`. */
export async function startNativeCapture(): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core")
  await invoke("capture")
}

/**
 * Subscribes to screenshots taken from the in-app button, the menu bar icon
 * or the global shortcut. Returns an unsubscribe function.
 */
export function onNativeCapture(handlers: {
  onCaptured: (blob: Blob) => void
  onError: (message: string) => void
}): () => void {
  if (!isDesktopApp) return () => {}

  let disposed = false
  const unlisteners: Array<() => void> = []

  void import("@tauri-apps/api/event").then(async ({ listen }) => {
    const subs = await Promise.all([
      listen<string>("pinpoint://captured", async (event) => {
        const blob = await (await fetch(event.payload)).blob()
        handlers.onCaptured(blob)
      }),
      listen<string>("pinpoint://capture-error", (event) => {
        handlers.onError(event.payload)
      }),
    ])
    if (disposed) subs.forEach((off) => off())
    else unlisteners.push(...subs)
  })

  return () => {
    disposed = true
    unlisteners.forEach((off) => off())
  }
}

/**
 * Copies the annotated PNG and its Markdown instructions to the clipboard as
 * two files (annotated.png, instructions.md), so one paste attaches both.
 */
export async function copyFeedbackFiles(png: Blob, markdown: string): Promise<void> {
  const bytes = new Uint8Array(await png.arrayBuffer())
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  const { invoke } = await import("@tauri-apps/api/core")
  await invoke("copy_feedback_files", { pngBase64: btoa(binary), markdown })
}

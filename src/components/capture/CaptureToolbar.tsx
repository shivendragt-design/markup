import * as React from "react"
import { CheckIcon, ChevronDownIcon, XIcon } from "lucide-react"

import { RegionSelector } from "@/components/capture/RegionSelector"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { createScreenshotAssetFromBlob } from "@/lib/imageLoader"
import {
  canvasToPngBlob,
  cropCanvasSource,
  describeCaptureError,
  getScreenCaptureAvailability,
  grabFrame,
  loadCapturePrefs,
  saveCapturePrefs,
  startCaptureSession,
  supportsCursorConstraint,
  watchForReturn,
  type CaptureMode,
  type CapturePrefs,
  type CaptureSession,
  type NormalizedRect,
} from "@/lib/screenCapture"
import { cn } from "@/lib/utils"
import type { ScreenshotAsset } from "@/types/annotation"

/* ---------- Mode icons (drawn after the macOS screenshot toolbar) ---------- */

function ScreenModeIcon() {
  return (
    <svg viewBox="0 0 24 20" fill="none" className="h-[18px] w-[22px]" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="17" rx="3" stroke="currentColor" strokeWidth="1.6" />
      <rect x="5" y="12.5" width="14" height="2.6" rx="1.1" fill="currentColor" />
    </svg>
  )
}

function WindowModeIcon() {
  return (
    <svg viewBox="0 0 24 20" fill="none" className="h-[18px] w-[22px]" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="17" rx="3" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="5.3" cy="5.2" r="0.95" fill="currentColor" />
      <circle cx="8.1" cy="5.2" r="0.95" fill="currentColor" />
      <circle cx="10.9" cy="5.2" r="0.95" fill="currentColor" />
    </svg>
  )
}

function PortionModeIcon() {
  return (
    <svg viewBox="0 0 24 20" fill="none" className="h-[18px] w-[22px]" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="21"
        height="17"
        rx="3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeDasharray="3.2 2.4"
      />
    </svg>
  )
}

const MODES: {
  id: CaptureMode
  label: string
  icon: React.ComponentType
}[] = [
  { id: "screen", label: "Capture Entire Screen", icon: ScreenModeIcon },
  { id: "window", label: "Capture Selected Window", icon: WindowModeIcon },
  { id: "portion", label: "Capture Selected Portion", icon: PortionModeIcon },
]

const TIMERS: { value: CapturePrefs["timer"]; label: string }[] = [
  { value: 0, label: "None" },
  { value: 5, label: "5 Seconds" },
  { value: 10, label: "10 Seconds" },
]

/* ---------- Component ---------- */

type Phase =
  | { kind: "toolbar" }
  | { kind: "requesting" }
  | { kind: "armed" }
  | { kind: "countdown"; remaining: number }
  | { kind: "selecting"; frame: HTMLCanvasElement }
  | { kind: "saving" }

interface CaptureToolbarProps {
  open: boolean
  onClose: () => void
  onCaptured: (asset: ScreenshotAsset) => void
}

export function CaptureToolbar({ open, onClose, onCaptured }: CaptureToolbarProps) {
  const [prefs, setPrefs] = React.useState<CapturePrefs>(() => loadCapturePrefs())
  const [phase, setPhase] = React.useState<Phase>({ kind: "toolbar" })
  const [hovered, setHovered] = React.useState<CaptureMode | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [optionsOpen, setOptionsOpen] = React.useState(false)
  const [sessionLive, setSessionLive] = React.useState(false)
  // Exit animation: keep mounted briefly after `open` turns false.
  const [rendered, setRendered] = React.useState(open)
  const [closing, setClosing] = React.useState(false)

  const sessionRef = React.useRef<CaptureSession | null>(null)
  const cleanupRef = React.useRef<(() => void) | null>(null)
  const phaseRef = React.useRef(phase)
  React.useEffect(() => {
    phaseRef.current = phase
  }, [phase])
  const originalTitleRef = React.useRef<string | null>(null)

  const availability = React.useMemo(() => getScreenCaptureAvailability(), [])
  const cursorSupported = React.useMemo(() => supportsCursorConstraint(), [])

  const updatePrefs = React.useCallback((patch: Partial<CapturePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch }
      saveCapturePrefs(next)
      return next
    })
  }, [])

  const setTitle = (text: string | null) => {
    if (text === null) {
      if (originalTitleRef.current !== null) {
        document.title = originalTitleRef.current
        originalTitleRef.current = null
      }
      return
    }
    if (originalTitleRef.current === null) originalTitleRef.current = document.title
    document.title = text
  }

  const clearPending = () => {
    cleanupRef.current?.()
    cleanupRef.current = null
    setTitle(null)
  }

  const stopSession = React.useCallback(() => {
    sessionRef.current?.stop()
    sessionRef.current = null
    setSessionLive(false)
  }, [])

  // Open / close: adjust state when `open` changes, then let the exit
  // animation (150ms) finish before unmounting.
  const [prevOpen, setPrevOpen] = React.useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setRendered(true)
      setClosing(false)
      setPhase({ kind: "toolbar" })
      setError(null)
    } else if (rendered) {
      setClosing(true)
    }
  }

  React.useEffect(() => {
    if (!closing) return
    const t = window.setTimeout(() => {
      setRendered(false)
      setClosing(false)
    }, 150)
    return () => window.clearTimeout(t)
  }, [closing])

  // Stop everything on unmount
  React.useEffect(
    () => () => {
      cleanupRef.current?.()
      sessionRef.current?.stop()
    },
    []
  )

  const close = React.useCallback(() => {
    clearPending()
    setOptionsOpen(false)
    if (!prefs.keepSharing) stopSession()
    onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, prefs.keepSharing, stopSession])

  const finish = async (frame: HTMLCanvasElement, crop: NormalizedRect | null) => {
    setPhase({ kind: "saving" })
    try {
      const canvas = crop
        ? cropCanvasSource(frame, frame.width, frame.height, crop)
        : frame
      const blob = await canvasToPngBlob(canvas)
      const timestamp = new Date().toISOString().slice(11, 19).replace(/:/g, "-")
      const asset = await createScreenshotAssetFromBlob(
        blob,
        `capture-${timestamp}.png`,
        "screen"
      )
      onCaptured(asset)
      close()
    } catch (err) {
      setError(describeCaptureError(err))
      setPhase({ kind: "toolbar" })
    }
  }

  const takeFrame = (frame: HTMLCanvasElement) => {
    clearPending()
    if (!prefs.keepSharing) stopSession()
    if (prefs.mode === "portion") {
      setPhase({ kind: "selecting", frame })
    } else {
      void finish(frame, null)
    }
  }

  const grabNow = () => {
    const session = sessionRef.current
    if (!session || !session.isLive()) return
    try {
      takeFrame(grabFrame(session.video))
    } catch (err) {
      setError(describeCaptureError(err))
      setPhase({ kind: "toolbar" })
    }
  }

  const startCountdown = (seconds: number) => {
    let remaining = seconds
    setPhase({ kind: "countdown", remaining })
    setTitle(`${remaining}… Capturing — Pinpoint`)
    const id = window.setInterval(() => {
      remaining -= 1
      if (remaining <= 0) {
        window.clearInterval(id)
        cleanupRef.current = null
        grabNow()
        return
      }
      setPhase({ kind: "countdown", remaining })
      setTitle(`${remaining}… Capturing — Pinpoint`)
    }, 1000)
    cleanupRef.current = () => window.clearInterval(id)
  }

  const handleCapture = async () => {
    if (!availability.supported) {
      setError(availability.reason ?? "Screen capture is unavailable.")
      return
    }
    setError(null)
    setOptionsOpen(false)

    const mode = prefs.mode
    let session = sessionRef.current
    const compatible =
      session?.isLive() &&
      (mode === "window") === (session.surface === "window")

    if (!compatible) {
      stopSession()
      setPhase({ kind: "requesting" })
      try {
        session = await startCaptureSession({
          mode,
          showCursor: prefs.showCursor,
          onEnded: () => {
            sessionRef.current = null
            setSessionLive(false)
            const k = phaseRef.current.kind
            if (k === "armed" || k === "countdown" || k === "requesting") {
              clearPending()
              setError("Screen sharing stopped before a screenshot was captured.")
              setPhase({ kind: "toolbar" })
            }
          },
        })
        sessionRef.current = session
        setSessionLive(true)
      } catch (err) {
        setError(describeCaptureError(err))
        setPhase({ kind: "toolbar" })
        return
      }
    }
    if (!session) return

    if (prefs.timer > 0) {
      startCountdown(prefs.timer)
      return
    }

    // A window or tab is captured even when covered — grab straight away.
    if (session.surface !== "monitor") {
      window.setTimeout(grabNow, 120)
      return
    }

    // Entire screen: Pinpoint is in front, so wait until the user has
    // switched to what they want and use the frame from while they were away.
    setPhase({ kind: "armed" })
    setTitle("● Switch apps to capture — Pinpoint")
    cleanupRef.current = watchForReturn(session, (frame) => {
      cleanupRef.current = null
      if (frame) {
        takeFrame(frame)
      } else {
        setTitle(null)
        setError("Couldn't read the screen while you were away. Try again or use the timer.")
        setPhase({ kind: "toolbar" })
      }
    })
  }

  // Keyboard: Enter captures, Esc cancels/closes (toolbar + waiting states)
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      const k = phaseRef.current.kind
      if (k === "selecting") return // RegionSelector handles its own keys
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (optionsOpen) return setOptionsOpen(false)
        if (k === "armed" || k === "countdown") {
          clearPending()
          if (!prefs.keepSharing) stopSession()
          setPhase({ kind: "toolbar" })
          return
        }
        close()
      } else if (e.key === "Enter" && k === "toolbar" && !optionsOpen) {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag === "BUTTON") return // let a focused button act on its own
        e.preventDefault()
        e.stopImmediatePropagation()
        void handleCapture()
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  })

  if (!rendered) return null

  if (phase.kind === "selecting") {
    return (
      <RegionSelector
        frame={phase.frame}
        initialSelection={prefs.lastSelection}
        onCancel={() => setPhase({ kind: "toolbar" })}
        onConfirm={(sel) => {
          if (sel) updatePrefs({ lastSelection: sel })
          void finish(phase.frame, sel)
        }}
      />
    )
  }

  const waiting = phase.kind === "armed" || phase.kind === "countdown"
  const busy = phase.kind === "requesting" || phase.kind === "saving"
  const labelMode = hovered ?? prefs.mode
  const label = error
    ? error
    : busy && phase.kind === "requesting"
      ? "Choose what to share in the browser picker…"
      : MODES.find((m) => m.id === labelMode)!.label

  return (
    <>
      {/* Dim the workspace */}
      <div
        aria-hidden="true"
        className={cn(
          "fixed inset-0 z-40 bg-[oklch(0.08_0.003_60/0.45)] light:bg-[oklch(0.3_0.01_60/0.18)] duration-200 ease-out",
          closing ? "animate-out fade-out-0 duration-150" : "animate-in fade-in-0"
        )}
      />

      <div className="pointer-events-none fixed inset-x-0 bottom-8 z-50 flex justify-center px-4">
        {waiting ? (
          /* Waiting pill: armed (switch away) or countdown */
          <div
            role="status"
            className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-popover py-2 pr-2 pl-4 shadow-overlay animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-out"
          >
            {phase.kind === "countdown" ? (
              <span className="flex size-8 items-center justify-center rounded-full bg-selected font-mono text-base font-semibold text-foreground tabular-nums">
                {phase.remaining}
              </span>
            ) : (
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-foreground/40 motion-reduce:animate-none" />
                <span className="relative size-2 rounded-full bg-foreground" />
              </span>
            )}
            <span className="max-w-80 text-sm text-foreground">
              {phase.kind === "countdown"
                ? "Get your screen ready — capturing shortly."
                : "Switch to what you want to capture, then come back to Pinpoint."}
            </span>
            {phase.kind === "armed" && (
              <Button variant="ghost" size="sm" onClick={grabNow}>
                Capture Now
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                clearPending()
                if (!prefs.keepSharing) stopSession()
                setPhase({ kind: "toolbar" })
              }}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <div
            className={cn(
              "pointer-events-auto flex flex-col items-start gap-2",
              closing
                ? "animate-out fade-out-0 slide-out-to-bottom-1 duration-150 ease-out"
                : "animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-out"
            )}
          >
            {/* Label above the bar, like macOS ("Capture Entire Screen") */}
            <div
              role={error ? "alert" : undefined}
              className={cn(
                "max-w-[32rem] rounded-md px-2.5 py-1 text-xs font-medium shadow-float",
                error
                  ? "bg-[color-mix(in_oklch,var(--popover),var(--destructive)_14%)] text-destructive"
                  : "bg-popover text-popover-foreground"
              )}
            >
              {label}
            </div>

            {/* The toolbar */}
            <div
              role="toolbar"
              aria-label="Screen capture"
              className="flex items-center gap-1 rounded-2xl bg-popover p-1.5 shadow-overlay"
            >
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close capture toolbar"
                onClick={close}
                className="size-9 rounded-full text-muted-foreground"
              >
                <span className="flex size-[18px] items-center justify-center rounded-full bg-muted-foreground/80 text-popover">
                  <XIcon className="size-3" strokeWidth={3} />
                </span>
              </Button>

              <div className="mx-0.5 flex items-center gap-0.5" role="radiogroup" aria-label="Capture mode">
                {MODES.map((m) => {
                  const Icon = m.icon
                  const active = prefs.mode === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      aria-label={m.label}
                      onClick={() => updatePrefs({ mode: m.id })}
                      onMouseEnter={() => setHovered(m.id)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(m.id)}
                      onBlur={() => setHovered(null)}
                      className={cn(
                        "flex h-10 w-12 items-center justify-center rounded-xl text-muted-foreground outline-none transition-control active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-ring/40",
                        active
                          ? "bg-[oklch(1_0_0/0.11)] text-foreground shadow-[inset_0_1px_0_0_oklch(1_0_0/0.06),0_1px_2px_0_oklch(0_0_0/0.3)] light:bg-card light:shadow-raised"
                          : "hover:bg-hover hover:text-foreground"
                      )}
                    >
                      <Icon />
                    </button>
                  )
                })}
              </div>

              <span aria-hidden="true" className="mx-1 h-6 w-px bg-divider" />

              <Popover open={optionsOpen} onOpenChange={setOptionsOpen}>
                <PopoverTrigger asChild>
                  <Button variant="ghost" className="h-10 gap-1 rounded-xl px-3 text-sm">
                    Options
                    <ChevronDownIcon className="size-3.5 opacity-70" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" align="center" sideOffset={10} className="w-60 gap-1 p-1.5">
                  <MenuLabel>Timer</MenuLabel>
                  {TIMERS.map((t) => (
                    <MenuItem
                      key={t.value}
                      checked={prefs.timer === t.value}
                      onSelect={() => updatePrefs({ timer: t.value })}
                    >
                      {t.label}
                    </MenuItem>
                  ))}
                  <span aria-hidden="true" className="mx-2 my-1 h-px bg-divider" />
                  <MenuLabel>Options</MenuLabel>
                  <MenuItem
                    checked={prefs.showCursor}
                    disabled={!cursorSupported}
                    hint={cursorSupported ? undefined : "Not supported in this browser"}
                    onSelect={() => updatePrefs({ showCursor: !prefs.showCursor })}
                  >
                    Show Mouse Pointer
                  </MenuItem>
                  <MenuItem
                    checked={prefs.keepSharing}
                    hint="Skip the picker on the next capture"
                    onSelect={() => {
                      const next = !prefs.keepSharing
                      updatePrefs({ keepSharing: next })
                      if (!next) stopSession()
                    }}
                  >
                    Keep Sharing Between Captures
                  </MenuItem>
                  {sessionLive && (
                    <>
                      <span aria-hidden="true" className="mx-2 my-1 h-px bg-divider" />
                      <MenuItem onSelect={stopSession}>Stop Sharing</MenuItem>
                    </>
                  )}
                </PopoverContent>
              </Popover>

              <Button
                onClick={() => void handleCapture()}
                disabled={busy}
                className="ml-0.5 h-10 rounded-xl px-4 text-sm"
              >
                {phase.kind === "requesting"
                  ? "Waiting…"
                  : phase.kind === "saving"
                    ? "Saving…"
                    : "Capture"}
                {!busy && (
                  <Kbd className="bg-black/10 text-primary-foreground/70 shadow-none">↵</Kbd>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 pt-1 pb-0.5 text-[11px] font-medium tracking-[0.04em] text-subtle-foreground uppercase">
      {children}
    </div>
  )
}

function MenuItem({
  children,
  checked,
  disabled,
  hint,
  onSelect,
}: {
  children: React.ReactNode
  checked?: boolean
  disabled?: boolean
  hint?: string
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      disabled={disabled}
      onClick={onSelect}
      className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm text-foreground outline-none transition-control hover:bg-hover focus-visible:bg-hover disabled:pointer-events-none disabled:opacity-45"
    >
      <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
        {checked && <CheckIcon className="size-3.5" />}
      </span>
      <span className="flex flex-col">
        {children}
        {hint && <span className="text-[11px] text-subtle-foreground">{hint}</span>}
      </span>
    </button>
  )
}

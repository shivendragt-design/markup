import * as React from "react"
import { PlusIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { isDesktopApp } from "@/lib/desktop"
import { cn } from "@/lib/utils"
import { formatAnnotationNumber, type ScreenEntry } from "@/types/annotation"

interface ScreenStripProps {
  screens: ScreenEntry[]
  activeScreenId: string
  onSelectScreen: (id: string) => void
  onAddImages: () => void
  onDeleteScreen: (id: string) => void
  onResetCanvas: () => void
}

export function ScreenStrip({
  screens,
  activeScreenId,
  onSelectScreen,
  onAddImages,
  onDeleteScreen,
  onResetCanvas,
}: ScreenStripProps) {
  const totalAnnotations = screens.reduce(
    (sum, s) => sum + s.annotations.length,
    0
  )
  const stripRef = useTabStripOverflow(isDesktopApp ? activeScreenId : null)

  return (
    <div
      aria-label="Uploaded screenshots"
      className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-divider bg-background px-2.5"
    >
      {/* Horizontal scrollable thumbnails */}
      <div
        ref={stripRef}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 [scrollbar-width:none]",
          // Mac app: fade whichever edge has more tabs beyond it
          isDesktopApp &&
            "data-[fade-start]:[--fade-l:28px] data-[fade-end]:[--fade-r:28px] [mask-image:linear-gradient(to_right,transparent,black_var(--fade-l,0px),black_calc(100%-var(--fade-r,0px)),transparent)]"
        )}
      >
        {screens.map((screen, idx) => {
          const isActive = screen.id === activeScreenId
          const numStr = formatAnnotationNumber(idx + 1)

          return (
            <div
              key={screen.id}
              data-screen-id={screen.id}
              onClick={() => onSelectScreen(screen.id)}
              role="button"
              tabIndex={0}
              aria-current={isActive ? "true" : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onSelectScreen(screen.id)
                }
              }}
              className={cn(
                isDesktopApp ? "max-w-64" : "max-w-48",
                "group flex h-7.5 shrink-0 cursor-pointer items-center gap-2 rounded-md pr-1 pl-1 text-xs transition-control outline-none focus-visible:ring-2 focus-visible:ring-ring/40 active:scale-[0.98]",
                isActive
                  ? "bg-surface-raised text-foreground shadow-raised"
                  : "text-muted-foreground hover:bg-hover hover:text-foreground"
              )}
            >
              <img
                src={screen.asset.dataUrl}
                alt={screen.name}
                className="h-5 w-7 shrink-0 rounded-[4px] object-cover shadow-[0_0_0_1px_oklch(1_0_0/0.08)] light:shadow-[0_0_0_1px_oklch(0_0_0/0.1)]"
              />
              <span className="font-mono text-[11px] text-subtle-foreground">{numStr}</span>
              <span
                className="truncate font-medium"
                title={isDesktopApp ? screen.name : undefined}
              >
                {screen.name}
              </span>
              {screen.annotations.length > 0 && (
                <Badge
                  variant="secondary"
                  className={cn(
                    "h-4 min-w-4 px-1 font-mono text-[10px]",
                    isActive && "bg-selected text-foreground"
                  )}
                >
                  {screen.annotations.length}
                </Badge>
              )}

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Delete ${screen.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      onDeleteScreen(screen.id)
                    }}
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-[5px] text-subtle-foreground transition-control hover:bg-destructive/12 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                      isActive
                        ? "opacity-80 hover:opacity-100"
                        : "opacity-0 group-hover:opacity-100"
                    )}
                  >
                    <XIcon className="size-3" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Delete this image</TooltipContent>
              </Tooltip>
            </div>
          )
        })}

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              onClick={onAddImages}
              className="shrink-0"
              aria-label="Add more screenshots"
            >
              <PlusIcon data-icon="inline-start" />
              <span className="hidden sm:inline">Add</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Add more screenshots (upload, drop, or ⌘V)
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Right: Delete active / Reset canvas */}
      <div className="flex shrink-0 items-center gap-1">
        {screens.length > 1 && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onDeleteScreen(activeScreenId)}
                aria-label="Delete selected image"
                className="hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete selected image</TooltipContent>
          </Tooltip>
        )}

        <AlertDialog>
          <Tooltip>
            <TooltipTrigger asChild>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Reset canvas"
                  className="hover:bg-destructive/10 hover:text-destructive"
                >
                  <RotateCcwIcon data-icon="inline-start" />
                  <span className="hidden md:inline">Reset Canvas</span>
                </Button>
              </AlertDialogTrigger>
            </TooltipTrigger>
            <TooltipContent>
              Delete {screens.length === 1 ? "image" : "all images"} and reset
              canvas
            </TooltipContent>
          </Tooltip>

          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>Reset canvas?</AlertDialogTitle>
              <AlertDialogDescription>
                This deletes{" "}
                {screens.length === 1
                  ? "the uploaded image"
                  : `all ${screens.length} images`}
                {totalAnnotations > 0
                  ? ` and ${totalAnnotations} ${totalAnnotations === 1 ? "annotation" : "annotations"}`
                  : ""}{" "}
                and returns to an empty workspace.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction variant="destructive" onClick={onResetCanvas}>
                Reset Canvas
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}

/**
 * Mac app only (pass null to disable): marks which edges of the tab strip
 * hide more tabs (data-fade-start / data-fade-end), keeps the active tab in
 * view, and lets a regular mouse wheel scroll the strip sideways.
 */
function useTabStripOverflow(activeScreenId: string | null) {
  const ref = React.useRef<HTMLDivElement>(null)
  const enabled = activeScreenId !== null

  React.useEffect(() => {
    const el = ref.current
    if (!el || !enabled) return
    const update = () => {
      el.toggleAttribute("data-fade-start", el.scrollLeft > 1)
      el.toggleAttribute(
        "data-fade-end",
        el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      )
    }
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      if (el.scrollWidth <= el.clientWidth) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    update()
    el.addEventListener("scroll", update, { passive: true })
    el.addEventListener("wheel", onWheel, { passive: false })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    for (const child of el.children) ro.observe(child)
    return () => {
      el.removeEventListener("scroll", update)
      el.removeEventListener("wheel", onWheel)
      ro.disconnect()
    }
  })

  React.useEffect(() => {
    const el = ref.current
    if (!el || !activeScreenId) return
    const tab = el.querySelector<HTMLElement>(
      `[data-screen-id="${CSS.escape(activeScreenId)}"]`
    )
    if (!tab) return
    const pad = 32 // keep the tab clear of the fade
    const left = tab.offsetLeft - el.offsetLeft
    const right = left + tab.offsetWidth
    if (left - pad < el.scrollLeft) el.scrollLeft = Math.max(0, left - pad)
    else if (right + pad > el.scrollLeft + el.clientWidth) {
      const max = el.scrollWidth - el.clientWidth
      const target = right + pad - el.clientWidth
      el.scrollLeft = max - target < 48 ? max : target // snap to the end near it
    }
  }, [activeScreenId])

  return ref
}

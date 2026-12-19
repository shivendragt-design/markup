import * as React from "react"
import {
  CopyIcon,
  CopyPlusIcon,
  MessageSquarePlusIcon,
  Trash2Icon,
} from "lucide-react"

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
import { Input } from "@/components/ui/input"
import { Kbd } from "@/components/ui/kbd"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { SidebarResizer, useSidebarWidth } from "@/components/SidebarResizer"
import { isDesktopApp } from "@/lib/desktop"
import { getAnnotationBounds } from "@/lib/geometry"
import { cn } from "@/lib/utils"
import {
  formatAnnotationNumber,
  type Annotation,
} from "@/types/annotation"

interface FeedbackSidebarProps {
  title: string
  objective: string
  screenName: string
  screenNumber: number
  screenCount: number
  annotations: Annotation[]
  selectedId: string | null
  focusDescriptionRequest: { id: string; nonce: number } | null
  onBeginTransaction: () => void
  onCommitTransaction: () => void
  onLiveChangeTitle: (title: string) => void
  onLiveChangeObjective: (objective: string) => void
  onLiveChangeScreenName: (name: string) => void
  onLiveUpdateAnnotationField: (
    id: string,
    patch: Partial<Pick<Annotation, "label" | "description">>
  ) => void
  onSelectAnnotation: (id: string) => void
  onDuplicateAnnotation: (id: string) => void
  onDeleteAnnotation: (id: string) => void
  onClearAll: () => void
}

// Desktop app: the plus sets Duplicate apart from Copy Instructions
const DuplicateIcon = isDesktopApp ? CopyPlusIcon : CopyIcon

export function FeedbackSidebar({
  title,
  objective,
  screenName,
  screenNumber,
  screenCount,
  annotations,
  selectedId,
  focusDescriptionRequest,
  onBeginTransaction,
  onCommitTransaction,
  onLiveChangeTitle,
  onLiveChangeObjective,
  onLiveChangeScreenName,
  onLiveUpdateAnnotationField,
  onSelectAnnotation,
  onDuplicateAnnotation,
  onDeleteAnnotation,
  onClearAll,
}: FeedbackSidebarProps) {
  const [width, setWidth] = useSidebarWidth()
  const itemRefs = React.useRef<Record<string, HTMLDivElement | null>>({})
  const descriptionRefs = React.useRef<
    Record<string, HTMLTextAreaElement | null>
  >({})

  React.useEffect(() => {
    if (!selectedId) return
    const el = itemRefs.current[selectedId]
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" })
    }
  }, [selectedId])

  React.useEffect(() => {
    if (!focusDescriptionRequest) return
    const textarea = descriptionRefs.current[focusDescriptionRequest.id]
    if (textarea) {
      requestAnimationFrame(() => {
        textarea.focus()
      })
    }
  }, [focusDescriptionRequest])

  return (
    <aside
      aria-label="Feedback list"
      className={cn(
        "relative flex shrink-0 flex-col border-l border-divider bg-background",
        !isDesktopApp && "w-72 md:w-80 xl:w-96"
      )}
      style={isDesktopApp ? { width } : undefined}
    >
      {isDesktopApp && <SidebarResizer width={width} onWidthChange={setWidth} />}

      {/* Package header: title, objective, count & clear all */}
      <div className="flex flex-col gap-2 border-b border-divider px-3.5 pt-3 pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-[0.04em] text-subtle-foreground uppercase">
              Feedback
            </span>
            <Badge variant="secondary" className="font-mono">
              {annotations.length}{" "}
              {annotations.length === 1 ? "item" : "items"}
            </Badge>
          </div>

          {annotations.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="xs"
                  className="shrink-0 hover:bg-destructive/10 hover:text-destructive"
                  title="Clear all annotations"
                >
                  Clear All
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent size="sm">
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear all annotations?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes all {annotations.length} annotations and their
                    notes while keeping your screenshot. You can still undo this
                    action with ⌘Z.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction variant="destructive" onClick={onClearAll}>
                    Clear All
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>

        <Input
          value={title}
          placeholder="Feedback title (e.g. Checkout Header Polish)"
          aria-label="Feedback package title"
          onFocus={onBeginTransaction}
          onBlur={onCommitTransaction}
          onChange={(e) => onLiveChangeTitle(e.target.value)}
          className="h-8 font-medium"
        />

        <Input
          value={objective}
          placeholder="Goal (optional)"
          aria-label="Overall objective"
          onFocus={onBeginTransaction}
          onBlur={onCommitTransaction}
          onChange={(e) => onLiveChangeObjective(e.target.value)}
          className="h-8 text-xs text-muted-foreground focus-visible:text-foreground"
        />

        {screenCount > 1 && (
          <div className="flex items-center gap-1.5 pt-0.5">
            <span className="shrink-0 font-mono text-[11px] text-subtle-foreground">
              Screen {formatAnnotationNumber(screenNumber)}
            </span>
            <Input
              value={screenName}
              placeholder="Screen label..."
              aria-label="Active screenshot name"
              onFocus={onBeginTransaction}
              onBlur={onCommitTransaction}
              onChange={(e) => onLiveChangeScreenName(e.target.value)}
              className="h-7.5 flex-1 text-xs"
            />
          </div>
        )}
      </div>

      {/* Scrollable numbered list */}
      <ScrollArea
        className={cn(
          "flex-1",
          // Radix lays content out as a table that grows to fit the longest word;
          // block layout keeps cards inside the panel (long links in notes)
          isDesktopApp && "[&_[data-radix-scroll-area-viewport]>div]:block!"
        )}
      >
        {annotations.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-8 py-16 text-center">
            <div className="flex size-9 items-center justify-center rounded-lg bg-surface-raised text-muted-foreground shadow-raised">
              <MessageSquarePlusIcon className="size-4" />
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                No annotations yet
              </p>
              <p className="text-xs leading-relaxed text-subtle-foreground">
                Draw a rectangle, circle, arrow, or highlight on the screenshot
                to create your first numbered feedback item.
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 p-2.5">
            {annotations.map((ann) => {
              const isSelected = ann.id === selectedId
              const numLabel = formatAnnotationNumber(ann.number)
              const bounds = getAnnotationBounds(ann)

              return (
                <div
                  key={ann.id}
                  ref={(node) => {
                    itemRefs.current[ann.id] = node
                  }}
                  onClick={() => onSelectAnnotation(ann.id)}
                  className={cn(
                    "group flex flex-col gap-2 rounded-xl p-2.5 transition-control",
                    isSelected
                      ? "bg-surface-raised shadow-[inset_0_0_0_1px_var(--border-strong),var(--shadow-raised)]"
                      : "bg-card shadow-surface hover:bg-[color-mix(in_oklch,var(--card),white_2.5%)]"
                  )}
                >
                  {/* Item top row: number badge, editable label, actions */}
                  <div className="flex items-center gap-2">
                    <span
                      className="flex size-5.5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold text-white shadow-[inset_0_0_0_1px_oklch(0_0_0/0.15),0_1px_2px_oklch(0_0_0/0.3)]"
                      style={{ backgroundColor: ann.color }}
                    >
                      {numLabel}
                    </span>

                    <Input
                      value={ann.label}
                      placeholder={`Element ${numLabel}`}
                      aria-label={`Label for annotation ${numLabel}`}
                      onFocus={(e) => {
                        e.stopPropagation()
                        onSelectAnnotation(ann.id)
                        onBeginTransaction()
                      }}
                      onBlur={onCommitTransaction}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onLiveUpdateAnnotationField(ann.id, {
                          label: e.target.value,
                        })
                      }
                      className="h-7 flex-1 border-transparent bg-transparent px-1.5 text-sm font-medium shadow-none hover:border-transparent hover:bg-hover focus-visible:border-input focus-visible:bg-surface"
                    />

                    <div className="flex items-center gap-0.5">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Duplicate item ${numLabel}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              onDuplicateAnnotation(ann.id)
                            }}
                          >
                            <DuplicateIcon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          Duplicate <Kbd>⌘D</Kbd>
                        </TooltipContent>
                      </Tooltip>

                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            aria-label={`Delete item ${numLabel}`}
                            className="hover:bg-destructive/10 hover:text-destructive"
                            onClick={(e) => {
                              e.stopPropagation()
                              onDeleteAnnotation(ann.id)
                            }}
                          >
                            <Trash2Icon />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          Delete <Kbd>Del</Kbd>
                        </TooltipContent>
                      </Tooltip>
                    </div>
                  </div>

                  {/* Description input */}
                  <Textarea
                    ref={(node) => {
                      descriptionRefs.current[ann.id] = node
                    }}
                    value={ann.description}
                    rows={2}
                    placeholder="Describe the visual change you want..."
                    aria-label={`Instructions for annotation ${numLabel}`}
                    onFocus={(e) => {
                      e.stopPropagation()
                      onSelectAnnotation(ann.id)
                      onBeginTransaction()
                    }}
                    onBlur={onCommitTransaction}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onLiveUpdateAnnotationField(ann.id, {
                        description: e.target.value,
                      })
                    }
                    className="min-h-14 resize-none border-transparent bg-[oklch(0_0_0/0.16)] text-xs leading-relaxed shadow-none hover:border-border focus-visible:bg-[oklch(0_0_0/0.2)] light:bg-[oklch(0.2_0.01_60/0.04)] light:focus-visible:bg-[oklch(0.2_0.01_60/0.055)]"
                  />

                  {/* Subtle selected details footer */}
                  {isSelected && (
                    <>
                      <Separator />
                      <div className="flex items-center justify-between px-0.5 text-[11px] text-subtle-foreground">
                        <span className="font-mono">
                          {Math.round(bounds.x)},{Math.round(bounds.y)} ·{" "}
                          {Math.round(bounds.width)}×{Math.round(bounds.height)}
                          px
                        </span>
                        <span className="capitalize">{ann.type}</span>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </ScrollArea>
    </aside>
  )
}

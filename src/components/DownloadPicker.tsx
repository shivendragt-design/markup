import * as React from "react"
import { CheckIcon, DownloadIcon, MinusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import type { ScreenEntry } from "@/types/annotation"

interface DownloadPickerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  screens: ScreenEntry[]
  activeScreenId: string | null
  isExporting: boolean
  onDownload: (screens: ScreenEntry[]) => void
}

/** Lets the user choose which screenshots go into the feedback ZIP. */
export function DownloadPicker({
  open,
  onOpenChange,
  ...bodyProps
}: DownloadPickerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="grid-cols-[minmax(0,1fr)] sm:max-w-md"
        // Esc only closes the picker; it shouldn't also change the canvas tool
        onEscapeKeyDown={(e) => e.stopPropagation()}
      >
        {/* Mounted only while open, so each visit starts with a fresh selection */}
        <PickerBody {...bodyProps} />
      </DialogContent>
    </Dialog>
  )
}

function PickerBody({
  screens,
  activeScreenId,
  isExporting,
  onDownload,
}: Omit<DownloadPickerProps, "open" | "onOpenChange">) {
  const [selectedIds, setSelectedIds] = React.useState<ReadonlySet<string>>(
    () => new Set(activeScreenId ? [activeScreenId] : [])
  )

  const selected = screens.filter((s) => selectedIds.has(s.id))
  const allSelected = selected.length === screens.length

  const toggle = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Download feedback</DialogTitle>
        <DialogDescription>
          Choose which screenshots to include in the ZIP.
        </DialogDescription>
      </DialogHeader>

      <div className="-mx-2 flex flex-col gap-1">
        <PickerRow
          checked={allSelected}
          indeterminate={selected.length > 0 && !allSelected}
          disabled={isExporting}
          onChange={() =>
            setSelectedIds(
              allSelected ? new Set() : new Set(screens.map((s) => s.id))
            )
          }
        >
          <span className="flex-1 font-medium">Select all</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {selected.length} of {screens.length}
          </span>
        </PickerRow>

        <div aria-hidden="true" className="mx-2 h-px bg-divider" />

        <div
          role="group"
          aria-label="Screenshots"
          className="flex max-h-72 flex-col gap-0.5 overflow-y-auto"
        >
          {screens.map((screen) => {
            const count = screen.annotations.length
            return (
              <PickerRow
                key={screen.id}
                checked={selectedIds.has(screen.id)}
                disabled={isExporting}
                onChange={() => toggle(screen.id)}
              >
                <img
                  src={screen.asset.dataUrl}
                  alt=""
                  className="h-9 w-14 shrink-0 rounded-sm bg-canvas object-cover shadow-[0_0_0_1px_var(--divider)]"
                />
                <span className="min-w-0 flex-1 truncate">{screen.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {count === 0
                    ? "No annotations"
                    : `${count} annotation${count === 1 ? "" : "s"}`}
                </span>
              </PickerRow>
            )
          })}
        </div>
      </div>

      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">Cancel</Button>
        </DialogClose>
        <Button
          disabled={selected.length === 0 || isExporting}
          onClick={() => onDownload(selected)}
        >
          <DownloadIcon data-icon="inline-start" />
          {isExporting
            ? "Packaging..."
            : selected.length === 0
              ? "Download"
              : `Download ${selected.length} screenshot${selected.length === 1 ? "" : "s"}`}
        </Button>
      </DialogFooter>
    </>
  )
}

function PickerRow({
  checked,
  indeterminate = false,
  disabled,
  onChange,
  children,
}: {
  checked: boolean
  indeterminate?: boolean
  disabled: boolean
  onChange: () => void
  children: React.ReactNode
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate
  }, [indeterminate])

  return (
    <label className="relative flex shrink-0 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 transition-control hover:bg-hover has-focus-visible:bg-hover has-disabled:pointer-events-none has-disabled:opacity-50">
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-[5px] peer-focus-visible:ring-2 peer-focus-visible:ring-ring/60",
          checked || indeterminate
            ? "bg-primary text-primary-foreground"
            : "bg-surface shadow-[inset_0_0_0_1px_oklch(1_0_0/0.28)] light:bg-card light:shadow-[inset_0_0_0_1px_oklch(0.2_0.01_60/0.25)]"
        )}
      >
        {checked ? (
          <CheckIcon className="size-3" strokeWidth={3} />
        ) : indeterminate ? (
          <MinusIcon className="size-3" strokeWidth={3} />
        ) : null}
      </span>
      {children}
    </label>
  )
}

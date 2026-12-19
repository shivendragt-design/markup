import {
  ClipboardPasteIcon,
  ImageUpIcon,
  MonitorIcon,
  SparklesIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { isDesktopApp } from "@/lib/desktop"

interface EmptyWorkspaceProps {
  onOpenCapture: () => void
  onTriggerUpload: () => void
  isDragActive: boolean
}

export function EmptyWorkspace({
  onOpenCapture,
  onTriggerUpload,
  isDragActive,
}: EmptyWorkspaceProps) {
  return (
    <div className="flex flex-1 items-center justify-center bg-canvas p-6">
      <div
        className={
          isDragActive
            ? "w-full max-w-xl rounded-2xl bg-surface-raised p-2 shadow-[inset_0_0_0_1.5px_oklch(1_0_0/0.28),var(--shadow-float)] light:shadow-[inset_0_0_0_1.5px_oklch(0.2_0.01_60/0.25),var(--shadow-float)] transition-[background-color,box-shadow] duration-150 ease-[ease]"
            : "w-full max-w-xl rounded-2xl bg-background p-2 shadow-[inset_0_0_0_1px_var(--border),var(--shadow-raised)] transition-[background-color,box-shadow] duration-150 ease-[ease]"
        }
      >
        <Empty className="gap-5 py-12">
          <EmptyHeader>
            {!isDesktopApp && (
              <EmptyMedia variant="icon">
                <SparklesIcon />
              </EmptyMedia>
            )}
            <EmptyTitle>
              {isDragActive
                ? "Drop your screenshots to start annotating"
                : isDesktopApp
                  ? "Add a screenshot to start"
                  : "Capture or drop screenshots"}
            </EmptyTitle>
            <EmptyDescription>
              {isDesktopApp
                ? "Mark what should change and add a note to each mark. Markup turns them into instructions for Claude Code, Cursor, or any AI coding agent."
                : "Add one or multiple screenshots, highlight the exact UI areas you want changed, and export ready-to-use instructions for Claude Code, Cursor, or any AI coding agent."}
            </EmptyDescription>
          </EmptyHeader>

          <EmptyContent>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button size="lg" onClick={onOpenCapture}>
                <MonitorIcon data-icon="inline-start" />
                {isDesktopApp ? "Capture screen" : "Capture Screen"}
                {isDesktopApp && (
                  <span className="ml-0.5 text-primary-foreground/60">⌥S</span>
                )}
              </Button>
              <Button size="lg" variant="outline" onClick={onTriggerUpload}>
                <ImageUpIcon data-icon="inline-start" />
                {isDesktopApp ? "Upload image" : "Upload Image"}
              </Button>
            </div>

            {isDesktopApp ? (
              <>
                <p className="mt-3 text-xs text-muted-foreground">
                  Or paste with <Kbd>⌘V</Kbd>, or drop a PNG, JPG, or WebP here.
                </p>
                <p className="mt-1 text-[11px] text-subtle-foreground">
                  Everything stays on your Mac.
                </p>
              </>
            ) : (
              <>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ClipboardPasteIcon className="size-3.5" />
                    Paste anywhere with <Kbd>⌘V</Kbd> / <Kbd>Ctrl+V</Kbd>
                  </span>
                  <span className="text-subtle-foreground">•</span>
                  <span>Drag &amp; drop PNG, JPG, or WebP</span>
                </div>

                <p className="mt-1 max-w-md text-[11px] leading-relaxed text-subtle-foreground">
                  Works directly in Dia, Chrome, and modern desktop browsers—no
                  extension or account needed. Drafts stay privately on your device.
                </p>
              </>
            )}
          </EmptyContent>
        </Empty>
      </div>
    </div>
  )
}

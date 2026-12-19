import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ImageUpIcon,
  MonitorIcon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { isDesktopApp } from "@/lib/desktop"
import { cn } from "@/lib/utils"
import type { ScreenshotAsset } from "@/types/annotation"

const DOWNLOAD_LABEL = isDesktopApp
  ? "Download Feedback"
  : "Download Feedback Package"

interface TopToolbarProps {
  asset: ScreenshotAsset | null
  screenCount: number
  canUndo: boolean
  canRedo: boolean
  isExporting: boolean
  justCopied: boolean
  lastSavedAt: number | null
  onOpenCapture: () => void
  onTriggerUpload: () => void
  onUndo: () => void
  onRedo: () => void
  onCopyInstructions: () => void
  onDownloadPackage: () => void
}

export function TopToolbar({
  asset,
  screenCount,
  canUndo,
  canRedo,
  isExporting,
  justCopied,
  lastSavedAt,
  onOpenCapture,
  onTriggerUpload,
  onUndo,
  onRedo,
  onCopyInstructions,
  onDownloadPackage,
}: TopToolbarProps) {
  return (
    <header className="relative z-10 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-divider bg-background px-3">
      {/* Left: Brand + asset status */}
      <div className="flex min-w-0 items-center gap-3">
        <div className={cn("flex items-center gap-2", isDesktopApp && "hidden")}>
          <div className="flex size-6.5 items-center justify-center rounded-md bg-[linear-gradient(180deg,var(--primary),color-mix(in_oklch,var(--primary),black_12%))] text-primary-foreground shadow-raised">
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="size-3.5"
              aria-hidden="true"
            >
              <rect
                x="3.25"
                y="3.25"
                width="13.5"
                height="13.5"
                rx="3"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <circle cx="10" cy="10" r="2.75" fill="currentColor" />
            </svg>
          </div>
          <span className="text-sm font-semibold tracking-[-0.01em] text-foreground">
            Pinpoint
          </span>
        </div>

        {asset && (
          <div className="hidden items-center gap-2 lg:flex">
            {!isDesktopApp && (
              <Separator orientation="vertical" className="my-auto h-3.5" />
            )}
            <Badge variant="secondary" className="shrink-0 font-mono">
              {asset.width} × {asset.height}
            </Badge>
            {screenCount > 1 && (
              <Badge variant="secondary" className="shrink-0 font-mono">
                {screenCount} images
              </Badge>
            )}
            {lastSavedAt && (
              <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-subtle-foreground before:size-1 before:rounded-full before:bg-success/70">
                Saved locally
              </span>
            )}
          </div>
        )}
      </div>

      {/* Center: Capture, Upload, Undo/Redo */}
      <div className="flex shrink-0 items-center gap-1 rounded-lg bg-surface p-0.5 shadow-[inset_0_0_0_1px_var(--divider)]">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              onClick={onOpenCapture}
              aria-label="Capture Screen"
            >
              <MonitorIcon data-icon="inline-start" />
              <span className="hidden md:inline">Capture Screen</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Capture screen, app window, or browser tab
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              onClick={onTriggerUpload}
              aria-label="Add Images"
            >
              <ImageUpIcon data-icon="inline-start" />
              <span className="hidden md:inline">
                {asset ? "Add Images" : "Upload Image"}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Upload one or more screenshots, or paste with ⌘V
          </TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="mx-0.5 my-auto h-3.5" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo"
            >
              <Undo2Icon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Undo <Kbd>⌘Z</Kbd>
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo"
            >
              <Redo2Icon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Redo <Kbd>⌘⇧Z</Kbd>
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Right: Export actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              disabled={!asset}
              onClick={onCopyInstructions}
              aria-label="Copy Instructions"
            >
              {justCopied ? (
                <CheckIcon data-icon="inline-start" />
              ) : (
                <CopyIcon data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {justCopied ? "Copied" : "Copy Instructions"}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Copy AI agent Markdown instructions to clipboard
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="sm"
              disabled={!asset || isExporting}
              onClick={onDownloadPackage}
              aria-label={DOWNLOAD_LABEL}
            >
              <DownloadIcon data-icon="inline-start" />
              <span className="hidden sm:inline">
                {isExporting ? "Packaging..." : DOWNLOAD_LABEL}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {isDesktopApp
              ? "Download ZIP with annotated screenshots, Markdown, and metadata"
              : "Download ZIP with original, annotated, Markdown, and metadata"}
          </TooltipContent>
        </Tooltip>
      </div>
    </header>
  )
}

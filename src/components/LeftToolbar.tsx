import { Slider as DialSlider } from "dialkit"
import "dialkit/styles.css"
import {
  ArrowUpRightIcon,
  CheckIcon,
  CircleIcon,
  HighlighterIcon,
  MoonIcon,
  MousePointer2Icon,
  SlidersHorizontalIcon,
  SquareIcon,
  SunIcon,
  TypeIcon,
} from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { isDesktopApp } from "@/lib/desktop"
import { cn } from "@/lib/utils"
import {
  ANNOTATION_COLORS,
  type AnnotationStyle,
  type ToolType,
} from "@/types/annotation"

interface LeftToolbarProps {
  activeTool: ToolType
  style: AnnotationStyle
  disabled: boolean
  onSelectTool: (tool: ToolType) => void
  onChangeStyle: (patch: Partial<AnnotationStyle>) => void
}

interface ToolItem {
  id: ToolType
  label: string
  shortcut: string
  icon: React.ComponentType
}

const TOOLS: ToolItem[] = [
  { id: "select", label: "Select & Move", shortcut: "V", icon: MousePointer2Icon },
  { id: "rect", label: "Rectangle", shortcut: "R", icon: SquareIcon },
  { id: "circle", label: "Circle", shortcut: "C", icon: CircleIcon },
  { id: "arrow", label: "Arrow", shortcut: "A", icon: ArrowUpRightIcon },
  {
    id: "highlighter",
    label: "Freehand Highlighter",
    shortcut: "H",
    icon: HighlighterIcon,
  },
  { id: "text", label: "Text Annotation", shortcut: "T", icon: TypeIcon },
]

export function LeftToolbar({
  activeTool,
  style,
  disabled,
  onSelectTool,
  onChangeStyle,
}: LeftToolbarProps) {
  return (
    <aside
      aria-label="Annotation tools"
      className="flex w-12 shrink-0 flex-col items-center gap-2 border-r border-divider bg-background py-2.5"
    >
      <div className="flex flex-col items-center gap-0.5">
        {TOOLS.map((tool) => {
          const Icon = tool.icon
          const isActive = activeTool === tool.id
          return (
            <Tooltip key={tool.id}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={disabled}
                  onClick={() => onSelectTool(tool.id)}
                  aria-label={tool.label}
                  aria-pressed={isActive}
                  className={cn(
                    // Tools switch by keyboard (V/R/C/A/H/T) many times a day:
                    // state colour changes are instant; only press scale animates.
                    "[transition:scale_var(--duration-fast)_var(--ease-out)]! [&_svg]:size-[17px]",
                    isActive &&
                      "bg-[oklch(1_0_0/0.11)] text-foreground shadow-[inset_0_1px_0_0_oklch(1_0_0/0.06),0_1px_2px_0_oklch(0_0_0/0.3)] hover:bg-[oklch(1_0_0/0.13)] light:bg-card light:shadow-raised light:hover:bg-card"
                  )}
                >
                  <Icon />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">
                {tool.label} <Kbd>{tool.shortcut}</Kbd>
              </TooltipContent>
            </Tooltip>
          )
        })}
      </div>

      <Separator className="w-5" />

      <Popover>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                disabled={disabled}
                aria-label="Annotation styling"
                className="relative"
              >
                <SlidersHorizontalIcon />
                <span
                  className="absolute right-1.5 bottom-1.5 size-2 rounded-full ring-2 ring-background"
                  style={{ backgroundColor: style.color }}
                />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">
            Color, stroke &amp; highlight style
          </TooltipContent>
        </Tooltip>

        <PopoverContent side="right" align="start" className="w-64 gap-3.5">
          <PopoverHeader>
            <PopoverTitle className="text-[11px] font-medium tracking-[0.04em] text-subtle-foreground uppercase">
              Annotation Style
            </PopoverTitle>
          </PopoverHeader>

          <div className="flex flex-col gap-4">
            {/* Color swatches */}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Color</span>
              <div className="flex items-center gap-2.5">
                {ANNOTATION_COLORS.map((swatch) => {
                  const selected = style.color === swatch.value
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.name}
                      aria-label={swatch.name}
                      onClick={() => onChangeStyle({ color: swatch.value })}
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full shadow-[inset_0_0_0_1px_oklch(1_0_0/0.12)] light:shadow-[inset_0_0_0_1px_oklch(0_0_0/0.1)] transition-[scale,box-shadow] duration-150 ease-out active:scale-95 focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 focus-visible:ring-offset-popover focus-visible:outline-none",
                        selected && "ring-[1.5px] ring-foreground/80 ring-offset-2 ring-offset-popover"
                      )}
                      style={{ backgroundColor: swatch.value }}
                    >
                      {selected && (
                        <CheckIcon className="size-3.5 text-white" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <Separator />

            {/* Stroke & highlight controls — DialKit sliders (drag, arrow keys, or Enter to type) */}
            <div className="pinpoint-dial dialkit-root flex flex-col gap-1.5">
              <DialSlider
                label="Border thickness"
                value={style.strokeWidth}
                min={1}
                max={8}
                step={1}
                unit="px"
                onChange={(next) => onChangeStyle({ strokeWidth: next })}
              />
              <DialSlider
                label="Shape fill opacity"
                value={Math.round(style.fillOpacity * 100)}
                min={0}
                max={35}
                step={1}
                unit="%"
                onChange={(next) => onChangeStyle({ fillOpacity: next / 100 })}
              />
              <DialSlider
                label="Highlighter thickness"
                value={style.highlighterWidth}
                min={10}
                max={44}
                step={2}
                unit="px"
                onChange={(next) =>
                  onChangeStyle({ highlighterWidth: next })
                }
              />
            </div>
          </div>
        </PopoverContent>
      </Popover>

      {isDesktopApp && <ThemeToggle />}
    </aside>
  )
}

/** Mac app only: switch between Evolved Dark and the off-white light theme. */
function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const isLight = theme === "light"
  const label = isLight ? "Switch to dark mode" : "Switch to light mode"
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={() => setTheme(isLight ? "dark" : "light")}
          className="mt-auto text-muted-foreground hover:text-foreground [&_svg]:size-[17px]"
        >
          {isLight ? <MoonIcon /> : <SunIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

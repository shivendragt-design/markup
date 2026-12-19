import appIcon from "@/assets/app-icon.png"

/**
 * Mac app only: the window's title bar. The native bar is hidden
 * (titleBarStyle "Overlay"), so this strip leaves room for the traffic
 * lights, is draggable, and shows the app icon and name in the center.
 */
export function AppTitleBar() {
  return (
    <div
      data-tauri-drag-region
      className="relative flex h-7 shrink-0 select-none items-center justify-center bg-background"
    >
      <div className="pointer-events-none flex items-center gap-1.5">
        <img
          src={appIcon}
          alt=""
          className="size-4 rounded-[4px]"
          draggable={false}
        />
        <span className="text-[13px] font-semibold tracking-[-0.01em] text-foreground">
          Markup
        </span>
      </div>
    </div>
  )
}

import * as React from "react"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-md px-2.5 py-1 text-sm border border-input bg-surface shadow-[inset_0_1px_2px_0_oklch(0_0_0/0.12)] light:shadow-[inset_0_1px_2px_0_oklch(0_0_0/0.04)] light:focus-visible:bg-card transition-[color,background-color,border-color,box-shadow] duration-150 ease-[ease] outline-none placeholder:text-subtle-foreground hover:border-border-strong focus-visible:border-[color-mix(in_oklch,var(--ring),transparent_55%)] focus-visible:bg-[color-mix(in_oklch,var(--surface),white_2%)] focus-visible:ring-2 focus-visible:ring-ring/15 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive/60 aria-invalid:ring-2 aria-invalid:ring-destructive/20 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export { Input }

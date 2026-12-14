// Tremor Input [v2.0.0]

import * as React from "react"
import { cn } from "@/shared/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      tremor-id="tremor-raw"
      className={cn(
        // text-base below sm prevents iOS focus zoom (16px minimum).
        "relative block h-11 w-full min-w-0 appearance-none sm:h-10 rounded-md border px-2.5 py-2 text-base shadow-elev-recessed outline-hidden transition-[border-color,background-color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)] sm:text-sm",
        "border-border-standard",
        "text-text",
        "placeholder:text-outline",
        "bg-input-bg",
        "hover:border-border-strong",
        "disabled:border-border-standard disabled:bg-surface-disabled disabled:text-outline",
        "file:-my-2 file:-ml-2.5 file:cursor-pointer file:rounded-l-[5px] file:rounded-r-none file:border-0 file:px-3 file:py-2 file:outline-hidden focus:outline-hidden disabled:pointer-events-none file:disabled:pointer-events-none",
        "file:border-solid file:border-border-standard file:bg-surface-low file:text-text-muted file:hover:bg-hover-subtle",
        "file:[border-inline-end-width:1px] file:[margin-inline-end:0.75rem]",
        "focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20",
        "aria-invalid:border-danger aria-invalid:bg-surface focus:aria-invalid:ring-2 focus:aria-invalid:ring-danger/20",
        "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      {...props}
    />
  )
}

export { Input }

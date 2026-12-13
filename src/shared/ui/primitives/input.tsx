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
        "relative block h-10 w-full min-w-0 appearance-none rounded-md border px-2.5 py-2 shadow-elev-recessed outline-hidden transition-[border-color,background-color,box-shadow] duration-[var(--motion-hover)] ease-[var(--ease-out)] sm:text-sm",
        "border-border-standard dark:border-gray-800",
        "text-text dark:text-gray-50",
        "placeholder:text-outline dark:placeholder-gray-500",
        "bg-input-bg dark:bg-gray-950",
        "hover:border-border-strong",
        "disabled:border-border-standard disabled:bg-surface-disabled disabled:text-outline",
        "dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-500",
        "file:-my-2 file:-ml-2.5 file:cursor-pointer file:rounded-l-[5px] file:rounded-r-none file:border-0 file:px-3 file:py-2 file:outline-hidden focus:outline-hidden disabled:pointer-events-none file:disabled:pointer-events-none",
        "file:border-solid file:border-border-standard file:bg-surface-low file:text-text-muted file:hover:bg-hover-subtle dark:file:border-gray-800 dark:file:bg-gray-950 dark:file:hover:bg-gray-900/20",
        "file:[border-inline-end-width:1px] file:[margin-inline-end:0.75rem]",
        "focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 dark:focus:border-blue-700 dark:focus:ring-blue-700/30",
        "aria-invalid:border-danger aria-invalid:bg-surface focus:aria-invalid:ring-2 focus:aria-invalid:ring-danger/20 dark:aria-invalid:ring-red-400/20",
        "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      {...props}
    />
  )
}

export { Input }

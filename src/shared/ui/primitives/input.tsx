import * as React from "react"

import { cn } from "@/shared/lib/utils"

// Adapted from Tremor Input [v2.0.0] with subtle recessed interior for figure-ground contrast
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "relative block h-10 pointer-coarse:h-11 w-full min-w-0 appearance-none rounded-md border px-3 py-2 shadow-xs outline-hidden transition-[background-color,border-color,box-shadow] duration-150 sm:text-sm",
        "border-gray-300 bg-[#f6f8fb] text-gray-900 placeholder:text-gray-400 hover:border-gray-400 hover:bg-[#f1f5f9]",
        "dark:border-gray-800 dark:bg-gray-950 dark:text-gray-50 dark:placeholder:text-gray-500",
        "disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-400",
        "file:-my-2 file:-ml-3 file:mr-3 file:cursor-pointer file:rounded-l-[5px] file:rounded-r-none file:border-0 file:border-r file:border-solid file:border-gray-300 file:bg-gray-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-gray-600 file:hover:bg-gray-100",
        "focus-visible:border-primary focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-primary/20",
        "aria-invalid:border-destructive/75 aria-invalid:bg-white focus-visible:aria-invalid:border-destructive focus-visible:aria-invalid:ring-2 focus-visible:aria-invalid:ring-destructive/15",
        "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      {...props}
    />
  )
}

export { Input }

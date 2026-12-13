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
        "relative block h-10 w-full min-w-0 appearance-none rounded-md border px-2.5 py-2 shadow-xs outline-hidden transition sm:text-sm",
        "border-gray-300 dark:border-gray-800",
        "text-gray-900 dark:text-gray-50",
        "placeholder-gray-400 dark:placeholder-gray-500",
        "bg-[#f6f8fb] dark:bg-gray-950",
        "disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-400",
        "dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-500",
        "file:-my-2 file:-ml-2.5 file:cursor-pointer file:rounded-l-[5px] file:rounded-r-none file:border-0 file:px-3 file:py-2 file:outline-hidden focus:outline-hidden disabled:pointer-events-none file:disabled:pointer-events-none",
        "file:border-solid file:border-gray-300 file:bg-gray-50 file:text-gray-500 file:hover:bg-gray-100 dark:file:border-gray-800 dark:file:bg-gray-950 dark:file:hover:bg-gray-900/20",
        "file:[border-inline-end-width:1px] file:[margin-inline-end:0.75rem]",
        "focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-200 dark:focus:border-blue-700 dark:focus:ring-blue-700/30",
        "aria-invalid:border-red-500 aria-invalid:bg-white focus:aria-invalid:ring-2 focus:aria-invalid:ring-red-200 dark:aria-invalid:ring-red-400/20",
        "[&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden",
        className,
      )}
      {...props}
    />
  )
}

export { Input }

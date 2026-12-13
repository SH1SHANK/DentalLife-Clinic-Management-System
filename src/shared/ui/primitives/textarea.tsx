// Tremor Textarea [v1.0.0]

import * as React from "react"
import { cn } from "@/shared/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      tremor-id="tremor-raw"
      className={cn(
        "flex field-sizing-content min-h-[4rem] w-full rounded-md border px-3 py-1.5 shadow-xs outline-hidden transition-colors sm:text-sm",
        "text-gray-900 dark:text-gray-50",
        "border-gray-300 dark:border-gray-800",
        "bg-[#f6f8fb] dark:bg-gray-950",
        "placeholder-gray-400 dark:placeholder-gray-500",
        "disabled:border-gray-300 disabled:bg-gray-100 disabled:text-gray-300",
        "dark:disabled:border-gray-700 dark:disabled:bg-gray-800 dark:disabled:text-gray-500",
        "focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-200 dark:focus:border-blue-700 dark:focus:ring-blue-700/30",
        "aria-invalid:border-red-500 aria-invalid:bg-white focus:aria-invalid:ring-2 focus:aria-invalid:ring-red-200 dark:aria-invalid:ring-red-400/20",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }

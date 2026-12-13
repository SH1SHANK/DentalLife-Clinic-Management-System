// Tremor Label [v1.0.0]

import * as React from "react"
import * as LabelPrimitive from "@radix-ui/react-label"

import { cn } from "@/shared/lib/utils"

function Label({
  className,
  ...props
}: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      tremor-id="tremor-raw"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium text-gray-900 select-none dark:text-gray-50 group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:text-gray-400 peer-disabled:cursor-not-allowed peer-disabled:text-gray-400",
        className,
      )}
      {...props}
    />
  )
}

export { Label }

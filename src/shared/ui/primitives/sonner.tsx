import * as React from "react"
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { isDarkTheme, useWorkspacePreferences } from "@/shared/lib/preferences"

const Toaster = ({ ...props }: ToasterProps) => {
  const prefs = useWorkspacePreferences()
  const [isMobile, setIsMobile] = React.useState(false)

  React.useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)")
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener("change", update)
    return () => mq.removeEventListener("change", update)
  }, [])

  return (
    <Sonner
      theme={isDarkTheme(prefs.theme) ? "dark" : "light"}
      visibleToasts={3}
      gap={8}
      closeButton
      position={isMobile ? "bottom-center" : "top-right"}
      mobileOffset={{ bottom: "96px" }}
      duration={6000}
      className="toaster group app-shell-layer"
      toastOptions={{
        classNames: {
          toast: "!text-base !leading-snug !min-h-12 shadow-(--shadow-elev-6)",
          title: "!text-base !font-medium",
          description: "!text-base",
          actionButton:
            "!text-base !font-semibold !min-h-10 !px-3 !rounded-md",
        },
      }}
      icons={{
        success: <CircleCheckIcon className="size-5" />,
        info: <InfoIcon className="size-5" />,
        warning: <TriangleAlertIcon className="size-5" />,
        error: <OctagonXIcon className="size-5" />,
        loading: <Loader2Icon className="size-5 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }

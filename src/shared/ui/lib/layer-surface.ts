import { createContext } from "react"

/** Portaled menus and popovers carry `.app-shell-layer` so they inherit surface palette tokens. */
export const layerClassName =
  "app-shell-layer z-[var(--z-dropdown)] rounded-md border border-(--shell-border) bg-(--shell-menu) p-1 text-(--shell-foreground) shadow-(--shell-menu-shadow) outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-150"

export const ScopedDarkContext = createContext(false)

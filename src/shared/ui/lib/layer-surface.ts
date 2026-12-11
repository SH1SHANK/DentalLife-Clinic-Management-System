import {
  createContext,
  useCallback,
  useEffect,
  useState,
  type RefObject,
} from "react"

/** Portaled menus and popovers carry `.app-shell-layer` so they inherit surface palette tokens. */
export const layerClassName =
  "app-shell-layer z-[var(--z-dropdown)] rounded-md border border-(--shell-border) bg-(--shell-menu) p-1 text-(--shell-foreground) shadow-(--shell-menu-shadow) outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-150"

export type HoverHighlight = {
  show: (element: HTMLElement) => void
  hide: () => void
}

export const HoverHighlightContext = createContext<HoverHighlight | null>(null)
export const ScopedDarkContext = createContext(false)

export function useScopedDark(
  ref: RefObject<HTMLElement | null>,
  className?: string,
) {
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => setIsDark(element.closest(".dark") !== null)
    update()
    if (typeof MutationObserver === "undefined") return
    const observer = new MutationObserver(update)
    for (
      let node: HTMLElement | null = element;
      node;
      node = node.parentElement
    ) {
      observer.observe(node, { attributes: true, attributeFilter: ["class"] })
    }
    return () => observer.disconnect()
  }, [ref, className])

  return isDark
}

export function useControllableState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange?: (next: T) => void,
) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue)
  const isControlled = value !== undefined
  const setValue = useCallback(
    (next: T) => {
      if (!isControlled) setUncontrolledValue(next)
      onChange?.(next)
    },
    [isControlled, onChange],
  )
  return [isControlled ? value : uncontrolledValue, setValue] as const
}

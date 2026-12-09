import {
  createContext,
  useCallback,
  useEffect,
  useState,
  type RefObject,
} from "react"

export const EASE_OUT = [0.25, 1, 0.5, 1] as const

/** The hover highlight glides after the pointer. */
export const FOLLOW_SPRING = {
  type: "spring",
  stiffness: 650,
  damping: 45,
  mass: 0.5,
} as const

/** The active pill slides to the chosen item. */
export const PILL_SPRING = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.7,
} as const

/** Menus and popovers settle from a slight squash with a small overshoot. */
export const LAYER_SPRING = {
  type: "spring",
  stiffness: 560,
  damping: 26,
  mass: 0.7,
} as const

/** Portaled menus and popovers carry `.app-shell-layer` so they inherit surface palette tokens. */
export const layerClassName =
  "app-shell-layer z-50 rounded-md border border-(--shell-border) bg-(--shell-menu) p-1 text-(--shell-foreground) shadow-(--shell-menu-shadow) outline-none"

export function layerMotion(reduceMotion: boolean) {
  if (reduceMotion) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0 },
    }
  }
  return {
    initial: { opacity: 0, scaleX: 0.92, scaleY: 0.86, filter: "blur(8px)" },
    animate: {
      opacity: 1,
      scaleX: 1,
      scaleY: 1,
      filter: "blur(0px)",
      transition: {
        ...LAYER_SPRING,
        opacity: { duration: 0.16, ease: EASE_OUT },
        filter: { duration: 0.24, ease: EASE_OUT },
      },
    },
    exit: {
      opacity: 0,
      scaleX: 0.96,
      scaleY: 0.94,
      filter: "blur(4px)",
      transition: { duration: 0.14, ease: EASE_OUT },
    },
  }
}

export type HoverHighlight = {
  show: (element: HTMLElement) => void
  hide: () => void
}

export const HoverHighlightContext = createContext<HoverHighlight | null>(null)
export const LayerOpenContext = createContext(false)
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

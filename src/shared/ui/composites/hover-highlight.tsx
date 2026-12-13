import {
  createContext,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { cn } from "@/shared/lib/utils"

export type HoverHighlight = {
  show: (element: HTMLElement) => void
  hide: () => void
}

export const HoverHighlightContext = createContext<HoverHighlight | null>(null)

/**
 * Shared hover highlight that glides between items in a list or tab bar.
 */
export function HoverHighlightList({
  className,
  highlightClassName = "rounded-lg bg-(--shell-hover)",
  children,
}: {
  className?: string
  highlightClassName?: string
  children: ReactNode
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [rect, setRect] = useState({ x: 0, y: 0, width: 0, height: 0, visible: false })
  const isShown = useRef(false)
  const hiddenAt = useRef(0)

  const show = useCallback((element: HTMLElement) => {
    const list = listRef.current
    if (!list) return
    let top = 0
    let left = 0
    for (
      let node: HTMLElement | null = element;
      node && node !== list;
      node = node.offsetParent as HTMLElement | null
    ) {
      top += node.offsetTop
      left += node.offsetLeft
    }
    isShown.current = true
    setRect({
      x: left,
      y: top,
      width: element.offsetWidth,
      height: element.offsetHeight,
      visible: true,
    })
  }, [])

  const hide = useCallback(() => {
    if (!isShown.current) return
    isShown.current = false
    hiddenAt.current = performance.now()
    setRect((prev) => ({ ...prev, visible: false }))
  }, [])

  const highlight = useMemo(() => ({ show, hide }), [show, hide])

  return (
    <HoverHighlightContext.Provider value={highlight}>
      <div
        ref={listRef}
        className={cn("relative", className)}
        onPointerLeave={hide}
      >
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute left-0 top-0 transition-[transform,width,height,opacity] duration-150 ease-out motion-reduce:transition-none",
            highlightClassName,
          )}
          style={{
            transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
            width: rect.width,
            height: rect.height,
            opacity: rect.visible ? 1 : 0,
          }}
        />
        {children}
      </div>
    </HoverHighlightContext.Provider>
  )
}

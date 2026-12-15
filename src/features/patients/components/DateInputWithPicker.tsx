import { currentDate, currentYear } from "@/shared/lib/date"
import * as React from "react"
import { CalendarDays } from "lucide-react"
import { Button } from "@/shared/ui/primitives/button"
import { Calendar } from "@/shared/ui/primitives/calendar"
import { Input } from "@/shared/ui/primitives/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import {
  formatDateDDMMYYYY,
  formatDateIN,
  isValidDateKey,
  parseDateDDMMYYYY,
} from "@/shared/lib/date"
import { cn } from "@/shared/lib/utils"

interface DateInputWithPickerProps {
  id: string
  name?: string
  /** YYYY-MM-DD, or "" when unset. */
  value: string
  onChange: (isoDate: string) => void
  disabled?: boolean
  placeholder?: string
  /** Inclusive YYYY-MM-DD bounds; out-of-range dates are rejected. */
  min?: string
  max?: string
  className?: string
}

function parseDateKey(key: string): Date | null {
  if (!isValidDateKey(key)) return null
  const [y, m, d] = key.split("-").map(Number)
  return new Date(y, m - 1, d, 12)
}

function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/**
 * Parses a complete pasted/typed date — DDMMYYYY (8 digits), DD-MM-YYYY,
 * DD/MM/YYYY, DD.MM.YYYY, or YYYY-MM-DD — to a YYYY-MM-DD key, else null. Calendar
 * validity (leap years, month lengths, 1900–2100 window) is delegated to
 * parseDateDDMMYYYY / isValidDateKey.
 */
function parseCompleteDateKey(raw: string): string | null {
  // Pasted text often carries stray whitespace/newlines between segments
  // ("12 / 03\n2026"); stripping all of it keeps normalization predictable.
  const compact = raw.replace(/\s+/g, "")
  if (!compact) return null
  if (/^\d{8}$/.test(compact)) {
    const reformatted = `${compact.slice(0, 2)}/${compact.slice(2, 4)}/${compact.slice(4)}`
    return parseDateDDMMYYYY(reformatted)
  }
  if (isValidDateKey(compact)) return compact
  // Dot separators are common in copied dates; parseDateDDMMYYYY takes / or -.
  return parseDateDDMMYYYY(compact.replaceAll(".", "/"))
}

/** True when the text is shaped like a complete date (valid or not). */
function isCompleteDateShape(raw: string): boolean {
  const compact = raw.replace(/\s+/g, "")
  return (
    /^\d{8}$/.test(compact) ||
    /^\d{1,2}-\d{1,2}-\d{4}$/.test(compact) ||
    /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(compact) ||
    /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(compact) ||
    /^\d{4}-\d{2}-\d{2}$/.test(compact)
  )
}

/**
 * Editable date field: type DD/MM/YYYY (or YYYY-MM-DD) directly, paste a
 * complete date (DDMMYYYY, DD-MM-YYYY or DD/MM/YYYY — normalized to the
 * displayed format with the caret left at the end), or pick from the
 * calendar popover with month/year selects. Typing commits on blur/Enter
 * and only within min/max bounds; invalid or out-of-range text reverts to
 * the previous valid value with aria-invalid. Partial paste fragments are
 * inserted natively and validated on commit, so typing is never reformatted
 * mid-edit. Matches standard input dimensions (40px). Disabled fields render
 * as a refined read-only surface with the actual value.
 */
export function DateInputWithPicker({
  id,
  name,
  value,
  onChange,
  disabled,
  placeholder = "DD/MM/YYYY",
  min,
  max,
  className,
}: DateInputWithPickerProps) {
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState(() => (value ? formatDateDDMMYYYY(value) : ""))
  const [invalid, setInvalid] = React.useState(false)
  const selected = parseDateKey(value)
  const [month, setMonth] = React.useState<Date>(() => selected ?? new Date())

  // External value changes (picker selection, form reset/hydration) re-sync
  // during render (adjust-state pattern) instead of an effect cascade.
  const [prevValue, setPrevValue] = React.useState(value)
  if (value !== prevValue) {
    setPrevValue(value)
    setText(value ? formatDateDDMMYYYY(value) : "")
    setInvalid(false)
  }
  const [prevOpen, setPrevOpen] = React.useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setMonth(selected ?? currentDate())
  }

  const yearRange = React.useMemo(() => {
    const currentYearValue = currentYear()
    const from = min ? Number(min.slice(0, 4)) : currentYearValue - 130
    const to = max ? Number(max.slice(0, 4)) : currentYearValue + 10
    return { from: Math.min(from, to), to: Math.max(from, to) }
  }, [min, max])

  const inputRef = React.useRef<HTMLInputElement>(null)
  // Set only by paste normalization so the caret lands at the end of the
  // rewritten text (after the controlled value commits) without ever
  // reformatting or moving the caret during ordinary typing.
  const caretAtEndPendingRef = React.useRef(false)
  const placeCaretAtEnd = React.useCallback(() => {
    const node = inputRef.current
    if (!node) return
    try {
      node.setSelectionRange(node.value.length, node.value.length)
    } catch {
      // Text inputs always support selection; ignore exotic test doubles.
    }
  }, [])
  React.useEffect(() => {
    if (!caretAtEndPendingRef.current) return
    caretAtEndPendingRef.current = false
    placeCaretAtEnd()
  }, [text, placeCaretAtEnd])

  if (disabled) {
    return (
      <div
        id={id}
        aria-readonly="true"
        className={cn(
          "flex h-10 w-full min-w-0 items-center truncate rounded-lg border border-border bg-surface-low px-3 text-sm text-text tabular-nums",
          className,
        )}
      >
        {selected ? formatDateIN(value) : placeholder}
      </div>
    )
  }

  const commitText = () => {
    const trimmed = text.trim()
    if (!trimmed) {
      if (value) onChange("")
      setInvalid(false)
      return
    }
    const key = parseCompleteDateKey(trimmed)
    if (!key || (min && key < min) || (max && key > max)) {
      setInvalid(true)
      setText(value ? formatDateDDMMYYYY(value) : "")
      return
    }
    setInvalid(false)
    if (key !== value) onChange(key)
    setText(formatDateDDMMYYYY(key))
  }

  const moveCaretToEnd = () => {
    caretAtEndPendingRef.current = true
    // Fallback for pastes whose normalized text equals the current text (no
    // state change, so the effect above never runs): rAF fires after the
    // controlled value has committed.
    window.requestAnimationFrame(() => {
      caretAtEndPendingRef.current = false
      placeCaretAtEnd()
    })
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData("text/plain") || e.clipboardData?.getData("text") || ""
    if (!pasted.trim()) return
    const parsed = parseCompleteDateKey(pasted)
    // Partial fragments (e.g. pasting just a day) insert natively and are
    // validated on blur/Enter like typed text — never fought mid-edit.
    if (!parsed && !isCompleteDateShape(pasted)) return
    e.preventDefault()
    if (!parsed || (min && parsed < min) || (max && parsed > max)) {
      // Impossible or out-of-range complete date: keep the previous valid
      // value and surface the existing accessible validation feedback.
      setInvalid(true)
      setText(value ? formatDateDDMMYYYY(value) : "")
      moveCaretToEnd()
      return
    }
    setInvalid(false)
    if (parsed !== value) onChange(parsed)
    setText(formatDateDDMMYYYY(parsed))
    moveCaretToEnd()
  }

  const handleSelect = (date: Date | undefined) => {
    if (!date) return
    const key = toDateKey(date)
    if (min && key < min) return
    if (max && key > max) return
    onChange(key)
    setText(formatDateDDMMYYYY(key))
    setOpen(false)
  }

  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <Input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={text}
        placeholder={placeholder.length <= 12 ? placeholder : "DD/MM/YYYY"}
        aria-label={selected ? `Date ${formatDateIN(value)}` : placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onPaste={handlePaste}
        onChange={(e) => {
          caretAtEndPendingRef.current = false
          setText(e.target.value)
          if (invalid) setInvalid(false)
        }}
        onBlur={commitText}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            commitText()
            e.currentTarget.blur()
          }
        }}
        className="h-10 w-full pr-10 tabular-nums"
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            aria-label={selected ? `Choose a different date, currently ${formatDateIN(value)}` : "Choose a date"}
            className="absolute top-1/2 right-1 size-8 -translate-y-1/2 text-text-muted hover:text-foreground"
          >
            <CalendarDays aria-hidden="true" className="size-4" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <Calendar
            mode="single"
            disabled={
              min || max
                ? (date) => {
                    const key = toDateKey(date)
                    return Boolean((min && key < min) || (max && key > max))
                  }
                : undefined
            }
            weekStartsOn={1}
            selected={selected ?? undefined}
            month={month}
            onMonthChange={setMonth}
            onSelect={handleSelect}
            yearRange={yearRange}
            className="[--cell-size:--spacing(9)]"
          />
          {selected && (
            <div className="flex items-center justify-end border-t border-border px-2 py-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-text-muted"
                onClick={() => {
                  onChange("")
                  setText("")
                  setOpen(false)
                }}
              >
                Clear date
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      {invalid && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-danger">
          Enter a valid date as DD/MM/YYYY.
        </p>
      )}
    </div>
  )
}

import { Input } from "@/components/ui/input"
import { isValidDateKey } from "@/lib/date"

interface DateInputWithPickerProps {
  id: string
  name?: string
  value: string // YYYY-MM-DD
  onChange: (isoDate: string) => void
  disabled?: boolean
}

export function DateInputWithPicker({
  id,
  name,
  value,
  onChange,
  disabled,
}: DateInputWithPickerProps) {
  return (
    <Input
      id={id}
      name={name}
      type="date"
      autoComplete="off"
      disabled={disabled}
      value={isValidDateKey(value) ? value : ""}
      onChange={(event) => onChange(event.currentTarget.value)}
      className="h-11 min-w-0 tabular-nums focus-visible:ring-1"
    />
  )
}

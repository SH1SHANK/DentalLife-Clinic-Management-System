import parsePhoneNumber from "libphonenumber-js/min"
import {
  formatIncompletePhoneNumber,
  getCountryCallingCode,
  parseIncompletePhoneNumber,
  type CountryCode,
} from "libphonenumber-js/min"
import { Check, ChevronsUpDown } from "lucide-react"
import * as React from "react"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/ui/primitives/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/ui/composites"
import { Button } from "@/shared/ui/primitives/button"
import { Input } from "@/shared/ui/primitives/input"
import {
  getCountryForPhone,
  getNationalPhoneValue,
  PHONE_COUNTRIES,
  toInternationalPhone,
} from "@/shared/lib/phone"
import { cn } from "@/shared/lib/utils"

interface InternationalPhoneInputProps {
  id: string
  name: string
  value: string
  country: CountryCode
  onChange: (value: string) => void
  onBlur?: () => void
  onCountryChange: (country: CountryCode) => void
  inputRef?: React.Ref<HTMLInputElement>
  required?: boolean
  invalid?: boolean
  disabled?: boolean
  describedBy?: string
}

export function InternationalPhoneInput({
  id,
  name,
  value,
  country,
  onChange,
  onBlur,
  onCountryChange,
  inputRef,
  required,
  invalid,
  disabled,
  describedBy,
}: InternationalPhoneInputProps) {
  const [countryOpen, setCountryOpen] = React.useState(false)
  const selectedCountry = PHONE_COUNTRIES.find(
    (item) => item.country === country,
  )
  const nationalValue = getNationalPhoneValue(value, country)

  const handleCountryChange = (nextCountry: CountryCode) => {
    onCountryChange(nextCountry)
    onChange(toInternationalPhone(nationalValue, nextCountry))
  }

  const handlePhoneChange = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed.startsWith("+")) {
      const parsed = parsePhoneNumber(trimmed)
      if (parsed) {
        onCountryChange(getCountryForPhone(parsed.number, country))
        onChange(parsed.number)
      } else {
        onChange(trimmed)
      }
      return
    }

    const digits = parseIncompletePhoneNumber(raw)
    onChange(toInternationalPhone(digits, country))
  }

  return (
    <div
      data-slot="phone-input"
      className={cn(
        "flex h-10 min-w-0 items-stretch overflow-hidden rounded-lg border border-input bg-surface transition-[color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/40",
        invalid ? "border-destructive" : "border-input",
      )}
    >
      <Popover open={countryOpen} onOpenChange={setCountryOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            role="combobox"
            aria-label={`Country calling code, ${selectedCountry?.name ?? country} +${selectedCountry?.callingCode ?? getCountryCallingCode(country)}`}
            aria-expanded={countryOpen}
            className="h-full min-h-0 w-[4.5rem] shrink-0 justify-between gap-1 rounded-none border-r border-border/70 px-2.5 text-sm font-medium text-foreground hover:bg-muted focus-visible:ring-0 focus-visible:ring-offset-0"
          >
            <span aria-hidden="true">
              +{selectedCountry?.callingCode ?? getCountryCallingCode(country)}
            </span>
            <ChevronsUpDown
              className="size-3.5 shrink-0 opacity-60"
              aria-hidden="true"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-72 p-0"
          onEscapeKeyDown={() => setCountryOpen(false)}
        >
          <Command>
            <CommandInput
              aria-label="Search country calling codes"
              placeholder="Search country or code..."
            />
            <CommandList>
              <CommandEmpty>No country found.</CommandEmpty>
              {PHONE_COUNTRIES.map((item) => (
                <CommandItem
                  key={item.country}
                  value={`${item.name} +${item.callingCode} ${item.country}`}
                  onSelect={() => {
                    handleCountryChange(item.country)
                    setCountryOpen(false)
                  }}
                  className="min-h-11 text-base"
                >
                  <Check
                    className={`size-4 ${item.country === country ? "opacity-100" : "opacity-0"}`}
                    aria-hidden="true"
                  />
                  {item.name} (+{item.callingCode})
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Input
        ref={inputRef}
        id={id}
        name={name}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        enterKeyHint="next"
        placeholder="Phone number"
        value={formatIncompletePhoneNumber(nationalValue, country)}
        onChange={(event) => handlePhoneChange(event.currentTarget.value)}
        onBlur={onBlur}
        disabled={disabled}
        required={required}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="h-full min-w-0 rounded-none border-0 bg-transparent px-2.5 text-sm tabular-nums shadow-none focus-visible:border-0 focus-visible:ring-0"
      />
    </div>
  )
}

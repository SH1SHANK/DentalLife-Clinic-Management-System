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
} from "@/components/ui/command"
import {
  DashboardButton,
  DashboardPopover,
  DashboardPopoverContent,
  DashboardPopoverTrigger,
} from "@/components/block/dashboard-shell"
import { Input } from "@/components/ui/input"
import {
  getCountryForPhone,
  getNationalPhoneValue,
  PHONE_COUNTRIES,
  toInternationalPhone,
} from "@/lib/phone"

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
  describedBy,
}: InternationalPhoneInputProps) {
  const [countryOpen, setCountryOpen] = React.useState(false)
  const selectedCountry = PHONE_COUNTRIES.find(
    (item) => item.country === country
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
    <div className="flex min-w-0">
      <DashboardPopover open={countryOpen} onOpenChange={setCountryOpen}>
        <DashboardPopoverTrigger asChild>
          <DashboardButton
            type="button"
            variant="secondary"
            role="combobox"
            aria-label={`Country calling code, ${selectedCountry?.name ?? country} +${selectedCountry?.callingCode ?? getCountryCallingCode(country)}`}
            aria-expanded={countryOpen}
            className="h-11 min-h-[44px] w-[88px] shrink-0 justify-between gap-1 rounded-r-none px-2 text-base font-medium"
          >
            <span aria-hidden="true">
              +{selectedCountry?.callingCode ?? getCountryCallingCode(country)}
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
          </DashboardButton>
        </DashboardPopoverTrigger>
        <DashboardPopoverContent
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
        </DashboardPopoverContent>
      </DashboardPopover>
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
        required={required}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className="h-11 min-w-0 rounded-l-none tabular-nums focus-visible:ring-1"
      />
    </div>
  )
}

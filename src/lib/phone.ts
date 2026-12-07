import parsePhoneNumber, {
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from "libphonenumber-js/min"

export const DEFAULT_PHONE_COUNTRY: CountryCode = "IN"

const regionNames = new Intl.DisplayNames(["en"], { type: "region" })

export const PHONE_COUNTRIES = getCountries()
  .map((country) => ({
    country,
    name: regionNames.of(country) ?? country,
    callingCode: getCountryCallingCode(country),
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

const countryByCallingCode = new Map<string, CountryCode>()
for (const item of PHONE_COUNTRIES) {
  if (!countryByCallingCode.has(item.callingCode) || item.country === "US") {
    countryByCallingCode.set(item.callingCode, item.country)
  }
}

function getCountryForCallingCode(callingCode: string): CountryCode {
  return countryByCallingCode.get(callingCode) ?? DEFAULT_PHONE_COUNTRY
}

export function getPhoneForForm(raw: string | null | undefined) {
  if (!raw) return ""

  const parsed = parsePhoneNumber(raw, DEFAULT_PHONE_COUNTRY)
  return parsed?.number ?? raw
}

export function getNationalPhoneValue(value: string, country: CountryCode) {
  if (!value) return ""
  const parsed = parsePhoneNumber(value, country)
  if (parsed) return parsed.nationalNumber

  const prefix = `+${getCountryCallingCode(country)}`
  return value.startsWith(prefix) ? value.slice(prefix.length) : value
}

export function toInternationalPhone(value: string, country: CountryCode) {
  const trimmed = value.trim()
  if (!trimmed) return ""

  const parsed = parsePhoneNumber(trimmed, country)
  if (parsed) return parsed.number

  const digits = trimmed.replace(/\D/g, "")
  return digits ? `+${getCountryCallingCode(country)}${digits}` : ""
}

export function getCountryForPhone(value: string, fallback: CountryCode) {
  const parsed = parsePhoneNumber(value)
  if (parsed) {
    return parsed.country ?? getCountryForCallingCode(parsed.countryCallingCode)
  }

  if (value.startsWith("+")) {
    const digits = value.slice(1)
    for (let length = Math.min(3, digits.length); length > 0; length--) {
      const match = countryByCallingCode.get(digits.slice(0, length))
      if (match) return match
    }
  }

  return fallback
}

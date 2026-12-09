import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import {
  DEFAULT_PHONE_COUNTRY,
  getCountryForPhone,
  getPhoneForForm,
} from "@/shared/lib/phone"
import { getTodayInKolkata } from "@/shared/lib/date"
import {
  PATIENT_FORM_DEFAULTS,
  patientSchema,
  type PatientFormValues,
} from "../model/patient-form"
import type { PatientRecordState } from "./usePatientRecord"
import { useOpNumberAvailability } from "./useOpNumberAvailability"

/**
 * The single owner of patient form state: field values (react-hook-form),
 * registration date, phone country selection and OP-number availability.
 * The record is copied into the form exactly once per patient identity so a
 * background refresh cannot overwrite in-progress edits.
 */
export function usePatientForm(options: {
  record: PatientRecordState
  isNew: boolean
}) {
  const { record } = options

  const form = useForm<PatientFormValues>({
    resolver: zodResolver(patientSchema),
    mode: "onBlur",
    defaultValues: PATIENT_FORM_DEFAULTS,
  })

  const [initialized, setInitialized] = React.useState(options.isNew)
  const [registrationDate, setRegistrationDate] =
    React.useState(getTodayInKolkata)
  const [initialRegistrationDate, setInitialRegistrationDate] =
    React.useState(getTodayInKolkata)
  const [phoneCountry, setPhoneCountry] = React.useState(DEFAULT_PHONE_COUNTRY)
  const [secondaryPhoneCountry, setSecondaryPhoneCountry] =
    React.useState(DEFAULT_PHONE_COUNTRY)
  const [revision, setRevision] = React.useState<number | null>(null)
  const initializedIdentityRef = React.useRef<string | null>(null)

  const patientId =
    record.status === "ready" ? record.record.patient.id : undefined
  const opAvailability = useOpNumberAvailability({
    patientId,
    enabled: true,
  })
  const setOpConflict = opAvailability.setConflict

  React.useEffect(() => {
    if (record.status !== "ready") return
    const { patient, registrationDate: registered } = record.record
    const identity = `${patient.id}:${patient.created_at}`
    if (initializedIdentityRef.current === identity) return
    initializedIdentityRef.current = identity

    const phone = getPhoneForForm(patient.phone)
    const phoneSecondary = getPhoneForForm(patient.phone_secondary)
    form.reset({
      op_number: patient.op_number ?? "",
      full_name: patient.full_name ?? "",
      age_years: patient.age_years !== null ? String(patient.age_years) : "",
      sex: patient.sex ?? "",
      phone,
      phone_secondary: phoneSecondary,
      email: patient.email ?? "",
      address: patient.address ?? "",
      blood_group: patient.blood_group ?? "",
      medical_alerts: patient.medical_alerts ?? "",
      general_notes: patient.general_notes ?? "",
    })
    setRegistrationDate(registered)
    setInitialRegistrationDate(registered)
    setRevision(patient.revision ?? 1)
    setPhoneCountry(getCountryForPhone(phone, DEFAULT_PHONE_COUNTRY))
    setSecondaryPhoneCountry(
      getCountryForPhone(phoneSecondary, DEFAULT_PHONE_COUNTRY),
    )
    setInitialized(true)
  }, [record, form])

  const watchedFullName = useWatch({
    control: form.control,
    name: "full_name",
  })?.trim()
  const watchedSex = useWatch({ control: form.control, name: "sex" })
  const watchedBloodGroup = useWatch({
    control: form.control,
    name: "blood_group",
  })
  const watchedPhone = useWatch({ control: form.control, name: "phone" })
  const watchedPhoneSecondary = useWatch({
    control: form.control,
    name: "phone_secondary",
  })

  const markSaved = React.useCallback(() => {
    setInitialRegistrationDate(registrationDate)
    setOpConflict(null)
  }, [registrationDate, setOpConflict])

  return {
    form,
    initialized,
    registrationDate,
    setRegistrationDate,
    revision,
    setRevision,
    phoneCountry,
    setPhoneCountry,
    secondaryPhoneCountry,
    setSecondaryPhoneCountry,
    opConflict: opAvailability.conflict,
    checkOpNumber: opAvailability.check,
    setOpConflict,
    watchedFullName,
    watchedSex,
    watchedBloodGroup,
    selectedPhoneCountry: getCountryForPhone(
      watchedPhone ?? "",
      phoneCountry,
    ),
    selectedSecondaryPhoneCountry: getCountryForPhone(
      watchedPhoneSecondary ?? "",
      secondaryPhoneCountry,
    ),
    isRegistrationDateDirty: registrationDate !== initialRegistrationDate,
    markSaved,
  }
}

import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { useBlocker } from "react-router"
import {
  DEFAULT_PHONE_COUNTRY,
  getCountryForPhone,
  getPhoneForForm,
} from "@/shared/lib/phone"
import { getTodayInKolkata } from "@/shared/lib/date"
import {
  checkOpAvailability,
  type OpConflict,
  type PatientConflictSnapshot,
  type PatientRow,
} from "../api/patients"
import {
  PATIENT_FORM_DEFAULTS,
  patientSchema,
  type PatientFormValues,
} from "../model/patient-form"
import { useConflictResolution } from "./useConflictResolution"
import type { PatientRecordState } from "./usePatientRecord"

/**
 * The single owner of patient form state: field values (react-hook-form),
 * registration date, phone country selection, OP-number availability,
 * unsaved-change navigation blocking, and three-way conflict resolution.
 * The record is copied into the form exactly once per patient identity so a
 * background refresh cannot overwrite in-progress edits.
 */
export function usePatientForm(options: {
  record: PatientRecordState
  isNew: boolean
  hasExternalUnsavedChanges?: boolean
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
  const [opConflict, setOpConflict] = React.useState<OpConflict | null>(null)
  const [originalPatient, setOriginalPatient] = React.useState<
    PatientRow | PatientConflictSnapshot | null
  >(null)
  const [currentPatient, setCurrentPatient] =
    React.useState<PatientConflictSnapshot | null>(null)
  const [conflictRevision, setConflictRevision] = React.useState<number | null>(
    null,
  )
  const [conflictOpen, setConflictOpen] = React.useState(false)

  const initializedIdentityRef = React.useRef<string | null>(null)
  const opRequestRef = React.useRef(0)
  const allowLeaveRef = React.useRef(false)

  const patientId =
    record.status === "ready" ? record.record.patient.id : undefined

  const checkOpNumber = React.useCallback(
    async (opNumber: string): Promise<OpConflict | null> => {
      const requestId = ++opRequestRef.current
      try {
        const result = await checkOpAvailability(opNumber, patientId)
        if (requestId !== opRequestRef.current) return null
        setOpConflict(result)
        return result
      } catch {
        if (requestId === opRequestRef.current) setOpConflict(null)
        return null
      }
    },
    [patientId],
  )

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
    setOriginalPatient(patient)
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

  const isRegistrationDateDirty = registrationDate !== initialRegistrationDate
  const hasUnsavedChanges =
    form.formState.isDirty ||
    isRegistrationDateDirty ||
    Boolean(options.hasExternalUnsavedChanges)

  React.useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !allowLeaveRef.current) {
        event.preventDefault()
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [hasUnsavedChanges])

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges &&
      !allowLeaveRef.current &&
      currentLocation.pathname !== nextLocation.pathname,
  )

  const allowLeave = React.useCallback(() => {
    allowLeaveRef.current = true
  }, [])

  const conflictResolution = useConflictResolution({
    original: originalPatient,
    current: currentPatient,
    local: form.getValues(),
  })

  const beginConflict = React.useCallback(
    (current: PatientConflictSnapshot, currentRev: number) => {
      setCurrentPatient(current)
      setConflictRevision(currentRev)
      setConflictOpen(true)
    },
    [],
  )

  const confirmConflict = React.useCallback((): PatientFormValues => {
    const resolvedValues = conflictResolution.getResolvedValues()
    form.reset(resolvedValues)
    if (conflictRevision !== null) {
      setRevision(conflictRevision)
    }
    if (currentPatient) {
      setOriginalPatient(currentPatient)
    }
    setConflictOpen(false)
    setCurrentPatient(null)
    setConflictRevision(null)
    return resolvedValues
  }, [conflictResolution, conflictRevision, currentPatient, form])

  const cancelConflict = React.useCallback(() => {
    setConflictOpen(false)
    setCurrentPatient(null)
    setConflictRevision(null)
  }, [])

  const markSaved = React.useCallback(() => {
    setInitialRegistrationDate(registrationDate)
    setOpConflict(null)
  }, [registrationDate])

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
    opConflict,
    checkOpNumber,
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
    isRegistrationDateDirty,
    hasUnsavedChanges,
    blocker,
    allowLeave,
    conflictOpen,
    setConflictOpen,
    conflictResolution,
    beginConflict,
    confirmConflict,
    cancelConflict,
    markSaved,
  }
}

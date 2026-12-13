import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm, useWatch } from "react-hook-form"
import { useBlocker } from "react-router"
import {
  DEFAULT_PHONE_COUNTRY,
  getCountryForPhone,
} from "@/shared/lib/phone"
import { getTodayInKolkata } from "@/shared/lib/date"
import {
  checkOpAvailability,
  type OpConflict,
  type PatientConflictSnapshot,
  type PatientRpcInput,
} from "../api/patients"
import {
  PATIENT_FORM_DEFAULTS,
  patientSchema,
  type PatientFormValues,
} from "../model/patient-form"
import { patientRowToFormValues, useConflictResolution } from "./useConflictResolution"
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
    PatientConflictSnapshot | null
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

    const values = patientRowToFormValues(patient)
    form.reset(values)
    setRegistrationDate(registered)
    setInitialRegistrationDate(registered)
    setRevision(patient.revision ?? 1)
    setOriginalPatient(patient)
    setPhoneCountry(getCountryForPhone(values.phone, DEFAULT_PHONE_COUNTRY))
    setSecondaryPhoneCountry(
      getCountryForPhone(values.phone_secondary, DEFAULT_PHONE_COUNTRY),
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

  const { clearResolutions } = conflictResolution
  const beginConflict = React.useCallback(
    (current: PatientConflictSnapshot, currentRev: number) => {
      clearResolutions()
      setCurrentPatient(current)
      setConflictRevision(currentRev)
      setConflictOpen(true)
    },
    [clearResolutions],
  )

  const cancelConflict = React.useCallback(() => {
    setConflictOpen(false)
    setCurrentPatient(null)
    setConflictRevision(null)
  }, [])

  const confirmConflict = () => {
    if (!currentPatient || conflictRevision === null) return
    const values = conflictResolution.getResolvedValues()
    form.reset(patientRowToFormValues(currentPatient))
    form.reset(values, { keepDefaultValues: true })
    setRevision(conflictRevision)
    setOriginalPatient(currentPatient)
    cancelConflict()
    // React state won't be committed until after the retry is dispatched.
    return { revision: conflictRevision, opNumber: currentPatient.op_number }
  }

  const markSaved = (input: PatientRpcInput) => {
    setInitialRegistrationDate(registrationDate)
    setOpConflict(null)
    setOriginalPatient((previous) => previous && { ...previous, ...input })
  }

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
    conflictResolution,
    beginConflict,
    confirmConflict,
    cancelConflict,
    markSaved,
  }
}

export type TreatmentStatus =
  | "Pending"
  | "In Progress"
  | "Follow-up Due"
  | "Completed"

export type AppointmentStatus =
  | "Checked In"
  | "Scheduled"
  | "In Chair"
  | "Completed"

export interface TreatmentWorklistItem {
  id: string
  patientName: string
  opNumber: string
  treatmentName: string
  status: TreatmentStatus
  estimatedDate: string
}

export interface TodayAppointment {
  id: string
  time: string
  patientName: string
  opNumber: string
  reason: string
  status: AppointmentStatus
}

export interface RecentPatient {
  id: string
  name: string
  opNumber: string
  registeredDate: string
}

export const OVERVIEW_STATS = {
  totalPatients: 1284,
  todaysAppointments: 18,
}

export const TREATMENT_WORKLIST: TreatmentWorklistItem[] = [
  {
    id: "TR-101",
    patientName: "Aarav Sharma",
    opNumber: "OP-2026-0412",
    treatmentName: "Root Canal Therapy (Tooth #16)",
    status: "In Progress",
    estimatedDate: "2026-12-08",
  },
  {
    id: "TR-102",
    patientName: "Meera Nair",
    opNumber: "OP-2026-0409",
    treatmentName: "Zirconia Crown Placement",
    status: "Follow-up Due",
    estimatedDate: "2026-12-07",
  },
  {
    id: "TR-103",
    patientName: "Rohan Verma",
    opNumber: "OP-2026-0398",
    treatmentName: "Orthodontic Aligner Fitting",
    status: "Pending",
    estimatedDate: "2026-12-10",
  },
  {
    id: "TR-104",
    patientName: "Priya Menon",
    opNumber: "OP-2026-0391",
    treatmentName: "Periodontal Scaling & Polishing",
    status: "Completed",
    estimatedDate: "2026-12-06",
  },
  {
    id: "TR-105",
    patientName: "Karthik Reddy",
    opNumber: "OP-2026-0384",
    treatmentName: "Dental Implant Stage II",
    status: "Pending",
    estimatedDate: "2026-12-12",
  },
]

export const TODAYS_APPOINTMENTS: TodayAppointment[] = [
  {
    id: "APT-01",
    time: "09:30 AM",
    patientName: "Sanya Kapoor",
    opNumber: "OP-2026-0415",
    reason: "Routine Checkup & X-Ray",
    status: "Completed",
  },
  {
    id: "APT-02",
    time: "10:15 AM",
    patientName: "Aarav Sharma",
    opNumber: "OP-2026-0412",
    reason: "Root Canal — Session 2",
    status: "In Chair",
  },
  {
    id: "APT-03",
    time: "11:00 AM",
    patientName: "Meera Nair",
    opNumber: "OP-2026-0409",
    reason: "Crown Trial & Bite Check",
    status: "Checked In",
  },
  {
    id: "APT-04",
    time: "12:30 PM",
    patientName: "Vikram Joshi",
    opNumber: "OP-2026-0418",
    reason: "Wisdom Tooth Consultation",
    status: "Scheduled",
  },
]

export const RECENT_PATIENTS: RecentPatient[] = [
  {
    id: "PT-01",
    name: "Vikram Joshi",
    opNumber: "OP-2026-0418",
    registeredDate: "2026-12-06",
  },
  {
    id: "PT-02",
    name: "Sanya Kapoor",
    opNumber: "OP-2026-0415",
    registeredDate: "2026-12-06",
  },
  {
    id: "PT-03",
    name: "Neha Kulkarni",
    opNumber: "OP-2026-0414",
    registeredDate: "2026-12-05",
  },
  {
    id: "PT-04",
    name: "Arjun Deshmukh",
    opNumber: "OP-2026-0411",
    registeredDate: "2026-12-05",
  },
]

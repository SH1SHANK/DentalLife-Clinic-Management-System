import * as React from "react"
import {
  CalendarCheck,
  CalendarPlus,
  ClipboardList,
  Clock,
  UserPlus,
  Users,
} from "lucide-react"
import { AppShell, type NavKey } from "@/components/layout/AppShell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Dialog } from "@/components/ui/dialog"
import { Input, SearchInput } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { EmptyState } from "@/components/ui/states"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  OVERVIEW_STATS,
  RECENT_PATIENTS,
  TODAYS_APPOINTMENTS,
  TREATMENT_WORKLIST,
  type AppointmentStatus,
  type TreatmentStatus,
  type TreatmentWorklistItem,
} from "@/data/mockDashboard"

function getTreatmentBadgeVariant(status: TreatmentStatus) {
  switch (status) {
    case "Completed":
      return "success"
    case "In Progress":
      return "secondary"
    case "Follow-up Due":
      return "warning"
    case "Pending":
      return "neutral"
  }
}

function getAppointmentBadgeVariant(status: AppointmentStatus) {
  switch (status) {
    case "Completed":
      return "success"
    case "In Chair":
      return "default"
    case "Checked In":
      return "secondary"
    case "Scheduled":
      return "neutral"
  }
}

export function App() {
  const [activeNav, setActiveNav] = React.useState<NavKey>("dashboard")
  const [worklistSearch, setWorklistSearch] = React.useState("")
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL")
  const [bookingTarget, setBookingTarget] =
    React.useState<TreatmentWorklistItem | null>(null)
  const [bookingDate, setBookingDate] = React.useState("2026-12-07")
  const [bookingTime, setBookingTime] = React.useState("10:30")
  const [bookingConfirmed, setBookingConfirmed] = React.useState(false)

  const filteredWorklist = React.useMemo(() => {
    const query = worklistSearch.trim().toLowerCase()
    return TREATMENT_WORKLIST.filter((item) => {
      const matchesStatus =
        statusFilter === "ALL" || item.status === statusFilter
      const matchesQuery =
        !query ||
        item.patientName.toLowerCase().includes(query) ||
        item.opNumber.toLowerCase().includes(query) ||
        item.treatmentName.toLowerCase().includes(query)
      return matchesStatus && matchesQuery
    })
  }, [worklistSearch, statusFilter])

  const handleOpenBooking = (item: TreatmentWorklistItem) => {
    setBookingTarget(item)
    setBookingDate(item.estimatedDate)
    setBookingConfirmed(false)
  }

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault()
    setBookingConfirmed(true)
  }

  return (
    <AppShell
      activeNav={activeNav}
      onNavChange={setActiveNav}
      pageTitle="Clinic Dashboard"
      pageDescription="Daily overview of patients, treatment worklist, and scheduled appointments."
      headerActions={
        <Button size="sm" onClick={() => handleOpenBooking(TREATMENT_WORKLIST[0])}>
          <CalendarPlus className="h-4 w-4" />
          <span className="hidden sm:inline">Quick Book</span>
        </Button>
      }
    >
      <div className="space-y-6">
        {/* Overview Cards */}
        <section
          aria-label="Clinic overview"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Total Patients
                </p>
                <p className="mt-1.5 font-[var(--font-heading)] text-3xl font-bold tabular-nums text-[var(--color-tertiary)]">
                  {OVERVIEW_STATS.totalPatients.toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                  Active registered OP records
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                <Users className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">
                  Today&apos;s Appointments
                </p>
                <p className="mt-1.5 font-[var(--font-heading)] text-3xl font-bold tabular-nums text-[var(--color-tertiary)]">
                  {OVERVIEW_STATS.todaysAppointments}
                </p>
                <p className="mt-1 text-xs text-[var(--color-text-muted)]">
                  Scheduled across 3 dental chairs
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-secondary-soft)] text-[var(--color-secondary)]">
                <CalendarCheck className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </section>

        {/* Primary Section: Treatment Worklist */}
        <section aria-label="Treatment worklist">
          <Card>
            <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5 text-[var(--color-primary)]" />
                  Treatment Worklist
                </CardTitle>
                <CardDescription>
                  Ongoing and upcoming clinical procedures requiring scheduling
                  or follow-up.
                </CardDescription>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <SearchInput
                  value={worklistSearch}
                  onChange={setWorklistSearch}
                  placeholder="Search patient, OP#, or treatment..."
                  aria-label="Search treatment worklist"
                />
                <Select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by treatment status"
                  className="min-h-[38px] sm:w-44"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Follow-up Due">Follow-up Due</option>
                  <option value="Completed">Completed</option>
                </Select>
              </div>
            </CardHeader>

            {filteredWorklist.length === 0 ? (
              <EmptyState
                icon={<ClipboardList className="h-5 w-5" />}
                title="No matching treatments"
                description="Try adjusting your search query or status filter."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setWorklistSearch("")
                      setStatusFilter("ALL")
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient &amp; OP No.</TableHead>
                    <TableHead>Treatment</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Est. Date</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredWorklist.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-semibold text-[var(--color-text)]">
                          {item.patientName}
                        </div>
                        <div className="text-xs font-medium text-[var(--color-text-muted)]">
                          {item.opNumber}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium">
                        {item.treatmentName}
                      </TableCell>
                      <TableCell>
                        <Badge variant={getTreatmentBadgeVariant(item.status)}>
                          {item.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-[var(--color-text-muted)]">
                        {item.estimatedDate}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant={
                            item.status === "Completed" ? "outline" : "default"
                          }
                          onClick={() => handleOpenBooking(item)}
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          Book Appointment
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </section>

        {/* Secondary Grid: Today's Appointments + Recently Added Patients */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Today's Appointments */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-[var(--color-secondary)]" />
                Today&apos;s Appointments
              </CardTitle>
              <CardDescription>
                Live chair queue and scheduled visits for today.
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Treatment / Reason</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TODAYS_APPOINTMENTS.map((apt) => (
                  <TableRow key={apt.id}>
                    <TableCell className="font-semibold whitespace-nowrap text-[var(--color-tertiary)]">
                      {apt.time}
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">{apt.patientName}</div>
                      <div className="text-xs text-[var(--color-text-muted)]">
                        {apt.opNumber}
                      </div>
                    </TableCell>
                    <TableCell className="text-[var(--color-text-muted)]">
                      {apt.reason}
                    </TableCell>
                    <TableCell>
                      <Badge variant={getAppointmentBadgeVariant(apt.status)}>
                        {apt.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {/* Recently Added Patients */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-[var(--color-accent)]" />
                Recently Added Patients
              </CardTitle>
              <CardDescription>
                Latest outpatient registrations.
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient Name</TableHead>
                  <TableHead>OP Number</TableHead>
                  <TableHead className="text-right">Registered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {RECENT_PATIENTS.map((patient) => (
                  <TableRow key={patient.id}>
                    <TableCell className="font-semibold">
                      {patient.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="neutral">{patient.opNumber}</Badge>
                    </TableCell>
                    <TableCell className="text-right text-[var(--color-text-muted)]">
                      {patient.registeredDate}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>
      </div>

      {/* Book Appointment Modal */}
      <Dialog
        open={Boolean(bookingTarget)}
        onClose={() => setBookingTarget(null)}
        title="Book Appointment"
        description={
          bookingTarget
            ? `${bookingTarget.patientName} (${bookingTarget.opNumber}) — ${bookingTarget.treatmentName}`
            : undefined
        }
      >
        {bookingConfirmed ? (
          <div className="space-y-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--color-success)]/25 bg-[var(--color-success-soft)] p-4 text-sm text-[var(--color-success)]">
              Appointment scheduled for{" "}
              <strong>{bookingTarget?.patientName}</strong> on{" "}
              <strong>{bookingDate}</strong> at <strong>{bookingTime}</strong>.
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setBookingTarget(null)}>Done</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmBooking} className="space-y-4">
            <div>
              <label
                htmlFor="booking-date"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                Appointment Date
              </label>
              <Input
                id="booking-date"
                type="date"
                value={bookingDate}
                onChange={(e) => setBookingDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label
                htmlFor="booking-time"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]"
              >
                Time Slot
              </label>
              <Input
                id="booking-time"
                type="time"
                value={bookingTime}
                onChange={(e) => setBookingTime(e.target.value)}
                required
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBookingTarget(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Confirm Booking</Button>
            </div>
          </form>
        )}
      </Dialog>
    </AppShell>
  )
}

export default App

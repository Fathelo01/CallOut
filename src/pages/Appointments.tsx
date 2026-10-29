import { useState, useMemo } from "react"
import { Link } from "react-router-dom"
import { useDemoStore } from "@/store/demo-store"
import { SERVICE_LABELS } from "@/lib/demo-types"
import { formatDateShort, formatTime12, getOpenDays, getSlotsForDate, practiceNow } from "@/lib/slot-engine"
import { IS_LIVE } from "@/lib/mode"
import {
  CalendarCheck, Clock, CheckCircle, XCircle, RotateCcw,
  ChevronDown, ChevronUp, CalendarDays, UserCheck,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { useOutletContext } from "react-router-dom"
import type { Persona } from "@/lib/demo-types"

const STATUS_COLORS: Record<string, string> = {
  scheduled: "bg-primary/10 text-primary",
  approved: "bg-success/10 text-success",
  cancelled: "bg-muted text-muted-foreground",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
}

export default function Appointments() {
  const { appointments, leads, settings, approveAppointment, cancelAppointment, rescheduleAppointment } = useDemoStore()
  const { persona } = useOutletContext<{ persona: Persona }>()
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [rescheduleId, setRescheduleId] = useState<string | null>(null)

  const canApprove = persona.role === "owner" || persona.role === "manager"

  const filtered = useMemo(() => {
    return appointments
      .filter(a => statusFilter === "all" || a.status === statusFilter)
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
  }, [appointments, statusFilter])

  const upcoming = filtered.filter(a => a.status === "scheduled" || a.status === "approved")
  const past = filtered.filter(a => a.status === "completed" || a.status === "cancelled")

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col gap-1 animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Appointments</h1>
        <p className="text-sm text-muted-foreground">
          {settings.appointmentDurationMin}-minute slots with {settings.appointmentBufferMin}-minute buffers
        </p>
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-11 w-full text-xs sm:h-8 sm:w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All appointments</SelectItem>
            <SelectItem value="scheduled">Scheduled</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Upcoming */}
      {upcoming.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-foreground">Upcoming</h2>
          {upcoming.map(appt => {
            const lead = leads.find(l => l.id === appt.leadId)
            const statusColor = STATUS_COLORS[appt.status] || STATUS_COLORS.scheduled
            const isExpanded = expandedId === appt.id
            return (
              <Card key={appt.id} className="card-lift animate-fade-up">
                <CardContent className="p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                    <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <span className="text-[10px] font-semibold uppercase">{new Date(appt.date + "T12:00:00").toLocaleDateString("en-US", { month: "short" })}</span>
                      <span className="font-display text-lg font-bold leading-none">{new Date(appt.date + "T12:00:00").getDate()}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground">{appt.patientName}</p>
                      <p className="text-xs text-muted-foreground">
                        {SERVICE_LABELS[appt.service]} · {formatTime12(parseInt(appt.time.split(":")[0]), parseInt(appt.time.split(":")[1]))}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <Badge className={`${statusColor} border-0 text-[10px]`}>{appt.status}</Badge>
                        <Badge variant="outline" className="text-[10px]">{appt.source === "ai-booking" ? "AI Booked" : "Manual"}</Badge>
                        {appt.approvedBy && (
                          <span className="text-[10px] text-success flex items-center gap-0.5">
                            <UserCheck className="h-3 w-3" /> {appt.approvedBy}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                      {canApprove && appt.status === "scheduled" && (
                        <Button size="sm" className="h-11 gap-1 text-xs sm:h-8" onClick={() => approveAppointment(appt.id, persona.name)}>
                          <CheckCircle className="h-3 w-3" /> Approve
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-11 w-11 p-0 sm:h-8 sm:w-8"
                        onClick={() => setExpandedId(isExpanded ? null : appt.id)}
                        aria-label={`${isExpanded ? "Collapse" : "Expand"} appointment details for ${appt.patientName}`}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 border-t pt-4 space-y-3 animate-fade-in">
                      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                        <div><span className="text-muted-foreground">Date:</span> <span className="font-medium">{formatDateShort(appt.date)}</span></div>
                        <div><span className="text-muted-foreground">Time:</span> <span className="font-medium">{formatTime12(parseInt(appt.time.split(":")[0]), parseInt(appt.time.split(":")[1]))}</span></div>
                        <div><span className="text-muted-foreground">Duration:</span> <span className="font-medium">{appt.durationMin} min</span></div>
                        <div><span className="text-muted-foreground">Buffer:</span> <span className="font-medium">{appt.bufferMin} min</span></div>
                        <div><span className="text-muted-foreground">Source:</span> <span className="font-medium">{appt.source === "ai-booking" ? "AI SMS booking" : "Manual entry"}</span></div>
                        <div><span className="text-muted-foreground">Status:</span> <span className="font-medium capitalize">{appt.status}</span></div>
                      </div>
                      {lead && (
                        <p className="text-xs text-muted-foreground">
                          Lead: <Link to={`/conversations/${lead.id}`} className="text-primary hover:underline">{lead.callerName}</Link> ({lead.phone})
                        </p>
                      )}
                      <Separator />
                      <div className="flex flex-wrap gap-2">
                        {appt.status !== "cancelled" && (
                          <>
                            <Button size="sm" variant="outline" className="h-11 gap-1 text-xs sm:h-7" onClick={() => setRescheduleId(rescheduleId === appt.id ? null : appt.id)}>
                              <RotateCcw className="h-3 w-3" /> Reschedule
                            </Button>
                            <Button size="sm" variant="outline" className="h-11 gap-1 text-xs text-destructive sm:h-7" onClick={() => cancelAppointment(appt.id)}>
                              <XCircle className="h-3 w-3" /> Cancel
                            </Button>
                          </>
                        )}
                      </div>
                      {rescheduleId === appt.id && (
                        <ReschedulePicker
                          onSelect={(date, time) => {
                            rescheduleAppointment(appt.id, date, time)
                            setRescheduleId(null)
                          }}
                          onCancel={() => setRescheduleId(null)}
                          currentDate={appt.date}
                          currentTime={appt.time}
                        />
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* Past */}
      {past.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-sm font-semibold text-muted-foreground">Past & Cancelled</h2>
          {past.map(appt => {
            const statusColor = STATUS_COLORS[appt.status] || STATUS_COLORS.cancelled
            return (
              <Card key={appt.id} className="opacity-70 animate-fade-up">
                <CardContent className="flex items-center gap-4 p-4">
                  <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <span className="text-[9px] font-semibold uppercase">{new Date(appt.date + "T12:00:00").toLocaleDateString("en-US", { month: "short" })}</span>
                    <span className="font-display text-sm font-bold leading-none">{new Date(appt.date + "T12:00:00").getDate()}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">{appt.patientName}</p>
                    <p className="text-xs text-muted-foreground">{SERVICE_LABELS[appt.service]}</p>
                  </div>
                  <Badge className={`${statusColor} border-0 text-[10px]`}>{appt.status}</Badge>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {filtered.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <CalendarDays className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">No appointments match the current filter.</p>
            <p className="mt-1 text-xs text-muted-foreground">{IS_LIVE ? "Bookings made by the assistant or by staff appear here." : "Simulate a missed call to generate a booking."}</p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ── Reschedule picker ────────────────────────────────────────────────────────
function ReschedulePicker({ onSelect, onCancel, currentDate, currentTime }: {
  onSelect: (date: string, time: string) => void
  onCancel: () => void
  currentDate: string
  currentTime: string
}) {
  const { appointments, settings } = useDemoStore()
  const now = practiceNow(settings.timezone)
  const days = getOpenDays(now, 5, settings.officeHours)
  const [selectedDay, setSelectedDay] = useState(days[0])
  const bookedSlots = appointments.filter(a => a.status !== "cancelled").map(a => ({ date: a.date, time: a.time, durationMin: a.durationMin }))
  const slots = getSlotsForDate(selectedDay, bookedSlots, settings.appointmentDurationMin, settings.appointmentBufferMin, now, settings.officeHours)

  return (
    <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <p className="text-xs font-semibold text-foreground">Pick a new time</p>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map(d => (
          <button
            key={d}
            onClick={() => setSelectedDay(d)}
            className={`min-h-11 flex-shrink-0 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors sm:py-1.5 ${
              selectedDay === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"
            }`}
          >
            {new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {slots.map(s => (
          <button
            key={s.time}
            disabled={!s.available}
            onClick={() => onSelect(s.date, s.time)}
            className={`min-h-11 rounded-lg border px-3 py-2 text-center text-xs font-medium transition-colors ${
              s.available
                ? "border-primary/30 bg-card hover:bg-primary hover:text-primary-foreground"
                : "border-border bg-muted text-muted-foreground cursor-not-allowed opacity-50"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  )
}
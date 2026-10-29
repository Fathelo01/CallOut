import { useState, useRef, useEffect } from "react"
import { useParams, Link } from "react-router-dom"
import { useDemoStore } from "@/store/demo-store"
import {
  SERVICE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUS_COLORS, STAFF_LIST,
} from "@/lib/demo-types"
import { formatDateShort, getSlotsForDate, getOpenDays, practiceNow } from "@/lib/slot-engine"
import { IS_LIVE } from "@/lib/mode"
import {
  ArrowLeft, Send, AlertTriangle, UserPlus, CalendarCheck,
  XCircle, Ban, Clock, MessageSquare, Phone, Shield,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { useOutletContext } from "react-router-dom"
import type { Persona } from "@/lib/demo-types"

export default function Conversations() {
  const { leadId } = useParams<{ leadId: string }>()
  const { leads, sendContactMessage, sendStaffMessage, updateLeadStatus, assignStaff, markUrgent, optOut, markLost, cancelFollowUp, bookAppointment } = useDemoStore()
  const { persona } = useOutletContext<{ persona: Persona }>()
  const [newMessage, setNewMessage] = useState("")
  const [noteText, setNoteText] = useState("")
  const [showSlotPicker, setShowSlotPicker] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const lead = leads.find(l => l.id === leadId)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [lead?.conversation.length])

  if (!lead) {
    return (
      <div className="p-6 text-center">
        <MessageSquare className="mx-auto mb-4 h-12 w-12 text-muted-foreground/40" />
        <h2 className="font-display text-lg font-bold text-foreground">Conversation not found</h2>
        <p className="mt-1 text-sm text-muted-foreground">This lead may have been removed or is older than 90 days.</p>
        <Button asChild className="mt-4" variant="outline">
          <Link to="/conversations">Back to Conversations</Link>
        </Button>
      </div>
    )
  }

  const statusColor = LEAD_STATUS_COLORS[lead.status]

  const handleSendContact = () => {
    if (!newMessage.trim()) return
    // Live: the only person typing here is staff. Demo: type as the patient to try the assistant.
    if (IS_LIVE) sendStaffMessage(lead.id, newMessage.trim(), persona.name)
    else sendContactMessage(lead.id, newMessage.trim())
    setNewMessage("")
  }

  const handleSendStaff = () => {
    if (!newMessage.trim()) return
    sendStaffMessage(lead.id, newMessage.trim(), persona.name)
    setNewMessage("")
  }

  const handleAddNote = () => {
    if (!noteText.trim()) return
    // append note
    const { addNote } = useDemoStore.getState()
    addNote(lead.id, noteText.trim())
    setNoteText("")
  }

  const aiMessages = lead.conversation.filter(m => m.sender === "ai").length
  const contactMessages = lead.conversation.filter(m => m.sender === "contact").length

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 animate-fade-up">
        <Button asChild variant="ghost" size="sm">
          <Link to="/missed-calls"><ArrowLeft className="mr-1 h-4 w-4" /> Back</Link>
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-xl font-bold text-foreground truncate">{lead.callerName}</h1>
            <Badge className={`${statusColor.bg} border-0 text-[10px]`}>{LEAD_STATUS_LABELS[lead.status]}</Badge>
            {lead.urgent && <Badge variant="destructive" className="text-[10px]">URGENT</Badge>}
            {lead.optedOut && <Badge variant="secondary" className="text-[10px]">Opted Out</Badge>}
          </div>
          <p className="text-xs text-muted-foreground">
            {lead.phone} · {SERVICE_LABELS[lead.service]} · {lead.isNewPatient ? "New patient" : "Existing patient"}
          </p>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap gap-2 animate-fade-up">
        {!lead.optedOut && lead.status !== "lost" && (
          <>
            <Button size="sm" variant="outline" className="h-11 gap-1.5 text-xs sm:h-8" onClick={() => markUrgent(lead.id)}>
              <AlertTriangle className="h-3 w-3" /> Mark Urgent
            </Button>
            <Button size="sm" variant="outline" className="h-11 gap-1.5 text-xs sm:h-8" onClick={() => setShowSlotPicker(!showSlotPicker)}>
              <CalendarCheck className="h-3 w-3" /> Book Appointment
            </Button>
            {lead.followUpDue && (
              <Button size="sm" variant="outline" className="h-11 gap-1.5 text-xs sm:h-8" onClick={() => cancelFollowUp(lead.id)}>
                <Clock className="h-3 w-3" /> Cancel Follow-up
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-11 gap-1.5 text-xs sm:h-8" onClick={() => markLost(lead.id)}>
              <XCircle className="h-3 w-3" /> Mark Lost
            </Button>
            <Button size="sm" variant="outline" className="h-11 gap-1.5 text-xs text-destructive sm:h-8" onClick={() => optOut(lead.id)}>
              <Ban className="h-3 w-3" /> Opt Out
            </Button>
          </>
        )}
        <Select value={lead.assignedStaff || "unassigned"} onValueChange={(v) => assignStaff(lead.id, v === "unassigned" ? "" : v)}>
          <SelectTrigger className="h-11 w-full text-xs sm:h-8 sm:w-[150px]">
            <UserPlus className="mr-1 h-3 w-3" />
            <SelectValue placeholder="Assign staff" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="unassigned">Unassigned</SelectItem>
            {STAFF_LIST.map(s => (
              <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Slot picker */}
      {showSlotPicker && (
        <Card className="animate-scale-in border-primary/30">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{IS_LIVE ? "Book Appointment" : "Book Appointment — Simulated Slots"}</CardTitle>
          </CardHeader>
          <CardContent>
            <SlotPicker
              leadId={lead.id}
              onBook={(date, time) => {
                bookAppointment(lead.id, date, time)
                setShowSlotPicker(false)
              }}
              onCancel={() => setShowSlotPicker(false)}
            />
          </CardContent>
        </Card>
      )}

      {/* Conversation area */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Messages */}
        <div className="lg:col-span-2 space-y-3">
          <Card className="flex min-h-[360px] min-w-0 flex-col" style={{ height: "min(68vh, 560px)" }}>
            <CardHeader className="border-b py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm">SMS Conversation</CardTitle>
                <div className="flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="status-dot bg-primary" /> AI</span>
                  <span className="flex items-center gap-1"><span className="status-dot bg-success" /> Contact</span>
                  <span className="flex items-center gap-1"><span className="status-dot bg-info" /> Staff</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex-1 overflow-y-auto p-4 space-y-3 min-h-0">
              {lead.conversation.length === 0 ? (
                <div className="flex h-full items-center justify-center">
                  <div className="text-center">
                    <MessageSquare className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
                    <p className="text-sm text-muted-foreground">No messages yet. Send a message to start the conversation.</p>
                  </div>
                </div>
              ) : (
                lead.conversation.map(m => (
                  <div
                    key={m.id}
                    className={`flex ${m.sender === "contact" ? "justify-end" : "justify-start"} animate-bubble-in`}
                  >
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        m.sender === "ai"
                          ? "bg-primary/10 text-foreground rounded-bl-md"
                          : m.sender === "contact"
                            ? "bg-primary text-primary-foreground rounded-br-md"
                            : "bg-info/10 text-info-foreground rounded-bl-md border border-info/20"
                      }`}
                    >
                      {m.sender === "ai" && (
                        <p className="mb-1 text-[9px] font-semibold uppercase tracking-widest text-primary">AI Assistant</p>
                      )}
                      {m.sender === "staff" && (
                        <p className="mb-1 text-[9px] font-semibold uppercase tracking-widest text-info">Staff</p>
                      )}
                      <p>{m.text}</p>
                      <p className={`mt-1 text-right text-[9px] ${m.sender === "contact" ? "text-primary-foreground/60" : "text-muted-foreground"}`}>
                        {new Date(m.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </CardContent>

            {/* Input */}
            {!lead.optedOut && lead.status !== "lost" && (
              <div className="border-t p-3">
                <div className="flex gap-2">
                  <Input
                    placeholder={IS_LIVE ? "Type a text message to this person…" : "Type as the contact…"}
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSendContact() } }}
                    className="flex-1"
                  />
                  <Button size="icon" className="h-11 w-11 shrink-0 sm:h-10 sm:w-auto sm:px-4" onClick={handleSendContact} disabled={!newMessage.trim()} aria-label="Send message">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
                <div className="mt-2 flex gap-2">
                  {!IS_LIVE && (
                    <Button size="sm" variant="outline" className="h-11 px-3 text-xs sm:h-8" onClick={handleSendStaff} disabled={!newMessage.trim()}>
                      Send as Staff
                    </Button>
                  )}
                  <p className="ml-auto text-[10px] text-muted-foreground self-center">
                    {IS_LIVE
                      ? "Press Enter to send as a text · once you reply, the assistant stops answering this person"
                      : "Press Enter to send as contact · AI replies automatically"}
                  </p>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Lead info */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Lead Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex min-w-0 justify-between gap-3"><span className="shrink-0 text-muted-foreground">Name</span><span className="min-w-0 truncate text-right font-medium">{lead.callerName}</span></div>
              <div className="flex min-w-0 justify-between gap-3"><span className="shrink-0 text-muted-foreground">Phone</span><span className="min-w-0 truncate text-right font-medium">{lead.phone}</span></div>
              <div className="flex min-w-0 justify-between gap-3"><span className="shrink-0 text-muted-foreground">Service</span><span className="min-w-0 truncate text-right font-medium">{SERVICE_LABELS[lead.service]}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Patient</span><span className="font-medium">{lead.isNewPatient ? "New" : "Existing"}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Status</span><Badge className={`${statusColor.bg} border-0 text-[10px]`}>{LEAD_STATUS_LABELS[lead.status]}</Badge></div>
              <div className="flex justify-between"><span className="text-muted-foreground">SMS</span><span className="font-medium">{lead.smsSent ? "Delivered" : "Pending"}</span></div>
              {lead.smsTimestamp && (
                <div className="flex justify-between"><span className="text-muted-foreground">SMS sent</span><span className="font-medium">{new Date(lead.smsTimestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span></div>
              )}
              {lead.assignedStaff && (
                <div className="flex min-w-0 justify-between gap-3"><span className="shrink-0 text-muted-foreground">Assigned</span><span className="min-w-0 truncate text-right font-medium">{lead.assignedStaff}</span></div>
              )}
            </CardContent>
          </Card>

          {/* Notes */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Internal Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {lead.notes ? (
                <p className="whitespace-pre-wrap text-xs text-muted-foreground">{lead.notes}</p>
              ) : (
                <p className="text-xs text-muted-foreground italic">No notes yet.</p>
              )}
              <Textarea
                placeholder="Add a note…"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                rows={2}
                className="text-base md:text-sm"
              />
              <Button size="sm" variant="outline" className="w-full text-xs" onClick={handleAddNote} disabled={!noteText.trim()}>
                Add Note
              </Button>
            </CardContent>
          </Card>

          {/* Stats */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Conversation Stats</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs">
              <div className="flex justify-between"><span className="text-muted-foreground">AI messages</span><span className="font-medium">{aiMessages}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Contact messages</span><span className="font-medium">{contactMessages}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Total messages</span><span className="font-medium">{lead.conversation.length}</span></div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

// ── Slot picker sub-component ────────────────────────────────────────────────
// Note: getSlotsForDate, getOpenDays, useDemoStore are already imported above.

function SlotPicker({ leadId, onBook, onCancel }: { leadId: string; onBook: (date: string, time: string) => void; onCancel: () => void }) {
  const { appointments, settings } = useDemoStore()
  const now = practiceNow(settings.timezone)
  const days = getOpenDays(now, 5, settings.officeHours)
  const [selectedDay, setSelectedDay] = useState(days[0])

  const bookedSlots = appointments.filter(a => a.status !== "cancelled").map(a => ({ date: a.date, time: a.time, durationMin: a.durationMin }))
  const slots = getSlotsForDate(selectedDay, bookedSlots, settings.appointmentDurationMin, settings.appointmentBufferMin, now, settings.officeHours)

  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map(d => (
          <button
            key={d}
            onClick={() => setSelectedDay(d)}
            className={`min-h-11 flex-shrink-0 rounded-lg border px-3 py-3 text-xs font-medium transition-colors sm:py-2 ${
              selectedDay === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"
            }`}
          >
            {new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
          </button>
        ))}
      </div>
      {slots.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted-foreground">No available slots on this day.</p>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {slots.map(s => (
            <button
              key={s.time}
              disabled={!s.available}
              onClick={() => onBook(s.date, s.time)}
              className={`min-h-11 rounded-lg border px-3 py-2.5 text-center text-xs font-medium transition-colors ${
                s.available
                  ? "border-primary/30 bg-primary/5 hover:bg-primary hover:text-primary-foreground"
                  : "border-border bg-muted text-muted-foreground cursor-not-allowed opacity-50"
              }`}
            >
              {s.label}
              {!s.available && s.reason && <p className="text-[9px] mt-0.5">{s.reason}</p>}
            </button>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  )
}
// ── Zustand store: the app's single client-side data layer ──────────────────
// Two modes behind one interface (see lib/mode.ts):
//  • demo — everything is simulated in the browser (no real calls, texts, patients).
//  • live — the store mirrors the Worker's database. Every action calls the API
//    and then re-syncs, and `sync()` is polled so new calls/texts appear on their own.

import { create } from "zustand"
import {
  DemoCall, DemoLead, DemoAppointment, DemoSettings, ConvState,
  LeadStatus, CallStatus, AppointmentStatus, Service,
} from "@/lib/demo-types"
import { seedDemoData, DEFAULT_SETTINGS } from "@/lib/demo-data"
import { generateReply, makeMessage, renderTemplate } from "@/lib/ai-assistant"
import { firstAvailableSlot, practiceNow, toISODate } from "@/lib/slot-engine"
import { toast } from "@/components/ui/sonner"
import { IS_LIVE } from "@/lib/mode"
import { api } from "@/lib/api"

let storeUid = 0
function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${++storeUid}-${Math.random().toString(36).slice(2, 6)}`
}

// ── Live simulation state (transient — not part of demo data) ────────────────
export interface LiveCall {
  id: string
  callerName: string
  phone: string
  service: Service
  stage: "ringing" | "missed" | "sms-countdown" | "sms-sent"
  ringStartedAt: number
  missedAt?: number
  smsSentAt?: number
  leadId?: string
}

/** Where a seeded (pre-existing) demo conversation is up to, judged from its last assistant message. */
function deriveConvState(lead: DemoLead, settings: DemoSettings, appointments: DemoAppointment[]): ConvState {
  if (lead.convState) return lead.convState
  if (lead.optedOut || lead.status === "lost") return { stage: "opted_out" }
  if (lead.urgent) return { stage: "urgent" }
  if (lead.status === "booked" || lead.status === "pending-approval") return { stage: "booked" }
  if (lead.status === "needs-staff") return { stage: "needs_staff" }
  const lastAi = [...lead.conversation].reverse().find(m => m.sender === "ai")?.text.toLowerCase() ?? ""
  if (lastAi.includes("new or existing")) return { stage: "asked_new_or_existing" }
  if (lastAi.includes("your name")) return { stage: "asked_name" }
  if (lastAi.includes("reason for your visit")) return { stage: "asked_reason" }
  if (lastAi.includes("insurance")) return { stage: "asked_insurance" }
  if (lastAi.includes("does that work")) {
    const booked = appointments.filter(a => a.status !== "cancelled").map(a => ({ date: a.date, time: a.time, durationMin: a.durationMin }))
    const slot = firstAvailableSlot(booked, settings.appointmentDurationMin, settings.appointmentBufferMin, practiceNow(settings.timezone), settings.officeHours)
    return slot ? { stage: "slot_offered", offeredSlot: { date: slot.date, time: slot.time, label: slot.label } } : { stage: "needs_staff" }
  }
  return { stage: "greeted" }
}

export interface DemoStore {
  // ── Data (seeded in demo mode; loaded from the server in live mode) ──────
  calls: DemoCall[]
  leads: DemoLead[]
  appointments: DemoAppointment[]
  settings: DemoSettings

  // ── Demo-only simulated call (transient) ─────────────────────────────────
  liveCall: LiveCall | null

  // ── Live mode: server sync ───────────────────────────────────────────────
  loaded: boolean
  version: string | null
  sync: (force?: boolean) => Promise<void>

  // ── Actions ──────────────────────────────────────────────────────────────
  simulateCall: () => void
  advanceLiveCall: () => void
  sendContactMessage: (leadId: string, text: string) => void
  sendStaffMessage: (leadId: string, text: string, staffName: string) => void
  updateLeadStatus: (leadId: string, status: LeadStatus) => void
  assignStaff: (leadId: string, staffName: string) => void
  addNote: (leadId: string, note: string) => void
  optOut: (leadId: string) => void
  markLost: (leadId: string) => void
  markUrgent: (leadId: string) => void
  cancelFollowUp: (leadId: string) => void
  bookAppointment: (leadId: string, date: string, time: string) => void
  approveAppointment: (apptId: string, approverName: string) => void
  cancelAppointment: (apptId: string) => void
  rescheduleAppointment: (apptId: string, date: string, time: string) => void
  updateSettings: (patch: Partial<DemoSettings>) => void
  resetDemoData: () => void
}

function nowMs() { return Date.now() }

export const useDemoStore = create<DemoStore>((set, get) => {
  const seeded = IS_LIVE
    ? { calls: [], leads: [], appointments: [], settings: DEFAULT_SETTINGS }
    : seedDemoData()

  /** Live mode: send a change to the server, then refresh. Errors are shown as toasts. */
  async function act(method: string, path: string, body?: unknown, successMessage?: string) {
    try {
      await api(method, path, body)
      if (successMessage) toast(successMessage, { duration: 2000 })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong")
    }
    await get().sync(true)
  }

  let syncing = false

  return {
    calls: seeded.calls,
    leads: seeded.leads,
    appointments: seeded.appointments,
    settings: seeded.settings,
    liveCall: null,
    loaded: !IS_LIVE,
    version: null,

    async sync(force = false) {
      if (!IS_LIVE || syncing) return
      syncing = true
      try {
        const v = force ? "" : (get().version ?? "")
        const data = await api<{ unchanged?: boolean; version: string } & Partial<Pick<DemoStore, "calls" | "leads" | "appointments" | "settings">>>(
          "GET", `/api/state?v=${encodeURIComponent(v)}`,
        )
        if (data.unchanged) return
        set({
          calls: data.calls ?? [], leads: data.leads ?? [], appointments: data.appointments ?? [],
          settings: data.settings ?? get().settings, version: data.version, loaded: true,
        })
      } catch (err) {
        console.error("sync failed", err)
      } finally {
        syncing = false
      }
    },

    // ── Simulate an incoming call → ring → miss → SMS in ≤5s ────────────────
    simulateCall() {
      if (IS_LIVE) return
      const state = get()
      if (state.liveCall) {
        toast.info("A call is already in progress.")
        return
      }

      const names = [
        { name: "Alex Rivera", phone: "(407) 555-0891", service: "checkup" as Service },
        { name: "Morgan Lee", phone: "(407) 555-0924", service: "cleaning" as Service },
        { name: "Jordan Blake", phone: "(407) 555-0857", service: "whitening" as Service },
        { name: "Casey Torres", phone: "(407) 555-0963", service: "cosmetic-consult" as Service },
      ]
      const caller = names[Math.floor(Math.random() * names.length)]

      const live: LiveCall = {
        id: uid("live"),
        callerName: caller.name,
        phone: caller.phone,
        service: caller.service,
        stage: "ringing",
        ringStartedAt: nowMs(),
      }

      set({ liveCall: live })
      toast(`📞 Incoming call from ${caller.name}…`, { duration: 3000 })

      // Ring for ~4 seconds, then miss
      setTimeout(() => {
        const s = get()
        if (!s.liveCall || s.liveCall.id !== live.id || s.liveCall.stage !== "ringing") return
        set({ liveCall: { ...s.liveCall, stage: "missed", missedAt: nowMs() } })
        toast("❌ Call missed", { duration: 2000 })

        // Create the lead
        const leadId = uid("lead")
        const callId = uid("call")
        const lead: DemoLead = {
          id: leadId,
          callerName: caller.name,
          phone: caller.phone,
          service: caller.service,
          isNewPatient: true,
          status: "new",
          callStatus: "missed",
          smsSent: false,
          smsDelivered: false,
          conversation: [],
          createdAt: nowMs(),
          updatedAt: nowMs(),
          optedOut: false,
          urgent: false,
          notes: "",
        }
        const call: DemoCall = {
          id: callId,
          callerName: caller.name,
          phone: caller.phone,
          service: caller.service,
          status: "missed",
          leadId,
          createdAt: nowMs(),
          updatedAt: nowMs(),
        }

        set(s2 => ({
          leads: [lead, ...s2.leads],
          calls: [call, ...s2.calls],
          liveCall: { ...s2.liveCall!, stage: "sms-countdown", leadId },
        }))

        // Send SMS after exactly 5 seconds from missed
        setTimeout(() => {
          const s3 = get()
          if (!s3.liveCall || s3.liveCall.leadId !== leadId) return

          const smsText = renderTemplate(get().settings.smsTemplate || DEFAULT_SETTINGS.smsTemplate, get().settings)
          const aiMsg = makeMessage("ai", smsText)
          const smsAt = nowMs()

          set(s4 => ({
            leads: s4.leads.map(l =>
              l.id === leadId
                ? {
                    ...l,
                    status: "contacted" as LeadStatus,
                    smsSent: true,
                    smsDelivered: true,
                    smsTimestamp: smsAt,
                    conversation: [aiMsg],
                    updatedAt: smsAt,
                  }
                : l
            ),
            liveCall: { ...s4.liveCall!, stage: "sms-sent", smsSentAt: smsAt },
          }))

          toast("💬 SMS sent to " + caller.name, { duration: 3000 })

          // Auto-run AI reply if contact responds later (via sendContactMessage)
          // Clear live call after a beat
          setTimeout(() => {
            set(s5 => (s5.liveCall?.leadId === leadId ? { liveCall: null } : {}))
          }, 2000)
        }, 5000)
      }, 4000)
    },

    // Kept for API compat — not used in current flow
    advanceLiveCall() {},

    // ── Demo only: the "contact" types a message → the assistant replies ────
    sendContactMessage(leadId, text) {
      if (IS_LIVE) return
      const contactMsg = makeMessage("contact", text)
      set(s => ({
        leads: s.leads.map(l =>
          l.id === leadId
            ? { ...l, conversation: [...l.conversation, contactMsg], updatedAt: nowMs() }
            : l
        ),
      }))

      const delay = 1200 + Math.random() * 1800
      setTimeout(() => {
        const s = get()
        const lead = s.leads.find(l => l.id === leadId)
        if (!lead || lead.optedOut) return

        const result = generateReply({
          state: deriveConvState(lead, s.settings, s.appointments),
          text,
          bookedSlots: s.appointments
            .filter(a => a.status !== "cancelled")
            .map(a => ({ date: a.date, time: a.time, durationMin: a.durationMin })),
          durationMin: s.settings.appointmentDurationMin,
          bufferMin: s.settings.appointmentBufferMin,
          officeHours: s.settings.officeHours,
          now: practiceNow(s.settings.timezone),
          practiceName: s.settings.practiceName,
          practicePhone: s.settings.practicePhone,
          emergencyMessage: s.settings.emergencyMessage,
        })

        const updates: Partial<DemoLead> = {
          updatedAt: nowMs(),
          convState: result.nextState,
          conversation: result.reply ? [...lead.conversation, makeMessage("ai", result.reply)] : lead.conversation,
        }
        if (result.newStatus) updates.status = result.newStatus
        if (result.urgent) updates.urgent = true
        if (result.optedOut) updates.optedOut = true
        if (result.nextState.patientName) updates.callerName = result.nextState.patientName

        set(s2 => ({ leads: s2.leads.map(l => (l.id === leadId ? { ...l, ...updates } : l)) }))

        if (result.bookedSlot) get().bookAppointment(leadId, result.bookedSlot.date, result.bookedSlot.time)
        if (result.optedOut) toast("Contact opted out", { duration: 3000 })
        if (result.urgent) toast("🚨 Urgent conversation flagged for staff", { duration: 4000 })
      }, delay)
    },

    // ── Staff sends a message in a conversation ──────────────────────────────
    sendStaffMessage(leadId, text, _staffName) {
      if (IS_LIVE) { void act("POST", `/api/leads/${leadId}/messages`, { text }); return }
      const staffMsg = makeMessage("staff", text)
      set(s => ({
        leads: s.leads.map(l =>
          l.id === leadId
            ? {
                ...l,
                conversation: [...l.conversation, staffMsg],
                convState: { ...deriveConvState(l, s.settings, s.appointments), stage: "needs_staff" },
                updatedAt: nowMs(),
              }
            : l
        ),
      }))
    },

    // ── Lead management ──────────────────────────────────────────────────────
    updateLeadStatus(leadId, status) {
      if (IS_LIVE) { void act("PATCH", `/api/leads/${leadId}`, { status }); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, status, updatedAt: nowMs() } : l)),
      }))
    },

    assignStaff(leadId, staffName) {
      if (IS_LIVE) { void act("PATCH", `/api/leads/${leadId}`, { assignedStaff: staffName }); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, assignedStaff: staffName, updatedAt: nowMs() } : l)),
      }))
    },

    addNote(leadId, note) {
      if (IS_LIVE) { void act("POST", `/api/leads/${leadId}/notes`, { note }); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, notes: l.notes ? l.notes + "\n" + note : note, updatedAt: nowMs() } : l)),
      }))
    },

    optOut(leadId) {
      if (IS_LIVE) { void act("POST", `/api/leads/${leadId}/opt-out`, undefined, "Contact opted out"); return }
      const { settings } = get()
      const optOutMsg = makeMessage("ai", `You've been opted out of text messages from ${settings.practiceName}. If you change your mind, you can always call us at ${settings.practicePhone}. Take care!`)
      set(s => ({
        leads: s.leads.map(l =>
          l.id === leadId
            ? { ...l, status: "lost" as LeadStatus, optedOut: true, conversation: [...l.conversation, optOutMsg], updatedAt: nowMs() }
            : l
        ),
      }))
      toast("Contact opted out", { duration: 3000 })
    },

    markLost(leadId) {
      if (IS_LIVE) { void act("PATCH", `/api/leads/${leadId}`, { status: "lost" }); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, status: "lost" as LeadStatus, updatedAt: nowMs() } : l)),
      }))
    },

    markUrgent(leadId) {
      if (IS_LIVE) { void act("PATCH", `/api/leads/${leadId}`, { urgent: true, status: "needs-staff" }, "Marked as urgent"); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, status: "needs-staff" as LeadStatus, urgent: true, updatedAt: nowMs() } : l)),
      }))
      toast("🚨 Marked as urgent — staff notified", { duration: 3000 })
    },

    cancelFollowUp(leadId) {
      if (IS_LIVE) { void act("PATCH", `/api/leads/${leadId}`, { followUpDue: null }); return }
      set(s => ({
        leads: s.leads.map(l => (l.id === leadId ? { ...l, followUpDue: undefined, updatedAt: nowMs() } : l)),
      }))
    },

    // ── Booking ──────────────────────────────────────────────────────────────
    bookAppointment(leadId, date, time) {
      if (IS_LIVE) { void act("POST", `/api/leads/${leadId}/appointments`, { date, time }, "Appointment booked"); return }
      const s = get()
      const lead = s.leads.find(l => l.id === leadId)
      if (!lead) return

      const apptId = uid("appt")
      const appt: DemoAppointment = {
        id: apptId,
        leadId,
        patientName: lead.callerName,
        service: lead.service,
        date,
        time,
        durationMin: s.settings.appointmentDurationMin,
        bufferMin: s.settings.appointmentBufferMin,
        source: "ai-booking",
        status: "scheduled",
        notes: "",
        createdAt: nowMs(),
      }

      set(s2 => ({
        appointments: [appt, ...s2.appointments],
        leads: s2.leads.map(l =>
          l.id === leadId
            ? { ...l, status: "booked" as LeadStatus, callStatus: "booked" as CallStatus, bookedAppointmentId: apptId, updatedAt: nowMs() }
            : l
        ),
        calls: s2.calls.map(c =>
          c.leadId === leadId ? { ...c, status: "booked" as CallStatus, updatedAt: nowMs() } : c
        ),
      }))

      toast(`📅 Appointment booked for ${lead.callerName}`, { duration: 4000 })
    },

    approveAppointment(apptId, approverName) {
      if (IS_LIVE) { void act("PATCH", `/api/appointments/${apptId}`, { status: "approved" }, "Appointment approved — confirmation text sent"); return }
      set(s => ({
        appointments: s.appointments.map(a =>
          a.id === apptId ? { ...a, status: "approved" as AppointmentStatus, approvedBy: approverName } : a
        ),
      }))
      toast("Appointment approved", { duration: 2000 })
    },

    cancelAppointment(apptId) {
      if (IS_LIVE) { void act("PATCH", `/api/appointments/${apptId}`, { status: "cancelled" }, "Appointment cancelled"); return }
      set(s => ({
        appointments: s.appointments.map(a =>
          a.id === apptId ? { ...a, status: "cancelled" as AppointmentStatus } : a
        ),
        leads: s.leads.map(l =>
          l.bookedAppointmentId === apptId
            ? { ...l, status: "responded" as LeadStatus, callStatus: "follow-up" as CallStatus, bookedAppointmentId: undefined, updatedAt: nowMs() }
            : l
        ),
      }))
      toast("Appointment cancelled", { duration: 2000 })
    },

    rescheduleAppointment(apptId, date, time) {
      if (IS_LIVE) { void act("PATCH", `/api/appointments/${apptId}`, { date, time }, "Appointment rescheduled — patient notified"); return }
      set(s => ({
        appointments: s.appointments.map(a =>
          a.id === apptId ? { ...a, date, time } : a
        ),
      }))
      toast("Appointment rescheduled", { duration: 2000 })
    },

    // ── Settings ─────────────────────────────────────────────────────────────
    updateSettings(patch) {
      if (IS_LIVE) {
        set(s => ({ settings: { ...s.settings, ...patch } })) // show the change instantly
        void act("PUT", "/api/settings", patch)
        return
      }
      set(s => ({ settings: { ...s.settings, ...patch } }))
    },

    // ── Reset (demo only) ────────────────────────────────────────────────────
    resetDemoData() {
      if (IS_LIVE) return
      const fresh = seedDemoData()
      set({
        calls: fresh.calls,
        leads: fresh.leads,
        appointments: fresh.appointments,
        settings: fresh.settings,
        liveCall: null,
      })
      toast("Demo data reset", { duration: 3000 })
    },
  }
})

// ── Derived metrics (pure functions, not stored) ─────────────────────────────

export function useMetrics() {
  const { calls, leads, appointments, settings } = useDemoStore()

  const missed = calls.filter(c => c.status === "missed" || c.status === "disconnected" || c.status === "booked").length
  const contacted = leads.filter(l => l.smsSent).length
  const conversationsStarted = leads.filter(l => l.conversation.length > 1).length
  const booked = appointments.filter(a => a.status !== "cancelled").length
  const conversionRate = missed > 0 ? Math.round((booked / missed) * 100) : 0
  const unanswered = leads.filter(l => l.status === "contacted" && l.conversation.length <= 1).length
  const revenue = appointments.filter(a => a.status === "approved" || a.status === "completed").length * settings.estimatedAppointmentValue
  const needsStaff = leads.filter(l => l.status === "needs-staff").length

  const responseTimes = leads
    .filter(l => l.smsSent && l.smsTimestamp && l.createdAt)
    .map(l => (l.smsTimestamp! - l.createdAt) / 1000)
  const avgResponseSec = responseTimes.length > 0
    ? Math.round(responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length)
    : 0

  return {
    totalMissedCalls: missed,
    totalContacted: contacted,
    conversationsStarted,
    appointmentsBooked: booked,
    conversionRate,
    unansweredLeads: unanswered,
    estimatedRevenue: revenue,
    avgResponseTimeSec: avgResponseSec,
    leadsNeedingStaff: needsStaff,
  }
}

export function useDailyChart() {
  const { calls, leads, appointments, settings } = useDemoStore()
  const days: Record<string, { date: string; missedCalls: number; contacted: number; booked: number; revenue: number }> = {}

  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = toISODate(d)
    days[key] = { date: key, missedCalls: 0, contacted: 0, booked: 0, revenue: 0 }
  }

  for (const c of calls) {
    const key = toISODate(new Date(c.createdAt))
    if (days[key]) days[key].missedCalls++
  }
  for (const l of leads) {
    const key = toISODate(new Date(l.createdAt))
    if (days[key]) days[key].contacted++
  }
  for (const a of appointments) {
    if (a.status !== "cancelled") {
      const key = a.date
      if (days[key]) {
        days[key].booked++
        if (a.status === "approved" || a.status === "completed") {
          days[key].revenue += settings.estimatedAppointmentValue
        }
      }
    }
  }

  return Object.values(days)
}
// ── Seeded demo data for Lake Baldwin Dental — Missed Call Recovery ──────────
// Realistic fictional records. Every record is clearly demo data. No real
// patient information, phone numbers, or medical details.

import { DemoLead, DemoAppointment, DemoCall, DemoSettings, DemoMessage, OFFICE_HOURS } from "./demo-types"
import { toISODate } from "./slot-engine"

function pad(n: number) { return String(n).padStart(2, "0") }
function ts(offsetMs: number): number { return Date.now() - offsetMs }
function mins(n: number) { return n * 60_000 }
function hrs(n: number) { return n * 3_600_000 }

export const DEFAULT_SETTINGS: DemoSettings = {
  practiceName: "Lake Baldwin Dental",
  practicePhone: "(407) 515-8500",
  practiceAddress: "950 Lake Baldwin Lane, Orlando, FL 32814",
  timezone: "America/New_York",
  officeHours: OFFICE_HOURS,
  appointmentDurationMin: 60,
  appointmentBufferMin: 15,
  estimatedAppointmentValue: 350,
  smsTemplate: "Hi! This is Lake Baldwin Dental. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.",
  followUp24hEnabled: true,
  followUp72hEnabled: true,
  emergencyMessage: "If you're experiencing severe bleeding, trouble breathing, or a life-threatening emergency, call 911. For other urgent dental concerns, our team will contact you as soon as possible.",
  ownerEmail: "",
  staffNotifyOnNewLead: true,
  staffNotifyOnBooking: true,
  staffNotifyOnUrgent: true,
}

export interface SeedResult {
  calls: DemoCall[]
  leads: DemoLead[]
  appointments: DemoAppointment[]
  settings: DemoSettings
}

let idCounter = 0
function uid(prefix: string) { return `${prefix}-${Date.now().toString(36)}-${++idCounter}` }

function msg(sender: "ai" | "contact" | "staff", text: string, offsetMs: number): DemoMessage {
  return { id: uid("msg"), sender, text, timestamp: ts(offsetMs), isAi: sender === "ai" }
}

export function seedDemoData(): SeedResult {
  idCounter = 0

  const appointments: DemoAppointment[] = []
  const leads: DemoLead[] = []
  const calls: DemoCall[] = []

  // ── Helper to create a lead + call pair ────────────────────────────────────
  function addLead(opts: {
    name: string
    phone: string
    service: DemoLead["service"]
    isNew: boolean
    status: DemoLead["status"]
    callStatus: DemoLead["callStatus"]
    smsSent: boolean
    smsDelivered?: boolean
    conversation: DemoMessage[]
    createdAgoMs: number
    urgent?: boolean
    optedOut?: boolean
    assignedStaff?: string
    notes?: string
    bookedAppt?: { date: string; time: string; source: "ai-booking" | "manual"; status: DemoAppointment["status"]; approvedBy?: string }
    followUpDue?: number
  }): DemoLead {
    const leadId = uid("lead")
    const callId = uid("call")
    let apptId: string | undefined

    if (opts.bookedAppt) {
      apptId = uid("appt")
      appointments.push({
        id: apptId,
        leadId,
        patientName: opts.name,
        service: opts.service,
        date: opts.bookedAppt.date,
        time: opts.bookedAppt.time,
        durationMin: 60,
        bufferMin: 15,
        source: opts.bookedAppt.source,
        status: opts.bookedAppt.status,
        approvedBy: opts.bookedAppt.approvedBy,
        notes: "",
        createdAt: ts(opts.createdAgoMs - mins(10)),
      })
    }

    const lead: DemoLead = {
      id: leadId,
      callerName: opts.name,
      phone: opts.phone,
      service: opts.service,
      isNewPatient: opts.isNew,
      status: opts.status,
      callStatus: opts.callStatus,
      smsSent: opts.smsSent,
      smsDelivered: opts.smsDelivered ?? opts.smsSent,
      smsTimestamp: opts.smsSent ? ts(opts.createdAgoMs - 5_000) : undefined,
      followUpDue: opts.followUpDue,
      assignedStaff: opts.assignedStaff,
      notes: opts.notes || "",
      conversation: opts.conversation,
      createdAt: ts(opts.createdAgoMs),
      updatedAt: ts(opts.createdAgoMs - mins(5)),
      optedOut: opts.optedOut ?? false,
      urgent: opts.urgent ?? false,
      bookedAppointmentId: apptId,
    }
    leads.push(lead)

    calls.push({
      id: callId,
      callerName: opts.name,
      phone: opts.phone,
      service: opts.service,
      status: opts.callStatus,
      leadId,
      createdAt: ts(opts.createdAgoMs),
      updatedAt: ts(opts.createdAgoMs - mins(3)),
    })

    return lead
  }

  // ── Next open days for booked appointments ─────────────────────────────────
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const nextDay = new Date()
  nextDay.setDate(nextDay.getDate() + 2)

  // ── 1. Booked via AI (converted) ───────────────────────────────────────────
  addLead({
    name: "Jessica Moreno",
    phone: "(407) 555-0142",
    service: "cleaning",
    isNew: true,
    status: "booked",
    callStatus: "booked",
    smsSent: true,
    createdAgoMs: hrs(26),
    conversation: [
      msg("ai", "Hi Jessica! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(26)),
      msg("contact", "Yes please! I'm a new patient.", hrs(26) + mins(2)),
      msg("ai", "Wonderful! Welcome! We're glad to help a new patient. May I have your name, please?", hrs(26) + mins(2)),
      msg("contact", "Jessica Moreno", hrs(26) + mins(4)),
      msg("ai", "Nice to meet you, Jessica! What's the general reason for your visit today?", hrs(26) + mins(4)),
      msg("contact", "I'd like to get a cleaning", hrs(26) + mins(6)),
      msg("ai", "Got it — a cleaning & hygiene. Do you currently have dental insurance? (Yes or No — we accept PPO plans, and Visa, Mastercard, Amex, and Discover.)", hrs(26) + mins(6)),
      msg("contact", "Yes I do", hrs(26) + mins(8)),
      msg("ai", `Perfect! Our next available appointment for an Initial New-Patient Consultation is ${nextDay.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} at 9:00 AM. Does that work for you?`, hrs(26) + mins(8)),
      msg("contact", "Yes that works!", hrs(26) + mins(10)),
      msg("ai", `You're all set! Your appointment is booked for ${toISODate(nextDay)} at 9:00 AM. You'll receive a confirmation shortly. We look forward to seeing you!`, hrs(26) + mins(10)),
    ],
    bookedAppt: { date: toISODate(nextDay), time: "09:00", source: "ai-booking", status: "approved", approvedBy: "Dr. Elena Vasquez (Demo)" },
    assignedStaff: "Dr. Elena Vasquez (Demo)",
    notes: "New patient — PPO insurance confirmed via SMS.",
  })

  // ── 2. Responded, mid-conversation ─────────────────────────────────────────
  addLead({
    name: "David Kowalski",
    phone: "(407) 555-0198",
    service: "whitening",
    isNew: true,
    status: "responded",
    callStatus: "missed",
    smsSent: true,
    createdAgoMs: hrs(4),
    conversation: [
      msg("ai", "Hi David! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(4)),
      msg("contact", "Yes, I want to get my teeth whitened", hrs(4) + mins(3)),
      msg("ai", "Great! Are you a new or existing patient with us?", hrs(4) + mins(3)),
      msg("contact", "New patient", hrs(4) + mins(5)),
      msg("ai", "Wonderful! Welcome! We're glad to help a new patient. May I have your name, please?", hrs(4) + mins(5)),
      msg("contact", "David Kowalski", hrs(4) + mins(7)),
      msg("ai", "Nice to meet you, David! What's the general reason for your visit today?", hrs(4) + mins(7)),
      msg("contact", "Teeth whitening", hrs(4) + mins(9)),
      msg("ai", "Got it — a whitening. Do you currently have dental insurance? (Yes or No — we accept PPO plans, and Visa, Mastercard, Amex, and Discover.)", hrs(4) + mins(9)),
    ],
    assignedStaff: "Marcus Chen (Demo)",
  })

  // ── 3. Contacted, no reply yet (follow-up due) ─────────────────────────────
  addLead({
    name: "Amanda Reyes",
    phone: "(407) 555-0234",
    service: "checkup",
    isNew: false,
    status: "contacted",
    callStatus: "missed",
    smsSent: true,
    createdAgoMs: hrs(27),
    followUpDue: ts(-hrs(3)), // was due 3 hrs ago
    conversation: [
      msg("ai", "Hi Amanda! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(27)),
    ],
    assignedStaff: "Priya Sharma (Demo)",
    notes: "Existing patient — no response after 24h. Follow-up due.",
  })

  // ── 4. Urgent / needs staff ────────────────────────────────────────────────
  addLead({
    name: "Robert Tanaka",
    phone: "(407) 555-0277",
    service: "emergency",
    isNew: true,
    status: "needs-staff",
    callStatus: "missed",
    smsSent: true,
    createdAgoMs: hrs(2),
    urgent: true,
    conversation: [
      msg("ai", "Hi Robert! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(2)),
      msg("contact", "I have severe pain and swelling in my jaw, I think it's an emergency", hrs(2) + mins(1)),
      msg("ai", "If you're experiencing severe bleeding, trouble breathing, or a life-threatening emergency, call 911. For other urgent dental concerns, our team will contact you as soon as possible.", hrs(2) + mins(1)),
    ],
    assignedStaff: "Dr. Elena Vasquez (Demo)",
    notes: "URGENT: Patient reports severe jaw pain and swelling. Escalated to staff immediately.",
  })

  // ── 5. Opted out ───────────────────────────────────────────────────────────
  addLead({
    name: "Linda Forsythe",
    phone: "(407) 555-0311",
    service: "checkup",
    isNew: false,
    status: "lost",
    callStatus: "missed",
    smsSent: true,
    createdAgoMs: hrs(50),
    optedOut: true,
    conversation: [
      msg("ai", "Hi Linda! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(50)),
      msg("contact", "STOP", hrs(50) + mins(5)),
      msg("ai", "You've been opted out of text messages from Lake Baldwin Dental. If you change your mind, you can always call us at (407) 515-8500. Take care!", hrs(50) + mins(5)),
    ],
    notes: "Opted out via STOP. Do not contact.",
  })

  // ── 6. Answered call (no lead needed) ──────────────────────────────────────
  calls.push({
    id: uid("call"),
    callerName: "George Pappas",
    phone: "(407) 555-0089",
    service: "checkup",
    status: "answered",
    createdAt: ts(hrs(5)),
    updatedAt: ts(hrs(5) + mins(4)),
  })

  // ── 7. Answered call ───────────────────────────────────────────────────────
  calls.push({
    id: uid("call"),
    callerName: "Maria Delgado",
    phone: "(407) 555-0123",
    service: "cosmetic-consult",
    status: "answered",
    createdAt: ts(hrs(8)),
    updatedAt: ts(hrs(8) + mins(6)),
  })

  // ── 8. Booked pending approval ─────────────────────────────────────────────
  addLead({
    name: "Kevin O'Brien",
    phone: "(407) 555-0356",
    service: "orthodontic-consult",
    isNew: true,
    status: "pending-approval",
    callStatus: "booked",
    smsSent: true,
    createdAgoMs: hrs(30),
    conversation: [
      msg("ai", "Hi Kevin! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(30)),
      msg("contact", "Yes, I'd like to learn about Invisalign", hrs(30) + mins(4)),
      msg("ai", "Great! Are you a new or existing patient with us?", hrs(30) + mins(4)),
      msg("contact", "New patient", hrs(30) + mins(6)),
      msg("ai", "Wonderful! Welcome! We're glad to help a new patient. May I have your name, please?", hrs(30) + mins(6)),
      msg("contact", "Kevin O'Brien", hrs(30) + mins(8)),
      msg("ai", "Nice to meet you, Kevin! What's the general reason for your visit today?", hrs(30) + mins(8)),
      msg("contact", "Invisalign consultation", hrs(30) + mins(10)),
      msg("ai", "Got it — an orthodontic consult. Do you currently have dental insurance? (Yes or No — we accept PPO plans, and Visa, Mastercard, Amex, and Discover.)", hrs(30) + mins(10)),
      msg("contact", "No insurance", hrs(30) + mins(12)),
      msg("ai", `Perfect! Our next available appointment for an Initial New-Patient Consultation is ${tomorrow.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} at 10:00 AM. Does that work for you?`, hrs(30) + mins(12)),
      msg("contact", "Yes", hrs(30) + mins(14)),
      msg("ai", `You're all set! Your appointment is booked for ${toISODate(tomorrow)} at 10:00 AM. You'll receive a confirmation shortly. Our team will review the booking. We look forward to seeing you!`, hrs(30) + mins(14)),
    ],
    bookedAppt: { date: toISODate(tomorrow), time: "10:00", source: "ai-booking", status: "scheduled" },
    assignedStaff: "Marcus Chen (Demo)",
    notes: "No insurance — may need split payment discussion.",
  })

  // ── 9. Missed, SMS sent, no reply (new lead) ──────────────────────────────
  addLead({
    name: "Sarah Nguyen",
    phone: "(407) 555-0445",
    service: "cleaning",
    isNew: true,
    status: "contacted",
    callStatus: "missed",
    smsSent: true,
    createdAgoMs: hrs(1),
    conversation: [
      msg("ai", "Hi Sarah! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(1)),
    ],
  })

  // ── 10. Disconnected call, follow-up required ─────────────────────────────
  addLead({
    name: "Tom Becker",
    phone: "(407) 555-0512",
    service: "checkup",
    isNew: false,
    status: "contacted",
    callStatus: "disconnected",
    smsSent: true,
    createdAgoMs: hrs(49),
    followUpDue: ts(-hrs(25)), // overdue by 25 hrs
    conversation: [
      msg("ai", "Hi Tom! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(49)),
    ],
    assignedStaff: "Priya Sharma (Demo)",
    notes: "Call disconnected before answer. Follow-up overdue.",
  })

  // ── 11. Booked + completed ─────────────────────────────────────────────────
  addLead({
    name: "Rachel Goldman",
    phone: "(407) 555-0678",
    service: "cosmetic-consult",
    isNew: true,
    status: "booked",
    callStatus: "booked",
    smsSent: true,
    createdAgoMs: hrs(74),
    conversation: [
      msg("ai", "Hi Rachel! This is Lake Baldwin Dental's virtual assistant. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.", hrs(74)),
      msg("contact", "Yes! I want a smile makeover consultation", hrs(74) + mins(3)),
      msg("ai", "Great! Are you a new or existing patient with us?", hrs(74) + mins(3)),
      msg("contact", "New patient", hrs(74) + mins(5)),
      msg("ai", "Wonderful! Welcome! We're glad to help a new patient. May I have your name, please?", hrs(74) + mins(5)),
      msg("contact", "Rachel Goldman", hrs(74) + mins(7)),
      msg("ai", "Nice to meet you, Rachel! What's the general reason for your visit today?", hrs(74) + mins(7)),
      msg("contact", "Cosmetic dentistry — veneers", hrs(74) + mins(9)),
      msg("ai", "Got it — a cosmetic consult. Do you currently have dental insurance? (Yes or No — we accept PPO plans, and Visa, Mastercard, Amex, and Discover.)", hrs(74) + mins(9)),
      msg("contact", "Yes", hrs(74) + mins(11)),
      msg("ai", `Perfect! Our next available appointment for an Initial New-Patient Consultation is ${tomorrow.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })} at 11:00 AM. Does that work for you?`, hrs(74) + mins(11)),
      msg("contact", "Yes perfect!", hrs(74) + mins(13)),
      msg("ai", `You're all set! Your appointment is booked. We look forward to seeing you!`, hrs(74) + mins(13)),
    ],
    bookedAppt: { date: toISODate(new Date(Date.now() - 86400000)), time: "11:00", source: "ai-booking", status: "completed", approvedBy: "Dr. Elena Vasquez (Demo)" },
    assignedStaff: "Dr. Elena Vasquez (Demo)",
    notes: "Completed consultation — treatment plan discussed.",
  })

  // ── 12. New lead, SMS pending (just missed) ───────────────────────────────
  addLead({
    name: "James Whitfield",
    phone: "(407) 555-0733",
    service: "emergency",
    isNew: true,
    status: "new",
    callStatus: "missed",
    smsSent: false,
    createdAgoMs: mins(2),
    conversation: [],
  })

  return { calls, leads, appointments, settings: { ...DEFAULT_SETTINGS } }
}
// ── Call now — shared types ──────────────────────────────────────────────────
// Used by the React app AND the Cloudflare Worker (worker/ imports this file),
// so keep it free of browser-only code.

export type CallStatus =
  | "ringing"
  | "answered"
  | "missed"
  | "disconnected"
  | "follow-up"
  | "booked"

export type LeadStatus =
  | "new"
  | "contacted"
  | "responded"
  | "pending-approval"
  | "booked"
  | "lost"
  | "needs-staff"

export type MessageSender = "ai" | "contact" | "staff"

export type AppointmentStatus = "scheduled" | "approved" | "cancelled" | "completed"

export type PersonaRole = "owner" | "manager" | "receptionist"

export type Service =
  | "cleaning"
  | "checkup"
  | "whitening"
  | "orthodontic-consult"
  | "cosmetic-consult"
  | "emergency"

export const SERVICE_LABELS: Record<Service, string> = {
  cleaning: "Cleaning & Hygiene",
  checkup: "Comprehensive Exam",
  whitening: "Whitening",
  "orthodontic-consult": "Orthodontic Consult",
  "cosmetic-consult": "Cosmetic Consult",
  emergency: "Emergency Visit",
}

export const CALL_STATUS_LABELS: Record<CallStatus, string> = {
  ringing: "Ringing",
  answered: "Answered",
  missed: "Missed",
  disconnected: "Disconnected",
  "follow-up": "Follow-up Required",
  booked: "Converted / Booked",
}

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  responded: "Responded",
  "pending-approval": "Pending Approval",
  booked: "Booked",
  lost: "Lost",
  "needs-staff": "Needs Staff",
}

export const LEAD_STATUS_COLORS: Record<LeadStatus, { bg: string; text: string; dot: string }> = {
  new: { bg: "bg-info/10 text-info", text: "text-info", dot: "bg-info" },
  contacted: { bg: "bg-primary/10 text-primary", text: "text-primary", dot: "bg-primary" },
  responded: { bg: "bg-success/10 text-success", text: "text-success", dot: "bg-success" },
  "pending-approval": { bg: "bg-warning/10 text-warning", text: "text-warning", dot: "bg-warning" },
  booked: { bg: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400", text: "text-emerald-600", dot: "bg-emerald-500" },
  lost: { bg: "bg-muted text-muted-foreground", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  "needs-staff": { bg: "bg-urgent/10 text-urgent", text: "text-urgent", dot: "bg-urgent" },
}

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Scheduled",
  approved: "Approved",
  cancelled: "Cancelled",
  completed: "Completed",
}

export const CALL_STATUS_COLORS: Record<CallStatus, string> = {
  ringing: "bg-primary/10 text-primary",
  answered: "bg-success/10 text-success",
  missed: "bg-urgent/10 text-urgent",
  disconnected: "bg-muted text-muted-foreground",
  "follow-up": "bg-warning/10 text-warning",
  booked: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400",
}

// ── Office Hours (America/New_York) ──────────────────────────────────────────
// 0 = Sunday … 6 = Saturday. [openHour, openMin, closeHour, closeMin]
export const OFFICE_HOURS: Record<number, [number, number, number, number] | null> = {
  0: null, // Sunday
  1: [8, 0, 16, 30],  // Monday 8:00 AM – 4:30 PM
  2: [8, 0, 17, 0],   // Tuesday 8:00 AM – 5:00 PM
  3: [8, 0, 17, 0],   // Wednesday 8:00 AM – 5:00 PM
  4: [7, 0, 15, 0],   // Thursday 7:00 AM – 3:00 PM
  5: null, // Friday — closed
  6: null, // Saturday — closed
}

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

// ── Data Interfaces ──────────────────────────────────────────────────────────

export interface DemoMessage {
  id: string
  sender: MessageSender
  text: string
  timestamp: number // ms epoch
  isAi?: boolean
}

export interface OfferedSlot {
  date: string // "YYYY-MM-DD"
  time: string // "HH:MM" 24h
  label: string // "9:15 AM"
}

export type ConvStage =
  | "greeted" // first text sent; waiting for the caller's first reply
  | "asked_new_or_existing"
  | "asked_name"
  | "asked_reason"
  | "asked_insurance"
  | "slot_offered"
  | "booked"
  | "needs_staff" // handed to a human; the assistant stays quiet
  | "urgent" // emergency wording seen; the assistant stays quiet
  | "opted_out"

/** Where the assistant is in the scripted conversation (stored per lead). */
export interface ConvState {
  stage: ConvStage
  patientName?: string
  isNewPatient?: boolean
  service?: Service
  hasInsurance?: boolean
  offeredSlot?: OfferedSlot
  declinedSlots?: OfferedSlot[]
}

export interface DemoLead {
  id: string
  callerName: string
  phone: string
  service: Service
  isNewPatient: boolean
  status: LeadStatus
  callStatus: CallStatus
  smsSent: boolean
  smsDelivered: boolean
  smsTimestamp?: number
  followUpDue?: number
  assignedStaff?: string
  notes: string
  conversation: DemoMessage[]
  createdAt: number
  updatedAt: number
  optedOut: boolean
  urgent: boolean
  bookedAppointmentId?: string
  convState?: ConvState
}

export interface DemoAppointment {
  id: string
  leadId: string
  patientName: string
  service: Service
  date: string // "YYYY-MM-DD"
  time: string // "HH:MM" 24h
  durationMin: number
  bufferMin: number
  source: "ai-booking" | "manual"
  status: AppointmentStatus
  approvedBy?: string
  notes: string
  createdAt: number
}

export interface DemoCall {
  id: string
  callerName: string
  phone: string
  service: Service
  status: CallStatus
  leadId?: string
  createdAt: number
  updatedAt: number
}

export interface DemoSettings {
  practiceName: string
  practicePhone: string
  practiceAddress: string
  timezone: string // IANA zone, e.g. "America/New_York"
  officeHours: Record<number, [number, number, number, number] | null>
  appointmentDurationMin: number
  appointmentBufferMin: number
  estimatedAppointmentValue: number
  smsTemplate: string
  followUp24hEnabled: boolean
  followUp72hEnabled: boolean
  emergencyMessage: string
  ownerEmail: string
  staffNotifyOnNewLead: boolean
  staffNotifyOnBooking: boolean
  staffNotifyOnUrgent: boolean
}

export interface SimulatedIntegration {
  id: string
  name: string
  description: string
  connected: boolean
  icon: string // lucide icon name
}

export interface DashboardMetrics {
  totalMissedCalls: number
  totalContacted: number
  conversationsStarted: number
  appointmentsBooked: number
  conversionRate: number
  unansweredLeads: number
  estimatedRevenue: number
  avgResponseTimeSec: number
  leadsNeedingStaff: number
}

export interface DailyChartPoint {
  date: string
  missedCalls: number
  contacted: number
  booked: number
  revenue: number
}

// ── Persona definitions (fictional demo accounts) ────────────────────────────

export interface Persona {
  id: string
  name: string
  email: string
  role: PersonaRole
  avatar: string
  allowedPages: string[]
}

export const PERSONAS: Persona[] = [
  {
    id: "owner",
    name: "Dr. Elena Vasquez (Demo)",
    email: "elena.vasquez@lakebaldwindental-demo.com",
    role: "owner",
    avatar: "EV",
    allowedPages: ["dashboard", "missed-calls", "conversations", "appointments", "reports", "settings"],
  },
  {
    id: "manager",
    name: "Marcus Chen (Demo)",
    email: "marcus.chen@lakebaldwindental-demo.com",
    role: "manager",
    avatar: "MC",
    allowedPages: ["dashboard", "missed-calls", "conversations", "appointments", "reports", "settings"],
  },
  {
    id: "receptionist",
    name: "Priya Sharma (Demo)",
    email: "priya.sharma@lakebaldwindental-demo.com",
    role: "receptionist",
    avatar: "PS",
    allowedPages: ["missed-calls", "conversations", "appointments"],
  },
]

export const STAFF_LIST = PERSONAS.map(p => ({ id: p.id, name: p.name, avatar: p.avatar }))

// ── Live-mode staff accounts ─────────────────────────────────────────────────

export interface StaffUser {
  id: string
  name: string
  email: string
  role: PersonaRole
}

export const ROLE_PAGES: Record<PersonaRole, string[]> = {
  owner: ["dashboard", "missed-calls", "conversations", "appointments", "reports", "settings"],
  manager: ["dashboard", "missed-calls", "conversations", "appointments", "reports", "settings"],
  receptionist: ["missed-calls", "conversations", "appointments"],
}

export function personaFromUser(user: StaffUser): Persona {
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("")
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatar: initials || "?",
    allowedPages: ROLE_PAGES[user.role],
  }
}

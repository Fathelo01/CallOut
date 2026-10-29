import type { Env } from "./env"
import type {
  AppointmentStatus, CallStatus, ConvState, DemoAppointment, DemoCall, DemoLead, DemoMessage,
  DemoSettings, LeadStatus, MessageSender, Service, StaffUser,
} from "../../src/lib/demo-types"
import { OFFICE_HOURS } from "../../src/lib/demo-types"
import { DEFAULT_TIMEZONE } from "../../src/lib/slot-engine"
import { formatPhone, uid } from "./util"

const DAY = 24 * 60 * 60 * 1000

// ── Settings ────────────────────────────────────────────────────────────────

export const LIVE_DEFAULT_SETTINGS: DemoSettings = {
  practiceName: "Your Dental Practice",
  practicePhone: "",
  practiceAddress: "",
  timezone: DEFAULT_TIMEZONE,
  officeHours: OFFICE_HOURS,
  appointmentDurationMin: 60,
  appointmentBufferMin: 15,
  estimatedAppointmentValue: 350,
  smsTemplate: "Hi! This is {practice}. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out.",
  followUp24hEnabled: true,
  followUp72hEnabled: true,
  emergencyMessage:
    "If you're experiencing severe bleeding, trouble breathing, or a life-threatening emergency, call 911. For other urgent dental concerns, our team will contact you as soon as possible.",
  ownerEmail: "",
  staffNotifyOnNewLead: true,
  staffNotifyOnBooking: true,
  staffNotifyOnUrgent: true,
}

export async function getSettings(env: Env): Promise<DemoSettings> {
  const row = await env.DB.prepare("SELECT data FROM settings WHERE id = 1").first<{ data: string }>()
  if (!row) return { ...LIVE_DEFAULT_SETTINGS }
  try {
    return { ...LIVE_DEFAULT_SETTINGS, ...JSON.parse(row.data) }
  } catch {
    return { ...LIVE_DEFAULT_SETTINGS }
  }
}

export async function saveSettings(env: Env, settings: DemoSettings): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO settings (id, data, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ).bind(JSON.stringify(settings), Date.now()).run()
}

// ── Row ↔ model mapping ─────────────────────────────────────────────────────

export interface LeadRow {
  id: string; phone: string; caller_name: string; service: string; is_new_patient: number
  status: string; call_status: string; sms_sent: number; sms_delivered: number
  sms_timestamp: number | null; follow_up_due: number | null; followups_sent: number
  assigned_staff: string | null; notes: string; opted_out: number; urgent: number
  booked_appointment_id: string | null; conv_state: string; created_at: number; updated_at: number
}

interface MessageRow {
  id: string; lead_id: string; sender: string; body: string; timestamp: number
}

export function parseConvState(raw: string): ConvState {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.stage === "string") return parsed as ConvState
  } catch { /* fall through */ }
  return { stage: "greeted" }
}

export function leadFromRow(r: LeadRow, conversation: DemoMessage[] = []): DemoLead {
  return {
    id: r.id,
    callerName: r.caller_name,
    phone: formatPhone(r.phone),
    service: r.service as Service,
    isNewPatient: !!r.is_new_patient,
    status: r.status as LeadStatus,
    callStatus: r.call_status as CallStatus,
    smsSent: !!r.sms_sent,
    smsDelivered: !!r.sms_delivered,
    smsTimestamp: r.sms_timestamp ?? undefined,
    followUpDue: r.follow_up_due ?? undefined,
    assignedStaff: r.assigned_staff ?? undefined,
    notes: r.notes,
    conversation,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    optedOut: !!r.opted_out,
    urgent: !!r.urgent,
    bookedAppointmentId: r.booked_appointment_id ?? undefined,
    convState: parseConvState(r.conv_state),
  }
}

function messageFromRow(r: MessageRow): DemoMessage {
  return { id: r.id, sender: r.sender as MessageSender, text: r.body, timestamp: r.timestamp, isAi: r.sender === "ai" }
}

interface AppointmentRow {
  id: string; lead_id: string | null; patient_name: string; service: string; date: string; time: string
  duration_min: number; buffer_min: number; source: string; status: string; approved_by: string | null
  notes: string; created_at: number
}

export function appointmentFromRow(r: AppointmentRow): DemoAppointment {
  return {
    id: r.id,
    leadId: r.lead_id ?? "",
    patientName: r.patient_name,
    service: r.service as Service,
    date: r.date,
    time: r.time,
    durationMin: r.duration_min,
    bufferMin: r.buffer_min,
    source: r.source as DemoAppointment["source"],
    status: r.status as AppointmentStatus,
    approvedBy: r.approved_by ?? undefined,
    notes: r.notes,
    createdAt: r.created_at,
  }
}

interface CallRow {
  id: string; phone: string; caller_name: string; service: string; status: string
  lead_id: string | null; created_at: number; updated_at: number
}

function callFromRow(r: CallRow): DemoCall {
  return {
    id: r.id,
    callerName: r.caller_name,
    phone: formatPhone(r.phone),
    service: r.service as Service,
    status: r.status as CallStatus,
    leadId: r.lead_id ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

// ── Leads ───────────────────────────────────────────────────────────────────

export async function getLeadRow(env: Env, id: string): Promise<LeadRow | null> {
  return env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(id).first<LeadRow>()
}

export async function createLead(
  env: Env,
  opts: { phone: string; status?: LeadStatus; callStatus?: CallStatus; service?: Service },
): Promise<LeadRow> {
  const now = Date.now()
  const id = uid("lead")
  await env.DB.prepare(
    `INSERT INTO leads (id, phone, caller_name, service, status, call_status, conv_state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    id, opts.phone, formatPhone(opts.phone), opts.service ?? "checkup", opts.status ?? "new",
    opts.callStatus ?? "missed", JSON.stringify({ stage: "greeted" }), now, now,
  ).run()
  return (await getLeadRow(env, id))!
}

/** Column names that updateLead may set (camelCase API → snake_case column). */
const LEAD_COLUMNS = {
  callerName: "caller_name", service: "service", isNewPatient: "is_new_patient", status: "status",
  callStatus: "call_status", smsSent: "sms_sent", smsDelivered: "sms_delivered", smsTimestamp: "sms_timestamp",
  followUpDue: "follow_up_due", followupsSent: "followups_sent", assignedStaff: "assigned_staff",
  notes: "notes", optedOut: "opted_out", urgent: "urgent", bookedAppointmentId: "booked_appointment_id",
  convState: "conv_state",
} as const

export type LeadPatch = Partial<{
  callerName: string; service: Service; isNewPatient: boolean; status: LeadStatus; callStatus: CallStatus
  smsSent: boolean; smsDelivered: boolean; smsTimestamp: number | null; followUpDue: number | null
  followupsSent: number; assignedStaff: string | null; notes: string; optedOut: boolean; urgent: boolean
  bookedAppointmentId: string | null; convState: ConvState
}>

export async function updateLead(env: Env, id: string, patch: LeadPatch): Promise<void> {
  const sets: string[] = []
  const values: unknown[] = []
  for (const [key, value] of Object.entries(patch)) {
    const column = LEAD_COLUMNS[key as keyof typeof LEAD_COLUMNS]
    if (!column || value === undefined) continue
    sets.push(`${column} = ?`)
    values.push(typeof value === "boolean" ? (value ? 1 : 0) : key === "convState" ? JSON.stringify(value) : value)
  }
  sets.push("updated_at = ?")
  values.push(Date.now())
  await env.DB.prepare(`UPDATE leads SET ${sets.join(", ")} WHERE id = ?`).bind(...values, id).run()
}

/** Most recent lead for this number within `withinDays`, optionally limited to certain statuses. */
export async function findLeadByPhone(
  env: Env, phone: string, withinDays: number, statuses?: LeadStatus[],
): Promise<LeadRow | null> {
  const since = Date.now() - withinDays * DAY
  const statusClause = statuses?.length ? `AND status IN (${statuses.map(() => "?").join(",")})` : ""
  return env.DB.prepare(
    `SELECT * FROM leads WHERE phone = ? AND updated_at >= ? ${statusClause} ORDER BY updated_at DESC LIMIT 1`,
  ).bind(phone, since, ...(statuses ?? [])).first<LeadRow>()
}

// ── Messages ────────────────────────────────────────────────────────────────

export async function addMessage(
  env: Env,
  leadId: string,
  sender: MessageSender,
  body: string,
  opts: { sid?: string; deliveryStatus?: string } = {},
): Promise<DemoMessage> {
  const id = uid("msg")
  const timestamp = Date.now()
  await env.DB.prepare(
    "INSERT INTO messages (id, lead_id, sender, body, timestamp, twilio_sid, delivery_status) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, leadId, sender, body, timestamp, opts.sid ?? null, opts.deliveryStatus ?? null).run()
  await env.DB.prepare("UPDATE leads SET updated_at = ? WHERE id = ?").bind(timestamp, leadId).run()
  return { id, sender, text: body, timestamp, isAi: sender === "ai" }
}

export async function messageSidExists(env: Env, sid: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS x FROM messages WHERE twilio_sid = ?").bind(sid).first()
  return !!row
}

export async function lastMessage(env: Env, leadId: string): Promise<{ sender: MessageSender; timestamp: number } | null> {
  return env.DB.prepare("SELECT sender, timestamp FROM messages WHERE lead_id = ? ORDER BY timestamp DESC LIMIT 1")
    .bind(leadId).first<{ sender: MessageSender; timestamp: number }>()
}

// ── Opt-outs ────────────────────────────────────────────────────────────────

export async function isOptedOut(env: Env, phone: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 AS x FROM opt_outs WHERE phone = ?").bind(phone).first())
}

export async function addOptOut(env: Env, phone: string): Promise<void> {
  await env.DB.prepare("INSERT OR IGNORE INTO opt_outs (phone, created_at) VALUES (?, ?)").bind(phone, Date.now()).run()
}

export async function removeOptOut(env: Env, phone: string): Promise<void> {
  await env.DB.prepare("DELETE FROM opt_outs WHERE phone = ?").bind(phone).run()
}

// ── Appointments ────────────────────────────────────────────────────────────

/** Bookings that still hold a slot (everything except cancelled), from a week ago onward. */
export async function activeBookings(
  env: Env, excludeId?: string,
): Promise<Array<{ date: string; time: string; durationMin: number }>> {
  const since = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10)
  const { results } = await env.DB.prepare(
    "SELECT date, time, duration_min FROM appointments WHERE status != 'cancelled' AND date >= ? AND id != ?",
  ).bind(since, excludeId ?? "").all<{ date: string; time: string; duration_min: number }>()
  return results.map(r => ({ date: r.date, time: r.time, durationMin: r.duration_min }))
}

export async function getAppointmentRow(env: Env, id: string): Promise<AppointmentRow | null> {
  return env.DB.prepare("SELECT * FROM appointments WHERE id = ?").bind(id).first<AppointmentRow>()
}

// ── Calls ───────────────────────────────────────────────────────────────────

export async function getCallBySid(env: Env, sid: string): Promise<(CallRow & { twilio_call_sid: string }) | null> {
  return env.DB.prepare("SELECT * FROM calls WHERE twilio_call_sid = ?").bind(sid).first()
}

// ── Audit ───────────────────────────────────────────────────────────────────

export async function audit(
  env: Env, user: StaffUser | null, action: string, target?: string, detail?: string,
): Promise<void> {
  await env.DB.prepare("INSERT INTO audit_log (id, at, staff_id, staff_name, action, target, detail) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(uid("aud"), Date.now(), user?.id ?? null, user?.name ?? null, action, target ?? null, detail ?? null).run()
}

// ── Whole-app state for the dashboard ───────────────────────────────────────

export async function stateVersion(env: Env): Promise<string> {
  const r = await env.DB.prepare(
    `SELECT
       (SELECT COALESCE(MAX(updated_at), 0) FROM leads) AS a,
       (SELECT COALESCE(MAX(timestamp), 0) FROM messages) AS b,
       (SELECT COALESCE(MAX(updated_at), 0) FROM calls) AS c,
       (SELECT COALESCE(MAX(updated_at), 0) FROM appointments) AS d,
       (SELECT COALESCE(MAX(updated_at), 0) FROM settings) AS e,
       (SELECT COUNT(*) FROM messages) AS f,
       (SELECT COUNT(*) FROM leads) AS g,
       (SELECT COUNT(*) FROM calls) AS h`,
  ).first<Record<string, number>>()
  return r ? Object.values(r).join("-") : "0"
}

export interface AppState {
  calls: DemoCall[]
  leads: DemoLead[]
  appointments: DemoAppointment[]
  settings: DemoSettings
}

/** Everything the staff screens need, in the same shape the demo store uses. Last 90 days. */
export async function loadState(env: Env, role: StaffUser["role"]): Promise<AppState> {
  const since = Date.now() - 90 * DAY
  const [leadRes, callRes, apptRes, settings] = await Promise.all([
    env.DB.prepare("SELECT * FROM leads WHERE updated_at >= ? ORDER BY updated_at DESC LIMIT 500").bind(since).all<LeadRow>(),
    env.DB.prepare("SELECT * FROM calls WHERE created_at >= ? ORDER BY created_at DESC LIMIT 1000").bind(since).all<CallRow>(),
    env.DB.prepare("SELECT * FROM appointments WHERE date >= ? ORDER BY date, time LIMIT 2000")
      .bind(new Date(since).toISOString().slice(0, 10)).all<AppointmentRow>(),
    getSettings(env),
  ])

  const leadIds = leadRes.results.map(l => l.id)
  const byLead = new Map<string, DemoMessage[]>()
  if (leadIds.length > 0) {
    const { results } = await env.DB.prepare(
      `SELECT m.id, m.lead_id, m.sender, m.body, m.timestamp FROM messages m
       JOIN leads l ON l.id = m.lead_id WHERE l.updated_at >= ? ORDER BY m.timestamp`,
    ).bind(since).all<MessageRow>()
    for (const m of results) {
      const list = byLead.get(m.lead_id) ?? []
      list.push(messageFromRow(m))
      byLead.set(m.lead_id, list)
    }
  }

  // Receptionists don't see the owner's email address.
  const visibleSettings = role === "receptionist" ? { ...settings, ownerEmail: "" } : settings

  return {
    calls: callRes.results.map(callFromRow),
    leads: leadRes.results.map(l => leadFromRow(l, byLead.get(l.id) ?? [])),
    appointments: apptRes.results.map(appointmentFromRow),
    settings: visibleSettings,
  }
}

// JSON API used by the staff dashboard. Everything except login requires a
// signed-in staff member; actions are limited by role.

import type { Env } from "./env"
import type { DemoSettings, LeadStatus, PersonaRole, StaffUser } from "../../src/lib/demo-types"
import {
  clearFailures, clearSessionCookie, createSessionCookie, currentUser, dummyVerify, isThrottled,
  recordFailure, verifyPassword,
} from "./auth"
import {
  Services, approveAppointment, cancelAppointment, createAppointment, rescheduleAppointment, sendToLead,
} from "./conversation"
import {
  addOptOut, audit, getAppointmentRow, getLeadRow, getSettings, loadState, parseConvState, saveSettings,
  stateVersion, updateLead,
} from "./db"
import { twilioConfigured } from "./twilio"
import { baseUrl, formatPhone, json, jsonError, normalizePhone } from "./util"

const LEAD_STATUSES: LeadStatus[] = ["new", "contacted", "responded", "pending-approval", "booked", "lost", "needs-staff"]
const MANAGERS: PersonaRole[] = ["owner", "manager"]
const MAX_NOTES_CHARS = 20_000

async function body<T = Record<string, unknown>>(request: Request): Promise<T> {
  try { return (await request.json()) as T } catch { return {} as T }
}

function str(v: unknown, max: number): string | null {
  return typeof v === "string" && v.trim().length > 0 && v.length <= max ? v.trim() : null
}

/** Reject cross-site requests: a browser always sends Origin on POST/PATCH/PUT. */
function sameOrigin(request: Request, env: Env): boolean {
  const origin = request.headers.get("origin")
  if (!origin) return true
  if (env.ALLOWED_ORIGINS?.split(",").map(o => o.trim()).includes(origin)) return true
  try { return new URL(origin).host === request.headers.get("host") } catch { return false }
}

export async function handleApi(request: Request, path: string, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const method = request.method
  const secure = url.protocol === "https:"
  const svc: Services = { env, base: baseUrl(env, request) }

  if (method !== "GET" && method !== "HEAD" && !sameOrigin(request, env)) return jsonError(403, "Cross-site request blocked")

  // ── Auth ──────────────────────────────────────────────────────────────────
  if (path === "/api/auth/login" && method === "POST") {
    const { email, password } = await body<{ email?: string; password?: string }>(request)
    const addr = (email ?? "").trim().toLowerCase()
    if (!addr || typeof password !== "string" || !password) return jsonError(400, "Email and password are required")

    const throttleKey = `${addr}|${request.headers.get("cf-connecting-ip") ?? "local"}`
    if (await isThrottled(env, throttleKey)) return jsonError(429, "Too many attempts. Try again in 15 minutes.")

    const row = await env.DB.prepare("SELECT id, email, name, role, password_hash, active FROM staff WHERE email = ?")
      .bind(addr).first<{ id: string; email: string; name: string; role: PersonaRole; password_hash: string; active: number }>()
    const ok = row && row.active ? await verifyPassword(password, row.password_hash) : (await dummyVerify(), false)
    if (!ok || !row) {
      await recordFailure(env, throttleKey)
      await audit(env, null, "login.failed", addr)
      return jsonError(401, "Incorrect email or password")
    }
    await clearFailures(env, throttleKey)
    const user: StaffUser = { id: row.id, email: row.email, name: row.name, role: row.role }
    await audit(env, user, "login")
    return json({ user }, 200, { "set-cookie": await createSessionCookie(env, user.id, secure) })
  }

  if (path === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, 200, { "set-cookie": clearSessionCookie(secure) })
  }

  const user = await currentUser(env, request)
  if (!user) return jsonError(401, "Not signed in")
  const isManager = MANAGERS.includes(user.role)

  if (path === "/api/auth/me" && method === "GET") return json({ user })

  // Anyone signed in can change the name shown for their own account (sidebar, approvals).
  if (path === "/api/auth/me" && method === "PATCH") {
    const { name } = await body<{ name?: unknown }>(request)
    const next = str(name, 80)
    if (!next) return jsonError(400, "Enter a name (up to 80 characters)")
    await env.DB.prepare("UPDATE staff SET name = ? WHERE id = ?").bind(next, user.id).run()
    const updated: StaffUser = { ...user, name: next }
    await audit(env, updated, "profile.rename", user.name)
    return json({ user: updated })
  }

  // ── Dashboard state ───────────────────────────────────────────────────────
  if (path === "/api/state" && method === "GET") {
    const version = `${user.role[0]}-${await stateVersion(env)}`
    if (url.searchParams.get("v") === version) return json({ unchanged: true, version })
    return json({ version, ...(await loadState(env, user.role)) })
  }

  if (path === "/api/status" && method === "GET") {
    if (!isManager) return jsonError(403, "Not allowed")
    const from = env.TWILIO_PHONE_NUMBER
    return json({
      twilioConfigured: twilioConfigured(env),
      smsNumber: from ? formatPhone(from) : null,
      messagingService: !!env.TWILIO_MESSAGING_SERVICE_SID,
      frontDeskConfigured: !!normalizePhone(env.FRONT_DESK_NUMBER),
      staffAlertConfigured: !!normalizePhone(env.STAFF_ALERT_NUMBER),
      webhooks: {
        voice: `${svc.base}/twilio/voice`,
        sms: `${svc.base}/twilio/sms`,
      },
    })
  }

  // ── Settings ──────────────────────────────────────────────────────────────
  if (path === "/api/settings" && method === "PUT") {
    if (!isManager) return jsonError(403, "Only the owner or office manager can change settings")
    const patch = await body<Partial<DemoSettings>>(request)
    const current = await getSettings(env)
    const next = sanitizeSettings(current, patch)
    if (typeof next === "string") return jsonError(400, next)
    await saveSettings(env, next)
    await audit(env, user, "settings.update")
    return json({ ok: true })
  }

  // ── Leads ─────────────────────────────────────────────────────────────────
  const leadMatch = /^\/api\/leads\/([\w-]+)(?:\/(messages|notes|opt-out|appointments))?$/.exec(path)
  if (leadMatch) {
    const lead = await getLeadRow(env, leadMatch[1])
    if (!lead) return jsonError(404, "Lead not found")
    const sub = leadMatch[2]

    if (!sub && method === "PATCH") {
      const data = await body<{ status?: string; assignedStaff?: string | null; urgent?: boolean; followUpDue?: null }>(request)
      const patch: Parameters<typeof updateLead>[2] = {}
      if (data.status !== undefined) {
        if (!LEAD_STATUSES.includes(data.status as LeadStatus)) return jsonError(400, "Unknown status")
        patch.status = data.status as LeadStatus
      }
      if (data.assignedStaff !== undefined) {
        patch.assignedStaff = data.assignedStaff === null ? null : str(data.assignedStaff, 80)
      }
      if (data.urgent !== undefined) patch.urgent = !!data.urgent
      if (data.followUpDue === null) patch.followUpDue = null
      // Marking a lead urgent or needing staff hands the conversation to a person.
      if (data.urgent || data.status === "needs-staff") {
        patch.convState = { ...parseConvState(lead.conv_state), stage: data.urgent ? "urgent" : "needs_staff" }
      }
      await updateLead(env, lead.id, patch)
      await audit(env, user, "lead.update", lead.id, JSON.stringify(data))
      return json({ ok: true })
    }

    if (sub === "messages" && method === "POST") {
      const { text } = await body<{ text?: string }>(request)
      const msg = str(text, 1000)
      if (!msg) return jsonError(400, "Message is empty or too long")
      // A person has joined: the assistant stops answering this lead.
      const state = parseConvState(lead.conv_state)
      if (state.stage !== "booked" && state.stage !== "opted_out") {
        await updateLead(env, lead.id, { convState: { ...state, stage: "needs_staff" } })
      }
      const outcome = await sendToLead(svc, (await getLeadRow(env, lead.id))!, "staff", msg)
      await audit(env, user, "message.send", lead.id)
      if (!outcome.ok) return jsonError(outcome.error === "opted_out" ? 409 : 502, outcome.error === "opted_out" ? "This person has opted out of texts" : (outcome.error ?? "Could not send"))
      return json({ ok: true })
    }

    if (sub === "notes" && method === "POST") {
      const { note } = await body<{ note?: string }>(request)
      const text = str(note, 2000)
      if (!text) return jsonError(400, "Note is empty or too long")
      if (lead.notes.length + text.length > MAX_NOTES_CHARS) return jsonError(400, "This lead's notes are full")
      await updateLead(env, lead.id, { notes: lead.notes ? `${lead.notes}\n${text}` : text })
      await audit(env, user, "lead.note", lead.id)
      return json({ ok: true })
    }

    if (sub === "opt-out" && method === "POST") {
      await addOptOut(env, lead.phone)
      await updateLead(env, lead.id, {
        optedOut: true, status: "lost", convState: { ...parseConvState(lead.conv_state), stage: "opted_out" },
      })
      await audit(env, user, "lead.opt-out", lead.id)
      return json({ ok: true })
    }

    if (sub === "appointments" && method === "POST") {
      const { date, time } = await body<{ date?: string; time?: string }>(request)
      if (!date || !time || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return jsonError(400, "Pick a date and time")
      const settings = await getSettings(env)
      const appt = await createAppointment(env, lead, date, time, "manual", settings)
      if (!appt) return jsonError(409, "That time is no longer available")
      await audit(env, user, "appointment.create", appt.id)
      return json({ ok: true, appointment: appt })
    }

    return jsonError(405, "Method not allowed")
  }

  // ── Appointments ──────────────────────────────────────────────────────────
  const apptMatch = /^\/api\/appointments\/([\w-]+)$/.exec(path)
  if (apptMatch && method === "PATCH") {
    const id = apptMatch[1]
    if (!(await getAppointmentRow(env, id))) return jsonError(404, "Appointment not found")
    const data = await body<{ status?: string; date?: string; time?: string }>(request)

    if (data.status === "approved") {
      if (!isManager) return jsonError(403, "Only the owner or office manager can approve appointments")
      await approveAppointment(svc, id, user)
    } else if (data.status === "cancelled") {
      await cancelAppointment(env, id)
    } else if (data.status === "completed") {
      if (!isManager) return jsonError(403, "Not allowed")
      await env.DB.prepare("UPDATE appointments SET status = 'completed', updated_at = ? WHERE id = ?").bind(Date.now(), id).run()
    } else if (data.date && data.time) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data.date) || !/^\d{2}:\d{2}$/.test(data.time)) return jsonError(400, "Pick a date and time")
      const moved = await rescheduleAppointment(svc, id, data.date, data.time)
      if (moved === null) return jsonError(409, "That time is no longer available")
    } else {
      return jsonError(400, "Nothing to change")
    }
    await audit(env, user, "appointment.update", id, JSON.stringify(data))
    return json({ ok: true })
  }

  return jsonError(404, "Not found")
}

/** Validate a settings update; returns the merged settings, or an error message. */
export function sanitizeSettings(current: DemoSettings, patch: Partial<DemoSettings>): DemoSettings | string {
  const next: DemoSettings = { ...current }
  const text = (key: "practiceName" | "practicePhone" | "practiceAddress" | "smsTemplate" | "emergencyMessage" | "ownerEmail", max: number, required = false) => {
    const v = patch[key]
    if (v === undefined) return null
    if (typeof v !== "string" || v.length > max || (required && !v.trim())) return `${key} is invalid`
    next[key] = v.trim()
    return null
  }
  for (const err of [
    text("practiceName", 100, true), text("practicePhone", 40), text("practiceAddress", 200),
    text("smsTemplate", 480, true), text("emergencyMessage", 480, true), text("ownerEmail", 200),
  ]) if (err) return err

  if (patch.timezone !== undefined) {
    try { new Intl.DateTimeFormat("en-US", { timeZone: patch.timezone }) } catch { return "timezone is invalid" }
    next.timezone = patch.timezone
  }
  if (patch.appointmentDurationMin !== undefined) {
    if (![15, 30, 45, 60, 90, 120].includes(patch.appointmentDurationMin)) return "appointmentDurationMin is invalid"
    next.appointmentDurationMin = patch.appointmentDurationMin
  }
  if (patch.appointmentBufferMin !== undefined) {
    if (![0, 5, 10, 15, 30].includes(patch.appointmentBufferMin)) return "appointmentBufferMin is invalid"
    next.appointmentBufferMin = patch.appointmentBufferMin
  }
  if (patch.estimatedAppointmentValue !== undefined) {
    const v = patch.estimatedAppointmentValue
    if (!Number.isFinite(v) || v < 0 || v > 1_000_000) return "estimatedAppointmentValue is invalid"
    next.estimatedAppointmentValue = Math.round(v)
  }
  for (const key of ["followUp24hEnabled", "followUp72hEnabled", "staffNotifyOnNewLead", "staffNotifyOnBooking", "staffNotifyOnUrgent"] as const) {
    if (patch[key] !== undefined) next[key] = !!patch[key]
  }
  if (patch.officeHours !== undefined) {
    const oh: DemoSettings["officeHours"] = {}
    for (let d = 0; d < 7; d++) {
      const v = patch.officeHours[d]
      if (v === null || v === undefined) { oh[d] = null; continue }
      if (!Array.isArray(v) || v.length !== 4 || v.some(n => !Number.isInteger(n))) return "officeHours is invalid"
      const [oh1, om, ch, cm] = v
      if (oh1 < 0 || oh1 > 23 || ch < 0 || ch > 24 || om < 0 || om > 59 || cm < 0 || cm > 59 || oh1 * 60 + om >= ch * 60 + cm) return "officeHours is invalid"
      oh[d] = [oh1, om, ch, cm]
    }
    next.officeHours = oh
  }
  return next
}

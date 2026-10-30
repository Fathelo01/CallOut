// Core business logic: what happens on a missed call, an inbound text, a
// booking, and the scheduled follow-ups. Webhook and API handlers stay thin
// and call into here.

import type { Env } from "./env"
import type { DemoSettings, LeadStatus, StaffUser } from "../../src/lib/demo-types"
import { generateReply, renderTemplate } from "../../src/lib/ai-assistant"
import { formatDateShort, formatTimeString, isSlotAvailable, practiceNow } from "../../src/lib/slot-engine"
import {
  LeadRow, LeadPatch, activeBookings, addMessage, addOptOut, appointmentFromRow, createLead,
  findLeadByPhone, getAppointmentRow, getCallBySid, getLeadRow, getSettings, isOptedOut, lastMessage,
  messageSidExists, parseConvState, removeOptOut, updateLead,
} from "./db"
import { TwilioError, sendSms } from "./twilio"
import { firstName, formatPhone, normalizePhone, uid } from "./util"

/** Everything a handler needs: bindings plus the public base URL (for Twilio callbacks). */
export interface Services { env: Env; base: string }

const DAY = 24 * 60 * 60 * 1000
const REUSABLE_STATUSES: LeadStatus[] = ["new", "contacted", "responded", "pending-approval", "needs-staff"]
const HANDOFF_STAGES = ["needs_staff", "urgent", "opted_out"]
const CARRIER_STOP_WORDS = ["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"]

// ── Sending ─────────────────────────────────────────────────────────────────

export interface SendOutcome { ok: boolean; error?: string }

/**
 * Text a lead, store the message, and handle Twilio failures. Never texts a
 * number that has opted out.
 */
export async function sendToLead(
  svc: Services, lead: LeadRow, sender: "ai" | "staff", text: string,
  opts: { allowOptedOut?: boolean } = {},
): Promise<SendOutcome> {
  const { env } = svc
  // `allowOptedOut` is only for the one-time "you've been unsubscribed" confirmation.
  if (!opts.allowOptedOut && (lead.opted_out || (await isOptedOut(env, lead.phone)))) return { ok: false, error: "opted_out" }
  try {
    const res = await sendSms(env, { to: lead.phone, body: text, statusCallback: svc.base ? `${svc.base}/twilio/sms-status` : undefined })
    await addMessage(env, lead.id, sender, text, { sid: res.sid, deliveryStatus: res.status })
    return { ok: true }
  } catch (err) {
    const code = err instanceof TwilioError ? err.code : null
    await addMessage(env, lead.id, sender, text, { deliveryStatus: "failed" })
    if (code === 21610) {
      // The person replied STOP to Twilio directly.
      await addOptOut(env, lead.phone)
      await updateLead(env, lead.id, { optedOut: true, status: "lost", convState: { ...parseConvState(lead.conv_state), stage: "opted_out" } })
      return { ok: false, error: "opted_out" }
    }
    const reason = code === 21614 || code === 21211
      ? "This number can't receive texts (landline or invalid). Call them instead."
      : `Text could not be sent (${err instanceof Error ? err.message : "unknown error"}). Follow up by phone.`
    await updateLead(env, lead.id, {
      status: "needs-staff",
      notes: lead.notes ? `${lead.notes}\n${reason}` : reason,
    })
    return { ok: false, error: reason }
  }
}

/** Optional text alert to the office's mobile. Never includes health details. */
export async function notifyStaff(
  svc: Services, settings: DemoSettings, kind: "newLead" | "booking" | "urgent" | "handoff", text: string,
): Promise<void> {
  const enabled =
    kind === "newLead" ? settings.staffNotifyOnNewLead :
    kind === "booking" ? settings.staffNotifyOnBooking :
    kind === "urgent" ? settings.staffNotifyOnUrgent : true
  const to = normalizePhone(svc.env.STAFF_ALERT_NUMBER)
  if (!enabled || !to) return
  try {
    await sendSms(svc.env, { to, body: `Call now: ${text}` })
  } catch (err) {
    console.error("staff alert failed", err)
  }
}

// ── Calls ───────────────────────────────────────────────────────────────────

export async function recordCall(
  env: Env, opts: { sid: string; phone: string; status: string; leadId?: string },
): Promise<void> {
  const now = Date.now()
  await env.DB.prepare(
    `INSERT INTO calls (id, twilio_call_sid, phone, caller_name, status, lead_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(twilio_call_sid) DO UPDATE SET
       status = excluded.status,
       lead_id = COALESCE(excluded.lead_id, calls.lead_id),
       updated_at = excluded.updated_at`,
  ).bind(uid("call"), opts.sid, opts.phone, formatPhone(opts.phone), opts.status, opts.leadId ?? null, now, now).run()
}

/**
 * A call went unanswered: log it, find or create the lead, and text the
 * caller right away. Safe to run twice for the same call.
 */
export async function recoverMissedCall(svc: Services, opts: { from: string; callSid: string }): Promise<void> {
  const { env } = svc
  const existing = await getCallBySid(env, opts.callSid)
  if (existing?.lead_id) return // already handled (Twilio retried the webhook)

  const phone = normalizePhone(opts.from)
  if (!phone) {
    // Blocked / withheld caller ID: nothing to text.
    await recordCall(env, { sid: opts.callSid, phone: opts.from || "unknown", status: "missed" })
    return
  }
  if (await isOptedOut(env, phone)) {
    await recordCall(env, { sid: opts.callSid, phone, status: "missed" })
    return
  }

  const settings = await getSettings(env)
  let lead = await findLeadByPhone(env, phone, 14, REUSABLE_STATUSES)
  const isNewLead = !lead
  if (!lead) lead = await createLead(env, { phone })
  await recordCall(env, { sid: opts.callSid, phone, status: "missed", leadId: lead.id })

  // Don't pile texts onto someone we just messaged (repeat calls within minutes).
  const justTexted = lead.sms_timestamp && Date.now() - lead.sms_timestamp < 10 * 60 * 1000
  if (!justTexted) {
    const text = renderTemplate(settings.smsTemplate, settings)
    const sent = await sendToLead(svc, lead, "ai", text)
    if (sent.ok) {
      await updateLead(env, lead.id, {
        smsSent: true,
        smsTimestamp: Date.now(),
        status: lead.status === "new" ? "contacted" : (lead.status as LeadStatus),
        convState: { stage: "greeted" },
      })
    }
  }
  if (isNewLead) await notifyStaff(svc, settings, "newLead", `Missed call from ${formatPhone(phone)} — we've texted them.`)
}

// ── Inbound texts ───────────────────────────────────────────────────────────

export async function handleInboundSms(svc: Services, opts: { from: string; body: string; sid: string }): Promise<void> {
  const { env } = svc
  const phone = normalizePhone(opts.from)
  if (!phone) return
  if (opts.sid && (await messageSidExists(env, opts.sid))) return // Twilio retry

  const settings = await getSettings(env)
  const optedOut = await isOptedOut(env, phone)
  const upper = opts.body.trim().toUpperCase()

  let lead = await findLeadByPhone(env, phone, 30)
  if (!lead) lead = await createLead(env, { phone, status: "responded", callStatus: "follow-up" })
  await addMessage(env, lead.id, "contact", opts.body, { sid: opts.sid })

  // Someone who opted out stays silent unless they explicitly opt back in.
  if (optedOut) {
    if (!["START", "UNSTOP", "YES"].includes(upper)) return
    await removeOptOut(env, phone)
    await updateLead(env, lead.id, { optedOut: false, status: "responded", convState: { stage: "greeted" } })
    lead = (await getLeadRow(env, lead.id))!
  } else if (lead.status === "lost" && !lead.opted_out) {
    // A lead staff had written off is texting again: reopen it.
    await updateLead(env, lead.id, { status: "responded", convState: { stage: "greeted" } })
    lead = (await getLeadRow(env, lead.id))!
  }

  const state = parseConvState(lead.conv_state)
  if (HANDOFF_STAGES.includes(state.stage)) {
    // A human owns this conversation — make sure they notice the new message.
    await notifyStaff(svc, settings, "handoff", `New text from ${lead.caller_name} needs a reply.`)
    return
  }

  const bookedSlots = await activeBookings(env)
  const result = generateReply({
    state,
    text: opts.body,
    bookedSlots,
    durationMin: settings.appointmentDurationMin,
    bufferMin: settings.appointmentBufferMin,
    officeHours: settings.officeHours,
    now: practiceNow(settings.timezone),
    practiceName: settings.practiceName,
    practicePhone: settings.practicePhone,
    emergencyMessage: settings.emergencyMessage,
  })

  const patch: LeadPatch = { convState: result.nextState }
  if (result.newStatus) patch.status = result.newStatus
  if (result.urgent) patch.urgent = true
  if (result.optedOut) patch.optedOut = true
  if (result.nextState.patientName) patch.callerName = result.nextState.patientName
  if (result.nextState.isNewPatient !== undefined) patch.isNewPatient = result.nextState.isNewPatient
  if (result.nextState.service) patch.service = result.nextState.service
  await updateLead(env, lead.id, patch)
  if (result.optedOut) await addOptOut(env, phone)

  let reply = result.reply
  if (result.bookedSlot) {
    const fresh = (await getLeadRow(env, lead.id))!
    const appt = await createAppointment(env, fresh, result.bookedSlot.date, result.bookedSlot.time, "ai-booking", settings)
    if (appt) {
      await notifyStaff(svc, settings, "booking", `${fresh.caller_name} requested ${formatDateShort(appt.date)} ${formatTimeString(appt.time)}. Approve it in Call now.`)
    } else {
      // Someone else took the slot a moment ago: offer the next one instead.
      const retry = generateReply({
        state: { ...result.nextState, stage: "slot_offered", offeredSlot: result.bookedSlot, declinedSlots: [...(state.declinedSlots ?? []), result.bookedSlot] },
        text: "no",
        bookedSlots: await activeBookings(env),
        durationMin: settings.appointmentDurationMin,
        bufferMin: settings.appointmentBufferMin,
        officeHours: settings.officeHours,
        now: practiceNow(settings.timezone),
        practiceName: settings.practiceName,
        practicePhone: settings.practicePhone,
      })
      reply = `Sorry — that time was just taken. ${retry.reply ?? ""}`.trim()
      await updateLead(env, lead.id, { convState: retry.nextState, status: retry.newStatus ?? "responded", bookedAppointmentId: null })
    }
  }

  if (reply) {
    // Twilio answers its own STOP keywords with a confirmation; for anything else
    // ("please stop texting me") we send the one confirmation ourselves.
    const carrierHandles = CARRIER_STOP_WORDS.includes(opts.body.trim().toUpperCase())
    if (!(result.optedOut && carrierHandles)) {
      await sendToLead(svc, (await getLeadRow(env, lead.id))!, "ai", reply, { allowOptedOut: !!result.optedOut })
    }
  }
  if (result.urgent) await notifyStaff(svc, settings, "urgent", `URGENT text from ${lead.caller_name} — open Call now.`)
  else if (result.needsStaff) await notifyStaff(svc, settings, "handoff", `${lead.caller_name} needs a person to follow up.`)
}

// ── Appointments ────────────────────────────────────────────────────────────

/** Book a slot for a lead. Returns null if the slot is not (or no longer) available. */
export async function createAppointment(
  env: Env, lead: LeadRow, date: string, time: string, source: "ai-booking" | "manual", settings: DemoSettings,
) {
  const booked = await activeBookings(env)
  const now = practiceNow(settings.timezone)
  if (!isSlotAvailable(date, time, booked, settings.appointmentDurationMin, settings.appointmentBufferMin, now, settings.officeHours)) {
    return null
  }
  const id = uid("appt")
  const ts = Date.now()
  try {
    await env.DB.prepare(
      `INSERT INTO appointments (id, lead_id, patient_name, service, date, time, duration_min, buffer_min, source, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '', ?, ?)`,
    ).bind(id, lead.id, lead.caller_name, lead.service, date, time, settings.appointmentDurationMin, settings.appointmentBufferMin, source, ts, ts).run()
  } catch {
    return null // unique index: another booking took this start time
  }
  await updateLead(env, lead.id, { status: "pending-approval", callStatus: "booked", bookedAppointmentId: id })
  await env.DB.prepare("UPDATE calls SET status = 'booked', updated_at = ? WHERE lead_id = ?").bind(ts, lead.id).run()
  return appointmentFromRow((await getAppointmentRow(env, id))!)
}

export async function approveAppointment(svc: Services, apptId: string, user: StaffUser): Promise<boolean> {
  const { env } = svc
  const row = await getAppointmentRow(env, apptId)
  if (!row || row.status === "cancelled") return false
  await env.DB.prepare("UPDATE appointments SET status = 'approved', approved_by = ?, updated_at = ? WHERE id = ?")
    .bind(user.name, Date.now(), apptId).run()
  if (row.lead_id) {
    await updateLead(env, row.lead_id, { status: "booked", callStatus: "booked" })
    const lead = await getLeadRow(env, row.lead_id)
    const settings = await getSettings(env)
    if (lead && !lead.opted_out) {
      await sendToLead(svc, lead, "ai",
        `${firstName(lead.caller_name) ? `Hi ${firstName(lead.caller_name)}! ` : ""}Your appointment at ${settings.practiceName} is confirmed for ${formatDateShort(row.date)} at ${formatTimeString(row.time)}. See you then!`)
    }
  }
  return true
}

export async function cancelAppointment(env: Env, apptId: string): Promise<boolean> {
  const row = await getAppointmentRow(env, apptId)
  if (!row || row.status === "cancelled") return false
  await env.DB.prepare("UPDATE appointments SET status = 'cancelled', updated_at = ? WHERE id = ?").bind(Date.now(), apptId).run()
  if (row.lead_id) {
    const lead = await getLeadRow(env, row.lead_id)
    await updateLead(env, row.lead_id, {
      status: "responded",
      callStatus: "follow-up",
      bookedAppointmentId: null,
      convState: { ...(lead ? parseConvState(lead.conv_state) : { stage: "needs_staff" as const }), stage: "needs_staff" },
    })
  }
  return true
}

/** Move an appointment. Returns false if it doesn't exist, true if moved, null if the new slot is taken. */
export async function rescheduleAppointment(
  svc: Services, apptId: string, date: string, time: string,
): Promise<boolean | null> {
  const { env } = svc
  const row = await getAppointmentRow(env, apptId)
  if (!row || row.status === "cancelled") return false
  const settings = await getSettings(env)
  const booked = await activeBookings(env, apptId)
  if (!isSlotAvailable(date, time, booked, row.duration_min, row.buffer_min, practiceNow(settings.timezone), settings.officeHours)) return null
  try {
    await env.DB.prepare("UPDATE appointments SET date = ?, time = ?, updated_at = ? WHERE id = ?").bind(date, time, Date.now(), apptId).run()
  } catch {
    return null
  }
  if (row.lead_id) {
    const lead = await getLeadRow(env, row.lead_id)
    if (lead && !lead.opted_out) {
      await sendToLead(svc, lead, "ai",
        `Your appointment at ${settings.practiceName} has been moved to ${formatDateShort(date)} at ${formatTimeString(time)}. Reply here or call us if that doesn't work.`)
    }
  }
  return true
}

// ── Scheduled follow-ups ────────────────────────────────────────────────────

/** Send the 24h / 72h nudges to leads that went quiet. Returns how many texts were sent. */
export async function runFollowUps(svc: Services, nowMs: number = Date.now()): Promise<number> {
  const { env } = svc
  const settings = await getSettings(env)
  if (!settings.followUp24hEnabled && !settings.followUp72hEnabled) return 0

  // Texting hours: 8am–8pm practice time only.
  const hour = practiceNow(settings.timezone, new Date(nowMs)).getHours()
  if (hour < 8 || hour >= 20) return 0

  const { results } = await env.DB.prepare(
    `SELECT * FROM leads WHERE status IN ('contacted', 'responded') AND opted_out = 0 AND sms_sent = 1
       AND followups_sent < 2 AND updated_at >= ? ORDER BY updated_at LIMIT 100`,
  ).bind(nowMs - 10 * DAY).all<LeadRow>()

  let sent = 0
  for (const lead of results) {
    if (sent >= 50) break
    if (HANDOFF_STAGES.includes(parseConvState(lead.conv_state).stage)) continue
    const last = await lastMessage(env, lead.id)
    if (!last || last.sender !== "ai") continue // they replied last; the ball is in our court

    const plan = lead.followups_sent === 0
      ? (settings.followUp24hEnabled ? { after: 24, kind: 1 } : settings.followUp72hEnabled ? { after: 72, kind: 2 } : null)
      : (settings.followUp72hEnabled ? { after: 48, kind: 2 } : null)
    if (!plan || nowMs - last.timestamp < plan.after * 3_600_000) continue

    const name = /\d/.test(lead.caller_name) ? "" : firstName(lead.caller_name)
    const text = plan.kind === 1
      ? `Hi${name ? ` ${name}` : ""}! This is ${settings.practiceName} checking in — would you still like to schedule a visit? Just reply here and I'll help. Reply STOP to opt out.`
      : `One last note from ${settings.practiceName}: if you still need an appointment, reply here${settings.practicePhone ? ` or call us at ${settings.practicePhone}` : ""}. Reply STOP to opt out.`

    const outcome = await sendToLead(svc, lead, "ai", text)
    if (outcome.ok) {
      await updateLead(env, lead.id, { followupsSent: lead.followups_sent + 1 })
      sent++
    }
  }
  return sent
}

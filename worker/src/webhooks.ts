// Twilio webhook endpoints. Point your Twilio number at:
//   Voice  → POST {base}/twilio/voice
//   SMS    → POST {base}/twilio/sms
// (the status callbacks are set automatically).

import type { Env } from "./env"
import { Services, handleInboundSms, recordCall, recoverMissedCall } from "./conversation"
import { getSettings, getLeadRow } from "./db"
import { escapeXml, readParams, twiml, validateWebhook } from "./twilio"
import { baseUrl, normalizePhone } from "./util"

type Wait = (p: Promise<unknown>) => void

function forbidden(): Response {
  return new Response("Invalid signature", { status: 403 })
}

export async function handleTwilio(
  request: Request, path: string, env: Env, waitUntil: Wait,
): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 })

  const params = await readParams(request)
  if (!(await validateWebhook(env, request, params))) return forbidden()

  const svc: Services = { env, base: baseUrl(env, request) }

  switch (path) {
    // A call arrives at the Twilio number.
    case "/twilio/voice": {
      const sid = params.CallSid
      const from = params.From ?? ""
      if (!sid) return twiml()
      const phone = normalizePhone(from) ?? (from || "unknown")
      const settings = await getSettings(env)
      const greeting = `Thank you for calling ${escapeXml(settings.practiceName)}. We can't take your call right now. We're sending you a text message so we can help you right away. Goodbye.`

      const desk = normalizePhone(env.FRONT_DESK_NUMBER)
      if (desk) {
        // Ring the real office first; /twilio/voice-status tells us how it went.
        await recordCall(env, { sid, phone, status: "ringing" })
        return twiml(
          `<Dial timeout="20" answerOnBridge="true" action="${escapeXml(`${svc.base}/twilio/voice-status`)}"><Number>${escapeXml(desk)}</Number></Dial>`,
        )
      }
      // No front desk configured: the call only reaches us when the office did
      // not pick up (carrier "forward on no answer"), so it is a missed call.
      waitUntil(recoverMissedCall(svc, { from, callSid: sid }))
      return twiml(`<Say voice="alice">${greeting}</Say><Hangup/>`)
    }

    // The <Dial> to the front desk ended.
    case "/twilio/voice-status": {
      const sid = params.CallSid
      if (!sid) return twiml()
      const outcome = params.DialCallStatus
      if (outcome === "completed" || outcome === "answered") {
        await recordCall(env, { sid, phone: normalizePhone(params.From) ?? params.From ?? "unknown", status: "answered" })
        return twiml()
      }
      // busy / no-answer / failed / canceled (caller hung up while it rang)
      const settings = await getSettings(env)
      waitUntil(recoverMissedCall(svc, { from: params.From ?? "", callSid: sid }))
      return twiml(
        `<Say voice="alice">Thank you for calling ${escapeXml(settings.practiceName)}. We can't take your call right now. We're sending you a text message so we can help you right away. Goodbye.</Say><Hangup/>`,
      )
    }

    // An inbound text message.
    case "/twilio/sms": {
      const sid = params.MessageSid ?? params.SmsSid ?? ""
      // Processed inline (not waitUntil) so Twilio retries if we fail halfway.
      await handleInboundSms(svc, { from: params.From ?? "", body: params.Body ?? "", sid })
      return twiml() // replies are sent through the REST API, not inline TwiML
    }

    // Delivery receipts for texts we sent.
    case "/twilio/sms-status": {
      const sid = params.MessageSid
      const status = params.MessageStatus
      if (!sid || !status) return twiml()
      await env.DB.prepare("UPDATE messages SET delivery_status = ? WHERE twilio_sid = ?").bind(status, sid).run()
      const row = await env.DB.prepare("SELECT lead_id FROM messages WHERE twilio_sid = ?").bind(sid).first<{ lead_id: string }>()
      if (row) {
        if (status === "delivered") {
          await env.DB.prepare("UPDATE leads SET sms_delivered = 1, updated_at = ? WHERE id = ? AND sms_delivered = 0")
            .bind(Date.now(), row.lead_id).run()
        } else if (status === "undelivered" || status === "failed") {
          const lead = await getLeadRow(env, row.lead_id)
          if (lead && lead.status !== "needs-staff" && !lead.opted_out) {
            const note = `Text to ${lead.caller_name} was not delivered (${params.ErrorCode ?? status}). Follow up by phone.`
            await env.DB.prepare("UPDATE leads SET status = 'needs-staff', notes = CASE WHEN notes = '' THEN ? ELSE notes || char(10) || ? END, updated_at = ? WHERE id = ?")
              .bind(note, note, Date.now(), row.lead_id).run()
          }
        }
      }
      return twiml()
    }

    default:
      return new Response("Not found", { status: 404 })
  }
}

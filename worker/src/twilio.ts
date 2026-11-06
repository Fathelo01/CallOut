import type { Env } from "./env"
import { baseUrl, safeEqual } from "./util"

const enc = new TextEncoder()

export class TwilioError extends Error {
  constructor(public code: number | null, public httpStatus: number, message: string) {
    super(message)
  }
}

export function twilioConfigured(env: Env): boolean {
  return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && (env.TWILIO_PHONE_NUMBER || env.TWILIO_MESSAGING_SERVICE_SID))
}

// ── Webhook signature check ─────────────────────────────────────────────────
// Twilio signs every webhook: base64(HMAC-SHA1(authToken, url + sorted key/value pairs)).
// Without this anyone who finds the URL could forge "calls" and "texts".

export async function computeSignature(authToken: string, url: string, params: Record<string, string>): Promise<string> {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url)
  const key = await crypto.subtle.importKey("raw", enc.encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"])
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)))
  let s = ""
  for (const b of sig) s += String.fromCharCode(b)
  return btoa(s)
}

/** True for requests that can only come from this machine (or the reserved .test / .localhost names used in tests). */
function isLocalRequest(request: Request): boolean {
  const host = new URL(request.url).hostname
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost") || host.endsWith(".test")
}

export async function validateWebhook(env: Env, request: Request, params: Record<string, string>): Promise<boolean> {
  // Local development only: through a public tunnel or a deployed address the signature is always required,
  // even if this flag is set by mistake.
  if (env.ALLOW_UNSIGNED_WEBHOOKS === "true" && isLocalRequest(request)) return true
  if (!env.TWILIO_AUTH_TOKEN) return false
  const header = request.headers.get("x-twilio-signature")
  if (!header) return false
  const u = new URL(request.url)
  const url = `${baseUrl(env, request)}${u.pathname}${u.search}`
  const expected = await computeSignature(env.TWILIO_AUTH_TOKEN, url, params)
  return safeEqual(expected, header)
}

export async function readParams(request: Request): Promise<Record<string, string>> {
  const form = await request.formData()
  const params: Record<string, string> = {}
  form.forEach((value, key) => { if (typeof value === "string") params[key] = value })
  return params
}

// ── Sending texts ───────────────────────────────────────────────────────────

export interface SendResult {
  sid: string
  status: string
  dryRun: boolean
}

/**
 * Send an SMS through Twilio. With no Twilio credentials configured it only
 * logs the message ("dry run"), so the whole app can be developed locally.
 */
export async function sendSms(env: Env, opts: { to: string; body: string; statusCallback?: string }): Promise<SendResult> {
  if (!twilioConfigured(env)) {
    console.log(`[dry-run sms] to=${opts.to} body=${JSON.stringify(opts.body)}`)
    return { sid: `dryrun-${crypto.randomUUID()}`, status: "dry-run", dryRun: true }
  }

  const form = new URLSearchParams({ To: opts.to, Body: opts.body })
  if (env.TWILIO_MESSAGING_SERVICE_SID) form.set("MessagingServiceSid", env.TWILIO_MESSAGING_SERVICE_SID)
  else form.set("From", env.TWILIO_PHONE_NUMBER!)
  if (opts.statusCallback) form.set("StatusCallback", opts.statusCallback)

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: "POST",
    headers: {
      authorization: "Basic " + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`),
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form,
  })
  const data = (await res.json().catch(() => ({}))) as { sid?: string; status?: string; code?: number; message?: string }
  if (!res.ok || !data.sid) {
    throw new TwilioError(data.code ?? null, res.status, data.message ?? `Twilio error ${res.status}`)
  }
  return { sid: data.sid, status: data.status ?? "queued", dryRun: false }
}

// ── TwiML ───────────────────────────────────────────────────────────────────

export function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")
}

export function twiml(inner = ""): Response {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`, {
    headers: { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" },
  })
}

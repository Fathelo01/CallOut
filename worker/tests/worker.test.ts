import { beforeEach, describe, expect, it, vi } from "vitest"
import worker from "../src/index"
import type { Env } from "../src/env"
import { hashPassword } from "../src/auth"
import { computeSignature } from "../src/twilio"
import { runFollowUps } from "../src/conversation"
import { createTestDb } from "./d1-shim"

const HOST = "https://callout.test"
const PATIENT = "+14075550123"

let env: Env
let pending: Promise<unknown>[]
const ctx = { waitUntil: (p: Promise<unknown>) => { pending.push(p) }, passThroughOnException() {} } as unknown as ExecutionContext

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {}) // silence "[dry-run sms]" lines
  pending = []
  env = {
    DB: createTestDb(),
    ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
    SESSION_SECRET: "test-secret-test-secret",
    ALLOW_UNSIGNED_WEBHOOKS: "true",
  }
})

async function call(path: string, params: Record<string, string>, e: Env = env, headers: Record<string, string> = {}) {
  const res = await worker.fetch(
    new Request(HOST + path, { method: "POST", body: new URLSearchParams(params), headers }),
    e, ctx,
  )
  await Promise.all(pending)
  pending = []
  return res
}

const missedCall = (sid = "CA1", from = PATIENT) => call("/twilio/voice", { CallSid: sid, From: from })
const text = (body: string, sid = `SM${Math.random()}`, from = PATIENT) =>
  call("/twilio/sms", { MessageSid: sid, From: from, Body: body })

async function rows<T = Record<string, unknown>>(sql: string, ...p: unknown[]) {
  return (await env.DB.prepare(sql).bind(...p).all<T>()).results
}

async function addStaff(email: string, role: string, password = "correct-horse-battery") {
  await env.DB.prepare("INSERT INTO staff (id, email, name, role, password_hash, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)")
    .bind(`staff-${role}`, email, `Test ${role}`, role, await hashPassword(password), Date.now()).run()
}

async function login(email: string, password = "correct-horse-battery") {
  const res = await worker.fetch(
    new Request(HOST + "/api/auth/login", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }),
    }), env, ctx)
  return { res, cookie: (res.headers.get("set-cookie") ?? "").split(";")[0] }
}

async function api(method: string, path: string, cookie: string, body?: unknown) {
  return worker.fetch(new Request(HOST + path, {
    method, headers: { cookie, "content-type": "application/json", host: "callout.test" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }), env, ctx)
}

describe("missed calls", () => {
  it("texts the caller and creates a lead when no front desk is configured", async () => {
    const res = await missedCall()
    expect(await res.text()).toContain("<Say")

    const leads = await rows<{ status: string; sms_sent: number; phone: string }>("SELECT * FROM leads")
    expect(leads).toHaveLength(1)
    expect(leads[0]).toMatchObject({ phone: PATIENT, status: "contacted", sms_sent: 1 })
    const msgs = await rows<{ sender: string; body: string }>("SELECT * FROM messages")
    expect(msgs).toHaveLength(1)
    expect(msgs[0].sender).toBe("ai")
    expect(msgs[0].body).toMatch(/missed your call/i)
    expect(msgs[0].body).toMatch(/Your Dental Practice/) // {practice} placeholder filled in
  })

  it("is idempotent when Twilio retries the webhook", async () => {
    await missedCall("CA1")
    await missedCall("CA1")
    expect(await rows("SELECT * FROM leads")).toHaveLength(1)
    expect(await rows("SELECT * FROM messages")).toHaveLength(1)
    expect(await rows("SELECT * FROM calls")).toHaveLength(1)
  })

  it("does not text again for a repeat call within minutes, but logs the call", async () => {
    await missedCall("CA1")
    await missedCall("CA2")
    expect(await rows("SELECT * FROM leads")).toHaveLength(1)
    expect(await rows("SELECT * FROM messages")).toHaveLength(1)
    expect(await rows("SELECT * FROM calls")).toHaveLength(2)
  })

  it("rings the front desk first and only texts if nobody answers", async () => {
    env.FRONT_DESK_NUMBER = "+14075158500"
    const dial = await (await missedCall("CA9")).text()
    expect(dial).toContain("<Dial")
    expect(dial).toContain("+14075158500")
    expect(await rows("SELECT * FROM leads")).toHaveLength(0)

    await call("/twilio/voice-status", { CallSid: "CA9", From: PATIENT, DialCallStatus: "no-answer" })
    expect(await rows("SELECT * FROM leads")).toHaveLength(1)

    await call("/twilio/voice", { CallSid: "CA10", From: "+14075550999" })
    await call("/twilio/voice-status", { CallSid: "CA10", From: "+14075550999", DialCallStatus: "completed" })
    expect(await rows("SELECT * FROM leads")).toHaveLength(1) // answered call → no new lead
    expect((await rows<{ status: string }>("SELECT status FROM calls WHERE twilio_call_sid = 'CA10'"))[0].status).toBe("answered")
  })

  it("logs withheld numbers without texting", async () => {
    await call("/twilio/voice", { CallSid: "CA3", From: "anonymous" })
    expect(await rows("SELECT * FROM leads")).toHaveLength(0)
    expect(await rows("SELECT * FROM calls")).toHaveLength(1)
  })
})

describe("text conversation", () => {
  it("books an appointment through the scripted conversation", async () => {
    await missedCall()
    for (const msg of ["yes", "new", "Sam Lee", "cleaning", "no", "yes"]) await text(msg)

    const appts = await rows<{ status: string; patient_name: string; source: string }>("SELECT * FROM appointments")
    expect(appts).toHaveLength(1)
    expect(appts[0]).toMatchObject({ status: "scheduled", patient_name: "Sam Lee", source: "ai-booking" })
    const lead = (await rows<{ status: string; caller_name: string; booked_appointment_id: string }>("SELECT * FROM leads"))[0]
    expect(lead).toMatchObject({ status: "pending-approval", caller_name: "Sam Lee" })
    expect(lead.booked_appointment_id).toBeTruthy()
    const last = (await rows<{ body: string }>("SELECT body FROM messages ORDER BY timestamp DESC, rowid DESC LIMIT 1"))[0]
    expect(last.body).toMatch(/booked/i)
  })

  it("ignores duplicate deliveries of the same inbound message", async () => {
    await missedCall()
    await text("yes", "SMdup")
    await text("yes", "SMdup")
    expect(await rows("SELECT * FROM messages WHERE sender = 'contact'")).toHaveLength(1)
  })

  it("creates a lead when someone texts the number cold", async () => {
    await text("hi, do you have openings?", "SMcold", "+14075550777")
    const leads = await rows<{ status: string }>("SELECT * FROM leads")
    expect(leads).toHaveLength(1)
    const msgs = await rows<{ sender: string }>("SELECT sender FROM messages ORDER BY rowid")
    expect(msgs.map(m => m.sender)).toEqual(["contact", "ai"])
  })

  it("flags emergencies and stops the assistant from talking over staff", async () => {
    await missedCall()
    await text("my face is swollen and I can't breathe")
    let lead = (await rows<{ urgent: number; status: string }>("SELECT * FROM leads"))[0]
    expect(lead).toMatchObject({ urgent: 1, status: "needs-staff" })
    const before = (await rows("SELECT * FROM messages")).length
    await text("hello?")
    expect((await rows("SELECT * FROM messages")).length).toBe(before + 1) // only the patient's message was added
    lead = (await rows<{ urgent: number; status: string }>("SELECT * FROM leads"))[0]
    expect(lead.status).toBe("needs-staff")
  })

  it("honours STOP: no reply, no future texts, even after a new missed call", async () => {
    await missedCall("CA1")
    await text("STOP")
    expect(await rows("SELECT * FROM opt_outs")).toHaveLength(1)
    const outbound = async () => (await rows("SELECT * FROM messages WHERE sender != 'contact'")).length
    const sentSoFar = await outbound()

    await missedCall("CA2")
    expect(await outbound()).toBe(sentSoFar) // the new missed call sent nothing
    await text("hello again") // opted-out numbers get silence
    expect(await outbound()).toBe(sentSoFar)
  })

  it("confirms a free-text opt-out once, then goes silent", async () => {
    await missedCall("CA1")
    await text("please stop texting me")
    const bodies = (await rows<{ body: string }>("SELECT body FROM messages WHERE sender = 'ai' ORDER BY rowid")).map(m => m.body)
    expect(bodies).toHaveLength(2)
    expect(bodies[1]).toMatch(/opted out/i)
    await text("hello?")
    expect(await rows("SELECT * FROM messages WHERE sender = 'ai'")).toHaveLength(2)
  })

  it("lets someone opt back in with START", async () => {
    await missedCall("CA1")
    await text("STOP")
    await text("START")
    expect(await rows("SELECT * FROM opt_outs")).toHaveLength(0)
    const lead = (await rows<{ opted_out: number }>("SELECT * FROM leads"))[0]
    expect(lead.opted_out).toBe(0)
  })
})

describe("webhook security", () => {
  it("rejects unsigned requests and accepts correctly signed ones", async () => {
    const strict: Env = { ...env, ALLOW_UNSIGNED_WEBHOOKS: undefined, TWILIO_AUTH_TOKEN: "secret-token" }
    const params = { CallSid: "CAsig", From: PATIENT }

    expect((await call("/twilio/voice", params, strict)).status).toBe(403)
    expect((await call("/twilio/voice", params, strict, { "x-twilio-signature": "bogus" })).status).toBe(403)

    const sig = await computeSignature("secret-token", HOST + "/twilio/voice", params)
    const ok = await call("/twilio/voice", params, strict, { "x-twilio-signature": sig })
    expect(ok.status).toBe(200)
  })

  it("ignores ALLOW_UNSIGNED_WEBHOOKS on a public address", async () => {
    const body = new URLSearchParams({ CallSid: "CApub", From: PATIENT })
    const publicRes = await worker.fetch(
      new Request("https://abc.ngrok-free.dev/twilio/voice", { method: "POST", body }), env, ctx,
    )
    expect(publicRes.status).toBe(403)
    const localRes = await worker.fetch(
      new Request("http://localhost:8787/twilio/voice", { method: "POST", body }), env, ctx,
    )
    await Promise.all(pending)
    expect(localRes.status).toBe(200)
  })

  it("rejects everything when no auth token is configured", async () => {
    const strict: Env = { ...env, ALLOW_UNSIGNED_WEBHOOKS: undefined }
    expect((await call("/twilio/sms", { From: PATIENT, Body: "hi" }, strict)).status).toBe(403)
  })
})

describe("staff API", () => {
  it("requires login, then serves dashboard state in the demo's shape", async () => {
    await addStaff("owner@test.com", "owner")
    expect((await worker.fetch(new Request(HOST + "/api/state"), env, ctx)).status).toBe(401)

    const bad = await login("owner@test.com", "wrong-password-here")
    expect(bad.res.status).toBe(401)

    const { res, cookie } = await login("owner@test.com")
    expect(res.status).toBe(200)
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly/)

    await missedCall()
    const state = await (await api("GET", "/api/state", cookie)).json() as any
    expect(state.leads).toHaveLength(1)
    expect(state.leads[0].phone).toBe("(407) 555-0123")
    expect(state.leads[0].conversation).toHaveLength(1)
    expect(state.calls).toHaveLength(1)
    expect(state.settings.practiceName).toBeTruthy()

    const again = await (await api("GET", `/api/state?v=${state.version}`, cookie)).json() as any
    expect(again.unchanged).toBe(true)
  })

  it("throttles repeated bad passwords", async () => {
    await addStaff("owner@test.com", "owner")
    for (let i = 0; i < 5; i++) expect((await login("owner@test.com", "nope-nope-nope")).res.status).toBe(401)
    expect((await login("owner@test.com")).res.status).toBe(429) // even the right password is refused for a while
  })

  it("blocks cross-site writes", async () => {
    await addStaff("owner@test.com", "owner")
    const { cookie } = await login("owner@test.com")
    const res = await worker.fetch(new Request(HOST + "/api/settings", {
      method: "PUT",
      headers: { cookie, origin: "https://evil.example", host: "callout.test", "content-type": "application/json" },
      body: JSON.stringify({ practiceName: "Hacked" }),
    }), env, ctx)
    expect(res.status).toBe(403)
  })

  it("limits what receptionists can do and lets managers approve bookings", async () => {
    await addStaff("owner@test.com", "owner")
    await addStaff("desk@test.com", "receptionist")
    const owner = (await login("owner@test.com")).cookie
    const desk = (await login("desk@test.com")).cookie

    await missedCall()
    for (const msg of ["yes", "new", "Sam Lee", "cleaning", "no", "yes"]) await text(msg)
    const apptId = (await rows<{ id: string }>("SELECT id FROM appointments"))[0].id

    expect((await api("PUT", "/api/settings", desk, { practiceName: "Nope" })).status).toBe(403)
    expect((await api("PATCH", `/api/appointments/${apptId}`, desk, { status: "approved" })).status).toBe(403)

    expect((await api("PATCH", `/api/appointments/${apptId}`, owner, { status: "approved" })).status).toBe(200)
    expect((await rows<{ status: string; approved_by: string }>("SELECT * FROM appointments"))[0]).toMatchObject({ status: "approved", approved_by: "Test owner" })
    expect((await rows<{ status: string }>("SELECT * FROM leads"))[0].status).toBe("booked")
    expect((await rows<{ body: string }>("SELECT body FROM messages ORDER BY rowid DESC LIMIT 1"))[0].body).toMatch(/confirmed/i)
  })

  it("lets staff take over a conversation, which silences the assistant", async () => {
    await addStaff("desk@test.com", "receptionist")
    const { cookie } = await login("desk@test.com")
    await missedCall()
    const leadId = (await rows<{ id: string }>("SELECT id FROM leads"))[0].id

    expect((await api("POST", `/api/leads/${leadId}/messages`, cookie, { text: "Hi, this is Anna from the office." })).status).toBe(200)
    const before = (await rows("SELECT * FROM messages")).length
    await text("great, thanks")
    expect((await rows("SELECT * FROM messages")).length).toBe(before + 1) // no automatic reply
    expect((await rows<{ sender: string }>("SELECT sender FROM messages ORDER BY rowid"))[1].sender).toBe("staff")
  })

  it("rejects double-booking the same slot", async () => {
    await addStaff("owner@test.com", "owner")
    const { cookie } = await login("owner@test.com")
    await missedCall("CA1", "+14075550101")
    await missedCall("CA2", "+14075550102")
    const ids = (await rows<{ id: string }>("SELECT id FROM leads")).map(l => l.id)
    const state = await (await api("GET", "/api/state", cookie)).json() as any
    const settings = state.settings
    // find a bookable weekday date
    const d = new Date(); d.setDate(d.getDate() + 3)
    while (!settings.officeHours[d.getDay()]) d.setDate(d.getDate() + 1)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    const [oh, om] = settings.officeHours[d.getDay()]
    const time = `${String(oh).padStart(2, "0")}:${String(om).padStart(2, "0")}`

    expect((await api("POST", `/api/leads/${ids[0]}/appointments`, cookie, { date, time })).status).toBe(200)
    expect((await api("POST", `/api/leads/${ids[1]}/appointments`, cookie, { date, time })).status).toBe(409)
  })

  it("validates settings changes", async () => {
    await addStaff("owner@test.com", "owner")
    const { cookie } = await login("owner@test.com")
    expect((await api("PUT", "/api/settings", cookie, { appointmentDurationMin: 7 })).status).toBe(400)
    expect((await api("PUT", "/api/settings", cookie, { officeHours: { 1: [17, 0, 8, 0] } })).status).toBe(400)
    expect((await api("PUT", "/api/settings", cookie, { practiceName: "Lake Baldwin Dental", practicePhone: "(407) 515-8500" })).status).toBe(200)
    await missedCall()
    expect((await rows<{ body: string }>("SELECT body FROM messages"))[0].body).toMatch(/Lake Baldwin Dental/)
  })

  it("lets a signed-in user change their own display name", async () => {
    await addStaff("desk@test.com", "receptionist")
    const { cookie } = await login("desk@test.com")
    expect((await api("PATCH", "/api/auth/me", cookie, { name: "   " })).status).toBe(400)
    expect((await api("PATCH", "/api/auth/me", cookie, { name: "x".repeat(81) })).status).toBe(400)
    const res = await api("PATCH", "/api/auth/me", cookie, { name: "Dr. Smith" })
    expect(res.status).toBe(200)
    expect(((await res.json()) as any).user.name).toBe("Dr. Smith")
    expect(((await (await api("GET", "/api/auth/me", cookie)).json()) as any).user.name).toBe("Dr. Smith")
    expect((await api("PATCH", "/api/auth/me", "", { name: "Nobody" })).status).toBe(401)
  })
})

describe("follow-ups", () => {
  it("nudges quiet leads after 24h, then 48h later, during texting hours only", async () => {
    await missedCall()
    const svc = { env, base: HOST }
    const first = (await rows<{ timestamp: number }>("SELECT timestamp FROM messages"))[0].timestamp

    // Pick a moment ~25h later that falls inside 8am–8pm practice time.
    let t = first + 25 * 3_600_000
    const hourAt = (ms: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(ms)))
    while (hourAt(t) < 10 || hourAt(t) > 16) t += 3_600_000

    expect(await runFollowUps(svc, first + 3_600_000)).toBe(0) // too early
    expect(await runFollowUps(svc, t)).toBe(1)
    expect(await runFollowUps(svc, t)).toBe(0) // already sent

    // Rewind that follow-up so 48h have passed, then the second (and last) nudge goes out.
    await env.DB.prepare("UPDATE messages SET timestamp = timestamp - ?").bind(49 * 3_600_000).run()
    expect(await runFollowUps(svc, t)).toBe(1)
    await env.DB.prepare("UPDATE messages SET timestamp = timestamp - ?").bind(49 * 3_600_000).run()
    expect(await runFollowUps(svc, t)).toBe(0) // never more than two
    expect(await rows("SELECT * FROM messages WHERE sender = 'ai'")).toHaveLength(3)
  })

  // A moment well after `from` that falls inside 8am–8pm practice time, so the texting-hours rule
  // is never what stops a follow-up (the result must not depend on when the tests run).
  const duringTextingHours = (from: number, afterHours: number) => {
    const hourAt = (ms: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(ms)))
    let t = from + afterHours * 3_600_000
    while (hourAt(t) < 10 || hourAt(t) > 16) t += 3_600_000
    return t
  }

  it("does not follow up when the patient had the last word", async () => {
    await missedCall()
    await text("yes")
    const last = (await rows<{ ts: number }>("SELECT MAX(timestamp) AS ts FROM messages"))[0].ts
    await env.DB.prepare("INSERT INTO messages (id, lead_id, sender, body, timestamp) SELECT 'm-last', id, 'contact', 'let me think about it', ? FROM leads")
      .bind(last + 1000).run()
    expect(await runFollowUps({ env, base: HOST }, duringTextingHours(last, 100))).toBe(0)
  })

  it("does not follow up with people who opted out", async () => {
    await missedCall()
    await text("STOP")
    const last = (await rows<{ ts: number }>("SELECT MAX(timestamp) AS ts FROM messages"))[0].ts
    expect(await runFollowUps({ env, base: HOST }, duringTextingHours(last, 100))).toBe(0)
  })
})

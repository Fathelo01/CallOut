import type { Env } from "./env"
import type { PersonaRole, StaffUser } from "../../src/lib/demo-types"
import { fromBase64Url, safeEqual, toBase64Url } from "./util"

const enc = new TextEncoder()
const PBKDF2_ITERATIONS = 100_000 // Cloudflare Workers' maximum
const SESSION_TTL_MS = 12 * 60 * 60 * 1000
const COOKIE = "callout_session"

// ── Passwords ───────────────────────────────────────────────────────────────
// Stored as "pbkdf2$<iterations>$<salt b64url>$<hash b64url>". scripts/create-staff.mjs
// produces the same format with Node's crypto.

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256)
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(hash)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$")
  if (scheme !== "pbkdf2" || !iter || !salt || !hash) return false
  const derived = await derive(password, fromBase64Url(salt), Number(iter))
  return safeEqual(toBase64Url(derived), hash)
}

// ── Sessions (signed cookie) ────────────────────────────────────────────────

interface SessionPayload { sub: string; exp: number }

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data))))
}

function requireSecret(env: Env): string {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 16) {
    throw new Error("SESSION_SECRET is missing or too short (use at least 16 random characters)")
  }
  return env.SESSION_SECRET
}

export async function createSessionCookie(env: Env, userId: string, secure: boolean): Promise<string> {
  const payload: SessionPayload = { sub: userId, exp: Date.now() + SESSION_TTL_MS }
  const body = toBase64Url(enc.encode(JSON.stringify(payload)))
  const sig = await hmac(requireSecret(env), body)
  return `${COOKIE}=${body}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure ? "; Secure" : ""}`
}

export function clearSessionCookie(secure: boolean): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie")
  if (!header) return null
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=")
    if (k === name) return rest.join("=")
  }
  return null
}

interface StaffRow { id: string; email: string; name: string; role: PersonaRole; active: number }

/** The signed-in staff member for this request, or null. Deactivated users are rejected immediately. */
export async function currentUser(env: Env, request: Request): Promise<StaffUser | null> {
  const raw = readCookie(request, COOKIE)
  if (!raw) return null
  const [body, sig] = raw.split(".")
  if (!body || !sig) return null
  let secret: string
  try { secret = requireSecret(env) } catch { return null }
  if (!safeEqual(await hmac(secret, body), sig)) return null

  let payload: SessionPayload
  try { payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) } catch { return null }
  if (!payload.sub || payload.exp < Date.now()) return null

  const row = await env.DB.prepare("SELECT id, email, name, role, active FROM staff WHERE id = ?")
    .bind(payload.sub).first<StaffRow>()
  if (!row || !row.active) return null
  return { id: row.id, email: row.email, name: row.name, role: row.role }
}

// ── Login throttling ────────────────────────────────────────────────────────

const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000

export async function isThrottled(env: Env, key: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT count, first_at FROM login_attempts WHERE key = ?")
    .bind(key).first<{ count: number; first_at: number }>()
  if (!row) return false
  if (Date.now() - row.first_at > WINDOW_MS) return false
  return row.count >= MAX_ATTEMPTS
}

export async function recordFailure(env: Env, key: string): Promise<void> {
  const now = Date.now()
  await env.DB.prepare(
    `INSERT INTO login_attempts (key, count, first_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN ? - first_at > ? THEN 1 ELSE count + 1 END,
       first_at = CASE WHEN ? - first_at > ? THEN ? ELSE first_at END`,
  ).bind(key, now, now, WINDOW_MS, now, WINDOW_MS, now).run()
}

export async function clearFailures(env: Env, key: string): Promise<void> {
  await env.DB.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key).run()
}

/** A throwaway hash so that "no such user" takes as long as "wrong password". */
export async function dummyVerify(): Promise<void> {
  await derive("not-a-real-password", new Uint8Array(16), PBKDF2_ITERATIONS)
}

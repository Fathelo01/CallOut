export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  SESSION_SECRET: string
  TWILIO_ACCOUNT_SID?: string
  TWILIO_AUTH_TOKEN?: string
  TWILIO_PHONE_NUMBER?: string
  TWILIO_MESSAGING_SERVICE_SID?: string
  /** Real office line to ring first. If unset, every call reaching Twilio is treated as missed. */
  FRONT_DESK_NUMBER?: string
  /** Mobile number that receives text alerts for new leads / urgent messages. */
  STAFF_ALERT_NUMBER?: string
  PUBLIC_BASE_URL?: string
  /** Extra browser origins allowed to call the API, comma-separated (local development: the Vite server). */
  ALLOWED_ORIGINS?: string
  /** Local development only: accept Twilio webhooks without a valid signature. */
  ALLOW_UNSIGNED_WEBHOOKS?: string
}

# Call now — missed-call text-back for dental practices

When a patient calls and nobody answers, **Call now** texts them within seconds, chats with them through a
scripted assistant (new/existing patient, name, reason, insurance), offers the next open appointment, and
books it. Staff see everything in a dashboard, take over any conversation, and approve bookings.

This repository holds two builds of one app:

| | **Live** (default) | **Demo** |
|---|---|---|
| Purpose | The real service for a practice | A click-through sales demo |
| Data | Cloudflare D1 database | Fake data in the browser, reset on reload |
| Calls & texts | Real, through Twilio | Simulated |
| Sign-in | Staff accounts (owner / manager / receptionist) | None (switch personas freely) |
| Build | `npm run build` | `npm run build:demo` |

## How it works

```
 Patient calls ──► Twilio number ──► Worker  /twilio/voice ──► rings the front desk (optional)
                                          │  no answer / busy / hung up
                                          ▼
                                   missed call logged, lead created
                                          ▼
                              Worker texts the patient (Twilio API)
                                          ▲
 Patient replies ─► Twilio ─► Worker  /twilio/sms ─► scripted assistant ─► reply + booking
                                          │
 Staff dashboard (React) ◄── /api/* ◄─────┘   D1 database (leads, messages, calls, appointments…)
```

* **`src/`** — the React dashboard (Vite, Tailwind, shadcn/ui, Zustand).
* **`worker/`** — the Cloudflare Worker: Twilio webhooks, the JSON API, login, scheduled follow-ups.
  * `migrations/` — database schema · `tests/` — end-to-end tests against a real SQLite database.
* **`src/lib/ai-assistant.ts`, `slot-engine.ts`, `demo-types.ts`** — shared by the browser demo and the Worker, so
  the demo shows exactly what the live assistant does. The assistant is a keyword script, **not an LLM**.
* **`scripts/create-staff.mjs`** — creates staff logins.

### What is built

* Missed-call detection two ways: ring the front desk first (`FRONT_DESK_NUMBER`), or treat every call that reaches
  Twilio as missed (carrier "forward when no answer").
* Instant text-back, idempotent against Twilio retries, no repeat texts within 10 minutes.
* Assistant conversation with explicit saved state; slot offers that respect office hours, time zone and
  existing bookings; atomic double-booking protection.
* STOP handling (never texts that number again, even after new calls), emergency wording → "call 911" + hand-off to staff.
* 24h / 72h follow-ups (8am–8pm practice time only), sent by a scheduled job.
* Staff: login with throttling, roles, take over a conversation (the assistant then goes quiet), notes, approve /
  cancel / reschedule (patients get a confirmation text), audit log of every action.
* Webhook signature validation (forged calls/texts are rejected), CSRF check, HttpOnly session cookie.

### What is **not** built (yet)

* No calendar or practice-software integration (Dentrix, Eaglesoft, Open Dental, Google Calendar). Appointments live
  in this app; staff confirm each one and enter it into the real schedule.
* No email delivery (the report-email field is stored only).
* Only one practice per deployment (no multi-tenant accounts).
* No HIPAA paperwork — see **docs/SETUP.md → Before real patients**.

## Run it locally

Needs Node 20+.

```bash
npm install
cp .dev.vars.example .dev.vars      # then edit SESSION_SECRET
npm run db:migrate                  # creates the local database
npm run staff:create -- --email you@example.com --name "Your Name" --role owner
npm run dev                         # app on http://localhost:8080, API on :8787
```

With no Twilio keys, texts are printed in the terminal ("dry run") instead of being sent. Pretend to be Twilio:

```bash
curl -X POST localhost:8080/twilio/voice -d CallSid=CA1 -d From=+14075550123          # missed call
curl -X POST localhost:8080/twilio/sms -d MessageSid=SM1 -d From=+14075550123 -d Body=yes   # patient reply
```

Or use the helper: `npm run simulate -- call` and `npm run simulate -- text "yes"`.
Full walk-through, including testing with real Twilio through a tunnel: **[docs/LOCAL_TESTING.md](docs/LOCAL_TESTING.md)**.

Other commands: `npm test` · `npm run typecheck` · `npm run dev:demo` · `npm run build:demo`.

## Going live

See **[docs/SETUP.md](docs/SETUP.md)** — Cloudflare deploy, Twilio number, texting registration, go-live checklist.

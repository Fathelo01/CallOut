# Setup: from this repository to real calls and texts

Do these in order. Steps 1–3 are Cloudflare (hosting + database), 4–6 are Twilio (phone numbers),
7 is the go-live test. Allow extra time for step 5 — carriers need days to approve business texting.

## 1. Cloudflare account and database

```bash
npm install
npx wrangler login
npx wrangler d1 create callout          # prints a database_id
```

Paste that `database_id` into `wrangler.toml` (replace `REPLACE_WITH_D1_DATABASE_ID`), then:

```bash
npm run db:migrate:remote               # creates the tables in production
```

## 2. Secrets

Set each with `npx wrangler secret put NAME` (it prompts for the value; nothing is stored in the repo):

| Secret | What it is |
|---|---|
| `SESSION_SECRET` | A long random string (30+ characters). Signs login cookies. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | From the Twilio console. The token also verifies webhook signatures. |
| `TWILIO_PHONE_NUMBER` | The number texts are sent from, e.g. `+14075551234`. |
| `TWILIO_MESSAGING_SERVICE_SID` | Optional but recommended once texting is registered (step 5); replaces the number as sender. |
| `FRONT_DESK_NUMBER` | Optional. The office's real line, e.g. `+14075158500`. See step 6. |
| `STAFF_ALERT_NUMBER` | Optional. A mobile that gets text alerts for new leads and urgent messages. |
| `PUBLIC_BASE_URL` | Optional. `https://your-domain` — only needed behind a proxy or custom setup. |

Never set `ALLOW_UNSIGNED_WEBHOOKS` or `ALLOWED_ORIGINS` in production.

## 3. Deploy and create the first login

```bash
npm run deploy                          # builds the app and publishes the Worker
npm run staff:create -- --email owner@practice.com --name "Dr. Vasquez" --role owner --remote
```

Wrangler prints your address (`https://callout.<account>.workers.dev`). Sign in there, then open **Settings** and fill
in the practice name, phone, time zone and office hours. Add colleagues the same way (`--role manager` or
`receptionist`); running the command again for the same email resets that person's password.

## 4. Buy a Twilio number

Twilio console → Phone Numbers → Buy a number (local, in the practice's area code, with Voice + SMS).
Open it and set:

* **A call comes in:** Webhook · `https://<your address>/twilio/voice` · HTTP POST
* **A message comes in:** Webhook · `https://<your address>/twilio/sms` · HTTP POST

(Settings → *Phone & Text Connection* in the app shows these exact URLs with copy buttons.)

## 5. Register for business texting (US) — start early

US carriers block unregistered business texts. In Twilio: **Messaging → Regulatory Compliance** →
register your **Brand** and an **A2P 10DLC Campaign** (use case: customer care / appointment reminders; sample
messages are the ones in Settings). Add the number to a **Messaging Service** and set that service's SID as
`TWILIO_MESSAGING_SERVICE_SID`. Until approved, texts to some carriers fail — the app marks such leads
"Needs staff" so nothing is silently lost. (Toll-free numbers use a separate, usually quicker, verification.)

A Twilio *trial* account can only text numbers you have verified yourself; upgrade before a real pilot.

## 6. Choose how missed calls reach the app

**Option A — keep the current office line (least risky).** At the phone carrier / VoIP system, set
*forward when busy / no answer* to the Twilio number. Leave `FRONT_DESK_NUMBER` unset. Every call that reaches
Twilio is then, by definition, one the office didn't pick up, so the caller is texted at once.

**Option B — Twilio answers first.** Publish the Twilio number (or port the office number to Twilio) and set
`FRONT_DESK_NUMBER` to the office's real line. Twilio rings the office for 20 seconds; if nobody answers,
the line is busy, or the caller hangs up, the caller is texted.

Option A needs no change to how patients reach the office; try it first.

## 7. Go-live test

1. Call the number from your own mobile and let it ring out → you should get the text within seconds, and a lead
   appears in **Missed Calls**.
2. Reply "yes", then follow the questions → an appointment appears in **Appointments** as *scheduled*.
3. Approve it as owner/manager → you get the confirmation text.
4. Reply STOP from a test phone → confirm nothing further is sent, even after calling again.
5. Text "my face is swollen" → the 911 message goes out and the lead shows **Needs Staff**.

Logs: `npx wrangler tail` shows live Worker logs.

## Before real patients

This software handles names, phone numbers and the reason for a dental visit. Before using it with real patients:

* Sign a **BAA** with each vendor that stores or transmits patient information (Cloudflare and Twilio offer
  HIPAA-eligible arrangements on specific plans). Confirm your plan qualifies.
* Have the practice's compliance lead / counsel review the text templates, opt-in basis and record retention.
  (The tool never collects medical history, insurance numbers, SSNs or card numbers — keep it that way.)
* Decide how long to keep conversations; there is no automatic deletion yet.
* Use strong, unique staff passwords and remove accounts for people who leave
  (`UPDATE staff SET active = 0 WHERE email = '…'`).

## Troubleshooting

| Symptom | Check |
|---|---|
| No text goes out | Settings → *Phone & Text Connection* shows whether Twilio is connected. Run `npx wrangler tail`. A2P registration pending? |
| Twilio shows 403 on webhooks | `TWILIO_AUTH_TOKEN` missing/wrong, or the webhook URL doesn't exactly match your live address (set `PUBLIC_BASE_URL`). |
| "Not signed in" loops | `SESSION_SECRET` not set. |
| Follow-ups never send | They only go out 8am–8pm practice time and need `PUBLIC_BASE_URL` for delivery receipts; check the time zone in Settings. |

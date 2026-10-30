#!/usr/bin/env node
// Pretend to be Twilio, so you can try the whole flow on your own computer.
// Needs `npm run dev` running and ALLOW_UNSIGNED_WEBHOOKS=true in .dev.vars.
//
//   npm run simulate -- call                      a patient calls, nobody answers
//   npm run simulate -- call --answered           the office picks up (no text should go out)
//   npm run simulate -- text "yes"                the patient texts back
//   npm run simulate -- text "STOP"
//
// Options: --from +14075550123   which "patient" is calling/texting
//          --base http://127.0.0.1:8787   where the Worker is listening
//
// Watch the terminal running `npm run dev`: the texts the app would send show up
// there as "[dry-run sms]" lines (nothing is really sent without Twilio keys).

const args = process.argv.slice(2)
const command = args[0]
const flag = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : fallback
}
const base = flag("--base", "http://127.0.0.1:8787").replace(/\/+$/, "")
const from = flag("--from", "+14075550123")
const rand = () => Math.random().toString(36).slice(2, 12)

async function post(path, params) {
  const res = await fetch(base + path, { method: "POST", body: new URLSearchParams(params) })
  const body = await res.text()
  console.log(`${res.status} ${path}`)
  if (!res.ok) console.log(body)
  return body
}

if (command === "call") {
  const callSid = "CAsim" + rand()
  const reply = await post("/twilio/voice", { CallSid: callSid, From: from })
  if (reply.includes("<Dial")) {
    // A front-desk number is configured: report how the ring ended.
    const outcome = args.includes("--answered") ? "completed" : "no-answer"
    console.log(`(front desk rings; simulating "${outcome}")`)
    await post("/twilio/voice-status", { CallSid: callSid, From: from, DialCallStatus: outcome })
  } else if (args.includes("--answered")) {
    console.log("No front-desk number is set, so every call counts as missed (that's expected).")
  }
  console.log(`Done. Check the \`npm run dev\` terminal for the text the patient would get.`)
} else if (command === "text") {
  const body = args[1]
  if (!body || body.startsWith("--")) {
    console.error('Usage: npm run simulate -- text "message here" [--from +1…]')
    process.exit(1)
  }
  await post("/twilio/sms", { MessageSid: "SMsim" + rand(), From: from, Body: body })
  console.log("Done. Check the `npm run dev` terminal for the assistant's reply.")
} else {
  console.error('Usage: npm run simulate -- call [--answered]  |  npm run simulate -- text "message"')
  process.exit(1)
}

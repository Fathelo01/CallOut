# Testing everything on your own computer (nothing deployed)

Two levels. Do **A** first; it needs no Twilio at all. Then do **B** to try real phone calls and texts
against the copy running on your laptop.

---

## A. Pretend calls and texts (no Twilio, no cost)

One-time setup (skip what you've already done):

```bash
npm install
cp .dev.vars.example .dev.vars        # then open .dev.vars and change SESSION_SECRET to any long text
npm run db:migrate
npm run staff:create -- --email you@example.com --name "Your Name" --role owner
```

Start the app (leave this terminal open — it also shows the texts the app *would* send):

```bash
npm run dev
```

Open **http://localhost:8080** and sign in. Then, in a second terminal:

```bash
npm run simulate -- call
```

* A lead appears in **Missed Calls** within a couple of seconds; the first text shows as a `[dry-run sms]` line in the first terminal.

```bash
npm run simulate -- text "yes"
npm run simulate -- text "new"
npm run simulate -- text "Sam Lee"
npm run simulate -- text "cleaning"
npm run simulate -- text "no"
npm run simulate -- text "yes"
```

* After the last one an appointment appears under **Appointments**. Approve it in the app → a confirmation `[dry-run sms]` line appears.
* Other things worth trying: `text "STOP"` then `call` again (nothing more is sent) · `text "my face is swollen"` (911 message, lead
  turns "Needs staff") · reply as staff inside a conversation (the assistant stops answering that person) ·
  `call --from +14075550999` (a second patient).

To start from a clean slate: stop `npm run dev`, then run `rm -rf .wrangler/state` and `npm run db:migrate`, and create your login again.

`npm test` runs the automatic checks (33 of them) in a few seconds.

---

## B. Real calls and texts, still running locally

Twilio can't reach your laptop directly, so you open a temporary public tunnel to it. `cloudflared` and `ngrok`
are both already installed on this Mac. Nothing is deployed and nothing is public except the tunnel while it runs.

1. **Put your Twilio details in `.dev.vars`** (this file is private and never uploaded to GitHub):
   ```
   TWILIO_ACCOUNT_SID=…            (Twilio console → Account Info)
   TWILIO_AUTH_TOKEN=…
   TWILIO_PHONE_NUMBER=+18156830279
   ```
   Change `ALLOW_UNSIGNED_WEBHOOKS=true` to `ALLOW_UNSIGNED_WEBHOOKS=false` so you test the real security check too.
   (The `simulate` commands in part A stop working while it is `false`; switch it back for those.)
   (Even if it is left `true`, requests that arrive through the tunnel are still signature-checked; the setting only applies to `localhost`.)
2. **Start the app:** `npm run dev`
3. **Open the tunnel** to the Worker, in another terminal:
   ```bash
   cloudflared tunnel --url http://localhost:8787
   ```
   It prints an address like `https://something-random.trycloudflare.com`. (With ngrok: `ngrok http 8787`.)
4. **Tell the app its public address.** Add this line to `.dev.vars`, using the address from step 3, then stop and
   restart `npm run dev` (changes to `.dev.vars` only apply after a restart):
   ```
   PUBLIC_BASE_URL=https://something-random.trycloudflare.com
   ```
5. **Point Twilio at the tunnel:**
   * Phone Numbers → your number → **Voice** → "A call comes in": Webhook, `https://something-random.trycloudflare.com/twilio/voice`, POST.
     Clear the *backup* address.
   * Messaging → Services → your service → **Integration** → Incoming Messages → *Send a webhook*:
     `https://something-random.trycloudflare.com/twilio/sms`, POST.
6. **Try it:** call the Twilio number from your own mobile and let it ring out. You should get the text within seconds
   (this time really sent), and the lead appears in the app. Reply from your phone and walk through the conversation.

Things to know while testing:

* The tunnel address **changes every time you restart cloudflared**. When it does, update `PUBLIC_BASE_URL` (and restart
  `npm run dev`) and both Twilio webhooks. Paying for a fixed ngrok address avoids this.
* If the Twilio console shows **403** for a webhook, the address in Twilio and `PUBLIC_BASE_URL` don't match exactly.
* If a text is **sent but never arrives**, that is usually US carrier filtering because texting isn't registered yet
  (Twilio error 30034 in Monitor → Logs → Messaging). That is a registration matter (A2P 10DLC), not a bug in the app.
* If your Twilio account is still a *trial*, it can only text numbers you've verified, and calls to the number play a trial
  announcement first.
* To test "ring the front desk first", add `FRONT_DESK_NUMBER=+1…` (a second phone) to `.dev.vars` and restart: the
  call rings that phone; don't answer it and you get the text.
* Texting **STOP** to the Twilio number makes Twilio itself block that phone. Text **START** to undo it.
* When you're done, stop the tunnel. The old demo app's webhook settings were changed in step 5; set them back if you ever need that app.

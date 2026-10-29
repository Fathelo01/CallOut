// Live call simulation overlay — shows the phone ringing, the miss, and the
// 5-second SMS countdown in a floating card. This is the demo's unforgettable
// moment.

import { useEffect, useState } from "react"
import { useDemoStore } from "@/store/demo-store"
import { IS_LIVE } from "@/lib/mode"
import { PhoneCall, PhoneMissed, MessageSquare, CheckCircle } from "lucide-react"
import { cn } from "@/lib/utils"

const RING_DURATION = 4000
const SMS_DELAY = 5000

export function LiveCallOverlay() {
  const { liveCall } = useDemoStore()
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (!liveCall) { setElapsed(0); return }
    const interval = setInterval(() => {
      setElapsed(Date.now() - liveCall.ringStartedAt)
    }, 100)
    return () => clearInterval(interval)
  }, [liveCall])

  if (IS_LIVE || !liveCall) return null

  const isRinging = liveCall.stage === "ringing"
  const isMissed = liveCall.stage === "missed"
  const isCountdown = liveCall.stage === "sms-countdown"
  const isSent = liveCall.stage === "sms-sent"

  const ringElapsed = Math.min(elapsed, RING_DURATION)
  const ringPct = (ringElapsed / RING_DURATION) * 100

  const missedElapsed = liveCall.missedAt ? Math.max(0, elapsed - (liveCall.missedAt - liveCall.ringStartedAt)) : 0
  const smsRemaining = Math.max(0, SMS_DELAY - missedElapsed)
  const smsPct = Math.min(100, (missedElapsed / SMS_DELAY) * 100)

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-fade-in">
      <div className="mx-4 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border bg-card p-6 text-center shadow-2xl animate-scale-in sm:max-h-[calc(100vh-3rem)] sm:p-8">

        {/* Ringing state */}
        {isRinging && (
          <>
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10 animate-ring-pulse">
              <PhoneCall className="h-8 w-8 text-primary animate-shake" />
            </div>
            <h2 className="font-display text-xl font-bold text-foreground">Incoming Call</h2>
            <p className="mt-1 text-sm text-muted-foreground">{liveCall.callerName}</p>
            <p className="text-xs text-muted-foreground">{liveCall.phone}</p>
            <div className="mt-6">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${ringPct}%` }} />
              </div>
              <p className="mt-2 text-[10px] uppercase tracking-widest text-muted-foreground">Ringing…</p>
            </div>
          </>
        )}

        {/* Missed state */}
        {isMissed && (
          <>
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-urgent/10">
              <PhoneMissed className="h-8 w-8 text-urgent" />
            </div>
            <h2 className="font-display text-xl font-bold text-urgent">Call Missed</h2>
            <p className="mt-1 text-sm text-muted-foreground">{liveCall.callerName}</p>
            <p className="mt-4 text-xs font-medium text-muted-foreground">
              Lead created. Sending SMS in ≤5 seconds…
            </p>
          </>
        )}

        {/* SMS countdown */}
        {isCountdown && (
          <>
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-primary/10">
              <MessageSquare className="h-8 w-8 text-primary" />
            </div>
            <h2 className="font-display text-xl font-bold text-foreground">Sending SMS</h2>
            <p className="mt-1 text-sm text-muted-foreground">to {liveCall.callerName}</p>
            <div className="mt-6">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${smsPct}%` }} />
              </div>
              <p className="mt-2 text-[10px] uppercase tracking-widest text-muted-foreground">
                {smsRemaining > 0 ? `${(smsRemaining / 1000).toFixed(1)}s` : "Sending…"}
              </p>
            </div>
          </>
        )}

        {/* SMS sent */}
        {isSent && (
          <>
            <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-success/10">
              <CheckCircle className="h-8 w-8 text-success" />
            </div>
            <h2 className="font-display text-xl font-bold text-success">SMS Sent</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Lead status: <span className="font-semibold text-primary">Contacted</span>
            </p>
            <p className="mt-3 rounded-lg bg-muted p-3 text-left text-xs italic text-muted-foreground">
              "Hi! This is Lake Baldwin Dental. Sorry we missed your call! Would you like to schedule an appointment? Reply STOP to opt out."
            </p>
          </>
        )}
      </div>
    </div>
  )
}
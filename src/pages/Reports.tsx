import { useMemo } from "react"
import { useDemoStore, useMetrics } from "@/store/demo-store"
import { IS_LIVE } from "@/lib/mode"
import { formatDateShort } from "@/lib/slot-engine"
import { FileBarChart, Mail, Download, TrendingUp, PhoneMissed, Users, CalendarCheck, DollarSign, Clock, AlertTriangle } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/sonner"
import { useState } from "react"

export default function Reports() {
  const { calls, leads, appointments, settings, updateSettings } = useDemoStore()
  const metrics = useMetrics()
  const [emailInput, setEmailInput] = useState(settings.ownerEmail || "")

  const hasEmail = !!settings.ownerEmail

  const weeklyStats = useMemo(() => {
    const oneWeekAgo = Date.now() - 7 * 86400000
    const weekCalls = calls.filter(c => c.createdAt > oneWeekAgo)
    const weekLeads = leads.filter(l => l.createdAt > oneWeekAgo)
    const weekAppts = appointments.filter(a => a.createdAt > oneWeekAgo)

    return {
      missedCalls: weekCalls.filter(c => c.status === "missed" || c.status === "disconnected").length,
      totalLeads: weekLeads.length,
      responded: weekLeads.filter(l => l.conversation.length > 1).length,
      booked: weekAppts.filter(a => a.status !== "cancelled").length,
      approved: weekAppts.filter(a => a.status === "approved" || a.status === "completed").length,
      revenue: weekAppts.filter(a => a.status === "approved" || a.status === "completed").length * settings.estimatedAppointmentValue,
      needsStaff: weekLeads.filter(l => l.status === "needs-staff").length,
    }
  }, [calls, leads, appointments, settings.estimatedAppointmentValue])

  const conversionRate = weeklyStats.missedCalls > 0 ? Math.round((weeklyStats.booked / weeklyStats.missedCalls) * 100) : 0

  const handleSaveEmail = () => {
    if (!emailInput.trim() || !emailInput.includes("@")) {
      toast.error("Please enter a valid email address.")
      return
    }
    updateSettings({ ownerEmail: emailInput.trim() })
    toast.success("Report email configured. Weekly reports will be sent every Monday.")
  }

  const reportRows = [
    { label: "Total missed calls", value: weeklyStats.missedCalls, icon: PhoneMissed, color: "text-urgent" },
    { label: "Total contacts (SMS sent)", value: weeklyStats.totalLeads, icon: Users, color: "text-info" },
    { label: "Responses received", value: weeklyStats.responded, icon: Users, color: "text-primary" },
    { label: "Appointments booked", value: weeklyStats.booked, icon: CalendarCheck, color: "text-success" },
    { label: "Conversion rate", value: `${conversionRate}%`, icon: TrendingUp, color: "text-emerald-600" },
    { label: "Estimated revenue", value: `$${weeklyStats.revenue.toLocaleString()}`, icon: DollarSign, color: "text-emerald-600" },
    { label: "Leads needing attention", value: weeklyStats.needsStaff, icon: AlertTriangle, color: "text-urgent" },
  ]

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Weekly Reports</h1>
        <p className="text-sm text-muted-foreground">Summary of missed call recovery performance</p>
      </div>

      {/* Email configuration */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Mail className="h-4 w-4" />
            Report Delivery
          </CardTitle>
          <CardDescription>
            Weekly reports are sent every Monday with the previous week's metrics.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {hasEmail ? (
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
              <Badge className="bg-success/10 text-success border-0">Configured</Badge>
              <span className="break-all text-sm text-foreground">{settings.ownerEmail}</span>
              <Button variant="ghost" size="sm" className="text-xs" onClick={() => updateSettings({ ownerEmail: "" })}>
                Change
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="owner-email">Owner email address</Label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="owner-email"
                    type="email"
                    placeholder="you@lakebaldwindental.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="w-full sm:max-w-sm"
                  />
                  <Button className="w-full sm:w-auto" onClick={handleSaveEmail} disabled={!emailInput.trim()}>
                    Configure Email
                  </Button>
                </div>
              </div>
              <p className="text-[10px] text-muted-foreground">
                {IS_LIVE
                  ? "Email delivery isn't connected yet — this address is saved for when it is. Use the numbers on this page for now."
                  : "Reports are simulated in this demo — no actual emails are sent."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* This week's report */}
      <Card className="animate-fade-up">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileBarChart className="h-4 w-4" />
                This Week's Report
              </CardTitle>
              <CardDescription>
                {formatDateShort(new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10))} — {formatDateShort(new Date().toISOString().slice(0, 10))}
              </CardDescription>
            </div>
            <Badge className="bg-primary/10 text-primary border-0">Current Week</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {reportRows.map(row => (
              <div key={row.label} className="flex items-center justify-between border-b border-border pb-3 last:border-0 last:pb-0">
                <div className="flex items-center gap-3">
                  <row.icon className={`h-4 w-4 ${row.color}`} />
                  <span className="text-sm text-foreground">{row.label}</span>
                </div>
                <span className="font-display text-lg font-bold text-foreground tabular-nums">{row.value}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg bg-muted p-3">
            <p className="text-[10px] text-muted-foreground leading-relaxed">
              <strong>Note:</strong> Estimated Revenue is calculated as confirmed appointments × estimated appointment value (${settings.estimatedAppointmentValue}).
              This is an estimate only and does not represent actual revenue. Follow-up performance is included in the contact and response metrics above.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Follow-up performance */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="text-sm">Follow-up Performance</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">24-hour follow-ups sent</span>
              <span className="font-medium">{leads.filter(l => l.followUpDue && l.followUpDue < Date.now()).length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Follow-ups pending</span>
              <span className="font-medium">{leads.filter(l => l.followUpDue && l.followUpDue > Date.now()).length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Opted out</span>
              <span className="font-medium">{leads.filter(l => l.optedOut).length}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
import { initials } from "@/lib/utils"
import { useMemo } from "react"
import { Link } from "react-router-dom"
import { useDemoStore, useMetrics, useDailyChart } from "@/store/demo-store"
import { SERVICE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUS_COLORS } from "@/lib/demo-types"
import { formatDateShort } from "@/lib/slot-engine"
import {
  PhoneMissed, Users, MessageSquare, CalendarCheck, TrendingUp,
  AlertTriangle, DollarSign, Clock, UserCheck, ArrowRight,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useState } from "react"

const STATUS_FILTERS = ["all", "new", "contacted", "responded", "pending-approval", "booked", "needs-staff", "lost"] as const
const SERVICE_FILTERS = ["all", "cleaning", "checkup", "whitening", "orthodontic-consult", "cosmetic-consult", "emergency"] as const

export default function Dashboard() {
  const { leads, appointments } = useDemoStore()
  const metrics = useMetrics()
  const dailyData = useDailyChart()
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [serviceFilter, setServiceFilter] = useState<string>("all")
  const [patientFilter, setPatientFilter] = useState<string>("all")

  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false
      if (serviceFilter !== "all" && l.service !== serviceFilter) return false
      if (patientFilter === "new" && !l.isNewPatient) return false
      if (patientFilter === "existing" && l.isNewPatient) return false
      return true
    })
  }, [leads, statusFilter, serviceFilter, patientFilter])

  const needsStaffLeads = leads.filter(l => l.status === "needs-staff")

  const statCards = [
    { label: "Missed Calls", value: metrics.totalMissedCalls, icon: PhoneMissed, color: "text-urgent", bg: "bg-urgent/10" },
    { label: "Contacted", value: metrics.totalContacted, icon: Users, color: "text-info", bg: "bg-info/10" },
    { label: "Conversations", value: metrics.conversationsStarted, icon: MessageSquare, color: "text-primary", bg: "bg-primary/10" },
    { label: "Booked", value: metrics.appointmentsBooked, icon: CalendarCheck, color: "text-success", bg: "bg-success/10" },
    { label: "Conversion", value: `${metrics.conversionRate}%`, icon: TrendingUp, color: "text-emerald-600", bg: "bg-emerald-100 dark:bg-emerald-900/30" },
    { label: "Unanswered", value: metrics.unansweredLeads, icon: AlertTriangle, color: "text-warning", bg: "bg-warning/10" },
    { label: "Est. Revenue", value: `$${metrics.estimatedRevenue.toLocaleString()}`, icon: DollarSign, color: "text-emerald-600", bg: "bg-emerald-100 dark:bg-emerald-900/30", subtitle: "Estimated — not actual" },
    { label: "Avg Response", value: `${metrics.avgResponseTimeSec}s`, icon: Clock, color: "text-primary", bg: "bg-primary/10" },
    { label: "Needs Staff", value: metrics.leadsNeedingStaff, icon: UserCheck, color: "text-urgent", bg: "bg-urgent/10" },
  ]

  // Simple bar chart renderer (no recharts needed — keeps bundle small)
  const maxMissed = Math.max(...dailyData.map(d => d.missedCalls), 1)

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-1 animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Missed call recovery at a glance</p>
      </div>

      {/* Urgent alert */}
      {needsStaffLeads.length > 0 && (
        <div className="rounded-xl border border-urgent/30 bg-urgent/5 p-4 animate-fade-up">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-urgent" />
            <p className="text-sm font-semibold text-urgent">
              {needsStaffLeads.length} lead{needsStaffLeads.length > 1 ? "s" : ""} need{needsStaffLeads.length === 1 ? "s" : ""} staff attention
            </p>
            <Link to="/missed-calls" className="ml-auto text-xs font-medium text-primary hover:underline">
              Review →
            </Link>
          </div>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 stagger-children">
        {statCards.slice(0, 5).map(s => (
          <Card key={s.label} className="card-lift">
            <CardContent className="p-4">
              <div className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg ${s.bg}`}>
                <s.icon className={`h-4 w-4 ${s.color}`} />
              </div>
              <p className="font-display text-2xl font-bold text-foreground tabular-nums">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 stagger-children">
        {statCards.slice(5).map(s => (
          <Card key={s.label} className="card-lift">
            <CardContent className="p-4">
              <div className={`mb-2 flex h-8 w-8 items-center justify-center rounded-lg ${s.bg}`}>
                <s.icon className={`h-4 w-4 ${s.color}`} />
              </div>
              <p className="font-display text-2xl font-bold text-foreground tabular-nums">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
              {s.subtitle && <p className="text-[10px] text-muted-foreground/70 italic">{s.subtitle}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Missed calls by day */}
        <Card className="animate-fade-up">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Missed Calls — Last 7 Days</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-32 items-end gap-1.5">
              {dailyData.map(d => (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t bg-primary/80 transition-all hover:bg-primary" style={{ height: `${(d.missedCalls / maxMissed) * 100}%`, minHeight: d.missedCalls > 0 ? 8 : 2 }} />
                  <span className="text-[9px] text-muted-foreground">{new Date(d.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Revenue by day */}
        <Card className="animate-fade-up">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Estimated Revenue — Last 7 Days</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex h-32 items-end gap-1.5">
              {dailyData.map(d => {
                const maxRev = Math.max(...dailyData.map(x => x.revenue), 1)
                return (
                  <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                    <div className="w-full rounded-t bg-emerald-500/80 transition-all hover:bg-emerald-500" style={{ height: `${(d.revenue / maxRev) * 100}%`, minHeight: d.revenue > 0 ? 8 : 2 }} />
                    <span className="text-[9px] text-muted-foreground">{new Date(d.date + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" })}</span>
                  </div>
                )
              })}
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground italic">Estimated Revenue = approved appointments × estimated value</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters + Recent leads */}
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-11 w-full text-xs sm:h-8 sm:w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS_FILTERS.filter(f => f !== "all").map(f => (
                <SelectItem key={f} value={f}>{LEAD_STATUS_LABELS[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={serviceFilter} onValueChange={setServiceFilter}>
            <SelectTrigger className="h-11 w-full text-xs sm:h-8 sm:w-[160px]"><SelectValue placeholder="Service" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All services</SelectItem>
              {SERVICE_FILTERS.filter(f => f !== "all").map(f => (
                <SelectItem key={f} value={f}>{SERVICE_LABELS[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={patientFilter} onValueChange={setPatientFilter}>
            <SelectTrigger className="h-11 w-full text-xs sm:h-8 sm:w-[140px]"><SelectValue placeholder="Patient" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All patients</SelectItem>
              <SelectItem value="new">New patients</SelectItem>
              <SelectItem value="existing">Existing patients</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold">Recent Leads</CardTitle>
              <Button asChild variant="ghost" size="sm" className="text-xs">
                <Link to="/missed-calls">View all <ArrowRight className="ml-1 h-3 w-3" /></Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {filteredLeads.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No leads match the current filters.</p>
            ) : (
              <div className="divide-y">
                {filteredLeads.slice(0, 8).map(lead => {
                  const statusColor = LEAD_STATUS_COLORS[lead.status]
                  return (
                    <Link
                      key={lead.id}
                      to={`/conversations/${lead.id}`}
                      className="flex min-w-0 items-center gap-3 py-3 transition-colors hover:bg-accent/50 -mx-2 px-2 rounded-lg"
                    >
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                        {initials(lead.callerName)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{lead.callerName}</p>
                        <p className="text-xs text-muted-foreground">{SERVICE_LABELS[lead.service]} · {formatDateShort(new Date(lead.createdAt).toISOString().slice(0, 10))}</p>
                      </div>
                      <Badge className={`${statusColor.bg} border-0 text-[10px]`}>{LEAD_STATUS_LABELS[lead.status]}</Badge>
                    </Link>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
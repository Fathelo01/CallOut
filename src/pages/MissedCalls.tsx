import { initials } from "@/lib/utils"
import { useState, useMemo } from "react"
import { Link } from "react-router-dom"
import { useDemoStore } from "@/store/demo-store"
import {
  SERVICE_LABELS, CALL_STATUS_LABELS, CALL_STATUS_COLORS,
  LEAD_STATUS_LABELS, LEAD_STATUS_COLORS, STAFF_LIST,
} from "@/lib/demo-types"
import { PhoneMissed, Search, MessageSquare } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { MissedCallMobileCard } from "@/components/MissedCallMobileCard"

const STATUS_FILTERS = ["all", "new", "contacted", "responded", "pending-approval", "booked", "needs-staff", "lost"] as const
const CALL_FILTERS = ["all", "missed", "disconnected", "follow-up", "booked"] as const

export default function MissedCalls() {
  const { leads, updateLeadStatus, assignStaff } = useDemoStore()
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [callFilter, setCallFilter] = useState<string>("all")

  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      if (search && !l.callerName.toLowerCase().includes(search.toLowerCase()) && !l.phone.includes(search)) return false
      if (statusFilter !== "all" && l.status !== statusFilter) return false
      if (callFilter !== "all" && l.callStatus !== callFilter) return false
      return true
    })
  }, [leads, search, statusFilter, callFilter])

  const getFollowUpLabel = (lead: typeof leads[0]) => {
    if (!lead.followUpDue) return "—"
    const due = new Date(lead.followUpDue)
    const now = new Date()
    if (due < now) return <span className="text-urgent font-medium">Overdue</span>
    const hrs = Math.round((due.getTime() - now.getTime()) / 3600000)
    return hrs < 1 ? "Due now" : `${hrs}h`
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col gap-1 animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Missed Calls</h1>
        <p className="text-sm text-muted-foreground">All missed calls and their recovery status</p>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full sm:max-w-sm sm:flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by name or phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-11 w-full text-xs sm:h-9 sm:w-[150px]"><SelectValue placeholder="Lead status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUS_FILTERS.filter(f => f !== "all").map(f => (
              <SelectItem key={f} value={f}>{LEAD_STATUS_LABELS[f]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={callFilter} onValueChange={setCallFilter}>
          <SelectTrigger className="h-11 w-full text-xs sm:h-9 sm:w-[150px]"><SelectValue placeholder="Call status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All call types</SelectItem>
            {CALL_FILTERS.filter(f => f !== "all").map(f => (
              <SelectItem key={f} value={f}>{CALL_STATUS_LABELS[f]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Mobile card list */}
      <div className="space-y-3 md:hidden">
        {filteredLeads.length === 0 ? (
          <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No missed calls match your filters.</CardContent></Card>
        ) : (
          filteredLeads.map(lead => (
            <MissedCallMobileCard
              key={lead.id}
              lead={lead}
              onStatusChange={updateLeadStatus}
              onAssignStaff={assignStaff}
            />
          ))
        )}
      </div>

      {/* Table */}
      <Card className="animate-fade-up hidden md:block">
        <CardContent className="p-0">
          <p className="px-4 pt-3 text-[11px] text-muted-foreground sm:hidden">Swipe horizontally to see every column.</p>
          <div className="overflow-x-auto">
            <Table className="min-w-[900px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Caller</TableHead>
                  <TableHead className="text-xs">Phone</TableHead>
                  <TableHead className="text-xs">Time</TableHead>
                  <TableHead className="text-xs">Call Status</TableHead>
                  <TableHead className="text-xs">SMS</TableHead>
                  <TableHead className="text-xs">Lead Status</TableHead>
                  <TableHead className="text-xs">Follow-up</TableHead>
                  <TableHead className="text-xs">Staff</TableHead>
                  <TableHead className="text-xs text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLeads.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="py-12 text-center">
                      <PhoneMissed className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
                      <p className="text-sm text-muted-foreground">No missed calls match your filters.</p>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLeads.map(lead => {
                    const callColor = CALL_STATUS_COLORS[lead.callStatus]
                    const leadColor = LEAD_STATUS_COLORS[lead.status]
                    return (
                      <TableRow key={lead.id} className="group">
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                              {initials(lead.callerName)}
                            </div>
                            <div>
                              <p className="text-sm font-medium text-foreground">{lead.callerName}</p>
                              <p className="text-[10px] text-muted-foreground">{SERVICE_LABELS[lead.service]}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{lead.phone}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {new Date(lead.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          <br />
                          <span className="text-[10px]">{new Date(lead.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</span>
                        </TableCell>
                        <TableCell>
                          <Badge className={`${callColor} border-0 text-[10px]`}>{CALL_STATUS_LABELS[lead.callStatus]}</Badge>
                        </TableCell>
                        <TableCell>
                          {lead.smsSent ? (
                            <Badge className="bg-success/10 text-success border-0 text-[10px]">Sent</Badge>
                          ) : (
                            <Badge className="bg-muted text-muted-foreground border-0 text-[10px]">Pending</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Select
                            value={lead.status}
                            onValueChange={(v) => updateLeadStatus(lead.id, v as typeof lead.status)}
                          >
                            <SelectTrigger className={`h-7 w-[130px] border-0 text-[10px] font-medium ${leadColor.bg}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {STATUS_FILTERS.filter(f => f !== "all").map(f => (
                                <SelectItem key={f} value={f}>{LEAD_STATUS_LABELS[f]}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-xs">{getFollowUpLabel(lead)}</TableCell>
                        <TableCell>
                          <Select
                            value={lead.assignedStaff || "unassigned"}
                            onValueChange={(v) => assignStaff(lead.id, v === "unassigned" ? "" : v)}
                          >
                            <SelectTrigger className="h-7 w-[120px] text-[10px]">
                              <SelectValue placeholder="Assign" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="unassigned">Unassigned</SelectItem>
                              {STAFF_LIST.map(s => (
                                <SelectItem key={s.id} value={s.name}>{s.name}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
                            <Link to={`/conversations/${lead.id}`}>
                              <MessageSquare className="mr-1 h-3 w-3" /> View
                            </Link>
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Summary footer */}
      <div className="flex flex-col gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>{filteredLeads.length} lead{filteredLeads.length !== 1 ? "s" : ""} shown</p>
        <p className="flex items-center gap-1">
          <span className="status-dot bg-urgent" />
          <span>{leads.filter(l => l.status === "needs-staff").length} need staff attention</span>
        </p>
      </div>
    </div>
  )
}
import { initials } from "@/lib/utils"
import { Link } from "react-router-dom"
import { MessageSquare } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  CALL_STATUS_COLORS,
  CALL_STATUS_LABELS,
  LEAD_STATUS_COLORS,
  LEAD_STATUS_LABELS,
  SERVICE_LABELS,
  STAFF_LIST,
  type DemoLead,
  type LeadStatus,
} from "@/lib/demo-types"

interface MissedCallMobileCardProps {
  lead: DemoLead
  onStatusChange: (id: string, status: LeadStatus) => void
  onAssignStaff: (id: string, staff: string) => void
}

export function MissedCallMobileCard({ lead, onStatusChange, onAssignStaff }: MissedCallMobileCardProps) {
  const callTime = new Date(lead.createdAt)
  const followUpLabel = !lead.followUpDue
    ? "Not scheduled"
    : lead.followUpDue < Date.now()
      ? "Overdue"
      : "Scheduled"

  return (
    <Card className="min-w-0">
      <CardContent className="space-y-3 p-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary" aria-hidden="true">
            {initials(lead.callerName)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{lead.callerName}</p>
            <p className="truncate text-xs text-muted-foreground">{lead.phone}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{SERVICE_LABELS[lead.service]}</p>
          </div>
          <Badge className={`${LEAD_STATUS_COLORS[lead.status].bg} max-w-[42%] shrink-0 truncate border-0 text-[10px]`}>
            {LEAD_STATUS_LABELS[lead.status]}
          </Badge>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-muted/50 p-3 text-xs">
          <div>
            <p className="text-muted-foreground">Call</p>
            <Badge className={`${CALL_STATUS_COLORS[lead.callStatus]} mt-1 border-0 text-[10px]`}>
              {CALL_STATUS_LABELS[lead.callStatus]}
            </Badge>
          </div>
          <div>
            <p className="text-muted-foreground">SMS</p>
            <p className="mt-1 font-medium text-foreground">{lead.smsSent ? "Sent" : "Pending"}</p>
          </div>
          <div>
            <p className="text-muted-foreground">Call time</p>
            <p className="mt-1 font-medium text-foreground">
              {callTime.toLocaleDateString("en-US", { month: "short", day: "numeric" })} · {callTime.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground">Follow-up</p>
            <p className={`mt-1 font-medium ${followUpLabel === "Overdue" ? "text-urgent" : "text-foreground"}`}>{followUpLabel}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Select value={lead.status} onValueChange={(value) => onStatusChange(lead.id, value as LeadStatus)}>
            <SelectTrigger className="h-11 min-w-0 text-xs" aria-label={`Change lead status for ${lead.callerName}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(LEAD_STATUS_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={lead.assignedStaff || "unassigned"}
            onValueChange={(value) => onAssignStaff(lead.id, value === "unassigned" ? "" : value)}
          >
            <SelectTrigger className="h-11 min-w-0 text-xs" aria-label={`Assign staff for ${lead.callerName}`}>
              <SelectValue placeholder="Assign staff" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {STAFF_LIST.map(staff => <SelectItem key={staff.id} value={staff.name}>{staff.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button asChild variant="outline" className="col-span-2 h-11 w-full gap-2">
            <Link to={`/conversations/${lead.id}`}>
              <MessageSquare className="h-4 w-4" /> Open conversation
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
import { initials } from "@/lib/utils"
import { useState, useMemo } from "react"
import { Link } from "react-router-dom"
import { useDemoStore } from "@/store/demo-store"
import { SERVICE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUS_COLORS } from "@/lib/demo-types"
import { MessageSquare, Search, ArrowRight } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"

export default function ConversationsList() {
  const { leads } = useDemoStore()
  const [search, setSearch] = useState("")

  const filtered = useMemo(() => {
    return leads
      .filter(l => l.conversation.length > 0)
      .filter(l => !search || l.callerName.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }, [leads, search])

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Conversations</h1>
        <p className="text-sm text-muted-foreground">All SMS conversations with leads</p>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search conversations…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-10"
        />
      </div>

      <div className="space-y-2 stagger-children">
        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <MessageSquare className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No conversations yet. They appear here as soon as someone calls and isn't answered.</p>
            </CardContent>
          </Card>
        ) : (
          filtered.map(lead => {
            const statusColor = LEAD_STATUS_COLORS[lead.status]
            const lastMsg = lead.conversation[lead.conversation.length - 1]
            return (
              <Link key={lead.id} to={`/conversations/${lead.id}`}>
                <Card className="card-lift mb-2 min-w-0">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                      {initials(lead.callerName)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-foreground truncate">{lead.callerName}</p>
                        <Badge className={`${statusColor.bg} border-0 text-[10px]`}>{LEAD_STATUS_LABELS[lead.status]}</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground truncate">
                        {lastMsg ? (lastMsg.sender === "ai" ? "🤖 " : lastMsg.sender === "staff" ? "👤 " : "") + lastMsg.text : "No messages"}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] text-muted-foreground">
                        {lead.conversation.length} msg{lead.conversation.length !== 1 ? "s" : ""}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {new Date(lead.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                  </CardContent>
                </Card>
              </Link>
            )
          })
        )}
      </div>
    </div>
  )
}
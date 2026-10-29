import { Link, useLocation } from "react-router-dom"
import {
  LayoutDashboard, PhoneMissed, MessageSquare, CalendarDays,
  FileBarChart, Settings, Phone, Menu, LogOut,
} from "lucide-react"
import { useState } from "react"
import { cn } from "@/lib/utils"
import { useDemoStore } from "@/store/demo-store"
import { useSession } from "@/store/session"
import { IS_LIVE } from "@/lib/mode"
import { PERSONAS, Persona } from "@/lib/demo-types"
import { Badge } from "@/components/ui/badge"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"

const NAV_ITEMS = [
  { path: "/dashboard", label: "Dashboard", icon: LayoutDashboard, page: "dashboard" },
  { path: "/missed-calls", label: "Missed Calls", icon: PhoneMissed, page: "missed-calls" },
  { path: "/conversations", label: "Conversations", icon: MessageSquare, page: "conversations" },
  { path: "/appointments", label: "Appointments", icon: CalendarDays, page: "appointments" },
  { path: "/reports", label: "Reports", icon: FileBarChart, page: "reports" },
  { path: "/settings", label: "Settings", icon: Settings, page: "settings" },
]

interface AppSidebarProps {
  persona: Persona
  onPersonaChange: (p: Persona) => void
}

export function AppSidebar({ persona, onPersonaChange }: AppSidebarProps) {
  const location = useLocation()
  const { leads, settings } = useDemoStore()
  const logout = useSession(s => s.logout)
  const needsStaffCount = leads.filter(l => l.status === "needs-staff").length
  const unansweredCount = leads.filter(l => l.status === "contacted" && l.conversation.length <= 1).length

  const allowedPages = persona.allowedPages

  const [isSheetOpen, setIsSheetOpen] = useState(false)

  const nav = (
    <nav className="flex flex-col gap-1 px-3">
      {NAV_ITEMS.filter(item => allowedPages.includes(item.page)).map(item => {
        const active = location.pathname === item.path || location.pathname.startsWith(item.path + "/")
        const Icon = item.icon
        return (
          <Link
            key={item.path}
            to={item.path}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
            onClick={() => setIsSheetOpen(false)}
            aria-current={active ? "page" : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="flex-1">{item.label}</span>
            {item.page === "missed-calls" && needsStaffCount > 0 && (
              <Badge variant="destructive" className="h-5 min-w-[20px] justify-center px-1 text-[10px]">
                {needsStaffCount}
              </Badge>
            )}
            {item.page === "conversations" && unansweredCount > 0 && (
              <Badge variant="secondary" className="h-5 min-w-[20px] justify-center px-1 text-[10px]">
                {unansweredCount}
              </Badge>
            )}
          </Link>
        )
      })}
    </nav>
  )

  const userCard = (
    <div className="px-3">
      <div className="flex items-center gap-3 rounded-lg border bg-background p-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
          {persona.avatar}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium">{persona.name}</p>
          <p className="text-[10px] capitalize text-muted-foreground">{persona.role}</p>
        </div>
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Sign out" onClick={() => void logout()}>
          <LogOut className="h-4 w-4" />
        </Button>
      </div>
    </div>
  )

  const personaSelector = IS_LIVE ? userCard : (
    <div className="px-3">
      <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        Viewing as
      </p>
      <Select value={persona.id} onValueChange={(id) => {
        const p = PERSONAS.find(x => x.id === id)
        if (p) onPersonaChange(p)
      }}>
        <SelectTrigger className="w-full h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {PERSONAS.map(p => (
            <SelectItem key={p.id} value={p.id}>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                  {p.avatar}
                </span>
                <div>
                  <p className="text-xs font-medium">{p.name}</p>
                  <p className="text-[10px] text-muted-foreground capitalize">{p.role}</p>
                </div>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const brand = (
    <div className="flex items-center gap-3 px-4 py-5">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary">
        <Phone className="h-4 w-4 text-primary-foreground" />
      </div>
      <div>
        <p className="font-display text-sm font-bold text-foreground">{IS_LIVE ? settings.practiceName : "Call now"}</p>
        <p className="text-[10px] text-muted-foreground">{IS_LIVE ? "Call now · Missed Call Recovery" : "Missed Call Recovery"}</p>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r bg-card h-screen sticky top-0">
        {brand}
        <Separator />
        <div className="py-3">{personaSelector}</div>
        <Separator />
        <div className="flex-1 overflow-y-auto py-3">{nav}</div>
        <Separator />
        {!IS_LIVE && (
          <div className="p-4">
            <p className="text-[10px] text-muted-foreground leading-relaxed">
              Demo Mode: All data is simulated. No real patients, calls, or appointments.
            </p>
          </div>
        )}
      </aside>

      {/* Mobile header + sheet */}
      <div className="lg:hidden sticky top-0 z-40 border-b bg-card px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Phone className="h-3.5 w-3.5 text-primary-foreground" />
            </div>
            <div>
              <p className="font-display text-sm font-bold">{IS_LIVE ? settings.practiceName : "Call now"}</p>
              <p className="text-[10px] text-muted-foreground">Missed Call Recovery</p>
            </div>
          </div>
          <Sheet open={isSheetOpen} onOpenChange={(open) => {
            setIsSheetOpen(open)
          }}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="h-dvh w-72 overflow-y-auto p-0">
              {brand}
              <Separator />
              <div className="py-3">{personaSelector}</div>
              <Separator />
              <div className="py-3">{nav}</div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </>
  )
}
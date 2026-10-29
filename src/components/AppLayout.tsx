import { useEffect, useState } from "react"
import { Outlet, Navigate, useLocation } from "react-router-dom"
import { AppSidebar } from "./AppSidebar"
import { DemoBanner } from "./DemoBanner"
import { LiveCallOverlay } from "./LiveCallOverlay"
import { PERSONAS, Persona, personaFromUser } from "@/lib/demo-types"
import { IS_LIVE } from "@/lib/mode"
import { UNAUTHORIZED_EVENT } from "@/lib/api"
import { useDemoStore } from "@/store/demo-store"
import { useSession } from "@/store/session"

const POLL_MS = 5000

export function AppLayout() {
  const location = useLocation()
  const { user, status, load, expire } = useSession()
  const sync = useDemoStore(s => s.sync)
  const loaded = useDemoStore(s => s.loaded)
  const [demoPersona, setDemoPersona] = useState<Persona>(PERSONAS[0]) // demo: switchable

  // Live mode: find out who is signed in, then keep the data fresh.
  useEffect(() => {
    if (!IS_LIVE) return
    void load()
    const onExpired = () => expire()
    window.addEventListener(UNAUTHORIZED_EVENT, onExpired)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onExpired)
  }, [load, expire])

  useEffect(() => {
    if (!IS_LIVE || status !== "authed") return
    void sync(true)
    const tick = () => { if (document.visibilityState === "visible") void sync() }
    const timer = setInterval(tick, POLL_MS)
    document.addEventListener("visibilitychange", tick)
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick) }
  }, [status, sync])

  if (IS_LIVE) {
    if (status === "loading") return <FullScreenMessage text="Loading…" />
    if (status === "anon" || !user) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  const persona: Persona = IS_LIVE ? personaFromUser(user!) : demoPersona

  // Extract the current page slug from the path (e.g. /dashboard → "dashboard")
  const pageSlug = location.pathname.replace(/^\//, "").split("/")[0] || "dashboard"

  // Role-gating: send people to the first page their role may use.
  if (!persona.allowedPages.includes(pageSlug)) {
    return <Navigate to={`/${persona.allowedPages[0]}`} replace />
  }

  if (IS_LIVE && !loaded) return <FullScreenMessage text="Loading your practice…" />

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-background lg:flex-row">
      <AppSidebar persona={persona} onPersonaChange={setDemoPersona} />
      <div className="flex-1 flex flex-col min-w-0">
        <DemoBanner />
        <main className="flex-1 overflow-y-auto min-w-0">
          <Outlet context={{ persona }} />
        </main>
      </div>
      <LiveCallOverlay />
    </div>
  )
}

function FullScreenMessage({ text }: { text: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  )
}

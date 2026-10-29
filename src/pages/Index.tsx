import { Link } from "react-router-dom"
import { PhoneMissed, MessageSquare, CalendarCheck, BarChart3, ArrowRight, Phone, Shield, Clock, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"

const FEATURES = [
  {
    icon: PhoneMissed,
    title: "Detect Missed Calls",
    desc: "Instantly capture every call your front desk can't answer — no lead slips through.",
    color: "text-urgent",
    bg: "bg-urgent/10",
  },
  {
    icon: MessageSquare,
    title: "AI SMS Assistant",
    desc: "A friendly virtual assistant texts the caller within 5 seconds and starts a natural conversation.",
    color: "text-primary",
    bg: "bg-primary/10",
  },
  {
    icon: CalendarCheck,
    title: "Book Appointments",
    desc: "The assistant offers real availability and books 60-minute consultations directly via SMS.",
    color: "text-success",
    bg: "bg-success/10",
  },
  {
    icon: BarChart3,
    title: "Track Revenue",
    desc: "See recovered leads, bookings, conversion rates, and estimated revenue in one dashboard.",
    color: "text-info",
    bg: "bg-info/10",
  },
]

const STEPS = [
  { num: "1", title: "Patient calls", desc: "Your practice phone rings during a busy moment or after hours." },
  { num: "2", title: "Call goes unanswered", desc: "The call is missed or disconnected — a potential lost patient." },
  { num: "3", title: "SMS sent in 5s", desc: "The system immediately texts the caller and starts an AI conversation." },
  { num: "4", title: "Appointment booked", desc: "The assistant offers available slots and books the consultation." },
]

export default function Index() {
  return (
    <div className="min-h-screen" style={{ background: "var(--gradient-hero)" }}>
      {/* Nav */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div data-app-icon className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary">
            <Phone className="h-4 w-4 text-primary-foreground" />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-foreground">Call now</p>
            <p className="text-[10px] text-muted-foreground">Missed Call Recovery</p>
          </div>
        </div>
        <span className="demo-chip">Interactive Demo</span>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-12 md:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight text-foreground md:text-5xl animate-fade-up">
            Every missed call is a{" "}
            <span className="text-primary">missed patient</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-muted-foreground animate-fade-up" style={{ animationDelay: "0.15s" }}>
            See how Lake Baldwin Dental recovers lost leads with instant SMS follow-up, an AI booking assistant, and real-time revenue tracking.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center animate-fade-up" style={{ animationDelay: "0.3s" }}>
            <Button asChild size="lg" className="gap-2 px-8">
              <Link to="/dashboard">
                Try the Live Demo <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="gap-2">
              <Link to="/missed-calls">
                <PhoneMissed className="h-4 w-4" /> Simulate a Call
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <h2 className="mb-8 text-center font-display text-2xl font-bold text-foreground">How it works</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 stagger-children">
          {STEPS.map((s) => (
            <div key={s.num} className="card-lift rounded-xl border bg-card p-5 text-center">
              <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground font-display font-bold">
                {s.num}
              </div>
              <h3 className="font-display text-sm font-semibold text-foreground">{s.title}</h3>
              <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="grid gap-4 sm:grid-cols-2 stagger-children">
          {FEATURES.map((f) => (
            <div key={f.title} className="card-lift flex gap-4 rounded-xl border bg-card p-6">
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${f.bg}`}>
                <f.icon className={`h-5 w-5 ${f.color}`} />
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-foreground">{f.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Trust signals */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="rounded-xl border bg-card p-6">
          <div className="grid gap-4 text-center sm:grid-cols-3">
            <div className="flex flex-col items-center gap-1.5">
              <Zap className="h-5 w-5 text-primary" />
              <p className="text-xs font-semibold text-foreground">5-second SMS response</p>
              <p className="text-[10px] text-muted-foreground">Instant lead engagement</p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <Clock className="h-5 w-5 text-primary" />
              <p className="text-xs font-semibold text-foreground">24/7 availability</p>
              <p className="text-[10px] text-muted-foreground">Never miss an after-hours call</p>
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <Shield className="h-5 w-5 text-primary" />
              <p className="text-xs font-semibold text-foreground">Privacy-first design</p>
              <p className="text-[10px] text-muted-foreground">No medical data collected</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t bg-card/50 px-6 py-6 text-center">
        <p className="text-[11px] text-muted-foreground">
          Lake Baldwin Dental · 950 Lake Baldwin Lane, Orlando, FL 32814 · (407) 515-8500
        </p>
        <p className="mt-1 text-[10px] text-muted-foreground">
          This is a simulated demo. No real patient data, phone systems, or calendars are connected.
          This demo does not process real patient data and is not a substitute for a HIPAA-compliant production system.
        </p>
      </footer>
    </div>
  )
}
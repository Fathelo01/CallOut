import { useEffect, useState } from "react"
import { useDemoStore } from "@/store/demo-store"
import { IS_LIVE } from "@/lib/mode"
import { api } from "@/lib/api"
import { useSession } from "@/store/session"
import { DAY_NAMES } from "@/lib/demo-types"
import { toast } from "@/components/ui/sonner"
import {
  Clock, DollarSign, MessageSquare,
  AlertTriangle, Bell, Link2, Palette, Shield, Copy, CheckCircle2, CircleDashed, UserRound,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Separator } from "@/components/ui/separator"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const INTEGRATIONS = [
  {
    id: "phone",
    name: "Phone System",
    description: "Simulated VoIP integration for call detection",
    icon: "📞",
    connected: false,
  },
  {
    id: "sms",
    name: "SMS Provider",
    description: "Simulated SMS delivery service",
    icon: "💬",
    connected: false,
  },
  {
    id: "calendar",
    name: "Calendar",
    description: "Simulated appointment scheduling calendar",
    icon: "📅",
    connected: false,
  },
  {
    id: "scheduling",
    name: "Dental Scheduling Software",
    description: "Simulated practice management integration",
    icon: "🦷",
    connected: false,
  },
]

const TIMEZONES: Array<[string, string]> = [
  ["America/New_York", "Eastern (New York)"],
  ["America/Chicago", "Central (Chicago)"],
  ["America/Denver", "Mountain (Denver)"],
  ["America/Phoenix", "Mountain, no DST (Phoenix)"],
  ["America/Los_Angeles", "Pacific (Los Angeles)"],
  ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
]

const pad2 = (n: number) => String(n).padStart(2, "0")
const toTime = (h: number, m: number) => `${pad2(h)}:${pad2(m)}`
function fromTime(v: string): [number, number] | null {
  const m = /^(\d{2}):(\d{2})$/.exec(v)
  return m ? [Number(m[1]), Number(m[2])] : null
}

interface ConnectionStatus {
  twilioConfigured: boolean
  smsNumber: string | null
  messagingService: boolean
  frontDeskConfigured: boolean
  staffAlertConfigured: boolean
  webhooks: { voice: string; sms: string }
}

function ProfileCard() {
  const user = useSession(s => s.user)
  const rename = useSession(s => s.rename)
  const [name, setName] = useState(user?.name ?? "")
  const [busy, setBusy] = useState(false)
  const unchanged = name.trim() === (user?.name ?? "")

  async function save() {
    setBusy(true)
    try {
      await rename(name)
      toast.success("Name updated.")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update your name")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><UserRound className="h-4 w-4" /> Your name</CardTitle>
        <CardDescription>Shown in the sidebar and on appointments you approve. For example "Dr. Smith".</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={e => { e.preventDefault(); if (!unchanged && name.trim()) void save() }} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="space-y-1 sm:max-w-xs sm:flex-1">
            <Label htmlFor="profile-name" className="text-xs">Name</Label>
            <Input id="profile-name" value={name} maxLength={80} onChange={e => setName(e.target.value)} className="text-base md:text-sm" />
          </div>
          <Button type="submit" disabled={busy || unchanged || !name.trim()}>{busy ? "Saving…" : "Save name"}</Button>
        </form>
      </CardContent>
    </Card>
  )
}

function ConnectionCard() {
  const [status, setStatus] = useState<ConnectionStatus | null>(null)
  useEffect(() => {
    api<ConnectionStatus>("GET", "/api/status").then(setStatus).catch(() => setStatus(null))
  }, [])

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text)
    toast.success("Copied")
  }
  const Row = ({ ok, label, detail }: { ok: boolean; label: string; detail: string }) => (
    <div className="flex items-start gap-2 text-xs">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
      <div><p className="font-medium text-foreground">{label}</p><p className="text-muted-foreground">{detail}</p></div>
    </div>
  )

  return (
    <Card className="animate-fade-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm"><Link2 className="h-4 w-4" /> Phone &amp; Text Connection</CardTitle>
        <CardDescription>Twilio is what places the texts and watches for missed calls. Credentials are stored as secrets on the server, never in this page.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!status ? (
          <p className="text-xs text-muted-foreground">Loading connection status…</p>
        ) : (
          <>
            <div className="space-y-3">
              <Row ok={status.twilioConfigured} label="Twilio account"
                detail={status.twilioConfigured ? `Texts are sent from ${status.messagingService ? "your messaging service" : status.smsNumber}.` : "Not connected yet — texts are only logged (dry run). Add the Twilio secrets, see docs/SETUP.md."} />
              <Row ok={status.frontDeskConfigured} label="Front-desk line"
                detail={status.frontDeskConfigured ? "Calls ring the office first; a text goes out if nobody answers." : "Not set — every call that reaches Twilio is treated as missed (use with 'forward when no answer')."} />
              <Row ok={status.staffAlertConfigured} label="Staff text alerts"
                detail={status.staffAlertConfigured ? "A mobile number is alerted about new leads and urgent messages." : "Optional — set a mobile number to get alerts by text."} />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">Paste these into your Twilio number's settings</p>
              {([["When a call comes in (Voice webhook, HTTP POST)", status.webhooks.voice], ["When a message comes in (Messaging webhook, HTTP POST)", status.webhooks.sms]] as const).map(([label, url]) => (
                <div key={url} className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">{label}</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={url} className="font-mono text-xs" />
                    <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Copy" onClick={() => copy(url)}><Copy className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <div className="rounded-lg bg-muted p-3">
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            <Shield className="mr-1 inline h-3 w-3" />
            Calendar and practice-management software (Dentrix, Eaglesoft, Open Dental…) are not connected yet. Appointments live in this app and staff confirm each one.
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

export default function Settings() {
  const { settings, updateSettings } = useDemoStore()
  const [localSettings, setLocalSettings] = useState(settings)

  const handleSave = () => {
    updateSettings(localSettings)
    toast.success("Settings saved.")
  }

  const update = <K extends keyof typeof localSettings>(key: K, value: typeof localSettings[K]) => {
    setLocalSettings(prev => ({ ...prev, [key]: value }))
  }

  const setHours = (day: number, value: [number, number, number, number] | null) => {
    setLocalSettings(prev => ({ ...prev, officeHours: { ...prev.officeHours, [day]: value } }))
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-4xl mx-auto">
      <div className="animate-fade-up">
        <h1 className="font-display text-2xl font-bold text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground">{IS_LIVE ? "Your practice, hours, messages and phone connection" : "Configure the demo simulation"}</p>
      </div>

      {IS_LIVE && <ProfileCard />}

      {/* Practice */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Palette className="h-4 w-4" /> {IS_LIVE ? "Practice" : "Practice Branding"}</CardTitle>
          <CardDescription>
            {IS_LIVE
              ? "Used in texts to patients (the {practice} placeholder) and for appointment times."
              : "Demo branding — not connected to a real practice."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">Practice name</Label>
              <Input value={localSettings.practiceName} onChange={(e) => update("practiceName", e.target.value)} disabled={!IS_LIVE} className={IS_LIVE ? "text-base md:text-sm" : "bg-muted"} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Office phone</Label>
              <Input value={localSettings.practicePhone} onChange={(e) => update("practicePhone", e.target.value)} disabled={!IS_LIVE} className={IS_LIVE ? "text-base md:text-sm" : "bg-muted"} />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Address</Label>
            <Input value={localSettings.practiceAddress} onChange={(e) => update("practiceAddress", e.target.value)} disabled={!IS_LIVE} className={IS_LIVE ? "text-base md:text-sm" : "bg-muted"} />
          </div>
          {IS_LIVE ? (
            <div className="space-y-1">
              <Label className="text-xs">Time zone</Label>
              <Select value={localSettings.timezone} onValueChange={(v) => update("timezone", v)}>
                <SelectTrigger className="sm:max-w-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TIMEZONES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <Badge className="bg-warning/10 text-warning border-0 text-[10px]">Demo Branding</Badge>
          )}
        </CardContent>
      </Card>

      {/* Office hours */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Clock className="h-4 w-4" /> Office Hours</CardTitle>
          <CardDescription>The assistant only offers appointment times inside these hours.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {[1, 2, 3, 4, 5, 6, 0].map(day => {
            const hours = localSettings.officeHours[day]
            return (
              <div key={day} className="flex flex-wrap items-center gap-3">
                <span className="w-10 text-sm font-medium">{DAY_NAMES[day]}</span>
                <Switch
                  checked={!!hours}
                  aria-label={`${DAY_NAMES[day]} open`}
                  onCheckedChange={(open) => setHours(day, open ? [8, 0, 17, 0] : null)}
                />
                {hours ? (
                  <div className="flex items-center gap-2">
                    <Input type="time" value={toTime(hours[0], hours[1])} className="h-9 w-32 text-base md:text-sm"
                      onChange={(e) => { const t = fromTime(e.target.value); if (t) setHours(day, [t[0], t[1], hours[2], hours[3]]) }} />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input type="time" value={toTime(hours[2], hours[3])} className="h-9 w-32 text-base md:text-sm"
                      onChange={(e) => { const t = fromTime(e.target.value); if (t) setHours(day, [hours[0], hours[1], t[0], t[1]]) }} />
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Closed</span>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      {/* Appointment Settings */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Clock className="h-4 w-4" /> Appointment Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-xs">Duration (minutes)</Label>
              <Select
                value={String(localSettings.appointmentDurationMin)}
                onValueChange={(v) => update("appointmentDurationMin", parseInt(v))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">60 minutes</SelectItem>
                  <SelectItem value="90">90 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Buffer (minutes)</Label>
              <Select
                value={String(localSettings.appointmentBufferMin)}
                onValueChange={(v) => update("appointmentBufferMin", parseInt(v))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">No buffer</SelectItem>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Estimated Value */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><DollarSign className="h-4 w-4" /> Estimated Appointment Value</CardTitle>
          <CardDescription>Used for estimated revenue calculations on the dashboard.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">$</span>
            <Input
              type="number"
              value={localSettings.estimatedAppointmentValue}
              onChange={(e) => update("estimatedAppointmentValue", parseInt(e.target.value) || 0)}
              className="max-w-[120px]"
              min={0}
            />
            <span className="text-xs text-muted-foreground">per appointment</span>
          </div>
        </CardContent>
      </Card>

      {/* SMS Template */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><MessageSquare className="h-4 w-4" /> SMS Template</CardTitle>
          <CardDescription>The initial message sent after a missed call.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea
            value={localSettings.smsTemplate}
            onChange={(e) => update("smsTemplate", e.target.value)}
            rows={3}
            className="text-base md:text-sm"
          />
          <p className="text-[10px] text-muted-foreground">
            {IS_LIVE
              ? "Sent automatically right after a missed call. Keep \"Reply STOP to opt out\" in it (required for business texting). {practice} is replaced with your practice name."
              : "This template is sent automatically within 5 seconds of a missed call."}
          </p>
        </CardContent>
      </Card>

      {/* Follow-up Timing */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Clock className="h-4 w-4" /> Follow-up Timing</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">24-hour follow-up</p>
              <p className="text-xs text-muted-foreground">Send a follow-up if no response after 24 hours</p>
            </div>
            <Switch
              checked={localSettings.followUp24hEnabled}
              onCheckedChange={(v) => update("followUp24hEnabled", v)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">72-hour follow-up</p>
              <p className="text-xs text-muted-foreground">Send a second follow-up if still no response</p>
            </div>
            <Switch
              checked={localSettings.followUp72hEnabled}
              onCheckedChange={(v) => update("followUp72hEnabled", v)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Emergency Message */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4" /> Emergency Response</CardTitle>
          <CardDescription>Sent when a conversation mentions urgent symptoms.</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            value={localSettings.emergencyMessage}
            onChange={(e) => update("emergencyMessage", e.target.value)}
            rows={3}
            className="text-base md:text-sm"
          />
        </CardContent>
      </Card>

      {/* Staff Notifications */}
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Bell className="h-4 w-4" /> Staff Notifications</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">New lead alerts</p>
              <p className="text-xs text-muted-foreground">Notify staff when a new lead is created</p>
            </div>
            <Switch
              checked={localSettings.staffNotifyOnNewLead}
              onCheckedChange={(v) => update("staffNotifyOnNewLead", v)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Booking alerts</p>
              <p className="text-xs text-muted-foreground">Notify staff when an appointment is booked</p>
            </div>
            <Switch
              checked={localSettings.staffNotifyOnBooking}
              onCheckedChange={(v) => update("staffNotifyOnBooking", v)}
            />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Urgent alerts</p>
              <p className="text-xs text-muted-foreground">Notify staff immediately for urgent conversations</p>
            </div>
            <Switch
              checked={localSettings.staffNotifyOnUrgent}
              onCheckedChange={(v) => update("staffNotifyOnUrgent", v)}
            />
          </div>
        </CardContent>
      </Card>

      {IS_LIVE ? <ConnectionCard /> : (
      <Card className="animate-fade-up">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm"><Link2 className="h-4 w-4" /> Simulated Integrations</CardTitle>
          <CardDescription>Connection cards for demo purposes only.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {INTEGRATIONS.map(integration => (
              <div key={integration.id} className="rounded-lg border border-border p-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{integration.icon}</span>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{integration.name}</p>
                    <p className="text-xs text-muted-foreground">{integration.description}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <Badge className="bg-muted text-muted-foreground border-0 text-[10px]">
                    Simulation only — not connected
                  </Badge>
                  <Button variant="outline" size="sm" className="h-7 text-xs" disabled>
                    Connect
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg bg-muted p-3">
            <p className="text-[10px] text-muted-foreground leading-relaxed">
              <Shield className="mr-1 inline h-3 w-3" />
              <strong>Simulation only — not connected to a live system.</strong> This demo does not process real patient data and is not a substitute for a HIPAA-compliant production system.
            </p>
          </div>
        </CardContent>
      </Card>
      )}

      {/* Privacy & Safety */}
      {IS_LIVE ? (
        <Card className="animate-fade-up">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm"><Shield className="h-4 w-4" /> Privacy &amp; Safety</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>The assistant collects only a name, the reason for the visit, whether the person has insurance, and a preferred time. It never asks for medical history, insurance numbers, SSNs or card numbers — staff should not ask for them by text either.</p>
            <p>Anyone who texts STOP (or similar) is never messaged again. Emergency wording hands the conversation to staff and tells the person to call 911. Every staff action is recorded in an audit log.</p>
            <p>Before using this with real patients, make sure your Twilio account, hosting and policies meet your HIPAA obligations (for example a signed BAA with each vendor that handles patient information).</p>
          </CardContent>
        </Card>
      ) : (
      <Card className="animate-fade-up border-warning/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm text-warning"><Shield className="h-4 w-4" /> Privacy & Safety</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-muted-foreground">
          <p>This demo does <strong>not</strong> collect:</p>
          <ul className="list-disc list-inside space-y-1 ml-2">
            <li>Medical history or diagnoses</li>
            <li>Treatment details</li>
            <li>Insurance policy numbers</li>
            <li>Social Security numbers</li>
            <li>Payment card numbers</li>
          </ul>
          <p className="mt-3">Only basic lead information (name, phone, reason for visit, preferred time) is collected. SMS opt-out is honored for STOP, unsubscribe, cancel, and similar requests.</p>
        </CardContent>
      </Card>
      )}

      {/* Save */}
      <div className="flex justify-end gap-3 pb-8">
        <Button className="w-full sm:w-auto" onClick={handleSave}>Save Settings</Button>
      </div>
    </div>
  )
}
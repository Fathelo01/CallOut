// ── Appointment slot engine ──────────────────────────────────────────────────
// Generates available slots (default 60 min + 15 min buffer) inside the
// practice's office hours. Pure functions, shared by the browser and the Worker.
//
// "Practice time": the server runs in UTC, so wall-clock values must come from
// practiceNow(timezone) — a Date whose *local* fields (getHours() etc.) equal
// the practice's wall clock. All the helpers below use local fields on purpose.

import { OFFICE_HOURS } from "./demo-types"

export type OfficeHours = Record<number, [number, number, number, number] | null>

export interface BookedSlot {
  date: string
  time: string
  durationMin?: number
}

function pad(n: number) { return String(n).padStart(2, "0") }

export const DEFAULT_TIMEZONE = "America/New_York"

/** A Date whose local fields show the wall-clock time in `timezone`. */
export function practiceNow(timezone: string = DEFAULT_TIMEZONE, at: Date = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit",
  }).formatToParts(at)
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0)
  return new Date(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"))
}

export function formatTime12(h: number, m: number): string {
  const period = h >= 12 ? "PM" : "AM"
  const hr = h % 12 === 0 ? 12 : h % 12
  return `${hr}:${pad(m)} ${period}`
}

/** "09:15" → "9:15 AM" */
export function formatTimeString(time: string): string {
  const [h, m] = time.split(":").map(Number)
  return formatTime12(h, m)
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso + "T12:00:00")
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function formatDateFull(iso: string): string {
  const d = new Date(iso + "T12:00:00")
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })
}

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Check if a given (practice-local) date/time falls inside office hours. */
export function isWithinOfficeHours(date: Date, officeHours: OfficeHours = OFFICE_HOURS): boolean {
  const hours = officeHours[date.getDay()]
  if (!hours) return false
  const [oh, om, ch, cm] = hours
  const mins = date.getHours() * 60 + date.getMinutes()
  return mins >= oh * 60 + om && mins < ch * 60 + cm
}

/** Get the next business day that has office hours. */
export function nextOpenDay(from: Date, officeHours: OfficeHours = OFFICE_HOURS): Date {
  const d = new Date(from)
  d.setDate(d.getDate() + 1)
  d.setHours(0, 0, 0, 0)
  for (let i = 0; i < 14 && !officeHours[d.getDay()]; i++) d.setDate(d.getDate() + 1)
  return d
}

export interface Slot {
  date: string
  time: string
  label: string
  available: boolean
  reason?: string
}

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number)
  return h * 60 + m
}

/**
 * Generate slots for a given date. A slot is "available" if it is inside office
 * hours, not too soon (today), and does not overlap an existing booking
 * (each booking blocks its duration plus the buffer).
 */
export function getSlotsForDate(
  dateISO: string,
  bookedSlots: BookedSlot[],
  durationMin: number = 60,
  bufferMin: number = 15,
  now: Date = practiceNow(),
  officeHours: OfficeHours = OFFICE_HOURS,
): Slot[] {
  const d = new Date(dateISO + "T12:00:00")
  const hours = officeHours[d.getDay()]
  if (!hours) return []

  const [oh, om, ch, cm] = hours
  const openMins = oh * 60 + om
  const closeMins = ch * 60 + cm
  const step = durationMin + bufferMin
  const isToday = toISODate(now) === dateISO
  const nowMins = now.getHours() * 60 + now.getMinutes()

  const sameDay = bookedSlots.filter(b => b.date === dateISO)
  const slots: Slot[] = []

  for (let start = openMins; start + durationMin <= closeMins; start += step) {
    const sh = Math.floor(start / 60)
    const sm = start % 60
    const timeStr = `${pad(sh)}:${pad(sm)}`

    let available = true
    let reason: string | undefined

    const blocked = sameDay.some(b => {
      const bStart = toMinutes(b.time)
      const bEnd = bStart + (b.durationMin ?? durationMin) + bufferMin
      return start < bEnd && bStart < start + durationMin + bufferMin
    })

    if (blocked) {
      available = false
      reason = "Booked"
    } else if (isToday && start <= nowMins + 30) {
      available = false
      reason = "Too soon"
    }

    slots.push({ date: dateISO, time: timeStr, label: formatTime12(sh, sm), available, reason })
  }
  return slots
}

/** The next `count` days (starting at `from`) that have office hours. */
export function getOpenDays(from: Date, count: number, officeHours: OfficeHours = OFFICE_HOURS): string[] {
  const days: string[] = []
  const d = new Date(from)
  d.setHours(0, 0, 0, 0)
  let guard = 0
  while (days.length < count && guard++ < 60) {
    if (officeHours[d.getDay()]) days.push(toISODate(d))
    d.setDate(d.getDate() + 1)
  }
  return days
}

/** First available slot over the next few open days, skipping `exclude`d ones. */
export function firstAvailableSlot(
  bookedSlots: BookedSlot[],
  durationMin: number = 60,
  bufferMin: number = 15,
  now: Date = practiceNow(),
  officeHours: OfficeHours = OFFICE_HOURS,
  exclude: Array<{ date: string; time: string }> = [],
): Slot | null {
  const days = getOpenDays(now, 7, officeHours)
  for (const dateISO of days) {
    const slots = getSlotsForDate(dateISO, bookedSlots, durationMin, bufferMin, now, officeHours)
    const open = slots.find(s => s.available && !exclude.some(e => e.date === s.date && e.time === s.time))
    if (open) return open
  }
  return null
}

/** Is this exact slot still free? Used before saving a booking. */
export function isSlotAvailable(
  date: string,
  time: string,
  bookedSlots: BookedSlot[],
  durationMin: number,
  bufferMin: number,
  now: Date = practiceNow(),
  officeHours: OfficeHours = OFFICE_HOURS,
): boolean {
  return getSlotsForDate(date, bookedSlots, durationMin, bufferMin, now, officeHours)
    .some(s => s.time === time && s.available)
}

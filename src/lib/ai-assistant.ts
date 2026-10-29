// ── Rule-based SMS assistant ─────────────────────────────────────────────────
// A scripted, keyword-driven assistant — NOT an LLM. Used by the browser demo
// and by the Worker for real conversations, so it is a pure function:
//
//   generateReply({ state, text, ... }) → { reply, nextState, ...flags }
//
// Where the conversation is lives in an explicit `ConvState` stored per lead,
// instead of being guessed from earlier message text. Only the *caller's*
// words are scanned for opt-out and emergency wording.

import {
  ConvState, DemoMessage, LeadStatus, OfferedSlot, Service, SERVICE_LABELS, OFFICE_HOURS,
} from "./demo-types"
import {
  BookedSlot, OfficeHours, Slot, firstAvailableSlot, formatDateFull, formatDateShort, practiceNow,
} from "./slot-engine"

let msgId = 0
function nextId() { return `msg-${Date.now().toString(36)}-${++msgId}-${Math.random().toString(36).slice(2, 6)}` }

export const EMERGENCY_KEYWORDS = [
  "bleeding", "bleed", "severe pain", "can't breathe", "cant breathe",
  "trouble breathing", "swelling", "swollen", "unconscious", "choking",
  "jaw broken", "broken jaw", "knocked out", "tooth knocked",
  "emergency", "urgent", "911", "ambulance", "hospital",
]

/**
 * Opt-out: a message that is *only* a stop word ("STOP", "cancel"), or that
 * contains an explicit phrase. Single words inside longer sentences do not
 * count ("cancel my cleaning" is not an opt-out). Twilio also enforces its own
 * STOP keywords at the carrier level.
 */
export const OPT_OUT_WORDS = ["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "revoke", "optout"]
export const OPT_OUT_PHRASES = [
  "opt out", "opt me out", "don't text", "dont text", "do not text", "stop texting",
  "stop messaging", "no more texts", "no more messages", "remove me", "take me off",
]

const YES_KEYWORDS = ["yes", "yeah", "yep", "sure", "ok", "okay", "y", "please", "definitely", "yes please", "sounds good", "works"]
const NO_KEYWORDS = ["no", "nope", "nah", "n", "not really", "don't", "dont", "no thanks"]

const SERVICE_KEYWORDS: Record<Service, string[]> = {
  cleaning: ["cleaning", "clean", "hygiene", "polish"],
  checkup: ["checkup", "check up", "exam", "examination", "check-up"],
  whitening: ["whitening", "whiten", "brighten", "bleach"],
  "orthodontic-consult": ["orthodont", "braces", "invisalign", "aligner", "straighten"],
  "cosmetic-consult": ["cosmetic", "veneer", "smile", "aesthetic", "makeover"],
  emergency: ["emergency", "urgent", "pain", "hurt", "ache", "broken", "chipped", "cracked"],
}

const DEFAULT_EMERGENCY_MESSAGE =
  "If you're experiencing severe bleeding, trouble breathing, or a life-threatening emergency, call 911. For other urgent dental concerns, our team will contact you as soon as possible."

export const INITIAL_STATE: ConvState = { stage: "greeted" }

function words(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").split(/\s+/).filter(Boolean)
}

function hasPhrase(text: string, phrase: string): boolean {
  const t = " " + words(text).join(" ") + " "
  return t.includes(" " + phrase.toLowerCase() + " ")
}

export function containsEmergency(text: string): boolean {
  const lower = text.toLowerCase()
  return EMERGENCY_KEYWORDS.some(k => lower.includes(k))
}

export function containsOptOut(text: string): boolean {
  const w = words(text)
  if (w.length === 1 && OPT_OUT_WORDS.includes(w[0])) return true
  return OPT_OUT_PHRASES.some(p => hasPhrase(text, p))
}

function containsYes(text: string): boolean {
  const w = words(text)
  if (w.length === 0) return false
  return YES_KEYWORDS.some(k => hasPhrase(text, k)) && !containsNo(text)
}

function containsNo(text: string): boolean {
  return NO_KEYWORDS.some(k => hasPhrase(text, k))
}

export function detectService(text: string): Service | null {
  const lower = text.toLowerCase()
  for (const [service, keywords] of Object.entries(SERVICE_KEYWORDS)) {
    if (keywords.some(k => lower.includes(k))) return service as Service
  }
  return null
}

/** Pull a plausible name out of "my name is Sam Lee" / "I'm Sam" / "Sam Lee". */
export function extractName(text: string): string | null {
  const cleaned = text
    .trim()
    .replace(/^(hi|hello|hey)[,!\s]+/i, "")
    .replace(/^(my name is|my name's|this is|it's|its|i am|i'm|im|name is|call me)\s+/i, "")
    .replace(/[.!]+$/, "")
    .trim()
  if (cleaned.length < 2 || cleaned.length > 60) return null
  if (/\d/.test(cleaned)) return null
  if (cleaned.split(/\s+/).length > 5) return null
  return cleaned.replace(/\b\w/g, c => c.toUpperCase())
}

export interface AssistantContext {
  bookedSlots: BookedSlot[]
  durationMin?: number
  bufferMin?: number
  officeHours?: OfficeHours
  /** Practice wall clock (see practiceNow). */
  now?: Date
  practiceName?: string
  practicePhone?: string
  emergencyMessage?: string
}

export interface AssistantInput extends AssistantContext {
  state: ConvState
  /** The caller's latest message. */
  text: string
}

export interface AssistantResult {
  reply: string | null
  nextState: ConvState
  newStatus?: LeadStatus
  /** Slot to book now (patient said yes). */
  bookedSlot?: OfferedSlot
  urgent?: boolean
  optedOut?: boolean
  needsStaff?: boolean
}

function slotLabelLong(slot: { date: string; label: string }): string {
  return `${formatDateFull(slot.date).replace(/, \d{4}$/, "")} at ${slot.label}`
}

function toOffered(slot: Slot): OfferedSlot {
  return { date: slot.date, time: slot.time, label: slot.label }
}

function callUs(phone?: string): string {
  return phone ? ` You can also call us at ${phone}.` : ""
}

/**
 * Work out the assistant's next reply from the stored state and the caller's
 * latest message. Returns `reply: null` when a human has the conversation.
 */
export function generateReply(input: AssistantInput): AssistantResult {
  const { state, text } = input
  const practice = input.practiceName || "our office"
  const phone = input.practicePhone
  const durationMin = input.durationMin ?? 60
  const bufferMin = input.bufferMin ?? 15
  const officeHours = input.officeHours ?? OFFICE_HOURS
  const now = input.now ?? practiceNow()
  const stay = (patch: Partial<ConvState> = {}): ConvState => ({ ...state, ...patch })

  // A human has the conversation (or it was an emergency): stay quiet.
  if (state.stage === "needs_staff" || state.stage === "urgent" || state.stage === "opted_out") {
    return { reply: null, nextState: state }
  }

  // ── Emergency (caller's words only) ────────────────────────────────
  if (containsEmergency(text)) {
    return {
      reply: input.emergencyMessage || DEFAULT_EMERGENCY_MESSAGE,
      nextState: stay({ stage: "urgent" }),
      newStatus: "needs-staff",
      urgent: true,
      needsStaff: true,
    }
  }

  // ── Opt-out ────────────────────────────────────────────────────────
  if (containsOptOut(text)) {
    return {
      reply: `You've been opted out of text messages from ${practice}.${callUs(phone)} Take care!`,
      nextState: stay({ stage: "opted_out" }),
      newStatus: "lost",
      optedOut: true,
    }
  }

  switch (state.stage) {
    // First reply to our missed-call text.
    case "greeted": {
      const lower = text.toLowerCase()
      const service = detectService(text) ?? undefined
      const isExisting = hasPhrase(lower, "existing") || hasPhrase(lower, "returning") || hasPhrase(lower, "current patient")
      const isNew = hasPhrase(lower, "new")
      if (isNew || isExisting) {
        return {
          reply: `Wonderful! ${isNew ? "Welcome" : "Welcome back"}! May I have your name, please?`,
          nextState: stay({ stage: "asked_name", isNewPatient: isNew && !isExisting, service }),
          newStatus: "responded",
        }
      }
      return {
        reply: containsYes(text) || /appoint|schedul|book|visit/.test(lower)
          ? "Great! Are you a new or existing patient with us?"
          : `I'd be happy to help! Are you a new or existing patient with ${practice}?`,
        nextState: stay({ stage: "asked_new_or_existing", service }),
        newStatus: "responded",
      }
    }

    case "asked_new_or_existing": {
      const lower = text.toLowerCase()
      const isExisting = hasPhrase(lower, "existing") || hasPhrase(lower, "returning") || hasPhrase(lower, "current")
      const isNew = hasPhrase(lower, "new") || hasPhrase(lower, "first time")
      if (isNew || isExisting) {
        return {
          reply: `Wonderful! ${isNew && !isExisting ? "Welcome" : "Welcome back"}! May I have your name, please?`,
          nextState: stay({ stage: "asked_name", isNewPatient: isNew && !isExisting }),
          newStatus: "responded",
        }
      }
      return {
        reply: "Sorry, I didn't catch that — are you a new or existing patient? (Reply NEW or EXISTING)",
        nextState: state,
        newStatus: "responded",
      }
    }

    case "asked_name": {
      const name = extractName(text)
      if (!name) {
        return { reply: "May I have your name, please?", nextState: state, newStatus: "responded" }
      }
      return {
        reply: `Nice to meet you, ${name}! What's the general reason for your visit?`,
        nextState: stay({ stage: "asked_reason", patientName: name }),
        newStatus: "responded",
      }
    }

    case "asked_reason": {
      const service = detectService(text) ?? state.service ?? "checkup"
      const label = SERVICE_LABELS[service].toLowerCase()
      return {
        reply: `Got it — ${/^[aeiou]/.test(label) ? "an" : "a"} ${label}. Do you currently have dental insurance? (Yes or No)`,
        nextState: stay({ stage: "asked_insurance", service }),
        newStatus: "responded",
      }
    }

    case "asked_insurance": {
      if (!containsYes(text) && !containsNo(text)) {
        return {
          reply: "Do you currently have dental insurance? (Yes or No)",
          nextState: state,
          newStatus: "responded",
        }
      }
      const hasInsurance = containsYes(text)
      const slot = firstAvailableSlot(input.bookedSlots, durationMin, bufferMin, now, officeHours)
      if (!slot) return handToStaffNoSlots(stay({ hasInsurance }))
      return {
        reply: `Perfect! Our next available appointment is ${slotLabelLong(slot)}. It's a ${durationMin}-minute visit that includes meeting the team, registration, an initial assessment, and treatment planning. Does that work for you? (Yes or No)`,
        nextState: stay({ stage: "slot_offered", hasInsurance, offeredSlot: toOffered(slot) }),
        newStatus: "responded",
      }
    }

    case "slot_offered": {
      const offered = state.offeredSlot
      if (!offered) return handToStaffNoSlots(stay())

      if (containsYes(text)) {
        return {
          reply: `You're all set! Your appointment is booked for ${formatDateShort(offered.date)} at ${offered.label}. Our team will review the booking and send a confirmation.${callUs(phone)} We look forward to seeing you!`,
          nextState: stay({ stage: "booked" }),
          newStatus: "pending-approval",
          bookedSlot: offered,
        }
      }

      if (containsNo(text) || /different|another|other|later|earlier/.test(text.toLowerCase())) {
        const declined = [...(state.declinedSlots ?? []), offered]
        const wantsCall = /call|phone|speak|talk|person|team/.test(text.toLowerCase())
        const next = declined.length >= 3 || wantsCall
          ? null
          : firstAvailableSlot(input.bookedSlots, durationMin, bufferMin, now, officeHours, declined)
        if (!next) {
          return {
            reply: `No problem — I'll have a member of our team reach out to find a time that works for you.${callUs(phone)}`,
            nextState: stay({ stage: "needs_staff", declinedSlots: declined }),
            newStatus: "needs-staff",
            needsStaff: true,
          }
        }
        return {
          reply: `No problem! How about ${slotLabelLong(next)}? (Yes or No)`,
          nextState: stay({ stage: "slot_offered", offeredSlot: toOffered(next), declinedSlots: declined }),
          newStatus: "responded",
        }
      }

      return {
        reply: "Just to confirm — does that appointment time work for you? (Yes or No)",
        nextState: state,
        newStatus: "responded",
      }
    }

    case "booked": {
      return {
        reply: `Your appointment request is in! Our team will confirm shortly.${callUs(phone)}`,
        nextState: state,
        newStatus: "pending-approval",
      }
    }

    default:
      return {
        reply: `Thanks for your message! A member of our team will follow up.${callUs(phone)}`,
        nextState: stay({ stage: "needs_staff" }),
        newStatus: "needs-staff",
        needsStaff: true,
      }
  }
}

function handToStaffNoSlots(state: ConvState): AssistantResult {
  return {
    reply: "I'm checking our availability and don't see any open times in the next few days. I'll have a team member reach out to find a time that works for you.",
    nextState: { ...state, stage: "needs_staff" },
    newStatus: "needs-staff",
    needsStaff: true,
  }
}

/** Opening text for a missed call, with `{practice}` / `{phone}` filled in. */
export function renderTemplate(template: string, vars: { practiceName?: string; practicePhone?: string }): string {
  return template
    .replace(/\{practice\}/gi, vars.practiceName || "our office")
    .replace(/\{phone\}/gi, vars.practicePhone || "")
    .replace(/\s{2,}/g, " ")
    .trim()
}

export function makeMessage(sender: "ai" | "contact" | "staff", text: string): DemoMessage {
  return { id: nextId(), sender, text, timestamp: Date.now(), isAi: sender === "ai" }
}

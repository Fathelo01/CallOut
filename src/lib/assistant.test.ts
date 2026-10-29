import { describe, expect, it } from "vitest"
import { INITIAL_STATE, containsOptOut, extractName, generateReply } from "./ai-assistant"
import { firstAvailableSlot, getSlotsForDate, practiceNow } from "./slot-engine"
import type { ConvState } from "./demo-types"

// Monday 2030-01-07, 07:00 practice time → plenty of open slots that day.
const NOW = new Date(2030, 0, 7, 7, 0)
const ctx = { bookedSlots: [], now: NOW, practiceName: "Test Dental", practicePhone: "(555) 010-0000" }

function say(state: ConvState, text: string) {
  return generateReply({ ...ctx, state, text })
}

describe("assistant conversation", () => {
  it("walks from first reply to a booking", () => {
    let r = say(INITIAL_STATE, "yes")
    expect(r.reply).toMatch(/new or existing/i)
    r = say(r.nextState, "new")
    expect(r.reply).toMatch(/your name/i)
    r = say(r.nextState, "my name is sam lee")
    expect(r.nextState.patientName).toBe("Sam Lee")
    r = say(r.nextState, "a cleaning")
    expect(r.nextState.service).toBe("cleaning")
    expect(r.reply).toMatch(/insurance/i)
    r = say(r.nextState, "yes")
    expect(r.nextState.stage).toBe("slot_offered")
    expect(r.nextState.offeredSlot).toBeDefined()
    r = say(r.nextState, "yes")
    expect(r.newStatus).toBe("pending-approval")
    expect(r.bookedSlot).toEqual(r.nextState.offeredSlot)
    expect(r.nextState.stage).toBe("booked")
  })

  it("is not fooled by the STOP footer of its own first message", () => {
    // Regression: the footer used to trigger an immediate opt-out.
    const r = say(INITIAL_STATE, "yes")
    expect(r.optedOut).toBeUndefined()
  })

  it("does not skip steps on a bare yes after 'appointment'", () => {
    const r = say({ stage: "asked_new_or_existing" }, "yes")
    expect(r.nextState.stage).toBe("asked_new_or_existing")
    expect(r.reply).toMatch(/new or existing/i)
  })

  it("opts out on STOP but not on ordinary sentences", () => {
    expect(containsOptOut("STOP")).toBe(true)
    expect(containsOptOut("stop texting me")).toBe(true)
    expect(containsOptOut("please remove me from this list")).toBe(true)
    expect(containsOptOut("cancel my cleaning")).toBe(false)
    expect(containsOptOut("I need a root canal at the end of the month")).toBe(false)
    expect(say({ stage: "asked_name" }, "STOP").optedOut).toBe(true)
  })

  it("flags emergencies and then stays quiet", () => {
    const r = say({ stage: "asked_reason" }, "my gums are bleeding badly")
    expect(r.urgent).toBe(true)
    expect(r.reply).toMatch(/911/)
    expect(say(r.nextState, "hello?").reply).toBeNull()
  })

  it("stays quiet once a person has the conversation", () => {
    expect(say({ stage: "needs_staff" }, "hello").reply).toBeNull()
  })

  it("offers a different slot when the first is declined, then hands off", () => {
    let r = say({ stage: "asked_insurance", patientName: "Sam" }, "no")
    const first = r.nextState.offeredSlot!
    r = say(r.nextState, "no")
    expect(r.nextState.offeredSlot).not.toEqual(first)
    expect(r.nextState.stage).toBe("slot_offered")
    r = say(r.nextState, "no")
    r = say(r.nextState, "no")
    expect(r.nextState.stage).toBe("needs_staff")
    expect(r.needsStaff).toBe(true)
  })

  it("extracts names from natural phrasing", () => {
    expect(extractName("I'm maria garcia")).toBe("Maria Garcia")
    expect(extractName("this is Tom.")).toBe("Tom")
    expect(extractName("555-1234")).toBeNull()
  })
})

describe("slot engine", () => {
  it("blocks overlapping bookings, not just identical start times", () => {
    const slots = getSlotsForDate("2030-01-07", [{ date: "2030-01-07", time: "08:30", durationMin: 60 }], 60, 15, NOW)
    const times = slots.filter(s => !s.available).map(s => s.time)
    // Slots start on a 75-minute grid (08:00, 09:15, 10:30 …); both neighbours of the 08:30 booking overlap it.
    expect(times).toEqual(["08:00", "09:15"])
    expect(slots.find(s => s.time === "10:30")!.available).toBe(true)
  })

  it("never offers closed days", () => {
    expect(getSlotsForDate("2030-01-11", [], 60, 15, NOW)).toEqual([]) // Friday
    const slot = firstAvailableSlot([], 60, 15, new Date(2030, 0, 11, 9, 0)) // Friday morning
    expect(new Date(slot!.date + "T12:00:00").getDay()).toBe(1) // → Monday
  })

  it("converts to the practice's wall clock", () => {
    const at = new Date("2030-01-07T15:30:00Z") // 10:30 in New York (EST)
    const local = practiceNow("America/New_York", at)
    expect([local.getHours(), local.getMinutes()]).toEqual([10, 30])
  })
})

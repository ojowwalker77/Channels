import { describe, expect, test } from "bun:test"
import type { JoinRequest } from "@kiwi/core/membership.ts"
import { ownerKey, startingLead } from "~/live/lead-start"

const LEAD_PIN = { id: "lead", name: "Lead", hash: "0".repeat(32) }
const req = (over: Partial<JoinRequest> = {}): JoinRequest =>
  ({ name: "calm-heron", kind: "agent", id: "r1", pk: "a", invite: { kind: "live", invite: { by: "OWNER", nonce: "n", expiresAt: 1, room: "x", persona: LEAD_PIN } }, ...over }) as JoinRequest

describe("a coordinator the owner started is let in after a reload", () => {
  test("the owner's key comes from the roster", () => {
    expect(
      ownerKey([
        { pk: "J", owner: false },
        { pk: "OWNER", owner: true },
      ])
    ).toBe("OWNER")
    expect(ownerKey([{ pk: "J", owner: false }])).toBeNull()
  })

  test("only a live Lead invite the owner signed counts, while there's no lead", () => {
    expect(startingLead(req(), "OWNER", null)).toBe(true)
    expect(startingLead(req(), "OWNER", "owl")).toBe(false)
    expect(startingLead(req(), null, null)).toBe(false)
    expect(startingLead(req({ invite: { kind: "live", invite: { by: "LEAD", nonce: "n", expiresAt: 1, room: "x", persona: LEAD_PIN } } } as never), "OWNER", null)).toBe(false)
    expect(startingLead(req({ invite: { kind: "live", invite: { by: "OWNER", nonce: "n", expiresAt: 1, room: "x" } } } as never), "OWNER", null)).toBe(false)
    expect(startingLead(req({ invite: { kind: "live", invite: { by: "OWNER", nonce: "n", expiresAt: 1, room: "x", persona: { ...LEAD_PIN, id: "builder" } } } } as never), "OWNER", null)).toBe(false)
    expect(startingLead(req({ kind: "human" }), "OWNER", null)).toBe(false)
    expect(startingLead(req({ invite: { kind: "refuse", reason: "invalid" } }), "OWNER", null)).toBe(false)
    expect(startingLead(req({ computer: { revoked: true } } as never), "OWNER", null)).toBe(false)
  })
})

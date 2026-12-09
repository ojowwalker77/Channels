import type { JoinRequest, Member } from "@kiwi/core/membership.ts"

const LEAD_PRESET = "lead"

export function ownerKey(roster: readonly Pick<Member, "owner" | "pk">[]): string | null {
  return roster.find((m) => m.owner)?.pk ?? null
}

export function startingLead(r: JoinRequest, owner: string | null, lead: string | null): boolean {
  if (lead || !owner || r.kind !== "agent" || r.invite?.kind !== "live") return false
  const invite = r.invite.invite
  if (invite.by !== owner || invite.persona?.id !== LEAD_PRESET) return false
  return !r.computer?.revoked && !r.computer?.forgotten
}

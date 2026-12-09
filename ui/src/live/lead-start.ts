import type { JoinRequest, Member } from "@kiwi/core/membership.ts"
import { store } from "~/live/value"

const LEAD_PRESET = "lead"
const KEY = "kiwi:v2:lead-starts"
const KEEP = 5

export interface LeadStart {
  nonce: string
  at: number
  cancelled?: true
}

type Starts = ReadonlyMap<string, readonly LeadStart[]>

function load(): Starts {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown>
    return new Map(
      Object.entries(raw).flatMap(([code, list]) => {
        const kept = Array.isArray(list)
          ? list
              .filter((s): s is LeadStart => typeof s?.nonce === "string" && typeof s?.at === "number")
              .map((s) => (s.cancelled === true ? { nonce: s.nonce, at: s.at, cancelled: true as const } : { nonce: s.nonce, at: s.at }))
          : []
        return kept.length ? [[code, kept] as const] : []
      })
    )
  } catch {
    // Storage off or unreadable: this window only knows the starts it makes.
    return new Map()
  }
}

export const leadStarts = store<Starts>(load())

function save(next: Starts): void {
  leadStarts.set(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(next)))
  } catch {
    // Storage off: the start is still known until this window reloads.
  }
}

export function noteStart(code: string, nonce: string, at = Date.now()): void {
  const next = new Map(leadStarts.get())
  next.set(code, [...(next.get(code) ?? []), { nonce, at }].slice(-KEEP))
  save(next)
}

export function dropStart(code: string, nonce: string): void {
  const next = new Map(leadStarts.get())
  const left = (next.get(code) ?? []).filter((s) => s.nonce !== nonce)
  if (left.length) next.set(code, left)
  else next.delete(code)
  save(next)
}

export function cancelStarts(code: string): void {
  const list = leadStarts.get().get(code)
  if (!list) return
  const next = new Map(leadStarts.get())
  next.set(
    code,
    list.map((s) => ({ ...s, cancelled: true as const }))
  )
  save(next)
}

export const liveStart = (code: string, nonce: string): boolean => startsOf(code).some((s) => s.nonce === nonce && !s.cancelled)

export const pendingSince = (starts: readonly LeadStart[] | undefined): number | undefined => starts?.filter((s) => !s.cancelled).at(-1)?.at

export function forgetStarts(code: string): void {
  if (!leadStarts.get().has(code)) return
  const next = new Map(leadStarts.get())
  next.delete(code)
  save(next)
}

export function startsOf(code: string): readonly LeadStart[] {
  return leadStarts.get().get(code) ?? []
}

export function ownerKey(roster: readonly Pick<Member, "owner" | "pk">[]): string | null {
  return roster.find((m) => m.owner)?.pk ?? null
}

export function startingLead(r: JoinRequest, owner: string | null, starts: readonly LeadStart[]): boolean {
  if (!owner || r.kind !== "agent" || r.invite?.kind !== "live") return false
  const invite = r.invite.invite
  if (invite.by !== owner || invite.persona?.id !== LEAD_PRESET || !starts.some((s) => s.nonce === invite.nonce)) return false
  return !r.computer?.revoked && !r.computer?.forgotten
}

export interface LeadPass {
  admit: JoinRequest | null
  deny: JoinRequest[]
}

export function leadPass(requests: readonly JoinRequest[], owner: string | null, lead: string | null, starts: readonly LeadStart[]): LeadPass {
  const ours = requests.filter((r) => startingLead(r, owner, starts))
  const startOf = (r: JoinRequest) => starts.findIndex((s) => r.invite?.kind === "live" && s.nonce === r.invite.invite.nonce)
  const open = lead ? [] : ours.filter((r) => !starts[startOf(r)]?.cancelled)
  const newest = open.reduce<JoinRequest | null>((best, r) => (!best || startOf(r) > startOf(best) ? r : best), null)
  return { admit: newest, deny: ours.filter((r) => r !== newest) }
}

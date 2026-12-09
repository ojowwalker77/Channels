import { freeHandle } from "@kiwi/core/handles.ts"
import { bridge } from "@kiwi/secrets/secrets.ts"

const MAX = 32
const ALLOWED = /[^A-Za-z0-9._-]+/g

export function nameFrom(user: string | undefined): string {
  const clean = (user ?? "")
    .trim()
    .replace(ALLOWED, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, MAX)
  return clean || freeHandle([])
}

export async function computerName(): Promise<string> {
  const b = bridge()
  if (!b || typeof b.capabilities !== "function") return nameFrom(undefined)
  try {
    return nameFrom((await b.capabilities()).user)
  } catch {
    // An app from before the computer's name was offered: a handle stands in.
    return nameFrom(undefined)
  }
}

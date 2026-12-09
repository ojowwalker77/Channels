import { describe, expect, test } from "bun:test"

import { nameFrom } from "~/start/own-name"

describe("a first run is named after the computer's account", () => {
  test("the account name is used as it is", () => {
    expect(nameFrom("jow")).toBe("jow")
    expect(nameFrom("jonatas.walker")).toBe("jonatas.walker")
  })

  test("characters a name can't hold become dashes, and it fits the limit", () => {
    expect(nameFrom("Jonatas Walker")).toBe("Jonatas-Walker")
    expect(nameFrom("joão@home")).toBe("jo-o-home")
    expect(nameFrom("x".repeat(40))).toHaveLength(32)
  })

  test("no account name gives a handle instead", () => {
    for (const missing of [undefined, "", "  ", "@@@"]) expect(nameFrom(missing)).toMatch(/^[a-z]+-[a-z]+$/)
  })
})

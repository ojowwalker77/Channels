import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const css = readFileSync(join(import.meta.dir, "../styles/v2.css"), "utf8")
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!, body: m[2]! }))
const hasRule = (selectorPart: string, prop: string): boolean => rules.some((r) => r.selector.includes(selectorPart) && r.body.includes(prop))

describe("v2 shell follows tokens.css, window chrome and design rules", () => {
  test("top bar drags the desktop window while its controls opt out, with macOS traffic-light clearance", () => {
    expect(hasRule(".v2-bar", "-webkit-app-region: drag")).toBe(true)
    expect(hasRule(".v2-bar button", "-webkit-app-region: no-drag")).toBe(true)
    expect(hasRule(':root[data-shell="mac"] .v2-bar', "padding-left:")).toBe(true)
  })

  test("no hardcoded hex colors, no backdrop blur, no uppercase heads, no undefined --s-panel", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(css).not.toMatch(/backdrop-filter:(?!\s*none;)/)
    expect(css).not.toContain("text-transform: uppercase")
    expect(css).not.toContain("--s-panel")
    expect(css).not.toContain("--f-accent")
  })

  test("breakpoints follow the text size and nothing scrolls sideways", () => {
    expect(css).not.toMatch(/@media[^{]*\d+px/)
    expect(css).not.toMatch(/overflow(-x)?:\s*(auto|scroll)\s+hidden/)
  })

  test("reduced motion honors both OS preference and Settings data-motion attribute", () => {
    expect(css).toContain("prefers-reduced-motion: reduce")
    expect(css).toContain(':root[data-motion="reduced"]')
  })
})

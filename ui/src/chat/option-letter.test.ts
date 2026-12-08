import { describe, expect, test } from "bun:test"

import { optionLetter, withoutLetter } from "~/chat/option-letter"

describe("an option's own letter", () => {
  test("is dropped when the option starts with the letter the card shows", () => {
    expect(withoutLetter("A: Merge into main", 0)).toBe("Merge into main")
    expect(withoutLetter("b) Leave it", 1)).toBe("Leave it")
    expect(withoutLetter("(C) Wait", 2)).toBe("Wait")
  })

  test("stays when it is another letter, part of a word, or all there is", () => {
    expect(withoutLetter("B: Merge", 0)).toBe("B: Merge")
    expect(withoutLetter("Apply it", 0)).toBe("Apply it")
    expect(withoutLetter("A:", 0)).toBe("A:")
  })

  test("counts from A", () => {
    expect([0, 1, 5].map(optionLetter)).toEqual(["A", "B", "F"])
  })
})

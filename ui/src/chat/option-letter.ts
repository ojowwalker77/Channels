export const optionLetter = (i: number): string => String.fromCharCode(65 + i)

export function withoutLetter(text: string, i: number): string {
  const lead = new RegExp(`^\\s*\\(?${optionLetter(i)}\\s*[:.)\\]–—-]\\s+`, "i")
  const rest = text.replace(lead, "")
  return rest.trim() ? rest : text
}

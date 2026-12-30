// A piece's PRICE, typed into the Add Item form, its edit menu or ADD PRICES:
// kept as written, "$67" (items' itemValue), with the $ put in for you.

/** The signs a price can have. Anything else is a word. */
export const SYMBOLS = "$€£¥₹₩"

/**
 * What a price box shows as it's typed in: a sign goes in front of a number
 * from its first digit, and goes again with its last. One of your own
 * instead, before the number or after it, is left as it is, and so are words.
 */
export function typedPrice(typed: string, symbol = "$"): string {
  const text = typed.trimStart()
  if (text === symbol) return ""
  const rest = text.startsWith(symbol) ? text.slice(symbol.length) : text
  if ([...SYMBOLS].some((sign) => rest.includes(sign))) return rest
  return /^\.?\d/.test(text) ? `${symbol}${text}` : text
}

/** A price as it's kept: "1200" is "$1,200", as is "$1200"; anything that
 *  isn't only a number, with or without a sign, stays as written. */
export function priceText(typed: string, symbol = "$"): string {
  const text = typed.replace(/\s+/g, " ").trim()
  const match = new RegExp(`^([${SYMBOLS}])? ?(\\d[\\d,]*(?:\\.\\d*)?|\\.\\d+)$`).exec(text)
  if (!match) return text
  const amount = parseFloat(match[2].replace(/,/g, ""))
  if (!Number.isFinite(amount)) return text
  const cents = amount % 1 !== 0
  return `${match[1] ?? symbol}${amount.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })}`
}

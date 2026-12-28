import { ConvexError } from "convex/values"

/**
 * What went wrong, as a sentence: the server's own words for something it
 * refused (a ConvexError), or `fallback` for anything else, which is a bug,
 * or no connection.
 */
export function problemText(caught: unknown, fallback = "That didn't work. Try again."): string {
  return asSentence(caught instanceof ConvexError && typeof caught.data === "string" ? caught.data : fallback)
}

/** With a full stop, if it hasn't one: the server's refusals don't. */
export const asSentence = (words: string) => (/[.!?…]$/.test(words) ? words : `${words}.`)

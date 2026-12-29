// Words that can't be in what other people read here: usernames, names, bios
// and captions, which are refused (convex/profiles.ts, convex/posts.ts), and
// slurs in what's written about shared clothes, which others aren't shown
// (forOthers).
//
// So this file is a list of offensive words. It stays on the server: no page
// imports it, so it's never sent to a browser.
//
// It's kept short on purpose. Most of what a longer one would catch is
// somebody's name, a brand, or a garment (Dickies, a pussy-bow blouse, a
// "pantalón negro"), and what it misses can be reported (convex/reports.ts).
// tests/wordFilter.test.ts has the words that have to get through.

// Found anywhere, since no ordinary word, or two run together, has them.
const HATE_ANYWHERE = ["nigger", "nigga", "faggot", "siegheil", "heilhitler"]
const CRUDE_ANYWHERE = ["fuck", "cocksuck", "blowjob", "handjob", "gangbang", "cumshot", "cumslut", "jailbait", "masturbat"]

// Only as a word of its own, or more than one of it, since they're inside
// others: spicy, cocktail, raccoon, therapist, Takeshita.
const HATE = [
  ..."beaner chink coon fag gook jigaboo kike maricon mongoloid paki raghead retard retarded shemale spic".split(" "),
  ..."towelhead trannies tranny wetback killyourself whitepower".split(" "),
]
const CRUDE = [
  ..."asshole bitch bitches bitchy bitching bullshit cock cum cumming cunt dickhead dickpic dildo fuk fvck hentai jizz".split(" "),
  ..."lolicon phuck porn porno pornhub pornstar pussies pussy puta puto shit shithead shithole shitty slut slutty".split(" "),
  ..."tits titties twat wank wanker whore".split(" "),
]
// And in a username, which is all there is to go by.
const NOT_A_NAME = [
  ..."anal anus bigdick boob hitler kkk milf mydick nazi neonazi paedophile pedo pedophile penis rape rapist".split(" "),
  ..."sex suckmydick vagina".split(" "),
]

// Whole phrases, as `wordsIn` leaves them: only letters, one space between.
const WHO = "(?:jews|muslims|blacks|whites|asians|mexicans|immigrants|gays|lesbians|trans|women)"
const HATE_PHRASES = [
  /\bkys\b/, // as typed: "kyss" is Swedish for a kiss
  /\b(?:kill|hang|neck) (?:yourself|urself|your self|ur self|yourselves)\b/,
  new RegExp(`\\b(?:death to|kill|gas) (?:all )?(?:the )?${WHO}\\b`),
  /\b(?:white power|heil hitler|sieg heil|hitler was right|ching chong|porch monkeys?|sand monkeys?)\b/,
  /\brape (?:you|u|her|him|them)\b/,
]
const CRUDE_PHRASES = [/\b(?:my|your|ur|his|big|fat|huge|hard|suck) dick\b/, /\b(?:send|trade|my) nudes\b/]

// Brands, garments and names with one of them in it.
const FINE = [
  /\b(?:magna |summa )?cum laude\b/g,
  /\bfuck(?:ing awesome| the population)\b/g,
  /\bkike hernandez\b/g,
  /\bmaine coons?\b/g,
  /\bpussy (?:bows?|cats?|riot|willows?)\b/g,
  /\bspic (?:and|n) span\b/g,
]

/**
 * A word as a pattern: each letter once or more ("fuuuck"), but a doubled one
 * at least twice, or "nigger" would be found in Niger.
 */
const stretched = (word: string) => word.replace(/(.)\1*/g, (run, letter: string) => (run.length > 1 ? `${letter}{${run.length},}` : `${letter}+`))
const anywhere = (words: string[]) => new RegExp(words.map(stretched).join("|"))
const alone = (words: string[]) => new RegExp(`^(?:${words.map(stretched).join("|")})[sz]?$`)

type Rules = { anywhere: RegExp; alone: RegExp; phrases: RegExp[] }
const HATEFUL: Rules = { anywhere: anywhere(HATE_ANYWHERE), alone: alone(HATE), phrases: HATE_PHRASES }
const ANY: Rules = {
  anywhere: anywhere([...HATE_ANYWHERE, ...CRUDE_ANYWHERE]),
  alone: alone([...HATE, ...CRUDE]),
  phrases: [...HATE_PHRASES, ...CRUDE_PHRASES],
}
const USERNAMES: Rules = { ...ANY, alone: alone([...HATE, ...CRUDE, ...NOT_A_NAME]) }

// Letters from other alphabets that pass for ours, put in among ours.
const LOOKALIKE: Record<string, string> = {
  ...{ а: "a", е: "e", і: "i", к: "k", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", ѕ: "s", ո: "n", ս: "u" },
  ...{ α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ı: "i", ɡ: "g" },
}
const unmasked = (word: string) => (/[a-z]/.test(word) ? word.replace(/[^a-z]/g, (letter) => LOOKALIKE[letter] ?? letter) : word)

// Numbers and signs that pass for letters: "sh1t", "a$$hole". A 1 can be
// either of two.
const DIGITS: Record<string, string> = { "0": "o", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g", "@": "a", $: "s" }
const spelled = (text: string, one: string) => text.replace(/[^\p{L}]/gu, (sign) => DIGITS[sign] ?? (/[1!|]/.test(sign) ? one : sign))

/** The words in a text, in small plain letters, whatever they're dressed up as. */
function wordsIn(text: string): string[] {
  const plain = text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}'’]/gu, "") // accents, what's unseen, and apostrophes
    .toLowerCase()
    .replace(/(\p{L})-cum-(?=\p{L})/gu, "$1 ") // a "shirt-cum-jacket"
  return (plain.match(/\p{L}+/gu) ?? []).map(unmasked)
}

/** Every word with a number or a sign for a letter, as it's typed and as it could be read. */
function* disguised(text: string): Generator<[string, string]> {
  for (const [typed] of text.normalize("NFKD").toLowerCase().matchAll(/[a-z0-9@$!|]+/g)) {
    const word = typed.replace(/[!|]+$/, "")
    const letters = word.replace(/[^a-z]/g, "").length
    // Mostly letters: "t1ts" is a word, and "T175" is a style number.
    if (letters === word.length || letters * 2 < word.length) continue
    for (const one of ["i", "l"]) yield [word, spelled(word, one)]
  }
}

function found(text: string, rules: Rules): string | null {
  const bad = (word: string) => rules.anywhere.test(word) || rules.alone.test(word)
  // Spelled out, "f u c k", it's one word.
  const together = wordsIn(text)
    .join(" ")
    .replace(/(?<!\p{L})\p{L}(?: \p{L}(?!\p{L})){2,}/gu, (letters) => letters.replaceAll(" ", ""))
  const words = FINE.reduce((left, fine) => left.replace(fine, "·"), together)
  for (const phrase of rules.phrases) {
    const match = phrase.exec(words)
    if (match) return match[0]
  }
  for (const word of words.split(/[ ·]+/)) if (bad(word)) return word
  for (const [typed, word] of disguised(text)) if (bad(word)) return typed
  return null
}

/** The first word in a name, a bio or a caption that can't be there, or null. */
export const wordRefused = (text: string): string | null => found(text, ANY)

/** What to say about it. */
export const notAllowed = (where: string, word: string) => `Your ${where} has "${word}" in it, which isn't allowed here`

/** Whether a username can't be had for what it says. It's all small letters, numbers, dots and underscores. */
export function usernameRefused(username: string): boolean {
  if (found(username.replaceAll("_", "."), USERNAMES)) return true
  if (username.split(/\D+/).includes("1488")) return true
  // Dots and underscores don't hide one: "fu.ck".
  const joined = username.replace(/[._]/g, "")
  return ["i", "l"].some((one) => USERNAMES.anywhere.test(spelled(joined, one)))
}

/**
 * A piece's or an outfit's name, a brand or a tag, as other people are shown
 * it: not at all with a slur or a threat in it. Swearing's left alone, since
 * it's what some clothes say.
 */
export const forOthers = <T extends string | null | undefined>(name: T): T | undefined => (name && found(name, HATEFUL) ? undefined : name)

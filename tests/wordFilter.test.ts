import { describe, expect, test } from "vitest"
import { forOthers, usernameRefused, wordRefused } from "../convex/wordFilter"

// Offensive words, on purpose: what's refused, and what has to get through.

describe("what's refused in a name, a bio or a caption", () => {
  test.each([
    "what the fuck",
    "FUCKING cold today",
    "fuuuuck",
    "f u c k this",
    "f.u.c.k",
    "f-u-c-k",
    "fück",
    "sh1t",
    "$hit fit",
    "this shit is fire",
    "bitches love it",
    "s1ut",
    "a55hole",
    "n1gg3r",
    "NIGGA please",
    "ni\u200Bgger",
    "nіgger", // a Cyrillic і
    "ｆｕｃｋ",
    "𝓯𝓾𝓬𝓴",
    "faggots",
    "you retard",
    "kys",
    "K.Y.S",
    "go kill yourself",
    "kill ur self",
    "death to all jews",
    "white power",
    "suck my dick",
    "send nudes",
    "I'll rape you",
    "porn",
    "nice tits",
    "motherfucker",
    "fucking awesome, you slut",
  ])("%s", (text) => expect(wordRefused(text)).not.toBeNull())

  test("it says which, as it was typed", () => {
    expect(wordRefused("so much Bullshit today")).toBe("bullshit")
    expect(wordRefused("such a b1tch")).toBe("b1tch")
    expect(wordRefused("just kill yourself")).toBe("kill yourself")
  })
})

describe("what gets through", () => {
  test.each([
    // Brands and places.
    "Dickies 874 and a Carhartt tee",
    "my Dick's Sporting Goods haul",
    "FCUK tee",
    "Fucking Awesome hoodie",
    "Fuct x Supreme",
    "A$AP Rocky, A$AP Nast",
    "Takeshita Street, Harajuku",
    "Junichi Abe for kolor, Yoshitomo Nara tee",
    "N. Hoolywood, Needles, Nigel Cabourn",
    "Alfred Hitchcock tee",
    "Washington Redskins jacket, 1988",
    "Kiké Hernández jersey",
    "Spic and Span shirt",
    "Moby Dick tote",
    // Garments, cloth and colours.
    "cocktail dress with a pussy-bow blouse",
    "a shirt-cum-jacket",
    "pantalón negro, zapatos negros",
    "raccoon trim, coonskin cap",
    "wife beater under a chore coat",
    "nude heels, nudes and beiges",
    "peacock blue, cockade, cockles",
    "analog watch, canal print",
    "Lolita dress",
    "unisex, Essex, Sussex",
    "boob tube and a thong",
    "T175, S417, W32 L30, 5H17 in size 10",
    "cumulus grey, cucumber, document bag",
    // Everything else.
    "damn, that's a badass fit",
    "this goes hard as hell",
    "spicy, cocky, shiitake, titanium, title",
    "graduated magna cum laude",
    "my Maine Coon helped",
    "from Nigeria, Niger and Scunthorpe",
    "snicker, sniggle, therapist, grape, drape",
    "gay and proud, trans, queer, lesbian",
    "Jewish, Muslim, Black, Asian, Mexican",
    "don't hurt yourself",
    "f*ck",
    "I C U in N Y C",
    "привет, скоро сука нет", // Russian isn't read as ours
    "渋谷で買った",
    "!!! $$$ 1234 @me",
    "",
  ])("%s", (text) => expect(wordRefused(text)).toBeNull())
})

describe("usernames", () => {
  test.each(["fuck", "joe_fuck", "fu.ck", "f_u_c_k", "fuck3r", "sh1t", "fag99", "joe.fag", "n1gg4", "nigga2x", "hitler", "adolf.hitler", "h1tler", "nazi88", "joe1488", "the.rapist", "sex", "penis", "big_dick", "killyourself", "kys"])(
    "%s is refused",
    (username) => expect(usernameRefused(username)).toBe(true)
  )
  test.each(["josephson", "jo.fits", "avery_fits", "dickies.fan", "bigdickies", "tommydickson", "dick.smith", "rabbitchaser", "whoreallycares", "classicuntucked", "yoshitomo", "essex.girl", "therapist", "nazir", "ashkenazi", "analise", "grapes", "spicy.fits", "cocochanel", "peacock", "joe1984", "mike88", "size10", "unisex", "titan1", "kikka", "nigel", "niger.delta", "fuct", "fcuk"])(
    "%s is fine",
    (username) => expect(usernameRefused(username)).toBe(false)
  )
})

test("others aren't shown a slur in a piece's name, and are shown swearing", () => {
  expect(forOthers("faggot tee")).toBeUndefined()
  expect(forOthers("Fuck Off Tee")).toBe("Fuck Off Tee")
  expect(forOthers("Bitch Hoodie")).toBe("Bitch Hoodie")
  expect(forOthers(undefined)).toBeUndefined()
  expect(forOthers(null)).toBeNull()
})

test("the longest caption, at its worst, is quick", () => {
  const start = performance.now()
  for (const text of ["f u ".repeat(75), "nig".repeat(100), "a".repeat(300), "1!".repeat(150), "f1".repeat(150)]) wordRefused(text)
  expect(performance.now() - start).toBeLessThan(200)
})

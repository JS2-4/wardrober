// @vitest-environment node
// GUIDED SHUFFLE in BUILD OUTFIT (convex/stylist.ts, convex/pickOutfit.ts): AI
// picks an outfit from the closet for where it's being worn, and any tags.
// Claude is answered by a fake fetch, as in pieceTags.test.ts.
import { convexTest } from "convex-test"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import schema from "../convex/schema"
import { api } from "../convex/_generated/api"
import type { Id } from "../convex/_generated/dataModel"
import { AI_DAILY } from "../convex/aiBudget"
import {
  cleanOccasion,
  closetInWords,
  LONGEST_OCCASION,
  PICK_ROWS,
  questionOf,
  readPicked,
  tagsFrom,
  type PickRow,
  type StylistPiece,
} from "../convex/stylist"
import { yesToAi } from "./yesToAi"

const modules = import.meta.glob("../convex/**/*.*s")

// A visitor, whose AI is counted.
const A = "V".repeat(25)
const B = "B".repeat(25)

test("tags: after commas, lowercase, each once, eight at most", () => {
  expect(tagsFrom("Techwear,  All   Black , techwear,, layered")).toEqual(["techwear", "all black", "layered"])
  expect(tagsFrom("  ")).toEqual([])
  expect(tagsFrom("a,b,c,d,e,f,g,h,i,j")).toHaveLength(8)
  expect(tagsFrom("x".repeat(60))[0]).toHaveLength(24)
  // Never half an emoji, which can't be sent.
  expect(tagsFrom("🧥".repeat(30))[0]).toBe("🧥".repeat(24))
  expect(cleanOccasion(`  Dinner\n downtown ${"y".repeat(300)}`)).toHaveLength(LONGEST_OCCASION)
})

let n = 0
const made = (category: string, subcategory: string, name: string, more: Partial<StylistPiece> = {}): StylistPiece => ({
  _id: `i${++n}`,
  category,
  subcategory,
  name,
  ...more,
})
const tee = made("SHIRTS", "T-SHIRTS", "White Tee", { colors: [{ name: "WHITE" }], tags: ["minimalist"] })
const knit = made("SHIRTS", "SWEATERS", "Grey Knit", { material: "wool", silhouette: "relaxed" })
const jeans = made("PANTS", "LONG PANTS", "Blue Jeans", { beltLoops: true })
const joggers = made("PANTS", "LONG PANTS", "Black Joggers", { description: "Fleece, with a drawstring waist." })
const boots = made("SHOES", "BOOTS", "Black Boots")
const coat = made("OUTERWEAR", "COATS", "Camel Coat")
const belt = made("ACCESSORIES", "BELTS", "Brown Belt")
const otherBelt = made("ACCESSORIES", "BELTS", "Black Belt")
const chain = made("ACCESSORIES", "JEWELRY", "Silver Chain")
const watch = made("ACCESSORIES", "JEWELRY", "Steel Watch")
const ring = made("ACCESSORIES", "JEWELRY", "Ring")
const scent = made("ACCESSORIES", "FRAGRANCES", "Cedar", {
  colors: [{ name: "RED" }],
  fragranceNotes: { top: ["Bergamot"], middle: ["Cedar"], base: ["Musk"] },
  whenToApply: { timeOfDay: ["NIGHT"], season: ["WINTER"], temperature: ["COLD"], setting: ["DINNER"], outfit: ["Formal"] },
})
const cap = made("ACCESSORIES", "HATS", "Black Cap")
const wardrobe = [belt, tee, jeans, boots, coat, knit, joggers, otherBelt, chain, watch, ring, scent, cap]

describe("the closet in words", () => {
  const closet = closetInWords(wardrobe, PICK_ROWS)
  const numberOf = (piece: StylistPiece) => closet.numbered.indexOf(piece) + 1

  test("a list for each row, each piece numbered, and what's known of it", () => {
    expect(closet.numbered.slice(0, 4)).toEqual([tee, knit, jeans, joggers])
    expect(closet.text).toContain('1. t-shirts · "White Tee" · colors: white · styles: minimalist')
    expect(closet.text).toContain('2. sweaters · "Grey Knit" · material: wool · fit: relaxed')
    // Its words say it has a drawstring.
    expect(closet.text).toContain('4. long pants · "Black Joggers" · no belt loops')
    expect(closet.text).toContain("HOODIE (one, or null)\n(none in the closet)")
    // A fragrance is its scent, never its bottle.
    const line = closet.text.split("\n").find((text) => text.includes("Cedar"))!
    expect(line).toContain("notes: bergamot, cedar, musk · best worn: night; winter; dinner")
    expect(line).not.toContain("red")
  })

  test("only the rows asked for", () => {
    const some = closetInWords(wardrobe, ["pants", "hoodie"])
    expect(some.numbered).toEqual([jeans, joggers])
    expect(some.rows).toEqual(["pants"])
    expect(some.text).not.toContain("White Tee")
  })

  test("a big closet goes without its descriptions, but whole", () => {
    const big = Array.from({ length: 200 }, (_, i) => made("SHIRTS", "T-SHIRTS", `Tee ${i}`, { description: "Heavy cotton." }))
    const words = closetInWords(big, PICK_ROWS)
    expect(words.numbered).toHaveLength(200)
    expect(words.text).not.toContain("Heavy cotton")
    expect(closetInWords(big.slice(0, 10), PICK_ROWS).text).toContain("about: Heavy cotton.")
  })

  const why = "Warm layers for a cold night, dark enough for dinner."
  const read = (reply: object, fill: PickRow[] = PICK_ROWS, kept: StylistPiece[] = []) => readPicked(reply, closet, fill, kept)
  const good = { shirt: numberOf(knit), pants: numberOf(jeans), shoes: numberOf(boots), hoodie: null, jacket: numberOf(coat), hat: null, accessories: [numberOf(belt)], why }

  test("a reply that checks out: pieces by their number, and why", () => {
    expect(read(good)).toEqual({
      picked: {
        picks: { shirt: knit._id, longSleeve: null, pants: jeans._id, shoes: boots._id, hoodie: null, jacket: coat._id, hat: null },
        accessories: [belt._id],
        why,
      },
    })
    // Numbers as words are numbers all the same.
    expect(read({ ...good, shirt: `${numberOf(knit)}`, pants: `#${numberOf(jeans)}` })).toMatchObject({ picked: { picks: { shirt: knit._id, pants: jeans._id } } })
  })

  test("asked again: a number that isn't on the list, or is on another, no shirt, or no reason", () => {
    const problems = (reply: object) => {
      const result = read(reply)
      return "problems" in result ? result.problems.join("; ") : "fine"
    }
    expect(problems({ ...good, shirt: 999 })).toContain('"shirt"')
    expect(problems({ ...good, shirt: numberOf(boots) })).toContain('"shirt"')
    expect(problems({ ...good, shirt: null })).toContain('"shirt"')
    expect(problems({ ...good, jacket: numberOf(tee) })).toContain('"jacket"')
    expect(problems({ ...good, accessories: [numberOf(cap)] })).toContain('"accessories"')
    expect(problems({ ...good, why: "" })).toContain('"why"')
    expect(problems([])).toContain('"pants"')
    // Nothing of a kind the closet hasn't got isn't a problem.
    expect(problems(good)).toBe("fine")
  })

  test("a long sleeve on its own or under the shirt, but one or the other", () => {
    const thermal = made("SHIRTS", "LONG SLEEVE", "White Thermal")
    const both = closetInWords([...wardrobe, thermal], PICK_ROWS)
    expect(both.text).toMatch(/LONG SLEEVE, worn on its own or under the shirt[^]*"White Thermal"/)
    const number = both.numbered.indexOf(thermal) + 1
    const at = (piece: StylistPiece) => both.numbered.indexOf(piece) + 1
    const reply = { pants: at(jeans), shoes: at(boots), hoodie: null, jacket: null, hat: null, accessories: [], why }
    const readBoth = (more: object, fill: PickRow[] = PICK_ROWS, kept: StylistPiece[] = []) => readPicked({ ...reply, ...more }, both, fill, kept)
    expect(readBoth({ shirt: at(tee), longSleeve: number })).toMatchObject({ picked: { picks: { shirt: tee._id, longSleeve: thermal._id } } })
    expect(readBoth({ shirt: null, longSleeve: number })).toMatchObject({ picked: { picks: { shirt: null, longSleeve: thermal._id } } })
    expect(readBoth({ shirt: null, longSleeve: null })).toEqual({ problems: [expect.stringContaining("can't both be null")] })
    // With one of them picked already, the other can be nothing.
    const others = PICK_ROWS.filter((row) => row !== "shirt")
    expect(readBoth({ longSleeve: null }, others, [tee])).toMatchObject({ picked: { picks: { longSleeve: null } } })
    const ask = { occasion: "Dinner", tags: [], today: "Monday", shown: [] }
    expect(questionOf(both, PICK_ROWS, { ...ask, kept: [] })).toContain(`"shirt" and "longSleeve" can't both be null.`)
    expect(questionOf(both, others, { ...ask, kept: [tee] })).not.toContain("can't both be null")
    // Asked by a page from before there were two: a shirt, always.
    const before = PICK_ROWS.filter((row) => row !== "longSleeve")
    expect(questionOf(both, before, { ...ask, kept: [] })).toContain('"shirt": number,')
    expect(readBoth({ shirt: null }, before)).toMatchObject({ problems: [expect.stringContaining('"shirt" must be a number')] })
  })

  test("a belt the pants can't take, a second belt and a fourth accessory are left out", () => {
    const extras = (reply: object, fill?: PickRow[], kept?: StylistPiece[]) => {
      const result = read({ ...good, ...reply }, fill, kept)
      return "picked" in result ? result.picked.accessories : result.problems
    }
    expect(extras({ pants: numberOf(joggers), accessories: [numberOf(belt), numberOf(chain)] })).toEqual([chain._id])
    // The pants they'd picked themselves count too.
    expect(extras({ accessories: [numberOf(belt)] }, PICK_ROWS.filter((row) => row !== "pants"), [joggers])).toEqual([])
    expect(extras({ accessories: [belt, otherBelt, belt].map(numberOf) })).toEqual([belt._id])
    expect(extras({ accessories: [chain, watch, ring, scent].map(numberOf) })).toEqual([chain._id, watch._id, ring._id])
  })

  test("a long reason is cut at a word", () => {
    const result = read({ ...good, why: "word ".repeat(100) })
    expect("picked" in result && result.picked.why.length).toBeLessThanOrEqual(241)
    expect("picked" in result && result.picked.why.endsWith("word…")).toBe(true)
  })
})

describe("asking AI", () => {
  let answers: unknown[] = []
  let prompts: string[] = []
  let status = 200

  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = "test-key"
    answers = []
    prompts = []
    status = 200
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      prompts.push(JSON.parse(String(init.body)).messages[0].content[0].text)
      const answer = answers.length > 1 ? answers.shift() : answers[0]
      const text = typeof answer === "string" ? answer : JSON.stringify(answer)
      return new Response(status === 200 ? JSON.stringify({ content: [{ type: "text", text }] }) : "{}", { status })
    })
  })
  afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY
    vi.unstubAllGlobals()
  })

  type T = ReturnType<typeof convexTest>
  const add = (t: T, owner: string, category: string, name: string, more: Record<string, unknown> = {}) =>
    t.run((ctx) => ctx.db.insert("items", { owner, category, code: "X-1", name, createdAt: 1, ...more }))

  async function town() {
    const t = await yesToAi(convexTest(schema, modules))
    const shirt = await add(t, A, "SHIRTS", "White Tee", { itemValue: "99", size: "SMALL-99" })
    const shirt2 = await add(t, A, "SHIRTS", "Grey Knit")
    const pants = await add(t, A, "PANTS", "Blue Jeans")
    const shoes = await add(t, A, "SHOES", "Black Boots")
    const theirs = await add(t, B, "SHIRTS", "Someone Else's Shirt")
    const pick = (more: Record<string, unknown> = {}, device = A) =>
      t.action(api.pickOutfit.pickOutfit, {
        device,
        occasion: "Dinner downtown, cold night",
        tags: ["Techwear"],
        fill: [...PICK_ROWS],
        keep: [],
        shown: [],
        today: "2026-12-28",
        ...more,
      })
    const used = async () => (await t.run((ctx) => ctx.db.query("aiUse").collect())).filter((row) => row.owner === A).map((row) => row.count)
    return { t, shirt, shirt2, pants, shoes, theirs, pick, used }
  }
  const reply = { shirt: 2, pants: 3, shoes: 4, hoodie: null, jacket: null, hat: null, accessories: [], why: "A warm knit for the cold, smart enough for dinner." }

  test("what it's asked, and what comes back", async () => {
    const { shirt2, pants, shoes, pick, used } = await town()
    answers = [reply]
    expect(await pick()).toEqual({
      picks: { shirt: shirt2, longSleeve: null, pants, shoes, hoodie: null, jacket: null, hat: null },
      accessories: [],
      why: reply.why,
    })
    expect(prompts).toHaveLength(1)
    expect(prompts[0]).toContain(`WHERE THEY'RE WEARING IT: "Dinner downtown, cold night"`)
    expect(prompts[0]).toContain('TAGS: "techwear"')
    expect(prompts[0]).toContain("Monday, December 28, 2026")
    expect(prompts[0]).toContain('"Grey Knit"')
    // Nobody else's clothes, and nothing about price or size.
    expect(prompts[0]).not.toContain("Someone Else")
    expect(prompts[0]).not.toContain("99")
    expect(await used()).toEqual([1])
  })

  test("your own picks stay: it's told of them, and asked only for the rest", async () => {
    const { shirt, pants, shoes, pick } = await town()
    answers = [{ pants: 1, shoes: 2, why: "Easy with the tee you picked." }]
    // Its row's never filled, even if it's asked to be.
    const got = await pick({ keep: [shirt], fill: ["shirt", "pants", "shoes"] })
    expect(got.picks).toEqual({ pants, shoes })
    expect(got.accessories).toBeUndefined()
    expect(prompts[0]).toContain('- shirt: "White Tee"')
    expect(prompts[0]).not.toContain('"shirt": number')
  })

  test("someone else's piece can't be kept, or come back", async () => {
    const { theirs, pick } = await town()
    answers = [reply]
    const got = await pick({ keep: [theirs], shown: [[theirs]] })
    expect(Object.values(got.picks)).not.toContain(theirs)
    expect(prompts[0]).not.toContain("Someone Else")
    expect(prompts[0]).not.toContain("ALREADY PICKED")
  })

  test("another is another: it's told what it's picked already", async () => {
    const { shirt2, pants, shoes, pick } = await town()
    answers = [{ ...reply, shirt: 1 }]
    await pick({ shown: [[shirt2, pants, shoes]] })
    expect(prompts[0]).toContain("They've already seen these and asked for another")
    expect(prompts[0]).toContain("- 2, 3, 4")
  })

  test("a reply that doesn't check out is asked for once more, for the one use", async () => {
    const { shirt2, pick, used } = await town()
    answers = ["Sure! Here's an outfit", reply]
    expect((await pick()).picks.shirt).toBe(shirt2)
    expect(prompts[1]).toContain("IMPORTANT CORRECTION")
    expect(await used()).toEqual([1])
    answers = [{ ...reply, shirt: 77 }]
    await expect(pick()).rejects.toThrow("Couldn't put an outfit together that time")
    expect(prompts).toHaveLength(4)
  })

  test("nothing to go on, nothing to wear: said, and no AI used", async () => {
    const { pick, used } = await town()
    await expect(pick({ occasion: "  ", tags: [" ,"] })).rejects.toThrow("Say where you're wearing it")
    await expect(pick({}, "C".repeat(25))).rejects.toThrow("nothing in your closet")
    expect(prompts).toHaveLength(0)
    expect(await used()).toEqual([])
    // Either's enough.
    answers = [reply]
    await pick({ occasion: "" })
    expect(prompts[0]).toContain("they didn't say")
    await pick({ tags: [] })
    expect(prompts[1]).toContain("TAGS: none")
  })

  test("the day's AI used up, and Claude not answering, are said as they are", async () => {
    const { t, pick } = await town()
    status = 529
    await expect(pick()).rejects.toThrow("Claude is busy right now")
    status = 200
    answers = [reply]
    await t.run(async (ctx) => {
      const mine = (await ctx.db.query("aiUse").collect()).find((row) => row.owner === A)!
      await ctx.db.patch(mine._id, { count: AI_DAILY.claude.device })
    })
    await expect(pick()).rejects.toThrow("used today's AI")
    expect(prompts).toHaveLength(1)
  })

  test("a piece deleted since isn't kept", async () => {
    const { t, shirt, pick } = await town()
    await t.run((ctx) => ctx.db.delete(shirt as Id<"items">))
    answers = [{ ...reply, shirt: 1, pants: 2, shoes: 3 }]
    expect((await pick({ keep: [shirt] })).picks.shirt).toBeTruthy()
  })
})

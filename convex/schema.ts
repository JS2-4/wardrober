import { defineSchema, defineTable } from "convex/server"
import { v } from "convex/values"

export default defineSchema({
  items: defineTable({
    category: v.string(),
    subcategory: v.optional(v.string()),
    code: v.string(),
    name: v.optional(v.string()),
    frontImageId: v.optional(v.id("_storage")),
    backImageId: v.optional(v.id("_storage")),
    // Both versions of a photo that's been through the AI clean-up (ENHANCE
    // PHOTOS — see convex/enhance.ts and app/photoPipeline.ts). frontImageId
    // and backImageId stay "the photo on show" for everything that reads
    // them; these record what it could be switched to. Set in pairs, and only
    // for a side that has a cleaned-up version: the plain cut-out is kept
    // because the AI redraws the piece, and you may prefer the real thing.
    // Analysis reads the original when there is one, since its colours are
    // the photographed ones rather than the model's.
    frontOriginalImageId: v.optional(v.id("_storage")),
    frontEnhancedImageId: v.optional(v.id("_storage")),
    backOriginalImageId: v.optional(v.id("_storage")),
    backEnhancedImageId: v.optional(v.id("_storage")),
    // Each photo as it was taken, background and all, without what a camera
    // writes into one, and no bigger than AI's sent (app/photoPipeline.ts).
    // It's what a photo's enhanced from, now or later, since taking out the
    // background can take part of the piece with it. Only ever for the
    // closet's own: it's got someone's room in it, so nothing that's shared,
    // posted or in the demo has it. Not there on pieces from before it was kept.
    frontTakenImageId: v.optional(v.id("_storage")),
    backTakenImageId: v.optional(v.id("_storage")),
    // While a side has only that, with its background still to be taken out:
    // since when a browser's been at it (convex/cutOuts.ts).
    uncut: v.optional(v.number()),
    // A small copy of the photo on show on each side, for wherever it's shown
    // small (the closet's grid, an outfit's pieces), made in the browser
    // (app/smallPhotos.ts), and the id of the photo it's a copy of: once that
    // isn't the one on show, it's out of date and another's made. The id's a
    // plain string, as toneOf below is. Left out of backups, since they're
    // made again (convex/backup.ts).
    frontSmallId: v.optional(v.id("_storage")),
    frontSmallOf: v.optional(v.string()),
    backSmallId: v.optional(v.id("_storage")),
    backSmallOf: v.optional(v.string()),
    silhouette: v.optional(v.string()),
    material: v.optional(v.string()),
    // User-provided hints from the Add Item form's "ADDITIONAL INFO" section.
    // These aren't shown as the final answer anywhere — they're passed into
    // the AI prompt as context clues alongside the photo.
    materialHint: v.optional(v.string()),
    silhouetteHint: v.optional(v.string()),
    // Also from "ADDITIONAL INFO", but unlike the hints above this is saved
    // and shown as-is (e.g. "$67") — it isn't fed to the AI prompt. Shown as
    // PRICE; also set from ADD PRICES on the analytics page (items.setPrice),
    // and added up there as PURCHASE COST.
    itemValue: v.optional(v.string()),
    // Legacy single-color field. Kept for backward compatibility with items
    // analyzed/edited before multi-color support was added — the UI falls
    // back to [primaryColor] wherever `colors` below is empty/unset, so
    // nothing already saved disappears. New edits/analyses write to
    // `colors` instead (and mirror the first entry back into this field).
    primaryColor: v.optional(v.object({ hex: v.string(), name: v.string() })),
    // Ordered most-prominent-first.
    colors: v.optional(v.array(v.object({ hex: v.string(), name: v.string() }))),
    // "LIGHT" | "DARK", or unset (shown as "-" in the UI).
    colorShade: v.optional(v.string()),
    // Recommended colors for the OTHER pieces of an outfit built around
    // this item — see buildPairingGuidance/resolvePairColors in
    // convex/analyze.ts. Ordered strongest-first, at most one entry per
    // broad color family, and `name`/`hex` always come from the shared
    // ITEM_COLOR_PALETTE rather than from the model, so every suggestion is
    // a color the closet can actually contain.
    complementaryColors: v.optional(
      v.array(
        v.object({
          // Optional so older items analyzed before we removed clothing-type
          // tagging (e.g. "PANTS", "SHOES") still pass schema validation.
          // New analyses never set this field.
          category: v.optional(v.string()),
          hex: v.string(),
          name: v.string(),
          // "EXCELLENT" | "STRONG" | "GOOD" — how strong the pairing is,
          // so an excellent match is distinguishable from a merely
          // acceptable one rather than the list being a flat ranking.
          // Optional because items analyzed before tiers existed have
          // entries without it; the UI treats a missing tier as unlabeled
          // rather than guessing one.
          tier: v.optional(v.string()),
        })
      )
    ),
    // Shown as "Times worn" on the item detail page. Initialized to 0 at
    // createItem time, and counted up (or back down) with WORE IT TODAY on
    // any outfit the piece is in (setWornToday in convex/outfits.ts).
    timesWorn: v.optional(v.number()),
    // The demo's example pieces only (convex/demoNumbers.ts): the wears made
    // up for one, each as how many days ago it was, so that the last 60 days
    // are always full whenever the demo's opened. Counted in timesWorn, and
    // taken back out with the first piece of your own (convex/examples.ts).
    demoWears: v.optional(v.array(v.number())),
    // OUT OF SEASON in VIEW UTILIZATION on the analytics page, set by hand and
    // by nothing else: UTILIZATION leaves the piece out (convex/utilization.ts).
    outOfSeason: v.optional(v.boolean()),
    // Heart toggle on the closet grid tile. Optional rather than defaulted so
    // every item that already exists stays valid without a migration — an
    // unset value and `false` mean the same thing everywhere it's read, and
    // toggleFavorite in convex/items.ts writes an explicit boolean the first
    // time a piece is hearted. Set by hand only; nothing in the AI analysis
    // touches it.
    favorite: v.optional(v.boolean()),
    // Only ever set for SHOES items — true if the AI determined the shoe's
    // toe points left in the photo, so the display (grid + item detail) knows
    // to flip it horizontally so every shoe in the closet reads as pointing
    // right. Unset for every other category, and unset until the item has
    // been analyzed at least once.
    needsFlip: v.optional(v.boolean()),
    // Pants only, and never shown: whether they have visible belt loops, from
    // their analysis (convex/analyze.ts). Drawstring or elastic pants don't,
    // so BUILD OUTFIT's shuffles never put a belt with them
    // (app/outfits/new/shuffle.ts, which reads older pants' words instead).
    beltLoops: v.optional(v.boolean()),
    // The back photo goes first: on the piece's closet tile, and first of its
    // photos on its page. FIRST PHOTO in the edit menu, which offers it only
    // when there's a back photo; unset is the front first. A piece with no
    // back photo shows its front, whatever this says.
    backFirst: v.optional(v.boolean()),
    // The AI's best-effort guess at the item's BRAND alone — "Nike",
    // "New Era", "Dior" — never a specific product/model. Only ever
    // requested for SHOES and the ACCESSORIES/HATS and
    // ACCESSORIES/FRAGRANCES subcategories (see wantsBrand in
    // convex/analyze.ts), where a photo realistically carries a legible
    // logo or an iconic enough design. Left unset whenever the AI wasn't
    // confident, or the item's (category, subcategory) is out of scope —
    // never a placeholder/guessed value.
    //
    // It can also be typed in from the edit menu, on any piece. Analysis
    // only replaces it on the pieces it looks for a brand on.
    brand: v.optional(v.string()),
    // The size on the piece's label — "M", "32x30", "10.5", "100 ML". Typed
    // in from the edit menu; nothing else sets it.
    size: v.optional(v.string()),
    // What shape it's in: CONDITION in the edit menu, typed in by hand and
    // set by nothing else. Unset is unknown. The analytics page's PIECE
    // QUALITY takes it into account (convex/wardrobeReview.ts).
    condition: v.optional(v.union(v.literal("NEW"), v.literal("GOOD"), v.literal("WORN"))),
    // A sentence or two about the piece, written by analysis: the fabric, the
    // details in the photo (a graphic, embroidery, hardware) and the cut, or
    // for a fragrance, how it reads. ABOUT on the piece's page. Every
    // analysis replaces it, and clears it if none came back, so it can't go
    // on describing an old photo.
    description: v.optional(v.string()),
    // DEPRECATED — superseded by `brand` above. Held a specific brand +
    // product/model guess ("Nike Air Force 1", "Dior Sauvage") back when
    // the AI was asked to pin the exact product. That proved both harder
    // and less useful than just the brand: naming the model required
    // evidence distinguishing it from everything else in the same brand's
    // lineup, so a plainly legible logo on its own still had to return
    // nothing.
    //
    // Kept in the schema ONLY so items still carrying an old value keep
    // passing schema validation — nothing reads it any more, and
    // saveAnalysis actively clears it whenever it writes `brand` (see
    // convex/items.ts), so it empties out on its own as in-scope items get
    // re-analyzed. Safe to drop from the schema once no document has it.
    productId: v.optional(v.string()),
    // Its styles: one to three of the outfits' tags (Streetwear, Workwear…,
    // convex/outfitTags.ts), lowercase, from its analysis or
    // convex/pieceTags.ts. [] when it was asked and none fitted; missing
    // until then. BUILD OUTFIT's shuffles go by them.
    tags: v.optional(v.array(v.string())),

    // ---- Fragrance-only analysis ----------------------------------------
    // Everything below is only ever set for ACCESSORIES/FRAGRANCES items
    // (see wantsFragranceProfile in convex/analyze.ts). A fragrance has no
    // meaningful silhouette or material, so the item detail page swaps those
    // rows out for these; they stay unset — and unrendered — for every other
    // category. All optional, so items analyzed before this shipped and
    // every non-fragrance item still validate.

    // The scent pyramid. Each tier holds a few short note names ("bergamot",
    // "oakmoss"), ordered most to least prominent within that tier.
    fragranceNotes: v.optional(
      v.object({
        top: v.array(v.string()),
        middle: v.array(v.string()),
        base: v.array(v.string()),
      })
    ),
    // How long the fragrance is detectable on skin at all, as a short range
    // e.g. "8-10 HOURS". This is what the PERFORMANCE row displays.
    longevity: v.optional(v.string()),
    // How long NOTICEABLE PROJECTION lasts before it drops to a skin scent —
    // always shorter than `longevity` above, and validated as such (see
    // resolveFragranceProfile in convex/analyze.ts).
    //
    // Not currently displayed: the panel shows projection strength and
    // longevity, which are the two figures people actually quote. It's still
    // stored because producing it is what forces the model to separate throw
    // from lifespan instead of reporting one number twice — and having it on
    // the document means it can be surfaced later without a re-analysis.
    projectionTime: v.optional(v.string()),
    // "STRONG" | "MEDIUM" | "LOW" — how far the fragrance throws overall.
    projection: v.optional(v.string()),
    // When this fragrance is most appropriate to wear. Each array holds the
    // AI's SELECTED recommendations for that category, ordered strongest
    // first, drawn from a fixed option list per category (see
    // FRAGRANCE_WHEN_CATEGORIES in convex/analyze.ts, mirrored in
    // app/item/[id]/page.web.tsx). The UI shows these selections collapsed by
    // default and reveals the unselected remainder of each list on click, so
    // what's stored here is deliberately just the picks, not the whole list.
    whenToApply: v.optional(
      v.object({
        timeOfDay: v.array(v.string()),
        season: v.array(v.string()),
        temperature: v.array(v.string()),
        setting: v.array(v.string()),
        // Outfit AESTHETICS this fragrance suits ("Elevated Casual",
        // "Dark / Edgy") — judged from the scent's character, never from the
        // color or look of the bottle.
        outfit: v.array(v.string()),
      })
    ),

    analyzedAt: v.optional(v.number()),
    createdAt: v.number(),

    // Written for a short while by an Add Item form that left the category to
    // analysis, and no longer read or written: the form now has you pick it,
    // and checks it against the photo first. It stays so any piece still
    // carrying it matches the schema.
    autoSort: v.optional(v.union(v.literal("CATEGORY"), v.literal("TYPE"))),

    // One of the example pieces a new device starts with (a copy of the
    // sample closet, convex/sample.ts). Adding a piece of your own takes the
    // examples of its category away, along with the outfits made with them;
    // REMOVE EXAMPLE PIECES takes them all (convex/examples.ts).
    example: v.optional(v.boolean()),

    // How light the photo on the piece's closet tile reads, 0 black to 100
    // white (lightness in convex/lookImages.ts), for the closet's COLOR sort,
    // lightest first; and the id of the photo that was, so a new one is
    // measured again (convex/tone.ts). A plain string rather than a file
    // link: it only names the photo, so backups and the sample don't treat
    // it as one more file to carry.
    tone: v.optional(v.number()),
    toneOf: v.optional(v.string()),

    // SHARE on its page: the link that shows the piece to anyone who has it,
    // read-only (convex/pieceShare.ts, app/piece/[token]/page.web.tsx); unset when
    // it isn't shared. Made in the browser, like an outfit's, and left out of
    // backups and the sample closet. `sharePrice`: whether the link shows
    // what it cost (INCLUDE PRICE in its SHARE window).
    shareToken: v.optional(v.string()),
    sharePrice: v.optional(v.boolean()),

    // When it was deleted, while it's in RECENTLY DELETED (convex/deleted.ts),
    // where its owner is the closet's bin.
    deletedAt: v.optional(v.number()),

    // The browser this piece belongs to: its private key (convex/device.ts).
    // Every function reads and writes only the caller's own documents, so
    // each device has a closet of its own. Optional because the closet from
    // before each device got its own has none: claimOldCloset hands it to a
    // device (convex/ai.ts). The same goes for every table below.
    owner: v.optional(v.string()),
  })
    .index("by_owner", ["owner"])
    .index("by_uncut", ["owner", "uncut"])
    .index("by_shareToken", ["shareToken"])
    .index("by_deletedAt", ["deletedAt"]),

  outfits: defineTable({
    shirtId: v.optional(v.id("items")),
    // A long sleeve worn under the shirt, when that's a T-shirt or a button
    // up. On its own a long sleeve is the shirt, as it was before there could
    // be two.
    longSleeveId: v.optional(v.id("items")),
    pantsId: v.optional(v.id("items")),
    shoesId: v.optional(v.id("items")),
    // The outfit builder's two outerwear layers: OUTERWEAR 1, the one worn
    // underneath (a hoodie), and OUTERWEAR 2 over it (any other outerwear).
    // Outfits from before there were two only ever have jacketId.
    hoodieId: v.optional(v.id("items")),
    jacketId: v.optional(v.id("items")),
    // The builder's HAT, CHAIN and BAG, at most one of each. Outfits from
    // before the builder had those rows can hold any accessories here.
    accessoryIds: v.array(v.id("items")),
    name: v.optional(v.string()),
    description: v.optional(v.string()),
    kind: v.optional(v.string()),
    // The overall rating, to one decimal place: the weighted average of the
    // seven criteria below (convex/analyzeOutfit.ts CRITERIA). Outfits rated
    // before those have the average of the three scores, or a whole number.
    rating: v.optional(v.number()),
    // The three scores the app shows, each 1-10 with a sentence or two:
    // cohesion (colour and texture), silhouette (proportions and footwear),
    // style (aesthetic cohesion, balance and finishing details). Since the
    // seven criteria, each is the weighted average of the ones it gathers.
    scores: v.optional(v.object({ cohesion: v.number(), silhouette: v.number(), style: v.number() })),
    scoreNotes: v.optional(v.object({ cohesion: v.string(), silhouette: v.string(), style: v.string() })),
    // The seven criteria, each scored 1-10 with its reason, that the rating
    // and the three scores are worked out from.
    criteria: v.optional(v.object({ silhouette: v.number(), color: v.number(), aesthetic: v.number(), balance: v.number(), texture: v.number(), footwear: v.number(), finishing: v.number() })),
    criteriaNotes: v.optional(v.object({ silhouette: v.string(), color: v.string(), aesthetic: v.string(), balance: v.string(), texture: v.string(), footwear: v.string(), finishing: v.string() })),
    // From before a fragrance was weighed into whenToWear: how its scent
    // suited the outfit. Nothing shows it; rating the outfit again clears it.
    fragranceNote: v.optional(v.string()),
    // The impression the outfit gives of whoever wears it: a sentence or two,
    // and 3-4 words or short phrases for it (OVERVIEW on its page).
    vibe: v.optional(v.string()),
    vibes: v.optional(v.array(v.string())),
    // From before the three scores: five sub-scores, and the three "biggest"
    // lines below, which nothing showed. Rating an outfit again clears them.
    ratingBreakdown: v.optional(
      v.object({
        silhouette: v.number(),
        color: v.number(),
        proportion: v.number(),
        cohesion: v.number(),
        footwearAccessories: v.number(),
      })
    ),
    strengths: v.optional(v.array(v.string())),
    weaknesses: v.optional(v.array(v.string())),
    suggestions: v.optional(v.array(v.string())),
    biggestStrength: v.optional(v.string()),
    biggestWeakness: v.optional(v.string()),
    highestImpactImprovement: v.optional(v.string()),
    whenToWear: v.optional(v.string()),
    // The outfit page's SEASON, OCCASION and STYLE, each from a fixed list
    // (convex/analyzeOutfit.ts), filled in when it's rated.
    seasons: v.optional(v.array(v.string())),
    occasions: v.optional(v.array(v.string())),
    styles: v.optional(v.array(v.string())),
    // Its tags (CASUAL, EVERYDAY...): two from its rating, until they've been
    // changed on its page (tagsEdited), after which a new rating leaves them.
    tags: v.optional(v.array(v.string())),
    tagsEdited: v.optional(v.boolean()),
    analyzedAt: v.optional(v.number()),
    // The latest request to rate it, which runs as soon as the outfit is
    // saved, and why it failed if it did. Its page shows ANALYZING while the
    // request is still running.
    analysisJob: v.optional(v.id("_scheduled_functions")),
    analysisError: v.optional(v.string()),
    // When that was, so only an outfit asked about lately is checked on.
    analysisAskedAt: v.optional(v.number()),
    // It has its name already, though the rest of its rating is still to come
    // (nameIt in convex/analyzeOutfit.ts).
    namedEarly: v.optional(v.boolean()),
    // A piece of it has left the closet since it was rated: it's rated again
    // when its page is next opened (outfits.getOutfit's `due`).
    needsAnalysis: v.optional(v.boolean()),
    // The outfit's picture: the builder's model in its stance, wearing the
    // outfit (convex/look.ts), made when it's saved. The outfits page
    // shows it as the outfit's icon. With the latest request to make it, and
    // why that failed if it did. An outfit with neither a picture nor a
    // request is from before there were pictures (outfits.makeMissingLooks).
    lookImageId: v.optional(v.id("_storage")),
    lookJob: v.optional(v.id("_scheduled_functions")),
    lookError: v.optional(v.string()),
    // When it failed: one turned away for the day's free allowance is asked
    // for again once that's renewed, at midnight UTC.
    lookFailedAt: v.optional(v.number()),
    // Which kind of picture lookImageId is (LOOK_VERSION in convex/outfits.ts).
    // One of an older kind is made again (outfits.makeMissingLooks).
    lookVersion: v.optional(v.number()),
    // Its pieces laid out flat, as one picture rather than each piece's photo
    // (components/FlatLay.tsx), made in the browser (app/smallPhotos.ts), and
    // what it's of (pictureKeyOf in convex/outfits.ts): once that isn't what
    // the outfit's made of, it isn't shown, and another's made. Left out of
    // backups, as a piece's small copies are.
    pictureId: v.optional(v.id("_storage")),
    pictureOf: v.optional(v.string()),
    // Bookmarked: FAVORITES on the outfits page.
    favorite: v.optional(v.boolean()),
    // How many times it's been worn, when it was last worn (RECENTLY WORN on
    // the outfits page), and when before that: kept up with its days in
    // `wears` (convex/wears.ts) since there's a calendar; an outfit worn
    // before then has only these two, until its days are written from them.
    timesWorn: v.optional(v.number()),
    lastWornAt: v.optional(v.number()),
    previousWornAt: v.optional(v.number()),
    // SHARE: the link that shows the outfit to anyone who has it, read-only
    // (outfits.sharedOutfit, app/look/[token]/page.web.tsx); unset when it isn't
    // shared. Made in the browser, like a device's key, and left out of
    // backups and the sample closet, so no two outfits ever have the same.
    shareToken: v.optional(v.string()),
    // As a piece's.
    deletedAt: v.optional(v.number()),
    createdAt: v.number(),
    owner: v.optional(v.string()),
  })
    .index("by_owner", ["owner"])
    .index("by_shareToken", ["shareToken"])
    .index("by_deletedAt", ["deletedAt"]),

  // Each day an outfit was worn: the CALENDAR on the outfits page
  // (convex/wears.ts), from WORE IT TODAY or a day picked on it. `day` is the
  // day where it was worn, "YYYY-MM-DD", as the phone saw it; `at` when, for
  // RECENTLY WORN: then, for today, or midday, for a day logged afterwards.
  // `selfieId`: a photo of the fit that day, private to the closet unless
  // SHOW MY FIT PICTURES is on (convex/profiles.ts). `hidden`: SHARE switched
  // off on that day, so it's left out of the calendar others see, whatever
  // SHOW MY CALENDAR says. Unset is shared. `pieces`: what the outfit was made
  // of that day, once its pieces have been changed since; unset, they haven't.
  wears: defineTable({
    owner: v.string(),
    outfitId: v.id("outfits"),
    day: v.string(),
    at: v.number(),
    selfieId: v.optional(v.id("_storage")),
    hidden: v.optional(v.boolean()),
    pieces: v.optional(v.array(v.id("items"))),
  })
    .index("by_owner", ["owner", "day"])
    .index("by_outfit", ["outfitId", "day"]),

  // The stars (1-5) people who opened an outfit's share link gave it
  // (outfits.rateShared), one per browser, which can change its mind. Only
  // the outfit's own closet sees them, added up (outfits.visitorRatings).
  // `rater` is the visiting browser's key, never shown to anyone. They go
  // with the outfit, and aren't part of a backup: they're other people's.
  visitorRatings: defineTable({
    outfitId: v.id("outfits"),
    rater: v.string(),
    stars: v.number(),
    ratedAt: v.number(),
  })
    .index("by_outfit_rater", ["outfitId", "rater"])
    // What one browser gave, to delete with its closet (convex/closet.ts).
    .index("by_rater", ["rater"]),

  // The stars (1-5) people who opened a piece's share link gave it
  // (pieceShare.ratePiece), as visitorRatings is for outfits: one per
  // browser, only its own closet sees them added up, and not part of a
  // backup.
  pieceRatings: defineTable({
    itemId: v.id("items"),
    rater: v.string(),
    stars: v.number(),
    ratedAt: v.number(),
  })
    .index("by_item_rater", ["itemId", "rater"])
    .index("by_rater", ["rater"]),

  // A collection of outfits you've made and named yourself (+ OTHER under
  // COLLECTIONS on the outfits page; convex/collections.ts), listed below
  // the ones made from each outfit's style. An outfit can be in any number
  // of them, and deleting one leaves its outfits alone.
  collections: defineTable({
    name: v.string(),
    outfitIds: v.array(v.id("outfits")),
    createdAt: v.number(),
    owner: v.optional(v.string()),
  }).index("by_owner", ["owner"]),

  // One row per device. The person's own measurements, used to read a size
  // chart against. Height/weight/sex are what the form asks for up front
  // because almost everyone knows those; the tape measurements below are
  // optional and, where present, REPLACE the estimate rather than
  // supplementing it (see convex/sizing.ts) — a number you measured beats
  // any number inferred from height and weight.
  //
  // Everything is stored in metric regardless of what the form displays.
  // The unit toggle is a display preference only, so switching it can never
  // alter a saved figure.
  bodyProfile: defineTable({
    heightCm: v.optional(v.number()),
    weightKg: v.optional(v.number()),
    // "MALE" | "FEMALE". Not a boolean: size charts are published per
    // gendered size run, and a chart read as a men's run has to be compared
    // against men's proportions.
    sex: v.optional(v.string()),
    // "IMPERIAL" | "METRIC" — which units the form shows. Display only.
    units: v.optional(v.string()),
    // Optional tape measurements, in cm. Body measurements, not garment.
    chestCm: v.optional(v.number()),
    waistCm: v.optional(v.number()),
    hipCm: v.optional(v.number()),
    inseamCm: v.optional(v.number()),
    shoulderCm: v.optional(v.number()),
    sleeveCm: v.optional(v.number()),
    // "SNUG" | "TRUE_TO_SIZE" | "RELAXED". Shifts the target garment width,
    // so the same chart can recommend different sizes for two people with
    // identical measurements who like their clothes differently.
    fitPreference: v.optional(v.string()),
    updatedAt: v.number(),
    owner: v.optional(v.string()),
  }).index("by_owner", ["owner"]),

  // One uploaded size chart — a photo or screenshot of a brand's size table,
  // plus what was read off it and the fit verdict computed from it.
  sizeCharts: defineTable({
    label: v.optional(v.string()),
    brand: v.optional(v.string()),
    // SWEATER / HOODIE / JACKET / PANTS / … see GARMENT_TYPES in
    // convex/fitMath.ts. Decides which body measurement drives the size pick
    // and how much ease the garment is expected to carry.
    garmentType: v.string(),
    imageId: v.id("_storage"),

    // ---- what the vision pass read off the image ----
    // "CM" | "IN", as printed on the chart. Values below are normalized to
    // cm on the way in, so this is kept only so the UI can say which unit
    // the original was in.
    chartUnit: v.optional(v.string()),
    // THE single most important field on this table. A size chart's "chest"
    // column is one of two completely different things: the chest the
    // garment is meant to FIT (body), or the chest the garment itself
    // MEASURES laid flat (garment). The same 56cm means a size M in one
    // reading and a size XXL in the other, so guessing here is the main way
    // chart-reading goes wrong. "BODY" | "GARMENT".
    measurementBasis: v.optional(v.string()),
    // "MENS" | "WOMENS" | "UNISEX" — which size run the chart publishes.
    sizeRun: v.optional(v.string()),
    // The actual printed words the BODY/GARMENT call above was made from
    // ("to fit chest", "garment measured flat"). Stored so the UI can show
    // what the reading was based on rather than asking anyone to take it on
    // faith, and asked for BEFORE the call itself in the prompt so the
    // answer follows the evidence instead of the reverse.
    basisEvidence: v.optional(v.string()),
    // Column names vary endlessly by brand ("body length", "HPS to hem",
    // "1/2 chest"), so rows are stored as free-form name/value pairs rather
    // than fixed columns. Values are cm.
    sizes: v.optional(
      v.array(
        v.object({
          label: v.string(),
          measurements: v.array(
            v.object({
              // One of the canonical names in CANONICAL_MEASUREMENTS
              // (convex/fitMath.ts), so the comparison code never has to
              // pattern-match a brand's wording.
              name: v.string(),
              // Full circumference (or full length) in cm. Charts that print
              // half-measures — "1/2 chest", "pit to pit", or just "width" —
              // are doubled on the way in, which is why `printedAs` is kept:
              // the number here will not match the number on the image.
              value: v.number(),
              printedAs: v.optional(v.string()),
              // Whether `value` is twice what the chart printed. Recorded
              // rather than re-derived from `printedAs` in the UI, so the
              // table marks exactly the columns the arithmetic actually
              // doubled instead of a second guess at the same question.
              doubled: v.optional(v.boolean()),
              // The figure exactly as the chart prints it, in `chartUnit` —
              // before the unit conversion, before any doubling, before the
              // scale repair. `value` is the number the arithmetic needs and
              // this is the number on the image, and when the two disagree
              // the only way to check the reading against the picture is to
              // have kept both. Optional because charts read before this
              // field existed don't carry it.
              printedValue: v.optional(v.number()),
            })
          ),
        })
      )
    ),
    // Anything about the chart worth surfacing but not expressible as a
    // number — e.g. "lengths are listed for the tall fit only".
    readNotes: v.optional(v.string()),
    readError: v.optional(v.string()),
    readAt: v.optional(v.number()),

    // Whether you've deliberately kept this chart. A chart is written as soon
    // as it's added, because reading the image needs a row and a stored blob
    // to work from — but until this is set it's a draft: the numbers above
    // are provisional and the switcher marks it UNSAVED.
    //
    // Note what this does NOT do: it never freezes the recommendation. What a
    // saved chart keeps is the table that was read off the image. The size it
    // suggests is still derived on every read from your current measurements,
    // so it moves when you do.
    saved: v.optional(v.boolean()),

    // No fit verdict is stored here on purpose. Picking a size from `sizes`
    // above plus bodyProfile is pure arithmetic over two small documents
    // (convex/fitMath.ts), so the query computes it on read instead. That
    // costs nothing, and it removes the whole staleness problem a stored
    // verdict creates: edit your weight and every chart's recommendation
    // re-renders immediately, with no way for a saved figure to disagree
    // with the measurements it was derived from.

    createdAt: v.number(),
    owner: v.optional(v.string()),
  }).index("by_owner", ["owner"]),

  // When the closet was last backed up (EXPORT under BACKUP in SETTINGS).
  // One row per device, written by convex/backup.ts. The backup file itself
  // never comes here: it goes from the browser straight to wherever you save
  // it. Not itself part of a backup, so restoring one doesn't change it.
  backupStatus: defineTable({
    lastExportedAt: v.number(),
    owner: v.optional(v.string()),
  }).index("by_owner", ["owner"]),

  // From when AI took a passcode: the devices that had unlocked it. Nothing
  // reads it any more, since AI is on for every device; it stays so rows
  // already in it still have a table to belong to. Not part of a backup.
  unlockedDevices: defineTable({
    owner: v.string(),
    unlockedAt: v.number(),
  }).index("by_owner", ["owner"]),

  // Photos being enhanced, from being asked for till the new one's on the piece
  // (convex/enhancements.ts, which says what each `step` is). `of` is the plain
  // photo it's made of, `input` what's sent to Google if that isn't it, and
  // `raw` what came back, which are only there meanwhile. `waits`: it's a back,
  // to be made once its front has been, so as to match it. `aside`: it's to be kept but not
  // shown, the switch having been turned off since. `by` and `since`: which
  // browser's doing its part. Not part of a backup.
  enhancements: defineTable({
    owner: v.string(),
    item: v.id("items"),
    side: v.union(v.literal("front"), v.literal("back")),
    of: v.id("_storage"),
    step: v.union(v.literal("asked"), v.literal("making"), v.literal("made"), v.literal("failed")),
    input: v.optional(v.id("_storage")),
    backdrop: v.optional(v.union(v.literal("WHITE"), v.literal("GREY"))),
    shape: v.optional(v.object({ coverage: v.number(), aspect: v.number() })),
    raw: v.optional(v.id("_storage")),
    waits: v.optional(v.boolean()),
    error: v.optional(v.string()),
    aside: v.optional(v.boolean()),
    by: v.optional(v.string()),
    since: v.optional(v.number()),
    at: v.number(),
  })
    .index("by_owner", ["owner"])
    .index("by_item", ["item", "side"]),

  // How much AI each device has used today, and all visitors together
  // (owner VISITORS): convex/aiBudget.ts. A day is a UTC date, "2026-12-10".
  // Not part of a backup.
  aiUse: defineTable({
    day: v.string(),
    owner: v.string(),
    // "selfie": fit selfies added to the calendar that day (convex/wears.ts),
    // which aren't AI but are capped the same way, "follow": people followed
    // or asked to follow (convex/follows.ts), and "report": what's been
    // reported (convex/reports.ts).
    kind: v.union(
      v.literal("claude"),
      v.literal("image"),
      v.literal("enhance"),
      v.literal("selfie"),
      v.literal("follow"),
      v.literal("report")
    ),
    count: v.number(),
  }).index("by_day_owner_kind", ["day", "owner", "kind"]),

  // A closet's latest RATE MY WARDROBE on the analytics page: what AI made
  // of the parts of its rating that take taste (convex/wardrobeReview.ts,
  // convex/rateWardrobe.ts), one row per device. `fingerprint` is of the
  // closet as it was sent, so the page can say when it has changed since.
  // Not part of a backup: it's worked out from the closet, and rated again
  // in a moment.
  wardrobeReviews: defineTable({
    owner: v.string(),
    reviewedAt: v.number(),
    fingerprint: v.string(),
    pieces: v.number(),
    // The pieces' design, construction and condition: the average of the
    // ones AI could judge, and how many that was. Unset if it couldn't
    // judge any.
    quality: v.optional(v.object({ score: v.number(), rated: v.number(), why: v.string() })),
    individuality: v.object({ score: v.number(), why: v.string() }),
    materials: v.object({ score: v.number(), why: v.string() }),
  }).index("by_owner", ["owner"]),

  // Whether a closet's photos and details may be sent to AI: its answer to
  // being asked, one row each (convex/aiChoice.ts). No row is not having been
  // asked. Not part of a backup.
  aiChoices: defineTable({
    owner: v.string(),
    on: v.boolean(),
    at: v.number(),
  }).index("by_owner", ["owner"]),

  // Every file the sample closet uses (convex/sample.ts). A closet that
  // loaded the sample shares them, so they're never deleted with a piece,
  // a photo or an outfit's picture. Not part of a backup.
  sampleFiles: defineTable({
    file: v.id("_storage"),
  }).index("by_file", ["file"]),

  // Accounts: one for each Google or Apple account that's signed in, and the
  // closet it opens (convex/accounts.ts). `closet` is the closet's key, as
  // `owner` is elsewhere; no two accounts have the same one. `label` is the
  // email address with most of it hidden, only to tell one account from
  // another: the address itself isn't kept. Not part of a backup.
  users: defineTable({
    service: v.union(v.literal("google"), v.literal("apple")),
    label: v.optional(v.string()),
    closet: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_closet", ["closet"]),

  // Whose each stored file is: claimed for a closet when it's first used, so
  // nobody can put someone else's photo on a piece of their own, and delete
  // it with the piece (convex/files.ts). Files from before this have no row,
  // and can't be claimed. Not part of a backup.
  fileOwners: defineTable({
    file: v.id("_storage"),
    owner: v.string(),
  })
    .index("by_file", ["file"])
    .index("by_owner", ["owner"]),

  // A closet's profile, if it's made one (convex/profiles.ts): what other
  // people see of it. `username` is unique, in lowercase. `isPrivate`: only
  // approved followers see its posts. `showCalendar`: its followers see what
  // was worn on which days too, but for what's `hidden` (wears), and with
  // `showFitPics` the selfies on them.
  // `followers` and
  // `following` count the rows of `follows` that say "following". Never sent
  // out with its owner, which is the closet's key. Not part of a backup.
  profiles: defineTable({
    owner: v.string(),
    username: v.string(),
    name: v.optional(v.string()),
    // Not asked for or shown to anyone now: LOG STREAK is where it was. What
    // had been written is still here.
    bio: v.optional(v.string()),
    pictureId: v.optional(v.id("_storage")),
    // The wide photo across the top of it.
    bannerId: v.optional(v.id("_storage")),
    isPrivate: v.boolean(),
    showCalendar: v.boolean(),
    // SHOW MY FIT PICTURES, only ever on with the calendar. Unset is off.
    showFitPics: v.optional(v.boolean()),
    // SUGGEST MY PROFILE switched off: it's never in anyone's SUGGESTED
    // (convex/follows.ts). Unset is on.
    notSuggested: v.optional(v.boolean()),
    followers: v.number(),
    following: v.number(),
    createdAt: v.number(),
    // When its notifications were last looked at (convex/notices.ts): any
    // since are new.
    noticesSeenAt: v.optional(v.number()),
    // It's one that reports go to (convex/reports.ts). Only ever set from the
    // terminal.
    moderator: v.optional(v.boolean()),
    // Its closet has no daily limit on AI (convex/aiBudget.ts): the owner's
    // own. Only ever set from the terminal.
    noAiLimit: v.optional(v.boolean()),
  })
    .index("by_owner", ["owner"])
    .index("by_username", ["username"])
    // For PEOPLE's search (convex/follows.ts).
    .searchIndex("by_name", { searchField: "name" }),

  // Who follows whom, or has asked to (convex/follows.ts). Not part of a
  // backup.
  follows: defineTable({
    follower: v.id("profiles"),
    followed: v.id("profiles"),
    status: v.union(v.literal("asked"), v.literal("following")),
  })
    .index("by_pair", ["follower", "followed"])
    .index("by_follower", ["follower", "status"])
    .index("by_followed", ["followed", "status"]),

  // A profile's notifications (convex/notices.ts), but for follow requests,
  // which are read off `follows`. `from`: who did it. One of a rating has
  // nobody: whoever's rated isn't told who by, so that isn't even kept here.
  // Each goes when what it's about does. Not part of a backup.
  notices: defineTable({
    to: v.id("profiles"),
    kind: v.union(v.literal("followed"), v.literal("accepted"), v.literal("liked"), v.literal("rated")),
    from: v.optional(v.id("profiles")),
    post: v.optional(v.id("posts")),
    at: v.number(),
  })
    .index("by_to", ["to", "at"])
    .index("by_from", ["from", "to"])
    .index("by_post", ["post", "kind"]),

  // Who's blocked whom (convex/follows.ts). By closet rather than profile, so
  // deleting a profile and making another doesn't get round it. Not part of a
  // backup.
  blocks: defineTable({
    owner: v.string(),
    blocked: v.string(),
  })
    .index("by_owner", ["owner", "blocked"])
    .index("by_blocked", ["blocked"]),

  // A piece or an outfit on its closet's profile (convex/posts.ts): one or
  // the other. It's shown as it is now, so it changes and goes with it.
  // `canLike` and `canRate`: whether people can like it, and give it stars,
  // picked as it's posted. `likes`, `raters` and `stars` add up `reactions`:
  // how many like it, how many gave it stars, and how many stars in all.
  posts: defineTable({
    owner: v.string(),
    itemId: v.optional(v.id("items")),
    outfitId: v.optional(v.id("outfits")),
    caption: v.optional(v.string()),
    // An outfit's: a selfie in it, taken for the post, for whoever sees the
    // post. Not the calendar's (wears, above), which nobody else sees.
    selfieId: v.optional(v.id("_storage")),
    // An outfit's: the day of the calendar it was posted for, marked worn as
    // it was. Only its closet's to know (wears.getWears).
    day: v.optional(v.string()),
    createdAt: v.number(),
    canLike: v.optional(v.boolean()),
    canRate: v.optional(v.boolean()),
    likes: v.optional(v.number()),
    raters: v.optional(v.number()),
    stars: v.optional(v.number()),
  })
    .index("by_owner", ["owner"])
    .index("by_item", ["itemId"])
    .index("by_outfit", ["outfitId"]),

  // What one person makes of a post: a like, 1 to 5 stars, or both. One row
  // each, gone when there's neither. Not part of a backup.
  reactions: defineTable({
    post: v.id("posts"),
    by: v.id("profiles"),
    liked: v.optional(v.boolean()),
    stars: v.optional(v.number()),
  })
    .index("by_post", ["post", "by"])
    .index("by_person", ["by"]),

  // A post, or a profile, that someone's reported (convex/reports.ts).
  // `username` is the profile's as it was. `owner` is who reported it, which
  // is never shown to anyone, and goes from here if they delete their closet.
  // `done` is what came of it: "gone" when it was deleted before anyone
  // looked. Not part of a backup.
  reports: defineTable({
    owner: v.optional(v.string()),
    profile: v.id("profiles"),
    username: v.string(),
    post: v.optional(v.id("posts")),
    reason: v.union(
      v.literal("nudity"),
      v.literal("hate"),
      v.literal("permission"),
      v.literal("pretending"),
      v.literal("spam"),
      v.literal("other")
    ),
    note: v.optional(v.string()),
    at: v.number(),
    done: v.optional(v.union(v.literal("kept"), v.literal("removed"), v.literal("gone"))),
  })
    .index("by_owner", ["owner"])
    .index("by_done", ["done", "at"])
    .index("by_profile", ["profile", "done"])
    .index("by_post", ["post", "done"]),

  // Closets whose profile was taken down for breaking the terms, which can't
  // make another. Not part of a backup.
  suspended: defineTable({
    owner: v.string(),
    at: v.number(),
  }).index("by_owner", ["owner"]),
})

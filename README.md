# Wardrober

[![CI](https://github.com/JS2-4/outfit-picker/actions/workflows/ci.yml/badge.svg)](https://github.com/JS2-4/outfit-picker/actions/workflows/ci.yml)

A digital closet. Photograph each item of clothing you own, and the app removes
the background, catalogues the piece, and helps you assemble and rate outfits
from it.

Built with Next.js, Convex and the Anthropic API.

<!-- Add 2-3 screenshots here: the closet grid, an item detail page, the outfit
     builder. They do more for a reader than any paragraph below. -->

## What it does

- **Try it straight away.** A new device starts with example pieces and
  outfits (a copy of the sample closet), so the outfit builder works before
  anything's been photographed. Each kind makes way for your own: your first
  shirt replaces the example shirts, and the outfits made with them. A small
  tips card on each page says where to start, and a small note under some
  things says what they do, each until it's put away (GOT IT, HIDE). Once
  they all have been, SETTINGS → TUTORIALS goes off by itself; switched back
  on, they're all there again, the photo guide in ADD ITEM included
  (`components/tipsLeft.ts` has the list, for adding one). What puts a card, the
  guide or a how-to away is held for a second, filling as it is, so nobody taps
  through them unread (`components/HoldButton.tsx`). A few seconds into someone's
  first piece loading, KEEP ADDING says they can add more meanwhile
  (`app/AddMoreTip.tsx`).
- **Demo mode.** While a closet is only example pieces, the app says so as
  soon as it opens, after the splash screen, once a visit: START MY WARDROBE,
  which clears the example pieces and the outfits made with them, or EXPLORE
  DEMO. An empty closet can load the sample again, and SETTINGS can
  START THE DEMO OVER, back to the sample as it was published. On a
  computer, a QR code in both opens the app on a phone.
- **A first look from three pieces.** A new closet asks for a shirt, pants and
  shoes, not a whole wardrobe. ADD ITEM starts on whichever of them is next (a
  suggestion, changed with a tap), and a line over the closet says what's left,
  then opens the builder with all three picked. It counts pieces of your own
  that are done and have a photo, and goes with the first outfit or its ×
  (`app/firstLook.ts`).
- **Inside Instagram.** A link tapped in Instagram, TikTok or the like opens
  in that app's own browser, where Google won't sign anyone in, nothing can be
  added to the home screen, and a wardrobe started stays behind. There, TRY
  WARDROBER, LOG IN and SETTINGS have OPEN IN YOUR BROWSER, with the steps to
  do it by hand if the app ignores it (`components/OpenOutside.tsx`).
- **Share an outfit.** SHARE on an outfit's page makes a link anyone can
  open (`/look/…`), read-only: its picture and its pieces, not its analysis,
  nothing else of the closet, and a way into the app. Whoever opens it can
  give it 1 to 5 stars (one rating per browser, which they can change); only
  the outfit's own closet sees them, added up, in its SHARE window. STOP
  SHARING ends the link and keeps the stars.
- **Share a piece.** The same from a piece's page (`/piece/…`): its photos,
  name, brand and type, and what it cost only with INCLUDE PRICE in its SHARE
  window, with stars that only its closet sees (`convex/pieceShare.ts`).
- **Profiles.** PROFILE makes a page of your own (`/u/username`) to post
  pieces and outfits to, with a banner across its top, a photo, a grid of
  what you've posted, and your calendar. LOG STREAK is how many days in a row
  you've logged an outfit, shared or not, which anyone can see: a day missed
  ends it, and today isn't missed until it's over (`convex/wears.ts`).
  NEW POST can make a new outfit or piece first and come back with it. An
  outfit's post can have a selfie in it, taken as it's posted, for whoever sees
  the post, and marks it worn on the calendar on the day picked, with a copy of
  the selfie, unless that's switched off. Each post can take likes, 1 to 5
  stars, both or neither, chosen as it's posted: everyone sees the likes, and only
  you the stars. EDIT POST, in its •••, changes its caption and which of the
  two it takes; what it's been given already is kept, out of sight, while
  they're off. A tap on a post in the grid opens it with the rest of that
  profile's over and under it, to scroll through (`app/profile/PostsView.tsx`).
  Swiped back, the page shrinks into its place in the grid
  (`app/profile/swipeAway.ts`).
  Each has a share button, there and on the feed: the profile's link, opened
  at that post, for whoever can see the profile (`app/profile/ShareProfile.tsx`).
  One of your own has SAVE IMAGE there too: its selfie with the outfit on a card
  in the corner, or the outfit or piece by itself, with Wardrober's mark and
  name (`app/watermark.ts`) and the day it was worn (`app/profile/postPicture.ts`).
  It starts private: people ask to follow it, and only those
  you accept see the posts; switching PRIVATE PROFILE either way first says
  what that changes. SHOW MY CALENDAR lets followers see the outfits
  worn each day too, and SHOW MY FIT PICTURES the calendar's selfies. A
  profile's calendar is swiped from month to month, on the month's name, and
  stays on the one it's on until the profile's left (`app/outfits/Months.tsx`).
  Each outfit on a day has SHARE ON MY PROFILE, to keep that one out of it
  (`app/outfits/ShareWorn.tsx`). A post of yours says how many like it and what
  it's rated from the start, and the number of likes opens who they're from
  (`app/profile/Likes.tsx`). Anyone can be blocked.
  Making one takes signing in, while that's on. SETTINGS is the gear at its
  top.
- **Settings.** A menu of pages (PROFILE, ACCOUNT, APPEARANCE,
  NOTIFICATIONS, AI FEATURES, DATA & BACKUP, HELP & ABOUT) that open in the same
  card (`components/SettingsModal.tsx`), with SEARCH SETTINGS over them. A new
  setting goes in the list it searches too (`components/settingsSearch.ts`).
  Choosing which notifications to get isn't made yet, and NOTIFICATIONS says so.
- **AI only with a yes.** Before the first photo of someone's own goes to
  AI, the app asks (`components/AiPermission.tsx`), and USE AI in SETTINGS
  changes the answer. The server holds to it (`convex/aiChoice.ts`): without a
  yes, nothing's sent to Anthropic or Google, a piece keeps the name it's
  given and its plain cut-out, and an outfit goes unrated. A no also puts away
  the ratings AI had a part in, however old: an outfit's, sorting by it, and
  the wardrobe's, but for BALANCE, which is counted from the categories. Stars
  are people's, so they stay.
- **A wardrobe rating that knows what it doesn't know.** ANALYTICS rates the
  closet on five weighted things (`app/analytics/wardrobeRating.ts`). Pieces AI
  hasn't read are left out rather than counted as clashing, there's no overall
  until half of the rating is known, and under ten pieces it's called an early
  estimate.
- **Utilization.** At the top of ANALYTICS is how much of the closet's been
  worn in the last 60 days, by the calendar, each piece once
  (`app/analytics/utilization.ts`, `convex/utilization.ts`). It's an A from
  80%, a B from 60, a C from 40, and a D under that, once there's 60 days to go
  by; till then it says how far along it is, without a grade. A piece counts a
  week after it's added, and one switched to OUT OF SEASON in VIEW UTILIZATION
  doesn't. An outfit whose pieces are changed keeps the ones it was worn with on
  the days it's had, and one that's deleted takes its days with it. The rating
  has nothing to do with any of it.
  The demo's wears are made up, as so many days ago each, so it's always an A
  (`convex/demoNumbers.ts`): the first piece of your own takes them all back
  out, and none ever count towards yours.
- **Reports.** REPORT is in the menu of a post and of a profile, for anyone.
  Reports go to moderators, in their notifications, and `/reports` is where
  they keep it, or take the post or the whole profile down
  (`convex/reports.ts`). Make your own profile one, once, with
  `npm run live -- run reports:setModerator '{"username": "yours"}'`.
- **Offensive words.** A username, name or caption with one in it is
  refused, and others aren't shown a slur in a piece's or an outfit's name, its
  brand or its tags (`convex/wordFilter.ts`). The list's short, so that brands
  and garments get through. If it stops one it shouldn't, add it to `FINE`
  there.
- **Recently deleted.** A piece or an outfit that's deleted is kept for 30 days
  in SETTINGS → DATA & BACKUP → RECENTLY DELETED, with its photos, its days on
  the calendar and its place in outfits and collections, to put back
  (`convex/deleted.ts`; `convex/crons.ts` clears out what's had its 30 days,
  once a day). Its share link and its post go straight away and don't come back.
  The demo's own pieces aren't kept.
- **Delete everything.** DELETE MY CLOSET, in SETTINGS, deletes the closet, its
  photos, profile and account for good (`convex/closet.ts`).
- **The small print.** PRIVACY, TERMS and ACCESSIBILITY, linked from SETTINGS
  and TRY WARDROBER. Each has to stay true, so change it, and its date, along
  with anything it describes.
- **Feed.** FEED is what you and the people you follow have posted, newest
  first and in no other order. PEOPLE, beside it, finds someone by their username or
  name, and lists who you follow and who follows you. Under those are a few
  SUGGESTED: your followers, who your friends follow, and public profiles. A
  private profile's only suggested to someone who could see it in a list
  already, and none with SUGGEST MY PROFILE off (EDIT PROFILE).
  Over the posts, YOUR OUTFITS is what you wore each day of the week, from your
  calendar, for only you to see: a day opens what was worn on it, with a way to
  post it, or its sheet to add to it. The arrows, or a swipe on it, go to other
  weeks, and the feed's icon is on the days you've posted
  (`app/feed/YourWeek.tsx`). An outfit posted with a selfie shows that first,
  with the outfit in its corner, wherever the post's opened
  (`app/outfits/SelfieCover.tsx`). FEED LAYOUT, in SETTINGS → APPEARANCE, puts the
  posts side by side, with what each is coming out as it's pressed
  (`app/feed/Across.tsx`).
  A post of a piece with a back photo is swiped between the two. Pulled down
  from the top, FEED and PROFILE reload: a circle of lines lights
  up the further they're pulled, and let go with them all lit, it goes round
  until the server's answered (`components/PullToReload.tsx`).
- **Notifications.** The bell at the top of each section has a dot when
  there's something new: a request to follow you (answered there), a yes to
  yours, a new follower, a like, a rating. A rating's never says whose it is.
- **Getting around on a phone.** A glass bar floats over the bottom of the
  page with OUTFITS, WARDROBE, FEED and PROFILE, and a + that adds whatever the
  section's made of: a piece, an outfit or a post. The app opens on WARDROBE
  until you've saved an outfit, and on OUTFITS from then on
  (`components/OpensOn.tsx`). ANALYTICS is the chart at
  the top of OUTFITS and WARDROBE, and goes back to whichever it was opened
  from. The bar's 15% smaller while you scroll down, and its own
  size again as you scroll up or press it (`components/useSmallBar.ts`).
  Within a section, swiping left or right goes to the next of its tabs: the
  closet's categories, the outfits' four, POSTS and PEOPLE, a profile's posts
  and calendar. It never leaves the section (`components/SwipeTabs.tsx`). A piece's page goes to the piece before
  or after it the same way: the closet's, in the order it's sorted and filtered,
  or an outfit's, opened from one (`app/item/[id]/beside.ts`). On a photo with a
  back, that comes first. The photos beside what's open are loaded before
  they're swiped to (`app/loadAhead.ts`).
- **Catalogue.** Upload a photo; the background is removed in the browser and
  the garment is filed by the category and type you pick. Where the model
  cuts a hole in the piece (a sneaker's white stripes, read as backdrop
  showing through), the hole is put back from the photo unless it's the
  backdrop's colour, the white left showing between a belt's two turns is
  taken out, and the edge gets the piece's colour rather than a
  backdrop fringe (`app/matte.ts`). AI checks the photo
  against them, and when it looks like something else, switches to that and
  says so, with REVERT to put back what was picked. ENHANCE PHOTOS turns the front photo, and the back one if there is
  one, into the product photo a store would show of that side: clothes laid
  flat and squared up, shoes side on, bags and hats upright, belts wound round
  twice and stood on their edge. It's made from the photo as it was taken, not
  the cut-out, which can have lost a pale sleeve or a drawstring, and the back
  is made to match the front. The original
  is kept: a piece's edit menu has
  ENHANCED PHOTOS, a switch between the two, which the photos in the menu go
  by. Nothing's done till SAVE. Switched on for photos that haven't been, SAVE
  enhances them; switched off, it puts the originals back;
  and on again, the enhanced ones, unless REDO ENHANCEMENT under it is ticked,
  which makes new ones (`app/item/[id]/enhancePlan.ts`). Once it's started it
  finishes, whatever's done meanwhile (`convex/enhancements.ts`,
  `components/Enhancements.tsx`), and the piece's photo is its loading
  silhouette, on its page and on its closet tile, until the new one's there. A
  piece with a back photo can show its back first,
  on its closet tile and its page (FIRST PHOTO in its edit menu).
- **Sort and filter the closet.** Pieces are grouped by type (subcategory),
  under a heading each, however they're sorted or filtered, unless
  GROUP BY TYPE is off in SETTINGS → APPEARANCE. Sort by when they were added (the default),
  name, colour, or favourites first; the closet keeps the sort until it's
  changed, and goes back to RECENTLY ADDED when a piece is added, its
  loading tile in its type's place. Filter by type, or search by name.
- **Analyse.** Claude tags colour, material, silhouette and brand, writes a
  line about the piece, and suggests complementary colours for the rest of an
  outfit. A piece's page has its details, styling (those colours, and the
  pieces in your closet that come in them) and analytics in three tabs, and
  starts an outfit with it. Brand and size can be typed in from the edit menu.
  Its photo, tapped, opens by itself to be looked at closer
  (`components/PhotoViewer.tsx`): pinched, double-tapped or with + and −, then
  moved around with a finger.
- **Fragrances** get their own treatment: note pyramid, longevity, projection,
  and when to wear them, grounded with live web search. EDIT STYLING changes
  when that is, and what with.
- **Build outfits** from the catalogue. Each part of an outfit has its own
  slider (two outerwear layers, long sleeve, T-shirt or button up, pants,
  footwear, hat, accessories),
  and the part you're picking lights up on a line drawing of the model; click
  a part of the drawing, or a piece where the outfit's laid flat, to go to its
  slider (`pieceAt` in `app/outfits/flatLay.ts` goes by the garment, not its
  photo's empty corners). Parts you've picked something
  for show a shade lighter than the rest. A picked piece, tapped again, is
  taken out. A slider's pieces go by type, then
  the most worn first, and among those worn as much, the newest (`mostWornFirst`
  in `app/closetSort.ts`). Every slider takes one piece but
  ACCESSORIES, which takes several of everything but hats, though only one
  belt, bag, pair of sunglasses, scarf and fragrance (a second swaps for the
  first); jewelry and OTHER take as many as you like. A full outfit has a
  shirt, pants and footwear; without any of those, SAVE says what's missing
  and asks if it's to be saved as it is. A long sleeve can be the shirt, or go under a
  T-shirt or a button up. Everywhere, categories go outerwear, shirts,
  pants, footwear, accessories.
- **Shuffle.** Under the model, SHUFFLE puts an outfit together in the rows
  you haven't picked in yourself (again re-picks what it picked): a shirt at
  random, then pieces that go with it, by the colours each piece's analysis
  says go with it, by sharing a style tag, and by sense (no boots with
  shorts). A belt only goes with pants that have belt loops (a hidden flag
  their analysis sets), and a fragrance goes by its scent. The choosing runs
  on the device (`app/outfits/new/shuffle.ts`).
- **Guided shuffle.** Say where you're wearing it ("rooftop dinner, summer
  night"), add tags after commas if you like, and Claude picks an outfit from
  the closet around the pieces you've picked yourself, with a line on why
  folded into WHY THIS OUTFIT (`convex/pickOutfit.ts`, `convex/stylist.ts`).
  It reads what's known of each piece, not its photo, so it's a cent or two a
  time, and one of the day's AI uses. It answers with numbers from the list it's given, checked
  before they're used. Asked again, it picks something else.
- **Pieces have style tags,** one to three of the outfits' list, from their
  analysis. Pieces from before that are tagged all at once, in one
  text-only question to Claude, when BUILD OUTFIT opens
  (`convex/pieceTags.ts`).
- **Rated on save, and laid out flat.** Saving an outfit has it rated straight
  away (`convex/analyzeOutfit.ts`) on seven weighted criteria: silhouette and
  proportions 25%, colour 20%, aesthetic cohesion 20%, visual balance 15%,
  texture 10%, footwear 5%, accessories 5%. The overall score is worked out
  from them in code, and the page's COHESION, SILHOUETTE and STYLE each
  gather some of them. Each piece is judged by its layer and what it adds
  to the whole; a fragrance by its scent, never its bottle, and never in the
  score. Its name is asked for by itself at the same moment, which takes a
  fraction of the time (and under half a cent), so its card doesn't wait for
  the rating. It's rated again by itself whenever a piece is added, removed or
  swapped, with the same loading bars as a new outfit; one that lost a
  deleted piece is, the next time it's opened. Its picture, on its card and its page, is
  its pieces' own photos laid out flat the way resale apps show outfits:
  worn top to bottom, cap over the hood, the top's hem over the pants, the
  shoes over the hems, and beside it the jacket (very slightly bigger
  than the hoodie it goes over) and the shirt, with the bag and the smaller
  accessories in two columns under them (`app/outfits/flatLay.ts`). The
  accessories share the room that's left, so they never make the clothes
  smaller, short of ten or so of them. Nothing is generated for
  it, so it's there the moment the outfit's saved and always matches the
  pieces. Pictures of the outfit on the model are paused for now (Settings
  says so under OUTFIT VIEW, and MODEL in the builder can't be pressed); see below.
- **Small pictures in the grids.** A page of tiles doesn't download every
  piece's full photo (about 1MB) to show it the size of a stamp. Each photo has
  a small copy (about 30KB), and each outfit's laid-out pieces are one picture
  (about 80KB) rather than a photo apiece; the full photo loads when a piece is
  opened or swiped to. The browser makes them in the background, a little after
  the closet or the outfits page opens (`app/smallPhotos.ts`), for anything new,
  changed or from before there were any, and shows the photos themselves until
  then. They're deleted with what they're of, aren't in backups (they're made
  again), and a demo closet shares the sample's, so publish the sample after
  they've been made: a dry run says how many are missing. After changing how an
  outfit's laid out, add one to `PICTURE_VERSION` in `convex/outfits.ts`.
  Safari can't save WebP, so there `public/webp` does it.
- **Outfits page** in four tabs: ALL OUTFITS; COLLECTIONS; RECENTLY WORN, the
  ones you've pressed WORE IT TODAY on, which also counts a wear for each piece;
  and CALENDAR. Under them, SEARCH finds an outfit by its name or a piece in it,
  and SORT BY puts them by NAME, RECENTLY ADDED or FAVORITES, the ones you've
  hearted first (`app/outfits/ListControls.tsx`). Each card has a heart
  and a ••• menu (EDIT, DUPLICATE, ADD TO COLLECTION, DELETE), like the closet's
  tiles.
- **Collections** in a sidebar (a row along the top on a phone), one shown
  at a time and sortable: one for each style the analysis gave the outfits
  (Streetwear, Casual and so on), then collections of your own. + Other
  makes one, named as you like, picking its outfits from their pictures;
  its ••• edits or deletes it, and an outfit's ADD TO COLLECTION puts it in
  one (`convex/collections.ts`).
- **Tags** on each outfit, from a list of styles (Minimalist, Streetwear,
  Utility, Techwear, Gorpcore and so on, `convex/outfitTags.ts`): its
  analysis picks one to three, and the + on its page searches the list,
  with OTHER at the bottom for a tag of your own.
- **Opens on its icon.** Opening the app, on a phone or a computer, shows
  the Wardrober app icon alone on a plain screen until it's loaded, with a small
  pop, once a visit: not when moving between pages, or reloading the same tab
  (`components/SplashScreen.tsx`).

## Stack

| | |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS |
| Backend | Convex — schema, queries, mutations, actions, file storage |
| Sign-in (optional) | Google or Apple, through Convex Auth |
| AI | Anthropic API (Claude), with server-side web search for grounding |
| Images | `@imgly/background-removal` in a Web Worker |
| Photo clean-up (ENHANCE PHOTOS) | Google Nano Banana 3 on the Gemini API, optional, about 3.4¢ a photo |
| Outfit pictures (paused) | Cloudflare Workers AI (FLUX.2 [klein] 9B), optional |

## Notes on a few decisions

**Validation assumes the model is unreliable.** Analysis output is checked
server-side before it is stored: malformed time ranges are rejected, a
fragrance's projection cannot exceed its longevity, and colour suggestions are
resolved against a fixed palette so the model cannot return a colour the app is
unable to render.

**"I don't know" is a valid answer.** An early version had a validator that
rejected empty fragrance notes, which forced the model to invent them — two
unrelated fragrances came back with identical notes. The fix was an explicit
decline path plus web-search grounding, so the model returns nothing rather
than something plausible and wrong.

**Photo clean-up is Nano Banana 3.** ENHANCE PHOTOS sends the photo as it was
taken, at up to 2048px, and asks for the product photo a store would show of
that side, on a plain backdrop, back at 1K (`convex/enhance.ts`); the browser
cuts the result out and keeps it only if it came out cleanly
(`cutOutCleanly` in `app/matte.ts`). It used to send the cut-out, so whatever
background removal had taken off a piece was missing from its enhanced photo
too. A piece from before photos were kept as they were taken only has its
cut-out, so that's still what's sent for one, and what comes back is held up
against it. A back is made after its front and sent with it, to match its
colour, material, shape and light, and takes only what's on the back from its
own photo: made apart, they came back as two different pieces. It used to run on FLUX.2 [klein] 9B on Cloudflare's free
allowance, which only took photos under 512px and ran four steps, so it gave
back soft, partly made-up versions of the piece. Nano Banana 3 is paid (no
free tier), drawn from the Gemini project's prepaid credit; when that's spent
the clean-up says so and the piece keeps its plain cut-out.

**A photo's enhancing is kept by the server, not the page.** Each one is a row
in `enhancements`, from when it's asked for till it's on the piece. The server
asks Google itself, and waits out a busy moment of theirs, with or without a
browser. Cutting out what comes back takes one (and so does putting an older
piece's cut-out on a backdrop to send). Any browser with the closet open does them,
whichever page it's on; one that's closed or locked half way goes on when it's
next open. After a week with none, it's dropped, and the piece keeps the photo
it has.

**The site moved, and closets came with it.** It was at
wardrober-navy.vercel.app and is at wardrober.app. A closet's key is kept in
the browser for the address it was made at, so a plain redirect would have left
behind every closet that isn't on an account. Instead the old address sends
each page on (`app/site.ts`, `next.config.ts`) by way of `public/move.html`,
which has the browser hand over what it kept there: the key, being signed in,
and the settings. It goes in the part of an address after the #, which no
server is sent, encrypted for the tab that asked, so a made-up link can neither
be given a closet nor give someone another. The old address then lets go of its
own, and with a closet at both, it asks which. So the old address has to stay
on the project in Vercel, without a redirect set there.

**A piece that's to be enhanced is saved before it's cut out.** It used to be
cut out first and enhanced after, so it loaded twice. Now it's saved with only
the photo as it was taken: Google starts on that at once, and the plain cut-out
is made meanwhile by the browser that added it, or, if that's closed, by the
next one to have the closet open (`convex/cutOuts.ts`, `app/cutOuts.ts`). Its
loading silhouette stays till the photo it's to show is there. The photo as it
was taken stays with the piece, for its owner alone: nothing that's shared,
posted or in the demo has it.

**Outfit pictures on the model are paused.** They weren't coming out
consistently enough, so outfits are laid out flat instead, and nothing is
asked of Cloudflare for them. The code is all still here and the pictures
outfits already have are kept; `npx convex env set OUTFIT_MODELS on` turns
making them back on (`modelsOn` in `convex/outfits.ts`), for when the pages
offer them again. What follows is how they work.

**Outfit pictures are drawn on the builder's model,** and in its style: the
model is asked to redraw the builder's line drawing as the same kind of line
drawing, outlines only. Asked for a finished, shaded illustration instead, it
drew in pencil greys, which looked like a cartoon next to the builder.
They're made by FLUX.2 [klein] 9B, which draws a cleaner figure than the 4B
but costs about 1,500 of the free daily 10,000 neurons a picture; with
ENHANCE PHOTOS on the same model and allowance, about six pictures and
photos a day are free between them. Pictures turned away for the day are
asked for again after midnight UTC. The server sends Cloudflare the
builder's line drawing as it shows in the dark, with only the
hat, bag and chain the outfit has (with a head of its own without the cap,
and without the bag, the lines the bag hid but not the strap's edge, which
read as a second arm), and the outfit's pieces, cropped
from their photos and laid out on white in up to three more pictures
(`convex/look.ts`, `convex/lookImages.ts`). The drawing is the only figure
the model is shown: an example of the finished look, from the outfits
mockup, stood differently, and the model mixed the two stances, once into a
figure with three arms. Every picture is made from the same seed, so the
model comes out the same way from one outfit to the next; REGENERATE on a
picture that's already the latest kind asks for a different one. The prompt
names each piece's colours, fabric and cut from its analysis, and which of
the drawing's hoodie and jacket the outfit hasn't got, since otherwise the
model tends to draw the drawing's clothes in place of yours. The drawing
goes on a canvas the shape of the picture, and the model is asked to redraw
it rather than to draw something like it, which is what keeps the stance.
The picture comes back on black, and the pages put it on a dark stage and
screen it, so the black drops away (`LOOK_BLEND` in
`components/OutfitModel.tsx`). Convex functions can't read the Next.js
`public/` folder, so the drawing, the bare head and the changes for no bag
(`head.png`, `no-bag.png` and `no-bag-erase.png` in `public/outfit-model/`)
are copied into `convex/outfitModel.ts`; after changing any of them, run
`node scripts/embed-outfit-model.mjs`.

**Image processing runs off the main thread.** Background removal, edge
cleanup and content-aware cropping happen in a Web Worker so the interface
stays responsive during an upload. Crop padding is applied by expanding the
output canvas rather than borrowing margin from the source photo, so every
garment ends up at the same scale regardless of how its original was framed.

## Running locally

```bash
npm install
npx convex dev     # first run creates a deployment and writes .env.local
npm run dev        # in a second terminal: says which database it's on
```

Set the API keys on the Convex deployment (they are read server-side and never
reach the browser):

```bash
npx convex env set ANTHROPIC_API_KEY sk-ant-...
# Optional, for ENHANCE PHOTOS (Nano Banana 3; a key from Google AI Studio on
# a project with billing on, since it has no free tier):
npx convex env set GEMINI_API_KEY <key>
# Optional, for outfit pictures (Cloudflare Workers AI, free daily
# allowance; paused for now):
npx convex env set CLOUDFLARE_ACCOUNT_ID <account id>
npx convex env set CLOUDFLARE_API_TOKEN <token with Workers AI permission>
```

### Closets, devices and AI

Nobody has to sign in. Each browser makes up a long random key the first time
it opens the app and sends it with every call, and the server only ever shows a
browser the closet that goes with its key (`convex/device.ts`). So everyone
who opens the site gets a closet of their own, and nobody can reach anyone
else's. Signing in, once it's set up (below), is another way to be given the
key.

- **An account** is the way to keep a closet that everyone's pointed to: signing
  in opens it on any device. Once there's a piece of someone's own, the app asks
  for it (`components/KeepClosetPrompt.tsx`), and asks once more two weeks after
  NOT NOW. Codes and backup files still work, a page further in (CODES &
  BACKUPS, and USE A RECOVERY CODE OR BACKUP in LOG IN), for closets that
  aren't on one. The plan is to retire them once every closet's had the chance
  to be.
- **Recovery code.** SETTINGS → DATA & BACKUP → CODES & BACKUPS shows the key as
  a recovery code. Typed into any browser, it opens the same closet: that's how a browser whose data was
  cleared gets its closet back, and how two devices can share one. Keep it
  private, since it's the key to the closet. If it gets out, NEW CODE beside it
  moves the closet to a new one and the old one opens nothing
  (`changeKey` in `convex/accounts.ts`). If it's one of yours in
  `AI_OWNER_CODES` (below), set that again with the new one.
- **AI.** Analysis, outfit scores and pictures, size-chart reading and photo
  clean-up are on for everyone, and run on your Anthropic, Google and
  Cloudflare accounts, so they're rationed by the day (`convex/aiBudget.ts`): each
  visitor's device gets 50 Claude uses and 10 outfit pictures, and all visitors
  together 500 and 50, renewed at midnight UTC: at most about $20 a day for
  Claude. ENHANCE PHOTOS is 20 photos a day each and 100 together, at about 3.4
  cents a photo on your Google account: at most about $3.40 a day. Your own
  closet has no limit once you've said which it is, by its profile:
  `npm run live -- run aiBudget:setNoLimit '{"username": "yours"}'` (add
  `"on": false` to put it back). Without a profile, by its recovery code
  instead: `npm run live -- env set AI_OWNER_CODES "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"`. A
  monthly spend limit in the Anthropic console is a good backstop. Each
  device can keep up to 300 pieces and 30 size charts, so nobody passing
  through can fill your free Convex storage.
- **How many people there are** (`convex/stats.ts`): `npm run live -- run
  stats:people` counts the browsers that have opened the app, those with clothes
  of their own in it, accounts and profiles. Only counts, and nobody's closet.
- **The sample closet** (`convex/sample.ts`) is a copy of one closet, which a
  new device loads as its example pieces (`convex/examples.ts`), and an empty
  closet can load again. Publish yours, and again whenever it should change,
  with its recovery code:
  `npm run live -- run sample:publish '{"code": "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"}'`. To
  keep pieces out, name them by words of their names, brands, types or codes
  in `leaveOut`, e.g. `'{"code": "…", "leaveOut": ["dove", "wb-01"]}'`; the
  outfits made with them stay out too, the reply lists what was left out, and
  a name that matches nothing publishes nothing and says which pieces come
  closest. Add `"dryRun": true` to see what it would publish and leave out
  without changing anything. Each time goes by what's named that time. To bring
  the demo up to date instead, add `"update": true`: it's the pieces and outfits
  it has already, with their photos and names as they are now, and nothing that
  was left out of it or added since (`notInDemo`). Either way `sinceLast` says
  what's new, gone, renamed or has another photo since the last one. The code has to be from where you see
  your own pieces: a browser showing the demo has a code too, and that one's
  turned down. Every browser that already has the demo is brought up to date
  with it a moment after: its pieces and outfits are as they are in the new one,
  and what was taken out is gone, but anything made or marked there stays.
  `npm run live -- run sample:updateDemos` does that by itself, and says how
  many there were. (A piece that's new to the demo is only in one that's opened,
  or started over in SETTINGS → APPEARANCE, from then on.) What you paid, label sizes, condition and
  wears are never published: a demo's pieces get made-up wears and prices
  instead (`convex/demoNumbers.ts`). Copies share its photos rather than
  duplicating them, and those photos are never deleted with anything
  (`convex/files.ts`). The pieces and their photos become public.
- **The closet from before.** Documents from before each device had its own
  closet have no owner and are hidden from everyone. To bring them into your
  closet, copy its recovery code from SETTINGS and run
  `npx convex run ai:claimOldCloset '{"code": "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"}'`.
- **Backups** (BACKUP in SETTINGS → DATA & BACKUP → CODES & BACKUPS) are of
  one device's closet and can be restored on any device, or on another copy
  of the app.

`localhost` and the deployed site are different browsers as far as this goes:
use the recovery code to open the same closet on both.

### Sign-in

CONTINUE WITH GOOGLE, or Apple, puts the closet on an account that opens it on
any device. Google is on, and free. Apple is off, since it needs a paid Apple
Developer membership; nothing about a service shows while it's off.

A service that's on needs its keys, and `npx convex dev` won't go ahead without
them: on a Convex deployment of your own, either set them or turn Google off in
`convex/signInServices.ts`. To set Google up:

1. In the [Google Cloud console](https://console.cloud.google.com/auth/clients),
   make a project if there isn't one, fill in the app's name and your email
   under Branding, and under Audience choose External. It can stay in Testing:
   asking only for a name and email address, it works for anyone. Publishing it
   takes a home page, a privacy policy and terms of service, which are the
   site's address and `/privacy` and `/terms` on it (`app/privacy/page.tsx` and
   `app/terms/page.tsx`, which are about this deployment and its owner: change
   them for yours).
2. Under Clients, create a client of type **Web application**, with one
   authorized redirect URI: the address `npx convex env get CONVEX_SITE_URL`
   gives, followed by `/oauth/google/callback`.

   Google tells people they're going on to that address, which is a Convex
   one, `happy-animal-123.convex.site`. On the live site it's the site's own:
   `https://wardrober.app/oauth/google/callback` is registered beside it, the
   site passes the end of signing in on to Convex (`signInReturns` in
   `app/site.ts`), and `npm run golive` tells Google of it, once it's seen that
   both are ready (`scripts/sign-in-address.mjs`).
3. Give Convex the client's ID and secret:

   ```bash
   npx convex env set AUTH_GOOGLE_CLIENT_ID <client ID>
   npx convex env set AUTH_GOOGLE_CLIENT_SECRET <client secret>
   ```

   Each deployment has its own address and its own keys, so do this for the live
   one and the one you test on.

4. If the site isn't at the addresses in `SITE_ORIGINS` in
   `convex/signInServices.ts`, change it there, and in `app/site.ts` and
   `public/move.html`, which are held to it by `tests/move.test.ts`.
5. Push both halves: `npx convex dev`, then the site.

Apple is the same with `apple: true` there and four keys, from a Services ID and a
Sign in with Apple key: `AUTH_APPLE_CLIENT_ID` (the Services ID),
`AUTH_APPLE_TEAM_ID`, `AUTH_APPLE_KEY_ID`, and
`npx convex env set AUTH_APPLE_PRIVATE_KEY < AuthKey_XXXXXXXXXX.p8`. Its return
address ends `/oauth/apple/callback`.

Sessions and the exchange with Google and Apple are
[Convex Auth](https://docs.convex.dev/auth/convex-auth)'s (`convex/auth.ts`);
what an account means to a closet is `convex/accounts.ts`. There are no
passwords. An account's name and picture aren't kept, and of its email address
only enough to tell one account from another ("jo••••@gmail.com").

### Security

What keeps one closet from another, besides the key:

- A closet on an account can only have its code changed by someone signed in to
  that account, so a leaked code can't be used to lock its owner out.
- Every photo belongs to the closet that uploaded it (`convex/files.ts`), so
  nobody can put someone else's on a piece of their own, or delete it.
- Text is kept to a length (`convex/clip.ts`), since it's sent to AI on your
  account and shown on shared pages.
- What someone can see of a profile is decided in one place, `seenBy` in
  `convex/profiles.ts`, on the server, the feed and notifications included,
  and `tests/profiles.test.ts` and `tests/feed.test.ts` try to get round it. A closet's key is never sent to anyone else: people are known
  to each other by username.
- Pages may only load from and talk to the site and its Convex deployment, and
  can't be shown inside another site (`next.config.ts`).

Photos have long random addresses rather than a lock: anyone given a photo's
own address can open it, and STOP SHARING ends the page, not a photo address
someone has already copied. `npm audit` says when a package needs updating for
a security fix, and Next.js's are worth taking promptly.

### Background-removal model

A photo starts being cut out the moment it's picked, while the rest of the form
is filled in, one photo at a time (`useHeadStart` in `app/photoPipeline.ts`): it
takes around ten seconds, and nearly all of that is the model.

In the iPhone app, from iOS 17, iOS takes the background out instead, in about a
moment: what lifts off when you hold a finger on a photo in Photos
(`CutOutPlugin` in `ios/App/App/CapacitorView.swift`, asked by `app/byPhone.ts`).
What comes after is the same for both: gaps, colours, edges, framing. Where iOS
finds nothing, goes wrong, or doesn't cut an enhanced photo out cleanly, the
model below does it, so the app still has that in it. It can't be tried in the
Simulator.

Photos are cut out in the browser by `@imgly/background-removal`, using about
100MB of model files that the app serves itself from `public/bg-removal/` (see
`BG_REMOVAL_PUBLIC_PATH` in `app/photoPipeline.ts`). They aren't in this
repository: `scripts/fetch-bg-removal.mjs` downloads them from imgly's CDN,
checks each file's SHA-256 and puts them in place. It runs on its own before
`npm run dev` and `npm run build`, so a fresh clone needs network access once
and none after that.

## Deploying

It deploys to Vercel as an ordinary Next.js project:

1. Import the GitHub repository at [vercel.com/new](https://vercel.com/new) and
   keep the settings Vercel detects.
2. Add one environment variable, `NEXT_PUBLIC_CONVEX_URL`, set to the URL in
   `.env.local`.
3. Deploy. The build fetches the background-removal model the same way
   `npm run build` does locally, and every push to `main` deploys again.

The API keys stay on the Convex deployment; Vercel never needs them.

### The live database, and one to test on

The site and the iPhone app use one Convex deployment, the live one, named in
`scripts/live.mjs`. `npm run dev` and `npx convex dev` use whichever `.env.local`
says, which should be another, so that nothing done while testing is real:

```bash
npx convex deployment create dev/test --type dev --select   # an empty one, for this Mac
npx convex env list --include-values --deployment <the live one> | npx convex env set   # with the same keys
npx convex dev --once
```

Signing in on it takes its own redirect address beside the live one's ("Sign-in",
below). Nothing's copied between them; a closet can be, with EXPORT and IMPORT.

- **`npm run golive`** puts `convex/` on the live one: what's committed, once the
  type check and the tests pass, and after asking. The data there stays. Pages
  go live by themselves when they're pushed to GitHub, so go live first when a
  change touches both. Convex's command would point `.env.local` at the live
  database as it went, which `scripts/keep-env-local.cjs` stops.
- **`npm run live -- <command>`** runs one of Convex's commands on the live one:
  `npm run live -- run …`, `env …`, `data …`, `logs` or `export …`. Without it,
  `npx convex run …` is run on the test one. npm shows what it's running, so
  leave a key's value off `env set` and type it when asked.

The site can be public: each visitor gets a closet of their own, starting
with the example pieces, and the AI features run for all of them on your
accounts, within a daily allowance (see "Closets, devices and AI").

## The iPhone app

The same pages, built with no server behind them and put inside an app by
[Capacitor](https://capacitorjs.com). It's always made for the live database, as
the site is, so a closet's the same in both. It needs a Mac with Xcode 27 and
Node 24:

```bash
npm install
npm run iphone      # makes the pages into out/, and copies them into ios/
npx cap open ios    # opens it in Xcode: pick your iPhone, and press Run
```

After changing anything outside `convex/`, run `npm run iphone` again, then Run.

- **Addresses.** There's no server to make a page for each piece, so the app
  has one for them all: `/item?id=abc` where the site has `/item/abc`
  (`app/address.ts`). Files ending `.web.tsx` are only in the site, and
  `.iphone.tsx` only in the app. Links to share are always the site's.
- **The top of the screen.** The app's pages start behind the time and battery,
  where a browser's start under them, so `main` leaves room there
  (`env(safe-area-inset-top)` in `app/globals.css`; 0 in a browser). Anything
  else fixed to the top has to as well.
- **The bar along the bottom** is drawn by the app in Apple's Liquid Glass, from
  iOS 26 (`GlassBar` in `CapacitorView.swift`; its icons are in
  `Assets.xcassets`, made from the page's own). The page's bar is still under
  it, unseen: a tap on the glass is passed on to it, and it's seen again when a
  sheet or a popup is over the page (`components/glassBar.ts`). The site, and
  an older iPhone, have only the page's.
- **It stays upright**, however the phone's held (`UISupportedInterfaceOrientations`
  in `ios/App/App/Info.plist`; for the site installed on Android, `orientation`
  in `app/manifest.ts`). A browser's tab can't be held to it.
- **Swiping right goes back** (`components/SwipeBack.tsx`), with the page it came
  from under the finger: on every page but the bar's four. It presses the page's
  own back button, so a new page's gets `data-back`. A browser has its own swipe
  for pages, so on the site it's only for what's inside one, like SETTINGS.
  A page marked `data-swipe-edge` is only gone back from by the screen's left
  edge: the builder, whose rows are swiped, and a piece's, which is swiped to
  the pieces beside it.
  What a page is showing (a tab, a filter, a search) comes back with it if it's
  kept with `useAsLeft` (`components/asLeft.ts`), and what it asked for stays
  ready for five minutes (`contexts/device.ts`), so nothing loads again. How far
  down it was comes back too, with a back button as well, on the site and in the
  app.
- **A piece's photo flies to its page** (`components/FlyingPhoto.tsx`) from its
  closet tile, an outfit's pictures (double-tapped) or the pieces another goes
  with, and back. So does an outfit's picture, from its card on the outfits
  page (`app/outfits/fromCard.ts`).
- **A new outfit's pieces pop** in a wave, each as the app's icon does,
  while it's being named and rated, on its card and its page. Then its card
  comes in again, with its name (`app/outfits/popping.ts`).
- **Signing in** opens over the app in Safari's own view, since Google won't in
  an app's page. It ends on `public/back-to-app.html`, on the site, which hands
  the app what it needs to finish (`contexts/iphoneSignIn.ts`). So that page has
  to be deployed before signing in works in the app.
- **`ios/`** is the Xcode project. What's ours in it is `CapacitorView.swift`
  (how an address finds its page, opening in the app's own light or dark, and
  the glass bar), `Info.plist` (what it asks for the camera
  with, and the name signing in comes back to), the icon and the launch screen.
- **For the App Store** it still needs an Apple Developer membership, and
  Sign in with Apple beside Google's (`convex/signInServices.ts`).

## Tests

```bash
npm test
```

The Convex functions are tested against
[convex-test](https://docs.convex.dev/testing/convex-test)'s in-memory
backend (`tests/`), with Anthropic, Google and Cloudflare answered by fakes:
separate closets per device, signing in and changing a closet's code, whose
each photo is, backup and restore, the outfit builder's
rules, outfit ratings and pictures (down to the images sent), the photo
clean-up's prompts, the daily AI allowance, the sample closet and its example pieces,
fragrance naming, and the
PNG and ZIP code they rely on. GitHub Actions runs them on every push, with
the type checks and lint (`.github/workflows/ci.yml`).

## Status

A personal project, still in progress. A closet belongs to the browser that
made it, and moves between devices by signing in, once that's set up, or with
its recovery code or a backup.

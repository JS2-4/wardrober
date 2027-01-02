"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useTheme } from "@/contexts/ThemeContext"
import { FEED_LAYOUTS, useFeedLayout } from "@/contexts/feedLayout"
import { useTypeHeadings } from "@/contexts/typeHeadings"
import { useDeviceQuery } from "@/contexts/device"
import { SERVICES, useAccount } from "@/contexts/account"
import { api } from "@/convex/_generated/api"
import { BackupControls } from "./BackupControls"
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "./icons"
import { useOnComputer } from "./PhoneQr"
import { POLICIES } from "./policies"
import { fadeWhenMoreBelow } from "./EdgeFade"
import { FootPlace, useMenuFoot } from "./MenuFoot"
import { SmoothHeight } from "./Popup"
import {
  AccountSection,
  AiSection,
  button,
  DeleteClosetSection,
  DeletedSection,
  ExamplePiecesSection,
  KeptSection,
  note,
  PhoneSection,
  RecoveryCodeSection,
  settingName,
  SettingSwitch,
} from "./SettingsSections"
import { findSettings, labelOf, SETTINGS_PAGES, SETTINGS_SUBPAGES, type FoundSetting, type SettingsPage } from "./settingsSearch"
import { useAsLeft } from "./asLeft"
import { HelpNote } from "./HelpNote"
import { useTips } from "./Tips"
import { placesText } from "./tipsLeft"

// SETTINGS: a menu of pages, one to a kind of setting, that open in the same
// card, with SEARCH SETTINGS over them to go straight to one
// (components/settingsSearch.ts). The arrow at the top goes back a page, to the
// menu in the end, and closes it from there; so does ESC, and so does a swipe to
// the right (components/SwipeBack.tsx). The settings
// themselves are in components/SettingsSections.tsx.

// EDIT PROFILE's form, which only comes once PROFILE's opened.
const ProfileForm = dynamic(() => import("@/app/profile/ProfileForm").then((file) => file.ProfileForm), {
  loading: () => <p className={note}>Loading…</p>,
})

const row = "group -outline-offset-2 flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left"
const chevron = "h-4 w-4 shrink-0 text-black/40 transition-transform duration-200 group-hover:translate-x-0.5 dark:text-white/50"
const aside = "text-[10px] tracking-widest text-black/50 dark:text-white/50"
const rowName = "text-xs tracking-widest text-black/85 dark:text-white/90"

// Rows in an outline, with a line between each that stops short of it.
function Rows({ children }: { children: React.ReactNode }) {
  return (
    <ul className="overflow-hidden rounded-xl border border-black/15 *:not-first:before:mx-2 *:not-first:before:block *:not-first:before:border-t *:not-first:before:border-black/10 dark:border-white/20 dark:*:not-first:before:border-white/15">
      {children}
    </ul>
  )
}

const line = <div className="border-t border-black/10 dark:border-white/10" />

// The outfit laid out flat, or on the model: not ready yet
// (convex/outfits.ts modelsOn), so it's here to say it's coming, and can't
// be switched. Named as the builder's VIEW is (app/outfits/new/page.tsx).
function OutfitView() {
  return (
    <div data-setting="OUTFIT VIEW" className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span id="outfit-view-label" className={settingName}>
          OUTFIT VIEW
        </span>
        <span role="group" aria-labelledby="outfit-view-label" className="flex shrink-0 rounded-lg border border-black/15 p-0.5 dark:border-white/15">
          <button type="button" aria-pressed className="h-7 rounded-md bg-black px-3 text-[10px] tracking-[0.16em] text-white dark:bg-white dark:text-black">
            FLAT LAY
          </button>
          <button
            type="button"
            aria-pressed={false}
            aria-describedby="outfit-view-note"
            disabled
            className="h-7 rounded-md px-3 text-[10px] tracking-[0.16em] text-black/35 disabled:cursor-not-allowed dark:text-white/35"
          >
            MODEL
          </button>
        </span>
      </div>
      <HelpNote id="outfitView" textId="outfit-view-note">
        Shows each outfit as its pieces laid out flat. Seeing them on a model is coming soon.
      </HelpNote>
    </div>
  )
}

/** Whether the feed's posts go down the page or side by side (contexts/feedLayout.ts). */
function FeedLayoutSetting() {
  const [layout, setLayout] = useFeedLayout()
  return (
    <div data-setting="FEED LAYOUT" className="flex flex-col gap-2">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <span id="feed-layout-label" className={settingName}>
          FEED LAYOUT
        </span>
        <span role="group" aria-labelledby="feed-layout-label" aria-describedby="feed-layout-note" className="relative flex shrink-0 rounded-lg border border-black/15 p-0.5 dark:border-white/15">
          {/* It slides from the one to the other. */}
          <span
            aria-hidden
            className={`absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-black transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none dark:bg-white ${layout === "HORIZONTAL" ? "translate-x-full" : ""}`}
          />
          {FEED_LAYOUTS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={layout === option}
              onClick={() => setLayout(option)}
              className={`relative h-7 w-[92px] rounded-md text-[10px] tracking-[0.12em] transition-colors duration-300 ${
                layout === option ? "text-white dark:text-black" : "text-black/55 hover:text-black dark:text-white/55 dark:hover:text-white"
              }`}
            >
              {option}
            </button>
          ))}
        </span>
      </div>
      <HelpNote id="feedLayout" textId="feed-layout-note">
        Horizontal puts the feed&apos;s posts side by side. Press one to see its details.
      </HelpNote>
    </div>
  )
}

function SettingsModal({
  isOpen,
  onClose,
  of,
  first = null,
}: {
  isOpen: boolean
  onClose: () => void
  // Which one it is: a policy's page is gone back from to the page of it that
  // was open (useAsLeft, which whatever opens it has to keep `isOpen` with).
  of: "menu" | "profile"
  // The page to open on, rather than the menu.
  first?: SettingsPage | null
}) {
  const { darkMode, toggleDarkMode } = useTheme()
  const [typeHeadings, setTypeHeadings] = useTypeHeadings()
  const tips = useTips()

  // The page that's open, and the ones it was reached through, or none for the
  // menu; which way it's come from; and, from SEARCH SETTINGS, the setting to
  // show on it.
  const [trail, setTrail] = useAsLeft<SettingsPage[]>(`settings of the ${of}`, [])
  const page = trail.at(-1) ?? null
  const [moved, setMoved] = useState<"in" | "back" | null>(() => (isOpen && trail.length > 0 ? "back" : null))
  const [looking, setLooking] = useState<string | null>(null)
  const [typed, setTyped] = useState("")
  const [wasOpen, setWasOpen] = useState(isOpen)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen && first) {
      setTrail([first])
      setMoved(null)
      setLooking(null)
    }
  }

  const mine = useDeviceQuery(api.profiles.mine, isOpen ? {} : "skip")
  const mode = useDeviceQuery(api.examples.demoMode, isOpen ? {} : "skip")
  const account = useAccount()
  const onComputer = useOnComputer()
  const found = findSettings(typed, {
    profile: !!mine,
    account: !!account,
    signIn: SERVICES.length > 0,
    examples: !!mode?.examples,
    demo: !!mode?.examples && mode.own === 0,
    closet: !!mode && (mode.own > 0 || !!mine || !!account),
    computer: onComputer,
  })
  const searching = /[a-z0-9]/i.test(typed)

  const dialog = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // EDIT PROFILE's SAVE stays under it.
  const { place, foot, footed } = useMenuFoot("px-6 pt-3 pb-6")
  const scrolls = useCallback(
    (element: HTMLDivElement | null) => {
      scroller.current = element
      if (footed) return fadeWhenMoreBelow(element)
    },
    [footed]
  )
  // Where the menu was, to go back to.
  const menuAt = useRef(0)

  function open(next: SettingsPage, setting: string | null = null) {
    if (!page) menuAt.current = scroller.current?.scrollTop ?? 0
    setTrail([...trail, next])
    setMoved("in")
    setLooking(setting)
  }

  const back = useCallback(() => {
    setTrail((was) => was.slice(0, -1))
    setMoved("back")
    setLooking(null)
  }, [setTrail])

  // Once it's faded away, it's back to the menu for next time.
  useEffect(() => {
    if (isOpen) return
    const timer = window.setTimeout(() => {
      setTrail([])
      setMoved(null)
      setLooking(null)
      setTyped("")
    }, 250)
    return () => window.clearTimeout(timer)
  }, [isOpen, setTrail])

  // What the keyboard's on: in here while it's open, and back where it was
  // once it's closed.
  useEffect(() => {
    if (!isOpen) return
    const before = document.activeElement
    dialog.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [isOpen])

  // A page starts at its top, and the menu's back where it was: held there
  // while the card glides to its height (SmoothHeight), as there's less of it
  // to scroll until then.
  useLayoutEffect(() => {
    if (!moved) return
    dialog.current?.focus({ preventScroll: true })
    const top = page ? 0 : menuAt.current
    scroller.current?.scrollTo({ top })
    if (!top) return
    const since = performance.now()
    let frame = requestAnimationFrame(function hold(now) {
      scroller.current?.scrollTo({ top })
      if (now - since < 400) frame = requestAnimationFrame(hold)
    })
    return () => cancelAnimationFrame(frame)
  }, [page, moved])

  // ESC goes back a step first: whoever opened SETTINGS (MenuPanel, or
  // PROFILE) closes it at one from the menu.
  useEffect(() => {
    const card = dialog.current
    if (!card || (!page && !typed)) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      event.preventDefault()
      event.stopPropagation()
      if (page) back()
      else setTyped("")
    }
    card.addEventListener("keydown", onKey)
    return () => card.removeEventListener("keydown", onKey)
  }, [page, typed, back])

  // The setting that was searched for, brought into view and lit for a
  // moment, once the card's done gliding to the page's height (SmoothHeight):
  // before that there's no further down to scroll. PROFILE's form can take
  // longer to come.
  useEffect(() => {
    if (!looking) return
    const since = Date.now()
    const timer = window.setInterval(() => {
      if (Date.now() - since < 380) return
      const at = scroller.current?.querySelector<HTMLElement>(`[data-page="${page}"] [data-setting="${looking}"]`)
      if (!at && Date.now() - since < 4000) return
      window.clearInterval(timer)
      if (!at) return
      at.scrollIntoView({ block: "center" })
      const lit = "rgb(128 128 128 / 0.2)"
      const none = "rgb(128 128 128 / 0)"
      at.animate(
        [
          { backgroundColor: none, boxShadow: `0 0 0 8px ${none}`, borderRadius: "4px" },
          { backgroundColor: lit, boxShadow: `0 0 0 8px ${lit}`, borderRadius: "4px", offset: 0.2 },
          { backgroundColor: lit, boxShadow: `0 0 0 8px ${lit}`, borderRadius: "4px", offset: 0.55 },
          { backgroundColor: none, boxShadow: `0 0 0 8px ${none}`, borderRadius: "4px" },
        ],
        { duration: 1500, easing: "ease-out" }
      )
    }, 50)
    return () => window.clearInterval(timer)
  }, [looking, page])

  function choose({ name, page: next, at }: FoundSetting) {
    open(next, at ?? name)
  }

  const comes = moved === "in" ? "tab-from-right" : moved === "back" ? "tab-from-left" : ""

  return (
    <div
      aria-hidden={!isOpen}
      inert={!isOpen}
      // Left open, it's there when the page is gone back to (SwipeBack.tsx).
      data-kept={isOpen ? "" : undefined}
      onClick={onClose}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/20 transition-opacity duration-200 [--most:calc(100dvh-2*max(1rem,env(safe-area-inset-top,0px)))] dark:bg-black/60 ${
        isOpen ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
    >
      {/* As tall as the menu, so a shorter page hangs from where the menu
          does, and the arrow stays under the thumb. */}
      <div className="flex min-h-[min(504px,var(--most))] w-[380px] max-w-[calc(100vw-2.75rem)] flex-col sm:min-h-[min(448px,var(--most))]">
        <div
          ref={dialog}
          data-swipe
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-title"
          className={`in-capitals flex max-h-[var(--most)] flex-col overflow-hidden rounded-2xl border border-black/10 bg-white text-black shadow-lg outline-none transition-[scale,opacity] duration-200 ease-out dark:border-white/20 dark:bg-neutral-950 dark:text-white ${
            isOpen ? "scale-100 opacity-100" : "scale-95 opacity-0"
          }`}
        >
          <div className="grid h-[58px] shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center px-1.5">
            <button
              type="button"
              onClick={page ? back : onClose}
              data-back
              aria-label={page ? "Back" : "Close settings"}
              className="flex h-11 w-11 items-center justify-center text-black/70 transition-colors hover:text-black dark:text-white/80 dark:hover:text-white"
            >
              <ChevronLeftIcon className="h-[22px] w-[22px]" />
            </button>
            <h2 key={page} id="settings-title" className={`text-center text-[13px] tracking-[0.14em] ${moved ? "animate-fade-in" : ""}`}>
              {page ? labelOf(page) : "SETTINGS"}
            </h2>
          </div>

          <FootPlace value={place}>
          <div ref={scrolls} data-moves={page ? "" : undefined} className={`no-scrollbar min-h-0 overflow-x-hidden overflow-y-auto ${footed ? "fade-more" : ""}`}>
            <SmoothHeight>
              {!page && (
                <div className={`flex flex-col gap-3 px-4 pb-5 ${comes}`}>
                  {/* On a phone, SIZING HELP is here: the bar along the bottom
                      (components/PhoneNav.tsx) has no spot for it. Wider
                      screens have it in the menu. */}
                  <Link
                    href="/sizing"
                    onClick={onClose}
                    className={`${row} rounded-xl border border-black/15 transition-colors hover:border-black/30 sm:hidden dark:border-white/20 dark:hover:border-white/40`}
                  >
                    <span className={rowName}>SIZING HELP</span>
                    <ChevronRightIcon className={chevron} />
                  </Link>

                  <form
                    role="search"
                    onSubmit={(event) => {
                      event.preventDefault()
                      // The one it can only be, or the keyboard away to see them.
                      if (found.length === 1 && !found[0].href) choose(found[0])
                      else (document.activeElement as HTMLElement | null)?.blur()
                    }}
                    className="flex h-10 items-center gap-2.5 rounded-xl border border-black/15 bg-black/[0.03] px-3.5 transition-colors focus-within:border-black/40 dark:border-white/20 dark:bg-white/[0.05] dark:focus-within:border-white/45"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-black/45 dark:text-white/60"
                    >
                      <circle cx="11" cy="11" r="7" />
                      <path d="M21 21l-4.35-4.35" />
                    </svg>
                    <input
                      type="search"
                      enterKeyHint="search"
                      value={typed}
                      onChange={(event) => setTyped(event.target.value)}
                      placeholder="SEARCH SETTINGS"
                      aria-label="Search settings"
                      autoCapitalize="none"
                      autoCorrect="off"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-w-0 flex-1 bg-transparent text-base tracking-wide outline-none placeholder:text-xs placeholder:tracking-widest placeholder:text-black/50 dark:placeholder:text-white/55 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {typed && (
                      <button
                        type="button"
                        onClick={() => {
                          setTyped("")
                          dialog.current?.querySelector("input")?.focus()
                        }}
                        aria-label="Clear the search"
                        className="-mr-3 flex h-10 w-10 shrink-0 items-center justify-center text-black/50 transition-colors hover:text-black dark:text-white/60 dark:hover:text-white"
                      >
                        <CloseIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </form>

                  {!searching ? (
                    <Rows>
                      {SETTINGS_PAGES.map(({ key, label }) => (
                        <li key={key}>
                          <button type="button" onClick={() => open(key)} className={row}>
                            <span className={rowName}>{label}</span>
                            <span className="flex items-center gap-3">
                              {key === "account" && account === null && SERVICES.length > 0 && <span className={aside}>NOT SIGNED IN</span>}
                              <ChevronRightIcon className={chevron} />
                            </span>
                          </button>
                        </li>
                      ))}
                    </Rows>
                  ) : found.length > 0 ? (
                    <Rows>
                      {found.map((setting) => {
                        const where = labelOf(setting.page)
                        const inside = (
                          <>
                            <span className="flex min-w-0 flex-col gap-1 py-2.5">
                              <span className={rowName}>{setting.name}</span>
                              <span className="text-[10px] tracking-widest text-black/55 dark:text-white/55">{where}</span>
                            </span>
                            <ChevronRightIcon className={chevron} />
                          </>
                        )
                        return (
                          <li key={setting.name}>
                            {setting.href ? (
                              <Link href={setting.href} onClick={onClose} className={row}>
                                {inside}
                              </Link>
                            ) : (
                              <button type="button" onClick={() => choose(setting)} className={row}>
                                {inside}
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </Rows>
                  ) : (
                    <p className="px-1 py-3 text-center text-[11px] tracking-[0.2em] text-black/55 dark:text-white/55">NO RESULTS</p>
                  )}
                  <p role="status" className="sr-only">
                    {searching ? `${found.length} found` : ""}
                  </p>
                </div>
              )}

              {page && page !== "codes" && (
                <div key={page} data-page={page} className={`flex flex-col gap-6 px-6 pt-2 pb-6 ${comes}`}>
                  {page === "profile" &&
                    (mine ? (
                      <ProfileForm profile={mine} onDone={back} />
                    ) : mine === null ? (
                      <div data-setting="MAKE A PROFILE" className="flex flex-col gap-3">
                        <p className={note}>
                          You haven&apos;t made a profile yet. It&apos;s for sharing selected pieces and outfits with approved followers. The rest of your
                          wardrobe stays private.
                        </p>
                        <Link href="/profile" onClick={onClose} className={`${button} text-center`}>
                          MAKE A PROFILE
                        </Link>
                      </div>
                    ) : (
                      <p className={note}>Loading…</p>
                    ))}

                  {page === "account" && <AccountSection isOpen={isOpen} />}

                  {page === "appearance" && (
                    <>
                      <div data-setting="DARK MODE" className="flex items-center justify-between">
                        {/* Light is the default, so the switch is for dark: off
                            (left) is light. */}
                        <span id="dark-mode-label" className={settingName}>
                          DARK MODE
                        </span>
                        <SettingSwitch checked={darkMode} onChange={() => toggleDarkMode()} labelledBy="dark-mode-label" />
                      </div>
                      {/* The closet grouped by type (contexts/typeHeadings.ts). */}
                      <div data-setting="GROUP BY TYPE" className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span id="type-headings-label" className={settingName}>
                            GROUP BY TYPE
                          </span>
                          <SettingSwitch checked={typeHeadings} onChange={setTypeHeadings} labelledBy="type-headings-label" describedBy="type-headings-note" />
                        </div>
                        <HelpNote id="typeHeadings" textId="type-headings-note">
                          Groups the closet by type, under a heading each, however it&apos;s sorted.
                        </HelpNote>
                      </div>
                      <OutfitView />
                      <FeedLayoutSetting />
                      <ExamplePiecesSection isOpen={isOpen} />
                    </>
                  )}

                  {page === "notifications" && (
                    <div data-setting="NOTIFICATION PREFERENCES" className="flex flex-col gap-2">
                      <span className="flex items-center justify-between gap-2">
                        <span className={settingName}>PREFERENCES</span>
                        <span className="rounded-full border border-black/15 px-2 py-0.5 text-[9px] tracking-widest text-black/50 dark:border-white/15 dark:text-white/50">
                          COMING SOON
                        </span>
                      </span>
                      <p className={note}>
                        You&apos;ll be able to choose what you&apos;re told about here. For now, everything new is under the bell at the top of the page.
                      </p>
                    </div>
                  )}

                  {page === "ai" && <AiSection isOpen={isOpen} />}

                  {page === "data" && (
                    <>
                      <KeptSection isOpen={isOpen} />
                      <div className="-mx-2">
                        <Rows>
                          {SETTINGS_SUBPAGES.filter(({ of }) => of === "data").map(({ key, label }) => (
                            <li key={key}>
                              <button type="button" onClick={() => open(key)} className={row}>
                                <span className={rowName}>{label}</span>
                                <ChevronRightIcon className={chevron} />
                              </button>
                            </li>
                          ))}
                        </Rows>
                      </div>
                      <DeleteClosetSection isOpen={isOpen} />
                    </>
                  )}

                  {page === "deleted" && <DeletedSection />}

                  {page === "help" && (
                    <>
                      {/* Each page's tips card (components/Tips.tsx), the notes
                          and the photo guide. Off by itself once they've all
                          been put away; switched back on, they all show again. */}
                      <div data-setting="TUTORIALS" className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span id="tutorials-label" className={settingName}>
                            TUTORIALS
                          </span>
                          <SettingSwitch
                            checked={tips.on}
                            onChange={tips.turn}
                            labelledBy="tutorials-label"
                            describedBy="tutorials-note"
                          />
                        </div>
                        <p id="tutorials-note" className={note}>
                          {tips.on
                            ? `Tips on each page, and notes under some settings, until you put them away. This goes off after the last. Still to go: ${placesText(tips.left)}.`
                            : "Switch it on to see every tip and note again, and the photo guide in Add Item."}
                        </p>
                      </div>
                      <PhoneSection />
                      <nav aria-label="Policies" className="-mx-2">
                        <Rows>
                          {POLICIES.map(({ href, label }) => (
                            <li key={href}>
                              {/* It stays open, to be gone back to. */}
                              <Link href={href} className={row}>
                                <span className={rowName}>{label}</span>
                                <ChevronRightIcon className={chevron} />
                              </Link>
                            </li>
                          ))}
                        </Rows>
                      </nav>
                    </>
                  )}
                </div>
              )}

              {/* CODES & BACKUPS is always here, only hidden, so an export or a
                  restore that's under way carries on while another page is
                  open, or SETTINGS is closed. The ways to keep a closet
                  without an account, or as well as one. */}
              <div data-page="codes" hidden={page !== "codes"} className={`flex-col gap-6 px-6 pt-2 pb-6 ${page === "codes" ? `flex ${comes}` : ""}`}>
                {page === "codes" && <RecoveryCodeSection />}
                {line}
                <div data-setting="BACKUP" className="flex flex-col gap-3">
                  <h3 className={settingName}>BACKUP</h3>
                  {/* Asks the server when it was last backed up only once it's shown. */}
                  <BackupControls open={isOpen && page === "codes"} />
                </div>
              </div>
            </SmoothHeight>
          </div>
          {foot}
          </FootPlace>
        </div>
      </div>
    </div>
  )
}

export { SettingsModal }
export default SettingsModal

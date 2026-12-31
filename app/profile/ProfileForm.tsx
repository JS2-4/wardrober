"use client"

import { useEffect, useId, useRef, useState } from "react"
import Link from "next/link"
import { api } from "@/convex/_generated/api"
import { asUsername, LONGEST_PROFILE, USERNAME } from "@/convex/profileRules"
import { useDeviceMutation, useDeviceQuery } from "@/contexts/device"
import { CameraIcon } from "@/components/icons"
import { Foot } from "@/components/MenuFoot"
import { questionLine, QuestionPopup } from "@/components/QuestionPopup"
import { bannerJpeg, squareJpeg, uploadImage } from "../photoPipeline"
import { useObjectUrl } from "../useObjectUrl"
import { BannerField, type NewBanner } from "./Banner"
import { PersonRow } from "./People"
import { Avatar, doneButton, field, fieldName, note, Problem, quietButton, Setting, softButton, useAttempt } from "./parts"

// MAKE A PROFILE, and EDIT PROFILE, which is the same form with what's there
// filled in, who's blocked, and DELETE PROFILE (convex/profiles.ts). The
// picture's cropped square and shrunk here, and the banner (./Banner.tsx) to its
// own shape, which also leaves behind what the camera wrote into them, and
// they're only sent once the rest is saved.

export type OwnProfile = {
  username: string
  name: string | null
  bio: string | null
  pictureUrl: string | null
  // Missing from a server that's yet to have banners.
  bannerUrl?: string | null
  isPrivate: boolean
  showCalendar: boolean
  showFitPics: boolean
  suggest: boolean
}

export function ProfileForm({ profile, onDone, onDeleted }: { profile: OwnProfile | null; onDone: () => void; onDeleted?: () => void }) {
  const save = useDeviceMutation(api.profiles.save)
  const setPicture = useDeviceMutation(api.profiles.setPicture)
  const setBanner = useDeviceMutation(api.profiles.setBanner)
  const remove = useDeviceMutation(api.profiles.remove)
  const generateUploadUrl = useDeviceMutation(api.items.generateUploadUrl)
  const { busy, problem, setProblem, attempt } = useAttempt()
  const form = useId()

  const [username, setUsername] = useState(profile?.username ?? "")
  const [name, setName] = useState(profile?.name ?? "")
  const [bio, setBio] = useState(profile?.bio ?? "")
  const [isPrivate, setIsPrivate] = useState(profile?.isPrivate ?? true)
  // PRIVATE PROFILE pressed, and not yet said yes to.
  const [switching, setSwitching] = useState(false)
  const waiting = useDeviceQuery(api.follows.waiting, switching && profile?.isPrivate ? {} : "skip") ?? 0
  const [showCalendar, setShowCalendar] = useState(profile?.showCalendar ?? false)
  const [showFitPics, setShowFitPics] = useState(profile?.showFitPics ?? false)
  const [suggest, setSuggest] = useState(profile?.suggest ?? true)
  // A new picture chosen, null for the one there taken off, undefined for no change.
  const [picture, setNewPicture] = useState<Blob | null | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const chosen = useObjectUrl(picture ?? null)
  const shown = picture === undefined ? (profile?.pictureUrl ?? null) : chosen
  const photoInput = useRef<HTMLInputElement>(null)
  // The same for the banner, which one that's just being made is given later.
  const [banner, setNewBanner] = useState<NewBanner | null | undefined>(undefined)
  const chosenBanner = useObjectUrl(banner?.file ?? null)

  // Whether the username can be had, asked once typing stops.
  const real = USERNAME.test(username)
  const [asked, setAsked] = useState(username)
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(username), 350)
    return () => window.clearTimeout(timer)
  }, [username])
  const changed = username !== profile?.username
  const free = useDeviceQuery(api.profiles.usernameFree, real && changed && asked === username ? { username } : "skip")
  const about =
    username === "" || !changed
      ? "Letters, numbers, dots and underscores."
      : !real
        ? "3 to 20 letters, numbers, dots or underscores. A dot can't be first or last."
        : free === undefined
          ? "Checking…"
          : free
            ? "That one's free."
            : "That one's taken or not allowed."

  async function choose(file: File) {
    setProblem(null)
    try {
      setNewPicture(await squareJpeg(file))
    } catch (error) {
      console.error(error)
      setProblem("This browser can't open that picture. Try a JPEG or a PNG.")
    }
  }

  async function chooseBanner(file: File) {
    setProblem(null)
    try {
      // Only to see that it opens.
      ;(await createImageBitmap(file)).close()
      setNewBanner({ file, at: 0.5 })
    } catch (error) {
      console.error(error)
      setProblem("This browser can't open that picture. Try a JPEG or a PNG.")
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const done = await attempt("save", async () => {
      await save({ username, name, bio, isPrivate, showCalendar, showFitPics: showCalendar && showFitPics, suggest })
      if (picture !== undefined) {
        const refused = await setPicture({ picture: picture && (await uploadImage(generateUploadUrl, picture)) })
        if (refused) throw new Error(refused)
      }
      if (banner !== undefined) {
        const refused = await setBanner({ banner: banner && (await uploadImage(generateUploadUrl, await bannerJpeg(banner.file, banner.at))) })
        if (refused) throw new Error(refused)
      }
    })
    if (done) onDone()
  }

  return (
    <form id={form} onSubmit={submit} className="in-capitals flex flex-col gap-6">
      {profile?.bannerUrl !== undefined && (
        <BannerField
          url={banner === undefined ? profile.bannerUrl : chosenBanner}
          chosen={banner ?? null}
          onChoose={(file) => void chooseBanner(file)}
          onMove={(at) => banner && setNewBanner({ ...banner, at })}
          onRemove={() => setNewBanner(null)}
        />
      )}
      <div className="flex items-center gap-5">
        <Avatar username={username || "?"} url={shown} className="h-[76px] w-[76px] text-[28px]" />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => photoInput.current?.click()} className={`${softButton} gap-2`}>
            <CameraIcon className="h-4 w-4" />
            {shown ? "CHANGE PHOTO" : "ADD A PHOTO"}
          </button>
          {shown && (
            <button type="button" onClick={() => setNewPicture(null)} className={`${quietButton} px-2`}>
              REMOVE
            </button>
          )}
        </div>
        {/* Emptied after each pick, so the same photo counts again. */}
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Profile photo"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (file) void choose(file)
          }}
        />
      </div>

      <label className="flex flex-col gap-2">
        <span className={fieldName}>USERNAME</span>
        <input
          value={username}
          onChange={(event) => setUsername(asUsername(event.target.value))}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          aria-describedby="username-note"
          className={`${field} h-11`}
        />
        <span id="username-note" role="status" className={note}>
          {about}
        </span>
      </label>
      <label className="flex flex-col gap-2">
        <span className={fieldName}>NAME</span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={LONGEST_PROFILE.name} placeholder="Optional" className={`${field} h-11`} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="flex items-baseline justify-between">
          <span className={fieldName}>BIO</span>
          <span className="text-[10px] tabular-nums text-black/55 dark:text-white/50">
            {bio.length}/{LONGEST_PROFILE.bio}
          </span>
        </span>
        <textarea
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          maxLength={LONGEST_PROFILE.bio}
          rows={3}
          placeholder="Optional"
          className={`${field} resize-none py-2.5 leading-relaxed`}
        />
      </label>

      <div className="flex flex-col gap-5 border-t border-black/10 pt-6 dark:border-white/10">
        <Setting label="PRIVATE PROFILE" checked={isPrivate} onChange={() => setSwitching(true)} help="private">
          {isPrivate
            ? "Only followers you approve see your posts. Anyone can see your username, name, photo, banner, bio and counts."
            : "Anyone can see your posts, and follow you without asking."}
        </Setting>
        <Setting label="SHOW MY CALENDAR" checked={showCalendar} help="calendar" onChange={(next) => {
            setShowCalendar(next)
            if (!next) setShowFitPics(false)
          }}>
          {showCalendar ? "Your followers see every outfit you wore and when, posted or not, but for any you switch off on its day." : "Only you see your calendar."}
        </Setting>
        {/* The calendar's selfies are on its days, so there's nowhere to show
            them without it: off with it, and off again once it's back. */}
        {showCalendar && (
          <Setting label="SHOW MY FIT PICTURES" checked={showFitPics} onChange={setShowFitPics} help="fitPictures">
            {showFitPics
              ? "Your followers see the selfies of the outfits you share too, including the ones already there."
              : "Only you see the selfies on your calendar."}
          </Setting>
        )}
        <Setting label="SUGGEST MY PROFILE" checked={suggest} onChange={setSuggest} help="suggest">
          {!suggest
            ? "You're never suggested to anyone. People can still find you by searching."
            : isPrivate
              ? "You may be suggested to people you follow, and to people who follow one of your followers."
              : "You may be suggested to anyone with a profile."}
        </Setting>
      </div>

      {switching && (
        <QuestionPopup
          title={isPrivate ? "MAKE YOUR PROFILE PUBLIC?" : "MAKE YOUR PROFILE PRIVATE?"}
          yes={isPrivate ? "MAKE PUBLIC" : "MAKE PRIVATE"}
          onYes={() => {
            setIsPrivate(!isPrivate)
            setSwitching(false)
          }}
          onNo={() => setSwitching(false)}
        >
          {isPrivate ? (
            <>
              <p className={questionLine}>ANYONE WILL SEE YOUR POSTS, AND CAN FOLLOW YOU WITHOUT ASKING.</p>
              {showCalendar && <p className={questionLine}>WHOEVER FOLLOWS YOU WILL SEE YOUR CALENDAR TOO.</p>}
              {waiting > 0 && <p className={questionLine}>{waiting === 1 ? "1 FOLLOW REQUEST" : `${waiting} FOLLOW REQUESTS`} WILL BE ACCEPTED.</p>}
            </>
          ) : (
            <>
              <p className={questionLine}>ONLY FOLLOWERS YOU APPROVE WILL SEE YOUR POSTS.</p>
              {profile && <p className={questionLine}>THE FOLLOWERS YOU HAVE NOW WILL STAY.</p>}
            </>
          )}
          {profile && <p className={questionLine}>IT CHANGES WHEN YOU SAVE.</p>}
        </QuestionPopup>
      )}

      {profile && <Blocked />}

      <div className="flex flex-col gap-3">
        <Foot>
          <Problem>{problem}</Problem>
          <button type="submit" form={form} disabled={busy !== null || !real || free === false} className={doneButton}>
            {busy === "save" ? "SAVING…" : profile ? "SAVE" : "MAKE MY PROFILE"}
          </button>
        </Foot>
        {!profile && (
          <p className={`${note} text-center`}>
            By making a profile, you agree to the{" "}
            <Link href="/terms" className="underline underline-offset-4 hover:no-underline">
              Terms of Service
            </Link>
            .
          </p>
        )}
        {profile &&
          (deleting ? (
            <div className="flex flex-col gap-3 rounded-lg border border-black/10 p-4 dark:border-white/10">
              <p className={note}>Delete your profile, its posts and its followers? Your closet stays as it is. This can&apos;t be undone.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    if (await attempt("delete", () => remove())) onDeleted?.()
                  }}
                  className="flex h-10 flex-1 items-center justify-center rounded-lg bg-red-600 text-[11px] tracking-[0.14em] text-white disabled:opacity-40"
                >
                  {busy === "delete" ? "DELETING…" : "DELETE PROFILE"}
                </button>
                <button type="button" onClick={() => setDeleting(false)} className={`${softButton} flex-1`}>
                  KEEP IT
                </button>
              </div>
            </div>
          ) : (
            <button type="button" data-setting="DELETE PROFILE" onClick={() => setDeleting(true)} className={quietButton}>
              DELETE PROFILE
            </button>
          ))}
      </div>
    </form>
  )
}

/** Who's blocked, to unblock them; nothing when nobody is. */
function Blocked() {
  const people = useDeviceQuery(api.follows.blocked)
  const unblock = useDeviceMutation(api.follows.unblock)
  const { busy, problem, attempt } = useAttempt()
  if (!people || people.length === 0) return null
  return (
    <div className="flex flex-col gap-1 border-t border-black/10 pt-6 dark:border-white/10">
      <h3 data-setting="BLOCKED" className={fieldName}>BLOCKED</h3>
      <ul>
        {people.map((person) => (
          <PersonRow key={person.username} person={person}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => attempt(person.username, () => unblock({ username: person.username }))}
              className={softButton}
            >
              UNBLOCK
            </button>
          </PersonRow>
        ))}
      </ul>
      <Problem>{problem}</Problem>
    </div>
  )
}

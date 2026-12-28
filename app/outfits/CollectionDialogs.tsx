"use client"

import { useEffect, useState } from "react"
import type { FunctionReturnType } from "convex/server"
import { ConvexError } from "convex/values"
import { api } from "@/convex/_generated/api"
import type { Id } from "@/convex/_generated/dataModel"
import { useDeviceMutation } from "@/contexts/device"
import { FlatLay, type FlatLayInput } from "@/components/FlatLay"
import { AddIcon, CheckIcon } from "@/components/icons"

// The dialogs of the COLLECTIONS tab (app/outfits/page.tsx) for collections
// of your own (convex/collections.ts): making or changing one, putting an
// outfit in one from its card, and deleting one.

export type Collection = FunctionReturnType<typeof api.collections.getCollections>[number]
type PickableOutfit = { _id: Id<"outfits">; name?: string; pieces: FlatLayInput[]; pictureUrl?: string | null }

const LONGEST_NAME = 30

const label = "text-[11px] tracking-[0.2em] text-black/50 dark:text-white/50"
const primary =
  "flex h-11 flex-1 items-center justify-center rounded-lg bg-black text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 disabled:opacity-30 dark:bg-white dark:text-black"
const secondary =
  "flex h-11 flex-1 items-center justify-center rounded-lg border border-black/15 text-[11px] tracking-[0.2em] transition-colors hover:border-black/40 dark:border-white/15 dark:hover:border-white/40"

function messageOf(error: unknown): string {
  return error instanceof ConvexError && typeof error.data === "string" ? error.data : "That didn't save. Try again."
}

// The dim backdrop and the panel on it. ESC, or a click on the backdrop,
// closes it.
function Modal({ label: name, onClose, wide = false, children }: { label: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [onClose])
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={name}
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-5 overflow-hidden rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900 ${
          wide ? "max-w-[640px]" : "max-w-[380px]"
        }`}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * + OTHER, or EDIT COLLECTION in one's ••• menu: its name, and which outfits
 * are in it, picked from their pictures.
 */
export function CollectionEditor({
  outfits,
  editing,
  startWith = [],
  onClose,
  onSaved,
}: {
  outfits: PickableOutfit[]
  // The collection being changed; none for a new one.
  editing?: Collection
  // A new one's outfits to start with (from an outfit's ADD TO COLLECTION).
  startWith?: string[]
  onClose: () => void
  onSaved: (id: Id<"collections">) => void
}) {
  const save = useDeviceMutation(api.collections.saveCollection)
  const [name, setName] = useState(editing?.name ?? "")
  const [picked, setPicked] = useState<string[]>(editing?.outfitIds ?? startWith)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const title = editing ? "EDIT COLLECTION" : "NEW COLLECTION"

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const id = await save({ id: editing?._id, name, outfitIds: picked as Id<"outfits">[] })
      onSaved(id)
    } catch (err) {
      setError(messageOf(err))
      setSaving(false)
    }
  }

  return (
    <Modal label={title} onClose={onClose} wide>
      <form onSubmit={submit} className="flex min-h-0 flex-col gap-5">
        <h2 className="text-xs tracking-widest">{title}</h2>
        <label className="flex flex-col gap-2">
          <span className={label}>NAME</span>
          <input
            autoFocus
            value={name}
            maxLength={LONGEST_NAME}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="Summer fits, Date night, Work…"
            className="h-11 rounded-lg border border-black/15 bg-transparent px-3 text-[15px] outline-none placeholder:text-black/30 focus:border-black/40 dark:border-white/15 dark:placeholder:text-white/30 dark:focus:border-white/40"
          />
        </label>
        <div className="flex min-h-0 flex-col gap-2">
          <span className={label}>
            OUTFITS · {picked.length} PICKED
          </span>
          <ul aria-label="Outfits" className="no-scrollbar grid max-h-[44dvh] grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {outfits.map((outfit) => {
              const on = picked.includes(outfit._id)
              const outfitName = outfit.name ?? "Untitled outfit"
              return (
                <li key={outfit._id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={outfitName}
                    onClick={() => setPicked((now) => (on ? now.filter((id) => id !== outfit._id) : [...now, outfit._id]))}
                    className={`relative flex w-full flex-col gap-1.5 rounded-xl border p-1.5 text-left transition-colors ${
                      on
                        ? "border-black dark:border-white"
                        : "border-black/10 hover:border-black/30 dark:border-white/10 dark:hover:border-white/30"
                    }`}
                  >
                    <span className="tile-spotlight relative block aspect-[4/5] overflow-hidden rounded-lg bg-black/[0.02] dark:bg-white/[0.02]">
                      <span className="absolute inset-[4%]">
                        <FlatLay pieces={outfit.pieces} picture={outfit.pictureUrl} label="" />
                      </span>
                    </span>
                    <span className="truncate px-0.5 text-[12px]">{outfitName}</span>
                    <span
                      className={`absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                        on
                          ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                          : "border-black/25 bg-white/70 text-transparent dark:border-white/30 dark:bg-black/40"
                      }`}
                    >
                      <CheckIcon className="h-3 w-3" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        {error && (
          <p role="alert" className="text-[12px] text-red-500">
            {error}
          </p>
        )}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className={secondary}>
            CANCEL
          </button>
          <button type="submit" disabled={!name.trim() || saving} className={primary}>
            {saving ? "SAVING…" : editing ? "SAVE" : "CREATE"}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * ADD TO COLLECTION in an outfit card's ••• menu: your collections, each
 * ticked if the outfit's in it, a tap putting it in or taking it out, and
 * NEW COLLECTION to make one with it in.
 */
export function AddToCollection({
  outfit,
  collections,
  onClose,
  onNew,
}: {
  outfit: { _id: Id<"outfits">; name?: string }
  collections: Collection[]
  onClose: () => void
  onNew: () => void
}) {
  const setInCollection = useDeviceMutation(api.collections.setInCollection)
  const row =
    "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left text-[12px] tracking-[0.1em] transition-colors hover:bg-black/5 dark:hover:bg-white/10"
  return (
    <Modal label="ADD TO COLLECTION" onClose={onClose}>
      <div className="flex flex-col gap-1">
        <h2 className="text-xs tracking-widest">ADD TO COLLECTION</h2>
        <p className="truncate text-[11.5px] tracking-[0.08em] text-black/50 dark:text-white/50">{outfit.name ?? "Untitled outfit"}</p>
      </div>
      <ul aria-label="Your collections" className="no-scrollbar -mx-3 flex max-h-[50dvh] flex-col overflow-y-auto">
        {collections.length === 0 && (
          <li className="px-3 py-2 text-[11px] tracking-[0.15em] text-black/40 dark:text-white/40">NO COLLECTIONS OF YOUR OWN YET</li>
        )}
        {collections.map((collection) => {
          const inIt = collection.outfitIds.includes(outfit._id)
          return (
            <li key={collection._id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={inIt}
                onClick={() =>
                  setInCollection({ id: collection._id, outfitId: outfit._id, inIt: !inIt }).catch((error) => console.error(error))
                }
                className={row}
              >
                <span className="truncate">{collection.name}</span>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                    inIt
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black"
                      : "border-black/25 text-transparent dark:border-white/30"
                  }`}
                >
                  <CheckIcon className="h-3 w-3" />
                </span>
              </button>
            </li>
          )
        })}
        <li>
          <button type="button" onClick={onNew} className={`${row} justify-start text-black/70 dark:text-white/70`}>
            <AddIcon className="h-4 w-4" />
            New collection
          </button>
        </li>
      </ul>
      <button
        type="button"
        onClick={onClose}
        className="flex h-11 shrink-0 items-center justify-center rounded-lg bg-black text-[11px] tracking-[0.2em] text-white transition-opacity hover:opacity-85 dark:bg-white dark:text-black"
      >
        DONE
      </button>
    </Modal>
  )
}

/** DELETE COLLECTION in one's ••• menu: asks first. Its outfits stay. */
export function DeleteCollection({ collection, onClose, onDeleted }: { collection: Collection; onClose: () => void; onDeleted: () => void }) {
  const remove = useDeviceMutation(api.collections.deleteCollection)
  const [deleting, setDeleting] = useState(false)
  return (
    <div className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="DELETE COLLECTION"
        className="flex w-[360px] max-w-full flex-col gap-4 rounded-2xl border border-black/5 bg-white p-6 shadow-lg dark:border-white/10 dark:bg-neutral-900"
      >
        <h2 className="text-xs tracking-widest">DELETE COLLECTION</h2>
        <p className="text-[12px] leading-relaxed tracking-[0.06em] text-black/60 dark:text-white/60">
          This deletes the collection {collection.name}. The outfits in it stay where they are.
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true)
              try {
                await remove({ id: collection._id })
                onDeleted()
              } catch (error) {
                console.error(error)
                setDeleting(false)
              }
            }}
            className="flex-1 rounded-lg bg-black py-2 text-xs tracking-widest text-white disabled:opacity-50 dark:bg-neutral-200 dark:text-black"
          >
            {deleting ? "DELETING..." : "DELETE"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-lg border border-black/10 py-2 text-xs tracking-widest dark:border-white/10"
          >
            CANCEL
          </button>
        </div>
      </div>
    </div>
  )
}

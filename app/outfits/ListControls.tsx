"use client"

import { CloseIcon, SearchIcon } from "@/components/icons"
import { SortBy } from "@/components/SortBy"
import type { OutfitSort } from "./collections"

/**
 * Over a list of outfits, right under the tabs: SEARCH on the left, which is
 * typed into where it is, and SORT BY on the right, where the list isn't in an
 * order of its own.
 */
export function ListControls({
  search,
  onSearch,
  sort,
}: {
  search: string
  onSearch: (next: string) => void
  sort?: { options: readonly { key: OutfitSort; label: string }[]; at: OutfitSort; onPick: (key: OutfitSort) => void }
}) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-8 px-5 pb-[10.5px] sm:px-8 sm:pb-1.5">
      <label
        className={`group relative flex h-9 min-w-0 flex-1 cursor-text items-center gap-2.5 transition-colors duration-200 focus-within:text-black sm:max-w-[320px] dark:focus-within:text-white ${
          search ? "text-black dark:text-white" : "text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
        }`}
      >
        <SearchIcon className="h-5 w-5 shrink-0" />
        <input
          type="search"
          enterKeyHint="search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur()
          }}
          placeholder="SEARCH"
          aria-label="Search your outfits"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 cursor-[inherit] bg-transparent text-base tracking-wide outline-none placeholder:text-xs placeholder:tracking-widest placeholder:text-current placeholder:opacity-100 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearch("")}
            aria-label="Clear the search"
            className="relative -mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center text-black/50 after:absolute after:-inset-1.5 hover:text-black dark:text-white/55 dark:hover:text-white"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
        {/* Drawn out from the left as it's typed in. */}
        <span
          aria-hidden
          className={`absolute inset-x-0 bottom-0 h-px origin-left bg-black/50 transition-transform duration-300 ease-out group-focus-within:scale-x-100 dark:bg-white/50 ${
            search ? "scale-x-100" : "scale-x-0"
          }`}
        />
      </label>
      {sort && <SortBy {...sort} align="right" />}
    </div>
  )
}

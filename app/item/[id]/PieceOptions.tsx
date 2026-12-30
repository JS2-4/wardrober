import { PencilIcon, ShareIcon, TrashIcon } from "@/components/icons"
import { Sheet } from "@/components/Sheet"

// PIECE OPTIONS, as OUTFIT OPTIONS is for an outfit (app/outfits/OutfitOptions.tsx):
// what's behind the ••• of a phone's closet tile, and at the top of its piece
// page. A wider screen has the tile's own menu (app/closetTiles.tsx), and a
// button for each on the page.
export function PieceOptions({
  name,
  shared,
  onShare,
  onEdit,
  onDelete,
  onClose,
}: {
  name: string
  // Whether anyone with its link can see it.
  shared: boolean
  onShare: () => void
  onEdit: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const row = "flex min-h-[60px] w-full items-center gap-5 px-1 text-left text-[13px] tracking-[0.2em] transition-colors duration-150"
  const plain = `${row} text-black/85 hover:text-black dark:text-white/85 dark:hover:text-white`
  const icon = "h-6 w-6 shrink-0"
  return (
    <Sheet title="PIECE OPTIONS" about={name} onClose={onClose}>
      {(close) => {
        // The sheet away, then what was picked.
        const then = (act: () => void) => () => {
          close()
          act()
        }
        return (
          <ul className="flex flex-col divide-y divide-black/10 border-t border-black/10 dark:divide-white/10 dark:border-white/10">
            <li>
              <button type="button" onClick={then(onEdit)} className={plain}>
                <PencilIcon className={icon} />
                EDIT PIECE
              </button>
            </li>
            <li>
              <button type="button" onClick={then(onShare)} className={plain}>
                <ShareIcon className={icon} />
                SHARE PIECE
                {shared && <span className="ml-auto text-[11px] tracking-[0.16em] text-black/50 dark:text-white/50">SHARED</span>}
              </button>
            </li>
            <li>
              <button type="button" onClick={then(onDelete)} className={`${row} text-red-500 hover:text-red-600 dark:text-[#f0907a] dark:hover:text-[#f5a896]`}>
                <TrashIcon className={icon} />
                DELETE PIECE
              </button>
            </li>
          </ul>
        )
      }}
    </Sheet>
  )
}

import { useEffect, useSyncExternalStore } from "react"

// A piece that was added without a name is named by AI, which is done before
// its photo's been enhanced. Its name's only shown once there's nothing of it
// still loading. One that was given its name has it all along, and so does a
// piece whose photo is enhanced again later.

const toCome = new Set<string>()
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Said as a piece that nobody named is done being read. */
export function nameToCome(piece: string) {
  toCome.add(piece)
  tell()
}

/** And once it's all here, or someone's named it after all. */
export function nameIsHere(piece: string) {
  if (toCome.delete(piece)) tell()
}

/** Whether a piece's name is still to be told, while it's `loading`. */
export function useNameToCome(piece: string, loading: boolean): boolean {
  const waits = useSyncExternalStore(
    subscribe,
    () => toCome.has(piece),
    () => false
  )
  useEffect(() => {
    if (waits && !loading) nameIsHere(piece)
  }, [waits, loading, piece])
  return waits && loading
}

// How long ago something was, as briefly as it can be said: "now", "5m",
// "3h", "2d", then the date, with its year once that's not this one.
export function agoOf(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  const date = new Date(at)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
}

/** The same in words: "just now", "5 minutes ago", "1 day ago", then the date. */
export function agoInWords(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000)
  const said = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"} ago`
  if (minutes < 1) return "Just now"
  if (minutes < 60) return said(minutes, "minute")
  if (minutes < 24 * 60) return said(Math.floor(minutes / 60), "hour")
  const days = Math.floor(minutes / (24 * 60))
  if (days < 7) return said(days, "day")
  const date = new Date(at)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
}

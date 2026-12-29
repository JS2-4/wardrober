import { cronJobs } from "convex/server"
import { internal } from "./_generated/api"

const crons = cronJobs()

// What's been in RECENTLY DELETED for 30 days goes for good (convex/deleted.ts).
crons.daily("recently deleted", { hourUTC: 9, minuteUTC: 0 }, internal.deleted.sweep)

export default crons

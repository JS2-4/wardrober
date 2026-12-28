import { defineApp } from "convex/server"
import { v } from "convex/values"
import auth from "@convex-dev/auth/convex.config.js"
import authGoogle from "@convex-dev/auth/components/google/convex.config.js"
import authApple from "@convex-dev/auth/components/apple/convex.config.js"
import { SIGN_IN } from "./signInServices"

// Sign-in is Convex Auth (convex/auth.ts), whose parts are installed here:
// the one that keeps sessions, and one for each service, which talks to
// Google or Apple and keeps its keys to itself.
//
// A service that's on (convex/signInServices.ts) needs its keys set on the
// deployment, and `npx convex dev` says which are missing rather than going
// ahead without them. One that's off gets "off" for each, which signs
// nobody in.

const google = ["AUTH_GOOGLE_CLIENT_ID", "AUTH_GOOGLE_CLIENT_SECRET"] as const
const apple = ["AUTH_APPLE_CLIENT_ID", "AUTH_APPLE_TEAM_ID", "AUTH_APPLE_KEY_ID", "AUTH_APPLE_PRIVATE_KEY"] as const

const needed: string[] = [...(SIGN_IN.google ? google : []), ...(SIGN_IN.apple ? apple : [])]
const app = defineApp({ env: Object.fromEntries(needed.map((name) => [name, v.string()])) })

const key = (name: string) => (needed.includes(name) ? app.env[name] : "off")

app.use(auth)

// The httpPrefix is part of the address each service sends people back to,
// which is registered with it: https://<deployment>.convex.site/oauth/google/callback
app.use(authGoogle, {
  httpPrefix: "/oauth/google",
  env: { CLIENT_ID: key(google[0]), CLIENT_SECRET: key(google[1]) },
})
app.use(authApple, {
  httpPrefix: "/oauth/apple",
  env: { CLIENT_ID: key(apple[0]), TEAM_ID: key(apple[1]), KEY_ID: key(apple[2]), PRIVATE_KEY: key(apple[3]) },
})

export default app

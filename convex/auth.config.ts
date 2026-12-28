import type { AuthConfig } from "convex/server"
import { convexAuthProvider } from "@convex-dev/auth/server"

// Whose word Convex takes for who's signed in: only the sessions this
// deployment signs itself (convex/auth.ts).
export default {
  providers: [convexAuthProvider()],
} satisfies AuthConfig

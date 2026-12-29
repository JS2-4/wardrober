import type { CapacitorConfig } from "@capacitor/cli"

// The iPhone app (README, "The iPhone app"): the pages `npm run iphone` makes
// into out/, put in the Xcode project in ios/.
const config: CapacitorConfig = {
  // Its name to Apple, for good, and what the end of signing in opens
  // (public/back-to-app.html, ios/App/App/Info.plist).
  appId: "com.josephson.wardrober",
  appName: "Wardrober",
  webDir: "out",
  // Behind the pages till they've drawn: as the launch screen is.
  backgroundColor: "#ffffff",
}

export default config

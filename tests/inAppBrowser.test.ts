import { describe, expect, test } from "vitest"
import { inAppBrowser, outsideLink } from "../components/inAppBrowser"

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)"
const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36"

describe("inAppBrowser", () => {
  test("knows the apps that open links in themselves", () => {
    expect(inAppBrowser(`${IPHONE} Mobile/23D127 Instagram 418.2.0.34.75 (iPhone16,1; iOS 26_3; en_US; IABMV/1; 893787717) NW/3 Safari/604.1`)).toEqual({ app: "Instagram", phone: "apple" })
    expect(inAppBrowser(`${ANDROID} Instagram 418.0.0.0 Android (36/16; 420dpi)`)).toEqual({ app: "Instagram", phone: "android" })
    expect(inAppBrowser(`${IPHONE} Mobile/23B85 Safari/604.1 [FBAN/FBIOS;FBAV/550.0.0.34.65;IABMV/1]`)).toEqual({ app: "Facebook", phone: "apple" })
    expect(inAppBrowser(`${IPHONE} Mobile/23D127 Barcelona 400.0 (iPhone16,1; iOS 26_3)`)).toEqual({ app: "Threads", phone: "apple" })
  })

  test("and any other app's browser on Android, unnamed", () => {
    expect(inAppBrowser(ANDROID)).toEqual({ app: null, phone: "android" })
  })

  test("isn't a phone's own browser, or a computer's", () => {
    expect(inAppBrowser(`${IPHONE} Version/26.3 Mobile/15E148 Safari/604.1`)).toBeNull()
    expect(inAppBrowser(`${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`)).toBeNull()
    expect(inAppBrowser(ANDROID.replace("; wv", "").replace("Version/4.0 ", ""))).toBeNull()
    expect(inAppBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36")).toBeNull()
  })
})

describe("outsideLink", () => {
  const at = "https://wardrober.example/u/avery.fits?fbclid=abc&utm_source=ig#top"

  test("each app's way out, to the same page without what the app tacked on", () => {
    expect(outsideLink({ app: "Instagram", phone: "apple" }, at)).toBe("instagram://extbrowser/?url=https%3A%2F%2Fwardrober.example%2Fu%2Favery.fits")
    expect(outsideLink({ app: "Threads", phone: "apple" }, at)).toBe("barcelona://extbrowser/?url=https%3A%2F%2Fwardrober.example%2Fu%2Favery.fits")
    expect(outsideLink({ app: "TikTok", phone: "apple" }, at)).toBe("x-safari-https://wardrober.example/u/avery.fits")
    expect(outsideLink({ app: "Instagram", phone: "android" }, at)).toBe(
      "intent://wardrober.example/u/avery.fits#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end"
    )
  })
})

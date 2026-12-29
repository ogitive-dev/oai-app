import { describe, expect, it } from "vitest"
import {
  DISMISS_MS,
  installVariant,
  isDismissed,
  type InstallEnvironment,
} from "./variant.ts"

const WEBKIT = "AppleWebKit/605.1.15 (KHTML, like Gecko)"
const BLINK = "AppleWebKit/537.36 (KHTML, like Gecko)"
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS"
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"

const UA = {
  iphoneSafari: `${IPHONE} 18_6 like Mac OS X) ${WEBKIT} Version/26.0 Mobile/15E148 Safari/604.1`,
  oldIphoneSafari: `${IPHONE} 15_8 like Mac OS X) ${WEBKIT} Version/15.6 Mobile/15E148 Safari/604.1`,
  iphoneChrome: `${IPHONE} 16_4 like Mac OS X) ${WEBKIT} CriOS/128.0 Mobile/15E148 Safari/604.1`,
  oldIphoneChrome: `${IPHONE} 16_3 like Mac OS X) ${WEBKIT} CriOS/110.0 Mobile/15E148 Safari/604.1`,
  inApp: `${IPHONE} 18_0 like Mac OS X) ${WEBKIT} Mobile/15E148 Instagram 350.0`,
  ipad: `Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) ${WEBKIT} Version/17.5 Mobile/15E148 Safari/604.1`,
  macSafari: `${MAC} ${WEBKIT} Version/17.4 Safari/605.1.15`,
  oldMacSafari: `${MAC} ${WEBKIT} Version/16.6 Safari/605.1.15`,
  macChrome: `${MAC} ${BLINK} Chrome/140.0.0.0 Safari/537.36`,
  macFirefox:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0",
  windowsFirefox:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
  androidChrome: `Mozilla/5.0 (Linux; Android 10; K) ${BLINK} Chrome/140.0.0.0 Mobile Safari/537.36`,
}

function variant(
  userAgent: string,
  environment: Partial<InstallEnvironment> = {}
) {
  return installVariant({
    standalone: false,
    installed: false,
    canPrompt: false,
    maxTouchPoints: 0,
    userAgent,
    ...environment,
  })
}

describe("installVariant", () => {
  it("offers nothing to an installed app, on any platform", () => {
    for (const userAgent of Object.values(UA)) {
      for (const state of [{ standalone: true }, { installed: true }]) {
        expect(variant(userAgent, { canPrompt: true, ...state })).toBeNull()
      }
    }
  })

  it("offers the button once the browser can show its dialog", () => {
    for (const userAgent of [UA.androidChrome, UA.macChrome]) {
      expect(variant(userAgent, { canPrompt: true })).toBe("prompt")
    }
  })

  it.each([
    ["Safari on an iPhone", UA.iphoneSafari, 5],
    ["an old iPhone", UA.oldIphoneSafari, 5],
    ["Chrome on iOS 16.4", UA.iphoneChrome, 5],
    ["an iPad", UA.ipad, 5],
    ["an iPad that asks for desktop pages", UA.macSafari, 5],
  ])("shows the iOS steps to %s", (_name, userAgent, maxTouchPoints) => {
    expect(variant(userAgent, { maxTouchPoints })).toBe("ios")
  })

  it("shows the menu to Safari 17 on a Mac", () => {
    expect(variant(UA.macSafari)).toBe("mac")
  })

  it.each([
    ["Chrome on iOS before 16.4", UA.oldIphoneChrome],
    ["a page inside another app on iOS", UA.inApp],
    ["Safari 16 on a Mac", UA.oldMacSafari],
    ["Chrome without a prompt", UA.macChrome],
    ["Android without a prompt", UA.androidChrome],
    ["Firefox on a Mac", UA.macFirefox],
    ["Firefox on Windows", UA.windowsFirefox],
    ["an unknown browser", "something else"],
  ])("offers nothing to %s", (_name, userAgent) => {
    expect(variant(userAgent)).toBeNull()
  })
})

describe("isDismissed", () => {
  const at = Date.UTC(2026, 10, 29)

  it("hides the banner for 14 days", () => {
    expect(DISMISS_MS).toBe(14 * 86_400_000)
    expect(isDismissed(String(at), at)).toBe(true)
    expect(isDismissed(String(at), at + DISMISS_MS - 1)).toBe(true)
    expect(isDismissed(String(at), at + DISMISS_MS)).toBe(false)
  })

  it("shows it when nothing usable is stored", () => {
    for (const stored of [null, "", "yesterday"]) {
      expect(isDismissed(stored, at)).toBe(false)
    }
  })

  it("is not stuck after a clock that was far ahead", () => {
    expect(isDismissed(String(at + 365 * 86_400_000), at)).toBe(false)
  })
})
